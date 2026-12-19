import dbConnect from '../lib/mongodb.js';
import { SessionCatalog } from '../lib/models.js';
import { authorize } from '../lib/auth.js';
import { ADMIN_ROLES, USER_ROLE_VALUES } from '../shared/roles.js';
import { INVOICE_SESSIONS, getSessionCode, mergeSessionOptions } from '../shared/sessions.js';
import { parseSessionDateRange } from '../shared/reportDateFilters.js';

function isValidCode(value) {
  return /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(value) && value.length <= 40;
}

export default async function handler(req, res) {
  if (!['GET', 'POST'].includes(req.method)) {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  if (!await dbConnect()) return res.status(503).json({ error: 'MongoDB is not configured.' });

  const user = await authorize(req, res, req.method === 'POST' ? ADMIN_ROLES : USER_ROLE_VALUES);
  if (!user) return;

  if (req.method === 'GET') {
    try {
      const savedSessions = await SessionCatalog.find({})
        .select('sessionCode label')
        .sort({ sessionCode: 1 })
        .lean();
      return res.status(200).json(mergeSessionOptions(
        savedSessions.map(({ sessionCode, label }) => ({ sessionCode, label })),
        INVOICE_SESSIONS.map((label) => ({ sessionCode: getSessionCode(label), label }))
      ));
    } catch (error) {
      console.error('Session catalog lookup failed:', error);
      return res.status(500).json({ error: 'সেশনের তালিকা লোড করা যায়নি।' });
    }
  }

  const sessionCode = String(req.body?.sessionCode || '').trim().toUpperCase();
  const label = String(req.body?.label || '').trim();
  const codeRange = parseSessionDateRange(sessionCode);
  const labelRange = parseSessionDateRange(label);
  if (!isValidCode(sessionCode) || !label || label.length > 100
    || !codeRange || !labelRange
    || codeRange.start !== labelRange.start || codeRange.end !== labelRange.end) {
    return res.status(400).json({ error: 'সেশনের নাম ও ইউনিক কোড সঠিকভাবে দিন।' });
  }

  try {
    const defaultRangeExists = INVOICE_SESSIONS.some((defaultLabel) => {
      const defaultRange = parseSessionDateRange(defaultLabel);
      return defaultRange?.start === codeRange.start;
    });
    if (defaultRangeExists) {
      return res.status(409).json({ error: 'এই সেশনটি আগে থেকেই তালিকায় আছে।' });
    }
    const saved = await SessionCatalog.create({
      sessionCode,
      label,
      rangeStart: codeRange.start
    });
    return res.status(201).json({
      sessionCode: saved.sessionCode,
      label: saved.label,
      session: saved.label
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ error: 'এই সেশন কোডটি আগে থেকেই ব্যবহার করা হয়েছে।' });
    }
    if (error?.name === 'ValidationError') {
      return res.status(400).json({ error: 'সেশনের তথ্য সঠিক নয়।' });
    }
    console.error('Session catalog save failed:', error);
    return res.status(500).json({ error: 'নতুন সেশন সংরক্ষণ করা যায়নি।' });
  }
}
