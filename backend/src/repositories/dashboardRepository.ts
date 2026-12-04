import { getDb } from '../db/connection';
import { DashboardData } from '../types';

const roundMoney = (n: number) => Math.round(n * 100) / 100;

export function getDashboard(): DashboardData {
  const db = getDb();

  const salesRow = db.prepare(`
    SELECT
      COALESCE(SUM(total), 0) as today_sales,
      COALESCE(SUM(cost_total), 0) as today_cost,
      COUNT(*) as today_transactions
    FROM sales
    WHERE date(created_at, 'localtime') = date('now', 'localtime')
  `).get() as { today_sales: number; today_cost: number; today_transactions: number };

  const unitsRow = db.prepare(`
    SELECT COALESCE(SUM(si.qty), 0) as today_units
    FROM sale_items si
    JOIN sales s ON s.id = si.sale_id
    WHERE date(s.created_at, 'localtime') = date('now', 'localtime')
  `).get() as { today_units: number };

  const stockRows = db.prepare(`
    SELECT
      COUNT(CASE WHEN stock <= low_stock_threshold AND stock > 0 THEN 1 END) as low_stock_count,
      COUNT(CASE WHEN stock <= 0 THEN 1 END) as out_of_stock_count
    FROM products
    WHERE active = 1
  `).get() as { low_stock_count: number; out_of_stock_count: number };

  const todaySales = roundMoney(salesRow.today_sales);
  const todayCost = roundMoney(salesRow.today_cost);

  return {
    today_sales: todaySales,
    today_cost: todayCost,
    today_profit: roundMoney(todaySales - todayCost),
    today_transactions: salesRow.today_transactions,
    today_units: unitsRow.today_units,
    low_stock_count: stockRows.low_stock_count,
    out_of_stock_count: stockRows.out_of_stock_count,
  };
}

export function buildLocalDateFilter(
  column: string,
  period: 'today' | 'week' | 'month' | 'custom',
  days?: number
): string {
  if (period === 'today') {
    return `date(${column}, 'localtime') = date('now', 'localtime')`;
  }
  if (period === 'week') {
    return `date(${column}, 'localtime') >= date('now', '-6 days', 'localtime')`;
  }
  if (period === 'month') {
    return `date(${column}, 'localtime') >= date('now', 'start of month', 'localtime')`;
  }
  const d = Math.min(365, Math.max(1, Math.floor(days || 30)));
  return `date(${column}, 'localtime') >= date('now', '-${d - 1} days', 'localtime')`;
}

export function getReports(period: 'today' | 'week' | 'month' | 'custom', days?: number) {
  const db = getDb();

  const salesDateFilter = buildLocalDateFilter('created_at', period, days);
  const joinedSalesDateFilter = buildLocalDateFilter('s.created_at', period, days);
  const expensesDateFilter = buildLocalDateFilter('created_at', period, days);

  const summary = db.prepare(`
    SELECT
      COALESCE(SUM(total), 0) as total_sales,
      COALESCE(SUM(cost_total), 0) as total_cost,
      COALESCE(SUM(total - cost_total), 0) as total_profit,
      COUNT(*) as total_transactions
    FROM sales
    WHERE ${salesDateFilter}
  `).get() as { total_sales: number; total_cost: number; total_profit: number; total_transactions: number };

  const dailyRows = db.prepare(`
    SELECT
      date(created_at, 'localtime') as day,
      SUM(total) as sales,
      SUM(cost_total) as cost,
      SUM(total - cost_total) as profit,
      COUNT(*) as transactions
    FROM sales
    WHERE ${salesDateFilter}
    GROUP BY date(created_at, 'localtime')
    ORDER BY day DESC
  `).all() as Array<{ day: string; sales: number; cost: number; profit: number; transactions: number }>;

  const topProducts = db.prepare(`
    SELECT
      si.product_name,
      SUM(si.qty) as total_qty,
      SUM(si.qty * si.sell_price) as total_sales,
      SUM(si.qty * (si.sell_price - si.cost_price)) as total_profit
    FROM sale_items si
    JOIN sales s ON s.id = si.sale_id
    WHERE ${joinedSalesDateFilter}
    GROUP BY si.product_name
    ORDER BY total_qty DESC
    LIMIT 10
  `).all() as Array<{ product_name: string; total_qty: number; total_sales: number; total_profit: number }>;

  const paymentBreakdown = db.prepare(`
    SELECT
      payment_type,
      COUNT(*) as count,
      SUM(total) as total
    FROM sales
    WHERE ${salesDateFilter}
    GROUP BY payment_type
  `).all() as Array<{ payment_type: string; count: number; total: number }>;

  const expenses = db.prepare(`
    SELECT COALESCE(SUM(amount), 0) as total_expenses
    FROM expenses
    WHERE ${expensesDateFilter}
  `).get() as { total_expenses: number };

  return {
    summary: {
      total_sales: roundMoney(summary.total_sales),
      total_cost: roundMoney(summary.total_cost),
      total_profit: roundMoney(summary.total_profit),
      total_transactions: summary.total_transactions,
      total_expenses: roundMoney(expenses.total_expenses),
      net_profit: roundMoney(summary.total_profit - expenses.total_expenses),
    },
    daily: dailyRows,
    top_products: topProducts,
    payment_breakdown: paymentBreakdown,
  };
}
