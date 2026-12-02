import { getDb } from '../db/connection';
import { Product } from '../types';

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
  brand?: string;
  size_variant?: string;
  barcode?: string;
  sell_price: number;
  cost_price: number;
  stock: number;
  low_stock_threshold: number;
  default_supplier_id?: number | null;
}): number {
  const db = getDb();
  const result = db.prepare(
    `INSERT INTO products (name, category, brand, size_variant, barcode, sell_price, cost_price, stock, low_stock_threshold, default_supplier_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    data.name,
    data.category || 'General',
    data.brand || null,
    data.size_variant || null,
    data.barcode || null,
    data.sell_price,
    data.cost_price,
    data.stock,
    data.low_stock_threshold,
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
  brand?: string;
  size_variant?: string;
  barcode?: string;
  sell_price: number;
  cost_price: number;
  stock: number;
  low_stock_threshold: number;
  default_supplier_id?: number | null;
}): void {
  const db = getDb();
  db.prepare(
    `UPDATE products SET
      name = ?, category = ?, brand = ?, size_variant = ?, barcode = ?,
      sell_price = ?, cost_price = ?, stock = ?, low_stock_threshold = ?,
      default_supplier_id = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ? AND active = 1`
  ).run(
    data.name,
    data.category,
    data.brand || null,
    data.size_variant || null,
    data.barcode || null,
    data.sell_price,
    data.cost_price,
    data.stock,
    data.low_stock_threshold,
    data.default_supplier_id || null,
    id
  );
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
  return db.prepare('SELECT * FROM products WHERE barcode = ? AND active = 1').get(barcode) as Product | undefined;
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
  low_stock_threshold: number;
}>): number {
  const db = getDb();
  const insert = db.prepare(
    `INSERT INTO products (name, category, brand, size_variant, barcode, sell_price, cost_price, stock, low_stock_threshold)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const tx = db.transaction((items: typeof products) => {
    for (const p of items) {
      insert.run(p.name, p.category || 'General', p.brand || null, p.size_variant || null,
        p.barcode || null, p.sell_price, p.cost_price, p.stock, p.low_stock_threshold || 5);
    }
    return items.length;
  });

  return tx(products) as number;
}
