import React, { useEffect, useState } from 'react';
import { AlertTriangle, CalendarClock, Layers, Loader2, Plus, Trash2, TrendingUp, X } from 'lucide-react';
import type { Language, Product, ProductBatch, StoreSettings, User } from '../../types';
import { getExpiryStatus } from '../../lib/expiryUtils';
import { api } from '../../lib/api';

interface ProductBatchesModalProps {
  product: Product;
  store: StoreSettings;
  user: User;
  isOnline: boolean;
  language: Language;
  onClose: () => void;
  onDataChanged: () => Promise<void>;
}

function addDaysIso(days: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + days);
  return dt.toISOString().slice(0, 10);
}

export const ProductBatchesModal: React.FC<ProductBatchesModalProps> = ({
  product,
  store,
  user,
  isOnline,
  language,
  onClose,
  onDataChanged,
}) => {
  const currency = store.currency_symbol || '₹';
  const isOwner = user.role === 'owner';
  const isTa = language === 'ta';
  const reminderWindow = store.expiry_reminder_days || 15;

  const [batches, setBatches] = useState<ProductBatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Add batch form
  const [batchCode, setBatchCode] = useState('');
  const [qty, setQty] = useState('10');
  const [expiryDate, setExpiryDate] = useState(() => addDaysIso(60));
  const [purchasePrice, setPurchasePrice] = useState(String(product.purchase_price));
  const [supplier, setSupplier] = useState(product.supplier || '');
  const [adjustSellPrice, setAdjustSellPrice] = useState(false);
  const [newSellPrice, setNewSellPrice] = useState(String(product.selling_price));

  const loadBatches = async () => {
    if (!isOnline) {
      setLoading(false);
      setError(isTa ? 'பேட்ச் விவரங்களை பார்க்க இணைய இணைப்பு தேவை.' : 'Connect to the internet to manage multiple expiry batches.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await api.getProductBatches(product.id);
      setBatches(res.batches);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load batches.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBatches();
  }, [product.id]);

  // Live price-hike & suggested retail price calculation (Owner only)
  const incomingCost = Number(purchasePrice);
  const prevCost = Number(product.purchase_price) || 0;
  const costHikePct =
    isOwner && prevCost > 0 && Number.isFinite(incomingCost) && incomingCost > prevCost
      ? Math.round(((incomingCost - prevCost) / prevCost) * 1000) / 10
      : 0;
  const prevMarginRatio =
    product.selling_price > 0 && prevCost > 0 ? Math.max(0, (product.selling_price - prevCost) / product.selling_price) : 0.15;
  const suggestedSell =
    costHikePct > 0 && prevMarginRatio < 0.95
      ? Math.ceil(incomingCost / (1 - prevMarginRatio))
      : product.selling_price;

  useEffect(() => {
    if (costHikePct > 0) {
      setNewSellPrice(String(suggestedSell));
    }
  }, [costHikePct, suggestedSell]);

  const handleAddBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) return;
    setSaving(true);
    setError('');
    setFeedback('');
    try {
      const res = await api.addProductBatch(product.id, {
        batch_code: batchCode.trim() || undefined,
        quantity: Number(qty),
        expiry_date: expiryDate,
        purchase_price: isOwner ? Number(purchasePrice) : undefined,
        supplier: supplier.trim(),
        update_selling_price: isOwner && costHikePct > 0 && adjustSellPrice ? Number(newSellPrice) : undefined,
      });
      setBatches(res.batches);
      setBatchCode('');
      setQty('10');
      setAdjustSellPrice(false);
      setFeedback(
        res.price_alert
          ? `Batch added. Cost increased +${res.price_alert.change_pct}% (${currency}${res.price_alert.old_purchase_price} → ${currency}${res.price_alert.new_purchase_price}).`
          : isTa
            ? 'புதிய பேட்ச் சேர்க்கப்பட்டது.'
            : 'New batch added.'
      );
      await onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add batch.');
    } finally {
      setSaving(false);
    }
  };

  const handleWriteOff = async (batch: ProductBatch) => {
    if (!isOnline) return;
    setSaving(true);
    setError('');
    try {
      const res = await api.updateProductBatch(product.id, batch.id, {
        write_off: true,
        note: `Batch ${batch.batch_code} expired write-off`,
      });
      setBatches(res.batches);
      setFeedback(isTa ? 'பேட்ச் காலாவதி நீக்கப்பட்டது.' : `Batch ${batch.batch_code} written off (qty set to 0).`);
      await onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to write off batch.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (batch: ProductBatch) => {
    if (!isOnline) return;
    setSaving(true);
    setError('');
    try {
      const res = await api.deleteProductBatch(product.id, batch.id);
      setBatches(res.batches);
      setFeedback(isTa ? 'பேட்ச் நீக்கப்பட்டது.' : `Batch ${batch.batch_code} deleted.`);
      await onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete batch.');
    } finally {
      setSaving(false);
    }
  };

  const firstActiveBatchId = batches.find((b) => b.quantity > 0)?.id ?? null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 text-[#064E3B] flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-base font-bold text-slate-900 truncate">
                {isTa ? 'பேட்ச் & காலாவதி விவரம்' : 'Expiry Batches (FIFO)'}
              </h3>
              <p className="text-xs text-slate-500 truncate">
                {product.name} · <span className="font-mono-tabular">{product.product_code}</span>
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

        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800">
              {error}
            </div>
          )}
          {feedback && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900">
              {feedback}
            </div>
          )}

          {/* Existing Batches List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="font-display text-xs font-bold uppercase tracking-wide text-slate-500">
                {isTa ? 'தற்போதைய பேட்ச்கள் (பழையது முதலில்)' : 'Active & Past Batches (Oldest First)'}
              </h4>
              <span className="text-xs font-mono-tabular text-slate-600">
                Total: {batches.reduce((s, b) => s + Number(b.quantity), 0)} {product.unit}
              </span>
            </div>

            {loading ? (
              <div className="py-8 flex items-center justify-center text-slate-500 gap-2 text-xs">
                <Loader2 className="w-4 h-4 animate-spin" />
                Loading batches...
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
                {batches.map((b) => {
                  const exp = getExpiryStatus(b.expiry_date, reminderWindow);
                  const isSellFirst = b.id === firstActiveBatchId;
                  return (
                    <div
                      key={b.id}
                      className={`p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                        b.quantity <= 0
                          ? 'bg-slate-50/70 text-slate-400'
                          : exp.status === 'expired'
                            ? 'bg-red-50/50'
                            : exp.status === 'expiring_soon'
                              ? 'bg-amber-50/40'
                              : 'bg-white'
                      }`}
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono-tabular font-bold text-slate-900">{b.batch_code}</span>
                          {isSellFirst && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-[#064E3B] font-semibold text-[10px]">
                              {isTa ? 'முதலில் விற்பனை' : 'Sell First (FIFO)'}
                            </span>
                          )}
                          {exp.status === 'expired' && b.quantity > 0 && (
                            <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                              <AlertTriangle className="w-3 h-3" />
                              Expired
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3 text-slate-500 font-mono-tabular">
                          <span className="inline-flex items-center gap-1">
                            <CalendarClock className="w-3 h-3" />
                            {b.expiry_date}
                          </span>
                          {isOwner && <span>Cost: {currency}{Number(b.purchase_price).toFixed(2)}</span>}
                          {b.supplier && <span className="font-sans">{b.supplier}</span>}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono-tabular font-bold text-sm text-slate-900 mr-1">
                          {b.quantity} {product.unit}
                        </span>
                        {b.quantity > 0 && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleWriteOff(b)}
                            className="px-2.5 py-1 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-800 font-semibold"
                          >
                            {isTa ? 'நீக்கு' : 'Write Off'}
                          </button>
                        )}
                        {batches.length > 1 && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleDelete(b)}
                            className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg"
                            title="Delete batch"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
                {batches.length === 0 && (
                  <div className="p-6 text-center text-xs text-slate-500">No batches recorded yet.</div>
                )}
              </div>
            )}
          </div>

          {/* Add New Incoming Batch */}
          <form onSubmit={handleAddBatch} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3.5">
            <h4 className="font-display text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-[#064E3B]" />
              {isTa ? 'புதிய பேட்ச் சேர்' : 'Receive New Batch'}
            </h4>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  {isTa ? 'பேட்ச் எண்' : 'Batch Label'}
                </label>
                <input
                  type="text"
                  value={batchCode}
                  onChange={(e) => setBatchCode(e.target.value)}
                  placeholder={`BATCH-${batches.length + 1}`}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-mono-tabular uppercase"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  {isTa ? `அளவு (${product.unit})` : `Qty (${product.unit})`}
                </label>
                <input
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  {isTa ? 'காலாவதி தேதி' : 'Expiry Date'}
                </label>
                <input
                  type="date"
                  required
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-mono-tabular"
                />
              </div>
              {isOwner ? (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    {isTa ? 'கொள்முதல் விலை' : `Unit Cost (${currency})`}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={purchasePrice}
                    onChange={(e) => setPurchasePrice(e.target.value)}
                    className={`w-full h-9 px-2.5 rounded-lg border bg-white text-xs font-mono-tabular ${
                      costHikePct > 0 ? 'border-amber-500 bg-amber-50' : 'border-slate-300'
                    }`}
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Supplier</label>
                  <input
                    type="text"
                    value={supplier}
                    onChange={(e) => setSupplier(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                </div>
              )}
            </div>

            {costHikePct > 0 && isOwner && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 space-y-2">
                <div className="flex items-center gap-2 font-semibold">
                  <TrendingUp className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    Price hike detected: +{costHikePct}% ({currency}{prevCost.toFixed(2)} → {currency}{incomingCost.toFixed(2)})
                  </span>
                </div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={adjustSellPrice}
                    onChange={(e) => setAdjustSellPrice(e.target.checked)}
                    className="rounded border-amber-400 text-[#064E3B]"
                  />
                  <span>Update selling price to protect margin:</span>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={newSellPrice}
                    onChange={(e) => {
                      setNewSellPrice(e.target.value);
                      setAdjustSellPrice(true);
                    }}
                    className="w-20 h-7 px-2 rounded-lg border border-amber-400 bg-white font-mono-tabular font-semibold"
                  />
                </label>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving || !isOnline}
                className="min-h-[38px] px-4 py-2 bg-[#064E3B] hover:bg-emerald-800 text-white text-xs font-semibold rounded-xl disabled:opacity-50"
              >
                {saving ? '...' : isTa ? 'பேட்ச் சேர்' : 'Add Batch'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
