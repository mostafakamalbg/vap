import dbConnect, { isMongoUnavailableError } from '../lib/mongodb.js';
import {
  BusinessRecord,
  Dealer,
  Invoice,
  OfficerDirectory,
  Payment,
  Product
} from '../lib/models.js';
import { authorize } from '../lib/auth.js';
import {
  isDealerAssignedToOfficer,
  normalizeDealerAssignment,
  normalizeOfficerCode
} from '../shared/codes.js';
import { getDealersWithOfficerCodes } from '../lib/dealerAssignments.js';
import {
  dateRangeCondition,
  parseReportMonth,
  parseSessionDateRange,
  sessionPrimaryCondition,
  sessionsMatch
} from '../shared/reportDateFilters.js';
import {
  normalizePaymentMethod,
  LEGACY_PAYMENT_RECORD_TYPES,
  PAYMENT_TYPES,
  deduplicatePayments,
  canonicalizePaymentType,
  getPaymentRecordTypeValue,
  resolvePaymentRecordType
} from '../shared/paymentMethods.js';
import { dealerHasOfficerPreviousDue } from '../shared/officerLedger.js';
import {
  isRemovedOfficerRosterEntry,
} from '../shared/officerIdentity.js';
import { getOfficerDirectoryRecords } from '../lib/officerDirectory.js';
import { getLogisticDepotProducts } from '../lib/depotStock.js';
import { roundCurrency } from '../shared/invoiceTotals.js';
import { getInvoiceSessionForDate, normalizeSessionText } from '../shared/sessions.js';
import { transactionOptions, withTransactionFallback } from '../lib/transactions.js';
import {
  ADMIN_ROLES,
  isAdminRole,
  isGeneralAdminRole,
  isLogisticOfficerRole,
  HIERARCHY_ROLE_VALUES,
  LOGISTIC_OFFICER_ROLE
} from '../shared/roles.js';
import { resolveHierarchyScope } from '../lib/hierarchy.js';
import {
  buildOfficerOwnerFilter,
  matchesOfficerScope
} from '../shared/hierarchy.js';
import { sortProductsByCode } from '../shared/productSorting.js';
import {
  canAccessHeadOfficeStock,
  DEFAULT_DEPOT_ID,
  getDepotRecordFilter,
  getLogisticOfficerDepotId,
  getGypsumStockBalances,
  isValidDepotId,
  resolveRecordDepotId
} from '../shared/depots.js';

const recordTypes = new Set([
  'products',
  'officers',
  'dealers',
  'invoices',
  'stockInLogs',
  'damageLogs',
  'payments',
  'salesAgreements',
  'gypsumStockBalances'
]);
const databaseModels = {
  products: Product,
  officers: OfficerDirectory,
  dealers: Dealer,
  invoices: Invoice,
  payments: Payment
};

function getRecordId(record, index) {
  return String(record?.id || record?.officerId || record?._id || `${Date.now()}-${index}`);
}

function normalizePaymentRecord(payment) {
  const paymentType = resolvePaymentRecordType(payment);
  return {
    ...payment,
    depotId: resolveRecordDepotId(payment),
    ...(paymentType ? { paymentType: canonicalizePaymentType(paymentType) } : {}),
    paymentMethod: normalizePaymentMethod(payment.paymentMethod)
  };
}

