import assert from 'node:assert/strict';
import test from 'node:test';
import { DEPOT_CODES, getDepotCode } from './depots.js';
import {
  buildInvoiceSequenceRemapPlan,
  formatDepotInvoiceNumber,
  getHighestStoredInvoiceSequence,
  parseInvoiceNumber,
  replaceInvoiceNumberSequence
} from './invoiceNumbers.js';

test('all divisional depots map to their invoice number codes with a Rangpur fallback', () => {
  assert.deepEqual(DEPOT_CODES, {
    rangpur: 'RNG',
    dhaka: 'DHK',
    chattogram: 'CTG',
    rajshahi: 'RAJ',
    khulna: 'KHL',
    sylhet: 'SYL',
    barishal: 'BAR',
    mymensingh: 'MYM'
  });
  assert.equal(getDepotCode('dhaka'), 'DHK');
  assert.equal(getDepotCode(''), 'RNG');
  assert.equal(getDepotCode('unmapped-depot'), 'RNG');
});

test('compact depot invoice numbers use four-digit minimum padding and parse legacy formats', () => {
  assert.equal(formatDepotInvoiceNumber('RNG', 45), 'INV-RNG-0045');
  assert.equal(formatDepotInvoiceNumber('DHK', 46), 'INV-DHK-0046');
  assert.equal(formatDepotInvoiceNumber('CTG', 10000), 'INV-CTG-10000');
  assert.deepEqual(parseInvoiceNumber('INV-CTG-0046'), {
    depotCode: 'CTG',
    year: null,
    sequence: 46
  });
  assert.deepEqual(parseInvoiceNumber('INV-CTG-2026-0046'), {
    depotCode: 'CTG',
    year: 2026,
    sequence: 46
  });
  assert.deepEqual(parseInvoiceNumber('VAP-2026-0047'), {
    depotCode: '',
    year: 2026,
    sequence: 47
  });
  assert.deepEqual(parseInvoiceNumber('VAP:2026- 0001'), {
    depotCode: '',
    year: 2026,
    sequence: 1
  });
  assert.equal(parseInvoiceNumber('INV-UNKNOWN'), null);
  assert.equal(replaceInvoiceNumberSequence('INV-RNG-3191', 3074), 'INV-RNG-3074');
  assert.equal(replaceInvoiceNumberSequence('VAP:2026- 3192', 3075), 'VAP:2026- 3075');
});

test('highest stored invoice sequence includes invoice IDs, numbers, and reserved orders', () => {
  assert.equal(getHighestStoredInvoiceSequence(
    [
      { id: 'VAP-2026-0008', invoiceNo: 'INV-CTG-0100' },
      { id: 'not-an-invoice-number', invoiceNo: '' }
    ],
    [{ invoiceNo: 'INV-RNG-0012' }]
  ), 100);
});

test('invoice sequence remap shifts metadata only and reserves the next unused number', () => {
  const plan = buildInvoiceSequenceRemapPlan(
    [{
      _id: 'invoice-1',
      id: 'INV-RNG-3191',
      invoiceNo: 'INV-RNG-3191',
      seqNumber: 3191
    }],
    [{
      _id: 'order-2',
      id: 'ORD-2026-ABC',
      invoiceNo: 'INV-DHK-3192',
      seqNumber: 3192
    }]
  );

  assert.deepEqual(plan.sequenceMap, [
    { from: 3191, to: 3074, invoices: 1, orders: 0 },
    { from: 3192, to: 3075, invoices: 0, orders: 1 }
  ]);
  assert.equal(plan.invoiceUpdates[0].invoiceNo, 'INV-RNG-3074');
  assert.equal(plan.orderUpdates[0].invoiceNo, 'INV-DHK-3075');
  assert.equal(plan.nextSequence, 3076);
  assert.equal(getHighestStoredInvoiceSequence([
    { id: 'INV-RNG-3191', invoiceNo: 'INV-RNG-3074', seqNumber: 3074 }
  ]), 3074);
});

test('invoice sequence remap refuses occupied or gapped number ranges', () => {
  assert.throws(() => buildInvoiceSequenceRemapPlan([
    { _id: 'occupied', id: 'INV-RNG-3074', invoiceNo: 'INV-RNG-3074', seqNumber: 3074 },
    { _id: 'source', id: 'INV-RNG-3191', invoiceNo: 'INV-RNG-3191', seqNumber: 3191 }
  ], []), /at or above 3074/);
  assert.throws(() => buildInvoiceSequenceRemapPlan([], [
    { _id: 'first', invoiceNo: 'INV-RNG-3191', seqNumber: 3191 },
    { _id: 'third', invoiceNo: 'INV-RNG-3193', seqNumber: 3193 }
  ]), /contain a gap/);
});
