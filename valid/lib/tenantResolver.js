import 'dotenv/config';
import mongoose from 'mongoose';
import {
  getCompanyId,
  getTenantDatabaseName,
  VALID_COMPANY_ID
} from './companyContext.js';

export const VALID_AGRO_DATABASE_NAME = 'valid';
export const MOHANANDA_AGRO_DATABASE_NAME = 'Mohananda Agro';

export class TenantResolutionError extends Error {
  constructor(message, code = '') {
    super(message);
    this.name = 'TenantResolutionError';
    this.statusCode = 422;
    this.code = code;
  }
}

export function isTenantDatabaseUnavailableError(error) {
  const codeName = String(error?.codeName || '').toLowerCase();
  return error?.code === 13
    || error?.code === 26
    || String(error?.code) === '8000'
    || error?.code === 'NO_DATABASE_MAPPING'
    || codeName === 'unauthorized'
    || codeName === 'namespacenotfound';
}

function validateDatabaseName(databaseName) {
  const name = String(databaseName || '').trim();
  if (!name || name.length > 63 || /[\/\\."$*<>:|?]/.test(name)) {
    throw new TenantResolutionError(
      'A valid explicit MongoDB database name is required.',
      'INVALID_DATABASE_NAME'
    );
  }
  return name;
}

function parseTenantDatabaseMap() {
  const raw = process.env.TENANT_DATABASES?.trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('TENANT_DATABASES must be a JSON object.');
    }
    return parsed;
  } catch (error) {
    throw new TenantResolutionError(
      `TENANT_DATABASES is invalid: ${error instanceof Error ? error.message : 'Unknown error'}`,
      'INVALID_TENANT_CONFIG'
    );
  }
}

export function resolveTenantDatabaseName(companyId, explicitDatabaseName = '') {
  if (explicitDatabaseName) {
    return validateDatabaseName(explicitDatabaseName);
  }

  const normalizedCompanyId = String(companyId || VALID_COMPANY_ID).trim();
  const configuredMap = parseTenantDatabaseMap();
  if (Object.hasOwn(configuredMap, normalizedCompanyId)) {
    return validateDatabaseName(configuredMap[normalizedCompanyId]);
  }

  if (normalizedCompanyId === VALID_COMPANY_ID) {
    return validateDatabaseName(
      process.env.VALID_AGRO_DATABASE_NAME?.trim() || VALID_AGRO_DATABASE_NAME
    );
  }
  if (normalizedCompanyId === 'mohananda-agro') {
    return validateDatabaseName(
      process.env.MOHANANDA_AGRO_DATABASE_NAME?.trim() || MOHANANDA_AGRO_DATABASE_NAME
    );
  }

  throw new TenantResolutionError(
    `No dedicated database is configured for company "${normalizedCompanyId}".`,
    'NO_DATABASE_MAPPING'
  );
}

export function createTenantDatabaseName(companyName, companyId) {
  const slug = String(companyName || '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 52);
  const suffix = slug || String(companyId || '').replace(/[^a-z0-9]+/gi, '-').slice(0, 52);
  return validateDatabaseName(`SARA ERP - ${suffix || 'company'}`);
}

function resolveKnownCompanyDatabaseName(companyId, company) {
  const normalizedCompanyId = String(companyId || '').trim();
  const rawName = String(company?.name || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  const normalizedName = String(company?.name || '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

  if (normalizedCompanyId === VALID_COMPANY_ID
    || normalizedName === 'valid agro'
    || normalizedName === 'valid agro product limited') {
    return VALID_AGRO_DATABASE_NAME;
  }
  if (normalizedCompanyId === 'mohananda-agro'
    || normalizedName === 'mohananda agro'
    || normalizedName === 'mohananda industries'
    || normalizedName === 'mahananda agro'
    || normalizedName === 'mohananda agro industries'
    || normalizedName === 'mahananda agro industries'
    || rawName === 'মহানন্দা এগ্রো ইন্ডাস্ট্রিজ'
    || rawName === 'মহানন্দা এগ্রো') {
    return MOHANANDA_AGRO_DATABASE_NAME;
  }
  return '';
}

export async function resolveCompanyTenantDatabase(companyId, companyRecord = null) {
  try {
    return resolveTenantDatabaseName(companyId);
  } catch (error) {
    if (!(error instanceof TenantResolutionError)
      || error.code !== 'NO_DATABASE_MAPPING') {
      throw error;
    }
  }

  const Company = mongoose.models.Company;
  if (!Company) {
    throw new TenantResolutionError('The platform company registry is unavailable.');
  }
  const company = companyRecord || await Company.findById(companyId)
    .select('databaseName name')
    .lean();
  if (company?.databaseName) {
    return resolveTenantDatabaseName(companyId, company.databaseName);
  }
  const knownDatabaseName = resolveKnownCompanyDatabaseName(companyId, company);
  if (knownDatabaseName) {
    return resolveTenantDatabaseName(companyId, knownDatabaseName);
  }
  if (!company) {
    throw new TenantResolutionError(
      `Company "${companyId}" does not have a dedicated database mapping.`,
      'NO_DATABASE_MAPPING'
    );
  }
  throw new TenantResolutionError(
    `Company "${companyId}" does not have a dedicated database mapping.`,
    'NO_DATABASE_MAPPING'
  );
}

export function getTenantDatabase(explicitDatabaseName = '') {
  const databaseName = explicitDatabaseName
    ? validateDatabaseName(explicitDatabaseName)
    : resolveTenantDatabaseName(getCompanyId(), getTenantDatabaseName());
  return mongoose.connection.useDb(databaseName, { useCache: true });
}

const tenantModelCache = new WeakMap();

export function getTenantModel(Model) {
  let databaseName;
  try {
    databaseName = getTenantDatabaseName()
      ? resolveTenantDatabaseName(getCompanyId(), getTenantDatabaseName())
      : resolveTenantDatabaseName(getCompanyId());
  } catch (error) {
    const companyId = getCompanyId();
    if (!(error instanceof TenantResolutionError)
      || error.code !== 'NO_DATABASE_MAPPING'
      || !/^c_[a-f0-9]{32}$/i.test(companyId)) {
      throw error;
    }
    databaseName = createTenantDatabaseName('', companyId);
  }
  let modelsByDatabase = tenantModelCache.get(Model);
  if (!modelsByDatabase) {
    modelsByDatabase = new Map();
    tenantModelCache.set(Model, modelsByDatabase);
  }
  if (!modelsByDatabase.has(databaseName)) {
    const tenantConnection = mongoose.connection.useDb(databaseName, { useCache: true });
    modelsByDatabase.set(
      databaseName,
      tenantConnection.model(Model.modelName, Model.schema)
    );
  }
  return modelsByDatabase.get(databaseName);
}

export function createTenantModelProxy(Model) {
  const overrides = new Map();
  return new Proxy(Model, {
    get(target, property) {
      if (overrides.has(property)) return overrides.get(property);
      const tenantModel = getTenantModel(target);
      const value = Reflect.get(tenantModel, property, tenantModel);
      return typeof value === 'function' ? value.bind(tenantModel) : value;
    },
    construct(target, argumentsList) {
      return Reflect.construct(getTenantModel(target), argumentsList);
    },
    set(target, property, value) {
      overrides.set(property, value);
      return Reflect.set(target, property, value);
    },
    deleteProperty(target, property) {
      overrides.delete(property);
      return Reflect.deleteProperty(target, property);
    }
  });
}
