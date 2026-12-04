import assert from 'node:assert/strict';
import test from 'node:test';
import { isCashInvoice, toCashInvoiceRow } from './cash-dashboard.js';

test('cash invoice rows exclude non-cash methods and returns', () => {
  for (const paymentMethod of ['credit', 'bank', 'mobile_banking']) {
    assert.equal(isCashInvoice({ paymentMethod }), false);
  }
  assert.equal(isCashInvoice({
    paymentMethod: 'cash',
    invoiceType: 'dealer_return'
  }), false);
  assert.equal(isCashInvoice({}), true);
});

test('cash invoice rows preserve partial and small unpaid balances', () => {
  const partialPayment = toCashInvoiceRow({
    id: 'INV-2',
    paymentMethod: 'cash',
    totalAmount: 1000,
    paidAmount: 250
  });

  for (const due of [2, 3, 4]) {
    const row = toCashInvoiceRow({
      id: `INV-${due}`,
      paymentMethod: 'cash',
      totalAmount: 100,
      netPayable: 100,
      paidAmount: 100 - due
    });
    assert.equal(row.unpaidCashDue, due);
  }
  assert.equal(partialPayment.unpaidCashDue, 750);
  assert.equal(partialPayment.received, 250);
});

test('cash invoice rows resolve missing officer details from the assigned dealer', () => {
  const row = toCashInvoiceRow({
    id: 'INV-3',
    paymentMethod: 'cash',
    totalAmount: 500,
    dealerId: 'DL-1'
  }, {
    officerId: 'SO-1',
    officerCode: 'SO-01',
    assignedOfficerName: 'Sales Officer'
  });

  assert.equal(row.officerId, 'SO-1');
  assert.equal(row.officerCode, 'SO-01');
  assert.equal(row.officerName, 'Sales Officer');
});
