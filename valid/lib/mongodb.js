import 'dotenv/config';
import mongoose from 'mongoose';
import { ensurePlatformAndTenantCollections } from './tenantProvisioning.js';

const globalConnection = globalThis;

export class MongoConnectionError extends Error {
  constructor(cause) {
    super('MongoDB connection failed.', { cause });
    this.name = 'MongoConnectionError';
    this.statusCode = 503;
  }
}

export function isMongoUnavailableError(error) {
  return error instanceof MongoConnectionError
    || [
      'MongoServerSelectionError',
      'MongoNetworkError',
      'MongoNetworkTimeoutError'
    ].includes(error?.name);
}

function trackConnection(promise) {
  let trackedPromise;
  trackedPromise = promise.then(
    () => {
      if (globalConnection.mongoConnectionPromise === trackedPromise) {
        globalConnection.mongoConnectionPromise = null;
      }
    },
    (error) => {
      if (globalConnection.mongoConnectionPromise === trackedPromise) {
        globalConnection.mongoConnectionPromise = null;
      }
      const errorName = error instanceof Error ? error.name : 'UnknownError';
      const errorCode = typeof error?.code === 'string' || typeof error?.code === 'number'
        ? `, code ${error.code}`
        : '';
      console.error(`MongoDB connection failed (${errorName}${errorCode}).`);
      throw new MongoConnectionError(error);
    }
  );
  globalConnection.mongoConnectionPromise = trackedPromise;
  return trackedPromise;
}

export default async function dbConnect() {
  const uri = process.env.MONGODB_URI?.trim() || process.env.MONGO_URI?.trim();
  if (mongoose.connection.readyState === 1) {
    await ensureTenantSchemas();
    return true;
  }

  if (mongoose.connection.readyState === 2) {
    if (!globalConnection.mongoConnectionPromise) {
      trackConnection(mongoose.connection.asPromise());
    }
    await globalConnection.mongoConnectionPromise;
    await ensureTenantSchemas();
    return true;
  }

  if (!uri) return false;

  if (!globalConnection.mongoConnectionPromise) {
    trackConnection(mongoose.connect(uri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 10000
    }));
  }

  await globalConnection.mongoConnectionPromise;
  await ensureTenantSchemas();
  return true;
}

async function ensureTenantSchemas() {
  if (!globalConnection.tenantSchemaPromise) {
    globalConnection.tenantSchemaPromise = ensurePlatformAndTenantCollections(
      mongoose.connection.db
    ).catch((error) => {
      globalConnection.tenantSchemaPromise = null;
      throw error;
    });
  }
  await globalConnection.tenantSchemaPromise;
}
