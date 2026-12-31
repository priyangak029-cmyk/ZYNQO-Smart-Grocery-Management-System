import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Download,
  Lock,
  Plus,
  RefreshCw,
  Search,
  TrendingUp,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  AiForecastInsight,
  AppScreen,
  Bill,
  ForecastUrgency,
  Language,
  Product,
  StoreSettings,
  User,
  VelocityForecastItem,
  VelocityForecastResponse,
} from '../../types';
import { api } from '../../lib/api';
import { getT } from '../../i18n/translations';

interface ForecastViewProps {
  user: User;
  store: StoreSettings;
  products: Product[];
  bills: Bill[];
  isOnline: boolean;
  language: Language;
  onDataChanged: () => Promise<void>;
  onNavigate: (screen: AppScreen) => void;
}

type StatusFilter = 'all' | 'at_risk' | 'critical' | 'slow_mover';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function daysBetween(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000);
}

/**
 * Local offline fallback calculation so velocity math works even without network.
 * (AI narrative insights strictly require the server-side Gemini endpoint.)
 */
function buildOfflineVelocityFallback(
  products: Product[],
  bills: Bill[],
  store: StoreSettings,
  isOwner: boolean,
  lookbackDays: number,
  coverageDays: number,
  safetyDays: number
): VelocityForecastResponse {
  const asOf = new Date().toISOString().slice(0, 10);
  const startDt = new Date(Date.now() - (lookbackDays - 1) * 86400000).toISOString().slice(0, 10);
  const recentBills = bills.filter((b) => String(b.created_at || '').slice(0, 10) >= startDt);
  const earliest = recentBills
    .map((b) => String(b.created_at || '').slice(0, 10))
    .filter((d) => ISO_DATE_RE.test(d))
    .sort()[0];
  const obsDays = earliest ? Math.max(1, Math.min(lookbackDays, daysBetween(earliest, asOf) + 1)) : lookbackDays;

  const soldMap = new Map<number, number>();
  for (const b of recentBills) {
    for (const it of b.items || []) {
      soldMap.set(it.product_id, (soldMap.get(it.product_id) || 0) + Number(it.quantity || 0));
    }
  }

  const defaultLimit = Math.max(1, Number(store.low_stock_threshold) || 10);
  const rank: Record<ForecastUrgency, number> = {
    out_of_stock: 0,
    critical: 1,
    high: 2,
    medium: 3,
    slow_mover: 4,
    healthy: 5,
  };

  const items: VelocityForecastItem[] = products.map((p) => {
    const qty = Math.max(0, Number(p.quantity) || 0);
    const limit = Math.max(1, Number(p.low_stock_limit) || defaultLimit);
    const sold = Number((soldMap.get(p.id) || 0).toFixed(2));
    const velocity = recentBills.length > 0 ? sold / obsDays : 0;
    const runway = velocity > 0 ? (qty > 0 ? Number((qty / velocity).toFixed(2)) : 0) : null;
    const daysExp = ISO_DATE_RE.test(p.expiry_date) ? daysBetween(asOf, p.expiry_date) : null;

    let reorderQty = 0;
    if (velocity > 0) {
      reorderQty = Math.max(0, Math.ceil(velocity * (coverageDays + safetyDays)) - Math.floor(qty));
    } else if (qty <= limit) {
      reorderQty = Math.max(0, Math.ceil(limit * 2 - qty));
    }

    let urgency: ForecastUrgency = 'healthy';
    if (qty <= 0) urgency = 'out_of_stock';
    else if ((runway !== null && runway <= 3) || qty <= Math.ceil(limit * 0.4)) urgency = 'critical';
    else if ((runway !== null && runway <= 7) || qty <= limit) urgency = 'high';
    else if (runway !== null && runway <= coverageDays) urgency = 'medium';
    else if (recentBills.length > 0 && qty >= Math.max(5, limit) && (sold === 0 || (obsDays >= 7 && velocity < 0.2))) {
      urgency = 'slow_mover';
    }

    let expiryRiskWarning: string | null = null;
    if (daysExp !== null && qty > 0) {
      if (daysExp < 0) expiryRiskWarning = `Expired ${Math.abs(daysExp)}d ago`;
      else if (daysExp <= 7) expiryRiskWarning = `Expires in ${daysExp}d — verify before reordering`;
      else if (runway !== null && runway > daysExp && daysExp <= 30) {
        expiryRiskWarning = `Current stock may exceed shelf life (${daysExp}d left)`;
      }
    }

    const entry: VelocityForecastItem = {
      product_id: p.id,
      product_code: p.product_code,
      name: p.name,
      category: p.category,
      supplier: p.supplier || '',
      unit: p.unit,
      current_stock: qty,
      low_stock_limit: limit,
      expiry_date: p.expiry_date,
      days_until_expiry: daysExp,
      units_sold: sold,
      daily_velocity: Number(velocity.toFixed(2)),
      stock_runway_days: runway,
      recommended_reorder_qty: reorderQty,
      urgency,
      expiry_risk_warning: expiryRiskWarning,
      selling_price: Number(p.selling_price) || 0,
    };
    if (isOwner) {
      const cost = Number(p.purchase_price) || 0;
      entry.purchase_price = cost;
      entry.estimated_reorder_cost = Number((reorderQty * cost).toFixed(2));
      entry.capital_tied_up_cost = Number((qty * cost).toFixed(2));
    }
    return entry;
  });

  items.sort((a, b) => rank[a.urgency] - rank[b.urgency] || (a.stock_runway_days ?? 9999) - (b.stock_runway_days ?? 9999));

  const atRisk = items.filter((i) => ['out_of_stock', 'critical', 'high', 'medium'].includes(i.urgency));
  return {
    meta: {
      as_of_date: asOf,
      lookback_days: lookbackDays,
      observation_days: obsDays,
      coverage_days: coverageDays,
      safety_days: safetyDays,
      bills_analyzed: recentBills.length,
      role: isOwner ? 'owner' : 'employee',
      currency_symbol: store.currency_symbol || '₹',
    },
    summary: {
      total_skus: items.length,
      out_of_stock_count: items.filter((i) => i.urgency === 'out_of_stock').length,
      critical_count: items.filter((i) => i.urgency === 'critical').length,
      high_risk_count: items.filter((i) => i.urgency === 'high').length,
      at_risk_total: atRisk.length,
      slow_mover_count: items.filter((i) => i.urgency === 'slow_mover').length,
      total_reorder_units: atRisk.reduce((s, i) => s + i.recommended_reorder_qty, 0),
      ...(isOwner
        ? { estimated_reorder_budget: Number(atRisk.reduce((s, i) => s + (i.estimated_reorder_cost || 0), 0).toFixed(2)) }
        : {}),
    },
    items,
  };
}

