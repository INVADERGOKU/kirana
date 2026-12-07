import { DbClient, query, withTransaction } from '../db/connection';
import { createError } from '../middleware/errorHandler';
import { Product } from '../types';

const PRODUCT_SELECT = `
  p.id, p.name, p.category, p.brand, p.size_variant, p.barcode,
  p.sell_price, p.cost_price, p.stock, p.low_stock_threshold,
  p.default_supplier_id,
  CASE WHEN p.active THEN 1 ELSE 0 END AS active,
  p.created_at, p.updated_at
`;

export async function getDefaultLowStockThreshold(): Promise<number> {
  const res = await query<{ low_stock_default: number }>(
    'SELECT low_stock_default FROM settings WHERE id = 1'
  );
  const val = res.rows[0]?.low_stock_default;
  return typeof val === 'number' ? val : 5;
}

async function assertUniqueBarcode(
  barcode: string | undefined | null,
  excludeProductId?: number,
  db: DbClient = { query }
): Promise<string | null> {
  const code = barcode?.trim() || null;
  if (!code) return null;

  const res = excludeProductId
    ? await db.query<{ id: number; name: string }>(
        'SELECT id, name FROM products WHERE barcode = $1 AND active = TRUE AND id != $2',
        [code, excludeProductId]
      )
    : await db.query<{ id: number; name: string }>(
        'SELECT id, name FROM products WHERE barcode = $1 AND active = TRUE',
        [code]
      );

  const existing = res.rows[0];
  if (existing) {
    throw createError(`Barcode "${code}" is already assigned to "${existing.name}".`, 400);
  }
  return code;
}

export async function getAllProducts(): Promise<Product[]> {
  const res = await query<Product>(
    `SELECT ${PRODUCT_SELECT}, s.name AS supplier_name
     FROM products p
     LEFT JOIN suppliers s ON s.id = p.default_supplier_id
     WHERE p.active = TRUE
     ORDER BY p.name`
  );
  return res.rows;
}

export async function getProductById(id: number): Promise<Product | undefined> {
  const res = await query<Product>(
    `SELECT ${PRODUCT_SELECT} FROM products p WHERE p.id = $1 AND p.active = TRUE`,
    [id]
  );
  return res.rows[0];
}

export async function createProduct(data: {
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
}): Promise<number> {
  const cleanBarcode = await assertUniqueBarcode(data.barcode);
  const lowStockThreshold = data.low_stock_threshold ?? (await getDefaultLowStockThreshold());

  const res = await query<{ id: number }>(
    `INSERT INTO products (name, category, brand, size_variant, barcode, sell_price, cost_price, stock, low_stock_threshold, default_supplier_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING id`,
    [
      data.name.trim(),
      data.category || 'General',
      data.brand?.trim() || null,
      data.size_variant?.trim() || null,
      cleanBarcode,
      data.sell_price,
      data.cost_price,
      data.stock,
      lowStockThreshold,
      data.default_supplier_id || null,
    ]
  );

  const productId = res.rows[0].id;

  if (data.default_supplier_id) {
    await query(
      'INSERT INTO supplier_products (supplier_id, product_id) VALUES ($1, $2) ON CONFLICT (supplier_id, product_id) DO NOTHING',
      [data.default_supplier_id, productId]
    );
  }

  return productId;
}

export async function updateProduct(id: number, data: {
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
}): Promise<void> {
  const cleanBarcode = await assertUniqueBarcode(data.barcode, id);

  await query(
    `UPDATE products SET
      name = $1, category = $2, brand = $3, size_variant = $4, barcode = $5,
      sell_price = $6, cost_price = $7, stock = $8, low_stock_threshold = $9,
      default_supplier_id = $10, updated_at = NOW()
     WHERE id = $11 AND active = TRUE`,
    [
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
      id,
    ]
  );

  if (data.default_supplier_id) {
    await query(
      'INSERT INTO supplier_products (supplier_id, product_id) VALUES ($1, $2) ON CONFLICT (supplier_id, product_id) DO NOTHING',
      [data.default_supplier_id, id]
    );
  }
}

export async function setProductBarcode(id: number, barcode: string): Promise<Product | undefined> {
  const existing = await getProductById(id);
  if (!existing) {
    throw createError('Product not found.', 404);
  }
  const cleanBarcode = await assertUniqueBarcode(barcode, id);
  await query(
    'UPDATE products SET barcode = $1, updated_at = NOW() WHERE id = $2 AND active = TRUE',
    [cleanBarcode, id]
  );
  return getProductById(id);
}

export async function deleteProduct(id: number): Promise<void> {
  await query('UPDATE products SET active = FALSE WHERE id = $1', [id]);
}

export async function getLowStockProducts(): Promise<Product[]> {
  const res = await query<Product>(
    `SELECT ${PRODUCT_SELECT}
     FROM products p
     WHERE p.active = TRUE AND p.stock <= p.low_stock_threshold
     ORDER BY (p.stock - p.low_stock_threshold) ASC`
  );
  return res.rows;
}

export async function getProductByBarcode(barcode: string): Promise<Product | undefined> {
  const res = await query<Product>(
    `SELECT ${PRODUCT_SELECT} FROM products p WHERE p.barcode = $1 AND p.active = TRUE`,
    [barcode.trim()]
  );
  return res.rows[0];
}

export async function bulkImportProducts(products: Array<{
  name: string;
  category: string;
  brand?: string;
  size_variant?: string;
  barcode?: string;
  sell_price: number;
  cost_price: number;
  stock: number;
  low_stock_threshold?: number;
}>): Promise<number> {
  const defaultThreshold = await getDefaultLowStockThreshold();

  return withTransaction(async (client) => {
    let processed = 0;
    for (const p of products) {
      const code = p.barcode?.trim() || null;
      const threshold = p.low_stock_threshold ?? defaultThreshold;
      const existing = code
        ? await client.query<{ id: number }>(
            'SELECT id FROM products WHERE barcode = $1 AND active = TRUE',
            [code]
          )
        : null;

      if (existing?.rows[0]) {
        await client.query(
          `UPDATE products SET
             name = $1, category = $2, brand = $3, size_variant = $4,
             sell_price = $5, cost_price = $6, stock = $7, low_stock_threshold = $8,
             updated_at = NOW()
           WHERE id = $9`,
          [
            p.name.trim(),
            p.category || 'General',
            p.brand?.trim() || null,
            p.size_variant?.trim() || null,
            p.sell_price,
            p.cost_price,
            p.stock,
            threshold,
            existing.rows[0].id,
          ]
        );
      } else {
        await client.query(
          `INSERT INTO products (name, category, brand, size_variant, barcode, sell_price, cost_price, stock, low_stock_threshold)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            p.name.trim(),
            p.category || 'General',
            p.brand?.trim() || null,
            p.size_variant?.trim() || null,
            code,
            p.sell_price,
            p.cost_price,
            p.stock,
            threshold,
          ]
        );
      }
      processed++;
    }
    return processed;
  });
}
