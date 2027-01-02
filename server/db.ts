import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// Set ZYNQO_DB_PATH to a mounted persistent-disk path in production.
// Without it, the database remains in the application working directory.
const DB_PATH = path.resolve(process.env.ZYNQO_DB_PATH || path.join(process.cwd(), 'zynqo.db'));
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS stores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    tagline TEXT NOT NULL DEFAULT 'Smart Grocery Management System',
    address TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    gst_number TEXT NOT NULL DEFAULT '',
    currency_symbol TEXT NOT NULL DEFAULT '₹',
    expiry_reminder_days INTEGER NOT NULL DEFAULT 15,
    low_stock_threshold INTEGER NOT NULL DEFAULT 10,
    plan_tier TEXT NOT NULL DEFAULT 'growth',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    store_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('owner', 'employee')),
    can_billing INTEGER NOT NULL DEFAULT 1,
    can_edit_products INTEGER NOT NULL DEFAULT 1,
    can_manage_expiry INTEGER NOT NULL DEFAULT 1,
    is_active INTEGER NOT NULL DEFAULT 1,
    language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'ta')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    store_id INTEGER NOT NULL,
    product_code TEXT NOT NULL,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    purchase_price REAL NOT NULL CHECK (purchase_price >= 0),
    selling_price REAL NOT NULL CHECK (selling_price >= 0),
    quantity REAL NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    unit TEXT NOT NULL DEFAULT 'pcs',
    expiry_date TEXT NOT NULL,
    supplier TEXT NOT NULL DEFAULT '',
    low_stock_limit REAL NOT NULL DEFAULT 10,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (store_id, product_code),
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS bills (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    store_id INTEGER NOT NULL,
    bill_number TEXT NOT NULL,
    client_bill_id TEXT NOT NULL UNIQUE,
    cashier_id INTEGER NOT NULL,
    cashier_name TEXT NOT NULL,
    customer_name TEXT NOT NULL DEFAULT 'Walk-in Customer',
    customer_phone TEXT NOT NULL DEFAULT '',
    payment_method TEXT NOT NULL DEFAULT 'Cash' CHECK (payment_method IN ('Cash', 'UPI', 'Card')),
    subtotal REAL NOT NULL DEFAULT 0,
    discount REAL NOT NULL DEFAULT 0,
    tax_amount REAL NOT NULL DEFAULT 0,
    total_amount REAL NOT NULL DEFAULT 0,
    total_cost REAL NOT NULL DEFAULT 0,
    synced_from_offline INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (store_id, bill_number),
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE,
    FOREIGN KEY (cashier_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS bill_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bill_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    product_code TEXT NOT NULL,
    product_name TEXT NOT NULL,
    quantity REAL NOT NULL CHECK (quantity > 0),
    unit_price REAL NOT NULL CHECK (unit_price >= 0),
    purchase_price REAL NOT NULL DEFAULT 0,
    line_total REAL NOT NULL CHECK (line_total >= 0),
    FOREIGN KEY (bill_id) REFERENCES bills(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id)
  );

  CREATE TABLE IF NOT EXISTS inventory_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    store_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    change_qty REAL NOT NULL,
    previous_qty REAL NOT NULL,
    new_qty REAL NOT NULL,
    reason TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS expiry_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    store_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    previous_expiry TEXT NOT NULL,
    new_expiry TEXT NOT NULL,
    action TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS sync_ops (
    op_id TEXT PRIMARY KEY,
    store_id INTEGER NOT NULL,
    op_type TEXT NOT NULL,
    processed_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS contact_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    store_name TEXT NOT NULL DEFAULT '',
    message TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS product_batches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    store_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    batch_code TEXT NOT NULL DEFAULT 'BATCH-1',
    quantity REAL NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    expiry_date TEXT NOT NULL,
    purchase_price REAL NOT NULL DEFAULT 0 CHECK (purchase_price >= 0),
    supplier TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_product_batches_product ON product_batches (store_id, product_id, expiry_date);
`);

// Backfill initial batch rows for any existing products that have no batches yet
(function backfillProductBatches() {
  const missing = db
    .prepare(
      `SELECT p.id, p.store_id, p.quantity, p.expiry_date, p.purchase_price, p.supplier
       FROM products p
       WHERE NOT EXISTS (
         SELECT 1 FROM product_batches b WHERE b.product_id = p.id
       )`
    )
    .all() as Array<{
    id: number;
    store_id: number;
    quantity: number;
    expiry_date: string;
    purchase_price: number;
    supplier: string;
  }>;

  if (missing.length === 0) return;

  const insertBatch = db.prepare(
    `INSERT INTO product_batches (store_id, product_id, batch_code, quantity, expiry_date, purchase_price, supplier)
     VALUES (?, ?, 'BATCH-1', ?, ?, ?, ?)`
  );
  db.exec('BEGIN');
  try {
    for (const p of missing) {
      insertBatch.run(p.store_id, p.id, p.quantity, p.expiry_date, p.purchase_price, p.supplier || '');
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Batch backfill error:', err);
  }
})();

export function syncProductFromBatches(storeId: number, productId: number): void {
  const totalRow = db
    .prepare('SELECT COALESCE(SUM(quantity), 0) as total_qty FROM product_batches WHERE store_id = ? AND product_id = ?')
    .get(storeId, productId) as { total_qty: number };

  const activeExpiryRow = db
    .prepare(
      `SELECT expiry_date FROM product_batches
       WHERE store_id = ? AND product_id = ? AND quantity > 0
       ORDER BY expiry_date ASC, id ASC LIMIT 1`
    )
    .get(storeId, productId) as { expiry_date: string } | undefined;

  const fallbackExpiryRow = activeExpiryRow
    ? activeExpiryRow
    : (db
        .prepare(
          `SELECT expiry_date FROM product_batches
           WHERE store_id = ? AND product_id = ?
           ORDER BY expiry_date DESC, id DESC LIMIT 1`
        )
        .get(storeId, productId) as { expiry_date: string } | undefined);

  const totalQty = Math.max(0, Number(Number(totalRow?.total_qty || 0).toFixed(3)));
  if (fallbackExpiryRow?.expiry_date) {
    db.prepare(
      `UPDATE products SET quantity = ?, expiry_date = ?, updated_at = datetime('now') WHERE id = ? AND store_id = ?`
    ).run(totalQty, fallbackExpiryRow.expiry_date, productId, storeId);
  } else {
    db.prepare(`UPDATE products SET quantity = ?, updated_at = datetime('now') WHERE id = ? AND store_id = ?`).run(
      totalQty,
      productId,
      storeId
    );
  }
}

function addDaysISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function seedStarterCatalogForStore(storeId: number, ownerId: number): void {
  const existing = db.prepare('SELECT COUNT(*) as cnt FROM products WHERE store_id = ?').get(storeId) as { cnt: number };
  if (existing.cnt > 0) return;

  const starterProducts = [
    { code: 'ZYN-1001', name: 'Aavin Full Cream Milk 500ml', category: 'Dairy & Eggs', purchase: 24, selling: 28, qty: 42, unit: 'pack', expiry: addDaysISO(2), supplier: 'Aavin Dairy Co-op', limit: 15 },
    { code: 'ZYN-1002', name: 'Farm Fresh Brown Eggs (12 pcs)', category: 'Dairy & Eggs', purchase: 72, selling: 90, qty: 18, unit: 'pack', expiry: addDaysISO(8), supplier: 'Nilgiri Poultry', limit: 10 },
    { code: 'ZYN-1003', name: 'Ponni Boiled Rice 5kg', category: 'Grains & Staples', purchase: 295, selling: 345, qty: 34, unit: 'bag', expiry: addDaysISO(180), supplier: 'Cauvery Mills', limit: 10 },
    { code: 'ZYN-1004', name: 'Cold Pressed Gingelly Oil 1L', category: 'Oils & Spices', purchase: 260, selling: 320, qty: 22, unit: 'L', expiry: addDaysISO(140), supplier: 'Idhayam Agro', limit: 8 },
    { code: 'ZYN-1005', name: 'Organic Red Tomatoes', category: 'Fresh Produce', purchase: 28, selling: 40, qty: 25, unit: 'kg', expiry: addDaysISO(4), supplier: 'Koyambedu Farms', limit: 10 },
    { code: 'ZYN-1006', name: 'Fresh Paneer Block 200g', category: 'Dairy & Eggs', purchase: 78, selling: 98, qty: 6, unit: 'pack', expiry: addDaysISO(-2), supplier: 'Hatsun Foods', limit: 10 },
    { code: 'ZYN-1007', name: 'Whole Wheat Atta 5kg', category: 'Grains & Staples', purchase: 215, selling: 260, qty: 28, unit: 'bag', expiry: addDaysISO(90), supplier: 'Aashirvaad Dist.', limit: 8 },
    { code: 'ZYN-1008', name: 'Toor Dal Premium 1kg', category: 'Grains & Staples', purchase: 145, selling: 178, qty: 40, unit: 'kg', expiry: addDaysISO(210), supplier: 'Salem Pulses', limit: 12 },
    { code: 'ZYN-1009', name: 'Filter Coffee Powder 250g', category: 'Beverages', purchase: 135, selling: 175, qty: 7, unit: 'pack', expiry: addDaysISO(65), supplier: 'Coorg Roasters', limit: 10 },
    { code: 'ZYN-1010', name: 'Greek Yogurt Cup 100g', category: 'Dairy & Eggs', purchase: 32, selling: 45, qty: 9, unit: 'pcs', expiry: addDaysISO(5), supplier: 'Milky Mist', limit: 12 },
    { code: 'ZYN-1011', name: 'Artisanal Multigrain Bread', category: 'Bakery', purchase: 38, selling: 52, qty: 11, unit: 'pack', expiry: addDaysISO(1), supplier: 'Modern Bakers', limit: 10 },
    { code: 'ZYN-1012', name: 'Turmeric Powder 200g', category: 'Oils & Spices', purchase: 42, selling: 58, qty: 48, unit: 'pack', expiry: addDaysISO(240), supplier: 'Erode Spice Co.', limit: 12 },
    { code: 'ZYN-1013', name: 'Basmati Royal Rice 1kg', category: 'Grains & Staples', purchase: 112, selling: 142, qty: 30, unit: 'kg', expiry: addDaysISO(300), supplier: 'India Gate Dist.', limit: 10 },
    { code: 'ZYN-1014', name: 'Green Cardamom 50g', category: 'Oils & Spices', purchase: 110, selling: 145, qty: 5, unit: 'pack', expiry: addDaysISO(190), supplier: 'Idukki Spices', limit: 8 },
  ];

  const insertProd = db.prepare(`
    INSERT INTO products (
      store_id, product_code, name, category, purchase_price, selling_price,
      quantity, unit, expiry_date, supplier, low_stock_limit
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertLog = db.prepare(`
    INSERT INTO inventory_logs (store_id, product_id, user_id, change_qty, previous_qty, new_qty, reason, note)
    VALUES (?, ?, ?, ?, 0, ?, 'initial', 'Starter store catalog')
  `);
  const insertBatch = db.prepare(`
    INSERT INTO product_batches (store_id, product_id, batch_code, quantity, expiry_date, purchase_price, supplier)
    VALUES (?, ?, 'BATCH-1', ?, ?, ?, ?)
  `);

  db.exec('BEGIN');
  try {
    for (const item of starterProducts) {
      const res = insertProd.run(
        storeId,
        item.code,
        item.name,
        item.category,
        item.purchase,
        item.selling,
        item.qty,
        item.unit,
        item.expiry,
        item.supplier,
        item.limit
      );
      const productId = Number(res.lastInsertRowid);
      insertLog.run(storeId, productId, ownerId, item.qty, item.qty);
      insertBatch.run(storeId, productId, item.qty, item.expiry, item.purchase, item.supplier);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
