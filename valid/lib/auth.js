import {
  createHmac,
  randomBytes,
  scrypt as nodeScrypt,
  timingSafeEqual
} from 'node:crypto';
import { promisify } from 'node:util';
import { AdminSeat, Company, User } from './models.js';
import { normalizeOfficerCode } from '../shared/codes.js';
import { runWithCompanyId, VALID_COMPANY_ID } from './companyContext.js';
import {
  resolveCompanyTenantDatabase,
  resolveTenantDatabaseName
} from './tenantResolver.js';
import { getRequestHost, isMainAppHost } from './domains.js';
import {
  ADMIN_ROLE_VALUES,
  SUPER_ADMIN_ROLE,
  SUPER_ADMIN_ROLE_ALIASES,
  isActiveUserStatus,
  isAdminRole,
  isLogisticOfficerRole,
  matchesExpectedRole,
  normalizeAdminRole,
  normalizeRole,
  normalizeUserStatus
} from '../shared/roles.js';
import { getLogisticOfficerDepotId } from '../shared/depots.js';

const scrypt = promisify(nodeScrypt);
const SESSION_COOKIE = 'vap_session';
const PORTAL_SESSION_COOKIE = 'vap_portal_session';
const SESSION_DURATION_SECONDS = 60 * 60 * 24 * 30;
const PORTAL_SESSION_DURATION_SECONDS = 60 * 60 * 8;

function getSessionSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('SESSION_SECRET must contain at least 32 characters.');
  }
  return secret;
}

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const derivedKey = await scrypt(password, salt, 64);
  return `${salt}:${Buffer.from(derivedKey).toString('hex')}`;
}

export async function verifyPassword(password, storedHash) {
  const [salt, expectedHex] = String(storedHash || '').split(':');
  if (!salt || !expectedHex || !/^[a-f0-9]{128}$/i.test(expectedHex)) return false;
  const actual = Buffer.from(await scrypt(password, salt, 64));
  const expected = Buffer.from(expectedHex, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function sign(value) {
  return createHmac('sha256', getSessionSecret()).update(value).digest('base64url');
}

function parseCookies(header = '') {
  return Object.fromEntries(
    header.split(';').map((part) => {
      const separator = part.indexOf('=');
      if (separator < 0) return ['', ''];
      return [part.slice(0, separator).trim(), part.slice(separator + 1).trim()];
    }).filter(([key]) => key)
  );
}

export function setSessionCookie(res, userId, companyId = VALID_COMPANY_ID) {
  const payload = Buffer.from(JSON.stringify({
    sub: String(userId),
    companyId: String(companyId || VALID_COMPANY_ID),
    exp: Math.floor(Date.now() / 1000) + SESSION_DURATION_SECONDS
  })).toString('base64url');
  const value = `${payload}.${sign(payload)}`;
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_DURATION_SECONDS}${secure}`
  );
}

export function clearSessionCookie(res) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`);
}

export function setPortalSessionCookie(res, email) {
  const payload = Buffer.from(JSON.stringify({
    sub: String(email).trim().toLowerCase(),
    type: 'portal-admin',
    exp: Math.floor(Date.now() / 1000) + PORTAL_SESSION_DURATION_SECONDS
  })).toString('base64url');
  const value = `${payload}.${sign(payload)}`;
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${PORTAL_SESSION_COOKIE}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${PORTAL_SESSION_DURATION_SECONDS}${secure}`
  );
}

export function clearPortalSessionCookie(res) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${PORTAL_SESSION_COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure}`
  );
}

export function getPortalAdmin(req) {
  if (!isMainAppHost(getRequestHost(req))) return null;
  const email = String(process.env.PORTAL_ADMIN_EMAIL || '').trim().toLowerCase();
  if (!email || !process.env.PORTAL_ADMIN_PASSWORD) return null;
  const value = parseCookies(req.headers.cookie)[PORTAL_SESSION_COOKIE];
  if (!value) return null;
  const separator = value.lastIndexOf('.');
  if (separator < 0) return null;
  const payload = value.slice(0, separator);
  const suppliedSignature = Buffer.from(value.slice(separator + 1));
  const expectedSignature = Buffer.from(sign(payload));
  if (suppliedSignature.length !== expectedSignature.length
    || !timingSafeEqual(suppliedSignature, expectedSignature)) return null;
  try {
    const session = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (session.type !== 'portal-admin'
      || session.sub !== email
      || session.exp <= Math.floor(Date.now() / 1000)) return null;
    return {
      id: 'portal-admin',
      name: String(process.env.PORTAL_ADMIN_NAME || 'Platform Admin').trim(),
      email,
      role: 'PlatformAdmin',
      isPortalAdmin: true
    };
  } catch {
    return null;
  }
}

