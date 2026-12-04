import React, { useEffect, useMemo, useState } from 'react';
import { Camera, Send } from 'lucide-react';
import {
  LEDGER_PAYMENT_TYPES,
  PAYMENT_METHODS
} from '../../shared/paymentMethods';
import {
  getBangladeshBusinessDate,
  getInvoiceSessionsForDealer,
  getInvoiceSessionForDate
} from '../../shared/sessions';
import { getCashInvoiceDue, isCashInvoice } from '../../shared/cashInvoiceDue';
import { readImageFile } from '../utils/imageUpload';

const createEntries = () => LEDGER_PAYMENT_TYPES.map(({ value }) => ({
  paymentType: value,
  amount: '0'
}));

function getOfficerId(officer) {
  return String(officer?.id || officer?.officerId || '');
}

export default function OfficerPaymentSubmission({ dealers, officer, invoices = [] }) {
  const [form, setForm] = useState(() => {
    const date = getBangladeshBusinessDate();
    return {
      date,
      session: getInvoiceSessionForDate(date),
      dealerId: '',
      officerId: getOfficerId(officer),
      companyReceivedAmount: '0',
      commissionAmount: '0',
      entries: createEntries(),
      paymentMethod: 'cash',
      reference: '',
      receivedBy: 'ক্যাশিয়ার, নিশিন্দারা বগুড়া',
      note: '',
      proofDataUrl: ''
    };
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const officerId = getOfficerId(officer);
  const invoiceSessions = useMemo(
    () => getInvoiceSessionsForDealer(invoices, form.dealerId),
    [invoices, form.dealerId]
  );
  const cashInvoices = useMemo(() => {
    const selectedDealer = dealers.find((dealer) => String(dealer.id) === form.dealerId);
    const dealerAliases = new Set([
      selectedDealer?.id,
      selectedDealer?.code,
      selectedDealer?.shopName
    ].map((value) => String(value || '').trim().toLowerCase()).filter(Boolean));
    return invoices
      .filter(isCashInvoice)
      .filter((invoice) => !form.dealerId || [
        invoice.dealerId,
        invoice.dealerCode,
        invoice.dealerName
      ].some((value) => dealerAliases.has(String(value || '').trim().toLowerCase())))
      .map((invoice) => ({
        ...invoice,
        cashDue: getCashInvoiceDue(invoice)
      }))
      .sort((left, right) => (
        String(right.date || '').localeCompare(String(left.date || ''))
        || String(right.invoiceNo || right.id || '').localeCompare(String(left.invoiceNo || left.id || ''))
      ));
  }, [dealers, form.dealerId, invoices]);
  const hasPositiveEntry = Number(form.companyReceivedAmount) > 0
    || Number(form.commissionAmount) > 0
    || form.entries.some((entry) => Number(entry.amount) > 0);

  useEffect(() => {
    setForm((previous) => ({
      ...previous,
      officerId,
      ...(invoiceSessions.includes(previous.session)
        ? {}
        : {
          session: invoiceSessions.includes(getInvoiceSessionForDate(previous.date))
            ? getInvoiceSessionForDate(previous.date)
            : invoiceSessions[0] || ''
        })
    }));
  }, [invoiceSessions, officerId]);

  const update = (field, value) => setForm((previous) => ({ ...previous, [field]: value }));

  const chooseProof = async (event) => {
    setError('');
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      update('proofDataUrl', await readImageFile(file));
    } catch (uploadError) {
      update('proofDataUrl', '');
      setError(uploadError.message);
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/officer-payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          companyReceivedAmount: Number(form.companyReceivedAmount) || 0,
          commissionAmount: Number(form.commissionAmount) || 0
        })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'পেমেন্ট জমা করা যায়নি।');
      setMessage(result.message);
      setForm((previous) => ({
        ...previous,
        dealerId: '',
        session: '',
        companyReceivedAmount: '0',
        commissionAmount: '0',
        entries: createEntries(),
        reference: '',
        note: '',
        proofDataUrl: ''
      }));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-blue-200 bg-white p-5 shadow-sm">
      <div>
        <h2 className="font-black text-slate-900">টাকা জমা দিন</h2>
        <p className="mt-1 text-xs text-slate-500">
          কোম্পানিতে জমা ও কমিশন/ছাড় আলাদা করে দিন; ডিস্ট্রিবিউশন অফিসার, অ্যাডমিন বা সুপার অ্যাডমিন অনুমোদনের পরেই লেজারে যোগ হবে{officer?.name ? ` • ${officer.name}` : ''}।
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="block text-xs font-semibold text-slate-600">তারিখ
          <input
            required
            type="date"
            value={form.date}
            onChange={(event) => {
              const date = event.target.value;
              const dateSession = getInvoiceSessionForDate(date);
              update('date', date);
              if (invoiceSessions.includes(dateSession)) update('session', dateSession);
            }}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm"
          />
        </label>
        <label className="block text-xs font-semibold text-slate-600">সেশন *
          <select
            required
            disabled={!invoiceSessions.length}
            value={form.session}
            onChange={(event) => update('session', event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm disabled:bg-slate-100"
          >
            <option value="">{form.dealerId ? 'এই ডিলারের ইনভয়েস সেশন নেই' : 'আগে ডিলার নির্বাচন করুন'}</option>
            {invoiceSessions.map((session) => <option key={session} value={session}>{session}</option>)}
          </select>
        </label>

        <label className="block text-xs font-semibold text-slate-600">ডিলার নির্বাচন
          <select
            required
            value={form.dealerId}
            onChange={(event) => update('dealerId', event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-semibold"
          >
            <option value="">ডিলার নির্বাচন করুন</option>
            {dealers.map((dealer) => (
              <option key={dealer.id} value={dealer.id}>{dealer.shopName}</option>
            ))}
          </select>
        </label>
        <label className="block text-xs font-semibold text-slate-600">দায়িত্বপ্রাপ্ত অফিসার
          <select
            required
            value={form.officerId}
            onChange={(event) => update('officerId', event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm"
          >
            <option value="">অফিসার নির্বাচন করুন</option>
            {officer && (
              <option value={officerId}>
                {officer.code || officer.officerCode || ''} • {officer.name || officer.officerName || ''}
                {officer.designation ? ` • ${officer.designation}` : ''}
              </option>
            )}
          </select>
        </label>
      </div>

      <div className="grid gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 sm:grid-cols-2">
        <label className="block text-xs font-semibold text-slate-700">কোম্পানি পাবে / জমা
          <input
            type="number"
            min="0"
            step="1"
            value={form.companyReceivedAmount}
            onChange={(event) => update('companyReceivedAmount', event.target.value)}
            className="mt-1 w-full rounded border border-emerald-300 bg-white p-2 text-sm font-bold"
          />
        </label>
        <label className="block text-xs font-semibold text-slate-700">কমিশন / ছাড়
          <input
            type="number"
            min="0"
            step="1"
            value={form.commissionAmount}
            onChange={(event) => update('commissionAmount', event.target.value)}
            className="mt-1 w-full rounded border border-emerald-300 bg-white p-2 text-sm font-bold"
          />
        </label>
      </div>

      <div className="space-y-2 rounded-lg border border-slate-200 p-3">
        <p className="text-xs font-bold text-slate-700">পেমেন্ট / আয়-ব্যয়ের খাত</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {form.entries.map((entry, index) => (
            <label key={entry.paymentType} className="text-xs font-semibold text-slate-600">
              {LEDGER_PAYMENT_TYPES.find((type) => type.value === entry.paymentType)?.label}
              <input
                type="number"
                min="0"
                step="1"
                required
                value={entry.amount}
                onChange={(event) => setForm((previous) => ({
                  ...previous,
                  entries: previous.entries.map((row, rowIndex) => (
                    rowIndex === index ? { ...row, amount: event.target.value } : row
                  ))
                }))}
                className="mt-1 w-full rounded border border-slate-300 bg-white p-2 font-bold"
              />
            </label>
          ))}
        </div>
        <p className="text-[11px] text-slate-500">প্রয়োজন নেই এমন খাত ০ রাখুন; শুধু শূন্যের বেশি পরিমাণ পোস্ট হবে।</p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <fieldset>
          <legend className="mb-1 block text-xs font-semibold text-slate-600">পেমেন্ট মেথড</legend>
          <div className="grid gap-1.5">
            {PAYMENT_METHODS.map((method) => (
              <label
                key={method.value}
                className={`flex cursor-pointer items-center gap-2 rounded border px-2 py-1.5 text-xs font-semibold ${
                  form.paymentMethod === method.value
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                <input
                  type="radio"
                  name="officerLedgerPaymentMethod"
                  value={method.value}
                  checked={form.paymentMethod === method.value}
                  onChange={(event) => update('paymentMethod', event.target.value)}
                  className="accent-emerald-700"
                />
                {method.label}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="block text-xs font-semibold text-slate-600">মানি রসিদ / চেক / ট্রানজেকশন নং
          <input
            value={form.reference}
            onChange={(event) => update('reference', event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm"
          />
        </label>
      </div>

      <label className="block text-xs font-semibold text-slate-600">রিসিভ করেছেন
        <input
          value={form.receivedBy}
          onChange={(event) => update('receivedBy', event.target.value)}
          className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm"
        />
      </label>
      <label className="block text-xs font-semibold text-slate-600">মন্তব্য / নোট
        <input
          placeholder="যেমন: ইসলামী ব্যাংক বগুড়া শাখায় জমা"
          value={form.note}
          onChange={(event) => update('note', event.target.value)}
          className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm"
        />
      </label>

      <label className="block text-xs font-semibold text-slate-600">রসিদ / পেমেন্টের ছবি (ঐচ্ছিক, সর্বোচ্চ ১.৫ এমবি)
        <span className="mt-1 flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2">
          <Camera className="h-4 w-4 text-slate-500" />
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={chooseProof} className="w-full text-xs" />
        </span>
      </label>
      {form.proofDataUrl && <img src={form.proofDataUrl} alt="পেমেন্টের প্রমাণ" className="h-28 rounded-lg object-cover" />}
      {form.dealerId && !invoiceSessions.length && <p className="text-xs font-semibold text-amber-700">নির্বাচিত ডিলারের কোনো ইনভয়েস পাওয়া যায়নি; ইনভয়েস থাকা সেশন ছাড়া পেমেন্ট জমা দেওয়া যাবে না।</p>}
      {error && <p role="alert" className="rounded-lg bg-rose-50 p-2 text-xs font-semibold text-rose-700">{error}</p>}
      {message && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-xs font-semibold text-emerald-800">{message}</p>}
      <button
        disabled={busy || !dealers.length || !officerId || !form.dealerId || !form.session || !hasPositiveEntry}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
      >
        <Send className="h-4 w-4" /> {busy ? 'জমা হচ্ছে…' : 'অনুমোদনের জন্য জমা দিন'}
      </button>
      <section className="space-y-2 border-t border-slate-200 pt-4">
        <div>
          <h3 className="text-sm font-black text-slate-900">ক্যাশ ইনভয়েস</h3>
          <p className="text-[11px] text-slate-500">নির্বাচিত ডিলারের ক্যাশ ইনভয়েস নম্বর ও অবশিষ্ট বকেয়া</p>
        </div>
        <div className="max-h-64 overflow-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[440px] text-left text-xs">
            <thead className="sticky top-0 bg-slate-100 text-slate-600">
              <tr>
                <th className="px-3 py-2">ইনভয়েস নং</th>
                <th className="px-3 py-2">ধরন</th>
                <th className="px-3 py-2 text-right">অবশিষ্ট বকেয়া</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {cashInvoices.map((invoice) => (
                <tr key={invoice.id || invoice.invoiceNo}>
                  <td className="px-3 py-2 font-semibold">{invoice.invoiceNo || invoice.id}</td>
                  <td className="px-3 py-2">ক্যাশ ইনভয়েস</td>
                  <td className="px-3 py-2 text-right font-bold">
                    ৳{Number(invoice.cashDue).toLocaleString('bn-BD')}
                  </td>
                </tr>
              ))}
              {!cashInvoices.length && (
                <tr>
                  <td colSpan="3" className="px-3 py-5 text-center text-slate-500">
                    {form.dealerId ? 'নির্বাচিত ডিলারের কোনো ক্যাশ ইনভয়েস নেই।' : 'ক্যাশ ইনভয়েস দেখতে ডিলার নির্বাচন করুন।'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </form>
  );
}
