import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import {
  Company,
  Dealer,
  Invoice,
  Payment,
  Product,
  BusinessRecord,
  User
} from './models.js';
import {
  getTenantDatabaseName,
  runWithCompanyId,
  VALID_COMPANY_ID
} from './companyContext.js';
import {
  resolveCompanyTenantDatabase,
  resolveTenantDatabaseName,
  TenantResolutionError
} from './tenantResolver.js';
import { listCompanies } from '../api-handlers/portal-companies.js';

test('tenant database mapping preserves the exact company database names', () => {
  assert.equal(resolveTenantDatabaseName(VALID_COMPANY_ID), 'valid');
  assert.equal(resolveTenantDatabaseName('mohananda-agro'), 'Mohananda Agro');
  assert.equal(
    resolveTenantDatabaseName('future-company', 'SARA ERP - future-company'),
    'SARA ERP - future-company'
  );
  assert.throws(
    () => resolveTenantDatabaseName('future-company'),
    TenantResolutionError
  );
});

test('existing company records resolve known databases from their name without mutation', async () => {
  assert.equal(await resolveCompanyTenantDatabase('c_valid_legacy', {
    name: 'Valid Agro Product Limited'
  }), 'valid');
  assert.equal(await resolveCompanyTenantDatabase('c_mohananda_legacy', {
    name: 'Mohananda Agro'
  }), 'Mohananda Agro');
  assert.equal(await resolveCompanyTenantDatabase('c_mohananda_legacy', {
    name: 'Mohananda Industries'
  }), 'Mohananda Agro');
  assert.equal(await resolveCompanyTenantDatabase('c_mohananda_legacy', {
    name: 'মহানন্দা এগ্রো ইন্ডাস্ট্রিজ'
  }), 'Mohananda Agro');
  assert.equal(await resolveCompanyTenantDatabase('c_mohananda_legacy', {
    name: 'মহানন্দা এগ্রো'
  }), 'Mohananda Agro');
});

test('company list keeps Bengali legacy records and isolates non-mapping records', async () => {
  const mohanandaId = 'c_0123456789abcdef0123456789abcdef';
  const unknownId = 'unknown-company';
  const mohananda = {
    _id: mohanandaId,
    name: 'মহানন্দা এগ্রো ইন্ডাস্ট্রিজ',
    ownerUserId: 'owner'
  };
  const unknown = {
    _id: unknownId,
    name: 'Unknown Legacy Company',
    ownerUserId: 'owner'
  };
  const metricsCalls = [];
  const companies = await listCompanies({
    loadSavedCompanies: async () => [
      { _id: VALID_COMPANY_ID, name: 'Valid Agro' },
      mohananda,
      unknown
    ],
    loadMetrics: async (companyId, databaseName) => {
      metricsCalls.push({ companyId, databaseName });
      return [1, 2, 3, 4, 5, 6, {}, []];
    },
    loadDomains: async () => []
  });

  const resolvedMohananda = companies.find((company) => company._id === mohanandaId);
  const unresolvedCompany = companies.find((company) => company._id === unknownId);
  assert.equal(resolvedMohananda.databaseName, undefined);
  assert.equal(resolvedMohananda.metrics.users, 1);
  assert.equal(
    metricsCalls.find((call) => call.companyId === mohanandaId)?.databaseName,
    'Mohananda Agro'
  );
  assert.equal(
    metricsCalls.find((call) => call.companyId === VALID_COMPANY_ID)?.databaseName,
    'valid'
  );
  assert.equal(unresolvedCompany.metrics.users, 0);
  assert.deepEqual(unresolvedCompany.diagnostics.companyLoad, {
    stage: 'tenantResolution',
    code: 'NO_DATABASE_MAPPING',
    name: 'TenantResolutionError',
    codeName: '',
    errorLabels: [],
    keyPattern: []
  });
});

test('company list falls back to legacy valid database for an unprovisioned tenant', async () => {
  const companyId = 'c_d5165cb81fe542afb0efc824a9a251ba';
  const metricCalls = [];
  const companies = await listCompanies({
    loadSavedCompanies: async () => [{
      _id: companyId,
      name: 'Legacy Tenant'
    }],
    loadMetrics: async (requestedCompanyId, databaseName) => {
      metricCalls.push({ requestedCompanyId, databaseName });
      return [1, 2, 3, 4, 5, 6, {}, []];
    },
    loadDomains: async () => []
  });

  assert.equal(companies[0].metrics.users, 1);
  assert.deepEqual(metricCalls, [
    {
      requestedCompanyId: 'valid-agro',
      databaseName: 'valid'
    },
    {
      requestedCompanyId: companyId,
      databaseName: 'valid'
    }
  ]);
});

