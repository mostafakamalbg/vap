import { getInvoiceCartons } from './invoiceCartons.js';
import { groupStockInEntries } from './stockInChallans.js';
import { getPackageQuantityUnit, getStockPackageCount } from './quantityUnits.js';
import {
  deduplicatePayments,
  getPaymentAmount,
  resolvePaymentRecordType
} from './paymentMethods.js';
import { normalizeOfficerCode } from './codes.js';
import { normalizeOfficerName } from './officerIdentity.js';

const NON_DISPATCH_INVOICE_TYPES = new Set([
  'dealer_return',
  'depot_factory_return',
  'factory_damage'
]);
const INVOICE_CANCELLATION_FLAGS = [
  'isCancelled',
  'isCanceled',
  'cancelled',
  'canceled',
  'isDeleted',
  'deleted'
];
const INVOICE_CANCELLATION_DATES = ['cancelledAt', 'canceledAt', 'deletedAt'];
const MINIMUM_STOCK_LEVEL = 20;
const LOGISTIC_ID_FIELDS = [
  'logisticOfficerId',
  'logisticOfficerUserId',
  'receivedById',
  'receivedByUserId',
  'receiverId',
  'dispatchOfficerId',
  'deliveredById',
  'editedByLogistic'
];
const LOGISTIC_CODE_FIELDS = [
  'logisticOfficerCode',
  'receivedByCode',
  'receiverCode',
  'dispatchOfficerCode'
];
const LOGISTIC_NAME_FIELDS = [
  'logisticOfficerName',
  'receivedBy',
  'receiverName',
  'dispatchedBy',
  'deliveredBy',
  'editedByLogistic'
];

const safeNumber = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

export function matchesLogisticsOfficerRecord(record, officer) {
  const nestedRecords = [
    record,
    record?.logisticOfficer,
    record?.receiver
  ].filter((entry) => entry && typeof entry === 'object');
  const officerIds = new Set([
    officer?.id,
    officer?.officerId,
    officer?.userId,
    officer?.hierarchyUserId
  ].map((value) => String(value || '').trim()).filter(Boolean));
  const officerCodes = new Set([
    officer?.code,
    officer?.officerCode
  ].map((value) => normalizeOfficerCode(value)).filter(Boolean));
  const officerNames = new Set([
    officer?.name,
    officer?.officerName
  ].map((value) => normalizeOfficerName(value)).filter(Boolean));

  return nestedRecords.some((entry) => (
    LOGISTIC_ID_FIELDS.some((field) => (
      entry[field] != null && officerIds.has(String(entry[field]).trim())
    ))
    || LOGISTIC_CODE_FIELDS.some((field) => (
      normalizeOfficerCode(entry[field]) && officerCodes.has(normalizeOfficerCode(entry[field]))
    ))
    || LOGISTIC_NAME_FIELDS.some((field) => (
      normalizeOfficerName(entry[field]) && officerNames.has(normalizeOfficerName(entry[field]))
    ))
  ));
}

function isCancelledInvoice(invoice) {
  return /cancel|void|delete|বাতিল/i.test(
    `${invoice.status || ''} ${invoice.invoiceStatus || ''}`
  ) || INVOICE_CANCELLATION_FLAGS.some((field) => invoice[field] === true)
    || INVOICE_CANCELLATION_DATES.some((field) => Boolean(invoice[field]));
}

