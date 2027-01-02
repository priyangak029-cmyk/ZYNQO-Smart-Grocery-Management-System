import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Plus,
  Trash2,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import type { BulkImportResult, BulkProductRow, Language, Product, StoreSettings } from '../../types';
import { getT } from '../../i18n/translations';
import { api } from '../../lib/api';

interface ProductImportModalProps {
  mode: 'csv' | 'invoice';
  store: StoreSettings;
  categories: string[];
  existingProducts: Product[];
  isOwner: boolean;
  isOnline: boolean;
  language: Language;
  onClose: () => void;
  onImported: () => Promise<void>;
}

const UNITS = ['pcs', 'kg', 'g', 'L', 'ml', 'pack', 'bag'];

const HEADER_ALIASES: Record<string, keyof BulkProductRow> = {
  product_code: 'product_code',
  productcode: 'product_code',
  product_id: 'product_code',
  productid: 'product_code',
  code: 'product_code',
  sku: 'product_code',
  id: 'product_code',
  name: 'name',
  product_name: 'name',
  productname: 'name',
  item: 'name',
  item_name: 'name',
  category: 'category',
  group: 'category',
  dept: 'category',
  purchase_price: 'purchase_price',
  purchaseprice: 'purchase_price',
  cost_price: 'purchase_price',
  costprice: 'purchase_price',
  cost: 'purchase_price',
  buy_price: 'purchase_price',
  rate: 'purchase_price',
  selling_price: 'selling_price',
  sellingprice: 'selling_price',
  sale_price: 'selling_price',
  retail_price: 'selling_price',
  mrp: 'selling_price',
  price: 'selling_price',
  quantity: 'quantity',
  qty: 'quantity',
  stock: 'quantity',
  available_qty: 'quantity',
  available_quantity: 'quantity',
  unit: 'unit',
  uom: 'unit',
  expiry_date: 'expiry_date',
  expirydate: 'expiry_date',
  expiry: 'expiry_date',
  exp_date: 'expiry_date',
  exp: 'expiry_date',
  best_before: 'expiry_date',
  supplier: 'supplier',
  vendor: 'supplier',
  distributor: 'supplier',
  low_stock_limit: 'low_stock_limit',
  lowstocklimit: 'low_stock_limit',
  reorder_level: 'low_stock_limit',
  min_stock: 'low_stock_limit',
};