export function verifyPortalCredentials(email, password) {
  const expectedEmail = String(process.env.PORTAL_ADMIN_EMAIL || '').trim().toLowerCase();
  const expectedPassword = String(process.env.PORTAL_ADMIN_PASSWORD || '');
  const actualEmail = String(email || '').trim().toLowerCase();
  const actualPassword = String(password || '');
  if (!expectedEmail || !expectedPassword) {
    throw new Error('PORTAL_ADMIN_EMAIL and PORTAL_ADMIN_PASSWORD must be configured.');
  }
  const emailMatches = actualEmail === expectedEmail;
  const actual = Buffer.from(actualPassword);
  const expected = Buffer.from(expectedPassword);
  const passwordMatches = actual.length === expected.length && timingSafeEqual(actual, expected);
  return emailMatches && passwordMatches;
}

export function authorizePortalAdmin(req, res) {
  const admin = getPortalAdmin(req);
  if (!admin) {
    res.status(401).json({ error: 'Platform administrator sign-in is required.' });
    return null;
  }
  return admin;
}

function readSession(req) {
  const value = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (!value) return null;

  const separator = value.lastIndexOf('.');
  if (separator < 0) return null;
  const payload = value.slice(0, separator);
  const suppliedSignature = Buffer.from(value.slice(separator + 1));
  const expectedSignature = Buffer.from(sign(payload));
  if (
    suppliedSignature.length !== expectedSignature.length
    || !timingSafeEqual(suppliedSignature, expectedSignature)
  ) return null;

  try {
    const session = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return session.exp > Math.floor(Date.now() / 1000) ? session : null;
  } catch {
    return null;
  }
}

export async function getSessionUser(req) {
  const session = readSession(req);
  if (!session?.sub) return null;
  const readTenantUser = async (companyId, databaseName) => runWithCompanyId(companyId, async () => {
    const user = await User.findById(session.sub)
      .setOptions({ skipTenantIsolation: true })
      .lean();
    if (!user || !isActiveUserStatus(user.status)) return null;
    const resolvedCompanyId = user.companyId || VALID_COMPANY_ID;
    if (resolvedCompanyId !== companyId) return null;
    if (resolvedCompanyId !== VALID_COMPANY_ID) {
      const company = await Company.findById(resolvedCompanyId).lean();
      if (!company || company.status === 'inactive') return null;
    }
    return normalizeUser(user);
  }, databaseName);

  if (session.companyId) {
    const databaseName = await resolveCompanyTenantDatabase(session.companyId);
    return readTenantUser(session.companyId, databaseName);
  }

  const legacyUser = await readTenantUser(
    VALID_COMPANY_ID,
    await resolveCompanyTenantDatabase(VALID_COMPANY_ID)
  );
  if (legacyUser) return legacyUser;

  const registeredCompanies = await Company.find({
    databaseName: { $exists: true, $ne: '' }
  }).select('_id databaseName').lean();
  const candidates = [
    ...registeredCompanies.map((company) => ({
      companyId: String(company._id),
      databaseName: company.databaseName
    })),
    {
      companyId: 'mohananda-agro',
      databaseName: resolveTenantDatabaseName('mohananda-agro')
    }
  ];
  for (const candidate of candidates) {
    if (candidate.companyId === VALID_COMPANY_ID) continue;
    const databaseName = resolveTenantDatabaseName(
      candidate.companyId,
      candidate.databaseName
    );
    const user = await readTenantUser(candidate.companyId, databaseName);
    if (user) return user;
  }
  return null;
}

export async function hasSuperAdminAccess(user) {
  if (!isAdminRole(user?.role)) return false;
  const email = String(user?.email || '').trim().toLowerCase();
  if (!email) return false;
  const primarySeat = await AdminSeat.findById(1).select('email').lean();
  if (primarySeat) return String(primarySeat.email || '').trim().toLowerCase() === email;
  const primaryRoleUser = await User.findOne({
    role: { $in: [SUPER_ADMIN_ROLE, ...SUPER_ADMIN_ROLE_ALIASES] }
  })
    .setOptions({ skipTenantIsolation: true })
    .sort({ createdAt: 1, _id: 1 })
    .select('email')
    .lean();
  if (primaryRoleUser) {
    return String(primaryRoleUser.email || '').trim().toLowerCase() === email;
  }

  const authorizedEmails = String(process.env.SUPER_ADMIN_EMAILS || '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  if (authorizedEmails.length) return authorizedEmails[0] === email;

  if (user.status !== 'সুপার এডমিন') return false;
  const legacyPrimary = await User.findOne({
    role: { $in: ADMIN_ROLE_VALUES },
    status: 'সুপার এডমিন'
  }).setOptions({ skipTenantIsolation: true }).sort({ createdAt: 1, _id: 1 }).select('email').lean();
  return String(legacyPrimary?.email || '').trim().toLowerCase() === email;
}

export async function normalizeUser(user) {
  user.companyId = user.companyId || VALID_COMPANY_ID;
  const role = normalizeRole(user.role);
  if (isAdminRole(role)) {
    user.role = normalizeAdminRole(role, await hasSuperAdminAccess(user));
  } else {
    user.role = role;
  }
  user.status = normalizeUserStatus(user.status);
  return user;
}

function bindLogisticDepot(body, depotId) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return body;
  const scoped = { ...body, depotId };
  ['invoice', 'payment', 'entry', 'invoiceDuePayment'].forEach((field) => {
    if (scoped[field] && typeof scoped[field] === 'object' && !Array.isArray(scoped[field])) {
      scoped[field] = { ...scoped[field], depotId };
    }
  });
  ['payments', 'items'].forEach((field) => {
    if (Array.isArray(scoped[field])) {
      scoped[field] = scoped[field].map((record) => (
        record && typeof record === 'object' && !Array.isArray(record)
          ? { ...record, depotId }
          : record
      ));
    }
  });
  return scoped;
}

