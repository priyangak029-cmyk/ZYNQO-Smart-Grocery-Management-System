export type Language = 'en' | 'ta';
export type UserRole = 'owner' | 'employee';

export interface StoreSettings {
  id: number;
  name: string;
  tagline: string;
  address: string;
  phone: string;
  gst_number: string;
  currency_symbol: string;
  expiry_reminder_days: number;
  low_stock_threshold: number;
  plan_tier: string;
}

export interface User {
  id: number;
  store_id: number;
  name: string;
  email: string;
  role: UserRole;
  can_billing: number;
  can_edit_products: number;
  can_manage_expiry: number;
  is_active: number;
  language: Language;
}

export interface Product {
  id: number;
  store_id: number;
  product_code: string;
  name: string;
  category: string;
  purchase_price: number;
  selling_price: number;
  quantity: number;
  unit: string;
  expiry_date: string;
  supplier: string;
  low_stock_limit: number;
  batch_count?: number;
  created_at?: string;
  updated_at?: string;
}

export interface BillItem {
  id?: number;
  bill_id?: number;
  product_id: number;
  product_code: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  purchase_price?: number;
  line_total: number;
}

export interface Bill {
  id?: number;
  store_id: number;
  bill_number: string;
  client_bill_id: string;
  cashier_id: number;
  cashier_name: string;
  customer_name: string;
  customer_phone: string;
  payment_method: 'Cash' | 'UPI' | 'Card';
  subtotal: number;
  discount: number;
  tax_amount: number;
  total_amount: number;
  total_cost?: number;
  synced_from_offline: number;
  pending_sync?: boolean;
  created_at: string;
  items: BillItem[];
}

export interface InventoryLog {
  id: number;
  product_id: number;
  product_name: string;
  product_code: string;
  user_name: string;
  change_qty: number;
  previous_qty: number;
  new_qty: number;
  reason: string;
  note: string;
  created_at: string;
}

export interface ExpiryLog {
  id: number;
  product_id: number;
  product_name: string;
  product_code: string;
  user_name: string;
  previous_expiry: string;
  new_expiry: string;
  action: string;
  note: string;
  created_at: string;
}

export interface SalesReport {
  summary: {
    total_bills: number;
    total_revenue: number;
    total_cost: number;
    total_discount: number;
    avg_bill_value: number;
    total_profit: number;
    profit_margin_pct: number;
    today_bills: number;
    today_revenue: number;
    today_profit: number;
  };
  inventoryValuation: {
    total_skus: number;
    total_units: number;
    cost_value: number;
    retail_value: number;
  };
  paymentBreakdown: Array<{ payment_method: string; count: number; total: number }>;
  dailySales: Array<{ day: string; bills_count: number; revenue: number; profit: number }>;
  topProducts: Array<{ product_code: string; product_name: string; units_sold: number; revenue: number; profit: number }>;
}

export type PendingOpType = 'CREATE_BILL' | 'ADJUST_STOCK' | 'UPDATE_EXPIRY';

export interface PendingOp {
  opId: string;
  type: PendingOpType;
  storeId: number;
  createdAt: string;
  payload: Record<string, unknown>;
  lastError?: string;
}

export type ForecastUrgency = 'out_of_stock' | 'critical' | 'high' | 'medium' | 'healthy' | 'slow_mover';

export interface VelocityForecastItem {
  product_id: number;
  product_code: string;
  name: string;
  category: string;
  supplier: string;
  unit: string;
  current_stock: number;
  low_stock_limit: number;
  expiry_date: string;
  days_until_expiry: number | null;
  units_sold: number;
  daily_velocity: number;
  stock_runway_days: number | null;
  recommended_reorder_qty: number;
  urgency: ForecastUrgency;
  expiry_risk_warning: string | null;
  selling_price: number;
  purchase_price?: number;
  estimated_reorder_cost?: number;
  capital_tied_up_cost?: number;
}

export interface VelocityForecastResponse {
  meta: {
    as_of_date: string;
    lookback_days: number;
    observation_days: number;
    coverage_days: number;
    safety_days: number;
    bills_analyzed: number;
    role: UserRole;
    currency_symbol: string;
  };
  summary: {
    total_skus: number;
    out_of_stock_count: number;
    critical_count: number;
    high_risk_count: number;
    at_risk_total: number;
    slow_mover_count: number;
    total_reorder_units: number;
    estimated_reorder_budget?: number;
  };
  items: VelocityForecastItem[];
}

export interface AiForecastInsight {
  generated_at: string;
  model: string;
  headline: string;
  executive_summary: string;
  priority_actions: Array<{
    product_code: string;
    product_name: string;
    action_type: 'reorder_now' | 'reorder_soon' | 'watch_expiry' | 'reduce_order';
    suggested_qty: number;
    rationale: string;
  }>;
  expiry_watchout: string;
  cashflow_or_shelf_note: string;
}

export interface BulkProductRow {
  product_code: string;
  name: string;
  category: string;
  purchase_price: number;
  selling_price: number;
  quantity: number;
  unit: string;
  expiry_date: string;
  supplier: string;
  low_stock_limit: number;
}

export interface ProductBatch {
  id: number;
  store_id: number;
  product_id: number;
  batch_code: string;
  quantity: number;
  expiry_date: string;
  purchase_price: number;
  supplier: string;
  created_at?: string;
}

export interface BulkImportPriceAlert {
  product_code: string;
  name: string;
  old_purchase_price: number;
  new_purchase_price: number;
  selling_price: number;
  change_pct: number;
  margin_pct: number;
}

export interface BulkImportResult {
  created: number;
  updated: number;
  skipped: number;
  errors: Array<{ row: number; product_code?: string; message: string }>;
  price_alerts?: BulkImportPriceAlert[];
}

export interface ScannedInvoiceItem {
  product_code: string;
  name: string;
  category: string;
  purchase_price: number;
  selling_price: number;
  quantity: number;
  unit: string;
  expiry_date: string;
}

export interface ScannedInvoiceResult {
  supplier_name: string;
  invoice_date: string;
  currency_hint: string;
  notes: string;
  items: ScannedInvoiceItem[];
}

export type AppScreen =
  | 'dashboard'
  | 'billing'
  | 'products'
  | 'inventory'
  | 'expiry'
  | 'forecast'
  | 'alerts'
  | 'reports'
  | 'settings';
