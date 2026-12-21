import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Banknote,
  Building2,
  ClipboardList,
  Package,
  Percent,
  RefreshCw,
  Target,
  TrendingUp,
  Wallet
} from 'lucide-react';
import {
  getLogisticsDepotSummary,
  getLogisticsKpis
} from '../../shared/logisticsKpis';
import { DEPOTS, getProductsForDepot, isValidDepotId, resolveRecordDepotId } from '../../shared/depots';
import { getAssignedLogisticDepotId, getLogisticOfficerReport } from '../../shared/logisticOfficerReport';
import { getInvoiceSessionForDate, INVOICE_SESSIONS } from '../../shared/sessions';
import { useAgro } from '../context/AgroContext';
import { getCompanyBranding } from '../../shared/companyBranding';
import { formatBDNumber, formatBDT } from '../utils/bengali';
import SoldProductCartonSummary from './SoldProductCartonSummary';

const cards = [
  { key: 'stockInChallanCount', label: 'স্টক-ইন চালান', icon: ArrowDownToLine },
  { key: 'incomingPackages', label: 'মোট আগত কার্টুন/বস্তা', icon: Package, unit: 'কার্টুন/বস্তা' },
  { key: 'dispatchChallanCount', label: 'মোট বিক্রয় চালান', detailKey: 'returnChallanCount', icon: ClipboardList },
  { key: 'dispatchPackages', label: 'মোট পাঠানো কার্টুন/বস্তা', icon: ArrowUpFromLine, unit: 'কার্টুন/বস্তা' },
  { key: 'currentStockPackages', label: 'বর্তমান লাইভ স্টক', icon: Package, unit: 'কার্টুন/বস্তা' },
  { key: 'lowStockCount', label: 'স্বল্প স্টক (২০ বা কম)', icon: AlertTriangle, unit: 'আইটেম' },
  { key: 'fareAmount', label: 'রেকর্ডকৃত ভাড়া / Fare', icon: Banknote, currency: true }
];

const currentDate = new Date().toISOString().slice(0, 10);
const currentMonth = currentDate.slice(0, 7);
const currentYear = currentDate.slice(0, 4);
const sessionOptions = INVOICE_SESSIONS.map((session) => ({ sessionCode: session, label: session }));
const formatAmount = (value) => formatBDT(Number.isFinite(Number(value)) ? Number(value) : 0);
const percentage = (numerator, denominator) => (
  Number.isFinite(Number(numerator))
  && Number.isFinite(Number(denominator))
  && Number(denominator) !== 0
    ? Math.round(Number(numerator) / Number(denominator) * 100)
    : 0
);

function ReportMetricCard({ label, value, icon: Icon, detail }) {
  return (
    <article className="flex min-h-24 items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
        <Icon className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <p className="text-xs font-semibold text-slate-500">{label}</p>
        <p className="break-words text-lg font-black text-slate-900">{value}</p>
        {detail && <p className="text-[11px] font-semibold text-slate-500">{detail}</p>}
      </div>
    </article>
  );
}

