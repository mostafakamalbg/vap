import { randomUUID } from 'node:crypto';
import dbConnect from '../../lib/mongodb.js';
import { Company, User } from '../../lib/models.js';
import {
  hashPassword,
  publicUser,
  setSessionCookie
} from '../../lib/auth.js';
import { runWithCompanyId } from '../../lib/companyContext.js';
import { transactionOptions, withTransactionFallback } from '../../lib/transactions.js';
import { ADMIN_ROLE } from '../../shared/roles.js';
import { createTenantDatabaseName } from '../../lib/tenantResolver.js';
import { classifyCompanyCreationError } from '../../lib/companyCreationErrors.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  try {
    if (!await dbConnect()) return res.status(503).json({ error: 'MongoDB is not configured.' });
    const companyName = String(req.body?.companyName || '').trim();
    const companyAddress = String(req.body?.companyAddress || '').trim();
    const companyHotline = String(req.body?.companyHotline || '').trim();
    const ownerName = String(req.body?.ownerName || '').trim();
    const ownerEmail = String(req.body?.ownerEmail || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (companyName.length < 2 || companyName.length > 160
      || ownerName.length < 2 || ownerName.length > 120
      || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)
      || companyAddress.length > 240
      || companyHotline.length > 32
      || password.length < 10 || password.length > 128) {
      return res.status(400).json({ error: 'কোম্পানির তথ্য ও সঠিক মালিকের অ্যাকাউন্টের তথ্য দিন। পাসওয়ার্ড কমপক্ষে ১০ অক্ষরের হতে হবে।' });
    }

    const companyId = `c_${randomUUID().replace(/-/g, '')}`;
    const databaseName = createTenantDatabaseName(companyName, companyId);
    const existingUser = await runWithCompanyId(companyId, () => (
      User.findOne({ email: ownerEmail })
        .setOptions({ skipTenantIsolation: true })
        .select('_id')
        .lean()
    ), databaseName);
    if (existingUser) {
      return res.status(409).json({ error: 'এই ইমেইল ঠিকানায় ইতোমধ্যে একটি অ্যাকাউন্ট আছে।' });
    }

    const ownerPasswordHash = await hashPassword(password);
    const { user, company } = await runWithCompanyId(companyId, async () => {
      let createdUser;
      let createdCompany;
      await withTransactionFallback(async (session) => {
        createdUser = new User({
          name: ownerName,
          email: ownerEmail,
          passwordHash: ownerPasswordHash,
          role: ADMIN_ROLE,
          status: 'active',
          companyId
        });
        createdCompany = new Company({
          _id: companyId,
          databaseName,
          name: companyName,
          address: companyAddress,
          hotline: companyHotline,
          ownerUserId: createdUser._id
        });
        await createdUser.save(transactionOptions(session));
        await createdCompany.save(transactionOptions(session));
      });
      return { user: createdUser, company: createdCompany };
    }, databaseName);

    setSessionCookie(res, user._id, companyId);
    return res.status(201).json({
      message: 'কোম্পানি অ্যাকাউন্ট তৈরি হয়েছে।',
      user: await publicUser(user),
      company: {
        id: company._id,
        name: company.name,
        address: company.address,
        hotline: company.hotline
      }
    });
  } catch (error) {
    const response = classifyCompanyCreationError(error);
    console.error('Company creation failed:', {
      name: error instanceof Error ? error.name : 'UnknownError',
      code: error?.code || '',
      statusCode: error?.statusCode || 500,
      responseCode: response.code
    });
    return res.status(response.statusCode).json({
      error: response.error,
      code: response.code
    });
  }
}
