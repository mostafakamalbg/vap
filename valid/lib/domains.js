import { createHash, randomBytes } from 'node:crypto';
import { TenantDomain } from './models.js';
import { VALID_COMPANY_ID } from './companyContext.js';

export function normalizeHost(value) {
  let host = String(value || '').trim().toLowerCase();
  if (!host) return '';
  if (host.includes(',')) host = host.split(',')[0].trim();
  if (host.includes('://')) {
    try {
      host = new URL(host).hostname;
    } catch {
      return '';
    }
  } else if (/^[a-z][a-z0-9+.-]*:/i.test(host)) {
    const portMatch = host.match(/^(.+):(\d+)$/);
    if (portMatch) host = portMatch[1];
    else return '';
  }
  host = host.replace(/^\*\./, '').replace(/\.$/, '').split(':')[0];
  return /^[a-z0-9.-]+$/i.test(host) ? host : '';
}

export function getRequestHost(req) {
  const candidates = [
    req.headers?.host,
    req.headers?.['x-vercel-forwarded-host'],
    req.headers?.['x-forwarded-host']
  ];
  for (const candidate of candidates) {
    const host = normalizeHost(candidate);
    if (host) return host;
  }
  return '';
}

export function isMainAppHost(host) {
  const normalized = normalizeHost(host);
  const configured = [
    process.env.MAIN_APP_DOMAIN,
    ...(process.env.MAIN_APP_DOMAINS || '').split(',')
  ].map(normalizeHost).filter(Boolean);
  return normalized === 'saraerp.vercel.app'
    || configured.includes(normalized)
    || (!configured.length && normalized === 'agro-erp-portal.vercel.app');
}

export async function resolveDomain(host) {
  const normalized = normalizeHost(host);
  if (!normalized) return { kind: 'unknown', host: '', companyId: null };
  if (isMainAppHost(normalized)) {
    return { kind: 'main', host: normalized, companyId: VALID_COMPANY_ID };
  }
  const domain = await TenantDomain.findOne({ host: normalized }).lean();
  if (!domain) return { kind: 'unknown', host: normalized, companyId: null };
  if (domain.removedAt) return { kind: 'removed', host: normalized, companyId: domain.companyId };
  if (!domain.ownershipVerified) {
    return { kind: 'unverified', host: normalized, companyId: domain.companyId };
  }
  if (!domain.active) return { kind: 'inactive', host: normalized, companyId: domain.companyId };
  return {
    kind: domain.isPrimary ? 'primary' : 'secondary',
    host: normalized,
    companyId: domain.companyId,
    isPrimary: Boolean(domain.isPrimary)
  };
}

export function hashExchangeCode(code) {
  return createHash('sha256').update(String(code)).digest('hex');
}

export function createExchangeCode() {
  return randomBytes(32).toString('base64url');
}
