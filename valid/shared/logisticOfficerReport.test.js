import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getAssignedLogisticDepotId,
  getLogisticOfficerReport
} from './logisticOfficerReport.js';

const depotOfficers = [
  {
    id: 'so-rangpur',
    role: 'SO',
    officerCode: 'SO-01',
    officerName: 'রংপুর অফিসার',
    depotId: 'rangpur',
    salesTargets: {
      'জুলাই - ডিসেম্বর 2026': 1000,
      'জানুয়ারি - জুন 2027': 2000
    }
  },
  {
    id: 'so-dhaka',
    role: 'SO',
    officerCode: 'SO-02',
    officerName: 'ঢাকা অফিসার',
    depotId: 'dhaka',
    salesTargets: {
      'জুলাই - ডিসেম্বর 2026': 9000,
      'জানুয়ারি - জুন 2027': 9000
    }
  }
];

const depotInvoices = [
  {
    id: 'sale-2026',
    depotId: 'rangpur',
    invoiceType: 'regular',
    date: '2026-10-10',
    session: 'জুলাই - ডিসেম্বর 2026',
    officerId: 'so-rangpur',
    dealerId: 'dealer-rangpur',
    totalAmount: 500,
    paidAmount: 50
  },
  {
    id: 'return-2026',
    depotId: 'rangpur',
    invoiceType: 'dealer_return',
    date: '2026-11-10',
    session: 'জুলাই - ডিসেম্বর 2026',
    officerId: 'so-rangpur',
    dealerId: 'dealer-rangpur',
    totalAmount: 100
  },
  {
    id: 'sale-2027',
    depotId: 'rangpur',
    invoiceType: 'regular',
    date: '2027-01-15',
    session: 'জানুয়ারি - জুন 2027',
    officerId: 'so-rangpur',
    dealerId: 'dealer-rangpur',
    totalAmount: 200,
    paidAmount: 20
  },
  {
    id: 'other-depot-sale',
    depotId: 'dhaka',
    invoiceType: 'regular',
    date: '2026-10-12',
    session: 'জুলাই - ডিসেম্বর 2026',
    officerId: 'so-dhaka',
    dealerId: 'dealer-dhaka',
    totalAmount: 9000,
    paidAmount: 9000
  }
];

const depotPayments = [
  { id: 'office', depotId: 'rangpur', date: '2026-10-11', officerId: 'so-rangpur', dealerId: 'dealer-rangpur', paymentType: 'office_payment', amount: 70 },
  { id: 'fare', depotId: 'rangpur', date: '2026-10-11', officerId: 'so-rangpur', dealerId: 'dealer-rangpur', paymentType: 'vehicle_rent', amount: 25 },
  { id: 'salary', depotId: 'rangpur', date: '2026-10-11', officerId: 'so-rangpur', dealerId: 'dealer-rangpur', paymentType: 'salary', amount: 10 },
  { id: 'lc', depotId: 'rangpur', date: '2026-10-11', officerId: 'so-rangpur', dealerId: 'dealer-rangpur', paymentType: 'lc_commission', amount: 5 },
  { id: 'other-depot-payment', depotId: 'dhaka', date: '2026-10-11', officerId: 'so-dhaka', dealerId: 'dealer-dhaka', paymentType: 'office_payment', amount: 9000 }
];

const depotDealers = [
  {
    id: 'dealer-rangpur',
    depotId: 'rangpur',
    shopName: 'রংপুর ডিলার',
    assignedOfficerId: 'so-rangpur',
    openingDue: 100,
    previousDue: 100
  },
  { id: 'dealer-dhaka', depotId: 'dhaka', shopName: 'ঢাকা ডিলার', assignedOfficerId: 'so-dhaka' }
];

