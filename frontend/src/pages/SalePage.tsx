import React, { useEffect, useState, useCallback } from 'react';
import { Search, ShoppingCart, Minus, Plus, Trash2, CheckCircle, ScanBarcode } from 'lucide-react';
import { Product, CartItem, PaymentType } from '../types';
import { api } from '../services/api';
import { formatMoney, getCategoryIcon } from '../utils/helpers';
import { LoadingSpinner } from '../components/States';
import { useToast } from '../components/Toast';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';

interface SalePageProps {
  onNavigate: (page: string) => void;
}

export function SalePage({ onNavigate }: SalePageProps) {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<Record<number, number>>({}); // productId -> qty
  const [paymentType, setPaymentType] = useState<PaymentType>('cash');
  const [notes, setNotes] = useState('');
  const [completing, setCompleting] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [showSuccess, setShowSuccess] = useState<{ total: number; profit: number } | null>(null);
  const { showToast } = useToast();

  const load = useCallback(async () => {
    try {
      const prods = await api.products.getAll();
      setProducts(prods.filter(p => p.stock > 0));
    } catch {
      showToast('Could not load products.', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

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

  const handleBarcodeScan = useCallback(async (code: string) => {
    let product = products.find(p => p.barcode === code);
    if (!product) {
      try {
        product = await api.products.getByBarcode(code);
      } catch {
        showToast(`Product not found for barcode ${code}`, 'error');
        return;
      }
    }
    if (product.stock <= 0) {
      showToast(`${product.name} is out of stock.`, 'error');
      return;
    }
    if (product.sell_price <= 0) {
      showToast(`"${product.name}" has ₹0 selling price — update price in Stock.`, 'info');
    }
    const currentQty = cart[product.id] || 0;
    if (currentQty + 1 > product.stock) {
      showToast(`Only ${product.stock} available for "${product.name}".`, 'error');
      return;
    }
    setCart(c => ({ ...c, [product!.id]: currentQty + 1 }));
    showToast(`Added ${product.name} (${currentQty + 1})`);
  }, [products, cart, showToast]);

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
          onClick={() => setShowScanner(true)}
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
                  <span className="text-slate-700 font-medium truncate flex-1">
                    {product.name} × {qty}
                  </span>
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
      />
    </div>
  );
}
