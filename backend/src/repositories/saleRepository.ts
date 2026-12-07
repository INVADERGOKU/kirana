import { query, withTransaction } from '../db/connection';
import { createError } from '../middleware/errorHandler';
import { addDaysToDateStr, getPeriodBounds, localDayStartToUtc } from './dashboardRepository';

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

export async function completeSale(
  items: SaleItemInput[],
  payment_type: 'cash' | 'upi' | 'other' = 'cash',
  notes?: string
): Promise<SaleResult> {
  return withTransaction(async (client) => {
    if (!items.length) {
      throw createError('No items in sale. Please add products.');
    }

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
      const prodRes = await client.query<{
        id: number;
        name: string;
        sell_price: number;
        cost_price: number;
        stock: number;
      }>(
        'SELECT id, name, sell_price, cost_price, stock FROM products WHERE id = $1 AND active = TRUE',
        [productId]
      );
      const product = prodRes.rows[0];

      if (!product) {
        throw createError(`Product not found (ID: ${productId}). Please refresh and try again.`);
      }

      if (Number(product.stock) < qty) {
        throw createError(
          `Only ${product.stock} of "${product.name}" available. Cannot sell ${qty}.`,
          400,
          `Only ${product.stock} available for "${product.name}". Please reduce quantity.`
        );
      }

      const sellPrice = Number(product.sell_price);
      const costPrice = Number(product.cost_price);
      const lineTotal = roundMoney(sellPrice * qty);
      const lineCost = roundMoney(costPrice * qty);
      total = roundMoney(total + lineTotal);
      costTotal = roundMoney(costTotal + lineCost);

      resolvedItems.push({
        product_id: product.id,
        product_name: product.name,
        qty,
        sell_price: sellPrice,
        cost_price: costPrice,
        line_total: lineTotal,
        line_profit: roundMoney(lineTotal - lineCost),
      });
    }

    const saleRes = await client.query<{ id: number }>(
      'INSERT INTO sales (total, cost_total, payment_type, notes) VALUES ($1, $2, $3, $4) RETURNING id',
      [total, costTotal, payment_type, notes?.trim() || null]
    );
    const saleId = saleRes.rows[0].id;

    for (const item of resolvedItems) {
      await client.query(
        `INSERT INTO sale_items (sale_id, product_id, product_name, qty, sell_price, cost_price)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [saleId, item.product_id, item.product_name, item.qty, item.sell_price, item.cost_price]
      );
      await client.query(
        'UPDATE products SET stock = stock - $1, updated_at = NOW() WHERE id = $2',
        [Math.round(item.qty * 10000) / 10000, item.product_id]
      );
    }

    return {
      sale_id: saleId,
      total,
      cost_total: costTotal,
      profit: roundMoney(total - costTotal),
      items: resolvedItems,
    };
  });
}

export async function getSales(options: {
  limit?: number;
  date?: string;
  period?: 'today' | 'week' | 'month';
  payment_type?: string;
} = {}) {
  let sql = `
    SELECT s.id, s.total, s.cost_total, s.payment_type, s.notes, s.created_at,
           (s.total - s.cost_total) AS profit
    FROM sales s
  `;
  const params: unknown[] = [];
  const conditions: string[] = [];

  if (options.date) {
    const startUtc = localDayStartToUtc(options.date);
    const endUtc = localDayStartToUtc(addDaysToDateStr(options.date, 1));
    params.push(startUtc, endUtc);
    conditions.push(`s.created_at >= $${params.length - 1} AND s.created_at < $${params.length}`);
  } else if (options.period) {
    const { startUtc } = getPeriodBounds(options.period);
    params.push(startUtc);
    conditions.push(`s.created_at >= $${params.length}`);
  }

  if (options.payment_type) {
    params.push(options.payment_type);
    conditions.push(`s.payment_type = $${params.length}`);
  }

  if (conditions.length) {
    sql += ' WHERE ' + conditions.join(' AND ');
  }

  sql += ' ORDER BY s.created_at DESC, s.id DESC';
  if (options.limit) {
    params.push(options.limit);
    sql += ` LIMIT $${params.length}`;
  }

  const salesRes = await query<{
    id: number;
    total: number;
    cost_total: number;
    payment_type: string;
    notes: string | null;
    created_at: string;
    profit: number;
  }>(sql, params);

  const sales = salesRes.rows;
  if (!sales.length) return [];

  const saleIds = sales.map(s => s.id);
  const itemsRes = await query<{ sale_id: number }>(
    'SELECT * FROM sale_items WHERE sale_id = ANY($1::int[]) ORDER BY id',
    [saleIds]
  );

  const itemsBySale = new Map<number, typeof itemsRes.rows>();
  for (const item of itemsRes.rows) {
    const list = itemsBySale.get(item.sale_id) || [];
    list.push(item);
    itemsBySale.set(item.sale_id, list);
  }

  return sales.map(s => ({
    ...s,
    profit: roundMoney(Number(s.profit)),
    items: itemsBySale.get(s.id) || [],
  }));
}

export async function getSaleById(id: number) {
  const saleRes = await query<{
    id: number;
    total: number;
    cost_total: number;
    payment_type: string;
    notes: string | null;
    created_at: string;
  }>('SELECT * FROM sales WHERE id = $1', [id]);
  const sale = saleRes.rows[0];
  if (!sale) return null;

  const itemsRes = await query('SELECT * FROM sale_items WHERE sale_id = $1 ORDER BY id', [id]);
  return {
    ...sale,
    profit: roundMoney(Number(sale.total) - Number(sale.cost_total)),
    items: itemsRes.rows,
  };
}
