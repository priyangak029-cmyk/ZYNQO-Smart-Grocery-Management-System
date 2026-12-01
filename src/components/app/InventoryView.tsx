import React, { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Minus, Plus, Search, X } from 'lucide-react';
import type { InventoryLog, Language, Product, StoreSettings } from '../../types';
import { getT } from '../../i18n/translations';
import { api } from '../../lib/api';
import { enqueuePendingOp, updateOfflineProductRecord } from '../../lib/offlineDb';

interface InventoryViewProps {
  store: StoreSettings;
  products: Product[];
  logs: InventoryLog[];
  isOnline: boolean;
  language: Language;
  onDataChanged: () => Promise<void>;
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  store,
  products,
  logs,
  isOnline,
  language,
  onDataChanged,
}) => {
  const t = getT(language);
  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out'>('all');
  const [selected, setSelected] = useState<Product | null>(null);
  const [deltaStr, setDeltaStr] = useState('10');
  const [reason, setReason] = useState('restock');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');

  const thresholdFor = (p: Product) => p.low_stock_limit || store.low_stock_threshold || 10;

  const stats = useMemo(() => {
    const totalUnits = products.reduce((s, p) => s + Number(p.quantity || 0), 0);
    const lowStock = products.filter((p) => p.quantity > 0 && p.quantity <= thresholdFor(p)).length;
    const outOfStock = products.filter((p) => p.quantity <= 0).length;
    return { totalUnits, lowStock, outOfStock };
  }, [products, store.low_stock_threshold]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const matchesQ = !q || p.name.toLowerCase().includes(q) || p.product_code.toLowerCase().includes(q);
      if (!matchesQ) return false;
      if (stockFilter === 'low') return p.quantity > 0 && p.quantity <= thresholdFor(p);
      if (stockFilter === 'out') return p.quantity <= 0;
      return true;
    });
  }, [products, search, stockFilter]);

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    const delta = Number(deltaStr);
    if (!Number.isFinite(delta) || delta === 0) return;
    setSaving(true);
    setFeedback('');
    try {
      if (isOnline) {
        await api.adjustStock(selected.id, { delta, reason, note });
        setFeedback('Stock updated.');
      } else {
        throw new Error('OFFLINE');
      }
      setSelected(null);
      await onDataChanged();
    } catch (err) {
      const offline = !isOnline || (err instanceof Error && (err.message === 'OFFLINE' || err.message.includes('Failed to fetch')));
      if (offline) {
        const nextQty = Math.max(0, Number((selected.quantity + delta).toFixed(3)));
        await updateOfflineProductRecord({ ...selected, quantity: nextQty });
        await enqueuePendingOp({
          opId: crypto.randomUUID(),
          type: 'ADJUST_STOCK',
          storeId: store.id,
          createdAt: new Date().toISOString(),
          payload: { product_id: selected.id, delta, reason, note },
        });
        setFeedback(t.status.offlineModeNote);
        setSelected(null);
        await onDataChanged();
      } else {
        setFeedback(err instanceof Error ? err.message : 'Failed to adjust stock.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">{t.inventory.title}</h1>
        <p className="text-sm text-slate-500 mt-0.5">{t.inventory.subtitle}</p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs font-medium text-slate-500">{t.inventory.totalSkus}</p>
          <p className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">{products.length}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs font-medium text-slate-500">{t.inventory.totalUnits}</p>
          <p className="mt-1 font-display text-2xl font-bold text-emerald-900 tabular-nums">
            {stats.totalUnits.toLocaleString('en-IN', { maximumFractionDigits: 1 })}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs font-medium text-slate-500">{t.inventory.lowStockCount}</p>
          <p className="mt-1 font-display text-2xl font-bold text-amber-700 tabular-nums">{stats.lowStock}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs font-medium text-slate-500">{t.inventory.outOfStockCount}</p>
          <p className="mt-1 font-display text-2xl font-bold text-red-700 tabular-nums">{stats.outOfStock}</p>
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900">
          {feedback}
        </div>
      )}

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row gap-3 justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.products.searchPlaceholder}
            className="w-full h-11 pl-10 pr-4 bg-white rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>
        <div className="inline-flex p-1 bg-slate-200/70 rounded-xl self-start">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'low', label: t.inventory.lowStockLabel },
              { id: 'out', label: t.inventory.outLabel },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStockFilter(f.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                stockFilter === f.id ? 'bg-white text-emerald-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Inventory Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">{t.products.productName}</th>
                <th className="px-4 py-3">{t.products.productId}</th>
                <th className="px-4 py-3 text-right">{t.products.quantity}</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">{t.inventory.adjustStock}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((p) => {
                const isOut = p.quantity <= 0;
                const isLow = !isOut && p.quantity <= thresholdFor(p);
                return (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      <div>{p.name}</div>
                      <div className="text-xs font-normal text-slate-500">{p.category}</div>
                    </td>
                    <td className="px-4 py-3 font-mono-tabular text-xs text-slate-600">{p.product_code}</td>
                    <td className="px-4 py-3 text-right font-mono-tabular font-bold text-slate-900">
                      {p.quantity} {p.unit}
                    </td>
                    <td className="px-4 py-3">
                      {isOut ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
                          <AlertCircle className="w-3.5 h-3.5" />
                          {t.inventory.outLabel}
                        </span>
                      ) : isLow ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                          <AlertCircle className="w-3.5 h-3.5" />
                          {t.inventory.lowStockLabel}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {t.inventory.healthyLabel}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSelected(p);
                          setDeltaStr('10');
                          setReason('restock');
                          setNote('');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold"
                      >
                        {t.inventory.restockBtn}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Stock Movements */}
      {logs.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <h2 className="font-display text-base font-bold text-slate-900 mb-3">{t.inventory.recentMovements}</h2>
          <div className="divide-y divide-slate-100 text-xs">
            {logs.slice(0, 8).map((l) => (
              <div key={l.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 truncate">
                    {l.product_name} ({l.product_code})
                  </p>
                  <p className="text-slate-500">
                    {l.reason} · {l.user_name} · {l.created_at.slice(0, 16)}
                  </p>
                </div>
                <span
                  className={`font-mono-tabular font-bold shrink-0 ${
                    l.change_qty >= 0 ? 'text-emerald-700' : 'text-slate-700'
                  }`}
                >
                  {l.change_qty >= 0 ? `+${l.change_qty}` : l.change_qty} ({l.previous_qty} → {l.new_qty})
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Stock Adjustment Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">{t.inventory.adjustStock}</h3>
                <p className="text-xs text-slate-500">{selected.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAdjust} className="p-5 space-y-4">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex justify-between text-xs">
                <span className="text-slate-600">Current Stock</span>
                <span className="font-mono-tabular font-bold text-slate-900">
                  {selected.quantity} {selected.unit}
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Change Quantity (+ to add, - to deduct)
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDeltaStr(String((Number(deltaStr) || 0) - 5))}
                    className="w-10 h-10 rounded-xl border border-slate-300 flex items-center justify-center hover:bg-slate-100"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={deltaStr}
                    onChange={(e) => setDeltaStr(e.target.value)}
                    className="flex-1 h-10 px-3 rounded-xl border border-slate-300 text-center font-mono-tabular text-sm font-bold"
                  />
                  <button
                    type="button"
                    onClick={() => setDeltaStr(String((Number(deltaStr) || 0) + 5))}
                    className="w-10 h-10 rounded-xl border border-slate-300 flex items-center justify-center hover:bg-slate-100"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t.inventory.reason}</label>
                <select
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option value="restock">Supplier Restock</option>
                  <option value="adjustment">Physical Audit Adjustment</option>
                  <option value="damaged">Damaged / Spoiled Write-off</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t.inventory.note}</label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Invoice # or shelf audit note"
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600"
                >
                  {t.products.cancel}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 bg-[#064E3B] hover:bg-emerald-800 text-white text-xs font-semibold rounded-xl"
                >
                  {saving ? '...' : t.inventory.applyUpdate}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
