import React, { useEffect, useState, useCallback } from 'react';
import { Search, ShoppingCart, Minus, Plus, Trash2, CheckCircle, ScanBarcode, ChevronRight } from 'lucide-react';
import { Product, CartItem, PaymentType } from '../types';
import { api } from '../services/api';
import { formatMoney, getCategoryIcon } from '../utils/helpers';
import { LoadingSpinner } from '../components/States';
import { useToast } from '../components/Toast';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { Modal } from '../components/Modal';

const CATEGORIES = ['Grocery', 'Biscuits', 'Snacks', 'Beverages', 'Household', 'Personal Care', 'Instant Food', 'Other'];

interface SalePageProps {
  onNavigate: (page: string) => void;
}

export function SalePage({ onNavigate }: SalePageProps) {
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<Record<number, number>>({}); // productId -> qty
  const [paymentType, setPaymentType] = useState<PaymentType>('cash');
  const [notes, setNotes] = useState('');
  const [completing, setCompleting] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [scanFeedback, setScanFeedback] = useState<string | null>(null);
  const [showSuccess, setShowSuccess] = useState<{ total: number; profit: number } | null>(null);

  // Unknown-barcode quick add / link modal state
  const [unknownBarcode, setUnknownBarcode] = useState<string | null>(null);
  const [unknownTab, setUnknownTab] = useState<'new' | 'link'>('new');
  const [foundOnlineHint, setFoundOnlineHint] = useState<string | null>(null);
  const [linkSearch, setLinkSearch] = useState('');
  const [savingQuick, setSavingQuick] = useState(false);
  const [quickForm, setQuickForm] = useState({
    name: '',
    category: 'Grocery',
    brand: '',
    size_variant: '',
    sell_price: '',
    cost_price: '0',
    stock: '1',
  });

  const { showToast } = useToast();

  const load = useCallback(async () => {
    try {
      const prods = await api.products.getAll();
      setAllProducts(prods);
    } catch {
      showToast('Could not load products.', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const products = allProducts.filter(p => p.stock > 0);

  const cartItems: CartItem[] = Object.entries(cart)
    .map(([id, qty]) => ({ product: products.find(p => p.id === Number(id))!, qty }))
    .filter(item => item.product && item.qty > 0);

  const total = cartItems.reduce((sum, item) => sum + item.product.sell_price * item.qty, 0);

  const setQty = (productId: number, qty: number) => {
    const product = products.find(p => p.id === productId);
    if (!product) return;
    if (qty > product.stock) {
      showToast(`Only ${product.stock} available for "${product.name}".`, 'error');
      return;
    }
    if (qty <= 0) {
      setCart(c => { const n = { ...c }; delete n[productId]; return n; });
    } else {
      setCart(c => ({ ...c, [productId]: qty }));
    }
  };

  const addScannedProductToCart = useCallback((product: Product) => {
    if (product.stock <= 0) {
      const msg = `${product.name} is out of stock (0 left).`;
      setScanFeedback(msg);
      showToast(msg, 'error');
      return;
    }
    if (product.sell_price <= 0) {
      showToast(`"${product.name}" has ₹0 selling price — update price in Stock.`, 'info');
    }
    const currentQty = cart[product.id] || 0;
    if (currentQty + 1 > product.stock) {
      const msg = `Only ${product.stock} available for "${product.name}".`;
      setScanFeedback(msg);
      showToast(msg, 'error');
      return;
    }
    const nextQty = currentQty + 1;
    const remaining = Math.round((product.stock - nextQty) * 10000) / 10000;
    setCart(c => ({ ...c, [product.id]: nextQty }));
    const label = `${product.name} · ${formatMoney(product.sell_price)} (${nextQty} in bill · ${remaining} left)`;
    setScanFeedback(label);
    showToast(`Added ${product.name} · ${formatMoney(product.sell_price)}`);
  }, [cart, showToast]);

  const handleBarcodeScan = useCallback(async (code: string) => {
    const localMatch = allProducts.find(p => p.barcode === code);
    if (localMatch) {
      addScannedProductToCart(localMatch);
      return;
    }

    setScanFeedback(`Looking up ${code}…`);
    try {
      const res = await api.products.lookup(code);
      if (res.foundInStore && res.product) {
        await load();
        addScannedProductToCart(res.product);
        return;
      }

      // Not in store yet: close camera modal and open quick-add / link sheet
      setShowScanner(false);
      setScanFeedback(null);
      setUnknownBarcode(code);
      setLinkSearch(res.name || '');
      setUnknownTab('new');
      setFoundOnlineHint(
        res.foundOnline && res.name
          ? `Found online${res.source ? ` (${res.source})` : ''}. Confirm price & stock to add to bill.`
          : 'Not found online. Enter details or link to an existing product.'
      );
      setQuickForm({
        name: res.name || '',
        category: res.category && CATEGORIES.includes(res.category) ? res.category : 'Grocery',
        brand: res.brand || '',
        size_variant: res.size_variant || '',
        sell_price: res.sell_price ? String(res.sell_price) : '',
        cost_price: '0',
        stock: '1',
      });
    } catch (err: any) {
      setScanFeedback(null);
      showToast(err.message || `Could not look up barcode ${code}.`, 'error');
    }
  }, [allProducts, addScannedProductToCart, load, showToast]);

  const handleQuickSaveAndAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unknownBarcode) return;
    if (!quickForm.name.trim()) { showToast('Product name is required.', 'error'); return; }
    if (quickForm.sell_price === '') { showToast('Please enter the selling price.', 'error'); return; }
    const stockVal = parseFloat(quickForm.stock || '1');
    if (!Number.isFinite(stockVal) || stockVal < 1) {
      showToast('Enter at least 1 in stock to sell.', 'error');
      return;
    }

    setSavingQuick(true);
    try {
      const created = await api.products.create({
        name: quickForm.name.trim(),
        category: quickForm.category,
        brand: quickForm.brand.trim() || undefined,
        size_variant: quickForm.size_variant.trim() || undefined,
        barcode: unknownBarcode,
        sell_price: parseFloat(quickForm.sell_price),
        cost_price: parseFloat(quickForm.cost_price || '0'),
        stock: stockVal,
      });
      await load();
      setCart(c => ({ ...c, [created.id]: 1 }));
      showToast(`Saved "${quickForm.name.trim()}" & added 1 to bill!`);
      setUnknownBarcode(null);
    } catch (err: any) {
      showToast(err.message || 'Could not save product.', 'error');
    } finally {
      setSavingQuick(false);
    }
  };

  const handleLinkExisting = async (product: Product) => {
    if (!unknownBarcode) return;
    setSavingQuick(true);
    try {
      const res = await api.products.setBarcode(product.id, unknownBarcode);
      await load();
      setUnknownBarcode(null);
      if (res.product.stock > 0) {
        setCart(c => ({ ...c, [res.product.id]: (c[res.product.id] || 0) + 1 }));
        showToast(`Linked barcode to "${res.product.name}" & added to bill!`);
      } else {
        showToast(`Linked barcode to "${res.product.name}" (0 in stock).`, 'info');
      }
    } catch (err: any) {
      showToast(err.message || 'Could not link barcode.', 'error');
    } finally {
      setSavingQuick(false);
    }
  };

  const filteredProducts = products.filter(p => {
    const q = search.toLowerCase();
    return !q || (p.name + ' ' + p.category + ' ' + (p.brand || '') + ' ' + (p.barcode || '')).toLowerCase().includes(q);
  });

  const handleCompleteSale = async () => {
    if (cartItems.length === 0) {
      showToast('Add products to the sale first.', 'error');
      return;
    }
    setCompleting(true);
    try {
      const result = await api.sales.create({
        items: cartItems.map(item => ({ product_id: item.product.id, qty: item.qty })),
        payment_type: paymentType,
        notes: notes.trim() || undefined,
      });
      setShowSuccess({ total: result.total, profit: result.profit });
      setCart({});
      setSearch('');
      setNotes('');
      await load(); // refresh stock
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setCompleting(false);
    }
  };

  if (showSuccess) {
    return (
      <div className="page-container flex flex-col items-center justify-center min-h-[70vh]">
        <div className="text-6xl mb-5">🎉</div>
        <CheckCircle size={48} className="text-emerald-500 mb-4" />
        <h2 className="text-2xl font-black text-slate-900 mb-2">Sale Complete!</h2>
        <p className="text-slate-500 mb-6 text-center">The sale has been recorded and stock updated.</p>
        <div className="card w-full p-5 mb-6 text-center">
          <div className="text-sm text-slate-500 mb-1">Total</div>
          <div className="text-3xl font-black text-slate-900 mb-3">{formatMoney(showSuccess.total)}</div>
          <div className="text-sm text-slate-500 mb-1">Estimated Profit</div>
          <div className="text-xl font-bold text-emerald-600">{formatMoney(showSuccess.profit)}</div>
        </div>
        <div className="flex gap-3 w-full">
          <button onClick={() => setShowSuccess(null)} className="btn-primary flex-1">
            New Sale
          </button>
          <button onClick={() => onNavigate('home')} className="btn-secondary flex-1">
            Go Home
          </button>
        </div>
      </div>
    );
  }

  if (loading) return <LoadingSpinner />;

  return (
    <div className="page-container">
      <div className="mb-4">
        <h1 className="text-xl font-black text-slate-900">New Sale</h1>
        <p className="text-xs text-slate-500 mt-0.5">{products.length} products available</p>
      </div>

      {/* Search + Barcode Scan */}
      <div className="flex gap-2 mb-4">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            className="input-field pl-10"
            placeholder="Search product…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            autoFocus
          />
        </div>
        <button
          type="button"
          onClick={() => { setScanFeedback(null); setShowScanner(true); }}
          className="px-4 rounded-xl bg-slate-900 text-white font-bold text-sm flex items-center gap-1.5 active:scale-95 transition-transform flex-shrink-0"
          title="Scan Barcode"
        >
          <ScanBarcode size={18} />
          <span>Scan</span>
        </button>
      </div>

      {/* Product list */}
      <div className="card divide-y divide-slate-50 mb-4">
        {filteredProducts.length === 0 ? (
          <div className="py-8 text-center text-slate-400 text-sm">No products found</div>
        ) : (
          filteredProducts.map(product => {
            const qty = cart[product.id] || 0;
            return (
              <div key={product.id} className="flex gap-3 items-center px-4 py-3.5">
                <div className="w-11 h-11 rounded-2xl bg-slate-50 flex items-center justify-center text-2xl flex-shrink-0">
                  {getCategoryIcon(product.category)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-slate-900 text-sm truncate">
                    {product.name}
                    {product.size_variant && <span className="text-slate-400 font-normal"> {product.size_variant}</span>}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {formatMoney(product.sell_price)} · {product.stock} left
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  {qty > 0 ? (
                    <>
                      <button
                        onClick={() => setQty(product.id, qty - 1)}
                        className="qty-btn active:scale-90 transition-transform"
                      >
                        <Minus size={14} />
                      </button>
                      <span className="w-8 text-center font-black text-slate-900">{qty}</span>
                      <button
                        onClick={() => setQty(product.id, qty + 1)}
                        className="qty-btn active:scale-90 transition-transform"
                      >
                        <Plus size={14} />
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() => setQty(product.id, 1)}
                      className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center active:scale-90 transition-transform"
                    >
                      <Plus size={16} />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Cart summary (sticky bottom) */}
      {cartItems.length > 0 && (
        <div className="fixed bottom-16 left-1/2 -translate-x-1/2 w-full max-w-app px-4 pb-2 z-30">
          <div className="bg-white rounded-3xl shadow-modal border border-slate-100 p-4">
            {/* Cart items */}
            <div className="space-y-1.5 mb-3 max-h-28 overflow-y-auto">
              {cartItems.map(({ product, qty }) => (
                <div key={product.id} className="flex justify-between items-center text-sm">
                  <div className="truncate flex-1 pr-2">
                    <span className="text-slate-700 font-medium">
                      {product.name} × {qty}
                    </span>
                    <span className="text-[11px] text-slate-400 ml-1.5">
                      (Stock: {product.stock} → {Math.round((product.stock - qty) * 10000) / 10000})
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-900 font-bold">{formatMoney(product.sell_price * qty)}</span>
                    <button onClick={() => setQty(product.id, 0)}>
                      <Trash2 size={13} className="text-slate-300 active:text-red-500" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Optional note */}
            <input
              className="w-full px-3 py-2 mb-2.5 text-xs rounded-xl bg-slate-50 border border-slate-100 text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-slate-300"
              placeholder="Optional note (e.g. customer name)"
              value={notes}
              onChange={e => setNotes(e.target.value)}
            />

            {/* Payment type */}
            <div className="flex gap-2 mb-3">
              {(['cash', 'upi', 'other'] as const).map(type => (
                <button
                  key={type}
                  onClick={() => setPaymentType(type)}
                  className={`flex-1 py-2 rounded-xl text-xs font-bold transition-colors ${
                    paymentType === type ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {type === 'cash' ? '💵 Cash' : type === 'upi' ? '📱 UPI' : '💳 Other'}
                </button>
              ))}
            </div>

            {/* Total & complete */}
            <div className="flex items-center gap-3">
              <div>
                <div className="text-xs text-slate-500">Total</div>
                <div className="text-xl font-black text-slate-900">{formatMoney(total)}</div>
              </div>
              <button
                onClick={handleCompleteSale}
                disabled={completing}
                className="flex-1 bg-slate-900 text-white font-bold py-3.5 rounded-2xl text-sm active:scale-95 transition-transform disabled:opacity-50 flex items-center justify-center gap-2"
              >
                <ShoppingCart size={18} />
                {completing ? 'Processing…' : 'Complete Sale'}
              </button>
            </div>
          </div>
        </div>
      )}

      <BarcodeScannerModal
        open={showScanner}
        onClose={() => setShowScanner(false)}
        onScan={handleBarcodeScan}
        title="Scan to Add to Bill"
        continuous={true}
        scanFeedback={scanFeedback}
        footerAction={cartItems.length > 0 ? (
          <button
            type="button"
            onClick={() => setShowScanner(false)}
            className="btn-primary flex items-center justify-center gap-2"
          >
            <ShoppingCart size={16} />
            View Bill ({cartItems.reduce((s, i) => s + i.qty, 0)} items · {formatMoney(total)})
          </button>
        ) : undefined}
      />

      {/* Quick Add / Link Unknown Barcode Modal */}
      <Modal
        open={unknownBarcode !== null}
        onClose={() => setUnknownBarcode(null)}
        title={`Barcode: ${unknownBarcode || ''}`}
      >
        {foundOnlineHint && (
          <div className="bg-slate-50 text-slate-600 text-xs px-3 py-2 rounded-xl mb-3">
            {foundOnlineHint}
          </div>
        )}

        <div className="flex bg-slate-100 p-1 rounded-xl mb-4">
          <button
            type="button"
            onClick={() => setUnknownTab('new')}
            className={`flex-1 py-2 rounded-lg text-xs font-bold transition-colors ${unknownTab === 'new' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
          >
            Save & Add to Bill
          </button>
          <button
            type="button"
            onClick={() => setUnknownTab('link')}
            className={`flex-1 py-2 rounded-lg text-xs font-bold transition-colors ${unknownTab === 'link' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
          >
            Link Existing Product
          </button>
        </div>

        {unknownTab === 'new' ? (
          <form onSubmit={handleQuickSaveAndAdd} className="space-y-3">
            <div>
              <label className="label">Product Name *</label>
              <input
                className="input-field"
                placeholder="e.g. Tata Salt 1kg"
                value={quickForm.name}
                onChange={e => setQuickForm(f => ({ ...f, name: e.target.value }))}
                autoFocus
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Selling Price (₹) *</label>
                <input
                  className="input-field"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="28"
                  inputMode="decimal"
                  value={quickForm.sell_price}
                  onChange={e => setQuickForm(f => ({ ...f, sell_price: e.target.value }))}
                />
              </div>
              <div>
                <label className="label">Opening Stock *</label>
                <input
                  className="input-field"
                  type="number"
                  step="any"
                  min="1"
                  placeholder="1"
                  inputMode="decimal"
                  value={quickForm.stock}
                  onChange={e => setQuickForm(f => ({ ...f, stock: e.target.value }))}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Purchase Price (₹)</label>
                <input
                  className="input-field"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0"
                  inputMode="decimal"
                  value={quickForm.cost_price}
                  onChange={e => setQuickForm(f => ({ ...f, cost_price: e.target.value }))}
                />
              </div>
              <div>
                <label className="label">Category</label>
                <select
                  className="input-field"
                  value={quickForm.category}
                  onChange={e => setQuickForm(f => ({ ...f, category: e.target.value }))}
                >
                  {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            </div>
            <button type="submit" className="btn-primary" disabled={savingQuick}>
              {savingQuick ? 'Saving…' : 'Save & Add 1 to Bill'}
            </button>
          </form>
        ) : (
          <div>
            <input
              className="input-field mb-3"
              placeholder="Search existing product to link…"
              value={linkSearch}
              onChange={e => setLinkSearch(e.target.value)}
            />
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-50">
              {allProducts
                .filter(p => {
                  const q = linkSearch.toLowerCase();
                  return !q || (p.name + ' ' + p.category + ' ' + (p.brand || '')).toLowerCase().includes(q);
                })
                .map(p => (
                  <button
                    key={p.id}
                    type="button"
                    disabled={savingQuick}
                    onClick={() => handleLinkExisting(p)}
                    className="w-full flex items-center justify-between py-3 text-left active:bg-slate-50"
                  >
                    <div>
                      <div className="text-sm font-semibold text-slate-900">
                        {p.name} {p.size_variant && <span className="text-slate-400 font-normal">{p.size_variant}</span>}
                      </div>
                      <div className="text-xs text-slate-500">
                        {formatMoney(p.sell_price)} · Stock: {p.stock}
                        {p.barcode ? ` · Barcode: ${p.barcode}` : ''}
                      </div>
                    </div>
                    <ChevronRight size={16} className="text-slate-300" />
                  </button>
                ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
