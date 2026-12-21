import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Users,
  PlusCircle,
  CreditCard,
  Search,
  Printer,
  CheckCircle,
  FileText,
  Phone,
  MapPin,
  TrendingDown,
  TrendingUp,
  X,
  AlertCircle,
  Pencil,
} from 'lucide-react';
import { useAgro } from '../../context/AgroContext';
import {
  formatDealerCode,
  formatOfficerCode,
  getNextDealerCode,
  normalizeOfficerCode
} from '../../../shared/codes';
import {
  LEDGER_PAYMENT_TYPES,
  PAYMENT_METHODS,
  PAYMENT_TYPES,
  canonicalizePaymentType,
  deduplicatePayments,
  getBanglaPaymentMethodLabel,
  isDealerBalanceCredit,
  normalizePaymentMethod,
  normalizePaymentType,
  getPaymentAmount,
  resolvePaymentRecordType
} from '../../../shared/paymentMethods';
import { getDealerLedgerTransactions } from '../../../shared/dealerLedger';
import { getInvoiceSalesAmount, roundCurrency } from '../../../shared/invoiceTotals';
import CompanyLetterhead from './CompanyLetterhead';
import { getCompanyBranding } from '../../../shared/companyBranding';
import {
  getBangladeshBusinessDate,
  getInvoiceSessionForDate,
  getSessionCode,
  getSessionCodeForLabel,
  getSessionLabelForCode,
  INVOICE_SESSIONS,
  mergeSessionOptions
} from '../../../shared/sessions';
import {
  LOGISTIC_OFFICER_ROLE,
  SUPER_ADMIN_ROLE,
  isAdminRole,
  isSalesOfficerRole,
  normalizeRole
} from '../../../shared/roles';
import { readJsonResponse } from '../../utils/api';
import { mergeOfficerRecords } from '../../../shared/officerIdentity';
import { getOfficerHierarchyMembers } from '../../../shared/hierarchy';
import { formatBDNumber, toBn, toBnCurrency, toBnDate } from '../../utils/bengali';
import DealerTransactionPosting from '../DealerTransactionPosting';
import useCompanySettings from '../../hooks/useCompanySettings';
import CustomFieldInputs from './CustomFieldInputs';
import { useSessionCatalog } from '../../context/SessionCatalogContext';

function printLedgerScope(className) {
  const { body } = document;
  const alreadyScoped = body.classList.contains(className);
  const targetSelector = className === 'print-dealer-ledger-list-only'
    ? '.dealer-ledger-list-print'
    : '.dealer-ledger-print';
  const printTarget = document.querySelector(targetSelector);
  if (!printTarget || alreadyScoped) return;

  const printRoot = document.createElement('div');
  printRoot.className = 'dealer-print-portal';
  printRoot.appendChild(printTarget.cloneNode(true));
  let finished = false;
  const finishPrinting = () => {
    if (finished) return;
    finished = true;
    window.removeEventListener('afterprint', finishPrinting);
    printRoot.remove();
    body.classList.remove(className);
  };

  body.appendChild(printRoot);
  body.classList.add(className);
  window.addEventListener('afterprint', finishPrinting);
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      try {
        window.print();
      } catch (error) {
        finishPrinting();
        throw error;
      }
    });
  });
}

const OFFICER_REFERENCE_FIELDS = [
  'userId',
  'hierarchyUserId',
  'officerId',
  'soId',
  'asmId',
  'rsmId',
  'assignedOfficerId',
  'assignedOfficerUserId',
  'ownerOfficerId'
];
const OFFICER_CODE_FIELDS = ['officerCode', 'assignedOfficerCode', 'code'];
const OFFICER_RECORD_CODE_FIELDS = ['officerCode', 'assignedOfficerCode'];
const OFFICER_NAME_FIELDS = ['officerName', 'assignedOfficerName', 'name'];
const OFFICER_IDENTITY_FIELDS = [
  '_id',
  'id',
  'userId',
  'hierarchyUserId',
  'officerId',
  'soId',
  'assignedOfficerId',
  'assignedOfficerUserId',
  'ownerOfficerId'
];

function normalizedReference(value) {
  return String(value || '').normalize('NFKC').trim().toLocaleLowerCase();
}

function collectReferenceValues(record, fields) {
  return fields.flatMap((field) => {
    const value = record?.[field];
    if (value == null || value === '') return [];
    if (typeof value === 'object') {
      return [
        ...collectReferenceValues(value, ['_id', 'id', 'userId', 'hierarchyUserId', 'officerId', 'soId', 'asmId', 'rsmId']),
        ...collectReferenceValues(value, OFFICER_CODE_FIELDS),
        ...collectReferenceValues(value, OFFICER_NAME_FIELDS)
      ];
    }
    return [String(value).trim()].filter(Boolean);
  });
}

function getOfficerIds(record, includeIdentity = false) {
  const ids = collectReferenceValues(
    record,
    includeIdentity ? OFFICER_IDENTITY_FIELDS : OFFICER_REFERENCE_FIELDS
  );
  const assignedOfficer = record?.assignedOfficer;
  if (assignedOfficer && typeof assignedOfficer === 'object') {
    ids.push(...collectReferenceValues(assignedOfficer, OFFICER_IDENTITY_FIELDS));
  } else if (assignedOfficer != null && assignedOfficer !== '') {
    ids.push(String(assignedOfficer).trim());
  }
  return ids.map(normalizedReference).filter(Boolean);
}

function getOfficerCodes(record, includeGenericCode = false) {
  const codes = collectReferenceValues(
    record,
    includeGenericCode ? OFFICER_CODE_FIELDS : OFFICER_RECORD_CODE_FIELDS
  );
  const assignedOfficer = record?.assignedOfficer;
  if (assignedOfficer && typeof assignedOfficer === 'object') {
    codes.push(...collectReferenceValues(assignedOfficer, OFFICER_CODE_FIELDS));
  } else if (assignedOfficer && normalizeOfficerCode(assignedOfficer)) {
    codes.push(String(assignedOfficer));
  }
  return codes
    .map((value) => normalizeOfficerCode(value) || normalizedReference(value))
    .filter(Boolean);
}

function getOfficerNames(record) {
  const names = collectReferenceValues(record, OFFICER_NAME_FIELDS);
  const assignedOfficer = record?.assignedOfficer;
  if (assignedOfficer && typeof assignedOfficer === 'object') {
    names.push(...collectReferenceValues(assignedOfficer, OFFICER_NAME_FIELDS));
  } else if (assignedOfficer && !normalizeOfficerCode(assignedOfficer)) {
    names.push(String(assignedOfficer));
  }
  return names
    .map((value) => normalizedReference(value).replace(/\s+/g, ' '))
    .filter(Boolean);
}

function hasOfficerIdReference(record) {
  return OFFICER_REFERENCE_FIELDS.some((field) => (
    record?.[field] != null && record[field] !== ''
  )) || Boolean(record?.assignedOfficer && typeof record.assignedOfficer === 'object'
    && getOfficerIds(record.assignedOfficer, true).length);
}

function officerRecordsMatch(record, officer) {
  if (!record || !officer) return false;
  const recordIds = new Set(getOfficerIds(record));
  const officerIds = getOfficerIds(officer, true);
  if (officerIds.some((id) => recordIds.has(id))) return true;

  const recordCodes = new Set(getOfficerCodes(record));
  const officerCodes = getOfficerCodes(officer, true);
  if (officerCodes.some((code) => recordCodes.has(code))) return true;

  const recordNames = getOfficerNames(record);
  const officerNames = getOfficerNames(officer);
  return Boolean(recordNames.some((name) => officerNames.includes(name))
    && (!hasOfficerIdReference(record) || !officerIds.length)
    && (!recordCodes.size || !officerCodes.length));
}

function hasOfficerReference(record) {
  return hasOfficerIdReference(record)
    || Boolean(record?.assignedOfficer)
    || OFFICER_RECORD_CODE_FIELDS.some((field) => Boolean(record?.[field]))
    || OFFICER_NAME_FIELDS.some((field) => Boolean(record?.[field]));
}

function getOfficerOptionKey(officer) {
  return String(
    officer?.hierarchyUserId
    || officer?.id
    || officer?.officerId
    || officer?._id
    || officer?.code
    || officer?.officerCode
    || officer?.name
    || ''
  );
}

