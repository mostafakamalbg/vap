import { getDealerCollectionAmount } from './dealerLedger.js';
import { parseSessionDateRange, sessionsMatch } from './reportDateFilters.js';
import { getInvoiceSalesAmount } from './invoiceTotals.js';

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

export function getAgreementSessionRange(agreement) {
  const startRange = getAgreementSessionValues(agreement, 'start')
    .map((value) => parseSessionDateRange(value))
    .find(Boolean);
  const endRange = getAgreementSessionValues(agreement, 'end')
    .map((value) => parseSessionDateRange(value))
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
  const filterRange = parseSessionDateRange(sessionFilter);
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
    const directRange = parseSessionDateRange(value);
    if (directRange) return directRange;

    const shortCode = String(value).match(/20\d{2}-H[12]/i)?.[0];
    if (shortCode) return parseSessionDateRange(shortCode);
  }
  return null;
}

function getDealerIdentity(record, field) {
  const value = record?.[field];
  return value == null ? '' : String(value).trim().toLowerCase();
}

function matchesDealer(record, agreement) {
  const expectedId = getDealerIdentity(agreement, 'dealerId');
  const actualId = getDealerIdentity(record, 'dealerId');
  if (actualId) return Boolean(expectedId) && actualId === expectedId;

  const expectedCode = getDealerIdentity(agreement, 'dealerCode');
  const actualCode = getDealerIdentity(record, 'dealerCode');
  if (actualCode) return Boolean(expectedCode) && actualCode === expectedCode;

  const expectedName = getDealerIdentity(agreement, 'dealerName');
  const actualName = getDealerIdentity(record, 'dealerName');
  return Boolean(expectedName) && actualName === expectedName;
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

export function getSalesAgreementMetrics(agreement, invoices = [], payments = []) {
  const range = getAgreementSessionRange(agreement);
  const dealerInvoices = (Array.isArray(invoices) ? invoices : []).filter((invoice) => (
    invoice
    && matchesDealer(invoice, agreement)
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
      matchesDealer(payment, agreement)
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