export default function LogisticDashboard({ onNavigate }) {
  const {
    products: scopedProducts,
    allProducts,
    currentUser,
    officers,
    invoices: allInvoices,
    payments: allPayments,
    stockInLogs: allStockInLogs,
    dealers,
    refreshSharedRecords
  } = useAgro();
  const company = getCompanyBranding(currentUser);
  const assignedDepotId = useMemo(
    () => getAssignedLogisticDepotId(currentUser),
    [currentUser]
  );
  const safeInvoices = Array.isArray(allInvoices) ? allInvoices : [];
  const safePayments = Array.isArray(allPayments) ? allPayments : [];
  const safeStockInLogs = Array.isArray(allStockInLogs) ? allStockInLogs : [];
  const assignedProducts = useMemo(() => (
    isValidDepotId(assignedDepotId)
      ? getProductsForDepot(
          Array.isArray(allProducts) ? allProducts : scopedProducts,
          safeInvoices,
          safeStockInLogs,
          assignedDepotId
        )
      : []
  ), [allProducts, assignedDepotId, safeInvoices, safeStockInLogs, scopedProducts]);
  const depotStockInLogs = useMemo(() => (
    assignedDepotId
      ? safeStockInLogs.filter((entry) => resolveRecordDepotId(entry) === assignedDepotId)
      : []
  ), [assignedDepotId, safeStockInLogs]);
  const scopedDealers = useMemo(() => (
    assignedDepotId
      ? (Array.isArray(dealers) ? dealers : [])
        .filter((dealer) => resolveRecordDepotId(dealer) === assignedDepotId)
      : []
  ), [assignedDepotId, dealers]);
  const [period, setPeriod] = useState('all');
  const [value, setValue] = useState('ALL');
  const [startSession, setStartSession] = useState(() => getInvoiceSessionForDate(currentDate));
  const [endSession, setEndSession] = useState(() => getInvoiceSessionForDate(currentDate));
  const [startDate, setStartDate] = useState(`${currentYear}-01-01`);
  const [endDate, setEndDate] = useState(currentDate);
  const [selectedOfficer, setSelectedOfficer] = useState('');
  const [selectedDealer, setSelectedDealer] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const report = useMemo(() => getLogisticOfficerReport({
    depotId: assignedDepotId,
    invoices: safeInvoices,
    payments: safePayments,
    officers: Array.isArray(officers) ? officers : [],
    dealers: Array.isArray(dealers) ? dealers : [],
    period,
    value,
    startSession,
    endSession,
    startDate,
    endDate,
    selectedOfficer,
    selectedDealer
  }), [
    assignedDepotId,
    dealers,
    endDate,
    endSession,
    period,
    safeInvoices,
    safePayments,
    selectedDealer,
    selectedOfficer,
    officers,
    startDate,
    startSession,
    value
  ]);
  const reportInvoices = report.invoices;
  const reportPayments = report.payments;
  const kpis = useMemo(() => getLogisticsKpis({
    products: assignedProducts,
    stockInLogs: depotStockInLogs,
    invoices: reportInvoices,
    payments: reportPayments,
    depotId: assignedDepotId
  }), [assignedDepotId, assignedProducts, depotStockInLogs, reportInvoices, reportPayments]);
  const depotSummary = useMemo(() => getLogisticsDepotSummary({
    invoices: reportInvoices,
    payments: reportPayments,
    depotId: assignedDepotId
  }), [assignedDepotId, reportInvoices, reportPayments]);
  const depotName = DEPOTS.find((depot) => depot.id === assignedDepotId)?.name
    || 'ডিপো নির্ধারিত নয়';

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      await Promise.all(['products', 'stockInLogs', 'invoices', 'payments']
        .map((type) => refreshSharedRecords(type)));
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

  const values = { ...kpis, fareAmount: report.summary.fare };

  const handlePeriodChange = (nextPeriod) => {
    setPeriod(nextPeriod);
    if (nextPeriod === 'all') setValue('ALL');
    else if (nextPeriod === 'month') setValue(currentMonth);
    else if (nextPeriod === 'year') setValue(currentYear);
    else if (nextPeriod === 'session') setValue(getInvoiceSessionForDate(currentDate));
    else if (nextPeriod === 'session-range') {
      const currentSession = getInvoiceSessionForDate(currentDate);
      setStartSession(currentSession);
      setEndSession(currentSession);
    } else if (nextPeriod === 'date-range') {
      setStartDate(`${currentYear}-01-01`);
      setEndDate(currentDate);
    }
    setSelectedOfficer('');
    setSelectedDealer('');
  };

  return (
    <main className="logistic-dashboard min-w-0 mx-auto max-w-7xl space-y-6 px-4 py-8">
      <header className="flex flex-col justify-between gap-4 rounded-2xl bg-gradient-to-r from-slate-950 to-emerald-800 p-6 text-white shadow-lg sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-200">{company.displayName}</p>
          <p className="text-[11px] text-emerald-100">{company.address} • {company.hotline}</p>
          <h1 className="mt-1 text-2xl font-black">লজিস্টিক অপারেশন ড্যাশবোর্ড</h1>
          <p className="mt-1 text-sm text-emerald-100">নির্ধারিত ডিপোর লাইভ স্টক, চালান ও আর্থিক প্রতিবেদন</p>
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

      {!isValidDepotId(assignedDepotId) && (
        <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-900">
          আপনার অ্যাকাউন্টে বৈধ নির্ধারিত ডিপো নেই। রিপোর্টে কোনো ডিপোর তথ্য দেখানো হচ্ছে না।
        </p>
      )}

      <section aria-label="রিপোর্ট ফিল্টার" className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 xl:grid-cols-4">
        <label className="text-xs font-bold text-slate-600">
          রিপোর্টের সময়সীমা
          <select
            value={period}
            onChange={(event) => handlePeriodChange(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="all">সকল সেশন</option>
            <option value="month">মাসিক রিপোর্ট</option>
            <option value="session">সেশন অনুযায়ী</option>
            <option value="year">বার্ষিক রিপোর্ট</option>
            <option value="session-range">সেশন থেকে সেশন</option>
            <option value="date-range">তারিখ অনুযায়ী</option>
          </select>
        </label>
        <label className="text-xs font-bold text-slate-600">
          {period === 'all' ? 'সময়সীমা' : period === 'month' ? 'মাস' : period === 'year' ? 'বছর' : period === 'session-range' ? 'শুরুর সেশন → শেষ সেশন' : period === 'date-range' ? 'শুরুর তারিখ → শেষ তারিখ' : 'সেশন'}
          {period === 'all' ? (
            <span className="mt-1 block rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">সকল সেশন</span>
          ) : period === 'session-range' ? (
            <div className="mt-1 grid grid-cols-2 gap-2">
              <select value={startSession} onChange={(event) => setStartSession(event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs">
                {sessionOptions.map((option) => <option key={option.sessionCode} value={option.sessionCode}>{option.label}</option>)}
              </select>
              <select value={endSession} onChange={(event) => setEndSession(event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs">
                {sessionOptions.map((option) => <option key={option.sessionCode} value={option.sessionCode}>{option.label}</option>)}
              </select>
            </div>
          ) : period === 'date-range' ? (
            <div className="mt-1 grid grid-cols-2 gap-2">
              <input type="date" value={startDate} max={endDate} onChange={(event) => setStartDate(event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs" />
              <input type="date" value={endDate} min={startDate} onChange={(event) => setEndDate(event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs" />
            </div>
          ) : period === 'month' ? (
            <input type="month" min="2025-07" value={value} onChange={(event) => setValue(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
          ) : period === 'year' ? (
            <select value={value} onChange={(event) => setValue(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              {[...new Set([currentYear, ...sessionOptions.map((option) => option.label.match(/\d{4}/)?.[0]).filter(Boolean)])]
                .sort().reverse().map((year) => <option key={year} value={year}>{year}</option>)}
            </select>
          ) : (
            <select value={value} onChange={(event) => setValue(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              {sessionOptions.map((option) => <option key={option.sessionCode} value={option.sessionCode}>{option.label}</option>)}
            </select>
          )}
        </label>
        <label className="text-xs font-bold text-slate-600">
          অফিসার
          <select
            value={selectedOfficer}
            onChange={(event) => {
              setSelectedOfficer(event.target.value);
              setSelectedDealer('');
            }}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">সকল অফিসার</option>
            {report.officerOptions.map((officer) => (
              <option key={officer.key} value={officer.key}>{officer.label}</option>
            ))}
          </select>
        </label>
        <label className="text-xs font-bold text-slate-600">
          ডিলার
          <select
            value={selectedDealer}
            onChange={(event) => setSelectedDealer(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">সব ডিলার</option>
            {report.dealerOptions.map((dealer) => (
              <option key={dealer.key} value={dealer.key}>{dealer.label}</option>
            ))}
          </select>
        </label>
      </section>

      <section aria-label="লজিস্টিক অফিসার রিপোর্ট" className="space-y-5">
        <div>
          <h2 className="mb-2 text-sm font-black text-slate-800">টার্গেট সারসংক্ষেপ</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {report.targetSummaries.map((target) => (
              <ReportMetricCard
                key={target.key}
                label={target.label}
                value={formatAmount(target.target)}
                detail={`অর্জন: ${formatAmount(target.achievement)} • ${percentage(target.achievement, target.target)}%`}
                icon={Target}
              />
            ))}
          </div>
        </div>
        <div>
          <h2 className="mb-2 text-sm font-black text-slate-800">লেনদেন সারসংক্ষেপ</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <ReportMetricCard
              label="মোট বিক্রয় চালান"
              value={formatBDNumber(report.summary.salesChallanCount)}
              detail={`মোট ফেরত চালান: ${formatBDNumber(report.summary.returnChallanCount)}`}
              icon={ClipboardList}
            />
            <ReportMetricCard label="মোট বিক্রয় মূল্য" value={formatAmount(report.summary.salesAmount)} icon={TrendingUp} />
            <ReportMetricCard label="মোট ফেরত মূল্য" value={formatAmount(report.summary.returnAmount)} icon={TrendingUp} />
            <ReportMetricCard label="মোট নিট বিক্রয়" value={formatAmount(report.summary.totalNetSales)} icon={TrendingUp} />
            <ReportMetricCard label="মোট বকেয়া" value={formatAmount(report.summary.totalAmountDues)} icon={Wallet} />
          </div>
        </div>
        <div>
          <h2 className="mb-2 text-sm font-black text-slate-800">পেমেন্ট বিবরণ</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <ReportMetricCard label="অফিস পেমেন্ট" value={formatAmount(report.summary.officePayment)} icon={Building2} />
            <ReportMetricCard label="ভাড়া / Fare" value={formatAmount(report.summary.fare)} icon={TrendingUp} />
            <ReportMetricCard label="বেতন / Salary" value={formatAmount(report.summary.salary)} icon={Wallet} />
            <ReportMetricCard label="L/C খরচ" value={formatAmount(report.summary.lc)} icon={TrendingUp} />
            <ReportMetricCard label="মোট পেমেন্ট ও খরচ" value={formatAmount(report.summary.totalExpenses)} icon={Wallet} />
          </div>
        </div>
        <div>
          <h2 className="mb-2 text-sm font-black text-slate-800">পারফরম্যান্স ও খরচ সারাংশ</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <ReportMetricCard label="মোট কালেকশন" value={formatAmount(report.summary.totalReceivedAmount)} icon={Wallet} />
            <ReportMetricCard label="মোট কোম্পানি কালেকশন" value={formatAmount(report.summary.officePayment)} icon={Building2} />
            <ReportMetricCard label="সেলস পারফরম্যান্স %" value={`${percentage(report.summary.previousPlusNetSales, report.summary.target)}%`} icon={TrendingUp} />
            <ReportMetricCard label="কালেকশন পারফরম্যান্স %" value={`${percentage(report.summary.totalReceivedAmount, report.summary.previousPlusNetSales)}%`} icon={Percent} />
          </div>
        </div>
      </section>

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
        invoices={reportInvoices}
        products={assignedProducts}
        dealers={scopedDealers}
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
