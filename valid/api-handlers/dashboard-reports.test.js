import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addPaymentRows,
  buildReportOwnerMatch,
  filterDashboardOfficerRows,
  getActivityRoster,
  getLegacyPaymentFilter,
  getPeriodRange,
  invoicePipeline,
  legacyInvoicePipeline,
  normalizeReportPeriod,
  orderMatchesPeriod,
  paymentPipeline,
  priorSessionCondition
} from './dashboard-reports.js';
import { NON_SALES_CHALLAN_TYPES } from '../shared/salesChallans.js';

test('dashboard officer filtering expands supervisor selections and keeps SO selections exact', () => {
  const hierarchy = [
    { _id: 'rsm-1', role: 'RSM', officerCode: 'RSM-01' },
    { _id: 'asm-1', role: 'ASM', officerCode: 'ASM-01', rsmId: 'rsm-1' },
    { _id: 'so-1', role: 'SO', officerCode: 'SO-01', asmId: 'asm-1' },
    { _id: 'so-2', role: 'SO', officerCode: 'SO-02', asmId: 'other-asm' }
  ];
  const rows = hierarchy.map((officer) => ({
    officerId: officer._id,
    officerCode: officer.officerCode,
    hierarchyUserId: officer._id,
    role: officer.role,
    totalNetSales: officer._id === 'so-1' ? 100 : 10
  }));

  assert.deepEqual(
    filterDashboardOfficerRows(rows, 'asm-1', hierarchy).map((row) => row.officerId).sort(),
    ['asm-1', 'so-1']
  );
  assert.deepEqual(
    filterDashboardOfficerRows(rows, 'rsm-1', hierarchy).map((row) => row.officerId).sort(),
    ['asm-1', 'rsm-1', 'so-1']
  );
  assert.deepEqual(
    filterDashboardOfficerRows(rows, 'so-1', hierarchy).map((row) => row.officerId),
    ['so-1']
  );
});

test('dashboard officer filtering returns logistics users as their own report rows', () => {
  const hierarchy = [
    { _id: 'logistic-user', role: 'Logistic Officer', officerId: 'LOG-01', officerCode: 'LOG-01' },
    { _id: 'sales-user', role: 'SO', officerId: 'SO-01', officerCode: 'SO-01' }
  ];
  const rows = hierarchy.map((officer) => ({
    officerId: officer.officerId,
    officerCode: officer.officerCode,
    hierarchyUserId: officer._id,
    role: officer.role
  }));

  assert.deepEqual(
    filterDashboardOfficerRows(rows, 'LOG-01', hierarchy).map((row) => row.officerId),
    ['LOG-01']
  );
});

test('sales challan report counts separate sales from returns after validity filtering', () => {
  const pipeline = invoicePipeline({});
  const counts = pipeline.find((stage) => stage.$group).$group;
  const matchExpression = JSON.stringify(pipeline[0].$match);

  assert.deepEqual(counts.salesChallanCount, {
    $sum: {
      $cond: [
        { $in: ['$invoiceType', NON_SALES_CHALLAN_TYPES] },
        0,
        1
      ]
    }
  });
  assert.deepEqual(counts.returnChallanCount, {
    $sum: {
      $cond: [
        { $eq: ['$invoiceType', 'dealer_return'] },
        1,
        0
      ]
    }
  });
  assert.match(matchExpression, /cancel|void|delete|বাতিল/i);
});

test('payment summary pipeline resolves categories from legacy payment fields', () => {
  const pipeline = paymentPipeline({ date: { $gte: '2026-07-01' } });
  const serializedPipeline = JSON.stringify(pipeline);

  assert.match(serializedPipeline, /officePayment/);
  assert.match(serializedPipeline, /অফিস পেমেন্ট/);
  assert.match(serializedPipeline, /বেতন \/ Salary/);
  assert.match(serializedPipeline, /LC \/ খরচ/);
  assert.match(serializedPipeline, /company transfer/);
  assert.match(serializedPipeline, /অফিস\/ডিপো/);
  assert.match(serializedPipeline, /resolvedPaymentType/);
  for (const field of [
    'paymentType',
    'purpose',
    'category',
    'expenseType',
    'expenseCategory',
    'paymentPurpose',
    'transactionType',
    'type'
  ]) {
    assert.ok(serializedPipeline.includes(`$${field}`), `expected category matching for ${field}`);
  }
});

