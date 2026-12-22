import React, { useEffect, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, KeyRound, ShieldCheck, UserRound, UserRoundPlus } from 'lucide-react';
import { useAgro } from '../context/AgroContext';
import { useUiPreferences } from '../context/UiPreferencesContext';
import PwaInstallTrigger from './PwaInstallTrigger';
import { getCompanyBranding } from '../../shared/companyBranding';
import { getVersionedAssetHref } from '../utils/documentBranding';
import {
  ADMIN_ROLE,
  ASM_ROLE,
  GENERAL_ADMIN_ROLE,
  LOGISTIC_OFFICER_ROLE,
  OFFICER_ROLE,
  RSM_ROLE,
  SO_ROLE
} from '../../shared/roles';
import { DEFAULT_DEPOT_ID, getActiveDepot, getActiveDepots } from '../../shared/depots';

function getStoredDeviceOwnerEmail() {
  try {
    return window.localStorage.getItem('vap_device_owner_email_v1') || '';
  } catch (error) {
    console.warn('Saved login email could not be read:', error instanceof Error ? error.name : 'UnknownError');
    return '';
  }
}

function saveDeviceOwnerEmail(email) {
  try {
    window.localStorage.setItem('vap_device_owner_email_v1', email);
  } catch (error) {
    console.warn('Saved login email could not be stored:', error instanceof Error ? error.name : 'UnknownError');
  }
}

