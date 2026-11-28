import test from 'node:test';
import assert from 'node:assert/strict';
import { formatBDNumber, formatBDT, toBnCurrency } from './bengali.js';

test('formats numbers using Bangladeshi digit grouping and preserves decimals', () => {
  assert.equal(formatBDNumber(14199384), '1,41,99,384');
  assert.equal(formatBDNumber(14199384.25), '1,41,99,384.25');
  assert.equal(formatBDNumber(-14199384.25), '-1,41,99,384.25');
  assert.equal(toBnCurrency(14199384.25), '১,৪১,৯৯,৩৮৪.২৫');
});

test('formats missing and invalid values as zero', () => {
  for (const value of [null, undefined, Number.NaN, Infinity, '']) {
    assert.equal(formatBDNumber(value), '0');
  }
  assert.equal(formatBDNumber(0), '0');
  assert.equal(formatBDT(0), '৳0');
});
