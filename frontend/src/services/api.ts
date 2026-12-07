import { Product, Supplier, Sale, Purchase, Expense, DashboardData, ReportData, Settings, PaymentType } from '../types';

const BASE = '/api';
let ownerToken: string | null = null;

export function setOwnerToken(token: string | null) {
  ownerToken = token;
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (ownerToken) {
    headers['Authorization'] = `Bearer ${ownerToken}`;
  }

  const res = await fetch(BASE + url, {
    ...options,
    headers,
  });
  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    if (!res.ok) {
      throw new Error(`Server error (${res.status}). Please refresh or check deployment logs.`);
    }
    throw new Error('Unexpected response from server.');
  }
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status}). Please try again.`);
  }
  return data as T;
}

// --- Products ---
export const api = {
  products: {
    getAll: () => request<Product[]>('/products'),
    getById: (id: number) => request<Product>(`/products/${id}`),
    getByBarcode: (barcode: string) => request<Product>(`/products/barcode/${encodeURIComponent(barcode)}`),
    lookup: (barcode: string) =>
      request<{
        foundInStore: boolean;
        foundOnline: boolean;
        barcode: string;
        source?: string;
        name?: string;
        brand?: string;
        size_variant?: string;
        category?: string;
        sell_price?: number;
        product?: Product;
      }>(`/products/lookup/${encodeURIComponent(barcode)}`),
    setBarcode: (id: number, barcode: string) =>
      request<{ ok: boolean; product: Product }>(`/products/${id}/barcode`, {
        method: 'PATCH',
        body: JSON.stringify({ barcode }),
      }),
    scanAdd: (barcode: string) =>
      request<{ created: boolean; foundOnline: boolean; product: Product }>('/products/scan-add', {
        method: 'POST',
        body: JSON.stringify({ barcode }),
      }),
    getLowStock: () => request<Product[]>('/products/low-stock'),
    create: (data: Partial<Product>) => request<{ id: number }>('/products', {
      method: 'POST', body: JSON.stringify(data),
    }),
    update: (id: number, data: Partial<Product>) => request<{ ok: boolean }>(`/products/${id}`, {
      method: 'PUT', body: JSON.stringify(data),
    }),
    delete: (id: number) => request<{ ok: boolean }>(`/products/${id}`, { method: 'DELETE' }),
    bulkImport: (products: Partial<Product>[]) => request<{ count: number }>('/products/bulk-import', {
      method: 'POST', body: JSON.stringify({ products }),
    }),
  },

  suppliers: {
    getAll: () => request<Supplier[]>('/suppliers'),
    getById: (id: number) => request<Supplier>(`/suppliers/${id}`),
    create: (data: { name: string; phone?: string; notes?: string }) =>
      request<{ id: number }>('/suppliers', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: number, data: { name: string; phone?: string; notes?: string }) =>
      request<{ ok: boolean }>(`/suppliers/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    delete: (id: number) => request<{ ok: boolean }>(`/suppliers/${id}`, { method: 'DELETE' }),
    linkProduct: (supplierId: number, productId: number) =>
      request<{ ok: boolean }>(`/suppliers/${supplierId}/products`, {
        method: 'POST', body: JSON.stringify({ product_id: productId }),
      }),
    unlinkProduct: (supplierId: number, productId: number) =>
      request<{ ok: boolean }>(`/suppliers/${supplierId}/products/${productId}`, {
        method: 'DELETE',
      }),
  },

  sales: {
    getAll: (params?: { limit?: number; date?: string; period?: 'today' | 'week' | 'month'; payment_type?: string }) => {
      const q = new URLSearchParams();
      if (params?.limit) q.set('limit', String(params.limit));
      if (params?.date) q.set('date', params.date);
      if (params?.period) q.set('period', params.period);
      if (params?.payment_type) q.set('payment_type', params.payment_type);
      return request<Sale[]>(`/sales?${q}`);
    },
    getById: (id: number) => request<Sale>(`/sales/${id}`),
    create: (data: { items: { product_id: number; qty: number }[]; payment_type: PaymentType; notes?: string }) =>
      request<{ sale_id: number; total: number; cost_total: number; profit: number }>('/sales', {
        method: 'POST', body: JSON.stringify(data),
      }),
  },

  purchases: {
    getAll: (params?: { limit?: number; supplier_id?: number }) => {
      const q = new URLSearchParams();
      if (params?.limit) q.set('limit', String(params.limit));
      if (params?.supplier_id) q.set('supplier_id', String(params.supplier_id));
      return request<Purchase[]>(`/purchases?${q}`);
    },
    create: (data: { items: { product_id: number; qty: number; cost_price: number }[]; supplier_id?: number | null; notes?: string }) =>
      request<{ purchase_id: number; total: number }>('/purchases', {
        method: 'POST', body: JSON.stringify(data),
      }),
  },

  expenses: {
    getAll: () => request<Expense[]>('/expenses'),
    create: (data: { name: string; amount: number; category: string; notes?: string }) =>
      request<{ id: number }>('/expenses', { method: 'POST', body: JSON.stringify(data) }),
    delete: (id: number) => request<{ ok: boolean }>(`/expenses/${id}`, { method: 'DELETE' }),
  },

  dashboard: {
    get: () => request<DashboardData>('/dashboard'),
  },

  reports: {
    get: (period: 'today' | 'week' | 'month' | 'custom', days?: number) => {
      const q = new URLSearchParams({ period });
      if (days) q.set('days', String(days));
      return request<ReportData>(`/reports?${q}`);
    },
  },

  settings: {
    get: () => request<Settings>('/settings'),
    update: (data: Partial<Settings>) => request<{ ok: boolean }>('/settings', {
      method: 'PUT', body: JSON.stringify(data),
    }),
    changePin: async (data: { current_pin: string; new_pin: string }) => {
      const res = await request<{ ok: boolean; token?: string }>('/settings/change-pin', {
        method: 'POST', body: JSON.stringify(data),
      });
      if (ownerToken && res.token) ownerToken = res.token;
      return res;
    },
  },

  auth: {
    verifyPin: async (pin: string) => {
      const res = await request<{ ok: boolean; token?: string }>('/auth/pin', {
        method: 'POST', body: JSON.stringify({ pin }),
      });
      if (res.ok && res.token) ownerToken = res.token;
      return res;
    },
  },
};
