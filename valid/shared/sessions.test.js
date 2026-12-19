import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getInvoiceSessionsForDealer,
  getSessionCode,
  getSessionLabel,
  INVOICE_SESSIONS,
  isCurrentSession,
  mergeSessionOptions,
  sortSessionsOldestFirst,
  sortSessionsNewestFirst
} from './sessions.js';

test('session filters follow chronological half-year order and sort newest first', () => {
  assert.equal(INVOICE_SESSIONS[0], 'জুলাই - ডিসেম্বর 2025');
  assert.equal(INVOICE_SESSIONS.some((session) => !isCurrentSession(session)), false);
  assert.equal(isCurrentSession('জানুয়ারি - জুন 2025'), false);
  assert.deepEqual(INVOICE_SESSIONS.filter((session) => [
    'জুলাই - ডিসেম্বর 2026',
    'জানুয়ারি - জুন 2027',
    'জুলাই - ডিসেম্বর 2027'
  ].includes(session)), [
    'জুলাই - ডিসেম্বর 2026',
    'জানুয়ারি - জুন 2027',
    'জুলাই - ডিসেম্বর 2027'
  ]);
  assert.deepEqual(sortSessionsNewestFirst([
    'জুলাই - ডিসেম্বর ২০২৬',
    'জানুয়ারি - জুন ২০২৭',
    'জুলাই - ডিসেম্বর ২০২৭'
  ]), [
    'জুলাই - ডিসেম্বর ২০২৭',
    'জানুয়ারি - জুন ২০২৭',
    'জুলাই - ডিসেম্বর ২০২৬'
  ]);
  assert.deepEqual(sortSessionsOldestFirst([
    'জুলাই - ডিসেম্বর ২০২৬',
    'জানুয়ারি - জুন ২০২৭',
    'জুলাই - ডিসেম্বর ২০২৭'
  ]), [
    'জুলাই - ডিসেম্বর ২০২৬',
    'জানুয়ারি - জুন ২০২৭',
    'জুলাই - ডিসেম্বর ২০২৭'
  ]);
  assert.deepEqual(sortSessionsNewestFirst([
    'জুলাই - ডিসেম্বর 2025',
    'January-June 2027',
    'জানুয়ারি - জুন 2026',
    'জুলাই - ডিসেম্বর 2026'
  ]), [
    'January-June 2027',
    'জুলাই - ডিসেম্বর 2026',
    'জানুয়ারি - জুন 2026',
    'জুলাই - ডিসেম্বর 2025'
  ]);
});

test('session short codes preserve display labels and deduplicate equivalent ranges', () => {
  assert.equal(getSessionCode('জানুয়ারি - জুন ২০২৭'), 'JAN-JUN-2027');
  assert.equal(getSessionLabel('2027-H1'), 'জানুয়ারি - জুন 2027');
  assert.deepEqual(mergeSessionOptions(
    [{ sessionCode: '2027-H1', label: 'জানুয়ারি - জুন ২০২৭' }],
    ['জানুয়ারি - জুন 2027']
  ), [{ sessionCode: '2027-H1', label: 'জানুয়ারি - জুন ২০২৭', session: 'জানুয়ারি - জুন ২০২৭' }]);
});

test('dealer payment sessions are deduplicated and derived only from that dealer invoices', () => {
  assert.deepEqual(getInvoiceSessionsForDealer([
    { dealerId: 'dealer-1', session: 'January-June 2026' },
    { dealerId: 'dealer-1', session: 'জানুয়ারি - জুন ২০২৬' },
    { dealerId: 'dealer-1', date: '2025-08-03' },
    { dealerId: 'dealer-2', session: 'জুলাই - ডিসেম্বর 2027' },
    { dealerId: 'dealer-1', session: 'unknown' }
  ], 'dealer-1'), [
    'জানুয়ারি - জুন 2026',
    'জুলাই - ডিসেম্বর 2025'
  ]);
  assert.deepEqual(getInvoiceSessionsForDealer([
    { dealerId: 'dealer-1', session: 'জানুয়ারি - জুন 2026' }
  ], ''), []);
});
