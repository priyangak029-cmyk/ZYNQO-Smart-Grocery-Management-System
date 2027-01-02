import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { db, seedStarterCatalogForStore, syncProductFromBatches } from './server/db.ts';
import {
  hashPassword,
  verifyPassword,
  signToken,
  requireAuth,
  requireOwner,
  requireBillingPermission,
  type AuthenticatedRequest,
  type AuthenticatedUser,
} from './server/auth.ts';
import {
  computeBillingVelocityForecast,
  generateAiForecastInsights,
} from './server/forecast.ts';
import {
  bulkImportProducts,
  extractProductsFromInvoiceImage,
} from './server/productImport.ts';

const app = express();
const PORT = Number.parseInt(process.env.PORT || '3000', 10);

const defaultJsonParser = express.json({ limit: '2mb' });
const invoiceJsonParser = express.json({ limit: '10mb' });
app.use((req, res, next) => {
  if (req.path === '/api/products/scan-invoice') {
    invoiceJsonParser(req, res, next);
    return;
  }
  defaultJsonParser(req, res, next);
});

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isValidUsername(username: string): boolean {
  return /^[a-zA-Z0-9._@-]{3,80}$/.test(username);
}

function formatBillNumber(storeId: number): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const row = db
    .prepare('SELECT COUNT(*) as cnt FROM bills WHERE store_id = ?')
    .get(storeId) as { cnt: number };
  const seq = String((row?.cnt ?? 0) + 1).padStart(4, '0');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `ZYN-${datePart}-${seq}-${rand}`;
}

function getStoreById(storeId: number) {
  return db
    .prepare(
      `SELECT id, name, tagline, address, phone, gst_number, currency_symbol,
              expiry_reminder_days, low_stock_threshold, plan_tier, created_at
       FROM stores WHERE id = ?`
    )
    .get(storeId);
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'zynqo-api', timestamp: new Date().toISOString() });
});

// Check whether any store exists yet (for first-run onboarding UX)
app.get('/api/auth/bootstrap-status', (_req, res) => {
  const row = db.prepare('SELECT COUNT(*) as cnt FROM stores').get() as { cnt: number };
  res.json({ hasStore: (row?.cnt ?? 0) > 0 });
});

// Register a new Grocery Store + Owner account
app.post('/api/auth/register-store', (req, res) => {
  try {
    const {
      storeName,
      ownerName,
      username,
      email,
      password,
      phone = '',
      address = '',
      planTier = 'growth',
      includeStarterCatalog = true,
      language = 'en',
    } = req.body ?? {};

    const rawIdentifier = typeof username === 'string' && username.trim() ? username : email;

    if (!storeName || typeof storeName !== 'string' || storeName.trim().length < 2) {
      res.status(400).json({ error: 'Store name must be at least 2 characters.' });
      return;
    }
    if (!ownerName || typeof ownerName !== 'string' || ownerName.trim().length < 2) {
      res.status(400).json({ error: 'Owner name must be at least 2 characters.' });
      return;
    }
    if (!rawIdentifier || typeof rawIdentifier !== 'string' || !isValidUsername(rawIdentifier.trim())) {
      res.status(400).json({ error: 'Username must be 3–80 characters (letters, numbers, ., _, -, or @; no spaces).' });
      return;
    }
    if (!password || typeof password !== 'string' || password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    const cleanIdentifier = rawIdentifier.trim().toLowerCase();
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanIdentifier);
    if (existing) {
      res.status(409).json({ error: 'This username is already taken. Please choose another.' });
      return;
    }

    const lang = language === 'ta' ? 'ta' : 'en';
    const tier = ['starter', 'growth', 'pro'].includes(String(planTier)) ? String(planTier) : 'growth';
    const passHash = hashPassword(password);

    db.exec('BEGIN');
    let storeId = 0;
    let ownerId = 0;
    try {
      const storeRes = db
        .prepare(
          `INSERT INTO stores (name, address, phone, plan_tier)
           VALUES (?, ?, ?, ?)`
        )
        .run(storeName.trim(), String(address).trim(), String(phone).trim(), tier);
      storeId = Number(storeRes.lastInsertRowid);

      const userRes = db
        .prepare(
          `INSERT INTO users (store_id, name, email, password_hash, role, can_billing, can_edit_products, can_manage_expiry, language)
           VALUES (?, ?, ?, ?, 'owner', 1, 1, 1, ?)`
        )
        .run(storeId, ownerName.trim(), cleanIdentifier, passHash, lang);
      ownerId = Number(userRes.lastInsertRowid);

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    if (includeStarterCatalog) {
      seedStarterCatalogForStore(storeId, ownerId);
    }

    const user = db
      .prepare(
        `SELECT id, store_id, name, email, role, can_billing, can_edit_products, can_manage_expiry, is_active, language
         FROM users WHERE id = ?`
      )
      .get(ownerId) as unknown as AuthenticatedUser;

    const token = signToken({ userId: user.id, storeId: user.store_id, role: user.role });
    res.status(201).json({ token, user, store: getStoreById(storeId) });
  } catch (err) {
    console.error('Register store error:', err);
    res.status(500).json({ error: 'Unable to create store account.' });
  }
});

// Login (Owner or Employee)
app.post('/api/auth/login', (req, res) => {
  try {
    const { username, email, password, expectedRole } = req.body ?? {};
    const rawIdentifier = typeof username === 'string' && username.trim() ? username : email;
    if (!rawIdentifier || typeof rawIdentifier !== 'string' || !password || typeof password !== 'string') {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }

    const cleanIdentifier = rawIdentifier.trim().toLowerCase();
    const row = db
      .prepare(
        `SELECT id, store_id, name, email, password_hash, role, can_billing, can_edit_products, can_manage_expiry, is_active, language
         FROM users WHERE email = ?`
      )
      .get(cleanIdentifier) as (AuthenticatedUser & { password_hash: string }) | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }
    if (row.is_active !== 1) {
      res.status(403).json({ error: 'This employee account has been deactivated by the store owner.' });
      return;
    }
    if (expectedRole && (expectedRole === 'owner' || expectedRole === 'employee') && row.role !== expectedRole) {
      res.status(403).json({
        error:
          expectedRole === 'owner'
            ? 'This account is registered as an Employee. Switch to Employee Login.'
            : 'This account is registered as a Store Owner. Switch to Owner Login.',
      });
      return;
    }

    const { password_hash: _ignored, ...safeUser } = row;
    const token = signToken({ userId: safeUser.id, storeId: safeUser.store_id, role: safeUser.role });
    res.json({ token, user: safeUser, store: getStoreById(safeUser.store_id) });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Login failed.' });
  }
});

// Current authenticated session
app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user, store: getStoreById(req.user!.store_id) });
});

// Update user language preference (en / ta)
app.patch('/api/auth/language', requireAuth, (req: AuthenticatedRequest, res) => {
  const { language } = req.body ?? {};
  if (language !== 'en' && language !== 'ta') {
    res.status(400).json({ error: 'Supported languages are en and ta.' });
    return;
  }
  db.prepare('UPDATE users SET language = ? WHERE id = ?').run(language, req.user!.id);
  res.json({ language });
});