test('payment aggregation applies shared category precedence and blank-category defaults', () => {
  const pipeline = paymentPipeline({});
  const typeStage = pipeline.find((stage) => stage.$set?.resolvedPaymentType);
  const serializedTypeExpression = JSON.stringify(typeStage.$set.resolvedPaymentType);

  assert.match(serializedTypeExpression, /office_payment/);
  assert.match(serializedTypeExpression, /dealer_collection/);
  assert.match(serializedTypeExpression, /paymentType/);
  assert.match(serializedTypeExpression, /purpose/);
});

test('live payment summaries retain cash and non-cash totals within the selected scope', () => {
  const groups = new Map();
  addPaymentRows(groups, [
    { id: 'cash', date: '2026-10-01', officerId: 'SO-01', paymentType: 'dealer_collection', amount: 100, paymentMethod: 'cash' },
    { id: 'bank', date: '2026-10-01', officerId: 'SO-01', paymentType: 'dealer_collection', amount: 50, paymentMethod: 'bank' }
  ], {
    period: 'all',
    periodValue: 'ALL',
    periodRange: getPeriodRange('all', 'ALL'),
    beforePeriod: false,
    scope: { global: true }
  });

  const group = [...groups.values()][0];
  assert.equal(group.cashAmount, 100);
  assert.equal(group.nonCashAmount, 50);
  assert.match(JSON.stringify(legacyInvoicePipeline({})), /cashAmount/);
});

test('payment aggregation keeps both session filters and hierarchy owner scope', () => {
  const match = {
    $and: [
      { date: { $gte: '2026-07-01', $lt: '2027-01-01' } },
      { $or: [{ officerId: { $in: ['SO-01'] } }] }
    ]
  };
  const pipelineMatch = paymentPipeline(match)[0].$match;
  assert.ok(pipelineMatch.$and.includes(match.$and[0]));
  assert.ok(pipelineMatch.$and.includes(match.$and[1]));
});

test('dashboard reports accept inclusive date bounds for date ranges', () => {
  assert.deepEqual(
    getPeriodRange('date-range', '', '', '', '2025-01-01', '2025-01-01'),
    { start: '2025-01-01', end: '2025-01-02' }
  );
  assert.equal(getPeriodRange('date-range', '', '', '', '2025-02-01', '2025-01-31'), null);
});

test('live reports constrain legacy payment reads for calendar periods', () => {
  assert.deepEqual(getLegacyPaymentFilter('month', {
    start: '2026-03-01',
    end: '2026-04-01'
  }), {
    type: { $in: ['payments', 'payment', 'expenses', 'expense', 'vouchers', 'voucher'] },
    'data.date': { $gte: '2026-03-01', $lt: '2026-04-01' }
  });
  assert.deepEqual(getLegacyPaymentFilter('all', {
    start: '0001-01-01',
    end: '9999-12-31'
  }), {
    type: { $in: ['payments', 'payment', 'expenses', 'expense', 'vouchers', 'voucher'] }
  });
});

test('dashboard reports accept an all-session and all-month period', () => {
  assert.deepEqual(getPeriodRange('all', 'ALL'), {
    start: '0001-01-01',
    end: '9999-12-31'
  });
});

test('order KPI rows follow the selected session and session range, with date fallback for legacy orders', () => {
  const sessionRange = getPeriodRange('session', 'জুলাই - ডিসেম্বর 2026');
  const selectedOrder = {
    session: 'July-December 2026',
    date: '2026-03-15'
  };
  const otherSessionOrder = {
    session: 'January-June 2026',
    date: '2026-10-15'
  };
  const sessionlessOrder = { date: '2026-10-15' };

  assert.equal(orderMatchesPeriod(selectedOrder, 'session', 'জুলাই - ডিসেম্বর 2026', sessionRange), true);
  assert.equal(orderMatchesPeriod(otherSessionOrder, 'session', 'জুলাই - ডিসেম্বর 2026', sessionRange), false);
  assert.equal(orderMatchesPeriod(sessionlessOrder, 'session', 'জুলাই - ডিসেম্বর 2026', sessionRange), true);

  const range = getPeriodRange('session-range', '', 'জানুয়ারি - জুন 2026', 'জুলাই - ডিসেম্বর 2026');
  assert.equal(orderMatchesPeriod({ session: 'জুলাই - ডিসেম্বর 2026' }, 'session-range', '', range), true);
  assert.equal(orderMatchesPeriod({ session: 'জানুয়ারি - জুন 2025' }, 'session-range', '', range), false);
});

