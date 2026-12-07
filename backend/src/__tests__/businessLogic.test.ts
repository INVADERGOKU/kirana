import test from 'node:test';
import assert from 'node:assert/strict';
import { newDb } from 'pg-mem';
import type { Pool } from 'pg';

import { setPool, closeDb, query } from '../db/connection';
import { runMigrations } from '../db/migrations';
import { seedDemo } from '../db/seed';
import { createProduct, getProductById, updateProduct, bulkImportProducts, setProductBarcode, getAllProducts } from '../repositories/productRepository';
import { completeSale, getSales } from '../repositories/saleRepository';
import { recordPurchase } from '../repositories/purchaseRepository';
import { getDashboard, getReports } from '../repositories/dashboardRepository';
import { createSupplier, getSupplierWithProducts } from '../repositories/supplierRepository';

// Create in-memory PostgreSQL instance for isolated unit testing
const memDb = newDb();
const pgAdapter = memDb.adapters.createPg();
const memPool = new pgAdapter.Pool() as unknown as Pool;
setPool(memPool);

test('Final Acceptance Flow & Critical Business Logic (PostgreSQL)', async (t) => {
  await runMigrations();

  // Create Tata Salt 1kg: Cost ₹24, Selling ₹28, Stock 20
  const productId = await createProduct({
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

  await t.test('1. Sale reduces stock and calculates profit correctly', async () => {
    const res = await completeSale([{ product_id: productId, qty: 2 }], 'cash');
    assert.equal(res.total, 56);
    assert.equal(res.cost_total, 48);
    assert.equal(res.profit, 8);

    const updated = await getProductById(productId);
    assert.equal(updated?.stock, 18);
  });

  await t.test('2. Purchase increases stock and updates cost price', async () => {
    const res = await recordPurchase([{ product_id: productId, qty: 10, cost_price: 23.5 }]);
    assert.equal(res.total, 235);

    const updated = await getProductById(productId);
    assert.equal(updated?.stock, 28);
    assert.equal(updated?.cost_price, 23.5);
  });

  await t.test('3. Second sale uses updated cost price and reduces stock', async () => {
    const res = await completeSale([{ product_id: productId, qty: 3 }], 'upi');
    assert.equal(res.total, 84);
    assert.equal(res.cost_total, 70.5); // 3 * 23.50
    assert.equal(res.profit, 13.5);

    const updated = await getProductById(productId);
    assert.equal(updated?.stock, 25);
  });

  await t.test('4. Insufficient stock prevents sale and rolls back transaction', async () => {
    const secondProductId = await createProduct({
      name: 'Parle-G',
      category: 'Biscuits',
      sell_price: 10,
      cost_price: 8,
      stock: 5,
      low_stock_threshold: 2,
    });

    await assert.rejects(async () => {
      await completeSale([
        { product_id: secondProductId, qty: 2 },
        { product_id: productId, qty: 999 }, // exceeds stock of 25
      ], 'cash');
    }, /Only 25 of "Tata Salt" available/);

    // Verify rollback: secondProductId stock must remain 5
    const p2 = await getProductById(secondProductId);
    assert.equal(p2?.stock, 5);

    // Duplicate line items for the same product must aggregate qty before checking stock
    await assert.rejects(async () => {
      await completeSale([
        { product_id: secondProductId, qty: 3 },
        { product_id: secondProductId, qty: 3 }, // total 6 > stock 5
      ], 'cash');
    }, /Only 5 of "Parle-G" available/);
    assert.equal((await getProductById(secondProductId))?.stock, 5);
  });

  await t.test('5. Dashboard, Reports, and Sales agree on today totals in store timezone', async () => {
    const dash = await getDashboard();
    assert.equal(dash.today_sales, 140); // 56 + 84
    assert.equal(dash.today_transactions, 2);
    assert.equal(dash.today_units, 5); // 2 + 3

    const rep = await getReports('today');
    assert.equal(rep.summary.total_sales, 140);
    assert.equal(rep.summary.total_transactions, 2);

    const todaySales = await getSales({ period: 'today' });
    assert.equal(todaySales.length, 2);
  });

  await t.test('6. Zero cost purchase, barcode uniqueness, supplier link sync, and CSV upsert', async () => {
    const supplierId = await createSupplier({ name: 'Test Supplier' });
    await updateProduct(productId, {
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

    const supWithProducts = await getSupplierWithProducts(supplierId);
    assert.equal(supWithProducts?.products.length, 1);

    // Duplicate barcode on another product must fail
    await assert.rejects(async () => {
      await createProduct({
        name: 'Duplicate Barcode Item',
        category: 'Grocery',
        barcode: '8901058000010',
        sell_price: 10,
        cost_price: 8,
        stock: 1,
      });
    }, /already assigned/);

    // Zero cost price promotional purchase succeeds
    const freePurchase = await recordPurchase([{ product_id: productId, qty: 2, cost_price: 0 }], supplierId);
    assert.equal(freePurchase.total, 0);
    assert.equal((await getProductById(productId))?.stock, 27);

    // Bulk import with existing barcode updates instead of duplicating
    const imported = await bulkImportProducts([{
      name: 'Tata Salt Updated',
      category: 'Grocery',
      barcode: '8901058000010',
      sell_price: 30,
      cost_price: 24,
      stock: 30,
    }]);
    assert.equal(imported, 1);
    assert.equal((await getProductById(productId))?.name, 'Tata Salt Updated');
    assert.equal((await getProductById(productId))?.sell_price, 30);

    // Link barcode to an unbarcoded product and verify duplicate rejection
    const unbarcodedId = await createProduct({
      name: 'Unbarcoded Maggi',
      category: 'Instant Food',
      sell_price: 14,
      cost_price: 11,
      stock: 10,
    });
    await assert.rejects(async () => setProductBarcode(unbarcodedId, '8901058000010'), /already assigned/);
    const linked = await setProductBarcode(unbarcodedId, '8901058000999');
    assert.equal(linked?.barcode, '8901058000999');
  });

  await t.test('7. seedDemo deduplicates unreferenced duplicate products cleanly', async () => {
    // Insert a duplicate unreferenced product and verify seedDemo cleans it up without touching referenced ones
    await query(
      `INSERT INTO products (name, category, brand, size_variant, barcode, sell_price, cost_price, stock, low_stock_threshold)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      ['Unbarcoded Maggi', 'Instant Food', null, null, '8901058000999', 14, 11, 10, 5]
    );
    const before = await getAllProducts();
    const maggiCountBefore = before.filter(p => p.name === 'Unbarcoded Maggi').length;
    assert.equal(maggiCountBefore, 2);

    await seedDemo();
    const after = await getAllProducts();
    const maggiCountAfter = after.filter(p => p.name === 'Unbarcoded Maggi').length;
    assert.equal(maggiCountAfter, 1);
  });
});

test.after(async () => {
  await closeDb();
});
