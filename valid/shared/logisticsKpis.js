import { getInvoiceCartons } from './invoiceCartons.js';
import { groupStockInEntries } from './stockInChallans.js';
import { getPackageQuantityUnit, getStockPackageCount } from './quantityUnits.js';
import {
  deduplicatePayments,
  getPaymentAmount,
  resolvePaymentRecordType
} from './paymentMethods.js';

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

const safeNumber = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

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
