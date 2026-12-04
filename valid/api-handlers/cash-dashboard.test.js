import assert from 'node:assert/strict';
import test from 'node:test';
import { isCashInvoice, toCashInvoiceRow } from './cash-dashboard.js';
import {
  getCashInvoiceDue,
  getCashInvoicePaymentUpdate
} from '../shared/cashInvoiceDue.js';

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

test('cash invoice due avoids stale previous-due carry-forward calculations', () => {
  const invoice = {
    totalAmount: 120000,
    previousDue: 120000,
    netPayable: 240000,
    paidAmount: 0
  };
  assert.equal(getCashInvoiceDue({
    ...invoice,
    dueAmount: 120000,
    currentDue: 120000
  }), 120000);
  assert.equal(getCashInvoiceDue(invoice), 120000);
  assert.equal(getCashInvoiceDue({
    totalAmount: 120000,
    paidAmount: 20000,
    dueAmount: null,
    currentDue: 100000
  }), 100000);
  assert.equal(getCashInvoiceDue({
    totalAmount: 1860,
    previousDue: 706957,
    netPayable: 708817,
    dueAmount: 708817,
    paidAmount: 0
  }), 1860);
  assert.equal(getCashInvoiceDue({
    totalAmount: 0,
    dueAmount: 708817,
    paidAmount: 0
  }), 0);
});

test('cash due payments update only that invoice balance and reject overpayment', () => {
  const update = getCashInvoicePaymentUpdate({
    paidAmount: 250,
    dueAmount: 750,
    currentDue: 750
  }, 300);
  assert.deepEqual(update, {
    paidAmount: 550,
    dueAmount: 450,
    currentDue: 450
  });
  assert.throws(
    () => getCashInvoicePaymentUpdate({ paidAmount: 250, dueAmount: 750 }, 751),
    /বকেয়ার চেয়ে বেশি/
  );
  assert.deepEqual(getCashInvoicePaymentUpdate({
    totalAmount: 1860,
    previousDue: 706957,
    paidAmount: 0,
    dueAmount: 708817,
    currentDue: 708817
  }, 860), {
    paidAmount: 860,
    dueAmount: 707957,
    currentDue: 707957
  });
});
