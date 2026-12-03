import dbConnect from '../lib/mongodb.js';
import { authorize } from '../lib/auth.js';
import { reserveNextInvoiceNumber } from '../lib/invoiceNumbering.js';
import {
  canAccessHeadOfficeStock,
  DEFAULT_DEPOT_ID,
  isValidDepotId
} from '../shared/depots.js';
import { ADMIN_ROLES, LOGISTIC_OFFICER_ROLE } from '../shared/roles.js';

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  if (!await dbConnect()) return res.status(503).json({ error: 'MongoDB is not configured.' });

  const user = await authorize(req, res, [...ADMIN_ROLES, LOGISTIC_OFFICER_ROLE]);
  if (!user) return;

  const date = req.body?.date;
  const requestedDepotId = req.body?.depotId;
  const depotId = requestedDepotId == null || String(requestedDepotId).trim() === ''
    ? DEFAULT_DEPOT_ID
    : String(requestedDepotId).trim();
  if (!isValidDate(date)) {
    return res.status(400).json({ error: 'ইনভয়েসের সঠিক তারিখ দিন।' });
  }
  if (!isValidDepotId(depotId)) {
    return res.status(400).json({ error: 'সঠিক ডিপো নির্বাচন করুন।' });
  }
  if (depotId === 'head-office' && !canAccessHeadOfficeStock(user.role)) {
    return res.status(403).json({ error: 'হেড অফিসে ইনভয়েস সংরক্ষণের অনুমতি নেই।' });
  }

  try {
    const number = await reserveNextInvoiceNumber(Number(date.slice(0, 4)), depotId);
    return res.status(200).json(number);
  } catch (error) {
    console.error('Invoice number reservation failed:', error);
    return res.status(500).json({ error: 'ইনভয়েস নম্বর সংরক্ষণ করা যায়নি।' });
  }
}
