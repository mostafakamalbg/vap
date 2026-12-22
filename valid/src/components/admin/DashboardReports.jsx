import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  ClipboardList,
  ArrowDownToLine,
  ArrowUpFromLine,
  Package,
  Percent,
  Printer,
  RefreshCw,
  ShieldCheck,
  Target,
  TrendingUp,
  Wallet
} from 'lucide-react';
import {
  getInvoiceSessionForDate,
  getSessionCode,
  getSessionCodeForLabel,
  getSessionLabelForCode,
  getSessionOrder,
  isCurrentSession,
  mergeSessionOptions,
} from '../../../shared/sessions';
import { useSessionCatalog } from '../../context/SessionCatalogContext';
import { useAgro } from '../../context/AgroContext';
import { getCompanyBranding } from '../../../shared/companyBranding';
import { readJsonResponse } from '../../utils/api';
import CompanyLetterhead from './CompanyLetterhead';
import StockInApprovalDetails from './StockInApprovalDetails';
import { formatBDNumber } from '../../utils/bengali';
import SoldProductCartonSummary from '../SoldProductCartonSummary';
import { getChallanCounts, isValidSalesChallan } from '../../../shared/salesChallans';
import {
  isAdminRole,
  LOGISTIC_OFFICER_ROLE,
  RSM_ROLE,
  ASM_ROLE,
  isSuperAdminRole,
  normalizeRole
} from '../../../shared/roles';
import { parseSessionDateRange, sessionsMatch } from '../../../shared/reportDateFilters';
import { officerRecordsMatch } from '../../../shared/officerIdentity';
import { normalizeDealerOfficerCode, normalizeOfficerCode } from '../../../shared/codes';
import {
  getLogisticsReportSummary,
  matchesLogisticsOfficerRecord
} from '../../../shared/logisticsKpis';

const currentMonth = new Date().toISOString().slice(0, 7);
const currentYear = String(new Date().getFullYear());
const amount = (value) => `৳${formatBDNumber(value)}`;
const number = (value) => formatBDNumber(value);
const numeric = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;
function compareOfficerPerformance(left, right) {
  const netSalesDifference = numeric(right?.totalNetSales) - numeric(left?.totalNetSales);
  if (netSalesDifference) return netSalesDifference;

  const receivedDifference = numeric(right?.totalReceivedAmount) - numeric(left?.totalReceivedAmount);
  if (receivedDifference) return receivedDifference;

  const leftCode = String(left?.officerCode || left?.code || '');
  const rightCode = String(right?.officerCode || right?.code || '');
  const codeDifference = leftCode.localeCompare(rightCode);
  if (codeDifference) return codeDifference;

  const nameDifference = String(left?.officerName || '').localeCompare(String(right?.officerName || ''));
  if (nameDifference) return nameDifference;

  return String(left?.officerId || left?.id || '').localeCompare(
    String(right?.officerId || right?.id || '')
  );
}

function getOfficerDepotIds(officer) {
  const values = [
    officer?.depotId,
    officer?.assignedDepotId,
    officer?.primaryDepotId,
    officer?.logisticDepotId,
    ...(Array.isArray(officer?.depotIds) ? officer.depotIds : [])
  ];
  if (officer?.depot && typeof officer.depot === 'object') {
    values.push(officer.depot.id, officer.depot.depotId);
  } else if (typeof officer?.depot === 'string') {
    values.push(officer.depot);
  }
  return new Set(values
    .flatMap((value) => typeof value === 'string' ? value.split(',') : [value])
    .map((value) => String(value || '').trim().toLowerCase())
    .filter(Boolean));
}
const partyTotalFields = [
  'previousDue',
  'sales',
  'returns',
  'netSales',
  'salary',
  'officePayment',
  'fare',
  'lc',
  'invoicePaid',
  'totalCollection',
  'actualReceived',
  'previousPlusNetSales',
  'dues',
  'ledgerDues'
];
const TARGET_SESSION_REPORTS = [
  {
    key: 'julyDecember2026',
    period: 'session',
    value: 'জুলাই - ডিসেম্বর 2026',
    targetField: 'sessionTarget',
    label: 'জুলাই-ডিসেম্বর ২০২৬ টার্গেট ও অর্জন'
  },
  {
    key: 'januaryJune2027',
    period: 'session',
    value: 'জানুয়ারি - জুন 2027',
    targetField: 'sessionTarget',
    label: 'জানুয়ারি-জুন ২০২৭ টার্গেট ও অর্জন'
  }
];
const percentage = (numerator, denominator) => (
  Number.isFinite(numerator)
  && Number.isFinite(denominator)
  && denominator !== 0
  ? Math.round(numerator / denominator * 100)
  : 0
);

async function requestReport(query) {
  return readJsonResponse(await fetch(`/api/dashboard-reports?${query}`, { cache: 'no-store' }));
}

function matchesDashboardPeriod(invoice, {
  period,
  value,
  startSession,
  endSession,
  startDate,
  endDate
}) {
  if (period === 'all') return true;
  const date = String(invoice?.date || '');
  if (period === 'month') return date.startsWith(value);
  if (period === 'year') return date.startsWith(value);
  if (period === 'date-range') return date >= startDate && date <= endDate;
  if (period === 'session') {
    const session = invoice?.session || getInvoiceSessionForDate(date);
    const range = parseSessionDateRange(value);
    return session
      ? sessionsMatch(session, value)
      : Boolean(range && date >= range.start && date < range.end);
  }
  if (period === 'session-range') {
    const start = parseSessionDateRange(startSession)?.start;
    const end = parseSessionDateRange(endSession)?.end;
    return Boolean(start && end && date >= start && date < end);
  }
  return false;
}

function matchesReportOfficer(invoice, officer) {
  return officerRecordsMatch({
    officerId: invoice?.assignedOfficerId
      || invoice?.officerId
      || invoice?.salesOfficerId
      || invoice?.officerUserId
      || invoice?.userId,
    officerCode: invoice?.assignedOfficerCode
      || invoice?.officerCode
      || invoice?.soCode
      || invoice?.asmCode
      || invoice?.rsmCode,
    officerName: invoice?.assignedOfficerName || invoice?.officerName
  }, officer);
}

function TableFrame({ children, className = '' }) {
  return (
    <div className={`max-h-[34rem] overflow-auto rounded-xl border border-slate-200 ${className}`}>
      {children}
    </div>
  );
}

function DashboardPrintHeader({ title, periodLabel }) {
  return (
    <div className="report-invoice-header">
      <CompanyLetterhead />
      <h2 className="mt-2 border-y-2 border-slate-900 py-2 text-center text-lg font-black">{title}</h2>
      <p className="py-2 text-center text-sm font-bold">{periodLabel}</p>
    </div>
  );
}

function printReportSection(section) {
  const source = document.querySelector(`[data-report-print="${section}"]`);
  if (!source) return;
  const printable = source.cloneNode(true);
  printable.classList.add('report-print', 'report-section-print');
  printable.querySelectorAll('.no-print').forEach((element) => element.remove());
  document.body.appendChild(printable);
  document.body.classList.add('report-section-printing');
  const cleanup = () => {
    printable.remove();
    document.body.classList.remove('report-section-printing');
  };
  window.addEventListener('afterprint', cleanup, { once: true });
  window.print();
  window.setTimeout(cleanup, 1000);
}

