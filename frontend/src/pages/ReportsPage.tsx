import React, { useEffect, useState, useCallback } from 'react';
import { TrendingUp, TrendingDown, Package, ShoppingBag, Calendar } from 'lucide-react';
import { ReportData, Sale } from '../types';
import { api } from '../services/api';
import { formatMoney, formatDate, formatTime, getPaymentLabel } from '../utils/helpers';
import { LoadingSpinner } from '../components/States';
import { useToast } from '../components/Toast';

type Period = 'today' | 'week' | 'month';

export function ReportsPage() {
  const [period, setPeriod] = useState<Period>('today');
  const [report, setReport] = useState<ReportData | null>(null);
  const [sales, setSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);
  const { showToast } = useToast();

  const load = useCallback(async (p: Period) => {
    setLoading(true);
    try {
      const [rep, salesData] = await Promise.all([
        api.reports.get(p),
        api.sales.getAll({ period: p, limit: p === 'today' ? 50 : 100 }),
      ]);
      setReport(rep);
      setSales(salesData);
    } catch {
      showToast('Could not load reports.', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(period); }, [period]);

  return (
    <div className="page-container">
      <div className="mb-5">
        <h1 className="text-xl font-black text-slate-900">Sales & Profit</h1>
        <p className="text-xs text-slate-500 mt-0.5">Financial summary for your shop</p>
      </div>

      {/* Period selector */}
      <div className="flex gap-2 mb-5">
        {(['today', 'week', 'month'] as Period[]).map(p => (
          <button
            key={p}
            onClick={() => setPeriod(p)}
            className={`flex-1 py-2.5 rounded-xl text-sm font-bold transition-colors ${
              period === p ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
            }`}
          >
            {p === 'today' ? 'Today' : p === 'week' ? 'This Week' : 'This Month'}
          </button>
        ))}
      </div>

      {loading ? <LoadingSpinner /> : report && (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-2 gap-3 mb-5">
            <div className="stat-card col-span-2">
              <p className="text-xs text-slate-500 font-medium mb-1">Total Sales</p>
              <p className="text-3xl font-black text-slate-900">{formatMoney(report.summary.total_sales)}</p>
              <p className="text-xs text-slate-400 mt-1">{report.summary.total_transactions} transactions</p>
            </div>
            <div className="stat-card">
              <p className="text-xs text-slate-500 font-medium mb-1">Gross Profit</p>
              <p className={`text-2xl font-black ${report.summary.total_profit >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                {formatMoney(report.summary.total_profit)}
              </p>
            </div>
            <div className="stat-card">
              <p className="text-xs text-slate-500 font-medium mb-1">Expenses</p>
              <p className="text-2xl font-black text-red-500">
                {formatMoney(report.summary.total_expenses)}
              </p>
            </div>
            <div className="stat-card col-span-2 bg-slate-900">
              <p className="text-xs text-slate-400 font-medium mb-1">Net Profit (est.)</p>
              <p className={`text-3xl font-black ${report.summary.net_profit >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                {formatMoney(report.summary.net_profit)}
              </p>
              <p className="text-xs text-slate-500 mt-1">after expenses</p>
            </div>
          </div>

          {/* Payment breakdown */}
          {report.payment_breakdown.length > 0 && (
            <div className="card p-4 mb-4">
              <h3 className="font-bold text-slate-800 text-sm mb-3">Payment Methods</h3>
              <div className="space-y-2">
                {report.payment_breakdown.map(pb => (
                  <div key={pb.payment_type} className="flex justify-between items-center">
                    <div className="flex items-center gap-2">
                      <span>{pb.payment_type === 'cash' ? '💵' : pb.payment_type === 'upi' ? '📱' : '💳'}</span>
                      <span className="text-sm font-medium text-slate-700">{getPaymentLabel(pb.payment_type)}</span>
                      <span className="text-xs text-slate-400">({pb.count} sales)</span>
                    </div>
                    <span className="font-bold text-slate-900 text-sm">{formatMoney(pb.total)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Top products */}
          {report.top_products.length > 0 && (
            <div className="card p-4 mb-4">
              <h3 className="font-bold text-slate-800 text-sm mb-3">Top Products</h3>
              <div className="space-y-2.5">
                {report.top_products.slice(0, 5).map((p, i) => (
                  <div key={p.product_name} className="flex items-center gap-3">
                    <div className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center text-xs font-black text-slate-500">
                      {i + 1}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate">{p.product_name}</div>
                      <div className="text-xs text-slate-500">{p.total_qty} sold · profit {formatMoney(p.total_profit)}</div>
                    </div>
                    <div className="font-bold text-sm text-slate-900">{formatMoney(p.total_sales)}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Daily breakdown */}
          {report.daily.length > 0 && period !== 'today' && (
            <div className="card p-4 mb-4">
              <h3 className="font-bold text-slate-800 text-sm mb-3">
                <Calendar size={14} className="inline mr-1.5" />
                Daily Breakdown
              </h3>
              <div className="space-y-2">
                {report.daily.map(d => (
                  <div key={d.day} className="flex justify-between items-center py-2 border-b border-slate-50 last:border-0">
                    <div>
                      <div className="text-sm font-medium text-slate-800">{formatDate(d.day)}</div>
                      <div className="text-xs text-slate-500">{d.transactions} sales</div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-slate-900 text-sm">{formatMoney(d.sales)}</div>
                      <div className="text-xs text-emerald-600">+{formatMoney(d.profit)}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Sales history */}
          <div className="card p-4 mb-4">
            <h3 className="font-bold text-slate-800 text-sm mb-3">Sales History</h3>
            {sales.length === 0 ? (
              <p className="text-sm text-slate-400 py-4 text-center">No sales in this period.</p>
            ) : (
              <div className="space-y-0">
                {sales.map(sale => (
                  <div key={sale.id} className="py-3 border-b border-slate-50 last:border-0">
                    <div className="flex justify-between items-start">
                      <div>
                        <div className="text-sm font-bold text-slate-900">{formatMoney(sale.total)}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {formatTime(sale.created_at)}
                          {' · '}{getPaymentLabel(sale.payment_type)}
                          {' · '}{sale.items?.length || 0} items
                        </div>
                      </div>
                      <div className="text-sm font-bold text-emerald-600">+{formatMoney(sale.profit)}</div>
                    </div>
                    {sale.items && sale.items.length > 0 && (
                      <div className="mt-1.5 text-xs text-slate-400">
                        {sale.items.slice(0, 3).map(i => `${i.product_name} ×${i.qty}`).join(' · ')}
                        {sale.items.length > 3 ? ` +${sale.items.length - 3} more` : ''}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
