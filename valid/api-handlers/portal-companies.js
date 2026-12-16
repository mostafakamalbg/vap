import { randomUUID } from 'node:crypto';
import dbConnect from '../lib/mongodb.js';
import {
  BusinessRecord,
  Company,
  CompanySettings,
  Dealer,
  Invoice,
  Payment,
  Product,
  TenantDomain,
  User
} from '../lib/models.js';
import {
  authorize,
  hasSuperAdminAccess,
  hashPassword,
  publicUser
} from '../lib/auth.js';
import { isMainAppHost, normalizeHost } from '../lib/domains.js';
import { runWithCompanyId } from '../lib/companyContext.js';
import { transactionOptions, withTransactionFallback } from '../lib/transactions.js';
import { ADMIN_ROLE } from '../shared/roles.js';

const LEGACY_COMPANY_ID = 'valid-agro';

function companyFilter(companyId) {
  return companyId === LEGACY_COMPANY_ID
    ? {
      $or: [
        { companyId: LEGACY_COMPANY_ID },
        { companyId: { $exists: false } },
        { companyId: null },
        { companyId: '' }
      ]
    }
    : { companyId };
}

async function countForCompany(Model, companyId) {
  return Model.countDocuments(companyFilter(companyId))
    .setOptions({ skipTenantIsolation: true });
}

async function listCompanies() {
  const savedCompanies = await Company.find({}).sort({ createdAt: 1, _id: 1 }).lean();
  const companies = savedCompanies.map((company) => ({
    ...company,
    status: company.status || 'active',
    isLegacy: false
  }));
  if (!companies.some((company) => company._id === LEGACY_COMPANY_ID)) {
    companies.unshift({
      _id: LEGACY_COMPANY_ID,
      name: 'Valid Agro',
      secondaryName: '',
      tagline: '',
      logoUrl: '',
      status: 'active',
      isLegacy: true
    });
  }

  return Promise.all(companies.map(async (company) => {
    const companyId = String(company._id);
    const [
      users,
      invoices,
      payments,
      products,
      dealers,
      businessRecords,
      domains,
      settings
    ] = await Promise.all([
      countForCompany(User, companyId),
      countForCompany(Invoice, companyId),
      countForCompany(Payment, companyId),
      countForCompany(Product, companyId),
      countForCompany(Dealer, companyId),
      countForCompany(BusinessRecord, companyId),
      TenantDomain.find({ companyId, removedAt: null }).sort({ isPrimary: -1, host: 1 }).lean(),
      CompanySettings.findOne({ _id: companyId }).lean()
    ]);
    return {
      ...company,
      metrics: { users, invoices, payments, products, dealers, businessRecords },
      domains,
      brandingSummary: {
        customFields: settings?.customFields?.length || 0,
        paymentMethods: settings?.paymentMethods?.length || 0,
        invoiceHeaderFields: settings?.invoiceHeaderFields?.length || 0
      }
    };
  }));
}