export const ForecastView: React.FC<ForecastViewProps> = ({
  user,
  store,
  products,
  bills,
  isOnline,
  language,
  onDataChanged,
  onNavigate,
}) => {
  const t = getT(language);
  const f = t.forecast;
  const isOwner = user.role === 'owner';
  const currency = store.currency_symbol || '₹';

  const [lookbackDays, setLookbackDays] = useState<number>(14);
  const [coverageDays, setCoverageDays] = useState<number>(14);
  const [safetyDays, setSafetyDays] = useState<number>(3);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');

  const [forecast, setForecast] = useState<VelocityForecastResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string>('');

  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string>('');
  const [aiInsights, setAiInsights] = useState<AiForecastInsight | null>(null);

  const [restockItem, setRestockItem] = useState<VelocityForecastItem | null>(null);
  const [restockQty, setRestockQty] = useState<string>('');
  const [restockSaving, setRestockSaving] = useState<boolean>(false);
  const [actionNotice, setActionNotice] = useState<string>('');

  const fetchForecast = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    if (isOnline) {
      try {
        const res = await api.getVelocityForecast({ lookbackDays, coverageDays, safetyDays });
        setForecast(res);
        setLoading(false);
        return;
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : 'Unable to fetch server forecast.');
      }
    }
    setForecast(buildOfflineVelocityFallback(products, bills, store, isOwner, lookbackDays, coverageDays, safetyDays));
    setLoading(false);
  }, [isOnline, lookbackDays, coverageDays, safetyDays, products, bills, store, isOwner]);

  useEffect(() => {
    fetchForecast();
  }, [fetchForecast]);

  const handleGenerateAi = async () => {
    if (!isOnline) {
      setAiError(f.offlineAiNote);
      return;
    }
    setAiLoading(true);
    setAiError('');
    try {
      const res = await api.generateAiForecast({ lookbackDays, coverageDays, safetyDays, language });
      setForecast(res.forecast);
      setAiInsights(res.insights);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate AI forecast insights.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleConfirmRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockItem) return;
    const delta = Number(restockQty);
    if (!Number.isFinite(delta) || delta <= 0) return;

    setRestockSaving(true);
    setActionNotice('');
    try {
      await api.adjustStock(restockItem.product_id, {
        delta,
        reason: 'restock',
        note: `Smart Stock Forecast reorder (+${delta} ${restockItem.unit})`,
      });
      setActionNotice(`Added +${delta} ${restockItem.unit} to ${restockItem.name}.`);
      setRestockItem(null);
      setRestockQty('');
      await onDataChanged();
      await fetchForecast();
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : 'Unable to update stock.');
    } finally {
      setRestockSaving(false);
    }
  };

  const handleExportCsv = () => {
    if (!forecast) return;
    const headers = isOwner
      ? ['SKU', 'Product', 'Category', 'Current Stock', 'Unit', 'Sold', 'Daily Sales', 'Runway Days', 'Reorder Qty', 'Est Cost', 'Status', 'Expiry Date']
      : ['SKU', 'Product', 'Category', 'Current Stock', 'Unit', 'Sold', 'Daily Sales', 'Runway Days', 'Reorder Qty', 'Status', 'Expiry Date'];
    const escape = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const rows = forecast.items.map((it) => {
      const base = [
        it.product_code,
        it.name,
        it.category,
        it.current_stock,
        it.unit,
        it.units_sold,
        it.daily_velocity,
        it.stock_runway_days ?? '',
        it.recommended_reorder_qty,
      ];
      if (isOwner) base.push(it.estimated_reorder_cost ?? 0);
      base.push(it.urgency, it.expiry_date);
      return base.map(escape).join(',');
    });
    const csv = [headers.map(escape).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `zynqo-stock-forecast-${forecast.meta.as_of_date}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const filteredItems = useMemo(() => {
    if (!forecast) return [];
    const q = search.trim().toLowerCase();
    return forecast.items.filter((it) => {
      if (statusFilter === 'at_risk' && !['out_of_stock', 'critical', 'high', 'medium'].includes(it.urgency)) {
        return false;
      }
      if (statusFilter === 'critical' && !['out_of_stock', 'critical'].includes(it.urgency)) {
        return false;
      }
      if (statusFilter === 'slow_mover' && it.urgency !== 'slow_mover') {
        return false;
      }
      if (q) {
        return (
          it.name.toLowerCase().includes(q) ||
          it.product_code.toLowerCase().includes(q) ||
          it.supplier.toLowerCase().includes(q) ||
          it.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [forecast, statusFilter, search]);

  const statusTone = (urgency: ForecastUrgency) => {
    switch (urgency) {
      case 'out_of_stock':
      case 'critical':
        return 'text-red-700 font-semibold';
      case 'high':
        return 'text-amber-700 font-semibold';
      case 'medium':
        return 'text-slate-700 font-medium';
      case 'slow_mover':
        return 'text-slate-500 font-medium';
      default:
        return 'text-emerald-700 font-medium';
    }
  };

  const runwayBarClass = (urgency: ForecastUrgency) => {
    if (urgency === 'out_of_stock' || urgency === 'critical') return 'bg-red-600';
    if (urgency === 'high') return 'bg-amber-500';
    return 'bg-[#064E3B]';
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">{f.title}</h1>
          <p className="text-sm text-slate-500 mt-0.5">{f.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!forecast || forecast.items.length === 0}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
          >
            <Download className="w-4 h-4" />
            {f.exportCsv}
          </button>
          <button
            type="button"
            onClick={handleGenerateAi}
            disabled={aiLoading || !forecast || forecast.items.length === 0}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#064E3B] hover:bg-emerald-800 text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-60 whitespace-nowrap shrink-0 transition-colors"
          >
            {aiLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <TrendingUp className="w-4 h-4" />}
            {aiLoading ? f.generatingAi : f.generateAi}
          </button>
        </div>
      </div>

      {/* Notices */}
      {!isOnline && (
        <div className="px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-xs font-medium text-amber-950 flex items-center gap-2.5">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>{f.offlineAiNote}</span>
        </div>
      )}

      {!isOwner && (
        <div className="px-4 py-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs font-medium text-emerald-950 flex items-center gap-2.5">
          <Lock className="w-4 h-4 text-emerald-800 shrink-0" />
          <span>{f.employeeNotice}</span>
        </div>
      )}

      {forecast && forecast.meta.bills_analyzed === 0 && forecast.items.length > 0 && (
        <div className="px-4 py-3 rounded-xl bg-slate-100 border border-slate-200 text-xs font-medium text-slate-700 flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>{f.noBillsBanner}</span>
        </div>
      )}

      {actionNotice && (
        <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-950 flex items-center justify-between gap-2">
          <span>{actionNotice}</span>
          <button type="button" onClick={() => setActionNotice('')} className="text-emerald-800 hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {loadError && (
        <div className="px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
          {loadError} Showing offline billing velocity estimate.
        </div>
      )}

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <p className="text-xs font-medium text-slate-500">{f.kpiAtRisk}</p>
          <p className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {forecast ? forecast.summary.at_risk_total : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {forecast ? `${forecast.meta.bills_analyzed} bills · ${forecast.meta.observation_days}d window` : ''}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <p className="text-xs font-medium text-slate-500">{f.kpiCritical}</p>
          <p className="mt-2 font-display text-2xl font-bold text-red-700 tabular-nums">
            {forecast ? forecast.summary.out_of_stock_count + forecast.summary.critical_count : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {forecast ? `${forecast.summary.out_of_stock_count} out · ${forecast.summary.critical_count} critical` : ''}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <p className="text-xs font-medium text-slate-500">{f.kpiReorderUnits}</p>
          <p className="mt-2 font-display text-2xl font-bold text-emerald-800 tabular-nums">
            {forecast ? forecast.summary.total_reorder_units.toLocaleString('en-IN') : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {coverageDays}d + {safetyDays}d buffer
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <p className="text-xs font-medium text-slate-500">{isOwner ? f.kpiBudget : f.kpiSlowMovers}</p>
          <p className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {forecast
              ? isOwner
                ? `${currency}${(forecast.summary.estimated_reorder_budget ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
                : forecast.summary.slow_mover_count
              : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {forecast ? (isOwner ? `${forecast.summary.slow_mover_count} slow movers` : `${forecast.summary.total_skus} SKUs tracked`) : ''}
          </p>
        </div>
      </div>

      {/* AI Forecast Error or Brief */}
      {aiError && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-sm text-red-900 flex items-start justify-between gap-3">
          <div>
            <p className="font-semibold">AI forecast could not run</p>
            <p className="text-xs text-red-800 mt-1">{aiError}</p>
          </div>
          <button
            type="button"
            onClick={() => setAiError('')}
            className="text-red-700 hover:text-red-900 p-1"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {aiInsights && (
        <section className="bg-white rounded-2xl border border-emerald-200 p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">{f.aiBriefTitle}</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {f.aiBriefSub} · {new Date(aiInsights.generated_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </p>
            </div>
            <button
              type="button"
              onClick={handleGenerateAi}
              disabled={aiLoading || !isOnline}
              className="text-xs font-semibold text-emerald-800 hover:underline inline-flex items-center gap-1 self-start sm:self-auto"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${aiLoading ? 'animate-spin' : ''}`} />
              {f.refreshBtn}
            </button>
          </div>

          <div className="space-y-1.5">
            <p className="text-base font-semibold text-slate-900">{aiInsights.headline}</p>
            <p className="text-sm text-slate-600 leading-relaxed max-w-4xl">{aiInsights.executive_summary}</p>
          </div>

          {aiInsights.priority_actions.length > 0 && (
            <div className="divide-y divide-slate-100 border-t border-b border-slate-100">
              {aiInsights.priority_actions.map((act, idx) => (
                <div key={`${act.product_code}-${idx}`} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">
                      {act.product_name}{' '}
                      <span className="font-mono-tabular text-xs font-normal text-slate-500">· {act.product_code}</span>
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">{act.rationale}</p>
                  </div>
                  <div className="text-left sm:text-right shrink-0">
                    <p className="text-xs font-semibold text-emerald-800 whitespace-nowrap">
                      {f.actionLabels[act.action_type]}
                      {act.suggested_qty > 0 ? ` · ${act.suggested_qty} units` : ''}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-600">
            <div className="space-y-1">
              <p className="font-semibold text-slate-900">{f.expiryWatchout}</p>
              <p className="leading-relaxed">{aiInsights.expiry_watchout}</p>
            </div>
            <div className="space-y-1">
              <p className="font-semibold text-slate-900">{isOwner ? f.cashflowNote : f.shelfNote}</p>
              <p className="leading-relaxed">{aiInsights.cashflow_or_shelf_note}</p>
            </div>
          </div>
        </section>
      )}

      {/* Forecast Parameters & Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="inline-flex items-center gap-2 text-slate-600 font-medium">
                <span>{f.lookbackLabel}</span>
                <select
                  value={lookbackDays}
                  onChange={(e) => setLookbackDays(Number(e.target.value))}
                  className="h-9 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-900 font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                >
                  <option value={7}>7 {f.daysUnit}</option>
                  <option value={14}>14 {f.daysUnit}</option>
                  <option value={30}>30 {f.daysUnit}</option>
                </select>
              </label>
              <label className="inline-flex items-center gap-2 text-slate-600 font-medium">
                <span>{f.coverageLabel}</span>
                <select
                  value={coverageDays}
                  onChange={(e) => setCoverageDays(Number(e.target.value))}
                  className="h-9 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-900 font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                >
                  <option value={7}>7 {f.daysUnit}</option>
                  <option value={14}>14 {f.daysUnit}</option>
                  <option value={21}>21 {f.daysUnit}</option>
                  <option value={30}>30 {f.daysUnit}</option>
                </select>
              </label>
              <label className="inline-flex items-center gap-2 text-slate-600 font-medium">
                <span>{f.safetyLabel}</span>
                <select
                  value={safetyDays}
                  onChange={(e) => setSafetyDays(Number(e.target.value))}
                  className="h-9 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-900 font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                >
                  <option value={0}>0 {f.daysUnit}</option>
                  <option value={3}>3 {f.daysUnit}</option>
                  <option value={5}>5 {f.daysUnit}</option>
                  <option value={7}>7 {f.daysUnit}</option>
                </select>
              </label>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={f.searchPlaceholder}
                className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-700/20"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl w-fit">
            {(
              [
                ['all', f.filterAll],
                ['at_risk', f.filterAtRisk],
                ['critical', f.filterCritical],
                ['slow_mover', f.filterSlow],
              ] as Array<[StatusFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Loading / Empty / Data Table */}
        {loading ? (
          <div className="p-6 space-y-3">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="h-11 rounded-lg bg-slate-100 animate-pulse" />
            ))}
          </div>
        ) : !forecast || forecast.items.length === 0 ? (
          <div className="p-12 text-center">
            <TrendingUp className="w-9 h-9 text-slate-300 mx-auto" />
            <h3 className="mt-3 text-sm font-bold text-slate-900">{f.emptyTitle}</h3>
            <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">{f.emptyBody}</p>
            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="mt-4 min-h-[40px] px-4 py-2 rounded-xl bg-[#064E3B] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-emerald-800"
            >
              {f.goProducts}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">No items match the active filter.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold text-slate-500 text-left">
                  <th className="py-3 px-4">{f.cols.product}</th>
                  <th className="py-3 px-3 text-right">{f.cols.stock}</th>
                  <th className="py-3 px-3 text-right">{f.cols.velocity}</th>
                  <th className="py-3 px-3">{f.cols.runway}</th>
                  <th className="py-3 px-3 text-right">{f.cols.reorder}</th>
                  {isOwner && <th className="py-3 px-3 text-right">{f.cols.cost}</th>}
                  <th className="py-3 px-3">{f.cols.status}</th>
                  <th className="py-3 px-4 text-right">{f.cols.action}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredItems.map((it) => {
                  const pct =
                    it.stock_runway_days === null
                      ? 100
                      : Math.max(4, Math.min(100, Math.round((it.stock_runway_days / Math.max(1, coverageDays)) * 100)));
                  return (
                    <tr key={it.product_id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 min-w-[200px]">
                        <p className="font-semibold text-slate-900">{it.name}</p>
                        <p className="text-[11px] text-slate-500 font-mono-tabular">
                          {it.product_code} · {it.category}
                          {it.supplier ? ` · ${it.supplier}` : ''}
                        </p>
                        {it.expiry_risk_warning && (
                          <p className="text-[11px] text-amber-700 mt-0.5">{it.expiry_risk_warning}</p>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-tabular whitespace-nowrap text-slate-800">
                        {it.current_stock} {it.unit}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-tabular whitespace-nowrap text-slate-600">
                        {it.daily_velocity > 0 ? `${it.daily_velocity}/d` : '—'}
                      </td>
                      <td className="py-3 px-3 min-w-[130px]">
                        <div className="flex items-center gap-2">
                          <div className="w-16 h-1.5 rounded-full bg-slate-100 overflow-hidden shrink-0">
                            <div className={`h-full ${runwayBarClass(it.urgency)}`} style={{ width: `${pct}%` }} />
                          </div>
                          <span className="font-mono-tabular text-xs text-slate-700 whitespace-nowrap">
                            {it.stock_runway_days === null ? '—' : `${it.stock_runway_days}d`}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono-tabular font-semibold whitespace-nowrap text-slate-900">
                        {it.recommended_reorder_qty > 0 ? `+${it.recommended_reorder_qty} ${it.unit}` : '—'}
                      </td>
                      {isOwner && (
                        <td className="py-3 px-3 text-right font-mono-tabular whitespace-nowrap text-slate-700">
                          {it.recommended_reorder_qty > 0
                            ? `${currency}${(it.estimated_reorder_cost ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
                            : '—'}
                        </td>
                      )}
                      <td className="py-3 px-3 whitespace-nowrap text-xs">
                        <span className={statusTone(it.urgency)}>{f.statusLabels[it.urgency]}</span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {it.recommended_reorder_qty > 0 ? (
                          <button
                            type="button"
                            onClick={() => {
                              setRestockItem(it);
                              setRestockQty(String(it.recommended_reorder_qty));
                            }}
                            disabled={!isOnline}
                            className="min-h-[34px] px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40 transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            {f.restockAction}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Quick Restock Modal */}
      {restockItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmRestock}
            className="bg-white rounded-2xl border border-slate-200 w-full max-w-sm p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">{f.restockAction}</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {restockItem.name} · {restockItem.product_code}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRestockItem(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs text-slate-600 space-y-1">
              <p className="font-mono-tabular">
                Current stock: {restockItem.current_stock} {restockItem.unit} · Suggested: +{restockItem.recommended_reorder_qty}{' '}
                {restockItem.unit}
              </p>
              {isOwner && restockItem.purchase_price !== undefined && (
                <p className="font-mono-tabular">
                  Est. purchase cost: {currency}
                  {(Math.max(0, Number(restockQty) || 0) * restockItem.purchase_price).toLocaleString('en-IN', {
                    maximumFractionDigits: 2,
                  })}
                </p>
              )}
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-700">Quantity to add ({restockItem.unit})</span>
              <input
                type="number"
                min={1}
                step="any"
                required
                value={restockQty}
                onChange={(e) => setRestockQty(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-slate-300 font-mono-tabular text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              />
            </label>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRestockItem(null)}
                className="flex-1 min-h-[42px] rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                {t.products.cancel}
              </button>
              <button
                type="submit"
                disabled={restockSaving}
                className="flex-1 min-h-[42px] rounded-xl bg-[#064E3B] hover:bg-emerald-800 text-white text-sm font-semibold disabled:opacity-60"
              >
                {restockSaving ? 'Saving...' : f.confirmRestock}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
