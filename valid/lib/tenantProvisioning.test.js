import assert from 'node:assert/strict';
import test from 'node:test';
import { hashPassword, verifyPassword } from './auth.js';
import {
  getCompanyId,
  getTenantDatabaseName
} from './companyContext.js';
import {
  ensureTenantCollectionsAndIndexes,
  seedTenantCompany
} from './tenantProvisioning.js';
import { loadLoginUser } from '../api-handlers/auth/login.js';

class FakeCollection {
  constructor() {
    this.indexes = [];
    this.documents = [];
  }

  async createIndexes(indexes) {
    this.indexes.push(indexes);
  }

  async updateOne(filter, update, options) {
    const existing = this.documents.find((document) => (
      Object.entries(filter).every(([key, value]) => document[key] === value)
    ));
    if (existing) return;
    if (options?.upsert) {
      this.documents.push({ ...update.$setOnInsert });
    }
  }

  async findOne(filter) {
    return this.documents.find((document) => (
      Object.entries(filter).every(([key, value]) => document[key] === value)
    )) || null;
  }
}

class FakeDb {
  constructor() {
    this.created = [];
    this.collectionMap = new Map();
  }

  listCollections({ name }) {
    return {
      toArray: async () => (
        this.collectionMap.has(name) ? [{ name }] : []
      )
    };
  }

  async createCollection(name) {
    this.created.push(name);
    this.collectionMap.set(name, new FakeCollection());
  }

  collection(name) {
    if (!this.collectionMap.has(name)) {
      this.collectionMap.set(name, new FakeCollection());
    }
    return this.collectionMap.get(name);
  }
}

test('tenant provisioning creates the exact collection set idempotently', async () => {
  const db = new FakeDb();
  const expectedCollections = [
    'users',
    'admins',
    'dealers',
    'officers',
    'salesofficers',
    'invoices',
    'invoicesequences',
    'orders',
    'payments',
    'products',
    'companysettings',
    'businessrecords',
    'monthlysalescollections',
    'dealersalestargets',
    'presencesessions',
    'sessioncatalogs'
  ];

  await ensureTenantCollectionsAndIndexes(db);
  await ensureTenantCollectionsAndIndexes(db);

  assert.deepEqual([...db.created].sort(), [...expectedCollections].sort());
  assert.equal(db.collection('users').indexes[0].length, 2);
  assert.equal(db.collection('companysettings').indexes[0].length, 1);
  assert.equal(db.collection('sessioncatalogs').indexes[0].length, 3);
});

test('tenant seeding is idempotent and creates a login-ready owner', async () => {
  const db = new FakeDb();
  const passwordHash = await hashPassword('owner-password');
  const company = {
    companyId: 'c_12345678901234567890123456789012',
    name: 'Tenant Company',
    secondaryName: 'Tenant',
    tagline: 'Tenant tagline',
    address: 'Tenant address',
    hotline: '0123456789',
    logoUrl: 'https://example.com/logo.png'
  };
  const owner = {
    name: 'Tenant Owner',
    email: 'owner@example.com',
    passwordHash,
    role: 'SuperAdmin'
  };

  const firstUser = await seedTenantCompany(db, company, owner);
  const secondUser = await seedTenantCompany(db, company, owner);
  const settings = await db.collection('companysettings').findOne({
    _id: company.companyId
  });

  assert.equal(firstUser._id.toString(), secondUser._id.toString());
  assert.equal(await verifyPassword('owner-password', firstUser.passwordHash), true);
  assert.equal(firstUser.companyId, company.companyId);
  assert.equal(settings.companyName, company.name);
  assert.equal(settings.address, company.address);
  assert.equal(db.collection('users').documents.length, 1);
  assert.equal(db.collection('companysettings').documents.length, 1);
});

test('tenant login resolves and queries the selected company database', async () => {
  const companyId = 'c_12345678901234567890123456789012';
  let context;
  const result = await loadLoginUser(
    'owner@example.com',
    'tenant.example.com',
    {
      resolveDomainFn: async () => ({
        kind: 'primary',
        companyId
      }),
      resolveTenantDatabaseFn: async (requestedCompanyId) => {
        assert.equal(requestedCompanyId, companyId);
        return 'tenant-company';
      },
      findUserFn: async () => {
        context = {
          companyId: getCompanyId(),
          databaseName: getTenantDatabaseName()
        };
        return {
          email: 'owner@example.com',
          companyId
        };
      },
      normalizeUserFn: async () => {}
    }
  );

  assert.deepEqual(context, {
    companyId,
    databaseName: 'tenant-company'
  });
  assert.equal(result.user.companyId, companyId);
  assert.equal(result.domain.kind, 'primary');
});
