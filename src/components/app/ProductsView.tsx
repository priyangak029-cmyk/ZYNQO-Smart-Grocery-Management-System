import React, { useMemo, useState } from 'react';
import { Camera, Edit2, FileSpreadsheet, Layers, Plus, ScanBarcode, Search, Trash2, X } from 'lucide-react';
import type { Language, Product, StoreSettings, User } from '../../types';
import { getT } from '../../i18n/translations';
import { api } from '../../lib/api';
import { ProductImportModal } from './ProductImportModal';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { ProductBatchesModal } from './ProductBatchesModal';

interface ProductsViewProps {
  user: User;
  store: StoreSettings;
  products: Product[];
  isOnline: boolean;
  language: Language;
  onDataChanged: () => Promise<void>;
}

const CATEGORIES = ['Fresh Produce', 'Dairy & Eggs', 'Grains & Staples', 'Oils & Spices', 'Beverages', 'Bakery', 'Snacks', 'Personal Care'];

export const ProductsView: React.FC<ProductsViewProps> = ({
  user,
  store,
  products,
  isOnline,
  language,
  onDataChanged,
}) => {
  const t = getT(language);
  const currency = store.currency_symbol || '₹';
  const isOwner = user.role === 'owner';

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [importMode, setImportMode] = useState<'csv' | 'invoice' | null>(null);
  const [scannerTarget, setScannerTarget] = useState<'search' | 'form' | null>(null);
  const [batchesProduct, setBatchesProduct] = useState<Product | null>(null);
  const [editing, setEditing] = useState<Product | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Form fields
  const [productCode, setProductCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [purchasePrice, setPurchasePrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState('pcs');
  const [expiryDate, setExpiryDate] = useState('');
  const [supplier, setSupplier] = useState('');
  const [lowStockLimit, setLowStockLimit] = useState('10');

  const categories = useMemo(() => {
    const set = new Set<string>(CATEGORIES);
    products.forEach((p) => set.add(p.category));
    return Array.from(set);
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const matchesCat = categoryFilter === 'all' || p.category === categoryFilter;
      const matchesQ =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.product_code.toLowerCase().includes(q) ||
        (p.supplier || '').toLowerCase().includes(q);
      return matchesCat && matchesQ;
    });
  }, [products, search, categoryFilter]);

  const openAddModal = () => {
    setEditing(null);
    setError('');
    setProductCode(`ZYN-${1000 + products.length + 1}`);
    setName('');
    setCategory(CATEGORIES[0]);
    setPurchasePrice('');
    setSellingPrice('');
    setQuantity('20');
    setUnit('pcs');
    const nextMonth = new Date();
    nextMonth.setDate(nextMonth.getDate() + 30);
    setExpiryDate(nextMonth.toISOString().slice(0, 10));
    setSupplier('');
    setLowStockLimit(String(store.low_stock_threshold || 10));
    setModalOpen(true);
  };

  const openEditModal = (p: Product) => {
    setEditing(p);
    setError('');
    setProductCode(p.product_code);
    setName(p.name);
    setCategory(p.category);
    setPurchasePrice(String(p.purchase_price));
    setSellingPrice(String(p.selling_price));
    setQuantity(String(p.quantity));
    setUnit(p.unit);
    setExpiryDate(p.expiry_date);
    setSupplier(p.supplier || '');
    setLowStockLimit(String(p.low_stock_limit ?? 10));
    setModalOpen(true);
  };

  const handleBarcodeDetected = (code: string) => {
    const target = scannerTarget;
    setScannerTarget(null);
    if (target === 'form') {
      setProductCode(code);
      return;
    }
    const existing = products.find((p) => p.product_code.trim().toUpperCase() === code);
    if (existing) {
      openEditModal(existing);
    } else {
      openAddModal();
      setProductCode(code);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) {
      setError('Connect to the internet to add or edit catalog items.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = {
        product_code: productCode.trim(),
        name: name.trim(),
        category,
        purchase_price: Number(purchasePrice),
        selling_price: Number(sellingPrice),
        quantity: Number(quantity),
        unit,
        expiry_date: expiryDate,
        supplier: supplier.trim(),
        low_stock_limit: Number(lowStockLimit) || 10,
      };
      if (editing) {
        await api.updateProduct(editing.id, payload);
      } else {
        await api.createProduct(payload);
      }
      setModalOpen(false);
      await onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save product.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (p: Product) => {
    if (!isOnline || !isOwner) return;
    setError('');
    try {
      await api.deleteProduct(p.id);
      await onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete product.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-bold text-slate-900">{t.products.title}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setImportMode('csv')}
            disabled={!isOnline}
            className="min-h-[44px] px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-sm font-semibold rounded-xl inline-flex items-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#064E3B]" />
            {t.products.importCsv}
          </button>
          <button
            type="button"
            onClick={() => setImportMode('invoice')}
            disabled={!isOnline}
            className="min-h-[44px] px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-sm font-semibold rounded-xl inline-flex items-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Camera className="w-4 h-4 text-[#064E3B]" />
            {t.products.scanInvoice}
          </button>
          <button
            type="button"
            onClick={openAddModal}
            disabled={!isOnline}
            className="min-h-[44px] px-4 py-2 bg-[#064E3B] hover:bg-emerald-800 text-white text-sm font-semibold rounded-xl inline-flex items-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            {t.products.addProduct}
          </button>
        </div>
      </div>

      {error && !modalOpen && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800">
          {error}
        </div>
      )}

      {/* Search & Category Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.products.searchPlaceholder}
            className="w-full h-11 pl-10 pr-4 bg-white rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>
        <button
          type="button"
          onClick={() => setScannerTarget('search')}
          disabled={!isOnline}
          className="h-11 px-3.5 bg-white hover:bg-slate-50 rounded-xl border border-slate-300 text-sm font-semibold text-slate-800 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-50"
        >
          <ScanBarcode className="w-4 h-4 text-[#064E3B]" />
          {language === 'ta' ? 'பார்கோடு' : 'Scan Barcode'}
        </button>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="h-11 px-3.5 bg-white rounded-xl border border-slate-300 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-600"
        >
          <option value="all">{t.products.allCategories}</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {/* Product Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">{t.products.productName}</th>
                <th className="px-4 py-3">{t.products.productId}</th>
                <th className="px-4 py-3">{t.products.category}</th>
                <th className="px-4 py-3 text-right">{t.products.purchasePrice}</th>
                <th className="px-4 py-3 text-right">{t.products.sellingPrice}</th>
                <th className="px-4 py-3 text-right">{t.products.quantity}</th>
                <th className="px-4 py-3">{t.products.expiryDate}</th>
                <th className="px-4 py-3">{t.products.supplier}</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-semibold text-slate-900">{p.name}</td>
                  <td className="px-4 py-3 font-mono-tabular text-xs text-slate-600">{p.product_code}</td>
                  <td className="px-4 py-3 text-slate-600">{p.category}</td>
                  <td className="px-4 py-3 text-right font-mono-tabular text-slate-600">
                    {currency}{p.purchase_price.toFixed(2)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-emerald-900">
                    {currency}{p.selling_price.toFixed(2)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-tabular">
                    {p.quantity} {p.unit}
                  </td>
                  <td className="px-4 py-3 font-mono-tabular text-xs text-slate-700">
                    <div>{p.expiry_date}</div>
                    {(p.batch_count ?? 0) > 1 && (
                      <div className="font-sans text-[10px] font-semibold text-[#064E3B]">{p.batch_count} batches</div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">{p.supplier || '—'}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setBatchesProduct(p)}
                      disabled={!isOnline}
                      className="p-2 text-slate-600 hover:text-[#064E3B] hover:bg-emerald-50 rounded-lg disabled:opacity-40"
                      title="Manage expiry batches (FIFO)"
                    >
                      <Layers className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(p)}
                      disabled={!isOnline}
                      className="p-2 text-slate-600 hover:text-emerald-900 hover:bg-emerald-50 rounded-lg disabled:opacity-40"
                      title={t.products.editProduct}
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    {isOwner && (
                      <button
                        type="button"
                        onClick={() => handleDelete(p)}
                        disabled={!isOnline}
                        className="p-2 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-lg disabled:opacity-40"
                        title={t.products.deleteProduct}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                    {t.products.noProducts}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">
                {editing ? t.products.editProduct : t.products.addProduct}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t.products.productName}</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t.products.productId}</label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      required
                      value={productCode}
                      onChange={(e) => setProductCode(e.target.value)}
                      className="flex-1 h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono-tabular uppercase"
                    />
                    <button
                      type="button"
                      onClick={() => setScannerTarget('form')}
                      className="w-10 h-10 rounded-xl border border-slate-300 hover:border-emerald-700 bg-white flex items-center justify-center text-[#064E3B] shrink-0"
                      title="Scan barcode"
                    >
                      <ScanBarcode className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t.products.category}</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {categories.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t.products.expiryDate}</label>
                  <input
                    type="date"
                    required
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono-tabular"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t.products.purchasePrice}</label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={purchasePrice}
                    onChange={(e) => setPurchasePrice(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t.products.sellingPrice}</label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={sellingPrice}
                    onChange={(e) => setSellingPrice(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t.products.quantity}</label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t.products.unit}</label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full h-10 px-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {['pcs', 'kg', 'g', 'L', 'ml', 'pack', 'bag'].map((u) => (
                      <option key={u} value={u}>{u}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t.products.supplier}</label>
                  <input
                    type="text"
                    value={supplier}
                    onChange={(e) => setSupplier(e.target.value)}
                    placeholder="Supplier name"
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t.products.lowStockLimit}</label>
                  <input
                    type="number"
                    min="0"
                    value={lowStockLimit}
                    onChange={(e) => setLowStockLimit(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono-tabular"
                  />
                </div>
              </div>

              {isOwner && Number(purchasePrice) > 0 && Number(sellingPrice) > 0 && Number(sellingPrice) <= Number(purchasePrice) && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 font-medium">
                  Margin alert: selling price ({currency}{Number(sellingPrice).toFixed(2)}) is at or below purchase cost ({currency}{Number(purchasePrice).toFixed(2)}).
                </div>
              )}

              {error && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-xl"
                >
                  {t.products.cancel}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 bg-[#064E3B] hover:bg-emerald-800 text-white text-xs font-semibold rounded-xl"
                >
                  {saving ? '...' : editing ? t.products.updateProduct : t.products.saveProduct}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {importMode && (
        <ProductImportModal
          mode={importMode}
          store={store}
          categories={categories}
          existingProducts={products}
          isOwner={isOwner}
          isOnline={isOnline}
          language={language}
          onClose={() => setImportMode(null)}
          onImported={onDataChanged}
        />
      )}

      {scannerTarget && (
        <BarcodeScannerModal
          language={language}
          title={scannerTarget === 'form' ? 'Scan Product Barcode' : 'Scan to Find or Add Product'}
          onDetected={handleBarcodeDetected}
          onClose={() => setScannerTarget(null)}
        />
      )}

      {batchesProduct && (
        <ProductBatchesModal
          product={batchesProduct}
          store={store}
          user={user}
          isOnline={isOnline}
          language={language}
          onClose={() => setBatchesProduct(null)}
          onDataChanged={onDataChanged}
        />
      )}
    </div>
  );
};
