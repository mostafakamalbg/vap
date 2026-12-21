import { getOfficerPreviousDueTotal } from './officerLedger.js';
import {
  calculateOfficerFinancials,
  filterOfficerRecordsByPeriod
} from './officerFinancials.js';
import { getOfficerSalesTarget, OFFICER_TARGET_SESSIONS } from './officerSalesTargets.js';
import {
  HEAD_OFFICE_DEPOT_ID,
  isValidDepotId,
  resolveRecordDepotId
} from './depots.js';
import { normalizeDealerOfficerCode } from './codes.js';
import { getInvoiceSessionForDate, INVOICE_SESSIONS } from './sessions.js';
import { officerRecordsMatch } from './officerIdentity.js';
import { isSalesOfficerRole } from './roles.js';
import { parseSessionDateRange } from './reportDateFilters.js';
import { getChallanCounts, isActiveChallan } from './salesChallans.js';

const EMPTY_REPORT = {
  invoices: [],
  payments: [],
  dealers: [],
  officerOptions: [],
  dealerOptions: [],
  targetSummaries: [
    { key: 'julyDecember2026', label: 'জুলাই-ডিসেম্বর ২০২৬ টার্গেট ও অর্জন', target: 0, achievement: 0 },
    { key: 'januaryJune2027', label: 'জানুয়ারি-জুন ২০২৭ টার্গেট ও অর্জন', target: 0, achievement: 0 },
    { key: 'annual2026-27', label: 'বাৎসরিক সেলস টার্গেট ও অর্জন (২০২৬-২৭)', target: 0, achievement: 0 }
  ],
  summary: {
    salesAmount: 0,
    returnAmount: 0,
    totalNetSales: 0,
    totalAmountDues: 0,
    salesChallanCount: 0,
    returnChallanCount: 0,
    officePayment: 0,
    fare: 0,
    salary: 0,
    lc: 0,
    totalExpenses: 0,
    totalReceivedAmount: 0,
    previousPlusNetSales: 0,
    target: 0
  }
};

const safeNumber = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;
const normalizeAlias = (value) => String(value || '').normalize('NFKC').trim().toLowerCase();

function depotAssignmentValues(record) {
  const values = [
    record?.depotId,
    record?.assignedDepotId,
    record?.primaryDepotId,
    record?.logisticDepotId,
    ...(Array.isArray(record?.depotIds) ? record.depotIds : [])
  ];
  if (record?.depot && typeof record.depot === 'object') {
    values.push(record.depot.id, record.depot.depotId);
  } else if (typeof record?.depot === 'string') {
    values.push(record.depot);
  }
  return values.flatMap((value) => (
    typeof value === 'string' ? value.split(',') : [value]
  )).map((value) => String(value || '').trim()).filter(Boolean);
}

function hasDepotAssignment(record) {
  return depotAssignmentValues(record).length > 0;
}

function isAssignedToDepot(record, depotId) {
  return depotAssignmentValues(record).includes(depotId);
}

export function getAssignedLogisticDepotId(user) {
  const preferred = [
    user?.depotId,
    user?.assignedDepotId,
    user?.primaryDepotId,
    user?.logisticDepotId,
    user?.depot && typeof user.depot === 'object' ? user.depot.id : user?.depot,
    user?.depot && typeof user.depot === 'object' ? user.depot.depotId : ''
  ].map((value) => String(value || '').trim());
  const directDepot = preferred.find((value) => (
    value && value !== HEAD_OFFICE_DEPOT_ID && isValidDepotId(value)
  ));
  if (directDepot) return directDepot;

  const assignedDepots = [...new Set(depotAssignmentValues(user)
    .filter((value) => value !== HEAD_OFFICE_DEPOT_ID && isValidDepotId(value)))];
  return assignedDepots.length === 1 ? assignedDepots[0] : '';
}

function officerIdentity(record, includeRecordId = true) {
  const officerId = record?.assignedOfficerId
    || record?.assignedOfficerUserId
    || record?.officerId
    || record?.salesOfficerId
    || record?.officerUserId
    || record?.userId
    || record?.employeeId
    || record?.soId
    || '';
  const officerCode = record?.assignedOfficerCode
    || record?.officerCode
    || record?.soCode
    || (includeRecordId ? record?.code : '')
    || '';
  const officerName = record?.assignedOfficerName
    || record?.officerName
    || (includeRecordId ? record?.name : '')
    || '';
  return {
    ...record,
    id: String(officerId || (includeRecordId ? record?.id : '') || ''),
    officerId: String(officerId || (includeRecordId ? record?.id : '') || ''),
    code: String(record?.code || officerCode || ''),
    officerCode: String(officerCode || record?.code || ''),
    name: String(record?.name || officerName || ''),
    officerName: String(officerName || record?.name || '')
  };
}

