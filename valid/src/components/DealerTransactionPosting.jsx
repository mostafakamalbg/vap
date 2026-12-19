import React, { useEffect, useMemo, useState } from 'react';
import { Camera, Send } from 'lucide-react';
import { LEDGER_PAYMENT_TYPES } from '../../shared/paymentMethods';
import {
  getBangladeshBusinessDate,
  getInvoiceSessionsForDealer,
  getInvoiceSessionForDate,
  getSessionCode,
  getSessionCodeForLabel,
  getSessionLabelForCode,
  mergeSessionOptions,
  normalizeSessionText
} from '../../shared/sessions';
import { getCashInvoiceDue, isCashInvoice } from '../../shared/cashInvoiceDue';
import { formatBDNumber } from '../utils/bengali';
import { readImageFile } from '../utils/imageUpload';
import { useAgro } from '../context/AgroContext';
import useCompanySettings from '../hooks/useCompanySettings';
import CustomFieldInputs from './admin/CustomFieldInputs';
import { useSessionCatalog } from '../context/SessionCatalogContext';

const createEntries = () => LEDGER_PAYMENT_TYPES.map(({ value }) => ({
  paymentType: value,
  amount: '0'
}));

function getOfficerId(officer) {
  return String(officer?.id || officer?.officerId || '');
}

function getInvoiceDue(invoice) {
  if (invoice?.unpaidCashDue != null) return Number(invoice.unpaidCashDue) || 0;
  if (invoice?.cashDue != null) return Number(invoice.cashDue) || 0;
  return getCashInvoiceDue(invoice);
}

