import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Lock,
  Minus,
  Plus,
  Printer,
  Receipt,
  ScanBarcode,
  Search,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import type { Bill, BillItem, Language, Product, StoreSettings, User } from '../../types';
import { getT } from '../../i18n/translations';
import { api } from '../../lib/api';
import { enqueuePendingOp, putOfflineBill, updateOfflineProductRecord } from '../../lib/offlineDb';
import { BarcodeScannerModal } from './BarcodeScannerModal';

interface BillingViewProps {
  user: User;
  store: StoreSettings;
  products: Product[];
  bills: Bill[];
  isOnline: boolean;
  language: Language;
  onDataChanged: () => Promise<void>;
}

interface CartRow {
  product: Product;
  quantity: number;
}

export const BillingView: React.FC<BillingViewProps> = ({
  user,
  store,
  products,
  bills,
  isOnline,
  language,
  onDataChanged,
}) => {
  const t = getT(language);
  const currency = store.currency_symbol || '₹';
  const canBill = user.role === 'owner' || user.can_billing === 1;

  const [tab, setTab] = useState<'create' | 'history'>('create');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartRow[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'UPI' | 'Card'>('Cash');
  const [discount, setDiscount] = useState('0');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<Bill | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.product_code.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [products, search]);

  const subtotal = useMemo(
    () => cart.reduce((sum, row) => sum + row.product.selling_price * row.quantity, 0),
    [cart]
  );
  const discountNum = Math.max(0, Math.min(subtotal, Number(discount) || 0));
  const grandTotal = Math.max(0, Number((subtotal - discountNum).toFixed(2)));

  if (!canBill) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center max-w-lg mx-auto my-8">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h2 className="mt-4 font-display text-xl font-bold text-slate-900">{t.billing.title}</h2>
        <p className="mt-2 text-sm text-slate-600">{t.billing.permissionDenied}</p>
      </div>
    );
  }

  const addToCart = (product: Product) => {
    setFeedback(null);
    if (product.quantity <= 0) return;
    setCart((prev) => {
      const idx = prev.findIndex((r) => r.product.id === product.id);
      if (idx >= 0) {
        const nextQty = prev[idx].quantity + 1;
        if (nextQty > product.quantity) return prev;
        return prev.map((r, i) => (i === idx ? { ...r, quantity: nextQty } : r));
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const handleBarcodeAdd = (rawCode: string) => {
    const code = rawCode.trim().toUpperCase();
    if (!code) return false;
    const match = products.find((p) => p.product_code.trim().toUpperCase() === code);
    if (!match) {
      setFeedback({ type: 'error', msg: `No product found with barcode / ID "${code}".` });
      return false;
    }
    if (match.quantity <= 0) {
      setFeedback({ type: 'error', msg: `"${match.name}" is out of stock.` });
      return false;
    }
    addToCart(match);
    setSearch('');
    setFeedback({ type: 'success', msg: `Added ${match.name} to bill.` });
    return true;
  };

  const updateCartQty = (productId: number, delta: number) => {
    setCart((prev) =>
      prev
        .map((row) => {
          if (row.product.id !== productId) return row;
          const next = Math.min(row.product.quantity, row.quantity + delta);
          return next <= 0 ? null : { ...row, quantity: next };
        })
        .filter((r): r is CartRow => r !== null)
    );
  };

  const removeCartRow = (productId: number) => {
    setCart((prev) => prev.filter((r) => r.product.id !== productId));
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;

    setSubmitting(true);
    setFeedback(null);
    const clientBillId = crypto.randomUUID();
    const payload = {
      client_bill_id: clientBillId,
      customer_name: customerName.trim() || t.billing.walkIn,
      customer_phone: customerPhone.trim(),
      payment_method: paymentMethod,
      discount: discountNum,
      tax_rate: 0,
      items: cart.map((r) => ({ product_id: r.product.id, quantity: r.quantity })),
    };

    try {
      if (isOnline) {
        const res = await api.createBill(payload);
        setActiveReceipt(res.bill);
        setFeedback({ type: 'success', msg: t.billing.billSaved });
      } else {
        throw new Error('OFFLINE_MODE');
      }
      setCart([]);
      setCustomerName('');
      setCustomerPhone('');
      setDiscount('0');
      await onDataChanged();
    } catch (err) {
      // Save offline into IndexedDB when offline or network error occurs
      const isNetworkIssue =
        !isOnline ||
        (err instanceof Error && (err.message === 'OFFLINE_MODE' || err.message.includes('Failed to fetch')));
      if (isNetworkIssue) {
        const nowIso = new Date().toISOString();
        const billItems: BillItem[] = cart.map((r) => ({
          product_id: r.product.id,
          product_code: r.product.product_code,
          product_name: r.product.name,
          quantity: r.quantity,
          unit_price: r.product.selling_price,
          line_total: Number((r.product.selling_price * r.quantity).toFixed(2)),
        }));
        const offlineBill: Bill = {
          store_id: store.id,
          bill_number: `ZYN-OFF-${clientBillId.slice(0, 6).toUpperCase()}`,
          client_bill_id: clientBillId,
          cashier_id: user.id,
          cashier_name: user.name,
          customer_name: payload.customer_name,
          customer_phone: payload.customer_phone,
          payment_method: paymentMethod,
          subtotal: Number(subtotal.toFixed(2)),
          discount: discountNum,
          tax_amount: 0,
          total_amount: grandTotal,
          synced_from_offline: 1,
          pending_sync: true,
          created_at: nowIso,
          items: billItems,
        };

        await putOfflineBill(offlineBill);
        for (const r of cart) {
          await updateOfflineProductRecord({
            ...r.product,
            quantity: Math.max(0, Number((r.product.quantity - r.quantity).toFixed(3))),
          });
        }
        await enqueuePendingOp({
          opId: clientBillId,
          type: 'CREATE_BILL',
          storeId: store.id,
          createdAt: nowIso,
          payload: { ...payload, created_at: nowIso },
        });

        setActiveReceipt(offlineBill);
        setCart([]);
        setCustomerName('');
        setCustomerPhone('');
        setDiscount('0');
        setFeedback({ type: 'success', msg: t.billing.billSavedOffline });
        await onDataChanged();
      } else {
        setFeedback({
          type: 'error',
          msg: err instanceof Error ? err.message : 'Unable to save bill.',
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header + Segmented Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-bold text-slate-900">{t.billing.title}</h1>
        <div className="inline-flex p-1 bg-slate-200/70 rounded-xl self-start">
          <button
            type="button"
            onClick={() => setTab('create')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
              tab === 'create' ? 'bg-white text-emerald-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.billing.newBillTab}
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
              tab === 'history' ? 'bg-white text-emerald-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.billing.historyTab} ({bills.length})
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-sm font-medium flex items-center gap-2.5 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback.msg}</span>
        </div>
      )}

      {tab === 'create' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Product Selector */}
          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5">
            <div className="flex gap-2 mb-4">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && search.trim()) {
                      const exact = products.find(
                        (p) => p.product_code.trim().toUpperCase() === search.trim().toUpperCase()
                      );
                      if (exact) {
                        e.preventDefault();
                        handleBarcodeAdd(exact.product_code);
                      }
                    }
                  }}
                  placeholder={t.billing.searchProducts}
                  className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="h-11 px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-800 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                title="Scan barcode"
              >
                <ScanBarcode className="w-4 h-4 text-[#064E3B]" />
                {language === 'ta' ? 'ஸ்கேன்' : 'Scan'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[540px] overflow-y-auto pr-1">
              {filteredProducts.map((p) => {
                const inCart = cart.find((c) => c.product.id === p.id)?.quantity ?? 0;
                const out = p.quantity <= 0;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={out}
                    onClick={() => addToCart(p)}
                    className={`p-3.5 rounded-xl border text-left transition-colors flex flex-col justify-between min-h-[92px] ${
                      out
                        ? 'bg-slate-50 border-slate-200 opacity-60 cursor-not-allowed'
                        : inCart > 0
                          ? 'bg-emerald-50/70 border-emerald-400 hover:bg-emerald-50'
                          : 'bg-white border-slate-200 hover:border-emerald-500 hover:bg-emerald-50/30'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">{p.name}</p>
                        <p className="font-mono-tabular text-[11px] text-slate-500 mt-0.5">
                          {p.product_code} · {p.category}
                        </p>
                      </div>
                      <span className="font-mono-tabular text-sm font-bold text-emerald-900 shrink-0">
                        {currency}{p.selling_price.toFixed(2)}
                      </span>
                    </div>
                    <div className="mt-3 flex items-center justify-between text-xs">
                      <span className={out ? 'text-red-700 font-semibold' : 'text-slate-600 tabular-nums'}>
                        {out ? t.billing.outOfStock : `${p.quantity} ${p.unit} ${t.billing.inStock}`}
                      </span>
                      {inCart > 0 && (
                        <span className="font-mono-tabular font-bold text-emerald-800">
                          ×{inCart}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
              {filteredProducts.length === 0 && (
                <p className="col-span-2 text-center text-sm text-slate-500 py-8">{t.products.noProducts}</p>
              )}
            </div>
          </div>

          {/* Current Bill Cart */}
          <form onSubmit={handleCheckout} className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
                <Receipt className="w-5 h-5 text-emerald-700" />
                {t.billing.cart}
              </h2>
              {!isOnline && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                  <WifiOff className="w-3.5 h-3.5" />
                  {t.status.offline}
                </span>
              )}
            </div>

            {cart.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center border border-dashed border-slate-200 rounded-xl">
                {t.billing.emptyCart}
              </p>
            ) : (
              <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                {cart.map((row) => (
                  <div key={row.product.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-900 truncate">{row.product.name}</p>
                      <p className="font-mono-tabular text-xs text-slate-500">
                        {currency}{row.product.selling_price.toFixed(2)} × {row.quantity}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateCartQty(row.product.id, -1)}
                        className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center hover:bg-slate-100"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="font-mono-tabular text-sm font-bold w-6 text-center">{row.quantity}</span>
                      <button
                        type="button"
                        onClick={() => updateCartQty(row.product.id, 1)}
                        className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center hover:bg-slate-100"
                        aria-label="Increase quantity"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeCartRow(row.product.id)}
                        className="w-8 h-8 rounded-lg text-slate-400 hover:text-red-600 flex items-center justify-center"
                        aria-label="Remove item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="font-mono-tabular text-sm font-bold text-slate-900 w-20 text-right shrink-0">
                      {currency}{(row.product.selling_price * row.quantity).toFixed(2)}
                    </p>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t.billing.customerName}</label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder={t.billing.walkIn}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t.billing.customerPhone}</label>
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="+91 98765..."
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">{t.billing.paymentMethod}</label>
              <div className="grid grid-cols-3 gap-2">
                {(['Cash', 'UPI', 'Card'] as const).map((pm) => (
                  <button
                    key={pm}
                    type="button"
                    onClick={() => setPaymentMethod(pm)}
                    className={`h-10 rounded-xl border text-xs font-semibold transition-colors ${
                      paymentMethod === pm
                        ? 'bg-[#064E3B] text-white border-[#064E3B]'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {pm}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 pt-3 border-t border-slate-200 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>{t.billing.subtotal}</span>
                <span className="font-mono-tabular font-semibold">{currency}{subtotal.toFixed(2)}</span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>{t.billing.discount} ({currency})</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  className="w-24 h-8 px-2 text-right font-mono-tabular rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="flex justify-between items-baseline pt-2 border-t border-slate-200">
                <span className="font-display font-bold text-slate-900">{t.billing.total}</span>
                <span className="font-mono-tabular text-2xl font-extrabold text-emerald-900">
                  {currency}{grandTotal.toFixed(2)}
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={cart.length === 0 || submitting}
              className="w-full min-h-[48px] bg-[#064E3B] hover:bg-emerald-800 text-white text-sm font-semibold rounded-xl transition-colors disabled:opacity-50"
            >
              {submitting
                ? '...'
                : isOnline
                  ? t.billing.completeBill
                  : t.billing.saveOfflineBill}
            </button>
          </form>
        </div>
      ) : (
        /* Bill History */
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          {bills.length === 0 ? (
            <p className="text-sm text-slate-500 py-12 text-center">{t.dashboard.noBills}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">{t.billing.billNumber}</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">{t.billing.cashier}</th>
                    <th className="px-4 py-3">{t.billing.paymentMethod}</th>
                    <th className="px-4 py-3 text-right">{t.billing.total}</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bills.map((b) => (
                    <tr key={b.client_bill_id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono-tabular font-semibold text-slate-900">
                        <div>{b.bill_number}</div>
                        <div className="text-[11px] font-sans font-normal text-slate-500">
                          {b.created_at.slice(0, 16)} · {b.pending_sync ? t.billing.offlineBadge : t.billing.syncedBadge}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{b.customer_name}</td>
                      <td className="px-4 py-3 text-slate-600">{b.cashier_name}</td>
                      <td className="px-4 py-3 text-slate-600">{b.payment_method}</td>
                      <td className="px-4 py-3 text-right font-mono-tabular font-bold text-slate-900">
                        {currency}{Number(b.total_amount).toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setActiveReceipt(b)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          {t.billing.viewBill}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Printable Receipt Modal */}
      {activeReceipt && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full overflow-hidden shadow-2xl">
            <div className="no-print px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <span className="font-display font-bold text-sm text-slate-900">{activeReceipt.bill_number}</span>
              <button
                type="button"
                onClick={() => setActiveReceipt(null)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div id="zynqo-printable-receipt" className="p-6 text-slate-900 space-y-4">
              <div className="text-center border-b border-dashed border-slate-300 pb-4">
                <p className="font-display text-xl font-extrabold text-[#064E3B]">{store.name}</p>
                {store.address && <p className="text-xs text-slate-500 mt-0.5">{store.address}</p>}
                {store.phone && <p className="text-xs text-slate-500">Tel: {store.phone}</p>}
                {store.gst_number && <p className="font-mono-tabular text-[11px] text-slate-500 mt-0.5">GST: {store.gst_number}</p>}
              </div>

              <div className="text-xs space-y-1 text-slate-600">
                <div className="flex justify-between">
                  <span>{t.billing.billNumber}:</span>
                  <span className="font-mono-tabular font-semibold text-slate-900">{activeReceipt.bill_number}</span>
                </div>
                <div className="flex justify-between">
                  <span>Date:</span>
                  <span className="font-mono-tabular">{activeReceipt.created_at.slice(0, 19)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Customer:</span>
                  <span>{activeReceipt.customer_name}</span>
                </div>
                <div className="flex justify-between">
                  <span>{t.billing.cashier}:</span>
                  <span>{activeReceipt.cashier_name} ({activeReceipt.payment_method})</span>
                </div>
              </div>

              <div className="border-t border-b border-dashed border-slate-300 py-3">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-slate-500 border-b border-slate-200">
                      <th className="text-left pb-1.5">Item</th>
                      <th className="text-right pb-1.5">Qty</th>
                      <th className="text-right pb-1.5">Rate</th>
                      <th className="text-right pb-1.5">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeReceipt.items.map((item, idx) => (
                      <tr key={idx}>
                        <td className="py-1.5 pr-2 font-medium text-slate-900">{item.product_name}</td>
                        <td className="py-1.5 text-right font-mono-tabular">{item.quantity}</td>
                        <td className="py-1.5 text-right font-mono-tabular">{currency}{item.unit_price.toFixed(2)}</td>
                        <td className="py-1.5 text-right font-mono-tabular font-semibold">{currency}{item.line_total.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-1 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>{t.billing.subtotal}</span>
                  <span className="font-mono-tabular">{currency}{Number(activeReceipt.subtotal).toFixed(2)}</span>
                </div>
                {Number(activeReceipt.discount) > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>{t.billing.discount}</span>
                    <span className="font-mono-tabular">-{currency}{Number(activeReceipt.discount).toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between text-base font-bold text-slate-900 pt-1">
                  <span>{t.billing.total}</span>
                  <span className="font-mono-tabular">{currency}{Number(activeReceipt.total_amount).toFixed(2)}</span>
                </div>
              </div>

              <p className="text-center text-[11px] text-slate-500 pt-2">
                Thank you for shopping! · Powered by ZYNQO
              </p>
            </div>

            <div className="no-print px-5 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setActiveReceipt(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200 rounded-xl"
              >
                {t.billing.close}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 bg-[#064E3B] hover:bg-emerald-800 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                {t.billing.printReceipt}
              </button>
            </div>
          </div>
        </div>
      )}

      {scannerOpen && (
        <BarcodeScannerModal
          language={language}
          title={language === 'ta' ? 'பில்லில் சேர்க்க ஸ்கேன் செய்' : 'Scan Barcode to Add to Bill'}
          onDetected={(code) => {
            setScannerOpen(false);
            handleBarcodeAdd(code);
          }}
          onClose={() => setScannerOpen(false)}
        />
      )}
    </div>
  );
};
