import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getAgreementSessionRange,
  getSalesAgreementMetrics,
  getSalesAgreementMetricsByAgreement,
  getUnmatchedAgreementDealerReferences,
  matchesAgreementSessionFilter
} from './salesAgreementMetrics.js';

test('agreement ranges support short codes and legacy Bengali labels', () => {
  assert.deepEqual(getAgreementSessionRange({
    date: '2027-01-15',
    sessionStartCode: '2027-H1',
    sessionEndCode: '2027-H2'
  }), {
    start: '2027-01-15',
    end: '2028-01-01'
  });
  assert.deepEqual(getAgreementSessionRange({
    date: '2027-01-01',
    sessionStart: 'জানুয়ারি - জুন ২০২৭',
    sessionEnd: 'জুলাই - ডিসেম্বর ২০২৭'
  }), {
    start: '2027-01-01',
    end: '2028-01-01'
  });
  assert.deepEqual(getAgreementSessionRange({
    date: '2026-10-01',
    sessionStartCode: '2027-H1',
    sessionEndCode: '2027-H2'
  }), {
    start: '2026-10-01',
    end: '2028-01-01'
  });
  assert.deepEqual(getAgreementSessionRange({
    date: '2027-01-01',
    sessionStartCode: 'legacy-code',
    sessionStart: 'জানুয়ারি - জুন ২০২৭',
    sessionEndCode: 'invalid-code',
    sessionEnd: 'জুলাই - ডিসেম্বর ২০২৭'
  }), {
    start: '2027-01-01',
    end: '2028-01-01'
  });
});

test('all sessions and short-code filters retain agreements with legacy ranges', () => {
  const agreement = {
    date: '2027-01-01',
    sessionStart: 'জানুয়ারি - জুন ২০২৭',
    sessionEnd: 'জুলাই - ডিসেম্বর ২০২৭'
  };
  assert.equal(matchesAgreementSessionFilter(agreement, 'ALL'), true);
  assert.equal(matchesAgreementSessionFilter(agreement, '2027-H1'), true);
  assert.equal(matchesAgreementSessionFilter(agreement, '2028-H1'), false);
});

test('agreement metrics include legacy/date-only records and recover zero primary amounts', () => {
  const agreement = {
    dealerId: 'dealer-1',
    dealerCode: 'DLR-1',
    dealerName: 'Dealer One',
    date: '2027-01-01',
    sessionStartCode: '2027-H1',
    sessionEndCode: '2027-H1',
    annualSalesTarget: 3000
  };
  const invoices = [
    {
      id: 'legacy-label',
      dealerId: 'dealer-1',
      date: '2027-02-01',
      session: 'জানুয়ারি - জুন ২০২৭',
      totalAmount: 0,
      grandTotal: 1200,
      paidAmount: 200
    },
    {
      id: 'date-only',
      dealerId: 'dealer-1',
      date: '2027-03-01',
      grandTotal: 500,
      paidAmount: 0
    },
    {
      id: 'code-only',
      dealerId: 'dealer-1',
      sessionCode: '2027-H1',
      grandTotal: 300,
      paidAmount: 0
    },
    {
      id: 'other-session',
      dealerId: 'dealer-1',
      date: '2027-07-01',
      session: 'জুলাই - ডিসেম্বর ২০২৭',
      grandTotal: 900
    },
    {
      id: 'other-dealer',
      dealerId: 'dealer-2',
      date: '2027-02-01',
      grandTotal: 700
    }
  ];
  const payments = [
    {
      id: 'linked-payment',
      dealerId: 'dealer-1',
      sourceInvoiceId: 'legacy-label',
      date: '2027-02-01',
      amount: 0,
      totalAmount: 200
    },
    {
      id: 'date-only-collection',
      dealerId: 'dealer-1',
      date: '2027-03-10',
      totalAmount: 400
    },
    {
      id: 'code-only-collection',
      dealerCode: 'DLR-1',
      session: '2027-H1',
      amount: 100
    },
    {
      id: 'linked-without-period',
      sourceInvoiceId: 'code-only',
      amount: 50
    },
    {
      id: 'next-session-collection',
      dealerId: 'dealer-1',
      session: 'জুলাই - ডিসেম্বর ২০২৭',
      amount: 800
    }
  ];

  assert.deepEqual(getSalesAgreementMetrics(agreement, invoices, payments), {
    sales: 2000,
    collection: 750,
    target: 3000,
    remaining: 1000
  });
});

