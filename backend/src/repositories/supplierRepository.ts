import { getDb } from '../db/connection';
import { Supplier } from '../types';

export function getAllSuppliers(): Supplier[] {
  const db = getDb();
  return db.prepare('SELECT * FROM suppliers ORDER BY name').all() as Supplier[];
}

export function getSupplierById(id: number): Supplier | undefined {
  const db = getDb();
  return db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id) as Supplier | undefined;
}

export function createSupplier(data: { name: string; phone?: string; notes?: string }): number {
  const db = getDb();
  const result = db.prepare(
    'INSERT INTO suppliers (name, phone, notes) VALUES (?, ?, ?)'
  ).run(data.name, data.phone || null, data.notes || null);
  return result.lastInsertRowid as number;
}

export function updateSupplier(id: number, data: { name: string; phone?: string; notes?: string }): void {
  const db = getDb();
  db.prepare(
    'UPDATE suppliers SET name = ?, phone = ?, notes = ? WHERE id = ?'
  ).run(data.name, data.phone || null, data.notes || null, id);
}

export function deleteSupplier(id: number): void {
  const db = getDb();
  db.prepare('DELETE FROM suppliers WHERE id = ?').run(id);
}

export function getSupplierWithProducts(supplierId: number) {
  const db = getDb();
  const supplier = getSupplierById(supplierId);
  if (!supplier) return null;

  const products = db.prepare(
    `SELECT p.* FROM products p
     JOIN supplier_products sp ON sp.product_id = p.id
     WHERE sp.supplier_id = ? AND p.active = 1
     ORDER BY p.name`
  ).all(supplierId);

  return { ...supplier, products };
}

export function getAllSuppliersWithProducts() {
  const db = getDb();
  const suppliers = getAllSuppliers();
  return suppliers.map(s => {
    const products = db.prepare(
      `SELECT p.id, p.name, p.category, p.sell_price, p.cost_price, p.stock
       FROM products p
       JOIN supplier_products sp ON sp.product_id = p.id
       WHERE sp.supplier_id = ? AND p.active = 1
       ORDER BY p.name`
    ).all(s.id);
    return { ...s, products };
  });
}

export function linkProductToSupplier(supplierId: number, productId: number): void {
  const db = getDb();
  db.prepare('INSERT OR IGNORE INTO supplier_products (supplier_id, product_id) VALUES (?, ?)')
    .run(supplierId, productId);
}

export function unlinkProductFromSupplier(supplierId: number, productId: number): void {
  const db = getDb();
  db.prepare('DELETE FROM supplier_products WHERE supplier_id = ? AND product_id = ?')
    .run(supplierId, productId);
}
