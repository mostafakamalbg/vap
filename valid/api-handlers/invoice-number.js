import dbConnect from '../lib/mongodb.js';
import { authorize } from '../lib/auth.js';
import {
  getNextDamageReturnNumber,
  getNextInvoiceNumber
} from '../lib/invoiceNumbering.js';
import {
  canAccessHeadOfficeStock,
  DEFAULT_DEPOT_ID,
  getLogisticOfficerDepotId,
  isValidDepotId
} from '../shared/depots.js';
import {
  ADMIN_ROLES,
  isLogisticOfficerRole,
  LOGISTIC_OFFICER_ROLE
} from '../shared/roles.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  if (!await dbConnect()) return res.status(503).json({ error: 'MongoDB is not configured.' });

  const user = await authorize(req, res, [...ADMIN_ROLES, LOGISTIC_OFFICER_ROLE]);
  if (!user) return;

  const requestedDepotId = req.body?.depotId;
  const depotId = isLogisticOfficerRole(user.role)
    ? getLogisticOfficerDepotId(user)
    : requestedDepotId == null || String(requestedDepotId).trim() === ''
      ? DEFAULT_DEPOT_ID
      : String(requestedDepotId).trim();
  if (!isValidDepotId(depotId)) {
    return res.status(400).json({ error: 'সঠিক ডিপো নির্বাচন করুন।' });
  }
  if (depotId === 'head-office' && !canAccessHeadOfficeStock(user.role)) {
    return res.status(403).json({ error: 'হেড অফিসে ইনভয়েস সংরক্ষণের অনুমতি নেই।' });
  }

  try {
    const number = req.body?.invoiceType === 'depot_factory_return'
      ? await getNextDamageReturnNumber(depotId)
      : await getNextInvoiceNumber(depotId);
    return res.status(200).json(number);
  } catch (error) {
    console.error('Invoice number preview failed:', error);
    return res.status(500).json({ error: 'ইনভয়েস নম্বর পাওয়া যায়নি।' });
  }
}
