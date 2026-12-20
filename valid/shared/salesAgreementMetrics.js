import { getDealerCollectionAmount } from './dealerLedger.js';
import { parseSessionDateRange, sessionsMatch } from './reportDateFilters.js';
import { getInvoiceSalesAmount } from './invoiceTotals.js';
import { formatDealerCode } from './codes.js';

function getAgreementSessionValues(agreement, side) {
  if (side === 'start') {
    return [
      agreement?.sessionStartCode,
      agreement?.sessionStart,
      agreement?.sessionCode,
      agreement?.sessionEndCode,
      agreement?.sessionEnd,
      agreement?.session
    ].filter(Boolean);
  }
  return [
    agreement?.sessionEndCode,
    agreement?.sessionEnd,
    agreement?.sessionCode,
    agreement?.sessionStartCode,
    agreement?.sessionStart,
    agreement?.session
  ].filter(Boolean);
}

function getAgreementSessionValue(agreement, side) {
  return getAgreementSessionValues(agreement, side)[0] || '';
}

function parseCompatibleSessionRange(value) {
  const parsed = parseSessionDateRange(value);
  if (parsed) return parsed;
  const code = String(value || '').match(/20\d{2}-H[12]/i)?.[0];
  return code ? parseSessionDateRange(code) : null;
}

export function getAgreementSessionRange(agreement) {
  const startRange = getAgreementSessionValues(agreement, 'start')
    .map(parseCompatibleSessionRange)
    .find(Boolean);
  const endRange = getAgreementSessionValues(agreement, 'end')
    .map(parseCompatibleSessionRange)
    .find(Boolean);
  if (!startRange || !endRange) return null;

  const agreementDate = String(agreement?.date || '').slice(0, 10);
  return {
    start: agreementDate >= startRange.start && agreementDate < startRange.end
      ? agreementDate
      : startRange.start,
    end: endRange.end
  };
}

export function matchesAgreementSessionFilter(agreement, sessionFilter) {
  if (!sessionFilter || sessionFilter === 'ALL') return true;
  const filterRange = parseCompatibleSessionRange(sessionFilter);
  if (!filterRange) return true;

  const agreementRange = getAgreementSessionRange(agreement);
  if (agreementRange) {
    return agreementRange.start < filterRange.end && agreementRange.end > filterRange.start;
  }

  return ['start', 'end'].some((side) => (
    getAgreementSessionValues(agreement, side).some((session) => (
      sessionsMatch(session, sessionFilter)
    ))
  ));
}

function getRecordDate(record) {
  const value = record?.date ?? record?.invoiceDate ?? record?.createdAt;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '' : value.toISOString().slice(0, 10);
  }
  const date = String(value || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '';
}

function getRecordSessionRange(record) {
  const values = [record?.sessionCode, record?.session].filter(Boolean);
  for (const value of values) {
    const range = parseCompatibleSessionRange(value);
    if (range) return range;
  }
  return null;
}

function normalizeDealerValue(value) {
  return value == null ? '' : String(value).trim().replace(/\s+/g, ' ').toLowerCase();
}

function getDealerReference(record = {}) {
  const normalizedId = normalizeDealerValue(record.dealerId);
  const ids = new Set([normalizedId].filter(Boolean));
  const codes = new Set();
  const formattedId = normalizeDealerValue(formatDealerCode(record.dealerId));
  if (formattedId && formattedId !== normalizedId) codes.add(formattedId);
  [record.dealerCode, record.code].filter(Boolean).forEach((value) => {
    const normalized = normalizeDealerValue(value);
    if (normalized) codes.add(normalized);
    const formatted = normalizeDealerValue(formatDealerCode(value));
    if (formatted) codes.add(formatted);
  });
  const names = new Set(
    [record.dealerName, record.shopName]
      .map(normalizeDealerValue)
      .filter(Boolean)
  );
  return { ids, codes, names };
}

function findAgreementDealer(agreement, dealers) {
  const expected = getDealerReference(agreement);
  const getDirectoryReference = (dealer) => getDealerReference({
    dealerId: dealer.id || dealer.dealerId,
    dealerCode: dealer.code || dealer.dealerCode,
    dealerName: dealer.shopName || dealer.name || dealer.dealerName
  });
  return dealers.find((dealer) => {
    const candidate = getDirectoryReference(dealer);
    return hasSharedValues(expected.ids, candidate.ids)
      || hasSharedValues(expected.ids, candidate.codes)
      || hasSharedValues(expected.codes, candidate.ids)
      || hasSharedValues(expected.codes, candidate.codes);
  }) || dealers.find((dealer) => {
    const candidate = getDirectoryReference(dealer);
    return [...expected.names].some((value) => candidate.names.has(value));
  });
}

