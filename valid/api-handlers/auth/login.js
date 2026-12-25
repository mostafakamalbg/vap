import dbConnect, { MongoConnectionError } from '../../lib/mongodb.js';
import { Company, User } from '../../lib/models.js';
import { normalizeUser, publicUser, setSessionCookie, verifyPassword } from '../../lib/auth.js';
import { runWithCompanyId, VALID_COMPANY_ID } from '../../lib/companyContext.js';
import {
  resolveCompanyTenantDatabase,
  resolveTenantDatabaseName
} from '../../lib/tenantResolver.js';
import { isActiveUserStatus, matchesExpectedRole } from '../../shared/roles.js';
import { getRequestHost, resolveDomain } from '../../lib/domains.js';

export async function loadLoginUser(
  email,
  host,
  {
    resolveDomainFn = resolveDomain,
    resolveTenantDatabaseFn = resolveCompanyTenantDatabase,
    findUserFn = (loginEmail) => (
      User.findOne({ email: loginEmail })
        .setOptions({ skipTenantIsolation: true })
        .select('+passwordHash')
    ),
    normalizeUserFn = normalizeUser
  } = {}
) {
  const domain = await resolveDomainFn(host);
  const companyId = domain.kind === 'main' || domain.kind === 'unknown'
    ? VALID_COMPANY_ID
    : String(domain.companyId || VALID_COMPANY_ID);
  const databaseName = companyId === VALID_COMPANY_ID
    ? resolveTenantDatabaseName(companyId)
    : await resolveTenantDatabaseFn(companyId);

  return runWithCompanyId(companyId, async () => {
    const user = await findUserFn(email);
    if (user) await normalizeUserFn(user);
    return { user, domain, companyId };
  }, databaseName);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  try {
    if (!await dbConnect()) return res.status(503).json({ error: 'MongoDB is not configured.' });
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!email || !password) return res.status(400).json({ error: 'ইমেইল ও পাসওয়ার্ড দিন।' });

    const domain = await resolveDomain(getRequestHost(req));
    const { user, companyId } = await loadLoginUser(email, getRequestHost(req), {
      resolveDomainFn: async () => domain
    });
    if (!user || !await verifyPassword(password, user.passwordHash)) {
      return res.status(401).json({ error: 'ইমেইল অথবা পাসওয়ার্ড সঠিক নয়।' });
    }
    if (user.status === 'pending') {
      return res.status(403).json({ error: 'অ্যাডমিন অনুমোদনের অপেক্ষায় আছে।' });
    }
    if (!isActiveUserStatus(user.status)) {
      return res.status(403).json({ error: 'এই অ্যাকাউন্টটি অনুমোদিত নয়।' });
    }
    if (companyId !== 'valid-agro') {
      const company = await Company.findById(companyId).lean();
      if (!company || company.status === 'inactive') {
        return res.status(403).json({ error: 'এই কোম্পানি বর্তমানে নিষ্ক্রিয়।' });
      }
    }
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
