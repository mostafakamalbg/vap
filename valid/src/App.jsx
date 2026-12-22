import React, { useEffect, useLayoutEffect, useState } from 'react';
import { AgroProvider, useAgro } from './context/AgroContext';
import Navbar from './components/Navbar';
import Home from './components/public/Home';
import ProductCatalog from './components/public/ProductCatalog';
import AboutCompany from './components/public/AboutCompany';
import Footer from './components/public/Footer';
import AuthPage from './components/AuthPage';
import PlatformPortalApp from './components/PlatformPortalApp';
import SaraErpSite from './components/SaraErpSite';
import OfficerDashboard from './components/OfficerDashboard';
import LogisticDashboard from './components/LogisticDashboard';
import DealerAccess from './components/DealerAccess';
import DealerLedgerPortal from './components/DealerLedgerPortal';
import DamageReturns from './components/admin/DamageReturns';
import { UiPreferencesProvider } from './context/UiPreferencesContext';
import { PwaInstallProvider } from './context/PwaInstallContext';
import { SessionCatalogProvider } from './context/SessionCatalogContext';

// Admin / ERP Modules
import AdminAccess from './components/admin/AdminAccess';
import InvoiceGenerator from './components/admin/InvoiceGenerator';
import InvoiceList from './components/admin/InvoiceList';
import StockManagement from './components/admin/StockManagement';
import DealerLedger from './components/admin/DealerLedger';
import OfficerPerformance from './components/admin/OfficerPerformance';
import DashboardReports from './components/admin/DashboardReports';
import CashDashboard from './components/admin/CashDashboard';
import SalesAgreement from './components/admin/SalesAgreement';
import AdminDataManagement from './components/admin/AdminDataManagement';
import FactoryDataReset from './components/admin/FactoryDataReset';
import CompanySettingsPage from './components/admin/CompanySettingsPage';
import {
  ASM_ROLE,
  DEALER_ROLE,
  OFFICER_ROLE,
  RSM_ROLE,
  SO_ROLE,
  isAdminRole,
  isLogisticOfficerRole,
  isSuperAdminRole
} from '../shared/roles';
import { getCompanyBranding } from '../shared/companyBranding';
import {
  isFosolSurokkhaHost,
  isPlatformPortalHost,
  isSaraErpLandingHost
} from './utils/domains';
import {
  applyDocumentBranding,
  getInitialDocumentBranding,
  resolveFavicon,
  resolveManifestHref
} from './utils/documentBranding';

function getStoredActiveTab(user) {
  try {
    const key = `vap_active_tab_${window.location.hostname}_${user?.id || ''}`;
    const stored = window.sessionStorage.getItem(key);
    if (isLogisticOfficerRole(user?.role)) {
      const allowedTabs = [
        'logistic-dashboard',
        'admin-access',
        'inventory',
        'invoice-list',
        'new-invoice',
        'dealer-ledger',
        'damage-returns',
        'cash-dashboard'
      ];
      return allowedTabs.includes(stored) ? stored : getLandingTab(user);
    }
    return stored && !['admin-login', 'officer-login', 'officer-register', 'create-company', 'portal-admin'].includes(stored)
      ? stored
      : getLandingTab(user);
  } catch {
    return getLandingTab(user);
  }
}

function getLandingTab(user) {
  return isAdminRole(user?.role)
    || user?.role === ASM_ROLE
    || user?.role === RSM_ROLE
    ? 'dashboard-reports'
    : isLogisticOfficerRole(user?.role)
      ? 'logistic-dashboard'
      : user?.role === DEALER_ROLE
        ? 'dealer-ledger-portal'
        : 'officer-dashboard';
}

