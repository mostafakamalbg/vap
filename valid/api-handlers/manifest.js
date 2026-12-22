import dbConnect from '../lib/mongodb.js';
import { Company } from '../lib/models.js';
import { buildCompanyManifest } from '../shared/pwaManifest.js';
import { VALID_COMPANY_ID } from '../lib/companyContext.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const companyId = typeof req.query?.company === 'string'
    ? req.query.company.trim()
    : VALID_COMPANY_ID;
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(companyId)) {
    return res.status(400).json({ error: 'Company ID is invalid.' });
  }
  if (!await dbConnect()) {
    return res.status(503).json({ error: 'Company branding is temporarily unavailable.' });
  }

  const company = await Company.findById(companyId)
    .select('_id name shortName secondaryName tagline logoUrl themeColor iconVersion updatedAt status')
    .lean();
  if (!company && companyId !== VALID_COMPANY_ID) {
    return res.status(404).json({ error: 'Company branding was not found.' });
  }

  const isValidAgroCompany = companyId === VALID_COMPANY_ID;
  const validAgroName = 'ভ্যালিড এগ্রো প্রোডাক্ট লিমিটেড';
  const companyName = isValidAgroCompany ? validAgroName : company?.name || validAgroName;
  const manifest = buildCompanyManifest({
    companyId,
    name: companyName,
    shortName: isValidAgroCompany ? 'ভ্যালিড এগ্রো' : company?.shortName || '',
    description: company?.tagline || companyName,
    logoUrl: company?.logoUrl || '',
    themeColor: company?.themeColor || '',
    iconVersion: company?.iconVersion
      || company?.updatedAt?.toISOString?.()
      || company?.logoUrl
      || ''
  });
  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('CDN-Cache-Control', 'no-store');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
  return res.status(200).send(JSON.stringify(manifest));
}
