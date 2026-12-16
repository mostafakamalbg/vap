import React, { useEffect, useLayoutEffect, useState } from 'react';
import { AgroProvider, useAgro } from './context/AgroContext';
import Navbar from './components/Navbar';
import Home from './components/public/Home';
import ProductCatalog from './components/public/ProductCatalog';
import AboutCompany from './components/public/AboutCompany';
import Footer from './components/public/Footer';
import AuthPage from './components/AuthPage';
import CreateCompanyPage from './components/CreateCompanyPage';
import OfficerDashboard from './components/OfficerDashboard';
import LogisticDashboard from './components/LogisticDashboard';
import DealerAccess from './components/DealerAccess';
import DealerLedgerPortal from './components/DealerLedgerPortal';
import DamageReturns from './components/admin/DamageReturns';
import { UiPreferencesProvider } from './context/UiPreferencesContext';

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
import MonthlyTargetReports from './components/admin/MonthlyTargetReports';
import AdminDataManagement from './components/admin/AdminDataManagement';
import FactoryDataReset from './components/admin/FactoryDataReset';
import CompanySettingsPage from './components/admin/CompanySettingsPage';
import PortalCompanyManagement from './components/admin/PortalCompanyManagement';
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
    authError,
    presenceError,
    cloudError,
    cloudReady,
    dataCompanyId
  } = useAgro();
  const canManagePortal = isSuperAdminRole(currentUser?.role) && Boolean(currentUser?.isSuperAdmin);
  const [activeTab, setActiveTab] = useState(() => (
    window.location.pathname === '/create-company'
      ? 'create-company'
      : window.location.pathname === '/portal-admin'
        ? 'portal-admin'
        : 'admin-login'
  ));
  const [invoiceToPrintId, setInvoiceToPrintId] = useState('');
  const [invoiceFormKey, setInvoiceFormKey] = useState(0);
  const [initialProductCategory, setInitialProductCategory] = useState('ALL');
  const [stockInHistoryOnOpen, setStockInHistoryOnOpen] = useState(false);
  const [stockInHistoryRefreshError, setStockInHistoryRefreshError] = useState('');
  const isAuthPage = ['admin-login', 'officer-login', 'officer-register', 'create-company'].includes(activeTab);

  useEffect(() => {
    const handlePopState = () => {
      if (window.location.pathname === '/portal-admin') {
        if (canManagePortal) {
          setActiveTab('portal-admin');
        } else {
          window.history.replaceState({}, '', currentUser ? '/' : '/login');
          setActiveTab(currentUser ? getLandingTab(currentUser) : 'admin-login');
        }
      } else if (window.location.pathname === '/create-company' && !currentUser) {
        setActiveTab('create-company');
      } else if (!currentUser || window.location.pathname === '/login') {
        if (window.location.pathname !== '/login' && window.location.pathname !== '/create-company') {
          window.history.replaceState({}, '', '/login');
        }
        setActiveTab('admin-login');
      } else {
        if (window.location.pathname === '/create-company' || window.location.pathname === '/login') {
          window.history.replaceState({}, '', '/');
        }
        setActiveTab(getLandingTab(currentUser));
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [currentUser, canManagePortal]);

  useEffect(() => {
    if (authLoading) return;
    if (window.location.pathname === '/portal-admin') {
      if (canManagePortal) {
        setActiveTab('portal-admin');
      } else {
        window.history.replaceState({}, '', currentUser ? '/' : '/login');
        setActiveTab(currentUser ? getLandingTab(currentUser) : 'admin-login');
      }
    } else if (currentUser && (window.location.pathname === '/login'
      || window.location.pathname === '/create-company')) {
      window.history.replaceState({}, '', '/');
      setActiveTab(getLandingTab(currentUser));
    } else if (!currentUser && window.location.pathname !== '/login'
      && window.location.pathname !== '/create-company') {
      window.history.replaceState({}, '', '/login');
      setActiveTab('admin-login');
    }
  }, [authLoading, currentUser, canManagePortal]);

  useLayoutEffect(() => {
    document.title = currentUser
      ? getCompanyBranding(currentUser).name
      : 'Agro ERP Portal';
  }, [currentUser]);

  const handleNavigate = (tab, category = 'ALL') => {
    if (tab === 'portal-admin') {
      if (!canManagePortal) return;
      if (window.location.pathname !== '/portal-admin') {
        window.history.pushState({}, '', '/portal-admin');
      }
      setActiveTab('portal-admin');
      return;
    }
    if (tab === 'create-company') {
      window.history.pushState({}, '', '/create-company');
      setActiveTab(tab);
      return;
    }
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
        'monthly-sales-reports'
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
        'monthly-sales-reports'
      ].includes(tab) ? tab : 'logistic-dashboard');
    } else if (currentUser?.role === DEALER_ROLE) {
      setActiveTab(tab === 'dealer-ledger-portal' ? tab : 'dealer-ledger-portal');
    } else if ([OFFICER_ROLE, SO_ROLE].includes(currentUser?.role)) {
      setActiveTab(tab === 'officer-dashboard'
        || (currentUser?.role === SO_ROLE
          && ['monthly-sales-reports', 'dashboard-reports', 'cash-dashboard'].includes(tab))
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
      if (activeTab === 'create-company') {
        return <CreateCompanyPage onNavigate={handleNavigate} onLoginSuccess={handleLoginSuccess} />;
      }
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
        && ['monthly-sales-reports', 'dashboard-reports', 'cash-dashboard'].includes(activeTab))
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
    if (activeTab === 'portal-admin') {
      return canManagePortal
        ? <PortalCompanyManagement />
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
    if (activeTab === 'monthly-sales-reports') return <MonthlyTargetReports />;
    return <Home onNavigate={handleNavigate} />;
  };

  return (
    <UiPreferencesProvider>
      <div className="min-h-screen flex flex-col bg-slate-50 text-slate-800">
        <Navbar
          activeTab={activeTab}
          setActiveTab={handleNavigate}
          portalMode={!currentUser || isAuthPage}
        />

        <main className="flex-grow">
          {authLoading && !currentUser ? (
            <div className="flex min-h-[50vh] items-center justify-center text-sm font-semibold text-slate-500">সেশন যাচাই হচ্ছে...</div>
          ) : currentUser && dataCompanyId !== (currentUser.companyId || 'valid-agro') && cloudError ? (
            <div role="alert" className="mx-auto mt-8 max-w-2xl rounded-lg bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
              কোম্পানির ডেটা লোড করা যায়নি: {cloudError}
            </div>
          ) : currentUser && (!cloudReady || dataCompanyId !== (currentUser.companyId || 'valid-agro')) ? (
            <div className="flex min-h-[50vh] items-center justify-center text-sm font-semibold text-slate-500">কোম্পানির ডেটা লোড হচ্ছে...</div>
          ) : (
            <>
              {cloudError && currentUser && (
                <div role="alert" className="mx-auto mt-4 max-w-7xl rounded-lg bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
                  অনলাইন ডেটা সিঙ্ক হয়নি: {cloudError}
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
              {renderActivePage()}
            </>
          )}
        </main>

        {currentUser && !isAuthPage && <Footer onNavigate={handleNavigate} />}
      </div>
    </UiPreferencesProvider>
  );
}

export default function App() {
  return (
    <AgroProvider>
      <AppContent />
    </AgroProvider>
  );
}
