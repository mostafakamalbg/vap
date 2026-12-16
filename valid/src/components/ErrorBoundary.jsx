import React from 'react';
import { isPlatformPortalHost, isSaraErpLandingHost } from '../utils/domains.js';

export default class ErrorBoundary extends React.Component {
  state = { hasError: false, resetting: false };
  resetInProgress = false;

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('Application render failed:', error, info);
  }

  resetSessionAndReload = async () => {
    if (this.resetInProgress) return;
    this.resetInProgress = true;
    this.setState({ resetting: true });
    try {
      const isPlatformRoute = isPlatformPortalHost()
        && (!isSaraErpLandingHost()
          || ['/portal-admin', '/create-company'].includes(window.location.pathname));
      const sessionEndpoint = isPlatformRoute
        ? '/api/auth/portal-me'
        : '/api/auth/me';
      const response = await fetch(sessionEndpoint, { method: 'POST' });
      if (!response.ok) throw new Error('Session reset failed.');
    } catch (error) {
      console.error('Session reset failed:', error);
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <main translate="no" className="notranslate flex min-h-screen items-center justify-center bg-slate-50 p-6 text-slate-800">
          <section className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center shadow-lg">
            <h1 className="text-xl font-black">পোর্টালটি লোড করা যায়নি</h1>
            <p className="mt-2 text-sm text-slate-600">সেশন রিসেট করে আবার চেষ্টা করুন।</p>
            <button
              type="button"
              onClick={this.resetSessionAndReload}
              disabled={this.state.resetting}
              className="mt-5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
            >
              {this.state.resetting ? 'রিসেট হচ্ছে...' : 'Reset Session & Reload'}
            </button>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}
