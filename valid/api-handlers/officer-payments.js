import { randomUUID } from 'node:crypto';
import dbConnect from '../lib/mongodb.js';
import { BusinessRecord, Dealer, Invoice } from '../lib/models.js';
import { authorize } from '../lib/auth.js';
import { createApprovalRequest } from '../lib/approvalRequests.js';
import { readImageDataUrl } from '../lib/imageData.js';
import {
  isDealerAssignedToOfficer,
  normalizeDealerAssignment,
  normalizeOfficerCode
} from '../shared/codes.js';
import { parseSessionDateRange } from '../shared/reportDateFilters.js';
import { getInvoiceSessionForDate, normalizeSessionText } from '../shared/sessions.js';
import { roundCurrency } from '../shared/invoiceTotals.js';
import { HIERARCHY_ROLE_VALUES, isSalesOfficerRole } from '../shared/roles.js';
import {
  LEDGER_PAYMENT_TYPES,
  PAYMENT_TYPES,
  resolvePaymentType
} from '../shared/paymentMethods.js';
import { getOfficerDirectoryRecords } from '../lib/officerDirectory.js';
import { getCashInvoiceDue, isCashInvoice } from '../shared/cashInvoiceDue.js';
import { resolveRecordDepotId } from '../shared/depots.js';

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  if (!await dbConnect()) return res.status(503).json({ error: 'MongoDB is not configured.' });
  const user = await authorize(req, res, HIERARCHY_ROLE_VALUES);
  if (!user) return;
  if (!isSalesOfficerRole(user.role) || !user.officerCode) {
    return res.status(403).json({ error: 'অফিসার পেমেন্ট জমা দেওয়ার অনুমতি নেই।' });
  }

  try {
    const dealerId = String(req.body?.dealerId || '').trim();
    const date = String(req.body?.date || '');
    const session = normalizeSessionText(req.body?.session);
    const paymentMethod = String(req.body?.paymentMethod || 'cash').trim();
    const note = String(req.body?.note || '').trim().slice(0, 500);
    const reference = String(req.body?.reference || '').trim().slice(0, 200);
    const receivedBy = String(req.body?.receivedBy || user.name || '').trim().slice(0, 200);
    const cashInvoiceId = String(req.body?.cashInvoiceId || '').trim();
    const cashInvoiceNumber = String(req.body?.cashInvoiceNumber || '').trim();
    const cashInvoiceDepotId = String(req.body?.cashInvoiceDepotId || '').trim();
    const hasEntries = Array.isArray(req.body?.entries);
    const rawProof = String(req.body?.proofDataUrl || '');
    const proof = rawProof ? readImageDataUrl(rawProof) : null;
    const entries = hasEntries ? req.body.entries : [];
    const seenTypes = new Set();
    const normalizedEntries = [];
    for (const entry of entries) {
      const amount = Number(entry?.amount);
      const paymentType = resolvePaymentType(entry?.paymentType);
      if (!Number.isFinite(amount) || amount < 0
        || !paymentType
        || (hasEntries && !LEDGER_PAYMENT_TYPES.some((type) => type.value === paymentType))) {
        return res.status(400).json({ error: 'পেমেন্টের খাত ও পরিমাণ সঠিকভাবে দিন।' });
      }
      if (seenTypes.has(paymentType)) {
        return res.status(400).json({ error: 'একই পেমেন্টের খাত একাধিকবার দেওয়া যাবে না।' });
      }
      seenTypes.add(paymentType);
      if (amount > 0) normalizedEntries.push({ paymentType, amount: roundCurrency(amount) });
    }
    if (!dealerId || !validDate(date) || !session || !parseSessionDateRange(session)
      || !normalizedEntries.length || normalizedEntries.some((entry) => entry.amount <= 0)
      || (rawProof && !proof)
      || !/^[a-z0-9_-]{1,40}$/i.test(paymentMethod)) {
      return res.status(400).json({ error: 'ডিলার, সঠিক তারিখ/সেশন, অন্তত একটি পেমেন্টের পরিমাণ এবং পেমেন্ট মেথড দিন।' });
    }

    const [dealerRecord, officers] = await Promise.all([
      Dealer.findOne({ id: dealerId }).lean(),
      getOfficerDirectoryRecords()
    ]);
    if (!dealerRecord) return res.status(404).json({ error: 'ডিলার পাওয়া যায়নি।' });
    const dealer = normalizeDealerAssignment(dealerRecord, officers);
    const officer = officers.find((entry) => (
      String(entry.id || entry.officerId || '') === String(user.officerId || '')
      || normalizeOfficerCode(entry.code, entry.designation) === normalizeOfficerCode(user.officerCode)
    ));
    if (!officer || !isDealerAssignedToOfficer(dealer, user.officerCode, officer.designation)) {
      return res.status(403).json({ error: 'এই ডিলারের পেমেন্ট জমা দেওয়ার অনুমতি নেই।' });
    }
    const authorizedOfficerId = String(officer.id || officer.officerId || user.officerId || '');

    let cashInvoicePayment;
    if (cashInvoiceId) {
      const officePayment = normalizedEntries.find((entry) => entry.paymentType === 'office_payment');
      if (!officePayment || normalizedEntries.length !== 1 || !cashInvoiceNumber || !cashInvoiceDepotId) {
        return res.status(400).json({ error: 'ক্যাশ ইনভয়েসের জন্য শুধু অফিস পেমেন্টের সঠিক তথ্য দিন।' });
      }
      let invoice = await Invoice.findOne({ id: cashInvoiceId }).lean();
      if (!invoice) {
        const legacy = await BusinessRecord.findOne({
          type: 'invoices',
          $or: [{ recordId: cashInvoiceId }, { 'data.id': cashInvoiceId }]
        }).select('data').lean();
        invoice = legacy?.data || null;
      }
      if (!invoice || !isCashInvoice(invoice)) {
        return res.status(409).json({ error: 'নির্বাচিত ইনভয়েসটি ক্যাশ ইনভয়েস নয় বা পাওয়া যায়নি।' });
      }
      if (String(invoice.dealerId || '') !== dealerId
        || String(invoice.invoiceNo || invoice.id) !== cashInvoiceNumber
        || resolveRecordDepotId(invoice) !== cashInvoiceDepotId
        || normalizeSessionText(invoice.session || getInvoiceSessionForDate(invoice.date)) !== session) {
        return res.status(409).json({ error: 'নির্বাচিত ক্যাশ ইনভয়েসের ডিলার, সেশন বা পরিচয় পরিবর্তিত হয়েছে। তালিকা রিফ্রেশ করুন।' });
      }
      if (officePayment.amount > getCashInvoiceDue(invoice)) {
        return res.status(400).json({ error: 'পেমেন্টের পরিমাণ ইনভয়েসের বকেয়ার চেয়ে বেশি হতে পারবে না।' });
      }
      cashInvoicePayment = {
        invoiceId: cashInvoiceId,
        invoiceNumber: cashInvoiceNumber,
        depotId: cashInvoiceDepotId,
        dealerId,
        session,
        officerId: authorizedOfficerId,
        amount: officePayment.amount,
        paymentMethod,
        customValues: req.body?.customValues || {},
        reference,
        receivedBy,
        note
      };
    }

    const id = `PAY-SUB-${randomUUID()}`;
    const payments = cashInvoicePayment ? [] : normalizedEntries.map((entry) => ({
      id: `PAY-${randomUUID()}`,
      date,
      session,
      paymentType: entry.paymentType,
      amount: entry.amount,
      paymentMethod,
      customValues: req.body?.customValues || {},
      dealerId: dealer.id,
      dealerName: dealer.shopName || '',
      officerId: authorizedOfficerId,
      officerCode: user.officerCode,
      officerName: user.name,
      receivedBy,
      reference: reference || id,
      note: note || PAYMENT_TYPES.find((type) => type.value === entry.paymentType)?.label || ''
    }));
    const proposed = {
      payments,
      ...(cashInvoicePayment ? { cashInvoicePayment } : {}),
      ...(proof ? { proof: { dataUrl: proof.dataUrl, mimeType: proof.mimeType } } : {})
    };
    const request = await createApprovalRequest({
      requestType: 'officer_payment_submission',
      targetId: id,
      original: null,
      proposed,
      user
    });
    return res.status(202).json({
      pendingApproval: true,
      message: 'পেমেন্টের ছবি ও বিবরণ অ্যাডমিন অনুমোদনের জন্য জমা হয়েছে।',
      approvalRequest: request
    });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    if (error?.name === 'ValidationError') {
      return res.status(400).json({ error: 'পেমেন্টের তথ্য সঠিক নয়; তারিখ, সেশন ও টাকার পরিমাণ যাচাই করুন।' });
    }
    if (error?.code === 11000) {
      return res.status(409).json({ error: 'এই পেমেন্টটি ইতোমধ্যে জমা হয়েছে। তালিকা রিফ্রেশ করুন।' });
    }
    console.error('Officer payment submission failed:', error);
    return res.status(500).json({ error: 'পেমেন্টের অনুরোধ জমা করা যায়নি।' });
  }
}
