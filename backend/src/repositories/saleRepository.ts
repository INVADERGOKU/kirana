import { getDb } from '../db/connection';
import { createError } from '../middleware/errorHandler';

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

    for (const item of items) {
      const product = db.prepare('SELECT * FROM products WHERE id = ? AND active = 1').get(item.product_id) as
        { id: number; name: string; sell_price: number; cost_price: number; stock: number } | undefined;

      if (!product) {
        throw createError(`Product not found (ID: ${item.product_id}). Please refresh and try again.`);
      }

      const qty = Number(item.qty);
      if (!qty || qty <= 0) {
        throw createError(`Invalid quantity for ${product.name}.`);
      }

      if (product.stock < qty) {
        throw createError(
          `Only ${product.stock} of "${product.name}" available. Cannot sell ${qty}.`,
          400,
          `Only ${product.stock} available for "${product.name}". Please reduce quantity.`
        );
      }

      const lineTotal = product.sell_price * qty;
      const lineCost = product.cost_price * qty;
      total += lineTotal;
      costTotal += lineCost;

      resolvedItems.push({
        product_id: product.id,
        product_name: product.name,
        qty,
        sell_price: product.sell_price,
        cost_price: product.cost_price,
        line_total: lineTotal,
        line_profit: lineTotal - lineCost,
      });
    }

    // Create sale record
    const saleResult = db.prepare(
      'INSERT INTO sales (total, cost_total, payment_type, notes) VALUES (?, ?, ?, ?)'
    ).run(total, costTotal, payment_type, notes || null);

    const saleId = saleResult.lastInsertRowid as number;

    // Insert sale items and decrease stock
    const insertItem = db.prepare(
      `INSERT INTO sale_items (sale_id, product_id, product_name, qty, sell_price, cost_price)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    const decreaseStock = db.prepare(
      'UPDATE products SET stock = stock - ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
    );

    for (const item of resolvedItems) {
      insertItem.run(saleId, item.product_id, item.product_name, item.qty, item.sell_price, item.cost_price);
      decreaseStock.run(item.qty, item.product_id);
    }

    return {
      sale_id: saleId,
      total,
      cost_total: costTotal,
      profit: total - costTotal,
      items: resolvedItems,
    };
  });

  return tx();
}

export function getSales(options: { limit?: number; date?: string; payment_type?: string } = {}) {
  const db = getDb();
  let query = `
    SELECT s.id, s.total, s.cost_total, s.payment_type, s.notes, s.created_at,
           (s.total - s.cost_total) as profit
    FROM sales s
  `;
  const params: (string | number)[] = [];
  const conditions: string[] = [];

  if (options.date) {
    conditions.push('date(s.created_at) = date(?)');
    params.push(options.date);
  }
  if (options.payment_type) {
    conditions.push('s.payment_type = ?');
    params.push(options.payment_type);
  }
  if (conditions.length) {
    query += ' WHERE ' + conditions.join(' AND ');
  }

  query += ' ORDER BY s.created_at DESC';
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
