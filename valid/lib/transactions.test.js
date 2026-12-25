import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import {
  runTenantTransactionWithProvisioningFallback,
  withTransactionFallback
} from './transactions.js';

test('transaction fallback retries without a session on unsupported sharded transaction errors', async () => {
  const originalStartSession = mongoose.startSession;
  let sessionEnded = false;
  mongoose.startSession = async () => ({
    withTransaction: async () => {
      throw new Error('Only servers in a sharded cluster can start a new transaction at the active transaction number');
    },
    endSession: async () => {
      sessionEnded = true;
    }
  });

  const receivedSessions = [];
  try {
    await withTransactionFallback(async (session) => {
      receivedSessions.push(session);
    });
  } finally {
    mongoose.startSession = originalStartSession;
  }

  assert.deepEqual(receivedSessions, [null]);
  assert.equal(sessionEnded, true);
});

test('tenant transaction code 8000 falls back to deferred provisioning', async () => {
  const persisted = [];
  const error = new Error('Tenant database authorization failed');
  error.code = 8000;
  error.codeName = 'Unauthorized';

  const result = await runTenantTransactionWithProvisioningFallback(
    async () => {
      throw error;
    },
    async (fallbackError) => {
      assert.equal(fallbackError, error);
      persisted.push('company');
      persisted.push('domain');
    }
  );

  assert.deepEqual(result, { deferred: true });
  assert.deepEqual(persisted, ['company', 'domain']);
});
