import dbConnect from '../lib/mongodb.js';
import { BusinessRecord, Invoice, Payment } from '../lib/models.js';
import { authorize, hasSuperAdminAccess } from '../lib/auth.js';
import {
  applyInvoiceStockChanges,
  syncInvoicePayment
} from './invoices.js';
import { postCashInvoiceDuePayment } from './payments.js';
import {
  transactionCreateOptions,
  transactionOptions,
  withTransactionFallback
} from '../lib/transactions.js';
import {
  assertStockInChallanSnapshot,
  assertStockInSnapshot,
  getStockInRecordData,
  loadStockInChallan,
  saveStockInRevision
} from '../lib/stockInMutations.js';
import { applyStockInRevisionChanges } from '../shared/stockInRevisions.js';
import { canonicalizePaymentType, resolvePaymentRecordType } from '../shared/paymentMethods.js';
import {
  LOGISTIC_OFFICER_ROLE,
  isAdminRole,
  isGeneralAdminRole,
  isLogisticOfficerRole,
  isSuperAdminRole
} from '../shared/roles.js';
import { getDepotRecordFilter } from '../shared/depots.js';

function fail(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  throw error;
}

function revisionMatches(current, original, originalUpdatedAt) {
  if (originalUpdatedAt && current?.updatedAt) {
    return new Date(originalUpdatedAt).valueOf() === new Date(current.updatedAt).valueOf();
  }
  const normalize = (value) => {
    if (value instanceof Date) return value.toISOString();
    if (Array.isArray(value)) return value.map(normalize);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.keys(value).sort().map((key) => [key, normalize(value[key])]));
    }
    return value;
  };
  return JSON.stringify(normalize(current?.data || current)) === JSON.stringify(normalize(original));
}

