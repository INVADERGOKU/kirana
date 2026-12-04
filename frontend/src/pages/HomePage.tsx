import React, { useEffect, useState, useCallback } from 'react';
import { ShoppingCart, Package, Truck, TrendingUp, AlertTriangle, ArrowRight, Settings } from 'lucide-react';
import { DashboardData, Product, Sale } from '../types';
import { api } from '../services/api';
import { formatMoney, formatTime, getCategoryIcon } from '../utils/helpers';
import { LoadingSpinner } from '../components/States';

interface HomeProps {
  onNavigate: (page: string) => void;
  onOpenPin: () => void;
}

export function HomePage({ onNavigate, onOpenPin }: HomeProps) {
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [lowStock, setLowStock] = useState<Product[]>([]);
  const [recentSales, setRecentSales] = useState<Sale[]>([]);
  const [shopName, setShopName] = useState('Shree Kirana Store');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const [dash, products, sales, settings] = await Promise.all([
        api.dashboard.get(),
        api.products.getLowStock(),
        api.sales.getAll({ limit: 5 }),
        api.settings.get(),
      ]);
      setDashboard(dash);
      setLowStock(products.slice(0, 6));
      setRecentSales(sales);
      setShopName(settings.shop_name);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Auto-refresh every 30s
  useEffect(() => {
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [load]);

  if (loading) return <LoadingSpinner />;

  return (
    <div className="page-container">
      {/* Header */}
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-xl font-black text-slate-900">{shopName}</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}
          </p>
        </div>
        <button
          onClick={() => onNavigate('settings')}
          className="p-2.5 rounded-xl bg-slate-100 text-slate-500 active:scale-90 transition-transform"
        >
          <Settings size={18} />
        </button>
      </div>

      {/* Stats grid */}
      {dashboard && (
        <div className="grid grid-cols-2 gap-3 mb-5">
          <div className="stat-card">
            <p className="text-xs text-slate-500 font-medium mb-1">Today's Sales</p>
            <p className="text-2xl font-black text-slate-900">{formatMoney(dashboard.today_sales)}</p>
            <p className="text-xs text-slate-400 mt-1">{dashboard.today_transactions} transactions</p>
          </div>
          <div className="stat-card">
            <p className="text-xs text-slate-500 font-medium mb-1">Estimated Profit</p>
            <p className={`text-2xl font-black ${dashboard.today_profit >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
              {formatMoney(dashboard.today_profit)}
            </p>
            <p className="text-xs text-slate-400 mt-1">gross margin</p>
          </div>
          <div className="stat-card">
            <p className="text-xs text-slate-500 font-medium mb-1">Products Sold</p>
            <p className="text-2xl font-black text-slate-900">{dashboard.today_units}</p>
            <p className="text-xs text-slate-400 mt-1">units today</p>
          </div>
          <div className="stat-card">
            <p className="text-xs text-slate-500 font-medium mb-1">Low Stock</p>
            <p className={`text-2xl font-black ${(dashboard.low_stock_count + dashboard.out_of_stock_count) > 0 ? 'text-orange-600' : 'text-slate-900'}`}>
              {dashboard.low_stock_count + dashboard.out_of_stock_count}
            </p>
            <p className="text-xs text-slate-400 mt-1">
              {dashboard.out_of_stock_count > 0 ? `${dashboard.out_of_stock_count} out of stock` : 'products'}
            </p>
          </div>
        </div>
      )}

      {/* Quick actions */}
      <div className="grid grid-cols-2 gap-3 mb-5">
        <button
          onClick={() => onNavigate('sale')}
          className="bg-slate-900 text-white rounded-2xl p-4 text-left active:scale-95 transition-transform"
        >
          <ShoppingCart size={22} className="mb-2 opacity-90" />
          <div className="font-bold text-base">New Sale</div>
          <div className="text-xs text-slate-400 mt-0.5">Record customer purchase</div>
        </button>
        <button
          onClick={() => onNavigate('purchase')}
          className="bg-slate-800 text-white rounded-2xl p-4 text-left active:scale-95 transition-transform"
        >
          <Truck size={22} className="mb-2 opacity-90" />
          <div className="font-bold text-base">Add Purchase</div>
          <div className="text-xs text-slate-400 mt-0.5">Add incoming stock</div>
        </button>
        <button
          onClick={() => onNavigate('products')}
          className="bg-white border border-slate-200 rounded-2xl p-4 text-left active:scale-95 transition-transform"
        >
          <Package size={22} className="mb-2 text-slate-700" />
          <div className="font-bold text-base text-slate-900">Products</div>
          <div className="text-xs text-slate-500 mt-0.5">Search & manage stock</div>
        </button>
        <button
          onClick={onOpenPin}
          className="bg-white border border-slate-200 rounded-2xl p-4 text-left active:scale-95 transition-transform"
        >
          <TrendingUp size={22} className="mb-2 text-slate-700" />
          <div className="font-bold text-base text-slate-900">Sales & Profit</div>
          <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1">
            <span>🔐</span> Owner PIN required
          </div>
        </button>
      </div>

      {/* Low Stock Alert */}
      {lowStock.length > 0 && (
        <div className="card p-4 mb-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <AlertTriangle size={16} className="text-orange-500" />
              <h3 className="font-bold text-slate-800 text-sm">Low Stock</h3>
            </div>
            <button
              onClick={() => onNavigate('products')}
              className="text-xs text-slate-500 flex items-center gap-1 active:opacity-70"
            >
              View all <ArrowRight size={12} />
            </button>
          </div>
          <div className="space-y-0">
            {lowStock.map(p => (
              <div key={p.id} className="flex items-center justify-between py-2.5 border-b border-slate-50 last:border-0">
                <div className="flex items-center gap-2.5">
                  <span className="text-lg">{getCategoryIcon(p.category)}</span>
                  <div>
                    <div className="text-sm font-medium text-slate-800">
                      {p.name} {p.size_variant && <span className="text-slate-400 font-normal">{p.size_variant}</span>}
                    </div>
                    <div className="text-xs text-slate-500">{p.stock} remaining</div>
                  </div>
                </div>
                <span className={`pill ${p.stock <= 0 ? 'pill-red' : 'pill-orange'}`}>
                  {p.stock <= 0 ? 'Out' : 'Low'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recent Sales */}
      <div className="card p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-bold text-slate-800 text-sm">Recent Sales</h3>
          <button
            onClick={() => onNavigate('sales-history')}
            className="text-xs text-slate-500 flex items-center gap-1 active:opacity-70"
          >
            View all <ArrowRight size={12} />
          </button>
        </div>
        {recentSales.length === 0 ? (
          <p className="text-sm text-slate-400 py-3 text-center">No sales recorded yet.</p>
        ) : (
          <div className="space-y-0">
            {recentSales.map(sale => (
              <div key={sale.id} className="flex items-center justify-between py-2.5 border-b border-slate-50 last:border-0">
                <div>
                  <div className="text-sm font-semibold text-slate-900">{formatMoney(sale.total)}</div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    {formatTime(sale.created_at)} · {sale.items?.length || 0} products · {sale.payment_type}
                  </div>
                </div>
                <div className="text-sm font-bold text-emerald-600">
                  +{formatMoney(sale.profit)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
