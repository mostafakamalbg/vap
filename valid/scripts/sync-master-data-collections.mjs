import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import dbConnect from '../lib/mongodb.js';
import {
  AdminDirectory,
  BusinessRecord,
  Dealer,
  Invoice,
  OfficerDirectory,
  Payment,
  Product,
  SalesOfficer,
  User
} from '../lib/models.js';
import { syncAdminDirectoryRecord } from '../lib/adminDirectory.js';
import {
  isRemovedOfficerIdentity,
  isRemovedOfficerRosterEntry,
  mergeOfficerRecords
} from '../shared/officerIdentity.js';
import { isActiveUserStatus, isAdminRole, isHierarchyRole, normalizeRole, LOGISTIC_OFFICER_ROLE } from '../shared/roles.js';
import { formatDealerCode } from '../shared/codes.js';

const apply = process.argv.includes('--apply');
mongoose.set('autoIndex', false);
const unknownArguments = process.argv.slice(2).filter((argument) => argument !== '--apply' && argument !== '--dry-run');
if (unknownArguments.length) {
  throw new Error(`Unknown argument(s): ${unknownArguments.join(', ')}`);
}

async function fingerprint(Model, filter = {}) {
  const hash = createHash('sha256');
  let count = 0;
  const cursor = Model.find(filter).sort({ _id: 1 }).lean().cursor();
  for await (const document of cursor) {
    hash.update(JSON.stringify(document));
    hash.update('\n');
    count += 1;
  }
  return { count, sha256: hash.digest('hex') };
}

async function snapshotProtectedData(existingDealerIds) {
  const snapshots = {};
  for (const [name, Model] of [
    ['invoices', Invoice],
    ['payments', Payment],
    ['products', Product]
  ]) {
    snapshots[name] = await fingerprint(Model);
  }
  snapshots.legacyRecords = await fingerprint(BusinessRecord, {
    type: { $nin: ['officers', 'dealers'] }
  });
  snapshots.existingDealers = await fingerprint(Dealer, {
    id: { $in: existingDealerIds }
  });
  return snapshots;
}

function assertSnapshotsEqual(before, after) {
  for (const name of Object.keys(before)) {
    if (before[name].count !== after[name].count
      || before[name].sha256 !== after[name].sha256) {
      throw new Error(`Protected data changed during migration: ${name}`);
    }
  }
}

function profileFromSalesSummary(record) {
  return {
    id: String(record.officerId || record.officerCode || ''),
    officerId: String(record.officerId || ''),
    code: String(record.officerCode || ''),
    officerCode: String(record.officerCode || ''),
    name: String(record.officerName || ''),
    phone: String(record.mobileNo || ''),
    designation: ''
  };
}

function profileFromUser(user) {
  const role = normalizeRole(user.role);
  return {
    id: String(user.officerId || user._id),
    officerId: String(user.officerId || ''),
    userId: String(user._id),
    code: String(user.officerCode || ''),
    officerCode: String(user.officerCode || ''),
    name: String(user.name || ''),
    phone: String(user.phone || ''),
    territory: String(user.territory || ''),
    designation: role,
    role
  };
}

