import mongoose from 'mongoose';
import dbConnect from '../lib/mongodb.js';
import { ensurePlatformAndTenantCollections } from '../lib/tenantProvisioning.js';

if (!await dbConnect()) {
  throw new Error('MONGODB_URI or MONGO_URI is not configured.');
}

await ensurePlatformAndTenantCollections(mongoose.connection.db);
console.log('Tenant collection and index provisioning completed.');
