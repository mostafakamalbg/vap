import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateOfficerFinancials, filterOfficerRecordsByPeriod } from './officerFinancials.js';

test('officer summary deducts return invoices and classifies payment categories', () => {
  const summary = calculateOfficerFinancials({
    invoices: [
      { invoiceType: 'regular', grandTotal: 15800, paidAmount: 2000 },
      { invoiceType: 'dealer_return', grandTotal: 6420 }
    ],
    payments: [
      { paymentType: 'dealer_collection', amount: 1000 },
      { paymentType: 'company_transfer', amount: 500 },
      { paymentType: 'office_pay', amount: 100 },
      { paymentType: 'salary', amount: 200 },
      { paymentType: 'vehicle_rent', amount: 300 },
      { paymentType: 'lc_commission', amount: 400 },
      { paymentType: 'dealer_collection', amount: 900, sourceInvoiceId: 'inv-1' }
    ],
    salesTarget: 10000,
    annualSalesTarget: 20000,
    lastSessionDue: 2000
  });

  assert.equal(summary.totalNetSales, 9380);
  assert.equal(summary.totalReceivedAmount, 4500);
  assert.equal(summary.paymentAndExpense.officePayment, 1600);
  assert.equal(summary.paymentAndExpense.fare, 300);
  assert.equal(summary.paymentAndExpense.salary, 200);
  assert.equal(summary.paymentAndExpense.lc, 400);
  assert.equal(summary.totalAmountDues, 6880);
  assert.equal(summary.totalSalesDues, -1380);
  assert.equal(summary.totalExpenses, 2500);
  assert.equal(summary.totalPaymentAchievement, 2500);
  assert.equal(summary.totalOfficePayment, 1900);
  assert.equal(summary.totalExpense, 600);
  assert.equal(summary.paymentAchievementExceedsExpense, true);
  assert.equal(summary.salaryAndLcExpenses, 600);
  assert.equal(summary.adjustedPaymentAmount, 1900);
  assert.equal(summary.totalCollectedAmount, 3000);
  assert.equal(summary.expensePercentage, 27);
  assert.equal(summary.salaryAndLcExpensePercentage, 6);
  assert.equal(summary.collectionPercentage, 32);
  assert.equal(summary.salesPercentage, 47);
  assert.equal(summary.paymentPercentage, 36);
});

test('approved dealer collections fold into office payments and duplicate representations count once', () => {
  const summary = calculateOfficerFinancials({
    payments: [
      {
        id: 'PAY-1',
        reference: 'APR-1',
        date: '2026-10-12',
        dealerId: 'DL-1',
        paymentType: 'dealer_collection',
        amount: 100
      },
      {
        id: 'PAY-2',
        reference: 'APR-1',
        date: '2026-10-12',
        dealerId: 'DL-1',
        paymentType: 'office_payment',
        amount: 100
      }
    ]
  });

  assert.equal(summary.paymentAndExpense.officePayment, 100);
  assert.equal(summary.totalReceivedAmount, 100);
  assert.equal(summary.totalCollectedAmount, 100);
});

test('officer summary combines legacy company, office and depot categories as office payment', () => {
  const summary = calculateOfficerFinancials({
    payments: [
      { paymentType: 'Office Pay', amount: 100 },
      { paymentType: 'Depot', amount: 40 },
      { paymentType: 'অফিস / ডিপো', amount: 60 },
      { paymentType: 'অফিস   /   ডিপো', amount: 20 },
      { purpose: 'Depot', amount: 10 },
      { category: 'office_depot', amount: 12 },
      { expenseType: 'অফিস ও ডিপো', amount: 13 },
      { type: 'Depot', amount: 14 },
      { paymentType: 'কোম্পানিতে টাকা পাঠানো', amount: 80 }
    ]
  });

  assert.equal(summary.paymentAndExpense.officePayment, 349);
  assert.equal(summary.totalReceivedAmount, 349);
  assert.equal(summary.totalExpenses, 349);
});

test('officer summary includes Fare aliases and named amount fallbacks in expenses and totals', () => {
  const summary = calculateOfficerFinancials({
    payments: [
      { paymentType: 'travelFare', amount: 100 },
      { purpose: 'journey', totalAmount: 50 },
      { ভাড়া: '25' },
      { paymentType: 'FARE', amount: 'invalid' }
    ]
  });

  assert.equal(summary.paymentAndExpense.fare, 175);
  assert.equal(summary.totalExpenses, 175);
  assert.equal(summary.totalReceivedAmount, 175);
});

