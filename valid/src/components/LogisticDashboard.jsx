import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Banknote,
  ClipboardList,
  Package,
  RefreshCw,
  ShieldAlert
} from 'lucide-react';
import {
  getLogisticsDepotSummary,
  getLogisticsKpis
} from '../../shared/logisticsKpis';
import { DEPOTS } from '../../shared/depots';
import { useAgro } from '../context/AgroContext';
import { getCompanyBranding } from '../../shared/companyBranding';
import { formatBDNumber, formatBDT } from '../utils/bengali';
import { readJsonResponse } from '../utils/api';
import SoldProductCartonSummary from './SoldProductCartonSummary';

const cards = [
  { key: 'stockInChallanCount', label: 'স্টক-ইন চালান', icon: ArrowDownToLine },
  { key: 'incomingPackages', label: 'মোট আগত কার্টুন/বস্তা', icon: Package, unit: 'কার্টুন/বস্তা' },
  { key: 'dispatchChallanCount', label: 'মোট বিক্রয় চালান', detailKey: 'returnChallanCount', icon: ClipboardList },
  { key: 'dispatchPackages', label: 'মোট পাঠানো কার্টুন/বস্তা', icon: ArrowUpFromLine, unit: 'কার্টুন/বস্তা' },
  { key: 'currentStockPackages', label: 'বর্তমান লাইভ স্টক', icon: Package, unit: 'কার্টুন/বস্তা' },
  { key: 'lowStockCount', label: 'স্বল্প স্টক (২০ বা কম)', icon: AlertTriangle, unit: 'আইটেম' },
  { key: 'pendingStockInCount', label: 'সুপার অ্যাডমিন অনুমোদনের অপেক্ষায়', icon: ShieldAlert, unit: 'অনুরোধ' },
  { key: 'fareAmount', label: 'রেকর্ডকৃত ভাড়া / Fare', icon: Banknote, currency: true }
];

async function requestJson(url) {
  return readJsonResponse(await fetch(url, { cache: 'no-store' }));
}

