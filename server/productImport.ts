import { GoogleGenAI } from '@google/genai';
import { db, syncProductFromBatches } from './db.ts';

export type DuplicateMode = 'skip' | 'update';
export type QuantityMode = 'set' | 'add';

export interface BulkProductInput {
  product_code?: string;
  name?: string;
  category?: string;
  purchase_price?: number | string;
  selling_price?: number | string;
  quantity?: number | string;
  unit?: string;
  expiry_date?: string;
  supplier?: string;
  low_stock_limit?: number | string;
}

export interface BulkImportRowError {
  row: number;
  product_code?: string;
  message: string;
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
  errors: BulkImportRowError[];
  price_alerts: BulkImportPriceAlert[];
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

const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_UNITS = new Set(['pcs', 'kg', 'g', 'L', 'ml', 'pack', 'bag']);
const MAX_BATCH_ROWS = 1000;
const MAX_IMAGE_BASE64_LENGTH = 9 * 1024 * 1024; // ~6.75 MB raw image

function isValidIsoDate(val: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const [y, m, d] = val.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function normalizeUnit(raw: unknown): string {
  const val = String(raw ?? '').trim();
  if (!val) return 'pcs';
  const lower = val.toLowerCase();
  if (lower === 'pc' || lower === 'pcs' || lower === 'piece' || lower === 'pieces' || lower === 'nos' || lower === 'no' || lower === 'unit' || lower === 'units' || lower === 'btl' || lower === 'bottle') {
    return 'pcs';
  }
  if (lower === 'kg' || lower === 'kgs' || lower === 'kilogram' || lower === 'kilo') return 'kg';
  if (lower === 'g' || lower === 'gm' || lower === 'gms' || lower === 'gram' || lower === 'grams') return 'g';
  if (lower === 'l' || lower === 'ltr' || lower === 'ltrs' || lower === 'litre' || lower === 'liter') return 'L';
  if (lower === 'ml') return 'ml';
  if (lower === 'pack' || lower === 'packs' || lower === 'pkt' || lower === 'pkts' || lower === 'packet' || lower === 'box' || lower === 'pouch') return 'pack';
  if (lower === 'bag' || lower === 'bags' || lower === 'sack') return 'bag';
  return ALLOWED_UNITS.has(val) ? val : 'pcs';
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function sanitizeCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-')
    .replace(/[^A-Z0-9._-]/g, '')
    .slice(0, 40);
}

export function bulkImportProducts(
  storeId: number,
  userId: number,
  items: BulkProductInput[],
  options: { duplicateMode?: DuplicateMode; quantityMode?: QuantityMode; source?: 'csv' | 'invoice' } = {}
): BulkImportResult {
  if (!Array.isArray(items) || items.length === 0) {
    return { created: 0, updated: 0, skipped: 0, errors: [{ row: 0, message: 'No products provided for import.' }], price_alerts: [] };
  }
  if (items.length > MAX_BATCH_ROWS) {
    throw new Error(`Batch exceeds maximum of ${MAX_BATCH_ROWS} products per import.`);
  }

  const duplicateMode: DuplicateMode = options.duplicateMode === 'update' ? 'update' : 'skip';
  const quantityMode: QuantityMode = options.quantityMode === 'add' ? 'add' : 'set';
  const sourceLabel = options.source === 'invoice' ? 'Invoice scan import' : 'CSV bulk import';
  const logReason = options.source === 'invoice' ? 'restock' : 'adjustment';

  const storeRow = db
    .prepare('SELECT low_stock_threshold FROM stores WHERE id = ?')
    .get(storeId) as { low_stock_threshold?: number } | undefined;
  const defaultLowStock = Number(storeRow?.low_stock_threshold) || 10;

  let created = 0;
  let updated = 0;
  let skipped = 0;
  const errors: BulkImportRowError[] = [];
  const priceAlerts: BulkImportPriceAlert[] = [];

  const findByCode = db.prepare('SELECT * FROM products WHERE store_id = ? AND product_code = ?');
  const insertProduct = db.prepare(
    `INSERT INTO products (
      store_id, product_code, name, category, purchase_price, selling_price,
      quantity, unit, expiry_date, supplier, low_stock_limit
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const updateProduct = db.prepare(
    `UPDATE products
     SET name = ?, category = ?, purchase_price = ?, selling_price = ?,
         quantity = ?, unit = ?, expiry_date = ?, supplier = ?, low_stock_limit = ?,
         updated_at = datetime('now')
     WHERE id = ? AND store_id = ?`
  );
  const insertInvLog = db.prepare(
    `INSERT INTO inventory_logs (store_id, product_id, user_id, change_qty, previous_qty, new_qty, reason, note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertExpiryLog = db.prepare(
    `INSERT INTO expiry_logs (store_id, product_id, user_id, previous_expiry, new_expiry, action, note)
     VALUES (?, ?, ?, ?, ?, 'updated', ?)`
  );
  const findBatchByExpiry = db.prepare(
    `SELECT id, quantity FROM product_batches WHERE store_id = ? AND product_id = ? AND expiry_date = ? LIMIT 1`
  );
  const countBatches = db.prepare(
    `SELECT COUNT(*) as cnt FROM product_batches WHERE store_id = ? AND product_id = ?`
  );
  const insertBatch = db.prepare(
    `INSERT INTO product_batches (store_id, product_id, batch_code, quantity, expiry_date, purchase_price, supplier)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  const updateBatchQty = db.prepare(
    `UPDATE product_batches SET quantity = ?, purchase_price = ?, supplier = ? WHERE id = ?`
  );
  const clearBatches = db.prepare(`DELETE FROM product_batches WHERE store_id = ? AND product_id = ?`);

  db.exec('BEGIN');
  try {
    for (let i = 0; i < items.length; i++) {
      const rowNum = i + 1;
      const raw = items[i] ?? {};
      const code = sanitizeCode(String(raw.product_code ?? ''));
      const name = String(raw.name ?? '').trim();
      const category = String(raw.category ?? '').trim() || 'General';
      const unit = normalizeUnit(raw.unit);
      const supplier = String(raw.supplier ?? '').trim();
      const expiryDate = String(raw.expiry_date ?? '').trim();

      if (!name) {
        errors.push({ row: rowNum, product_code: code || undefined, message: 'Product name is required.' });
        continue;
      }
      if (!code) {
        errors.push({ row: rowNum, message: `Product ID (SKU) is required for "${name}".` });
        continue;
      }
      if (!expiryDate || !isValidIsoDate(expiryDate)) {
        errors.push({
          row: rowNum,
          product_code: code,
          message: `Valid expiry date (YYYY-MM-DD) is required for "${name}".`,
        });
        continue;
      }

      const pPrice = Number(raw.purchase_price);
      const sPrice = Number(raw.selling_price);
      const qty = Number(raw.quantity);
      const rawLimit = raw.low_stock_limit !== undefined && raw.low_stock_limit !== '' ? Number(raw.low_stock_limit) : defaultLowStock;
      const lowStockLimit = Number.isFinite(rawLimit) && rawLimit >= 0 ? Math.round(rawLimit) : defaultLowStock;

      if (!Number.isFinite(pPrice) || pPrice < 0) {
        errors.push({ row: rowNum, product_code: code, message: `Invalid purchase price for "${name}".` });
        continue;
      }
      if (!Number.isFinite(sPrice) || sPrice < 0) {
        errors.push({ row: rowNum, product_code: code, message: `Invalid selling price for "${name}".` });
        continue;
      }
      if (!Number.isFinite(qty) || qty < 0) {
        errors.push({ row: rowNum, product_code: code, message: `Invalid quantity for "${name}".` });
        continue;
      }

      const cleanPurchase = round2(pPrice);
      const cleanSelling = round2(sPrice);
      const cleanQty = round2(qty);

      const existing = findByCode.get(storeId, code) as Record<string, unknown> | undefined;
      if (existing) {
        if (duplicateMode === 'skip') {
          skipped++;
          continue;
        }
        const productId = Number(existing.id);
        const prevQty = Number(existing.quantity) || 0;
        const prevPurchase = Number(existing.purchase_price) || 0;
        const nextQty = quantityMode === 'add' ? round2(prevQty + cleanQty) : cleanQty;
        const prevExpiry = String(existing.expiry_date || '');
        const nextSupplier = supplier || String(existing.supplier || '');

        if (prevPurchase > 0 && cleanPurchase > prevPurchase) {
          const changePct = round2(((cleanPurchase - prevPurchase) / prevPurchase) * 100);
          const marginPct = cleanSelling > 0 ? round2(((cleanSelling - cleanPurchase) / cleanSelling) * 100) : 0;
          priceAlerts.push({
            product_code: code,
            name,
            old_purchase_price: prevPurchase,
            new_purchase_price: cleanPurchase,
            selling_price: cleanSelling,
            change_pct: changePct,
            margin_pct: marginPct,
          });
        }

        // Maintain multi-batch expiry records
        if (quantityMode === 'add') {
          const matchingBatch = findBatchByExpiry.get(storeId, productId, expiryDate) as
            | { id: number; quantity: number }
            | undefined;
          if (matchingBatch) {
            updateBatchQty.run(
              round2((Number(matchingBatch.quantity) || 0) + cleanQty),
              cleanPurchase,
              nextSupplier,
              matchingBatch.id
            );
          } else {
            const cntRow = countBatches.get(storeId, productId) as { cnt: number };
            const batchCode = `BATCH-${(cntRow?.cnt ?? 0) + 1}`;
            insertBatch.run(storeId, productId, batchCode, cleanQty, expiryDate, cleanPurchase, nextSupplier);
          }
        } else {
          clearBatches.run(storeId, productId);
          insertBatch.run(storeId, productId, 'BATCH-1', cleanQty, expiryDate, cleanPurchase, nextSupplier);
        }

        updateProduct.run(
          name,
          category,
          cleanPurchase,
          cleanSelling,
          nextQty,
          unit,
          expiryDate,
          nextSupplier,
          lowStockLimit,
          productId,
          storeId
        );
        syncProductFromBatches(storeId, productId);

        if (nextQty !== prevQty) {
          insertInvLog.run(
            storeId,
            productId,
            userId,
            round2(nextQty - prevQty),
            prevQty,
            nextQty,
            logReason,
            sourceLabel
          );
        }

        if (prevExpiry !== expiryDate) {
          insertExpiryLog.run(storeId, productId, userId, prevExpiry, expiryDate, sourceLabel);
        }

        updated++;
      } else {
        const info = insertProduct.run(
          storeId,
          code,
          name,
          category,
          cleanPurchase,
          cleanSelling,
          cleanQty,
          unit,
          expiryDate,
          supplier,
          lowStockLimit
        );
        const newId = Number(info.lastInsertRowid);
        insertBatch.run(storeId, newId, 'BATCH-1', cleanQty, expiryDate, cleanPurchase, supplier);
        insertInvLog.run(storeId, newId, userId, cleanQty, 0, cleanQty, 'initial', sourceLabel);
        created++;
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return { created, updated, skipped, errors, price_alerts: priceAlerts };
}

let cachedAiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new Error('GEMINI_API_KEY is not configured. Check your API key in Settings > Secrets.');
  }
  if (!cachedAiClient) {
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAiClient;
}

export async function extractProductsFromInvoiceImage(
  imageBase64: string,
  mimeType: string,
  existingCategories: string[] = []
): Promise<ScannedInvoiceResult> {
  const cleanMime = String(mimeType || '').trim().toLowerCase();
  if (!ALLOWED_IMAGE_MIME_TYPES.has(cleanMime)) {
    throw new Error('Unsupported image format. Please upload a JPG, PNG, or WebP photo.');
  }

  // Strip optional data URL prefix if client sent one
  const rawBase64 = String(imageBase64 || '').replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();
  if (!rawBase64) {
    throw new Error('Invoice image data is empty. Please choose a valid image file.');
  }
  if (rawBase64.length > MAX_IMAGE_BASE64_LENGTH) {
    throw new Error('Image is too large. Please upload a compressed photo under 6 MB.');
  }

  const ai = getGeminiClient();

  const categoryHints =
    existingCategories.length > 0
      ? existingCategories.join(', ')
      : 'Fresh Produce, Dairy & Eggs, Grains & Staples, Oils & Spices, Beverages, Bakery, Snacks, Personal Care';

  const systemInstruction = [
    'You are an accurate grocery supplier invoice parser for ZYNQO.',
    'Extract all purchased line items from the provided supplier invoice, wholesale bill, or delivery challan image.',
    'Do NOT invent items that are not visible in the image.',
    'For purchase_price, extract the unit cost per single unit (divide line total by quantity if only line total is shown).',
    'For selling_price, extract MRP or retail selling price ONLY if printed on the bill; otherwise set selling_price to 0 so the shop owner can fill it in.',
    'For product_code, extract the printed SKU/item code/HSN-short if visible; otherwise generate a short uppercase code like INV-01, INV-02.',
    `Map category to the closest match from: ${categoryHints}.`,
    'Normalize unit to one of: pcs, kg, g, L, ml, pack, bag.',
    'For expiry_date, extract the printed expiry/best-before date strictly as YYYY-MM-DD (if only MM/YY is printed, use the last day of that month or the 1st day; if not printed at all, return an empty string "").',
    'If the image is unreadable or not a supplier bill/invoice, return an empty items array and explain why in notes.',
  ].join(' ');

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: systemInstruction,
    generation_config: { thinking_level: 'low' },
    store: false,
    input: [
      {
        type: 'image',
        mime_type: cleanMime as 'image/jpeg' | 'image/png' | 'image/webp',
        data: rawBase64,
      },
      {
        type: 'text',
        text: 'Read this supplier invoice/bill image and extract every product line item into the requested JSON schema. Return prices and quantities as plain numbers without currency symbols.',
      },
    ],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          supplier_name: { type: 'string' },
          invoice_date: { type: 'string', description: 'Invoice date in YYYY-MM-DD if visible, else empty string.' },
          currency_hint: { type: 'string', description: 'Currency symbol or code detected, e.g. INR or ₹.' },
          notes: { type: 'string', description: 'Brief note about missing MRP/expiry fields or unreadable lines.' },
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                product_code: { type: 'string' },
                name: { type: 'string' },
                category: { type: 'string' },
                purchase_price: { type: 'number' },
                selling_price: { type: 'number' },
                quantity: { type: 'number' },
                unit: { type: 'string' },
                expiry_date: { type: 'string', description: 'YYYY-MM-DD if printed, otherwise empty string "".' },
              },
              required: [
                'product_code',
                'name',
                'category',
                'purchase_price',
                'selling_price',
                'quantity',
                'unit',
                'expiry_date',
              ],
            },
          },
        },
        required: ['supplier_name', 'invoice_date', 'currency_hint', 'notes', 'items'],
      },
    },
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('The AI invoice scanner returned an empty response. Please try a clearer photo.');
  }

  let parsed: Partial<ScannedInvoiceResult>;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Unable to parse the scanned invoice response. Please try again with a clearer image.');
  }

  const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
  const items: ScannedInvoiceItem[] = rawItems
    .filter((it) => it && typeof it.name === 'string' && it.name.trim().length > 0)
    .slice(0, 200)
    .map((it, idx) => {
      const code = sanitizeCode(String(it.product_code || '')) || `INV-${String(idx + 1).padStart(2, '0')}`;
      const rawExpiry = String(it.expiry_date || '').trim();
      const expiry = isValidIsoDate(rawExpiry) ? rawExpiry : '';
      const pPrice = Number(it.purchase_price);
      const sPrice = Number(it.selling_price);
      const qty = Number(it.quantity);

      return {
        product_code: code,
        name: String(it.name).trim(),
        category: String(it.category || '').trim() || 'Grains & Staples',
        purchase_price: Number.isFinite(pPrice) && pPrice >= 0 ? round2(pPrice) : 0,
        selling_price: Number.isFinite(sPrice) && sPrice >= 0 ? round2(sPrice) : 0,
        quantity: Number.isFinite(qty) && qty >= 0 ? round2(qty) : 0,
        unit: normalizeUnit(it.unit),
        expiry_date: expiry,
      };
    });

  return {
    supplier_name: String(parsed.supplier_name || '').trim(),
    invoice_date: isValidIsoDate(String(parsed.invoice_date || '').trim())
      ? String(parsed.invoice_date).trim()
      : '',
    currency_hint: String(parsed.currency_hint || '').trim(),
    notes: String(parsed.notes || '').trim(),
    items,
  };
}
