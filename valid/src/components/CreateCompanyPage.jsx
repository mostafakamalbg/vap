import React, { useState } from 'react';
import { ArrowLeft, Building2 } from 'lucide-react';
import { useAgro } from '../context/AgroContext';
import { PORTAL_NAME } from '../../shared/companyBranding';

export default function CreateCompanyPage({ onNavigate, onLoginSuccess }) {
  const { createCompany } = useAgro();
  const [form, setForm] = useState({
    companyName: '',
    companyAddress: '',
    companyHotline: '',
    ownerName: '',
    ownerEmail: '',
    password: ''
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleChange = (event) => {
    setForm((previous) => ({ ...previous, [event.target.name]: event.target.value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const result = await createCompany(form);
      onLoginSuccess(result.user);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex min-h-[65vh] items-center justify-center px-4 py-10">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl sm:p-8">
        <button
          type="button"
          onClick={() => onNavigate('admin-login')}
          className="mb-5 inline-flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-emerald-700"
        >
          <ArrowLeft className="h-4 w-4" /> লগইনে ফিরে যান
        </button>
        <div className="mb-6 flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
            <Building2 className="h-6 w-6" />
          </span>
          <div>
            <h1 className="text-xl font-black text-slate-900">{PORTAL_NAME}</h1>
            <p className="text-xs text-slate-500">নতুন কোম্পানি তৈরি করুন</p>
          </div>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-700">কোম্পানির নাম</span>
            <input required minLength={2} maxLength={160} name="companyName" value={form.companyName} onChange={handleChange} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-700">কোম্পানির ঠিকানা</span>
            <input maxLength={240} name="companyAddress" value={form.companyAddress} onChange={handleChange} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-700">হটলাইন</span>
            <input maxLength={32} name="companyHotline" value={form.companyHotline} onChange={handleChange} autoComplete="tel" className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" />
          </label>
          <div className="border-t border-slate-100 pt-4">
            <p className="mb-3 text-sm font-bold text-slate-800">কোম্পানি মালিকের অ্যাকাউন্ট</p>
            <div className="space-y-4">
              <label className="block space-y-1">
                <span className="text-xs font-bold text-slate-700">মালিকের নাম</span>
                <input required minLength={2} maxLength={120} name="ownerName" value={form.ownerName} onChange={handleChange} autoComplete="name" className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-bold text-slate-700">ইমেইল</span>
                <input required type="email" name="ownerEmail" value={form.ownerEmail} onChange={handleChange} autoComplete="email" className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-bold text-slate-700">পাসওয়ার্ড (কমপক্ষে ১০ অক্ষর)</span>
                <input required type="password" minLength={10} maxLength={128} name="password" value={form.password} onChange={handleChange} autoComplete="new-password" className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" />
              </label>
            </div>
          </div>
          {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700">{error}</p>}
          <button disabled={busy} className="w-full rounded-lg bg-emerald-700 px-4 py-3 text-sm font-black text-white shadow transition hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60">
            {busy ? 'তৈরি হচ্ছে...' : 'কোম্পানি তৈরি করুন'}
          </button>
        </form>
      </div>
    </section>
  );
}
