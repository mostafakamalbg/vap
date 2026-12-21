import React, { useEffect, useMemo, useState } from 'react';
import { FileText, RefreshCw, TrendingUp, Wallet } from 'lucide-react';
import { useAgro } from '../../context/AgroContext';
import { getCompanyBranding } from '../../../shared/companyBranding';
import { readJsonResponse } from '../../utils/api';
import { formatBDNumber } from '../../utils/bengali';
import DealerTransactionPosting from '../DealerTransactionPosting';
import {
  getSessionCode,
  getSessionOrder,
  getInvoiceSessionForDate,
  mergeSessionOptions
} from '../../../shared/sessions';
import { useSessionCatalog } from '../../context/SessionCatalogContext';
import {
  canAccessHeadOfficeStock,
  DEFAULT_DEPOT_ID,
  DEPOTS,
  HEAD_OFFICE_DEPOT_ID,
  isValidDepotId
} from '../../../shared/depots';
import { isDataWriterRole, isLogisticOfficerRole } from '../../../shared/roles';
import { roundCurrency } from '../../../shared/invoiceTotals';
import { getChallanCounts } from '../../../shared/salesChallans';

const today = new Date().toISOString().slice(0, 10);
const currentMonth = today.slice(0, 7);
const currentYear = String(new Date().getFullYear());
const currentSession = getInvoiceSessionForDate(today);
const amount = (value) => `৳${formatBDNumber(value)}`;
const finiteAmount = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;
const officerKey = (invoice) => invoice.officerId || invoice.officerCode || invoice.officerName || 'unknown';
const dealerKey = (invoice) => invoice?.dealerId || invoice?.dealerCode || invoice?.dealerName || 'unknown';

async function requestCashInvoices(query) {
  return readJsonResponse(await fetch(`/api/cash-dashboard?${query}`, { cache: 'no-store' }));
}

