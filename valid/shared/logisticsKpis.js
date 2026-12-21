import { getInvoiceCartons, getItemCartons } from './invoiceCartons.js';
import { groupStockInEntries } from './stockInChallans.js';
import {
  getPackageQuantityUnit,
  getStockInPieceQuantity,
  getStockPackageCount
} from './quantityUnits.js';
import {
  deduplicatePayments,
  getPaymentAmount,
  resolvePaymentRecordType
} from './paymentMethods.js';
import { getDealerCollectionAmount } from './dealerLedger.js';
import { normalizeOfficerCode } from './codes.js';
import { normalizeOfficerName } from './officerIdentity.js';
import { getInvoiceSalesAmount } from './invoiceTotals.js';
import { DEFAULT_DEPOT_ID, isValidDepotId, resolveRecordDepotId } from './depots.js';
import {
  getChallanCounts,
  isActiveChallan,
  isValidReturnChallan,
  isValidSalesChallan
} from './salesChallans.js';
import { STOCK_RECONCILIATION_START_DATE } from './stockReconciliation.js';

const NON_DISPATCH_INVOICE_TYPES = new Set([
  'dealer_return',
  'depot_factory_return',
  'factory_damage'
]);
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

function isInReconciliationWindow(record) {
  const date = String(record?.date || '').slice(0, 10);
  return !date || date >= STOCK_RECONCILIATION_START_DATE;
}

function createVariantLookup(products) {
  const variants = new Map();
  (Array.isArray(products) ? products : []).forEach((product) => {
    (product?.variants || []).forEach((variant) => {
      variants.set(`${String(product.id || '')}\u0000${String(variant.sku || '')}`, {
        ...variant,
        productName: product.name,
        generic: product.generic
      });
    });
  });
  return variants;
}

function getInvoicePackageQuantity(invoice, variants) {
  if (Array.isArray(invoice?.items) && invoice.items.length > 0) {
    const itemPackageQuantity = invoice.items.reduce((total, item) => {
      const itemRecord = item && typeof item === 'object' && !Array.isArray(item) ? item : {};
      const variant = variants.get(`${String(itemRecord.productId || '')}\u0000${String(itemRecord.sku || '')}`);
      return total + getItemCartons({
        ...itemRecord,
        productName: itemRecord.productName || variant?.productName,
        generic: itemRecord.generic || variant?.generic,
        size: itemRecord.size || variant?.size,
        packPerBox: itemRecord.packPerBox ?? variant?.packPerBox
      });
    }, 0);
    if (itemPackageQuantity > 0) return itemPackageQuantity;
  }
  return getInvoiceCartons(invoice);
}

function getStockInPackageQuantity(entry, variants) {
  const variant = variants.get(`${String(entry?.productId || '')}\u0000${String(entry?.sku || '')}`);
  const product = {
    ...entry,
    productName: entry?.productName || variant?.productName,
    generic: entry?.generic || variant?.generic,
    size: entry?.size || variant?.size,
    packPerBox: entry?.packPerBox ?? variant?.packPerBox
  };
  const unit = String(entry?.quantityUnit || '').trim().toLowerCase();
  const isPieceQuantity = entry?.unitType === 'piece'
    || ['পিস', 'piece', 'pieces', 'pc', 'pcs'].includes(unit);
  if (!isPieceQuantity) return Math.max(0, safeNumber(entry?.cartons ?? entry?.quantity));

  const pieces = getStockInPieceQuantity(entry, Number(product.packPerBox) || 1);
  const packageUnit = getPackageQuantityUnit(product);
  return Math.max(0, packageUnit === 'কার্টুন'
    ? pieces / (Number(product.packPerBox) || 1)
    : pieces);
}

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