test('session-range payment summaries include session-tagged rows without a transaction date', () => {
  const groups = new Map();
  addPaymentRows(groups, [{
    session: 'জুলাই - ডিসেম্বর 2026',
    officerId: 'SO-01',
    paymentType: 'LC / খরচ',
    amount: 75
  }], {
    period: 'session-range',
    periodValue: '',
    periodRange: getPeriodRange('session-range', '', 'জানুয়ারি - জুন 2026', 'জুলাই - ডিসেম্বর 2026'),
    beforePeriod: false,
    scope: { global: true }
  });

  assert.equal([...groups.values()][0].lc, 75);
});

test('all-session and all-month labels normalize to an unfiltered report period', () => {
  assert.deepEqual(normalizeReportPeriod('session', 'সকল সেশন'), {
    period: 'all',
    value: 'ALL'
  });
  assert.deepEqual(normalizeReportPeriod('month', 'সকল মাস'), {
    period: 'all',
    value: 'ALL'
  });
  assert.deepEqual(normalizeReportPeriod('month', 'October 2026'), {
    period: 'month',
    value: 'October 2026'
  });
});

test('session-prior queries follow explicit session keys and only date-fallback legacy rows', () => {
  const condition = priorSessionCondition('জানুয়ারি - জুন 2027');
  const priorSessions = condition.$or[0].session.$in;

  assert.ok(priorSessions.includes('জুলাই - ডিসেম্বর 2026'));
  assert.ok(priorSessions.includes('July-December 2026'));
  assert.equal(priorSessions.includes('জানুয়ারি - জুন 2027'), false);
  assert.deepEqual(condition.$or[1], {
    $and: [
      { session: { $in: ['', null, 'সেশন নির্ধারিত নয়'] } },
      { date: { $lt: '2027-01-01' } }
    ]
  });
});

test('owner filters include dealer-assigned invoices only when their officer identity is absent', () => {
  const scope = {
    global: false,
    officerIds: new Set(['OFF-1']),
    officerCodes: new Set(['SO-01']),
    officerNames: new Set(['Officer One'])
  };
  const match = buildReportOwnerMatch(scope, ['DL-1']);
  const dealerFallback = match.$or.find((condition) => condition.dealerId);

  assert.deepEqual(dealerFallback, {
    officerId: { $in: ['', null] },
    officerCode: { $in: ['', null] },
    officerName: { $in: ['', null] },
    userId: { $in: ['', null] },
    officerUserId: { $in: ['', null] },
    employeeId: { $in: ['', null] },
    dealerId: { $in: ['DL-1'] }
  });
});

test('invoice and payment report pipelines fill missing officer identity from the dealer assignment', () => {
  const invoiceStages = legacyInvoicePipeline({});
  const invoiceOwnerStage = invoiceStages.find((stage) => stage.$set?.reportOfficerCode);
  const invoiceGroup = invoiceStages.find((stage) => stage.$group);
  const paymentStages = paymentPipeline({});
  const paymentOwnerStage = paymentStages.find((stage) => stage.$set?.reportOfficerCode);

  assert.ok(JSON.stringify(invoiceOwnerStage).includes('$dealerProfile.officerCode'));
  assert.equal(invoiceGroup.$group._id.officerCode, '$reportOfficerCode');
  assert.ok(JSON.stringify(paymentOwnerStage).includes('$dealerProfile.officerCode'));
  assert.ok(JSON.stringify(paymentOwnerStage).includes('$dealerProfile.soId'));
});

test('invoice aggregation excludes cancelled records without mutating their source data', () => {
  const stages = legacyInvoicePipeline({});
  const validity = JSON.stringify(stages.find((stage) => (
    stage.$match?.$and?.some((condition) => condition.invoiceType)
  )));

  assert.match(validity, /invoiceType/);
  assert.match(validity, /isCancelled/);
  assert.match(validity, /cancelledAt/);
  assert.match(JSON.stringify(stages), /cancel|void|delete/i);
});

test('payment aggregation supports totalAmount and named expense amount fields', () => {
  const pipeline = paymentPipeline({});
  const serializedPipeline = JSON.stringify(pipeline);

  assert.match(serializedPipeline, /totalAmount/);
  assert.match(serializedPipeline, /officePayment/);
  assert.match(serializedPipeline, /officePay/);
  assert.match(serializedPipeline, /fare/);
  assert.match(serializedPipeline, /salary/);
  assert.match(serializedPipeline, /lc_commission/);
});

