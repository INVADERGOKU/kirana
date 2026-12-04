import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Minus, Truck, ChevronRight, ScanBarcode, History } from 'lucide-react';
import { Product, Purchase, Supplier } from '../types';
import { api } from '../services/api';
import { formatMoney, formatDate, formatTime, getCategoryIcon } from '../utils/helpers';
import { LoadingSpinner, EmptyState } from '../components/States';
import { useToast } from '../components/Toast';
import { Modal } from '../components/Modal';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';

interface PurchasePageProps {
  onNavigate: (page: string) => void;
}

interface PurchaseItem {
  product: Product;
  qty: number;
  cost_price: number;
}

export function PurchasePage({ onNavigate }: PurchasePageProps) {
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [tab, setTab] = useState<'new' | 'history'>('new');
  const [loading, setLoading] = useState(true);
  const [selectedSupplier, setSelectedSupplier] = useState<string>('');
  const [items, setItems] = useState<PurchaseItem[]>([]);
  const [showProductPicker, setShowProductPicker] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [productSearch, setProductSearch] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const { showToast } = useToast();

  const load = useCallback(async () => {
    try {
      const [prods, sups, hist] = await Promise.all([
        api.products.getAll(),
        api.suppliers.getAll(),
        api.purchases.getAll({ limit: 30 }),
      ]);
      setProducts(prods);
      setSuppliers(sups);
      setPurchases(hist);
    } catch {
      showToast('Could not load data.', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const addProduct = (product: Product) => {
    if (items.find(i => i.product.id === product.id)) {
      setItems(prev => prev.map(i => i.product.id === product.id ? { ...i, qty: i.qty + 1 } : i));
      showToast(`Increased ${product.name} qty`);
      setShowProductPicker(false);
      return;
    }
    setItems(prev => [...prev, { product, qty: 1, cost_price: product.cost_price }]);
    setShowProductPicker(false);
    setProductSearch('');
  };

  const handleBarcodeScan = useCallback(async (code: string) => {
    let product = products.find(p => p.barcode === code);
    if (!product) {
      try {
        product = await api.products.getByBarcode(code);
      } catch {
        showToast(`Product not found for barcode ${code}. Add it in Stock first.`, 'error');
        return;
      }
    }
    setItems(prev => {
      const existing = prev.find(i => i.product.id === product!.id);
      if (existing) {
        return prev.map(i => i.product.id === product!.id ? { ...i, qty: i.qty + 1 } : i);
      }
      return [...prev, { product: product!, qty: 1, cost_price: product!.cost_price }];
    });
    showToast(`Added ${product.name}`);
  }, [products, showToast]);

  const removeItem = (productId: number) => {
    setItems(prev => prev.filter(i => i.product.id !== productId));
  };

  const updateItem = (productId: number, field: 'qty' | 'cost_price', value: number) => {
    setItems(prev => prev.map(i =>
      i.product.id === productId ? { ...i, [field]: value } : i
    ));
  };

  const total = items.reduce((sum, i) => sum + i.qty * i.cost_price, 0);

  const handleSave = async () => {
    if (items.length === 0) {
      showToast('Please add at least one product.', 'error');
      return;
    }
    for (const item of items) {
      if (!Number.isFinite(item.qty) || item.qty <= 0) {
        showToast(`Please enter a valid quantity for ${item.product.name}.`, 'error');
        return;
      }
      if (!Number.isFinite(item.cost_price) || item.cost_price < 0) {
        showToast(`Invalid price for ${item.product.name}.`, 'error');
        return;
      }
    }

    setSaving(true);
    try {
      await api.purchases.create({
        supplier_id: selectedSupplier ? parseInt(selectedSupplier) : null,
        notes: notes.trim() || undefined,
        items: items.map(i => ({ product_id: i.product.id, qty: i.qty, cost_price: i.cost_price })),
      });
      showToast('Stock updated successfully!');
      setItems([]);
      setSelectedSupplier('');
      setNotes('');
      setShowSuccess(true);
      await load();
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingSpinner />;

  if (showSuccess) {
    return (
      <div className="page-container flex flex-col items-center justify-center min-h-[70vh]">
        <div className="text-6xl mb-4">✅</div>
        <h2 className="text-2xl font-black text-slate-900 mb-2">Stock Updated!</h2>
        <p className="text-slate-500 mb-6 text-center">Your inventory has been updated with the new stock.</p>
        <div className="flex gap-3 w-full">
          <button onClick={() => setShowSuccess(false)} className="btn-primary flex-1">
            Add More
          </button>
          <button onClick={() => onNavigate('home')} className="btn-secondary flex-1">
            Go Home
          </button>
        </div>
      </div>
    );
  }

  const filteredProducts = products.filter(p => {
    const q = productSearch.toLowerCase();
    return !q || (p.name + ' ' + p.category + ' ' + (p.brand || '') + ' ' + (p.barcode || '')).toLowerCase().includes(q);
  });

  return (
    <div className="page-container">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-xl font-black text-slate-900">Purchases</h1>
          <p className="text-xs text-slate-500 mt-0.5">Record incoming stock & view bills</p>
        </div>
        <div className="flex bg-slate-100 p-1 rounded-xl">
          <button
            onClick={() => setTab('new')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${tab === 'new' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
          >
            New Entry
          </button>
          <button
            onClick={() => setTab('history')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors flex items-center gap-1 ${tab === 'history' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
          >
            <History size={12} /> History
          </button>
        </div>
      </div>

      {tab === 'history' ? (
        purchases.length === 0 ? (
          <EmptyState
            icon="🧾"
            title="No purchases recorded yet"
            subtitle="Incoming stock entries will appear here"
          />
        ) : (
          <div className="card divide-y divide-slate-50">
            {purchases.map(p => (
              <div key={p.id} className="p-4">
                <div className="flex justify-between items-start">
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      {p.supplier_name || 'Direct / No Supplier'}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {formatDate(p.created_at)} · {formatTime(p.created_at)} · {p.items?.length || 0} items
                    </div>
                    {p.notes && <div className="text-xs text-slate-400 mt-0.5">{p.notes}</div>}
                  </div>
                  <div className="text-sm font-black text-slate-900">{formatMoney(p.total)}</div>
                </div>
                {p.items && p.items.length > 0 && (
                  <div className="mt-2 text-xs text-slate-500 truncate">
                    {p.items.map(i => `${i.product_name} ×${i.qty} (@${formatMoney(i.cost_price)})`).join(' · ')}
                  </div>
                )}
              </div>
            ))}
          </div>
        )
      ) : (
        <>
          {/* Supplier */}
          <div className="mb-4">
            <label className="label">Supplier (Optional)</label>
            <select
              className="input-field"
              value={selectedSupplier}
              onChange={e => setSelectedSupplier(e.target.value)}
            >
              <option value="">Select supplier…</option>
              {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>

          {/* Products */}
          <div className="mb-4">
            <div className="flex items-center justify-between mb-2">
              <label className="label">Products</label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowScanner(true)}
                  className="flex items-center gap-1.5 bg-slate-100 text-slate-800 text-xs font-bold px-3 py-2 rounded-xl active:scale-95 transition-transform"
                >
                  <ScanBarcode size={14} />
                  Scan
                </button>
                <button
                  type="button"
                  onClick={() => setShowProductPicker(true)}
                  className="flex items-center gap-1.5 bg-slate-900 text-white text-xs font-bold px-3 py-2 rounded-xl active:scale-95 transition-transform"
                >
                  <Plus size={14} />
                  Add Product
                </button>
              </div>
            </div>

            {items.length === 0 ? (
              <div className="border-2 border-dashed border-slate-200 rounded-2xl py-8 text-center">
                <Truck size={28} className="text-slate-300 mx-auto mb-2" />
                <p className="text-sm text-slate-400">Tap "Add Product" or "Scan" to select items</p>
              </div>
            ) : (
              <div className="card divide-y divide-slate-50">
                {items.map(item => (
                  <div key={item.product.id} className="p-4">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2.5">
                        <span className="text-xl">{getCategoryIcon(item.product.category)}</span>
                        <div>
                          <div className="font-semibold text-sm text-slate-900">{item.product.name}</div>
                          <div className="text-xs text-slate-500">{item.product.category} · was {formatMoney(item.product.cost_price)}</div>
                        </div>
                      </div>
                      <button onClick={() => removeItem(item.product.id)} className="text-slate-300 active:text-red-500 p-1">
                        ✕
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="label">Quantity</label>
                        <div className="flex items-center gap-2">
                          <button type="button" onClick={() => updateItem(item.product.id, 'qty', Math.max(1, item.qty - 1))}
                            className="qty-btn">
                            <Minus size={14} />
                          </button>
                          <input
                            type="number"
                            step="any"
                            min="0.01"
                            value={item.qty}
                            onChange={e => updateItem(item.product.id, 'qty', Math.max(0, parseFloat(e.target.value) || 0))}
                            className="input-field text-center py-2.5 text-base font-bold"
                            inputMode="decimal"
                          />
                          <button type="button" onClick={() => updateItem(item.product.id, 'qty', item.qty + 1)}
                            className="qty-btn">
                            <Plus size={14} />
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="label">Purchase Price (₹)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={item.cost_price}
                          onChange={e => updateItem(item.product.id, 'cost_price', Math.max(0, parseFloat(e.target.value) || 0))}
                          className="input-field py-2.5 text-base font-bold"
                          inputMode="decimal"
                        />
                      </div>
                    </div>
                    <div className="mt-2 text-xs text-slate-500 text-right">
                      Subtotal: <strong>{formatMoney(item.qty * item.cost_price)}</strong>
                      {' · '}
                      New stock: <strong>{item.product.stock} → {Math.round((item.product.stock + item.qty) * 10000) / 10000}</strong>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Notes */}
          <div className="mb-4">
            <label className="label">Notes (Optional)</label>
            <input
              className="input-field"
              placeholder="e.g. Invoice #1234"
              value={notes}
              onChange={e => setNotes(e.target.value)}
            />
          </div>

          {/* Total */}
          {items.length > 0 && (
            <div className="card p-4 mb-4">
              <div className="flex justify-between items-center">
                <span className="text-sm text-slate-600 font-medium">Total Purchase Value</span>
                <span className="text-xl font-black text-slate-900">{formatMoney(total)}</span>
              </div>
            </div>
          )}

          <button
            onClick={handleSave}
            disabled={saving || items.length === 0}
            className="btn-primary"
          >
            {saving ? 'Saving…' : `Add Stock (${items.length} ${items.length === 1 ? 'product' : 'products'})`}
          </button>
        </>
      )}

      {/* Product picker modal */}
      <Modal open={showProductPicker} onClose={() => setShowProductPicker(false)} title="Select Product">
        <input
          className="input-field mb-4"
          placeholder="Search name, brand, or barcode…"
          value={productSearch}
          onChange={e => setProductSearch(e.target.value)}
          autoFocus
        />
        <div className="space-y-0 max-h-96 overflow-y-auto">
          {filteredProducts.map(p => (
            <button
              key={p.id}
              onClick={() => addProduct(p)}
              className="w-full flex gap-3 items-center py-3 border-b border-slate-50 last:border-0 text-left active:bg-slate-50"
            >
              <span className="text-xl">{getCategoryIcon(p.category)}</span>
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-sm text-slate-900 truncate">{p.name}</div>
                <div className="text-xs text-slate-500">Stock: {p.stock} · Cost: {formatMoney(p.cost_price)}</div>
              </div>
              <ChevronRight size={16} className="text-slate-300" />
            </button>
          ))}
          {filteredProducts.length === 0 && (
            <p className="text-center text-slate-400 text-sm py-6">No products found</p>
          )}
        </div>
      </Modal>

      <BarcodeScannerModal
        open={showScanner}
        onClose={() => setShowScanner(false)}
        onScan={handleBarcodeScan}
        title="Scan Incoming Stock"
        continuous={true}
      />
    </div>
  );
}