// Products CRUD
app.get('/api/products', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT p.id, p.store_id, p.product_code, p.name, p.category, p.purchase_price, p.selling_price,
              p.quantity, p.unit, p.expiry_date, p.supplier, p.low_stock_limit, p.created_at, p.updated_at,
              (SELECT COUNT(*) FROM product_batches b WHERE b.product_id = p.id AND b.store_id = p.store_id AND b.quantity > 0) as batch_count
       FROM products p WHERE p.store_id = ? ORDER BY p.name ASC`
    )
    .all(req.user!.store_id);
  res.json({ products: rows });
});

app.post('/api/products', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const {
      product_code,
      name,
      category,
      purchase_price,
      selling_price,
      quantity,
      unit = 'pcs',
      expiry_date,
      supplier = '',
      low_stock_limit = 10,
    } = req.body ?? {};

    if (!product_code || typeof product_code !== 'string' || product_code.trim().length < 2) {
      res.status(400).json({ error: 'Product ID / Code is required.' });
      return;
    }
    if (!name || typeof name !== 'string' || name.trim().length < 2) {
      res.status(400).json({ error: 'Product name is required.' });
      return;
    }
    if (!category || typeof category !== 'string') {
      res.status(400).json({ error: 'Category is required.' });
      return;
    }
    if (!expiry_date || !/^\d{4}-\d{2}-\d{2}$/.test(String(expiry_date))) {
      res.status(400).json({ error: 'Valid expiry date (YYYY-MM-DD) is required.' });
      return;
    }

    const pPrice = Number(purchase_price);
    const sPrice = Number(selling_price);
    const qty = Number(quantity);
    const limit = Number(low_stock_limit);
    if (!Number.isFinite(pPrice) || pPrice < 0 || !Number.isFinite(sPrice) || sPrice < 0) {
      res.status(400).json({ error: 'Purchase and selling prices must be valid non-negative numbers.' });
      return;
    }
    if (!Number.isFinite(qty) || qty < 0) {
      res.status(400).json({ error: 'Available quantity must be zero or greater.' });
      return;
    }

    const code = product_code.trim().toUpperCase();
    const dup = db
      .prepare('SELECT id FROM products WHERE store_id = ? AND product_code = ?')
      .get(req.user!.store_id, code);
    if (dup) {
      res.status(409).json({ error: `Product ID ${code} already exists in this store.` });
      return;
    }

    const info = db
      .prepare(
        `INSERT INTO products (
          store_id, product_code, name, category, purchase_price, selling_price,
          quantity, unit, expiry_date, supplier, low_stock_limit
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        req.user!.store_id,
        code,
        name.trim(),
        category.trim(),
        pPrice,
        sPrice,
        qty,
        String(unit).trim() || 'pcs',
        String(expiry_date),
        String(supplier).trim(),
        Number.isFinite(limit) && limit >= 0 ? limit : 10
      );

    const newId = Number(info.lastInsertRowid);
    db.prepare(
      `INSERT INTO product_batches (store_id, product_id, batch_code, quantity, expiry_date, purchase_price, supplier)
       VALUES (?, ?, 'BATCH-1', ?, ?, ?, ?)`
    ).run(req.user!.store_id, newId, qty, String(expiry_date), pPrice, String(supplier).trim());
    db.prepare(
      `INSERT INTO inventory_logs (store_id, product_id, user_id, change_qty, previous_qty, new_qty, reason, note)
       VALUES (?, ?, ?, ?, 0, ?, 'initial', 'Product added')`
    ).run(req.user!.store_id, newId, req.user!.id, qty, qty);

    const product = db.prepare('SELECT * FROM products WHERE id = ?').get(newId);
    res.status(201).json({ product });
  } catch (err) {
    console.error('Create product error:', err);
    res.status(500).json({ error: 'Failed to save product.' });
  }
});

// Bulk CSV / invoice review batch import
app.post('/api/products/bulk-import', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const { products, duplicateMode, quantityMode, source } = req.body ?? {};
    if (!Array.isArray(products) || products.length === 0) {
      res.status(400).json({ error: 'Provide at least one product row to import.' });
      return;
    }
    const result = bulkImportProducts(req.user!.store_id, req.user!.id, products, {
      duplicateMode: duplicateMode === 'update' ? 'update' : 'skip',
      quantityMode: quantityMode === 'add' ? 'add' : 'set',
      source: source === 'invoice' ? 'invoice' : 'csv',
    });
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to import products.';
    console.error('Bulk import error:', message);
    res.status(400).json({ error: message });
  }
});

// AI Supplier Invoice / Bill Photo Scan via server-side Gemini Interactions API
app.post('/api/products/scan-invoice', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { imageBase64, mimeType } = req.body ?? {};
    if (!imageBase64 || typeof imageBase64 !== 'string') {
      res.status(400).json({ error: 'Please upload a supplier invoice image.' });
      return;
    }
    const categoryRows = db
      .prepare('SELECT DISTINCT category FROM products WHERE store_id = ?')
      .all(req.user!.store_id) as Array<{ category: string }>;
    const existingCategories = Array.from(
      new Set([
        'Fresh Produce',
        'Dairy & Eggs',
        'Grains & Staples',
        'Oils & Spices',
        'Beverages',
        'Bakery',
        'Snacks',
        'Personal Care',
        ...categoryRows.map((r) => r.category).filter(Boolean),
      ])
    );

    const result = await extractProductsFromInvoiceImage(
      imageBase64,
      typeof mimeType === 'string' ? mimeType : 'image/jpeg',
      existingCategories
    );
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to scan supplier invoice.';
    console.error('Invoice scan error:', message);
    const status = message.includes('GEMINI_API_KEY')
      ? 503
      : message.includes('Unsupported image') || message.includes('too large') || message.includes('empty')
        ? 400
        : message.includes('429') || message.includes('RESOURCE_EXHAUSTED')
          ? 429
          : message.includes('403') || message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')
            ? 403
            : 502;
    res.status(status).json({ error: message });
  }
});

app.put('/api/products/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const productId = Number(req.params.id);
    const existing = db
      .prepare('SELECT * FROM products WHERE id = ? AND store_id = ?')
      .get(productId, req.user!.store_id) as Record<string, unknown> | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const {
      product_code = existing.product_code,
      name = existing.name,
      category = existing.category,
      purchase_price = existing.purchase_price,
      selling_price = existing.selling_price,
      quantity = existing.quantity,
      unit = existing.unit,
      expiry_date = existing.expiry_date,
      supplier = existing.supplier,
      low_stock_limit = existing.low_stock_limit,
    } = req.body ?? {};

    const pPrice = Number(purchase_price);
    const sPrice = Number(selling_price);
    const qty = Number(quantity);
    const limit = Number(low_stock_limit);
    if (!Number.isFinite(pPrice) || pPrice < 0 || !Number.isFinite(sPrice) || sPrice < 0 || !Number.isFinite(qty) || qty < 0) {
      res.status(400).json({ error: 'Invalid numeric price or quantity value.' });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(expiry_date))) {
      res.status(400).json({ error: 'Valid expiry date (YYYY-MM-DD) is required.' });
      return;
    }

    const code = String(product_code).trim().toUpperCase();
    const conflict = db
      .prepare('SELECT id FROM products WHERE store_id = ? AND product_code = ? AND id != ?')
      .get(req.user!.store_id, code, productId);
    if (conflict) {
      res.status(409).json({ error: `Product ID ${code} is used by another item.` });
      return;
    }

    const prevQty = Number(existing.quantity);
    const prevExpiry = String(existing.expiry_date);

    db.prepare(
      `UPDATE products
       SET product_code = ?, name = ?, category = ?, purchase_price = ?, selling_price = ?,
           quantity = ?, unit = ?, expiry_date = ?, supplier = ?, low_stock_limit = ?,
           updated_at = datetime('now')
       WHERE id = ? AND store_id = ?`
    ).run(
      code,
      String(name).trim(),
      String(category).trim(),
      pPrice,
      sPrice,
      qty,
      String(unit).trim() || 'pcs',
      String(expiry_date),
      String(supplier).trim(),
      Number.isFinite(limit) && limit >= 0 ? limit : 10,
      productId,
      req.user!.store_id
    );

    if (prevQty !== qty) {
      db.prepare(
        `INSERT INTO inventory_logs (store_id, product_id, user_id, change_qty, previous_qty, new_qty, reason, note)
         VALUES (?, ?, ?, ?, ?, ?, 'adjustment', 'Product edit update')`
      ).run(req.user!.store_id, productId, req.user!.id, qty - prevQty, prevQty, qty);
    }

    if (prevExpiry !== String(expiry_date)) {
      db.prepare(
        `INSERT INTO expiry_logs (store_id, product_id, user_id, previous_expiry, new_expiry, action, note)
         VALUES (?, ?, ?, ?, ?, 'updated', 'Updated via product form')`
      ).run(req.user!.store_id, productId, req.user!.id, prevExpiry, String(expiry_date));
    }

    const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
    res.json({ product: updated });
  } catch (err) {
    console.error('Update product error:', err);
    res.status(500).json({ error: 'Failed to update product.' });
  }
});