export default function DashboardReports({ onNavigate }) {
  const {
    currentUser,
    selectedDepotId,
    depotInvoices: dashboardInvoices = [],
    depotStockInLogs: dashboardStockInLogs = [],
    products = [],
    dealers = []
  } = useAgro();
  const { sessions: catalogSessions } = useSessionCatalog();
  const company = getCompanyBranding(currentUser);
  const sessionOptions = useMemo(() => mergeSessionOptions(catalogSessions)
    .filter((option) => isCurrentSession(option.sessionCode))
    .sort((left, right) => getSessionOrder(left.sessionCode) - getSessionOrder(right.sessionCode)),
  [catalogSessions]);
  const [period, setPeriod] = useState('all');
  const [value, setValue] = useState('ALL');
  const [startSession, setStartSession] = useState(() => getSessionCode(getInvoiceSessionForDate(new Date().toISOString().slice(0, 10))));
  const [endSession, setEndSession] = useState(() => getSessionCode(getInvoiceSessionForDate(new Date().toISOString().slice(0, 10))));
  const [startDate, setStartDate] = useState(`${currentYear}-01-01`);
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [selectedOfficer, setSelectedOfficer] = useState('');
  const [selectedDealer, setSelectedDealer] = useState('');
  const [selectedAsm, setSelectedAsm] = useState('');
  const [report, setReport] = useState({ officers: [], asms: [] });
  const [targetReportsState, setTargetReportsState] = useState({ scope: '', reports: {} });
  const [targetReportError, setTargetReportError] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshIndex, setRefreshIndex] = useState(0);
  const [approvalRequests, setApprovalRequests] = useState([]);
  const [approvalError, setApprovalError] = useState('');
  const [approvalQueueLoaded, setApprovalQueueLoaded] = useState(false);
  const isSuperAdmin = isSuperAdminRole(currentUser?.role) || Boolean(currentUser?.isSuperAdmin);

  const query = useMemo(() => {
    const requestValue = period === 'session'
      ? getSessionCodeForLabel(value, sessionOptions) || value
      : value;
    const params = new URLSearchParams({ period, value: requestValue, depotId: selectedDepotId });
    if (period === 'session') params.set('sessionCode', requestValue);
    if (selectedAsm) params.set('asm', selectedAsm);
    if (period === 'session-range') {
      params.set('startSessionCode', startSession);
      params.set('endSessionCode', endSession);
    }
    if (period === 'date-range') {
      params.set('startDate', startDate);
      params.set('endDate', endDate);
    }
    if (selectedOfficer) params.set('officer', selectedOfficer);
    return params.toString();
  }, [endDate, endSession, period, selectedAsm, selectedDepotId, selectedOfficer, sessionOptions, startDate, startSession, value]);
  const targetScope = `${selectedAsm}|${selectedOfficer}`;

  useEffect(() => {
    let cancelled = false;
    const loadTargetReports = async () => {
      setTargetReportError('');
      try {
        const results = await Promise.all(TARGET_SESSION_REPORTS.map(async (targetReport) => {
          const params = new URLSearchParams({
            period: targetReport.period,
            value: targetReport.value,
            depotId: selectedDepotId
          });
          if (targetReport.period === 'session') {
            params.set('sessionCode', getSessionCode(targetReport.value));
          }
          if (selectedAsm) params.set('asm', selectedAsm);
          if (selectedOfficer) params.set('officer', selectedOfficer);
          const result = await requestReport(params.toString());
          if (!Array.isArray(result?.officers) || result.warnings?.length) {
            throw new Error('টার্গেট সারাংশের লাইভ তথ্য সম্পূর্ণ পাওয়া যায়নি।');
          }
          return [targetReport.key, {
            target: result.officers.reduce(
              (sum, officer) => sum + numeric(officer[targetReport.targetField]),
              0
            ),
            achievement: result.officers.reduce(
              (sum, officer) => sum + numeric(officer.totalNetSales),
              0
            )
          }];
        }));
        if (!cancelled) {
          setTargetReportsState({ scope: targetScope, reports: Object.fromEntries(results) });
          setTargetReportError('');
        }
      } catch (requestError) {
        if (!cancelled) setTargetReportError(requestError.message);
      }
    };
    loadTargetReports();
    const intervalId = window.setInterval(loadTargetReports, 30000);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [query, refreshIndex, selectedAsm, selectedDepotId, selectedOfficer, targetScope]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const result = await requestReport(query);
        if (cancelled) return;
        if (!result || !Array.isArray(result.officers)) {
          throw new Error('লাইভ রিপোর্টের তথ্য সঠিকভাবে পাওয়া যায়নি।');
        }
        setReport({
          ...result,
          asms: Array.isArray(result.asms) ? result.asms : [],
          officers: result.officers.filter((officer) => officer && typeof officer === 'object')
        });
        setError(Array.isArray(result.warnings) && result.warnings.length
          ? `কিছু রিপোর্ট উৎস থেকে তথ্য পাওয়া যায়নি: ${result.warnings.join(', ')}`
          : '');
      } catch (requestError) {
        if (!cancelled) setError(requestError.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    setLoading(true);
    load();
    const intervalId = window.setInterval(load, 30000);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [query, refreshIndex]);

  useEffect(() => {
    if (!isSuperAdmin) {
      setApprovalRequests([]);
      setApprovalError('');
      setApprovalQueueLoaded(false);
      return undefined;
    }

    let cancelled = false;
    const loadApprovalQueue = async () => {
      try {
        const result = await readJsonResponse(await fetch('/api/approvals', { cache: 'no-store' }));
        if (!Array.isArray(result)) throw new Error('অনুমোদন তালিকার তথ্য সঠিক নয়।');
        if (!cancelled) {
          setApprovalRequests(result.filter((request) => (
            ['stock_in_update', 'stock_in_delete'].includes(request.requestType)
          )));
          setApprovalQueueLoaded(true);
          setApprovalError('');
        }
      } catch (requestError) {
        if (!cancelled) setApprovalError(requestError.message);
      }
    };
    loadApprovalQueue();
    const intervalId = window.setInterval(loadApprovalQueue, 30000);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [isSuperAdmin, refreshIndex]);

  const officers = Array.isArray(report?.officers) ? report.officers : [];
  const rankedOfficers = [...officers].sort(compareOfficerPerformance);
  const asms = Array.isArray(report?.asms) ? report.asms : [];
  const targetReports = targetReportsState.scope === targetScope
    ? targetReportsState.reports
    : {};
  const canSelectOfficer = isAdminRole(currentUser?.role)
    || [RSM_ROLE, ASM_ROLE].includes(currentUser?.role);
  const selected = canSelectOfficer
    ? officers.find((officer) => (
      officer.officerId === selectedOfficer || officer.officerCode === selectedOfficer
    ))
    : officers[0];
  const selectedRows = canSelectOfficer
    ? selectedOfficer
      ? selected ? [selected] : []
      : officers
    : selected ? [selected] : [];
  const selectedOfficerScope = canSelectOfficer
    ? selectedOfficer ? selected : null
    : selected;
  const isSelectedLogisticOfficer = normalizeRole(
    selectedOfficerScope?.role || selectedOfficerScope?.designation
  ) === LOGISTIC_OFFICER_ROLE;
  const logisticDepotIds = isSelectedLogisticOfficer
    ? getOfficerDepotIds(selectedOfficerScope)
    : new Set();
  const selectedDepotIsAssigned = logisticDepotIds.has(String(selectedDepotId || '').toLowerCase());
  const selectedDepotHasLogisticReceiver = isSelectedLogisticOfficer
    && (Array.isArray(dashboardStockInLogs) ? dashboardStockInLogs : [])
      .some((entry) => matchesLogisticsOfficerRecord(entry, selectedOfficerScope));
  const selectedDepotIsLogisticsDepot = selectedDepotIsAssigned || selectedDepotHasLogisticReceiver;
  const logisticPeriodInvoices = isSelectedLogisticOfficer
    ? (Array.isArray(dashboardInvoices) ? dashboardInvoices : [])
      .filter((invoice) => matchesDashboardPeriod(invoice, {
        period,
        value,
        startSession,
        endSession,
        startDate,
        endDate
      }))
      .filter((invoice) => (
        selectedDepotIsLogisticsDepot
        || matchesLogisticsOfficerRecord(invoice, selectedOfficerScope)
      ))
    : [];
  const logisticPeriodStockInLogs = isSelectedLogisticOfficer
    ? (Array.isArray(dashboardStockInLogs) ? dashboardStockInLogs : [])
      .filter((entry) => matchesDashboardPeriod(entry, {
        period,
        value,
        startSession,
        endSession,
        startDate,
        endDate
      }))
      .filter((entry) => (
        selectedDepotIsLogisticsDepot
        || matchesLogisticsOfficerRecord(entry, selectedOfficerScope)
      ))
    : [];
  const officerAssignmentRecords = officers.map((officer) => ({
    id: officer.officerId || officer.id,
    officerId: officer.officerId || officer.id,
    code: officer.officerCode || officer.code,
    designation: officer.designation || officer.role
  }));
  const assignedDealerRecords = selectedOfficerScope
    ? dealers.filter((dealer) => {
      const selectedOfficerIds = [
        selectedOfficerScope.officerId,
        selectedOfficerScope.id
      ].filter(Boolean).map(String);
      const assignedOfficerId = String(dealer?.assignedOfficerId || dealer?.officerId || '');
      if (assignedOfficerId && selectedOfficerIds.includes(assignedOfficerId)) return true;
      const assignedCode = normalizeDealerOfficerCode(dealer, officerAssignmentRecords);
      const selectedCode = normalizeOfficerCode(
        selectedOfficerScope.officerCode || selectedOfficerScope.code,
        selectedOfficerScope.designation || selectedOfficerScope.role
      );
      return Boolean(assignedCode && selectedCode && normalizeOfficerCode(assignedCode) === selectedCode);
    })
    : dealers;
  const mergedSelectedParties = [...selectedRows
    .flatMap((officer) => (Array.isArray(officer.parties) ? officer.parties : []))
    .reduce((parties, party) => {
      if (!party || typeof party !== 'object') return parties;
      const key = String(party.dealerId || party.dealerName || party.mobileNo || '');
      if (!key) return parties;
      const existing = parties.get(key) || {
        ...party,
        ...Object.fromEntries(partyTotalFields.map((field) => [field, 0]))
      };
      partyTotalFields.forEach((field) => {
        existing[field] += numeric(party[field]);
      });
      parties.set(key, existing);
      return parties;
    }, new Map())
    .values()];
  const logisticDealerRecords = logisticPeriodInvoices.map((invoice) => ({
    dealerId: invoice.dealerId || '',
    dealerName: invoice.dealerName || invoice.dealerCode || 'ডিলার'
  }));
  const dealerOptionRecords = selectedOfficerScope
    ? isSelectedLogisticOfficer ? logisticDealerRecords : assignedDealerRecords
    : canSelectOfficer
      ? dealers
      : mergedSelectedParties;
  const dealerOptions = [...dealerOptionRecords.reduce((options, party) => {
    const key = String(
      party?.dealerId
      || party?.id
      || party?.dealerName
      || party?.shopName
      || party?.name
      || party?.mobileNo
      || ''
    );
    if (key && !options.has(key)) {
      options.set(key, {
        key,
        label: party.dealerName || party.shopName || party.name || 'ডিলার'
      });
    }
    return options;
  }, new Map()).values()].sort((left, right) => left.label.localeCompare(right.label));
  const selectedParties = mergedSelectedParties
    .filter((party) => (
      !selectedDealer
      || String(party?.dealerId || party?.dealerName || party?.mobileNo || '') === selectedDealer
    ))
    .map((party, index) => ({ ...party, slNo: index + 1 }));
  const normalizeDealerFilterValue = (value) => String(value || '').trim().toLowerCase();
  const selectedDealerAliases = new Set([normalizeDealerFilterValue(selectedDealer)]);
  const selectedDealerRecord = dealers.find((dealer) => (
    [
      dealer?.id,
      dealer?.dealerId,
      dealer?.code,
      dealer?.dealerCode,
      dealer?.shopName,
      dealer?.name,
      dealer?.mobileNo
    ].some((value) => normalizeDealerFilterValue(value) === normalizeDealerFilterValue(selectedDealer))
  ));
  if (selectedDealerRecord) {
    [
      selectedDealerRecord.id,
      selectedDealerRecord.dealerId,
      selectedDealerRecord.code,
      selectedDealerRecord.dealerCode,
      selectedDealerRecord.shopName,
      selectedDealerRecord.name,
      selectedDealerRecord.mobileNo
    ].forEach((value) => {
      const normalizedValue = normalizeDealerFilterValue(value);
      if (normalizedValue) selectedDealerAliases.add(normalizedValue);
    });
  }
  const logisticDealerInvoices = logisticPeriodInvoices.filter((invoice) => (
    !selectedDealer
    || [
      invoice.dealerId,
      invoice.dealerCode,
      invoice.dealerName,
      invoice.mobileNo
    ].some((value) => selectedDealerAliases.has(normalizeDealerFilterValue(value)))
  ));
  const logisticSummary = getLogisticsReportSummary({
    products,
    stockInLogs: logisticPeriodStockInLogs,
    invoices: logisticDealerInvoices
  });
  const scopedDashboardInvoices = (Array.isArray(dashboardInvoices) ? dashboardInvoices : [])
    .filter((invoice) => (
      matchesDashboardPeriod(invoice, {
        period,
        value,
        startSession,
        endSession,
        startDate,
        endDate
      })
    ))
    .filter((invoice) => {
      if (!selectedOfficer) return true;
      if (isSelectedLogisticOfficer) return logisticPeriodInvoices.includes(invoice);
      const selectedOfficerRecord = officers.find((officer) => (
        String(officer.officerId || '') === selectedOfficer
        || String(officer.officerCode || '') === selectedOfficer
      ));
      return selectedOfficerRecord
        ? matchesReportOfficer(invoice, selectedOfficerRecord)
        : String(invoice.officerId || invoice.assignedOfficerId || '') === selectedOfficer
          || String(invoice.officerCode || invoice.assignedOfficerCode || '').toLowerCase()
            === selectedOfficer.toLowerCase();
    })
    .filter((invoice) => {
      if (!selectedAsm || selectedOfficer) return true;
      return officers.some((officer) => matchesReportOfficer(invoice, officer));
    })
    .filter((invoice) => {
      if (!selectedDealer) return true;
      return [
        invoice.dealerId,
        invoice.dealerCode,
        invoice.dealerName,
        invoice.mobileNo
      ].some((value) => selectedDealerAliases.has(normalizeDealerFilterValue(value)));
    });
  const challanCounts = getChallanCounts(scopedDashboardInvoices);
  const soldProductInvoices = scopedDashboardInvoices.filter(isValidSalesChallan);
  const selectedPartyTotals = selectedParties.reduce((sum, party) => ({
    previousDue: sum.previousDue + numeric(party.previousDue),
    sales: sum.sales + numeric(party.sales),
    returns: sum.returns + numeric(party.returns),
    netSales: sum.netSales + numeric(party.netSales),
    salary: sum.salary + numeric(party.salary),
    officePayment: sum.officePayment + numeric(party.officePayment),
    totalExpenses: sum.totalExpenses + numeric(party.salary) + numeric(party.lc),
    fare: sum.fare + numeric(party.fare),
    lc: sum.lc + numeric(party.lc),
    invoicePaid: sum.invoicePaid + numeric(party.invoicePaid),
    totalCollection: sum.totalCollection + numeric(party.totalCollection),
    actualReceived: sum.actualReceived + numeric(party.actualReceived),
    previousPlusNetSales: sum.previousPlusNetSales + numeric(party.previousPlusNetSales),
    dues: sum.dues + numeric(party.dues),
    ledgerDues: sum.ledgerDues + numeric(party.ledgerDues)
  }), {
    previousDue: 0, sales: 0, returns: 0, netSales: 0, salary: 0, officePayment: 0,
    totalExpenses: 0, fare: 0, lc: 0, invoicePaid: 0, totalCollection: 0,
    actualReceived: 0, previousPlusNetSales: 0, dues: 0, ledgerDues: 0
  });
  const totals = officers.reduce((sum, officer) => ({
    target: sum.target + numeric(period === 'year' ? officer.yearlyTarget : officer.sessionTarget),
    annualSalesTarget: sum.annualSalesTarget + numeric(
      officer.annualSalesTarget ?? officer.yearlyTarget
    ),
    lastDue: sum.lastDue + numeric(officer.lastDue),
    sales: sum.sales + numeric(officer.salesAmount),
    returns: sum.returns + numeric(officer.returnAmount),
    netSales: sum.netSales + numeric(officer.totalNetSales),
    previousPlusNetSales: sum.previousPlusNetSales + numeric(officer.previousPlusNetSales),
    officePayment: sum.officePayment + numeric(officer.paymentAndExpense?.officePayment),
    expenses: sum.expenses + numeric(officer.totalExpenses),
    totalExpense: sum.totalExpense + numeric(
      officer.totalExpense
        ?? (numeric(officer.paymentAndExpense?.salary) + numeric(officer.paymentAndExpense?.lc))
    ),
    fare: sum.fare + numeric(officer.paymentAndExpense?.fare),
    salary: sum.salary + numeric(officer.paymentAndExpense?.salary),
    lc: sum.lc + numeric(officer.paymentAndExpense?.lc),
    received: sum.received + numeric(officer.totalReceivedAmount),
    companyCollection: sum.companyCollection
      + numeric(officer.paymentAndExpense?.officePayment)
      + numeric(officer.paymentAndExpense?.fare),
    dues: sum.dues + numeric(officer.totalAmountDues),
    salesDues: sum.salesDues + numeric(officer.totalSalesDues),
    cashAmount: sum.cashAmount + numeric(officer.cashAmount),
    nonCashAmount: sum.nonCashAmount + numeric(officer.nonCashAmount)
  }), {
    target: 0, annualSalesTarget: 0, lastDue: 0, sales: 0, returns: 0, netSales: 0, previousPlusNetSales: 0,
    officePayment: 0, expenses: 0, totalExpense: 0, fare: 0, salary: 0, lc: 0, companyCollection: 0,
    received: 0, dues: 0, cashAmount: 0, nonCashAmount: 0,
    salesDues: 0
  });
  const julyDecemberTargetSummary = targetReports.julyDecember2026 || { target: 0, achievement: 0 };
  const januaryJuneTargetSummary = targetReports.januaryJune2027 || { target: 0, achievement: 0 };
  const targetSummaryCards = [
    ...TARGET_SESSION_REPORTS.map((targetReport) => ({
      ...targetReport,
      summary: targetReports[targetReport.key] || { target: 0, achievement: 0 }
    })),
    {
      key: 'year2026-27',
      label: 'বাৎসরিক সেলস টার্গেট ও অর্জন (২০২৬-২৭)',
      summary: {
        target: julyDecemberTargetSummary.target + januaryJuneTargetSummary.target,
        achievement: julyDecemberTargetSummary.achievement + januaryJuneTargetSummary.achievement
      }
    }
  ];
  const periodLabel = period === 'session-range'
    ? `${getSessionLabelForCode(startSession, sessionOptions)} থেকে ${getSessionLabelForCode(endSession, sessionOptions)}`
    : period === 'date-range'
      ? `${startDate} থেকে ${endDate}`
    : period === 'all'
      ? 'সকল সেশন'
    : period === 'month'
    ? new Date(`${value}-01T00:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    : period === 'year' ? value
      : period === 'session' ? getSessionLabelForCode(value, sessionOptions) : value;
  const isPartialReport = error.startsWith('কিছু রিপোর্ট উৎস');
  const stockInApprovalRequests = approvalRequests;

  const setPeriodType = (nextPeriod) => {
    setPeriod(nextPeriod);
    if (nextPeriod === 'all') setValue('ALL');
    else if (nextPeriod === 'month') setValue(currentMonth);
    else if (nextPeriod === 'year') setValue(currentYear);
    else if (nextPeriod === 'session-range') setValue(startSession);
    else if (nextPeriod === 'date-range') {
      setStartDate(`${currentYear}-01-01`);
      setEndDate(new Date().toISOString().slice(0, 10));
      setValue(currentYear);
    }
    else setValue(getSessionCode(getInvoiceSessionForDate(new Date().toISOString().slice(0, 10))));
    setSelectedOfficer('');
    setSelectedDealer('');
    setSelectedAsm('');
  };

  return (
    <main className="report-print min-w-0 mx-auto max-w-[96rem] space-y-6 px-4 py-8">
      <header className="flex flex-col justify-between gap-4 rounded-2xl bg-gradient-to-r from-blue-950 to-blue-700 p-6 text-white shadow-lg sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-blue-200">{company.displayName}</p>
          <p className="text-[11px] text-blue-100">{company.address} • {company.hotline}</p>
          <h1 className="mt-1 text-2xl font-black">লাইভ অফিসার পারফরম্যান্স রিপোর্ট</h1>
          <p className="mt-1 text-sm text-blue-100">{periodLabel} • ইনভয়েস ও পেমেন্ট কালেকশন থেকে সরাসরি</p>
        </div>
        <div className="no-print flex gap-2">
          <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg bg-white/10 px-4 py-2 text-sm font-bold hover:bg-white/20">
            <Printer className="h-4 w-4" /> প্রিন্ট
          </button>
          <button
            type="button"
            onClick={() => setRefreshIndex((index) => index + 1)}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-white/10 px-4 py-2 text-sm font-bold hover:bg-white/20"
            aria-label="রিপোর্ট রিফ্রেশ করুন"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> রিফ্রেশ
          </button>
        </div>
      </header>

      <section className={`no-print grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm ${currentUser?.role === RSM_ROLE ? 'sm:grid-cols-5' : 'sm:grid-cols-4'}`}>
        <label className="text-xs font-bold text-slate-600">
          রিপোর্টের সময়সীমা
          <select value={period} onChange={(event) => setPeriodType(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            <option value="all">সকল সেশন</option>
            <option value="month">মাসিক রিপোর্ট</option>
            <option value="session">সেশন অনুযায়ী</option>
            <option value="year">বার্ষিক রিপোর্ট</option>
            <option value="session-range">সেশন থেকে সেশন</option>
            <option value="date-range">তারিখ অনুযায়ী</option>
          </select>
        </label>
        <label className="text-xs font-bold text-slate-600">
          {period === 'all' ? 'সময়সীমা' : period === 'month' ? 'মাস' : period === 'year' ? 'বছর' : period === 'session-range' ? 'শুরুর সেশন → শেষ সেশন' : period === 'date-range' ? 'শুরুর তারিখ → শেষ তারিখ' : 'সেশন'}
          {period === 'all' ? (
            <span className="mt-1 block rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">সকল সেশন</span>
          ) : period === 'session-range' ? (
            <div className="mt-1 grid grid-cols-2 gap-2">
              <select value={startSession} onChange={(event) => setStartSession(event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs">
                {sessionOptions.map((option) => <option key={option.sessionCode} value={option.sessionCode}>{option.label}</option>)}
              </select>
              <select value={endSession} onChange={(event) => setEndSession(event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs">
                {sessionOptions.map((option) => <option key={option.sessionCode} value={option.sessionCode}>{option.label}</option>)}
              </select>
            </div>
          ) : period === 'date-range' ? (
            <div className="mt-1 grid grid-cols-2 gap-2">
              <input type="date" value={startDate} max={endDate} onChange={(event) => setStartDate(event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs" />
              <input type="date" value={endDate} min={startDate} onChange={(event) => setEndDate(event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs" />
            </div>
          ) : period === 'month' ? (
            <input type="month" min="2025-07" value={value} onChange={(event) => setValue(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
          ) : period === 'year' ? (
            <select value={value} onChange={(event) => setValue(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              {[...new Set([currentYear, ...sessionOptions.map((option) => option.label.match(/\d{4}/)?.[0]).filter(Boolean)])].sort().reverse().map((year) => <option key={year} value={year}>{year}</option>)}
            </select>
          ) : (
            <select value={value} onChange={(event) => setValue(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              {sessionOptions.map((option) => <option key={option.sessionCode} value={option.sessionCode}>{option.label}</option>)}
            </select>
          )}
        </label>
        {currentUser?.role === RSM_ROLE && (
          <label className="text-xs font-bold text-slate-600">
            ASM নির্বাচন করুন
            <select
              value={selectedAsm}
              onChange={(event) => {
                setSelectedAsm(event.target.value);
                setSelectedOfficer('');
                setSelectedDealer('');
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">সকল ASM</option>
              {asms.map((asm) => <option key={asm.id} value={asm.id}>{asm.name}{asm.officerCode ? ` (${asm.officerCode})` : ''}</option>)}
            </select>
          </label>
        )}
        <label className="text-xs font-bold text-slate-600">
          অফিসার
          <select value={selectedOfficer} onChange={(event) => {
            setSelectedOfficer(event.target.value);
            setSelectedDealer('');
          }} disabled={!canSelectOfficer} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100">
            {canSelectOfficer && <option value="">সকল অফিসার</option>}
            {officers.map((officer) => (
              <option key={officer.officerId || officer.officerCode} value={officer.officerId || officer.officerCode}>
                {officer.officerName}
                {officer.role ? ` • ${officer.role}` : ''}
                {officer.officerCode ? ` (${officer.officerCode})` : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-bold text-slate-600">
          ডিলার
          <select value={selectedDealer} onChange={(event) => setSelectedDealer(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            <option value="">সব ডিলার</option>
            {dealerOptions.map((dealer) => (
              <option key={dealer.key} value={dealer.key}>{dealer.label}</option>
            ))}
          </select>
        </label>
      </section>

      {(error || targetReportError) && (
        <div
          role="alert"
          className={`rounded-lg border px-4 py-3 text-sm font-semibold ${
            isPartialReport && !targetReportError
              ? 'border-amber-200 bg-amber-50 text-amber-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {[error, targetReportError].filter(Boolean).join(' ')}
        </div>
      )}

      {isSelectedLogisticOfficer && (
        <section aria-label="লজিস্টিক অফিসার সারসংক্ষেপ" className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/50 p-4">
          <div>
            <h2 className="text-sm font-black text-slate-800">লজিস্টিক কার্যক্রম • {periodLabel}</h2>
            <p className="text-xs text-slate-500">
              ডিপো/রিসিভার-সম্পর্কিত বিক্রয় ও সময়সীমার স্টক চলাচল
              {selectedDealer ? ' • বিক্রয় ও চালান নির্বাচিত ডিলার অনুযায়ী' : ''}
              {selectedDealer && ' • স্টক-ইন ও বর্তমান মজুদ ডিপো-ভিত্তিক'}
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ['মোট সেলস', amount(logisticSummary.salesValue), TrendingUp],
              ['মোট ফেরত মূল্য', amount(logisticSummary.returnValue), TrendingUp],
              ['মোট নিট সেলস', amount(logisticSummary.salesValue - logisticSummary.returnValue), ClipboardList],
              ['স্টক-ইন / আগত কার্টুন/বস্তা', `${number(logisticSummary.incomingPackages)} কার্টুন/বস্তা`, ArrowDownToLine],
              [
                'মোট বিক্রয় চালান',
                number(logisticSummary.dispatchCount),
                ClipboardList,
                `মোট ফেরত চালান: ${number(logisticSummary.returnChallanCount)}`
              ],
              ['ডিসপ্যাচ / পাঠানো কার্টুন/বস্তা', `${number(logisticSummary.dispatchPackages)} কার্টুন/বস্তা`, ArrowUpFromLine],
              ['ফেরত / রিটার্ন কার্টুন/বস্তা', `${number(logisticSummary.returnPackages)} কার্টুন/বস্তা`, ArrowDownToLine],
              ['অবশিষ্ট / বর্তমান মজুদ', `${number(logisticSummary.currentStockPackages)} কার্টুন/বস্তা`, Package],
              ['বর্তমান মজুদমূল্য (বিক্রয়দর)', amount(logisticSummary.currentStockValue), Wallet]
            ].map(([label, total, Icon, detail]) => (
              <article key={label} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700"><Icon className="h-5 w-5" /></span>
                <div>
                  <p className="text-xs font-semibold text-slate-500">{label}</p>
                  <p className="text-lg font-black text-slate-900">{total}</p>
                  {detail && <p className="text-[11px] font-semibold text-slate-500">{detail}</p>}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {!isSelectedLogisticOfficer && <section className="space-y-5">
        <div>
          <h2 className="mb-2 text-sm font-black text-slate-800">টার্গেট সারসংক্ষেপ</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {targetSummaryCards.map((targetReport) => {
              const { summary } = targetReport;
              return (
                <div key={targetReport.key} className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-700"><Target className="h-5 w-5" /></span>
                  <div>
                    <p className="text-xs font-semibold text-slate-500">{targetReport.label}</p>
                    <p className="text-xl font-black text-slate-900">{amount(summary.target)}</p>
                    <p className="text-[11px] font-semibold text-blue-700">
                      অর্জন: {amount(summary.achievement)} • {percentage(summary.achievement, summary.target)}%
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div>
          <h2 className="mb-2 text-sm font-black text-slate-800">লেনদেন সারসংক্ষেপ</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[
              [
                'মোট বিক্রয় চালান',
                number(challanCounts.salesChallanCount),
                ClipboardList,
                `মোট ফেরত চালান: ${number(challanCounts.returnChallanCount)}`
              ],
              ['মোট বিক্রয় মূল্য', amount(totals.sales), TrendingUp],
              ['মোট ফেরত মূল্য', amount(totals.returns), TrendingUp],
              ['মোট নিট বিক্রয়', amount(totals.netSales), TrendingUp],
              ['মোট বকেয়া', amount(totals.dues), Wallet]
            ].map(([label, total, Icon, detail]) => (
              <div key={label} className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-700"><Icon className="h-5 w-5" /></span>
                <div>
                  <p className="text-xs font-semibold text-slate-500">{label}</p>
                  <p className="text-xl font-black text-slate-900">{total}</p>
                  {detail && <p className="text-[11px] font-semibold text-slate-500">{detail}</p>}
                </div>
              </div>
            ))}
          </div>
        </div>
        <div>
          <h2 className="mb-2 text-sm font-black text-slate-800">পেমেন্ট বিবরণ</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[
              ['অফিস পেমেন্ট', amount(totals.officePayment), Building2],
              ['ভাড়া / Fare', amount(totals.fare), TrendingUp],
              ['বেতন / Salary', amount(totals.salary), Wallet],
              ['L/C খরচ', amount(totals.lc), TrendingUp],
              ['মোট পেমেন্ট ও খরচ', amount(totals.expenses), Wallet]
            ].map(([label, total, Icon]) => (
              <div key={label} className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-700"><Icon className="h-5 w-5" /></span>
                <div><p className="text-xs font-semibold text-slate-500">{label}</p><p className="text-xl font-black text-slate-900">{total}</p></div>
              </div>
            ))}
          </div>
        </div>
        <div>
          <h2 className="mb-2 text-sm font-black text-slate-800">পারফরম্যান্স ও খরচ সারাংশ</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ['মোট অফিস পেমেন্ট', amount(totals.companyCollection), Wallet],
              ['মোট খরচ', amount(totals.totalExpense), Building2],
              ['সেলস পারফরম্যান্স %', `${percentage(totals.netSales, totals.annualSalesTarget)}%`, TrendingUp],
              [
                'কালেকশন পারফরম্যান্স %',
                `${percentage(totals.companyCollection + totals.totalExpense, totals.dues)}%`,
                Percent
              ]
            ].map(([label, total, Icon]) => (
              <div key={label} className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-700"><Icon className="h-5 w-5" /></span>
                <div><p className="text-xs font-semibold text-slate-500">{label}</p><p className="text-xl font-black text-slate-900">{total}</p></div>
              </div>
            ))}
          </div>
        </div>
      </section>}

      {isSuperAdmin && !isSelectedLogisticOfficer && (
        <>
          <section aria-label="ক্যাশ সারাংশ" className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div>
              <h2 className="text-sm font-black text-slate-800">ক্যাশ দৃশ্যমানতা • {periodLabel}</h2>
              <p className="text-xs text-slate-500">উপরের সময়সীমা ও অফিসার/ASM ফিল্টার অনুযায়ী লাইভ পেমেন্ট পদ্ধতি-ভিত্তিক মোট</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                ['নগদ লেনদেন', totals.cashAmount, Wallet],
                ['ব্যাংক / মোবাইল / অন্যান্য', totals.nonCashAmount, Building2]
              ].map(([label, total, Icon]) => (
                <article key={label} className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-700"><Icon className="h-5 w-5" /></span>
                  <div><p className="text-xs font-semibold text-slate-500">{label}</p><p className="text-xl font-black text-slate-900">{amount(total)}</p></div>
                </article>
              ))}
            </div>
          </section>

          <section aria-label="স্টক-ইন অনুমোদন KPI" className="rounded-xl border border-amber-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-700"><ShieldCheck className="h-5 w-5" /></span>
                <div>
                  <h2 className="text-sm font-bold text-slate-600">স্টক-ইন পরিবর্তনের অনুমোদন অপেক্ষমাণ</h2>
                  <p className="text-xs text-slate-500">সংশোধন ও মুছে ফেলার অনুরোধ • লাইভ</p>
                </div>
              </div>
              <p className="text-3xl font-black text-amber-800">
                {approvalQueueLoaded ? number(stockInApprovalRequests.length) : '—'}
              </p>
            </div>
          </section>

          <section aria-label="স্টক-ইন অনুমোদন সারি" className="overflow-hidden rounded-xl border border-amber-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-100 bg-amber-50 px-5 py-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-amber-700" />
                <div>
                  <h2 className="font-black text-slate-900">স্টক-ইন পরিবর্তন • দ্রুত পর্যালোচনা</h2>
                  <p className="text-xs text-slate-600">{number(stockInApprovalRequests.length)}টি সংশোধন/মুছে ফেলার অনুরোধ অপেক্ষমাণ</p>
                </div>
              </div>
              <button type="button" onClick={() => onNavigate?.('admin-access')} className="rounded-lg bg-amber-700 px-3 py-2 text-xs font-bold text-white hover:bg-amber-800">
                অনুমোদন প্যানেল খুলুন
              </button>
            </div>
            {approvalError && <p role="alert" className="m-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm font-semibold text-rose-700">{approvalError}</p>}
            <div className="divide-y divide-slate-100">
              {stockInApprovalRequests.map((request) => (
                <article key={request.id} className="space-y-3 px-5 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-bold text-slate-900">
                      {request.requestType === 'stock_in_delete' ? 'স্টক-ইন চালান মুছে ফেলা' : 'স্টক-ইন চালান সংশোধন'} • {request.targetId}
                    </p>
                    <span className="rounded-full bg-amber-100 px-3 py-1 text-[11px] font-bold text-amber-800">
                      {request.status === 'processing_super_admin_approval' ? 'প্রয়োগ হচ্ছে' : 'অনুমোদন অপেক্ষমাণ'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    জমাদানকারী: {request.submittedBy || 'নাম নেই'} ({request.submittedByRole || 'পদবি নেই'})
                    {request.submittedAt ? ` • ${new Date(request.submittedAt).toLocaleString('bn-BD')}` : ''}
                  </p>
                  <StockInApprovalDetails request={request} />
                </article>
              ))}
              {!approvalError && stockInApprovalRequests.length === 0 && (
                <p className="px-5 py-7 text-center text-sm text-slate-500">কোনো স্টক-ইন অনুমোদন অপেক্ষমাণ নেই।</p>
              )}
            </div>
          </section>
        </>
      )}

      {!isSelectedLogisticOfficer && <section data-report-print="master" className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <DashboardPrintHeader title="লাইভ অফিসার পারফরম্যান্স রিপোর্ট" periodLabel={periodLabel} />
        <div className="flex flex-wrap items-end justify-between gap-2 border-b border-slate-200 p-4">
          <div>
            <h2 className="font-black text-slate-900">অফিসার মাস্টার সিট</h2>
            <p className="text-xs text-slate-500">সকল অফিসারের সমন্বিত Top Sheet • নির্বাচিত সময়সীমা: {periodLabel}</p>
          </div>
          <div className="no-print flex items-center gap-2">
            <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-800">{number(officers.length)} জন অফিসার</span>
            <button type="button" onClick={() => printReportSection('master')} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700"><Printer className="h-3.5 w-3.5" /> প্রিন্ট টেবিল</button>
          </div>
        </div>
        <TableFrame className="officer-master-frame">
          <table className="officer-master-table w-full min-w-[1500px] border-separate border-spacing-0 text-right text-[10px]">
            <thead className="sticky top-0 z-10">
              <tr>
                <th rowSpan="2" className="w-14 min-w-14 border-r border-slate-200 px-2 py-1 text-center font-semibold text-slate-900">SL</th>
                <th rowSpan="2" className="min-w-[10rem] border-r border-slate-200 px-2 py-1 text-left font-semibold text-slate-900">Officer Name</th>
                <th rowSpan="2" className="px-2 py-1">{period === 'year' ? 'Yearly' : 'Session'} Sales Target</th>
                <th rowSpan="2" className="px-2 py-1">Session Due / Last Due</th>
                <th rowSpan="2" className="px-2 py-1">Sales Amount (Tk)</th>
                <th rowSpan="2" className="px-2 py-1">Return Amount (Tk)</th>
                <th rowSpan="2" className="px-2 py-1">Net Sales (Tk)</th>
                <th rowSpan="2" className="px-2 py-1">Previous + Net Sales (Tk)</th>
                <th colSpan="5" className="px-2 py-1 text-center">Payment &amp; Expense</th>
                <th rowSpan="2" className="px-2 py-1">Total Received Amount</th>
                <th rowSpan="2" className="px-2 py-1">Total Amount Dues</th>
                <th rowSpan="2" className="px-2 py-1">Total Sales Dues</th>
                <th rowSpan="2" className="px-2 py-1">Sales Percentage (%)</th>
                <th rowSpan="2" className="px-2 py-1">Payment Percentage (%)</th>
              </tr>
              <tr>
                <th className="px-2 py-1">অফিস পেমেন্ট</th><th className="px-2 py-1">Fare</th>
                <th className="px-2 py-1">Salary</th><th className="px-2 py-1">L/C</th>
                <th className="px-2 py-1">মোট খরচ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {rankedOfficers.map((officer, index) => (
                <tr key={officer.officerId || officer.officerCode || officer.officerName} className="odd:bg-white even:bg-slate-50 hover:bg-blue-50">
                  <td className="w-14 min-w-14 border-r border-slate-200 bg-inherit px-2 py-1 text-center font-bold">{index + 1}</td>
                  <td className="min-w-[10rem] border-r border-slate-200 bg-inherit px-2 py-1 text-left font-bold text-slate-900">{officer.officerName}<span className="block text-[10px] font-normal text-slate-500">{officer.officerCode}</span></td>
                  <td className="px-2 py-1">{amount(period === 'year' ? officer.yearlyTarget : officer.sessionTarget)}</td><td className="px-2 py-1">{amount(officer.lastDue)}</td>
                  <td className="px-2 py-1">{amount(officer.salesAmount)}</td><td className="px-2 py-1">{amount(officer.returnAmount)}</td>
                  <td className="px-2 py-1">{amount(officer.totalNetSales)}</td>
                  <td className="px-2 py-1 font-semibold">{amount(officer.previousPlusNetSales)}</td>
                  <td className="px-2 py-1">{amount(officer.paymentAndExpense?.officePayment)}</td><td className="px-2 py-1">{amount(officer.paymentAndExpense?.fare)}</td>
                  <td className="px-2 py-1">{amount(officer.paymentAndExpense?.salary)}</td><td className="px-2 py-1">{amount(officer.paymentAndExpense?.lc)}</td>
                  <td className="px-2 py-1">{amount(
                    officer.totalExpense
                      ?? (numeric(officer.paymentAndExpense?.salary) + numeric(officer.paymentAndExpense?.lc))
                  )}</td>
                  <td className="px-2 py-1 font-bold text-blue-800">{amount(officer.totalReceivedAmount)}</td>
                  <td className="px-2 py-1 font-bold text-rose-700">{amount(officer.totalAmountDues)}</td>
                  <td className="px-2 py-1">{amount(officer.totalSalesDues)}</td>
                  <td className="px-2 py-1">{numeric(officer.salesPercentage)}%</td><td className="px-2 py-1">{numeric(officer.paymentPercentage)}%</td>
                </tr>
              ))}
              <tr className="sticky bottom-0 bg-slate-100 font-black text-slate-900">
                <td colSpan="2" className="bg-slate-100 px-2 py-1 text-left">TOTAL</td>
                <td className="px-2 py-1">{amount(totals.target)}</td><td className="px-2 py-1">{amount(totals.lastDue)}</td>
                <td className="px-2 py-1">{amount(totals.sales)}</td><td className="px-2 py-1">{amount(totals.returns)}</td>
                <td className="px-2 py-1">{amount(totals.netSales)}</td>
                <td className="px-2 py-1">{amount(totals.previousPlusNetSales)}</td><td className="px-2 py-1">{amount(totals.officePayment)}</td>
                <td className="px-2 py-1">{amount(totals.fare)}</td><td className="px-2 py-1">{amount(totals.salary)}</td>
                <td className="px-2 py-1">{amount(totals.lc)}</td>
                <td className="px-2 py-1">{amount(totals.totalExpense)}</td>
                <td className="px-2 py-1">{amount(totals.received)}</td>
                <td className="px-2 py-1">{amount(totals.dues)}</td>
                <td className="px-2 py-1">{amount(totals.salesDues)}</td>
                <td className="px-2 py-1">{percentage(totals.netSales, totals.annualSalesTarget)}%</td>
                <td className="px-2 py-1">
                  {percentage(totals.companyCollection + totals.expenses, totals.dues)}%
                </td>
              </tr>
              {!officers.length && <tr><td colSpan="18" className="px-4 py-10 text-center text-slate-500">{loading ? 'লাইভ রিপোর্ট লোড হচ্ছে…' : 'এই সময়সীমায় কোনো অফিসার বা লেনদেন নেই।'}</td></tr>}
            </tbody>
          </table>
        </TableFrame>
      </section>}

      {selected && !isSelectedLogisticOfficer && (
        <>
          <section data-report-print="party" className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <DashboardPrintHeader title="ডিলার অনুযায়ী মাসিক রিপোর্ট" periodLabel={periodLabel} />
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 p-4">
              <div>
                <h2 className="font-black text-slate-900">ডিলার অনুযায়ী মাসিক রিপোর্ট</h2>
                <p className="text-xs text-slate-500">পূর্বের ব্যালেন্স এবং নির্বাচিত সময়সীমার চালান ও পেমেন্টের লাইভ হিসাব</p>
              </div>
              <button type="button" onClick={() => printReportSection('party')} className="no-print inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700"><Printer className="h-3.5 w-3.5" /> প্রিন্ট টেবিল</button>
            </div>
            <TableFrame>
              <table className="officer-party-table w-full min-w-[1400px] border-separate border-spacing-0 text-right text-[10px]">
                <thead className="sticky top-0 z-10 bg-blue-900 text-white"><tr>
                  {['SL', 'ডিলারের নাম', 'Previous Dues', 'Sales Amount (Tk)', 'Return Goods (Tk)', 'Actual Sales (Tk)', 'Salary', 'অফিস পেমেন্ট', 'Fare', 'L/C', 'Received (Amount Tk)', 'Dues'].map((header) => <th key={header} className="px-2 py-1">{header}</th>)}
                </tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedParties.map((party) => (
                    <tr key={party.dealerId || `${party.dealerName}-${party.mobileNo}`} className="odd:bg-white even:bg-slate-50">
                      <td className="px-2 py-1">{party.slNo}</td><td className="px-2 py-1 text-left">{party.dealerName || '—'}</td>
                      <td className="px-2 py-1">{amount(party.previousDue)}</td><td className="px-2 py-1">{amount(party.sales)}</td>
                      <td className="px-2 py-1">{amount(party.returns)}</td><td className="px-2 py-1 font-bold">{amount(party.netSales)}</td>
                      <td className="px-2 py-1">{amount(party.salary)}</td><td className="px-2 py-1">{amount(party.officePayment)}</td>
                      <td className="px-2 py-1">{amount(party.fare)}</td><td className="px-2 py-1">{amount(party.lc)}</td>
                      <td className="px-2 py-1 font-bold text-blue-800">{amount(party.actualReceived)}</td>
                      <td className="px-2 py-1 font-bold text-rose-700">{amount(party.dues)}</td>
                    </tr>
                  ))}
                  <tr className="bg-blue-50 font-black text-slate-900">
                    <td colSpan="2" className="px-2 py-1 text-left">TOTAL</td>
                    <td className="px-2 py-1">{amount(selectedPartyTotals.previousDue)}</td>
                    <td className="px-2 py-1">{amount(selectedPartyTotals.sales)}</td>
                    <td className="px-2 py-1">{amount(selectedPartyTotals.returns)}</td>
                    <td className="px-2 py-1">{amount(selectedPartyTotals.netSales)}</td>
                    <td className="px-2 py-1">{amount(selectedPartyTotals.salary)}</td>
                    <td className="px-2 py-1">{amount(selectedPartyTotals.officePayment)}</td>
                    <td className="px-2 py-1">{amount(selectedPartyTotals.fare)}</td>
                    <td className="px-2 py-1">{amount(selectedPartyTotals.lc)}</td>
                    <td className="px-2 py-1">{amount(selectedPartyTotals.actualReceived)}</td>
                    <td className="px-2 py-1">{amount(selectedPartyTotals.dues)}</td>
                  </tr>
                  {!selectedParties.length && <tr><td colSpan="12" className="px-4 py-8 text-center text-slate-500">কোনো পার্টি লেনদেন পাওয়া যায়নি।</td></tr>}
                </tbody>
              </table>
            </TableFrame>
          </section>

          <section data-report-print="monthly-party" className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <DashboardPrintHeader title="ডিলারদের সেলস , পেমেন্ট এন্ড বাকীর লেজার।" periodLabel={periodLabel} />
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 p-4">
              <div>
                <h2 className="font-black text-slate-900">ডিলারদের সেলস , পেমেন্ট এন্ড বাকীর লেজার।</h2>
                <p className="text-xs text-slate-500">Present Month: {periodLabel} • Salary, collection, fare এবং L/C সহ রিপোর্ট শিট</p>
              </div>
              <button type="button" onClick={() => printReportSection('monthly-party')} className="no-print inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700"><Printer className="h-3.5 w-3.5" /> প্রিন্ট টেবিল</button>
            </div>
            <TableFrame>
              <table className="officer-monthly-party-table w-full min-w-[1400px] border-separate border-spacing-0 text-right text-[10px]">
                <thead className="sticky top-0 z-10 bg-blue-900 text-white">
                  <tr><th rowSpan="2" className="border border-black px-2 py-1">SL</th><th rowSpan="2" className="border border-black px-2 py-1 text-left">Name of the party</th><th rowSpan="2" className="border border-black px-2 py-1">Last Month Dues</th><th colSpan="3" className="border border-black px-2 py-1 text-center">Present Month</th><th rowSpan="2" className="border border-black px-2 py-1">Last &amp; Present Net Sales</th><th colSpan="8" className="border border-black px-2 py-1 text-center">Present Month Collection &amp; Expenses</th></tr>
                  <tr>{['Sales', 'Return', 'Net Sales', 'Salary', 'অফিস পেমেন্ট', 'ইনভয়েস আদায়', 'Fare', 'L/C', 'Total Expenses', 'Total Collection', 'Dues'].map((header) => <th key={header} className="border border-black px-2 py-1">{header}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedParties.map((party) => (
                    <tr key={party.dealerId || `${party.dealerName}-${party.mobileNo}`} className="odd:bg-white even:bg-slate-50">
                      <td className="border border-black px-2 py-1">{party.slNo}</td><td className="border border-black px-2 py-1 text-left font-semibold">{party.dealerName}</td>
                      <td className="border border-black px-2 py-1">{amount(party.previousDue)}</td><td className="border border-black px-2 py-1">{amount(party.sales)}</td>
                      <td className="border border-black px-2 py-1">{amount(party.returns)}</td><td className="border border-black px-2 py-1">{amount(party.netSales)}</td>
                      <td className="border border-black px-2 py-1 font-semibold">{amount(party.previousPlusNetSales)}</td><td className="border border-black px-2 py-1">{amount(party.salary)}</td>
                      <td className="border border-black px-2 py-1">{amount(party.officePayment)}</td><td className="border border-black px-2 py-1">{amount(party.invoicePaid)}</td>
                      <td className="border border-black px-2 py-1">{amount(party.fare)}</td><td className="border border-black px-2 py-1">{amount(party.lc)}</td>
                      <td className="border border-black px-2 py-1">{amount(
                        numeric(party.salary) + numeric(party.lc)
                      )}</td>
                      <td className="border border-black px-2 py-1 font-bold">{amount(party.totalCollection + party.invoicePaid)}</td>
                      <td className="border border-black px-2 py-1 font-bold text-rose-700">{amount(party.ledgerDues - party.invoicePaid)}</td>
                    </tr>
                  ))}
                  <tr className="bg-blue-50 font-black text-slate-900">
                    <td className="border border-black px-2 py-1">—</td>
                    <td className="border border-black px-2 py-1 text-left">TOTAL</td>
                    <td className="border border-black px-2 py-1">{amount(selectedPartyTotals.previousDue)}</td>
                    <td className="border border-black px-2 py-1">{amount(selectedPartyTotals.sales)}</td>
                    <td className="border border-black px-2 py-1">{amount(selectedPartyTotals.returns)}</td>
                    <td className="border border-black px-2 py-1">{amount(selectedPartyTotals.netSales)}</td>
                    <td className="border border-black px-2 py-1">{amount(selectedPartyTotals.previousPlusNetSales)}</td>
                    <td className="border border-black px-2 py-1">{amount(selectedPartyTotals.salary)}</td>
                    <td className="border border-black px-2 py-1">{amount(selectedPartyTotals.officePayment)}</td>
                    <td className="border border-black px-2 py-1">{amount(selectedPartyTotals.invoicePaid)}</td>
                    <td className="border border-black px-2 py-1">{amount(selectedPartyTotals.fare)}</td>
                    <td className="border border-black px-2 py-1">{amount(selectedPartyTotals.lc)}</td>
                    <td className="border border-black px-2 py-1">{amount(selectedPartyTotals.totalExpenses)}</td>
                    <td className="border border-black px-2 py-1">{amount(selectedPartyTotals.totalCollection + selectedPartyTotals.invoicePaid)}</td>
                    <td className="border border-black px-2 py-1">{amount(selectedPartyTotals.ledgerDues - selectedPartyTotals.invoicePaid)}</td>
                  </tr>
                  {!selectedParties.length && <tr><td colSpan="15" className="px-4 py-8 text-center text-slate-500">কোনো পার্টি লেনদেন পাওয়া যায়নি।</td></tr>}
                </tbody>
              </table>
            </TableFrame>
          </section>

        </>
      )}

      <SoldProductCartonSummary
        invoices={soldProductInvoices}
        products={products}
        dealers={dealers}
        aggregateByProduct
        showDealerFilter={false}
      />
    </main>
  );
}
