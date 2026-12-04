import React, { useEffect, useState, useRef } from 'react';
import { ArrowLeft, Store, Lock, Truck, Upload, Download, Receipt } from 'lucide-react';
import { api } from '../services/api';
import { LoadingSpinner } from '../components/States';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';

import { todayString } from '../utils/helpers';

function parseCsvRow(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

interface SettingsPageProps {
  onNavigate: (page: string) => void;
  onOpenPinForExpenses: () => void;
}

export function SettingsPage({ onNavigate, onOpenPinForExpenses }: SettingsPageProps) {
  const [shopName, setShopName] = useState('Shree Kirana Store');
  const [lowStockDefault, setLowStockDefault] = useState('5');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [showPinModal, setShowPinModal] = useState(false);
  const [pinForm, setPinForm] = useState({ current_pin: '', new_pin: '', confirm_pin: '' });
  const [changingPin, setChangingPin] = useState(false);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { showToast } = useToast();

  useEffect(() => {
    api.settings.get()
      .then(s => {
        setShopName(s.shop_name);
        setLowStockDefault(String(s.low_stock_default));
      })
      .catch(() => showToast('Could not load settings.', 'error'))
      .finally(() => setLoading(false));
  }, []);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shopName.trim()) { showToast('Shop name is required.', 'error'); return; }
    setSaving(true);
    try {
      await api.settings.update({
        shop_name: shopName.trim(),
        low_stock_default: parseInt(lowStockDefault) || 5,
      });
      showToast('Settings saved!');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pinForm.new_pin.length < 4) {
      showToast('New PIN must be at least 4 digits.', 'error');
      return;
    }
    if (pinForm.new_pin !== pinForm.confirm_pin) {
      showToast('New PINs do not match.', 'error');
      return;
    }
    setChangingPin(true);
    try {
      await api.settings.changePin({
        current_pin: pinForm.current_pin,
        new_pin: pinForm.new_pin,
      });
      showToast('Owner PIN updated!');
      setShowPinModal(false);
      setPinForm({ current_pin: '', new_pin: '', confirm_pin: '' });
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setChangingPin(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      const products = await api.products.getAll();
      const headers = ['name', 'category', 'brand', 'size', 'barcode', 'purchase_price', 'selling_price', 'opening_stock', 'low_stock', 'supplier'];
      const rows = products.map(p => [
        `"${(p.name || '').replace(/"/g, '""')}"`,
        `"${(p.category || '').replace(/"/g, '""')}"`,
        `"${(p.brand || '').replace(/"/g, '""')}"`,
        `"${(p.size_variant || '').replace(/"/g, '""')}"`,
        `"${(p.barcode || '').replace(/"/g, '""')}"`,
        p.cost_price,
        p.sell_price,
        p.stock,
        p.low_stock_threshold,
        `"${(p.supplier_name || '').replace(/"/g, '""')}"`,
      ].join(','));

      const csv = [headers.join(','), ...rows].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `kirana-products-${todayString()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`Exported ${products.length} products.`);
    } catch {
      showToast('Export failed.', 'error');
    }
  };

  const handleImportCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      if (lines.length < 2) {
        showToast('CSV file is empty or missing rows.', 'error');
        return;
      }

      const headers = parseCsvRow(lines[0]).map(h => h.toLowerCase());
      const productsToImport = [];

      for (let i = 1; i < lines.length; i++) {
        const cols = parseCsvRow(lines[i]);
        const getCol = (name: string) => {
          const idx = headers.indexOf(name);
          return idx >= 0 ? (cols[idx] || '') : '';
        };

        const name = getCol('name');
        if (!name) continue;

        const costVal = parseFloat(getCol('purchase_price') || getCol('cost_price'));
        const sellVal = parseFloat(getCol('selling_price') || getCol('sell_price'));
        const stockVal = parseFloat(getCol('opening_stock') || getCol('stock'));
        const lowVal = parseFloat(getCol('low_stock') || getCol('low_stock_threshold'));

        productsToImport.push({
          name,
          category: getCol('category') || 'General',
          brand: getCol('brand') || undefined,
          size_variant: getCol('size') || getCol('size_variant') || undefined,
          barcode: getCol('barcode') || undefined,
          cost_price: Number.isFinite(costVal) && costVal >= 0 ? costVal : 0,
          sell_price: Number.isFinite(sellVal) && sellVal >= 0 ? sellVal : 0,
          stock: Number.isFinite(stockVal) && stockVal >= 0 ? stockVal : 0,
          low_stock_threshold: Number.isFinite(lowVal) && lowVal >= 0 ? lowVal : undefined,
        });
      }

      if (productsToImport.length === 0) {
        showToast('No valid products found in CSV.', 'error');
        return;
      }

      const res = await api.products.bulkImport(productsToImport);
      showToast(`Imported ${res.count} products!`);
    } catch (err: any) {
      showToast(err.message || 'CSV import failed.', 'error');
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div className="page-container">
      <div className="flex items-center gap-3 mb-5">
        <button
          onClick={() => onNavigate('home')}
          className="p-2 rounded-xl bg-slate-100 text-slate-600 active:scale-90 transition-transform"
        >
          <ArrowLeft size={18} />
        </button>
        <div>
          <h1 className="text-xl font-black text-slate-900">Settings</h1>
          <p className="text-xs text-slate-500 mt-0.5">Shop preferences & tools</p>
        </div>
      </div>

      {/* Quick Links */}
      <div className="card divide-y divide-slate-50 mb-5">
        <button
          onClick={() => onNavigate('suppliers')}
          className="w-full flex items-center justify-between p-4 text-left active:bg-slate-50"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-slate-700">
              <Truck size={18} />
            </div>
            <div>
              <div className="font-semibold text-sm text-slate-900">Suppliers</div>
              <div className="text-xs text-slate-500">Manage suppliers & phone numbers</div>
            </div>
          </div>
          <span className="text-slate-400">›</span>
        </button>

        <button
          onClick={onOpenPinForExpenses}
          className="w-full flex items-center justify-between p-4 text-left active:bg-slate-50"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-slate-700">
              <Receipt size={18} />
            </div>
            <div>
              <div className="font-semibold text-sm text-slate-900">Expenses 🔐</div>
              <div className="text-xs text-slate-500">Electricity, transport & shop costs</div>
            </div>
          </div>
          <span className="text-slate-400">›</span>
        </button>
      </div>

      {/* Shop Settings Form */}
      <form onSubmit={handleSaveSettings} className="card p-4 space-y-4 mb-5">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
          <Store size={16} />
          <span>Shop Details</span>
        </div>

        <div>
          <label className="label">Shop Name</label>
          <input
            className="input-field"
            value={shopName}
            onChange={e => setShopName(e.target.value)}
            placeholder="Shree Kirana Store"
          />
        </div>

        <div>
          <label className="label">Default Low-Stock Alert</label>
          <input
            className="input-field"
            type="number"
            min="0"
            inputMode="numeric"
            value={lowStockDefault}
            onChange={e => setLowStockDefault(e.target.value)}
          />
        </div>

        <button type="submit" className="btn-primary" disabled={saving}>
          {saving ? 'Saving…' : 'Save Settings'}
        </button>
      </form>

      {/* Owner PIN */}
      <div className="card p-4 mb-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-slate-700">
              <Lock size={18} />
            </div>
            <div>
              <div className="font-semibold text-sm text-slate-900">Owner PIN</div>
              <div className="text-xs text-slate-500">Protects sales & profit reports</div>
            </div>
          </div>
          <button
            onClick={() => setShowPinModal(true)}
            className="btn-secondary"
          >
            Change PIN
          </button>
        </div>
      </div>

      {/* Catalog Import / Export */}
      <div className="card p-4 space-y-3">
        <div className="font-bold text-sm text-slate-800">Product Catalog (CSV)</div>
        <p className="text-xs text-slate-500">
          Import your real shop product list from CSV or export a backup anytime.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={importing}
            className="btn-secondary flex items-center justify-center gap-2"
          >
            <Upload size={16} />
            {importing ? 'Importing…' : 'Import CSV'}
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="btn-secondary flex items-center justify-center gap-2"
          >
            <Download size={16} />
            Export CSV
          </button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={handleImportCsv}
        />
      </div>

      {/* Change PIN Modal */}
      <Modal open={showPinModal} onClose={() => setShowPinModal(false)} title="Change Owner PIN">
        <form onSubmit={handleChangePin} className="space-y-4">
          <div>
            <label className="label">Current PIN</label>
            <input
              className="input-field"
              type="password"
              inputMode="numeric"
              maxLength={8}
              value={pinForm.current_pin}
              onChange={e => setPinForm(f => ({ ...f, current_pin: e.target.value }))}
            />
          </div>
          <div>
            <label className="label">New PIN (min 4 digits)</label>
            <input
              className="input-field"
              type="password"
              inputMode="numeric"
              maxLength={8}
              value={pinForm.new_pin}
              onChange={e => setPinForm(f => ({ ...f, new_pin: e.target.value }))}
            />
          </div>
          <div>
            <label className="label">Confirm New PIN</label>
            <input
              className="input-field"
              type="password"
              inputMode="numeric"
              maxLength={8}
              value={pinForm.confirm_pin}
              onChange={e => setPinForm(f => ({ ...f, confirm_pin: e.target.value }))}
            />
          </div>
          <button type="submit" className="btn-primary" disabled={changingPin}>
            {changingPin ? 'Updating…' : 'Update PIN'}
          </button>
        </form>
      </Modal>
    </div>
  );
}
