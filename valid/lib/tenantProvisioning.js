import mongoose from 'mongoose';
import {
  AdminDirectory,
  BusinessRecord,
  Company,
  CompanySettings,
  Dealer,
  DealerSalesTarget,
  Invoice,
  InvoiceSequence,
  MonthlySalesCollection,
  OfficerDirectory,
  Order,
  Payment,
  PresenceSession,
  Product,
  SalesOfficer,
  SessionCatalog,
  User
} from './models.js';

const TENANT_COLLECTIONS = [
  ['users', User],
  ['admins', AdminDirectory],
  ['dealers', Dealer],
  ['officers', OfficerDirectory],
  ['salesofficers', SalesOfficer],
  ['invoices', Invoice],
  ['invoicesequences', InvoiceSequence],
  ['orders', Order],
  ['payments', Payment],
  ['products', Product],
  ['companysettings', CompanySettings],
  ['businessrecords', BusinessRecord],
  ['monthlysalescollections', MonthlySalesCollection],
  ['dealersalestargets', DealerSalesTarget],
  ['presencesessions', PresenceSession],
  ['sessioncatalogs', SessionCatalog]
];

function schemaIndexes(Model) {
  return Model?.schema?.indexes?.().map(([key, options]) => ({
    key,
    ...options
  })) || [];
}

export async function ensureTenantCollectionsAndIndexes(db) {
  for (const [collectionName, Model] of TENANT_COLLECTIONS) {
    const existing = await db.listCollections({ name: collectionName }).toArray();
    if (!existing.length) {
      await db.createCollection(collectionName);
    }

    const indexes = schemaIndexes(Model);
    if (indexes.length) {
      await db.collection(collectionName).createIndexes(indexes);
    }
  }

}

export async function ensurePlatformAndTenantCollections(db) {
  await ensureTenantCollectionsAndIndexes(db);
  const companies = await Company.find({ databaseName: { $ne: '' } })
    .select('databaseName')
    .lean();
  const databaseNames = [...new Set(companies.map((company) => company.databaseName))];
  for (const databaseName of databaseNames) {
    const tenantConnection = mongoose.connection.useDb(databaseName, { useCache: true });
    await ensureTenantCollectionsAndIndexes(tenantConnection.db);
  }
}

export async function seedTenantCompany(db, company, owner) {
  const now = new Date();
  const companyId = String(company.companyId);
  const ownerId = new mongoose.Types.ObjectId();

  await db.collection('companysettings').updateOne(
    { _id: companyId },
    {
      $setOnInsert: {
        _id: companyId,
        companyId,
        companyName: company.name,
        secondaryName: company.secondaryName,
        tagline: company.tagline,
        address: company.address,
        hotline: company.hotline,
        logoUrl: company.logoUrl,
        customFields: [],
        paymentMethods: [],
        invoiceHeaderFields: [],
        createdAt: now,
        updatedAt: now
      }
    },
    { upsert: true }
  );

  await db.collection('users').updateOne(
    { email: owner.email },
    {
      $setOnInsert: {
        _id: ownerId,
        name: owner.name,
        email: owner.email,
        passwordHash: owner.passwordHash,
        role: owner.role,
        companyRole: 'SuperAdmin',
        status: 'active',
        companyId,
        createdAt: now,
        updatedAt: now
      }
    },
    { upsert: true }
  );

  return db.collection('users').findOne({ email: owner.email });
}