function hasOfficerIdentity(record, includeRecordId = true) {
  const identity = officerIdentity(record, includeRecordId);
  return Boolean(identity.officerId || identity.officerCode || identity.officerName);
}

function getOfficerKey(record) {
  const identity = officerIdentity(record);
  return identity.officerId || identity.officerCode || identity.officerName;
}

function getDealerAliases(record) {
  return [
    record?.id,
    record?.dealerId,
    record?.code,
    record?.dealerCode,
    record?.dealerName,
    record?.shopName,
    record?.name,
    record?.mobileNo,
    record?.phone
  ].map(normalizeAlias).filter(Boolean);
}

function dealerMatches(record, aliases) {
  if (!aliases?.size) return true;
  return getDealerAliases(record).some((alias) => aliases.has(alias));
}

function createDealerOptions(dealers, invoices) {
  const options = new Map();
  [...dealers, ...invoices].forEach((record) => {
    const aliases = [...new Set(getDealerAliases(record))];
    if (!aliases.length) return;
    const key = String(
      record?.id
      || record?.dealerId
      || record?.dealerCode
      || record?.code
      || record?.dealerName
      || record?.shopName
      || record?.name
      || record?.mobileNo
    );
    if (!options.has(key)) {
      options.set(key, {
        key,
        label: record?.dealerName || record?.shopName || record?.name
          || record?.dealerCode || record?.code || record?.mobileNo || 'ডিলার',
        aliases: new Set(aliases)
      });
    } else {
      aliases.forEach((alias) => options.get(key).aliases.add(alias));
    }
  });
  return [...options.values()].sort((left, right) => left.label.localeCompare(right.label));
}

function createOfficerOptions(officers, invoices, depotId) {
  const options = [];
  const candidates = [
    ...officers.filter((officer) => (
      isSalesOfficerRole(officer?.role || officer?.designation)
      && isAssignedToDepot(officer, depotId)
    )),
    ...invoices.map((invoice) => officerIdentity(invoice, false))
  ];
  candidates.forEach((record) => {
    const identity = officerIdentity(record, record?.id != null && record?.id !== '');
    if (!hasOfficerIdentity(identity, false)) return;
    const existing = options.find((option) => officerRecordsMatch(option, identity));
    if (existing) {
      Object.assign(existing, Object.fromEntries(
        Object.entries(identity).filter(([, value]) => value != null && value !== '')
      ));
      return;
    }
    options.push(identity);
  });
  return options.sort((left, right) => (
    left.officerName.localeCompare(right.officerName)
  ));
}

function recordMatchesOfficer(record, officer, dealers) {
  if (hasOfficerIdentity(record, false)) {
    return officerRecordsMatch(officerIdentity(record, false), officer);
  }
  const dealer = dealers.find((entry) => dealerMatches(record, new Set(getDealerAliases(entry))));
  return Boolean(dealer && officerRecordsMatch(officerIdentity(dealer, false), officer));
}

function getDateRange(filters) {
  if (filters.period === 'date-range') {
    if (!filters.startDate || !filters.endDate) return null;
    const [year, month, day] = filters.endDate.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day + 1));
    if (!Number.isFinite(date.getTime())) return null;
    const nextDate = date.toISOString().slice(0, 10);
    return { start: filters.startDate, endExclusive: nextDate };
  }
  if (filters.period === 'session-range') {
    const start = parseSessionDateRange(filters.startSession)?.start;
    const end = parseSessionDateRange(filters.endSession)?.end;
    return start && end ? { start, endExclusive: end } : null;
  }
  return null;
}

function matchesPeriod(record, filters) {
  const date = String(record?.date || '').slice(0, 10);
  if (filters.period === 'all') return true;
  if (filters.period === 'session') {
    return filterOfficerRecordsByPeriod([record], { session: filters.value }).length > 0;
  }
  if (filters.period === 'month') {
    return filterOfficerRecordsByPeriod([record], { month: filters.value }).length > 0;
  }
  if (filters.period === 'year') return date.startsWith(filters.value);

  const range = getDateRange(filters);
  if (!range || !date) return false;
  if (range.endExclusive) return date >= range.start && date < range.endExclusive;
  return date >= range.start && date <= range.end;
}

