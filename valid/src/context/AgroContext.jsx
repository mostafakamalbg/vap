import { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
import {
  INITIAL_PRODUCTS,
  INITIAL_OFFICERS,
  INITIAL_DEALERS,
  INITIAL_INVOICES,
  INITIAL_STOCK_IN,
  INITIAL_DAMAGES,
  INITIAL_PAYMENTS
} from '../data/initialData';
import {
  formatDealerCode,
  getNextDealerCode,
  normalizeDealerAssignment,
  normalizeOfficerCode
} from '../../shared/codes';
import {
  deduplicatePayments,
  getPaymentAmount,
  isDealerBalanceCredit,
  isDealerCollection,
  normalizePaymentMethod
} from '../../shared/paymentMethods';
import { applyInvoiceStockChanges } from '../../shared/invoiceStock';
import {
  canAccessHeadOfficeStock,
  DEFAULT_DEPOT_ID,
  DEPOTS,
  applyGypsumStockBalances,
  getProductsForDepot,
  getLogisticOfficerDepotId,
  HEAD_OFFICE_DEPOT_ID,
  isValidDepotId,
  resolveRecordDepotId
} from '../../shared/depots';
import { getInvoicePackageCount, getItemCartons } from '../../shared/invoiceCartons';
import { getInvoiceSalesAmount, roundCurrency } from '../../shared/invoiceTotals';
import { calculateOfficerFinancials, filterOfficerRecordsByPeriod } from '../../shared/officerFinancials';
import { getDealerNetDue } from '../../shared/dealerLedger';
import { getOfficerPreviousDueTotal } from '../../shared/officerLedger';
import { clearMatchingDealerDueFields } from '../../shared/staleDealerDues';
import { getOfficerSalesTarget } from '../../shared/officerSalesTargets';
import { isRemovedOfficerRosterEntry, normalizeOfficerName } from '../../shared/officerIdentity';
import { getStockInQuantities } from '../../shared/quantityUnits';
import { STOCK_RECONCILIATION_START_DATE } from '../../shared/stockReconciliation';
import { normalizeHotlineNumber } from '../../shared/companyContact';
import { normalizeProductDisplayNames } from '../../shared/productNames';
import {
  DEALER_ROLE,
  isAdminRole,
  isDataWriterRole,
  isGeneralAdminRole,
  isLogisticOfficerRole,
  LOGISTIC_OFFICER_ROLE,
  SUPER_ADMIN_ROLE
} from '../../shared/roles';
import { readJsonResponse } from '../utils/api';
import { sortProductsByCode } from '../../shared/productSorting';
import { getCompanyBranding } from '../../shared/companyBranding';
import { getChallanCounts } from '../../shared/salesChallans';

const AgroContext = createContext();
const protectedLocalStorageKeys = new Set();
const legacyCompanyId = 'valid-agro';
const localCacheKeys = {
  products: 'vap_products_v5',
  officers: 'vap_officers_v5',
  dealers: 'vap_dealers_v5',
  invoices: 'vap_invoices_v5',
  stockInLogs: 'vap_stock_in_v5',
  damageLogs: 'vap_damages_v5',
  payments: 'vap_payments_v5',
  salesAgreements: 'vap_sales_agreements_v1'
};

function getLocalCacheKey(key, companyId) {
  return companyId === legacyCompanyId
    ? key
    : `${key}_${encodeURIComponent(companyId)}`;
}

function getTenantRecordPrefix(companyId) {
  return companyId && companyId !== legacyCompanyId
    ? `${companyId.slice(-16)}-`
    : '';
}

function readStoredArray(key, fallback) {
  try {
    const stored = window.localStorage.getItem(key);
    if (stored == null) return fallback;
    const records = JSON.parse(stored);
    if (!Array.isArray(records)
      || records.some((record) => !record || typeof record !== 'object' || Array.isArray(record))) {
      throw new TypeError('Expected an array of records.');
    }
    return records;
  } catch (error) {
    protectedLocalStorageKeys.add(key);
    console.warn(`Ignoring invalid local cache for ${key}:`, error instanceof Error ? error.name : 'UnknownError');
    return fallback;
  }
}

function persistStoredArray(key, records) {
  if (protectedLocalStorageKeys.has(key)) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(records));
  } catch (error) {
    console.error(`Local cache write failed for ${key}:`, error instanceof Error ? error.name : 'UnknownError');
  }
}

const isSalesInvoice = (invoice) =>
  !['dealer_return', 'factory_damage', 'depot_factory_return'].includes(invoice.invoiceType);

const getEffectiveStockInvoice = (invoice) => (
  invoice?.date >= STOCK_RECONCILIATION_START_DATE ? invoice : null
);

const isInvoicePaymentRecord = (payment) => (
  Boolean(payment?.sourceInvoiceId)
  || /(?:invoice|চালান)\s*#/i.test(String(payment?.reference || ''))
);

function normalizeBusinessRecords(type, records, officers = []) {
  const activeRecords = type === 'officers'
    ? records.filter((record) => !isRemovedOfficerRosterEntry(record))
    : records;
  return activeRecords.map((record) => {
    const normalized = Object.fromEntries(Object.entries(record).map(([key, value]) => (
      [key, normalizeHotlineNumber(value)]
    )));
    if (['invoices', 'stockInLogs', 'damageLogs', 'payments'].includes(type)) {
      normalized.depotId = resolveRecordDepotId(record);
    }
    if (type === 'officers') {
      normalized.id = String(record.id || record.officerId || normalizeOfficerCode(record.code, record.designation));
      normalized.code = normalizeOfficerCode(record.code, record.designation);
      normalized.name = String(record.name || record.officerName || record.fullName || '').trim();
      normalized.phone = String(record.phone || record.mobileNo || '').trim();
      normalized.designation = String(record.designation || record.roleDesignation || '').trim();
      normalized.territory = String(record.territory || record.areaName || '').trim();
    }
    if (type === 'dealers') {
      normalized.code = formatDealerCode(record.code);
      const dealer = normalizeDealerAssignment(normalized, officers);
      return {
        ...dealer,
        ...clearMatchingDealerDueFields(dealer, 215322).patch
      };
    }
    if (record.officerCode) normalized.officerCode = normalizeOfficerCode(record.officerCode);
    if (record.dealerCode) normalized.dealerCode = formatDealerCode(record.dealerCode);
    return normalized;
  });
}

function getInvoicePaymentFields(invoice) {
  const paymentMethod = normalizePaymentMethod(invoice.paymentMethod);
  if (paymentMethod !== 'credit') return { paymentMethod };

  const invoiceAmount = getInvoiceSalesAmount(invoice);
  const previousDue = Number(invoice.previousDue) || 0;
  const netPayable = invoiceAmount + previousDue;
  const dueAmount = Math.max(0, netPayable);
  return {
    paymentMethod,
    paidAmount: 0,
    netPayable,
    dueAmount,
    currentDue: dueAmount
  };
}

function escapeXml(value) {
  return String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function createExcelWorksheet(name, rows) {
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row || {})))];
  const tableRows = columns.length > 0
    ? [
        columns,
        ...rows.map((row) => columns.map((column) => {
          const value = row?.[column];
          return value != null && typeof value === 'object'
            ? JSON.stringify(value)
            : value == null
              ? ''
              : String(value);
        }))
      ]
    : [['তথ্য'], ['কোনো তথ্য নেই']];

  const xmlRows = tableRows.map((row) => (
    `<Row>${row.map((cell) => (
      `<Cell><Data ss:Type="String" xml:space="preserve">${escapeXml(cell)}</Data></Cell>`
    )).join('')}</Row>`
  )).join('');

  return `<Worksheet ss:Name="${name}"><Table>${xmlRows}</Table></Worksheet>`;
}

