import mongoose from 'mongoose';
import dbConnect from '../lib/mongodb.js';
import { MonthlySalesCollection } from '../lib/models.js';
import { authorize } from '../lib/auth.js';
import { normalizeMonthlySalesReport, validateMonthlySalesReport } from '../shared/salesReports.js';
import { sessionPrimaryCondition } from '../shared/reportDateFilters.js';
import {
  ADMIN_ROLES,
  isAdminRole,
  isLogisticOfficerRole,
  LOGISTIC_OFFICER_ROLE
} from '../shared/roles.js';
import { HIERARCHY_ROLE_VALUES } from '../shared/roles.js';
import { resolveHierarchyScope } from '../lib/hierarchy.js';
import { buildOfficerOwnerFilter } from '../shared/hierarchy.js';
import {
  canAccessHeadOfficeStock,
  DEFAULT_DEPOT_ID,
  getDepotRecordFilter,
  getLogisticOfficerDepotId,
  isValidDepotId,
  resolveRecordDepotId
} from '../shared/depots.js';

function getMonthFilter(value) {
  const month = String(value || '').trim();
  if (/^\d{4}-\d{2}$/.test(month)) {
    const start = `${month}-01`;
    const [year, monthNumber] = month.split('-').map(Number);
    const end = new Date(Date.UTC(year, monthNumber, 1)).toISOString().slice(0, 10);
    return {
      $or: [
        { monthOfReport: month },
        { reportingDate: { $gte: start, $lt: end } }
      ]
    };
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(month)) return { reportingDate: month };
  return { monthOfReport: month };
}

export default async function handler(req, res) {
  if (!['GET', 'POST', 'PUT', 'DELETE'].includes(req.method)) {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  if (!await dbConnect()) return res.status(503).json({ error: 'MongoDB is not configured.' });
  const user = await authorize(req, res, [
    ...ADMIN_ROLES,
    ...HIERARCHY_ROLE_VALUES,
    LOGISTIC_OFFICER_ROLE
  ]);
  if (!user) return;

  try {
    if (req.method === 'GET') {
      const filters = [];
      const scope = await resolveHierarchyScope(user);
      const depotId = isLogisticOfficerRole(user.role)
        ? getLogisticOfficerDepotId(user)
        : String(req.query?.depotId || DEFAULT_DEPOT_ID);
      if (!isValidDepotId(depotId)) return res.status(400).json({ error: 'সঠিক ডিপো নির্বাচন করুন।' });
      if (depotId === 'head-office' && !canAccessHeadOfficeStock(user.role)) {
        return res.status(403).json({ error: 'হেড অফিস রিপোর্ট দেখার অনুমতি নেই।' });
      }
      filters.push(depotId === DEFAULT_DEPOT_ID
        ? {
          $or: [
            { depotId },
            { depotId: { $exists: false } },
            { depotId: null },
            { depotId: '' }
          ]
        }
        : { depotId });
      if (req.query?.month) filters.push(getMonthFilter(req.query.month));
      if (req.query?.date) filters.push(getMonthFilter(req.query.date));
      const requestedSession = req.query?.sessionCode ?? req.query?.session;
      if (requestedSession) {
        filters.push(sessionPrimaryCondition(String(requestedSession), 'reportingDate'));
      }
      if (!scope.global) filters.push(buildOfficerOwnerFilter(scope));
      const query = filters.length ? { $and: filters } : {};
      const records = await MonthlySalesCollection.find(query).sort({
        reportingDate: -1,
        createdAt: -1
      }).lean();
      return res.status(200).json(records.map((record) => ({
        ...record,
        depotId: resolveRecordDepotId(record),
        ...normalizeMonthlySalesReport(record)
      })));
    }

    if (!isAdminRole(user.role) && user.role !== LOGISTIC_OFFICER_ROLE) {
      return res.status(403).json({ error: 'এই রিপোর্ট পরিবর্তনের অনুমতি নেই।' });
    }

    if (req.method === 'DELETE') {
      const id = String(req.query?.id || req.body?.id || '');
      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({ error: 'সঠিক রিপোর্ট নির্বাচন করুন।' });
      }
      const existingFilter = isLogisticOfficerRole(user.role)
        ? { $and: [{ _id: id }, getDepotRecordFilter(getLogisticOfficerDepotId(user))] }
        : { _id: id };
      const existing = await MonthlySalesCollection.findOne(existingFilter).lean();
      if (!existing) return res.status(404).json({ error: 'রিপোর্টটি পাওয়া যায়নি।' });
      if (
        resolveRecordDepotId(existing) === 'head-office'
        && !canAccessHeadOfficeStock(user.role)
      ) {
        return res.status(403).json({ error: 'হেড অফিস রিপোর্ট মুছার অনুমতি নেই।' });
      }
      const result = await MonthlySalesCollection.deleteOne(existingFilter);
      if (!result.deletedCount) return res.status(404).json({ error: 'রিপোর্টটি পাওয়া যায়নি।' });
      return res.status(200).json({ deleted: true });
    }

    const report = req.body;
    const validationError = validateMonthlySalesReport(report);
    if (validationError) return res.status(400).json({ error: validationError });
    const normalized = normalizeMonthlySalesReport(report);
    if (
      normalized.depotId === 'head-office'
      && !canAccessHeadOfficeStock(user.role)
    ) {
      return res.status(403).json({ error: 'হেড অফিস রিপোর্ট সংরক্ষণের অনুমতি নেই।' });
    }

    if (req.method === 'POST') {
      const saved = await MonthlySalesCollection.create(normalized);
      return res.status(201).json(saved);
    }
    if (!mongoose.isValidObjectId(report?._id)) {
      return res.status(400).json({ error: 'সঠিক রিপোর্ট নির্বাচন করুন।' });
    }
    const existingFilter = isLogisticOfficerRole(user.role)
      ? {
        $and: [
          { _id: report._id },
          getDepotRecordFilter(getLogisticOfficerDepotId(user))
        ]
      }
      : { _id: report._id };
    const existing = await MonthlySalesCollection.findOne(existingFilter).lean();
    if (!existing) return res.status(404).json({ error: 'রিপোর্টটি পাওয়া যায়নি।' });
    if (resolveRecordDepotId(existing) !== normalized.depotId) {
      return res.status(409).json({ error: 'রিপোর্টের ডিপো পরিবর্তন করা যাবে না।' });
    }
    if (
      resolveRecordDepotId(existing) === 'head-office'
      && !canAccessHeadOfficeStock(user.role)
    ) {
      return res.status(403).json({ error: 'হেড অফিস রিপোর্ট সম্পাদনার অনুমতি নেই।' });
    }
    const saved = await MonthlySalesCollection.findOneAndUpdate(
      existingFilter,
      { $set: normalized },
      { new: true, runValidators: true }
    );
    if (!saved) return res.status(404).json({ error: 'রিপোর্টটি পাওয়া যায়নি।' });
    return res.status(200).json(saved);
  } catch (error) {
    console.error('Monthly sales report request failed:', error);
    return res.status(500).json({ error: 'মাসিক বিক্রয় রিপোর্ট পড়া বা সংরক্ষণ করা যায়নি।' });
  }
}
