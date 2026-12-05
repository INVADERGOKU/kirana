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
import { createProduct, getProductById, updateProduct, bulkImportProducts, setProductBarcode } from '../repositories/productRepository';
import { completeSale, getSales } from '../repositories/saleRepository';
import { recordPurchase } from '../repositories/purchaseRepository';
import { getDashboard, getReports } from '../repositories/dashboardRepository';
import { createSupplier, getSupplierWithProducts } from '../repositories/supplierRepository';

runMigrations();

test('Final Acceptance Flow & Critical Business Logic', async (t) => {
  // Create Tata Salt 1kg: Cost ₹24, Selling ₹28, Stock 20
  const productId = createProduct({
    name: 'Tata Salt',
    category: 'Grocery',
    brand: 'Tata',
    size_variant: '1kg',
    barcode: '8901058000010',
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

    // Duplicate line items for the same product must aggregate qty before checking stock
    assert.throws(() => {
      completeSale([
        { product_id: secondProductId, qty: 3 },
        { product_id: secondProductId, qty: 3 }, // total 6 > stock 5
      ], 'cash');
    }, /Only 5 of "Parle-G" available/);
    assert.equal(getProductById(secondProductId)?.stock, 5);
  });

  await t.test('5. Dashboard, Reports, and Sales agree on today totals in localtime', () => {
    const dash = getDashboard();
    assert.equal(dash.today_sales, 140); // 56 + 84
    assert.equal(dash.today_transactions, 2);
    assert.equal(dash.today_units, 5); // 2 + 3

    const rep = getReports('today');
    assert.equal(rep.summary.total_sales, 140);
    assert.equal(rep.summary.total_transactions, 2);

    const todaySales = getSales({ period: 'today' });
    assert.equal(todaySales.length, 2);
  });

  await t.test('6. Zero cost purchase, barcode uniqueness, supplier link sync, and CSV upsert', () => {
    const supplierId = createSupplier({ name: 'Test Supplier' });
    updateProduct(productId, {
      name: 'Tata Salt',
      category: 'Grocery',
      brand: 'Tata',
      size_variant: '1kg',
      barcode: '8901058000010', // keeping own barcode should succeed
      sell_price: 28,
      cost_price: 23.5,
      stock: 25,
      low_stock_threshold: 5,
      default_supplier_id: supplierId,
    });

    const supWithProducts = getSupplierWithProducts(supplierId);
    assert.equal(supWithProducts?.products.length, 1);

    // Duplicate barcode on another product must fail
    assert.throws(() => {
      createProduct({
        name: 'Duplicate Barcode Item',
        category: 'Grocery',
        barcode: '8901058000010',
        sell_price: 10,
        cost_price: 8,
        stock: 1,
      });
    }, /already assigned/);

    // Zero cost price promotional purchase succeeds
    const freePurchase = recordPurchase([{ product_id: productId, qty: 2, cost_price: 0 }], supplierId);
    assert.equal(freePurchase.total, 0);
    assert.equal(getProductById(productId)?.stock, 27);

    // Bulk import with existing barcode updates instead of duplicating
    const imported = bulkImportProducts([{
      name: 'Tata Salt Updated',
      category: 'Grocery',
      barcode: '8901058000010',
      sell_price: 30,
      cost_price: 24,
      stock: 30,
    }]);
    assert.equal(imported, 1);
    assert.equal(getProductById(productId)?.name, 'Tata Salt Updated');
    assert.equal(getProductById(productId)?.sell_price, 30);

    // Link barcode to an unbarcoded product and verify duplicate rejection
    const unbarcodedId = createProduct({
      name: 'Unbarcoded Maggi',
      category: 'Instant Food',
      sell_price: 14,
      cost_price: 11,
      stock: 10,
    });
    assert.throws(() => setProductBarcode(unbarcodedId, '8901058000010'), /already assigned/);
    const linked = setProductBarcode(unbarcodedId, '8901058000999');
    assert.equal(linked?.barcode, '8901058000999');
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
