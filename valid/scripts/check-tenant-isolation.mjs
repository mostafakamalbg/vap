import mongoose from 'mongoose';
import dbConnect from '../lib/mongodb.js';
import {
  getTenantDatabase,
  resolveTenantDatabaseName
} from '../lib/tenantResolver.js';

if (!process.argv.includes('--dry-run')) {
  throw new Error('This check is read-only. Re-run with --dry-run.');
}

if (!await dbConnect()) {
  throw new Error('MONGODB_URI or MONGO_URI is not configured.');
}

const platformDatabase = mongoose.connection.db;
const validDatabase = getTenantDatabase(
  resolveTenantDatabaseName('valid-agro')
).db;
const mohanandaDatabase = getTenantDatabase(
  resolveTenantDatabaseName('mohananda-agro')
).db;

const legacyCompanyFilter = {
  $or: [
    { companyId: 'valid-agro' },
    { companyId: { $exists: false } },
    { companyId: null },
    { companyId: '' }
  ]
};

async function inspectCollection(database, collectionName) {
  const collections = await database.listCollections({ name: collectionName }).toArray();
  if (!collections.length) {
    return { exists: false, count: 0, indexes: [] };
  }
  const collection = database.collection(collectionName);
  return {
    exists: true,
    count: await collection.countDocuments({}),
    indexes: (await collection.indexes()).map((index) => ({
      name: index.name,
      key: index.key,
      unique: Boolean(index.unique)
    }))
  };
}

async function countIds(database, collectionName, filter) {
  const collection = database.collection(collectionName);
  const documents = await collection.find(filter, { projection: { _id: 1 } }).toArray();
  return new Set(documents.map((document) => String(document._id)));
}

async function getCollectionSeparation(database) {
  const users = await inspectCollection(database, 'users');
  const dealers = await inspectCollection(database, 'dealers');
  if (!users.exists || !dealers.exists) {
    return {
      users: users,
      dealers: dealers,
      passwordHashInDealers: 0,
      shopNameInUsers: 0
    };
  }
  return {
    users,
    dealers,
    passwordHashInDealers: await database.collection('dealers').countDocuments({
      passwordHash: { $exists: true }
    }),
    shopNameInUsers: await database.collection('users').countDocuments({
      shopName: { $exists: true }
    })
  };
}

const [
  platformUsers,
  platformDealers,
  validSourceUserIds,
  validSourceDealerIds,
  validTargetUserIds,
  validTargetDealerIds
] = await Promise.all([
  inspectCollection(platformDatabase, 'users'),
  inspectCollection(platformDatabase, 'dealers'),
  countIds(platformDatabase, 'users', legacyCompanyFilter),
  countIds(platformDatabase, 'dealers', legacyCompanyFilter),
  countIds(validDatabase, 'users', {}),
  countIds(validDatabase, 'dealers', {})
]);

const validSeparation = await getCollectionSeparation(validDatabase);
const mohanandaSeparation = await getCollectionSeparation(mohanandaDatabase);

console.log(JSON.stringify({
  mode: 'dry-run',
  destructiveOperations: 'none',
  mapping: {
    platform: platformDatabase.databaseName,
    'valid-agro': validDatabase.databaseName,
    'mohananda-agro': mohanandaDatabase.databaseName,
    'fosol-surokkha': 'excluded'
  },
  collections: {
    platform: {
      users: platformUsers,
      dealers: platformDealers
    },
    validAgro: validSeparation,
    mohanandaAgro: mohanandaSeparation
  },
  migrationCheck: {
    sourceValidUsers: validSourceUserIds.size,
    sourceValidDealers: validSourceDealerIds.size,
    targetValidUsers: validTargetUserIds.size,
    targetValidDealers: validTargetDealerIds.size,
    overlappingUserIds: [...validSourceUserIds].filter((id) => validTargetUserIds.has(id)).length,
    overlappingDealerIds: [...validSourceDealerIds].filter((id) => validTargetDealerIds.has(id)).length
  },
  requiredChecks: [
    'Verify source and target counts before any future copy.',
    'Verify overlapping IDs and companyId values.',
    'Verify users and dealers remain separate collections.',
    'Verify unique indexes are present in each dedicated database.',
    'Do not delete, drop, reset, or alter source records.'
  ]
}, null, 2));
