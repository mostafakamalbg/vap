import { randomUUID } from 'node:crypto';
import dbConnect from '../lib/mongodb.js';
import { BusinessRecord, Dealer, Invoice, Payment } from '../lib/models.js';
import { authorize, hasSuperAdminAccess } from '../lib/auth.js';
import {
  normalizePaymentMethod,
  canonicalizePaymentType,
  PAYMENT_TYPES,
  getPaymentRecordTypeValue,
  resolvePaymentRecordType
} from '../shared/paymentMethods.js';
import { roundCurrency } from '../shared/invoiceTotals.js';
import { transactionCreateOptions, transactionOptions, withTransactionFallback } from '../lib/transactions.js';
import { parseSessionDateRange, sessionsMatch } from '../shared/reportDateFilters.js';
import { getInvoiceSessionForDate, getSessionCode, normalizeSessionText } from '../shared/sessions.js';
import {
  ADMIN_ROLES,
  LOGISTIC_OFFICER_ROLE,
  isAdminRole,
  isGeneralAdminRole,
  isLogisticOfficerRole
} from '../shared/roles.js';
import { createApprovalRequest } from '../lib/approvalRequests.js';
import { syncInvoicePayment } from './invoices.js';
import { toCashInvoiceRow } from './cash-dashboard.js';
import {
  getCashInvoicePaymentUpdate,
  isCashInvoice
} from '../shared/cashInvoiceDue.js';
import {
  canAccessHeadOfficeStock,
  DEFAULT_DEPOT_ID,
  getDepotRecordFilter,
  getLogisticOfficerDepotId,
  isValidDepotId,
  resolveRecordDepotId
} from '../shared/depots.js';

function withLogisticDepotFilter(filter, user, field = 'depotId') {
  return isLogisticOfficerRole(user?.role)
    ? { $and: [filter, getDepotRecordFilter(getLogisticOfficerDepotId(user), field)] }
    : filter;
}

function exactFieldMatch(record, field) {
  return record[field] === undefined
    ? { [field]: { $exists: false } }
    : { [field]: record[field] };
}

function cashInvoiceUpdateFilter(invoice) {
  const filter = { id: invoice.id };
  [
    'invoiceNo',
    'totalAmount',
    'grandTotal',
    'previousDue',
    'paidAmount',
    'dueAmount',
    'currentDue',
    'depotId'
  ].forEach((field) => {
    Object.assign(filter, exactFieldMatch(invoice, field));
  });
  return filter;
}

function cashInvoiceLegacyUpdateFilter(record, invoice) {
  const filter = {
    _id: record._id,
    type: 'invoices',
    recordId: record.recordId
  };
  [
    'id',
    'invoiceNo',
    'totalAmount',
    'grandTotal',
    'previousDue',
    'paidAmount',
    'dueAmount',
    'currentDue',
    'depotId'
  ].forEach((field) => {
    const match = exactFieldMatch(invoice, field);
    Object.entries(match).forEach(([key, value]) => {
      filter[`data.${key}`] = value;
    });
  });
  return filter;
}

