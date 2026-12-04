import { roundCurrency } from './invoiceTotals.js';
import { normalizePaymentMethod } from './paymentMethods.js';

const EXCLUDED_INVOICE_TYPES = new Set([
  'dealer_return',
  'depot_factory_return',
  'factory_damage'
]);

function finiteAmount(value) {
  if (value === null || value === undefined || value === '') return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}

export function isCashInvoice(invoice) {
  return Boolean(invoice)
    && !EXCLUDED_INVOICE_TYPES.has(String(invoice.invoiceType || 'regular'))
    && normalizePaymentMethod(invoice.paymentMethod) === 'cash';
}

export function getCashInvoiceDue(invoice) {
  const dueAmount = finiteAmount(invoice?.dueAmount);
  if (dueAmount !== null) return roundCurrency(Math.max(0, dueAmount));

  const currentDue = finiteAmount(invoice?.currentDue);
  if (currentDue !== null) return roundCurrency(Math.max(0, currentDue));

  const paidAmount = Math.max(0, finiteAmount(invoice?.paidAmount) || 0);
  const invoiceTotal = finiteAmount(invoice?.totalAmount)
    || finiteAmount(invoice?.grandTotal)
    || 0;
  return roundCurrency(Math.max(0, invoiceTotal - paidAmount));
}

export function getCashInvoicePaymentUpdate(invoice, amount) {
  const paymentAmount = Number(amount);
  if (!Number.isSafeInteger(paymentAmount) || paymentAmount <= 0) {
    throw new Error('পেমেন্টের পরিমাণ পূর্ণ সংখ্যা হিসেবে সঠিকভাবে দিন।');
  }

  const dueAmount = getCashInvoiceDue(invoice);
  if (paymentAmount > dueAmount) {
    throw new Error('পেমেন্টের পরিমাণ ইনভয়েসের বকেয়ার চেয়ে বেশি হতে পারবে না।');
  }

  const remainingDue = roundCurrency(Math.max(0, dueAmount - paymentAmount));
  return {
    paidAmount: roundCurrency(Math.max(0, finiteAmount(invoice?.paidAmount) || 0) + paymentAmount),
    dueAmount: remainingDue,
    currentDue: remainingDue
  };
}
