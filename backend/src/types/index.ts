export interface Product {
  id: number;
  name: string;
  category: string;
  brand: string | null;
  size_variant: string | null;
  barcode: string | null;
  sell_price: number;
  cost_price: number;
  stock: number;
  low_stock_threshold: number;
  default_supplier_id: number | null;
  active: number;
  created_at: string;
  updated_at: string;
}

export interface Supplier {
  id: number;
  name: string;
  phone: string | null;
  notes: string | null;
  created_at: string;
}

export interface Sale {
  id: number;
  total: number;
  cost_total: number;
  payment_type: 'cash' | 'upi' | 'other';
  notes: string | null;
  created_at: string;
}

export interface SaleItem {
  id: number;
  sale_id: number;
  product_id: number;
  product_name: string;
  qty: number;
  sell_price: number;
  cost_price: number;
}

export interface Purchase {
  id: number;
  supplier_id: number | null;
  notes: string | null;
  total: number;
  created_at: string;
}

export interface PurchaseItem {
  id: number;
  purchase_id: number;
  product_id: number;
  product_name: string;
  qty: number;
  cost_price: number;
}

export interface Expense {
  id: number;
  name: string;
  amount: number;
  category: string;
  notes: string | null;
  created_at: string;
}

export interface Settings {
  id: number;
  shop_name: string;
  owner_pin: string;
  currency: string;
  low_stock_default: number;
}

export interface DashboardData {
  today_sales: number;
  today_cost: number;
  today_profit: number;
  today_transactions: number;
  today_units: number;
  low_stock_count: number;
  out_of_stock_count: number;
}

export interface ApiError {
  error: string;
  details?: unknown;
}