test('officer summary combines case-variant Fare and L/C fields in total expenses', () => {
  const summary = calculateOfficerFinancials({
    payments: [
      { Fare: '100' },
      { paymentAndExpense: { FARE: '25' } },
      { LC: '300' },
      { paymentAndExpense: { 'l/c': '50' } },
      { paymentType: 'LC', amount: 'invalid', l_c: '20' }
    ]
  });

  assert.equal(summary.paymentAndExpense.fare, 125);
  assert.equal(summary.paymentAndExpense.lc, 370);
  assert.equal(summary.totalExpenses, 495);
  assert.equal(summary.totalReceivedAmount, 495);
});

test('performance percentages use net sales, annual target, payment, expense, and due', () => {
  const summary = calculateOfficerFinancials({
    invoices: [{ invoiceType: 'regular', grandTotal: 500 }],
    payments: [
      { category: 'dealer_collection', amount: 100 },
      { paymentType: 'office_payment', amount: 50 },
      { paymentType: 'vehicle_rent', amount: 10 },
      { paymentType: 'salary', amount: 20 },
      { paymentType: 'lc_commission', amount: 20 }
    ],
    salesTarget: 250,
    annualSalesTarget: 1000,
    lastSessionDue: 500
  });

  assert.equal(summary.totalNetSales, 500);
  assert.equal(summary.annualSalesTarget, 1000);
  assert.equal(summary.totalAmountDues, 800);
  assert.equal(summary.totalOfficePayment, 160);
  assert.equal(summary.totalExpense, 40);
  assert.equal(summary.salesPercentage, 50);
  assert.equal(summary.paymentPercentage, 25);
});

test('performance percentages are zero when their denominator is zero or missing', () => {
  const zeroReceivable = calculateOfficerFinancials({
    invoices: [{ invoiceType: 'regular', grandTotal: 20 }],
    payments: [{ category: 'dealer_collection', amount: 20 }],
    annualSalesTarget: 0
  });
  const zeroDue = calculateOfficerFinancials({
    invoices: [{ invoiceType: 'regular', grandTotal: 20 }],
    payments: [{ paymentType: 'dealer_collection', amount: 100 }],
    lastSessionDue: 80
  });

  assert.equal(zeroReceivable.paymentPercentage, 0);
  assert.equal(zeroReceivable.salesPercentage, 0);
  assert.equal(zeroDue.paymentPercentage, 0);
  assert.equal(zeroReceivable.collectionPercentage, 100);
  assert.equal(zeroReceivable.salaryAndLcExpensePercentage, 0);
  assert.equal(zeroReceivable.totalExpense, 0);
  assert.equal(zeroReceivable.paymentAchievementExceedsExpense, true);
});

test('session collection and expense percentages use each selected session net sales', () => {
  const invoices = [
    { id: 'a-sale', invoiceType: 'regular', grandTotal: 200, session: 'জুলাই - ডিসেম্বর 2026' },
    { id: 'b-sale', invoiceType: 'regular', grandTotal: 100, session: 'জানুয়ারি - জুন 2027' }
  ];
  const payments = [
    { session: 'জুলাই - ডিসেম্বর 2026', paymentType: 'dealer_collection', amount: 40 },
    { session: 'জুলাই - ডিসেম্বর 2026', paymentType: 'office_payment', amount: 15 },
    { session: 'জুলাই - ডিসেম্বর 2026', paymentType: 'vehicle_rent', amount: 5 },
    { session: 'জুলাই - ডিসেম্বর 2026', paymentType: 'salary', amount: 10 },
    { session: 'জুলাই - ডিসেম্বর 2026', paymentType: 'lc_commission', amount: 20 },
    { session: 'জানুয়ারি - জুন 2027', paymentType: 'dealer_collection', amount: 20 },
    { session: 'জানুয়ারি - জুন 2027', paymentType: 'office_payment', amount: 10 }
  ];
  const firstSession = calculateOfficerFinancials({
    invoices: filterOfficerRecordsByPeriod(invoices, { session: 'জুলাই - ডিসেম্বর 2026' }),
    payments: filterOfficerRecordsByPeriod(payments, { session: 'জুলাই - ডিসেম্বর 2026' })
  });
  const nextSession = calculateOfficerFinancials({
    invoices: filterOfficerRecordsByPeriod(invoices, { session: 'জানুয়ারি - জুন 2027' }),
    payments: filterOfficerRecordsByPeriod(payments, { session: 'জানুয়ারি - জুন 2027' })
  });

  assert.equal(firstSession.collectionPercentage, 20);
  assert.equal(firstSession.expensePercentage, 45);
  assert.equal(firstSession.salaryAndLcExpensePercentage, 15);
  assert.equal(firstSession.totalPaymentAchievement, 90);
  assert.equal(firstSession.totalOfficePayment, 60);
  assert.equal(firstSession.totalExpense, 30);
  assert.equal(firstSession.paymentAchievementExceedsExpense, true);
  assert.equal(firstSession.adjustedPaymentAmount, 60);
  assert.equal(nextSession.collectionPercentage, 20);
  assert.equal(nextSession.expensePercentage, 30);
  assert.equal(nextSession.salaryAndLcExpensePercentage, 0);
  assert.equal(nextSession.totalPaymentAchievement, 30);
  assert.equal(nextSession.totalOfficePayment, 30);
  assert.equal(nextSession.totalExpense, 0);
  assert.equal(nextSession.paymentAchievementExceedsExpense, true);
  assert.equal(nextSession.adjustedPaymentAmount, 30);
});

