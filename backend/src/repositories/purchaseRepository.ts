import { getDb } from '../db/connection';
import { createError } from '../middleware/errorHandler';

interface PurchaseItemInput {
  product_id: number;
  qty: number;
  cost_price: number;
}

const roundMoney = (n: number) => Math.round(n * 100) / 100;

export function recordPurchase(
  items: PurchaseItemInput[],
  supplier_id?: number | null,
  notes?: string
) {
  const db = getDb();

  const tx = db.transaction(() => {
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
      const product = db.prepare('SELECT * FROM products WHERE id = ? AND active = 1').get(item.product_id) as
        { id: number; name: string; stock: number } | undefined;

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

      const oldStock = runningStock.get(product.id) ?? product.stock;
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

    // Create purchase record
    const purchaseResult = db.prepare(
      'INSERT INTO purchases (supplier_id, notes, total) VALUES (?, ?, ?)'
    ).run(supplier_id || null, notes?.trim() || null, total);

    const purchaseId = purchaseResult.lastInsertRowid as number;

    // Insert purchase items and increase stock
    const insertItem = db.prepare(
      `INSERT INTO purchase_items (purchase_id, product_id, product_name, qty, cost_price)
       VALUES (?, ?, ?, ?, ?)`
    );
    const increaseStock = db.prepare(
      `UPDATE products SET
         stock = ROUND(stock + ?, 4),
         cost_price = ?,
         updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`
    );

    for (const item of resolvedItems) {
      insertItem.run(purchaseId, item.product_id, item.product_name, item.qty, item.cost_price);
      increaseStock.run(item.qty, item.cost_price, item.product_id);
    }

    // Link products to supplier
    if (supplier_id) {
      const linkProduct = db.prepare(
        'INSERT OR IGNORE INTO supplier_products (supplier_id, product_id) VALUES (?, ?)'
      );
      for (const item of resolvedItems) {
        linkProduct.run(supplier_id, item.product_id);
      }
    }

    return {
      purchase_id: purchaseId,
      total,
      items: resolvedItems,
    };
  });

  return tx();
}

export function getPurchases(options: { limit?: number; supplier_id?: number } = {}) {
  const db = getDb();
  let query = `
    SELECT p.id, p.supplier_id, p.notes, p.total, p.created_at,
           s.name as supplier_name
    FROM purchases p
    LEFT JOIN suppliers s ON s.id = p.supplier_id
  `;
  const params: (string | number)[] = [];
  const conditions: string[] = [];

  if (options.supplier_id) {
    conditions.push('p.supplier_id = ?');
    params.push(options.supplier_id);
  }
  if (conditions.length) {
    query += ' WHERE ' + conditions.join(' AND ');
  }

  query += ' ORDER BY p.created_at DESC';
  if (options.limit) {
    query += ' LIMIT ?';
    params.push(options.limit);
  }

  const purchases = db.prepare(query).all(...params) as Array<{
    id: number; supplier_id: number | null; notes: string | null;
    total: number; created_at: string; supplier_name: string | null;
  }>;

  const getItems = db.prepare('SELECT * FROM purchase_items WHERE purchase_id = ?');

  return purchases.map(p => ({
    ...p,
    items: getItems.all(p.id),
  }));
}