test('master payment aggregation resolves Fare aliases, amount fallbacks, and owner aliases', () => {
  const pipeline = paymentPipeline({});
  const serializedPipeline = JSON.stringify(pipeline);
  for (const field of ['travelFare', 'journey', 'ta', 'যাতায়াত', 'ফেয়ার', 'employeeId', 'createdBy']) {
    assert.ok(serializedPipeline.includes(field), `expected Fare support for ${field}`);
  }

  const groups = new Map();
  addPaymentRows(groups, [
    { id: 'p-1', employeeId: 'SO-01', paymentType: 'travelFare', amount: 100 },
    { id: 'p-2', createdBy: 'SO-01', travelFare: '75' },
    { id: 'p-3', officerId: 'SO-01', paymentType: 'ফেয়ার', amount: 'invalid', fare: '20' }
  ], {
    period: 'all',
    periodValue: 'ALL',
    periodRange: getPeriodRange('all', 'ALL'),
    beforePeriod: false,
    scope: { global: true }
  });

  assert.equal([...groups.values()].reduce((sum, group) => sum + group.fare, 0), 195);
});

test('legacy dashboard reports group case-variant Fare and L/C amount fields into total expense categories', () => {
  const groups = new Map();
  const rows = [
    { session: 'জুলাই - ডিসেম্বর ২০২৬', officerId: 'SO-01', Fare: '100' },
    { session: 'জুলাই - ডিসেম্বর ২০২৬', officerId: 'SO-01', paymentAndExpense: { FARE: '25' } },
    { session: 'জুলাই - ডিসেম্বর ২০২৬', officerId: 'SO-01', LC: '300' },
    { session: 'জুলাই - ডিসেম্বর ২০২৬', officerId: 'SO-01', paymentAndExpense: { 'l/c': '50' } }
  ];

  addPaymentRows(groups, rows, {
    period: 'all',
    periodValue: 'ALL',
    periodRange: getPeriodRange('all', 'ALL'),
    beforePeriod: false,
    scope: { global: true }
  });

  const summary = [...groups.values()][0];
  assert.equal(summary.fare, 125);
  assert.equal(summary.lc, 350);
  assert.equal(summary.collection, undefined);

  const serializedPipeline = JSON.stringify(paymentPipeline({}));
  for (const field of ['Fare', 'FARE', 'LC', 'L/C', 'l_c']) {
    assert.ok(serializedPipeline.includes(field), `expected amount-field aggregation for ${field}`);
  }
});

test('legacy invoice pipeline reads scoped legacy records without overlapping typed invoices', () => {
  const pipeline = legacyInvoicePipeline({
    $and: [
      { date: { $gte: '2026-07-01', $lt: '2027-01-01' } },
      { $or: [{ officerId: { $in: ['SO-01'] } }] }
    ]
  }, {}, ['INV-1']);
  const match = pipeline[0].$match;

  assert.equal(match.type, 'invoices');
  assert.deepEqual(match.$and[0]['data.date'], {
    $gte: '2026-07-01',
    $lt: '2027-01-01'
  });
  assert.deepEqual(match.$and[1].$or[0]['data.officerId'], { $in: ['SO-01'] });
  assert.deepEqual(match.$nor, [
    { 'data.id': { $in: ['INV-1'] } },
    { 'data.invoiceNo': { $in: ['INV-1'] } }
  ]);
  assert.deepEqual(pipeline[1], { $replaceRoot: { newRoot: '$data' } });
});

test('activity owners can populate a missing master roster without losing their identity', () => {
  assert.deepEqual(getActivityRoster([{
    _id: {
      officerId: 'OFF-01',
      officerCode: 'so-01',
      officerName: 'Sales Officer'
    }
  }]), [{
    id: 'OFF-01',
    officerId: 'OFF-01',
    code: 'SO-01',
    officerCode: 'so-01',
    name: 'Sales Officer',
    officerName: 'Sales Officer'
  }]);
});

test('raw order activity rows can populate the officer master roster', () => {
  assert.deepEqual(getActivityRoster([{
    officerId: 'OFF-02',
    officerCode: 'SO-02',
    officerName: 'Order Officer'
  }]), [{
    id: 'OFF-02',
    officerId: 'OFF-02',
    code: 'SO-02',
    officerCode: 'SO-02',
    name: 'Order Officer',
    officerName: 'Order Officer'
  }]);
});