export function getLogisticsKpis({
  products = [],
  stockInLogs = [],
  invoices = [],
  payments = []
} = {}) {
  const activeStockInGroups = groupStockInEntries(stockInLogs)
    .filter((group) => group.activeEntries.length > 0);
  const dispatchInvoices = invoices.filter((invoice) => (
    invoice
    && !isCancelledInvoice(invoice)
    && !NON_DISPATCH_INVOICE_TYPES.has(invoice.invoiceType)
  ));
  let currentStockPackages = 0;
  let lowStockCount = 0;

  products.forEach((product) => (product.variants || []).forEach((variant) => {
    currentStockPackages += getStockPackageCount({
      ...variant,
      productName: product.name,
      generic: product.generic
    });
    const stockPieces = safeNumber(variant.stock);
    const packageStock = getPackageQuantityUnit({
      ...variant,
      productName: product.name,
      generic: product.generic
    }) === 'কার্টুন'
      ? safeNumber(variant.stockCartons ?? Math.floor(
        stockPieces / (safeNumber(variant.packPerBox) || 1)
      ))
      : stockPieces;
    if (packageStock >= 0 && packageStock <= MINIMUM_STOCK_LEVEL) lowStockCount += 1;
  }));

  const fareAmount = deduplicatePayments(payments).reduce((total, payment) => (
    resolvePaymentRecordType(payment) === 'vehicle_rent'
      ? total + safeNumber(getPaymentAmount(payment))
      : total
  ), 0);

  return {
    stockInChallanCount: activeStockInGroups.length,
    incomingPackages: activeStockInGroups.reduce(
      (total, group) => total + group.activeEntries.reduce(
        (sum, entry) => sum + Math.max(0, safeNumber(entry.cartons ?? entry.quantity)),
        0
      ),
      0
    ),
    dispatchChallanCount: dispatchInvoices.length,
    dispatchPackages: dispatchInvoices.reduce(
      (total, invoice) => total + safeNumber(getInvoiceCartons(invoice)),
      0
    ),
    currentStockPackages,
    lowStockCount,
    fareAmount
  };
}

export function getLogisticsReportSummary({
  products = [],
  stockInLogs = [],
  invoices = []
} = {}) {
  const activeInvoices = invoices.filter((invoice) => (
    invoice && !isCancelledInvoice(invoice)
  ));
  const dispatchInvoices = activeInvoices.filter((invoice) => (
    !NON_DISPATCH_INVOICE_TYPES.has(invoice.invoiceType)
  ));
  const returnedInvoices = activeInvoices.filter((invoice) => (
    invoice.invoiceType === 'dealer_return'
  ));
  const currentStockPackages = products.reduce((total, product) => (
    total + (product.variants || []).reduce((productTotal, variant) => (
      productTotal + getStockPackageCount({
        ...variant,
        productName: product.name,
        generic: product.generic
      })
    ), 0)
  ), 0);
  const invoiceAmount = (invoice) => Math.abs(
    safeNumber(invoice.totalAmount) || safeNumber(invoice.grandTotal)
  );

  return {
    salesValue: dispatchInvoices.reduce((total, invoice) => (
      total + invoiceAmount(invoice)
    ), 0),
    returnValue: returnedInvoices.reduce((total, invoice) => (
      total + invoiceAmount(invoice)
    ), 0),
    dispatchPackages: dispatchInvoices.reduce(
      (total, invoice) => total + Math.abs(safeNumber(getInvoiceCartons(invoice))),
      0
    ),
    returnPackages: returnedInvoices.reduce(
      (total, invoice) => total + Math.abs(safeNumber(getInvoiceCartons(invoice))),
      0
    ),
    incomingPackages: groupStockInEntries(stockInLogs)
      .filter((group) => group.activeEntries.length > 0)
      .reduce((total, group) => total + group.activeEntries.reduce(
        (sum, entry) => sum + Math.max(0, safeNumber(entry.cartons ?? entry.quantity)),
        0
      ), 0),
    currentStockPackages,
    currentStockValue: products.reduce((total, product) => (
      total + (product.variants || []).reduce((productTotal, variant) => (
        productTotal + getStockPackageCount({
          ...variant,
          productName: product.name,
          generic: product.generic
        }) * Math.max(0, safeNumber(variant.cartonPrice))
      ), 0)
    ), 0),
    dispatchCount: dispatchInvoices.length
  };
}
