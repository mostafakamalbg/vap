export const NON_SALES_CHALLAN_TYPES = [
  'dealer_return',
  'factory_damage',
  'depot_factory_return'
];

export const INVOICE_CANCELLATION_FLAGS = [
  'isCancelled',
  'isCanceled',
  'cancelled',
  'canceled',
  'isDeleted',
  'deleted'
];

export const INVOICE_CANCELLATION_DATES = ['cancelledAt', 'canceledAt', 'deletedAt'];

const CANCELLATION_STATUS = /cancel|void|delete|বাতিল/i;

export function isValidSalesChallan(invoice) {
  if (!invoice || typeof invoice !== 'object' || Array.isArray(invoice)) return false;
  if (NON_SALES_CHALLAN_TYPES.includes(invoice.invoiceType)) return false;
  if (CANCELLATION_STATUS.test(String(invoice.status || ''))) return false;
  if (CANCELLATION_STATUS.test(String(invoice.invoiceStatus || ''))) return false;
  if (INVOICE_CANCELLATION_FLAGS.some((field) => invoice[field] === true)) return false;
  return !INVOICE_CANCELLATION_DATES.some((field) => (
    invoice[field] != null && invoice[field] !== ''
  ));
}