export function getLogisticsKpis({
  products = [],
  stockInLogs = [],
  invoices = [],
  payments = [],
  depotId = DEFAULT_DEPOT_ID
} = {}) {
  const scopedStockInLogs = isValidDepotId(depotId)
    ? stockInLogs.filter((entry) => (
      resolveRecordDepotId(entry) === depotId && isInReconciliationWindow(entry)
    ))
    : [];
  const scopedInvoices = isValidDepotId(depotId)
    ? invoices.filter((invoice) => (
      resolveRecordDepotId(invoice) === depotId
      && isInReconciliationWindow(invoice)
      && isActiveChallan(invoice)
    ))
    : [];
  const scopedPayments = isValidDepotId(depotId)
    ? payments.filter((payment) => resolveRecordDepotId(payment) === depotId)
    : [];
  const activeStockInGroups = groupStockInEntries(scopedStockInLogs)
    .filter((group) => group.activeEntries.length > 0);
  const salesInvoices = scopedInvoices.filter(isValidSalesChallan);
  const returnInvoices = scopedInvoices.filter(isValidReturnChallan);
  const depotFactoryReturns = scopedInvoices.filter((invoice) => (
    invoice.invoiceType === 'depot_factory_return'
  ));
  const challanCounts = getChallanCounts(scopedInvoices);
  const variants = createVariantLookup(products);
  const incomingPackages = activeStockInGroups.reduce(
    (total, group) => total + group.activeEntries.reduce(
      (sum, entry) => sum + getStockInPackageQuantity(entry, variants),
      0
    ),
    0
  );
  const dispatchPackages = salesInvoices.reduce(
    (total, invoice) => total + Math.max(0, safeNumber(getInvoicePackageQuantity(invoice, variants))),
    0
  );
  const returnPackages = returnInvoices.reduce(
    (total, invoice) => total + Math.max(0, safeNumber(getInvoicePackageQuantity(invoice, variants))),
    0
  );
  const depotFactoryReturnPackages = depotFactoryReturns.reduce(
    (total, invoice) => total + Math.max(0, safeNumber(getInvoicePackageQuantity(invoice, variants))),
    0
  );
  const currentStockPackages = incomingPackages - dispatchPackages + returnPackages
    - depotFactoryReturnPackages;
  let lowStockCount = 0;

  products.forEach((product) => (product.variants || []).forEach((variant) => {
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

  const fareAmount = deduplicatePayments(scopedPayments).reduce((total, payment) => (
    resolvePaymentRecordType(payment) === 'vehicle_rent'
      ? total + safeNumber(getPaymentAmount(payment))
      : total
  ), 0);

  return {
    stockInChallanCount: activeStockInGroups.length,
    incomingPackages,
    dispatchChallanCount: challanCounts.salesChallanCount,
    returnChallanCount: challanCounts.returnChallanCount,
    dispatchPackages,
    returnPackages,
    depotFactoryReturnPackages,
    currentStockPackages,
    lowStockCount,
    fareAmount
  };
}

export function getLogisticsDepotSummary({
  invoices = [],
  payments = [],
  depotId
} = {}) {
  if (!isValidDepotId(depotId)) {
    return { salesAmount: 0, collectionAmount: 0, expenseAmount: 0, netDue: 0 };
  }

  const scopedInvoices = (Array.isArray(invoices) ? invoices : []).filter((invoice) => (
    resolveRecordDepotId(invoice) === depotId && isActiveChallan(invoice)
  ));
  const salesInvoices = scopedInvoices.filter(isValidSalesChallan);
  const returnInvoices = scopedInvoices.filter(isValidReturnChallan);
  const scopedPayments = deduplicatePayments(
    (Array.isArray(payments) ? payments : []).filter((payment) => (
      resolveRecordDepotId(payment) === depotId
    ))
  );
  const salesAmount = salesInvoices.reduce(
    (total, invoice) => total + Math.max(0, safeNumber(getInvoiceSalesAmount(invoice))),
    0
  );
  const returnAmount = returnInvoices.reduce(
    (total, invoice) => total + Math.abs(safeNumber(getInvoiceSalesAmount(invoice))),
    0
  );
  const collectionAmount = getDealerCollectionAmount(scopedInvoices, scopedPayments);
  const expenseAmount = scopedPayments.reduce((total, payment) => (
    ['salary', 'vehicle_rent', 'lc_commission'].includes(resolvePaymentRecordType(payment))
      ? total + Math.abs(safeNumber(getPaymentAmount(payment)))
      : total
  ), 0);

  return {
    salesAmount,
    collectionAmount,
    expenseAmount,
    netDue: salesAmount - returnAmount - collectionAmount
  };
}

export function getLogisticsReportSummary({
  products = [],
  stockInLogs = [],
  invoices = []
} = {}) {
  const activeInvoices = invoices.filter((invoice) => (
    isActiveChallan(invoice)
  ));
  const dispatchInvoices = activeInvoices.filter((invoice) => (
    !NON_DISPATCH_INVOICE_TYPES.has(invoice.invoiceType)
  ));
  const returnedInvoices = activeInvoices.filter((invoice) => (
    invoice.invoiceType === 'dealer_return'
  ));
  const challanCounts = getChallanCounts(invoices);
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
    dispatchCount: challanCounts.salesChallanCount,
    returnChallanCount: challanCounts.returnChallanCount
  };
}
