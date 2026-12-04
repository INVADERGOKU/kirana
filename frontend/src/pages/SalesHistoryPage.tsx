import React, { useEffect, useState, useCallback } from 'react';
import { ArrowLeft, Receipt } from 'lucide-react';
import { Sale } from '../types';
import { api } from '../services/api';
import { formatMoney, formatDate, formatTime, getPaymentLabel, parseUtcDate, toLocalDateString } from '../utils/helpers';
import { LoadingSpinner, EmptyState } from '../components/States';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';

interface SalesHistoryPageProps {
  onNavigate: (page: string) => void;
}

type DateFilter = 'today' | 'yesterday' | 'week' | 'month';

export function SalesHistoryPage({ onNavigate }: SalesHistoryPageProps) {
  const [sales, setSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<DateFilter>('today');
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const { showToast } = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.sales.getAll({ limit: 200 });
      setSales(data);
    } catch {
      showToast('Could not load sales history.', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const now = new Date();
  const todayStr = toLocalDateString(now);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const yesterdayStr = toLocalDateString(yesterday);
  const weekAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const filteredSales = sales.filter(s => {
    const localDate = parseUtcDate(s.created_at);
    const localDayStr = toLocalDateString(localDate);
    if (filter === 'today') return localDayStr === todayStr;
    if (filter === 'yesterday') return localDayStr === yesterdayStr;
    if (filter === 'week') return localDate >= weekAgo;
    if (filter === 'month') return localDate >= monthStart;
    return true;
  });

  if (loading) return <LoadingSpinner />;

  return (
    <div className="page-container">
      <div className="flex items-center gap-3 mb-4">
        <button
          onClick={() => onNavigate('home')}
          className="p-2 rounded-xl bg-slate-100 text-slate-600 active:scale-90 transition-transform"
        >
          <ArrowLeft size={18} />
        </button>
        <div>
          <h1 className="text-xl font-black text-slate-900">Sales History</h1>
          <p className="text-xs text-slate-500 mt-0.5">{filteredSales.length} transactions</p>
        </div>
      </div>

      {/* Period tabs */}
      <div className="flex gap-2 overflow-x-auto pb-2 mb-4 scroll-smooth-x">
        {([
          { key: 'today', label: 'Today' },
          { key: 'yesterday', label: 'Yesterday' },
          { key: 'week', label: 'This Week' },
          { key: 'month', label: 'This Month' },
        ] as const).map(({ key, label }) => (
          <button
            key={key}
            onClick={() => setFilter(key)}
            className={`flex-shrink-0 px-3.5 py-2 rounded-full text-xs font-bold transition-colors ${
              filter === key ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {filteredSales.length === 0 ? (
        <EmptyState
          icon="🧾"
          title="No sales found"
          subtitle="Completed sales will appear here"
        />
      ) : (
        <div className="card divide-y divide-slate-50">
          {filteredSales.map(sale => (
            <div
              key={sale.id}
              onClick={() => setSelectedSale(sale)}
              className="p-4 active:bg-slate-50 cursor-pointer"
            >
              <div className="flex justify-between items-start">
                <div>
                  <div className="text-base font-bold text-slate-900">{formatMoney(sale.total)}</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {formatDate(sale.created_at)} · {formatTime(sale.created_at)} · {getPaymentLabel(sale.payment_type)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-bold text-emerald-600">Profit {formatMoney(sale.profit)}</div>
                  <div className="text-xs text-slate-400">{sale.items?.length || 0} items</div>
                </div>
              </div>
              {sale.items && sale.items.length > 0 && (
                <div className="mt-2 text-xs text-slate-500 truncate">
                  {sale.items.map(i => `${i.product_name} × ${i.qty}`).join(', ')}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Sale Details Modal */}
      <Modal
        open={!!selectedSale}
        onClose={() => setSelectedSale(null)}
        title={selectedSale ? `Sale #${selectedSale.id}` : 'Sale Details'}
      >
        {selectedSale && (
          <div className="space-y-4">
            <div className="bg-slate-50 rounded-2xl p-4 flex justify-between items-center">
              <div>
                <div className="text-xs text-slate-500">{formatDate(selectedSale.created_at)} at {formatTime(selectedSale.created_at)}</div>
                <div className="text-sm font-semibold text-slate-700 mt-1">
                  Payment: {getPaymentLabel(selectedSale.payment_type)}
                </div>
                {selectedSale.notes && (
                  <div className="text-xs text-slate-500 mt-1">Note: {selectedSale.notes}</div>
                )}
              </div>
              <Receipt size={24} className="text-slate-400" />
            </div>

            <div className="divide-y divide-slate-100">
              {selectedSale.items?.map(item => (
                <div key={item.id} className="py-3 flex justify-between items-center">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">{item.product_name}</div>
                    <div className="text-xs text-slate-500">
                      {item.qty} × {formatMoney(item.sell_price)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold text-slate-900">{formatMoney(item.qty * item.sell_price)}</div>
                    <div className="text-xs text-emerald-600">
                      +{formatMoney(item.qty * (item.sell_price - item.cost_price))}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="border-t border-slate-200 pt-3 space-y-1.5">
              <div className="flex justify-between text-base font-black text-slate-900">
                <span>Total</span>
                <span>{formatMoney(selectedSale.total)}</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-emerald-600">
                <span>Estimated Profit</span>
                <span>{formatMoney(selectedSale.profit)}</span>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