function getAgreementDealerReference(agreement, dealers) {
  const matchedDealer = findAgreementDealer(agreement, dealers);
  const direct = getDealerReference(agreement);
  const resolved = getDealerReference({
    dealerId: matchedDealer?.id || matchedDealer?.dealerId,
    dealerCode: matchedDealer?.code || matchedDealer?.dealerCode,
    dealerName: matchedDealer?.shopName || matchedDealer?.name || matchedDealer?.dealerName
  });
  return {
    ids: new Set([...direct.ids, ...resolved.ids]),
    codes: new Set([...direct.codes, ...resolved.codes]),
    names: new Set([...direct.names, ...resolved.names])
  };
}

function hasSharedValues(left, right) {
  return [...left].some((value) => right.has(value));
}

function matchesDealer(record, agreementReference) {
  const actual = getDealerReference(record);
  if (hasSharedValues(actual.ids, agreementReference.ids)) return true;
  if (hasSharedValues(actual.codes, agreementReference.codes)) return true;
  return hasSharedValues(actual.names, agreementReference.names);
}

function isWithinAgreementPeriod(record, agreement, range) {
  const date = getRecordDate(record);
  if (date) {
    return date >= (range?.start || String(agreement?.date || '').slice(0, 10))
      && (!range || date < range.end);
  }

  const recordRange = getRecordSessionRange(record);
  if (!recordRange) return false;
  const start = range?.start || String(agreement?.date || '');
  return (!start || recordRange.end > start)
    && (!range || recordRange.start < range.end);
}

function getAgreementInvoiceAmount(invoice) {
  const grandTotal = Number(invoice?.grandTotal);
  if (Number.isFinite(grandTotal) && grandTotal !== 0) return grandTotal;

  const totalAmount = Number(invoice?.totalAmount);
  if (Number.isFinite(totalAmount) && totalAmount !== 0) return totalAmount;

  if (Array.isArray(invoice?.items) && invoice.items.length) {
    return getInvoiceSalesAmount(invoice);
  }
  if (Number.isFinite(totalAmount)) return totalAmount;
  return Number.isFinite(grandTotal) ? grandTotal : 0;
}

export function getSalesAgreementMetrics(agreement, invoices = [], payments = [], dealers = []) {
  const range = getAgreementSessionRange(agreement);
  const agreementReference = getAgreementDealerReference(
    agreement,
    Array.isArray(dealers) ? dealers : []
  );
  const dealerInvoices = (Array.isArray(invoices) ? invoices : []).filter((invoice) => (
    invoice
    && matchesDealer(invoice, agreementReference)
    && isWithinAgreementPeriod(invoice, agreement, range)
  ));
  const dealerInvoiceIds = new Set(dealerInvoices.map((invoice) => (
    String(invoice.id || invoice.invoiceNo || '').trim()
  )).filter(Boolean));
  const dealerInvoiceById = new Map(dealerInvoices.map((invoice) => [
    String(invoice.id || invoice.invoiceNo || '').trim(),
    invoice
  ]).filter(([id]) => id));
  const dealerPayments = (Array.isArray(payments) ? payments : []).filter((payment) => (
    payment
    && (
      isWithinAgreementPeriod(payment, agreement, range)
      || (
        !getRecordDate(payment)
        && !getRecordSessionRange(payment)
        && isWithinAgreementPeriod(
          dealerInvoiceById.get(String(payment.sourceInvoiceId || '').trim()),
          agreement,
          range
        )
      )
    )
    && (
      matchesDealer(payment, agreementReference)
      || dealerInvoiceIds.has(String(payment.sourceInvoiceId || '').trim())
    )
  ));
  const sales = dealerInvoices.reduce(
    (sum, invoice) => sum + getAgreementInvoiceAmount(invoice),
    0
  );
  const collection = getDealerCollectionAmount(dealerInvoices, dealerPayments);
  const target = Number(agreement?.annualSalesTarget) || 0;
  return {
    sales,
    collection,
    target,
    remaining: Math.max(0, target - sales)
  };
}

export function getSalesAgreementMetricsByAgreement(
  agreements = [],
  invoices = [],
  payments = [],
  dealers = []
) {
  return new Map((Array.isArray(agreements) ? agreements : []).map((agreement) => [
    agreement,
    getSalesAgreementMetrics(agreement, invoices, payments, dealers)
  ]));
}

export function getUnmatchedAgreementDealerReferences(
  agreements = [],
  invoices = [],
  payments = [],
  dealers = []
) {
  if (!Array.isArray(agreements) || agreements.length === 0) return [];
  const knownReferences = agreements.map((agreement) => (
    getAgreementDealerReference(
      agreement,
      Array.isArray(dealers) ? dealers : []
    )
  ));

  return [
    ...(Array.isArray(invoices) ? invoices : []).map((record) => ({ type: 'invoice', record })),
    ...(Array.isArray(payments) ? payments : []).map((record) => ({ type: 'payment', record }))
  ].filter(({ record }) => {
    return !knownReferences.some((reference) => matchesDealer(record, reference));
  }).map(({ type, record }) => ({
    type,
    id: String(record?.id || record?.invoiceNo || record?.sourceInvoiceId || ''),
    dealerId: record?.dealerId ?? '',
    dealerCode: record?.dealerCode ?? '',
    dealerName: record?.dealerName ?? ''
  }));
}
