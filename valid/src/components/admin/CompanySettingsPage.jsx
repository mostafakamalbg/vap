import React, { useEffect, useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import { CUSTOM_FIELD_MODULES, CUSTOM_FIELD_TYPES, DEFAULT_COMPANY_SETTINGS, normalizeCompanySettings } from '../../../shared/companySettings';
import { readJsonResponse } from '../../utils/api';
import useCompanySettings from '../../hooks/useCompanySettings';
import { useAgro } from '../../context/AgroContext';

const MODULE_LABELS = {
  invoice: 'ইনভয়েস',
  product: 'পণ্য',
  dealer: 'ডিলার',
  payment: 'পেমেন্ট'
};

function newId() {
  return globalThis.crypto?.randomUUID?.() || `field-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export default function CompanySettingsPage() {
  const { currentUser } = useAgro();
  const { settings: loadedSettings, loading, error: loadError } = useCompanySettings(currentUser?.companyId || 'valid-agro');
  const [settings, setSettings] = useState(DEFAULT_COMPANY_SETTINGS);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [draft, setDraft] = useState({
    label: '',
    type: 'text',
    module: 'invoice',
    options: '',
    required: false,
    enabled: true,
    order: 0
  });
  const [headerDraft, setHeaderDraft] = useState({ label: '', value: '' });
  const [paymentText, setPaymentText] = useState('');

  useEffect(() => {
    const next = normalizeCompanySettings(loadedSettings);
    setSettings(next);
    setPaymentText(next.paymentMethods.map((method) => `${method.value}|${method.label}`).join('\n'));
  }, [loadedSettings]);

  const saveSettings = async (nextSettings) => {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/company-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextSettings)
      });
      const saved = normalizeCompanySettings(await readJsonResponse(response));
      setSettings(saved);
      setPaymentText(saved.paymentMethods.map((method) => `${method.value}|${method.label}`).join('\n'));
      setMessage('কোম্পানির সেটিংস সংরক্ষিত হয়েছে।');
    } catch (requestError) {
      setError(requestError.message || 'সেটিংস সংরক্ষণ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const addField = (event) => {
    event.preventDefault();
    const field = {
      ...draft,
      id: newId(),
      label: draft.label.trim(),
      order: Number(draft.order) || 0,
      options: draft.type === 'dropdown'
        ? draft.options.split(',').map((option) => option.trim()).filter(Boolean)
        : []
    };
    const next = {
      ...settings,
      customFields: [...settings.customFields, field]
    };
    setSettings(next);
    setDraft({ label: '', type: 'text', module: 'invoice', options: '', required: false, enabled: true, order: next.customFields.length });
    saveSettings(next);
  };

  const removeField = (fieldId) => {
    const next = {
      ...settings,
      customFields: settings.customFields.filter((field) => field.id !== fieldId)
    };
    setSettings(next);
    saveSettings(next);
  };

  const updateField = (fieldId, updates) => {
    const next = {
      ...settings,
      customFields: settings.customFields.map((field) => (
        field.id === fieldId ? { ...field, ...updates } : field
      ))
    };
    setSettings(next);
    saveSettings(next);
  };

  const saveCompanyOptions = () => {
    const paymentMethods = paymentText.split(/\r?\n/).map((line) => {
      const [value, ...labelParts] = line.split('|');
      return { value: value?.trim(), label: labelParts.join('|').trim() };
    }).filter((method) => method.value && method.label);
    saveSettings({ ...settings, paymentMethods });
  };

  const addHeaderField = (event) => {
    event.preventDefault();
    const next = {
      ...settings,
      invoiceHeaderFields: [
        ...settings.invoiceHeaderFields,
        { ...headerDraft, label: headerDraft.label.trim(), value: headerDraft.value.trim(), enabled: true }
      ]
    };
    setSettings(next);
    setHeaderDraft({ label: '', value: '' });
    saveSettings(next);
  };

  if (loading) return <p className="mx-auto max-w-5xl p-8 text-slate-500">সেটিংস লোড হচ্ছে…</p>;
  if (loadError) {
    return (
      <main className="mx-auto max-w-5xl p-6">
        <p role="alert" className="rounded-lg bg-rose-50 p-4 text-sm text-rose-800">
          {loadError} পৃষ্ঠা রিফ্রেশ করে আবার চেষ্টা করুন; লোড না হওয়া সেটিংসের উপর পরিবর্তন সংরক্ষণ করা হয়নি।
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <header>
        <h1 className="text-2xl font-black text-slate-900">কাস্টম ফিল্ড ও সেটিংস</h1>
        <p className="mt-1 text-sm text-slate-600">শুধু এই কোম্পানির ফর্ম, পেমেন্ট পদ্ধতি ও ইনভয়েস হেডার কনফিগার করুন।</p>
      </header>
      {(loadError || error) && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error || loadError}</p>}
      {message && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}

      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-bold">কাস্টম ফিল্ড যোগ করুন</h2>
        <form onSubmit={addField} className="grid gap-3 md:grid-cols-3">
          <label className="text-sm font-semibold">লেবেল
            <input required maxLength={100} value={draft.label} onChange={(event) => setDraft({ ...draft, label: event.target.value })} className="mt-1 w-full rounded border p-2" placeholder="ট্রাক নম্বর" />
          </label>
          <label className="text-sm font-semibold">টাইপ
            <select value={draft.type} onChange={(event) => setDraft({ ...draft, type: event.target.value })} className="mt-1 w-full rounded border bg-white p-2">
              {CUSTOM_FIELD_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold">মডিউল
            <select value={draft.module} onChange={(event) => setDraft({ ...draft, module: event.target.value })} className="mt-1 w-full rounded border bg-white p-2">
              {CUSTOM_FIELD_MODULES.map((module) => <option key={module} value={module}>{MODULE_LABELS[module]}</option>)}
            </select>
          </label>
          {draft.type === 'dropdown' && (
            <label className="text-sm font-semibold md:col-span-2">কমা দিয়ে অপশন লিখুন
              <input required value={draft.options} onChange={(event) => setDraft({ ...draft, options: event.target.value })} className="mt-1 w-full rounded border p-2" placeholder="ঢাকা, চট্টগ্রাম, খুলনা" />
            </label>
          )}
          <label className="text-sm font-semibold">প্রদর্শন ক্রম
            <input type="number" min="0" value={draft.order} onChange={(event) => setDraft({ ...draft, order: event.target.value })} className="mt-1 w-full rounded border p-2" />
          </label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.required} onChange={(event) => setDraft({ ...draft, required: event.target.checked })} /> আবশ্যক</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.enabled} onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })} /> সক্রিয়</label>
          <button disabled={saving} className="flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 font-bold text-white disabled:opacity-50"><Plus size={16} />ফিল্ড যোগ করুন</button>
        </form>

        <div className="divide-y divide-slate-100">
          {settings.customFields.map((field) => (
            <div key={field.id} className="flex flex-wrap items-center gap-3 py-3">
              <div className="min-w-40 flex-1"><strong>{field.label}</strong><p className="text-xs text-slate-500">{MODULE_LABELS[field.module]} · {field.type}</p></div>
              <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={field.required} onChange={(event) => updateField(field.id, { required: event.target.checked })} /> আবশ্যক</label>
              <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={field.enabled} onChange={(event) => updateField(field.id, { enabled: event.target.checked })} /> সক্রিয়</label>
              <label className="text-xs">ক্রম <input type="number" min="0" value={field.order} onChange={(event) => updateField(field.id, { order: Number(event.target.value) || 0 })} className="ml-1 w-16 rounded border p-1" /></label>
              <button type="button" disabled={saving} onClick={() => removeField(field.id)} className="rounded p-2 text-rose-700 hover:bg-rose-50" aria-label={`${field.label} মুছুন`}><Trash2 size={16} /></button>
            </div>
          ))}
          {!settings.customFields.length && <p className="py-3 text-sm text-slate-500">কাস্টম ফিল্ড নেই; ডিফল্ট ফর্মে কোনো পরিবর্তন হবে না।</p>}
        </div>
      </section>

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-bold">কোম্পানির পেমেন্ট পদ্ধতি</h2>
        <p className="text-xs text-slate-500">প্রতি লাইনে value|লেবেল লিখুন (যেমন cash|ক্যাশ, bkash|বিকাশ)।</p>
        <textarea rows="5" value={paymentText} onChange={(event) => setPaymentText(event.target.value)} className="w-full rounded border p-3 font-mono text-sm" />
        <button type="button" disabled={saving} onClick={saveCompanyOptions} className="flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 font-bold text-white"><Save size={16} />পেমেন্ট পদ্ধতি সংরক্ষণ</button>
      </section>

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-bold">ইনভয়েস হেডার ফিল্ড</h2>
        <form onSubmit={addHeaderField} className="grid gap-3 sm:grid-cols-3">
          <input required value={headerDraft.label} onChange={(event) => setHeaderDraft({ ...headerDraft, label: event.target.value })} placeholder="লেবেল (যেমন VAT/BIN)" className="rounded border p-2" />
          <input required value={headerDraft.value} onChange={(event) => setHeaderDraft({ ...headerDraft, value: event.target.value })} placeholder="মান" className="rounded border p-2" />
          <button disabled={saving} className="rounded-lg bg-slate-800 px-4 py-2 font-bold text-white">হেডার ফিল্ড যোগ করুন</button>
        </form>
        {settings.invoiceHeaderFields.map((field, index) => (
          <div key={`${field.label}-${index}`} className="flex items-center justify-between border-t pt-2 text-sm">
            <span><strong>{field.label}:</strong> {field.value}</span>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={field.enabled} onChange={(event) => {
                const next = { ...settings, invoiceHeaderFields: settings.invoiceHeaderFields.map((entry, entryIndex) => entryIndex === index ? { ...entry, enabled: event.target.checked } : entry) };
                setSettings(next);
                saveSettings(next);
              }} />সক্রিয়</label>
              <button type="button" disabled={saving} onClick={() => {
                const next = { ...settings, invoiceHeaderFields: settings.invoiceHeaderFields.filter((_, entryIndex) => entryIndex !== index) };
                setSettings(next);
                saveSettings(next);
              }} className="text-rose-700" aria-label={`${field.label} মুছুন`}><Trash2 size={16} /></button>
            </div>
          </div>
        ))}
      </section>
    </main>
  );
}
