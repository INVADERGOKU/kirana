import { query } from '../db/connection';
import { Product, Supplier } from '../types';

export async function getAllSuppliers(): Promise<Supplier[]> {
  const res = await query<Supplier>('SELECT * FROM suppliers ORDER BY name');
  return res.rows;
}

export async function getSupplierById(id: number): Promise<Supplier | undefined> {
  const res = await query<Supplier>('SELECT * FROM suppliers WHERE id = $1', [id]);
  return res.rows[0];
}

export async function createSupplier(data: { name: string; phone?: string; notes?: string }): Promise<number> {
  const res = await query<{ id: number }>(
    'INSERT INTO suppliers (name, phone, notes) VALUES ($1, $2, $3) RETURNING id',
    [data.name.trim(), data.phone?.trim() || null, data.notes?.trim() || null]
  );
  return res.rows[0].id;
}

export async function updateSupplier(id: number, data: { name: string; phone?: string; notes?: string }): Promise<void> {
  await query(
    'UPDATE suppliers SET name = $1, phone = $2, notes = $3 WHERE id = $4',
    [data.name.trim(), data.phone?.trim() || null, data.notes?.trim() || null, id]
  );
}

export async function deleteSupplier(id: number): Promise<void> {
  await query('DELETE FROM suppliers WHERE id = $1', [id]);
}

export async function getSupplierWithProducts(supplierId: number) {
  const supplier = await getSupplierById(supplierId);
  if (!supplier) return null;

  const productsRes = await query<Product>(
    `SELECT p.id, p.name, p.category, p.brand, p.size_variant, p.barcode,
            p.sell_price, p.cost_price, p.stock, p.low_stock_threshold,
            p.default_supplier_id, CASE WHEN p.active THEN 1 ELSE 0 END AS active,
            p.created_at, p.updated_at
     FROM products p
     JOIN supplier_products sp ON sp.product_id = p.id
     WHERE sp.supplier_id = $1 AND p.active = TRUE
     ORDER BY p.name`,
    [supplierId]
  );

  return { ...supplier, products: productsRes.rows };
}

export async function getAllSuppliersWithProducts() {
  const suppliers = await getAllSuppliers();
  if (!suppliers.length) return [];

  const linkedRes = await query<{
    supplier_id: number;
    id: number;
    name: string;
    category: string;
    sell_price: number;
    cost_price: number;
    stock: number;
  }>(
    `SELECT sp.supplier_id, p.id, p.name, p.category, p.sell_price, p.cost_price, p.stock
     FROM products p
     JOIN supplier_products sp ON sp.product_id = p.id
     WHERE p.active = TRUE
     ORDER BY p.name`
  );

  const bySupplier = new Map<number, typeof linkedRes.rows>();
  for (const row of linkedRes.rows) {
    const list = bySupplier.get(row.supplier_id) || [];
    list.push(row);
    bySupplier.set(row.supplier_id, list);
  }

  return suppliers.map(s => ({
    ...s,
    products: (bySupplier.get(s.id) || []).map(({ supplier_id: _sid, ...p }) => p),
  }));
}

export async function linkProductToSupplier(supplierId: number, productId: number): Promise<void> {
  await query(
    'INSERT INTO supplier_products (supplier_id, product_id) VALUES ($1, $2) ON CONFLICT (supplier_id, product_id) DO NOTHING',
    [supplierId, productId]
  );
}

export async function unlinkProductFromSupplier(supplierId: number, productId: number): Promise<void> {
  await query(
    'DELETE FROM supplier_products WHERE supplier_id = $1 AND product_id = $2',
    [supplierId, productId]
  );
}