test('dealer id, formatted code, and normalized name aliases join records', () => {
  const agreement = {
    dealerId: 'canonical-dealer-id',
    dealerName: '  Alpha   Dealer ',
    date: '2027-01-01',
    sessionStartCode: '2027-H1',
    sessionEndCode: '2027-H1',
    annualSalesTarget: 1000
  };
  const dealers = [{
    id: 'canonical-dealer-id',
    code: 'DL-07',
    shopName: 'Alpha Dealer'
  }];
  const invoices = [
    {
      id: 'legacy-id-invoice',
      dealerId: 'old-import-id',
      dealerCode: 'DLR-7',
      date: '2027-02-01',
      session: '2027-H1 / জানুয়ারি - জুন ২০২৭',
      grandTotal: 250
    },
    {
      id: 'name-fallback-invoice',
      dealerId: 'old-name-id',
      dealerName: ' alpha dealer ',
      date: '2027-03-01',
      grandTotal: 350
    }
  ];
  const payments = [
    {
      id: 'code-payment',
      dealerCode: ' dlr-07 ',
      date: '2027-02-10',
      amount: 100
    },
    {
      id: 'name-payment',
      dealerId: 'old-payment-id',
      dealerName: 'ALPHA   DEALER',
      date: '2027-03-10',
      amount: 150
    }
  ];

  assert.deepEqual(getSalesAgreementMetrics(agreement, invoices, payments, dealers), {
    sales: 600,
    collection: 250,
    target: 1000,
    remaining: 400
  });
  assert.deepEqual(
    getUnmatchedAgreementDealerReferences(
      [agreement],
      [...invoices, { id: 'unmatched', dealerCode: 'DL-99', date: '2027-02-01' }],
      [...payments, { id: 'unmatched-payment', dealerId: 'unknown', amount: 1 }],
      dealers
    ).map(({ type, id }) => ({ type, id })),
    [
      { type: 'invoice', id: 'unmatched' },
      { type: 'payment', id: 'unmatched-payment' }
    ]
  );
});

test('agreement metrics stay associated with each agreement when IDs collide', () => {
  const first = {
    id: 'legacy-duplicate-id',
    dealerId: 'dealer-1',
    dealerName: 'Dealer One',
    date: '2027-01-01',
    sessionStartCode: '2027-H1',
    sessionEndCode: '2027-H1'
  };
  const second = {
    ...first,
    dealerId: 'dealer-2',
    dealerName: 'Dealer Two'
  };
  const metrics = getSalesAgreementMetricsByAgreement(
    [first, second],
    [
      { id: 'first-invoice', dealerId: 'dealer-1', date: '2027-02-01', grandTotal: 100 },
      { id: 'second-invoice', dealerId: 'dealer-2', date: '2027-02-01', grandTotal: 200 }
    ]
  );

  assert.equal(metrics.get(first).sales, 100);
  assert.equal(metrics.get(second).sales, 200);
});

test('metrics include transactions from the agreement date before its start session', () => {
  const agreement = {
    dealerId: 'dealer-1',
    date: '2026-10-01',
    sessionStartCode: '2027-H1',
    sessionEndCode: '2027-H2'
  };
  const invoices = [{
    id: 'before-session-start',
    dealerId: 'dealer-1',
    date: '2026-11-15',
    session: '2026-H2',
    grandTotal: 1250
  }];
  const payments = [{
    id: 'before-session-start-payment',
    dealerId: 'dealer-1',
    date: '2026-12-01',
    session: '2026-H2',
    amount: 500
  }];

  assert.deepEqual(getSalesAgreementMetrics(agreement, invoices, payments), {
    sales: 1250,
    collection: 500,
    target: 0,
    remaining: 0
  });
});
