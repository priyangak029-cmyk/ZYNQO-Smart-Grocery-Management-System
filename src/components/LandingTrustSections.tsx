import React, { useState } from 'react';
import {
  ChevronDown,
  HardDrive,
  Printer,
  RefreshCw,
  Scale,
  ScanBarcode,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';

const SCENARIOS = [
  {
    storeType: 'Neighborhood Kirana · Single Counter',
    title: 'Replacing paper expiry checks with daily reminders',
    before: 'Dairy and bakery packs often expired behind newer batches before staff noticed.',
    after: '15-day expiry alerts group urgent batches in one screen so staff rotate stock or run markdowns early.',
    outcomeLabel: 'Primary outcome',
    outcome: 'Less end-of-month spoilage & faster morning shelf checks',
  },
  {
    storeType: 'Fresh Mini-Mart · 2 Billing Counters',
    title: 'Keeping billing moving during broadband outages',
    before: 'Whenever internet dropped, queues stalled or staff wrote handwritten slips that caused stock mismatches.',
    after: 'IndexedDB offline billing queues receipts with unique IDs and deducts inventory automatically once back online.',
    outcomeLabel: 'Primary outcome',
    outcome: 'Zero stalled queues & zero duplicate bills on reconnect',
  },
  {
    storeType: 'Multi-Staff Grocery · Owner + 5 Staff',
    title: 'Separating floor operations from confidential profit data',
    before: 'Sharing one admin login meant staff could see supplier purchase prices and monthly profit totals.',
    after: 'Separate employee logins restrict cost prices, revenue reports, and reorder budgets strictly to the Owner.',
    outcomeLabel: 'Primary outcome',
    outcome: 'Full staff speed on expiry & billing with protected margins',
  },
];

const SYNC_FAQS = [
  {
    q: 'What happens if the same offline bill gets synced twice?',
    a: 'Every bill created offline receives a unique client_bill_id. When your device reconnects, the server checks that ID before inserting—if it already exists, it returns "already synced" and never creates a duplicate bill or double-deducts stock.',
  },
  {
    q: 'What happens if two offline counters sell the last unit of a product?',
    a: 'Offline bills are accepted safely so real customer sales are never lost. If simultaneous offline sales push a SKU count below zero on sync, ZYNQO clamps stock at 0 and records every stock change in the Inventory Log so the owner can verify and reconcile physical shelves.',
  },
  {
    q: 'What if a counter phone is lost or browser storage is cleared?',
    a: 'All synced bills, products, and logs live on your server database—signing in on a new device restores them immediately. Only unsynced bills queued locally in IndexedDB remain on the lost device, so we recommend syncing at closing time and keeping regular CSV exports.',
  },
  {
    q: 'Can I back up my store data or move off ZYNQO anytime?',
    a: 'Yes. Store Owners can export daily sales reports and stock forecast tables to CSV directly from the Reports and Forecast screens whenever needed for accounting or backup.',
  },
  {
    q: 'Are employee logins allowed to view purchase prices or profits?',
    a: 'No. Role checks run on the server, not just in the browser. Employees can manage expiry dates, adjust stock, view low-stock velocity alerts, and create bills (if permitted)—purchase prices, profit margins, and reorder budgets stay Owner-only.',
  },
];

const HARDWARE_ITEMS = [
  {
    icon: Printer,
    title: 'Thermal Receipt Printers (58mm / 80mm / A4)',
    status: 'Supported via Browser Print',
    statusTone: 'text-emerald-700',
    detail: 'Works with any USB, LAN, or Bluetooth printer paired to Android, Windows, or macOS via standard system print dialog using ZYNQO’s print-ready receipt layout.',
  },
  {
    icon: ScanBarcode,
    title: 'Barcode Scanners (USB / Bluetooth HID)',
    status: 'Supported (Plug & Play)',
    statusTone: 'text-emerald-700',
    detail: 'Standard keyboard-wedge scanners work directly inside the Billing product search field—no extra browser plugins or drivers required.',
  },
  {
    icon: Scale,
    title: 'Digital Weighing Scales',
    status: 'Manual Entry Only (Today)',
    statusTone: 'text-amber-700',
    detail: 'Direct USB/serial auto-read from weighing scales is not built into the browser yet. Staff enter decimal quantities (e.g., 0.75 kg) quickly during billing.',
  },
  {
    icon: Smartphone,
    title: 'Phones, Tablets & Desktop Counters',
    status: 'Supported (Installable PWA)',
    statusTone: 'text-emerald-700',
    detail: 'Runs in Chrome, Edge, and Safari on Android phones, tablets, laptops, and desktops, and installs to the home screen for full-screen POS use.',
  },
];

export const LandingTrustSections: React.FC = () => {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <>
      {/* Illustrative Store Scenarios (honest placeholder proof layout) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold text-emerald-700">Expected Store Impact</p>
            <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900">
              How everyday grocery teams put ZYNQO to work
            </h2>
          </div>
          <p className="text-xs text-slate-500 max-w-xs">
            Illustrative workflow scenarios shown below — swap in verified pilot-store quotes and measured numbers as you onboard customers.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
          {SCENARIOS.map((item) => (
            <div key={item.title} className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col justify-between gap-5">
              <div className="space-y-4">
                <p className="text-xs font-semibold text-emerald-700">{item.storeType}</p>
                <h3 className="font-display text-lg font-bold text-slate-900 leading-snug">{item.title}</h3>
                <div className="space-y-3 text-xs leading-relaxed">
                  <div>
                    <p className="font-semibold text-slate-900">Before</p>
                    <p className="text-slate-600 mt-0.5">{item.before}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-emerald-800">With ZYNQO</p>
                    <p className="text-slate-600 mt-0.5">{item.after}</p>
                  </div>
                </div>
              </div>
              <div className="pt-4 border-t border-slate-100">
                <p className="text-[11px] font-medium text-slate-400">{item.outcomeLabel}</p>
                <p className="text-xs font-semibold text-slate-900 mt-0.5">{item.outcome}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Hardware Compatibility Matrix */}
      <section className="bg-white border-y border-slate-200/80 py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold text-emerald-700">Hardware &amp; Device Compatibility</p>
            <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900">
              Know what plugs in on day one
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              ZYNQO runs as an installable web app—here is exactly what works out of the box and what stays manual today.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 md:grid-cols-2 gap-5">
            {HARDWARE_ITEMS.map((hw) => (
              <div key={hw.title} className="rounded-2xl border border-slate-200 bg-[#F6F8F7]/60 p-6 flex items-start gap-4">
                <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-emerald-800 shrink-0">
                  <hw.icon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-display text-base font-bold text-slate-900">{hw.title}</h3>
                    <span className={`text-xs font-semibold whitespace-nowrap ${hw.statusTone}`}>{hw.status}</span>
                  </div>
                  <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{hw.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How Offline Sync Works + FAQ */}
      <section id="faq" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          <div className="lg:col-span-5 space-y-6">
            <div>
              <p className="text-sm font-semibold text-emerald-700">Offline Sync &amp; Data Safety</p>
              <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900">
                How offline billing protects your receipts and stock
              </h2>
              <p className="mt-3 text-sm text-slate-600 leading-relaxed">
                Straight answers on duplicates, multi-counter conflicts, device loss, and backing up your data.
              </p>
            </div>

            <div className="divide-y divide-slate-200 border-y border-slate-200 text-sm">
              <div className="py-4 flex items-start gap-3">
                <HardDrive className="w-4 h-4 text-emerald-700 mt-1 shrink-0" />
                <div>
                  <p className="font-semibold text-slate-900">1. Local Cache (IndexedDB)</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Catalog and recent bills are cached inside your browser so billing keeps working if Wi-Fi drops.
                  </p>
                </div>
              </div>
              <div className="py-4 flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 text-emerald-700 mt-1 shrink-0" />
                <div>
                  <p className="font-semibold text-slate-900">2. Unique Bill IDs (No Duplicates)</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Each offline bill carries a deterministic <span className="font-mono-tabular">client_bill_id</span> so retries never double-charge or double-deduct.
                  </p>
                </div>
              </div>
              <div className="py-4 flex items-start gap-3">
                <RefreshCw className="w-4 h-4 text-emerald-700 mt-1 shrink-0" />
                <div>
                  <p className="font-semibold text-slate-900">3. Safe Batch Sync &amp; Audit Logs</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    When online again, queued operations replay automatically and record every change in Inventory and Expiry logs.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 divide-y divide-slate-200">
            {SYNC_FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full px-6 py-4 text-left flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                    aria-expanded={isOpen}
                  >
                    <span className="font-display text-sm font-bold text-slate-900">{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-500 shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-6 pb-5 text-sm text-slate-600 leading-relaxed">{item.a}</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </>
  );
};
