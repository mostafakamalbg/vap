import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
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
  authorizePortalAdmin,
  hashPassword,
  publicUser
} from '../lib/auth.js';
import { runWithCompanyId } from '../lib/companyContext.js';
import {
  runTenantTransactionWithProvisioningFallback,
  transactionOptions,
  withTransactionFallback
} from '../lib/transactions.js';
import { normalizePortalCompanyEdit } from '../lib/portalCompanyEdit.js';
import {
  normalizeCompanySlug,
  normalizePortalCompanyCreate
} from '../lib/portalCompanyCreate.js';
import { ADMIN_ROLE, ADMIN_ROLE_VALUES } from '../shared/roles.js';
import {
  createTenantDatabaseName,
  isTenantDatabaseUnavailableError,
  resolveCompanyTenantDatabase,
  resolveTenantDatabaseName
} from '../lib/tenantResolver.js';
import {
  classifyCompanyCreationError,
  safeMongoErrorDetails
} from '../lib/companyCreationErrors.js';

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

async function loadTenantMetrics(companyId, databaseName) {
  return runWithCompanyId(companyId, () => Promise.all([
    countForCompany(User, companyId),
    countForCompany(Invoice, companyId),
    countForCompany(Payment, companyId),
    countForCompany(Product, companyId),
    countForCompany(Dealer, companyId),
    countForCompany(BusinessRecord, companyId),
    CompanySettings.findOne({ _id: companyId }).lean(),
    User.find({
      ...companyFilter(companyId),
      role: { $in: ADMIN_ROLE_VALUES }
    })
      .setOptions({ skipTenantIsolation: true })
      .select('_id name email role companyRole status')
      .sort({ name: 1, email: 1 })
      .lean()
  ]), databaseName);
}

function emptyCompanyMetrics() {
  return {
    users: 0,
    invoices: 0,
    payments: 0,
    products: 0,
    dealers: 0,
    businessRecords: 0
  };
}

function safeCompanyDiagnostic(error, stage) {
  const mongo = safeMongoErrorDetails(error);
  return {
    stage,
    code: String(error?.code || mongo.code),
    name: error instanceof Error ? error.name : 'UnknownError',
    codeName: mongo.codeName,
    errorLabels: mongo.errorLabels,
    keyPattern: mongo.keyPattern
  };
}

function buildCompanyResult(company, tenantMetrics, domains) {
  const [
    users,
    invoices,
    payments,
    products,
    dealers,
    businessRecords,
    settings,
    admins
  ] = tenantMetrics;
  return {
    ...company,
    metrics: { users, invoices, payments, products, dealers, businessRecords },
    domains,
    admins,
    brandingSummary: {
      customFields: settings?.customFields?.length || 0,
      paymentMethods: settings?.paymentMethods?.length || 0,
      invoiceHeaderFields: settings?.invoiceHeaderFields?.length || 0
    }
  };
}

export async function listCompanies({
  loadSavedCompanies = () => Company.find({}).sort({ createdAt: 1, _id: 1 }).lean(),
  resolveTenantDatabase = resolveCompanyTenantDatabase,
  loadMetrics = loadTenantMetrics,
  loadDomains = (companyId) => TenantDomain.find({ companyId, removedAt: null })
    .sort({ isPrimary: -1, host: 1 })
    .lean()
} = {}) {
  const savedCompanies = await loadSavedCompanies();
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
    let stage = 'tenantResolution';
    let databaseName = '';
    try {
      databaseName = await resolveTenantDatabase(companyId, company);
      stage = 'tenantDataLoad';
      const [tenantMetrics, domains] = await Promise.all([
        loadMetrics(companyId, databaseName),
        loadDomains(companyId)
      ]);
      return buildCompanyResult(company, tenantMetrics, domains);
    } catch (error) {
      if (databaseName !== 'valid'
        && /^c_[a-f0-9]{32}$/i.test(companyId)
        && isTenantDatabaseUnavailableError(error)) {
        try {
          const [tenantMetrics, domains] = await Promise.all([
            loadMetrics(companyId, 'valid'),
            loadDomains(companyId)
          ]);
          return buildCompanyResult(company, tenantMetrics, domains);
        } catch (fallbackError) {
          error = fallbackError;
          stage = 'tenantDataLoad';
        }
      }
      const diagnostic = safeCompanyDiagnostic(error, stage);
      console.error('Portal company item failed:', {
        companyId,
        ...diagnostic,
        statusCode: error?.statusCode || 500
      });
      return {
        ...company,
        metrics: emptyCompanyMetrics(),
        domains: [],
        admins: [],
        brandingSummary: {
          customFields: 0,
          paymentMethods: 0,
          invoiceHeaderFields: 0
        },
        diagnostics: { companyLoad: diagnostic }
      };
    }
  }));
}

