import React, { useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  Minus,
  Plus,
  Receipt,
  TrendingUp,
  Wifi,
  WifiOff,
} from 'lucide-react';

type PreviewTab = 'pos' | 'forecast' | 'expiry';

interface DemoProduct {
  id: number;
  code: string;
  name: string;
  unit: string;
  price: number;
  stock: number;
}

const DEMO_PRODUCTS: DemoProduct[] = [
  { id: 1, code: 'ZYN-1001', name: 'Ponni Boiled Rice 5kg', unit: 'bag', price: 345, stock: 18 },
  { id: 2, code: 'ZYN-1002', name: 'Cold-Pressed Groundnut Oil 1L', unit: 'bottle', price: 195, stock: 5 },
  { id: 3, code: 'ZYN-1003', name: 'Toor Dal Premium 1kg', unit: 'pack', price: 160, stock: 24 },
  { id: 4, code: 'ZYN-1004', name: 'Farm Fresh Eggs (6-pack)', unit: 'pack', price: 48, stock: 9 },
];

const DEMO_FORECAST = [
  { code: 'ZYN-1004', name: 'Farm Fresh Eggs (6-pack)', stock: '9 pack', velocity: '3.2/d', runway: '2.8d', reorder: '+46 pack', status: 'Critical', pct: 20, bar: 'bg-red-600', tone: 'text-red-700 font-semibold' },
  { code: 'ZYN-1002', name: 'Groundnut Oil 1L', stock: '5 bottle', velocity: '0.9/d', runway: '5.6d', reorder: '+11 bottle', status: 'Low Soon', pct: 40, bar: 'bg-amber-500', tone: 'text-amber-700 font-semibold' },
  { code: 'ZYN-1001', name: 'Ponni Boiled Rice 5kg', stock: '18 bag', velocity: '1.1/d', runway: '16.4d', reorder: '—', status: 'Healthy', pct: 100, bar: 'bg-[#064E3B]', tone: 'text-emerald-700 font-medium' },
  { code: 'ZYN-1008', name: 'Berry Gourmet Jam 500g', stock: '16 jar', velocity: '0.07/d', runway: '228d', reorder: '—', status: 'Slow Mover', pct: 100, bar: 'bg-slate-400', tone: 'text-slate-500 font-medium' },
];

const DEMO_EXPIRY = [
  { code: 'ZYN-1012', name: 'Fresh Full Cream Milk 500ml', qty: '6 pack', date: '2026-12-29', days: -2, state: 'expired' as const, label: 'Expired · Remove' },
  { code: 'ZYN-1014', name: 'Whole Wheat Bread 400g', qty: '9 pack', date: '2027-01-02', days: 1, state: 'soon' as const, label: '1 day left · 40% off' },
  { code: 'ZYN-1015', name: 'Set Curd Cup 400g', qty: '12 cup', date: '2027-01-05', days: 4, state: 'soon' as const, label: '4 days left · 25% off' },
  { code: 'ZYN-1003', name: 'Toor Dal Premium 1kg', qty: '24 pack', date: '2027-08-15', days: 226, state: 'fresh' as const, label: 'Fresh' },
];

