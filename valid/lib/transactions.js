import mongoose from 'mongoose';

const TRANSIENT_TRANSACTION_CODES = new Set([
  112,
  251,
  11600,
  11602,
  189
]);

export function isTransientTenantDatabaseTransactionError(error) {
  const code = Number(error?.code);
  const labels = error?.errorLabels instanceof Set
    ? error.errorLabels
    : new Set(Array.isArray(error?.errorLabels) ? error.errorLabels : []);
  return error?.code === 8000
    || String(error?.code) === '8000'
    || TRANSIENT_TRANSACTION_CODES.has(code)
    || labels.has('TransientTransactionError')
    || labels.has('UnknownTransactionCommitResult');
}

function doesNotSupportTransactions(error) {
  const message = String(error?.message || '').toLowerCase();
  return error?.code === 20
    || message.includes('transaction numbers are only allowed')
    || message.includes('only servers in a sharded cluster can start a new transaction')
    || message.includes('transactions are not supported');
}

export async function withTransactionFallback(operation) {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(() => operation(session));
  } catch (error) {
    if (!doesNotSupportTransactions(error)) throw error;
    await operation(null);
  } finally {
    await session.endSession();
  }
}

export async function runTenantTransactionWithProvisioningFallback(
  operation,
  provisioningFallback
) {
  try {
    await operation();
    return { deferred: false };
  } catch (error) {
    if (!isTransientTenantDatabaseTransactionError(error)) throw error;
    await provisioningFallback(error);
    return { deferred: true };
  }
}

export function transactionOptions(session) {
  return session ? { session } : {};
}

export function transactionCreateOptions(session) {
  return { ...transactionOptions(session), ordered: true };
}