export default async function handler(req, res) {
  if (!['GET', 'POST', 'PATCH'].includes(req.method)) {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  if (!await dbConnect()) return res.status(503).json({ error: 'MongoDB is not configured.' });

  const user = authorizePortalAdmin(req, res);
  if (!user) return;

  let createStage = 'requestValidation';
  try {
    const action = String(req.query?.action || req.body?.action || 'list');
    if (action === 'list' && req.method === 'GET') {
      return res.status(200).json({ companies: await listCompanies() });
    }

    if (action === 'create' && req.method === 'POST') {
      const normalized = normalizePortalCompanyCreate(req.body);
      if (normalized.field) {
        return res.status(400).json({
          error: normalized.error,
          field: normalized.field,
          reason: normalized.reason
        });
      }
      const {
        companyName,
        secondaryName,
        tagline,
        address,
        hotline,
        logoUrl,
        ownerName,
        ownerEmail,
        password,
        requestedSlug,
        primaryHost
      } = normalized;

      const companyId = `c_${randomUUID().replace(/-/g, '')}`;
      const slug = requestedSlug || normalizeCompanySlug(companyName) || companyId.slice(-12);
      const databaseName = createTenantDatabaseName(companyName, companyId);
      createStage = 'databaseNameLookup';
      const existingDatabase = await Company.findOne({ databaseName })
        .select('_id')
        .lean();
      if (existingDatabase) {
        return res.status(409).json({
          error: 'এই ডাটাবেস নামটি ইতোমধ্যে একটি কোম্পানির জন্য ব্যবহৃত হয়েছে।',
          field: 'databaseName',
          reason: 'duplicateDatabaseName'
        });
      }
      createStage = 'slugLookup';
      const existingSlug = await Company.findOne({ slug }).select('_id').lean();
      if (existingSlug) {
        return res.status(409).json({
          error: 'এই কোম্পানি স্লাগটি ইতোমধ্যে ব্যবহৃত হয়েছে।',
          field: 'slug',
          reason: 'duplicateSlug'
        });
      }
      createStage = 'ownerUserLookup';
      const existingUser = await mongoose.models.User.findOne({ email: ownerEmail })
        .setOptions({ skipTenantIsolation: true })
        .select('_id')
        .lean();
      if (existingUser) return res.status(409).json({ error: 'এই ইমেইল ঠিকানায় ইতোমধ্যে একটি অ্যাকাউন্ট আছে।' });
      if (primaryHost) {
        createStage = 'domainLookup';
        const duplicateDomain = await TenantDomain.findOne({ host: primaryHost }).select('_id').lean();
        if (duplicateDomain) {
          return res.status(409).json({
            error: 'এই ডোমেইনটি ইতোমধ্যে নিবন্ধিত।',
            field: 'primaryDomain',
            reason: 'duplicateDomain'
          });
        }
      }

      createStage = 'passwordHash';
      const passwordHash = await hashPassword(password);
      let createdUser;
      let createdCompany;
      let dbProvisioning = 'ready';
      let provisioningWarning = '';
      createStage = 'tenantTransaction';
      const provisioningResult = await runTenantTransactionWithProvisioningFallback(
        () => runWithCompanyId(companyId, () => withTransactionFallback(async (session) => {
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
            databaseName,
            slug,
            name: companyName,
            secondaryName,
            tagline,
            logoUrl,
            address,
            hotline,
            status: 'active',
            dbProvisioning: 'ready',
            ownerUserId: createdUser._id
          });
          await createdUser.save(transactionOptions(session));
          await createdCompany.save(transactionOptions(session));
        }), databaseName),
        async () => {
          if (!createdUser) {
            createdUser = new User({
              name: ownerName,
              email: ownerEmail,
              passwordHash,
              role: ADMIN_ROLE,
              companyRole: 'SuperAdmin',
              status: 'active',
              companyId
            });
          }
          createdCompany = await Company.findOneAndUpdate(
            { _id: companyId },
            {
              $set: {
                databaseName,
                slug,
                name: companyName,
                secondaryName,
                tagline,
                logoUrl,
                address,
                hotline,
                status: 'active',
                dbProvisioning: 'pendingProvisioning'
              },
              $setOnInsert: {
                ownerUserId: createdUser._id
              }
            },
            {
              upsert: true,
              new: true,
              runValidators: true,
              setDefaultsOnInsert: true
            }
          );
        }
      );
      if (provisioningResult.deferred) {
        dbProvisioning = 'deferred';
        provisioningWarning = 'Tenant database provisioning is deferred; it will initialize on first runtime access.';
      }

      let domain = null;
      if (primaryHost) {
        createStage = 'domainCreate';
        domain = await TenantDomain.findOneAndUpdate(
          { host: primaryHost },
          {
            $set: {
              companyId,
              isPrimary: true,
              registeredInDb: true,
              connectedToVercel: false,
              dnsConfigured: false,
              ownershipVerified: false,
              active: false,
              removedAt: null
            },
            $setOnInsert: { host: primaryHost }
          },
          {
            upsert: true,
            new: true,
            runValidators: true,
            setDefaultsOnInsert: true
          }
        );
      }

      createStage = 'responseBuild';
      return res.status(201).json({
        message: 'নতুন কোম্পানি ও প্রাথমিক কোম্পানি সুপার অ্যাডমিন তৈরি হয়েছে।',
        dbProvisioning,
        provisioningWarning: provisioningWarning || undefined,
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
        { returnDocument: 'after', runValidators: true }
      ).lean();
      if (!company) return res.status(404).json({ error: 'Company not found.' });
      return res.status(200).json({ company: { ...company, status: company.status || 'active' } });
    }

    if (action === 'edit' && req.method === 'PATCH') {
      const edit = normalizePortalCompanyEdit(req.body);
      if (!edit) {
        return res.status(400).json({
          error: 'কোম্পানি, ডোমেইন ও অ্যাডমিন অ্যাকাউন্টের সঠিক তথ্য দিন। নতুন পাসওয়ার্ড কমপক্ষে ১০ অক্ষরের হতে হবে।'
        });
      }
      const {
        companyId,
        companyName,
        address,
        hotline,
        adminUserId,
        adminEmail,
        newPassword,
        domainId,
        domainHost
      } = edit;
      const setPrimary = req.body?.setPrimary === true;

      const company = await Company.findById(companyId)
        .setOptions({ skipTenantIsolation: true });
      if (!company && companyId !== LEGACY_COMPANY_ID) {
        return res.status(404).json({ error: 'কোম্পানি পাওয়া যায়নি।' });
      }
      const databaseName = company?.databaseName
        ? resolveTenantDatabaseName(companyId, company.databaseName)
        : await resolveCompanyTenantDatabase(companyId);

      const adminUser = adminUserId
        ? await runWithCompanyId(companyId, () => (
          User.findOne({
            _id: adminUserId,
            role: { $in: ADMIN_ROLE_VALUES },
            ...companyFilter(companyId)
          })
            .setOptions({ skipTenantIsolation: true })
            .select('_id name email role companyRole status')
        ), databaseName)
        : null;
      if (adminUserId && !adminUser) {
        return res.status(404).json({ error: 'নির্বাচিত কোম্পানি অ্যাডমিন পাওয়া যায়নি।' });
      }

      if (adminUser && adminEmail !== adminUser.email.toLowerCase()) {
        const duplicateEmail = await runWithCompanyId(companyId, () => (
          User.findOne({
            email: adminEmail,
            _id: { $ne: adminUser._id }
          })
            .setOptions({ skipTenantIsolation: true })
            .select('_id')
            .lean()
        ), databaseName);
        if (duplicateEmail) {
          return res.status(409).json({ error: 'এই ইমেইল ঠিকানাটি অন্য একটি অ্যাকাউন্টে ব্যবহৃত হচ্ছে।' });
        }
      }

      if (!company && !adminUser) {
        return res.status(409).json({ error: 'কোম্পানির তথ্য সংরক্ষণের জন্য একটি কোম্পানি অ্যাডমিন অ্যাকাউন্ট প্রয়োজন।' });
      }

      let selectedDomain = null;
      if (domainId && domainId !== 'new-primary') {
        selectedDomain = await TenantDomain.findOne({
          _id: domainId,
          companyId,
          removedAt: null
        }).lean();
        if (!selectedDomain) {
          return res.status(404).json({ error: 'নির্বাচিত কোম্পানি ডোমেইন পাওয়া যায়নি।' });
        }
      }
      if (domainId) {
        const duplicateDomain = await TenantDomain.findOne({ host: domainHost }).lean();
        if (duplicateDomain
          && (!selectedDomain || String(duplicateDomain._id) !== String(selectedDomain._id))) {
          return res.status(409).json({ error: 'এই ডোমেইনটি ইতোমধ্যে নিবন্ধিত।' });
        }
      }
      if (domainId === 'new-secondary') {
        const primaryDomain = await TenantDomain.findOne({
          companyId,
          removedAt: null,
          isPrimary: true
        }).select('_id').lean();
        if (!primaryDomain) {
          return res.status(400).json({ error: 'সেকেন্ডারি ডোমেইন যোগ করার আগে একটি Primary domain নির্ধারণ করুন।' });
        }
      }

      const nextCompany = company || new Company({
        _id: companyId,
        status: 'active',
        ownerUserId: adminUser?._id
      });
      nextCompany.name = companyName;
      nextCompany.address = address;
      nextCompany.hotline = hotline;

      await runWithCompanyId(companyId, () => withTransactionFallback(async (session) => {
        if (adminUser) {
          adminUser.email = adminEmail;
          if (newPassword) adminUser.passwordHash = await hashPassword(newPassword);
          await adminUser.save(transactionOptions(session));
          if (!company) nextCompany.ownerUserId = adminUser._id;
        }

        await nextCompany.save(transactionOptions(session));

        if (domainId === 'new-primary' || domainId === 'new-secondary') {
          if (domainId === 'new-primary') {
            await TenantDomain.updateMany(
              { companyId, removedAt: null, isPrimary: true },
              { $set: { isPrimary: false } },
              transactionOptions(session)
            );
          }
          await TenantDomain.create([{
            host: domainHost,
            companyId,
            isPrimary: domainId === 'new-primary',
            registeredInDb: true,
            connectedToVercel: false,
            dnsConfigured: false,
            ownershipVerified: false,
            active: false
          }], transactionOptions(session));
        } else if (selectedDomain) {
          if (domainHost !== selectedDomain.host) {
            await TenantDomain.updateOne(
              { _id: selectedDomain._id, companyId, removedAt: null },
              { $set: { active: false, isPrimary: false, removedAt: new Date() } },
              transactionOptions(session)
            );
            await TenantDomain.create([{
              host: domainHost,
              companyId,
              isPrimary: setPrimary || selectedDomain.isPrimary,
              registeredInDb: true,
              connectedToVercel: false,
              dnsConfigured: false,
              ownershipVerified: false,
              active: false
            }], transactionOptions(session));
          }
          if (setPrimary || selectedDomain.isPrimary) {
            await TenantDomain.updateMany(
              { companyId, removedAt: null, isPrimary: true },
              { $set: { isPrimary: false } },
              transactionOptions(session)
            );
            await TenantDomain.updateOne(
              { host: domainHost, companyId, removedAt: null },
              { $set: { isPrimary: true } },
              transactionOptions(session)
            );
          }
        }
      }), databaseName);

      return res.status(200).json({
        message: 'কোম্পানি, ডোমেইন ও অ্যাডমিন তথ্য আপডেট হয়েছে।',
        companyId,
        adminEmail: adminUser ? adminEmail : undefined
      });
    }

    return res.status(404).json({ error: 'Not Found' });
  } catch (error) {
    if (String(req.query?.action || req.body?.action || 'list') === 'create') {
      const response = classifyCompanyCreationError(error);
      const diagnostic = safeCompanyDiagnostic(error, createStage);
      console.error('Portal company creation failed:', {
        ...diagnostic,
        statusCode: error?.statusCode || 500
      });
      return res.status(response.statusCode).json({
        error: response.error,
        code: response.code,
        stage: createStage,
        diagnostic
      });
    }
    console.error('Portal company management failed:', {
      name: error instanceof Error ? error.name : 'UnknownError',
      code: error?.code || '',
      statusCode: error?.statusCode || 500,
      step: 'portalCompanyAction',
      action: String(req.query?.action || req.body?.action || 'list'),
      method: req.method
    });
    return res.status(500).json({ error: 'কোম্পানি ব্যবস্থাপনার অনুরোধ সম্পন্ন করা যায়নি।' });
  }
}
