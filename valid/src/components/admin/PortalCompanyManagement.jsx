import { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Globe2,
  LoaderCircle,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  XCircle
} from 'lucide-react';
import { readJsonResponse } from '../../utils/api';

const emptyForm = {
  companyName: '',
  slug: '',
  secondaryName: '',
  tagline: '',
  address: '',
  hotline: '',
  logoUrl: '',
  primaryDomain: '',
  ownerName: '',
  ownerEmail: '',
  password: ''
};

function normalizeSlug(value) {
  return String(value || '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

async function requestJson(url, options) {
  const response = await fetch(url, options);
  return readJsonResponse(response);
}

function Metric({ label, value }) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2">
      <div className="text-lg font-black text-slate-900">{Number(value || 0).toLocaleString()}</div>
      <div className="text-xs font-semibold text-slate-500">{label}</div>
    </div>
  );
}

export default function PortalCompanyManagement() {
  const [companies, setCompanies] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingCompany, setEditingCompany] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [secondaryHosts, setSecondaryHosts] = useState({});
  const [verificationInstructions, setVerificationInstructions] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadCompanies = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await requestJson('/api/portal-companies');
      setCompanies(Array.isArray(result.companies) ? result.companies : []);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCompanies();
  }, [loadCompanies]);

  const updateForm = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({
      ...current,
      [name]: name === 'slug' ? normalizeSlug(value) : value
    }));
  };

  const createCompany = async (event) => {
    event.preventDefault();
    if (form.password.length < 10) {
      setError('পাসওয়ার্ড কমপক্ষে ১০ অক্ষরের হতে হবে।');
      return;
    }
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const result = await requestJson('/api/portal-companies?action=create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, action: 'create' })
      });
      setMessage(result.message || 'কোম্পানি তৈরি হয়েছে।');
      setForm(emptyForm);
      await loadCompanies();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const setCompanyStatus = async (company, status) => {
    if (status === 'inactive'
      && !window.confirm(`${company.name} কোম্পানিটি স্থগিত করবেন? সব রেকর্ড অক্ষত থাকবে, তবে কোম্পানির ব্যবহারকারীরা আর কাজ করতে পারবেন না।`)) {
      return;
    }
    setError('');
    setMessage('');
    try {
      await requestJson('/api/portal-companies?action=status', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'status', companyId: company._id, status })
      });
      setMessage(`${company.name}: ${status === 'active' ? 'সক্রিয়' : 'নিষ্ক্রিয়'} করা হয়েছে।`);
      await loadCompanies();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const openCompanyEditor = (company) => {
    const admin = company.admins?.[0];
    const domain = company.domains?.find((item) => item.isPrimary) || company.domains?.[0];
    setEditingCompany(company);
    setEditForm({
      companyName: company.name || '',
      address: company.address || '',
      hotline: company.hotline || '',
      adminUserId: admin?._id || '',
      adminEmail: admin?.email || '',
      newPassword: '',
      domainId: domain?._id || '',
      domainName: domain?.host || '',
      setPrimary: Boolean(domain?.isPrimary)
    });
    setError('');
    setMessage('');
  };

  const updateEditForm = (event) => {
    const { name, value, type, checked } = event.target;
    setEditForm((current) => ({ ...current, [name]: type === 'checkbox' ? checked : value }));
  };

  const selectEditAdmin = (event) => {
    const adminUserId = event.target.value;
    const admin = editingCompany?.admins?.find((item) => String(item._id) === adminUserId);
    setEditForm((current) => ({
      ...current,
      adminUserId,
      adminEmail: admin?.email || '',
      newPassword: ''
    }));
  };

  const selectEditDomain = (event) => {
    const domainId = event.target.value;
    const domain = editingCompany?.domains?.find((item) => String(item._id) === domainId);
    setEditForm((current) => ({
      ...current,
      domainId,
      domainName: domain?.host || '',
      setPrimary: domain ? Boolean(domain.isPrimary) : domainId === 'new-primary'
    }));
  };

  const saveCompanyEdit = async (event) => {
    event.preventDefault();
    if (!editingCompany || !editForm) return;
    setEditSaving(true);
    setError('');
    setMessage('');
    try {
      const result = await requestJson('/api/portal-companies?action=edit', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'edit',
          companyId: editingCompany._id,
          ...editForm
        })
      });
      setEditingCompany(null);
      setEditForm(null);
      setMessage(result.message || 'কোম্পানির তথ্য আপডেট হয়েছে।');
      await loadCompanies();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setEditSaving(false);
    }
  };

  const domainAction = async (action, host, extra = {}) => {
    if (action === 'remove'
      && !window.confirm(`${host} ডোমেইনটি বিচ্ছিন্ন করবেন? এটি নিষ্ক্রিয় হবে; কোম্পানির কোনো ব্যবসায়িক রেকর্ড মুছবে না।`)) {
      return;
    }
    setError('');
    setMessage('');
    setVerificationInstructions(null);
    try {
      const result = await requestJson(`/api/domains?action=${encodeURIComponent(action)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, host, ...extra })
      });
      if (action === 'generate-verification') setVerificationInstructions(result);
      else setMessage('ডোমেইন তথ্য আপডেট হয়েছে।');
      await loadCompanies();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const addSecondaryDomain = async (company) => {
    const host = String(secondaryHosts[company._id] || '').trim();
    if (!host) return;
    setError('');
    setMessage('');
    try {
      await requestJson('/api/domains?action=add-secondary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add-secondary',
          companyId: company._id,
          host
        })
      });
      setSecondaryHosts((current) => ({ ...current, [company._id]: '' }));
      setMessage('সেকেন্ডারি ডোমেইন নিবন্ধিত হয়েছে। DNS/ownership verification শেষ না হওয়া পর্যন্ত এটি সক্রিয় হবে না।');
      await loadCompanies();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  return (
    <section className="mx-auto w-full max-w-7xl px-3 py-5 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="mb-1 flex items-center gap-2 text-blue-800">
            <ShieldCheck className="h-5 w-5" />
            <span className="text-xs font-black uppercase tracking-wide">Platform Admin</span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 sm:text-3xl">কোম্পানি ও ডোমেইন ব্যবস্থাপনা</h1>
          <p className="mt-1 text-sm text-slate-600">কোম্পানির অ্যাকাউন্ট/ডোমেইন পরিচালনা করুন; ব্যবসায়িক রেকর্ড অপরিবর্তিত থাকবে।</p>
        </div>
        <button
          type="button"
          onClick={loadCompanies}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> রিফ্রেশ
        </button>
      </div>

      {error && <div role="alert" className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800">{error}</div>}
      {message && <div role="status" className="mb-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-800">{message}</div>}
      {verificationInstructions && (
        <div className="mb-4 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-950">
          <strong>Ownership verification DNS TXT record</strong>
          <dl className="mt-2 grid gap-1 sm:grid-cols-[130px_1fr]">
            <dt>Record type</dt><dd>{verificationInstructions.recordType}</dd>
            <dt>Host / Name</dt><dd className="break-all font-mono">{verificationInstructions.recordName}</dd>
            <dt>Value</dt><dd className="break-all font-mono">{verificationInstructions.recordValue}</dd>
          </dl>
          <p className="mt-2">DNS propagation-এর পর সংশ্লিষ্ট ডোমেইনের “TXT যাচাই” বোতাম ব্যবহার করুন।</p>
        </div>
      )}

      <div className="mb-7 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <h2 className="mb-4 flex items-center gap-2 text-lg font-black text-slate-900">
          <Plus className="h-5 w-5 text-blue-700" /> নতুন কোম্পানি
        </h2>
        <form onSubmit={createCompany} noValidate className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-sm font-bold text-slate-700">কোম্পানির নাম *
            <input required name="companyName" value={form.companyName} onChange={updateForm} maxLength={160} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" />
          </label>
          <label className="text-sm font-bold text-slate-700">স্লাগ (ঐচ্ছিক)
            <input name="slug" value={form.slug} onChange={updateForm} placeholder="company-name" maxLength={60} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" />
            <span className="mt-1 block text-xs font-normal text-slate-500">শুধু ইংরেজি অক্ষর, সংখ্যা ও হাইফেন ব্যবহার হবে। ফাঁকা রাখলে কোম্পানির নাম থেকে স্বয়ংক্রিয়ভাবে তৈরি হবে।</span>
          </label>
          <label className="text-sm font-bold text-slate-700">প্রাথমিক ডোমেইন (ঐচ্ছিক)
            <input name="primaryDomain" value={form.primaryDomain} onChange={updateForm} placeholder="companyname.com" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" />
          </label>
          <label className="text-sm font-bold text-slate-700">সাব-নাম / ব্র্যান্ড
            <input name="secondaryName" value={form.secondaryName} onChange={updateForm} maxLength={160} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" />
          </label>
          <label className="text-sm font-bold text-slate-700">ট্যাগলাইন
            <input name="tagline" value={form.tagline} onChange={updateForm} maxLength={240} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" />
          </label>
          <label className="text-sm font-bold text-slate-700">লোগোর HTTPS URL
            <input name="logoUrl" value={form.logoUrl} onChange={updateForm} placeholder="https://..." className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" />
          </label>
          <label className="text-sm font-bold text-slate-700">ঠিকানা
            <input name="address" value={form.address} onChange={updateForm} maxLength={500} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" />
          </label>
          <label className="text-sm font-bold text-slate-700">ফোন / হটলাইন
            <input name="hotline" value={form.hotline} onChange={updateForm} maxLength={64} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" />
          </label>
          <div className="hidden lg:block" />
          <div className="border-t border-slate-100 pt-3 sm:col-span-2 lg:col-span-3">
            <h3 className="mb-3 text-sm font-black text-slate-800">প্রাথমিক কোম্পানি সুপার অ্যাডমিন</h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="text-sm font-bold text-slate-700">নাম *
                <input required name="ownerName" value={form.ownerName} onChange={updateForm} maxLength={120} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" />
              </label>
              <label className="text-sm font-bold text-slate-700">ইমেইল *
                <input required type="email" name="ownerEmail" value={form.ownerEmail} onChange={updateForm} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" />
              </label>
              <label className="text-sm font-bold text-slate-700">প্রাথমিক পাসওয়ার্ড *
                <input required type="password" name="password" value={form.password} onChange={updateForm} minLength={10} maxLength={128} autoComplete="new-password" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" />
              </label>
            </div>
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <button disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-black text-white hover:bg-blue-800 disabled:opacity-60">
              {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Building2 className="h-4 w-4" />}
              কোম্পানি তৈরি করুন
            </button>
            <p className="mt-2 text-xs text-slate-500">প্রাথমিক অ্যাডমিন নতুন কোম্পানির ভেতরে অ্যাডমিন; এতে প্ল্যাটফর্ম সুপার অ্যাডমিন ক্ষমতা দেওয়া হয় না।</p>
          </div>
        </form>
      </div>

      <div className="mb-3 flex items-center gap-2">
        <Building2 className="h-5 w-5 text-blue-700" />
        <h2 className="text-xl font-black text-slate-900">কোম্পানি তালিকা</h2>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-black text-slate-600">{companies.length}</span>
      </div>

      {loading && companies.length === 0 ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white p-10 text-slate-500"><LoaderCircle className="h-5 w-5 animate-spin" /> কোম্পানি তালিকা লোড হচ্ছে...</div>
      ) : (
        <div className="space-y-4">
          {companies.map((company) => (
            <article key={company._id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 p-4 sm:p-5">
                <div className="flex min-w-0 items-start gap-3">
                  {company.logoUrl
                    ? <img src={company.logoUrl} alt="" className="brand-logo-image h-11 w-11 rounded-lg object-contain" />
                    : <div className="grid h-11 w-11 place-items-center rounded-lg bg-blue-50 text-blue-800"><Building2 className="h-5 w-5" /></div>}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate text-lg font-black text-slate-900">{company.name}</h3>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-black ${company.status === 'inactive' ? 'bg-rose-100 text-rose-800' : 'bg-blue-100 text-blue-800'}`}>
                        {company.status === 'inactive' ? 'Inactive' : 'Active'}
                      </span>
                      {company.isLegacy && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600">Legacy default</span>}
                    </div>
                    <p className="text-sm text-slate-600">{company.secondaryName || company.tagline || company._id}</p>
                    {company.address && <p className="mt-1 text-xs text-slate-500">{company.address}{company.hotline ? ` • ${company.hotline}` : ''}</p>}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => openCompanyEditor(company)}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-black text-slate-700 hover:bg-slate-50"
                  >
                    <Pencil className="h-4 w-4" /> সম্পাদনা
                  </button>
                  {!company.isLegacy && (
                    <button
                      type="button"
                      onClick={() => setCompanyStatus(company, company.status === 'inactive' ? 'active' : 'inactive')}
                      className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-black ${company.status === 'inactive' ? 'bg-blue-700 text-white hover:bg-blue-800' : 'bg-rose-50 text-rose-700 hover:bg-rose-100'}`}
                    >
                      {company.status === 'inactive' ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                      {company.status === 'inactive' ? 'কোম্পানি সক্রিয় করুন' : 'কোম্পানি স্থগিত করুন'}
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 p-4 sm:grid-cols-3 lg:grid-cols-6">
                <Metric label="ইউজার" value={company.metrics?.users} />
                <Metric label="ইনভয়েস" value={company.metrics?.invoices} />
                <Metric label="পেমেন্ট" value={company.metrics?.payments} />
                <Metric label="পণ্য" value={company.metrics?.products} />
                <Metric label="ডিলার" value={company.metrics?.dealers} />
                <Metric label="অন্যান্য রেকর্ড" value={company.metrics?.businessRecords} />
              </div>

              <div className="border-t border-slate-100 p-4 sm:p-5">
                <h4 className="mb-3 flex items-center gap-2 font-black text-slate-800"><Globe2 className="h-4 w-4 text-blue-700" /> ডোমেইন</h4>
                {company.domains?.length ? (
                  <div className="space-y-3">
                    {company.domains.map((domain) => (
                      <div key={domain._id} className="rounded-xl border border-slate-200 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-slate-900">{domain.host}</span>
                              {domain.isPrimary && <span className="rounded bg-blue-100 px-2 py-0.5 text-[10px] font-black text-blue-800">PRIMARY</span>}
                              <span className={`rounded px-2 py-0.5 text-[10px] font-black ${domain.active ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-600'}`}>{domain.active ? 'ACTIVE' : 'INACTIVE'}</span>
                            </div>
                            <p className="mt-1 text-xs text-slate-500">
                              DB: নিবন্ধিত • Vercel: {domain.connectedToVercel ? 'যুক্ত' : 'অপেক্ষমাণ'} • DNS: {domain.dnsConfigured ? 'কনফিগার' : 'অপেক্ষমাণ'} • মালিকানা: {domain.ownershipVerified ? 'যাচাইকৃত' : 'অযাচাইকৃত'}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {!domain.isPrimary && <button type="button" onClick={() => domainAction('set-primary', domain.host)} className="rounded-md border border-slate-300 px-2 py-1 text-xs font-bold hover:bg-slate-50">Primary করুন</button>}
                            <button type="button" onClick={() => domainAction('generate-verification', domain.host)} className="rounded-md border border-blue-200 px-2 py-1 text-xs font-bold text-blue-800 hover:bg-blue-50">TXT নির্দেশনা</button>
                            <button type="button" onClick={() => domainAction('verify', domain.host)} className="rounded-md border border-blue-200 px-2 py-1 text-xs font-bold text-blue-800 hover:bg-blue-50">TXT যাচাই</button>
                            <button type="button" onClick={() => domainAction(domain.active ? 'deactivate' : 'activate', domain.host)} disabled={!domain.active && !domain.ownershipVerified} className="rounded-md border border-blue-200 px-2 py-1 text-xs font-bold text-blue-800 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-40">{domain.active ? 'নিষ্ক্রিয়' : 'সক্রিয়'}</button>
                            {!domain.connectedToVercel && <button type="button" onClick={() => domainAction('mark-vercel-connected', domain.host)} className="rounded-md border border-slate-300 px-2 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50">Vercel যুক্ত চিহ্নিত</button>}
                            {!domain.dnsConfigured && <button type="button" onClick={() => domainAction('mark-dns-configured', domain.host)} className="rounded-md border border-slate-300 px-2 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50">DNS কনফিগার চিহ্নিত</button>}
                            <button type="button" onClick={() => domainAction('remove', domain.host)} className="rounded-md border border-rose-200 px-2 py-1 text-xs font-bold text-rose-700 hover:bg-rose-50">বিচ্ছিন্ন</button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : <p className="mb-3 text-sm text-slate-500">কোনো ডোমেইন নিবন্ধিত নেই।</p>}
                {!company.isLegacy && (
                  <div className="mt-3 flex max-w-xl gap-2">
                    <input
                      value={secondaryHosts[company._id] || ''}
                      onChange={(event) => setSecondaryHosts((current) => ({ ...current, [company._id]: event.target.value }))}
                      placeholder="secondary.company.com"
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    <button type="button" onClick={() => addSecondaryDomain(company)} className="shrink-0 rounded-lg bg-slate-800 px-3 py-2 text-xs font-black text-white hover:bg-slate-900">ডোমেইন যোগ</button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {editingCompany && editForm && (
        <div className="fixed inset-0 z-30 flex items-center justify-center overflow-y-auto bg-slate-950/50 p-3 sm:p-6">
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-company-title"
            onSubmit={saveCompanyEdit}
            className="my-auto max-h-[95vh] w-full max-w-3xl space-y-4 overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-7"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-black uppercase tracking-wide text-blue-800">Platform Admin</p>
                <h2 id="edit-company-title" className="text-xl font-black text-slate-900">কোম্পানি, ডোমেইন ও অ্যাডমিন সম্পাদনা</h2>
                <p className="mt-1 text-sm text-slate-500">{editingCompany.name} • ব্যবসায়িক রেকর্ড অক্ষত থাকবে</p>
              </div>
              <button
                type="button"
                onClick={() => { setEditingCompany(null); setEditForm(null); }}
                aria-label="বন্ধ করুন"
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50"
              >
                বন্ধ
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-bold text-slate-700">কোম্পানির নাম *
                <input required name="companyName" value={editForm.companyName} onChange={updateEditForm} maxLength={160} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" />
              </label>
              <label className="text-sm font-bold text-slate-700">ঠিকানা
                <input name="address" value={editForm.address} onChange={updateEditForm} maxLength={500} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" />
              </label>
              <label className="text-sm font-bold text-slate-700">ফোন / হটলাইন
                <input name="hotline" value={editForm.hotline} onChange={updateEditForm} maxLength={64} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" />
              </label>
            </div>

            <div className="border-t border-slate-100 pt-4">
              <h3 className="mb-3 font-black text-slate-800">ডোমেইন সম্পাদনা</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-bold text-slate-700">যে ডোমেইনটি পরিবর্তন করবেন
                  <select name="domainId" value={editForm.domainId} onChange={selectEditDomain} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal">
                    <option value="">ডোমেইন অপরিবর্তিত রাখুন</option>
                    <option value="new-primary">নতুন Primary domain যোগ করুন</option>
                    <option value="new-secondary">নতুন Secondary domain যোগ করুন</option>
                    {editingCompany.domains?.map((domain) => (
                      <option key={domain._id} value={domain._id}>
                        {domain.host}{domain.isPrimary ? ' (Primary)' : ' (Secondary)'}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm font-bold text-slate-700">নতুন ডোমেইন নাম
                  <input
                    name="domainName"
                    value={editForm.domainName}
                    onChange={updateEditForm}
                    disabled={!editForm.domainId}
                    placeholder="companyname.com"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal disabled:bg-slate-100"
                  />
                </label>
                {editForm.domainId && !['new-primary', 'new-secondary'].includes(editForm.domainId) && (
                  <label className="flex items-center gap-2 text-sm font-semibold text-slate-700 sm:col-span-2">
                    <input type="checkbox" name="setPrimary" checked={editForm.setPrimary} onChange={updateEditForm} className="h-4 w-4 rounded border-slate-300" />
                    এই ডোমেইনটিকে Primary করুন
                  </label>
                )}
              </div>
              <p className="mt-2 text-xs text-slate-500">নতুন hostname duplicate হলে প্রত্যাখ্যান হবে এবং নতুন/পরিবর্তিত domain-কে ব্যবহারের আগে DNS ও ownership যাচাই করতে হবে। পুরোনো domain mapping soft-detach হবে, মুছে যাবে না।</p>
            </div>

            <div className="border-t border-slate-100 pt-4">
              <h3 className="mb-3 font-black text-slate-800">কোম্পানি অ্যাডমিনের লগইন</h3>
              {editingCompany.admins?.length ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-sm font-bold text-slate-700">Super Admin / Admin user
                    <select name="adminUserId" value={editForm.adminUserId} onChange={selectEditAdmin} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal">
                      {editingCompany.admins.map((admin) => (
                        <option key={admin._id} value={admin._id}>{admin.name} — {admin.email} ({admin.companyRole || admin.role})</option>
                      ))}
                    </select>
                  </label>
                  <label className="text-sm font-bold text-slate-700">নতুন Admin email
                    <input required type="email" name="adminEmail" value={editForm.adminEmail} onChange={updateEditForm} autoComplete="email" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" />
                  </label>
                  <label className="text-sm font-bold text-slate-700 sm:col-span-2">নতুন পাসওয়ার্ড (ঐচ্ছিক)
                    <input type="password" name="newPassword" value={editForm.newPassword} onChange={updateEditForm} minLength={10} maxLength={128} autoComplete="new-password" placeholder="ফাঁকা রাখলে বর্তমান পাসওয়ার্ড অপরিবর্তিত থাকবে" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" />
                    <span className="mt-1 block text-xs font-normal text-slate-500">কমপক্ষে ১০ অক্ষর। সার্ভার বিদ্যমান password-hashing utility দিয়ে hash সংরক্ষণ করে।</span>
                  </label>
                </div>
              ) : (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">এই কোম্পানির জন্য কোনো Admin/Super Admin user পাওয়া যায়নি। কোম্পানি ও ডোমেইন তথ্য সম্পাদনা করা যাবে; লগইন তথ্য বদলাতে আগে কোম্পানিতে Admin user থাকতে হবে।</p>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
              <button type="button" onClick={() => { setEditingCompany(null); setEditForm(null); }} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50">বাতিল</button>
              <button disabled={editSaving} className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-black text-white hover:bg-blue-800 disabled:opacity-60">
                {editSaving && <LoaderCircle className="h-4 w-4 animate-spin" />}
                {editSaving ? 'সংরক্ষণ হচ্ছে...' : 'পরিবর্তন সংরক্ষণ'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