async function applyRequest(request, session, user) {
  const options = transactionOptions(session);
  const { requestType, targetId, original, originalUpdatedAt, proposed } = request;

  if (requestType === 'invoice_delete' || requestType === 'payment_delete') {
    fail(403, 'Zero Destructive Operations: delete approvals are disabled.');
  }

  if (requestType === 'invoice_delete') {
    const currentQuery = Invoice.findOne({ id: targetId });
    if (session) currentQuery.session(session);
    const current = await currentQuery.lean();
    if (!current || !revisionMatches(current, original, originalUpdatedAt)) {
      fail(409, 'অনুরোধ জমা হওয়ার পর ইনভয়েস পরিবর্তিত হয়েছে; নতুন করে পর্যালোচনা করুন।');
    }
    await applyInvoiceStockChanges(current, null, session);
    await BusinessRecord.deleteMany({
      type: 'damageLogs',
      'data.invoiceRef': targetId
    }, options);
    await BusinessRecord.deleteMany({
      type: 'payments',
      $or: [
        { 'data.sourceInvoiceId': targetId },
        {
          'data.reference': `চালান #${targetId}`,
          'data.note': `ইনভয়েস #${targetId} এর বিপরীতে পরিশোধ`
        }
      ]
    }, options);
    await Payment.deleteMany({ sourceInvoiceId: targetId }, options);
    const deleted = await Invoice.findOneAndDelete({ id: targetId }, options);
    if (!deleted) fail(409, 'ইনভয়েসটি আর মুছে ফেলা যায়নি।');
    return;
  }

  if (requestType === 'payment_delete') {
    const currentQuery = Payment.findOne({ id: targetId });
    if (session) currentQuery.session(session);
    const current = await currentQuery.lean();
    const legacyQuery = current ? null : BusinessRecord.findOne({
      type: 'payments',
      $or: [{ recordId: targetId }, { 'data.id': targetId }]
    });
    if (session && legacyQuery) legacyQuery.session(session);
    const legacy = legacyQuery ? await legacyQuery.lean() : null;
    const existing = current || legacy?.data;
    if (!existing || !revisionMatches(current || legacy, original, originalUpdatedAt)) {
      fail(409, 'অনুরোধ জমা হওয়ার পর পেমেন্ট পরিবর্তিত হয়েছে; নতুন করে পর্যালোচনা করুন।');
    }
    if (current) {
      await Payment.deleteOne({ id: targetId }, options);
      await BusinessRecord.deleteMany({
        type: 'payments',
        $or: [{ recordId: targetId }, { 'data.id': targetId }]
      }, options);
    } else if (legacy) {
      await BusinessRecord.deleteOne({ _id: legacy._id }, options);
    }
    return;
  }

  if (requestType === 'invoice_update') {
    const currentQuery = Invoice.findOne({ id: targetId });
    if (session) currentQuery.session(session);
    const current = await currentQuery.lean();
    if (!current || !revisionMatches(current, original, originalUpdatedAt)) {
      fail(409, 'অনুরোধ জমা হওয়ার পর ইনভয়েস পরিবর্তিত হয়েছে; নতুন করে পর্যালোচনা করুন।');
    }
    await applyInvoiceStockChanges(current, proposed, session);
    const filter = { id: targetId };
    if (originalUpdatedAt) filter.updatedAt = originalUpdatedAt;
    const saved = await Invoice.findOneAndUpdate(
      filter,
      { $set: proposed },
      { ...options, new: true, runValidators: true }
    ).lean();
    if (!saved) fail(409, 'ইনভয়েসটি আর হালনাগাদ করা যায়নি।');
    await syncInvoicePayment(saved, session);
    return;
  }

  if (requestType === 'payment_update') {
    const currentQuery = Payment.findOne({ id: targetId });
    if (session) currentQuery.session(session);
    const current = await currentQuery.lean();
    let legacy;
    if (!current) {
      const legacyQuery = BusinessRecord.findOne({
        type: 'payments',
        $or: [{ recordId: targetId }, { 'data.id': targetId }]
      });
      if (session) legacyQuery.session(session);
      legacy = await legacyQuery.lean();
    }
    const currentPayment = current || legacy?.data;
    if (!currentPayment || !revisionMatches(current || legacy, original, originalUpdatedAt)) {
      fail(409, 'অনুরোধ জমা হওয়ার পর পেমেন্ট পরিবর্তিত হয়েছে; নতুন করে পর্যালোচনা করুন।');
    }

    if (currentPayment.sourceInvoiceId) {
      const invoiceQuery = Invoice.findOne({ id: currentPayment.sourceInvoiceId });
      if (session) invoiceQuery.session(session);
      const invoice = await invoiceQuery.lean();
      if (!invoice) fail(409, 'পেমেন্টের সঙ্গে যুক্ত ইনভয়েস পাওয়া যায়নি।');
      const updatedInvoice = await Invoice.findOneAndUpdate(
        { id: invoice.id },
        {
          $set: {
            date: proposed.date,
            session: proposed.session,
            paidAmount: proposed.paymentMethod === 'credit' ? 0 : proposed.amount,
            paymentMethod: proposed.paymentMethod
          }
        },
        { ...options, new: true, runValidators: true }
      ).lean();
      if (!updatedInvoice) fail(409, 'ইনভয়েসের পেমেন্ট আর হালনাগাদ করা যায়নি।');
      await syncInvoicePayment(updatedInvoice, session);
      return;
    }

    if (current) {
      const filter = { id: targetId };
      if (originalUpdatedAt) filter.updatedAt = originalUpdatedAt;
      const saved = await Payment.findOneAndUpdate(
        filter,
        { $set: proposed },
        { ...options, new: true, runValidators: true }
      ).lean();
      if (!saved) fail(409, 'পেমেন্টটি আর হালনাগাদ করা যায়নি।');
      await BusinessRecord.updateMany(
        {
          type: 'payments',
          $or: [{ recordId: targetId }, { 'data.id': targetId }]
        },
        { $set: { data: saved } },
        options
      );
    } else {
      const filter = { type: 'payments', recordId: legacy.recordId };
      if (originalUpdatedAt) filter.updatedAt = originalUpdatedAt;
      const saved = await BusinessRecord.findOneAndUpdate(
        filter,
        { $set: { data: { ...legacy.data, ...proposed } } },
        { ...options, new: true }
      ).lean();
      if (!saved) fail(409, 'পেমেন্টটি আর হালনাগাদ করা যায়নি।');
    }
    return;
  }

  if (requestType === 'stock_in_update') {
    const loaded = await loadStockInChallan(targetId, session);
    if (!loaded || loaded.anchor.data?.deletedAt) {
      fail(409, 'অনুরোধ জমা হওয়ার পর স্টক-ইন চালান পরিবর্তিত হয়েছে; নতুন করে সম্পাদনা করুন।');
    }
    let currentRecords = loaded.records;
    let expectedSnapshots = original;
    let proposedEntries = proposed?.entries;
    const hasRevisionChanges = Array.isArray(proposed?.changes);
    const groupedRequest = proposed?.grouped === true
      || (proposed?.grouped == null && Array.isArray(original) && original.length === loaded.records.length);
    if (!groupedRequest) {
      currentRecords = loaded.records.filter((record) => record.recordId === loaded.anchor.recordId);
      if (!Array.isArray(original)) {
        expectedSnapshots = [{
          id: loaded.anchor.recordId,
          data: original,
          recordUpdatedAt: originalUpdatedAt
        }];
        proposedEntries = [{ ...proposed, id: loaded.anchor.recordId }];
      } else if (!hasRevisionChanges) {
        proposedEntries = (proposedEntries || []).map((entry) => (
          { ...entry, id: loaded.anchor.recordId }
        ));
      }
    }
    if (!hasRevisionChanges && (!Array.isArray(proposedEntries) || !proposedEntries.length)) {
      fail(400, 'স্টক-ইন চালানের প্রস্তাবিত পণ্য তালিকা সঠিক নয়।');
    }
    if (Array.isArray(proposed?.challanSnapshot)) {
      assertStockInChallanSnapshot(currentRecords, proposed.challanSnapshot);
    } else {
      assertStockInSnapshot(currentRecords, expectedSnapshots);
    }
    if (hasRevisionChanges) {
      if (!proposed.changes.length) {
        fail(400, 'স্টক-ইন চালানের প্রস্তাবিত পরিবর্তন পাওয়া যায়নি।');
      }
      proposedEntries = applyStockInRevisionChanges(
        currentRecords.map((record) => ({
          ...getStockInRecordData(record),
          id: record.recordId
        })),
        proposed.changes
      );
      if (!proposedEntries.length) {
        fail(400, 'স্টক-ইন চালানে অন্তত একটি পণ্য থাকতে হবে।');
      }
    }
    await saveStockInRevision(currentRecords, proposedEntries, {
      deletedBy: String(proposed?.requestedBy || request.submittedBy || ''),
      deletedByRole: String(proposed?.requestedByRole || request.submittedByRole || '')
    }, session);
    return;
  }

  if (requestType === 'stock_in_delete') {
    const loaded = await loadStockInChallan(targetId, session);
    if (!loaded || loaded.anchor.data?.deletedAt) {
      fail(409, 'অনুরোধ জমা হওয়ার পর স্টক-ইন চালান পরিবর্তিত হয়েছে; নতুন করে পর্যালোচনা করুন।');
    }
    let currentRecords = loaded.records;
    let expectedSnapshots = original;
    if (!Array.isArray(original)) {
      currentRecords = loaded.records.filter((record) => record.recordId === loaded.anchor.recordId);
      expectedSnapshots = [{
        id: loaded.anchor.recordId,
        data: original,
        recordUpdatedAt: originalUpdatedAt
      }];
    }
    assertStockInSnapshot(currentRecords, expectedSnapshots);
    await saveStockInRevision(currentRecords, [], {
      deletedBy: String(proposed?.requestedBy || request.submittedBy || ''),
      deletedByRole: String(proposed?.requestedByRole || request.submittedByRole || '')
    }, session);
    return;
  }

  if (requestType === 'officer_payment_submission') {
    const payments = Array.isArray(proposed?.payments)
      ? proposed.payments
      : proposed?.payment ? [proposed.payment] : [];
    if (proposed?.cashInvoicePayment) {
      if (payments.length) fail(400, 'ক্যাশ ইনভয়েসের পেমেন্টে অতিরিক্ত লেজার পোস্টিং রয়েছে।');
      await postCashInvoiceDuePayment(proposed.cashInvoicePayment, user, session);
      return;
    }
    if (!payments.length || payments.some((payment) => (
      !payment?.id || !Number.isFinite(Number(payment.amount)) || Number(payment.amount) <= 0
    )) || new Set(payments.map((payment) => payment.id)).size !== payments.length) {
      fail(400, 'অফিসার পেমেন্টের প্রস্তাবটি সঠিক নয়।');
    }
    const normalizedPayments = payments.map((payment) => ({
      ...payment,
      paymentType: canonicalizePaymentType(resolvePaymentRecordType(payment))
        || payment.paymentType
    }));
    const existingQuery = Payment.find({ id: { $in: normalizedPayments.map((payment) => payment.id) } });
    if (session) existingQuery.session(session);
    if ((await existingQuery.lean()).length) fail(409, 'এই পেমেন্টটি ইতোমধ্যে পোস্ট হয়েছে।');
    await Payment.create(normalizedPayments, transactionCreateOptions(session));
    return;
  }

  fail(400, 'অনুমোদনের অনুরোধের ধরন সঠিক নয়।');
}

