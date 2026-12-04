import { getDb } from '../db/connection';
import { createError } from '../middleware/errorHandler';
import { buildLocalDateFilter } from './dashboardRepository';

const roundMoney = (n: number) => Math.round(n * 100) / 100;

interface SaleItemInput {
  product_id: number;
  qty: number;
}

interface SaleResult {
  sale_id: number;
  total: number;
  cost_total: number;
  profit: number;
  items: Array<{
    product_id: number;
    product_name: string;
    qty: number;
    sell_price: number;
    cost_price: number;
    line_total: number;
    line_profit: number;
  }>;
}

export function completeSale(
  items: SaleItemInput[],
  payment_type: 'cash' | 'upi' | 'other' = 'cash',
  notes?: string
): SaleResult {
  const db = getDb();

  const tx = db.transaction((): SaleResult => {
    if (!items.length) {
      throw createError('No items in sale. Please add products.');
    }

    // Merge duplicate product_ids so stock checks reflect total requested quantity
    const mergedItems = new Map<number, number>();
    for (const item of items) {
      const qty = Number(item.qty);
      if (!Number.isFinite(qty) || qty <= 0) {
        throw createError('Invalid quantity in sale.');
      }
      mergedItems.set(item.product_id, (mergedItems.get(item.product_id) || 0) + qty);
    }

    let total = 0;
    let costTotal = 0;
    const resolvedItems: Array<{
      product_id: number;
      product_name: string;
      qty: number;
      sell_price: number;
      cost_price: number;
      line_total: number;
      line_profit: number;
    }> = [];

    for (const [productId, qty] of mergedItems.entries()) {
      const product = db.prepare('SELECT * FROM products WHERE id = ? AND active = 1').get(productId) as
        { id: number; name: string; sell_price: number; cost_price: number; stock: number } | undefined;

      if (!product) {
        throw createError(`Product not found (ID: ${productId}). Please refresh and try again.`);
      }

      if (product.stock < qty) {
        throw createError(
          `Only ${product.stock} of "${product.name}" available. Cannot sell ${qty}.`,
          400,
          `Only ${product.stock} available for "${product.name}". Please reduce quantity.`
        );
      }

      const lineTotal = roundMoney(product.sell_price * qty);
      const lineCost = roundMoney(product.cost_price * qty);
      total = roundMoney(total + lineTotal);
      costTotal = roundMoney(costTotal + lineCost);

      resolvedItems.push({
        product_id: product.id,
        product_name: product.name,
        qty,
        sell_price: product.sell_price,
        cost_price: product.cost_price,
        line_total: lineTotal,
        line_profit: roundMoney(lineTotal - lineCost),
      });
    }

    // Create sale record
    const saleResult = db.prepare(
      'INSERT INTO sales (total, cost_total, payment_type, notes) VALUES (?, ?, ?, ?)'
    ).run(total, costTotal, payment_type, notes?.trim() || null);

    const saleId = saleResult.lastInsertRowid as number;

    // Insert sale items and decrease stock
    const insertItem = db.prepare(
      `INSERT INTO sale_items (sale_id, product_id, product_name, qty, sell_price, cost_price)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    const decreaseStock = db.prepare(
      'UPDATE products SET stock = ROUND(stock - ?, 4), updated_at = CURRENT_TIMESTAMP WHERE id = ?'
    );

    for (const item of resolvedItems) {
      insertItem.run(saleId, item.product_id, item.product_name, item.qty, item.sell_price, item.cost_price);
      decreaseStock.run(item.qty, item.product_id);
    }

    return {
      sale_id: saleId,
      total,
      cost_total: costTotal,
      profit: roundMoney(total - costTotal),
      items: resolvedItems,
    };
  });

  return tx();
}

export function getSales(options: {
  limit?: number;
  date?: string;
  period?: 'today' | 'week' | 'month';
  payment_type?: string;
} = {}) {
  const db = getDb();
  let query = `
    SELECT s.id, s.total, s.cost_total, s.payment_type, s.notes, s.created_at,
           ROUND(s.total - s.cost_total, 2) as profit
    FROM sales s
  `;
  const params: (string | number)[] = [];
  const conditions: string[] = [];

  if (options.date) {
    conditions.push("date(s.created_at, 'localtime') = date(?)");
    params.push(options.date);
  } else if (options.period) {
    conditions.push(buildLocalDateFilter('s.created_at', options.period));
  }
  if (options.payment_type) {
    conditions.push('s.payment_type = ?');
    params.push(options.payment_type);
  }
  if (conditions.length) {
    query += ' WHERE ' + conditions.join(' AND ');
  }

  query += ' ORDER BY s.created_at DESC, s.id DESC';
  if (options.limit) {
    query += ' LIMIT ?';
    params.push(options.limit);
  }

  const sales = db.prepare(query).all(...params) as Array<{
    id: number; total: number; cost_total: number; payment_type: string;
    notes: string | null; created_at: string; profit: number;
  }>;

  // Fetch items for each sale
  const getItems = db.prepare(
    'SELECT * FROM sale_items WHERE sale_id = ?'
  );

  return sales.map(s => ({
    ...s,
    items: getItems.all(s.id),
  }));
}

export function getSaleById(id: number) {
  const db = getDb();
  const sale = db.prepare('SELECT * FROM sales WHERE id = ?').get(id) as
    { id: number; total: number; cost_total: number; payment_type: string; notes: string | null; created_at: string } | undefined;
  if (!sale) return null;
  const items = db.prepare('SELECT * FROM sale_items WHERE sale_id = ?').all(id);
  return { ...sale, profit: sale.total - sale.cost_total, items };
}