export async function postCashInvoiceDuePayment(input, user, transactionSession = null) {
  const invoiceId = String(input?.invoiceId || '').trim();
  const invoiceNumber = String(input?.invoiceNumber || '').trim();
  const depotId = isLogisticOfficerRole(user?.role)
    ? getLogisticOfficerDepotId(user)
    : String(input?.depotId || '').trim();
  const officerId = String(input?.officerId || '').trim();
  const amount = Number(input?.amount);
  const paymentMethod = String(input?.paymentMethod || 'cash').trim();
  if (!invoiceId || !invoiceNumber || !officerId || !isValidDepotId(depotId)) {
    const error = new Error('ইনভয়েস, ডিপো ও অফিসারের সঠিক তথ্য দিন।');
    error.statusCode = 400;
    throw error;
  }
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    const error = new Error('পেমেন্টের পরিমাণ পূর্ণ সংখ্যা হিসেবে সঠিকভাবে দিন।');
    error.statusCode = 400;
    throw error;
  }
  if (!/^[a-z0-9_-]{1,40}$/i.test(paymentMethod)) {
    const error = new Error('পেমেন্ট মেথড সঠিকভাবে নির্বাচন করুন।');
    error.statusCode = 400;
    throw error;
  }

  let savedInvoice;
  const applyPayment = async (session) => {
    let invoiceQuery = Invoice.findOne(
      withLogisticDepotFilter({ id: invoiceId }, user)
    );
    if (session) invoiceQuery = invoiceQuery.session(session);
    let invoice = await invoiceQuery.lean();
    let legacyRecord = null;
    if (!invoice) {
      let legacyQuery = BusinessRecord.findOne(withLogisticDepotFilter({
        type: 'invoices',
        $or: [{ recordId: invoiceId }, { 'data.id': invoiceId }]
      }, user, 'data.depotId')).select('_id recordId data');
      if (session) legacyQuery = legacyQuery.session(session);
      legacyRecord = await legacyQuery.lean();
      invoice = legacyRecord?.data || null;
    }

    if (!invoice || String(invoice.id || '') !== invoiceId) {
      const error = new Error('নির্বাচিত ইনভয়েসটি পাওয়া যায়নি।');
      error.statusCode = 404;
      throw error;
    }
    if (String(invoice.invoiceNo || invoice.id) !== invoiceNumber) {
      const error = new Error('ইনভয়েস নম্বরটি নির্বাচিত ইনভয়েসের সঙ্গে মেলে না।');
      error.statusCode = 409;
      throw error;
    }
    if (input?.dealerId && String(input.dealerId) !== String(invoice.dealerId || '')) {
      const error = new Error('ইনভয়েসটি নির্বাচিত ডিলারের সঙ্গে মেলে না।');
      error.statusCode = 409;
      throw error;
    }
    const invoiceSession = normalizeSessionText(
      invoice.session || getInvoiceSessionForDate(invoice.date)
    );
    if (!invoiceSession) {
      const error = new Error('ইনভয়েসের সেশন নির্ধারণ করা যায়নি; আগে ইনভয়েসের সেশন ঠিক করুন।');
      error.statusCode = 409;
      throw error;
    }
    if (input?.session && normalizeSessionText(input.session) !== invoiceSession) {
      const error = new Error('ইনভয়েসের সেশন পরিবর্তিত হয়েছে; তালিকা রিফ্রেশ করুন।');
      error.statusCode = 409;
      throw error;
    }
    const invoiceSessionCode = invoice.sessionCode || getSessionCode(invoiceSession);
    if (input?.sessionCode && !sessionsMatch(input.sessionCode, invoiceSessionCode || invoiceSession)) {
      const error = new Error('ইনভয়েসের সেশন পরিবর্তিত হয়েছে; তালিকা রিফ্রেশ করুন।');
      error.statusCode = 409;
      throw error;
    }
    if (!isCashInvoice(invoice)) {
      const error = new Error('শুধু ক্যাশ ইনভয়েসের বকেয়া পেমেন্ট গ্রহণ করা যাবে।');
      error.statusCode = 409;
      throw error;
    }

    const actualDepotId = resolveRecordDepotId(invoice);
    if (actualDepotId !== depotId) {
      const error = new Error('ইনভয়েসের ডিপো পরিবর্তিত হয়েছে; তালিকা রিফ্রেশ করুন।');
      error.statusCode = 409;
      throw error;
    }
    if (actualDepotId === 'head-office' && !canAccessHeadOfficeStock(user.role)) {
      const error = new Error('হেড অফিস ইনভয়েসে পেমেন্টের অনুমতি নেই।');
      error.statusCode = 403;
      throw error;
    }

    let dealerQuery = Dealer.findOne(
      withLogisticDepotFilter({ id: String(invoice.dealerId || '') }, user)
    ).lean();
    if (session) dealerQuery = Dealer.findOne(
      withLogisticDepotFilter({ id: String(invoice.dealerId || '') }, user)
    ).session(session).lean();
    const dealer = await dealerQuery;
    const cashInvoiceRow = toCashInvoiceRow(invoice, dealer || {});
    if (!cashInvoiceRow || cashInvoiceRow.officerId !== officerId) {
      const error = new Error('ইনভয়েসের অফিসার পরিবর্তিত হয়েছে; তালিকা রিফ্রেশ করুন।');
      error.statusCode = 409;
      throw error;
    }

    let update;
    try {
      update = getCashInvoicePaymentUpdate(invoice, amount);
    } catch (error) {
      error.statusCode = 400;
      throw error;
    }

    const invoicePaymentId = `PAY-INVOICE-${invoice.id}`;
    let existingPaymentQuery = Payment.findOne(
      withLogisticDepotFilter({ id: invoicePaymentId }, user)
    ).select('id sourceInvoiceId');
    if (session) existingPaymentQuery = existingPaymentQuery.session(session);
    const existingPayment = await existingPaymentQuery.lean();
    if (existingPayment && existingPayment.sourceInvoiceId !== invoice.id) {
      const error = new Error('এই ইনভয়েসের পেমেন্ট আইডি অন্য পেমেন্টে ব্যবহৃত হয়েছে।');
      error.statusCode = 409;
      throw error;
    }

    const options = transactionOptions(session);
    const updatedValues = { ...invoice, ...update };
    if (legacyRecord) {
      let updateQuery = BusinessRecord.findOneAndUpdate(
        cashInvoiceLegacyUpdateFilter(legacyRecord, invoice),
        { $set: { data: updatedValues } },
        { ...options, new: true }
      ).lean();
      if (session) updateQuery = updateQuery.session(session);
      const updatedRecord = await updateQuery;
      if (!updatedRecord) {
        const error = new Error('ইনভয়েসটি ইতোমধ্যে পরিবর্তিত হয়েছে; তালিকা রিফ্রেশ করে আবার চেষ্টা করুন।');
        error.statusCode = 409;
        throw error;
      }
      savedInvoice = updatedRecord.data;
    } else {
      let updateQuery = Invoice.findOneAndUpdate(
        cashInvoiceUpdateFilter(invoice),
        { $set: update },
        { ...options, new: true, runValidators: true }
      ).lean();
      if (session) updateQuery = updateQuery.session(session);
      savedInvoice = await updateQuery;
      if (!savedInvoice) {
        const error = new Error('ইনভয়েসটি ইতোমধ্যে পরিবর্তিত হয়েছে; তালিকা রিফ্রেশ করে আবার চেষ্টা করুন।');
        error.statusCode = 409;
        throw error;
      }
    }

    await syncInvoicePayment({
      ...savedInvoice,
      invoiceNo: invoiceNumber,
      session: invoiceSession,
      sessionCode: invoiceSessionCode,
      officerId: cashInvoiceRow.officerId,
      officerCode: cashInvoiceRow.officerCode,
      officerName: cashInvoiceRow.officerName
    }, session, {
      strictInvoiceIdentity: true,
      paymentDetails: {
        paymentMethod,
        customValues: input?.customValues || {},
        reference: String(input?.reference || '').trim().slice(0, 200),
        receivedBy: String(input?.receivedBy || '').trim().slice(0, 200),
        note: String(input?.note || '').trim().slice(0, 1000)
      }
    });
  };
  if (transactionSession) await applyPayment(transactionSession);
  else await withTransactionFallback(applyPayment);

  return {
    invoiceId,
    invoiceNumber,
    paidAmount: savedInvoice.paidAmount,
    dueAmount: savedInvoice.dueAmount,
    currentDue: savedInvoice.currentDue
  };
}

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export function paymentValues(payment) {
  const depotId = payment.depotId == null || String(payment.depotId).trim() === ''
    ? DEFAULT_DEPOT_ID
    : String(payment.depotId).trim();
  if (!isValidDepotId(depotId)) throw new Error('সঠিক ডিপো নির্বাচন করুন।');
  return {
    id: String(payment.id || `PAY-${randomUUID()}`),
    depotId,
    date: payment.date,
    session: normalizeSessionText(payment.session),
    sessionCode: String(payment.sessionCode || getSessionCode(payment.session)).trim().toUpperCase(),
    paymentType: canonicalizePaymentType(resolvePaymentRecordType(payment)) || 'office_payment',
    amount: roundCurrency(payment.amount),
    paymentMethod: normalizePaymentMethod(payment.paymentMethod),
    dealerId: String(payment.dealerId || ''),
    dealerName: String(payment.dealerName || '').trim().slice(0, 200),
    officerId: String(payment.officerId || ''),
    officerCode: String(payment.officerCode || ''),
    officerName: String(payment.officerName || '').trim().slice(0, 200),
    reference: String(payment.reference || '').trim().slice(0, 200),
    receivedBy: String(payment.receivedBy || '').trim().slice(0, 200),
    note: String(payment.note || '').trim().slice(0, 1000),
    ...(payment.customValues && typeof payment.customValues === 'object' && !Array.isArray(payment.customValues)
      ? { customValues: payment.customValues }
      : {}),
    sourceInvoiceId: ''
  };
}

