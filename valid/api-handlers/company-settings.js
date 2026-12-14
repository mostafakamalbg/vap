import dbConnect from '../lib/mongodb.js';
import { CompanySettings } from '../lib/models.js';
import { authorize } from '../lib/auth.js';
import { isSuperAdminRole } from '../shared/roles.js';
import {
  normalizeCompanySettings,
  validateCompanySettings
} from '../shared/companySettings.js';

export default async function handler(req, res) {
  if (!['GET', 'PUT'].includes(req.method)) {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  if (!await dbConnect()) return res.status(503).json({ error: 'MongoDB is not configured.' });
  const user = await authorize(req, res);
  if (!user) return;
  if (req.method === 'PUT' && !isSuperAdminRole(user.role)) {
    return res.status(403).json({ error: 'শুধুমাত্র সুপার অ্যাডমিন কোম্পানির সেটিংস পরিবর্তন করতে পারবেন।' });
  }
  try {
    const companyId = String(user.companyId || 'valid-agro');
    if (req.method === 'GET') {
      const current = await CompanySettings.findOne({ _id: companyId }).lean();
      return res.status(200).json(normalizeCompanySettings(current));
    }
    const validationError = validateCompanySettings(req.body);
    if (validationError) return res.status(400).json({ error: validationError });
    const settings = normalizeCompanySettings(req.body);

    const saved = await CompanySettings.findOneAndUpdate(
      { _id: companyId },
      { $set: settings, $setOnInsert: { _id: companyId } },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    ).lean();
    return res.status(200).json(normalizeCompanySettings(saved));
  } catch (error) {
    console.error('Company settings request failed:', error);
    return res.status(500).json({ error: 'কোম্পানির সেটিংস পড়া বা সংরক্ষণ করা যায়নি।' });
  }
}
