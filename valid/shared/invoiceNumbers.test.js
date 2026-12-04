import assert from 'node:assert/strict';
import test from 'node:test';
import { DEPOT_CODES, getDepotCode } from './depots.js';
import {
  formatDepotInvoiceNumber,
  getHighestStoredInvoiceSequence,
  parseInvoiceNumber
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
