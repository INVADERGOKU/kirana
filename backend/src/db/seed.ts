import { query, withTransaction } from './connection';
import { runMigrations } from './migrations';

export async function seedDemo(): Promise<void> {
  await runMigrations();

  const existingRes = await query<{ c: number }>('SELECT COUNT(*) as c FROM products');
  const existing = Number(existingRes.rows[0]?.c || 0);
  if (existing > 0) {
    console.log('⚠️  Database already has data. Skipping seed.');
    return;
  }

  await withTransaction(async (client) => {
    const s1 = await client.query<{ id: number }>(
      'INSERT INTO suppliers (name, phone, notes) VALUES ($1, $2, $3) RETURNING id',
      ['ABC Distributors', '9876543210', 'Main grocery supplier']
    );
    const s2 = await client.query<{ id: number }>(
      'INSERT INTO suppliers (name, phone, notes) VALUES ($1, $2, $3) RETURNING id',
      ['Beverages Hub', '9123456780', 'Cold drinks and beverages']
    );
    const s3 = await client.query<{ id: number }>(
      'INSERT INTO suppliers (name, phone, notes) VALUES ($1, $2, $3) RETURNING id',
      ['HomeClean Supply', '9988776655', 'Household and personal care products']
    );

    const s1Id = s1.rows[0].id;
    const s2Id = s2.rows[0].id;
    const s3Id = s3.rows[0].id;

    // [name, category, brand, size_variant, sell_price, cost_price, stock, low_stock, supplier_id]
    const demoProducts: [string, string, string, string, number, number, number, number, number][] = [
      ['Tata Salt', 'Grocery', 'Tata', '1kg', 28, 24, 20, 5, s1Id],
      ['Aashirvaad Atta', 'Grocery', 'Aashirvaad', '5kg', 285, 260, 12, 4, s1Id],
      ['Fortune Sunflower Oil', 'Grocery', 'Fortune', '1L', 145, 132, 14, 4, s1Id],
      ['Parle-G', 'Biscuits', 'Parle', '250g', 10, 8, 35, 10, s1Id],
      ['Maggi Noodles', 'Instant Food', 'Maggi', '70g', 14, 11, 40, 10, s1Id],
      ['Britannia Good Day', 'Biscuits', 'Britannia', '200g', 35, 29, 18, 6, s1Id],
      ['Coca-Cola', 'Beverages', 'Coca-Cola', '750ml', 40, 32, 16, 5, s2Id],
      ['Pepsi', 'Beverages', 'PepsiCo', '750ml', 40, 31, 11, 5, s2Id],
      ['Surf Excel', 'Household', 'HUL', '500g', 105, 92, 7, 3, s3Id],
      ['Vim Dishwash Bar', 'Household', 'HUL', '200g', 20, 15, 9, 3, s3Id],
      ['Colgate Toothpaste', 'Personal Care', 'Colgate', '100g', 62, 52, 10, 3, s3Id],
      ['Lux Soap', 'Personal Care', 'HUL', '100g', 38, 31, 8, 3, s3Id],
      ['Clinic Plus Shampoo', 'Personal Care', 'HUL', '175ml', 85, 72, 6, 2, s3Id],
      ['Dettol Handwash', 'Personal Care', 'Dettol', '200ml', 75, 63, 4, 2, s3Id],
      ['Nescafé Classic', 'Beverages', 'Nestlé', '50g', 155, 137, 2, 3, s2Id],
    ];

    for (const p of demoProducts) {
      const [name, category, brand, size_variant, sell_price, cost_price, stock, low_stock, supplier_id] = p;
      const res = await client.query<{ id: number }>(
        `INSERT INTO products (name, category, brand, size_variant, sell_price, cost_price, stock, low_stock_threshold, default_supplier_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id`,
        [name, category, brand, size_variant, sell_price, cost_price, stock, low_stock, supplier_id]
      );
      await client.query(
        'INSERT INTO supplier_products (supplier_id, product_id) VALUES ($1, $2) ON CONFLICT (supplier_id, product_id) DO NOTHING',
        [supplier_id, res.rows[0].id]
      );
    }

    console.log(`✅ Seeded ${demoProducts.length} demo products and 3 suppliers`);
  });
}

if (require.main === module) {
  seedDemo()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