export const LandingInteractivePreview: React.FC = () => {
  const [tab, setTab] = useState<PreviewTab>('pos');
  const [cart, setCart] = useState<Record<number, number>>({ 1: 1, 4: 2 });
  const [payment, setPayment] = useState<'UPI' | 'Cash' | 'Card'>('UPI');
  const [offlineSim, setOfflineSim] = useState(false);
  const [savedBillMsg, setSavedBillMsg] = useState('');
  const [expiryFilter, setExpiryFilter] = useState<'all' | 'expired' | 'soon' | 'fresh'>('all');

  const updateQty = (id: number, delta: number) => {
    setSavedBillMsg('');
    setCart((prev) => {
      const next = (prev[id] || 0) + delta;
      if (next <= 0) {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      }
      const maxStock = DEMO_PRODUCTS.find((p) => p.id === id)?.stock ?? 99;
      return { ...prev, [id]: Math.min(maxStock, next) };
    });
  };

  const cartLines = DEMO_PRODUCTS.filter((p) => (cart[p.id] || 0) > 0).map((p) => ({
    ...p,
    qty: cart[p.id],
    lineTotal: p.price * cart[p.id],
  }));
  const cartTotal = cartLines.reduce((sum, l) => sum + l.lineTotal, 0);

  const visibleExpiry = DEMO_EXPIRY.filter((it) => expiryFilter === 'all' || it.state === expiryFilter);

  return (
    <section id="preview" className="bg-white border-b border-slate-200/80 py-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold text-emerald-700">Interactive Product Preview</p>
            <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance">
              Try the real POS, forecast, and expiry screens before signing up
            </h2>
            <p className="mt-3 text-sm sm:text-base text-slate-600">
              Click items, switch payment modes, test offline billing, or filter near-expiry batches right here with sample grocery data.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl w-fit shrink-0">
            {(
              [
                { id: 'pos', label: 'POS Billing', icon: Receipt },
                { id: 'forecast', label: 'Stock Forecast', icon: TrendingUp },
                { id: 'expiry', label: 'Expiry Alerts', icon: CalendarClock },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  tab === item.id ? 'bg-white text-emerald-950 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <item.icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Preview Frame (single flat border, mirroring actual app shell) */}
        <div className="mt-10 rounded-2xl border border-slate-200 bg-[#F6F8F7] overflow-hidden">
          <div className="h-12 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 text-xs min-w-0">
              <span className="font-display font-bold text-emerald-900 whitespace-nowrap">ZYNQO Demo Counter</span>
              <span className="text-slate-300" aria-hidden="true">|</span>
              <span className="text-slate-500 truncate">Sample data · Try clicking controls below</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setOfflineSim((v) => !v);
                setSavedBillMsg('');
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                offlineSim ? 'bg-amber-100 text-amber-950' : 'bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
              }`}
            >
              {offlineSim ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
              {offlineSim ? 'Offline mode (IndexedDB)' : 'Online · Click to test offline'}
            </button>
          </div>

          <div className="p-4 sm:p-6">
            {tab === 'pos' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {DEMO_PRODUCTS.map((p) => {
                    const inCart = cart[p.id] || 0;
                    return (
                      <div
                        key={p.id}
                        className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between gap-3"
                      >
                        <div>
                          <p className="text-[11px] font-mono-tabular text-slate-500">
                            {p.code} · {p.stock} {p.unit} left
                          </p>
                          <p className="mt-1 text-sm font-semibold text-slate-900">{p.name}</p>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-tabular text-sm font-bold text-emerald-900">
                            ₹{p.price.toFixed(2)}
                          </span>
                          {inCart === 0 ? (
                            <button
                              type="button"
                              onClick={() => updateQty(p.id, 1)}
                              className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold inline-flex items-center gap-1"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              Add
                            </button>
                          ) : (
                            <div className="inline-flex items-center gap-1.5 bg-slate-100 rounded-lg p-1">
                              <button
                                type="button"
                                onClick={() => updateQty(p.id, -1)}
                                className="w-6 h-6 rounded bg-white text-slate-700 flex items-center justify-center hover:bg-slate-50"
                                aria-label={`Remove one ${p.name}`}
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="font-mono-tabular text-xs font-bold w-5 text-center">{inCart}</span>
                              <button
                                type="button"
                                onClick={() => updateQty(p.id, 1)}
                                className="w-6 h-6 rounded bg-white text-slate-700 flex items-center justify-center hover:bg-slate-50"
                                aria-label={`Add one ${p.name}`}
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-5 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                      <h3 className="font-display text-sm font-bold text-slate-900">Current Bill</h3>
                      <span className="font-mono-tabular text-[11px] text-slate-500">ZYN-DEMO-0412</span>
                    </div>

                    {cartLines.length === 0 ? (
                      <p className="py-8 text-center text-xs text-slate-500">Click Add on any item to preview checkout.</p>
                    ) : (
                      <div className="divide-y divide-slate-100 mt-1">
                        {cartLines.map((l) => (
                          <div key={l.id} className="py-2.5 flex items-center justify-between text-xs gap-2">
                            <span className="text-slate-800 truncate">
                              {l.name} <span className="text-slate-400">× {l.qty}</span>
                            </span>
                            <span className="font-mono-tabular font-semibold text-slate-900 shrink-0">
                              ₹{l.lineTotal.toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-3 pt-3 border-t border-slate-100">
                    <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                      {(['UPI', 'Cash', 'Card'] as const).map((pm) => (
                        <button
                          key={pm}
                          type="button"
                          onClick={() => setPayment(pm)}
                          className={`flex-1 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                            payment === pm ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                          }`}
                        >
                          {pm}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center justify-between text-sm">
                      <span className="font-semibold text-slate-700">Grand Total</span>
                      <span className="font-mono-tabular text-lg font-bold text-emerald-900">
                        ₹{cartTotal.toFixed(2)}
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={cartLines.length === 0}
                      onClick={() =>
                        setSavedBillMsg(
                          offlineSim
                            ? `Queued offline via IndexedDB (${payment}) — unique bill ID prevents duplicates on sync.`
                            : `Bill saved (${payment}) — stock deducted automatically from inventory.`
                        )
                      }
                      className="w-full min-h-[42px] rounded-xl bg-[#064E3B] hover:bg-emerald-800 text-white text-xs font-semibold disabled:opacity-40 transition-colors"
                    >
                      {offlineSim ? 'Save Bill Offline' : 'Complete Sample Bill'}
                    </button>

                    {savedBillMsg && (
                      <p className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg p-2.5 flex items-start gap-2">
                        <Check className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                        <span>{savedBillMsg}</span>
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {tab === 'forecast' && (
              <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-900">Billing-Velocity Reorder Forecast (14-day sales window)</span>
                  <span className="text-slate-500">Owner view includes purchase budget · Employee view hides costs</span>
                </div>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50/70 border-b border-slate-100 text-[11px] font-semibold text-slate-500 text-left">
                      <th className="py-2.5 px-4">Product</th>
                      <th className="py-2.5 px-3 text-right">Stock Left</th>
                      <th className="py-2.5 px-3 text-right">Daily Sales</th>
                      <th className="py-2.5 px-3">Runway</th>
                      <th className="py-2.5 px-3 text-right">Reorder Qty</th>
                      <th className="py-2.5 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {DEMO_FORECAST.map((row) => (
                      <tr key={row.code}>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-900">{row.name}</p>
                          <p className="font-mono-tabular text-[11px] text-slate-500">{row.code}</p>
                        </td>
                        <td className="py-3 px-3 text-right font-mono-tabular text-slate-800 whitespace-nowrap">{row.stock}</td>
                        <td className="py-3 px-3 text-right font-mono-tabular text-slate-600 whitespace-nowrap">{row.velocity}</td>
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-2">
                            <div className="w-16 h-1.5 rounded-full bg-slate-100 overflow-hidden shrink-0">
                              <div className={`h-full ${row.bar}`} style={{ width: `${row.pct}%` }} />
                            </div>
                            <span className="font-mono-tabular text-xs text-slate-700">{row.runway}</span>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                          {row.reorder}
                        </td>
                        <td className="py-3 px-4 text-xs whitespace-nowrap">
                          <span className={row.tone}>{row.status}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {tab === 'expiry' && (
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-slate-900">Batch Expiry Tracker (15-day alert lead time)</span>
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    {(
                      [
                        ['all', 'All'],
                        ['expired', 'Expired'],
                        ['soon', 'Expiring Soon'],
                        ['fresh', 'Fresh'],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setExpiryFilter(key)}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                          expiryFilter === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="divide-y divide-slate-100">
                  {visibleExpiry.map((it) => (
                    <div key={it.code} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{it.name}</p>
                        <p className="font-mono-tabular text-xs text-slate-500">
                          {it.code} · {it.qty} · Expiry {it.date}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${
                          it.state === 'expired'
                            ? 'text-red-700'
                            : it.state === 'soon'
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                        }`}
                      >
                        {it.state !== 'fresh' && <AlertTriangle className="w-3.5 h-3.5" />}
                        {it.label}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
