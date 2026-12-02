import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Minus, Truck, ChevronRight, ChevronDown } from 'lucide-react';
import { Product, Supplier } from '../types';
import { api } from '../services/api';
import { formatMoney, getCategoryIcon } from '../utils/helpers';
import { LoadingSpinner, EmptyState } from '../components/States';
import { useToast } from '../components/Toast';
import { Modal } from '../components/Modal';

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
  const [loading, setLoading] = useState(true);
  const [selectedSupplier, setSelectedSupplier] = useState<string>('');
  const [items, setItems] = useState<PurchaseItem[]>([]);
  const [showProductPicker, setShowProductPicker] = useState(false);
  const [productSearch, setProductSearch] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const { showToast } = useToast();

  const load = useCallback(async () => {
    try {
      const [prods, sups] = await Promise.all([
        api.products.getAll(),
        api.suppliers.getAll(),
      ]);
      setProducts(prods);
      setSuppliers(sups);
    } catch {
      showToast('Could not load data.', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const addProduct = (product: Product) => {
    if (items.find(i => i.product.id === product.id)) {
      showToast(`${product.name} already added.`, 'info');
      setShowProductPicker(false);
      return;
    }
    setItems(prev => [...prev, { product, qty: 1, cost_price: product.cost_price }]);
    setShowProductPicker(false);
    setProductSearch('');
  };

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
      if (!item.qty || item.qty <= 0) {
        showToast(`Please enter a valid quantity for ${item.product.name}.`, 'error');
        return;
      }
      if (item.cost_price < 0) {
        showToast(`Invalid price for ${item.product.name}.`, 'error');
        return;
      }
    }

    setSaving(true);
    try {
      await api.purchases.create({
        supplier_id: selectedSupplier ? parseInt(selectedSupplier) : null,
        notes: notes || undefined,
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
    return !q || (p.name + ' ' + p.category + ' ' + (p.brand || '')).toLowerCase().includes(q);
  });

  return (
    <div className="page-container">
      <div className="mb-5">
        <h1 className="text-xl font-black text-slate-900">Add Purchase</h1>
        <p className="text-xs text-slate-500 mt-0.5">Record incoming stock from supplier</p>
      </div>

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
          <button
            onClick={() => setShowProductPicker(true)}
            className="flex items-center gap-1.5 bg-slate-900 text-white text-xs font-bold px-3 py-2 rounded-xl active:scale-95 transition-transform"
          >
            <Plus size={14} />
            Add Product
          </button>
        </div>

        {items.length === 0 ? (
          <div className="border-2 border-dashed border-slate-200 rounded-2xl py-8 text-center">
            <Truck size={28} className="text-slate-300 mx-auto mb-2" />
            <p className="text-sm text-slate-400">Tap "Add Product" to select items</p>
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
                      <button onClick={() => updateItem(item.product.id, 'qty', Math.max(1, item.qty - 1))}
                        className="qty-btn">
                        <Minus size={14} />
                      </button>
                      <input
                        type="number"
                        min="1"
                        value={item.qty}
                        onChange={e => updateItem(item.product.id, 'qty', parseInt(e.target.value) || 0)}
                        className="input-field text-center py-2.5 text-base font-bold"
                        inputMode="numeric"
                      />
                      <button onClick={() => updateItem(item.product.id, 'qty', item.qty + 1)}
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
                      onChange={e => updateItem(item.product.id, 'cost_price', parseFloat(e.target.value) || 0)}
                      className="input-field py-2.5 text-base font-bold"
                      inputMode="decimal"
                    />
                  </div>
                </div>
                <div className="mt-2 text-xs text-slate-500 text-right">
                  Subtotal: <strong>{formatMoney(item.qty * item.cost_price)}</strong>
                  {' · '}
                  New stock: <strong>{item.product.stock} → {item.product.stock + item.qty}</strong>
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

      {/* Product picker modal */}
      <Modal open={showProductPicker} onClose={() => setShowProductPicker(false)} title="Select Product">
        <input
          className="input-field mb-4"
          placeholder="Search…"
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
    </div>
  );
}
