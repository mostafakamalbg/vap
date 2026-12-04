import { randomUUID } from 'node:crypto';
import dbConnect from '../lib/mongodb.js';
import { BusinessRecord, Dealer } from '../lib/models.js';
import { authorize } from '../lib/auth.js';
import { createApprovalRequest } from '../lib/approvalRequests.js';
import { readImageDataUrl } from '../lib/imageData.js';
import {
  isDealerAssignedToOfficer,
  normalizeDealerAssignment,
  normalizeOfficerCode
} from '../shared/codes.js';
import { parseSessionDateRange } from '../shared/reportDateFilters.js';
import { normalizeSessionText } from '../shared/sessions.js';
import { roundCurrency } from '../shared/invoiceTotals.js';
import { HIERARCHY_ROLE_VALUES, isSalesOfficerRole } from '../shared/roles.js';
import {
  LEDGER_PAYMENT_TYPES,
  PAYMENT_METHODS,
  PAYMENT_TYPES,
  resolvePaymentType
} from '../shared/paymentMethods.js';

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
    const submittedOfficerId = String(req.body?.officerId || '').trim();
    const hasEntries = Array.isArray(req.body?.entries);
    const rawProof = String(req.body?.proofDataUrl || '');
    const proof = rawProof ? readImageDataUrl(rawProof) : null;
    const entries = hasEntries ? req.body.entries : [];
    const companyReceivedAmount = Number(
      req.body?.companyReceivedAmount ?? req.body?.amount ?? 0
    );
    const commissionAmount = Number(req.body?.commissionAmount ?? 0);
    const seenTypes = new Set();
    const normalizedEntries = [];
    if (!Number.isFinite(companyReceivedAmount) || companyReceivedAmount < 0
      || !Number.isFinite(commissionAmount) || commissionAmount < 0) {
      return res.status(400).json({ error: 'কোম্পানিতে জমা ও কমিশন/ছাড়ের পরিমাণ সঠিকভাবে দিন।' });
    }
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
    if (companyReceivedAmount > 0) {
      normalizedEntries.push({
        paymentType: 'dealer_collection',
        amount: roundCurrency(companyReceivedAmount)
      });
    }
    if (commissionAmount > 0) {
      normalizedEntries.push({
        paymentType: 'dealer_discount',
        amount: roundCurrency(commissionAmount)
      });
    }
    if (!dealerId || !validDate(date) || !session || !parseSessionDateRange(session)
      || !normalizedEntries.length || normalizedEntries.some((entry) => entry.amount <= 0)
      || (rawProof && !proof)
      || (!PAYMENT_METHODS.some((method) => method.value === paymentMethod)
        && paymentMethod !== 'cheque')) {
      return res.status(400).json({ error: 'ডিলার, সঠিক তারিখ/সেশন, অন্তত একটি পেমেন্টের পরিমাণ এবং পেমেন্ট মেথড দিন।' });
    }

    const [dealerRecord, officerRecords] = await Promise.all([
      Dealer.findOne({ id: dealerId }).lean(),
      BusinessRecord.find({ type: 'officers' }).select('data').lean()
    ]);
    if (!dealerRecord) return res.status(404).json({ error: 'ডিলার পাওয়া যায়নি।' });
    const officers = officerRecords.map((record) => record.data).filter(Boolean);
    const dealer = normalizeDealerAssignment(dealerRecord, officers);
    const officer = officers.find((entry) => (
      String(entry.id || entry.officerId || '') === String(user.officerId || '')
      || normalizeOfficerCode(entry.code, entry.designation) === normalizeOfficerCode(user.officerCode)
    ));
    if (!officer || !isDealerAssignedToOfficer(dealer, user.officerCode, officer.designation)) {
      return res.status(403).json({ error: 'এই ডিলারের পেমেন্ট জমা দেওয়ার অনুমতি নেই।' });
    }
    const authorizedOfficerId = String(officer.id || officer.officerId || user.officerId || '');
    if (submittedOfficerId && submittedOfficerId !== authorizedOfficerId) {
      return res.status(403).json({ error: 'শুধু নিজের দায়িত্বপ্রাপ্ত অফিসার পরিচয়ে পেমেন্ট জমা দেওয়া যাবে।' });
    }

    const id = `PAY-SUB-${randomUUID()}`;
    const payments = normalizedEntries.map((entry) => ({
      id: `PAY-${randomUUID()}`,
      date,
      session,
      paymentType: entry.paymentType,
      amount: entry.amount,
      paymentMethod,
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
    console.error('Officer payment submission failed:', error);
    return res.status(500).json({ error: 'পেমেন্টের অনুরোধ জমা করা যায়নি।' });
  }
}
