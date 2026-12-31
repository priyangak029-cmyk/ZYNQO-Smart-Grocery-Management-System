import fs from 'node:fs';
import path from 'node:path';

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB safety cap
const MAX_RECORDS = 50000;

/**
 * Resolve and validate a user-supplied file path safely.
 * Blocks null bytes, oversized files, and directories.
 */
export function resolveSafeInputPath(inputPath) {
  if (!inputPath || typeof inputPath !== 'string') {
    throw new Error('File path must be a non-empty string.');
  }
  if (inputPath.includes('\0')) {
    throw new Error('Invalid null byte in file path.');
  }
  const resolved = path.resolve(process.cwd(), inputPath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Input file not found: ${inputPath}`);
  }
  const stat = fs.statSync(resolved);
  if (!stat.isFile()) {
    throw new Error(`Path is not a regular file: ${inputPath}`);
  }
  if (stat.size > MAX_FILE_BYTES) {
    throw new Error(`File exceeds maximum allowed size of 10 MB: ${inputPath}`);
  }
  return resolved;
}

/**
 * Parse a safe CLI flag map (--flag value or --flag=value).
 */
export function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const eqIndex = token.indexOf('=');
    if (eqIndex !== -1) {
      const key = token.slice(2, eqIndex);
      args[key] = token.slice(eqIndex + 1);
    } else {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        args[key] = next;
        i += 1;
      } else {
        args[key] = 'true';
      }
    }
  }
  return args;
}

/**
 * Minimal RFC-4180 compatible CSV parser (zero dependencies).
 */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  const cleanText = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < cleanText.length; i += 1) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }

  const nonEmpty = rows.filter((r) => r.some((cell) => cell !== ''));
  if (nonEmpty.length === 0) return [];

  const headers = nonEmpty[0].map((h) => h.trim().toLowerCase());
  const records = [];
  for (let i = 1; i < nonEmpty.length; i += 1) {
    if (records.length >= MAX_RECORDS) {
      throw new Error(`CSV exceeds maximum record limit (${MAX_RECORDS}).`);
    }
    const obj = {};
    for (let j = 0; j < headers.length; j += 1) {
      const key = headers[j];
      if (!key) continue;
      obj[key] = nonEmpty[i][j] ?? '';
    }
    records.push(obj);
  }
  return records;
}

/**
 * Remove known PII fields (e.g., customer_phone) from bill records.
 */
function scrubBillPii(bill) {
  let redactedCount = 0;
  const cleaned = { ...bill };
  for (const field of ['customer_phone', 'phone', 'email', 'customer_email', 'address', 'customer_address']) {
    if (cleaned[field] !== undefined && String(cleaned[field]).trim() !== '') {
      redactedCount += 1;
      delete cleaned[field];
    }
  }
  return { bill: cleaned, redactedCount };
}

/**
 * Load products from JSON (array or { products: [...] }) or CSV.
 */
export function loadProducts(filePath) {
  const resolved = resolveSafeInputPath(filePath);
  const raw = fs.readFileSync(resolved, 'utf8');
  const ext = path.extname(resolved).toLowerCase();

  let list;
  if (ext === '.csv') {
    list = parseCsv(raw);
  } else {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      list = parsed;
    } else if (parsed && Array.isArray(parsed.products)) {
      list = parsed.products;
    } else {
      throw new Error('Products JSON must be an array or an object with a "products" array.');
    }
  }

  if (list.length > MAX_RECORDS) {
    throw new Error(`Products file exceeds maximum record limit (${MAX_RECORDS}).`);
  }

  return list.map((p) => normalizeProduct(p));
}

function toFiniteNumber(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeProduct(p) {
  return {
    product_code: String(p.product_code ?? p.code ?? p.id ?? '').trim().toUpperCase(),
    name: String(p.name ?? p.product_name ?? '').trim(),
    category: String(p.category ?? 'General').trim() || 'General',
    purchase_price: toFiniteNumber(p.purchase_price ?? p.cost_price, NaN),
    selling_price: toFiniteNumber(p.selling_price ?? p.price, NaN),
    quantity: toFiniteNumber(p.quantity ?? p.stock ?? p.available_quantity, NaN),
    unit: String(p.unit ?? 'pcs').trim() || 'pcs',
    expiry_date: String(p.expiry_date ?? '').trim(),
    supplier: String(p.supplier ?? '').trim(),
    low_stock_limit: toFiniteNumber(p.low_stock_limit ?? p.reorder_level, 10),
  };
}

/**
 * Load bills from JSON (array or { bills: [...] }) or flat CSV bill-item export.
 * Automatically scrubs personal phone/email/address fields.
 */
export function loadBills(filePath) {
  const resolved = resolveSafeInputPath(filePath);
  const raw = fs.readFileSync(resolved, 'utf8');
  const ext = path.extname(resolved).toLowerCase();

  let redactedFields = 0;
  let bills = [];

  if (ext === '.csv') {
    const rows = parseCsv(raw);
    const grouped = new Map();
    for (const r of rows) {
      const { bill: cleanRow, redactedCount } = scrubBillPii(r);
      redactedFields += redactedCount;
      const billNo = String(cleanRow.bill_number ?? cleanRow.bill_id ?? '').trim();
      if (!billNo) continue;
      if (!grouped.has(billNo)) {
        grouped.set(billNo, {
          bill_number: billNo,
          payment_method: String(cleanRow.payment_method ?? 'Cash').trim() || 'Cash',
          discount: toFiniteNumber(cleanRow.discount, 0),
          tax_amount: toFiniteNumber(cleanRow.tax_amount, 0),
          created_at: String(cleanRow.created_at ?? cleanRow.date ?? '').trim(),
          items: [],
        });
      }
      const entry = grouped.get(billNo);
      const qty = toFiniteNumber(cleanRow.quantity, 0);
      const unitPrice = toFiniteNumber(cleanRow.unit_price ?? cleanRow.selling_price, 0);
      const purchasePrice = toFiniteNumber(cleanRow.purchase_price, NaN);
      const lineTotal = cleanRow.line_total !== undefined && cleanRow.line_total !== ''
        ? toFiniteNumber(cleanRow.line_total, qty * unitPrice)
        : Number((qty * unitPrice).toFixed(2));
      entry.items.push({
        product_code: String(cleanRow.product_code ?? '').trim().toUpperCase(),
        product_name: String(cleanRow.product_name ?? '').trim(),
        quantity: qty,
        unit_price: unitPrice,
        purchase_price: Number.isFinite(purchasePrice) ? purchasePrice : undefined,
        line_total: lineTotal,
      });
    }
    bills = Array.from(grouped.values()).map((b) => {
      const subtotal = b.items.reduce((s, it) => s + it.line_total, 0);
      const total = Math.max(0, subtotal - b.discount + b.tax_amount);
      return {
        ...b,
        subtotal: round2(subtotal),
        total_amount: round2(total),
      };
    });
  } else {
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && Array.isArray(parsed.bills)
        ? parsed.bills
        : null;
    if (!list) {
      throw new Error('Bills JSON must be an array or an object with a "bills" array.');
    }
    if (list.length > MAX_RECORDS) {
      throw new Error(`Bills file exceeds maximum record limit (${MAX_RECORDS}).`);
    }
    bills = list.map((b) => {
      const { bill: cleanBill, redactedCount } = scrubBillPii(b);
      redactedFields += redactedCount;
      const items = Array.isArray(cleanBill.items)
        ? cleanBill.items.map((it) => {
            const qty = toFiniteNumber(it.quantity, NaN);
            const unitPrice = toFiniteNumber(it.unit_price ?? it.selling_price, NaN);
            const purchasePrice = toFiniteNumber(it.purchase_price, NaN);
            const lineTotal = it.line_total !== undefined
              ? toFiniteNumber(it.line_total, qty * unitPrice)
              : Number((qty * unitPrice).toFixed(2));
            return {
              product_code: String(it.product_code ?? '').trim().toUpperCase(),
              product_name: String(it.product_name ?? '').trim(),
              quantity: qty,
              unit_price: unitPrice,
              purchase_price: Number.isFinite(purchasePrice) ? purchasePrice : undefined,
              line_total: lineTotal,
            };
          })
        : [];
      const subtotal = cleanBill.subtotal !== undefined
        ? toFiniteNumber(cleanBill.subtotal, 0)
        : items.reduce((s, it) => s + (Number.isFinite(it.line_total) ? it.line_total : 0), 0);
      const discount = toFiniteNumber(cleanBill.discount, 0);
      const taxAmount = toFiniteNumber(cleanBill.tax_amount, 0);
      const totalAmount = cleanBill.total_amount !== undefined
        ? toFiniteNumber(cleanBill.total_amount, Math.max(0, subtotal - discount + taxAmount))
        : Math.max(0, subtotal - discount + taxAmount);

      return {
        bill_number: String(cleanBill.bill_number ?? '').trim(),
        payment_method: String(cleanBill.payment_method ?? 'Cash').trim() || 'Cash',
        subtotal: round2(subtotal),
        discount: round2(discount),
        tax_amount: round2(taxAmount),
        total_amount: round2(totalAmount),
        created_at: String(cleanBill.created_at ?? '').trim(),
        items,
      };
    });
  }

  return { bills, redactedFields };
}

export function round2(val) {
  return Math.round((Number(val) + Number.EPSILON) * 100) / 100;
}

/**
 * Resolve a safe optional output path inside the current working directory.
 */
export function writeSafeOutput(outPath, content) {
  if (!outPath || typeof outPath !== 'string' || outPath.includes('\0')) {
    throw new Error('Invalid output file path.');
  }
  const baseDir = path.resolve(process.cwd());
  const resolved = path.resolve(baseDir, outPath);
  if (resolved !== baseDir && !resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Output path must stay inside the current working directory.');
  }
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, content, 'utf8');
  return resolved;
}
