export const PAYMENT_METHODS = [
  { value: 'cash', label: 'ক্যাশ (Cash)' },
  { value: 'credit', label: 'ক্রেডিট (Credit)' },
  { value: 'bank', label: 'ব্যাংক (Bank)' },
  { value: 'mobile_banking', label: 'মোবাইল ব্যাংকিং (Mobile Banking)' }
];

export const PAYMENT_TYPES = [
  { value: 'dealer_collection', label: 'অফিস পেমেন্ট' },
  { value: 'dealer_discount', label: 'কমিশন / ছাড়' },
  { value: 'office_payment', label: 'অফিস পেমেন্ট' },
  { value: 'salary', label: 'বেতন' },
  { value: 'vehicle_rent', label: 'গাড়ি ভাড়া' },
  { value: 'lc_commission', label: 'লেস কমিশন (LC)' }
];

export const DEALER_BALANCE_CREDIT_TYPES = new Set([
  'dealer_collection',
  'dealer_discount',
  'office_payment',
  'salary',
  'vehicle_rent',
  'lc_commission'
]);

export const LEDGER_PAYMENT_TYPES = PAYMENT_TYPES.filter((entry) => (
  !['dealer_collection', 'dealer_discount'].includes(entry.value)
));

export const LEGACY_PAYMENT_RECORD_TYPES = Object.freeze([
  'payments',
  'payment',
  'expenses',
  'expense',
  'vouchers',
  'voucher'
]);

const PAYMENT_TYPE_ALIASES = new Map([
  ['office pay', 'office_payment'],
  ['officepayment', 'office_payment'],
  ['office payment', 'office_payment'],
  ['office_pay', 'office_payment'],
  ['office payment', 'office_payment'],
  ['office expense', 'office_payment'],
  ['অফিস পেমেন্ট', 'office_payment'],
  ['অফিস পেমেন্ট খরচ', 'office_payment'],
  ['office', 'office_payment'],
  ['office/depot', 'office_payment'],
  ['office / depot', 'office_payment'],
  ['office depot', 'office_payment'],
  ['office and depot', 'office_payment'],
  ['depot', 'office_payment'],
  ['depot pay', 'office_payment'],
  ['depot payment', 'office_payment'],
  ['অফিস খরচ', 'office_payment'],
  ['অফিস/ডিপো', 'office_payment'],
  ['অফিস / ডিপো', 'office_payment'],
  ['অফিস ও ডিপো', 'office_payment'],
  ['অফিস এবং ডিপো', 'office_payment'],
  ['অফিস ডিপো', 'office_payment'],
  ['ডিপো/অফিস', 'office_payment'],
  ['ডিপো', 'office_payment'],
  ['ডিপো খরচ', 'office_payment'],
  ['company transfer', 'office_payment'],
  ['company_transfer', 'office_payment'],
  ['company payment', 'office_payment'],
  ['টাকা কোম্পানিতে পাঠানো', 'office_payment'],
  ['কোম্পানিতে টাকা পাঠানো', 'office_payment'],
  ['কোম্পানিতে টাকা জমা', 'office_payment'],
  ['বেতন', 'salary'],
  ['বেতন/salary', 'salary'],
  ['বেতন salary', 'salary'],
  ['salary/বেতন', 'salary'],
  ['salary', 'salary'],
  ['fare', 'vehicle_rent'],
  ['travelfare', 'vehicle_rent'],
  ['travel fare', 'vehicle_rent'],
  ['গাড়ি ভাড়া', 'vehicle_rent'],
  ['গাড়ি ভাড়া', 'vehicle_rent'],
  ['ভাড়া', 'vehicle_rent'],
  ['ভাড়া', 'vehicle_rent'],
  ['যাতায়াত', 'vehicle_rent'],
  ['যাতায়াত', 'vehicle_rent'],
  ['যাতায়াত ভাতা', 'vehicle_rent'],
  ['যাতায়াত ভাতা', 'vehicle_rent'],
  ['ফেয়ার', 'vehicle_rent'],
  ['ফেয়ার', 'vehicle_rent'],
  ['journey', 'vehicle_rent'],
  ['journeyfare', 'vehicle_rent'],
  ['journey fare', 'vehicle_rent'],
  ['journey allowance', 'vehicle_rent'],
  ['ta', 'vehicle_rent'],
  ['travel', 'vehicle_rent'],
  ['travel allowance', 'vehicle_rent'],
  ['travel expense', 'vehicle_rent'],
  ['l/c', 'lc_commission'],
  ['l c', 'lc_commission'],
  ['l/c খরচ', 'lc_commission'],
  ['l/c/খরচ', 'lc_commission'],
  ['lc expense', 'lc_commission'],
  ['lc/expense', 'lc_commission'],
  ['l/c expense', 'lc_commission'],
  ['l c commission', 'lc_commission'],
  ['lc commission', 'lc_commission'],
  ['lc/খরচ', 'lc_commission'],
  ['lc খরচ', 'lc_commission'],
  ['লেস কমিশন (lc)', 'lc_commission'],
  ['lc', 'lc_commission']
]);
export const PAYMENT_TYPE_FIELDS = Object.freeze([
  'paymentType',
  'purpose',
  'purposeName',
  'category',
  'paymentCategory',
  'expenseType',
  'expenseCategory',
  'expense',
  'expenseName',
  'paymentPurpose',
  'transactionType',
  'voucherType',
  'voucherCategory',
  'type'
]);

