import React, { useMemo, useState } from 'react';
import { AlertTriangle, CalendarClock, CheckCircle2, Clock, Layers, X } from 'lucide-react';
import type { ExpiryLog, Language, Product, StoreSettings, User } from '../../types';
import { getT } from '../../i18n/translations';
import { getExpiryStatus } from '../../lib/expiryUtils';
import { api } from '../../lib/api';
import { enqueuePendingOp, updateOfflineProductRecord } from '../../lib/offlineDb';
import { ProductBatchesModal } from './ProductBatchesModal';

interface ExpiryViewProps {
  user: User;
  store: StoreSettings;
  products: Product[];
  expiryLogs: ExpiryLog[];
  isOnline: boolean;
  language: Language;
  onDataChanged: () => Promise<void>;
  onUpdateReminderDays?: (days: number) => Promise<void>;
}

export const ExpiryView: React.FC<ExpiryViewProps> = ({
  user,
  store,
  products,
  expiryLogs,
  isOnline,
  language,
  onDataChanged,
  onUpdateReminderDays,
}) => {
  const t = getT(language);
  const [filter, setFilter] = useState<'all' | 'expired' | 'upcoming' | 'fresh'>('all');
  const [reminderWindow, setReminderWindow] = useState<number>(store.expiry_reminder_days || 15);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [batchesProduct, setBatchesProduct] = useState<Product | null>(null);
  const [newExpiry, setNewExpiry] = useState('');
  const [newQty, setNewQty] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');

  const enriched = useMemo(() => {
    return products
      .map((p) => {
        const exp = getExpiryStatus(p.expiry_date, reminderWindow);
        return { product: p, ...exp };
      })
      .sort((a, b) => a.daysLeft - b.daysLeft);
  }, [products, reminderWindow]);

  const counts = useMemo(() => {
    return {
      expired: enriched.filter((e) => e.status === 'expired').length,
      upcoming: enriched.filter((e) => e.status === 'expiring_soon').length,
      fresh: enriched.filter((e) => e.status === 'fresh').length,
    };
  }, [enriched]);

  const filtered = useMemo(() => {
    if (filter === 'expired') return enriched.filter((e) => e.status === 'expired');
    if (filter === 'upcoming') return enriched.filter((e) => e.status === 'expiring_soon');
    if (filter === 'fresh') return enriched.filter((e) => e.status === 'fresh');
    return enriched;
  }, [enriched, filter]);

  const handleReminderChange = async (days: number) => {
    setReminderWindow(days);
    if (user.role === 'owner' && isOnline && onUpdateReminderDays) {
      await onUpdateReminderDays(days);
    }
  };

  const handleSaveExpiry = async (writeOff: boolean) => {
    if (!editingProduct) return;
    setSaving(true);
    setFeedback('');
    const targetDate = newExpiry || editingProduct.expiry_date;
    const targetQty = writeOff ? 0 : Number(newQty);

    try {
      if (isOnline) {
        await api.updateExpiry(editingProduct.id, {
          expiry_date: targetDate,
          write_off_expired: writeOff,
          new_quantity: !writeOff && Number.isFinite(targetQty) ? targetQty : undefined,
          note: note || (writeOff ? 'Expired stock written off' : 'Updated batch expiry date'),
        });
        setFeedback('Expiry record updated.');
      } else {
        throw new Error('OFFLINE');
      }
      setEditingProduct(null);
      await onDataChanged();
    } catch (err) {
      const offline = !isOnline || (err instanceof Error && (err.message === 'OFFLINE' || err.message.includes('Failed to fetch')));
      if (offline) {
        await updateOfflineProductRecord({
          ...editingProduct,
          expiry_date: targetDate,
          quantity: writeOff ? 0 : Number.isFinite(targetQty) ? targetQty : editingProduct.quantity,
        });
        await enqueuePendingOp({
          opId: crypto.randomUUID(),
          type: 'UPDATE_EXPIRY',
          storeId: store.id,
          createdAt: new Date().toISOString(),
          payload: {
            product_id: editingProduct.id,
            expiry_date: targetDate,
            write_off_expired: writeOff,
            note,
          },
        });
        setFeedback(t.status.offlineModeNote);
        setEditingProduct(null);
        await onDataChanged();
      } else {
        setFeedback(err instanceof Error ? err.message : 'Unable to update expiry date.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">{t.expiry.title}</h1>
          <p className="text-sm text-slate-500 mt-0.5">{t.expiry.subtitle}</p>
        </div>

        {/* Configurable Expiry Reminder Lead Window */}
        <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3.5 py-2 self-start">
          <CalendarClock className="w-4 h-4 text-emerald-700 shrink-0" />
          <span className="text-xs font-medium text-slate-600">{t.expiry.reminderWindow}:</span>
          <select
            value={reminderWindow}
            onChange={(e) => handleReminderChange(Number(e.target.value))}
            className="text-xs font-bold text-emerald-900 bg-transparent focus:outline-none"
          >
            {[7, 15, 30, 45, 60].map((d) => (
              <option key={d} value={d}>
                {d} {t.expiry.days}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'all', label: `${t.expiry.filterAll} (${enriched.length})` },
            { id: 'expired', label: `${t.expiry.filterExpired} (${counts.expired})` },
            { id: 'upcoming', label: `${t.expiry.filterUpcoming} (${counts.upcoming})` },
            { id: 'fresh', label: `${t.expiry.filterFresh} (${counts.fresh})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-colors ${
              filter === tab.id
                ? 'bg-[#064E3B] text-white border-[#064E3B]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-emerald-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900">
          {feedback}
        </div>
      )}

      {/* Expiry Product List */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">{t.products.productName}</th>
                <th className="px-4 py-3 text-right">{t.products.quantity}</th>
                <th className="px-4 py-3">{t.products.expiryDate}</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map(({ product: p, status, daysLeft }) => (
                <tr
                  key={p.id}
                  className={
                    status === 'expired'
                      ? 'bg-red-50/50 hover:bg-red-50'
                      : status === 'expiring_soon'
                        ? 'bg-amber-50/40 hover:bg-amber-50/70'
                        : 'hover:bg-slate-50'
                  }
                >
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{p.name}</div>
                    <div className="font-mono-tabular text-xs text-slate-500">
                      {p.product_code} · {p.category}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-slate-900">
                    {p.quantity} {p.unit}
                  </td>
                  <td className="px-4 py-3 font-mono-tabular text-xs font-semibold text-slate-800">
                    <div>{p.expiry_date}</div>
                    {(p.batch_count ?? 0) > 1 && (
                      <div className="font-sans text-[11px] font-semibold text-[#064E3B] mt-0.5">
                        {p.batch_count} active batches
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {status === 'expired' ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-red-700">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        {t.expiry.expiredStatus} ({Math.abs(daysLeft)} {t.expiry.daysAgo})
                      </span>
                    ) : status === 'expiring_soon' ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-800">
                        <Clock className="w-3.5 h-3.5" />
                        {daysLeft === 0 ? t.expiry.today : `${daysLeft} ${t.expiry.daysLeft}`}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {t.expiry.freshStatus} ({daysLeft}d)
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setBatchesProduct(p)}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:border-emerald-700 text-xs font-semibold text-slate-700 inline-flex items-center gap-1"
                        title="Manage expiry batches (FIFO)"
                      >
                        <Layers className="w-3.5 h-3.5 text-[#064E3B]" />
                        Batches
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingProduct(p);
                          setNewExpiry(p.expiry_date);
                          setNewQty(String(p.quantity));
                          setNote('');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:border-emerald-700 text-xs font-semibold text-slate-800"
                      >
                        {t.expiry.updateExpiry}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                    {t.expiry.noItems}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Expiry Audit Log */}
      {expiryLogs.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <h2 className="font-display text-base font-bold text-slate-900 mb-3">{t.expiry.recentLogs}</h2>
          <div className="divide-y divide-slate-100 text-xs">
            {expiryLogs.slice(0, 6).map((log) => (
              <div key={log.id} className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-slate-900">
                    {log.product_name} ({log.product_code})
                  </p>
                  <p className="text-slate-500">
                    {log.action} · {log.user_name} · {log.note}
                  </p>
                </div>
                <span className="font-mono-tabular text-slate-700 shrink-0">
                  {log.previous_expiry} → {log.new_expiry}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Update Expiry Modal */}
      {editingProduct && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">{t.expiry.updateExpiry}</h3>
                <p className="text-xs text-slate-500">{editingProduct.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t.expiry.newExpiryDate}</label>
                <input
                  type="date"
                  value={newExpiry}
                  onChange={(e) => setNewExpiry(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.expiry.updatedQuantity} ({editingProduct.unit})
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={newQty}
                  onChange={(e) => setNewQty(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t.inventory.note}</label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="New shelf batch received"
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveExpiry(true)}
                  className="px-3.5 py-2 bg-red-50 hover:bg-red-100 text-red-800 border border-red-200 text-xs font-semibold rounded-xl"
                >
                  {t.expiry.writeOff} (Set 0)
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingProduct(null)}
                    className="px-3 py-2 text-xs font-semibold text-slate-600"
                  >
                    {t.products.cancel}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSaveExpiry(false)}
                    className="px-4 py-2 bg-[#064E3B] hover:bg-emerald-800 text-white text-xs font-semibold rounded-xl"
                  >
                    {saving ? '...' : t.expiry.saveExpiry}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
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