test('payment breakdown and office-payment summary use their specified totals', () => {
  const summary = calculateOfficerFinancials({
    payments: [
      { paymentType: 'office_payment', amount: 20000 },
      { paymentType: 'vehicle_rent', amount: 71010 },
      { paymentType: 'salary', amount: 75510 },
      { paymentType: 'lc_commission', amount: 0 }
    ]
  });

  assert.equal(summary.totalPaymentAchievement, 166520);
  assert.equal(summary.totalOfficePayment, 91010);
  assert.equal(summary.totalExpense, 75510);
});

test('payment totals default missing and invalid amount fields to zero', () => {
  const summary = calculateOfficerFinancials({
    payments: [
      { paymentType: 'office_payment', amount: null, totalAmount: undefined },
      { paymentType: 'vehicle_rent', amount: undefined },
      { paymentType: 'salary', amount: 'invalid' },
      { paymentType: 'lc_commission', amount: null }
    ]
  });

  assert.deepEqual(summary.paymentAndExpense, {
    officePayment: 0,
    fare: 0,
    salary: 0,
    lc: 0
  });
  assert.equal(summary.totalPaymentAchievement, 0);
  assert.equal(summary.totalOfficePayment, 0);
  assert.equal(summary.totalExpense, 0);
  assert.equal(Number.isNaN(summary.totalReceivedAmount), false);
});

test('unknown payment categories are not silently counted as dealer collections', () => {
  const summary = calculateOfficerFinancials({
    payments: [
      { paymentType: 'unrecognized category', amount: 500 },
      { category: 'unrecognized category', amount: 250 }
    ]
  });

  assert.equal(summary.totalReceivedAmount, 0);
});

test('period filtering does not mix months or sessions', () => {
  const records = [
    { date: '2026-10-12', session: 'জুলাই - ডিসেম্বর 2026' },
    { date: '2027-01-03', session: 'জানুয়ারি - জুন 2027' },
    { date: '', session: 'জুলাই - ডিসেম্বর 2026' }
  ];
  assert.deepEqual(filterOfficerRecordsByPeriod(records, {
    session: 'জুলাই - ডিসেম্বর 2026',
    month: '2026-10'
  }), [records[0]]);
  assert.deepEqual(filterOfficerRecordsByPeriod(records, {
    session: 'জুলাই - ডিসেম্বর 2026'
  }), [records[0], records[2]]);
  assert.deepEqual(filterOfficerRecordsByPeriod(records, {
    session: 'জানুয়ারি - জুন 2027',
    month: '2026-10'
  }), []);
  assert.deepEqual(filterOfficerRecordsByPeriod(records, {
    session: 'January-June 2027',
    date: '2027-01-03'
  }), [records[1]]);
});

test('an explicit session takes precedence over a conflicting transaction date', () => {
  const records = [
    { date: '2027-01-03', session: 'জুলাই - ডিসেম্বর 2026' },
    { date: '2026-10-12', session: 'জানুয়ারি - জুন 2027' }
  ];

  assert.deepEqual(filterOfficerRecordsByPeriod(records, {
    session: 'জুলাই - ডিসেম্বর 2026'
  }), [records[0]]);
});

test('session code filters handle stored codes and legacy unset sessions by date', () => {
  const records = [
    { date: '2027-01-03', session: 'জানুয়ারি - জুন 2027', sessionCode: '2027-H1' },
    { date: '2027-06-30', session: 'সেশন নির্ধারিত নয়' },
    { date: '2027-07-01', session: 'সেশন নির্ধারিত নয়' }
  ];
  assert.deepEqual(filterOfficerRecordsByPeriod(records, { session: 'JAN-JUN-2027' }), [
    records[0],
    records[1]
  ]);
});
