import { query, withTransaction } from '../db/connection';
import { DashboardData } from '../types';

const STORE_TIMEZONE = process.env.STORE_TIMEZONE || 'Asia/Kolkata';
const roundMoney = (n: number) => Math.round(n * 100) / 100;

export function getStoreLocalDateStr(date: Date = new Date()): string {
  // 'en-CA' formats as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: STORE_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/**
 * Computes the UTC Date representing 00:00:00 in STORE_TIMEZONE for a given YYYY-MM-DD local date.
 * Works reliably for Asia/Kolkata (UTC+05:30) and any fixed/IANA timezone via probe adjustment.
 */
export function localDayStartToUtc(localDateStr: string): Date {
  const [y, m, d] = localDateStr.split('-').map(Number);
  // Start with UTC midnight of that calendar date, then shift by the timezone's offset
  const utcGuess = new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: STORE_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(utcGuess);

  const get = (t: string) => Number(parts.find(p => p.type === t)?.value || 0);
  const zonedAsUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'), get('second'));
  const offsetMs = zonedAsUtc - utcGuess.getTime();
  return new Date(utcGuess.getTime() - offsetMs);
}

export function addDaysToDateStr(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function getPeriodBounds(
  period: 'today' | 'week' | 'month' | 'custom',
  days?: number
): { startUtc: Date; endUtc?: Date } {
  const todayStr = getStoreLocalDateStr();
  if (period === 'today') {
    return { startUtc: localDayStartToUtc(todayStr) };
  }
  if (period === 'week') {
    return { startUtc: localDayStartToUtc(addDaysToDateStr(todayStr, -6)) };
  }
  if (period === 'month') {
    const monthStartStr = `${todayStr.slice(0, 7)}-01`;
    return { startUtc: localDayStartToUtc(monthStartStr) };
  }
  const d = Math.min(365, Math.max(1, Math.floor(days || 30)));
  return { startUtc: localDayStartToUtc(addDaysToDateStr(todayStr, -(d - 1))) };
}

export async function getDashboard(): Promise<DashboardData> {
  const { startUtc } = getPeriodBounds('today');

  const salesRes = await query<{
    today_sales: number;
    today_cost: number;
    today_transactions: number;
  }>(
    `SELECT
       COALESCE(SUM(total), 0) AS today_sales,
       COALESCE(SUM(cost_total), 0) AS today_cost,
       COUNT(*) AS today_transactions
     FROM sales
     WHERE created_at >= $1`,
    [startUtc]
  );

  const unitsRes = await query<{ today_units: number }>(
    `SELECT COALESCE(SUM(si.qty), 0) AS today_units
     FROM sale_items si
     JOIN sales s ON s.id = si.sale_id
     WHERE s.created_at >= $1`,
    [startUtc]
  );

  const stockRes = await query<{ low_stock_count: number; out_of_stock_count: number }>(
    `SELECT
       COUNT(CASE WHEN stock <= low_stock_threshold AND stock > 0 THEN 1 END) AS low_stock_count,
       COUNT(CASE WHEN stock <= 0 THEN 1 END) AS out_of_stock_count
     FROM products
     WHERE active = TRUE`
  );

  const salesRow = salesRes.rows[0];
  const todaySales = roundMoney(Number(salesRow?.today_sales || 0));
  const todayCost = roundMoney(Number(salesRow?.today_cost || 0));

  return {
    today_sales: todaySales,
    today_cost: todayCost,
    today_profit: roundMoney(todaySales - todayCost),
    today_transactions: Number(salesRow?.today_transactions || 0),
    today_units: Number(unitsRes.rows[0]?.today_units || 0),
    low_stock_count: Number(stockRes.rows[0]?.low_stock_count || 0),
    out_of_stock_count: Number(stockRes.rows[0]?.out_of_stock_count || 0),
  };
}

export async function getReports(period: 'today' | 'week' | 'month' | 'custom', days?: number) {
  const { startUtc } = getPeriodBounds(period, days);

  const salesRes = await query<{
    total: number;
    cost_total: number;
    payment_type: string;
    created_at: Date | string;
  }>(
    'SELECT total, cost_total, payment_type, created_at FROM sales WHERE created_at >= $1 ORDER BY created_at DESC',
    [startUtc]
  );

  let totalSales = 0;
  let totalCost = 0;
  const dailyMap = new Map<string, { day: string; sales: number; cost: number; profit: number; transactions: number }>();
  const paymentMap = new Map<string, { payment_type: string; count: number; total: number }>();

  for (const row of salesRes.rows) {
    const sTotal = Number(row.total || 0);
    const sCost = Number(row.cost_total || 0);
    const sProfit = sTotal - sCost;
    totalSales += sTotal;
    totalCost += sCost;

    const dt = row.created_at instanceof Date ? row.created_at : new Date(row.created_at);
    const dayKey = getStoreLocalDateStr(dt);
    const dEntry = dailyMap.get(dayKey) || { day: dayKey, sales: 0, cost: 0, profit: 0, transactions: 0 };
    dEntry.sales = roundMoney(dEntry.sales + sTotal);
    dEntry.cost = roundMoney(dEntry.cost + sCost);
    dEntry.profit = roundMoney(dEntry.profit + sProfit);
    dEntry.transactions += 1;
    dailyMap.set(dayKey, dEntry);

    const pEntry = paymentMap.get(row.payment_type) || { payment_type: row.payment_type, count: 0, total: 0 };
    pEntry.count += 1;
    pEntry.total = roundMoney(pEntry.total + sTotal);
    paymentMap.set(row.payment_type, pEntry);
  }

  const topProductsRes = await query<{
    product_name: string;
    total_qty: number;
    total_sales: number;
    total_profit: number;
  }>(
    `SELECT
       si.product_name,
       SUM(si.qty) AS total_qty,
       SUM(si.qty * si.sell_price) AS total_sales,
       SUM(si.qty * (si.sell_price - si.cost_price)) AS total_profit
     FROM sale_items si
     JOIN sales s ON s.id = si.sale_id
     WHERE s.created_at >= $1
     GROUP BY si.product_name
     ORDER BY total_qty DESC
     LIMIT 10`,
    [startUtc]
  );

  const expensesRes = await query<{ total_expenses: number }>(
    'SELECT COALESCE(SUM(amount), 0) AS total_expenses FROM expenses WHERE created_at >= $1',
    [startUtc]
  );

  const roundedSales = roundMoney(totalSales);
  const roundedCost = roundMoney(totalCost);
  const grossProfit = roundMoney(roundedSales - roundedCost);
  const totalExpenses = roundMoney(Number(expensesRes.rows[0]?.total_expenses || 0));

  return {
    summary: {
      total_sales: roundedSales,
      total_cost: roundedCost,
      total_profit: grossProfit,
      total_transactions: salesRes.rows.length,
      total_expenses: totalExpenses,
      net_profit: roundMoney(grossProfit - totalExpenses),
    },
    daily: Array.from(dailyMap.values()).sort((a, b) => b.day.localeCompare(a.day)),
    top_products: topProductsRes.rows.map(r => ({
      product_name: r.product_name,
      total_qty: Number(r.total_qty),
      total_sales: roundMoney(Number(r.total_sales)),
      total_profit: roundMoney(Number(r.total_profit)),
    })),
    payment_breakdown: Array.from(paymentMap.values()),
  };
}