// Delete product (Owner only)
app.delete('/api/products/:id', requireAuth, requireOwner, (req: AuthenticatedRequest, res) => {
  const productId = Number(req.params.id);
  const existing = db
    .prepare('SELECT id FROM products WHERE id = ? AND store_id = ?')
    .get(productId, req.user!.store_id);
  if (!existing) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  // Check if referenced in bill_items; if so, zero out quantity or delete safely
  const usedInBills = db.prepare('SELECT COUNT(*) as cnt FROM bill_items WHERE product_id = ?').get(productId) as { cnt: number };
  if (usedInBills.cnt > 0) {
    res.status(409).json({
      error: 'This product appears on past bills. You can set its stock to 0 instead of deleting historical records.',
    });
    return;
  }
  db.prepare('DELETE FROM products WHERE id = ? AND store_id = ?').run(productId, req.user!.store_id);
  res.json({ deleted: true, id: productId });
});

// Inventory Stock Adjustment
app.post('/api/products/:id/adjust-stock', requireAuth, (req: AuthenticatedRequest, res) => {
  const productId = Number(req.params.id);
  const { delta, new_quantity, reason = 'adjustment', note = '' } = req.body ?? {};
  const existing = db
    .prepare('SELECT * FROM products WHERE id = ? AND store_id = ?')
    .get(productId, req.user!.store_id) as { id: number; quantity: number } | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  const prevQty = Number(existing.quantity);
  let targetQty = prevQty;
  if (typeof new_quantity === 'number' && Number.isFinite(new_quantity)) {
    targetQty = new_quantity;
  } else if (typeof delta === 'number' && Number.isFinite(delta)) {
    targetQty = prevQty + delta;
  } else {
    res.status(400).json({ error: 'Provide delta or new_quantity.' });
    return;
  }

  if (targetQty < 0) {
    res.status(400).json({ error: 'Available stock cannot become negative.' });
    return;
  }

  const diff = Number((targetQty - prevQty).toFixed(3));
  db.exec('BEGIN');
  try {
    db.prepare(`UPDATE products SET quantity = ?, updated_at = datetime('now') WHERE id = ?`).run(targetQty, productId);
    if (diff > 0) {
      const latestBatch = db
        .prepare(
          `SELECT id, quantity FROM product_batches WHERE store_id = ? AND product_id = ? ORDER BY expiry_date DESC, id DESC LIMIT 1`
        )
        .get(req.user!.store_id, productId) as { id: number; quantity: number } | undefined;
      if (latestBatch) {
        db.prepare(`UPDATE product_batches SET quantity = ? WHERE id = ?`).run(
          Number((Number(latestBatch.quantity) + diff).toFixed(3)),
          latestBatch.id
        );
      } else {
        const prodRow = db.prepare('SELECT expiry_date, purchase_price, supplier FROM products WHERE id = ?').get(productId) as {
          expiry_date: string;
          purchase_price: number;
          supplier: string;
        };
        db.prepare(
          `INSERT INTO product_batches (store_id, product_id, batch_code, quantity, expiry_date, purchase_price, supplier)
           VALUES (?, ?, 'BATCH-1', ?, ?, ?, ?)`
        ).run(req.user!.store_id, productId, diff, prodRow.expiry_date, prodRow.purchase_price, prodRow.supplier || '');
      }
    } else if (diff < 0) {
      let remaining = Math.abs(diff);
      const activeBatches = db
        .prepare(
          `SELECT id, quantity FROM product_batches WHERE store_id = ? AND product_id = ? AND quantity > 0 ORDER BY expiry_date ASC, id ASC`
        )
        .all(req.user!.store_id, productId) as Array<{ id: number; quantity: number }>;
      for (const b of activeBatches) {
        if (remaining <= 0) break;
        const take = Math.min(remaining, Number(b.quantity));
        db.prepare(`UPDATE product_batches SET quantity = ? WHERE id = ?`).run(
          Math.max(0, Number((Number(b.quantity) - take).toFixed(3))),
          b.id
        );
        remaining = Number((remaining - take).toFixed(3));
      }
    }
    syncProductFromBatches(req.user!.store_id, productId);
    db.prepare(
      `INSERT INTO inventory_logs (store_id, product_id, user_id, change_qty, previous_qty, new_qty, reason, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(req.user!.store_id, productId, req.user!.id, diff, prevQty, targetQty, String(reason), String(note));
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const updated = db
    .prepare(
      `SELECT p.*, (SELECT COUNT(*) FROM product_batches b WHERE b.product_id = p.id AND b.store_id = p.store_id AND b.quantity > 0) as batch_count
       FROM products p WHERE p.id = ?`
    )
    .get(productId);
  res.json({ product: updated });
});

// Multi-batch expiry management APIs
app.get('/api/products/:id/batches', requireAuth, (req: AuthenticatedRequest, res) => {
  const productId = Number(req.params.id);
  const exists = db
    .prepare('SELECT id FROM products WHERE id = ? AND store_id = ?')
    .get(productId, req.user!.store_id);
  if (!exists) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  const batches = db
    .prepare(
      `SELECT id, store_id, product_id, batch_code, quantity, expiry_date, purchase_price, supplier, created_at
       FROM product_batches
       WHERE store_id = ? AND product_id = ?
       ORDER BY expiry_date ASC, id ASC`
    )
    .all(req.user!.store_id, productId);
  res.json({ batches });
});

app.post('/api/products/:id/batches', requireAuth, (req: AuthenticatedRequest, res) => {
  const productId = Number(req.params.id);
  const existing = db
    .prepare('SELECT * FROM products WHERE id = ? AND store_id = ?')
    .get(productId, req.user!.store_id) as {
    id: number;
    product_code: string;
    name: string;
    quantity: number;
    purchase_price: number;
    selling_price: number;
    expiry_date: string;
    supplier: string;
  } | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  const {
    batch_code = '',
    quantity,
    expiry_date,
    purchase_price,
    supplier,
    update_selling_price,
  } = req.body ?? {};

  const qty = Number(quantity);
  if (!Number.isFinite(qty) || qty < 0) {
    res.status(400).json({ error: 'Batch quantity must be zero or greater.' });
    return;
  }
  if (!expiry_date || !/^\d{4}-\d{2}-\d{2}$/.test(String(expiry_date))) {
    res.status(400).json({ error: 'Valid expiry date (YYYY-MM-DD) is required.' });
    return;
  }

  const rawPurchase = purchase_price !== undefined && purchase_price !== '' ? Number(purchase_price) : Number(existing.purchase_price);
  if (!Number.isFinite(rawPurchase) || rawPurchase < 0) {
    res.status(400).json({ error: 'Invalid purchase price.' });
    return;
  }

  const nextPurchase = Number(rawPurchase.toFixed(2));
  const prevPurchase = Number(existing.purchase_price) || 0;
  const priceAlert =
    prevPurchase > 0 && nextPurchase > prevPurchase
      ? {
          old_purchase_price: prevPurchase,
          new_purchase_price: nextPurchase,
          change_pct: Number((((nextPurchase - prevPurchase) / prevPurchase) * 100).toFixed(1)),
        }
      : null;

  const countRow = db
    .prepare('SELECT COUNT(*) as cnt FROM product_batches WHERE store_id = ? AND product_id = ?')
    .get(req.user!.store_id, productId) as { cnt: number };
  const cleanCode = String(batch_code).trim() || `BATCH-${(countRow?.cnt ?? 0) + 1}`;
  const cleanSupplier = typeof supplier === 'string' && supplier.trim() ? supplier.trim() : existing.supplier || '';

  const prevQty = Number(existing.quantity) || 0;
  db.exec('BEGIN');
  try {
    db.prepare(
      `INSERT INTO product_batches (store_id, product_id, batch_code, quantity, expiry_date, purchase_price, supplier)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(req.user!.store_id, productId, cleanCode, qty, String(expiry_date), nextPurchase, cleanSupplier);

    if (req.user!.role === 'owner' && nextPurchase !== prevPurchase) {
      db.prepare(`UPDATE products SET purchase_price = ? WHERE id = ? AND store_id = ?`).run(
        nextPurchase,
        productId,
        req.user!.store_id
      );
    }
    if (
      req.user!.role === 'owner' &&
      typeof update_selling_price === 'number' &&
      Number.isFinite(update_selling_price) &&
      update_selling_price >= 0
    ) {
      db.prepare(`UPDATE products SET selling_price = ? WHERE id = ? AND store_id = ?`).run(
        Number(update_selling_price.toFixed(2)),
        productId,
        req.user!.store_id
      );
    }

    syncProductFromBatches(req.user!.store_id, productId);

    const updatedProd = db.prepare('SELECT quantity FROM products WHERE id = ?').get(productId) as { quantity: number };
    db.prepare(
      `INSERT INTO inventory_logs (store_id, product_id, user_id, change_qty, previous_qty, new_qty, reason, note)
       VALUES (?, ?, ?, ?, ?, ?, 'restock', ?)`
    ).run(req.user!.store_id, productId, req.user!.id, qty, prevQty, updatedProd.quantity, `New batch ${cleanCode} (exp ${expiry_date})`);

    db.prepare(
      `INSERT INTO expiry_logs (store_id, product_id, user_id, previous_expiry, new_expiry, action, note)
       VALUES (?, ?, ?, ?, ?, 'batch_added', ?)`
    ).run(req.user!.store_id, productId, req.user!.id, existing.expiry_date, String(expiry_date), `Batch ${cleanCode} (+${qty})`);

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const product = db
    .prepare(
      `SELECT p.*, (SELECT COUNT(*) FROM product_batches b WHERE b.product_id = p.id AND b.store_id = p.store_id AND b.quantity > 0) as batch_count
       FROM products p WHERE p.id = ?`
    )
    .get(productId);
  const batches = db
    .prepare(
      `SELECT id, store_id, product_id, batch_code, quantity, expiry_date, purchase_price, supplier, created_at
       FROM product_batches WHERE store_id = ? AND product_id = ? ORDER BY expiry_date ASC, id ASC`
    )
    .all(req.user!.store_id, productId);

  res.status(201).json({ product, batches, price_alert: priceAlert });
});

app.patch('/api/products/:id/batches/:batchId', requireAuth, (req: AuthenticatedRequest, res) => {
  const productId = Number(req.params.id);
  const batchId = Number(req.params.batchId);
  const batch = db
    .prepare('SELECT * FROM product_batches WHERE id = ? AND product_id = ? AND store_id = ?')
    .get(batchId, productId, req.user!.store_id) as {
    id: number;
    batch_code: string;
    quantity: number;
    expiry_date: string;
  } | undefined;

  if (!batch) {
    res.status(404).json({ error: 'Batch not found.' });
    return;
  }

  const { quantity, expiry_date, batch_code, write_off = false, note = '' } = req.body ?? {};
  const nextExpiry = expiry_date !== undefined ? String(expiry_date) : batch.expiry_date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nextExpiry)) {
    res.status(400).json({ error: 'Valid expiry date (YYYY-MM-DD) is required.' });
    return;
  }
  const nextQty = write_off
    ? 0
    : quantity !== undefined && Number.isFinite(Number(quantity)) && Number(quantity) >= 0
      ? Number(quantity)
      : Number(batch.quantity);
  const nextCode = typeof batch_code === 'string' && batch_code.trim() ? batch_code.trim() : batch.batch_code;

  const prevProd = db.prepare('SELECT quantity FROM products WHERE id = ?').get(productId) as { quantity: number };

  db.exec('BEGIN');
  try {
    db.prepare(`UPDATE product_batches SET batch_code = ?, quantity = ?, expiry_date = ? WHERE id = ?`).run(
      nextCode,
      nextQty,
      nextExpiry,
      batchId
    );
    syncProductFromBatches(req.user!.store_id, productId);
    const afterProd = db.prepare('SELECT quantity FROM products WHERE id = ?').get(productId) as { quantity: number };
    const delta = Number((afterProd.quantity - prevProd.quantity).toFixed(3));
    if (delta !== 0) {
      db.prepare(
        `INSERT INTO inventory_logs (store_id, product_id, user_id, change_qty, previous_qty, new_qty, reason, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        req.user!.store_id,
        productId,
        req.user!.id,
        delta,
        prevProd.quantity,
        afterProd.quantity,
        write_off ? 'expiry_writeoff' : 'adjustment',
        String(note) || `Batch ${nextCode} updated`
      );
    }
    if (nextExpiry !== batch.expiry_date || write_off) {
      db.prepare(
        `INSERT INTO expiry_logs (store_id, product_id, user_id, previous_expiry, new_expiry, action, note)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        req.user!.store_id,
        productId,
        req.user!.id,
        batch.expiry_date,
        nextExpiry,
        write_off ? 'cleared' : 'batch_updated',
        String(note) || `Batch ${nextCode}`
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const product = db
    .prepare(
      `SELECT p.*, (SELECT COUNT(*) FROM product_batches b WHERE b.product_id = p.id AND b.store_id = p.store_id AND b.quantity > 0) as batch_count
       FROM products p WHERE p.id = ?`
    )
    .get(productId);
  const batches = db
    .prepare(
      `SELECT id, store_id, product_id, batch_code, quantity, expiry_date, purchase_price, supplier, created_at
       FROM product_batches WHERE store_id = ? AND product_id = ? ORDER BY expiry_date ASC, id ASC`
    )
    .all(req.user!.store_id, productId);
  res.json({ product, batches });
});

app.delete('/api/products/:id/batches/:batchId', requireAuth, (req: AuthenticatedRequest, res) => {
  const productId = Number(req.params.id);
  const batchId = Number(req.params.batchId);
  const batch = db
    .prepare('SELECT id, batch_code, quantity FROM product_batches WHERE id = ? AND product_id = ? AND store_id = ?')
    .get(batchId, productId, req.user!.store_id) as { id: number; batch_code: string; quantity: number } | undefined;

  if (!batch) {
    res.status(404).json({ error: 'Batch not found.' });
    return;
  }

  const prevProd = db.prepare('SELECT quantity FROM products WHERE id = ?').get(productId) as { quantity: number };
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM product_batches WHERE id = ?').run(batchId);
    syncProductFromBatches(req.user!.store_id, productId);
    const afterProd = db.prepare('SELECT quantity FROM products WHERE id = ?').get(productId) as { quantity: number };
    const delta = Number((afterProd.quantity - prevProd.quantity).toFixed(3));
    if (delta !== 0) {
      db.prepare(
        `INSERT INTO inventory_logs (store_id, product_id, user_id, change_qty, previous_qty, new_qty, reason, note)
         VALUES (?, ?, ?, ?, ?, ?, 'adjustment', ?)`
      ).run(req.user!.store_id, productId, req.user!.id, delta, prevProd.quantity, afterProd.quantity, `Removed batch ${batch.batch_code}`);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const product = db
    .prepare(
      `SELECT p.*, (SELECT COUNT(*) FROM product_batches b WHERE b.product_id = p.id AND b.store_id = p.store_id AND b.quantity > 0) as batch_count
       FROM products p WHERE p.id = ?`
    )
    .get(productId);
  const batches = db
    .prepare(
      `SELECT id, store_id, product_id, batch_code, quantity, expiry_date, purchase_price, supplier, created_at
       FROM product_batches WHERE store_id = ? AND product_id = ? ORDER BY expiry_date ASC, id ASC`
    )
    .all(req.user!.store_id, productId);
  res.json({ product, batches });
});

// Expiry Date Management & Write-off
app.post('/api/products/:id/update-expiry', requireAuth, (req: AuthenticatedRequest, res) => {
  const productId = Number(req.params.id);
  const { expiry_date, write_off_expired = false, new_quantity, note = '' } = req.body ?? {};

  const existing = db
    .prepare('SELECT * FROM products WHERE id = ? AND store_id = ?')
    .get(productId, req.user!.store_id) as { id: number; quantity: number; expiry_date: string } | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  if (!expiry_date || !/^\d{4}-\d{2}-\d{2}$/.test(String(expiry_date))) {
    res.status(400).json({ error: 'Valid expiry date (YYYY-MM-DD) is required.' });
    return;
  }

  const prevExpiry = existing.expiry_date;
  const prevQty = Number(existing.quantity);
  const targetQty = write_off_expired
    ? 0
    : typeof new_quantity === 'number' && Number.isFinite(new_quantity) && new_quantity >= 0
      ? new_quantity
      : prevQty;

  db.exec('BEGIN');
  try {
    const earliestBatch = db
      .prepare(
        `SELECT id FROM product_batches WHERE store_id = ? AND product_id = ? ORDER BY expiry_date ASC, id ASC LIMIT 1`
      )
      .get(req.user!.store_id, productId) as { id: number } | undefined;

    if (write_off_expired) {
      db.prepare(`UPDATE product_batches SET quantity = 0 WHERE store_id = ? AND product_id = ?`).run(
        req.user!.store_id,
        productId
      );
    } else if (earliestBatch) {
      db.prepare(`UPDATE product_batches SET expiry_date = ?, quantity = ? WHERE id = ?`).run(
        String(expiry_date),
        targetQty,
        earliestBatch.id
      );
    } else {
      db.prepare(
        `INSERT INTO product_batches (store_id, product_id, batch_code, quantity, expiry_date, purchase_price, supplier)
         VALUES (?, ?, 'BATCH-1', ?, ?, (SELECT purchase_price FROM products WHERE id = ?), (SELECT supplier FROM products WHERE id = ?))`
      ).run(req.user!.store_id, productId, targetQty, String(expiry_date), productId, productId);
    }

    db.prepare(
      `UPDATE products SET expiry_date = ?, quantity = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(String(expiry_date), targetQty, productId);
    if (!write_off_expired && earliestBatch) {
      syncProductFromBatches(req.user!.store_id, productId);
    }

    db.prepare(
      `INSERT INTO expiry_logs (store_id, product_id, user_id, previous_expiry, new_expiry, action, note)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      req.user!.store_id,
      productId,
      req.user!.id,
      prevExpiry,
      String(expiry_date),
      write_off_expired ? 'cleared' : 'batch_renewed',
      String(note)
    );

    if (targetQty !== prevQty) {
      db.prepare(
        `INSERT INTO inventory_logs (store_id, product_id, user_id, change_qty, previous_qty, new_qty, reason, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        req.user!.store_id,
        productId,
        req.user!.id,
        targetQty - prevQty,
        prevQty,
        targetQty,
        write_off_expired ? 'expiry_writeoff' : 'restock',
        String(note) || 'Expiry batch update'
      );
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const updated = db
    .prepare(
      `SELECT p.*, (SELECT COUNT(*) FROM product_batches b WHERE b.product_id = p.id AND b.store_id = p.store_id AND b.quantity > 0) as batch_count
       FROM products p WHERE p.id = ?`
    )
    .get(productId);
  res.json({ product: updated });
});

app.get('/api/inventory/logs', requireAuth, (req: AuthenticatedRequest, res) => {
  const logs = db
    .prepare(
      `SELECT l.*, p.name as product_name, p.product_code, u.name as user_name
       FROM inventory_logs l
       JOIN products p ON p.id = l.product_id
       JOIN users u ON u.id = l.user_id
       WHERE l.store_id = ?
       ORDER BY l.id DESC LIMIT 80`
    )
    .all(req.user!.store_id);
  res.json({ logs });
});

app.get('/api/expiry/logs', requireAuth, (req: AuthenticatedRequest, res) => {
  const logs = db
    .prepare(
      `SELECT l.*, p.name as product_name, p.product_code, u.name as user_name
       FROM expiry_logs l
       JOIN products p ON p.id = l.product_id
       JOIN users u ON u.id = l.user_id
       WHERE l.store_id = ?
       ORDER BY l.id DESC LIMIT 60`
    )
    .all(req.user!.store_id);
  res.json({ logs });
});

// Shared atomic bill creation helper (used by both live /api/bills and offline /api/sync/batch)
interface BillItemInput {
  product_id: number;
  quantity: number;
}

interface CreateBillInput {
  client_bill_id: string;
  customer_name?: string;
  customer_phone?: string;
  payment_method?: string;
  discount?: number;
  tax_rate?: number;
  items: BillItemInput[];
  created_at?: string;
  synced_from_offline?: boolean;
}

function createBillAtomic(storeId: number, user: AuthenticatedUser, input: CreateBillInput) {
  const clientBillId = String(input.client_bill_id || '').trim();
  if (!clientBillId) {
    throw new Error('client_bill_id is required for idempotent billing.');
  }

  // Prevent duplicate bills (critical for offline sync!)
  const existingBill = db
    .prepare('SELECT * FROM bills WHERE client_bill_id = ? AND store_id = ?')
    .get(clientBillId, storeId) as Record<string, unknown> | undefined;
  if (existingBill) {
    const items = db.prepare('SELECT * FROM bill_items WHERE bill_id = ?').all(Number(existingBill.id));
    return { status: 'already_synced' as const, bill: { ...existingBill, items } };
  }

  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new Error('At least one product is required to create a bill.');
  }

  const paymentMethod = ['Cash', 'UPI', 'Card'].includes(String(input.payment_method))
    ? String(input.payment_method)
    : 'Cash';
  const discountVal = Math.max(0, Number(input.discount) || 0);
  const taxRate = Math.max(0, Number(input.tax_rate) || 0);

  db.exec('BEGIN');
  try {
    let subtotal = 0;
    let totalCost = 0;
    const resolvedItems: Array<{
      product_id: number;
      product_code: string;
      product_name: string;
      quantity: number;
      unit_price: number;
      purchase_price: number;
      line_total: number;
      prev_qty: number;
      new_qty: number;
    }> = [];

    for (const item of input.items) {
      const qty = Number(item.quantity);
      if (!Number.isFinite(qty) || qty <= 0) {
        throw new Error('Item quantity must be greater than zero.');
      }
      const product = db
        .prepare('SELECT * FROM products WHERE id = ? AND store_id = ?')
        .get(Number(item.product_id), storeId) as
        | {
            id: number;
            product_code: string;
            name: string;
            purchase_price: number;
            selling_price: number;
            quantity: number;
          }
        | undefined;
      if (!product) {
        throw new Error(`Product #${item.product_id} not found in store.`);
      }
      if (!input.synced_from_offline && product.quantity < qty) {
        throw new Error(`Insufficient stock for "${product.name}" (available: ${product.quantity}).`);
      }

      const newQty = Math.max(0, Number((product.quantity - qty).toFixed(3)));
      const lineTotal = Number((product.selling_price * qty).toFixed(2));
      subtotal += lineTotal;
      totalCost += Number((product.purchase_price * qty).toFixed(2));

      resolvedItems.push({
        product_id: product.id,
        product_code: product.product_code,
        product_name: product.name,
        quantity: qty,
        unit_price: product.selling_price,
        purchase_price: product.purchase_price,
        line_total: lineTotal,
        prev_qty: product.quantity,
        new_qty: newQty,
      });

      // Deduct FIFO across active batches (oldest expiry date first)
      let remaining = qty;
      const activeBatches = db
        .prepare(
          `SELECT id, quantity FROM product_batches
           WHERE store_id = ? AND product_id = ? AND quantity > 0
           ORDER BY expiry_date ASC, id ASC`
        )
        .all(storeId, product.id) as Array<{ id: number; quantity: number }>;
      for (const batch of activeBatches) {
        if (remaining <= 0) break;
        const take = Math.min(remaining, Number(batch.quantity));
        db.prepare(`UPDATE product_batches SET quantity = ? WHERE id = ?`).run(
          Math.max(0, Number((Number(batch.quantity) - take).toFixed(3))),
          batch.id
        );
        remaining = Number((remaining - take).toFixed(3));
      }

      db.prepare(`UPDATE products SET quantity = ?, updated_at = datetime('now') WHERE id = ?`).run(newQty, product.id);
      if (activeBatches.length > 0) {
        syncProductFromBatches(storeId, product.id);
      }
      db.prepare(
        `INSERT INTO inventory_logs (store_id, product_id, user_id, change_qty, previous_qty, new_qty, reason, note)
         VALUES (?, ?, ?, ?, ?, ?, 'bill_sale', ?)`
      ).run(storeId, product.id, user.id, -qty, product.quantity, newQty, `Bill ${clientBillId.slice(0, 8)}`);
    }

    const discountedSub = Math.max(0, subtotal - discountVal);
    const taxAmount = Number(((discountedSub * taxRate) / 100).toFixed(2));
    const totalAmount = Number((discountedSub + taxAmount).toFixed(2));
    const billNumber = formatBillNumber(storeId);
    const createdAt = input.created_at && !Number.isNaN(Date.parse(input.created_at))
      ? new Date(input.created_at).toISOString().replace('T', ' ').slice(0, 19)
      : new Date().toISOString().replace('T', ' ').slice(0, 19);

    const billRes = db
      .prepare(
        `INSERT INTO bills (
          store_id, bill_number, client_bill_id, cashier_id, cashier_name,
          customer_name, customer_phone, payment_method, subtotal, discount,
          tax_amount, total_amount, total_cost, synced_from_offline, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        storeId,
        billNumber,
        clientBillId,
        user.id,
        user.name,
        String(input.customer_name || 'Walk-in Customer').trim() || 'Walk-in Customer',
        String(input.customer_phone || '').trim(),
        paymentMethod,
        Number(subtotal.toFixed(2)),
        discountVal,
        taxAmount,
        totalAmount,
        Number(totalCost.toFixed(2)),
        input.synced_from_offline ? 1 : 0,
        createdAt
      );

    const billId = Number(billRes.lastInsertRowid);
    const insertItem = db.prepare(
      `INSERT INTO bill_items (bill_id, product_id, product_code, product_name, quantity, unit_price, purchase_price, line_total)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );

    for (const ri of resolvedItems) {
      insertItem.run(billId, ri.product_id, ri.product_code, ri.product_name, ri.quantity, ri.unit_price, ri.purchase_price, ri.line_total);
    }

    db.exec('COMMIT');

    const createdBill = db.prepare('SELECT * FROM bills WHERE id = ?').get(billId) as Record<string, unknown>;
    const createdItems = db.prepare('SELECT * FROM bill_items WHERE bill_id = ?').all(billId);
    return { status: 'created' as const, bill: { ...createdBill, items: createdItems } };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

// Get Bills (Owner sees profit cost; Employee with billing permission sees bills without total_cost)
app.get('/api/bills', requireAuth, requireBillingPermission, (req: AuthenticatedRequest, res) => {
  const isOwner = req.user!.role === 'owner';
  const bills = db
    .prepare(
      `SELECT id, store_id, bill_number, client_bill_id, cashier_id, cashier_name,
              customer_name, customer_phone, payment_method, subtotal, discount,
              tax_amount, total_amount, ${isOwner ? 'total_cost,' : ''} synced_from_offline, created_at
       FROM bills WHERE store_id = ? ORDER BY id DESC LIMIT 100`
    )
    .all(req.user!.store_id) as Array<Record<string, unknown>>;

  const itemStmt = db.prepare(
    `SELECT id, bill_id, product_id, product_code, product_name, quantity, unit_price, ${isOwner ? 'purchase_price,' : ''} line_total
     FROM bill_items WHERE bill_id = ?`
  );

  const enriched = bills.map((b) => ({
    ...b,
    items: itemStmt.all(Number(b.id)),
  }));

  res.json({ bills: enriched });
});

// Create Bill
app.post('/api/bills', requireAuth, requireBillingPermission, (req: AuthenticatedRequest, res) => {
  try {
    const result = createBillAtomic(req.user!.store_id, req.user!, req.body ?? {});
    res.status(result.status === 'already_synced' ? 200 : 201).json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to process bill.';
    res.status(400).json({ error: message });
  }
});

// Offline Batch Synchronization Endpoint (Idempotent!)
app.post('/api/sync/batch', requireAuth, (req: AuthenticatedRequest, res) => {
  const { operations } = req.body ?? {};
  if (!Array.isArray(operations)) {
    res.status(400).json({ error: 'operations array is required.' });
    return;
  }

  const results: Array<{ opId: string; type: string; status: 'synced' | 'already_synced' | 'error'; error?: string; bill?: unknown }> = [];

  for (const op of operations) {
    const opId = String(op?.opId || '').trim();
    const type = String(op?.type || '').trim();
    if (!opId || !type) {
      results.push({ opId: opId || 'unknown', type: type || 'unknown', status: 'error', error: 'Invalid operation envelope.' });
      continue;
    }

    try {
      if (type === 'CREATE_BILL') {
        if (req.user!.role !== 'owner' && req.user!.can_billing !== 1) {
          results.push({ opId, type, status: 'error', error: 'Billing permission denied for employee.' });
          continue;
        }
        const billPayload = op.payload as CreateBillInput;
        const created = createBillAtomic(req.user!.store_id, req.user!, {
          ...billPayload,
          client_bill_id: billPayload.client_bill_id || opId,
          synced_from_offline: true,
        });
        results.push({
          opId,
          type,
          status: created.status === 'already_synced' ? 'already_synced' : 'synced',
          bill: created.bill,
        });
        continue;
      }

      // Check idempotency for non-bill operations
      const alreadyDone = db.prepare('SELECT op_id FROM sync_ops WHERE op_id = ?').get(opId);
      if (alreadyDone) {
        results.push({ opId, type, status: 'already_synced' });
        continue;
      }

      if (type === 'ADJUST_STOCK') {
        const { product_id, delta, reason = 'adjustment', note = 'Offline stock adjustment' } = op.payload ?? {};
        const prod = db
          .prepare('SELECT id, quantity FROM products WHERE id = ? AND store_id = ?')
          .get(Number(product_id), req.user!.store_id) as { id: number; quantity: number } | undefined;
        if (!prod) throw new Error('Product not found for stock sync.');
        const newQty = Math.max(0, prod.quantity + Number(delta || 0));
        db.exec('BEGIN');
        try {
          db.prepare(`UPDATE products SET quantity = ?, updated_at = datetime('now') WHERE id = ?`).run(newQty, prod.id);
          db.prepare(
            `INSERT INTO inventory_logs (store_id, product_id, user_id, change_qty, previous_qty, new_qty, reason, note)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(req.user!.store_id, prod.id, req.user!.id, newQty - prod.quantity, prod.quantity, newQty, String(reason), String(note));
          db.prepare('INSERT INTO sync_ops (op_id, store_id, op_type) VALUES (?, ?, ?)').run(opId, req.user!.store_id, type);
          db.exec('COMMIT');
        } catch (err) {
          db.exec('ROLLBACK');
          throw err;
        }
        results.push({ opId, type, status: 'synced' });
      } else if (type === 'UPDATE_EXPIRY') {
        const { product_id, expiry_date, write_off_expired = false, note = 'Offline expiry update' } = op.payload ?? {};
        const prod = db
          .prepare('SELECT id, quantity, expiry_date FROM products WHERE id = ? AND store_id = ?')
          .get(Number(product_id), req.user!.store_id) as { id: number; quantity: number; expiry_date: string } | undefined;
        if (!prod) throw new Error('Product not found for expiry sync.');
        const targetQty = write_off_expired ? 0 : prod.quantity;
        db.exec('BEGIN');
        try {
          db.prepare(`UPDATE products SET expiry_date = ?, quantity = ?, updated_at = datetime('now') WHERE id = ?`).run(
            String(expiry_date),
            targetQty,
            prod.id
          );
          db.prepare(
            `INSERT INTO expiry_logs (store_id, product_id, user_id, previous_expiry, new_expiry, action, note)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          ).run(req.user!.store_id, prod.id, req.user!.id, prod.expiry_date, String(expiry_date), write_off_expired ? 'cleared' : 'batch_renewed', String(note));
          db.prepare('INSERT INTO sync_ops (op_id, store_id, op_type) VALUES (?, ?, ?)').run(opId, req.user!.store_id, type);
          db.exec('COMMIT');
        } catch (err) {
          db.exec('ROLLBACK');
          throw err;
        }
        results.push({ opId, type, status: 'synced' });
      } else {
        results.push({ opId, type, status: 'error', error: `Unsupported sync operation: ${type}` });
      }
    } catch (err) {
      results.push({
        opId,
        type,
        status: 'error',
        error: err instanceof Error ? err.message : 'Sync operation failed.',
      });
    }
  }

  res.json({ results });
});

// Owner-Only Sales & Profit Reports
app.get('/api/reports/sales', requireAuth, requireOwner, (req: AuthenticatedRequest, res) => {
  const storeId = req.user!.store_id;

  const summary = db
    .prepare(
      `SELECT
         COUNT(*) as total_bills,
         COALESCE(SUM(total_amount), 0) as total_revenue,
         COALESCE(SUM(total_cost), 0) as total_cost,
         COALESCE(SUM(discount), 0) as total_discount,
         COALESCE(AVG(total_amount), 0) as avg_bill_value
       FROM bills WHERE store_id = ?`
    )
    .get(storeId) as {
      total_bills: number;
      total_revenue: number;
      total_cost: number;
      total_discount: number;
      avg_bill_value: number;
    };

  const todayStr = new Date().toISOString().slice(0, 10);
  const todayStats = db
    .prepare(
      `SELECT
         COUNT(*) as today_bills,
         COALESCE(SUM(total_amount), 0) as today_revenue,
         COALESCE(SUM(total_cost), 0) as today_cost
       FROM bills WHERE store_id = ? AND substr(created_at, 1, 10) = ?`
    )
    .get(storeId, todayStr) as { today_bills: number; today_revenue: number; today_cost: number };

  const inventoryValuation = db
    .prepare(
      `SELECT
         COUNT(*) as total_skus,
         COALESCE(SUM(quantity), 0) as total_units,
         COALESCE(SUM(quantity * purchase_price), 0) as cost_value,
         COALESCE(SUM(quantity * selling_price), 0) as retail_value
       FROM products WHERE store_id = ?`
    )
    .get(storeId) as { total_skus: number; total_units: number; cost_value: number; retail_value: number };

  const paymentBreakdown = db
    .prepare(
      `SELECT payment_method, COUNT(*) as count, COALESCE(SUM(total_amount), 0) as total
       FROM bills WHERE store_id = ? GROUP BY payment_method`
    )
    .all(storeId);

  const dailySales = db
    .prepare(
      `SELECT
         substr(created_at, 1, 10) as day,
         COUNT(*) as bills_count,
         COALESCE(SUM(total_amount), 0) as revenue,
         COALESCE(SUM(total_amount - total_cost), 0) as profit
       FROM bills
       WHERE store_id = ?
       GROUP BY substr(created_at, 1, 10)
       ORDER BY day DESC LIMIT 14`
    )
    .all(storeId)
    .reverse();

  const topProducts = db
    .prepare(
      `SELECT
         bi.product_code,
         bi.product_name,
         SUM(bi.quantity) as units_sold,
         SUM(bi.line_total) as revenue,
         SUM(bi.line_total - (bi.purchase_price * bi.quantity)) as profit
       FROM bill_items bi
       JOIN bills b ON b.id = bi.bill_id
       WHERE b.store_id = ?
       GROUP BY bi.product_id, bi.product_code, bi.product_name
       ORDER BY revenue DESC LIMIT 8`
    )
    .all(storeId);

  const totalProfit = Number((summary.total_revenue - summary.total_cost).toFixed(2));
  const profitMarginPct = summary.total_revenue > 0 ? Number(((totalProfit / summary.total_revenue) * 100).toFixed(1)) : 0;

  res.json({
    summary: {
      ...summary,
      total_profit: totalProfit,
      profit_margin_pct: profitMarginPct,
      today_bills: todayStats.today_bills,
      today_revenue: todayStats.today_revenue,
      today_profit: Number((todayStats.today_revenue - todayStats.today_cost).toFixed(2)),
    },
    inventoryValuation,
    paymentBreakdown,
    dailySales,
    topProducts,
  });
});

// Smart Stock Forecast — Deterministic Billing Velocity (Owner & Employee; costs hidden for employees)
app.get('/api/forecast/velocity', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const forecast = computeBillingVelocityForecast(req.user!.store_id, req.user!.role, {
      lookbackDays: req.query.lookbackDays !== undefined ? Number(req.query.lookbackDays) : undefined,
      coverageDays: req.query.coverageDays !== undefined ? Number(req.query.coverageDays) : undefined,
      safetyDays: req.query.safetyDays !== undefined ? Number(req.query.safetyDays) : undefined,
    });
    res.json(forecast);
  } catch (err) {
    console.error('Velocity forecast error:', err);
    res.status(500).json({ error: 'Unable to calculate stock forecast.' });
  }
});

// Smart Stock Forecast — AI Recommendations via server-side Gemini Interactions API
app.post('/api/forecast/ai-insights', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { lookbackDays, coverageDays, safetyDays, language } = req.body ?? {};
    const forecast = computeBillingVelocityForecast(req.user!.store_id, req.user!.role, {
      lookbackDays: lookbackDays !== undefined ? Number(lookbackDays) : undefined,
      coverageDays: coverageDays !== undefined ? Number(coverageDays) : undefined,
      safetyDays: safetyDays !== undefined ? Number(safetyDays) : undefined,
    });

    if (forecast.items.length === 0) {
      res.status(400).json({ error: 'Add products to your catalog before generating an AI stock forecast.' });
      return;
    }

    const lang = language === 'ta' ? 'ta' : 'en';
    const insights = await generateAiForecastInsights(forecast, lang);
    res.json({ forecast, insights });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to generate AI stock forecast.';
    console.error('AI forecast error:', message);
    const status = message.includes('GEMINI_API_KEY')
      ? 503
      : message.includes('429') || message.includes('RESOURCE_EXHAUSTED')
        ? 429
        : message.includes('403') || message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')
          ? 403
          : 502;
    res.status(status).json({ error: message });
  }
});

// Owner-Only Employee Management
app.get('/api/employees', requireAuth, requireOwner, (req: AuthenticatedRequest, res) => {
  const employees = db
    .prepare(
      `SELECT id, store_id, name, email, role, can_billing, can_edit_products, can_manage_expiry, is_active, language, created_at
       FROM users WHERE store_id = ? AND role = 'employee' ORDER BY id DESC`
    )
    .all(req.user!.store_id);
  res.json({ employees });
});

app.post('/api/employees', requireAuth, requireOwner, (req: AuthenticatedRequest, res) => {
  const { name, username, email, password, can_billing = true } = req.body ?? {};
  const rawIdentifier = typeof username === 'string' && username.trim() ? username : email;
  if (!name || typeof name !== 'string' || name.trim().length < 2) {
    res.status(400).json({ error: 'Employee name must be at least 2 characters.' });
    return;
  }
  if (!rawIdentifier || typeof rawIdentifier !== 'string' || !isValidUsername(rawIdentifier.trim())) {
    res.status(400).json({ error: 'Username must be 3–80 characters (letters, numbers, ., _, -, or @; no spaces).' });
    return;
  }
  if (!password || typeof password !== 'string' || password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  const cleanIdentifier = rawIdentifier.trim().toLowerCase();
  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanIdentifier);
  if (exists) {
    res.status(409).json({ error: 'This username is already taken. Please choose another.' });
    return;
  }

  const passHash = hashPassword(password);
  const info = db
    .prepare(
      `INSERT INTO users (store_id, name, email, password_hash, role, can_billing, can_edit_products, can_manage_expiry)
       VALUES (?, ?, ?, ?, 'employee', ?, 1, 1)`
    )
    .run(req.user!.store_id, name.trim(), cleanIdentifier, passHash, can_billing ? 1 : 0);

  const employee = db
    .prepare(
      `SELECT id, store_id, name, email, role, can_billing, can_edit_products, can_manage_expiry, is_active, language, created_at
       FROM users WHERE id = ?`
    )
    .get(Number(info.lastInsertRowid));
  res.status(201).json({ employee });
});

app.patch('/api/employees/:id', requireAuth, requireOwner, (req: AuthenticatedRequest, res) => {
  const empId = Number(req.params.id);
  const emp = db
    .prepare(`SELECT * FROM users WHERE id = ? AND store_id = ? AND role = 'employee'`)
    .get(empId, req.user!.store_id) as AuthenticatedUser | undefined;
  if (!emp) {
    res.status(404).json({ error: 'Employee not found.' });
    return;
  }

  const canBilling = typeof req.body?.can_billing === 'boolean' ? (req.body.can_billing ? 1 : 0) : emp.can_billing;
  const isActive = typeof req.body?.is_active === 'boolean' ? (req.body.is_active ? 1 : 0) : emp.is_active;
  const newName = typeof req.body?.name === 'string' && req.body.name.trim().length >= 2 ? req.body.name.trim() : emp.name;

  if (typeof req.body?.password === 'string' && req.body.password.length >= 6) {
    const newHash = hashPassword(req.body.password);
    db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(newHash, empId);
  }

  db.prepare(`UPDATE users SET name = ?, can_billing = ?, is_active = ? WHERE id = ?`).run(
    newName,
    canBilling,
    isActive,
    empId
  );

  const updated = db
    .prepare(
      `SELECT id, store_id, name, email, role, can_billing, can_edit_products, can_manage_expiry, is_active, language, created_at
       FROM users WHERE id = ?`
    )
    .get(empId);
  res.json({ employee: updated });
});

app.delete('/api/employees/:id', requireAuth, requireOwner, (req: AuthenticatedRequest, res) => {
  const empId = Number(req.params.id);
  const emp = db
    .prepare(`SELECT id FROM users WHERE id = ? AND store_id = ? AND role = 'employee'`)
    .get(empId, req.user!.store_id);
  if (!emp) {
    res.status(404).json({ error: 'Employee not found.' });
    return;
  }
  const hasBills = db.prepare('SELECT COUNT(*) as cnt FROM bills WHERE cashier_id = ?').get(empId) as { cnt: number };
  if (hasBills.cnt > 0) {
    db.prepare('UPDATE users SET is_active = 0 WHERE id = ?').run(empId);
    res.json({ deactivated: true, message: 'Employee has past bills, so account was deactivated instead of deleted.' });
    return;
  }
  db.prepare('DELETE FROM users WHERE id = ?').run(empId);
  res.json({ deleted: true });
});

// Owner-Only Store Settings
app.patch('/api/store/settings', requireAuth, requireOwner, (req: AuthenticatedRequest, res) => {
  const current = getStoreById(req.user!.store_id) as Record<string, unknown>;
  const {
    name = current.name,
    address = current.address,
    phone = current.phone,
    gst_number = current.gst_number,
    expiry_reminder_days = current.expiry_reminder_days,
    low_stock_threshold = current.low_stock_threshold,
  } = req.body ?? {};

  const remDays = Math.max(1, Math.min(365, Number(expiry_reminder_days) || 15));
  const lowStock = Math.max(1, Math.min(1000, Number(low_stock_threshold) || 10));

  db.prepare(
    `UPDATE stores
     SET name = ?, address = ?, phone = ?, gst_number = ?, expiry_reminder_days = ?, low_stock_threshold = ?
     WHERE id = ?`
  ).run(
    String(name).trim() || String(current.name),
    String(address).trim(),
    String(phone).trim(),
    String(gst_number).trim(),
    remDays,
    lowStock,
    req.user!.store_id
  );

  res.json({ store: getStoreById(req.user!.store_id) });
});

// Public Contact Form
app.post('/api/contact', (req, res) => {
  const { name, email, storeName = '', message } = req.body ?? {};
  if (!name || typeof name !== 'string' || name.trim().length < 2) {
    res.status(400).json({ error: 'Please provide your name.' });
    return;
  }
  if (!email || typeof email !== 'string' || !isValidEmail(email.trim())) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (!message || typeof message !== 'string' || message.trim().length < 5) {
    res.status(400).json({ error: 'Please write a brief message.' });
    return;
  }

  db.prepare(`INSERT INTO contact_messages (name, email, store_name, message) VALUES (?, ?, ?, ?)`).run(
    name.trim(),
    email.trim().toLowerCase(),
    String(storeName).trim(),
    message.trim()
  );

  res.status(201).json({ ok: true, message: 'Thank you! Our team has received your inquiry.' });
});

async function startServer() {
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: { server: httpServer },
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`ZYNQO server running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ZYNQO server:', err);
  process.exit(1);
});