export function AgroProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [selectedDepotId, setSelectedDepotId] = useState(DEFAULT_DEPOT_ID);
  const [authLoading, setAuthLoading] = useState(true);
  const [authResolved, setAuthResolved] = useState(false);
  const [authAttempt, setAuthAttempt] = useState(0);
  const [authError, setAuthError] = useState('');
  const [tenantBranding, setTenantBranding] = useState(() => (
    getCompanyBranding({ companyId: legacyCompanyId })
  ));
  const [tenantBrandingLoading, setTenantBrandingLoading] = useState(true);
  const [tenantBrandingResolved, setTenantBrandingResolved] = useState(false);
  const [presenceError, setPresenceError] = useState('');
  const [cloudError, setCloudError] = useState('');
  const [cloudReady, setCloudReady] = useState(false);
  const [dataCompanyId, setDataCompanyId] = useState('');
  const [gypsumStockBalances, setGypsumStockBalances] = useState([]);
  const [gypsumStockBalanceKey, setGypsumStockBalanceKey] = useState('');

  // Version 5 storage keys for continuous serial 1 to 83 dealer codes and 26 products
  const [products, setProducts] = useState(() => {
    return sortProductsByCode(normalizeProductDisplayNames(
      readStoredArray('vap_products_v5', INITIAL_PRODUCTS)
    ));
  });

  const [officers, setOfficers] = useState(() => {
    return normalizeBusinessRecords('officers', readStoredArray('vap_officers_v5', INITIAL_OFFICERS));
  });

  const [dealers, setDealers] = useState(() => {
    return normalizeBusinessRecords(
      'dealers',
      readStoredArray('vap_dealers_v5', INITIAL_DEALERS),
      officers
    );
  });

  const [invoices, setInvoices] = useState(() => {
    return normalizeProductDisplayNames(normalizeBusinessRecords(
      'invoices',
      readStoredArray('vap_invoices_v5', INITIAL_INVOICES)
    ));
  });

  const [stockInLogs, setStockInLogs] = useState(() => {
    return normalizeProductDisplayNames(normalizeBusinessRecords(
      'stockInLogs',
      readStoredArray('vap_stock_in_v5', INITIAL_STOCK_IN)
    ));
  });

  const [damageLogs, setDamageLogs] = useState(() => {
    return normalizeProductDisplayNames(normalizeBusinessRecords(
      'damageLogs',
      readStoredArray('vap_damages_v5', INITIAL_DAMAGES)
    ));
  });
  const [payments, setPayments] = useState(() => {
    return normalizeBusinessRecords('payments', readStoredArray('vap_payments_v5', INITIAL_PAYMENTS));
  });
  const [salesAgreements, setSalesAgreements] = useState(() => {
    return normalizeBusinessRecords('salesAgreements', readStoredArray('vap_sales_agreements_v1', []));
  });
  const isLockedLogisticOfficer = isLogisticOfficerRole(currentUser?.role);
  const assignedLogisticDepotId = getLogisticOfficerDepotId(currentUser);
  const activeDepotId = isLockedLogisticOfficer
    ? assignedLogisticDepotId
    : selectedDepotId === HEAD_OFFICE_DEPOT_ID
      && !canAccessHeadOfficeStock(currentUser?.role)
      ? DEFAULT_DEPOT_ID
      : selectedDepotId;
  const productsForSelectedDepot = useMemo(() => {
    if (isLockedLogisticOfficer) {
      return cloudReady && isValidDepotId(activeDepotId) ? products : [];
    }
    const locallyScopedProducts = getProductsForDepot(products, invoices, stockInLogs, activeDepotId);
    const companyId = currentUser?.companyId || legacyCompanyId;
    if (gypsumStockBalanceKey !== `${companyId}:${activeDepotId}`) return locallyScopedProducts;
    return applyGypsumStockBalances(locallyScopedProducts, gypsumStockBalances);
  }, [
    products,
    invoices,
    stockInLogs,
    activeDepotId,
    isLockedLogisticOfficer,
    cloudReady,
    currentUser,
    gypsumStockBalances,
    gypsumStockBalanceKey
  ]);
  const depotInvoices = useMemo(
    () => invoices.filter((record) => resolveRecordDepotId(record) === activeDepotId),
    [invoices, activeDepotId]
  );
  const depotPayments = useMemo(
    () => payments.filter((record) => resolveRecordDepotId(record) === activeDepotId),
    [payments, activeDepotId]
  );
  const depotStockInLogs = useMemo(
    () => stockInLogs.filter((record) => resolveRecordDepotId(record) === activeDepotId),
    [stockInLogs, activeDepotId]
  );
  const depotDamageLogs = useMemo(
    () => damageLogs.filter((record) => resolveRecordDepotId(record) === activeDepotId),
    [damageLogs, activeDepotId]
  );
  const depotDealers = useMemo(
    () => dealers.filter((record) => resolveRecordDepotId(record) === activeDepotId),
    [dealers, activeDepotId]
  );
  const depotOfficers = useMemo(
    () => officers.filter((record) => (
      !isLogisticOfficerRole(record.role || record.designation)
      && [
        record.depotId,
        record.assignedDepotId,
        record.primaryDepotId,
        record.logisticDepotId,
        ...(Array.isArray(record.depotIds) ? record.depotIds : []),
        typeof record.depot === 'string' ? record.depot : record.depot?.id,
        record.depot?.depotId
      ].some((value) => String(value || '').trim() === activeDepotId)
    )),
    [officers, activeDepotId]
  );
  const selectDepot = (depotId) => {
    if (!isValidDepotId(depotId)) throw new Error('সঠিক ডিপো নির্বাচন করুন।');
    if (isLockedLogisticOfficer && depotId !== assignedLogisticDepotId) {
      throw new Error('আপনার নির্ধারিত ডিপো পরিবর্তন করার অনুমতি নেই।');
    }
    if (depotId === HEAD_OFFICE_DEPOT_ID && !canAccessHeadOfficeStock(currentUser?.role)) {
      throw new Error('হেড অফিস স্টক দেখার অনুমতি নেই।');
    }
    if (!isLockedLogisticOfficer) setSelectedDepotId(depotId);
  };
  const localRecordsRef = useRef({
    products,
    officers,
    dealers,
    invoices,
    stockInLogs,
    damageLogs,
    payments,
    salesAgreements
  });
  const syncQueueRef = useRef({});
  const activeCompanyIdRef = useRef('');
  const syncErrorsRef = useRef(new Map());
  const updateCloudError = (key, message) => {
    if (message) {
      syncErrorsRef.current.set(key, message);
    } else {
      syncErrorsRef.current.delete(key);
    }
    setCloudError([...syncErrorsRef.current.values()][0] || '');
  };

  // Save to LocalStorage
  useEffect(() => {
    if (!currentUser || !cloudReady || currentUser.role === DEALER_ROLE
      || dataCompanyId !== (currentUser.companyId || legacyCompanyId)) return;
    persistStoredArray(getLocalCacheKey(localCacheKeys.products, currentUser.companyId || legacyCompanyId), products);
  }, [products, currentUser, cloudReady, dataCompanyId]);

  useEffect(() => {
    if (!currentUser || !cloudReady || currentUser.role === DEALER_ROLE
      || dataCompanyId !== (currentUser.companyId || legacyCompanyId)) return;
    persistStoredArray(getLocalCacheKey(localCacheKeys.officers, currentUser.companyId || legacyCompanyId), officers);
  }, [officers, currentUser, cloudReady, dataCompanyId]);

  useEffect(() => {
    if (!currentUser || !cloudReady || currentUser.role === DEALER_ROLE
      || dataCompanyId !== (currentUser.companyId || legacyCompanyId)) return;
    persistStoredArray(getLocalCacheKey(localCacheKeys.dealers, currentUser.companyId || legacyCompanyId), dealers);
  }, [dealers, currentUser, cloudReady, dataCompanyId]);

  useEffect(() => {
    if (!currentUser || !cloudReady || currentUser.role === DEALER_ROLE
      || dataCompanyId !== (currentUser.companyId || legacyCompanyId)) return;
    persistStoredArray(getLocalCacheKey(localCacheKeys.invoices, currentUser.companyId || legacyCompanyId), invoices);
  }, [invoices, currentUser, cloudReady, dataCompanyId]);

  useEffect(() => {
    if (!currentUser || !cloudReady || currentUser.role === DEALER_ROLE
      || dataCompanyId !== (currentUser.companyId || legacyCompanyId)) return;
    persistStoredArray(getLocalCacheKey(localCacheKeys.stockInLogs, currentUser.companyId || legacyCompanyId), stockInLogs);
  }, [stockInLogs, currentUser, cloudReady, dataCompanyId]);

  useEffect(() => {
    if (!currentUser || !cloudReady || currentUser.role === DEALER_ROLE
      || dataCompanyId !== (currentUser.companyId || legacyCompanyId)) return;
    persistStoredArray(getLocalCacheKey(localCacheKeys.damageLogs, currentUser.companyId || legacyCompanyId), damageLogs);
  }, [damageLogs, currentUser, cloudReady, dataCompanyId]);

  useEffect(() => {
    if (!currentUser || !cloudReady || currentUser.role === DEALER_ROLE
      || dataCompanyId !== (currentUser.companyId || legacyCompanyId)) return;
    persistStoredArray(getLocalCacheKey(localCacheKeys.payments, currentUser.companyId || legacyCompanyId), payments);
  }, [payments, currentUser, cloudReady, dataCompanyId]);

  useEffect(() => {
    if (!currentUser || !cloudReady || currentUser.role === DEALER_ROLE
      || dataCompanyId !== (currentUser.companyId || legacyCompanyId)) return;
    persistStoredArray(getLocalCacheKey(localCacheKeys.salesAgreements, currentUser.companyId || legacyCompanyId), salesAgreements);
  }, [salesAgreements, currentUser, cloudReady, dataCompanyId]);

  useEffect(() => {
    let cancelled = false;
    const initializeSession = async () => {
      try {
        const response = await fetch('/api/auth/me', {
          credentials: 'same-origin',
          cache: 'no-store'
        });
        if (response.status === 401) {
          if (!cancelled) {
            activeCompanyIdRef.current = legacyCompanyId;
            setCurrentUser(null);
            setAuthResolved(true);
            setAuthError('');
          }
          return;
        }
        const result = await readJsonResponse(response);
        if (!result.user || typeof result.user !== 'object') {
          throw new Error('সার্ভার থেকে সেশন ব্যবহারকারীর তথ্য পাওয়া যায়নি।');
        }
        if (!cancelled) {
          activeCompanyIdRef.current = result.user.companyId || legacyCompanyId;
          setCurrentUser(result.user);
          setAuthResolved(true);
          setAuthError('');
        }
      } catch (error) {
        if (!cancelled) setAuthError(error.message);
      } finally {
        if (!cancelled) setAuthLoading(false);
      }
    };
    initializeSession();
    return () => { cancelled = true; };
  }, [authAttempt]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/domains?action=context')
      .then(readJsonResponse)
      .then((result) => {
        if (!cancelled && result.company) {
          setTenantBranding(getCompanyBranding(result.company));
          setTenantBrandingResolved(true);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          console.error('Tenant branding lookup failed:', error instanceof Error ? error.message : 'UnknownError');
        }
      })
      .finally(() => {
        if (!cancelled) setTenantBrandingLoading(false);
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!currentUser?.id) return undefined;
    let cancelled = false;
    const heartbeat = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const response = await fetch('/api/presence', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'heartbeat' })
        });
        await readJsonResponse(response);
        if (!cancelled) setPresenceError('');
      } catch (error) {
        if (!cancelled) setPresenceError(error.message);
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') heartbeat();
      if (document.visibilityState === 'hidden') {
        fetch('/api/presence', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'offline' }),
          keepalive: true
        }).catch(() => {});
      }
    };
    heartbeat();
    const timer = window.setInterval(heartbeat, 30_000);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [currentUser?.id, currentUser?.role]);

  const login = async (credentials) => {
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials)
    });
    const result = await readJsonResponse(response);
    if (!result.user || typeof result.user !== 'object') {
      throw new Error('লগইন থেকে ব্যবহারকারীর তথ্য পাওয়া যায়নি।');
    }
    activeCompanyIdRef.current = result.user.companyId || legacyCompanyId;
    setCurrentUser(result.user);
    setAuthResolved(true);
    setAuthError('');
    return result.user;
  };

  const createCompany = async (details) => {
    const response = await fetch('/api/auth/create-company', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(details)
    });
    const result = await readJsonResponse(response);
    if (!result.user || typeof result.user !== 'object' || !result.user.companyId) {
      throw new Error('কোম্পানি তৈরির পর ব্যবহারকারীর তথ্য পাওয়া যায়নি।');
    }
    activeCompanyIdRef.current = result.user.companyId;
    setCurrentUser(result.user);
    setAuthResolved(true);
    setAuthError('');
    return result;
  };

  const registerOfficer = async (registration) => {
    const response = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(registration)
    });
    return readJsonResponse(response);
  };

  const loginDealer = async (credentials) => {
    const companyId = new URLSearchParams(window.location.search).get('companyId');
    const response = await fetch('/api/auth/dealer-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...credentials, ...(companyId ? { companyId } : {}) })
    });
    const result = await readJsonResponse(response);
    if (!result.user || typeof result.user !== 'object') {
      throw new Error('ডিলার লগইন থেকে ব্যবহারকারীর তথ্য পাওয়া যায়নি।');
    }
    activeCompanyIdRef.current = result.user.companyId || legacyCompanyId;
    setCurrentUser(result.user);
    setAuthResolved(true);
    setAuthError('');
    return result.user;
  };

  const registerDealer = async (registration) => {
    const companyId = new URLSearchParams(window.location.search).get('companyId');
    const response = await fetch('/api/auth/dealer-register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...registration, ...(companyId ? { companyId } : {}) })
    });
    const result = await readJsonResponse(response);
    if (result.user != null) {
      if (typeof result.user !== 'object') {
        throw new Error('ডিলার নিবন্ধন থেকে ব্যবহারকারীর তথ্য সঠিক নয়।');
      }
      activeCompanyIdRef.current = result.user.companyId || legacyCompanyId;
      setCurrentUser(result.user);
      setAuthResolved(true);
    }
    return result;
  };

  const logout = async () => {
    await fetch('/api/presence', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'offline' }),
      keepalive: true
    }).catch(() => {});
    const response = await fetch('/api/auth/me', { method: 'POST' });
    await readJsonResponse(response);
    activeCompanyIdRef.current = '';
    setCurrentUser(null);
    setAuthResolved(true);
    setSelectedDepotId(DEFAULT_DEPOT_ID);
    setProducts([]);
    setOfficers([]);
    setDealers([]);
    setInvoices([]);
    setStockInLogs([]);
    setDamageLogs([]);
    setPayments([]);
    setSalesAgreements([]);
    setGypsumStockBalances([]);
    setGypsumStockBalanceKey('');
    setDataCompanyId('');
    setCloudReady(false);
    setPresenceError('');
    setCloudError('');
  };

  const retrySessionInitialization = () => {
    setAuthError('');
    setAuthLoading(true);
    setAuthAttempt((attempt) => attempt + 1);
  };

  const createDomainHandoff = async (destinationHost) => {
    const response = await fetch('/api/domains?action=create-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'create-code', destinationHost })
    });
    return readJsonResponse(response);
  };

  const redeemDomainHandoff = async (code) => {
    const response = await fetch('/api/domains?action=redeem', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'redeem', code })
    });
    const result = await readJsonResponse(response);
    if (!result.user || typeof result.user !== 'object') {
      throw new Error('ডোমেইন হ্যান্ডঅফ থেকে ব্যবহারকারীর তথ্য পাওয়া যায়নি।');
    }
    activeCompanyIdRef.current = result.user.companyId || legacyCompanyId;
    setCurrentUser(result.user);
    setAuthResolved(true);
    setAuthError('');
    return result.user;
  };

  const refreshSharedRecords = async (type) => {
    const response = await fetch(type === 'officers'
      ? '/api/officers'
      : `/api/records?type=${encodeURIComponent(type)}`);
    const records = await readJsonResponse(response);
    const setters = {
      products: setProducts,
      officers: setOfficers,
      dealers: setDealers,
      invoices: setInvoices,
      stockInLogs: setStockInLogs,
      damageLogs: setDamageLogs,
      payments: setPayments,
      salesAgreements: setSalesAgreements
    };
    if (!Array.isArray(records) || !setters[type]) {
      throw new Error('সার্ভার থেকে সঠিক ডেটা পাওয়া যায়নি।');
    }
    const normalizedRecords = normalizeProductDisplayNames(normalizeBusinessRecords(
      type,
      records,
      type === 'dealers' ? officers : []
    ));
    setters[type](type === 'products' ? sortProductsByCode(normalizedRecords) : normalizedRecords);
    return normalizedRecords;
  };

  useEffect(() => {
    let cancelled = false;
    setCloudReady(false);
    setDataCompanyId('');
    syncErrorsRef.current.clear();
    setCloudError('');
    if (!currentUser) return () => { cancelled = true; };

    const localRecords = localRecordsRef.current;
    const setters = {
      products: setProducts,
      officers: setOfficers,
      dealers: setDealers,
      invoices: setInvoices,
      stockInLogs: setStockInLogs,
      damageLogs: setDamageLogs,
      payments: setPayments,
      salesAgreements: setSalesAgreements
    };
    if (currentUser.role === DEALER_ROLE) {
      setProducts([]);
      setOfficers([]);
      setDealers([]);
      setInvoices([]);
      setStockInLogs([]);
      setDamageLogs([]);
      setPayments([]);
      setSalesAgreements([]);
      const companyId = currentUser.companyId || legacyCompanyId;
      const loadDealerProducts = async () => {
        try {
          const response = await fetch('/api/products');
          const records = await readJsonResponse(response);
          if (!Array.isArray(records)) throw new Error('সার্ভার থেকে পণ্যের ডেটা সঠিকভাবে পাওয়া যায়নি।');
          if (cancelled) return;
          setProducts(sortProductsByCode(normalizeProductDisplayNames(records)));
          updateCloudError('load', '');
          setDataCompanyId(companyId);
          setCloudReady(true);
        } catch (error) {
          if (!cancelled) updateCloudError('load', error.message);
        }
      };
      loadDealerProducts();
      return () => { cancelled = true; };
    }
    const companyId = currentUser.companyId || legacyCompanyId;
    const canImportLegacyLocalRecords = companyId === legacyCompanyId
      && !isGeneralAdminRole(currentUser.role);
    if (!isDataWriterRole(currentUser?.role)) {
      Object.values(setters).forEach((setter) => setter([]));
    }

    async function loadSharedRecords() {
      try {
        const recordTypes = Object.entries(setters)
          .filter(([type]) => type !== 'salesAgreements' || isAdminRole(currentUser.role));
        const sharedRecords = await Promise.all(recordTypes.map(async ([type]) => {
          const response = await fetch(type === 'officers'
            ? '/api/officers'
            : `/api/records?type=${encodeURIComponent(type)}`);
          const records = await readJsonResponse(response);
          if (!Array.isArray(records)) throw new Error(`সার্ভার থেকে ${type} ডেটা সঠিকভাবে পাওয়া যায়নি।`);
          return [type, records];
        }));
        const hasSharedData = sharedRecords.some(([, records]) => records.length > 0);
        const sharedOfficers = sharedRecords.find(([type]) => type === 'officers')?.[1];
        const officersForAssignments = normalizeBusinessRecords(
          'officers',
          sharedOfficers?.length ? sharedOfficers : localRecords.officers
        );

        for (const [type, records] of sharedRecords) {
          const setter = setters[type];
          if (records.length > 0 || !isAdminRole(currentUser.role) || hasSharedData) {
            if (!cancelled) {
              setter(normalizeProductDisplayNames(normalizeBusinessRecords(
                type,
                records,
                type === 'dealers' ? officersForAssignments : []
              )));
            }
          } else if (canImportLegacyLocalRecords
            && isAdminRole(currentUser.role) && localRecords[type].length > 0 && type === 'invoices') {
            for (const invoice of localRecords[type]) {
              const saveResponse = await fetch('/api/invoices', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(invoice)
              });
              await readJsonResponse(saveResponse);
            }
          } else if (canImportLegacyLocalRecords
            && isAdminRole(currentUser.role) && localRecords[type].length > 0) {
            const recordsToSave = type === 'dealers'
              ? normalizeBusinessRecords(type, localRecords[type], officersForAssignments)
              : localRecords[type];
            const saveResponse = await fetch(`/api/records?type=${encodeURIComponent(type)}`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(recordsToSave)
            });
            await readJsonResponse(saveResponse);
          } else if (!cancelled) {
            setter(records);
          }
        }
        if (!cancelled) {
          updateCloudError('load', '');
          setDataCompanyId(companyId);
          setCloudReady(true);
        }
      } catch (error) {
        if (!cancelled) updateCloudError('load', error.message);
      }
    }

    loadSharedRecords();
    return () => { cancelled = true; };
  }, [currentUser]);

  useEffect(() => {
    if (
      !currentUser
      || currentUser.role === DEALER_ROLE
      || !cloudReady
      || dataCompanyId !== (currentUser.companyId || legacyCompanyId)
    ) return undefined;

    let cancelled = false;
    const companyId = currentUser.companyId || legacyCompanyId;
    const balanceKey = `${companyId}:${activeDepotId}`;
    setGypsumStockBalanceKey('');
    const loadDepotStockBalances = async () => {
      try {
        const response = await fetch(
          `/api/records?type=gypsumStockBalances&depotId=${encodeURIComponent(activeDepotId)}`,
          { cache: 'no-store' }
        );
        const balances = await readJsonResponse(response);
        if (!Array.isArray(balances)) throw new Error('জিপসাম স্টক ব্যালেন্সের তথ্য সঠিক নয়।');
        if (!cancelled) {
          setGypsumStockBalances(balances);
          setGypsumStockBalanceKey(balanceKey);
          updateCloudError('gypsumStockBalances', '');
        }
      } catch (error) {
        if (!cancelled) updateCloudError('gypsumStockBalances', error.message);
      }
    };
    loadDepotStockBalances();
    return () => { cancelled = true; };
  }, [
    currentUser,
    cloudReady,
    dataCompanyId,
    activeDepotId,
    products,
    invoices,
    stockInLogs
  ]);

  useEffect(() => {
    if (!isAdminRole(currentUser?.role) || isGeneralAdminRole(currentUser?.role) || !cloudReady
      || dataCompanyId !== (currentUser.companyId || legacyCompanyId)) return;
    const companyId = currentUser.companyId || legacyCompanyId;
    const syncRecords = (type, records) => {
      const previousSync = syncQueueRef.current[type] || Promise.resolve();
      const sync = previousSync.catch(() => {}).then(async () => {
        if (activeCompanyIdRef.current !== companyId) return;
        const response = await fetch(`/api/records?type=${encodeURIComponent(type)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(records)
        });
        await readJsonResponse(response);
        updateCloudError(type, '');
      }).catch((error) => {
        updateCloudError(type, error.message);
      });
      syncQueueRef.current[type] = sync;
    };
    syncRecords('products', products);
    syncRecords('officers', officers);
    syncRecords('dealers', dealers);
    syncRecords('damageLogs', damageLogs);
    if (isAdminRole(currentUser?.role)) syncRecords('salesAgreements', salesAgreements);
  }, [
    currentUser,
    cloudReady,
    dataCompanyId,
    products,
    officers,
    dealers,
    damageLogs,
    salesAgreements
  ]);

  // Helper: Flattened list of all product variants for 1-click selection with pack sizes
  const allProductVariants = useMemo(() => {
    return productsForSelectedDepot.flatMap((p) =>
      (p.variants || []).map((v) => ({
        key: `${p.id}::${v.sku}`,
        productId: p.id,
        productName: p.name,
        category: p.category,
        generic: p.generic,
        sku: v.sku,
        size: v.size,
        packPerBox: Number(v.packPerBox) || 1,
        unit: v.unit || 'বোতল',
        cartonPrice: Number(v.cartonPrice) || (Number(v.tp || 0) * (Number(v.packPerBox) || 1)),
        tp: Number(v.tp) || 0,
        mrp: Number(v.mrp) || Math.round((Number(v.tp) || 0) * 1.25),
        commission: Number(v.commission) || 20,
        stockCartons: Number(v.stockCartons) || 0,
        stock: Number(v.stock) || 0,
        displayText: `${p.name} (${v.size})`
      }))
    );
  }, [productsForSelectedDepot]);

  const createInvoicePayment = (invoice) => ({
    id: `PAY-${globalThis.crypto.randomUUID()}`,
    sourceInvoiceId: invoice.id,
    date: invoice.date,
    session: invoice.session,
    dealerId: invoice.dealerId,
    dealerName: invoice.dealerName,
    officerId: invoice.officerId,
    officerCode: invoice.officerCode,
    officerName: invoice.officerName,
    depotId: resolveRecordDepotId(invoice),
    amount: Number(invoice.paidAmount),
    paymentMethod: normalizePaymentMethod(invoice.paymentMethod),
    reference: `চালান #${invoice.id}`,
    receivedBy: invoice.officerCode
      ? `অফিসার কোড ${normalizeOfficerCode(invoice.officerCode)}`
      : 'ক্যাশিয়ার',
    note: `ইনভয়েস #${invoice.id} এর বিপরীতে পরিশোধ`
  });

  const createInvoiceDamageLogs = (invoice) => [
    ...(invoice.returnAdjustments || []).map((ret) => ({
      productId: ret.productId,
      productName: ret.productName,
      sku: ret.sku,
      size: ret.size,
      packPerBox: Number(ret.packPerBox) || 1,
      unit: ret.unit || 'পিস/বোতল',
      quantityPieces: Number(ret.quantity) || 1,
      unitPrice: Number(ret.price) || 0,
      totalDamageValue: Number(ret.total) || 0,
      reason: ret.reason || 'মেয়াদোত্তীর্ণ বা ক্ষতিগ্রস্ত পণ্য ফেরত',
      action: 'চালান হতে সমন্বয় কর্তন',
      actionType: 'ledger_credit'
    })),
    ...(invoice.items || [])
      .filter((item) => item.stockCondition === 'damaged')
      .filter((item) => item.unitType !== 'piece' && (Number(item.cartons ?? item.quantity) || 0) > 0)
      .map((item) => ({
        productId: item.productId,
        productName: item.productName,
        sku: item.sku,
        size: item.size,
        packPerBox: Number(item.packPerBox) || 1,
        unit: item.unit || 'পিস/বোতল',
        quantityPieces: Number(item.totalPieces)
          || (Number(item.cartons) || 0) * (Number(item.packPerBox) || 1),
        unitPrice: Number(item.unitPrice) || 0,
        totalDamageValue: Number(item.total) || 0,
        reason: invoice.invoiceType === 'depot_factory_return'
          ? 'ডিপো থেকে ফ্যাক্টরিতে ক্ষতিগ্রস্ত পণ্য ফেরত'
          : 'ডিলার কর্তৃক ক্ষতিগ্রস্ত পণ্য ফেরত',
        action: invoice.invoiceType === 'depot_factory_return'
          ? 'ডেমেজ স্টক থেকে ফ্যাক্টরিতে ফেরত'
          : 'ডিলার থেকে ডেমেজ স্টকে গ্রহণ',
        actionType: invoice.invoiceType === 'depot_factory_return'
          ? 'damage_stock_out'
          : 'damage_stock_in'
      })),
  ].map((entry, index) => ({
    ...entry,
    id: `DMG-${invoice.id}-${globalThis.crypto.randomUUID()}-${index}`,
    date: invoice.date,
    depotId: resolveRecordDepotId(invoice),
    dealerId: invoice.dealerId,
    dealerName: invoice.dealerName,
    officerId: invoice.officerId,
    officerCode: invoice.officerCode,
    officerName: invoice.officerName,
    status: 'নিষ্পন্ন',
    invoiceRef: invoice.id
  }));

  // Create new Invoice with strict duplicate prevention, type tracking and stock update
  const createInvoice = async (newInvoice) => {
    if (!isDataWriterRole(currentUser?.role)) {
      throw new Error('ইনভয়েস তৈরির অনুমতি নেই।');
    }

    const calculatedTotalCartons = (newInvoice.items || []).reduce(
      (sum, it) => sum + getItemCartons(it),
      0
    );

    const invoiceToSave = {
      ...newInvoice,
      ...getInvoicePaymentFields(newInvoice),
      id: newInvoice.id,
      invoiceNo: newInvoice.invoiceNo || newInvoice.id,
      depotId: resolveRecordDepotId({ ...newInvoice, depotId: newInvoice.depotId || activeDepotId }),
      invoiceType: newInvoice.invoiceType || 'regular',
      totalCartons: calculatedTotalCartons
    };

    const response = await fetch('/api/invoices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(invoiceToSave)
    });
    const savedInvoice = await readJsonResponse(response);
    setInvoices((prev) => [savedInvoice, ...prev.filter((invoice) => invoice.id !== savedInvoice.id)]);

    // Send to MongoDB Atlas API
    setProducts((prevProducts) => applyInvoiceStockChanges(
      prevProducts,
      null,
      getEffectiveStockInvoice(savedInvoice)
    ));

    const damageEntries = createInvoiceDamageLogs(savedInvoice);
    if (damageEntries.length) {
      setDamageLogs((prev) => [...damageEntries, ...prev]);
    }

    // Record payment if paid
    if (Number(savedInvoice.paidAmount) > 0) {
      setPayments((prev) => [createInvoicePayment(savedInvoice), ...prev]);
    }

    return savedInvoice;
  };

  // Update existing invoice (Edit capability)
  const updateInvoice = async (updatedInvoice) => {
    const canRequestUpdate = isAdminRole(currentUser?.role)
      || currentUser?.role === LOGISTIC_OFFICER_ROLE;
    if (!canRequestUpdate) {
      throw new Error('ইনভয়েস সংশোধনের অনুমতি নেই।');
    }
    const calculatedTotalCartons = (updatedInvoice.items || []).reduce(
      (sum, it) => sum + getItemCartons(it),
      0
    );

    const finalInvoice = {
      ...updatedInvoice,
      ...getInvoicePaymentFields(updatedInvoice),
      totalCartons: calculatedTotalCartons
    };

    const previousInvoice = invoices.find((invoice) => invoice.id === finalInvoice.id);
    const response = await fetch('/api/invoices', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ invoice: finalInvoice })
    });
    const savedInvoice = await readJsonResponse(response);
    if (savedInvoice?.pendingApproval) return savedInvoice;
    if (previousInvoice) {
      setProducts((prevProducts) =>
        applyInvoiceStockChanges(
          prevProducts,
          getEffectiveStockInvoice(previousInvoice),
          getEffectiveStockInvoice(savedInvoice)
        )
      );
    }

    setInvoices((prev) =>
      prev.map((inv) => (inv.id === savedInvoice.id ? savedInvoice : inv))
    );
    setDamageLogs((prev) => [
      ...createInvoiceDamageLogs(savedInvoice),
      ...prev.filter((entry) => entry.invoiceRef !== savedInvoice.id)
    ]);

    setPayments((prev) => {
      const retainedPayments = prev.filter((payment) => (
        payment.sourceInvoiceId !== savedInvoice.id
        && !(
          payment.reference === `চালান #${savedInvoice.id}`
          && payment.note === `ইনভয়েস #${savedInvoice.id} এর বিপরীতে পরিশোধ`
        )
      ));
      return Number(savedInvoice.paidAmount) > 0
        ? [createInvoicePayment(savedInvoice), ...retainedPayments]
        : retainedPayments;
    });

    return savedInvoice;
  };

  // Delete invoice
  const deleteInvoice = async (invoiceId, password) => {
    if (currentUser?.role !== SUPER_ADMIN_ROLE && !currentUser?.isSuperAdmin) {
      throw new Error('ইনভয়েস মুছে ফেলার অনুমতি শুধু সুপার অ্যাডমিনের।');
    }
    const response = await fetch('/api/invoices', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: invoiceId, password })
    });
    const result = await readJsonResponse(response);
    const invoice = invoices.find((entry) => entry.id === invoiceId);
    setInvoices((prev) => prev.filter((inv) => inv.id !== invoiceId));
    setDamageLogs((prev) => prev.filter((entry) => entry.invoiceRef !== invoiceId));
    setPayments((prev) => prev.filter((entry) => (
      entry.sourceInvoiceId !== invoiceId
      && !(entry.reference === `চালান #${invoiceId}` && entry.note === `ইনভয়েস #${invoiceId} এর বিপরীতে পরিশোধ`)
    )));
    if (invoice) {
      setProducts((prev) => applyInvoiceStockChanges(
        prev,
        getEffectiveStockInvoice(invoice),
        null
      ));
    }
    return result;
  };

  // Stock In (ডিস্ট্রিবিউশন অফিসে মালামাল গ্রহণ)
  const addStockIn = async (stockEntries) => {
    if (!isDataWriterRole(currentUser?.role)) {
      throw new Error('স্টক-ইন সংরক্ষণের অনুমতি নেই।');
    }
    const response = await fetch('/api/stock-in', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      cache: 'no-store',
      body: JSON.stringify({
        entries: stockEntries.map((entry) => ({
          ...entry,
          depotId: entry.depotId || activeDepotId
        }))
      })
    });
    if (response.status === 401) {
      throw new Error('সেশন শেষ হয়ে গেছে; আবার লগইন করে স্টক ইন জমা দিন।');
    }
    const { entries } = await readJsonResponse(response);
    setStockInLogs((prev) => [...entries, ...prev]);

    setProducts((prevProducts) => prevProducts.map((product) => {
      const productEntries = entries.filter((entry) => (
        entry.productId === product.id && entry.date >= STOCK_RECONCILIATION_START_DATE
      ));
      if (!productEntries.length) return product;
      return {
        ...product,
        variants: (product.variants || []).map((variant) => {
          const variantEntries = productEntries.filter((entry) => entry.sku === variant.sku);
          if (!variantEntries.length) return variant;
          const packageCount = variantEntries.reduce((sum, entry) => sum + (Number(entry.cartons) || 0), 0);
          const quantities = getStockInQuantities({
            ...variant,
            productName: product.name,
            generic: product.generic
          }, packageCount);
          return {
            ...variant,
            stockCartons: quantities.stockCartons,
            stock: quantities.stock
          };
        })
      };
    }));
  };

  const updateStockIn = async (id, entry, password, originalEntries) => {
    if (!isDataWriterRole(currentUser?.role)) {
      throw new Error('স্টক-ইন সম্পাদনার অনুমতি নেই।');
    }
    const response = await fetch('/api/stock-in', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, entry, password, originalEntries })
    });
    return readJsonResponse(response);
  };

  const deleteStockIn = async (id, password, originalEntries) => {
    if (!isDataWriterRole(currentUser?.role)) {
      throw new Error('স্টক-ইন মুছে ফেলার অনুমতি নেই।');
    }
    const response = await fetch('/api/stock-in', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, password, originalEntries })
    });
    return readJsonResponse(response);
  };

  // Record Damage / Return Log
  const recordDamageReturn = async (damageEntry) => {
    if (!isDataWriterRole(currentUser?.role)) {
      throw new Error('ডেমেজ বা ফেরত সংরক্ষণের অনুমতি নেই।');
    }
    const response = await fetch('/api/damage-returns', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...damageEntry,
        id: `DMG-${globalThis.crypto.randomUUID()}`
      })
    });
    const { entry, product } = await readJsonResponse(response);
    if (!entry || !product) throw new Error('সার্ভার থেকে ডেমেজ ফেরত নিশ্চিত করা যায়নি।');
    setProducts((previous) => previous.map((item) => (
      item.id === product.id ? { ...item, variants: product.variants } : item
    )));
    setDamageLogs((previous) => [entry, ...previous.filter((item) => item.id !== entry.id)]);
    return entry;
  };

  // Record Payment
  const addDealerPayment = async (paymentData) => {
    if (!isDataWriterRole(currentUser?.role)) {
      throw new Error('পেমেন্ট সংরক্ষণের অনুমতি নেই।');
    }
    const inputPayments = (Array.isArray(paymentData) ? paymentData : [paymentData]).map((payment) => ({
      ...payment,
      depotId: payment.depotId || activeDepotId,
      id: payment.id || `PAY-${globalThis.crypto.randomUUID()}`,
      amount: roundCurrency(payment.amount)
    }));
    const response = await fetch('/api/payments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payments: inputPayments })
    });
    const savedPayments = await readJsonResponse(response);
    if (!Array.isArray(savedPayments)) throw new Error('সার্ভার থেকে পেমেন্ট নিশ্চিত করা যায়নি।');
    setPayments((previous) => [
      ...savedPayments.filter((saved) => !previous.some((entry) => entry.id === saved.id)),
      ...previous
    ]);
    return savedPayments;
  };

  const updatePayment = async (payment) => {
    if (!isDataWriterRole(currentUser?.role)) {
      throw new Error('পেমেন্ট সম্পাদনার অনুমতি নেই।');
    }
    const response = await fetch('/api/payments', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: payment.id, payment })
    });
    const result = await readJsonResponse(response);
    if (result?.pendingApproval) return result;
    setPayments((previous) => previous.map((entry) => (
      entry.id === result.id ? result : entry
    )));
    return result;
  };

  const saveSalesAgreement = (agreement) => {
    if (!isAdminRole(currentUser?.role)) {
      throw new Error('সেলস চুক্তি সংরক্ষণের অনুমতি নেই।');
    }
    const savedAgreement = {
      ...agreement,
      id: agreement.id || `AGR-${globalThis.crypto.randomUUID()}`
    };
    setSalesAgreements((previous) => {
      const exists = previous.some((entry) => entry.id === savedAgreement.id);
      return exists
        ? previous.map((entry) => entry.id === savedAgreement.id ? savedAgreement : entry)
        : [savedAgreement, ...previous];
    });
    return savedAgreement;
  };

  const deleteSalesAgreement = (agreementId) => {
    if (!isAdminRole(currentUser?.role)) {
      throw new Error('সেলস চুক্তি মুছার অনুমতি নেই।');
    }
    setSalesAgreements((previous) => previous.filter((entry) => entry.id !== agreementId));
  };

  // Add New Dealer with nationwide single continuous serial code 1, 2, 3...
  const addNewDealer = (dealerData) => {
    if (!isDataWriterRole(currentUser?.role)) {
      throw new Error('ডিলার নিবন্ধনের অনুমতি নেই।');
    }
    const nextCode = getNextDealerCode(dealers);
    const serial = Number(nextCode.match(/\d+$/)?.[0]);
    const tenantPrefix = getTenantRecordPrefix(currentUser.companyId);

    const newDlr = normalizeBusinessRecords('dealers', [{
      ...dealerData,
      id: `DLR-${tenantPrefix}${serial}`,
      code: nextCode
    }], officers)[0];
    setDealers((prev) => [...prev, newDlr]);
    return newDlr;
  };

  // Add New Officer
  const addNewOfficer = (officerData) => {
    if (!isAdminRole(currentUser?.role)) {
      throw new Error('অফিসার নিবন্ধনের অনুমতি নেই।');
    }
    const code = normalizeOfficerCode(officerData.code, officerData.designation);
    if (isRemovedOfficerRosterEntry({
      ...officerData,
      code
    })) {
      throw new Error('এই অফিসার পরিচয়টি অপসারিত; নতুন করে সক্রিয় করা যাবে না।');
    }
    if (!/^(SO|TSO|ASM|RSM)-\d{2,}$/.test(code)) {
      throw new Error('অফিসার কোডের সঠিক ফরম্যাট দিন।');
    }
    if (officers.some((officer) => normalizeOfficerCode(officer.code, officer.designation) === code)) {
      throw new Error('এই অফিসার কোডটি আগে থেকেই আছে।');
    }
    const newOff = {
      ...officerData,
      id: `OFF-${getTenantRecordPrefix(currentUser.companyId)}${code}`,
      code
    };
    setOfficers((prev) => [...prev, newOff]);
    return newOff;
  };

  // Add Brand New Product to Catalog
  const addNewProduct = (productData) => {
    if (!isDataWriterRole(currentUser?.role)) {
      throw new Error('পণ্য নিবন্ধনের অনুমতি নেই।');
    }
    const newProd = {
      ...productData,
      id: `prod-${getTenantRecordPrefix(currentUser.companyId)}${(products.length + 1).toString().padStart(2, '0')}`
    };
    setProducts((prev) => [...prev, newProd]);
  };

  // Add variant to existing product
  const addProductVariant = (productId, variantData) => {
    if (!isDataWriterRole(currentUser?.role)) {
      throw new Error('পণ্যের প্যাক সাইজ যোগ করার অনুমতি নেই।');
    }
    setProducts((prev) =>
      prev.map((p) => {
        if (p.id !== productId) return p;
        return {
          ...p,
          variants: [...(p.variants || []), variantData]
        };
      })
    );
  };

  // Calculate dealer summary & running due
  const getDealerSummary = (dealerId) => {
    const dealer = dealers.find((d) => d.id === dealerId || d.code === dealerId);
    if (!dealer) return null;

    const openingDue = Number(dealer.lastSessionDue ?? dealer.openingDue) || 0;
    const dealerInvoices = (Array.isArray(invoices) ? invoices : [])
      .filter((record) => record && typeof record === 'object' && !Array.isArray(record))
      .filter((inv) => inv.dealerId === dealer.id || inv.dealerCode === dealer.code);
    
    // Total purchases from regular invoices
    const regularInvoices = dealerInvoices.filter(isSalesInvoice);
    const totalPurchases = roundCurrency(regularInvoices.reduce((acc, curr) => acc + getInvoiceSalesAmount(curr), 0));

    // Total returns (credit) from dealer_return invoices
    const returnInvoices = dealerInvoices.filter((inv) => inv.invoiceType === 'dealer_return');
    const totalReturnCredits = roundCurrency(returnInvoices.reduce(
      (acc, curr) => acc + Math.abs(getInvoiceSalesAmount(curr)),
      0
    ));

    const dealerPayments = deduplicatePayments(
      (Array.isArray(payments) ? payments : [])
        .filter((record) => record && typeof record === 'object' && !Array.isArray(record))
        .filter((p) => p.dealerId === dealer.id || p.dealerName === dealer.shopName)
    );
    const totalPaid = roundCurrency(dealerPayments
      .filter(isDealerBalanceCredit)
      .reduce((acc, curr) => acc + getPaymentAmount(curr), 0));

    const damageCredits = roundCurrency(damageLogs
      .filter((d) => (d.dealerId === dealer.id || d.dealerName === dealer.shopName) && d.actionType === 'ledger_credit' && !d.invoiceRef)
      .reduce((acc, curr) => acc + (Number(curr.totalDamageValue) || 0), 0));

    const currentDue = getDealerNetDue({
      openingDue,
      totalBillAmount: totalPurchases,
      totalReturnAmount: totalReturnCredits,
      totalPaidAmount: totalPaid
    });

    return {
      ...dealer,
      openingDue,
      lastSessionDue: openingDue,
      totalPurchases,
      totalReturnCredits,
      totalPaid,
      damageCredits,
      currentDue,
      invoices: dealerInvoices,
      payments: dealerPayments,
      damages: damageLogs.filter((d) => d.dealerId === dealer.id || d.dealerName === dealer.shopName)
    };
  };

  // Calculate Officer summary: Ranking by cartons sold
  const getOfficerSummary = (officerId, filters = {}) => {
    const officer = officers.find((o) => o.id === officerId || o.code === officerId);
    if (!officer) return null;
    const officerCode = normalizeOfficerCode(officer.code, officer.designation);

    const allInvoices = invoices.filter(
      (inv) => inv.officerId === officer.id
        || (officerCode && normalizeOfficerCode(inv.officerCode, officer.designation) === officerCode)
    );
    const allPayments = payments.filter(
      (payment) => payment.officerId === officer.id
        || (officerCode && normalizeOfficerCode(payment.officerCode, officer.designation) === officerCode)
        || normalizeOfficerName(payment.officerName) === normalizeOfficerName(officer.name)
    );
    const officerInvoices = filterOfficerRecordsByPeriod(allInvoices, filters);
    const officerPayments = filterOfficerRecordsByPeriod(allPayments, filters);
    const challanCounts = getChallanCounts(officerInvoices);
    const totalCartonsSold = officerInvoices
      .filter(isSalesInvoice)
      .reduce((sum, invoice) => sum + getInvoicePackageCount(invoice), 0);
    const financials = calculateOfficerFinancials({
      invoices: officerInvoices,
      payments: officerPayments,
      salesTarget: getOfficerSalesTarget(officer, filters.session || 'ALL'),
      annualSalesTarget: getOfficerSalesTarget(officer, 'ALL'),
      lastSessionDue: filters.month && filters.month !== 'ALL'
        ? 0
        : getOfficerPreviousDueTotal(dealers, {
          officerIds: [officer.id],
          officerCode,
          designation: officer.designation
        }, {
          session: filters.session || 'ALL',
          month: filters.month || 'ALL',
          date: filters.date || 'ALL',
          openingBalance: (!filters.session || filters.session === 'ALL')
            && (!filters.month || filters.month === 'ALL')
            && (!filters.date || filters.date === 'ALL')
        })
    });

    return {
      ...officer,
      invoiceCount: challanCounts.salesChallanCount,
      returnChallanCount: challanCounts.returnChallanCount,
      totalSalesAmount: financials.totalNetSales,
      totalCartonsSold,
      totalCollected: financials.totalReceivedAmount,
      annualSalesTarget: getOfficerSalesTarget(officer, 'ALL'),
      ...financials,
      invoices: officerInvoices,
      payments: officerPayments
    };
  };

  // Reset to factory data
  const resetToFactoryData = async () => {
    if (!isAdminRole(currentUser?.role)) {
      throw new Error('এই রিসেট ব্যবহারের অনুমতি নেই।');
    }
    const confirmed = window.confirm(
      'সতর্কতা: রিসেট করলে পণ্য, স্টক, ইনভয়েস, ডিলার, সেলস ও কালেকশন চুক্তি এবং হিসাবসহ সব বর্তমান ডাটা মুছে যাবে এবং মূল ডাটায় ফিরে যাবে। আগে Excel ব্যাকআপ নিন। আপনি কি এগোতে চান?'
    );
    if (!confirmed) return false;

    const confirmationText = window.prompt('নিশ্চিত করতে RESET লিখুন।');
    if (confirmationText !== 'RESET') return false;
    const password = window.prompt('ফ্যাক্টরি রিসেট নিশ্চিত করতে আপনার অ্যাডমিন পাসওয়ার্ড দিন।');
    if (!password) return false;

    const response = await fetch('/api/backup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'factory-reset', password, confirmationText })
    });
    await readJsonResponse(response);

    localStorage.removeItem('vap_products_v5');
    localStorage.removeItem('vap_officers_v5');
    localStorage.removeItem('vap_dealers_v5');
    localStorage.removeItem('vap_invoices_v5');
    localStorage.removeItem('vap_stock_in_v5');
    localStorage.removeItem('vap_damages_v5');
    localStorage.removeItem('vap_payments_v5');
    localStorage.removeItem('vap_sales_agreements_v1');

    setProducts(INITIAL_PRODUCTS);
    setOfficers(normalizeBusinessRecords('officers', INITIAL_OFFICERS));
    setDealers(normalizeBusinessRecords('dealers', INITIAL_DEALERS, INITIAL_OFFICERS));
    setInvoices(normalizeBusinessRecords('invoices', INITIAL_INVOICES));
    setStockInLogs(INITIAL_STOCK_IN);
    setDamageLogs(normalizeBusinessRecords('damageLogs', INITIAL_DAMAGES));
    setPayments(normalizeBusinessRecords('payments', INITIAL_PAYMENTS));
    setSalesAgreements([]);
    return true;
  };

  const recalculateStock = async (password, confirmationText) => {
    if (!isAdminRole(currentUser?.role)) {
      throw new Error('স্টক পুনর্গণনা ব্যবহারের অনুমতি নেই।');
    }
    if (typeof password !== 'string' || !password) {
      throw new Error('স্টক পুনর্গণনা করতে অ্যাডমিন পাসওয়ার্ড দিন।');
    }
    if (confirmationText !== 'RECALCULATE') {
      throw new Error('স্টক পুনর্গণনা নিশ্চিত করতে RECALCULATE লিখুন।');
    }
    await (syncQueueRef.current.products || Promise.resolve());
    if (syncErrorsRef.current.has('products')) {
      throw new Error('সার্ভারে পণ্য ডেটা সিঙ্ক হয়নি; সিঙ্ক সফল হওয়ার পর পুনর্গণনা করুন।');
    }
    const response = await fetch('/api/backup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'recalculate-stock',
        startDate: STOCK_RECONCILIATION_START_DATE,
        password,
        confirmationText
      })
    });
    const result = await readJsonResponse(response);
    const updatedProducts = await refreshSharedRecords('products');
    localRecordsRef.current = {
      ...localRecordsRef.current,
      products: updatedProducts
    };
    return result;
  };

  const exportBackup = (format = 'excel') => {
    const exportedAt = new Date().toISOString();
    const dateSuffix = exportedAt.slice(0, 10);
    const company = getCompanyBranding(currentUser);
    const companyLabel = company.secondaryName
      ? `${company.name} / ${company.secondaryName}`
      : company.name;
    const filePrefix = company.isDefaultCompany
      ? 'Valid_Agro_Backup'
      : `${company.name.replace(/[<>:"/\\|?*\u0000-\u001F]/g, '').trim().replace(/\s+/g, '_') || 'Company'}_Backup`;
    if (format === 'json') {
      const backup = {
        version: 1,
        exportedAt,
        data: {
          products,
          officers,
          dealers,
          invoices,
          stockInLogs,
          damageLogs,
          payments,
          salesAgreements
        }
      };
      const backupBlob = new Blob([JSON.stringify(backup, null, 2)], {
        type: 'application/json;charset=utf-8'
      });
      const backupUrl = URL.createObjectURL(backupBlob);
      const downloadAnchor = document.createElement('a');
      downloadAnchor.href = backupUrl;
      downloadAnchor.download = `${filePrefix}_${dateSuffix}.json`;
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(backupUrl), 1000);
      return;
    }
    const dataSets = [
      ['Products', products],
      ['Officers', officers],
      ['Dealers', dealers],
      ['Invoices', invoices],
      ['Stock In', stockInLogs],
      ['Damage Logs', damageLogs],
      ['Payments', payments],
      ['Sales Agreements', salesAgreements]
    ];
    let fileName;
    let mimeType;
    let contents;

    if (format === 'excel') {
    const workbook = `<?xml version="1.0" encoding="UTF-8"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:o="urn:schemas-microsoft-com:office:office"
  xmlns:x="urn:schemas-microsoft-com:office:excel"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:html="http://www.w3.org/TR/REC-html40">
  ${createExcelWorksheet('Summary', [
    { Information: companyLabel },
    { Information: `Exported at: ${exportedAt}` }
  ])}
  ${dataSets.map(([name, records]) => createExcelWorksheet(name, records)).join('\n')}
</Workbook>`;
      fileName = `${filePrefix}_${dateSuffix}.xls`;
      mimeType = 'application/vnd.ms-excel;charset=utf-8';
      contents = workbook;
    } else {
      const tables = dataSets.map(([name, records]) => {
        const columns = [...new Set(records.flatMap((record) => Object.keys(record || {})))];
        const headings = columns.length ? columns : ['তথ্য'];
        const rows = records.length ? records : [{}];
        return `<h2>${escapeXml(name)}</h2><table><thead><tr>${headings.map((column) => `<th>${escapeXml(column)}</th>`).join('')}</tr></thead><tbody>${rows.map((record) => (
          `<tr>${headings.map((column) => {
            const value = record?.[column];
            const cell = value != null && typeof value === 'object' ? JSON.stringify(value) : value ?? '';
            return `<td>${escapeXml(cell)}</td>`;
          }).join('')}</tr>`
        )).join('')}</tbody></table>`;
      }).join('');
      contents = `<!doctype html><html><head><meta charset="utf-8"><title>${escapeXml(companyLabel)} Backup</title><style>body{font-family:Arial,sans-serif;color:#0f172a}table{border-collapse:collapse;margin-bottom:24px;width:100%}th,td{border:1px solid #e2e8f0;padding:6px;text-align:left;vertical-align:top}th{background:#f1f5f9;color:#0f172a}td{word-break:break-word}</style></head><body><h1>${escapeXml(companyLabel)} Backup</h1><p>${escapeXml(exportedAt)}</p>${tables}</body></html>`;

      if (format === 'google-docs') {
        fileName = `${filePrefix}_${dateSuffix}.html`;
        mimeType = 'text/html;charset=utf-8';
      } else {
        fileName = `${filePrefix}_${dateSuffix}.doc`;
        mimeType = 'application/msword;charset=utf-8';
      }
    }

    const backupBlob = new Blob([contents], { type: mimeType });
    const backupUrl = URL.createObjectURL(backupBlob);
    const downloadAnchor = document.createElement('a');
    downloadAnchor.href = backupUrl;
    downloadAnchor.download = fileName;
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(backupUrl), 1000);
  };

  const importBackup = async (backup, password) => {
    const recordTypes = [
      'products',
      'officers',
      'dealers',
      'invoices',
      'stockInLogs',
      'damageLogs',
      'payments',
      'salesAgreements'
    ];
    if (!isAdminRole(currentUser?.role)) {
      throw new Error('ব্যাকআপ ইমপোর্ট করার অনুমতি নেই।');
    }
    if (!cloudReady) {
      throw new Error('ডেটাবেসের সঙ্গে সংযোগ সম্পন্ন হলে আবার চেষ্টা করুন।');
    }
    if (typeof password !== 'string' || !password) {
      throw new Error('ব্যাকআপ ইমপোর্টের জন্য পাসওয়ার্ড দিন।');
    }
    if (
      backup?.version !== 1
      || recordTypes.some((type) => (
        !Array.isArray(backup.data?.[type])
        || backup.data[type].some((record) => (
          !record || typeof record !== 'object' || Array.isArray(record)
        ))
      ))
    ) {
      throw new Error('সঠিক JSON ব্যাকআপ নির্বাচন করুন; সব ডেটা তালিকা থাকা আবশ্যক।');
    }
    const response = await fetch('/api/backup', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...backup, password })
    });
    await readJsonResponse(response);
    setProducts(normalizeProductDisplayNames(backup.data.products));
    setOfficers(normalizeBusinessRecords('officers', backup.data.officers));
    setDealers(normalizeBusinessRecords('dealers', backup.data.dealers, backup.data.officers));
    setInvoices(normalizeProductDisplayNames(normalizeBusinessRecords('invoices', backup.data.invoices)));
    setStockInLogs(normalizeProductDisplayNames(backup.data.stockInLogs));
    setDamageLogs(normalizeProductDisplayNames(normalizeBusinessRecords('damageLogs', backup.data.damageLogs)));
    setPayments(normalizeBusinessRecords('payments', backup.data.payments));
    setSalesAgreements(normalizeBusinessRecords('salesAgreements', backup.data.salesAgreements));
  };

  const exportBackupExcel = () => exportBackup('excel');

  return (
    <AgroContext.Provider
      value={{
        products: productsForSelectedDepot,
        allProducts: isLockedLogisticOfficer ? productsForSelectedDepot : products,
        officers: isLockedLogisticOfficer ? depotOfficers : officers,
        dealers: isLockedLogisticOfficer ? depotDealers : dealers,
        invoices: isLockedLogisticOfficer ? depotInvoices : invoices,
        depotInvoices,
        depotPayments,
        depotStockInLogs,
        stockInLogs: isLockedLogisticOfficer ? depotStockInLogs : stockInLogs,
        damageLogs: isLockedLogisticOfficer ? depotDamageLogs : damageLogs,
        payments: isLockedLogisticOfficer ? depotPayments : payments,
        salesAgreements,
        allProductVariants,
        createInvoice,
        updateInvoice,
        deleteInvoice,
        addStockIn,
        updateStockIn,
        deleteStockIn,
        recordDamageReturn,
        addDealerPayment,
        updatePayment,
        saveSalesAgreement,
        deleteSalesAgreement,
        addNewDealer,
        addNewOfficer,
        addNewProduct,
        addProductVariant,
        getDealerSummary,
        getOfficerSummary,
        resetToFactoryData,
        recalculateStock,
        exportBackupExcel,
        exportBackup,
        importBackup,
        currentUser,
        selectedDepotId: activeDepotId,
        depots: DEPOTS,
        selectDepot,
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
        dataCompanyId,
        login,
        createCompany,
        loginDealer,
        registerDealer,
        registerOfficer,
        logout,
        createDomainHandoff,
        redeemDomainHandoff,
        refreshSharedRecords
      }}
    >
      {children}
    </AgroContext.Provider>
  );
}

export function useAgro() {
  const context = useContext(AgroContext);
  if (!context) {
    throw new Error('useAgro must be used within an AgroProvider');
  }
  return context;
}

