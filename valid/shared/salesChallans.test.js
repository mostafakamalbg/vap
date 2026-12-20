import assert from 'node:assert/strict';
import test from 'node:test';
import {
  INVOICE_CANCELLATION_DATES,
  INVOICE_CANCELLATION_FLAGS,
  getChallanCounts,
  isValidSalesChallan,
  isValidReturnChallan,
  NON_SALES_CHALLAN_TYPES
} from './salesChallans.js';

test('sales challan validity excludes returns, damage, and canceled invoices', () => {
  assert.equal(isValidSalesChallan({ invoiceType: 'regular', status: 'approved' }), true);
  assert.equal(isValidSalesChallan({ invoiceType: 'dealer_return' }), false);
  assert.equal(isValidSalesChallan({ invoiceType: 'factory_damage' }), false);
  assert.equal(isValidSalesChallan({ invoiceType: 'depot_factory_return' }), false);
  assert.equal(isValidSalesChallan({ invoiceType: 'regular', status: 'cancelled' }), false);
  assert.equal(isValidSalesChallan({ invoiceType: 'regular', isDeleted: true }), false);
  assert.equal(isValidSalesChallan({ invoiceType: 'regular', deletedAt: '2026-01-01' }), false);
  assert.equal(isValidSalesChallan(null), false);
});

test('sales challan validity fields are shared with report aggregation filters', () => {
  assert.deepEqual(NON_SALES_CHALLAN_TYPES, [
    'dealer_return',
    'factory_damage',
    'depot_factory_return'
  ]);
  assert.deepEqual(INVOICE_CANCELLATION_FLAGS, [
    'isCancelled',
    'isCanceled',
    'cancelled',
    'canceled',
    'isDeleted',
    'deleted'
  ]);
  assert.deepEqual(INVOICE_CANCELLATION_DATES, ['cancelledAt', 'canceledAt', 'deletedAt']);
});

test('challan counts separate active sales and returns and default missing counts to zero', () => {
  assert.deepEqual(getChallanCounts([
    { invoiceType: 'regular' },
    { invoiceType: 'dealer_return' },
    { invoiceType: 'dealer_return', status: 'cancelled' },
    { invoiceType: 'factory_damage' }
  ]), { salesChallanCount: 1, returnChallanCount: 1 });
  assert.deepEqual(getChallanCounts(), { salesChallanCount: 0, returnChallanCount: 0 });
  assert.equal(isValidReturnChallan({ invoiceType: 'dealer_return' }), true);
  assert.equal(isValidReturnChallan({ invoiceType: 'dealer_return', deletedAt: '2026-01-01' }), false);
});
