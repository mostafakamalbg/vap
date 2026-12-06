import {
  getPaymentAmount,
  isDealerBalanceCredit,
  isDealerCollection,
  PAYMENT_TYPES,
  resolvePaymentRecordType,
  deduplicatePayments,
  canonicalizePaymentType
} from './paymentMethods.js';

function amountOrZero(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? Math.round(amount) : 0;
}

function getRecords(value) {
  return Array.isArray(value)
    ? value.filter((record) => record && typeof record === 'object' && !Array.isArray(record))
    : [];
}

function getDateValue(value) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '' : value.toISOString();
  }
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

export function getDealerNetDue(summary = {}) {
  const record = summary && typeof summary === 'object' && !Array.isArray(summary)
    ? summary
    : {};
  return amountOrZero(record.openingDue)
    + amountOrZero(record.totalBillAmount)
    - amountOrZero(record.totalReturnAmount)
    - amountOrZero(record.totalPaidAmount);
}

function getLinkedInvoiceId(payment) {
  const sourceInvoiceId = String(payment?.sourceInvoiceId || '').trim();
  if (sourceInvoiceId) return sourceInvoiceId;
  return String(payment?.reference || '').match(/(?:invoice|চালান)\s*#?\s*([^\s,]+)/i)?.[1] || '';
}

export function getDealerCollectionAmount(invoices = [], payments = []) {
  const salesInvoices = getRecords(invoices).filter((invoice) => (
    !['dealer_return', 'factory_damage', 'depot_factory_return'].includes(invoice.invoiceType)
  ));
  const invoiceById = new Map(salesInvoices.map((invoice) => [
    String(invoice.id || invoice.invoiceNo || ''),
    invoice
  ]).filter(([id]) => id));
  const invoicePaidById = new Map();
  salesInvoices.forEach((invoice) => {
    const id = String(invoice.id || invoice.invoiceNo || '');
    if (id) invoicePaidById.set(id, amountOrZero(invoice.paidAmount));
  });

  let standalonePayments = 0;
  const linkedPaymentsByInvoice = new Map();
  deduplicatePayments(getRecords(payments)).filter(isDealerCollection).forEach((payment) => {
    const amount = Math.abs(amountOrZero(getPaymentAmount(payment)));
    if (!amount) return;
    const linkedInvoiceId = getLinkedInvoiceId(payment);
    if (linkedInvoiceId && invoiceById.has(linkedInvoiceId)) {
      linkedPaymentsByInvoice.set(
        linkedInvoiceId,
        (linkedPaymentsByInvoice.get(linkedInvoiceId) || 0) + amount
      );
    } else {
      standalonePayments += amount;
    }
  });

  const invoicePayments = [...invoicePaidById.entries()].reduce((sum, [id, amount]) => (
    sum + Math.max(amount, linkedPaymentsByInvoice.get(id) || 0)
  ), 0);
  return invoicePayments + standalonePayments;
}

export function getDealerLedgerTransactions(summary = {}) {
  const record = summary && typeof summary === 'object' && !Array.isArray(summary)
    ? summary
    : {};
  const transactions = [];
  let sequence = 0;
  const addTransaction = (transaction) => {
    transactions.push({ ...transaction, sequence: sequence++ });
  };
  const openingDue = amountOrZero(record.lastSessionDue ?? record.openingDue);

  if (openingDue !== 0) {
    addTransaction({
      id: 'opening-balance',
      date: getDateValue(record.previousDueDate),
      reference: String(record.previousDueSession || '—'),
      sourceType: 'opening',
      description: record.previousDueDate ? 'পূর্বের বাকি পোস্টিং' : 'প্রারম্ভিক বাকি',
      debit: Math.max(openingDue, 0),
      credit: Math.max(-openingDue, 0),
      priority: 0
    });
  }

  getRecords(record.invoices).forEach((invoice) => {
    if (['factory_damage', 'depot_factory_return'].includes(invoice.invoiceType)) return;
    const grandTotal = Number(invoice.grandTotal);
    const totalAmount = Number(invoice.totalAmount);
    const signedInvoiceAmount =
      Number.isFinite(grandTotal) && grandTotal !== 0
        ? grandTotal
        : amountOrZero(totalAmount);
    const invoiceAmount = Math.abs(signedInvoiceAmount);
    const isCredit = invoice.invoiceType === 'dealer_return' || signedInvoiceAmount < 0;
    addTransaction({
      id: `invoice-${invoice.id}`,
      date: getDateValue(invoice.date),
      reference: String(invoice.id || '—'),
      sourceType: 'invoice',
      source: invoice,
      description: isCredit ? 'পণ্য ফেরত / ক্রেডিট' : 'বিক্রয় চালান',
      debit: isCredit ? 0 : invoiceAmount,
      credit: isCredit ? invoiceAmount : 0,
      priority: isCredit ? 2 : 1
    });
  });

  deduplicatePayments(getRecords(record.payments)).forEach((payment, index) => {
    if (!isDealerBalanceCredit(payment)) return;
    const paymentType = canonicalizePaymentType(
      resolvePaymentRecordType(payment) || payment.paymentType
    );
    const paymentLabel = PAYMENT_TYPES.find((type) => type.value === paymentType)?.label
      || 'অফিস পেমেন্ট';
    addTransaction({
      id: `payment-${payment.id || index}`,
      date: getDateValue(payment.date),
      reference: String(payment.sourceInvoiceId || payment.reference || 'জমার রশিদ'),
      sourceType: 'payment',
      source: payment,
      description: paymentLabel,
      debit: 0,
      credit: Math.abs(amountOrZero(getPaymentAmount(payment))),
      priority: 3
    });
  });

  transactions.sort((left, right) => (
    (left.sourceType === 'opening' ? -1 : 0) - (right.sourceType === 'opening' ? -1 : 0)
    || String(left.date || '9999-12-31').localeCompare(String(right.date || '9999-12-31'))
    || left.priority - right.priority
    || left.sequence - right.sequence
  ));

  let balance = 0;
  return transactions.map(({ sequence: _sequence, priority: _priority, ...transaction }) => {
    balance += transaction.debit - transaction.credit;
    return { ...transaction, balance };
  });
}