export const OFFICE_PAYMENT_AMOUNT_FIELDS = Object.freeze([
  'officePayment',
  'officePay',
  'officePaymentAmount',
  'officePayAmount',
  'office_payment_amount',
  'office_payment',
  'office_pay',
  'অফিস পেমেন্ট',
  'অফিস পেমেন্ট খরচ'
]);
export const SALARY_AMOUNT_FIELDS = Object.freeze([
  'salary',
  'Salary',
  'SALARY',
  'salaryAmount',
  'salary_amount',
  'বেতন',
  'বেতন / Salary',
  'salary/বেতন'
]);
export const LC_AMOUNT_FIELDS = Object.freeze([
  'lc',
  'LC',
  'Lc',
  'l/c',
  'L/C',
  'l_c',
  'lcCommission',
  'lc_commission',
  'lcAmount',
  'lc_amount',
  'l_c_amount',
  'lcExpense',
  'lc_expense',
  'L/C Expense',
  'LC / খরচ',
  'LC খরচ',
  'L/C খরচ'
]);
export const FARE_AMOUNT_FIELDS = Object.freeze([
  'fare',
  'Fare',
  'FARE',
  'travelFare',
  'TravelFare',
  'journey',
  'journeyFare',
  'ta',
  'TA',
  'travel',
  'Travel',
  'ভাড়া',
  'ভাড়া',
  'যাতায়াত',
  'যাতায়াত',
  'ফেয়ার',
  'ফেয়ার'
]);

function getNamedAmount(payment, fields) {
  for (const field of fields) {
    const value = Number(payment?.[field] ?? payment?.paymentAndExpense?.[field]);
    if (Number.isFinite(value) && value !== 0) return value;
  }
  return 0;
}