async function main() {
  if (!await dbConnect()) throw new Error('MongoDB is not configured.');

  const [
    legacyOfficers,
    existingOfficers,
    salesSummaries,
    users,
    legacyDealers,
    existingDealers
  ] = await Promise.all([
    BusinessRecord.find({ type: 'officers' }).select('_id recordId data').lean(),
    OfficerDirectory.find({}).lean(),
    SalesOfficer.find({}).select('officerId officerCode officerName mobileNo').lean(),
    User.find({}).select('name email role status officerId officerCode phone territory').lean(),
    BusinessRecord.find({ type: 'dealers' }).select('recordId data').lean(),
    Dealer.find({}).select('id code').lean()
  ]);
  const existingDealerIds = existingDealers.map((dealer) => String(dealer.id));
  const existingDealerCodes = new Set(
    existingDealers.map((dealer) => formatDealerCode(dealer.code)).filter(Boolean)
  );
  const protectedBefore = await snapshotProtectedData(existingDealerIds);

  const removedOfficerLegacyRecords = legacyOfficers.filter((record) => (
    isRemovedOfficerIdentity(record.data)
  ));
  const removedOfficerDirectoryRecords = existingOfficers.filter(isRemovedOfficerIdentity);
  const removedSalesIds = salesSummaries
    .filter(isRemovedOfficerIdentity)
    .map((record) => record._id);

  const profiles = mergeOfficerRecords([
    ...legacyOfficers.map((record) => record.data),
    ...existingOfficers,
    ...salesSummaries.map(profileFromSalesSummary),
    ...users
      .filter((user) => isHierarchyRole(user.role)
        || normalizeRole(user.role) === LOGISTIC_OFFICER_ROLE)
      .filter((user) => isActiveUserStatus(user.status))
      .map(profileFromUser)
  ].filter((record) => record && !isRemovedOfficerRosterEntry(record)))
    .filter((record) => !isRemovedOfficerRosterEntry(record));

  const officerInserts = profiles.map((profile) => {
    const id = String(profile.id || profile.officerId || profile.code || profile.officerCode || '').trim();
    const { _id, __v, ...profileData } = profile;
    return {
      id,
      ...profileData,
      name: String(profile.name || profile.officerName || '').trim(),
      code: String(profile.code || profile.officerCode || ''),
      rosterStatus: 'active'
    };
  }).filter((profile) => profile.id && profile.name);

  const legacyDealerInserts = [];
  const plannedDealerCodes = new Set(existingDealerCodes);
  for (const record of legacyDealers) {
    const data = record.data || {};
    const id = String(data.id || record.recordId || '').trim();
    if (!id) continue;
    const code = formatDealerCode(data.code);
    if (code && plannedDealerCodes.has(code)) continue;
    if (code) plannedDealerCodes.add(code);
    legacyDealerInserts.push({ id, data: { ...data, id } });
  }

  const adminUsers = users.filter((user) => isAdminRole(user.role));
  const existingDirectoryById = new Set(existingOfficers.map((record) => String(record.id)));
  const existingAdminAccountIds = new Set((await AdminDirectory.find({}).select('accountId').lean())
    .map((record) => String(record.accountId)));

  const plan = {
    mode: apply ? 'apply' : 'dry-run',
    sourceOfficerRecords: legacyOfficers.length,
    officerDirectoryRecords: existingOfficers.length,
    officerProfilesToAdd: officerInserts.filter((profile) => !existingDirectoryById.has(profile.id)).length,
    exactOfficerRecordsToArchive: removedOfficerLegacyRecords.length
      + removedOfficerDirectoryRecords.length
      + removedSalesIds.length,
    legacyDealerRecords: legacyDealers.length,
    legacyDealerProfilesToAdd: legacyDealerInserts.filter((record) => (
      !existingDealerIds.includes(record.id)
    )).length,
    adminAccounts: adminUsers.length,
    adminProfilesToAdd: adminUsers.filter((user) => !existingAdminAccountIds.has(String(user._id))).length,
    protectedDataBefore: protectedBefore
  };
  console.log(JSON.stringify(plan, null, 2));
  if (!apply) {
    console.log('Dry run only. Re-run with --apply to perform additive sync and reversible roster archival.');
    return;
  }

  await Promise.all([
    OfficerDirectory.createIndexes(),
    AdminDirectory.createIndexes()
  ]);

  for (const profile of officerInserts) {
    const existing = await OfficerDirectory.findOne({
      $or: [{ id: profile.id }, ...(profile.code ? [{ code: profile.code }] : [])]
    }).select('id').lean();
    if (existing) continue;
    await OfficerDirectory.updateOne(
      { id: profile.id },
      { $setOnInsert: profile },
      { upsert: true, runValidators: true }
    );
  }

  for (const record of removedOfficerLegacyRecords) {
    await BusinessRecord.updateOne(
      { _id: record._id },
      { $set: { 'data.rosterStatus': 'removed' } }
    );
  }
  for (const record of removedOfficerDirectoryRecords) {
    await OfficerDirectory.updateOne(
      { _id: record._id },
      { $set: { rosterStatus: 'removed' } }
    );
  }
  for (const id of removedSalesIds) {
    await SalesOfficer.updateOne({ _id: id }, { $set: { rosterStatus: 'removed' } });
  }

  for (const record of legacyDealerInserts) {
    const existingById = await Dealer.findOne({ id: record.id }).select('id').lean();
    const code = formatDealerCode(record.data.code);
    if (existingById || (code && existingDealerCodes.has(code))) continue;
    await Dealer.updateOne(
      { id: record.id },
      { $setOnInsert: record.data },
      { upsert: true, runValidators: true }
    );
    if (code) existingDealerCodes.add(code);
  }

  for (const user of adminUsers) {
    await syncAdminDirectoryRecord(user);
  }

  const protectedAfter = await snapshotProtectedData(existingDealerIds);
  assertSnapshotsEqual(protectedBefore, protectedAfter);
  console.log(JSON.stringify({
    completed: true,
    officerDirectoryCount: await OfficerDirectory.countDocuments(),
    adminDirectoryCount: await AdminDirectory.countDocuments(),
    dealerCount: await Dealer.countDocuments(),
    protectedDataAfter: protectedAfter,
    protectedDataVerifiedUnchanged: true
  }, null, 2));
}

try {
  await main();
} finally {
  await mongoose.disconnect();
}
