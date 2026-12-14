import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getDealerAllSessionNetDue,
  getDealerCollectionAmount,
  getDealerNetDue,
  getDealerLedgerTransactions
} from './dealerLedger.js';

test('all-session dealer due combines opening, every-session invoices, returns, and payments', () => {
  const summary = {
    openingDue: 100,
    invoices: [
      { id: 'sale-1', session: 'জানুয়ারি - জুন 2026', invoiceType: 'regular', grandTotal: 500 },
      { id: 'return-1', session: 'জুলাই - ডিসেম্বর 2026', invoiceType: 'dealer_return', grandTotal: -200 },
      { id: 'sale-2', session: 'জুলাই - ডিসেম্বর 2026', invoiceType: 'regular', grandTotal: 300 }
    ],
    payments: [
      { id: 'pay-1', session: 'জানুয়ারি - জুন 2026', paymentType: 'dealer_collection', amount: 150 }
    ]
  };

  assert.equal(getDealerAllSessionNetDue(summary), 550);
  assert.equal(getDealerAllSessionNetDue({
    ...summary,
    invoices: [...summary.invoices, { id: 'sale-edit', invoiceType: 'regular', grandTotal: 100 }],
    payments: [...summary.payments, { id: 'pay-edit', sourceInvoiceId: 'sale-edit', paymentType: 'dealer_collection', amount: 25 }]
  }, 'sale-edit'), 550);
});

test('dealer collection totals include linked valid payments without double counting invoices', () => {
  assert.equal(getDealerCollectionAmount(
    [{ id: 'INV-1', paidAmount: 500 }, { id: 'INV-2', paidAmount: 0 }],
    [
      { id: 'PAY-1', amount: 500, sourceInvoiceId: 'INV-1' },
      { id: 'PAY-2', amount: 250, sourceInvoiceId: 'INV-2' },
      { id: 'PAY-3', amount: 100, paymentType: 'dealer_collection' }
    ]
  ), 850);
});

test('cash invoice settlements reduce the dealer ledger once by the posted total', () => {
  const invoice = {
    id: 'CASH-INV-1',
    date: '2026-10-12',
    invoiceType: 'regular',
    grandTotal: 1000,
    paidAmount: 350
  };
  const linkedPayment = {
    id: 'PAY-INVOICE-CASH-INV-1',
    sourceInvoiceId: invoice.id,
    paymentType: 'dealer_collection',
    amount: 350,
    date: invoice.date
  };
  const transactions = getDealerLedgerTransactions({
    invoices: [invoice],
    payments: [linkedPayment]
  });

  assert.equal(getDealerCollectionAmount([invoice], [linkedPayment]), 350);
  assert.equal(transactions.filter((entry) => entry.sourceType === 'payment').length, 1);
  assert.equal(transactions[transactions.length - 1].balance, 650);
});

test('dealer collection totals include invoice-referenced payments when inline paid amount is empty', () => {
  assert.equal(getDealerCollectionAmount(
    [{ id: 'INV-4', paidAmount: 0 }],
    [{ reference: 'চালান #INV-4', amount: 75 }]
  ), 75);
});

test('legacy company transfers and office payments normalize to office payment', () => {
  const transactions = getDealerLedgerTransactions({
    openingDue: 500,
    payments: [
      { id: 'receipt', paymentType: 'company_transfer', amount: 100, date: '2026-10-01' },
      { id: 'expense', paymentType: 'office_pay', amount: 40, date: '2026-10-02' }
    ]
  });

  test('dealer collections appear once as office payments in the dealer ledger', () => {
    const transactions = getDealerLedgerTransactions({
      payments: [
        {
          id: 'PAY-1',
          reference: 'APR-1',
          date: '2026-10-01',
          dealerId: 'DL-1',
          paymentType: 'dealer_collection',
          amount: 100
        },
        {
          id: 'PAY-2',
          reference: 'APR-1',
          date: '2026-10-01',
          dealerId: 'DL-1',
          paymentType: 'office_payment',
          amount: 100
        }
      ]
    });

    assert.equal(transactions.length, 1);
    assert.equal(transactions[0].description, 'অফিস পেমেন্ট');
    assert.equal(transactions[0].credit, 100);
  });
  const balance = transactions[transactions.length - 1].balance;
  assert.equal(balance, 360);
  assert.equal(transactions.find((entry) => entry.id === 'payment-receipt').description, 'অফিস পেমেন্ট');
  assert.equal(transactions.find((entry) => entry.id === 'payment-expense').credit, 40);
});