export default function CashDashboard() {
  const { currentUser, selectedDepotId, dealers, officers } = useAgro();
  const { sessions: catalogSessions } = useSessionCatalog();
  const company = getCompanyBranding(currentUser);
  const canViewHeadOffice = canAccessHeadOfficeStock(currentUser?.role);
  const isLogistic = isLogisticOfficerRole(currentUser?.role);
  const canPostCashDue = isDataWriterRole(currentUser?.role);
  const initialDepotId = canViewHeadOffice && isValidDepotId(selectedDepotId)
    ? selectedDepotId
    : isValidDepotId(selectedDepotId) && selectedDepotId !== HEAD_OFFICE_DEPOT_ID
      ? selectedDepotId
      : DEFAULT_DEPOT_ID;
  const [period, setPeriod] = useState('session');
  const [value, setValue] = useState(() => getSessionCode(currentSession));
  const [depotId, setDepotId] = useState(initialDepotId);
  const [selectedProduct, setSelectedProduct] = useState('');
  const [selectedOfficer, setSelectedOfficer] = useState('');
  const [selectedDealer, setSelectedDealer] = useState('');
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshIndex, setRefreshIndex] = useState(0);

  const sessionOptions = useMemo(() => mergeSessionOptions(catalogSessions)
    .sort((left, right) => getSessionOrder(right.sessionCode) - getSessionOrder(left.sessionCode)),
  [catalogSessions]);
  const query = useMemo(() => {
    const params = new URLSearchParams({ period, value, depotId });
    if (period === 'session') params.set('sessionCode', value);
    return params.toString();
  }, [depotId, period, value]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const result = await requestCashInvoices(query);
        if (!Array.isArray(result?.invoices)) {
          throw new Error('ক্যাশ ইনভয়েসের তথ্য সঠিকভাবে পাওয়া যায়নি।');
        }
        if (!cancelled) setInvoices(result.invoices);
      } catch (requestError) {
        if (!cancelled) {
          setInvoices([]);
          setError(requestError.message);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [query, refreshIndex]);

  const productOptions = useMemo(() => {
    const options = new Map();
    invoices.forEach((invoice) => {
      (invoice.items || []).forEach((item) => {
        const key = item.productKey || item.productId || item.sku || item.productName;
        if (key && !options.has(key)) {
          options.set(key, {
            key,
            label: [item.productName, item.sku].filter(Boolean).join(' • ') || key
          });
        }
      });
    });
    return [...options.values()].sort((left, right) => left.label.localeCompare(right.label));
  }, [invoices]);

  const officerOptions = useMemo(() => {
    const officers = new Map();
    invoices.forEach((invoice) => {
      const key = officerKey(invoice);
      if (!officers.has(key)) {
        officers.set(key, {
          key,
          label: [
            invoice.officerName || 'অফিসার নির্ধারিত নয়',
            invoice.officerCode
          ].filter(Boolean).join(' • ')
        });
      }
    });
    return [...officers.values()].sort((left, right) => left.label.localeCompare(right.label));
  }, [invoices]);

  const dealerOptions = useMemo(() => {
    const options = new Map();
    if (Array.isArray(dealers)) {
      dealers.forEach((dealer) => {
        if (!dealer) return;
        const key = String(dealer.id || dealer.dealerId || dealer.code || dealer.shopName || dealer.name || '');
        if (key && !options.has(key)) {
          options.set(key, {
            key,
            label: dealer.shopName || dealer.name || 'ডিলার'
          });
        }
      });
    }
    invoices.forEach((invoice) => {
      const key = String(dealerKey(invoice));
      if (key !== 'unknown' && !options.has(key) && (invoice?.dealerName || invoice?.dealerCode)) {
        options.set(key, {
          key,
          label: invoice.dealerName || invoice.dealerCode
        });
      }
    });
    return [...options.values()].sort((left, right) => left.label.localeCompare(right.label));
  }, [dealers, invoices]);

  const filteredInvoices = useMemo(() => invoices.filter((invoice) => (
    (!selectedOfficer || officerKey(invoice) === selectedOfficer)
    && (!selectedDealer || String(dealerKey(invoice)) === selectedDealer)
    && (!selectedProduct || (invoice.items || []).some((item) => (
      (item.productKey || item.productId || item.sku || item.productName) === selectedProduct
    )))
  )), [invoices, selectedOfficer, selectedDealer, selectedProduct]);
  const challanCounts = getChallanCounts(filteredInvoices);

  const metrics = useMemo(() => filteredInvoices.reduce((summary, invoice) => ({
    sales: roundCurrency(summary.sales + finiteAmount(invoice.cashSales)),
    received: roundCurrency(summary.received + finiteAmount(invoice.received)),
    due: roundCurrency(summary.due + finiteAmount(invoice.unpaidCashDue))
  }), { sales: 0, received: 0, due: 0 }), [filteredInvoices]);

  const officerSales = useMemo(() => {
    const grouped = new Map();
    filteredInvoices.forEach((invoice) => {
      const key = officerKey(invoice);
      const group = grouped.get(key) || {
        key,
        name: invoice.officerName || 'অফিসার নির্ধারিত নয়',
        code: invoice.officerCode || '',
        invoices: [],
        sales: 0,
        received: 0,
        due: 0
      };
      group.invoices.push(invoice);
      group.sales = roundCurrency(group.sales + finiteAmount(invoice.cashSales));
      group.received = roundCurrency(group.received + finiteAmount(invoice.received));
      group.due = roundCurrency(group.due + finiteAmount(invoice.unpaidCashDue));
      grouped.set(key, group);
    });
    return [...grouped.values()]
      .map((group) => ({ ...group, ...getChallanCounts(group.invoices) }))
      .sort((left, right) => right.sales - left.sales);
  }, [filteredInvoices]);

  const submitCashInvoicePayment = async (form, invoice) => {
    const officePayment = form.entries.find((entry) => entry.paymentType === 'office_payment');
    await readJsonResponse(await fetch('/api/payments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        invoiceDuePayment: {
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          depotId: invoice.depotId,
          officerId: form.officerId,
          amount: Number(officePayment?.amount),
          dealerId: form.dealerId,
          session: form.session,
          sessionCode: form.sessionCode,
          paymentMethod: form.paymentMethod,
          reference: form.reference,
          receivedBy: form.receivedBy,
          note: form.note
        }
      })
    }));
    setRefreshIndex((index) => index + 1);
    return 'ক্যাশ ইনভয়েসের বকেয়া ও ডিলারের মূল লেজার একসঙ্গে হালনাগাদ হয়েছে।';
  };

  const setPeriodType = (nextPeriod) => {
    setPeriod(nextPeriod);
    if (nextPeriod === 'all') setValue('ALL');
    else if (nextPeriod === 'month') setValue(currentMonth);
    else if (nextPeriod === 'year') setValue(currentYear);
    else setValue(getSessionCode(currentSession));
    setSelectedProduct('');
    setSelectedOfficer('');
    setSelectedDealer('');
  };

  const depots = DEPOTS.filter(({ id }) => (
    id !== HEAD_OFFICE_DEPOT_ID || canViewHeadOffice
  ));
  const years = [...new Set([
    currentYear,
    ...sessionOptions.map((option) => option.label.match(/\d{4}/)?.[0]).filter(Boolean)
  ])].sort().reverse();

  return (
    <main className="cash-dashboard min-w-0 mx-auto max-w-[96rem] space-y-6 px-4 py-8">
      <header className="flex flex-col justify-between gap-4 rounded-2xl bg-gradient-to-r from-emerald-950 to-emerald-700 p-6 text-white shadow-lg sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-200">{company.displayName}</p>
          <p className="text-[11px] text-emerald-100">{company.address} • {company.hotline}</p>
          <h1 className="mt-1 text-2xl font-black">ক্যাশ ড্যাশবোর্ড</h1>
          <p className="mt-1 text-sm text-emerald-100">শুধু বিদ্যমান ক্যাশ ইনভয়েস থেকে লাইভ সারাংশ</p>
        </div>
        <button
          type="button"
          onClick={() => setRefreshIndex((index) => index + 1)}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-white/10 px-4 py-2 text-sm font-bold hover:bg-white/20"
          aria-label="ক্যাশ ড্যাশবোর্ড রিফ্রেশ করুন"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> রিফ্রেশ
        </button>
      </header>

      {canPostCashDue && (
        <DealerTransactionPosting
          dealers={dealers}
          officers={officers}
          invoices={invoices}
          cashInvoices={invoices}
          requireCashInvoice
          onSubmit={submitCashInvoicePayment}
          submitLabel="ক্যাশ ইনভয়েসের পেমেন্ট পোস্ট করুন"
        />
      )}

      <section className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-6">
        <label className="text-xs font-bold text-slate-600">
          সময়সীমা
          <select
            value={period}
            onChange={(event) => setPeriodType(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="month">মাসিক</option>
            <option value="session">সেশন</option>
            <option value="year">ইয়ারলি</option>
            <option value="all">সকল সেশন</option>
          </select>
        </label>
        <label className="text-xs font-bold text-slate-600">
          {period === 'month' ? 'মাস' : period === 'year' ? 'বছর' : period === 'all' ? 'সময়সীমা' : 'সেশন'}
          {period === 'month' ? (
            <input
              type="month"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          ) : period === 'year' ? (
            <select
              value={value}
              onChange={(event) => setValue(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {years.map((year) => <option key={year} value={year}>{year}</option>)}
            </select>
          ) : period === 'session' ? (
            <select
              value={value}
              onChange={(event) => setValue(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {sessionOptions.map((option) => (
                <option key={option.sessionCode} value={option.sessionCode}>{option.label}</option>
              ))}
            </select>
          ) : (
            <span className="mt-1 block rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">সকল সেশন</span>
          )}
        </label>
        {!isLogistic && (
          <label className="text-xs font-bold text-slate-600">
            ডিপো
            <select
              value={depotId}
              onChange={(event) => setDepotId(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {depots.map((depot) => <option key={depot.id} value={depot.id}>{depot.name}</option>)}
            </select>
          </label>
        )}
        <label className="text-xs font-bold text-slate-600">
          পণ্য
          <select
            value={selectedProduct}
            onChange={(event) => setSelectedProduct(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">সকল পণ্য</option>
            {productOptions.map((product) => (
              <option key={product.key} value={product.key}>{product.label}</option>
            ))}
          </select>
        </label>
        <label className="text-xs font-bold text-slate-600">
          অফিসার
          <select
            value={selectedOfficer}
            onChange={(event) => setSelectedOfficer(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">সকল অফিসার</option>
            {officerOptions.map((officer) => (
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
            {dealerOptions.map((dealer) => (
              <option key={dealer.key} value={dealer.key}>{dealer.label}</option>
            ))}
          </select>
        </label>
      </section>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800">
          {error}
        </div>
      )}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          [
            'মোট বিক্রয় চালান',
            formatBDNumber(challanCounts.salesChallanCount),
            FileText,
            `মোট ফেরত চালান: ${formatBDNumber(challanCounts.returnChallanCount)}`
          ],
          ['ক্যাশ বিক্রয়', amount(metrics.sales), TrendingUp],
          ['প্রাপ্ত পেমেন্ট', amount(metrics.received), Wallet],
          ['অনাদায়ী ক্যাশ বকেয়া', amount(metrics.due), Wallet]
        ].map(([label, total, Icon, detail]) => (
          <article key={label} className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Icon className="h-5 w-5" />
            </span>
            <div>
              <p className="text-xs font-semibold text-slate-500">{label}</p>
              <p className="text-xl font-black text-slate-900">{loading ? '—' : total}</p>
              {detail && <p className="text-[11px] font-semibold text-slate-500">{loading ? 'মোট ফেরত চালান: 0' : detail}</p>}
            </div>
          </article>
        ))}
      </section>

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h2 className="text-sm font-black text-slate-800">অফিসার অনুযায়ী ক্যাশ বিক্রয়</h2>
          <p className="text-xs text-slate-500">নির্বাচিত ফিল্টারে থাকা ক্যাশ ইনভয়েসের ভিত্তিতে</p>
        </div>
        <div className="overflow-auto rounded-lg border border-slate-200">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs font-bold text-slate-600">
              <tr>
                <th className="px-3 py-2">অফিসার</th>
                <th className="px-3 py-2">মোট বিক্রয় চালান</th>
                <th className="px-3 py-2">ক্যাশ বিক্রয়</th>
                <th className="px-3 py-2">প্রাপ্ত</th>
                <th className="px-3 py-2">বকেয়া</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!loading && officerSales.map((officer) => (
                <tr key={officer.key}>
                  <td className="px-3 py-2 font-semibold">{officer.name}{officer.code ? ` (${officer.code})` : ''}</td>
                  <td className="px-3 py-2">
                    <p>{formatBDNumber(officer.salesChallanCount)}</p>
                    <p className="text-[10px] text-slate-500">মোট ফেরত চালান: {formatBDNumber(officer.returnChallanCount)}</p>
                  </td>
                  <td className="px-3 py-2">{amount(officer.sales)}</td>
                  <td className="px-3 py-2">{amount(officer.received)}</td>
                  <td className="px-3 py-2">{amount(officer.due)}</td>
                </tr>
              ))}
              {!loading && officerSales.length === 0 && (
                <tr><td colSpan="5" className="px-3 py-8 text-center text-slate-500">এই ফিল্টারে কোনো ক্যাশ ইনভয়েস নেই।</td></tr>
              )}
              {loading && (
                <tr><td colSpan="5" className="px-3 py-8 text-center text-slate-500">ক্যাশ ইনভয়েস লোড হচ্ছে...</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h2 className="text-sm font-black text-slate-800">ক্যাশ ইনভয়েস</h2>
          <p className="text-xs text-slate-500">পণ্য ফিল্টার ইনভয়েসে থাকা পণ্য অনুযায়ী; টাকার মান সংশ্লিষ্ট ইনভয়েসের পূর্ণ অঙ্ক।</p>
        </div>
        <div className="max-h-[36rem] overflow-auto rounded-lg border border-slate-200">
          <table className="min-w-full text-left text-sm">
            <thead className="sticky top-0 bg-slate-50 text-xs font-bold text-slate-600">
              <tr>
                <th className="px-3 py-2">ইনভয়েস নং</th>
                <th className="px-3 py-2">তারিখ</th>
                <th className="px-3 py-2">অফিসার</th>
                <th className="px-3 py-2">ডিলার</th>
                <th className="px-3 py-2">পণ্য</th>
                <th className="px-3 py-2">ক্যাশ বিক্রয়</th>
                <th className="px-3 py-2">প্রাপ্ত</th>
                <th className="px-3 py-2">বকেয়া</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!loading && filteredInvoices.map((invoice) => (
                <tr key={invoice.id || invoice.invoiceNumber}>
                  <td className="whitespace-nowrap px-3 py-2 font-semibold">{invoice.invoiceNumber}</td>
                  <td className="whitespace-nowrap px-3 py-2">{invoice.date}</td>
                  <td className="px-3 py-2">{invoice.officerName || 'অফিসার নির্ধারিত নয়'}{invoice.officerCode ? ` (${invoice.officerCode})` : ''}</td>
                  <td className="px-3 py-2">{invoice.dealerName || '—'}</td>
                  <td className="min-w-48 px-3 py-2">{(invoice.items || []).map((item) => item.productName).filter(Boolean).join(', ') || '—'}</td>
                  <td className="whitespace-nowrap px-3 py-2">{amount(invoice.cashSales)}</td>
                  <td className="whitespace-nowrap px-3 py-2">{amount(invoice.received)}</td>
                  <td className="whitespace-nowrap px-3 py-2">{amount(invoice.unpaidCashDue)}</td>
                </tr>
              ))}
              {!loading && filteredInvoices.length === 0 && (
                <tr><td colSpan="8" className="px-3 py-8 text-center text-slate-500">এই ফিল্টারে কোনো ক্যাশ ইনভয়েস নেই।</td></tr>
              )}
              {loading && (
                <tr><td colSpan="8" className="px-3 py-8 text-center text-slate-500">ক্যাশ ইনভয়েস লোড হচ্ছে...</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