test('all-session legacy expenses without a date are included, but not treated as prior payments', () => {
  const groups = new Map();
  const rows = [{
    session: 'জুলাই - ডিসেম্বর ২০২৬',
    officerId: 'SO-01',
    paymentType: 'L/C',
    amount: 125
  }];
  const options = {
    period: 'all',
    periodValue: 'ALL',
    periodRange: getPeriodRange('all', 'ALL'),
    scope: { global: true }
  };

  addPaymentRows(groups, rows, { ...options, beforePeriod: false });
  assert.equal([...groups.values()][0].lc, 125);
  addPaymentRows(new Map(), rows, { ...options, beforePeriod: true });
  assert.equal(groups.size, 1);
});

test('legacy payment rows classify amount aliases and standalone expense fields', () => {
  const groups = new Map();
  addPaymentRows(groups, [
    { session: 'জুলাই - ডিসেম্বর ২০২৬', officerId: 'SO-01', paymentType: 'L/C', totalAmount: 125 },
    { session: 'জুলাই - ডিসেম্বর ২০২৬', officerId: 'SO-01', officePayment: 30 },
    { session: 'জুলাই - ডিসেম্বর ২০২৬', officerId: 'SO-01', fare: 45 },
    { session: 'জুলাই - ডিসেম্বর ২০২৬', officerId: 'SO-01', salary: 60 }
  ], {
    period: 'all',
    periodValue: 'ALL',
    periodRange: getPeriodRange('all', 'ALL'),
    beforePeriod: false,
    scope: { global: true }
  });

  const summary = [...groups.values()][0];
  assert.equal(summary.lc, 125);
  assert.equal(summary.officePayment, 30);
  assert.equal(summary.fare, 45);
  assert.equal(summary.salary, 60);
});

test('legacy dashboard payment aggregation includes office, salary, and LC display fields', () => {
  const groups = new Map();
  addPaymentRows(groups, [
    { session: 'জুলাই - ডিসেম্বর ২০২৬', officerId: 'SO-01', 'অফিস পেমেন্ট': '30' },
    { session: 'জুলাই - ডিসেম্বর ২০২৬', officerId: 'SO-01', 'বেতন / Salary': '60' },
    { session: 'জুলাই - ডিসেম্বর ২০২৬', officerId: 'SO-01', 'LC / খরচ': '90' }
  ], {
    period: 'all',
    periodValue: 'ALL',
    periodRange: getPeriodRange('all', 'ALL'),
    beforePeriod: false,
    scope: { global: true }
  });

  const summary = [...groups.values()][0];
  assert.equal(summary.officePayment, 30);
  assert.equal(summary.salary, 60);
  assert.equal(summary.lc, 90);
});

test('session-prior legacy payments use the explicit session instead of a conflicting date', () => {
  const groups = new Map();
  const range = getPeriodRange('session', 'জানুয়ারি - জুন 2027');
  addPaymentRows(groups, [
    {
      id: 'prior-session',
      session: 'জুলাই - ডিসেম্বর 2026',
      date: '2027-01-03',
      officerId: 'SO-01',
      dealerId: 'DL-1',
      paymentType: 'dealer_collection',
      amount: 100
    },
    {
      id: 'current-session',
      session: 'জানুয়ারি - জুন 2027',
      date: '2026-10-12',
      officerId: 'SO-01',
      dealerId: 'DL-1',
      paymentType: 'dealer_collection',
      amount: 200
    }
  ], {
    period: 'session',
    periodValue: 'জানুয়ারি - জুন 2027',
    periodRange: range,
    beforePeriod: true,
    scope: { global: true }
  });

  assert.equal([...groups.values()][0].officePayment, 100);
  assert.equal([...groups.values()][0].collection, undefined);
});

test('approved dealer collection and office payment aliases share one deduplicated report total', () => {
  const groups = new Map();
  addPaymentRows(groups, [
    {
      id: 'PAY-1',
      reference: 'APR-1',
      date: '2026-10-12',
      session: 'জুলাই - ডিসেম্বর 2026',
      dealerId: 'DL-1',
      officerId: 'SO-01',
      paymentType: 'dealer_collection',
      amount: 100
    },
    {
      id: 'PAY-2',
      reference: 'APR-1',
      date: '2026-10-12',
      session: 'জুলাই - ডিসেম্বর 2026',
      dealerId: 'DL-1',
      officerId: 'SO-01',
      paymentType: 'office_payment',
      amount: 100
    }
  ], {
    period: 'all',
    periodValue: 'ALL',
    periodRange: getPeriodRange('all', 'ALL'),
    beforePeriod: false,
    scope: { global: true }
  });

  const summary = [...groups.values()][0];
  assert.equal(summary.officePayment, 100);
  assert.equal(summary.collection, undefined);
});
