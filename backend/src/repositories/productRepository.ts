import { getDb } from '../db/connection';
import { createError } from '../middleware/errorHandler';
import { Product } from '../types';

export function getDefaultLowStockThreshold(): number {
  const db = getDb();
  const row = db.prepare('SELECT low_stock_default FROM settings WHERE id = 1').get() as
    { low_stock_default?: number } | undefined;
  return typeof row?.low_stock_default === 'number' ? row.low_stock_default : 5;
}

function assertUniqueBarcode(barcode: string | undefined | null, excludeProductId?: number): string | null {
  const code = barcode?.trim() || null;
  if (!code) return null;
  const db = getDb();
  const existing = (excludeProductId
    ? db.prepare('SELECT id, name FROM products WHERE barcode = ? AND active = 1 AND id != ?').get(code, excludeProductId)
    : db.prepare('SELECT id, name FROM products WHERE barcode = ? AND active = 1').get(code)) as
    { id: number; name: string } | undefined;

  if (existing) {
    throw createError(`Barcode "${code}" is already assigned to "${existing.name}".`, 400);
  }
  return code;
}

export function getAllProducts(): Product[] {
  const db = getDb();
  return db.prepare(
    `SELECT p.*, s.name as supplier_name 
     FROM products p
     LEFT JOIN suppliers s ON s.id = p.default_supplier_id
     WHERE p.active = 1
     ORDER BY p.name`
  ).all() as Product[];
}

export function getProductById(id: number): Product | undefined {
  const db = getDb();
  return db.prepare('SELECT * FROM products WHERE id = ? AND active = 1').get(id) as Product | undefined;
}

export function createProduct(data: {
  name: string;
  category: string;
  brand?: string | null;
  size_variant?: string | null;
  barcode?: string | null;
  sell_price: number;
  cost_price: number;
  stock: number;
  low_stock_threshold?: number;
  default_supplier_id?: number | null;
}): number {
  const db = getDb();
  const cleanBarcode = assertUniqueBarcode(data.barcode);
  const lowStockThreshold = data.low_stock_threshold ?? getDefaultLowStockThreshold();

  const result = db.prepare(
    `INSERT INTO products (name, category, brand, size_variant, barcode, sell_price, cost_price, stock, low_stock_threshold, default_supplier_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    data.name.trim(),
    data.category || 'General',
    data.brand?.trim() || null,
    data.size_variant?.trim() || null,
    cleanBarcode,
    data.sell_price,
    data.cost_price,
    data.stock,
    lowStockThreshold,
    data.default_supplier_id || null
  );

  // If supplier provided, link it
  if (data.default_supplier_id) {
    db.prepare('INSERT OR IGNORE INTO supplier_products (supplier_id, product_id) VALUES (?, ?)')
      .run(data.default_supplier_id, result.lastInsertRowid);
  }

  return result.lastInsertRowid as number;
}

export function updateProduct(id: number, data: {
  name: string;
  category: string;
  brand?: string | null;
  size_variant?: string | null;
  barcode?: string | null;
  sell_price: number;
  cost_price: number;
  stock: number;
  low_stock_threshold: number;
  default_supplier_id?: number | null;
}): void {
  const db = getDb();
  const cleanBarcode = assertUniqueBarcode(data.barcode, id);

  db.prepare(
    `UPDATE products SET
      name = ?, category = ?, brand = ?, size_variant = ?, barcode = ?,
      sell_price = ?, cost_price = ?, stock = ?, low_stock_threshold = ?,
      default_supplier_id = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ? AND active = 1`
  ).run(
    data.name.trim(),
    data.category,
    data.brand?.trim() || null,
    data.size_variant?.trim() || null,
    cleanBarcode,
    data.sell_price,
    data.cost_price,
    data.stock,
    data.low_stock_threshold,
    data.default_supplier_id || null,
    id
  );

  if (data.default_supplier_id) {
    db.prepare('INSERT OR IGNORE INTO supplier_products (supplier_id, product_id) VALUES (?, ?)')
      .run(data.default_supplier_id, id);
  }
}

export function setProductBarcode(id: number, barcode: string): Product | undefined {
  const db = getDb();
  const existing = getProductById(id);
  if (!existing) {
    throw createError('Product not found.', 404);
  }
  const cleanBarcode = assertUniqueBarcode(barcode, id);
  db.prepare('UPDATE products SET barcode = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND active = 1')
    .run(cleanBarcode, id);
  return getProductById(id);
}

export function deleteProduct(id: number): void {
  const db = getDb();
  db.prepare('UPDATE products SET active = 0 WHERE id = ?').run(id);
}

export function getLowStockProducts(): Product[] {
  const db = getDb();
  return db.prepare(
    `SELECT * FROM products
     WHERE active = 1 AND stock <= low_stock_threshold
     ORDER BY (stock - low_stock_threshold) ASC`
  ).all() as Product[];
}

export function getProductByBarcode(barcode: string): Product | undefined {
  const db = getDb();
  return db.prepare('SELECT * FROM products WHERE barcode = ? AND active = 1').get(barcode.trim()) as Product | undefined;
}

export function bulkImportProducts(products: Array<{
  name: string;
  category: string;
  brand?: string;
  size_variant?: string;
  barcode?: string;
  sell_price: number;
  cost_price: number;
  stock: number;
  low_stock_threshold?: number;
}>): number {
  const db = getDb();
  const defaultThreshold = getDefaultLowStockThreshold();

  const findByBarcode = db.prepare('SELECT id FROM products WHERE barcode = ? AND active = 1');
  const updateExisting = db.prepare(
    `UPDATE products SET
       name = ?, category = ?, brand = ?, size_variant = ?,
       sell_price = ?, cost_price = ?, stock = ?, low_stock_threshold = ?,
       updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`
  );
  const insert = db.prepare(
    `INSERT INTO products (name, category, brand, size_variant, barcode, sell_price, cost_price, stock, low_stock_threshold)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const tx = db.transaction((items: typeof products) => {
    let processed = 0;
    for (const p of items) {
      const code = p.barcode?.trim() || null;
      const threshold = p.low_stock_threshold ?? defaultThreshold;
      const existing = code ? (findByBarcode.get(code) as { id: number } | undefined) : undefined;
      if (existing) {
        updateExisting.run(
          p.name.trim(), p.category || 'General', p.brand?.trim() || null, p.size_variant?.trim() || null,
          p.sell_price, p.cost_price, p.stock, threshold, existing.id
        );
      } else {
        insert.run(
          p.name.trim(), p.category || 'General', p.brand?.trim() || null, p.size_variant?.trim() || null,
          code, p.sell_price, p.cost_price, p.stock, threshold
        );
      }
      processed++;
    }
    return processed;
  });

  return tx(products) as number;
}
