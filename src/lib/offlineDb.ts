import type { Bill, PendingOp, Product, StoreSettings, User } from '../types';

const DB_NAME = 'zynqo_offline_db';
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('products')) {
        db.createObjectStore('products', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('bills')) {
        db.createObjectStore('bills', { keyPath: 'client_bill_id' });
      }
      if (!db.objectStoreNames.contains('pending_ops')) {
        db.createObjectStore('pending_ops', { keyPath: 'opId' });
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function runTx<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T> | void
): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    let requestResult: T;
    const req = fn(store);
    if (req) {
      req.onsuccess = () => {
        requestResult = req.result;
      };
    }
    tx.oncomplete = () => {
      db.close();
      resolve(requestResult);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function cacheProductsOffline(storeId: number, products: Product[]): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('products', 'readwrite');
    const store = tx.objectStore('products');
    const getAllReq = store.getAll();
    getAllReq.onsuccess = () => {
      const existing = (getAllReq.result as Product[]) || [];
      for (const item of existing) {
        if (item.store_id === storeId) {
          store.delete(item.id);
        }
      }
      for (const p of products) {
        store.put(p);
      }
    };
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function getOfflineProducts(storeId: number): Promise<Product[]> {
  const all = await runTx<Product[]>('products', 'readonly', (s) => s.getAll());
  return (all || []).filter((p) => p.store_id === storeId).sort((a, b) => a.name.localeCompare(b.name));
}

export async function updateOfflineProductRecord(product: Product): Promise<void> {
  await runTx('products', 'readwrite', (s) => s.put(product));
}

export async function cacheBillsOffline(storeId: number, bills: Bill[]): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('bills', 'readwrite');
    const store = tx.objectStore('bills');
    const getAllReq = store.getAll();
    getAllReq.onsuccess = () => {
      const existing = (getAllReq.result as Bill[]) || [];
      // Preserve unsynced offline bills while refreshing synced ones
      const pendingLocal = existing.filter((b) => b.store_id === storeId && b.pending_sync);
      const pendingKeys = new Set(pendingLocal.map((b) => b.client_bill_id));
      for (const item of existing) {
        if (item.store_id === storeId && !item.pending_sync) {
          store.delete(item.client_bill_id);
        }
      }
      for (const b of bills) {
        if (!pendingKeys.has(b.client_bill_id)) {
          store.put({ ...b, pending_sync: false });
        }
      }
    };
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function putOfflineBill(bill: Bill): Promise<void> {
  await runTx('bills', 'readwrite', (s) => s.put(bill));
}

export async function markOfflineBillSynced(clientBillId: string, syncedBill: Bill): Promise<void> {
  await runTx('bills', 'readwrite', (s) => s.put({ ...syncedBill, pending_sync: false }));
}

export async function getOfflineBills(storeId: number): Promise<Bill[]> {
  const all = await runTx<Bill[]>('bills', 'readonly', (s) => s.getAll());
  return (all || [])
    .filter((b) => b.store_id === storeId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function enqueuePendingOp(op: PendingOp): Promise<void> {
  await runTx('pending_ops', 'readwrite', (s) => s.put(op));
}

export async function getPendingOps(storeId: number): Promise<PendingOp[]> {
  const all = await runTx<PendingOp[]>('pending_ops', 'readonly', (s) => s.getAll());
  return (all || [])
    .filter((op) => op.storeId === storeId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function removePendingOp(opId: string): Promise<void> {
  await runTx('pending_ops', 'readwrite', (s) => s.delete(opId));
}

export async function updatePendingOpError(op: PendingOp, errorMessage: string): Promise<void> {
  await runTx('pending_ops', 'readwrite', (s) => s.put({ ...op, lastError: errorMessage }));
}

export async function saveOfflineSessionSnapshot(user: User, store: StoreSettings): Promise<void> {
  await runTx('meta', 'readwrite', (s) => s.put({ key: 'last_session', user, store, savedAt: new Date().toISOString() }));
}

export async function getOfflineSessionSnapshot(): Promise<{ user: User; store: StoreSettings; savedAt: string } | null> {
  const res = await runTx<{ key: string; user: User; store: StoreSettings; savedAt: string } | undefined>(
    'meta',
    'readonly',
    (s) => s.get('last_session')
  );
  return res ?? null;
}

export async function setLastSyncedTimestamp(ts: string): Promise<void> {
  await runTx('meta', 'readwrite', (s) => s.put({ key: 'last_synced_at', value: ts }));
}

export async function getLastSyncedTimestamp(): Promise<string | null> {
  const res = await runTx<{ key: string; value: string } | undefined>('meta', 'readonly', (s) =>
    s.get('last_synced_at')
  );
  return res?.value ?? null;
}