function applicableTargetSessions(filters) {
  if (filters.period === 'all' || filters.period === 'year') return OFFICER_TARGET_SESSIONS;
  if (filters.period === 'session') {
    return INVOICE_SESSIONS.find((session) => (
      parseSessionDateRange(session)?.start === parseSessionDateRange(filters.value)?.start
    )) ? [filters.value] : [];
  }
  const range = filters.period === 'month'
    ? parseSessionDateRange(getInvoiceSessionForDate(`${filters.value}-01`))
    : getDateRange(filters);
  if (!range) return [];
  const endExclusive = range.endExclusive;
  return INVOICE_SESSIONS.filter((session) => {
    const sessionRange = parseSessionDateRange(session);
    return Boolean(
      sessionRange
      && sessionRange.start >= range.start
      && sessionRange.end <= endExclusive
    );
  });
}

function dueFilters(filters) {
  let session = 'ALL';
  if (filters.period === 'session') session = filters.value;
  else if (filters.period === 'month') session = getInvoiceSessionForDate(`${filters.value}-01`);
  else if (filters.period === 'year') session = `জানুয়ারি - জুন ${filters.value}`;
  else if (filters.period === 'date-range') session = getInvoiceSessionForDate(filters.startDate);
  else if (filters.period === 'session-range') {
    const start = parseSessionDateRange(filters.startSession)?.start;
    session = start ? getInvoiceSessionForDate(start) : 'ALL';
  }
  return {
    session,
    month: filters.period === 'month' ? filters.value : 'ALL',
    openingBalance: filters.period === 'all'
  };
}

function getTargetSummary(session, targetOfficers, invoices, dealerAliases, dealers) {
  const sessionInvoices = invoices.filter((invoice) => (
    matchesPeriod(invoice, { period: 'session', value: session })
    && dealerMatches(invoice, dealerAliases)
    && targetOfficers.some((officer) => recordMatchesOfficer(invoice, officer, dealers))
  ));
  return {
    target: targetOfficers.reduce(
      (sum, officer) => sum + getOfficerSalesTarget(officer, session),
      0
    ),
    achievement: calculateOfficerFinancials({ invoices: sessionInvoices }).totalNetSales
  };
}

