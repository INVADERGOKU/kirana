import React, { useEffect, useState, useCallback } from 'react';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { Expense } from '../types';
import { api } from '../services/api';
import { formatMoney, formatDate } from '../utils/helpers';
import { LoadingSpinner, EmptyState } from '../components/States';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';

interface ExpensesPageProps {
  onNavigate: (page: string) => void;
}

const EXPENSE_CATEGORIES = ['Electricity', 'Transport', 'Shop expenses', 'Packaging', 'Other'];

export function ExpensesPage({ onNavigate }: ExpensesPageProps) {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ name: '', amount: '', category: 'Shop expenses', notes: '' });
  const [saving, setSaving] = useState(false);
  const { showToast } = useToast();

  const load = useCallback(async () => {
    try {
      const data = await api.expenses.getAll();
      setExpenses(data);
    } catch {
      showToast('Could not load expenses.', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) { showToast('Expense name is required.', 'error'); return; }
    const amount = parseFloat(form.amount);
    if (!amount || amount <= 0) { showToast('Please enter a valid amount.', 'error'); return; }

    setSaving(true);
    try {
      await api.expenses.create({
        name: form.name.trim(),
        amount,
        category: form.category,
        notes: form.notes || undefined,
      });
      showToast('Expense added!');
      setShowModal(false);
      setForm({ name: '', amount: '', category: 'Shop expenses', notes: '' });
      await load();
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Remove this expense?')) return;
    try {
      await api.expenses.delete(id);
      showToast('Expense removed.');
      await load();
    } catch {
      showToast('Could not remove expense.', 'error');
    }
  };

  if (loading) return <LoadingSpinner />;

  const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);

  return (
    <div className="page-container">
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-3">
          <button
            onClick={() => onNavigate('reports')}
            className="p-2 rounded-xl bg-slate-100 text-slate-600 active:scale-90 transition-transform"
          >
            <ArrowLeft size={18} />
          </button>
          <div>
            <h1 className="text-xl font-black text-slate-900">Expenses</h1>
            <p className="text-xs text-slate-500 mt-0.5">Total: {formatMoney(totalExpenses)}</p>
          </div>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="flex items-center gap-1.5 bg-slate-900 text-white text-sm font-bold px-4 py-2.5 rounded-xl active:scale-95 transition-transform"
        >
          <Plus size={16} />
          Add
        </button>
      </div>

      {expenses.length === 0 ? (
        <EmptyState
          icon="💸"
          title="No expenses recorded"
          subtitle="Track electricity, transport, or packaging costs"
          action={
            <button onClick={() => setShowModal(true)} className="btn-primary">Add Expense</button>
          }
        />
      ) : (
        <div className="card divide-y divide-slate-50">
          {expenses.map(exp => (
            <div key={exp.id} className="flex items-center justify-between p-4">
              <div>
                <div className="font-semibold text-slate-900 text-sm">{exp.name}</div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {exp.category} · {formatDate(exp.created_at)}
                </div>
                {exp.notes && <div className="text-xs text-slate-400 mt-0.5">{exp.notes}</div>}
              </div>
              <div className="flex items-center gap-3">
                <span className="font-bold text-red-600 text-sm">-{formatMoney(exp.amount)}</span>
                <button
                  onClick={() => handleDelete(exp.id)}
                  className="p-1.5 text-slate-300 active:text-red-500"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={showModal} onClose={() => setShowModal(false)} title="Add Expense">
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="label">Expense Name *</label>
            <input
              className="input-field"
              placeholder="e.g. Electricity Bill"
              value={form.name}
              onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Amount (₹) *</label>
              <input
                className="input-field"
                type="number"
                step="0.01"
                min="1"
                placeholder="500"
                inputMode="decimal"
                value={form.amount}
                onChange={e => setForm(f => ({ ...f, amount: e.target.value }))}
              />
            </div>
            <div>
              <label className="label">Category</label>
              <select
                className="input-field"
                value={form.category}
                onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
              >
                {EXPENSE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="label">Notes (Optional)</label>
            <input
              className="input-field"
              placeholder="Optional note"
              value={form.notes}
              onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
            />
          </div>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save Expense'}
          </button>
        </form>
      </Modal>
    </div>
  );
}
