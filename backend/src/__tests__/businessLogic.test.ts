import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';

// Use a dedicated test database
const testDbPath = path.resolve(__dirname, '../../test-kirana.db');
if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
process.env.DB_PATH = testDbPath;

import { getDb } from '../db/connection';
import { runMigrations } from '../db/migrations';
import { createProduct, getProductById } from '../repositories/productRepository';
import { completeSale } from '../repositories/saleRepository';
import { recordPurchase } from '../repositories/purchaseRepository';
import { getDashboard } from '../repositories/dashboardRepository';

runMigrations();

test('Final Acceptance Flow & Critical Business Logic', async (t) => {
  // Create Tata Salt 1kg: Cost ₹24, Selling ₹28, Stock 20
  const productId = createProduct({
    name: 'Tata Salt',
    category: 'Grocery',
    brand: 'Tata',
    size_variant: '1kg',
    sell_price: 28,
    cost_price: 24,
    stock: 20,
    low_stock_threshold: 5,
  });

  await t.test('1. Sale reduces stock and calculates profit correctly', () => {
    const res = completeSale([{ product_id: productId, qty: 2 }], 'cash');
    assert.equal(res.total, 56);
    assert.equal(res.cost_total, 48);
    assert.equal(res.profit, 8);

    const updated = getProductById(productId);
    assert.equal(updated?.stock, 18);
  });

  await t.test('2. Purchase increases stock and updates cost price', () => {
    const res = recordPurchase([{ product_id: productId, qty: 10, cost_price: 23.5 }]);
    assert.equal(res.total, 235);

    const updated = getProductById(productId);
    assert.equal(updated?.stock, 28);
    assert.equal(updated?.cost_price, 23.5);
  });

  await t.test('3. Second sale uses updated cost price and reduces stock', () => {
    const res = completeSale([{ product_id: productId, qty: 3 }], 'upi');
    assert.equal(res.total, 84);
    assert.equal(res.cost_total, 70.5); // 3 * 23.50
    assert.equal(res.profit, 13.5);

    const updated = getProductById(productId);
    assert.equal(updated?.stock, 25);
  });

  await t.test('4. Insufficient stock prevents sale and rolls back transaction', () => {
    const secondProductId = createProduct({
      name: 'Parle-G',
      category: 'Biscuits',
      sell_price: 10,
      cost_price: 8,
      stock: 5,
      low_stock_threshold: 2,
    });

    assert.throws(() => {
      completeSale([
        { product_id: secondProductId, qty: 2 },
        { product_id: productId, qty: 999 }, // exceeds stock of 25
      ], 'cash');
    }, /Only 25 of "Tata Salt" available/);

    // Verify rollback: secondProductId stock must remain 5
    const p2 = getProductById(secondProductId);
    assert.equal(p2?.stock, 5);
  });

  await t.test('5. Dashboard reflects database totals', () => {
    const dash = getDashboard();
    assert.equal(dash.today_sales, 140); // 56 + 84
    assert.equal(dash.today_transactions, 2);
    assert.equal(dash.today_units, 5); // 2 + 3
  });
});

test.after(() => {
  try {
    getDb().close();
    if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
  } catch {
    // ignore cleanup errors on Windows
  }
});
