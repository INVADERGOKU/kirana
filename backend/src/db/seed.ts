import { getDb } from './connection';
import { runMigrations } from './migrations';

export function seedDemo() {
  const db = getDb();
  runMigrations();

  const existing = (db.prepare('SELECT COUNT(*) as c FROM products').get() as { c: number }).c;
  if (existing > 0) {
    console.log('⚠️  Database already has data. Skipping seed.');
    return;
  }

  // Insert demo suppliers
  const insertSupplier = db.prepare(
    'INSERT INTO suppliers (name, phone, notes) VALUES (?, ?, ?)'
  );
  const s1 = insertSupplier.run('ABC Distributors', '9876543210', 'Main grocery supplier');
  const s2 = insertSupplier.run('Beverages Hub', '9123456780', 'Cold drinks and beverages');
  const s3 = insertSupplier.run('HomeClean Supply', '9988776655', 'Household and personal care products');

  // Insert demo products
  // [name, category, brand, size_variant, sell_price, cost_price, stock, low_stock, supplier_id]
  const demoProducts: [string, string, string, string, number, number, number, number, number][] = [
    ['Tata Salt', 'Grocery', 'Tata', '1kg', 28, 24, 20, 5, s1.lastInsertRowid as number],
    ['Aashirvaad Atta', 'Grocery', 'Aashirvaad', '5kg', 285, 260, 12, 4, s1.lastInsertRowid as number],
    ['Fortune Sunflower Oil', 'Grocery', 'Fortune', '1L', 145, 132, 14, 4, s1.lastInsertRowid as number],
    ['Parle-G', 'Biscuits', 'Parle', '250g', 10, 8, 35, 10, s1.lastInsertRowid as number],
    ['Maggi Noodles', 'Instant Food', 'Maggi', '70g', 14, 11, 40, 10, s1.lastInsertRowid as number],
    ['Britannia Good Day', 'Biscuits', 'Britannia', '200g', 35, 29, 18, 6, s1.lastInsertRowid as number],
    ['Coca-Cola', 'Beverages', 'Coca-Cola', '750ml', 40, 32, 16, 5, s2.lastInsertRowid as number],
    ['Pepsi', 'Beverages', 'PepsiCo', '750ml', 40, 31, 11, 5, s2.lastInsertRowid as number],
    ['Surf Excel', 'Household', 'HUL', '500g', 105, 92, 7, 3, s3.lastInsertRowid as number],
    ['Vim Dishwash Bar', 'Household', 'HUL', '200g', 20, 15, 9, 3, s3.lastInsertRowid as number],
    ['Colgate Toothpaste', 'Personal Care', 'Colgate', '100g', 62, 52, 10, 3, s3.lastInsertRowid as number],
    ['Lux Soap', 'Personal Care', 'HUL', '100g', 38, 31, 8, 3, s3.lastInsertRowid as number],
    ['Clinic Plus Shampoo', 'Personal Care', 'HUL', '175ml', 85, 72, 6, 2, s3.lastInsertRowid as number],
    ['Dettol Handwash', 'Personal Care', 'Dettol', '200ml', 75, 63, 4, 2, s3.lastInsertRowid as number],
    ['Nescafé Classic', 'Beverages', 'Nestlé', '50g', 155, 137, 2, 3, s2.lastInsertRowid as number],
  ];

  const insertProduct = db.prepare(
    `INSERT INTO products (name, category, brand, size_variant, sell_price, cost_price, stock, low_stock_threshold, default_supplier_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const insertSupplierProduct = db.prepare(
    'INSERT OR IGNORE INTO supplier_products (supplier_id, product_id) VALUES (?, ?)'
  );

  const seedTx = db.transaction(() => {
    for (const p of demoProducts) {
      const [name, category, brand, size_variant, sell_price, cost_price, stock, low_stock, supplier_id] = p;
      const result = insertProduct.run(name, category, brand, size_variant, sell_price, cost_price, stock, low_stock, supplier_id);
      insertSupplierProduct.run(supplier_id, result.lastInsertRowid);
    }
  });

  seedTx();
  console.log(`✅ Seeded ${demoProducts.length} demo products and 3 suppliers`);
}

// Allow running directly
if (require.main === module) {
  seedDemo();
  process.exit(0);
}
