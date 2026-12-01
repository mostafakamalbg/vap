import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getInvoiceSessionsForDealer,
  INVOICE_SESSIONS,
  isCurrentSession,
  sortSessionsNewestFirst
} from './sessions.js';

test('session filters start at July-December 2025 and sort newest first', () => {
  assert.equal(INVOICE_SESSIONS.at(-1), 'জুলাই - ডিসেম্বর 2025');
  assert.equal(INVOICE_SESSIONS.some((session) => !isCurrentSession(session)), false);
  assert.equal(isCurrentSession('জানুয়ারি - জুন 2025'), false);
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