export default async function handler(req, res) {
  if (!['GET', 'PATCH'].includes(req.method)) {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  if (!await dbConnect()) return res.status(503).json({ error: 'MongoDB is not configured.' });
  const user = await authorize(req, res, [
    'SuperAdmin',
    'Admin',
    'General Admin',
    'MD',
    'Chairman',
    LOGISTIC_OFFICER_ROLE
  ]);
  if (!user) return;
  try {
    if (req.method === 'GET') {
      if (req.query?.summary === 'stock-in-pending') {
        if (!isLogisticOfficerRole(user.role)
          && !isGeneralAdminRole(user.role)
          && !await hasSuperAdminAccess(user)) {
          return res.status(403).json({ error: 'এই অনুমোদন সারাংশ দেখার অনুমতি নেই।' });
        }
        const pendingFilter = {
          type: 'approvalRequests',
          'data.requestType': { $in: ['stock_in_update', 'stock_in_delete'] },
          'data.status': {
            $in: ['pending_super_admin_approval', 'processing_super_admin_approval']
          }
        };
        if (isLogisticOfficerRole(user.role)) {
          pendingFilter.$and = [{
            $or: [
              {
                $and: [
                  { 'data.requestType': 'stock_in_update' },
                  getDepotRecordFilter(
                    req.logisticDepotId,
                    'data.proposed.entries.depotId'
                  )
                ]
              },
              {
                $and: [
                  { 'data.requestType': 'stock_in_delete' },
                  getDepotRecordFilter(
                    req.logisticDepotId,
                    'data.original.data.depotId'
                  )
                ]
              }
            ]
          }];
        }
        const pendingStockInCount = await BusinessRecord.countDocuments(pendingFilter);
        return res.status(200).json({ pendingStockInCount });
      }

      const filter = {
        type: 'approvalRequests',
        'data.status': {
          $in: ['pending_super_admin_approval', 'processing_super_admin_approval']
        }
      };
      const superAdmin = await hasSuperAdminAccess(user);
      if (!superAdmin && !isGeneralAdminRole(user.role)) {
        return res.status(403).json({ error: 'শুধু সুপার অ্যাডমিন ও জেনারেল অ্যাডমিন পরিবর্তন অনুমোদন করতে পারবেন।' });
      }
      const requests = await BusinessRecord.find(filter).sort({ createdAt: 1 }).lean();
      return res.status(200).json(requests.map((record) => record.data));
    }

    const id = String(req.body?.id || '').trim();
    const decision = String(req.body?.decision || '');
    const reason = String(req.body?.reason || '').trim().slice(0, 500);
    if (!id || !['approved', 'rejected'].includes(decision)) {
      return res.status(400).json({ error: 'অনুমোদনের সঠিক সিদ্ধান্ত দিন।' });
    }
    if (decision === 'rejected' && !reason) {
      return res.status(400).json({ error: 'প্রত্যাখ্যানের কারণ লিখুন।' });
    }

    let result;
    await withTransactionFallback(async (session) => {
      const query = BusinessRecord.findOne({
        type: 'approvalRequests',
        recordId: id
      });
      if (session) query.session(session);
      const record = await query;
      if (!record) {
        fail(404, 'অপেক্ষমাণ অনুমোদনের অনুরোধটি পাওয়া যায়নি।');
      }
      const superAdmin = await hasSuperAdminAccess(user);
      const canApprove = superAdmin
        || isGeneralAdminRole(user.role)
        || isAdminRole(user.role)
        || isSuperAdminRole(user.role);
      if (!canApprove) {
        fail(403, 'শুধু সুপার অ্যাডমিন ও জেনারেল অ্যাডমিন পরিবর্তন অনুমোদন বা প্রত্যাখ্যান করতে পারবেন।');
      }
      if (record.data?.status === decision) {
        result = record.data;
        return;
      }
      if (record.data?.status !== 'pending_super_admin_approval') {
        fail(409, 'অনুরোধটি ইতোমধ্যে প্রক্রিয়াধীন বা অন্য একটি সিদ্ধান্তে নিষ্পত্তি হয়েছে।');
      }

      const claimed = await BusinessRecord.findOneAndUpdate(
        {
          type: 'approvalRequests',
          recordId: id,
          'data.status': 'pending_super_admin_approval'
        },
        { $set: { 'data.status': 'processing_super_admin_approval' } },
        { ...transactionOptions(session), new: true }
      ).lean();
      if (!claimed) fail(409, 'অনুরোধটি ইতোমধ্যে প্রক্রিয়াধীন বা নিষ্পত্তি হয়েছে।');

      const decidedAt = new Date();
      if (decision === 'approved') await applyRequest(claimed.data, session, user);
      const updatedData = {
        ...claimed.data,
        status: decision,
        decidedBy: String(user.name || ''),
        decidedByRole: String(user.role || ''),
        decidedAt,
        ...(decision === 'rejected' ? { rejectionReason: reason } : {})
      };
      const updated = await BusinessRecord.findOneAndUpdate(
        {
          type: 'approvalRequests',
          recordId: id,
          'data.status': 'processing_super_admin_approval'
        },
        { $set: { data: updatedData } },
        { ...transactionOptions(session), new: true }
      ).lean();
      if (!updated) fail(409, 'অনুরোধটি অন্য একটি সিদ্ধান্তে নিষ্পত্তি হয়েছে।');
      result = updated.data;
    });
    return res.status(200).json(result);
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    if (error?.name === 'ValidationError') {
      return res.status(400).json({ error: 'প্রস্তাবিত পরিবর্তনের তথ্য সঠিক নয়।' });
    }
    console.error('Approval request operation failed:', error);
    return res.status(500).json({ error: 'অনুমোদনের অনুরোধ নিষ্পত্তি করা যায়নি।' });
  }
}