test('company list falls back after a code 8000 tenant authorization failure', async () => {
  const companyId = 'c_d5165cb81fe542afb0efc824a9a251ba';
  const metricCalls = [];
  const companies = await listCompanies({
    loadSavedCompanies: async () => [{
      _id: companyId,
      name: 'Legacy Tenant'
    }],
    resolveTenantDatabase: async (requestedCompanyId) => (
      requestedCompanyId === 'valid-agro'
        ? 'valid'
        : 'SARA ERP - legacy'
    ),
    loadMetrics: async (requestedCompanyId, databaseName) => {
      metricCalls.push({ requestedCompanyId, databaseName });
      if (requestedCompanyId === companyId && databaseName !== 'valid') {
        const error = new Error('Tenant database authorization failed');
        error.code = 8000;
        error.codeName = 'Unauthorized';
        throw error;
      }
      return requestedCompanyId === 'valid-agro'
        ? [91, 2, 3, 4, 5, 6, {}, []]
        : [7, 2, 3, 4, 5, 6, {}, []];
    },
    loadDomains: async () => []
  });

  assert.equal(
    companies.find((company) => company._id === 'valid-agro').metrics.users,
    91
  );
  assert.equal(
    companies.find((company) => company._id === companyId).metrics.users,
    7
  );
  assert.deepEqual(metricCalls, [
    {
      requestedCompanyId: 'valid-agro',
      databaseName: 'valid'
    },
    {
      requestedCompanyId: companyId,
      databaseName: 'SARA ERP - legacy'
    },
    {
      requestedCompanyId: companyId,
      databaseName: 'valid'
    }
  ]);
});

test('company list safely diagnoses MongoServerError details without exposing messages', async () => {
  const error = new Error('mongodb://user:secret@private-host/company duplicate key');
  error.name = 'MongoServerError';
  error.code = 11000;
  error.codeName = 'DuplicateKey';
  error.keyPattern = { slug: 1 };
  const companies = await listCompanies({
    loadSavedCompanies: async () => [
      { _id: VALID_COMPANY_ID, name: 'Valid Agro' }
    ],
    loadMetrics: async () => {
      throw error;
    },
    loadDomains: async () => []
  });

  assert.deepEqual(companies[0].diagnostics.companyLoad, {
    stage: 'tenantDataLoad',
    code: '11000',
    codeName: 'DuplicateKey',
    errorLabels: [],
    keyPattern: ['slug'],
    name: 'MongoServerError'
  });
  assert.doesNotMatch(
    JSON.stringify(companies[0].diagnostics),
    /secret|private-host/i
  );
});

test('tenant models route to the selected database while platform models stay on the default connection', async () => {
  const validDatabase = await runWithCompanyId(VALID_COMPANY_ID, () => User.db.name);
  const dealerDatabase = await runWithCompanyId(VALID_COMPANY_ID, () => Dealer.db.name);
  const explicitDatabase = await runWithCompanyId(
    'c_12345678901234567890123456789012',
    () => User.db.name,
    'SARA ERP - explicit'
  );

  assert.equal(validDatabase, 'valid');
  assert.equal(dealerDatabase, 'valid');
  assert.equal(explicitDatabase, 'SARA ERP - explicit');
  assert.equal(User.collection.collectionName, 'users');
  assert.equal(Dealer.collection.collectionName, 'dealers');
  assert.equal(Invoice.collection.collectionName, 'invoices');
  assert.equal(Payment.collection.collectionName, 'payments');
  assert.equal(Product.collection.collectionName, 'products');
  assert.equal(BusinessRecord.collection.collectionName, 'businessrecords');
  assert.equal(Company.db, mongoose.connection);
  assert.equal(getTenantDatabaseName(), '');
});

test('platform registry models remain on the default Mongoose connection', () => {
  assert.equal(Company.db, mongoose.connection);
  assert.equal(Company.db.name, mongoose.connection.name);
  assert.equal(Company.collection.collectionName, 'companies');
});

test('zero destructive operations rejects delete and drop-style model calls', async () => {
  await assert.rejects(
    User.deleteOne({ _id: 'test' }).exec(),
    (error) => error?.statusCode === 403 && error?.name === 'DestructiveOperationError'
  );
  await assert.rejects(
    Dealer.bulkWrite([{ deleteOne: { filter: { id: 'test' } } }]),
    (error) => error?.statusCode === 403 && error?.name === 'DestructiveOperationError'
  );
  await assert.rejects(
    Company.deleteMany({}).exec(),
    (error) => error?.statusCode === 403 && error?.name === 'DestructiveOperationError'
  );
});