function AppContent() {
  const {
    currentUser,
    authLoading,
    authResolved,
    authError,
    retrySessionInitialization,
    tenantBranding,
    tenantBrandingLoading,
    tenantBrandingResolved,
    presenceError,
    cloudError,
    cloudReady,
    dataCompanyId
  } = useAgro();
  const [activeTab, setActiveTab] = useState('admin-login');
  const [invoiceToPrintId, setInvoiceToPrintId] = useState('');
  const [invoiceFormKey, setInvoiceFormKey] = useState(0);
  const [initialProductCategory, setInitialProductCategory] = useState('ALL');
  const [stockInHistoryOnOpen, setStockInHistoryOnOpen] = useState(false);
  const [stockInHistoryRefreshError, setStockInHistoryRefreshError] = useState('');
  const isAuthPage = ['admin-login', 'officer-login', 'officer-register'].includes(activeTab);
  const dashboardRole = isLogisticOfficerRole(currentUser?.role)
    ? 'logistic'
    : currentUser?.role === DEALER_ROLE
      ? 'dealer'
      : [OFFICER_ROLE, SO_ROLE].includes(currentUser?.role)
        ? 'officer'
        : [RSM_ROLE, ASM_ROLE].includes(currentUser?.role)
          ? 'sales-manager'
          : '';
  const showSaraLanding = !currentUser
    && authResolved
    && window.location.pathname === '/'
    && isSaraErpLandingHost();

  useEffect(() => {
    const handlePopState = () => {
      if (window.location.pathname === '/portal-admin'
        || window.location.pathname === '/create-company') {
        window.history.replaceState({}, '', currentUser ? '/' : '/login');
        setActiveTab(currentUser ? getStoredActiveTab(currentUser) : 'admin-login');
      } else if (window.location.pathname === '/' && !currentUser) {
        setActiveTab('admin-login');
      } else if (!currentUser || window.location.pathname === '/login') {
        if (window.location.pathname !== '/login') window.history.replaceState({}, '', '/login');
        setActiveTab('admin-login');
      } else if (isAuthPage) {
        setActiveTab(getStoredActiveTab(currentUser));
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [currentUser, isAuthPage]);

  useEffect(() => {
    if (!authResolved) return;
    if (window.location.pathname === '/portal-admin'
      || window.location.pathname === '/create-company') {
      window.history.replaceState({}, '', currentUser ? '/' : '/login');
      setActiveTab(currentUser ? getStoredActiveTab(currentUser) : 'admin-login');
    } else if (!currentUser && window.location.pathname === '/') {
      setActiveTab('admin-login');
    } else if (currentUser) {
      if (window.location.pathname === '/login') window.history.replaceState({}, '', '/');
      if (isAuthPage || activeTab === 'admin-login') {
        setActiveTab(getStoredActiveTab(currentUser));
      }
    } else if (window.location.pathname !== '/login') {
      window.history.replaceState({}, '', '/login');
      setActiveTab('admin-login');
    }
  }, [authResolved, activeTab, currentUser, isAuthPage]);

  useEffect(() => {
    if (!authResolved || !currentUser || isAuthPage) return;
    try {
      const key = `vap_active_tab_${window.location.hostname}_${currentUser.id}`;
      window.sessionStorage.setItem(key, activeTab);
    } catch (error) {
      console.warn('Current page could not be saved:', error instanceof Error ? error.name : 'UnknownError');
    }
  }, [activeTab, authResolved, currentUser, isAuthPage]);

  useLayoutEffect(() => {
    if (isFosolSurokkhaHost(window.location.hostname)) return;
    if (!currentUser && tenantBrandingLoading) return;
    const company = currentUser
      ? getCompanyBranding(currentUser)
      : tenantBrandingResolved
        ? tenantBranding
        : null;
    const initialBranding = getInitialDocumentBranding(window.location.hostname);
    applyDocumentBranding({
      title: company?.name || initialBranding.title,
      shortName: company?.shortName || initialBranding.title,
      favicon: company
        ? resolveFavicon(window.location.hostname, company)
        : initialBranding.favicon,
      manifest: resolveManifestHref(company),
      iconVersion: company?.iconVersion,
      themeColor: company?.themeColor || '#f8fafc'
    });
  }, [currentUser, tenantBranding, tenantBrandingLoading, tenantBrandingResolved]);

  const handleNavigate = (tab, category = 'ALL') => {
    if (tab === 'portal-admin' || tab === 'create-company') return;
    if (['admin-login', 'officer-login', 'officer-register'].includes(tab) && !currentUser) {
      if (window.location.pathname !== '/login') window.history.pushState({}, '', '/login');
      setActiveTab(tab);
      return;
    }
    const customCompany = Boolean(currentUser?.companyId && currentUser.companyId !== 'valid-agro');
    if (tab === 'inventory') {
      setStockInHistoryOnOpen(false);
      setStockInHistoryRefreshError('');
    }
    const publicTabs = ['website-home', 'website-products', 'website-about', 'dealer-access'];
    const authTabs = ['admin-login', 'officer-login', 'officer-register'];
    if (publicTabs.includes(tab) || authTabs.includes(tab)) {
      if (!currentUser) {
        if (window.location.pathname !== '/login') window.history.pushState({}, '', '/login');
        setActiveTab(tab === 'dealer-access' ? 'dealer-access' : 'admin-login');
        return;
      }
      if (customCompany && tab !== 'website-products') {
        window.history.replaceState({}, '', '/');
        setActiveTab(getLandingTab(currentUser));
        return;
      }
      if (tab === 'website-products') setInitialProductCategory(category);
      setActiveTab(tab);
      if (window.location.pathname !== '/') window.history.replaceState({}, '', '/');
      return;
    }

    if (window.location.pathname !== '/') window.history.replaceState({}, '', '/');
    if (isAdminRole(currentUser?.role)) {
      setActiveTab(tab === 'company-settings' && !isSuperAdminRole(currentUser?.role)
        ? getLandingTab(currentUser)
        : tab);
    } else if (currentUser?.role === RSM_ROLE || currentUser?.role === ASM_ROLE) {
      const reportTabs = [
        'inventory',
        'invoice-list',
        'dealer-ledger',
        'dashboard-reports',
        'cash-dashboard',
      ];
      setActiveTab((currentUser?.role === ASM_ROLE && tab === 'admin-access')
        || reportTabs.includes(tab) ? tab : 'dashboard-reports');
    } else if (isLogisticOfficerRole(currentUser?.role)) {
      setActiveTab([
        'logistic-dashboard',
        'admin-access',
        'inventory',
        'invoice-list',
        'new-invoice',
        'dealer-ledger',
        'damage-returns',
        'cash-dashboard',
      ].includes(tab) ? tab : 'logistic-dashboard');
    } else if (currentUser?.role === DEALER_ROLE) {
      setActiveTab(tab === 'dealer-ledger-portal' ? tab : 'dealer-ledger-portal');
    } else if ([OFFICER_ROLE, SO_ROLE].includes(currentUser?.role)) {
      setActiveTab(tab === 'officer-dashboard'
        || (currentUser?.role === SO_ROLE
          && ['dashboard-reports', 'cash-dashboard'].includes(tab))
        ? tab
        : 'officer-dashboard');
    } else {
      setActiveTab(tab === 'officer-dashboard' ? 'officer-login' : 'admin-login');
    }
  };

  const handleStartNewInvoice = () => {
    setInvoiceToPrintId('');
    setInvoiceFormKey((key) => key + 1);
    handleNavigate('new-invoice');
  };

  const handleLoginSuccess = (user) => {
    if (!user || typeof user !== 'object') {
      throw new Error('লগইন থেকে ব্যবহারকারীর তথ্য পাওয়া যায়নি।');
    }
    window.history.replaceState({}, '', '/');
    setActiveTab(getLandingTab(user));
  };

  const renderActivePage = () => {
    if (!currentUser) {
      if (activeTab === 'dealer-access') {
        return <DealerAccess onNavigate={handleNavigate} onLoginSuccess={handleLoginSuccess} />;
      }
      return (
        <AuthPage
          key={activeTab}
          initialRole={activeTab}
          onNavigate={handleNavigate}
          onLoginSuccess={handleLoginSuccess}
        />
      );
    }
    if (activeTab === 'dealer-access' && !currentUser) {
      return <DealerAccess onNavigate={handleNavigate} onLoginSuccess={handleLoginSuccess} />;
    }
    if (['admin-login', 'officer-login', 'officer-register'].includes(activeTab)) {
      return (
        <AuthPage
          key={activeTab}
          initialRole={activeTab}
          onNavigate={handleNavigate}
          onLoginSuccess={handleLoginSuccess}
        />
      );
    }
    if (
      [OFFICER_ROLE, SO_ROLE].includes(currentUser?.role)
      && !(currentUser?.role === SO_ROLE
        && ['dashboard-reports', 'cash-dashboard'].includes(activeTab))
      && !['website-home', 'website-products', 'website-about'].includes(activeTab)
    ) return <OfficerDashboard />;
    if (currentUser?.role === DEALER_ROLE
      && !['website-home', 'website-products', 'website-about'].includes(activeTab)) {
      return <DealerLedgerPortal />;
    }
    if (!currentUser && !['website-home', 'website-products', 'website-about'].includes(activeTab)) {
      return <AuthPage key="admin-login" initialRole="admin-login" onNavigate={handleNavigate} onLoginSuccess={handleLoginSuccess} />;
    }
    if (activeTab === 'website-home') return <Home onNavigate={handleNavigate} />;
    if (activeTab === 'website-products') {
      return (
        <ProductCatalog
          initialCategory={initialProductCategory}
          onSelectProductForInvoice={[OFFICER_ROLE, SO_ROLE].includes(currentUser?.role)
            ? () => handleNavigate('officer-dashboard')
            : handleStartNewInvoice}
          actionLabel={[OFFICER_ROLE, SO_ROLE].includes(currentUser?.role) ? 'অর্ডার করুন' : 'ইনভয়েসে যোগ করুন'}
        />
      );
    }
    if (activeTab === 'website-about') return <AboutCompany />;
    if (activeTab === 'admin-access') {
      return <AdminAccess onInvoiceCreated={(invoice) => {
        setInvoiceToPrintId(invoice.id);
        setActiveTab('invoice-list');
      }} onStockInApproved={(refreshError) => {
        setStockInHistoryOnOpen(true);
        setStockInHistoryRefreshError(refreshError);
        setActiveTab('inventory');
      }} />;
    }
    if (activeTab === 'company-settings') {
      return isSuperAdminRole(currentUser?.role)
        ? <CompanySettingsPage />
        : <Home onNavigate={handleNavigate} />;
    }
    if (activeTab === 'new-invoice') {
      return (
        <InvoiceGenerator
          key={invoiceFormKey}
          onViewInvoices={() => handleNavigate('invoice-list')}
          onInvoiceCreated={() => {
            setInvoiceToPrintId('');
            setInvoiceFormKey((key) => key + 1);
          }}
          editInvoiceData={null}
          onCancelEdit={() => {
            setInvoiceFormKey((key) => key + 1);
          }}
        />
      );
    }
    if (activeTab === 'invoice-list') {
      return (
        <InvoiceList
          onNewInvoiceClick={handleStartNewInvoice}
          initialInvoiceId={invoiceToPrintId}
        />
      );
    }
    if (activeTab === 'inventory') {
      return (
        <StockManagement
          initialTab={stockInHistoryOnOpen ? 'stock-in-history' : 'inventory'}
          initialRefreshError={stockInHistoryRefreshError}
        />
      );
    }
    if (activeTab === 'damage-returns') return <DamageReturns />;
    if (activeTab === 'dealer-ledger') return <DealerLedger />;
    if (activeTab === 'officer-tracking') return <OfficerPerformance />;
    if (activeTab === 'cash-dashboard') return <CashDashboard />;
    if (activeTab === 'logistic-dashboard') {
      return isLogisticOfficerRole(currentUser?.role)
        ? <LogisticDashboard onNavigate={handleNavigate} />
        : <Home onNavigate={handleNavigate} />;
    }
    if (activeTab === 'dashboard-reports') {
      return isLogisticOfficerRole(currentUser?.role)
        ? <LogisticDashboard onNavigate={handleNavigate} />
        : <DashboardReports onNavigate={handleNavigate} />;
    }
    if (activeTab === 'data-management') return <AdminDataManagement />;
    if (activeTab === 'factory-reset') return <FactoryDataReset />;
    if (activeTab === 'sales-agreements') return <SalesAgreement />;
    return <Home onNavigate={handleNavigate} />;
  };

  return (
    <UiPreferencesProvider authenticated={Boolean(currentUser)}>
      <div
        data-app="valid"
        data-dashboard-role={dashboardRole || undefined}
        className="dashboard-shell min-h-screen min-w-0 overflow-x-hidden flex flex-col bg-slate-50 text-slate-800"
      >
        {!authResolved && !currentUser ? (
          <main className="flex flex-grow items-center justify-center px-4">
            <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm">
              <p className="text-sm font-bold text-slate-700">
                {authLoading ? 'সেশন যাচাই হচ্ছে...' : 'সেশন যাচাই করা যায়নি।'}
              </p>
              {authError && <p role="alert" className="mt-2 text-sm text-rose-700">{authError}</p>}
              {!authLoading && (
                <button type="button" onClick={retrySessionInitialization} className="mt-4 rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white hover:bg-blue-800">
                  আবার চেষ্টা করুন
                </button>
              )}
            </div>
          </main>
        ) : showSaraLanding ? (
          <SaraErpSite
            onOpenTenantLogin={() => {
              window.location.assign('/login');
            }}
            onOpenPortalLogin={() => {
              window.location.assign('/portal-admin');
            }}
          />
        ) : !currentUser && tenantBrandingLoading ? (
          <main className="flex min-h-screen items-center justify-center text-sm font-semibold text-slate-500">কোম্পানির পরিচিতি লোড হচ্ছে...</main>
          ) : currentUser && dataCompanyId !== (currentUser.companyId || 'valid-agro') && cloudError ? (
          <>
            <Navbar activeTab={activeTab} setActiveTab={handleNavigate} />
            <main className="flex-grow">
            <div role="alert" className="mx-auto mt-8 max-w-2xl rounded-lg bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
              কোম্পানির ডেটা লোড করা যায়নি: {cloudError}
            </div>
            </main>
          </>
          ) : currentUser && (!cloudReady || dataCompanyId !== (currentUser.companyId || 'valid-agro')) ? (
          <>
            <Navbar activeTab={activeTab} setActiveTab={handleNavigate} />
            <main className="flex-grow">
            <div className="flex min-h-[50vh] items-center justify-center text-sm font-semibold text-slate-500">কোম্পানির ডেটা লোড হচ্ছে...</div>
            </main>
          </>
          ) : (
            <>
              <Navbar activeTab={activeTab} setActiveTab={handleNavigate} />
              {cloudError && currentUser && (
                <div role="alert" className="mx-auto mt-4 max-w-7xl rounded-lg bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
                  ডেটা সিঙ্ক করা যায়নি: {cloudError}
                </div>
              )}
              {authError && !currentUser && activeTab.includes('login') && (
                <div role="alert" className="mx-auto mt-4 max-w-2xl rounded-lg bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">
                  {authError}
                </div>
              )}
              {presenceError && currentUser && (
                <div role="alert" className="mx-auto mt-4 max-w-7xl rounded-lg bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">
                  সক্রিয় সেশন আপডেট হয়নি: {presenceError}
                </div>
              )}
              <main className="flex-grow">{renderActivePage()}</main>
              {currentUser && !isAuthPage && (
                <Footer
                  onNavigate={handleNavigate}
                  onStartNewInvoice={handleStartNewInvoice}
                />
              )}
            </>
          )}
      </div>
    </UiPreferencesProvider>
  );
}

export default function App() {
  if (isSaraErpLandingHost() && window.location.pathname === '/') {
    return (
      <SaraErpSite
        onOpenTenantLogin={() => window.location.assign('/login')}
        onOpenPortalLogin={() => window.location.assign('/portal-admin')}
      />
    );
  }
  if (isSaraErpLandingHost()
    && ['/portal-admin', '/create-company'].includes(window.location.pathname)) {
    return <PlatformPortalApp />;
  }
  if (isSaraErpLandingHost()) {
    return (
      <AgroProvider>
        <SessionCatalogProvider>
          <PwaInstallProvider>
            <AppContent />
          </PwaInstallProvider>
        </SessionCatalogProvider>
      </AgroProvider>
    );
  }
  if (isPlatformPortalHost()) return <PlatformPortalApp />;
  return (
    <AgroProvider>
      <SessionCatalogProvider>
        <PwaInstallProvider>
          <AppContent />
        </PwaInstallProvider>
      </SessionCatalogProvider>
    </AgroProvider>
  );
}