export function getLogisticOfficerReport({
  depotId = '',
  invoices = [],
  payments = [],
  officers = [],
  dealers = [],
  period = 'all',
  value = 'ALL',
  startDate = '',
  endDate = '',
  startSession = '',
  endSession = '',
  selectedOfficer = '',
  selectedDealer = ''
} = {}) {
  const filters = {
    period,
    value,
    startDate,
    endDate,
    startSession,
    endSession
  };
  if (!isValidDepotId(depotId) || depotId === HEAD_OFFICE_DEPOT_ID) return EMPTY_REPORT;

  const depotInvoices = (Array.isArray(invoices) ? invoices : [])
    .filter((invoice) => (
      resolveRecordDepotId(invoice) === depotId && isActiveChallan(invoice)
    ));
  const depotPayments = (Array.isArray(payments) ? payments : [])
    .filter((payment) => resolveRecordDepotId(payment) === depotId);
  const depotDealers = (Array.isArray(dealers) ? dealers : [])
    .filter((dealer) => resolveRecordDepotId(dealer) === depotId);
  const depotOfficers = Array.isArray(officers) ? officers : [];
  const reportDealers = depotDealers.map((dealer) => {
    const assignedOfficer = depotOfficers.find((officer) => (
      officerRecordsMatch(officerIdentity(dealer, false), officerIdentity(officer))
    ));
    return {
      ...dealer,
      officerCode: dealer.assignedOfficerCode
        || dealer.officerCode
        || assignedOfficer?.officerCode
        || assignedOfficer?.code
        || normalizeDealerOfficerCode(dealer, depotOfficers)
    };
  });
  const officerRecords = createOfficerOptions(depotOfficers, depotInvoices, depotId);
  const officerOptions = officerRecords.map((officer) => ({
    key: getOfficerKey(officer),
    label: officer.officerName || officer.officerCode || officer.officerId || 'অফিসার'
  }));
  const dealerOptions = createDealerOptions(depotDealers, depotInvoices)
    .map(({ key, label }) => ({ key, label }));
  const selectedOfficerRecord = selectedOfficer
    ? officerRecords.find((officer) => getOfficerKey(officer) === selectedOfficer)
    : null;
  const selectedDealerOption = selectedDealer
    ? createDealerOptions(depotDealers, depotInvoices)
      .find((dealer) => dealer.key === selectedDealer)
    : null;
  const dealerAliases = selectedDealerOption?.aliases || new Set();
  const periodInvoices = depotInvoices.filter((invoice) => matchesPeriod(invoice, filters));
  const periodDealerInvoices = periodInvoices.filter((invoice) => (
    dealerMatches(invoice, dealerAliases)
  ));
  const selectedDealerInvoiceIds = new Set(periodDealerInvoices.flatMap((invoice) => (
    [invoice.id, invoice.invoiceNo, invoice._id].filter(Boolean).map(String)
  )));
  const filteredInvoices = periodDealerInvoices.filter((invoice) => (
    !selectedOfficerRecord
    || recordMatchesOfficer(invoice, selectedOfficerRecord, depotDealers)
  ));
  const filteredPayments = depotPayments
    .filter((payment) => matchesPeriod(payment, filters))
    .filter((payment) => (
      !selectedOfficerRecord
      || recordMatchesOfficer(payment, selectedOfficerRecord, depotDealers)
    ))
    .filter((payment) => {
      if (!selectedDealer) return true;
      if (dealerMatches(payment, dealerAliases)) return true;
      return selectedDealerInvoiceIds.has(String(payment.sourceInvoiceId || ''));
    });

  const targetOfficers = depotOfficers.filter((officer) => (
    isSalesOfficerRole(officer?.role || officer?.designation)
    && isAssignedToDepot(officer, depotId)
    && (!selectedOfficerRecord || officerRecordsMatch(officerIdentity(officer), selectedOfficerRecord))
    && (!selectedDealer || (
      depotDealers.some((dealer) => (
        dealerMatches(dealer, dealerAliases)
        && officerRecordsMatch(officerIdentity(dealer, false), officerIdentity(officer))
      ))
      || depotInvoices.some((invoice) => (
        dealerMatches(invoice, dealerAliases)
        && recordMatchesOfficer(invoice, officerIdentity(officer), depotDealers)
      ))
    ))
  ));
  const targetSummaries = [
    {
      key: 'julyDecember2026',
      label: 'জুলাই-ডিসেম্বর ২০২৬ টার্গেট ও অর্জন',
      ...getTargetSummary(
        OFFICER_TARGET_SESSIONS[0],
        targetOfficers,
        depotInvoices,
        dealerAliases,
        depotDealers
      )
    },
    {
      key: 'januaryJune2027',
      label: 'জানুয়ারি-জুন ২০২৭ টার্গেট ও অর্জন',
      ...getTargetSummary(
        OFFICER_TARGET_SESSIONS[1],
        targetOfficers,
        depotInvoices,
        dealerAliases,
        depotDealers
      )
    }
  ];
  targetSummaries.push({
    key: 'annual2026-27',
    label: 'বাৎসরিক সেলস টার্গেট ও অর্জন (২০২৬-২৭)',
    target: targetSummaries.reduce((sum, summary) => sum + summary.target, 0),
    achievement: targetSummaries.reduce((sum, summary) => sum + summary.achievement, 0)
  });

  const reportTarget = applicableTargetSessions(filters).reduce(
    (sum, session) => sum + targetOfficers.reduce(
      (targetSum, officer) => targetSum + getOfficerSalesTarget(officer, session),
      0
    ),
    0
  );
  const dueOfficerRecords = selectedOfficerRecord
    ? [selectedOfficerRecord]
    : officerRecords;
  const scopedDueDealers = reportDealers.filter((dealer) => dealerMatches(dealer, dealerAliases));
  const previousDue = dueOfficerRecords.reduce(
    (sum, officer) => sum + getOfficerPreviousDueTotal(
      scopedDueDealers,
      {
        officerIds: [officer.id, officer.officerId, officer.userId, officer.hierarchyUserId].filter(Boolean),
        officerCode: officer.officerCode || officer.code,
        designation: officer.designation || officer.role
      },
      dueFilters(filters)
    ),
    0
  );
  const financials = calculateOfficerFinancials({
    invoices: filteredInvoices,
    payments: filteredPayments,
    salesTarget: reportTarget,
    lastSessionDue: previousDue
  });
  const challanCounts = getChallanCounts(filteredInvoices);

  return {
    depotId,
    invoices: filteredInvoices,
    payments: filteredPayments,
    dealers: depotDealers,
    officerOptions,
    dealerOptions,
    targetSummaries,
    summary: {
      salesAmount: financials.salesAmount,
      returnAmount: financials.returnAmount,
      totalNetSales: financials.totalNetSales,
      totalAmountDues: financials.totalAmountDues,
      salesChallanCount: challanCounts.salesChallanCount,
      returnChallanCount: challanCounts.returnChallanCount,
      officePayment: financials.paymentAndExpense.officePayment,
      fare: financials.paymentAndExpense.fare,
      salary: financials.paymentAndExpense.salary,
      lc: financials.paymentAndExpense.lc,
      totalExpenses: financials.totalExpenses,
      totalReceivedAmount: financials.totalReceivedAmount,
      previousPlusNetSales: financials.previousPlusNetSales,
      target: reportTarget
    }
  };
}