export default function AuthPage({ initialRole = 'admin', onNavigate, onLoginSuccess }) {
  const { login, registerOfficer, tenantBranding, currentUser, selectedDepotId } = useAgro();
  const { t } = useUiPreferences();
  const company = getCompanyBranding(tenantBranding);
  const activeDepots = getActiveDepots();
  const getPreferredDepotId = () => {
    const query = new URLSearchParams(window.location.search);
    const candidates = [
      query.get('depotId'),
      query.get('assignedDepotId'),
      currentUser?.depotId,
      currentUser?.assignedDepotId,
      currentUser?.primaryDepotId,
      currentUser?.logisticDepotId,
      typeof currentUser?.depot === 'object' ? currentUser.depot?.id : currentUser?.depot,
      currentUser?.depot?.depotId,
      selectedDepotId
    ];
    const preferred = candidates.find((depotId) => getActiveDepot(depotId));
    return getActiveDepot(preferred)?.id
      || getActiveDepot(DEFAULT_DEPOT_ID)?.id
      || activeDepots[0]?.id
      || '';
  };
  const [deviceOwnerEmail, setDeviceOwnerEmail] = useState(getStoredDeviceOwnerEmail);
  const [role, setRole] = useState(initialRole.startsWith('officer') ? OFFICER_ROLE : ADMIN_ROLE);
  const [isRegistering, setIsRegistering] = useState(initialRole === 'officer-register');
  const [showAdminHelp, setShowAdminHelp] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [passwordFieldActive, setPasswordFieldActive] = useState(false);
  const [showEmailSuggestion, setShowEmailSuggestion] = useState(false);
  const [form, setForm] = useState({
    name: '',
    email: isRegistering ? '' : deviceOwnerEmail,
    password: '',
    officerCode: '',
    phone: '',
    territory: '',
    role: initialRole === 'officer-register' ? SO_ROLE : '',
    depotId: '',
    rsmId: '',
    asmId: ''
  });
  const [message, setMessage] = useState('');
  const [warning, setWarning] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [supervisors, setSupervisors] = useState({ rsms: [], asms: [] });

  useEffect(() => {
    if (!isRegistering || ![ASM_ROLE, SO_ROLE].includes(form.role)) return undefined;
    let cancelled = false;
    const roles = form.role === ASM_ROLE ? [RSM_ROLE] : [ASM_ROLE, RSM_ROLE];
    Promise.all(roles.map(async (supervisorRole) => {
      const response = await fetch(`/api/auth/supervisors?role=${encodeURIComponent(supervisorRole)}`);
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error || 'সুপারভাইজারের তালিকা লোড করা যায়নি।');
      }
      return [supervisorRole, await response.json()];
    })).then((results) => {
      if (cancelled) return;
      const lists = Object.fromEntries(results);
      setSupervisors((previous) => ({
        rsms: lists[RSM_ROLE] || previous.rsms,
        asms: lists[ASM_ROLE] || previous.asms
      }));
      setError('');
    }).catch((requestError) => {
      if (!cancelled) setError(requestError.message);
    });
    return () => { cancelled = true; };
  }, [form.role, isRegistering]);

  const changeForm = (event) => {
    const { name, value } = event.target;
    setForm((previous) => {
      if (name === 'role') return {
        ...previous,
        role: value,
        depotId: value === LOGISTIC_OFFICER_ROLE ? getPreferredDepotId() : '',
        rsmId: '',
        asmId: ''
      };
      if (name === 'asmId') {
        const selectedAsm = supervisors.asms.find((entry) => entry.id === value);
        return { ...previous, asmId: value, rsmId: selectedAsm?.rsmId || '' };
      }
      return { ...previous, [name]: value };
    });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setWarning('');
    setBusy(true);
    try {
      if (isRegistering) {
        if (form.role === LOGISTIC_OFFICER_ROLE && !getActiveDepot(form.depotId)) {
          throw new Error(activeDepots.length
            ? 'লজিস্টিক অফিসারের জন্য একটি সক্রিয় ডিপো নির্বাচন করুন।'
            : 'কোনো সক্রিয় ডিপো নেই; লজিস্টিক অফিসার নিবন্ধন করা যাবে না।');
        }
        const result = await registerOfficer(form);
        setMessage(result.message);
        setWarning(result.warning || '');
        setIsRegistering(false);
        setRole(OFFICER_ROLE);
        setForm((previous) => ({ ...previous, password: '' }));
        setPasswordFieldActive(false);
        setShowPassword(false);
      } else {
        const user = await login({ email: form.email, password: form.password, expectedRole: role });
        if (!user || typeof user !== 'object') throw new Error('লগইন থেকে ব্যবহারকারীর তথ্য পাওয়া যায়নি।');
        const email = form.email.trim().toLowerCase();
        saveDeviceOwnerEmail(email);
        setDeviceOwnerEmail(email);
        onLoginSuccess(user);
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const selectRole = (nextRole) => {
    setRole(nextRole);
    setIsRegistering(false);
    setForm((previous) => ({ ...previous, password: '' }));
    setPasswordFieldActive(false);
    setShowPassword(false);
    setShowAdminHelp(false);
    setError('');
    setMessage('');
    setWarning('');
  };

  return (
    <section className="min-h-[65vh] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl sm:p-8">
        <button
          type="button"
          onClick={() => onNavigate('website-home')}
          className="mb-5 inline-flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-emerald-700"
        >
          <ArrowLeft className="h-4 w-4" /> {t('auth.home')}
        </button>
        <div className="mb-6 flex items-center gap-3">
          {company.logoUrl || company.isDefaultCompany
            ? (
              <img
                src={getVersionedAssetHref(
                  company.logoUrl || '/logos/valid-logo.png',
                  company.iconVersion
                )}
                alt=""
                className="h-12 w-12 rounded-xl object-contain"
              />
            )
            : (
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
                {isRegistering ? <UserRoundPlus className="h-6 w-6" /> : <KeyRound className="h-6 w-6" />}
              </span>
            )}
          <div>
            <h1 className="text-xl font-black text-slate-900">{tenantBranding.name}</h1>
            <p className="text-xs text-slate-500">{tenantBranding.secondaryName || tenantBranding.tagline || 'কোম্পানি ব্যবস্থাপনা ও কর্মী লগইন'}</p>
          </div>
        </div>

        {!isRegistering && !showAdminHelp && (
          <div className="mb-5 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => selectRole(ADMIN_ROLE)}
              className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-bold transition ${
                role === ADMIN_ROLE ? 'bg-white text-emerald-800 shadow-sm' : 'text-slate-500'
              }`}
            >
              <ShieldCheck className="h-4 w-4" /> {t('auth.adminLogin')}
            </button>
            <button
              type="button"
              onClick={() => selectRole(OFFICER_ROLE)}
              className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-bold transition ${
                role === OFFICER_ROLE ? 'bg-white text-emerald-800 shadow-sm' : 'text-slate-500'
              }`}
            >
              <UserRound className="h-4 w-4" /> {t('auth.officerLogin')}
            </button>
          </div>
        )}
        {!isRegistering && role === ADMIN_ROLE && (
          <p className="mb-4 text-xs text-slate-500">{t('auth.adminRoleHint')}</p>
        )}

        {showAdminHelp ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
              <p className="font-bold">পাসওয়ার্ড রিসেটের জন্য অ্যাডমিনের সাহায্য নিন</p>
              <p className="mt-1">অফিসার অ্যাকাউন্ট হলে অ্যাডমিনকে আপনার ইমেইল বা অফিসার কোড জানান। পরিচয় যাচাই করে অ্যাডমিন প্যানেল থেকে নতুন পাসওয়ার্ড সেট করতে পারবেন। অ্যাডমিন অ্যাকাউন্টের জন্য অন্য অ্যাডমিনের সাথে যোগাযোগ করুন।</p>
            </div>
            <button type="button" onClick={() => setShowAdminHelp(false)} className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50">
              লগইনে ফিরে যান
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4">
          {isRegistering && (
            <>
              <label className="block space-y-1">
                <span className="text-xs font-bold text-slate-700">পদবি নির্বাচন করুন</span>
                <select required name="role" value={form.role} onChange={changeForm} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100">
                  <option value="">পদবি নির্বাচন করুন</option>
                  <option value={RSM_ROLE}>রিজওনাল সেলস ম্যানেজার / RSM</option>
                  <option value={ASM_ROLE}>এরিয়া সেলস ম্যানেজার / ASM</option>
                  <option value={SO_ROLE}>সেলস অফিসার / SO</option>
                  <option value={LOGISTIC_OFFICER_ROLE}>লজিস্টিক অফিসার / Logistic Officer</option>
                  <option value={GENERAL_ADMIN_ROLE}>জেনারেল এডমিন / General Admin</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-bold text-slate-700">{t('auth.officerName')}</span>
                <input required name="name" value={form.name} onChange={changeForm} autoComplete="name" className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" />
              </label>
              {form.role === ASM_ROLE && (
                <label className="block space-y-1">
                  <span className="text-xs font-bold text-slate-700">সুপারভাইজিং RSM নির্বাচন করুন</span>
                  <select required name="rsmId" value={form.rsmId} onChange={changeForm} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm">
                    <option value="">RSM নির্বাচন করুন</option>
                    {supervisors.rsms.map((supervisor) => (
                      <option key={supervisor.id} value={supervisor.id}>
                        {supervisor.name}{supervisor.territory ? ` • ${supervisor.territory}` : ''}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {form.role === SO_ROLE && (
                <>
                  <label className="block space-y-1">
                    <span className="text-xs font-bold text-slate-700">সুপারভাইজিং ASM নির্বাচন করুন</span>
                    <select required name="asmId" value={form.asmId} onChange={changeForm} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm">
                      <option value="">ASM নির্বাচন করুন</option>
                      {supervisors.asms.map((supervisor) => (
                        <option key={supervisor.id} value={supervisor.id}>
                          {supervisor.name}{supervisor.territory ? ` • ${supervisor.territory}` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                    অভিভাবক RSM: {supervisors.rsms.find((entry) => entry.id === form.rsmId)?.name || 'ASM নির্বাচন করুন'}
                  </p>
                </>
              )}
              {form.role === LOGISTIC_OFFICER_ROLE && (
                <label className="block space-y-1">
                  <span className="text-xs font-bold text-slate-700">নির্ধারিত ডিপো</span>
                  {activeDepots.length ? (
                    <>
                      <select required name="depotId" value={form.depotId} onChange={changeForm} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm">
                        <option value="">ডিপো নির্বাচন করুন</option>
                        {activeDepots.map((depot) => (
                          <option key={depot.id} value={depot.id}>{depot.name}</option>
                        ))}
                      </select>
                      <span className="block text-xs text-slate-500">নিবন্ধনের আগে নির্ধারিত ডিপো যাচাই করুন।</span>
                    </>
                  ) : (
                    <span role="alert" className="block rounded-lg bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700">
                      কোনো সক্রিয় ডিপো নেই; লজিস্টিক অফিসার নিবন্ধন করা যাবে না।
                    </span>
                  )}
                </label>
              )}
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-bold text-slate-700">অফিসার কোড / Code</span>
                  <input required={form.role === SO_ROLE} name="officerCode" value={form.officerCode} onChange={changeForm} placeholder="যেমন: SO-09" autoCapitalize="characters" className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-bold text-slate-700">ফোন নম্বর / Phone</span>
                  <input required={form.role === SO_ROLE} name="phone" value={form.phone} onChange={changeForm} autoComplete="tel" className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-xs font-bold text-slate-700">অঞ্চল / Territory</span>
                <input name="territory" value={form.territory} onChange={changeForm} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" />
              </label>
            </>
          )}

          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-700">{t('auth.email')}</span>
            <span className="relative block">
              <input
                required
                type="email"
                name="email"
                value={form.email}
                onChange={changeForm}
                onFocus={() => setShowEmailSuggestion(Boolean(deviceOwnerEmail) && !isRegistering)}
                onBlur={() => window.setTimeout(() => setShowEmailSuggestion(false), 150)}
                autoComplete="off"
                aria-autocomplete="list"
                aria-expanded={showEmailSuggestion && !isRegistering && Boolean(deviceOwnerEmail)}
                aria-controls="device-owner-email-suggestions"
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
              />
              {showEmailSuggestion && !isRegistering && deviceOwnerEmail && (
                <ul id="device-owner-email-suggestions" role="listbox" className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
                  <li role="option" aria-selected={form.email === deviceOwnerEmail}>
                    <button
                      type="button"
                      onClick={() => {
                        setForm((previous) => ({ ...previous, email: deviceOwnerEmail }));
                        setShowEmailSuggestion(false);
                      }}
                      className="w-full px-3 py-2 text-left text-sm text-slate-800 hover:bg-emerald-50 focus:bg-emerald-50"
                    >
                      {deviceOwnerEmail}
                    </button>
                  </li>
                </ul>
              )}
            </span>
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-700">{t('auth.password')} {isRegistering && `(${t('auth.minimumPassword')})`}</span>
            <span className="relative block">
              <input required minLength={isRegistering ? 10 : undefined} type={showPassword ? 'text' : 'password'} name="password" value={form.password} onChange={changeForm} onFocus={() => setPasswordFieldActive(true)} readOnly={!passwordFieldActive} autoComplete="new-password" className="w-full rounded-lg border border-slate-300 px-3 py-2.5 pr-11 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" />
              <button
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? 'পাসওয়ার্ড লুকান' : 'পাসওয়ার্ড দেখান'}
                aria-pressed={showPassword}
                className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-emerald-700"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </span>
          </label>

          {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700">{error}</p>}
          {warning && <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">{warning}</p>}
          {message && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">{message}</p>}

          <button disabled={busy} className="w-full rounded-lg bg-emerald-700 px-4 py-3 text-sm font-black text-white shadow transition hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60">
            {busy ? t('auth.wait') : isRegistering ? t('auth.registerSubmit') : t('auth.loginSubmit')}
          </button>
          </form>
        )}

        {!isRegistering && !showAdminHelp && (
          <PwaInstallTrigger variant="login" company={company} />
        )}

        <div className="mt-5 border-t border-slate-100 pt-4 text-center">
          {showAdminHelp ? null : isRegistering ? (
            <button type="button" onClick={() => { setForm((previous) => ({ ...previous, email: deviceOwnerEmail, password: '' })); setPasswordFieldActive(false); setShowPassword(false); setIsRegistering(false); setMessage(''); setWarning(''); setError(''); }} className="text-sm font-bold text-emerald-700 hover:underline">
              {t('auth.existingOfficer')}
            </button>
          ) : (
            <div className="flex flex-wrap justify-center gap-4">
              {role === OFFICER_ROLE && (
                <button type="button" onClick={() => { setForm((previous) => ({ ...previous, email: '', password: '', role: SO_ROLE, rsmId: '', asmId: '' })); setPasswordFieldActive(false); setShowPassword(false); setIsRegistering(true); setMessage(''); setWarning(''); setError(''); }} className="text-sm font-bold text-emerald-700 hover:underline">
                  {t('auth.newOfficer')}
                </button>
              )}
              <button type="button" onClick={() => setShowAdminHelp(true)} className="text-sm font-bold text-slate-600 hover:underline">
                পাসওয়ার্ড ভুলে গেছেন? অ্যাডমিনের সাহায্য নিন
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
