import { isMainAppHost, normalizeHost } from './domains.js';

export function normalizePortalCompanyEdit(body = {}) {
  body = body && typeof body === 'object' ? body : {};
  const companyId = String(body.companyId || '').trim();
  const companyName = String(body.companyName || '').trim();
  const address = String(body.address || '').trim();
  const hotline = String(body.hotline || '').trim();
  const adminUserId = String(body.adminUserId || '').trim();
  const adminEmail = String(body.adminEmail || '').trim().toLowerCase();
  const newPassword = String(body.newPassword || '');
  const domainId = String(body.domainId || '').trim();
  const requestedHost = String(body.domainName || '').trim();
  const domainHost = normalizeHost(requestedHost);
  const isObjectId = (value) => /^[a-f\d]{24}$/i.test(value);

  if (!companyId
    || companyName.length < 2 || companyName.length > 160
    || address.length > 500 || hotline.length > 64
    || (adminUserId && !isObjectId(adminUserId))
    || (domainId && !['new-primary', 'new-secondary'].includes(domainId) && !isObjectId(domainId))
    || (adminUserId && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail))
    || (!adminUserId && (adminEmail || newPassword))
    || (newPassword && (newPassword.length < 10 || newPassword.length > 128))
    || (requestedHost && (!domainHost || isMainAppHost(domainHost)))
    || (domainId && !requestedHost)
    || (!domainId && requestedHost)) {
    return null;
  }

  return {
    companyId,
    companyName,
    address,
    hotline,
    adminUserId,
    adminEmail,
    newPassword,
    domainId,
    domainHost
  };
}