export default function DealerTransactionPosting({
  dealers = [],
  officers = [],
  officer,
  invoices = [],
  cashInvoices: cashInvoiceRows,
  sessionOptions,
  initialDealerId = '',
  initialOfficerId = '',
  requireCashInvoice = false,
  onSubmit,
  submitLabel = 'পেমেন্ট পোস্ট করুন'
}) {
  const { currentUser } = useAgro();
  const { sessions: catalogSessions } = useSessionCatalog();
  const {
    settings: companySettings,
    loading: companySettingsLoading,
    error: companySettingsError
  } = useCompanySettings(currentUser?.companyId || 'valid-agro');
  const [form, setForm] = useState(() => {
    const date = getBangladeshBusinessDate();
    return {
      date,
      session: getInvoiceSessionForDate(date),
      sessionCode: getSessionCode(getInvoiceSessionForDate(date)),
      dealerId: initialDealerId,
      officerId: getOfficerId(officer) || initialOfficerId,
      entries: createEntries(),
      paymentMethod: 'cash',
      reference: '',
      receivedBy: 'ক্যাশিয়ার, নিশিন্দারা বগুড়া',
      note: '',
      customValues: {},
      proofDataUrl: '',
      cashInvoiceId: ''
    };
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const invoiceSessionOptions = useMemo(() => mergeSessionOptions(
    catalogSessions,
    sessionOptions || getInvoiceSessionsForDealer(invoices, form.dealerId)
  ), [catalogSessions, form.dealerId, invoices, sessionOptions]);
  const invoiceSessions = useMemo(
    () => invoiceSessionOptions.map((option) => option.label),
    [invoiceSessionOptions]
  );
  useEffect(() => {
    if (!companySettings.paymentMethods.some((method) => method.value === form.paymentMethod)) {
      setForm((previous) => ({
        ...previous,
        paymentMethod: companySettings.paymentMethods[0]?.value || 'cash'
      }));
    }
  }, [companySettings.paymentMethods, form.paymentMethod]);
  const cashInvoices = useMemo(() => {
    const selectedDealer = dealers.find((dealer) => String(dealer.id) === form.dealerId);
    const aliases = new Set([
      selectedDealer?.id,
      selectedDealer?.code,
      selectedDealer?.shopName
    ].map((value) => String(value || '').trim().toLowerCase()).filter(Boolean));
    const source = Array.isArray(cashInvoiceRows)
      ? cashInvoiceRows
      : invoices.filter(isCashInvoice);
    return source
      .filter((invoice) => !form.dealerId || [
        invoice.dealerId,
        invoice.dealerCode,
        invoice.dealerName
      ].some((value) => aliases.has(String(value || '').trim().toLowerCase())))
      .filter((invoice) => getInvoiceDue(invoice) > 0)
      .sort((left, right) => (
        String(right.date || '').localeCompare(String(left.date || ''))
        || String(right.invoiceNumber || right.invoiceNo || right.id || '')
          .localeCompare(String(left.invoiceNumber || left.invoiceNo || left.id || ''))
      ));
  }, [cashInvoiceRows, dealers, form.dealerId, invoices]);
  const selectedCashInvoice = cashInvoices.find((invoice) => (
    String(invoice.id || '') === form.cashInvoiceId
  ));
  const fixedOfficerId = getOfficerId(officer);
  const hasPositiveEntry = form.entries.some((entry) => Number(entry.amount) > 0);

  useEffect(() => {
    setForm((previous) => ({
      ...previous,
      officerId: fixedOfficerId || previous.officerId,
      ...(invoiceSessions.includes(previous.session)
        ? { sessionCode: getSessionCodeForLabel(previous.session, invoiceSessionOptions) }
        : {
          session: invoiceSessions.includes(getInvoiceSessionForDate(previous.date))
            ? getInvoiceSessionForDate(previous.date)
        : invoiceSessions[0] || '',
      sessionCode: getSessionCodeForLabel(
        invoiceSessions.includes(getInvoiceSessionForDate(previous.date))
          ? getInvoiceSessionForDate(previous.date)
          : invoiceSessions[0] || '',
        invoiceSessionOptions
      )
        })
    }));
  }, [fixedOfficerId, invoiceSessionOptions, invoiceSessions]);

  const update = (field, value) => setForm((previous) => ({ ...previous, [field]: value }));

  const chooseCashInvoice = (invoiceId) => {
    const invoice = cashInvoices.find((row) => String(row.id || '') === invoiceId);
    setForm((previous) => ({
      ...previous,
      cashInvoiceId: invoiceId,
      ...(invoice ? {
        dealerId: String(invoice.dealerId || previous.dealerId),
        session: normalizeSessionText(
          invoice.session || getInvoiceSessionForDate(invoice.date) || previous.session
        ),
        sessionCode: invoice.sessionCode || getSessionCodeForLabel(
          invoice.session || getInvoiceSessionForDate(invoice.date) || previous.session,
          invoiceSessionOptions
        ),
        officerId: String(invoice.officerId || previous.officerId)
      } : {})
    }));
  };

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
      if (companySettingsLoading || companySettingsError) {
        throw new Error(companySettingsError || 'কোম্পানির কাস্টম ফিল্ড লোড হওয়া পর্যন্ত অপেক্ষা করুন।');
      }
      if (form.cashInvoiceId && !selectedCashInvoice) {
        throw new Error('নির্বাচিত ক্যাশ ইনভয়েস আর পাওয়া যাচ্ছে না; তালিকা রিফ্রেশ করে নির্বাচন করুন।');
      }
      if (requireCashInvoice && !selectedCashInvoice) {
        throw new Error('পেমেন্ট পোস্ট করার জন্য একটি ক্যাশ ইনভয়েস নির্বাচন করুন।');
      }
      if (form.entries.some((entry) => (
        !Number.isFinite(Number(entry.amount)) || Number(entry.amount) < 0
      ))) {
        throw new Error('প্রতিটি পেমেন্টের পরিমাণ শূন্য বা তার বেশি দিন।');
      }
      if (!hasPositiveEntry) throw new Error('অন্তত একটি পেমেন্টের পরিমাণ শূন্যের বেশি দিন।');
      if (selectedCashInvoice) {
        const officePayment = form.entries.find((entry) => entry.paymentType === 'office_payment');
        const otherPayments = form.entries.filter((entry) => (
          entry.paymentType !== 'office_payment' && Number(entry.amount) > 0
        ));
        if (Number(officePayment?.amount) <= 0 || otherPayments.length) {
          throw new Error('ক্যাশ ইনভয়েসের বকেয়ায় শুধু অফিস পেমেন্টের পরিমাণ দিন।');
        }
        const invoiceSession = normalizeSessionText(
          selectedCashInvoice.session || getInvoiceSessionForDate(selectedCashInvoice.date)
        );
        if (normalizeSessionText(form.session) !== invoiceSession) {
          throw new Error('নির্বাচিত ক্যাশ ইনভয়েসের সেশন নির্বাচন করুন।');
        }
        if (Number(officePayment.amount) > getInvoiceDue(selectedCashInvoice)) {
          throw new Error('পেমেন্টের পরিমাণ ইনভয়েসের বকেয়ার চেয়ে বেশি হতে পারবে না।');
        }
      }
      const resultMessage = await onSubmit(form, selectedCashInvoice || null);
      setMessage(resultMessage || 'পেমেন্ট সফলভাবে জমা হয়েছে।');
      setForm((previous) => ({
        ...previous,
        entries: createEntries(),
        reference: '',
        note: '',
        customValues: {},
        proofDataUrl: '',
        cashInvoiceId: ''
      }));
    } catch (requestError) {
      setError(requestError.message || 'পেমেন্ট জমা করা যায়নি।');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-blue-200 bg-white p-5 shadow-sm">
      <div>
        <h2 className="font-black text-slate-900">ডিলার লেনদেন / আয়-ব্যয় পোস্টিং</h2>
        <p className="mt-1 text-xs text-slate-500">
          অফিস পেমেন্ট, বেতন, গাড়ি ভাড়া ও লেস কমিশন (LC) একই ফর্মে পোস্ট করুন।
          {officer?.name ? ` • ${officer.name}` : ''}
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
              setForm((previous) => ({
                ...previous,
                date,
                ...(invoiceSessions.includes(dateSession) ? {
                  session: dateSession,
                  sessionCode: getSessionCodeForLabel(dateSession, invoiceSessionOptions)
                } : {})
              }));
            }}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm"
          />
        </label>
        <label className="block text-xs font-semibold text-slate-600">সেশন *
          <select
            required
            disabled={!invoiceSessions.length}
            value={form.sessionCode || getSessionCodeForLabel(form.session, invoiceSessionOptions)}
            onChange={(event) => setForm((previous) => ({
              ...previous,
              session: getSessionLabelForCode(event.target.value, invoiceSessionOptions),
              sessionCode: event.target.value
            }))}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm disabled:bg-slate-100"
          >
            <option value="">{form.dealerId ? 'এই ডিলারের ইনভয়েস সেশন নেই' : 'আগে ডিলার নির্বাচন করুন'}</option>
            {invoiceSessionOptions.map((option) => <option key={option.sessionCode} value={option.sessionCode}>{option.label}</option>)}
          </select>
        </label>
        <label className="block text-xs font-semibold text-slate-600">ডিলার নির্বাচন
          <select
            required
            value={form.dealerId}
            onChange={(event) => setForm((previous) => ({
              ...previous,
              dealerId: event.target.value,
              cashInvoiceId: ''
            }))}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-semibold"
          >
            <option value="">ডিলার নির্বাচন করুন</option>
            {dealers.map((dealer) => (
              <option key={dealer.id} value={dealer.id}>{dealer.shopName}</option>
            ))}
          </select>
        </label>
        <label className="block text-xs font-semibold text-slate-600">দায়িত্বপ্রাপ্ত অফিসার
          {officer ? (
            <span className="mt-1 block rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm">
              {officer.code || officer.officerCode || ''} • {officer.name || officer.officerName || ''}
            </span>
          ) : (
            <select
              required
              value={form.officerId}
              onChange={(event) => update('officerId', event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm"
            >
              <option value="">অফিসার নির্বাচন করুন</option>
              {officers.map((item) => (
                <option key={item.id || item.officerId} value={item.id || item.officerId}>
                  {item.code || item.officerCode || ''} • {item.name || item.officerName || ''}
                </option>
              ))}
            </select>
          )}
        </label>
      </div>

      <label className="block text-xs font-semibold text-slate-600">ক্যাশ ইনভয়েস (ঐচ্ছিক)
        <select
          value={form.cashInvoiceId}
          onChange={(event) => chooseCashInvoice(event.target.value)}
          disabled={!form.dealerId || !cashInvoices.length}
          className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm disabled:bg-slate-100"
        >
          <option value="">{form.dealerId ? 'ক্যাশ ইনভয়েস নির্বাচন না করলে সাধারণ লেজার পোস্টিং' : 'আগে ডিলার নির্বাচন করুন'}</option>
          {cashInvoices.map((invoice) => (
            <option key={invoice.id} value={invoice.id}>
              {invoice.invoiceNumber || invoice.invoiceNo || invoice.id}
              {' • '}{normalizeSessionText(invoice.session || getInvoiceSessionForDate(invoice.date)) || 'সেশন নেই'}
              {' • বকেয়া ৳'}{formatBDNumber(getInvoiceDue(invoice))}
            </option>
          ))}
        </select>
      </label>
      {selectedCashInvoice && (
        <p className="rounded-lg bg-amber-50 p-2 text-xs font-semibold text-amber-800">
          ক্যাশ ইনভয়েস বকেয়া: ৳{formatBDNumber(getInvoiceDue(selectedCashInvoice))}।
          অনুমোদন/সংরক্ষণের পর এই ইনভয়েস ও ডিলারের মূল লেজার একসঙ্গে হালনাগাদ হবে।
        </p>
      )}

      <div className="space-y-2 rounded-lg border border-slate-200 p-3">
        <p className="text-xs font-bold text-slate-700">পেমেন্ট / আয়-ব্যয়ের খাত</p>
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
            {companySettings.paymentMethods.map((method) => (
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
                  name="dealerTransactionPaymentMethod"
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

      <CustomFieldInputs
        fields={companySettings.customFields}
        module="payment"
        values={form.customValues}
        onChange={(fieldId, value) => setForm((previous) => ({
          ...previous,
          customValues: { ...(previous.customValues || {}), [fieldId]: value }
        }))}
      />

      <label className="block text-xs font-semibold text-slate-600">রিসিভ করেছেন
        <input
          value={form.receivedBy}
          onChange={(event) => update('receivedBy', event.target.value)}
          className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm"
        />
      </label>
      <label className="block text-xs font-semibold text-slate-600">মন্তব্য / নোট
        <input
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
      {error && <p role="alert" className="rounded-lg bg-rose-50 p-2 text-xs font-semibold text-rose-700">{error}</p>}
      {message && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-xs font-semibold text-emerald-800">{message}</p>}
      <button
        disabled={busy || companySettingsLoading || Boolean(companySettingsError) || !dealers.length || !form.dealerId || !form.officerId || !form.session || !hasPositiveEntry || (requireCashInvoice && !selectedCashInvoice)}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
      >
        <Send className="h-4 w-4" /> {busy ? 'জমা হচ্ছে…' : submitLabel}
      </button>
    </form>
  );
}
