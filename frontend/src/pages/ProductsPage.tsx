import React, { useEffect, useState, useCallback } from 'react';
import { Search, Plus, ChevronRight, ScanBarcode } from 'lucide-react';
import { Product, Supplier } from '../types';
import { api } from '../services/api';
import { formatMoney, getStockStatus, getCategoryIcon } from '../utils/helpers';
import { LoadingSpinner, EmptyState } from '../components/States';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';

const CATEGORIES = ['All', 'Grocery', 'Biscuits', 'Snacks', 'Beverages', 'Household', 'Personal Care', 'Instant Food', 'Other'];

interface ProductFormData {
  name: string;
  category: string;
  brand: string;
  size_variant: string;
  barcode: string;
  sell_price: string;
  cost_price: string;
  stock: string;
  low_stock_threshold: string;
  default_supplier_id: string;
}

const defaultForm: ProductFormData = {
  name: '', category: 'Grocery', brand: '', size_variant: '',
  barcode: '', sell_price: '', cost_price: '', stock: '',
  low_stock_threshold: '5', default_supplier_id: '',
};

export function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [defaultLowStock, setDefaultLowStock] = useState('5');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out'>('all');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editProduct, setEditProduct] = useState<Product | null>(null);
  const [form, setForm] = useState<ProductFormData>(defaultForm);
  const [saving, setSaving] = useState(false);
  const [scannerMode, setScannerMode] = useState<'search' | 'form' | null>(null);
  const { showToast } = useToast();

  const load = useCallback(async () => {
    try {
      const [prods, sups, settings] = await Promise.all([
        api.products.getAll(),
        api.suppliers.getAll(),
        api.settings.get(),
      ]);
      setProducts(prods);
      setSuppliers(sups);
      setDefaultLowStock(String(settings.low_stock_default ?? 5));
    } catch {
      showToast('Could not load products.', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = products.filter(p => {
    const q = search.toLowerCase();
    const matchSearch = !q || (p.name + ' ' + p.category + ' ' + (p.brand || '') + ' ' + (p.barcode || '')).toLowerCase().includes(q);
    const matchCat = selectedCategory === 'All' || p.category === selectedCategory;
    const status = getStockStatus(p.stock, p.low_stock_threshold);
    const matchStock =
      stockFilter === 'all' ? true :
      stockFilter === 'low' ? (status === 'low') :
      stockFilter === 'out' ? (status === 'out') : true;
    return matchSearch && matchCat && matchStock;
  });

  const allCount = products.length;
  const lowCount = products.filter(p => getStockStatus(p.stock, p.low_stock_threshold) === 'low').length;
  const outCount = products.filter(p => getStockStatus(p.stock, p.low_stock_threshold) === 'out').length;

  const openAdd = () => {
    setForm({ ...defaultForm, low_stock_threshold: defaultLowStock });
    setEditProduct(null);
    setShowAddModal(true);
  };
  const openEdit = (p: Product) => {
    setForm({
      name: p.name, category: p.category, brand: p.brand || '',
      size_variant: p.size_variant || '', barcode: p.barcode || '',
      sell_price: String(p.sell_price), cost_price: String(p.cost_price),
      stock: String(p.stock), low_stock_threshold: String(p.low_stock_threshold),
      default_supplier_id: p.default_supplier_id ? String(p.default_supplier_id) : '',
    });
    setEditProduct(p);
    setShowAddModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) { showToast('Product name is required.', 'error'); return; }
    if (form.sell_price === '') { showToast('Please enter the selling price.', 'error'); return; }
    if (form.cost_price === '') { showToast('Please enter the purchase price.', 'error'); return; }

    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        category: form.category,
        brand: form.brand.trim() || undefined,
        size_variant: form.size_variant.trim() || undefined,
        barcode: form.barcode.trim() || undefined,
        sell_price: parseFloat(form.sell_price),
        cost_price: parseFloat(form.cost_price),
        stock: parseFloat(form.stock || '0'),
        low_stock_threshold: parseFloat(form.low_stock_threshold || defaultLowStock),
        default_supplier_id: form.default_supplier_id ? parseInt(form.default_supplier_id) : null,
      };

      if (editProduct) {
        await api.products.update(editProduct.id, payload);
        showToast('Product updated!');
      } else {
        await api.products.create(payload);
        showToast('Product added!');
      }
      setShowAddModal(false);
      await load();
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (product: Product) => {
    if (!confirm(`Remove "${product.name}" from your products?`)) return;
    try {
      await api.products.delete(product.id);
      showToast('Product removed.');
      await load();
    } catch {
      showToast('Could not remove product.', 'error');
    }
  };

  const handleBarcodeScanned = async (code: string) => {
    if (scannerMode === 'form') {
      setForm(f => ({ ...f, barcode: code }));
      showToast('Barcode scanned!');
      return;
    }
    try {
      const res = await api.products.lookup(code);
      if (res.foundInStore && res.product) {
        openEdit(res.product);
        showToast(`Found ${res.product.name}`);
        return;
      }

      setEditProduct(null);
      setForm({
        ...defaultForm,
        barcode: code,
        name: res.name || '',
        brand: res.brand || '',
        size_variant: res.size_variant || '',
        category: res.category && CATEGORIES.includes(res.category) ? res.category : 'Grocery',
        sell_price: res.sell_price ? String(res.sell_price) : '',
        low_stock_threshold: defaultLowStock,
      });
      setShowAddModal(true);
      if (res.foundOnline && res.name) {
        showToast(`Found "${res.name}"${res.source ? ` (${res.source})` : ''}! Enter price & stock to save.`);
      } else {
        showToast('Barcode not found online. Enter product details to save.', 'info');
      }
    } catch (err: any) {
      showToast(err.message || 'Could not look up barcode.', 'error');
    }
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div className="page-container">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-xl font-black text-slate-900">Products</h1>
          <p className="text-xs text-slate-500 mt-0.5">{products.length} products</p>
        </div>
        <button onClick={openAdd} className="flex items-center gap-1.5 bg-slate-900 text-white text-sm font-bold px-4 py-2.5 rounded-xl active:scale-95 transition-transform">
          <Plus size={16} />
          Add Product
        </button>
      </div>

      {/* Search + Barcode Scan */}
      <div className="flex gap-2 mb-3">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            className="input-field pl-10"
            placeholder="Search product, brand or category…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <button
          type="button"
          onClick={() => setScannerMode('search')}
          className="px-4 rounded-xl bg-slate-100 text-slate-800 font-bold text-sm flex items-center gap-1.5 active:scale-95 transition-transform flex-shrink-0"
          title="Scan Barcode"
        >
          <ScanBarcode size={18} />
          <span>Scan</span>
        </button>
      </div>

      {/* Category chips */}
      <div className="flex gap-2 overflow-x-auto pb-2 mb-3 scroll-smooth-x">
        {CATEGORIES.map(cat => (
          <button
            key={cat}
            onClick={() => setSelectedCategory(cat)}
            className={`flex-shrink-0 px-3.5 py-2 rounded-full text-xs font-bold transition-colors ${
              selectedCategory === cat
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-600'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Stock summary */}
      <div className="grid grid-cols-3 gap-2 mb-4">
        {([
          { key: 'all', label: 'All', count: allCount, color: '' },
          { key: 'low', label: 'Low Stock', count: lowCount, color: 'text-orange-600' },
          { key: 'out', label: 'Out of Stock', count: outCount, color: 'text-red-600' },
        ] as const).map(({ key, label, count, color }) => (
          <button
            key={key}
            onClick={() => setStockFilter(key)}
            className={`bg-white border rounded-2xl p-3 text-center transition-all ${
              stockFilter === key ? 'border-slate-900 bg-slate-50' : 'border-slate-100'
            }`}
          >
            <div className={`text-lg font-black ${color || 'text-slate-900'}`}>{count}</div>
            <div className="text-xs text-slate-500 mt-0.5">{label}</div>
          </button>
        ))}
      </div>

      {/* Product list */}
      {filtered.length === 0 ? (
        <EmptyState
          icon="📦"
          title="No products found"
          subtitle="Try a different search or category"
        />
      ) : (
        <div className="card divide-y divide-slate-50">
          {filtered.map(product => (
            <div
              key={product.id}
              className="flex gap-3 items-center px-4 py-3.5 active:bg-slate-50"
              onClick={() => openEdit(product)}
            >
              <div className="w-11 h-11 rounded-2xl bg-slate-50 flex items-center justify-center text-2xl flex-shrink-0">
                {getCategoryIcon(product.category)}
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-slate-900 text-sm">
                  {product.name}
                  {product.size_variant && <span className="text-slate-400 font-normal"> {product.size_variant}</span>}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {product.category} · Buy {formatMoney(product.cost_price)} · Sell {formatMoney(product.sell_price)}
                </div>
                <div className="text-xs text-slate-400">
                  Margin {formatMoney(product.sell_price - product.cost_price)} / unit
                </div>
              </div>
              <div className="text-right flex-shrink-0">
                {(() => {
                  const st = getStockStatus(product.stock, product.low_stock_threshold);
                  return (
                    <>
                      <div className={`text-lg font-black ${st === 'out' ? 'text-red-600' : st === 'low' ? 'text-orange-600' : 'text-slate-900'}`}>
                        {product.stock}
                      </div>
                      <div className={`text-xs font-semibold ${st === 'out' ? 'text-red-500' : st === 'low' ? 'text-orange-500' : 'text-emerald-600'}`}>
                        {st === 'out' ? 'Out of stock' : st === 'low' ? 'Low stock' : 'In stock'}
                      </div>
                    </>
                  );
                })()}
              </div>
              <ChevronRight size={16} className="text-slate-300 flex-shrink-0" />
            </div>
          ))}
        </div>
      )}

      {/* Add/Edit Product Modal */}
      <Modal
        open={showAddModal}
        onClose={() => setShowAddModal(false)}
        title={editProduct ? 'Edit Product' : 'Add Product'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="label">Product Name *</label>
            <input className="input-field" placeholder="e.g. Tata Salt" value={form.name}
              onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Category</label>
              <select className="input-field" value={form.category}
                onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>
                {CATEGORIES.filter(c => c !== 'All').map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Brand</label>
              <input className="input-field" placeholder="e.g. Tata" value={form.brand}
                onChange={e => setForm(f => ({ ...f, brand: e.target.value }))} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Size / Variant</label>
              <input className="input-field" placeholder="e.g. 1kg" value={form.size_variant}
                onChange={e => setForm(f => ({ ...f, size_variant: e.target.value }))} />
            </div>
            <div>
              <label className="label">Barcode</label>
              <div className="flex gap-2">
                <input className="input-field flex-1" placeholder="Optional" inputMode="numeric" value={form.barcode}
                  onChange={e => setForm(f => ({ ...f, barcode: e.target.value }))} />
                <button
                  type="button"
                  onClick={() => setScannerMode('form')}
                  className="px-3 rounded-xl bg-slate-100 text-slate-700 active:scale-95 transition-transform"
                  title="Scan Barcode"
                >
                  <ScanBarcode size={18} />
                </button>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Selling Price (₹) *</label>
              <input className="input-field" type="number" step="0.01" min="0" placeholder="28" value={form.sell_price}
                onChange={e => setForm(f => ({ ...f, sell_price: e.target.value }))} inputMode="decimal" />
            </div>
            <div>
              <label className="label">Purchase Price (₹) *</label>
              <input className="input-field" type="number" step="0.01" min="0" placeholder="24" value={form.cost_price}
                onChange={e => setForm(f => ({ ...f, cost_price: e.target.value }))} inputMode="decimal" />
            </div>
          </div>
          {form.sell_price !== '' && form.cost_price !== '' && !Number.isNaN(parseFloat(form.sell_price)) && !Number.isNaN(parseFloat(form.cost_price)) && (() => {
            const margin = parseFloat(form.sell_price) - parseFloat(form.cost_price);
            return (
              <div className={`rounded-xl px-4 py-2.5 text-sm ${margin < 0 ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'}`}>
                {margin < 0 ? '⚠️ Loss: ' : 'Margin: '}
                <strong>{formatMoney(margin)}</strong> per unit
                {margin < 0 && ' (selling below cost)'}
              </div>
            );
          })()}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Current Stock</label>
              <input className="input-field" type="number" step="any" min="0" placeholder="0" value={form.stock}
                onChange={e => setForm(f => ({ ...f, stock: e.target.value }))} inputMode="decimal" />
            </div>
            <div>
              <label className="label">Low Stock Alert</label>
              <input className="input-field" type="number" step="any" min="0" placeholder={defaultLowStock} value={form.low_stock_threshold}
                onChange={e => setForm(f => ({ ...f, low_stock_threshold: e.target.value }))} inputMode="decimal" />
            </div>
          </div>
          <div>
            <label className="label">Supplier (Optional)</label>
            <select className="input-field" value={form.default_supplier_id}
              onChange={e => setForm(f => ({ ...f, default_supplier_id: e.target.value }))}>
              <option value="">No supplier</option>
              {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div className="flex gap-3 pt-2">
            {editProduct && (
              <button type="button" onClick={() => handleDelete(editProduct)}
                className="btn-danger flex-1">
                Remove
              </button>
            )}
            <button type="submit" className="btn-primary flex-1" disabled={saving}>
              {saving ? 'Saving…' : editProduct ? 'Save Changes' : 'Add Product'}
            </button>
          </div>
        </form>
      </Modal>

      <BarcodeScannerModal
        open={scannerMode !== null}
        onClose={() => setScannerMode(null)}
        onScan={handleBarcodeScanned}
        title={scannerMode === 'form' ? 'Scan Product Barcode' : 'Find Product by Barcode'}
      />
    </div>
  );
}