test('last session due is used as the ledger opening balance', () => {
  const transactions = getDealerLedgerTransactions({
    openingDue: 100,
    lastSessionDue: 250,
    previousDueDate: '2026-10-01',
    previousDueSession: 'জুলাই - ডিসেম্বর 2026',
    invoices: [{ id: 'sale', date: '2026-10-01', invoiceType: 'regular', grandTotal: 500 }]
  });
  assert.equal(transactions[0].balance, 250);
  assert.equal(transactions[0].date, '2026-10-01');
  assert.equal(transactions[0].reference, 'জুলাই - ডিসেম্বর 2026');
  assert.equal(transactions[0].description, 'পূর্বের বাকি পোস্টিং');
  assert.equal(transactions[transactions.length - 1].balance, 750);
});

test('legacy purpose labels resolve to the saved payment category in dealer ledgers', () => {
  const transactions = getDealerLedgerTransactions({
    openingDue: 100,
    payments: [{ id: 'legacy-office', purpose: 'Office Pay', amount: 25 }]
  });
  const payment = transactions.find((entry) => entry.id === 'payment-legacy-office');

  assert.equal(payment.credit, 25);
  assert.equal(payment.description, 'অফিস পেমেন্ট');
  assert.equal(transactions[transactions.length - 1].balance, 75);
});

test('named Fare and L/C amounts are applied to dealer-ledger balances', () => {
  const transactions = getDealerLedgerTransactions({
    openingDue: 100,
    payments: [
      { id: 'fare', Fare: '25' },
      { id: 'lc', paymentAndExpense: { 'l/c': '10' } }
    ]
  });

  assert.equal(transactions.find((entry) => entry.id === 'payment-fare').credit, 25);
  assert.equal(transactions.find((entry) => entry.id === 'payment-lc').credit, 10);
  assert.equal(transactions[transactions.length - 1].balance, 65);
});

test('named office-payment aliases contribute to monthly collection totals', () => {
  assert.equal(getDealerCollectionAmount([], [
    { paymentAndExpense: { officePay: '15' } }
  ]), 15);
});

test('approved dealer discount entries reduce the main ledger balance without counting as cash', () => {
  const payment = {
    id: 'discount',
    paymentType: 'dealer_discount',
    amount: 25,
    date: '2026-10-03'
  };
  const transactions = getDealerLedgerTransactions({
    openingDue: 100,
    payments: [payment]
  });

  assert.equal(transactions[transactions.length - 1].balance, 75);
  assert.equal(transactions.find((entry) => entry.id === 'payment-discount').credit, 25);
  assert.equal(getDealerCollectionAmount([], [payment]), 0);
});

test('malformed payment rows and dates do not crash ledger calculations', () => {
  const transactions = getDealerLedgerTransactions({
    openingDue: 100,
    invoices: [
      null,
      { id: 'INV-1', date: { invalid: true }, invoiceType: 'regular', grandTotal: 300 }
    ],
    payments: [
      null,
      { id: 'PAY-BAD', date: { invalid: true }, amount: 'not-a-number', paymentMethod: { invalid: true } },
      { id: 'PAY-OK', date: '2026-03-10', amount: '25', paymentMethod: 'bank' }
    ]
  });

  assert.equal(transactions.find((entry) => entry.id === 'invoice-INV-1').date, '');
  assert.equal(transactions.find((entry) => entry.id === 'payment-PAY-BAD').date, '');
  assert.equal(transactions.find((entry) => entry.id === 'payment-PAY-BAD').credit, 0);
  assert.equal(transactions.at(-1).balance, 375);
  assert.equal(transactions.every((entry) => Number.isFinite(entry.balance)), true);
});

test('collection totals safely ignore null and malformed entries', () => {
  assert.equal(getDealerCollectionAmount(
    [null, { id: 'INV-1', paidAmount: 'not-a-number' }],
    [null, { amount: 'not-a-number' }]
  ), 0);
});

test('dealer ledger calculations tolerate a missing summary object', () => {
  assert.equal(getDealerNetDue(null), 0);
  assert.deepEqual(getDealerLedgerTransactions(null), []);
});