export async function authorize(req, res, allowedRoles) {
  try {
    const user = await getSessionUser(req);
    if (!user) {
      res.status(401).json({ error: 'লগইন করুন।' });
      return null;
    }
    if (allowedRoles && !allowedRoles.some((role) => matchesExpectedRole(role, user.role))) {
      res.status(403).json({ error: 'এই কাজের অনুমতি নেই।' });
      return null;
    }
    if (isLogisticOfficerRole(user.role)) {
      const depotId = getLogisticOfficerDepotId(user);
      if (!depotId) {
        res.status(403).json({ error: 'আপনার অ্যাকাউন্টে বৈধ সক্রিয় ডিপো নির্ধারিত নেই।' });
        return null;
      }
      req.logisticDepotId = depotId;
      req.query = { ...(req.query || {}), depotId };
      req.body = bindLogisticDepot(req.body, depotId);
    }
    return user;
  } catch (error) {
    console.error(JSON.stringify({
      event: 'authorization.failure',
      name: error instanceof Error ? error.name : 'UnknownError',
      message: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? (error.stack || '') : ''
    }));
    if (error instanceof Error
      && (
        error.message.includes('SESSION_SECRET')
        || ['MongoConnectionError', 'MongoServerSelectionError', 'MongoNetworkError'].includes(error.name)
      )) {
      res.status(503).json({ error: 'সার্ভার সেশন বা ডাটাবেজ সাময়িকভাবে উপলব্ধ নয়।' });
      return null;
    }
    res.status(500).json({ error: 'অনুমতি যাচাই করা যায়নি।' });
    return null;
  }
}

export async function publicUser(user, isSuperAdmin = false) {
  const companyId = user.companyId || VALID_COMPANY_ID;
  const company = companyId === VALID_COMPANY_ID
    ? null
    : await Company.findById(companyId).lean();
  if (companyId !== VALID_COMPANY_ID && !company) {
    const error = new Error('This company account is unavailable.');
    error.statusCode = 403;
    throw error;
  }
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    status: normalizeUserStatus(user.status),
    companyRole: user.companyRole || '',
    officerId: user.officerId || '',
    officerCode: normalizeOfficerCode(user.officerCode),
    dealerId: user.dealerId || '',
    dealerCode: user.dealerCode || '',
    territory: user.territory || '',
    depotId: user.depotId || '',
    depotName: user.depotName || '',
    companyId,
    companyName: company?.name || user?.companyName || '',
    companyShortName: company?.shortName || company?.name || user?.companyShortName || '',
    companySecondaryName: company?.secondaryName || user?.companySecondaryName || '',
    companyTagline: company?.tagline || '',
    companyLogoUrl: company?.logoUrl || '',
    companyThemeColor: company?.themeColor || user?.companyThemeColor || '',
    companyIconVersion: company?.iconVersion
      || company?.updatedAt?.toISOString?.()
      || company?.logoUrl
      || user?.companyIconVersion
      || '',
    companyAddress: company?.address || user?.companyAddress || '',
    companyHotline: company?.hotline || user?.companyHotline || '',
    companyHotlineAddress: user?.companyHotlineAddress || '',
    rsmId: user.rsmId ? String(user.rsmId) : '',
    asmId: user.asmId ? String(user.asmId) : '',
    phone: user.phone || '',
    isSuperAdmin: isSuperAdmin || normalizeRole(user.role) === SUPER_ADMIN_ROLE
  };
}

export function normalizePhone(value) {
  const banglaDigits = '০১২৩৪৫৬৭৮৯';
  const digits = String(value || '')
    .replace(/[০-৯]/g, (digit) => String(banglaDigits.indexOf(digit)))
    .replace(/\D/g, '');
  return digits.length === 13 && digits.startsWith('880')
    ? digits.slice(2)
    : digits;
}
