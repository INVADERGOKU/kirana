import { query, withTransaction } from '../db/connection';
import { createError } from '../middleware/errorHandler';

interface PurchaseItemInput {
  product_id: number;
  qty: number;
  cost_price: number;
}

const roundMoney = (n: number) => Math.round(n * 100) / 100;

export async function recordPurchase(
  items: PurchaseItemInput[],
  supplier_id?: number | null,
  notes?: string
) {
  return withTransaction(async (client) => {
    if (!items.length) {
      throw createError('No items in purchase.');
    }

    let total = 0;
    const runningStock = new Map<number, number>();
    const resolvedItems: Array<{
      product_id: number;
      product_name: string;
      qty: number;
      cost_price: number;
      old_stock: number;
      new_stock: number;
    }> = [];

    for (const item of items) {
      const prodRes = await client.query<{ id: number; name: string; stock: number }>(
        'SELECT id, name, stock FROM products WHERE id = $1 AND active = TRUE',
        [item.product_id]
      );
      const product = prodRes.rows[0];

      if (!product) {
        throw createError(`Product not found (ID: ${item.product_id}).`);
      }

      const qty = Number(item.qty);
      const costPrice = Number(item.cost_price);

      if (!Number.isFinite(qty) || qty <= 0) {
        throw createError(`Invalid quantity for ${product.name}.`);
      }
      if (!Number.isFinite(costPrice) || costPrice < 0) {
        throw createError(`Invalid price for ${product.name}.`);
      }

      const oldStock = runningStock.get(product.id) ?? Number(product.stock);
      const newStock = Math.round((oldStock + qty) * 10000) / 10000;
      runningStock.set(product.id, newStock);

      total = roundMoney(total + qty * costPrice);
      resolvedItems.push({
        product_id: product.id,
        product_name: product.name,
        qty,
        cost_price: costPrice,
        old_stock: oldStock,
        new_stock: newStock,
      });
    }

    const purchaseRes = await client.query<{ id: number }>(
      'INSERT INTO purchases (supplier_id, notes, total) VALUES ($1, $2, $3) RETURNING id',
      [supplier_id || null, notes?.trim() || null, total]
    );
    const purchaseId = purchaseRes.rows[0].id;

    for (const item of resolvedItems) {
      await client.query(
        `INSERT INTO purchase_items (purchase_id, product_id, product_name, qty, cost_price)
         VALUES ($1, $2, $3, $4, $5)`,
        [purchaseId, item.product_id, item.product_name, item.qty, item.cost_price]
      );
      await client.query(
        `UPDATE products SET
           stock = stock + $1,
           cost_price = $2,
           updated_at = NOW()
         WHERE id = $3`,
        [Math.round(item.qty * 10000) / 10000, item.cost_price, item.product_id]
      );
    }

    if (supplier_id) {
      for (const item of resolvedItems) {
        await client.query(
          'INSERT INTO supplier_products (supplier_id, product_id) VALUES ($1, $2) ON CONFLICT (supplier_id, product_id) DO NOTHING',
          [supplier_id, item.product_id]
        );
      }
    }

    return {
      purchase_id: purchaseId,
      total,
      items: resolvedItems,
    };
  });
}

export async function getPurchases(options: { limit?: number; supplier_id?: number } = {}) {
  let sql = `
    SELECT p.id, p.supplier_id, p.notes, p.total, p.created_at,
           s.name AS supplier_name
    FROM purchases p
    LEFT JOIN suppliers s ON s.id = p.supplier_id
  `;
  const params: unknown[] = [];
  const conditions: string[] = [];

  if (options.supplier_id) {
    params.push(options.supplier_id);
    conditions.push(`p.supplier_id = $${params.length}`);
  }
  if (conditions.length) {
    sql += ' WHERE ' + conditions.join(' AND ');
  }

  sql += ' ORDER BY p.created_at DESC, p.id DESC';
  if (options.limit) {
    params.push(options.limit);
    sql += ` LIMIT $${params.length}`;
  }

  const purchasesRes = await query<{
    id: number;
    supplier_id: number | null;
    notes: string | null;
    total: number;
    created_at: string;
    supplier_name: string | null;
  }>(sql, params);

  const purchases = purchasesRes.rows;
  if (!purchases.length) return [];

  const purchaseIds = purchases.map(p => p.id);
  const itemsRes = await query<{ purchase_id: number }>(
    'SELECT * FROM purchase_items WHERE purchase_id = ANY($1::int[]) ORDER BY id',
    [purchaseIds]
  );

  const itemsByPurchase = new Map<number, typeof itemsRes.rows>();
  for (const item of itemsRes.rows) {
    const list = itemsByPurchase.get(item.purchase_id) || [];
    list.push(item);
    itemsByPurchase.set(item.purchase_id, list);
  }

  return purchases.map(p => ({
    ...p,
    items: itemsByPurchase.get(p.id) || [],
  }));
}
