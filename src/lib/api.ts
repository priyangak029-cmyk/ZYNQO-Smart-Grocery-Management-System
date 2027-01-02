import type {
  AiForecastInsight,
  Bill,
  BulkImportResult,
  BulkProductRow,
  ExpiryLog,
  InventoryLog,
  Language,
  PendingOp,
  Product,
  ProductBatch,
  SalesReport,
  ScannedInvoiceResult,
  StoreSettings,
  User,
  VelocityForecastResponse,
} from '../types';
import {
  getPendingOps,
  markOfflineBillSynced,
  removePendingOp,
  setLastSyncedTimestamp,
  updatePendingOpError,
} from './offlineDb';

// Session token held safely in JS memory (never localStorage/sessionStorage)
let memoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }

  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data && data.error) || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getBootstrapStatus: () => apiFetch<{ hasStore: boolean }>('/api/auth/bootstrap-status'),

  registerStore: (payload: {
    storeName: string;
    ownerName: string;
    username: string;
    password: string;
    phone?: string;
    address?: string;
    planTier?: string;
    includeStarterCatalog?: boolean;
    language?: Language;
  }) =>
    apiFetch<{ token: string; user: User; store: StoreSettings }>('/api/auth/register-store', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { username: string; password: string; expectedRole?: 'owner' | 'employee' }) =>
    apiFetch<{ token: string; user: User; store: StoreSettings }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getMe: () => apiFetch<{ user: User; store: StoreSettings }>('/api/auth/me'),

  updateLanguage: (language: Language) =>
    apiFetch<{ language: Language }>('/api/auth/language', {
      method: 'PATCH',
      body: JSON.stringify({ language }),
    }),

  getProducts: () => apiFetch<{ products: Product[] }>('/api/products'),

  createProduct: (payload: Omit<Product, 'id' | 'store_id' | 'created_at' | 'updated_at'>) =>
    apiFetch<{ product: Product }>('/api/products', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateProduct: (id: number, payload: Partial<Product>) =>
    apiFetch<{ product: Product }>(`/api/products/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteProduct: (id: number) =>
    apiFetch<{ deleted: boolean }>(`/api/products/${id}`, {
      method: 'DELETE',
    }),

  bulkImportProducts: (payload: {
    products: BulkProductRow[];
    duplicateMode: 'skip' | 'update';
    quantityMode: 'set' | 'add';
    source: 'csv' | 'invoice';
  }) =>
    apiFetch<BulkImportResult>('/api/products/bulk-import', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  scanInvoice: (payload: { imageBase64: string; mimeType: string }) =>
    apiFetch<ScannedInvoiceResult>('/api/products/scan-invoice', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getProductBatches: (productId: number) =>
    apiFetch<{ batches: ProductBatch[] }>(`/api/products/${productId}/batches`),

  addProductBatch: (
    productId: number,
    payload: {
      batch_code?: string;
      quantity: number;
      expiry_date: string;
      purchase_price?: number;
      supplier?: string;
      update_selling_price?: number;
    }
  ) =>
    apiFetch<{
      product: Product;
      batches: ProductBatch[];
      price_alert: { old_purchase_price: number; new_purchase_price: number; change_pct: number } | null;
    }>(`/api/products/${productId}/batches`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateProductBatch: (
    productId: number,
    batchId: number,
    payload: { batch_code?: string; quantity?: number; expiry_date?: string; write_off?: boolean; note?: string }
  ) =>
    apiFetch<{ product: Product; batches: ProductBatch[] }>(`/api/products/${productId}/batches/${batchId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteProductBatch: (productId: number, batchId: number) =>
    apiFetch<{ product: Product; batches: ProductBatch[] }>(`/api/products/${productId}/batches/${batchId}`, {
      method: 'DELETE',
    }),

  adjustStock: (id: number, payload: { delta?: number; new_quantity?: number; reason?: string; note?: string }) =>
    apiFetch<{ product: Product }>(`/api/products/${id}/adjust-stock`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateExpiry: (
    id: number,
    payload: { expiry_date: string; write_off_expired?: boolean; new_quantity?: number; note?: string }
  ) =>
    apiFetch<{ product: Product }>(`/api/products/${id}/update-expiry`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getInventoryLogs: () => apiFetch<{ logs: InventoryLog[] }>('/api/inventory/logs'),
  getExpiryLogs: () => apiFetch<{ logs: ExpiryLog[] }>('/api/expiry/logs'),

  getBills: () => apiFetch<{ bills: Bill[] }>('/api/bills'),

  createBill: (payload: {
    client_bill_id: string;
    customer_name?: string;
    customer_phone?: string;
    payment_method: 'Cash' | 'UPI' | 'Card';
    discount?: number;
    tax_rate?: number;
    items: Array<{ product_id: number; quantity: number }>;
  }) =>
    apiFetch<{ status: 'created' | 'already_synced'; bill: Bill }>('/api/bills', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  syncBatch: (operations: PendingOp[]) =>
    apiFetch<{
      results: Array<{
        opId: string;
        type: string;
        status: 'synced' | 'already_synced' | 'error';
        error?: string;
        bill?: Bill;
      }>;
    }>('/api/sync/batch', {
      method: 'POST',
      body: JSON.stringify({ operations }),
    }),

  getSalesReport: () => apiFetch<SalesReport>('/api/reports/sales'),

  getVelocityForecast: (params: { lookbackDays?: number; coverageDays?: number; safetyDays?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.lookbackDays !== undefined) qs.set('lookbackDays', String(params.lookbackDays));
    if (params.coverageDays !== undefined) qs.set('coverageDays', String(params.coverageDays));
    if (params.safetyDays !== undefined) qs.set('safetyDays', String(params.safetyDays));
    const query = qs.toString();
    return apiFetch<VelocityForecastResponse>(`/api/forecast/velocity${query ? `?${query}` : ''}`);
  },

  generateAiForecast: (payload: {
    lookbackDays?: number;
    coverageDays?: number;
    safetyDays?: number;
    language?: Language;
  }) =>
    apiFetch<{ forecast: VelocityForecastResponse; insights: AiForecastInsight }>('/api/forecast/ai-insights', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getEmployees: () => apiFetch<{ employees: User[] }>('/api/employees'),
  createEmployee: (payload: { name: string; username: string; password: string; can_billing: boolean }) =>
    apiFetch<{ employee: User }>('/api/employees', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateEmployee: (
    id: number,
    payload: { name?: string; can_billing?: boolean; is_active?: boolean; password?: string }
  ) =>
    apiFetch<{ employee: User }>(`/api/employees/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteEmployee: (id: number) =>
    apiFetch<{ deleted?: boolean; deactivated?: boolean }>(`/api/employees/${id}`, {
      method: 'DELETE',
    }),

  updateStoreSettings: (payload: Partial<StoreSettings>) =>
    apiFetch<{ store: StoreSettings }>('/api/store/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  submitContact: (payload: { name: string; email: string; storeName?: string; message: string }) =>
    apiFetch<{ ok: boolean; message: string }>('/api/contact', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

export async function runOfflineSync(storeId: number): Promise<{
  syncedCount: number;
  errorCount: number;
  errors: string[];
}> {
  if (!memoryToken) {
    return { syncedCount: 0, errorCount: 0, errors: [] };
  }
  const pending = await getPendingOps(storeId);
  if (pending.length === 0) {
    return { syncedCount: 0, errorCount: 0, errors: [] };
  }

  const response = await api.syncBatch(pending);
  let syncedCount = 0;
  let errorCount = 0;
  const errors: string[] = [];

  for (const res of response.results) {
    const matchedOp = pending.find((p) => p.opId === res.opId);
    if (res.status === 'synced' || res.status === 'already_synced') {
      await removePendingOp(res.opId);
      if (res.type === 'CREATE_BILL' && res.bill) {
        await markOfflineBillSynced(res.opId, res.bill);
      }
      syncedCount++;
    } else {
      errorCount++;
      const errMsg = res.error || 'Sync failed';
      errors.push(errMsg);
      if (matchedOp) {
        await updatePendingOpError(matchedOp, errMsg);
      }
    }
  }

  if (syncedCount > 0) {
    await setLastSyncedTimestamp(new Date().toISOString());
  }

  return { syncedCount, errorCount, errors };
}
