import { useEffect, useState } from 'react';
import { Building2, Eye, EyeOff, LoaderCircle, LogIn, LogOut, ShieldCheck } from 'lucide-react';
import PortalCompanyManagement from './admin/PortalCompanyManagement';
import { readJsonResponse } from '../utils/api';
import { PORTAL_NAME } from '../../shared/companyBranding';
import { applyDocumentBranding, resolveFavicon } from '../utils/documentBranding';

export default function PlatformPortalApp() {
  const [user, setUser] = useState(null);
  const [authResolved, setAuthResolved] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [authAttempt, setAuthAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [credentials, setCredentials] = useState({ email: '', password: '' });

  useEffect(() => {
    let cancelled = false;
    const initialize = async () => {
      try {
        const response = await fetch('/api/auth/portal-me');
        if (response.status === 401) {
          if (!cancelled) {
            setUser(null);
            setAuthResolved(true);
            setError('');
          }
          return;
        }
        const result = await readJsonResponse(response);
        if (!result.user?.isPortalAdmin) throw new Error('Platform session response is invalid.');
        if (!cancelled) {
          setUser(result.user);
          setAuthResolved(true);
          setError('');
          if (window.location.pathname !== '/portal-admin') {
            window.history.replaceState({}, '', '/portal-admin');
          }
        }
      } catch (requestError) {
        if (!cancelled) {
          setUser(null);
          setAuthResolved(true);
          setError(requestError.message);
        }
      } finally {
        if (!cancelled) setAuthLoading(false);
      }
    };
    initialize();
    return () => { cancelled = true; };
  }, [authAttempt]);

  const handleLogin = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/auth/portal-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(credentials)
      });
      const result = await readJsonResponse(response);
      if (!result.user?.isPortalAdmin) throw new Error('Platform login response is invalid.');
      setUser(result.user);
      setAuthResolved(true);
      setShowPassword(false);
      setCredentials((current) => ({ ...current, password: '' }));
      window.history.replaceState({}, '', '/portal-admin');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setError('');
    try {
      const response = await fetch('/api/auth/portal-me', { method: 'POST' });
      await readJsonResponse(response);
      setUser(null);
      setShowPassword(false);
      setCredentials({ email: '', password: '' });
      window.history.replaceState({}, '', '/');
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const retrySession = () => {
    setError('');
    setAuthLoading(true);
    setAuthAttempt((attempt) => attempt + 1);
  };

  useEffect(() => {
    applyDocumentBranding({
      title: user
        ? `Company & Domain Management | ${PORTAL_NAME}`
        : `Developer Portal Login | ${PORTAL_NAME}`,
      favicon: resolveFavicon(window.location.hostname)
    });
  }, [user]);

  if (!authResolved && !user) {
    return (
      <div translate="no" className="notranslate min-h-screen bg-slate-100">
        <main className="flex min-h-screen items-center justify-center px-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-sm">
            <LoaderCircle className="mx-auto h-6 w-6 animate-spin text-emerald-700" />
            <p className="mt-3 text-sm font-bold text-slate-700">
              {authLoading ? 'প্ল্যাটফর্ম সেশন যাচাই হচ্ছে...' : 'প্ল্যাটফর্ম সেশন যাচাই করা যায়নি।'}
            </p>
            {error && <p role="alert" className="mt-2 text-sm text-rose-700">{error}</p>}
            {!authLoading && (
              <button type="button" onClick={retrySession} className="mt-4 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white">
                আবার চেষ্টা করুন
              </button>
            )}
          </div>
        </main>
      </div>
    );
  }

  if (!user) {
    return (
      <div translate="no" className="notranslate min-h-screen bg-slate-100">
        <main className="flex min-h-screen items-center justify-center px-4 py-10">
          <form onSubmit={handleLogin} className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-7 shadow-xl">
            <div className="flex items-center gap-3">
              <span className="grid h-12 w-12 place-items-center rounded-xl bg-emerald-100 text-emerald-800">
                <ShieldCheck className="h-6 w-6" />
              </span>
              <div>
                <p className="text-xs font-black uppercase tracking-wide text-emerald-800">Developer / Platform</p>
                <h1 className="text-xl font-black text-slate-900">{PORTAL_NAME}</h1>
                <p className="text-xs text-slate-600">Platform Admin Login</p>
                <p className="text-xs text-slate-500">Valid Agro tenant data থেকে পৃথক প্ল্যাটফর্ম অ্যাক্সেস</p>
              </div>
            </div>
            {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700">{error}</p>}
            <label className="block text-sm font-bold text-slate-700">Platform email
              <input
                required
                type="email"
                autoComplete="username"
                value={credentials.email}
                onChange={(event) => setCredentials((current) => ({ ...current, email: event.target.value }))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal"
              />
            </label>
            <label className="block text-sm font-bold text-slate-700">Platform password
              <span className="relative mt-1 block">
                <input
                  required
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={credentials.password}
                  onChange={(event) => setCredentials((current) => ({ ...current, password: event.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 pr-11 font-normal"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? 'Hide platform password' : 'Show platform password'}
                  aria-pressed={showPassword}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-emerald-700"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </span>
            </label>
            <button disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-3 text-sm font-black text-white hover:bg-emerald-800 disabled:opacity-60">
              {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
              {busy ? 'যাচাই হচ্ছে...' : 'Platform Admin Login'}
            </button>
            <p className="text-center text-xs text-slate-500">এই লগইন কেবল Platform Portal host-এ উপলভ্য।</p>
          </form>
        </main>
      </div>
    );
  }

  return (
    <div translate="no" className="notranslate min-h-screen bg-slate-50">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white shadow-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-800"><Building2 className="h-5 w-5" /></span>
            <div className="min-w-0">
              <p className="text-xs font-black uppercase tracking-wide text-emerald-800">Developer / Platform</p>
              <h1 className="truncate font-black text-slate-900">{PORTAL_NAME}</h1>
              <p className="truncate text-xs font-semibold text-slate-600">Company & Domain Management</p>
              <p className="truncate text-xs text-slate-500">{user.email}</p>
            </div>
          </div>
          <button type="button" onClick={handleLogout} className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-rose-50 hover:text-rose-700">
            <LogOut className="h-4 w-4" /><span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </header>
      {error && <div role="alert" className="mx-auto mt-4 max-w-7xl px-4 text-sm font-semibold text-rose-700">{error}</div>}
      <PortalCompanyManagement />
    </div>
  );
}
