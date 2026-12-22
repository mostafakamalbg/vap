import { getInvoiceSalesAmount, roundCurrency } from './invoiceTotals.js';
import {
  getInvoiceSessionForDate,
  LEGACY_INVOICE_SESSION,
  normalizeSessionText
} from './sessions.js';
import { parseSessionDateRange, sessionsMatch } from './reportDateFilters.js';
import {
  getPaymentAmount,
  getPaymentRecordTypeValue,
  deduplicatePayments,
  canonicalizePaymentType,
  resolvePaymentRecordType
} from './paymentMethods.js';

const SALES_EXCLUDED = new Set(['dealer_return', 'factory_damage', 'depot_factory_return']);
const EXPENSE_FIELDS = {
  office_payment: 'officePayment',
  salary: 'salary',
  vehicle_rent: 'fare',
  lc_commission: 'lc'
};

function isInvoicePayment(payment) {
  return Boolean(payment?.sourceInvoiceId)
    || /(?:invoice|চালান)\s*#/i.test(String(payment?.reference || ''));
}

function inPeriod(record, { session = 'ALL', month = 'ALL', date = 'ALL' } = {}) {
  const sessionRange = session === 'ALL' ? null : parseSessionDateRange(session);
  const recordDate = String(record.date || '');
  const recordSession = record.sessionCode || record.session || '';
  const hasExplicitSession = Boolean(recordSession)
    && normalizeSessionText(recordSession) !== normalizeSessionText(LEGACY_INVOICE_SESSION);
  const matchesSession = session === 'ALL'
    || (hasExplicitSession
      ? sessionsMatch(recordSession, session)
      : sessionRange
        ? recordDate >= sessionRange.start && recordDate < sessionRange.end
        : sessionsMatch(getInvoiceSessionForDate(record.date), session));
  return matchesSession
    && (month === 'ALL' || String(record.date || '').startsWith(month))
    && (date === 'ALL' || String(record.date || '') === date);
}

export function filterOfficerRecordsByPeriod(records, filters) {
  return records.filter((record) => inPeriod(record, filters));
}

export function calculateOfficerFinancials({
  invoices = [],
  payments = [],
  salesTarget = 0,
  annualSalesTarget = salesTarget,
  lastSessionDue = 0
} = {}) {
  const sales = invoices.filter((invoice) => !SALES_EXCLUDED.has(invoice.invoiceType));
  const returns = invoices.filter((invoice) => invoice.invoiceType === 'dealer_return');
  const salesAmount = roundCurrency(sales.reduce(
    (sum, invoice) => sum + Math.abs(getInvoiceSalesAmount(invoice)), 0
  ));
  const returnAmount = roundCurrency(returns.reduce(
    (sum, invoice) => sum + Math.abs(getInvoiceSalesAmount(invoice)), 0
  ));
  const totalNetSales = salesAmount - returnAmount;
  const invoiceReceipts = roundCurrency(sales.reduce(
    (sum, invoice) => sum + (Number(invoice.paidAmount) || 0), 0
  ));
  const standalone = deduplicatePayments(payments).filter((payment) => !isInvoicePayment(payment));
  const paymentAndExpense = { officePayment: 0, fare: 0, salary: 0, lc: 0 };
  standalone.forEach((payment) => {
    const field = EXPENSE_FIELDS[canonicalizePaymentType(resolvePaymentRecordType(payment))];
    if (field) paymentAndExpense[field] += roundCurrency(getPaymentAmount(payment));
  });
  Object.keys(paymentAndExpense).forEach((key) => {
    paymentAndExpense[key] = roundCurrency(paymentAndExpense[key]);
  });
  const standaloneCollections = standalone
    .filter((payment) => {
      const type = resolvePaymentRecordType(payment);
      return type === 'dealer_collection'
        || (!getPaymentRecordTypeValue(payment) && type !== 'office_payment');
    })
    .reduce((sum, payment) => sum + getPaymentAmount(payment), 0);
  const totalCollectedAmount = roundCurrency(invoiceReceipts + standaloneCollections);
  const totalExpenses = Object.values(paymentAndExpense).reduce((sum, value) => sum + value, 0);
  const totalOfficePayment = roundCurrency(
    paymentAndExpense.officePayment
      + paymentAndExpense.fare
  );
  const salaryAndLcExpenses = roundCurrency(paymentAndExpense.salary + paymentAndExpense.lc);
  const totalExpense = salaryAndLcExpenses;
  const totalPaymentAchievement = roundCurrency(totalOfficePayment + totalExpense);
  const adjustedPaymentAmount = totalOfficePayment;
  const paymentAchievementExceedsExpense = totalOfficePayment > totalExpense;
  const salesDenominator = Number(totalNetSales) || 0;
  const totalReceivedAmount = roundCurrency(invoiceReceipts + totalExpenses);
  const previousPlusNetSales = roundCurrency(lastSessionDue) + totalNetSales;
  const totalAmountDues = previousPlusNetSales - totalReceivedAmount;
  const annualTarget = Number(annualSalesTarget);
  return {
    salesAmount,
    returnAmount,
    totalNetSales,
    annualSalesTarget: Number.isFinite(annualTarget) ? annualTarget : 0,
    previousPlusNetSales,
    paymentAndExpense,
    totalReceivedAmount,
    totalCollectedAmount,
    totalPaymentAchievement,
    totalOfficePayment,
    totalExpense,
    paymentAchievementExceedsExpense,
    salaryAndLcExpenses,
    adjustedPaymentAmount,
    totalAmountDues,
    totalSalesDues: roundCurrency(salesTarget) - previousPlusNetSales,
    totalExpenses,
    expensePercentage: salesDenominator
      ? roundCurrency(totalExpenses / salesDenominator * 100)
      : 0,
    salaryAndLcExpensePercentage: salesDenominator
      ? roundCurrency(salaryAndLcExpenses / salesDenominator * 100)
      : 0,
    collectionPercentage: salesDenominator
      ? roundCurrency(totalCollectedAmount / salesDenominator * 100)
      : 0,
    salesPercentage: Number.isFinite(annualTarget) && annualTarget !== 0
      ? roundCurrency(totalNetSales / annualTarget * 100)
      : 0,
    paymentPercentage: Number.isFinite(totalAmountDues) && totalAmountDues !== 0
      ? roundCurrency(totalPaymentAchievement / totalAmountDues * 100)
      : 0
  };
}
