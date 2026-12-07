import { isCustomPool, withTransaction } from './connection';

let migrationsDone = false;

export async function runMigrations(): Promise<void> {
  if (migrationsDone) return;
  await withTransaction(async (client) => {
    if (!isCustomPool()) {
      await client.query('SELECT pg_advisory_xact_lock(72839100)');
    }
    await client.query(`
    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      shop_name TEXT NOT NULL DEFAULT 'Shree Kirana Store',
      owner_pin TEXT NOT NULL DEFAULT '1234',
      currency TEXT NOT NULL DEFAULT 'INR',
      low_stock_default INTEGER NOT NULL DEFAULT 5,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );

    INSERT INTO settings (id, shop_name, owner_pin, currency, low_stock_default)
    VALUES (1, 'Shree Kirana Store', '1234', 'INR', 5)
    ON CONFLICT (id) DO NOTHING;

    CREATE TABLE IF NOT EXISTS suppliers (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT,
      notes TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS products (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'General',
      brand TEXT,
      size_variant TEXT,
      barcode TEXT,
      sell_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
      cost_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
      stock NUMERIC(12, 4) NOT NULL DEFAULT 0,
      low_stock_threshold NUMERIC(12, 4) NOT NULL DEFAULT 5,
      default_supplier_id INTEGER REFERENCES suppliers(id) ON DELETE SET NULL,
      active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS supplier_products (
      id SERIAL PRIMARY KEY,
      supplier_id INTEGER NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      UNIQUE(supplier_id, product_id)
    );

    CREATE TABLE IF NOT EXISTS sales (
      id SERIAL PRIMARY KEY,
      total NUMERIC(12, 2) NOT NULL DEFAULT 0,
      cost_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
      payment_type TEXT NOT NULL DEFAULT 'cash',
      notes TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS sale_items (
      id SERIAL PRIMARY KEY,
      sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id),
      product_name TEXT NOT NULL,
      qty NUMERIC(12, 4) NOT NULL,
      sell_price NUMERIC(12, 2) NOT NULL,
      cost_price NUMERIC(12, 2) NOT NULL
    );

    CREATE TABLE IF NOT EXISTS purchases (
      id SERIAL PRIMARY KEY,
      supplier_id INTEGER REFERENCES suppliers(id) ON DELETE SET NULL,
      notes TEXT,
      total NUMERIC(12, 2) NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS purchase_items (
      id SERIAL PRIMARY KEY,
      purchase_id INTEGER NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id),
      product_name TEXT NOT NULL,
      qty NUMERIC(12, 4) NOT NULL,
      cost_price NUMERIC(12, 2) NOT NULL
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      amount NUMERIC(12, 2) NOT NULL,
      category TEXT NOT NULL DEFAULT 'Other',
      notes TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_products_name ON products(name);
    CREATE INDEX IF NOT EXISTS idx_products_barcode ON products(barcode);
    CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
    CREATE INDEX IF NOT EXISTS idx_sales_created ON sales(created_at);
    CREATE INDEX IF NOT EXISTS idx_sale_items_sale ON sale_items(sale_id);
    CREATE INDEX IF NOT EXISTS idx_sale_items_product ON sale_items(product_id);
    CREATE INDEX IF NOT EXISTS idx_purchase_items_purchase ON purchase_items(purchase_id);
    CREATE INDEX IF NOT EXISTS idx_purchases_created ON purchases(created_at);
    CREATE INDEX IF NOT EXISTS idx_expenses_created ON expenses(created_at);
  `);
  });

  migrationsDone = true;
  console.log('✅ Migrations complete');
}
