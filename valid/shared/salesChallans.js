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

export function isActiveChallan(invoice) {
  if (!invoice || typeof invoice !== 'object' || Array.isArray(invoice)) return false;
  if (CANCELLATION_STATUS.test(String(invoice.status || ''))) return false;
  if (CANCELLATION_STATUS.test(String(invoice.invoiceStatus || ''))) return false;
  if (INVOICE_CANCELLATION_FLAGS.some((field) => invoice[field] === true)) return false;
  return !INVOICE_CANCELLATION_DATES.some((field) => (
    invoice[field] != null && invoice[field] !== ''
  ));
}

export function isValidSalesChallan(invoice) {
  return isActiveChallan(invoice) && !NON_SALES_CHALLAN_TYPES.includes(invoice.invoiceType);
}

export function isValidReturnChallan(invoice) {
  return isActiveChallan(invoice) && invoice.invoiceType === 'dealer_return';
}

export function getChallanCounts(invoices = []) {
  return invoices.reduce((counts, invoice) => {
    if (isValidSalesChallan(invoice)) counts.salesChallanCount += 1;
    if (isValidReturnChallan(invoice)) counts.returnChallanCount += 1;
    return counts;
  }, { salesChallanCount: 0, returnChallanCount: 0 });
}

export function getChallanCountExpressions(invoiceTypeField = '$invoiceType') {
  return {
    salesChallanCount: {
      $sum: {
        $cond: [
          { $in: [invoiceTypeField, NON_SALES_CHALLAN_TYPES] },
          0,
          1
        ]
      }
    },
    returnChallanCount: {
      $sum: {
        $cond: [
          { $eq: [invoiceTypeField, 'dealer_return'] },
          1,
          0
        ]
      }
    }
  };
}
