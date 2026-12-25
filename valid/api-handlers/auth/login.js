import dbConnect, { MongoConnectionError } from '../../lib/mongodb.js';
import { Company, User } from '../../lib/models.js';
import { normalizeUser, publicUser, setSessionCookie, verifyPassword } from '../../lib/auth.js';
import { isActiveUserStatus, matchesExpectedRole } from '../../shared/roles.js';
import { getRequestHost, resolveDomain } from '../../lib/domains.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  try {
    if (!await dbConnect()) return res.status(503).json({ error: 'MongoDB is not configured.' });
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!email || !password) return res.status(400).json({ error: 'ইমেইল ও পাসওয়ার্ড দিন।' });

    const user = await User.findOne({ email })
      .setOptions({ skipTenantIsolation: true })
      .select('+passwordHash');
    if (!user || !await verifyPassword(password, user.passwordHash)) {
      return res.status(401).json({ error: 'ইমেইল অথবা পাসওয়ার্ড সঠিক নয়।' });
    }
    if (user.status === 'pending') {
      return res.status(403).json({ error: 'অ্যাডমিন অনুমোদনের অপেক্ষায় আছে।' });
    }
    if (!isActiveUserStatus(user.status)) {
      return res.status(403).json({ error: 'এই অ্যাকাউন্টটি অনুমোদিত নয়।' });
    }
    const companyId = user.companyId || 'valid-agro';
    if (companyId !== 'valid-agro') {
      const company = await Company.findById(companyId).lean();
      if (!company || company.status === 'inactive') {
        return res.status(403).json({ error: 'এই কোম্পানি বর্তমানে নিষ্ক্রিয়।' });
      }
    }
    await normalizeUser(user);
    const domain = await resolveDomain(getRequestHost(req));
    if (domain.kind !== 'main' && domain.kind !== 'unknown'
      && String(domain.companyId) !== String(user.companyId || 'valid-agro')) {
      return res.status(403).json({ error: 'এই অ্যাকাউন্টটি এই ডোমেইনের জন্য অনুমোদিত নয়।' });
    }
    if (!matchesExpectedRole(req.body?.expectedRole, user.role)) {
      return res.status(403).json({ error: 'নির্বাচিত লগইন ধরনের সঙ্গে এই অ্যাকাউন্টের ভূমিকা মিলছে না।' });
    }

    setSessionCookie(res, user._id, companyId);
    return res.status(200).json({
      user: await publicUser(user)
    });
  } catch (error) {
    if (error instanceof MongoConnectionError) {
      return res.status(503).json({ error: 'ডাটাবেস সাময়িকভাবে উপলব্ধ নয়।' });
    }
    console.error('Login failed:', error instanceof Error ? error.name : 'UnknownError');
    return res.status(500).json({ error: 'লগইন সম্পন্ন করা যায়নি।' });
  }
}
