import React from 'react';
import { Download, Lock, TrendingUp } from 'lucide-react';
import type { Language, SalesReport, StoreSettings, User } from '../../types';
import { getT } from '../../i18n/translations';

interface ReportsViewProps {
  user: User;
  store: StoreSettings;
  report: SalesReport | null;
  language: Language;
}

export const ReportsView: React.FC<ReportsViewProps> = ({ user, store, report, language }) => {
  const t = getT(language);
  const currency = store.currency_symbol || '₹';

  if (user.role !== 'owner') {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center max-w-lg mx-auto my-8">
        <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-700 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h2 className="mt-4 font-display text-xl font-bold text-slate-900">{t.reports.restrictedTitle}</h2>
        <p className="mt-2 text-sm text-slate-600">{t.reports.restrictedBody}</p>
      </div>
    );
  }

  const handleExportCsv = () => {
    if (!report) return;
    const rows = [
      ['Date', 'Bills', 'Revenue', 'Profit'],
      ...report.dailySales.map((d) => [d.day, String(d.bills_count), String(d.revenue), String(d.profit)]),
    ];
    const csv = rows.map((r) => r.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `zynqo-sales-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!report) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
        Connect to the internet to load live Owner profit and sales analytics.
      </div>
    );
  }

  const maxDailyRev = Math.max(1, ...report.dailySales.map((d) => d.revenue));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">{t.reports.title}</h1>
          <p className="text-sm text-slate-500 mt-0.5">{t.reports.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          className="min-h-[42px] px-4 py-2 bg-white hover:bg-emerald-50 border border-slate-300 text-slate-800 text-xs font-semibold rounded-xl inline-flex items-center gap-2 self-start"
        >
          <Download className="w-4 h-4 text-emerald-700" />
          {t.reports.exportCsv}
        </button>
      </div>

      {/* Primary Financial KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <p className="text-xs font-medium text-slate-500">{t.reports.totalRevenue}</p>
          <p className="mt-1.5 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {currency}{report.summary.total_revenue.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {t.reports.todayRevenue}: {currency}{report.summary.today_revenue.toFixed(2)}
          </p>
        </div>

        <div className="bg-[#064E3B] text-white rounded-2xl p-5">
          <p className="text-xs font-medium text-emerald-200">{t.reports.netProfit}</p>
          <p className="mt-1.5 font-display text-2xl font-bold tabular-nums">
            {currency}{report.summary.total_profit.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </p>
          <p className="mt-1 text-xs text-emerald-200 tabular-nums">
            {t.reports.profitMargin}: {report.summary.profit_margin_pct}%
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <p className="text-xs font-medium text-slate-500">{t.reports.avgBill}</p>
          <p className="mt-1.5 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {currency}{report.summary.avg_bill_value.toFixed(2)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {t.dashboard.totalBills}: {report.summary.total_bills}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <p className="text-xs font-medium text-slate-500">{t.reports.inventoryRetail}</p>
          <p className="mt-1.5 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {currency}{report.inventoryValuation.retail_value.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {t.reports.inventoryCost}: {currency}{report.inventoryValuation.cost_value.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </p>
        </div>
      </div>

      {/* Daily Trend & Payment Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-6">
          <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2 mb-5">
            <TrendingUp className="w-4 h-4 text-emerald-700" />
            {t.reports.dailyTrend}
          </h2>
          {report.dailySales.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">No sales transactions recorded yet.</p>
          ) : (
            <div className="space-y-3">
              {report.dailySales.map((d) => {
                const widthPct = Math.max(6, Math.round((d.revenue / maxDailyRev) * 100));
                return (
                  <div key={d.day} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-mono-tabular font-semibold text-slate-700">
                        {d.day} ({d.bills_count} bills)
                      </span>
                      <span className="font-mono-tabular text-slate-900 font-bold">
                        {currency}{d.revenue.toFixed(2)} · <span className="text-emerald-700">+{currency}{d.profit.toFixed(2)}</span>
                      </span>
                    </div>
                    <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-[#064E3B] rounded-full" style={{ width: `${widthPct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-6">
          <h2 className="font-display text-base font-bold text-slate-900 mb-4">{t.reports.paymentSplit}</h2>
          {report.paymentBreakdown.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">No payments yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {report.paymentBreakdown.map((pm) => (
                <div key={pm.payment_method} className="py-3 flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{pm.payment_method}</p>
                    <p className="text-xs text-slate-500">{pm.count} bills</p>
                  </div>
                  <p className="font-mono-tabular text-sm font-bold text-emerald-900">
                    {currency}{Number(pm.total).toFixed(2)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Top Performing Products */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-bold text-slate-900">{t.reports.topProducts}</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">{t.products.productName}</th>
                <th className="px-4 py-3">{t.products.productId}</th>
                <th className="px-4 py-3 text-right">{t.reports.unitsSold}</th>
                <th className="px-4 py-3 text-right">{t.reports.revenue}</th>
                <th className="px-4 py-3 text-right">{t.reports.profit}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {report.topProducts.map((tp) => (
                <tr key={tp.product_code} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-semibold text-slate-900">{tp.product_name}</td>
                  <td className="px-4 py-3 font-mono-tabular text-xs text-slate-500">{tp.product_code}</td>
                  <td className="px-4 py-3 text-right font-mono-tabular">{tp.units_sold}</td>
                  <td className="px-4 py-3 text-right font-mono-tabular font-semibold">
                    {currency}{Number(tp.revenue).toFixed(2)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-tabular font-bold text-emerald-800">
                    {currency}{Number(tp.profit).toFixed(2)}
                  </td>
                </tr>
              ))}
              {report.topProducts.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    Complete a bill to view product profitability rankings.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