function normalizePaymentTypeAlias(type) {
  return String(type || '')
    .trim()
    .toLowerCase()
    .replace(/[._-]+/g, ' ')
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolvePaymentType(type) {
  const value = String(type || '').trim().toLowerCase();
  if (PAYMENT_TYPES.some((entry) => entry.value === value)) return value;
  return PAYMENT_TYPE_ALIASES.get(normalizePaymentTypeAlias(value)) || '';
}

export function canonicalizePaymentType(type) {
  const resolvedType = resolvePaymentType(type);
  return resolvedType === 'dealer_collection' ? 'office_payment' : resolvedType;
}

export function getPaymentTransactionKeys(payment) {
  const keys = [];
  const identifiers = [
    payment?.id,
    payment?.paymentId,
    payment?.transactionId
  ].map((value) => String(value || '').trim()).filter(Boolean);
  identifiers.forEach((identifier) => keys.push(`id:${identifier}`));

  const type = canonicalizePaymentType(
    resolvePaymentRecordType(payment)
      || (!getPaymentRecordTypeValue(payment) ? 'dealer_collection' : '')
  );
  const amount = Math.abs(Number(getPaymentAmount(payment)) || 0);
  const date = String(payment?.date || '').trim();
  const dealer = String(payment?.dealerId || payment?.dealerCode || payment?.dealerName || '').trim().toLowerCase();
  const reference = String(payment?.reference || '').trim().toLowerCase();
  const genericReferences = new Set(['নগদ রসিদ', 'জমার রশিদ', 'cash receipt', 'receipt']);
  const details = [date, dealer, type, amount].join('|');
  const approvalIds = [
    payment?.approvalRequestId,
    payment?.approvalId,
    payment?.sourceApprovalId
  ].map((value) => String(value || '').trim()).filter(Boolean);
  approvalIds.forEach((identifier) => keys.push(`approval:${identifier}|${details}`));

  if (reference && !genericReferences.has(reference)) {
    keys.push(`reference:${reference}|${details}`);
  }
  const sourceInvoiceId = String(payment?.sourceInvoiceId || '')
    || reference.match(/(?:invoice|চালান)\s*#?\s*([^\s,]+)/i)?.[1]
    || '';
  if (sourceInvoiceId) keys.push(`source:${sourceInvoiceId}|${details}|${reference}`);
  return keys;
}

export function deduplicatePayments(payments = []) {
  const seen = new Set();
  return payments.filter((payment) => {
    const keys = getPaymentTransactionKeys(payment);
    if (keys.some((key) => seen.has(key))) return false;
    keys.forEach((key) => seen.add(key));
    return true;
  });
}

export function getPaymentTypeAliases(type) {
  const resolvedType = resolvePaymentType(type);
  if (!resolvedType) return [];
  return [...new Set([
    normalizePaymentTypeAlias(resolvedType),
    ...[...PAYMENT_TYPE_ALIASES]
      .filter(([, value]) => value === resolvedType)
      .map(([alias]) => normalizePaymentTypeAlias(alias))
  ])];
}

export function resolvePaymentRecordType(payment) {
  for (const field of PAYMENT_TYPE_FIELDS) {
    const resolved = resolvePaymentType(payment?.[field]);
    if (resolved) return resolved;
  }
  if (getPaymentRecordTypeValue(payment)) return '';
  if (getNamedAmount(payment, OFFICE_PAYMENT_AMOUNT_FIELDS)) return 'office_payment';
  if (getNamedAmount(payment, SALARY_AMOUNT_FIELDS)) return 'salary';
  if (getNamedAmount(payment, FARE_AMOUNT_FIELDS)) return 'vehicle_rent';
  if (getNamedAmount(payment, LC_AMOUNT_FIELDS)) return 'lc_commission';
  return '';
}

export function getPaymentAmount(payment) {
  const paymentAmount = Number(payment?.amount);
  const totalAmount = Number(payment?.totalAmount);
  const amount = (Number.isFinite(paymentAmount) ? paymentAmount : 0)
    || (Number.isFinite(totalAmount) ? totalAmount : 0);
  if (amount) return amount;
  const type = resolvePaymentRecordType(payment);
  if (type === 'office_payment') return getNamedAmount(payment, OFFICE_PAYMENT_AMOUNT_FIELDS);
  if (type === 'salary') return getNamedAmount(payment, SALARY_AMOUNT_FIELDS);
  if (type === 'vehicle_rent') return getNamedAmount(payment, FARE_AMOUNT_FIELDS);
  if (type === 'lc_commission') return getNamedAmount(payment, LC_AMOUNT_FIELDS);
  return 0;
}

export function getPaymentRecordTypeValue(payment) {
  let firstValue = '';
  for (const field of PAYMENT_TYPE_FIELDS) {
    const value = String(payment?.[field] || '').trim();
    if (!value) continue;
    if (resolvePaymentType(value)) return value;
    if (!firstValue && field !== 'type') firstValue = value;
  }
  return firstValue;
}

export function normalizePaymentType(type) {
  return resolvePaymentType(type) || 'dealer_collection';
}

export function isDealerCollection(payment) {
  const resolvedType = resolvePaymentRecordType(payment);
  const type = resolvedType || (!getPaymentRecordTypeValue(payment)
    ? 'dealer_collection'
    : '');
  return type === 'dealer_collection' || type === 'office_payment';
}

export function isDealerBalanceCredit(payment) {
  const resolvedType = resolvePaymentRecordType(payment);
  const type = resolvedType || (!getPaymentRecordTypeValue(payment)
    ? 'dealer_collection'
    : '');
  return DEALER_BALANCE_CREDIT_TYPES.has(type);
}

export function normalizePaymentMethod(method) {
  const value = String(method || '').trim().toLowerCase();
  if (value === 'credit' || value.includes('ক্রেডিট')) return 'credit';
  if (value === 'mobile_banking' || value.includes('মোবাইল') || value.includes('বিকাশ')) {
    return 'mobile_banking';
  }
  if (value === 'bank' || value.includes('ব্যাংক')) return 'bank';
  if (/^[a-z0-9_-]{1,40}$/.test(value)) return value;
  return 'cash';
}

const PAYMENT_METHOD_PRINT_LABELS = Object.freeze({
  cash: 'নগদ',
  credit: 'ক্রেডিট',
  bank: 'ব্যাংক',
  mobile_banking: 'মোবাইল ব্যাংকিং'
});

export function getBanglaPaymentMethodLabel(method) {
  const normalized = normalizePaymentMethod(method);
  return PAYMENT_METHOD_PRINT_LABELS[normalized] || String(method || '');
}