export default async function handler(req, res) {
  if (!['POST', 'PATCH', 'DELETE'].includes(req.method)) return res.status(405).json({ error: 'Method Not Allowed' });
  try {
    if (!await dbConnect()) return res.status(503).json({ error: 'MongoDB is not configured.' });
  } catch (error) {
    console.error('Payment database connection failed:', error);
    const message = error?.message || 'Payment database connection failed.';
    return res.status(503).json({ error: message, message });
  }
  const user = await authorize(
    req,
    res,
    [...ADMIN_ROLES, LOGISTIC_OFFICER_ROLE]
  );
  if (!user) return;
  if (req.method !== 'POST') {
    if (req.method === 'PATCH' && isGeneralAdminRole(user.role)) {
      return res.status(403).json({ error: 'জেনারেল অ্যাডমিন সরাসরি পেমেন্ট সম্পাদনা করতে পারবেন না।' });
    }
    if (req.method === 'PATCH' && !isAdminRole(user.role)
      && user.role !== LOGISTIC_OFFICER_ROLE && !await hasSuperAdminAccess(user)) {
      return res.status(403).json({ error: 'পেমেন্ট সম্পাদনা বা মুছে ফেলার অনুমতি শুধু সুপার অ্যাডমিনের।' });
    }
  }

  if (req.method === 'DELETE') {
    const id = String(req.body?.id || '').trim();
    if (!id) return res.status(400).json({ error: 'মুছে ফেলার জন্য পেমেন্ট নির্বাচন করুন।' });
    const superAdmin = await hasSuperAdminAccess(user);
    if (isLogisticOfficerRole(user.role)) {
      const current = await Payment.findOne(
        withLogisticDepotFilter({ id }, user)
      ).lean();
      const legacy = current ? null : await BusinessRecord.findOne(withLogisticDepotFilter({
        type: 'payments',
        $or: [{ recordId: id }, { 'data.id': id }]
      }, user, 'data.depotId')).select('recordId data updatedAt').lean();
      const existing = current || legacy?.data;
      if (!existing) return res.status(404).json({ error: 'পেমেন্ট পাওয়া যায়নি।' });
      if (resolveRecordDepotId(existing) === 'head-office'
        && !canAccessHeadOfficeStock(user.role)) {
        return res.status(403).json({ error: 'হেড অফিস পেমেন্ট মুছে ফেলার অনুমতি নেই।' });
      }
      const approvalRequest = await createApprovalRequest({
        requestType: 'payment_delete',
        targetId: id,
        original: existing,
        originalUpdatedAt: current?.updatedAt || legacy?.updatedAt || null,
        proposed: {
          requestedBy: String(user.name || ''),
          requestedByRole: String(user.role || '')
        },
        user
      });
      return res.status(202).json({ pendingApproval: true, approvalRequest });
    }
    if (isGeneralAdminRole(user.role)) {
      return res.status(403).json({ error: 'জেনারেল অ্যাডমিন সরাসরি পেমেন্ট মুছতে পারবেন না।' });
    }
    if (!superAdmin) {
      return res.status(403).json({ error: 'পেমেন্ট মুছে ফেলার অনুমতি শুধু সুপার অ্যাডমিনের।' });
    }
    try {
      await withTransactionFallback(async (session) => {
        await Payment.deleteOne({ id }, transactionOptions(session));
      });
      return res.status(200).json({ deleted: id });
    } catch (error) {
      console.error('Payment delete failed:', error);
      const message = error?.message || 'পেমেন্ট মুছে ফেলা যায়নি।';
      return res.status(500).json({ error: message, message });
    }
  }
  if (req.method === 'PATCH') {
    const id = String(req.body?.id || '').trim();
    const update = req.body?.payment;
    if (!id || !update) return res.status(400).json({ error: 'পেমেন্টের সঠিক তথ্য দিন।' });
    if (getPaymentRecordTypeValue(update) && !resolvePaymentRecordType(update)) {
      return res.status(400).json({ error: 'পেমেন্টের ধরন সঠিক নয়।' });
    }
    if (!isValidDate(String(update.date || ''))
      || !parseSessionDateRange(normalizeSessionText(update.session))) {
      return res.status(400).json({ error: 'তারিখ ও সেশন নির্বাচন করুন।' });
    }
    if (update.depotId != null && !isValidDepotId(update.depotId)) {
      return res.status(400).json({ error: 'সঠিক ডিপো নির্বাচন করুন।' });
    }
    if (!Number.isFinite(Number(update.amount)) || Number(update.amount) < 0) {
      return res.status(400).json({ error: 'পেমেন্টের পরিমাণ সঠিকভাবে দিন।' });
    }
    try {
      const currentPayment = await Payment.findOne(
        withLogisticDepotFilter({ id }, user)
      ).lean();
      const legacyRecord = currentPayment ? null : await BusinessRecord.findOne(withLogisticDepotFilter({
        type: 'payments',
        $or: [{ recordId: id }, { 'data.id': id }]
      }, user, 'data.depotId')).select('recordId data updatedAt').lean();
      const existing = currentPayment || legacyRecord?.data;
      const originalUpdatedAt = currentPayment?.updatedAt || legacyRecord?.updatedAt || null;
      if (!existing) return res.status(404).json({ error: 'পেমেন্ট পাওয়া যায়নি।' });
      if (
        resolveRecordDepotId(existing) === 'head-office'
        && !canAccessHeadOfficeStock(user.role)
      ) {
        return res.status(403).json({ error: 'হেড অফিস পেমেন্ট সম্পাদনার অনুমতি নেই।' });
      }

      const existingValues = Object.fromEntries(Object.entries(existing).filter(([key]) => (
        !['_id', '__v', 'createdAt', 'updatedAt'].includes(key)
      )));
      const proposed = {
        ...existingValues,
        ...paymentValues({ ...existing, ...update, id }),
        sourceInvoiceId: existing.sourceInvoiceId || ''
      };
      if (resolveRecordDepotId(existing) !== proposed.depotId) {
        return res.status(409).json({ error: 'পেমেন্টের ডিপো পরিবর্তন করা যাবে না।' });
      }
      if (
        proposed.depotId === 'head-office'
        && !canAccessHeadOfficeStock(user.role)
      ) {
        return res.status(403).json({ error: 'হেড অফিস পেমেন্ট সম্পাদনার অনুমতি নেই।' });
      }

      if (!await hasSuperAdminAccess(user)) {
        const approvalRequest = await createApprovalRequest({
          requestType: 'payment_update',
          targetId: id,
          original: existing,
          originalUpdatedAt,
          proposed,
          user
        });
        return res.status(202).json({ pendingApproval: true, approvalRequest });
      }

      if (existing.sourceInvoiceId) {
        let savedPayment;
        await withTransactionFallback(async (session) => {
          const invoiceQuery = Invoice.findOne(
            withLogisticDepotFilter({ id: existing.sourceInvoiceId }, user)
          );
          if (session) invoiceQuery.session(session);
          const invoice = await invoiceQuery.lean();
          if (!invoice) {
            const error = new Error('পেমেন্টের সঙ্গে যুক্ত ইনভয়েস পাওয়া যায়নি।');
            error.statusCode = 409;
            throw error;
          }
          const updatedInvoice = await Invoice.findOneAndUpdate(
            withLogisticDepotFilter({ id: invoice.id }, user),
            {
              $set: {
                date: proposed.date,
                session: proposed.session,
                paidAmount: proposed.paymentMethod === 'credit' ? 0 : proposed.amount,
                paymentMethod: proposed.paymentMethod
              }
            },
            { ...transactionOptions(session), new: true, runValidators: true }
          ).lean();
          if (!updatedInvoice) {
            const error = new Error('ইনভয়েসের পেমেন্ট আর হালনাগাদ করা যায়নি।');
            error.statusCode = 409;
            throw error;
          }
          await syncInvoicePayment(updatedInvoice, session);
          const paymentQuery = Payment.findOne(withLogisticDepotFilter({ id }, user));
          if (session) paymentQuery.session(session);
          savedPayment = await paymentQuery.lean();
          if (!savedPayment) {
            const legacyQuery = BusinessRecord.findOne(withLogisticDepotFilter({
              type: 'payments',
              $or: [{ recordId: id }, { 'data.id': id }]
            }, user, 'data.depotId'));
            if (session) legacyQuery.session(session);
            savedPayment = (await legacyQuery.lean())?.data;
          }
        });
        if (!savedPayment) return res.status(409).json({ error: 'ইনভয়েসের পেমেন্ট আর হালনাগাদ করা যায়নি।' });
        return res.status(200).json(savedPayment);
      }

      let saved;
      await withTransactionFallback(async (session) => {
        if (currentPayment) {
          const filter = withLogisticDepotFilter({ id }, user);
          if (originalUpdatedAt) filter.updatedAt = originalUpdatedAt;
          let updateQuery = Payment.findOneAndUpdate(
            filter,
            { $set: {
              ...proposed,
              session: String(update.session).trim(),
              sessionCode: proposed.sessionCode
            } },
            { ...transactionOptions(session), new: true, runValidators: true }
          );
          if (session) updateQuery = updateQuery.session(session);
          saved = await updateQuery.lean();
          if (!saved) {
            const error = new Error('পেমেন্টটি ইতোমধ্যে পরিবর্তিত হয়েছে; তালিকা রিফ্রেশ করে আবার চেষ্টা করুন।');
            error.statusCode = 409;
            throw error;
          }
          await BusinessRecord.updateMany(
            withLogisticDepotFilter({
              type: 'payments',
              $or: [{ recordId: id }, { 'data.id': id }]
            }, user, 'data.depotId'),
            { $set: { data: saved } },
            transactionOptions(session)
          );
          return;
        }

        const filter = withLogisticDepotFilter({
          type: 'payments',
          recordId: legacyRecord.recordId
        }, user, 'data.depotId');
        if (originalUpdatedAt) filter.updatedAt = originalUpdatedAt;
        let legacyQuery = BusinessRecord.findOneAndUpdate(
          filter,
          { $set: { data: proposed } },
          { ...transactionOptions(session), new: true }
        );
        if (session) legacyQuery = legacyQuery.session(session);
        const updatedLegacy = await legacyQuery.lean();
        if (!updatedLegacy) {
          const error = new Error('পেমেন্টটি ইতোমধ্যে পরিবর্তিত হয়েছে; তালিকা রিফ্রেশ করে আবার চেষ্টা করুন।');
          error.statusCode = 409;
          throw error;
        }
        saved = updatedLegacy.data;
      });
      return res.status(200).json(saved);
    } catch (error) {
      if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
      console.error('Payment update failed:', error);
      if (error?.name === 'ValidationError') {
        return res.status(400).json({ error: 'পেমেন্টের তথ্য সঠিক নয়।' });
      }
      const message = error?.message || 'পেমেন্ট সম্পাদনা করা যায়নি।';
      return res.status(500).json({ error: message, message });
    }
  }

  const payments = req.body?.payments;
  if (req.body?.invoiceDuePayment) {
    try {
      const result = await postCashInvoiceDuePayment(req.body.invoiceDuePayment, user);
      return res.status(200).json(result);
    } catch (error) {
      if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
      console.error('Cash invoice due payment failed:', error);
      const message = error?.message || 'ক্যাশ ইনভয়েসের বকেয়া পেমেন্ট সংরক্ষণ করা যায়নি।';
      return res.status(500).json({ error: message, message });
    }
  }

  if (!Array.isArray(payments) || payments.length < 1 || payments.length > PAYMENT_TYPES.length) {
    return res.status(400).json({ error: 'পেমেন্টের তালিকা সঠিক নয়।' });
  }
  if (payments.some((payment) => (
    !payment
    || !isValidDate(String(payment.date || ''))
    || !String(payment.session || '').trim()
    || String(payment.session).length > 100
    || !parseSessionDateRange(normalizeSessionText(payment.session))
    || !resolvePaymentRecordType(payment)
    || !Number.isFinite(Number(payment.amount))
    || Number(payment.amount) <= 0
    || !String(payment.dealerId || '').trim()
    || !String(payment.officerId || '').trim()
    || (payment.depotId != null && !isValidDepotId(payment.depotId))
  ))) {
    return res.status(400).json({ error: 'তারিখ, সেশন, ডিলার, অফিসার, পেমেন্টের ধরন ও টাকার পরিমাণ সঠিকভাবে দিন।' });
  }

  try {
    const values = payments.map(paymentValues);
    if (
      values.some(({ depotId }) => depotId === 'head-office')
      && !canAccessHeadOfficeStock(user.role)
    ) {
      return res.status(403).json({ error: 'হেড অফিস পেমেন্ট সংরক্ষণের অনুমতি নেই।' });
    }
    if (new Set(values.map(({ id }) => id)).size !== values.length) {
      return res.status(400).json({ error: 'পেমেন্টের আইডি পুনরাবৃত্তি হয়েছে।' });
    }
    const dealerIds = [...new Set(values.map(({ dealerId }) => dealerId))];
    const dealers = await Dealer.find(withLogisticDepotFilter(
      { id: { $in: dealerIds } },
      user
    )).select('id shopName').lean();
    if (dealers.length !== dealerIds.length) {
      return res.status(400).json({ error: 'নির্বাচিত ডিলার ডেটাবেজে পাওয়া যায়নি।' });
    }
    const dealerNames = new Map(dealers.map((dealer) => [dealer.id, dealer.shopName]));
    values.forEach((payment) => {
      payment.dealerName = dealerNames.get(payment.dealerId) || payment.dealerName;
    });

    const existing = await Payment.find(withLogisticDepotFilter(
      { id: { $in: values.map(({ id }) => id) } },
      user
    )).lean();
    const existingById = new Map(existing.map((payment) => [payment.id, payment]));
    const conflicts = values.filter((payment) => {
      const saved = existingById.get(payment.id);
      return saved && (
        saved.date !== payment.date
          || normalizeSessionText(saved.session) !== payment.session
        || saved.paymentType !== payment.paymentType
        || saved.amount !== payment.amount
        || saved.dealerId !== payment.dealerId
      );
    });
    if (conflicts.length) {
      return res.status(409).json({ error: 'একই পেমেন্ট আইডিতে ভিন্ন তথ্য রয়েছে।' });
    }
    const newPayments = values.filter((payment) => !existingById.has(payment.id));
    if (newPayments.length) {
      await withTransactionFallback(async (session) => {
        await Payment.create(newPayments, transactionCreateOptions(session));
      });
    }
    return res.status(201).json(values);
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ error: 'পেমেন্টটি ইতোমধ্যে সংরক্ষিত হয়েছে।' });
    }
    if (error?.name === 'ValidationError') {
      return res.status(400).json({ error: 'পেমেন্টের তথ্য সঠিক নয়।' });
    }
    console.error('Payment posting failed:', error);
    const message = error?.message || 'পেমেন্ট সংরক্ষণ করা যায়নি।';
    return res.status(500).json({ error: message, message });
  }
}