function slugify(value) {
  return String(value || '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

export default async function handler(req, res) {
  if (!['GET', 'POST', 'PATCH'].includes(req.method)) {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  if (!await dbConnect()) return res.status(503).json({ error: 'MongoDB is not configured.' });

  const user = await authorize(req, res);
  if (!user) return;
  if (!await hasSuperAdminAccess(user)) {
    return res.status(403).json({ error: 'শুধুমাত্র অনুমোদিত প্ল্যাটফর্ম সুপার অ্যাডমিন এই পৃষ্ঠা ব্যবহার করতে পারবেন।' });
  }

  try {
    const action = String(req.query?.action || req.body?.action || 'list');
    if (action === 'list' && req.method === 'GET') {
      return res.status(200).json({ companies: await listCompanies() });
    }

    if (action === 'create' && req.method === 'POST') {
      const companyName = String(req.body?.companyName || '').trim();
      const secondaryName = String(req.body?.secondaryName || '').trim();
      const tagline = String(req.body?.tagline || '').trim();
      const address = String(req.body?.address || '').trim();
      const hotline = String(req.body?.hotline || '').trim();
      const logoUrl = String(req.body?.logoUrl || '').trim();
      const ownerName = String(req.body?.ownerName || '').trim();
      const ownerEmail = String(req.body?.ownerEmail || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      const requestedSlug = String(req.body?.slug || '').trim().toLowerCase();
      const primaryHost = normalizeHost(req.body?.primaryDomain);

      if (companyName.length < 2 || companyName.length > 160
        || secondaryName.length > 160 || tagline.length > 240
        || address.length > 500 || hotline.length > 64
        || ownerName.length < 2 || ownerName.length > 120
        || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)
        || password.length < 10 || password.length > 128
        || (requestedSlug && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(requestedSlug))
        || logoUrl.length > 2048
        || (logoUrl && !/^https:\/\//i.test(logoUrl))
        || (req.body?.primaryDomain && !primaryHost)
        || (primaryHost && isMainAppHost(primaryHost))) {
        return res.status(400).json({ error: 'কোম্পানি, স্লাগ, ডোমেইন ও প্রাথমিক অ্যাডমিনের সঠিক তথ্য দিন। পাসওয়ার্ড কমপক্ষে ১০ অক্ষরের হতে হবে।' });
      }

      const companyId = `c_${randomUUID().replace(/-/g, '')}`;
      const slug = requestedSlug || slugify(companyName) || companyId.slice(-12);
      const existingSlug = await Company.findOne({ slug }).select('_id').lean();
      if (existingSlug) return res.status(409).json({ error: 'এই কোম্পানি স্লাগটি ইতোমধ্যে ব্যবহৃত হয়েছে।' });
      const existingUser = await User.findOne({ email: ownerEmail })
        .setOptions({ skipTenantIsolation: true })
        .select('_id')
        .lean();
      if (existingUser) return res.status(409).json({ error: 'এই ইমেইল ঠিকানায় ইতোমধ্যে একটি অ্যাকাউন্ট আছে।' });
      if (primaryHost) {
        const duplicateDomain = await TenantDomain.findOne({ host: primaryHost }).select('_id').lean();
        if (duplicateDomain) return res.status(409).json({ error: 'এই ডোমেইনটি ইতোমধ্যে নিবন্ধিত।' });
      }

      const passwordHash = await hashPassword(password);
      let createdUser;
      let createdCompany;
      await runWithCompanyId(companyId, () => withTransactionFallback(async (session) => {
        createdUser = new User({
          name: ownerName,
          email: ownerEmail,
          passwordHash,
          role: ADMIN_ROLE,
          companyRole: 'SuperAdmin',
          status: 'active',
          companyId
        });
        createdCompany = new Company({
          _id: companyId,
          slug,
          name: companyName,
          secondaryName,
          tagline,
          logoUrl,
          address,
          hotline,
          status: 'active',
          ownerUserId: createdUser._id
        });
        await createdUser.save(transactionOptions(session));
        await createdCompany.save(transactionOptions(session));
      }));

      let domain = null;
      if (primaryHost) {
        domain = await TenantDomain.create({
          host: primaryHost,
          companyId,
          isPrimary: true,
          registeredInDb: true,
          connectedToVercel: false,
          dnsConfigured: false,
          ownershipVerified: false,
          active: false
        });
      }

      return res.status(201).json({
        message: 'নতুন কোম্পানি ও প্রাথমিক কোম্পানি সুপার অ্যাডমিন তৈরি হয়েছে।',
        company: {
          ...createdCompany.toObject(),
          isLegacy: false,
          domains: domain ? [domain.toObject()] : []
        },
        initialAdmin: await publicUser(createdUser)
      });
    }

    if (action === 'status' && req.method === 'PATCH') {
      const companyId = String(req.body?.companyId || '').trim();
      const status = String(req.body?.status || '').toLowerCase();
      if (!companyId || !['active', 'inactive'].includes(status)) {
        return res.status(400).json({ error: 'Company ID and valid status are required.' });
      }
      if (companyId === LEGACY_COMPANY_ID) {
        return res.status(400).json({ error: 'The legacy default company cannot be suspended from this portal.' });
      }
      const company = await Company.findByIdAndUpdate(
        companyId,
        { $set: { status } },
        { new: true, runValidators: true }
      ).lean();
      if (!company) return res.status(404).json({ error: 'Company not found.' });
      return res.status(200).json({ company: { ...company, status: company.status || 'active' } });
    }

    return res.status(404).json({ error: 'Not Found' });
  } catch (error) {
    if (error?.code === 11000) return res.status(409).json({ error: 'স্লাগ, ইমেইল অথবা ডোমেইনটি ইতোমধ্যে ব্যবহৃত।' });
    console.error('Portal company management failed:', error);
    return res.status(500).json({ error: 'কোম্পানি ব্যবস্থাপনার অনুরোধ সম্পন্ন করা যায়নি।' });
  }
}
