import test from 'node:test';
import assert from 'node:assert/strict';
import { paymentValues } from './payments.js';

test('payment values preserve custom metadata and configured method keys', () => {
  const result = paymentValues({
    id: 'payment-1',
    date: '2026-12-15',
    session: 'জুলাই - ডিসেম্বর 2026',
    amount: 125,
    paymentType: 'office_payment',
    paymentMethod: 'bkash',
    customValues: { 'field-transaction': 'BK-42' }
  });

  assert.equal(result.paymentMethod, 'bkash');
  assert.deepEqual(result.customValues, { 'field-transaction': 'BK-42' });
  assert.equal(result.amount, 125);
});
