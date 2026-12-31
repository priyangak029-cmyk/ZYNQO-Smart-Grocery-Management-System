import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  CalendarClock,
  IndianRupee,
  Lock,
  Plus,
  Receipt,
  TrendingUp,
} from 'lucide-react';
import type { AppScreen, Bill, Language, Product, SalesReport, StoreSettings, User } from '../../types';
import { getT } from '../../i18n/translations';
import { getExpiryStatus } from '../../lib/expiryUtils';

interface DashboardViewProps {
  user: User;
  store: StoreSettings;
  products: Product[];
  bills: Bill[];
  report: SalesReport | null;
  language: Language;
  onNavigate: (screen: AppScreen) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  user,
  store,
  products,
  bills,
  report,
  language,
  onNavigate,
}) => {
  const t = getT(language);
  const isOwner = user.role === 'owner';
  const currency = store.currency_symbol || '₹';

  const expiredItems = products.filter(
    (p) => getExpiryStatus(p.expiry_date, store.expiry_reminder_days).status === 'expired'
  );
  const expiringSoonItems = products.filter(
    (p) => getExpiryStatus(p.expiry_date, store.expiry_reminder_days).status === 'expiring_soon'
  );
  const lowStockItems = products.filter((p) => p.quantity <= (p.low_stock_limit || store.low_stock_threshold));

  const totalSalesFallback = bills.reduce((sum, b) => sum + Number(b.total_amount || 0), 0);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-emerald-700">
            {store.name} · {isOwner ? t.roles.owner : t.roles.employee}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-0.5">
            {isOwner ? t.dashboard.welcome : t.dashboard.employeeWelcome}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {(isOwner || user.can_billing === 1) && (
            <button
              type="button"
              onClick={() => onNavigate('billing')}
              className="min-h-[44px] px-4 py-2 bg-[#064E3B] hover:bg-emerald-800 text-white text-sm font-semibold rounded-xl inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <Receipt className="w-4 h-4" />
              {t.dashboard.newBill}
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('expiry')}
            className="min-h-[44px] px-4 py-2 bg-white hover:bg-emerald-50 text-emerald-900 border border-slate-200 text-sm font-semibold rounded-xl inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <CalendarClock className="w-4 h-4 text-emerald-700" />
            {t.dashboard.checkExpiry}
          </button>
        </div>
      </div>

      {/* Role-Specific Metric Grid */}
      {isOwner ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5">
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
              <span>{t.dashboard.totalSales}</span>
              <IndianRupee className="w-4 h-4 text-emerald-700" />
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
              {currency}{(report?.summary.total_revenue ?? totalSalesFallback).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {t.dashboard.todaySales}: {currency}{(report?.summary.today_revenue ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5">
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
              <span>{t.dashboard.totalProfit}</span>
              <TrendingUp className="w-4 h-4 text-emerald-700" />
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-emerald-800 tabular-nums">
              {currency}{(report?.summary.total_profit ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              Margin: {report?.summary.profit_margin_pct ?? 0}%
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5">
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
              <span>{t.dashboard.totalBills}</span>
              <Receipt className="w-4 h-4 text-emerald-700" />
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
              {report?.summary.total_bills ?? bills.length}
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {t.dashboard.inventoryItems}: {products.length}
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5">
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
              <span>{t.dashboard.expiredItems} &amp; {t.dashboard.lowStockItems}</span>
              <AlertTriangle className="w-4 h-4 text-amber-600" />
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
              {expiredItems.length + expiringSoonItems.length + lowStockItems.length}
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {expiredItems.length} expired · {lowStockItems.length} low stock
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
                <span>{t.dashboard.inventoryItems}</span>
                <Boxes className="w-4 h-4 text-emerald-700" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
                {products.length}
              </p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
                <span>{t.dashboard.expiredItems}</span>
                <AlertTriangle className="w-4 h-4 text-red-600" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold text-red-700 tabular-nums">
                {expiredItems.length}
              </p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
                <span>{t.dashboard.expiringSoon}</span>
                <CalendarClock className="w-4 h-4 text-amber-600" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold text-amber-700 tabular-nums">
                {expiringSoonItems.length}
              </p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
                <span>{t.dashboard.lowStockItems}</span>
                <Boxes className="w-4 h-4 text-amber-600" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
                {lowStockItems.length}
              </p>
            </div>
          </div>

          <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl px-4 py-3 flex items-center gap-3 text-xs text-emerald-950">
            <Lock className="w-4 h-4 text-emerald-800 shrink-0" />
            <span>{t.dashboard.employeeNote}</span>
          </div>
        </div>
      )}

      {/* Quick Actions Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {(isOwner || user.can_billing === 1) && (
          <button
            type="button"
            onClick={() => onNavigate('billing')}
            className="p-4 bg-white hover:bg-emerald-50 border border-slate-200 rounded-2xl text-left transition-colors"
          >
            <Receipt className="w-5 h-5 text-emerald-700" />
            <p className="mt-2.5 text-sm font-semibold text-slate-900">{t.dashboard.newBill}</p>
          </button>
        )}
        <button
          type="button"
          onClick={() => onNavigate('products')}
          className="p-4 bg-white hover:bg-emerald-50 border border-slate-200 rounded-2xl text-left transition-colors"
        >
          <Plus className="w-5 h-5 text-emerald-700" />
          <p className="mt-2.5 text-sm font-semibold text-slate-900">{t.dashboard.addProduct}</p>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('expiry')}
          className="p-4 bg-white hover:bg-emerald-50 border border-slate-200 rounded-2xl text-left transition-colors"
        >
          <CalendarClock className="w-5 h-5 text-emerald-700" />
          <p className="mt-2.5 text-sm font-semibold text-slate-900">{t.dashboard.checkExpiry}</p>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('forecast')}
          className="p-4 bg-white hover:bg-emerald-50 border border-slate-200 rounded-2xl text-left transition-colors"
        >
          <TrendingUp className="w-5 h-5 text-emerald-700" />
          <p className="mt-2.5 text-sm font-semibold text-slate-900">{t.nav.forecast}</p>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('alerts')}
          className="p-4 bg-white hover:bg-emerald-50 border border-slate-200 rounded-2xl text-left transition-colors"
        >
          <AlertTriangle className="w-5 h-5 text-amber-600" />
          <p className="mt-2.5 text-sm font-semibold text-slate-900">{t.dashboard.viewAlerts}</p>
        </button>
      </div>

      {/* Main Split: Priority Alerts + Recent Bills */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-lg font-bold text-slate-900">{t.dashboard.priorityAlerts}</h2>
            <button
              type="button"
              onClick={() => onNavigate('alerts')}
              className="text-xs font-semibold text-emerald-800 hover:underline inline-flex items-center gap-1"
            >
              {t.dashboard.viewAlerts}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {expiredItems.length === 0 && expiringSoonItems.length === 0 && lowStockItems.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">{t.dashboard.noAlerts}</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {expiredItems.slice(0, 3).map((p) => (
                <div key={`exp-${p.id}`} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">{p.name}</p>
                    <p className="text-xs text-red-700 font-medium">
                      {t.expiry.expiredStatus} · {p.expiry_date} · {p.quantity} {p.unit}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('expiry')}
                    className="px-3 py-1.5 text-xs font-semibold text-red-800 bg-red-50 hover:bg-red-100 rounded-lg whitespace-nowrap shrink-0"
                  >
                    {t.expiry.updateExpiry}
                  </button>
                </div>
              ))}
              {expiringSoonItems.slice(0, 3).map((p) => {
                const st = getExpiryStatus(p.expiry_date, store.expiry_reminder_days);
                return (
                  <div key={`soon-${p.id}`} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">{p.name}</p>
                      <p className="text-xs text-amber-700 font-medium">
                        {st.daysLeft === 0 ? t.expiry.today : `${st.daysLeft} ${t.expiry.daysLeft}`} · {p.quantity} {p.unit}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('expiry')}
                      className="px-3 py-1.5 text-xs font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 rounded-lg whitespace-nowrap shrink-0"
                    >
                      {t.expiry.updateExpiry}
                    </button>
                  </div>
                );
              })}
              {lowStockItems.slice(0, 3).map((p) => (
                <div key={`low-${p.id}`} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">{p.name}</p>
                    <p className="text-xs text-slate-600 tabular-nums">
                      {t.inventory.lowStockLabel}: {p.quantity} {p.unit}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('inventory')}
                    className="px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 rounded-lg whitespace-nowrap shrink-0"
                  >
                    {t.alerts.restockNow}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Bills */}
        <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-lg font-bold text-slate-900">{t.dashboard.recentBills}</h2>
            {(isOwner || user.can_billing === 1) && (
              <button
                type="button"
                onClick={() => onNavigate('billing')}
                className="text-xs font-semibold text-emerald-800 hover:underline inline-flex items-center gap-1"
              >
                {t.billing.historyTab}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {!isOwner && user.can_billing !== 1 ? (
            <p className="text-sm text-slate-500 py-8 text-center">{t.billing.permissionDenied}</p>
          ) : bills.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">{t.dashboard.noBills}</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {bills.slice(0, 6).map((b) => (
                <div key={b.client_bill_id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-mono-tabular text-sm font-semibold text-slate-900 truncate">
                      {b.bill_number}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {b.customer_name} · {b.payment_method} · {b.items?.length ?? 0} {t.billing.itemsCount}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono-tabular text-sm font-bold text-slate-900">
                      {currency}{Number(b.total_amount).toFixed(2)}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {b.pending_sync ? t.billing.offlineBadge : t.billing.syncedBadge}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
