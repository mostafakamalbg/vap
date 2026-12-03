import assert from 'node:assert/strict';
import test from 'node:test';
import { DEPOT_CODES, getDepotCode } from './depots.js';
import { formatDepotInvoiceNumber, parseInvoiceNumber } from './invoiceNumbers.js';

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

test('depot invoice numbers use four-digit minimum padding and parse alongside historical formats', () => {
  assert.equal(formatDepotInvoiceNumber('RNG', 2026, 45), 'INV-RNG-2026-0045');
  assert.equal(formatDepotInvoiceNumber('DHK', 2026, 10000), 'INV-DHK-2026-10000');
  assert.deepEqual(parseInvoiceNumber('INV-CTG-2026-0046'), { year: 2026, sequence: 46 });
  assert.deepEqual(parseInvoiceNumber('VAP-2026-0047'), { year: 2026, sequence: 47 });
  assert.deepEqual(parseInvoiceNumber('VAP:2026- 0001'), { year: 2026, sequence: 1 });
  assert.equal(parseInvoiceNumber('INV-UNKNOWN'), null);
});