function createOfficerFilteredSummary(summary, officers) {
  const selectedOfficers = Array.isArray(officers) ? officers : [officers];
  const belongsToOfficer = (record) => (
    !hasOfficerReference(record)
    || selectedOfficers.some((officer) => officerRecordsMatch(record, officer))
  );
  const invoicesForOfficer = (Array.isArray(summary.invoices) ? summary.invoices : [])
    .filter((record) => record && typeof record === 'object' && !Array.isArray(record))
    .filter(belongsToOfficer);
  const paymentsForOfficer = deduplicatePayments(
    (Array.isArray(summary.payments) ? summary.payments : [])
      .filter((record) => record && typeof record === 'object' && !Array.isArray(record))
      .filter(belongsToOfficer)
  );
  const regularInvoices = invoicesForOfficer.filter((invoice) => (
    !['dealer_return', 'factory_damage', 'depot_factory_return'].includes(invoice.invoiceType)
  ));
  const returnInvoices = invoicesForOfficer.filter((invoice) => invoice.invoiceType === 'dealer_return');
  const totalPurchases = roundCurrency(regularInvoices.reduce(
    (total, invoice) => total + getInvoiceSalesAmount(invoice),
    0
  ));
  const totalReturnCredits = roundCurrency(returnInvoices.reduce(
    (total, invoice) => total + Math.abs(getInvoiceSalesAmount(invoice)),
    0
  ));
  const totalPaid = roundCurrency(paymentsForOfficer
    .filter(isDealerBalanceCredit)
    .reduce((total, payment) => total + getPaymentAmount(payment), 0));
  const previousDueOfficerId = summary.previousDueOfficerId
    || summary.previousDueHistory?.[summary.previousDueHistory.length - 1]?.officerId;
  const openingDue = previousDueOfficerId
    && !selectedOfficers.some((officer) => officerRecordsMatch(
      { officerId: previousDueOfficerId },
      officer
    ))
    ? 0
    : summary.openingDue;
  return {
    ...summary,
    openingDue,
    lastSessionDue: openingDue,
    totalPurchases,
    totalReturnCredits,
    totalPaid,
    currentDue: openingDue + totalPurchases - totalReturnCredits - totalPaid,
    invoices: invoicesForOfficer,
    payments: paymentsForOfficer
  };
}

const createPreviousDueForm = () => {
  const date = getBangladeshBusinessDate();
  return {
    dealerId: '',
    officerId: '',
    session: getInvoiceSessionForDate(date),
    sessionCode: getSessionCode(getInvoiceSessionForDate(date)),
    date,
    amount: 0
  };
};

function findDealerOfficer(dealer, officers) {
  const assignedId = String(dealer?.assignedOfficerId || dealer?.officerId || '');
  const officerById = officers.find((officer) => (
    assignedId
    && String(officer.id || officer.officerId || '') === assignedId
  ));
  if (officerById) return officerById;

  return officers.find((officer) => officerRecordsMatch(dealer, officer));
}

function formatBalanceAmount(amount) {
  const parsedBalance = Number(amount);
  const balance = Number.isFinite(parsedBalance) ? parsedBalance : 0;
  return `${balance < 0 ? '− ' : ''}৳${formatBDNumber(Math.abs(balance))}`;
}

function getBalanceLabel(amount) {
  if (amount < 0) return 'ডিলারের পাওনা / অগ্রিম';
  if (amount > 0) return 'ডিলারের বকেয়া';
  return 'ব্যালেন্স শূন্য';
}

function getTransactionDetails(transaction) {
  if (!transaction || typeof transaction !== 'object' || Array.isArray(transaction)) return '—';
  if (transaction.sourceType !== 'payment') {
    return typeof transaction.description === 'string' || typeof transaction.description === 'number'
      ? String(transaction.description)
      : '—';
  }
  const payment = transaction.source;
  if (!payment || typeof payment !== 'object' || Array.isArray(payment)) return 'পেমেন্ট';
  const paymentType = PAYMENT_TYPES.find(
    (type) => type.value === normalizePaymentType(
      resolvePaymentRecordType(payment) || payment.paymentType
    )
  )?.label;
  const paymentMethod = PAYMENT_METHODS.find((method) => (
    method.value === normalizePaymentMethod(payment.paymentMethod)
  ))?.label || String(payment.paymentMethod || '');
  return [
    paymentType,
    paymentMethod,
    (typeof payment.receivedBy === 'string' || typeof payment.receivedBy === 'number')
      && `রিসিভার: ${payment.receivedBy}`
  ].filter(Boolean).join(' • ');
}

function getPrintablePaymentStatus(payment) {
  const status = String(
    payment?.status || payment?.approvalStatus || payment?.approvalState || ''
  ).trim().toLowerCase();
  const statusLabels = {
    approved: 'অনুমোদিত',
    pending: 'অনুমোদনের অপেক্ষায়',
    rejected: 'প্রত্যাখ্যাত',
    posted: 'পোস্ট করা হয়েছে',
    completed: 'সম্পন্ন'
  };
  return statusLabels[status] || (status ? toBn(status) : 'সংরক্ষিত');
}

function getPrintablePaymentBreakdown(payment, transaction) {
  const safePayment = payment && typeof payment === 'object' && !Array.isArray(payment)
    ? payment
    : {};
  const safeTransaction = transaction && typeof transaction === 'object'
    ? transaction
    : {};
  const paymentAndExpense = safePayment.paymentAndExpense;
  const values = {
    'অফিস পেমেন্ট': safePayment.officePayment ?? safePayment.officePay
      ?? paymentAndExpense?.officePayment ?? paymentAndExpense?.officePay,
    'বেতন': safePayment.salary ?? safePayment.salaryAmount
      ?? paymentAndExpense?.salary ?? paymentAndExpense?.salaryAmount,
    'গাড়ি ভাড়া': safePayment.fare ?? safePayment.travelFare ?? safePayment.journeyFare
      ?? paymentAndExpense?.fare ?? paymentAndExpense?.travelFare,
    'লেস কমিশন (LC)': safePayment.lc ?? safePayment.lcCommission ?? safePayment.lcAmount
      ?? paymentAndExpense?.lc ?? paymentAndExpense?.lcCommission
  };
  const breakdown = Object.entries(values).flatMap(([label, value]) => {
    const amount = Number(value);
    return Number.isFinite(amount) && amount !== 0 ? [{ label, amount }] : [];
  });
  if (breakdown.length) return breakdown;
  return [{
    label: typeof safeTransaction.description === 'string' ? safeTransaction.description : 'পেমেন্ট',
    amount: safeTransaction.credit
  }];
}

function printableText(value) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '—' : toBnDate(value.toISOString().slice(0, 10));
  }
  if (typeof value !== 'string' && typeof value !== 'number') return '—';
  return toBn(value);
}

function isPrintRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function printableDate(value) {
  const rawDate = value instanceof Date
    ? (Number.isNaN(value.getTime()) ? '' : value.toISOString())
    : typeof value === 'string' || typeof value === 'number'
      ? String(value)
      : '';
  if (!rawDate) return '—';
  return toBnDate(rawDate.match(/^\d{4}-\d{2}-\d{2}/)?.[0] || rawDate);
}

