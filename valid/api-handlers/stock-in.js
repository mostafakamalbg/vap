import { randomUUID } from 'node:crypto';
import dbConnect from '../lib/mongodb.js';
import { authorize, hasSuperAdminAccess, verifyPassword } from '../lib/auth.js';
import { BusinessRecord, Product, User } from '../lib/models.js';
import { getCompanyId, getTenantDatabaseName } from '../lib/companyContext.js';
import { transactionOptions, withTransactionFallback } from '../lib/transactions.js';
import { getStockInQuantities, isValidStockInQuantities } from '../shared/quantityUnits.js';
import { STOCK_RECONCILIATION_START_DATE } from '../shared/stockReconciliation.js';
import { getInvoiceSessionForDate } from '../shared/sessions.js';
import {
  ADMIN_ROLES,
  LOGISTIC_OFFICER_ROLE,
  isGeneralAdminRole,
  isLogisticOfficerRole
} from '../shared/roles.js';
import { createApprovalRequest } from '../lib/approvalRequests.js';
import {
  createStockInChallanSnapshot,
  assertStockInSnapshot,
  getStockInRecordData,
  loadStockInChallan,
  saveStockInRevision
} from '../lib/stockInMutations.js';
import { getStockInChallanKey } from '../shared/stockInChallans.js';
import { canEditStockInDirectly } from '../shared/stockInPermissions.js';
import { getStockInRevisionChanges } from '../shared/stockInRevisions.js';
import {
  canAccessHeadOfficeStock,
  DEFAULT_DEPOT_ID,
  getLogisticOfficerDepotId,
  isValidDepotId,
  resolveRecordDepotId
} from '../shared/depots.js';

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function redactSensitiveErrorText(value) {
  return String(value || '')
    .replace(/mongodb(?:\+srv)?:\/\/[^\s"'`,]+/gi, '[redacted MongoDB URI]')
    .replace(/([?&](?:authSource|user|username|password|pwd)=)[^&\s"'`,]+/gi, '$1[redacted]');
}

function getErrorValidationDetails(errors) {
  if (!errors) return null;
  const entries = Array.isArray(errors)
    ? errors.map((error, index) => [String(index), error])
    : Object.entries(errors);
  return Object.fromEntries(entries.map(([key, value]) => [
    key,
    value && typeof value === 'object'
      ? {
        name: String(value.name || ''),
        kind: String(value.kind || ''),
        path: String(value.path || ''),
        code: typeof value.code === 'string' || typeof value.code === 'number'
          ? value.code
          : null,
        message: redactSensitiveErrorText(value.message || value)
      }
      : redactSensitiveErrorText(value)
  ]));
}

function logStockInError(operation, error, requestId) {
  const cause = error?.cause;
  const details = (value) => ({
    name: String(value?.name || 'UnknownError'),
    code: typeof value?.code === 'string' || typeof value?.code === 'number'
      ? value.code
      : null,
    codeName: String(value?.codeName || ''),
    message: redactSensitiveErrorText(value?.message || value),
    errors: getErrorValidationDetails(value?.errors),
    keyPattern: value?.keyPattern && typeof value.keyPattern === 'object'
      ? value.keyPattern
      : null,
    stack: redactSensitiveErrorText(value?.stack || '')
  });
  console.error(JSON.stringify({
    event: 'stock_in.failure',
    route: '/api/stock-in',
    operation,
    requestId,
    tenant: getCompanyId(),
    database: getTenantDatabaseName(),
    ...details(error),
    ...(cause ? { cause: details(cause) } : {})
  }));
}

function getStockInFailure(error, fallbackMessage, fallbackCode) {
  if ([400, 401, 403, 404, 409, 422].includes(Number(error?.statusCode))) {
    return {
      statusCode: Number(error.statusCode),
      body: { code: 'STOCK_IN_REQUEST_REJECTED', message: error.message }
    };
  }
  if (error?.code === 11000) {
    return {
      statusCode: 409,
      body: {
        code: 'STOCK_IN_DUPLICATE',
        message: 'এই স্টক-ইন রেকর্ডটি আগে থেকেই আছে। আবার জমা দেওয়ার আগে হিস্ট্রি দেখুন।'
      }
    };
  }
  if (['ValidationError', 'CastError'].includes(error?.name)) {
    return {
      statusCode: 400,
      body: {
        code: 'STOCK_IN_INVALID_DATA',
        message: 'স্টক-ইন তথ্য সঠিক নয়; পণ্য ও পরিমাণ যাচাই করুন।'
      }
    };
  }
  if ([
    'MongoConnectionError',
    'MongoServerSelectionError',
    'MongoNetworkError'
  ].includes(error?.name)) {
    return {
      statusCode: 503,
      body: {
        code: 'STOCK_IN_DATABASE_UNAVAILABLE',
        message: 'ডাটাবেজে সাময়িক সমস্যা হয়েছে; কিছুক্ষণ পর আবার চেষ্টা করুন।'
      }
    };
  }
  if ([
    'MongoNetworkTimeoutError',
    'MongoOperationTimeoutError',
    'ETIMEDOUT'
  ].includes(error?.name) || error?.code === 'ETIMEDOUT') {
    return {
      statusCode: 504,
      body: {
        code: 'STOCK_IN_DATABASE_TIMEOUT',
        message: 'ডাটাবেজে সংযোগের সময়সীমা শেষ হয়েছে; আবার চেষ্টা করুন।'
      }
    };
  }
  return {
    statusCode: 500,
    body: { code: fallbackCode, message: fallbackMessage }
  };
}

function sendStockInFailure(res, operation, error, fallbackMessage, fallbackCode) {
  const requestId = randomUUID();
  logStockInError(operation, error, requestId);
  const failure = getStockInFailure(error, fallbackMessage, fallbackCode);
  return res.status(failure.statusCode).json({
    ...failure.body,
    requestId
  });
}

function getCartons(input) {
  return Number(input?.cartons ?? input?.quantity);
}

function isValidEntry(input) {
  const cartons = getCartons(input);
  return Boolean(
    input
    && String(input.productId || '').trim()
    && String(input.sku || '').trim()
    && isValidDate(input.date)
    && Number.isSafeInteger(cartons)
    && cartons > 0
  );
}

function getChallanSharedFields(input) {
  const fields = [
    'date',
    'depotId',
    'source',
    'batchNo',
    'challanNo',
    'challanNumber',
    'invoiceNo',
    'voucherNo',
    'referenceId',
    'referenceNo',
    'referenceID',
    'refId',
    'mfgDate',
    'expDate',
    'receivedBy',
    'note'
  ];
  return Object.fromEntries(fields
    .filter((field) => Object.hasOwn(input, field))
    .map((field) => [field, input[field]]));
}

function getStockInTargetIds(records) {
  return [...new Set(records.flatMap((record) => [
    record.recordId,
    record.data?.id
  ]).filter(Boolean))];
}

function getStockInSnapshots(records) {
  return records.map((record) => ({
    id: record.recordId,
    data: getStockInRecordData(record),
    recordUpdatedAt: record.updatedAt
  }));
}

async function prepareStockInEntries(currentRecords, input, session) {
  const rawItems = Array.isArray(input.items) ? input.items : [input];
  if (!rawItems.length || rawItems.length > 200) {
    const error = new Error('চালানে অন্তত একটি পণ্য এবং সর্বোচ্চ ২০০টি পণ্য দিন।');
    error.statusCode = 400;
    throw error;
  }
  const sharedFields = getChallanSharedFields(input);
  const currentById = new Map(currentRecords.flatMap((record) => [
    [String(record.recordId || ''), record],
    [String(record.data?.id || ''), record]
  ]).filter(([id]) => id));
  const selectedIds = new Set();
  const products = new Map();
  const revisedEntries = [];

  for (const rawItem of rawItems) {
    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
      const error = new Error('চালানের পণ্যের তথ্য সঠিক নয়।');
      error.statusCode = 400;
      throw error;
    }
    const requestedId = String(rawItem?.id || '').trim();
    const current = requestedId
      ? currentById.get(requestedId)
      : (rawItems.length === 1 ? currentRecords[0] : null);
    const currentRecordId = String(current?.recordId || '');
    if (requestedId && (!current || selectedIds.has(currentRecordId))) {
      const error = new Error('চালানের পণ্য তালিকা সঠিক নয়; আবার খুলে সম্পাদনা করুন।');
      error.statusCode = 409;
      throw error;
    }
    if (requestedId) selectedIds.add(currentRecordId);
    const id = current?.recordId || `STK-IN-${randomUUID()}`;
    const itemFields = Object.fromEntries(
      ['productId', 'sku', 'cartons', 'quantity']
        .filter((field) => Object.hasOwn(rawItem, field))
        .map((field) => [field, rawItem[field]])
    );
    const revised = {
      ...(current ? getStockInRecordData(current) : {}),
      ...itemFields,
      ...sharedFields,
      id
    };
    if (current) revised.depotId = resolveRecordDepotId(getStockInRecordData(current));
    delete revised.items;
    revised.cartons = getCartons(revised);
    revised.quantity = revised.cartons;
    if (!isValidEntry(revised)) {
      const error = new Error('স্টক-ইন তারিখ, পণ্য ও সঠিক পরিমাণ দিন।');
      error.statusCode = 400;
      throw error;
    }

    const productId = String(revised.productId).trim();
    let product = products.get(productId);
    if (!product) {
      const query = Product.findOne({ id: productId });
      if (session) query.session(session);
      product = await query.lean();
      if (!product) {
        const error = new Error('নির্বাচিত পণ্যটি পাওয়া যায়নি।');
        error.statusCode = 404;
        throw error;
      }
      products.set(productId, product);
    }
    const sku = String(revised.sku).trim();
    const variant = product.variants?.find((item) => item.sku === sku);
    if (!variant) {
      const error = new Error('নির্বাচিত পণ্য বা প্যাক সাইজ পাওয়া যায়নি।');
      error.statusCode = 400;
      throw error;
    }
    const packPerBox = Number(variant.packPerBox);
    if (!Number.isSafeInteger(packPerBox) || packPerBox < 1) {
      const error = new Error('নির্বাচিত পণ্যের প্যাক তথ্য সঠিক নয়।');
      error.statusCode = 409;
      throw error;
    }
    const quantities = getStockInQuantities({
      ...variant,
      productName: product.name,
      generic: product.generic
    }, revised.cartons);
    if (!isValidStockInQuantities(quantities)) {
      const error = new Error('স্টক পরিমাণ সঠিকভাবে হিসাব করা যায়নি; প্যাক ও মজুত তথ্য যাচাই করুন।');
      error.statusCode = 400;
      throw error;
    }
    revised.productId = productId;
    revised.productName = product.name;
    revised.sku = sku;
    revised.quantityPieces = quantities.quantityPieces;
    revised.quantityUnit = quantities.quantityUnit;
    revised.packPerBox = packPerBox;
    revised.size = variant.size || '';
    revised.session = getInvoiceSessionForDate(revised.date);
    revisedEntries.push(revised);
  }

  if (new Set(revisedEntries.map((entry) => entry.id)).size !== revisedEntries.length) {
    const error = new Error('চালানের প্রতিটি পণ্যের আলাদা রেকর্ড আইডি থাকা আবশ্যক।');
    error.statusCode = 400;
    throw error;
  }
  return revisedEntries;
}

async function hasDirectStockInAccess(user) {
  const superAdminAccess = await hasSuperAdminAccess(user);
  return canEditStockInDirectly(user, superAdminAccess);
}

export default async function handler(req, res) {
  if (!['POST', 'PATCH', 'DELETE'].includes(req.method)) return res.status(405).json({ error: 'Method Not Allowed' });
  try {
    if (!await dbConnect()) return res.status(503).json({ error: 'MongoDB is not configured.' });
  } catch (error) {
    return sendStockInFailure(
      res,
      'database_connect',
      error,
      'ডাটাবেজে সংযোগ করা যায়নি; পরে আবার চেষ্টা করুন।',
      'STOCK_IN_DATABASE_UNAVAILABLE'
    );
  }
  const user = await authorize(req, res, [...ADMIN_ROLES, LOGISTIC_OFFICER_ROLE]);
  if (!user) return;
  const logisticDepotId = isLogisticOfficerRole(user.role)
    ? getLogisticOfficerDepotId(user)
    : '';
  if (isGeneralAdminRole(user.role) && ['PATCH', 'DELETE'].includes(req.method)) {
    return res.status(403).json({ error: 'জেনারেল অ্যাডমিন সরাসরি স্টক-ইন সম্পাদনা বা মুছতে পারবেন না।' });
  }

  const verifyCurrentPassword = async (password) => {
    if (typeof password !== 'string' || !password || password.length > 128) return false;
    const credential = await User.findById(user._id).select('+passwordHash').lean();
    return Boolean(credential && await verifyPassword(password, credential.passwordHash));
  };

  if (req.method === 'POST' && req.body?.action === 'verify-password') {
    try {
      if (!await verifyCurrentPassword(req.body.password)) {
        return res.status(401).json({ error: 'সঠিক অ্যাডমিন পাসওয়ার্ড দিন।' });
      }
      return res.status(200).json({ verified: true });
    } catch (error) {
      return sendStockInFailure(
        res,
        'verify_password',
        error,
        'পাসওয়ার্ড যাচাই করা যায়নি।',
        'STOCK_IN_PASSWORD_VERIFICATION_FAILED'
      );
    }
  }

  if (req.method === 'PATCH') {
    const id = String(req.body?.id || '').trim();
    const input = req.body?.entry;
    if (!id || !input || typeof input !== 'object' || Array.isArray(input)) {
      return res.status(400).json({ error: 'সংশোধনের জন্য স্টক-ইন চালান নির্বাচন করুন।' });
    }
    try {
      const directAccess = await hasDirectStockInAccess(user);
      if (!directAccess && !await verifyCurrentPassword(req.body?.password)) {
        return res.status(401).json({ error: 'সঠিক অ্যাডমিন পাসওয়ার্ড দিন।' });
      }
      const loaded = await loadStockInChallan(id, null, logisticDepotId);
      if (!loaded) return res.status(404).json({ error: 'স্টক-ইন চালান পাওয়া যায়নি।' });
      if (
        resolveRecordDepotId(loaded.anchor.data) === 'head-office'
        && !canAccessHeadOfficeStock(user.role)
      ) {
        return res.status(403).json({ error: 'হেড অফিস স্টক-ইন চালান সংশোধনের অনুমতি নেই।' });
      }
      if (loaded.anchor.data?.deletedAt) {
        return res.status(409).json({ error: 'মুছে ফেলা স্টক-ইন চালান সংশোধন করা যাবে না।' });
      }
      const currentRecords = Array.isArray(input.items)
        ? loaded.records
        : loaded.records.filter((record) => record.recordId === loaded.anchor.recordId);
      const targetId = Array.isArray(input.items)
        ? loaded.records[0]?.recordId || loaded.anchor.recordId
        : currentRecords[0]?.recordId || loaded.anchor.recordId;
      const targetIds = getStockInTargetIds(loaded.records);
      if (!currentRecords.length) {
        return res.status(409).json({ error: 'সক্রিয় স্টক-ইন পণ্য পাওয়া যায়নি।' });
      }
      const originalEntries = Array.isArray(req.body?.originalEntries)
        ? req.body.originalEntries
        : getStockInSnapshots(currentRecords);
      const conflictingRequest = await BusinessRecord.findOne({
        type: 'approvalRequests',
        'data.targetId': { $in: targetIds },
        'data.requestType': { $in: ['stock_in_update', 'stock_in_delete'] },
        'data.status': { $in: ['pending_super_admin_approval', 'processing_super_admin_approval'] }
      }).select('recordId data.status').lean();
      if (
        conflictingRequest
        && (!directAccess || conflictingRequest.data?.status === 'processing_super_admin_approval')
      ) {
        return res.status(409).json({ error: 'এই চালানের আরেকটি পরিবর্তন অনুমোদন বা প্রক্রিয়াধীন আছে।' });
      }
      assertStockInSnapshot(currentRecords, originalEntries);
      const revisedEntries = await prepareStockInEntries(currentRecords, input);
      if (revisedEntries.some((entry) => (
        resolveRecordDepotId(entry) === 'head-office'
        && !canAccessHeadOfficeStock(user.role)
      ))) {
        return res.status(403).json({ error: 'হেড অফিসে স্টক-ইন সংরক্ষণের অনুমতি নেই।' });
      }
      const identity = getStockInChallanKey(revisedEntries[0]);
      if (revisedEntries.some((entry) => getStockInChallanKey(entry) !== identity)) {
        return res.status(400).json({ error: 'একটি চালানের সব পণ্যের তারিখ ও চালান নম্বর একই হতে হবে।' });
      }
      const revisionChanges = getStockInRevisionChanges(
        currentRecords.map((record) => ({
          ...getStockInRecordData(record),
          id: record.recordId
        })),
        revisedEntries
      );
      if (!revisionChanges.length) {
        return res.status(200).json({
          pendingApproval: false,
          unchanged: true,
          entries: currentRecords.map(getStockInRecordData)
        });
      }
      if (directAccess) {
        let savedEntries = [];
        await withTransactionFallback(async (session) => {
          const current = await loadStockInChallan(id, session, logisticDepotId);
          if (!current || current.anchor.data?.deletedAt) {
            const error = new Error('স্টক-ইন চালানটি আর সক্রিয় নেই।');
            error.statusCode = 409;
            throw error;
          }
          const recordsToUpdate = Array.isArray(input.items)
            ? current.records
            : current.records.filter((record) => record.recordId === current.anchor.recordId);
          assertStockInSnapshot(recordsToUpdate, originalEntries);
          savedEntries = await saveStockInRevision(recordsToUpdate, revisedEntries, {
            deletedBy: String(user.name || ''),
            deletedByRole: String(user.role || '')
          }, session);
          await BusinessRecord.updateMany({
            type: 'approvalRequests',
            'data.targetId': { $in: targetIds },
            'data.requestType': { $in: ['stock_in_update', 'stock_in_delete'] },
            'data.status': 'pending_super_admin_approval'
          }, {
            $set: {
              'data.status': 'superseded',
              'data.decidedBy': String(user.name || ''),
              'data.decidedByRole': String(user.role || ''),
              'data.decidedAt': new Date(),
              'data.resolutionNote': 'সুপার অ্যাডমিন/MD/Chairman সরাসরি চালান সংশোধন করেছেন।'
            }
          }, transactionOptions(session));
        });
        return res.status(200).json({ pendingApproval: false, entries: savedEntries });
      }
      const approvalRequest = await createApprovalRequest({
        requestType: 'stock_in_update',
        targetId,
        original: revisionChanges
          .filter((change) => change.oldEntry)
          .map((change) => ({ id: change.id, data: change.oldEntry })),
        proposed: {
          grouped: Array.isArray(input.items),
          entries: revisionChanges
            .map((change) => change.newEntry)
            .filter(Boolean),
          changes: revisionChanges,
          challanSnapshot: createStockInChallanSnapshot(currentRecords),
          requestedBy: String(user.name || ''),
          requestedByRole: String(user.role || '')
        },
        user
      });
      return res.status(202).json({ pendingApproval: true, approvalRequest });
    } catch (error) {
      if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
      return sendStockInFailure(
        res,
        'update',
        error,
        'স্টক-ইন সংশোধনের অনুরোধ জমা করা যায়নি।',
        'STOCK_IN_UPDATE_FAILED'
      );
    }
  }

  if (req.method === 'DELETE') {
    const id = String(req.body?.id || '').trim();
    if (!id) return res.status(400).json({ error: 'মুছে ফেলার জন্য স্টক-ইন চালান নির্বাচন করুন।' });
    try {
      const directAccess = await hasDirectStockInAccess(user);
      if (!directAccess && !await verifyCurrentPassword(req.body?.password)) {
        return res.status(401).json({ error: 'সঠিক অ্যাডমিন পাসওয়ার্ড দিন।' });
      }
      const loaded = await loadStockInChallan(id, null, logisticDepotId);
      if (!loaded) return res.status(404).json({ error: 'স্টক-ইন চালান পাওয়া যায়নি।' });
      if (
        resolveRecordDepotId(loaded.anchor.data) === 'head-office'
        && !canAccessHeadOfficeStock(user.role)
      ) {
        return res.status(403).json({ error: 'হেড অফিস স্টক-ইন চালান মুছে ফেলার অনুমতি নেই।' });
      }
      if (loaded.anchor.data?.deletedAt) {
        return res.status(409).json({ error: 'স্টক-ইন চালানটি আগেই মুছে ফেলা হয়েছে।' });
      }
      const originalEntries = Array.isArray(req.body?.originalEntries)
        ? req.body.originalEntries
        : getStockInSnapshots(loaded.records);
      const conflictingRequest = await BusinessRecord.findOne({
        type: 'approvalRequests',
        'data.targetId': { $in: getStockInTargetIds(loaded.records) },
        'data.requestType': { $in: ['stock_in_update', 'stock_in_delete'] },
        'data.status': { $in: ['pending_super_admin_approval', 'processing_super_admin_approval'] }
      }).select('recordId data.status').lean();
      if (
        conflictingRequest
        && (!directAccess || conflictingRequest.data?.status === 'processing_super_admin_approval')
      ) {
        return res.status(409).json({ error: 'এই চালানের আরেকটি পরিবর্তন অনুমোদন বা প্রক্রিয়াধীন আছে।' });
      }
      assertStockInSnapshot(loaded.records, originalEntries);
      if (directAccess) {
        await withTransactionFallback(async (session) => {
          const current = await loadStockInChallan(id, session, logisticDepotId);
          if (!current || current.anchor.data?.deletedAt) {
            const error = new Error('স্টক-ইন চালানটি আর সক্রিয় নেই।');
            error.statusCode = 409;
            throw error;
          }
          assertStockInSnapshot(current.records, originalEntries);
          await saveStockInRevision(current.records, [], {
            deletedBy: String(user.name || ''),
            deletedByRole: String(user.role || '')
          }, session);
          await BusinessRecord.updateMany({
            type: 'approvalRequests',
            'data.targetId': { $in: getStockInTargetIds(current.records) },
            'data.requestType': { $in: ['stock_in_update', 'stock_in_delete'] },
            'data.status': 'pending_super_admin_approval'
          }, {
            $set: {
              'data.status': 'superseded',
              'data.decidedBy': String(user.name || ''),
              'data.decidedByRole': String(user.role || ''),
              'data.decidedAt': new Date(),
              'data.resolutionNote': 'সুপার অ্যাডমিন/MD/Chairman সরাসরি চালান নিষ্পত্তি করেছেন।'
            }
          }, transactionOptions(session));
        });
        return res.status(200).json({ pendingApproval: false, deleted: true });
      }
      const approvalRequest = await createApprovalRequest({
        requestType: 'stock_in_delete',
        targetId: loaded.records[0]?.recordId || loaded.anchor.recordId,
        original: getStockInSnapshots(loaded.records),
        originalUpdatedAt: Object.fromEntries(loaded.records.map((record) => (
          [record.recordId, record.updatedAt]
        ))),
        proposed: {
          requestedBy: String(user.name || ''),
          requestedByRole: String(user.role || '')
        },
        user
      });
      return res.status(202).json({ pendingApproval: true, approvalRequest });
    } catch (error) {
      if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
      return sendStockInFailure(
        res,
        'delete',
        error,
        'স্টক-ইন মুছে ফেলার অনুরোধ জমা করা যায়নি।',
        'STOCK_IN_DELETE_FAILED'
      );
    }
  }

  const inputs = Array.isArray(req.body?.entries) ? req.body.entries : [req.body || {}];
  if (!inputs.length || inputs.length > 200 || inputs.some((input) => !isValidEntry(input))) {
    return res.status(400).json({ error: 'স্টক-ইন তারিখ, পণ্য ও সঠিক পরিমাণ দিন।' });
  }

  const entries = inputs.map((input) => ({
    ...input,
    id: `STK-IN-${randomUUID()}`,
    depotId: input.depotId == null || String(input.depotId).trim() === ''
      ? DEFAULT_DEPOT_ID
      : String(input.depotId).trim(),
    productId: String(input.productId).trim(),
    sku: String(input.sku).trim(),
    cartons: getCartons(input),
    quantity: getCartons(input),
    receivedBy: String(input.receivedBy || user.name || '').trim(),
    createdById: String(user._id || ''),
    createdByName: String(user.name || ''),
    createdByRole: String(user.role || '')
  }));
  if (entries.some((entry) => !isValidDepotId(entry.depotId))) {
    return res.status(400).json({ error: 'সঠিক ডিপো নির্বাচন করুন।' });
  }
  if (
    entries.some((entry) => entry.depotId === 'head-office')
    && !canAccessHeadOfficeStock(user.role)
  ) {
    return res.status(403).json({ error: 'হেড অফিসে স্টক-ইন সংরক্ষণের অনুমতি নেই।' });
  }
  try {
    await withTransactionFallback(async (session) => {
      const options = transactionOptions(session);
      const loadedProducts = new Map();
      const changedProducts = new Map();
      for (const entry of entries) {
        let product = loadedProducts.get(String(entry.productId));
        if (!product) {
          let productQuery = Product.findOne({ id: String(entry.productId) });
          if (session) productQuery = productQuery.session(session);
          product = await productQuery;
          if (!product) {
            const error = new Error('নির্বাচিত পণ্যটি পাওয়া যায়নি।');
            error.statusCode = 404;
            throw error;
          }
          loadedProducts.set(String(entry.productId), product);
        }
        const variant = (product.variants || []).find((item) => item.sku === entry.sku);
        if (!variant) {
          const error = new Error('নির্বাচিত প্যাক সাইজটি পাওয়া যায়নি।');
          error.statusCode = 404;
          throw error;
        }
        const packPerBox = Number(variant.packPerBox);
        if (!Number.isSafeInteger(packPerBox) || packPerBox < 1) {
          const error = new Error('নির্বাচিত পণ্যের প্যাক তথ্য সঠিক নয়।');
          error.statusCode = 409;
          throw error;
        }
        const stockBase = entry.date >= STOCK_RECONCILIATION_START_DATE
          ? variant
          : { ...variant, stock: 0, stockCartons: 0 };
        const quantities = getStockInQuantities({
          productName: product.name,
          generic: product.generic,
          size: variant.size,
          packPerBox,
          stock: stockBase.stock,
          stockCartons: stockBase.stockCartons
        }, entry.cartons);
        if (!isValidStockInQuantities(quantities)) {
          const error = new Error('স্টক পরিমাণ সঠিকভাবে হিসাব করা যায়নি; প্যাক ও মজুত তথ্য যাচাই করুন।');
          error.statusCode = 400;
          throw error;
        }
        entry.quantityPieces = quantities.quantityPieces;
        entry.quantityUnit = quantities.quantityUnit;
        entry.packPerBox = packPerBox;
        if (entry.date >= STOCK_RECONCILIATION_START_DATE) {
          variant.stockCartons = quantities.stockCartons;
          variant.stock = quantities.stock;
          changedProducts.set(String(entry.productId), product);
        }
      }
      for (const product of changedProducts.values()) {
        product.markModified('variants');
        await product.save(options);
      }
      await BusinessRecord.insertMany(entries.map((entry) => ({
        type: 'stockInLogs',
        recordId: entry.id,
        data: entry
      })), options);
    });
    return res.status(201).json({ entries });
  } catch (error) {
    return sendStockInFailure(
      res,
      'save',
      error,
      'স্টক-ইন ও পণ্যের মজুত সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন; সমস্যা চললে ত্রুটি কোডটি প্রশাসককে জানান।',
      'STOCK_IN_SAVE_FAILED'
    );
  }
}