function parseCsvMatrix(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

function isValidIsoDate(val: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const [y, m, d] = val.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function normalizeDateString(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  if (isValidIsoDate(s)) return s;
  // Support DD/MM/YYYY or DD-MM-YYYY
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const iso = `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
    return isValidIsoDate(iso) ? iso : '';
  }
  return '';
}

function addDaysIso(days: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + days);
  return dt.toISOString().slice(0, 10);
}

function parseNumber(raw: string): number {
  const cleaned = raw.replace(/[₹$,\s]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function csvRowsToProducts(
  csvText: string,
  defaultCategory: string,
  defaultLowStock: number
): { rows: BulkProductRow[]; error?: string } {
  const matrix = parseCsvMatrix(csvText.replace(/^\uFEFF/, ''));
  if (matrix.length < 2) {
    return { rows: [], error: 'Include a header row and at least one product row.' };
  }

  const headerMap = matrix[0].map((h) => {
    const key = h.toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
    return HEADER_ALIASES[key] || HEADER_ALIASES[key.replace(/_/g, '')] || null;
  });

  if (!headerMap.includes('name')) {
    return {
      rows: [],
      error: 'CSV header must include a product name column (e.g., name or product_name).',
    };
  }

  const parsed: BulkProductRow[] = [];
  for (let i = 1; i < matrix.length; i++) {
    const cols = matrix[i];
    const record: BulkProductRow = {
      product_code: '',
      name: '',
      category: defaultCategory,
      purchase_price: 0,
      selling_price: 0,
      quantity: 0,
      unit: 'pcs',
      expiry_date: '',
      supplier: '',
      low_stock_limit: defaultLowStock,
    };

    headerMap.forEach((field, idx) => {
      if (!field) return;
      const val = (cols[idx] ?? '').trim();
      if (!val) return;
      if (field === 'purchase_price' || field === 'selling_price' || field === 'quantity' || field === 'low_stock_limit') {
        record[field] = parseNumber(val);
      } else if (field === 'expiry_date') {
        record.expiry_date = normalizeDateString(val);
      } else if (field === 'product_code') {
        record.product_code = val.toUpperCase();
      } else {
        record[field] = val;
      }
    });

    if (!record.name) continue;
    if (!record.product_code) {
      record.product_code = `CSV-${String(i).padStart(3, '0')}`;
    }
    parsed.push(record);
  }

  if (parsed.length === 0) {
    return { rows: [], error: 'No valid product rows found in the CSV.' };
  }
  return { rows: parsed };
}

async function compressImageToBase64(file: File): Promise<{ base64: string; mimeType: string; previewUrl: string }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });

  // Resize large phone camera photos down to max 1600px JPEG for faster, reliable upload
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Selected file is not a valid image.'));
    el.src = dataUrl;
  });

  const maxEdge = 1600;
  let { width, height } = img;
  if (width > maxEdge || height > maxEdge) {
    const scale = maxEdge / Math.max(width, height);
    width = Math.round(width * scale);
    height = Math.round(height * scale);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      base64: dataUrl.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, ''),
      mimeType: file.type || 'image/jpeg',
      previewUrl: dataUrl,
    };
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const outputMime = 'image/jpeg';
  const compressedUrl = canvas.toDataURL(outputMime, 0.82);
  return {
    base64: compressedUrl.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, ''),
    mimeType: outputMime,
    previewUrl: compressedUrl,
  };
}

export const ProductImportModal: React.FC<ProductImportModalProps> = ({
  mode,
  store,
  categories,
  existingProducts,
  isOwner,
  isOnline,
  language,
  onClose,
  onImported,
}) => {
  const t = getT(language);
  const currency = store.currency_symbol || '₹';
  const defaultLowStock = store.low_stock_threshold || 10;
  const defaultCategory = categories[0] || 'Grains & Staples';

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [csvText, setCsvText] = useState('');
  const [rows, setRows] = useState<BulkProductRow[]>([]);
  const [duplicateMode, setDuplicateMode] = useState<'skip' | 'update'>(mode === 'invoice' ? 'update' : 'skip');
  const [quantityMode, setQuantityMode] = useState<'set' | 'add'>(mode === 'invoice' ? 'add' : 'set');

  // Invoice scanning state
  const [imageBase64, setImageBase64] = useState('');
  const [imageMimeType, setImageMimeType] = useState('image/jpeg');
  const [previewUrl, setPreviewUrl] = useState('');
  const [imageName, setImageName] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [scanNotes, setScanNotes] = useState('');
  const [scanning, setScanning] = useState(false);

  // Batch helper for missing expiry dates
  const [bulkExpiryDate, setBulkExpiryDate] = useState(() => addDaysIso(180));

  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<BulkImportResult | null>(null);

  const existingByCode = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of existingProducts) {
      map.set(p.product_code.trim().toUpperCase(), p);
    }
    return map;
  }, [existingProducts]);

  const rowIssues = useMemo(() => {
    let missingExpiry = 0;
    let missingSelling = 0;
    let invalidIdentity = 0;
    let priceHikes = 0;
    let lowMargin = 0;
    for (const r of rows) {
      if (!r.name.trim() || !r.product_code.trim()) invalidIdentity++;
      if (!isValidIsoDate(r.expiry_date)) missingExpiry++;
      if (Number(r.selling_price) <= 0) missingSelling++;
      if (isOwner) {
        const match = existingByCode.get(r.product_code.trim().toUpperCase());
        if (match && match.purchase_price > 0 && Number(r.purchase_price) > match.purchase_price) {
          priceHikes++;
        }
        if (Number(r.selling_price) > 0 && Number(r.selling_price) <= Number(r.purchase_price)) {
          lowMargin++;
        }
      }
    }
    return { missingExpiry, missingSelling, invalidIdentity, priceHikes, lowMargin };
  }, [rows, existingByCode, isOwner]);

  const applyMarginProtectionPrices = () => {
    setRows((prev) =>
      prev.map((r) => {
        const match = existingByCode.get(r.product_code.trim().toUpperCase());
        if (!match || match.purchase_price <= 0 || Number(r.purchase_price) <= match.purchase_price) return r;
        const oldMargin =
          match.selling_price > match.purchase_price
            ? (match.selling_price - match.purchase_price) / match.selling_price
            : 0.15;
        const nextSell = Math.ceil(Number(r.purchase_price) / Math.max(0.05, 1 - oldMargin));
        return { ...r, selling_price: nextSell };
      })
    );
  };

  const handleDownloadTemplate = () => {
    const sampleExpiry1 = addDaysIso(180);
    const sampleExpiry2 = addDaysIso(120);
    const sampleExpiry3 = addDaysIso(10);
    const csv = [
      'product_code,name,category,purchase_price,selling_price,quantity,unit,expiry_date,supplier,low_stock_limit',
      `RICE-5KG,"Ponni Boiled Rice 5kg","Grains & Staples",265,310,25,bag,${sampleExpiry1},"Kaveri Agro Mills",8`,
      `OIL-1L,"Sunflower Oil 1L","Oils & Spices",128,150,40,L,${sampleExpiry2},"Gold Drop Traders",12`,
      `MILK-500,"Fresh Toned Milk 500ml","Dairy & Eggs",24,28,30,pack,${sampleExpiry3},"Aavin Dairy",10`,
    ].join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'zynqo-products-template.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleCsvFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setResult(null);
    const text = await file.text();
    setCsvText(text);
    const parsed = csvRowsToProducts(text, defaultCategory, defaultLowStock);
    if (parsed.error) {
      setError(parsed.error);
      setRows([]);
    } else {
      setRows(parsed.rows);
    }
    e.target.value = '';
  };

  const handleParseText = () => {
    setError('');
    setResult(null);
    const parsed = csvRowsToProducts(csvText, defaultCategory, defaultLowStock);
    if (parsed.error) {
      setError(parsed.error);
      return;
    }
    setRows(parsed.rows);
  };

  const handleInvoiceFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setResult(null);
    setScanNotes('');
    try {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        setError('Please upload a JPG, PNG, or WebP photo of the supplier invoice.');
        return;
      }
      const compressed = await compressImageToBase64(file);
      setImageBase64(compressed.base64);
      setImageMimeType(compressed.mimeType);
      setPreviewUrl(compressed.previewUrl);
      setImageName(file.name);
      setRows([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process image file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleScanInvoice = async () => {
    if (!isOnline) {
      setError(t.products.offlineImportNote);
      return;
    }
    if (!imageBase64) {
      setError('Upload or capture a supplier bill photo first.');
      return;
    }
    setScanning(true);
    setError('');
    setResult(null);
    setScanNotes('');
    try {
      const data = await api.scanInvoice({ imageBase64, mimeType: imageMimeType });
      setSupplierName(data.supplier_name || '');
      setScanNotes(data.notes || '');
      if (!data.items || data.items.length === 0) {
        setError(data.notes || 'No product line items could be read from this image. Try a sharper, well-lit photo.');
        return;
      }
      setRows(
        data.items.map((it) => ({
          product_code: it.product_code,
          name: it.name,
          category: it.category || defaultCategory,
          purchase_price: it.purchase_price,
          selling_price: it.selling_price,
          quantity: it.quantity,
          unit: UNITS.includes(it.unit) ? it.unit : 'pcs',
          expiry_date: it.expiry_date || '',
          supplier: data.supplier_name || '',
          low_stock_limit: defaultLowStock,
        }))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to scan supplier invoice.');
    } finally {
      setScanning(false);
    }
  };

  const updateRow = <K extends keyof BulkProductRow>(idx: number, field: K, value: BulkProductRow[K]) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [field]: value } : r)));
  };

  const removeRow = (idx: number) => {
    setRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const addEmptyRow = () => {
    setRows((prev) => [
      ...prev,
      {
        product_code: `NEW-${String(prev.length + 1).padStart(2, '0')}`,
        name: '',
        category: defaultCategory,
        purchase_price: 0,
        selling_price: 0,
        quantity: 1,
        unit: 'pcs',
        expiry_date: addDaysIso(180),
        supplier: supplierName,
        low_stock_limit: defaultLowStock,
      },
    ]);
  };

  const fillBlankExpiry = () => {
    if (!isValidIsoDate(bulkExpiryDate)) return;
    setRows((prev) =>
      prev.map((r) => (isValidIsoDate(r.expiry_date) ? r : { ...r, expiry_date: bulkExpiryDate }))
    );
  };

  const handleImport = async () => {
    if (!isOnline) {
      setError(t.products.offlineImportNote);
      return;
    }
    if (rows.length === 0) return;
    if (rowIssues.invalidIdentity > 0) {
      setError('Every row needs both a product name and Product ID (SKU).');
      return;
    }
    if (rowIssues.missingExpiry > 0) {
      setError(t.products.missingExpiryHint);
      return;
    }

    setImporting(true);
    setError('');
    setResult(null);
    try {
      const res = await api.bulkImportProducts({
        products: rows.map((r) => ({
          ...r,
          supplier: r.supplier || supplierName,
        })),
        duplicateMode,
        quantityMode,
        source: mode,
      });
      setResult(res);
      if (res.created > 0 || res.updated > 0) {
        await onImported();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk import failed.');
    } finally {
      setImporting(false);
    }
  };

  const resetAll = () => {
    setRows([]);
    setCsvText('');
    setImageBase64('');
    setPreviewUrl('');
    setImageName('');
    setSupplierName('');
    setScanNotes('');
    setError('');
    setResult(null);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-2xl border border-slate-200 max-w-6xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 text-[#064E3B] flex items-center justify-center shrink-0">
              {mode === 'csv' ? <FileSpreadsheet className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-lg font-bold text-slate-900 truncate">
                {mode === 'csv' ? t.products.importTitle : t.products.scanTitle}
              </h3>
              <p className="text-xs text-slate-500 truncate">
                {mode === 'csv'
                  ? 'Upload or paste a spreadsheet to add or update products in seconds.'
                  : 'Upload a supplier bill photo to extract items, then verify prices & expiry before saving.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
          {!isOnline && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs font-medium text-amber-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {t.products.offlineImportNote}
            </div>
          )}

          {/* Input stage when no rows parsed yet */}
          {rows.length === 0 && mode === 'csv' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[42px] px-4 py-2 bg-[#064E3B] hover:bg-emerald-800 text-white text-sm font-semibold rounded-xl inline-flex items-center gap-2"
                >
                  <Upload className="w-4 h-4" />
                  {t.products.chooseCsv}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={handleCsvFileChange}
                />
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="min-h-[42px] px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-sm font-semibold rounded-xl inline-flex items-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  {t.products.downloadTemplate}
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t.products.pasteCsvLabel}
                </label>
                <textarea
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  rows={7}
                  placeholder="product_code,name,category,purchase_price,selling_price,quantity,unit,expiry_date,supplier"
                  className="w-full p-3 rounded-xl border border-slate-300 text-xs font-mono-tabular focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
                <div className="mt-2.5 flex justify-end">
                  <button
                    type="button"
                    onClick={handleParseText}
                    disabled={!csvText.trim()}
                    className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl disabled:opacity-40"
                  >
                    {t.products.parsePreview}
                  </button>
                </div>
              </div>
            </div>
          )}

          {rows.length === 0 && mode === 'invoice' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full min-h-[180px] rounded-2xl border-2 border-dashed border-slate-300 hover:border-emerald-600 bg-slate-50 hover:bg-emerald-50/40 transition flex flex-col items-center justify-center gap-2 p-6 text-center"
                >
                  <Camera className="w-7 h-7 text-[#064E3B]" />
                  <span className="text-sm font-semibold text-slate-900">{t.products.chooseInvoicePhoto}</span>
                  <span className="text-xs text-slate-500">JPG, PNG, or WebP wholesale bill / delivery challan</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  className="hidden"
                  onChange={handleInvoiceFileChange}
                />
                {imageName && (
                  <p className="text-xs text-slate-600 truncate">
                    Selected: <span className="font-semibold text-slate-900">{imageName}</span>
                  </p>
                )}
              </div>

              <div className="space-y-3">
                {previewUrl ? (
                  <div className="rounded-2xl border border-slate-200 overflow-hidden bg-slate-50">
                    <img src={previewUrl} alt="Supplier invoice preview" className="w-full max-h-[260px] object-contain" />
                  </div>
                ) : (
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 text-xs text-slate-600 space-y-2">
                    <p className="font-semibold text-slate-800">Tips for accurate reading</p>
                    <p>Place the printed bill flat in good light with all item names, quantities, and unit rates visible.</p>
                    <p>After scanning, review and fill any missing selling price (MRP) or expiry date before importing.</p>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleScanInvoice}
                  disabled={!imageBase64 || scanning || !isOnline}
                  className="w-full min-h-[44px] px-4 py-2.5 bg-[#064E3B] hover:bg-emerald-800 text-white text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {scanning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
                  {scanning ? t.products.scanningInvoice : t.products.scanWithAi}
                </button>
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800">
              {error}
            </div>
          )}

          {result && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 space-y-1.5">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                Import finished — {result.created} added, {result.updated} updated, {result.skipped} skipped
              </div>
              {result.errors.length > 0 && (
                <ul className="list-disc pl-5 text-red-800 space-y-0.5 pt-1">
                  {result.errors.slice(0, 8).map((er, i) => (
                    <li key={i}>
                      Row {er.row}{er.product_code ? ` (${er.product_code})` : ''}: {er.message}
                    </li>
                  ))}
                </ul>
              )}
              {isOwner && result.price_alerts && result.price_alerts.length > 0 && (
                <div className="mt-2 pt-2 border-t border-emerald-200 text-amber-950 space-y-1">
                  <p className="font-semibold flex items-center gap-1.5">
                    <TrendingUp className="w-3.5 h-3.5 text-amber-700" />
                    Supplier price hikes detected ({result.price_alerts.length}):
                  </p>
                  <ul className="list-disc pl-5 space-y-0.5">
                    {result.price_alerts.slice(0, 6).map((pa, i) => (
                      <li key={i}>
                        {pa.name} ({pa.product_code}): {currency}{pa.old_purchase_price} → {currency}{pa.new_purchase_price} (+{pa.change_pct}%) · margin now {pa.margin_pct}%
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Review & Edit Stage */}
          {rows.length > 0 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
                <div>
                  <h4 className="font-display text-sm font-bold text-slate-900">
                    {t.products.reviewItems} ({rows.length})
                  </h4>
                  {(supplierName || scanNotes) && (
                    <p className="text-xs text-slate-500 mt-0.5">
                      {supplierName ? `Supplier: ${supplierName}` : ''}
                      {supplierName && scanNotes ? ' • ' : ''}
                      {scanNotes}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <label className="text-slate-600 font-medium">{t.products.duplicateHandling}:</label>
                  <select
                    value={duplicateMode}
                    onChange={(e) => setDuplicateMode(e.target.value as 'skip' | 'update')}
                    className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-slate-800"
                  >
                    <option value="skip">{t.products.skipExisting}</option>
                    <option value="update">{t.products.updateExisting}</option>
                  </select>

                  {duplicateMode === 'update' && (
                    <>
                      <label className="text-slate-600 font-medium ml-1">{t.products.quantityModeLabel}:</label>
                      <select
                        value={quantityMode}
                        onChange={(e) => setQuantityMode(e.target.value as 'set' | 'add')}
                        className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-slate-800"
                      >
                        <option value="set">{t.products.setStock}</option>
                        <option value="add">{t.products.addStock}</option>
                      </select>
                    </>
                  )}
                </div>
              </div>

              {(rowIssues.missingExpiry > 0 || rowIssues.missingSelling > 0 || rowIssues.priceHikes > 0 || rowIssues.lowMargin > 0) && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex flex-col gap-2.5 text-xs text-amber-900">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      {rowIssues.missingExpiry > 0 && (
                        <p className="font-medium">
                          {rowIssues.missingExpiry} row(s) missing expiry date — {t.products.missingExpiryHint}
                        </p>
                      )}
                      {rowIssues.missingSelling > 0 && (
                        <p className="font-medium">
                          {rowIssues.missingSelling} row(s) with {currency}0 selling price — {t.products.missingSellingHint}
                        </p>
                      )}
                      {isOwner && rowIssues.priceHikes > 0 && (
                        <p className="font-semibold flex items-center gap-1.5">
                          <TrendingUp className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                          {rowIssues.priceHikes} item(s) have a higher supplier cost than last purchase.
                        </p>
                      )}
                      {isOwner && rowIssues.lowMargin > 0 && (
                        <p className="font-semibold text-red-800">
                          {rowIssues.lowMargin} item(s) have selling price at or below purchase cost.
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {isOwner && rowIssues.priceHikes > 0 && (
                        <button
                          type="button"
                          onClick={applyMarginProtectionPrices}
                          className="h-8 px-3 rounded-lg bg-white border border-amber-400 hover:bg-amber-100 text-amber-950 font-semibold whitespace-nowrap"
                        >
                          Adjust Sell Prices
                        </button>
                      )}
                      {rowIssues.missingExpiry > 0 && (
                        <>
                          <input
                            type="date"
                            value={bulkExpiryDate}
                            onChange={(e) => setBulkExpiryDate(e.target.value)}
                            className="h-8 px-2 rounded-lg border border-amber-300 bg-white font-mono-tabular text-xs"
                          />
                          <button
                            type="button"
                            onClick={fillBlankExpiry}
                            className="h-8 px-3 rounded-lg bg-amber-900 hover:bg-amber-950 text-white font-semibold whitespace-nowrap"
                          >
                            Fill Blank
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[920px]">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <tr>
                      <th className="px-2.5 py-2.5">SKU / ID</th>
                      <th className="px-2.5 py-2.5">Product Name</th>
                      <th className="px-2.5 py-2.5">Category</th>
                      <th className="px-2.5 py-2.5 w-24">Cost ({currency})</th>
                      <th className="px-2.5 py-2.5 w-24">Sell ({currency})</th>
                      <th className="px-2.5 py-2.5 w-20">Qty</th>
                      <th className="px-2.5 py-2.5 w-20">Unit</th>
                      <th className="px-2.5 py-2.5 w-36">Expiry Date</th>
                      <th className="px-2.5 py-2.5 w-10"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((r, idx) => {
                      const badExpiry = !isValidIsoDate(r.expiry_date);
                      const zeroSell = Number(r.selling_price) <= 0;
                      const badId = !r.product_code.trim();
                      const badName = !r.name.trim();
                      const existingMatch = existingByCode.get(r.product_code.trim().toUpperCase());
                      const costHikePct =
                        isOwner && existingMatch && existingMatch.purchase_price > 0 && Number(r.purchase_price) > existingMatch.purchase_price
                          ? Math.round(((Number(r.purchase_price) - existingMatch.purchase_price) / existingMatch.purchase_price) * 100)
                          : 0;
                      const lossMargin = isOwner && !zeroSell && Number(r.selling_price) <= Number(r.purchase_price);
                      return (
                        <tr key={idx} className="hover:bg-slate-50/70">
                          <td className="p-1.5">
                            <input
                              type="text"
                              value={r.product_code}
                              onChange={(e) => updateRow(idx, 'product_code', e.target.value.toUpperCase())}
                              className={`w-full h-8 px-2 rounded-lg border font-mono-tabular uppercase ${badId ? 'border-red-400 bg-red-50' : 'border-slate-200'}`}
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="text"
                              value={r.name}
                              onChange={(e) => updateRow(idx, 'name', e.target.value)}
                              className={`w-full h-8 px-2 rounded-lg border ${badName ? 'border-red-400 bg-red-50' : 'border-slate-200'}`}
                            />
                          </td>
                          <td className="p-1.5">
                            <select
                              value={categories.includes(r.category) ? r.category : defaultCategory}
                              onChange={(e) => updateRow(idx, 'category', e.target.value)}
                              className="w-full h-8 px-1.5 rounded-lg border border-slate-200 bg-white"
                            >
                              {categories.map((c) => (
                                <option key={c} value={c}>{c}</option>
                              ))}
                            </select>
                          </td>
                          <td className="p-1.5">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={r.purchase_price}
                              onChange={(e) => updateRow(idx, 'purchase_price', Number(e.target.value) || 0)}
                              className={`w-full h-8 px-2 rounded-lg border font-mono-tabular text-right ${costHikePct > 0 ? 'border-amber-500 bg-amber-50' : 'border-slate-200'}`}
                            />
                            {costHikePct > 0 && (
                              <div className="text-[10px] font-semibold text-amber-800 text-right mt-0.5 whitespace-nowrap">
                                +{costHikePct}% vs {currency}{existingMatch!.purchase_price}
                              </div>
                            )}
                          </td>
                          <td className="p-1.5">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={r.selling_price}
                              onChange={(e) => updateRow(idx, 'selling_price', Number(e.target.value) || 0)}
                              className={`w-full h-8 px-2 rounded-lg border font-mono-tabular text-right ${
                                zeroSell || lossMargin ? 'border-red-400 bg-red-50' : 'border-slate-200'
                              }`}
                            />
                            {lossMargin && (
                              <div className="text-[10px] font-semibold text-red-700 text-right mt-0.5 whitespace-nowrap">
                                ≤ cost
                              </div>
                            )}
                          </td>
                          <td className="p-1.5">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={r.quantity}
                              onChange={(e) => updateRow(idx, 'quantity', Number(e.target.value) || 0)}
                              className="w-full h-8 px-2 rounded-lg border border-slate-200 font-mono-tabular text-right"
                            />
                          </td>
                          <td className="p-1.5">
                            <select
                              value={UNITS.includes(r.unit) ? r.unit : 'pcs'}
                              onChange={(e) => updateRow(idx, 'unit', e.target.value)}
                              className="w-full h-8 px-1 rounded-lg border border-slate-200 bg-white"
                            >
                              {UNITS.map((u) => (
                                <option key={u} value={u}>{u}</option>
                              ))}
                            </select>
                          </td>
                          <td className="p-1.5">
                            <input
                              type="date"
                              value={r.expiry_date}
                              onChange={(e) => updateRow(idx, 'expiry_date', e.target.value)}
                              className={`w-full h-8 px-2 rounded-lg border font-mono-tabular ${badExpiry ? 'border-amber-400 bg-amber-50' : 'border-slate-200'}`}
                            />
                          </td>
                          <td className="p-1.5 text-center">
                            <button
                              type="button"
                              onClick={() => removeRow(idx)}
                              className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg"
                              title="Remove row"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={addEmptyRow}
                  className="px-3 py-1.5 text-xs font-semibold text-[#064E3B] hover:bg-emerald-50 rounded-lg inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {t.products.addRow}
                </button>
                <button
                  type="button"
                  onClick={resetAll}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  {t.products.clearRows}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200/70 rounded-xl"
          >
            {result ? 'Done' : t.products.cancel}
          </button>
          {rows.length > 0 && (
            <button
              type="button"
              onClick={handleImport}
              disabled={importing || !isOnline}
              className="min-h-[40px] px-5 py-2 bg-[#064E3B] hover:bg-emerald-800 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-2 disabled:opacity-50"
            >
              {importing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {importing ? t.products.importing : `${t.products.saveImported} (${rows.length})`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
