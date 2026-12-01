import React from 'react';
import { AlertTriangle, Boxes, CalendarClock, CheckCircle2 } from 'lucide-react';
import type { AppScreen, Language, Product, StoreSettings } from '../../types';
import { getT } from '../../i18n/translations';
import { getExpiryStatus } from '../../lib/expiryUtils';

interface AlertsViewProps {
  store: StoreSettings;
  products: Product[];
  language: Language;
  onNavigate: (screen: AppScreen) => void;
}

export const AlertsView: React.FC<AlertsViewProps> = ({ store, products, language, onNavigate }) => {
  const t = getT(language);
  const reminderDays = store.expiry_reminder_days || 15;

  const expired = products.filter((p) => getExpiryStatus(p.expiry_date, reminderDays).status === 'expired');
  const upcoming = products.filter((p) => getExpiryStatus(p.expiry_date, reminderDays).status === 'expiring_soon');
  const lowStock = products.filter((p) => p.quantity <= (p.low_stock_limit || store.low_stock_threshold || 10));

  const hasAny = expired.length > 0 || upcoming.length > 0 || lowStock.length > 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">{t.alerts.title}</h1>
        <p className="text-sm text-slate-500 mt-0.5">{t.alerts.subtitle}</p>
      </div>

      {!hasAny ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
          <CheckCircle2 className="w-10 h-10 text-emerald-700 mx-auto" />
          <p className="mt-3 text-sm font-semibold text-slate-900">{t.alerts.allClear}</p>
        </div>
      ) : (
        <div className="space-y-6">
          {expired.length > 0 && (
            <div className="bg-white rounded-2xl border border-red-200 overflow-hidden">
              <div className="px-5 py-3.5 bg-red-50 border-b border-red-200 flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-red-900 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-700" />
                  {t.alerts.expiredSection} ({expired.length})
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('expiry')}
                  className="text-xs font-semibold text-red-900 hover:underline"
                >
                  {t.alerts.resolveExpiry}
                </button>
              </div>
              <div className="divide-y divide-red-100">
                {expired.map((p) => {
                  const st = getExpiryStatus(p.expiry_date, reminderDays);
                  return (
                    <div key={p.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{p.name}</p>
                        <p className="text-xs text-red-700 font-mono-tabular">
                          {p.product_code} · Expired {p.expiry_date} ({Math.abs(st.daysLeft)} {t.expiry.daysAgo}) · {p.quantity} {p.unit}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate('expiry')}
                        className="px-3 py-1.5 rounded-lg bg-red-100 hover:bg-red-200 text-red-900 text-xs font-semibold shrink-0"
                      >
                        {t.alerts.resolveExpiry}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {upcoming.length > 0 && (
            <div className="bg-white rounded-2xl border border-amber-200 overflow-hidden">
              <div className="px-5 py-3.5 bg-amber-50 border-b border-amber-200 flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-amber-950 flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 text-amber-700" />
                  {t.alerts.upcomingSection} ({upcoming.length})
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('expiry')}
                  className="text-xs font-semibold text-amber-900 hover:underline"
                >
                  {t.alerts.resolveExpiry}
                </button>
              </div>
              <div className="divide-y divide-amber-100">
                {upcoming.map((p) => {
                  const st = getExpiryStatus(p.expiry_date, reminderDays);
                  return (
                    <div key={p.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{p.name}</p>
                        <p className="text-xs text-amber-800 font-mono-tabular">
                          {p.product_code} · {st.daysLeft === 0 ? t.expiry.today : `${st.daysLeft} ${t.expiry.daysLeft}`} ({p.expiry_date}) · {p.quantity} {p.unit}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate('expiry')}
                        className="px-3 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-semibold shrink-0"
                      >
                        {t.alerts.resolveExpiry}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {lowStock.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Boxes className="w-4 h-4 text-emerald-700" />
                  {t.alerts.lowStockSection} ({lowStock.length})
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('inventory')}
                  className="text-xs font-semibold text-emerald-800 hover:underline"
                >
                  {t.alerts.restockNow}
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {lowStock.map((p) => (
                  <div key={p.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{p.name}</p>
                      <p className="text-xs text-slate-600 font-mono-tabular">
                        {p.product_code} · Remaining: {p.quantity} {p.unit} (Alert below {p.low_stock_limit || store.low_stock_threshold})
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('inventory')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold shrink-0"
                    >
                      {t.alerts.restockNow}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