export default function DealerLedger() {
  const {
    dealers,
    officers,
    addNewDealer,
    addDealerPayment,
    updatePayment,
    updateInvoice,
    getDealerSummary,
    invoices,
    payments,
    refreshSharedRecords,
    currentUser
  } = useAgro();
  const { sessions: catalogSessions } = useSessionCatalog();
  const sessionOptions = useMemo(() => mergeSessionOptions(
    catalogSessions,
    INVOICE_SESSIONS,
    payments.map((payment) => ({
      label: payment.session,
      sessionCode: payment.sessionCode || getSessionCode(payment.session)
    }))
  ), [catalogSessions, payments]);
  const company = getCompanyBranding(currentUser);
  const {
    settings: companySettings,
    loading: companySettingsLoading,
    error: companySettingsError
  } = useCompanySettings(currentUser?.companyId || 'valid-agro');
  const canSetPreviousDue = currentUser?.role === SUPER_ADMIN_ROLE || currentUser?.isSuperAdmin;
  const canManageLedger = isAdminRole(currentUser?.role);
  const canEditPayments = canManageLedger || currentUser?.role === LOGISTIC_OFFICER_ROLE;
  const canAddDealer = canManageLedger || currentUser?.role === LOGISTIC_OFFICER_ROLE;

  const [searchTerm, setSearchTerm] = useState('');
  const [showAddDealerModal, setShowAddDealerModal] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentDealerId, setPaymentDealerId] = useState('');
  const [showPreviousDueModal, setShowPreviousDueModal] = useState(false);
  const [previousDueForm, setPreviousDueForm] = useState(createPreviousDueForm);
  const [previousDueError, setPreviousDueError] = useState('');
  const [previousDueSaving, setPreviousDueSaving] = useState(false);
  const [previousDueConfirmation, setPreviousDueConfirmation] = useState(null);
  const [hierarchyOfficers, setHierarchyOfficers] = useState([]);
  const [officerOptionsLoaded, setOfficerOptionsLoaded] = useState(false);
  const [officerFilterError, setOfficerFilterError] = useState('');
  const [selectedOfficerId, setSelectedOfficerId] = useState('');
  const [selectedDealerFilterId, setSelectedDealerFilterId] = useState('');
  const [selectedDealerForLedgerId, setSelectedDealerForLedgerId] = useState('');
  const ledgerTriggerRef = useRef(null);
  const wasLedgerOpenRef = useRef(false);
  const officerScopeInitializedRef = useRef(false);
  const officerSelectionTouchedRef = useRef(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [paymentEdit, setPaymentEdit] = useState(null);
  const [paymentEditBusy, setPaymentEditBusy] = useState(false);
  const [paymentEditError, setPaymentEditError] = useState('');
  const [printingTransaction, setPrintingTransaction] = useState(null);

  useEffect(() => {
    if (
      !isPrintRecord(printingTransaction)
      || !isPrintRecord(printingTransaction.source)
    ) return undefined;
    const printOnlyClass = 'print-payment-only';
    let finished = false;
    let firstFrame = 0;
    let secondFrame = 0;
    const finishPrinting = () => {
      if (finished) return;
      finished = true;
      document.body.classList.remove(printOnlyClass);
      setPrintingTransaction(null);
    };
    document.body.classList.add(printOnlyClass);
    window.addEventListener('afterprint', finishPrinting);
    firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        try {
          window.print();
        } catch (error) {
          finishPrinting();
          throw error;
        }
      });
    });
    return () => {
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(secondFrame);
      window.removeEventListener('afterprint', finishPrinting);
      document.body.classList.remove(printOnlyClass);
    };
  }, [printingTransaction]);

  const officerOptions = useMemo(() => (
    isAdminRole(currentUser?.role) || currentUser?.role === LOGISTIC_OFFICER_ROLE
      ? mergeOfficerRecords([...officers, ...hierarchyOfficers])
      : mergeOfficerRecords([...hierarchyOfficers, currentUser])
  ), [currentUser, hierarchyOfficers, officers]);
  const availableOfficers = officerOptions;
  const selectedOfficer = officerOptions.find(
    (officer) => getOfficerOptionKey(officer) === selectedOfficerId
  ) || null;
  const selectedOfficerGroup = useMemo(
    () => selectedOfficer
      ? getOfficerHierarchyMembers(selectedOfficer, officerOptions)
      : [],
    [officerOptions, selectedOfficer]
  );

  useEffect(() => {
    let cancelled = false;
    fetch('/api/officers')
      .then(readJsonResponse)
      .then((records) => {
        if (cancelled) return;
        if (!Array.isArray(records)) throw new Error('অফিসারের তালিকা সঠিকভাবে পাওয়া যায়নি।');
        setHierarchyOfficers(records);
        setOfficerOptionsLoaded(true);
        setOfficerFilterError('');
      })
      .catch((error) => {
        if (!cancelled) {
          setOfficerOptionsLoaded(true);
          setOfficerFilterError(error.message);
        }
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!officerOptionsLoaded || officerScopeInitializedRef.current || !officerOptions.length) return;
    officerScopeInitializedRef.current = true;
    if (officerSelectionTouchedRef.current) return;
    const ownOfficer = isSalesOfficerRole(currentUser?.role)
      ? officerOptions.find((officer) => officerRecordsMatch(currentUser, officer))
      : null;
    if (ownOfficer && isSalesOfficerRole(currentUser?.role)) {
      setSelectedOfficerId(getOfficerOptionKey(ownOfficer));
    } else if (officerOptions.length === 1) {
      setSelectedOfficerId(getOfficerOptionKey(officerOptions[0]));
    }
  }, [currentUser, officerOptions, officerOptionsLoaded]);
  const closeDealerLedger = () => setSelectedDealerForLedgerId('');

  useEffect(() => {
    if (!selectedDealerForLedgerId) return undefined;
    wasLedgerOpenRef.current = true;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setSelectedDealerForLedgerId('');
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedDealerForLedgerId]);

  useEffect(() => {
    if (selectedDealerForLedgerId || !wasLedgerOpenRef.current) return;
    wasLedgerOpenRef.current = false;
    ledgerTriggerRef.current?.focus();
  }, [selectedDealerForLedgerId]);

  // New Dealer Form State
  const [newDealerForm, setNewDealerForm] = useState({
    code: '',
    shopName: '',
    proprietor: '',
    zone: 'পীরগঞ্জ',
    address: 'পীরগঞ্জ, ঠাকুরগাঁও',
    phone: '',
    officerCode: normalizeOfficerCode(officers[0]?.code, officers[0]?.designation),
    creditLimit: 500000,
    lastSessionDue: 0,
    customValues: {}
  });

  // Calculate summaries without changing the source dealer, invoice, or payment records.
  const dealerSummaries = useMemo(
    () => dealers.map((dealer) => getDealerSummary(dealer.id)).filter(Boolean),
    [dealers, getDealerSummary]
  );
  const officerScopedSummaries = useMemo(() => {
    if (!selectedOfficer) return dealerSummaries;
    return dealerSummaries
      .filter((summary) => selectedOfficerGroup.some((officer) => (
        officerRecordsMatch(summary, officer)
      )))
      .map((summary) => createOfficerFilteredSummary(summary, selectedOfficerGroup));
  }, [dealerSummaries, selectedOfficer, selectedOfficerGroup]);
  const filteredSummaries = officerScopedSummaries.filter((summary) => {
    const normalizedSearch = searchTerm.toLowerCase();
    if (!summary) return false;
    return (
      (!selectedDealerFilterId || String(summary?.id || '') === selectedDealerFilterId) &&
      (
      String(summary.shopName || summary.name || '').toLowerCase().includes(normalizedSearch) ||
      String(summary.proprietor || '').toLowerCase().includes(normalizedSearch) ||
      formatDealerCode(summary.code).toLowerCase().includes(normalizedSearch) ||
      (summary.zone && String(summary.zone).toLowerCase().includes(normalizedSearch)) ||
      String(summary.phone || '').includes(searchTerm) ||
      String(summary.address || '').toLowerCase().includes(normalizedSearch)
      )
    );
  });
  const selectedDealerForLedger = officerScopedSummaries.find(
    (summary) => summary.id === selectedDealerForLedgerId
  ) || null;
  useEffect(() => {
    if (selectedDealerForLedgerId && !selectedDealerForLedger) {
      setSelectedDealerForLedgerId('');
    }
  }, [selectedDealerForLedger, selectedDealerForLedgerId]);
  const ledgerTransactions = selectedDealerForLedger
    ? getDealerLedgerTransactions(selectedDealerForLedger)
    : [];
  const printableTransaction = isPrintRecord(printingTransaction) ? printingTransaction : null;
  const printingPayment = isPrintRecord(printableTransaction?.source)
    ? printableTransaction.source
    : null;
  const printingOfficerId = String(
    printingPayment?.officerId || printingPayment?.assignedOfficerId || ''
  );
  const printingOfficerCode = String(
    printingPayment?.officerCode || printingPayment?.assignedOfficerCode || ''
  );
  const printingOfficer = printingPayment
    ? availableOfficers.find((officer) => (
      isPrintRecord(officer)
      && (
        (printingOfficerId && String(officer.id || officer.officerId || officer._id || '') === printingOfficerId)
        || (printingOfficerCode
          && String(officer.code || officer.officerCode || '') === printingOfficerCode)
      )
    ))
    : null;
  const printingOfficerName = printingPayment
    ? printingPayment.officerName
      || printingPayment.assignedOfficerName
      || (typeof printingPayment.officer === 'string'
        ? printingPayment.officer
        : printingPayment.officer?.name)
      || printingOfficer?.name
      || printingOfficer?.officerName
      || printingOfficerCode
      || printingOfficerId
    : '';
  const previousDueHistory = selectedDealerForLedger
    ? Array.isArray(selectedDealerForLedger.previousDueHistory)
      && selectedDealerForLedger.previousDueHistory.length
      ? selectedDealerForLedger.previousDueHistory
        .filter((entry) => entry && typeof entry === 'object' && !Array.isArray(entry))
        .filter((entry) => !selectedOfficer || !hasOfficerReference(entry) || officerRecordsMatch(entry, selectedOfficer))
        .reverse()
      : selectedDealerForLedger.previousDueDate
        && (!selectedOfficer
          || !selectedDealerForLedger.previousDueOfficerId
          || officerRecordsMatch(
            { officerId: selectedDealerForLedger.previousDueOfficerId },
            selectedOfficer
          ))
        ? [{
            date: selectedDealerForLedger.previousDueDate,
            session: selectedDealerForLedger.previousDueSession,
            amount: selectedDealerForLedger.previousDue ?? selectedDealerForLedger.lastSessionDue,
            officerId: selectedDealerForLedger.previousDueOfficerId
          }]
        : []
    : [];

  // Totals
  const totalSalesToDealers = officerScopedSummaries.reduce((acc, curr) => acc + (curr.totalPurchases || 0), 0);
  const totalReturnCredits = officerScopedSummaries.reduce((acc, curr) => acc + (curr.totalReturnCredits || 0), 0);
  const totalNetSales = totalSalesToDealers - totalReturnCredits;
  const totalPaidByDealers = officerScopedSummaries.reduce((acc, curr) => acc + (curr.totalPaid || 0), 0);
  const totalOutstandingDue = officerScopedSummaries.reduce((acc, curr) => acc + (curr.currentDue || 0), 0);
  const totalLastSessionDue = officerScopedSummaries.reduce((acc, curr) => acc + (curr.lastSessionDue || 0), 0);

  // Open Payment modal for specific dealer
  const handleOpenPayment = (dealerId) => {
    if (!dealerId) return;
    setPaymentDealerId(dealerId);
    setShowPaymentModal(true);
  };

  const openPaymentEdit = (payment) => {
    if (!isPrintRecord(payment)) return;
    const paymentDate = payment.date instanceof Date
      ? Number.isNaN(payment.date.getTime()) ? '' : payment.date.toISOString().slice(0, 10)
      : String(payment.date || '').slice(0, 10);
    const storedAmount = payment.amount ?? payment.totalAmount;
    const paymentAmount = storedAmount ?? getPaymentAmount(payment);
    setPaymentEdit({
      original: payment,
      invoiceLinked: Boolean(payment.sourceInvoiceId),
      date: paymentDate,
      session: String(payment.session || getInvoiceSessionForDate(paymentDate) || ''),
      sessionCode: payment.sessionCode || getSessionCode(payment.session || getInvoiceSessionForDate(paymentDate)),
      amount: storedAmount == null && paymentAmount === 0 ? '' : String(paymentAmount),
      paymentType: canonicalizePaymentType(
        resolvePaymentRecordType(payment) || payment.paymentType
      ) || 'office_payment',
      paymentMethod: normalizePaymentMethod(payment.paymentMethod),
      customValues: payment.customValues || {},
      reference: String(payment.reference || ''),
      receivedBy: String(payment.receivedBy || ''),
      note: String(payment.note || '')
    });
    setPaymentEditError('');
  };

  const handlePaymentEditSubmit = async (event) => {
    event.preventDefault();
    const originalPayment = isPrintRecord(paymentEdit?.original)
      ? paymentEdit.original
      : null;
    if (
      !paymentEdit
      || !originalPayment
      || !Number.isFinite(Number(paymentEdit.amount))
      || Number(paymentEdit.amount) < 0
    ) {
      setPaymentEditError('পেমেন্টের পরিমাণ সঠিকভাবে দিন।');
      return;
    }
    setPaymentEditBusy(true);
    setPaymentEditError('');
    try {
      let result;
      if (paymentEdit.invoiceLinked) {
        const invoice = invoices.find(
          (entry) => entry.id === originalPayment.sourceInvoiceId
        );
        if (!invoice) throw new Error('পেমেন্টের সঙ্গে যুক্ত ইনভয়েস পাওয়া যায়নি।');
        result = await updateInvoice({
          ...invoice,
          date: paymentEdit.date,
          session: paymentEdit.session,
          sessionCode: paymentEdit.sessionCode,
          paidAmount: Number(paymentEdit.amount),
          paymentMethod: paymentEdit.paymentMethod,
          paymentCustomValues: paymentEdit.customValues || {}
        });
      } else {
        result = await updatePayment({
          ...originalPayment,
          date: paymentEdit.date,
          session: paymentEdit.session,
          sessionCode: paymentEdit.sessionCode,
          amount: Number(paymentEdit.amount),
          paymentType: paymentEdit.paymentType,
          paymentMethod: paymentEdit.paymentMethod,
          reference: paymentEdit.reference,
          receivedBy: paymentEdit.receivedBy,
          note: paymentEdit.note,
          customValues: paymentEdit.customValues || {}
        });
      }
      setPaymentEdit(null);
      const successMessage = result.pendingApproval
        ? 'পেমেন্ট সংশোধনের অনুরোধ অনুমোদনের জন্য জমা হয়েছে।'
        : 'পেমেন্ট সংশোধন সফলভাবে সংরক্ষিত হয়েছে।';
      setSuccessMsg(successMessage);
      window.alert(successMessage);
      setTimeout(() => setSuccessMsg(''), 5000);
    } catch (error) {
      setPaymentEditError(error.message);
    } finally {
      setPaymentEditBusy(false);
    }
  };

  const handleUnifiedPaymentSubmit = async (form, cashInvoice) => {
    const dealer = dealers.find((item) => item.id === form.dealerId);
    const paymentOfficer = availableOfficers.find((item) => item.id === form.officerId);
    if (!dealer || !paymentOfficer) throw new Error('ডিলার ও দায়িত্বপ্রাপ্ত অফিসার নির্বাচন করুন।');
    const entriesToSave = form.entries.filter((entry) => Number(entry.amount) > 0);

    if (cashInvoice) {
      const officePayment = entriesToSave.find((entry) => entry.paymentType === 'office_payment');
      await readJsonResponse(await fetch('/api/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoiceDuePayment: {
            invoiceId: cashInvoice.id,
            invoiceNumber: cashInvoice.invoiceNo || cashInvoice.invoiceNumber || cashInvoice.id,
            depotId: cashInvoice.depotId,
            officerId: form.officerId,
            amount: Number(officePayment?.amount),
            dealerId: form.dealerId,
            session: form.session,
            sessionCode: form.sessionCode,
            paymentMethod: form.paymentMethod,
            reference: form.reference,
            receivedBy: form.receivedBy,
            note: form.note
          }
        })
      }));
      await Promise.all([
        refreshSharedRecords('invoices'),
        refreshSharedRecords('payments')
      ]);
      return `${dealer.shopName}-এর ক্যাশ ইনভয়েসের বকেয়া ও মূল লেজার একসঙ্গে হালনাগাদ হয়েছে।`;
    }

    const newPayments = entriesToSave.map((entry) => ({
      date: form.date,
      session: form.session,
      sessionCode: form.sessionCode,
      paymentType: entry.paymentType,
      dealerId: form.dealerId,
      dealerName: dealer.shopName || 'ডিলার',
      officerId: form.officerId,
      officerCode: paymentOfficer.code || '',
      officerName: paymentOfficer.name || 'অফিসার',
      amount: Math.round(Number(entry.amount)),
      paymentMethod: form.paymentMethod,
      customValues: form.customValues || {},
      reference: form.reference || 'নগদ রসিদ',
      receivedBy: form.receivedBy,
      note: form.note || PAYMENT_TYPES.find((type) => type.value === entry.paymentType)?.label || ''
    }));
    await addDealerPayment(newPayments);
    return `${dealer.shopName}-এর ${entriesToSave.length}টি পেমেন্ট পোস্টিং সংরক্ষণ হয়েছে।`;
  };

  const handlePreviousDueSubmit = async (event) => {
    event.preventDefault();
    if (!previousDueForm.dealerId || !previousDueForm.officerId || !previousDueForm.session
      || !previousDueForm.date || !Number.isFinite(Number(previousDueForm.amount))
      || Number(previousDueForm.amount) < 0) {
      setPreviousDueError('ডিলার, অফিসার, সেশন, তারিখ ও বকেয়া সঠিকভাবে দিন।');
      return;
    }
    setPreviousDueError('');
    setPreviousDueSaving(true);
    try {
      const response = await fetch('/api/dealers', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(previousDueForm)
      });
      const result = await readJsonResponse(response);
      const dealer = dealers.find((entry) => entry.id === previousDueForm.dealerId);
      setShowPreviousDueModal(false);
      setPreviousDueForm(createPreviousDueForm());
      setPreviousDueConfirmation({
        dealerName: dealer?.shopName || result.shopName || 'ডিলার',
        amount: Number(previousDueForm.amount),
        date: previousDueForm.date,
        session: previousDueForm.session
      });
      try {
        const updatedDealers = await refreshSharedRecords('dealers');
        const updatedDealer = updatedDealers.find((entry) => entry.id === previousDueForm.dealerId);
        if (updatedDealer && selectedDealerForLedger?.id === updatedDealer.id) {
          setSelectedDealerForLedgerId(updatedDealer.id);
        }
        setSuccessMsg('পূর্বের বকেয়া সংরক্ষিত হয়েছে এবং ডিলার লেজার হালনাগাদ হয়েছে।');
        setTimeout(() => setSuccessMsg(''), 4500);
      } catch (refreshError) {
        setPreviousDueError(`বকেয়া সংরক্ষিত হয়েছে, কিন্তু লেজার রিফ্রেশ করা যায়নি: ${refreshError.message}`);
      }
    } catch (error) {
      setPreviousDueError(error.message);
    } finally {
      setPreviousDueSaving(false);
    }
  };

  // Submit New Dealer
  const handleNewDealerSubmit = (e) => {
    e.preventDefault();
    if (companySettingsLoading || companySettingsError) {
      window.alert(companySettingsError || 'কোম্পানির কাস্টম ফিল্ড লোড হওয়া পর্যন্ত অপেক্ষা করুন।');
      return;
    }
    if (!newDealerForm.shopName) {
      alert('প্রতিষ্ঠানের নাম আবশ্যক');
      return;
    }

    addNewDealer({
      ...newDealerForm,
      creditLimit: Number(newDealerForm.creditLimit) || 0,
      lastSessionDue: Number(newDealerForm.lastSessionDue) || 0,
      openingDue: Number(newDealerForm.lastSessionDue) || 0
    });

    setSuccessMsg(`নতুন ডিলার "${newDealerForm.shopName}" সফলভাবে তালিকায় যুক্ত হয়েছে!`);
    setTimeout(() => setSuccessMsg(''), 4500);

    setNewDealerForm({
      shopName: '',
      proprietor: '',
      address: 'বগুড়া সদর',
      phone: '',
      officerCode: normalizeOfficerCode(officers[0]?.code, officers[0]?.designation),
      creditLimit: 500000,
      lastSessionDue: 0,
      customValues: {}
    });
    setShowAddDealerModal(false);
  };

  return (
    <div className="dealer-ledger-list-print py-6 px-4 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <span className="w-9 h-9 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center">
              <Users className="w-5 h-5" />
            </span>
            ডিলার হিসাব ও বাকি-বকেয়া লেজার
          </h1>
          <p className="text-slate-500 text-sm mt-0.5">
            কোন ডিলার কত টাকা দিলো, কত টাকা বাকি থাকলো এবং সম্পূর্ণ খতিয়ান বিবরণী
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <label className="no-print flex items-center gap-2 text-xs font-semibold text-slate-600">
            অফিসার ফিল্টার
            <select
              value={selectedOfficerId}
              onChange={(event) => {
                officerSelectionTouchedRef.current = true;
                setSelectedOfficerId(event.target.value);
                setSelectedDealerFilterId('');
              }}
              disabled={isSalesOfficerRole(currentUser?.role)}
              className="max-w-48 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100"
            >
              <option value="">সকল অফিসার</option>
              {officerOptions.map((officer) => (
                <option key={getOfficerOptionKey(officer)} value={getOfficerOptionKey(officer)}>
                  {officer.name || officer.officerName || 'অফিসার'}
                  {normalizeRole(officer.role || officer.designation)
                    ? ` • ${normalizeRole(officer.role || officer.designation)}`
                    : ''}
                  {(officer.code || officer.officerCode)
                    ? ` • ${formatOfficerCode(officer.code || officer.officerCode, officer.designation)}`
                    : ''}
                </option>
              ))}
            </select>
          </label>
          <label className="no-print flex items-center gap-2 text-xs font-semibold text-slate-600">
            ডিলার ফিল্টার
            <select
              value={selectedDealerFilterId}
              onChange={(event) => {
                setSelectedDealerFilterId(event.target.value);
                setSelectedDealerForLedgerId('');
              }}
              className="max-w-48 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">সব ডিলার</option>
              {officerScopedSummaries
                .filter((summary) => summary && summary.id)
                .map((summary) => (
                  <option key={summary.id} value={String(summary.id)}>
                    {summary.shopName || summary.name || 'ডিলার'}
                    {summary.code ? ` • ${formatDealerCode(summary.code)}` : ''}
                  </option>
                ))}
            </select>
          </label>
          {canSetPreviousDue && (
            <button
              type="button"
              onClick={() => {
                setPreviousDueError('');
                setShowPreviousDueModal(true);
              }}
              className="no-print rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-900"
            >
              পূর্বের বকেয়া ইনপুট
            </button>
          )}
          {paymentEdit && (
            <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4">
              <form onSubmit={handlePaymentEditSubmit} className="w-full max-w-xl space-y-4 rounded-xl bg-white p-5 shadow-2xl">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <div>
                    <h3 className="font-black text-slate-900">পেমেন্ট সংশোধন</h3>
                    <p className="text-xs text-slate-500">
                      {String(paymentEdit.original.id || paymentEdit.original.paymentId || paymentEdit.original.transactionId || paymentEdit.original._id || 'পেমেন্ট রেকর্ড')}
                      {' • অনুমোদনের আগে মূল রেকর্ড অপরিবর্তিত থাকবে'}
                    </p>
                  </div>
                  <button type="button" onClick={() => setPaymentEdit(null)} aria-label="বন্ধ করুন" className="rounded p-1 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-semibold text-slate-600">তারিখ
                    <input required type="date" value={paymentEdit.date} onChange={(event) => setPaymentEdit((previous) => ({
                      ...previous,
                      date: event.target.value,
                      session: getInvoiceSessionForDate(event.target.value) || previous.session,
                      sessionCode: getSessionCode(getInvoiceSessionForDate(event.target.value) || previous.session)
                    }))} className="mt-1 w-full rounded border border-slate-300 p-2" />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">সেশন
                    <select required value={paymentEdit.sessionCode || getSessionCodeForLabel(paymentEdit.session, sessionOptions)} onChange={(event) => setPaymentEdit((previous) => ({
                      ...previous,
                      session: getSessionLabelForCode(event.target.value, sessionOptions),
                      sessionCode: event.target.value
                    }))} className="mt-1 w-full rounded border border-slate-300 p-2">
                      <option value="">সেশন নির্বাচন করুন</option>
                      {sessionOptions.map((option) => <option key={option.sessionCode} value={option.sessionCode}>{option.label}</option>)}
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-600">পরিমাণ
                    <input required type="number" min="0" step="0.01" value={paymentEdit.amount} onChange={(event) => setPaymentEdit((previous) => ({ ...previous, amount: event.target.value }))} className="mt-1 w-full rounded border border-slate-300 p-2" />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">পেমেন্টের ধরন
                    <select required disabled={paymentEdit.invoiceLinked} value={paymentEdit.paymentType} onChange={(event) => setPaymentEdit((previous) => ({ ...previous, paymentType: event.target.value }))} className="mt-1 w-full rounded border border-slate-300 p-2 disabled:bg-slate-100">
                      {LEDGER_PAYMENT_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-600">পেমেন্ট পদ্ধতি
                    <select value={paymentEdit.paymentMethod} onChange={(event) => setPaymentEdit((previous) => ({ ...previous, paymentMethod: event.target.value }))} className="mt-1 w-full rounded border border-slate-300 p-2">
                      {!companySettings.paymentMethods.some((method) => method.value === paymentEdit.paymentMethod)
                        && <option value={paymentEdit.paymentMethod}>{paymentEdit.paymentMethod}</option>}
                      {companySettings.paymentMethods.map((method) => <option key={method.value} value={method.value}>{method.label}</option>)}
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-600">রেফারেন্স
                    <input disabled={paymentEdit.invoiceLinked} value={paymentEdit.reference} onChange={(event) => setPaymentEdit((previous) => ({ ...previous, reference: event.target.value }))} className="mt-1 w-full rounded border border-slate-300 p-2 disabled:bg-slate-100" />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">রিসিভ করেছেন
                    <input disabled={paymentEdit.invoiceLinked} value={paymentEdit.receivedBy} onChange={(event) => setPaymentEdit((previous) => ({ ...previous, receivedBy: event.target.value }))} className="mt-1 w-full rounded border border-slate-300 p-2 disabled:bg-slate-100" />
                  </label>
                  <label className="text-xs font-semibold text-slate-600 sm:col-span-2">নোট
                    <input disabled={paymentEdit.invoiceLinked} value={paymentEdit.note} onChange={(event) => setPaymentEdit((previous) => ({ ...previous, note: event.target.value }))} className="mt-1 w-full rounded border border-slate-300 p-2 disabled:bg-slate-100" />
                  </label>
                  <CustomFieldInputs
                    fields={companySettings.customFields}
                    module="payment"
                    values={paymentEdit.customValues}
                    onChange={(fieldId, value) => setPaymentEdit((previous) => ({
                      ...previous,
                      customValues: { ...(previous.customValues || {}), [fieldId]: value }
                    }))}
                    className="sm:col-span-2"
                  />
                </div>
                {paymentEdit.invoiceLinked && <p className="rounded bg-sky-50 p-2 text-xs text-sky-800">এই পেমেন্টটি ইনভয়েসের সঙ্গে যুক্ত। পরিমাণ, তারিখ, সেশন ও পদ্ধতি ইনভয়েসের মাধ্যমে সংশোধন হবে; মূল ইনভয়েস ও পেমেন্ট সংযোগ অক্ষত থাকবে।</p>}
                {paymentEditError && <p role="alert" className="rounded bg-rose-50 p-2 text-xs font-semibold text-rose-700">{paymentEditError}</p>}
                <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
                  <button type="button" onClick={() => setPaymentEdit(null)} className="rounded border border-slate-300 px-3 py-2 text-xs font-bold text-slate-600">বাতিল</button>
                  <button disabled={paymentEditBusy} className="rounded bg-emerald-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
                    {paymentEditBusy ? 'জমা হচ্ছে…' : 'অনুমোদনের জন্য জমা দিন'}
                  </button>
                </div>
              </form>
            </div>
          )}
          {canAddDealer && (
              <button
                onClick={() => setShowAddDealerModal(true)}
                className="no-print flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 px-3.5 py-2 rounded-lg text-xs font-bold transition"
              >
                <PlusCircle className="w-4 h-4" />
                <span>নতুন ডিলার নিবন্ধন</span>
              </button>
          )}
          {canEditPayments && (
              <button
                onClick={() => handleOpenPayment(dealers[0]?.id)}
                className="no-print flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2 rounded-lg text-xs font-bold shadow transition"
              >
                <CreditCard className="w-4 h-4" />
                <span>টাকা জমা নিন (Payment)</span>
              </button>
          )}
          <button
            type="button"
            onClick={() => printLedgerScope('print-dealer-ledger-list-only')}
            className="no-print flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700"
          >
            <Printer className="w-4 h-4" /> প্রিন্ট
          </button>
        </div>
      </div>

      {successMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-4 rounded-xl flex items-center gap-2 no-print">
          <CheckCircle className="w-5 h-5 text-emerald-600" />
          <span className="font-semibold text-sm">{successMsg}</span>
        </div>
      )}
      {officerFilterError && (
        <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-800 no-print">
          অফিসারের তালিকা লোড করা যায়নি: {officerFilterError}
        </p>
      )}
      {previousDueError && !showPreviousDueModal && (
        <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm font-semibold text-amber-800">{previousDueError}</p>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase">মোট চালানের মাল বিক্রি</p>
            <p className="text-2xl font-black text-slate-800 mt-1">৳{formatBDNumber(totalSalesToDealers)}</p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
            <TrendingUp className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase">মোট ইনভয়েসের পণ্য ফেরত</p>
            <p className="text-2xl font-black text-rose-700 mt-1">৳{formatBDNumber(totalReturnCredits)}</p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
            <TrendingDown className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase">মোট আদায়কৃত টাকা (পরিশোধ)</p>
            <p className="text-2xl font-black text-emerald-700 mt-1">৳{formatBDNumber(totalPaidByDealers)}</p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <CheckCircle className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase">ডিলারদের মোট নিট বকেয়া / পাওনা</p>
            <p className={`mt-1 text-2xl font-black ${totalOutstandingDue < 0 ? 'text-emerald-700' : totalOutstandingDue > 0 ? 'text-rose-600' : 'text-slate-700'}`}>
              {formatBalanceAmount(totalOutstandingDue)}
            </p>
            <p className="mt-1 text-xs text-slate-500">{getBalanceLabel(totalOutstandingDue)}</p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
            <TrendingDown className="w-5 h-5" />
          </div>
        </div>
      </div>
      <p className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs font-semibold text-slate-700 dealer-ledger-equation">
        মোট ইনভয়েস বিক্রি ৳{formatBDNumber(totalSalesToDealers)} − ফেরত ৳{formatBDNumber(totalReturnCredits)} = নিট সেলস ৳{formatBDNumber(totalNetSales)} • Last Session Due ৳{formatBDNumber(totalLastSessionDue)} + নিট সেলস − আদায়/ব্যয় সমন্বয় ৳{formatBDNumber(totalPaidByDealers)} = নিট বকেয়া ৳{formatBDNumber(totalOutstandingDue)} • ডেমেজ মূল্য লেজার থেকে বাদ নয়
      </p>

      {/* Dealers Table Card */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-4">
        {/* Search */}
        <div className="relative max-w-md no-print">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="দোকানের নাম, প্রোপাইটর, মোবাইল বা এলাকা দিয়ে খুঁজুন..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>

        {/* Table */}
        <div className="border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full min-w-[1200px] text-left text-xs">
            <thead className="bg-slate-100 text-slate-700 font-bold uppercase">
              <tr>
                <th className="py-3 px-3">ডিলার কোড</th>
                <th className="py-3 px-3">প্রতিষ্ঠান ও মালিকের নাম</th>
                <th className="py-3 px-3">ঠিকানা ও মোবাইল</th>
                <th className="py-3 px-3">দায়িত্বপ্রাপ্ত অফিসার</th>
                <th className="py-3 px-3 text-right">মোট ক্রয় (৳)</th>
                <th className="py-3 px-3 text-right">মোট ফেরত (৳)</th>
                <th className="py-3 px-3 text-right">নিট সেলস</th>
                <th className="py-3 px-3 text-right">মোট পরিশোধ (৳)</th>
                <th className="py-3 px-3 text-right">বকেয়া / পাওনা (৳)</th>
                <th className="no-print w-[160px] min-w-[160px] py-3 px-3 text-center whitespace-nowrap">অ্যাকশন</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredSummaries.map((d) => {
                const assignedOfficer = findDealerOfficer(d, availableOfficers);
                const hasDue = d.currentDue > 0;
                const hasAdvance = d.currentDue < 0;

                return (
                  <tr key={d.id} className="hover:bg-slate-50 transition">
                    <td className="py-3 px-3">
                      <span className="inline-block bg-emerald-100 text-emerald-900 font-mono font-bold px-2 py-0.5 rounded text-xs">
                        {formatDealerCode(d.code || d.id)}
                      </span>
                      {d.zone && <span className="block text-[10px] text-slate-400 mt-0.5">{d.zone}</span>}
                    </td>

                    <td className="py-3 px-3">
                      <div className="font-bold text-slate-800 text-sm">{d.shopName}</div>
                      <div className="text-[11px] text-slate-500">প্রোপাইটর: {d.proprietor}</div>
                    </td>

                    <td className="py-3 px-3 text-slate-600">
                      <div>{d.address}</div>
                      <div className="text-[11px] font-mono text-emerald-700">{d.phone}</div>
                    </td>

                    <td className="py-3 px-3 text-slate-600 font-medium">
                      {assignedOfficer?.name || '-'}
                    </td>

                    <td className="py-3 px-3 text-right font-mono font-bold text-slate-700">
                      ৳{formatBDNumber(d.totalPurchases)}
                    </td>

                    <td className="py-3 px-3 text-right font-mono font-bold text-rose-700">
                      ৳{formatBDNumber(d.totalReturnCredits)}
                    </td>

                    <td className="py-3 px-3 text-right font-mono font-bold text-slate-800">
                      ৳{formatBDNumber(Number(d.totalPurchases) - Number(d.totalReturnCredits))}
                    </td>

                    <td className="py-3 px-3 text-right font-mono font-bold text-emerald-700">
                      ৳{formatBDNumber(d.totalPaid)}
                    </td>

                    <td className="py-3 px-3 text-right font-mono">
                      <span
                        className={`inline-block px-2.5 py-1 rounded-md font-extrabold text-sm ${
                          hasDue
                            ? 'bg-rose-100 text-rose-800'
                            : hasAdvance
                              ? 'bg-sky-100 text-sky-800'
                              : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {formatBalanceAmount(d.currentDue)}
                      </span>
                      <span className="mt-1 block text-[10px] text-slate-500">{getBalanceLabel(d.currentDue)}</span>
                    </td>

                    <td className="no-print w-[160px] min-w-[160px] py-3 px-3 text-center whitespace-nowrap">
                      <div className="flex flex-nowrap items-center justify-center gap-2 whitespace-nowrap">
                        {canEditPayments && (
                          <button
                            onClick={() => handleOpenPayment(d.id)}
                            title="টাকা জমা নিন"
                            className="inline-flex shrink-0 items-center justify-center whitespace-nowrap bg-emerald-50 hover:bg-emerald-100 text-emerald-800 px-2 py-1 rounded text-xs font-bold border border-emerald-200 transition"
                          >
                            পেমেন্ট
                          </button>
                        )}

                        <button
                          onClick={(event) => {
                            ledgerTriggerRef.current = event.currentTarget;
                            setSelectedDealerForLedgerId(d.id);
                          }}
                          title="বিস্তারিত খতিয়ান দেখুন"
                          className="inline-flex shrink-0 items-center justify-center whitespace-nowrap bg-slate-100 hover:bg-slate-200 text-slate-700 px-2 py-1 rounded text-xs font-semibold transition"
                        >
                          খতিয়ান
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL 1: Payment Collection */}
      {showPaymentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto">
            <div className="mb-3 flex justify-end">
              <button
                type="button"
                onClick={() => setShowPaymentModal(false)}
                className="rounded bg-white px-3 py-2 text-sm font-bold text-slate-700 shadow"
              >
                বন্ধ করুন
              </button>
            </div>
            <DealerTransactionPosting
              key={paymentDealerId}
              dealers={dealers}
              officers={availableOfficers}
              invoices={invoices}
              sessionOptions={sessionOptions}
              initialDealerId={paymentDealerId}
              initialOfficerId={findDealerOfficer(
                dealers.find((dealer) => dealer.id === paymentDealerId),
                availableOfficers
              )?.id || ''}
              onSubmit={handleUnifiedPaymentSubmit}
              submitLabel="টাকা জমা কনফার্ম করুন"
            />
          </div>
        </div>
      )}

      {canSetPreviousDue && showPreviousDueModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handlePreviousDueSubmit} className="w-full max-w-lg space-y-4 rounded-xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-800">ডিলারের পূর্বের বকেয়া ইনপুট</h3>
              <button type="button" aria-label="বন্ধ করুন" onClick={() => setShowPreviousDueModal(false)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">✕</button>
            </div>
            {previousDueError && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm font-semibold text-rose-700">{previousDueError}</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-600">ডিলার সিলেক্ট *
                <select required value={previousDueForm.dealerId} onChange={(e) => setPreviousDueForm({ ...previousDueForm, dealerId: e.target.value })} className="mt-1 w-full rounded border border-slate-300 p-2">
                  <option value="">ডিলার নির্বাচন করুন</option>
                  {dealers.map((dealer) => <option key={dealer.id} value={dealer.id}>{dealer.shopName}</option>)}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-600">অফিসার সিলেক্ট *
                <select required value={previousDueForm.officerId} onChange={(e) => setPreviousDueForm({ ...previousDueForm, officerId: e.target.value })} className="mt-1 w-full rounded border border-slate-300 p-2">
                  <option value="">অফিসার নির্বাচন করুন</option>
                  {availableOfficers.map((officer) => <option key={officer.id} value={officer.id}>{officer.name}</option>)}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-600">সেশন *
                <select required value={previousDueForm.sessionCode || getSessionCodeForLabel(previousDueForm.session, sessionOptions)} onChange={(e) => setPreviousDueForm({
                  ...previousDueForm,
                  session: getSessionLabelForCode(e.target.value, sessionOptions),
                  sessionCode: e.target.value
                })} className="mt-1 w-full rounded border border-slate-300 p-2">
                  {sessionOptions.map((option) => <option key={option.sessionCode} value={option.sessionCode}>{option.label}</option>)}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-600">তারিখ *
                <input required type="date" value={previousDueForm.date} onChange={(e) => setPreviousDueForm({
                  ...previousDueForm,
                  date: e.target.value,
                  session: getInvoiceSessionForDate(e.target.value),
                  sessionCode: getSessionCode(getInvoiceSessionForDate(e.target.value))
                })} className="mt-1 w-full rounded border border-slate-300 p-2" />
              </label>
              <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Previous Due Amount *
                <input required type="number" min="0" step="1" value={previousDueForm.amount} onChange={(e) => setPreviousDueForm({ ...previousDueForm, amount: e.target.value })} className="mt-1 w-full rounded border border-slate-300 p-2 font-bold text-rose-700" />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
              <button type="button" onClick={() => setShowPreviousDueModal(false)} className="rounded border border-slate-300 px-4 py-2 text-xs font-bold">বাতিল</button>
              <button type="submit" disabled={previousDueSaving} className="rounded bg-emerald-700 px-4 py-2 text-xs font-bold text-white disabled:cursor-wait disabled:opacity-60">
                {previousDueSaving ? 'সংরক্ষণ হচ্ছে…' : 'সংরক্ষণ করুন'}
              </button>
            </div>
          </form>
        </div>
      )}

      {previousDueConfirmation && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="previous-due-confirmation-title" className="w-full max-w-md space-y-4 rounded-xl bg-white p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <CheckCircle className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" />
              <div>
                <h3 id="previous-due-confirmation-title" className="text-lg font-black text-slate-900">পূর্বের বকেয়া সংরক্ষিত হয়েছে</h3>
                <p className="mt-2 text-sm text-slate-700">{previousDueConfirmation.dealerName}</p>
                <p className="mt-1 text-sm font-bold text-slate-900">৳{formatBDNumber(previousDueConfirmation.amount)}</p>
                <p className="mt-1 text-xs text-slate-600">তারিখ: {previousDueConfirmation.date} • {previousDueConfirmation.session}</p>
                <p className="mt-2 text-xs text-slate-500">তারিখসহ পোস্টিংটি সংরক্ষিত হয়েছে।</p>
              </div>
            </div>
            <div className="flex justify-end border-t border-slate-200 pt-3">
              <button type="button" autoFocus onClick={() => setPreviousDueConfirmation(null)} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-800">
                বন্ধ করুন
              </button>
            </div>
          </section>
        </div>
      )}

      {/* MODAL 2: Add New Dealer */}
      {showAddDealerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex justify-between items-center border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
                <PlusCircle className="w-5 h-5 text-emerald-700" />
                নতুন ডিলার বা কাস্টমার নিবন্ধন
              </h3>
              <button onClick={() => setShowAddDealerModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleNewDealerSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">ডিলার কোড *</label>
                  <input
                    type="text"
                    placeholder="DL-09"
                    value={getNextDealerCode(dealers)}
                    readOnly
                    className="w-full bg-slate-100 border border-slate-300 rounded p-2 text-xs font-mono font-bold text-emerald-800"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-600 mb-1">দোকান / প্রতিষ্ঠানের নাম *</label>
                  <input
                    type="text"
                    placeholder="যেমন: সততা এগ্রো ভান্ডার"
                    value={newDealerForm.shopName}
                    onChange={(e) => setNewDealerForm({ ...newDealerForm, shopName: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded p-2 text-xs font-bold"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">প্রোপাইটর / মালিকের নাম</label>
                  <input
                    type="text"
                    placeholder="মালিকের নাম"
                    value={newDealerForm.proprietor}
                    onChange={(e) => setNewDealerForm({ ...newDealerForm, proprietor: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded p-2 text-xs"
                    required
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 mb-1">মোবাইল নম্বর *</label>
                  <input
                    type="text"
                    placeholder="017xxxxxxxx"
                    value={newDealerForm.phone}
                    onChange={(e) => setNewDealerForm({ ...newDealerForm, phone: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded p-2 text-xs"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">ঠিকানা / বাজার এলাকা</label>
                  <input
                    type="text"
                    placeholder="বাজার, উপজেলা, বগুড়া"
                    value={newDealerForm.address}
                    onChange={(e) => setNewDealerForm({ ...newDealerForm, address: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded p-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 mb-1">দায়িত্বপ্রাপ্ত অফিসার</label>
                  <select
                    value={newDealerForm.officerCode}
                    onChange={(e) => setNewDealerForm({ ...newDealerForm, officerCode: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded p-2 text-xs"
                  >
                    {officers.map((o) => (
                      <option key={o.id} value={normalizeOfficerCode(o.code, o.designation)}>
                        {formatOfficerCode(o.code, o.designation)} • {o.name} • {o.designation}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">ক্রেডিট লিমিট (৳)</label>
                  <input
                    type="number"
                    value={newDealerForm.creditLimit}
                    onChange={(e) => setNewDealerForm({ ...newDealerForm, creditLimit: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded p-2 text-xs font-mono"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Last Session Due / পূর্বের বকেয়া (৳)</label>
                  <input
                    type="number"
                    value={newDealerForm.lastSessionDue}
                    onChange={(e) => setNewDealerForm({ ...newDealerForm, lastSessionDue: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded p-2 text-xs font-mono font-bold text-rose-700"
                  />
                </div>
              </div>

              <CustomFieldInputs
                fields={companySettings.customFields}
                module="dealer"
                values={newDealerForm.customValues}
                onChange={(fieldId, value) => setNewDealerForm((previous) => ({
                  ...previous,
                  customValues: { ...(previous.customValues || {}), [fieldId]: value }
                }))}
              />

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowAddDealerModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded text-slate-600 text-xs font-semibold hover:bg-slate-50"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={companySettingsLoading || Boolean(companySettingsError)}
                  className="bg-emerald-700 hover:bg-emerald-800 text-white px-5 py-2 rounded text-xs font-bold shadow"
                >
                  ডিলার সংরক্ষণ করুন
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: Detailed Ledger Statement (Printable) */}
      {selectedDealerForLedger && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
          <div role="dialog" aria-modal="true" aria-labelledby="dealer-ledger-dialog-title" className="dealer-ledger-print bg-white rounded-xl shadow-2xl max-w-3xl w-full p-6 space-y-4 my-8">
            {printableTransaction && printingPayment && isPrintRecord(selectedDealerForLedger) && (
              createPortal(<section className="dealer-posting-print-sheet space-y-4 text-slate-900">
                <header className="border-b-2 border-emerald-800 pb-3 text-center">
                  <h1 className="text-xl font-black text-emerald-900">{company.name}</h1>
                  {company.secondaryName && <h2 className="text-sm font-bold">{company.secondaryName}</h2>}
                  <p className="mt-1 text-xs">{company.address} • {company.hotline}</p>
                  <h2 className="mt-1 text-base font-bold">ডিলার লেনদেন / আয়-ব্যয় পোস্টিং</h2>
                  <p className="mt-1 text-xs">স্বতন্ত্র লেনদেনের রসিদ</p>
                </header>
                <section className="grid grid-cols-2 gap-3 rounded border border-slate-300 p-3 text-sm">
                  <div className="space-y-1">
                    <p><strong>প্রতিষ্ঠান:</strong> {printableText(selectedDealerForLedger.shopName)}</p>
                    <p><strong>প্রোপাইটর:</strong> {printableText(selectedDealerForLedger.proprietor)}</p>
                    <p><strong>ডিলার কোড:</strong> {printableText(formatDealerCode(selectedDealerForLedger.code))}</p>
                    <p><strong>ঠিকানা:</strong> {printableText(selectedDealerForLedger.address)}</p>
                    <p><strong>ফোন:</strong> {printableText(selectedDealerForLedger.phone)}</p>
                  </div>
                  <div className="space-y-1 text-right">
                    <p><strong>তারিখ:</strong> {printableDate(printableTransaction.date)}</p>
                    <p><strong>সেশন:</strong> {printableText(printingPayment.session)}</p>
                    <p><strong>অফিসার:</strong> {printableText(printingOfficerName)}</p>
                    <p><strong>পেমেন্ট পদ্ধতি:</strong> {getBanglaPaymentMethodLabel(printingPayment.paymentMethod)}</p>
                    <p><strong>স্ট্যাটাস:</strong> {getPrintablePaymentStatus(printingPayment)}</p>
                  </div>
                </section>
                <section className="space-y-2">
                  <p><strong>রেফারেন্স:</strong> {printableText(printableTransaction.reference)}</p>
                  <p><strong>রিসিভার:</strong> {printableText(printingPayment.receivedBy)}</p>
                  <div className="overflow-hidden rounded border border-slate-300">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-100">
                        <tr>
                          <th className="border-b border-slate-300 p-2 text-left">খাত / বিবরণ</th>
                          <th className="border-b border-slate-300 p-2 text-right">পরিমাণ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {getPrintablePaymentBreakdown(printingPayment, printableTransaction).map((entry) => (
                          <tr key={entry.label}>
                            <td className="border-b border-slate-200 p-2">{entry.label}</td>
                            <td className="border-b border-slate-200 p-2 text-right font-bold">
                              ৳{toBnCurrency(Number.isFinite(Number(entry.amount)) ? Number(entry.amount) : 0)}
                            </td>
                          </tr>
                        ))}
                        <tr>
                          <td className="p-2 font-black">সর্বমোট</td>
                          <td className="p-2 text-right font-black">
                            ৳{toBnCurrency(Number.isFinite(Number(printableTransaction.credit))
                              ? Number(printableTransaction.credit)
                              : getPaymentAmount(printingPayment))}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  {typeof printingPayment.note === 'string' && printingPayment.note && (
                    <p><strong>নোট:</strong> {printableText(printingPayment.note)}</p>
                  )}
                </section>
                <footer className="border-t border-slate-300 pt-3 text-xs text-slate-600">
                  <p>লেনদেন নং: {printableText(
                    printingPayment.id || printingPayment.paymentId || printableTransaction.id
                  )}</p>
                </footer>
              </section>, document.body)
            )}
            <div className="sticky top-0 z-10 flex flex-wrap justify-between items-center gap-3 border-b border-slate-200 bg-white pb-3 no-print">
              <h3 id="dealer-ledger-dialog-title" className="text-base font-bold text-slate-800 flex items-center gap-2">
                <FileText className="w-5 h-5 text-emerald-700" />
                ডিলার খতিয়ান ও লেনদেন বিবরণী
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => printLedgerScope('print-dealer-ledger-only')}
                  className="flex items-center gap-1.5 bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold shadow hover:bg-emerald-800"
                >
                  <Printer className="w-3.5 h-3.5" />
                  প্রিন্ট খতিয়ান
                </button>
                <button
                  type="button"
                  onClick={closeDealerLedger}
                  aria-label="ডিলার খতিয়ান বন্ধ করুন"
                  className="inline-flex items-center gap-1 rounded-lg border-2 border-rose-300 bg-rose-50 px-4 py-2 text-sm font-bold text-rose-800 hover:bg-rose-100 focus:outline-none focus:ring-2 focus:ring-rose-500"
                >
                  <X className="h-4 w-4" /> বন্ধ করুন / ফিরে যান
                </button>
              </div>
            </div>

            {/* Printable Ledger Header */}
            <div className="text-center border-b border-emerald-800 pb-3">
              <CompanyLetterhead className="dealer-ledger-letterhead" />
              <div className="mt-2 inline-block bg-slate-100 text-slate-800 border border-slate-300 px-3 py-0.5 rounded text-xs font-bold">
                ডিলার লেজার ও বাকি হিসাব বিবরণী
              </div>
            </div>

            {/* Dealer Info Bar */}
            <div className="dealer-ledger-info-box grid grid-cols-2 gap-4 text-xs bg-slate-50 p-3 rounded-lg border border-slate-200">
              <div>
                <p><span className="font-bold">প্রতিষ্ঠান:</span> {printableText(selectedDealerForLedger.shopName)}</p>
                <p><span className="font-bold">প্রোপাইটর:</span> {printableText(selectedDealerForLedger.proprietor)}</p>
                <p><span className="font-bold">ঠিকানা:</span> {printableText(selectedDealerForLedger.address)}</p>
                <p><span className="font-bold">ফোন:</span> {printableText(selectedDealerForLedger.phone)}</p>
              </div>
              <div className="text-right">
                <p><span className="font-bold">ডিলার কোড:</span> {formatDealerCode(selectedDealerForLedger.code)}</p>
                <p><span className="font-bold">Last Session Due:</span> ৳{formatBDNumber(selectedDealerForLedger.lastSessionDue)}</p>
                {selectedDealerForLedger.previousDueDate && <p><span className="font-bold">পূর্বের বকেয়ার তারিখ:</span> {printableDate(selectedDealerForLedger.previousDueDate)}</p>}
                <p><span className="font-bold text-emerald-700">মোট পরিশোধ:</span> ৳{formatBDNumber(selectedDealerForLedger.totalPaid)}</p>
                <p><span className="font-bold text-sky-700">মোট রিটার্ন ক্রেডিট:</span> − ৳{formatBDNumber(selectedDealerForLedger.totalReturnCredits)}</p>
                <p className={`mt-1 text-sm font-extrabold ${selectedDealerForLedger.currentDue < 0 ? 'text-sky-700' : 'text-rose-700'}`}>
                  {getBalanceLabel(selectedDealerForLedger.currentDue)}: {formatBalanceAmount(selectedDealerForLedger.currentDue)}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-bold text-slate-700">পূর্বের বকেয়া পোস্টিং হিস্ট্রি</h4>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border border-slate-200">
                  <thead className="bg-slate-100 font-bold text-slate-700">
                    <tr><th className="p-2">তারিখ</th><th className="p-2">সেশন</th><th className="p-2">অফিসার</th><th className="p-2 text-right">বকেয়া</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {previousDueHistory.map((entry, index) => (
                      <tr key={`${printableText(entry.date)}-${printableText(entry.postedAt)}-${index}`}>
                        <td className="p-2 font-mono">{printableDate(entry.date)}</td>
                        <td className="p-2">{printableText(entry.session)}</td>
                        <td className="p-2">{printableText(availableOfficers.find((officer) => officer.id === entry.officerId)?.name || entry.officerId)}</td>
                        <td className="p-2 text-right font-mono font-bold">৳{formatBDNumber(entry.amount)}</td>
                      </tr>
                    ))}
                    {previousDueHistory.length === 0 && <tr><td colSpan={4} className="p-3 text-center text-slate-400">কোনো পোস্টিং হিস্ট্রি নেই</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Unified transaction ledger */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                লেনদেন বিবরণী (Ledger Transactions)
              </h4>
              <table className="dealer-ledger-table w-full text-left text-xs border border-slate-200">
                <thead className="bg-slate-100 font-bold text-slate-700">
                  <tr>
                    <th className="p-2">তারিখ</th>
                    <th className="p-2">ইনভয়েস / রেফারেন্স</th>
                    <th className="p-2">লেনদেনের বিবরণ</th>
                    <th className="p-2 text-right">ডেবিট</th>
                    <th className="p-2 text-right">ক্রেডিট</th>
                    <th className="p-2 text-right">নিট ব্যালেন্স</th>
                    <th className="no-print p-2">অ্যাকশন</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {ledgerTransactions.map((transaction) => {
                    return (
                      <tr key={transaction.id}>
                        <td className="p-2 font-mono">{transaction.date || '—'}</td>
                        <td className="p-2 font-mono font-bold text-emerald-800">
                          {transaction.reference}
                        </td>
                        <td className="p-2 text-slate-600">
                          {getTransactionDetails(transaction)}
                        </td>
                        <td className="p-2 text-right font-mono">
                          {transaction.debit > 0 ? formatBalanceAmount(transaction.debit) : '—'}
                        </td>
                        <td className="p-2 text-right font-mono font-semibold text-sky-700">
                          {transaction.credit > 0 ? formatBalanceAmount(-transaction.credit) : '—'}
                        </td>
                        <td className={`p-2 text-right font-mono font-bold ${transaction.balance < 0 ? 'text-sky-700' : 'text-rose-700'}`}>
                          {formatBalanceAmount(transaction.balance)}
                        </td>
                        <td className="no-print p-2">
                          {transaction.sourceType === 'payment' && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  if (
                                    isPrintRecord(transaction)
                                    && transaction.sourceType === 'payment'
                                    && isPrintRecord(transaction.source)
                                  ) {
                                    setPrintingTransaction(transaction);
                                  }
                                }}
                                title="এই লেনদেনটি প্রিন্ট করুন"
                                aria-label="এই লেনদেনটি প্রিন্ট করুন"
                                className="inline-flex items-center gap-1 rounded border border-sky-200 bg-sky-50 px-2 py-1 font-semibold text-sky-800"
                              >
                                <Printer className="h-3 w-3" /> প্রিন্ট
                              </button>
                              {canEditPayments && isPrintRecord(transaction.source) && (
                              <button
                                type="button"
                                onClick={() => openPaymentEdit(transaction.source)}
                                title={transaction.source?.sourceInvoiceId
                                  ? 'ইনভয়েস-সংযুক্ত পেমেন্ট সংশোধন'
                                  : 'পেমেন্ট সংশোধন'}
                                className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-1 font-semibold text-amber-800"
                              >
                                <Pencil className="h-3 w-3" /> সংশোধন
                              </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {ledgerTransactions.length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-3 text-center text-slate-400 italic">কোনো লেনদেনের রেকর্ড নেই</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Signatures for Print */}
            <div className="grid grid-cols-2 gap-8 pt-10 text-center text-xs">
              <div>
                <div className="border-t border-slate-400 pt-1">ডিলার স্বাক্ষর</div>
              </div>
              <div>
                <div className="border-t border-slate-400 pt-1">হিসাবরক্ষক / ম্যানেজার, নিশিন্দারা বগুড়া</div>
              </div>
              <div className="no-print flex justify-end border-t border-slate-200 pt-3">
                <button type="button" onClick={closeDealerLedger} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100">
                  বন্ধ করুন / ফিরে যান
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
