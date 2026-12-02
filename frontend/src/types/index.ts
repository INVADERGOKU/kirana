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
  supplier_name?: string;
}

export interface Supplier {
  id: number;
  name: string;
  phone: string | null;
  notes: string | null;
  created_at: string;
  products?: Product[];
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

export interface Sale {
  id: number;
  total: number;
  cost_total: number;
  profit: number;
  payment_type: 'cash' | 'upi' | 'other';
  notes: string | null;
  created_at: string;
  items: SaleItem[];
}

export interface PurchaseItem {
  id: number;
  purchase_id: number;
  product_id: number;
  product_name: string;
  qty: number;
  cost_price: number;
  old_stock?: number;
  new_stock?: number;
}

export interface Purchase {
  id: number;
  supplier_id: number | null;
  supplier_name: string | null;
  notes: string | null;
  total: number;
  created_at: string;
  items: PurchaseItem[];
}

export interface Expense {
  id: number;
  name: string;
  amount: number;
  category: string;
  notes: string | null;
  created_at: string;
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

export interface ReportData {
  summary: {
    total_sales: number;
    total_cost: number;
    total_profit: number;
    total_transactions: number;
    total_expenses: number;
    net_profit: number;
  };
  daily: Array<{
    day: string;
    sales: number;
    cost: number;
    profit: number;
    transactions: number;
  }>;
  top_products: Array<{
    product_name: string;
    total_qty: number;
    total_sales: number;
    total_profit: number;
  }>;
  payment_breakdown: Array<{
    payment_type: string;
    count: number;
    total: number;
  }>;
}

export interface Settings {
  shop_name: string;
  currency: string;
  low_stock_default: number;
}

export type PaymentType = 'cash' | 'upi' | 'other';

export interface CartItem {
  product: Product;
  qty: number;
}