export default function LogisticDashboard({ onNavigate }) {
  const {
    products,
    currentUser,
    depotInvoices: invoices,
    selectedDepotId,
    dealers,
    depotStockInLogs: stockInLogs,
    depotPayments: payments,
    refreshSharedRecords
  } = useAgro();
  const company = getCompanyBranding(currentUser);
  const safeInvoices = Array.isArray(invoices) ? invoices : [];
  const [pendingStockInCount, setPendingStockInCount] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const kpis = useMemo(() => getLogisticsKpis({
    products,
    stockInLogs,
    invoices: safeInvoices,
    payments,
    depotId: selectedDepotId
  }), [payments, products, safeInvoices, selectedDepotId, stockInLogs]);
  const depotSummary = useMemo(() => getLogisticsDepotSummary({
    invoices: safeInvoices,
    payments,
    depotId: selectedDepotId
  }), [payments, safeInvoices, selectedDepotId]);
  const depotName = DEPOTS.find((depot) => depot.id === selectedDepotId)?.name
    || 'ডিপো স্কোপ পাওয়া যায়নি';

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [, summary] = await Promise.all([
        Promise.all(['products', 'stockInLogs', 'invoices', 'payments']
          .map((type) => refreshSharedRecords(type))),
        requestJson('/api/approvals?summary=stock-in-pending')
      ]);
      const count = Number(summary?.pendingStockInCount);
      if (!Number.isSafeInteger(count) || count < 0) {
        throw new Error('অপেক্ষমাণ অনুমোদনের সংখ্যা সঠিকভাবে পাওয়া যায়নি।');
      }
      setPendingStockInCount(count);
      setError('');
    } catch (requestError) {
      setError(requestError.message || 'লজিস্টিক ড্যাশবোর্ড হালনাগাদ করা যায়নি।');
    } finally {
      setLoading(false);
    }
  }, [refreshSharedRecords]);

  useEffect(() => {
    refresh();
    const intervalId = window.setInterval(refresh, 30000);
    return () => window.clearInterval(intervalId);
  }, [refresh]);

  const values = { ...kpis, pendingStockInCount };

  return (
    <main className="logistic-dashboard min-w-0 mx-auto max-w-7xl space-y-6 px-4 py-8">
      <header className="flex flex-col justify-between gap-4 rounded-2xl bg-gradient-to-r from-slate-950 to-emerald-800 p-6 text-white shadow-lg sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-200">{company.displayName}</p>
          <p className="text-[11px] text-emerald-100">{company.address} • {company.hotline}</p>
          <h1 className="mt-1 text-2xl font-black">লজিস্টিক অপারেশন ড্যাশবোর্ড</h1>
          <p className="mt-1 text-sm text-emerald-100">লাইভ স্টক, স্টক-ইন/আউট চালান, অনুমোদন ও ভাড়া সারাংশ</p>
        </div>
        <button
          type="button"
          onClick={refresh}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-white/10 px-4 py-2 text-sm font-bold hover:bg-white/20 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> হালনাগাদ
        </button>
      </header>

      {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm font-semibold text-rose-700">{error}</p>}

      <section aria-label="লজিস্টিক KPI" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(({ key, label, detailKey, icon: Icon, unit, currency }) => {
          const value = values[key];
          const detail = detailKey
            ? `মোট ফেরত চালান: ${formatBDNumber(values[detailKey] ?? 0)}`
            : '';
          const stockBreakdown = key === 'currentStockPackages'
            ? `স্টক-ইন ${formatBDNumber(values.incomingPackages)} + ফেরত ${formatBDNumber(values.returnPackages)} − বিক্রয় ${formatBDNumber(values.dispatchPackages)} − ফ্যাক্টরি ফেরত ${formatBDNumber(values.depotFactoryReturnPackages)} = ${formatBDNumber(value ?? 0)}`
            : '';
          const displayValue = value == null
            ? loading ? 'লোড হচ্ছে…' : '—'
            : currency
              ? formatBDT(value)
              : `${formatBDNumber(value)}${unit ? ` ${unit}` : ''}`;
          return (
            <article
              key={key}
              title={stockBreakdown || undefined}
              className="flex min-h-28 items-center gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <Icon className="h-5 w-5" />
              </span>
              <div>
                <p className="text-xs font-semibold text-slate-500">{label}</p>
                <p className="mt-1 text-xl font-black text-slate-900">{displayValue}</p>
                {detail && <p className="text-[11px] font-semibold text-slate-500">{detail}</p>}
                {stockBreakdown && <p className="mt-1 text-[10px] font-semibold text-slate-500">{stockBreakdown}</p>}
              </div>
            </article>
          );
        })}
      </section>

      <section aria-label="ডিপোর সংক্ষিপ্ত হিসাব" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-black text-slate-900">ওই ডিপোর সংক্ষিপ্ত হিসাব</h2>
          <p className="text-xs font-semibold text-slate-500">{depotName}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ['মোট সেলস (Sales)', depotSummary.salesAmount],
            ['মোট কালেকশন / পেমেন্ট (Collection)', depotSummary.collectionAmount],
            ['মোট খরচ / ভাড়া (Expense / Fare)', depotSummary.expenseAmount],
            ['নেট বকেয়া / ব্যালেন্স (Net Due / Balance)', depotSummary.netDue]
          ].map(([label, amount]) => (
            <article key={label} className="rounded-lg bg-slate-50 px-4 py-3">
              <p className="text-xs font-semibold text-slate-500">{label}</p>
              <p className="mt-1 text-lg font-black text-slate-900">{formatBDT(amount)}</p>
            </article>
          ))}
        </div>
        <p className="mt-3 text-[11px] text-slate-500">নিট বকেয়া = সেলস − ফেরত − কালেকশন</p>
      </section>

      <SoldProductCartonSummary
        invoices={safeInvoices}
        products={products}
        dealers={dealers}
      />

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => onNavigate?.('inventory')} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-800">
          স্টক ও স্টক-ইন চালান
        </button>
        <button type="button" onClick={() => onNavigate?.('admin-access')} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50">
          পেমেন্ট ও অর্ডার পর্যালোচনা
        </button>
      </div>
    </main>
  );
}
