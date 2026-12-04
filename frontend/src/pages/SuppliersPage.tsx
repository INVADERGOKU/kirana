import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Phone, ChevronRight, Trash2, X } from 'lucide-react';
import { Product, Supplier } from '../types';
import { api } from '../services/api';
import { getCategoryIcon } from '../utils/helpers';
import { LoadingSpinner, EmptyState } from '../components/States';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';

export function SuppliersPage() {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editSupplier, setEditSupplier] = useState<Supplier | null>(null);
  const [form, setForm] = useState({ name: '', phone: '', notes: '' });
  const [linkProductId, setLinkProductId] = useState('');
  const [saving, setSaving] = useState(false);
  const { showToast } = useToast();

  const load = useCallback(async () => {
    try {
      const [data, prods] = await Promise.all([
        api.suppliers.getAll(),
        api.products.getAll(),
      ]);
      setSuppliers(data);
      setAllProducts(prods);
      setEditSupplier(prev => prev ? (data.find(s => s.id === prev.id) || null) : null);
    } catch {
      showToast('Could not load suppliers.', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const openAdd = () => {
    setForm({ name: '', phone: '', notes: '' });
    setEditSupplier(null);
    setLinkProductId('');
    setShowModal(true);
  };
  const openEdit = (s: Supplier) => {
    setForm({ name: s.name, phone: s.phone || '', notes: s.notes || '' });
    setEditSupplier(s);
    setLinkProductId('');
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) { showToast('Supplier name is required.', 'error'); return; }
    setSaving(true);
    try {
      if (editSupplier) {
        await api.suppliers.update(editSupplier.id, form);
        showToast('Supplier updated.');
      } else {
        await api.suppliers.create(form);
        showToast('Supplier added!');
      }
      setShowModal(false);
      await load();
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (s: Supplier) => {
    if (!confirm(`Remove supplier "${s.name}"? This won't delete their products.`)) return;
    try {
      await api.suppliers.delete(s.id);
      showToast('Supplier removed.');
      await load();
    } catch {
      showToast('Could not remove supplier.', 'error');
    }
  };

  const handleLinkProduct = async () => {
    if (!editSupplier || !linkProductId) return;
    try {
      await api.suppliers.linkProduct(editSupplier.id, Number(linkProductId));
      setLinkProductId('');
      showToast('Product linked.');
      await load();
    } catch (err: any) {
      showToast(err.message || 'Could not link product.', 'error');
    }
  };

  const handleUnlinkProduct = async (productId: number) => {
    if (!editSupplier) return;
    try {
      await api.suppliers.unlinkProduct(editSupplier.id, productId);
      showToast('Product unlinked.');
      await load();
    } catch {
      showToast('Could not unlink product.', 'error');
    }
  };

  if (loading) return <LoadingSpinner />;

  const linkedIds = new Set((editSupplier?.products || []).map(p => p.id));
  const unlinkedProducts = allProducts.filter(p => !linkedIds.has(p.id));

  return (
    <div className="page-container">
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-xl font-black text-slate-900">Suppliers</h1>
          <p className="text-xs text-slate-500 mt-0.5">{suppliers.length} suppliers</p>
        </div>
        <button onClick={openAdd} className="flex items-center gap-1.5 bg-slate-900 text-white text-sm font-bold px-4 py-2.5 rounded-xl active:scale-95 transition-transform">
          <Plus size={16} />
          Add
        </button>
      </div>

      {suppliers.length === 0 ? (
        <EmptyState
          icon="🚚"
          title="No suppliers yet"
          subtitle="Add your suppliers to track where stock comes from"
          action={
            <button onClick={openAdd} className="btn-primary">Add Supplier</button>
          }
        />
      ) : (
        <div className="space-y-3">
          {suppliers.map(supplier => (
            <div key={supplier.id} className="card p-4" onClick={() => openEdit(supplier)}>
              <div className="flex items-start justify-between mb-3">
                <div>
                  <div className="font-bold text-slate-900">{supplier.name}</div>
                  {supplier.phone && (
                    <div className="flex items-center gap-1.5 mt-1 text-sm text-slate-500">
                      <Phone size={12} />
                      {supplier.phone}
                    </div>
                  )}
                  {supplier.notes && (
                    <div className="text-xs text-slate-400 mt-1">{supplier.notes}</div>
                  )}
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={(e) => { e.stopPropagation(); handleDelete(supplier); }}
                    className="p-2 rounded-xl text-slate-300 active:text-red-500"
                  >
                    <Trash2 size={15} />
                  </button>
                  <ChevronRight size={18} className="text-slate-300 mt-1" />
                </div>
              </div>

              {supplier.products && supplier.products.length > 0 && (
                <div>
                  <div className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2">Products</div>
                  <div className="flex flex-wrap gap-1.5">
                    {supplier.products.slice(0, 6).map((p: any) => (
                      <span key={p.id} className="text-xs bg-slate-50 text-slate-600 px-2.5 py-1 rounded-full border border-slate-100">
                        {getCategoryIcon(p.category)} {p.name}
                      </span>
                    ))}
                    {supplier.products.length > 6 && (
                      <span className="text-xs bg-slate-50 text-slate-400 px-2.5 py-1 rounded-full border border-slate-100">
                        +{supplier.products.length - 6} more
                      </span>
                    )}
                  </div>
                </div>
              )}

              {(!supplier.products || supplier.products.length === 0) && (
                <div className="text-xs text-slate-400 italic">No products linked yet</div>
              )}
            </div>
          ))}
        </div>
      )}

      <Modal
        open={showModal}
        onClose={() => setShowModal(false)}
        title={editSupplier ? 'Edit Supplier' : 'Add Supplier'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="label">Supplier Name *</label>
            <input className="input-field" placeholder="e.g. ABC Distributors" value={form.name}
              onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
          </div>
          <div>
            <label className="label">Phone Number</label>
            <input className="input-field" type="tel" placeholder="9876543210" value={form.phone}
              onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} inputMode="tel" />
          </div>
          <div>
            <label className="label">Notes</label>
            <input className="input-field" placeholder="e.g. Delivers on Monday" value={form.notes}
              onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />
          </div>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Saving…' : editSupplier ? 'Save Changes' : 'Add Supplier'}
          </button>
        </form>

        {editSupplier && (
          <div className="mt-5 pt-4 border-t border-slate-100 space-y-3">
            <div className="text-xs font-bold text-slate-500 uppercase tracking-wide">Linked Products</div>
            {editSupplier.products && editSupplier.products.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {editSupplier.products.map(p => (
                  <span key={p.id} className="inline-flex items-center gap-1 text-xs bg-slate-100 text-slate-700 px-2.5 py-1 rounded-full">
                    {getCategoryIcon(p.category)} {p.name}
                    <button
                      type="button"
                      onClick={() => handleUnlinkProduct(p.id)}
                      className="text-slate-400 hover:text-red-500 ml-0.5"
                      title="Unlink product"
                    >
                      <X size={12} />
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400">No products linked to this supplier.</p>
            )}

            {unlinkedProducts.length > 0 && (
              <div className="flex gap-2">
                <select
                  className="input-field flex-1 py-2 text-sm"
                  value={linkProductId}
                  onChange={e => setLinkProductId(e.target.value)}
                >
                  <option value="">Link a product…</option>
                  {unlinkedProducts.map(p => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleLinkProduct}
                  disabled={!linkProductId}
                  className="btn-secondary px-4 text-xs disabled:opacity-50"
                >
                  Link
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