export default async function handler(req, res) {
  if (!['GET', 'PUT'].includes(req.method)) {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  if (!await dbConnect()) return res.status(503).json({ error: 'MongoDB is not configured.' });
  const user = await authorize(
    req,
    res,
    req.method === 'PUT'
      ? [...ADMIN_ROLES, LOGISTIC_OFFICER_ROLE]
      : [...ADMIN_ROLES, ...HIERARCHY_ROLE_VALUES, LOGISTIC_OFFICER_ROLE]
  );
  if (!user) return;
  if (req.method === 'PUT'
    && (isGeneralAdminRole(user.role) || isLogisticOfficerRole(user.role))) {
    return res.status(403).json({ error: 'রেকর্ড সম্পাদনা বা প্রতিস্থাপন শুধুমাত্র সুপার অ্যাডমিন অনুমোদিত পথে করতে পারবেন।' });
  }

  const type = String(req.query?.type || '');
  if (!recordTypes.has(type)) return res.status(400).json({ error: 'Unknown record type.' });
  if (req.method === 'PUT' && type === 'invoices') {
    return res.status(405).json({ error: 'ইনভয়েস সংরক্ষণ, সম্পাদনা ও মুছতে নির্দিষ্ট ইনভয়েস অপশন ব্যবহার করুন।' });
  }
  if (req.method === 'PUT' && type === 'gypsumStockBalances') {
    return res.status(405).json({ error: 'স্টক ব্যালেন্স শুধু পড়া যাবে।' });
  }
  if (user.role === LOGISTIC_OFFICER_ROLE
    && !['products', 'officers', 'dealers', 'invoices', 'payments', 'stockInLogs', 'damageLogs', 'gypsumStockBalances'].includes(type)) {
    return res.status(403).json({ error: 'এই রেকর্ড দেখার অনুমতি নেই।' });
  }

  try {
    const Model = databaseModels[type];
    if (req.method === 'GET') {
      const scope = await resolveHierarchyScope(user);
      let requestedDepotId = isLogisticOfficerRole(user.role)
        ? getLogisticOfficerDepotId(user)
        : '';
      if (req.query?.depotId != null) {
        const queryDepotId = String(req.query.depotId);
        if (!isValidDepotId(queryDepotId)) {
          return res.status(400).json({ error: 'সঠিক ডিপো নির্বাচন করুন।' });
        }
        if (queryDepotId === 'head-office' && !canAccessHeadOfficeStock(user.role)) {
          return res.status(403).json({ error: 'হেড অফিসের রেকর্ড দেখার অনুমতি নেই।' });
        }
        if (!isLogisticOfficerRole(user.role)) requestedDepotId = queryDepotId;
      } else if (!canAccessHeadOfficeStock(user.role)) {
        requestedDepotId ||= DEFAULT_DEPOT_ID;
      }
      const depotFilter = requestedDepotId
        ? getDepotRecordFilter(requestedDepotId)
        : null;
      if (type === 'gypsumStockBalances') {
        const depotId = requestedDepotId || DEFAULT_DEPOT_ID;
        if (
          !isAdminRole(user.role)
          && !isLogisticOfficerRole(user.role)
          && depotId !== DEFAULT_DEPOT_ID
        ) {
          return res.status(403).json({ error: 'এই ডিপোর স্টক দেখার অনুমতি নেই।' });
        }
        const [products, invoices, stockInRecords] = await Promise.all([
          Product.find({}).lean(),
          Invoice.find({}).lean(),
          BusinessRecord.find({ type: 'stockInLogs' }).select('recordId data').lean()
        ]);
        const stockInLogs = stockInRecords.map((record) => ({
          ...record.data,
          id: record.data?.id || record.recordId
        }));
        return res.status(200).json(
          getGypsumStockBalances(products, invoices, stockInLogs, depotId)
        );
      }
      if (type === 'dealers') {
        const { officers, dealers } = await getDealersWithOfficerCodes(
          isLogisticOfficerRole(user.role) ? depotFilter : {}
        );
        if (isAdminRole(user.role)) return res.status(200).json(dealers);
        if (isLogisticOfficerRole(user.role)) {
          return res.status(200).json(dealers.filter((dealer) => (
            resolveRecordDepotId(dealer) === requestedDepotId
          )));
        }
        const codes = new Set([...scope.officerCodes].map((code) => normalizeOfficerCode(code)).filter(Boolean));
        const ids = scope.officerIds;
        const visible = dealers.filter((dealer) => (
          codes.has(normalizeOfficerCode(dealer.officerCode))
          || ids.has(String(dealer.previousDueOfficerId || ''))
          || scope.users.some((entry) => (
            isDealerAssignedToOfficer(
              dealer,
              entry.officerCode,
              officers.find((officer) => String(officer.id || officer.officerId) === String(entry.officerId))
                ?.designation
            )
            || dealerHasOfficerPreviousDue(dealer, {
              officerIds: [entry.officerId],
              officerCode: entry.officerCode,
              designation: entry.role
            })
          ))
        ));
        return res.status(200).json(visible);
      }
      if (type === 'officers') {
        const records = await getOfficerDirectoryRecords();
        if (!isLogisticOfficerRole(user.role)) return res.status(200).json(records);
        const assignedToDepot = (record) => [
          record?.depotId,
          record?.assignedDepotId,
          record?.primaryDepotId,
          record?.logisticDepotId,
          ...(Array.isArray(record?.depotIds) ? record.depotIds : []),
          typeof record?.depot === 'string' ? record.depot : record?.depot?.id,
          record?.depot?.depotId
        ].some((value) => String(value || '').trim() === requestedDepotId);
        return res.status(200).json(records.filter((record) => (
          assignedToDepot(record) && !isLogisticOfficerRole(record.role || record.designation)
        )));
      }
      if (type === 'payments') {
        const conditions = [];
        if (depotFilter) conditions.push(depotFilter);
        if (!isAdminRole(user.role) && user.role !== LOGISTIC_OFFICER_ROLE) {
          conditions.push(buildOfficerOwnerFilter(scope));
        }
        const requestedSession = req.query?.sessionCode ?? req.query?.session;
        if (requestedSession != null) {
          const range = parseSessionDateRange(requestedSession);
          if (!range) return res.status(400).json({ error: 'সঠিক সেশন নির্বাচন করুন।' });
          conditions.push(sessionPrimaryCondition(requestedSession));
        }
        if (req.query?.month != null) {
          const range = parseReportMonth(req.query.month);
          if (!range) return res.status(400).json({ error: 'রিপোর্টের মাস সঠিক নয়।' });
          conditions.push(dateRangeCondition('date', range));
        }
        if (req.query?.date != null) {
          const date = String(req.query.date);
          if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: 'সঠিক তারিখ দিন।' });
          conditions.push({ date });
        }
        const filter = conditions.length > 1 ? { $and: conditions } : conditions[0] || {};
        const [typed, legacyRecords] = await Promise.all([
          Payment.find(filter).sort({ date: -1 }).lean(),
          BusinessRecord.find(requestedDepotId
            ? {
              $and: [
                { type: { $in: LEGACY_PAYMENT_RECORD_TYPES } },
                getDepotRecordFilter(requestedDepotId, 'data.depotId')
              ]
            }
            : { type: { $in: LEGACY_PAYMENT_RECORD_TYPES } })
            .select('data')
            .lean()
        ]);
        const ids = new Set(typed.map((payment) => String(payment.id)));
        const sources = new Set(typed.map((payment) => String(payment.sourceInvoiceId || '')).filter(Boolean));
        const legacyIds = new Set(ids);
        const legacySources = new Set(sources);
        const monthRange = req.query?.month != null ? parseReportMonth(req.query.month) : null;
        const requestedPaymentSession = req.query?.sessionCode ?? req.query?.session;
        const sessionRange = requestedPaymentSession != null ? parseSessionDateRange(requestedPaymentSession) : null;
        const legacy = legacyRecords.map((record) => record.data).filter((payment) => {
          if (!payment || (payment.id && ids.has(String(payment.id)))) return false;
          if (payment.sourceInvoiceId && legacySources.has(String(payment.sourceInvoiceId))) return false;
          if (requestedDepotId && resolveRecordDepotId(payment) !== requestedDepotId) return false;
          if (user.role !== LOGISTIC_OFFICER_ROLE && !matchesOfficerScope(payment, scope)) return false;
          if (payment.id && legacyIds.has(String(payment.id))) return false;
          if (req.query?.date != null && payment.date !== String(req.query.date)) return false;
          if (monthRange && !(String(payment.date || '') >= monthRange.start
            && String(payment.date || '') < monthRange.end)) return false;
          if (sessionRange) {
            const paymentDate = String(payment.date || '');
            const matchesSession = payment.session
              ? sessionsMatch(payment.sessionCode || payment.session, requestedPaymentSession)
              : paymentDate >= sessionRange.start && paymentDate < sessionRange.end;
            if (!matchesSession) return false;
          }
          if (payment.id) legacyIds.add(String(payment.id));
          if (payment.sourceInvoiceId) legacySources.add(String(payment.sourceInvoiceId));
          return true;
        });
        return res.status(200).json(deduplicatePayments(
          [...typed, ...legacy].map(normalizePaymentRecord)
        ));
      }
      if (Model) {
        const conditions = [];
        if (!isAdminRole(user.role)
          && user.role !== LOGISTIC_OFFICER_ROLE
          && type === 'invoices') conditions.push(buildOfficerOwnerFilter(scope));
        if (depotFilter && type === 'invoices') conditions.push(depotFilter);
        const filter = conditions.length > 1
          ? { $and: conditions }
          : conditions[0] || {};
        const query = Model.find(filter);
        if (type === 'invoices') query.sort({ createdAt: -1 });
        if (type === 'products') query.sort({ id: 1 });
        const records = type === 'products' && isLogisticOfficerRole(user.role)
          ? await getLogisticDepotProducts(user)
          : await query.lean();
        return res.status(200).json(type === 'products'
          ? sortProductsByCode(records)
          : type === 'invoices'
            ? records.map((record) => ({ ...record, depotId: resolveRecordDepotId(record) }))
            : records);
      }
      let filter = { type };
      if (!isAdminRole(user.role)) {
        if (type === 'salesAgreements') {
          return res.status(403).json({ error: 'এই রেকর্ড দেখার অনুমতি নেই।' });
        }
        if (type === 'officers') {
          filter = {
            type,
            $or: [
              { recordId: { $in: [...scope.officerIds] } },
              buildOfficerOwnerFilter(scope, {
                idField: 'data.id',
                codeField: 'data.code',
                nameField: 'data.name'
              })
            ]
          };
        } else if (
          user.role === LOGISTIC_OFFICER_ROLE
          && ['stockInLogs', 'damageLogs'].includes(type)
        ) {
          filter = { type };
        } else if (['stockInLogs', 'damageLogs', 'payments'].includes(type)) {
          const ownerFilter = buildOfficerOwnerFilter(scope, {
            idField: 'data.officerId',
            codeField: 'data.officerCode',
            nameField: 'data.officerName'
          });
          filter = type === 'stockInLogs'
            ? {
              type,
              $or: [
                ...(ownerFilter.$or || []),
                {
                  'data.officerId': { $in: ['', null] },
                  'data.officerCode': { $in: ['', null] },
                  'data.officerName': { $in: ['', null] }
                }
              ]
            }
            : { type, ...ownerFilter };
        }
      }
      if (depotFilter && ['stockInLogs', 'damageLogs'].includes(type)) {
        const dataFilter = requestedDepotId === DEFAULT_DEPOT_ID
          ? {
            $or: [
              { 'data.depotId': requestedDepotId },
              { 'data.depotId': { $exists: false } },
              { 'data.depotId': null },
              { 'data.depotId': '' }
            ]
          }
          : { 'data.depotId': requestedDepotId };
        filter = { $and: [filter, dataFilter] };
      }
      const recordsQuery = BusinessRecord.find(filter);
      if (type === 'stockInLogs') {
        recordsQuery.sort({ 'data.date': -1, createdAt: -1 });
      }
      const records = await recordsQuery.lean();
      return res.status(200).json(records.map((record) => (
        type === 'stockInLogs'
          ? {
            ...record.data,
            depotId: resolveRecordDepotId(record.data),
            id: record.data?.id || record.recordId,
            recordUpdatedAt: record.updatedAt
          }
          : type === 'damageLogs'
            ? { ...record.data, depotId: resolveRecordDepotId(record.data) }
          : type === 'payments'
            ? { ...record.data, depotId: resolveRecordDepotId(record.data) }
            : record.data
      )));
    }

    const records = req.body;
    if (!Array.isArray(records)) return res.status(400).json({ error: 'Expected an array of records.' });
    if (type === 'officers' && records.some(isRemovedOfficerRosterEntry)) {
      return res.status(400).json({ error: 'অপসারিত অফিসারকে সক্রিয় তালিকায় সংরক্ষণ করা যাবে না।' });
    }

    if (type === 'payments') {
      const validTypes = new Set(PAYMENT_TYPES.map((entry) => entry.value));
      if (records.some((record) => {
        const paymentType = resolvePaymentRecordType(record);
        const hasPaymentType = getPaymentRecordTypeValue(record);
        return !record || typeof record !== 'object'
          || !Number.isFinite(Number(record.amount))
          || Number(record.amount) < 0
          || (hasPaymentType && !validTypes.has(paymentType));
      })) {
        return res.status(400).json({ error: 'পেমেন্টের ধরন ও টাকার পরিমাণ সঠিক নয়।' });
      }
      const normalized = records.map((record, index) => ({
        ...record,
        id: getRecordId(record, index),
        session: String(record.session || getInvoiceSessionForDate(record.date) || '').trim(),
        paymentType: canonicalizePaymentType(resolvePaymentRecordType(record)) || 'office_payment',
        amount: roundCurrency(record.amount),
        paymentMethod: normalizePaymentMethod(record.paymentMethod)
      }));
      await withTransactionFallback(async (session) => {
        const options = transactionOptions(session);
        for (const payment of normalized) {
          await Payment.updateOne(
            { id: payment.id },
            { $setOnInsert: payment },
            { ...options, upsert: true }
          );
        }
      });
      return res.status(200).json({ saved: records.length });
    }

    if (Model) {
      let normalizedRecords = records;
      if (type === 'dealers') {
        const officers = await getOfficerDirectoryRecords();
        normalizedRecords = records.map((record) => normalizeDealerAssignment(record, officers));
      }
      for (const [index, record] of normalizedRecords.entries()) {
        const recordId = getRecordId(record, index);
        const { _id, ...recordValues } = record;
        await Model.updateOne(
          { id: recordId },
          { $set: { ...recordValues, id: recordId } },
          { upsert: true, runValidators: true }
        );
      }
    } else {
      for (const [index, record] of records.entries()) {
        const recordId = getRecordId(record, index);
        const values = Object.fromEntries(Object.entries(record)
          .filter(([key]) => (
            key !== '_id'
            && !(type === 'stockInLogs' && key === 'recordUpdatedAt')
          ))
          .map(([key, value]) => [`data.${key}`, value]));
        await BusinessRecord.updateOne(
          { type, recordId },
          { $set: values },
          { upsert: true }
        );
      }
    }
    return res.status(200).json({ saved: records.length });
  } catch (error) {
    console.error(`Record sync failed for ${type}:`, error);
    if (isMongoUnavailableError(error)) {
      return res.status(503).json({ error: 'Database is temporarily unavailable.' });
    }
    if (error?.name === 'ValidationError') {
      return res.status(400).json({ error: 'রেকর্ডের তথ্য সঠিক নয়।' });
    }
    return res.status(500).json({ error: 'রেকর্ড পড়া বা সংরক্ষণ করা যায়নি।' });
  }
}
