import { promises as dns } from 'node:dns';
import dbConnect from '../lib/mongodb.js';
import { Company, DomainExchangeCode, TenantDomain, User } from '../lib/models.js';
import {
  authorize,
  authorizePortalAdmin,
  publicUser,
  setSessionCookie
} from '../lib/auth.js';
import {
  createExchangeCode,
  getRequestHost,
  hashExchangeCode,
  isMainAppHost,
  normalizeHost,
  resolveDomain
} from '../lib/domains.js';
import { runWithCompanyId, VALID_COMPANY_ID } from '../lib/companyContext.js';
import { resolveCompanyTenantDatabase } from '../lib/tenantResolver.js';

const DOMAIN_ACTIONS = new Set([
  'context',
  'resolve',
  'create-code',
  'redeem',
  'list',
  'add',
  'set-primary',
  'add-secondary',
  'generate-verification',
  'verify',
  'mark-vercel-connected',
  'mark-dns-configured',
  'activate',
  'deactivate',
  'remove'
]);

export default async function handler(req, res) {
  if (!['GET', 'POST', 'DELETE'].includes(req.method)) {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  if (!await dbConnect()) return res.status(503).json({ error: 'MongoDB is not configured.' });

  const action = String(req.query?.action || req.body?.action || '');
  if (!DOMAIN_ACTIONS.has(action)) return res.status(404).json({ error: 'Not Found' });

  try {
    const host = getRequestHost(req);
    if (action === 'context' || action === 'resolve') {
      const resolution = await resolveDomain(host);
      const companyId = resolution.companyId || VALID_COMPANY_ID;
      const company = await Company.findById(companyId).lean();
      return res.status(200).json({
        host,
        kind: resolution.kind,
        companyId: resolution.companyId,
        isPrimary: Boolean(resolution.isPrimary),
        company: company ? {
          companyId,
          companyName: company.name,
          companySecondaryName: company.secondaryName || '',
          companyTagline: company.tagline || '',
          companyLogoUrl: company.logoUrl || '',
          companyShortName: company.shortName || company.name || '',
          companyThemeColor: company.themeColor || '',
          companyIconVersion: company.iconVersion
            || company.updatedAt?.toISOString?.()
            || company.logoUrl
            || '',
          companyAddress: company.address || '',
          companyHotline: company.hotline || ''
        } : null
      });
    }

    if (['create-code', 'redeem'].includes(action)) {
      if (action === 'redeem') {
        const code = String(req.body?.code || '');
        const destinationHost = getRequestHost(req);
        const destination = await resolveDomain(destinationHost);
        if (!code || !destination.companyId) {
          return res.status(400).json({ error: 'Invalid or expired handoff code.' });
        }
        const record = await DomainExchangeCode.findOne({
          codeHash: hashExchangeCode(code),
          destinationHost,
          expiresAt: { $gt: new Date() },
          usedAt: null
        }).lean();
        if (!record || record.companyId !== destination.companyId) {
          return res.status(400).json({ error: 'Invalid or expired handoff code.' });
        }
        const redeemed = await DomainExchangeCode.findOneAndUpdate(
          { _id: record._id, usedAt: null, expiresAt: { $gt: new Date() } },
          { $set: { usedAt: new Date() } },
          { new: true }
        ).lean();
        if (!redeemed) return res.status(400).json({ error: 'Invalid or expired handoff code.' });
        const databaseName = await resolveCompanyTenantDatabase(destination.companyId);
        const account = await runWithCompanyId(destination.companyId, () => (
          User.findById(record.userId)
            .setOptions({ skipTenantIsolation: true })
            .lean()
        ), databaseName);
        if (!account || String(account.companyId || 'valid-agro') !== destination.companyId) {
          return res.status(403).json({ error: 'The account is not authorized for this domain.' });
        }
        setSessionCookie(res, account._id, destination.companyId);
        return res.status(200).json({ user: await publicUser(account) });
      }
    }

    if (action === 'create-code') {
      const user = await authorize(req, res);
      if (!user) return;
      const destinationHost = normalizeHost(req.body?.destinationHost);
      const destination = await resolveDomain(destinationHost);
      const source = await resolveDomain(host);
      if (source.kind !== 'main' && source.companyId !== String(user.companyId)) {
        return res.status(403).json({ error: 'This source domain is not authorized for this account.' });
      }
      if (destination.kind === 'unknown' || destination.companyId !== String(user.companyId)) {
        return res.status(403).json({ error: 'This destination domain is not authorized for this account.' });
      }
      if (isMainAppHost(host) && destinationHost === host) {
        return res.status(400).json({ error: 'The destination must be another domain.' });
      }
      const code = createExchangeCode();
      await DomainExchangeCode.create({
        codeHash: hashExchangeCode(code),
        userId: String(user._id),
        companyId: String(user.companyId),
        sourceHost: host,
        destinationHost,
        expiresAt: new Date(Date.now() + 2 * 60 * 1000)
      });
      return res.status(201).json({ code, expiresInSeconds: 120, destinationHost });
    }

    const portalAdmin = authorizePortalAdmin(req, res);
    if (!portalAdmin) return;
    if (!isMainAppHost(host)) {
      return res.status(403).json({ error: 'This domain action requires super-admin access.' });
    }

    if (action === 'list') {
      const domains = await TenantDomain.find({ removedAt: null }).sort({ companyId: 1, host: 1 }).lean();
      return res.status(200).json({ domains });
    }

    if (['add', 'add-secondary'].includes(action)) {
      const domainHost = normalizeHost(req.body?.host);
      const companyId = String(req.body?.companyId || '').trim();
      if (!domainHost || !companyId) return res.status(400).json({ error: 'Domain and company ID are required.' });
      if (isMainAppHost(domainHost)) return res.status(400).json({ error: 'The main app domain cannot be assigned to a tenant.' });
      const company = await Company.findById(companyId).lean();
      if (!company) return res.status(404).json({ error: 'Company not found.' });
      const duplicate = await TenantDomain.findOne({ host: domainHost }).lean();
      if (duplicate) return res.status(409).json({ error: 'Domain is already registered.' });
      const domain = await TenantDomain.create({
        host: domainHost,
        companyId,
        isPrimary: action === 'add',
        active: false,
        registeredInDb: true,
        ownershipVerified: false
      });
      if (action === 'add') {
        await TenantDomain.updateMany(
          { companyId, _id: { $ne: domain._id } },
          { $set: { isPrimary: false } }
        );
      }
      return res.status(201).json({ domain });
    }

    if (action === 'set-primary') {
      const domainHost = normalizeHost(req.body?.host);
      const domain = await TenantDomain.findOne({ host: domainHost, removedAt: null });
      if (!domain) return res.status(404).json({ error: 'Domain not found.' });
      await TenantDomain.updateMany({ companyId: domain.companyId }, { $set: { isPrimary: false } });
      domain.isPrimary = true;
      await domain.save();
      return res.status(200).json({ domain });
    }

    if (action === 'generate-verification') {
      const domainHost = normalizeHost(req.body?.host);
      const domain = await TenantDomain.findOne({ host: domainHost, removedAt: null });
      if (!domain) return res.status(404).json({ error: 'Domain not found.' });
      const token = `vap-domain=${createExchangeCode()}`;
      domain.verificationToken = token;
      domain.verificationExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      await domain.save();
      return res.status(200).json({
        host: domain.host,
        recordName: `_vap-verify.${domain.host}`,
        recordType: 'TXT',
        recordValue: token,
        expiresAt: domain.verificationExpiresAt
      });
    }

    if (action === 'verify') {
      const domainHost = normalizeHost(req.body?.host);
      const domain = await TenantDomain.findOne({ host: domainHost, removedAt: null });
      if (!domain?.verificationToken) return res.status(400).json({ error: 'Generate a verification token first.' });
      if (!domain.verificationExpiresAt || domain.verificationExpiresAt <= new Date()) {
        return res.status(400).json({ error: 'The verification token has expired.' });
      }
      const records = await dns.resolveTxt(`_vap-verify.${domain.host}`);
      const flattened = records.flat().map((value) => String(value).trim());
      if (!flattened.includes(domain.verificationToken)) {
        return res.status(409).json({ error: 'DNS TXT record was not found.' });
      }
      domain.ownershipVerified = true;
      domain.dnsConfigured = true;
      domain.verifiedAt = new Date();
      await domain.save();
      return res.status(200).json({ domain });
    }

    if (['mark-vercel-connected', 'mark-dns-configured', 'activate', 'deactivate', 'remove'].includes(action)) {
      const domainHost = normalizeHost(req.body?.host);
      const domain = await TenantDomain.findOne({ host: domainHost, removedAt: null });
      if (!domain) return res.status(404).json({ error: 'Domain not found.' });
      if (action === 'mark-vercel-connected') {
        domain.connectedToVercel = true;
        domain.connectedAt = new Date();
      }
      if (action === 'mark-dns-configured') domain.dnsConfigured = true;
      if (action === 'activate') {
        if (!domain.ownershipVerified) return res.status(409).json({ error: 'Domain ownership must be verified before activation.' });
        domain.active = true;
      }
      if (action === 'deactivate') domain.active = false;
      if (action === 'remove') {
        domain.active = false;
        domain.removedAt = new Date();
      }
      await domain.save();
      return res.status(200).json({ domain });
    }

    return res.status(404).json({ error: 'Not Found' });
  } catch (error) {
    console.error('Domain request failed:', error);
    return res.status(error?.code === 'ENODATA' ? 409 : 500).json({
      error: error?.code === 'ENODATA' ? 'DNS TXT record was not found.' : 'Domain request could not be completed.'
    });
  }
}
