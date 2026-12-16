import 'dotenv/config';
import dbConnect from '../lib/mongodb.js';
import { Company, TenantDomain } from '../lib/models.js';

if (!await dbConnect()) {
  console.error('MONGODB_URI is not configured.');
  process.exit(1);
}

let seeds = [];
try {
  seeds = JSON.parse(process.env.TENANT_DOMAIN_SEEDS || '[]');
} catch {
  console.error('TENANT_DOMAIN_SEEDS must be valid JSON.');
  process.exit(1);
}

if (!Array.isArray(seeds) || seeds.length === 0) {
  console.log('No tenant domain seeds configured.');
  process.exit(0);
}

for (const seed of seeds) {
  const host = String(seed.host || '').trim().toLowerCase().replace(/^\*\./, '').replace(/\.$/, '');
  const companyId = String(seed.companyId || '').trim();
  if (!/^[a-z0-9.-]+$/.test(host) || !companyId) {
    console.error('Skipping invalid tenant domain seed.');
    continue;
  }
  const company = await Company.findById(companyId).lean();
  if (!company) {
    console.error(`Skipping ${host}: company ${companyId} was not found.`);
    continue;
  }
  await TenantDomain.updateOne(
    { host },
    {
      $set: {
        companyId,
        isPrimary: Boolean(seed.primary),
        registeredInDb: true,
        connectedToVercel: Boolean(seed.connectedToVercel),
        dnsConfigured: Boolean(seed.dnsConfigured),
        ownershipVerified: Boolean(seed.ownershipVerified),
        active: Boolean(seed.active),
        removedAt: null
      }
    },
    { upsert: true }
  );
  if (seed.primary) {
    await TenantDomain.updateMany(
      { companyId, host: { $ne: host } },
      { $set: { isPrimary: false } }
    );
  }
  console.log(`Synced ${host} -> ${companyId}`);
}

process.exit(0);