test('assigned logistic depot never falls back to the selectable/default depot', () => {
  assert.equal(getAssignedLogisticDepotId({
    depotId: 'dhaka',
    selectedDepotId: 'rangpur'
  }), 'dhaka');
  assert.equal(getAssignedLogisticDepotId({ selectedDepotId: 'rangpur' }), '');
  assert.equal(getAssignedLogisticDepotId({ depotIds: ['rangpur'] }), '');
  assert.equal(getAssignedLogisticDepotId({ depot: { id: 'rangpur' } }), '');
});

test('logistic report totals and targets are scoped to assigned depot', () => {
  const report = getLogisticOfficerReport({
    depotId: 'rangpur',
    invoices: depotInvoices,
    payments: depotPayments,
    officers: depotOfficers,
    dealers: depotDealers
  });

  assert.deepEqual(report.summary, {
    salesAmount: 700,
    returnAmount: 100,
    totalNetSales: 600,
    totalAmountDues: 520,
    salesChallanCount: 2,
    returnChallanCount: 1,
    officePayment: 70,
    fare: 25,
    salary: 10,
    lc: 5,
    totalExpenses: 110,
    totalOfficePayment: 95,
    totalExpense: 15,
    totalReceivedAmount: 180,
    previousPlusNetSales: 700,
    target: 3000,
    annualSalesTarget: 3000,
    salesPercentage: 20,
    paymentPercentage: 21
  });
  assert.deepEqual(report.targetSummaries, [
    {
      key: 'julyDecember2026',
      label: 'জুলাই-ডিসেম্বর ২০২৬ টার্গেট ও অর্জন',
      target: 1000,
      achievement: 400
    },
    {
      key: 'januaryJune2027',
      label: 'জানুয়ারি-জুন ২০২৭ টার্গেট ও অর্জন',
      target: 2000,
      achievement: 200
    },
    {
      key: 'annual2026-27',
      label: 'বাৎসরিক সেলস টার্গেট ও অর্জন (২০২৬-২৭)',
      target: 3000,
      achievement: 600
    }
  ]);
  assert.equal(report.invoices.some((invoice) => invoice.depotId === 'dhaka'), false);
  assert.equal(report.payments.some((payment) => payment.depotId === 'dhaka'), false);
  assert.equal(report.dealerOptions.some((dealer) => dealer.key === 'dealer-dhaka'), false);
});

test('officer, dealer, and session filters further narrow depot-only report totals', () => {
  const report = getLogisticOfficerReport({
    depotId: 'rangpur',
    invoices: depotInvoices,
    payments: depotPayments,
    officers: depotOfficers,
    dealers: depotDealers,
    period: 'session',
    value: 'জুলাই - ডিসেম্বর 2026',
    selectedOfficer: 'so-rangpur',
    selectedDealer: 'dealer-rangpur'
  });

  assert.equal(report.summary.salesAmount, 500);
  assert.equal(report.summary.returnAmount, 100);
  assert.equal(report.summary.totalNetSales, 400);
  assert.equal(report.summary.officePayment, 70);
  assert.equal(report.summary.totalExpenses, 110);
  assert.equal(report.summary.target, 1000);
  assert.deepEqual(report.targetSummaries.map(({ target, achievement }) => [target, achievement]), [
    [1000, 400],
    [2000, 200],
    [3000, 600]
  ]);
  assert.deepEqual(report.invoices.map((invoice) => invoice.id), ['sale-2026', 'return-2026']);
});

test('missing or invalid depot returns zeroed reports instead of company totals', () => {
  const report = getLogisticOfficerReport({
    depotId: '',
    invoices: depotInvoices,
    payments: depotPayments,
    officers: depotOfficers,
    dealers: depotDealers
  });

  assert.deepEqual(report.invoices, []);
  assert.deepEqual(report.payments, []);
  assert.equal(report.summary.salesAmount, 0);
  assert.equal(report.summary.totalReceivedAmount, 0);
  assert.deepEqual(report.targetSummaries.map(({ target, achievement }) => [target, achievement]), [
    [0, 0],
    [0, 0],
    [0, 0]
  ]);
});
