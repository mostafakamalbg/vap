import { AsyncLocalStorage } from 'node:async_hooks';

export const VALID_COMPANY_ID = 'valid-agro';

const companyContext = new AsyncLocalStorage();

export class DestructiveOperationError extends Error {
  constructor(operation) {
    super(`Destructive MongoDB operation "${operation}" is disabled by Zero Destructive Operations.`);
    this.name = 'DestructiveOperationError';
    this.statusCode = 403;
  }
}

export function getCompanyId() {
  const store = companyContext.getStore();
  return store?.companyId || store || VALID_COMPANY_ID;
}

export function getTenantDatabaseName() {
  return companyContext.getStore()?.databaseName || '';
}

export function runWithCompanyId(companyId, callback, databaseName = '') {
  return companyContext.run({
    companyId: String(companyId || VALID_COMPANY_ID),
    databaseName: String(databaseName || '').trim()
  }, callback);
}

export function getCompanyQueryFilter(companyId = getCompanyId()) {
  return companyId === VALID_COMPANY_ID
    ? {
      $or: [
        { companyId: VALID_COMPANY_ID },
        { companyId: { $exists: false } },
        { companyId: null },
        { companyId: '' }
      ]
    }
    : { companyId };
}

function scopeFilter(filter, companyId) {
  const companyFilter = getCompanyQueryFilter(companyId);
  return filter && Object.keys(filter).length
    ? { $and: [filter, companyFilter] }
    : companyFilter;
}

function scopeUpdate(update, companyId, upsert) {
  if (Array.isArray(update)) {
    const error = new Error('Tenant-scoped update pipelines are not supported.');
    error.statusCode = 400;
    throw error;
  }
  if (!update || typeof update !== 'object') return update;
  const hasOperators = Object.keys(update).some((key) => key.startsWith('$'));
  if (!hasOperators) {
    const replacement = { ...update };
    replacement.companyId = companyId;
    return replacement;
  }
  const next = { ...update };
  for (const [operator, values] of Object.entries(next)) {
    if (!operator.startsWith('$') || !values || typeof values !== 'object' || Array.isArray(values)) continue;
    next[operator] = { ...values };
    delete next[operator].companyId;
    if (operator === '$rename') {
      Object.entries(next[operator]).forEach(([path, destination]) => {
        if (destination === 'companyId') delete next[operator][path];
      });
    }
  }
  if (upsert) {
    next.$setOnInsert = { ...next.$setOnInsert, companyId };
  }
  return next;
}

function scopeAggregateStages(stages, companyId) {
  for (const stage of stages) {
    if (stage.$lookup) {
      const pipeline = stage.$lookup.pipeline || [];
      stage.$lookup.pipeline = [
        { $match: getCompanyQueryFilter(companyId) },
        ...scopeAggregateStages(pipeline, companyId)
      ];
    }
    if (typeof stage.$unionWith === 'string') {
      stage.$unionWith = {
        coll: stage.$unionWith,
        pipeline: [{ $match: getCompanyQueryFilter(companyId) }]
      };
    } else if (stage.$unionWith && typeof stage.$unionWith === 'object') {
      const pipeline = stage.$unionWith.pipeline || [];
      stage.$unionWith.pipeline = [
        { $match: getCompanyQueryFilter(companyId) },
        ...scopeAggregateStages(pipeline, companyId)
      ];
    }
    if (stage.$facet) {
      Object.values(stage.$facet).forEach((pipeline) => scopeAggregateStages(pipeline, companyId));
    }
  }
  return stages;
}

export function zeroDestructiveOperationsPlugin(schema) {
  const block = (operation) => {
    throw new DestructiveOperationError(operation);
  };
  for (const operation of [
    'deleteOne',
    'deleteMany',
    'findOneAndDelete',
    'findOneAndRemove',
    'remove'
  ]) {
    schema.pre(operation, function blockDestructiveOperation() {
      block(operation);
    });
  }
  schema.pre('bulkWrite', function blockDestructiveBulkWrite(operations) {
    if (operations.some((operation) => (
      operation?.deleteOne || operation?.deleteMany
    ))) {
      block('bulkWrite(delete)');
    }
  });
}

export function tenantIsolationPlugin(schema) {
  zeroDestructiveOperationsPlugin(schema);
  schema.add({ companyId: { type: String, index: true } });
  schema.pre('save', function setTenantId() {
    this.companyId = getCompanyId();
  });
  schema.pre('insertMany', function setTenantIds(documents) {
    const companyId = getCompanyId();
    const rows = Array.isArray(documents) ? documents : [documents];
    rows.filter(Boolean).forEach((document) => {
      if (typeof document.set === 'function') {
        document.set('companyId', companyId);
      } else {
        document.companyId = companyId;
      }
    });
  });
  schema.pre('bulkWrite', function scopeBulkWrite(operations) {
    const companyId = getCompanyId();
    operations.forEach((operation) => {
      const [operationName, definition] = Object.entries(operation)[0] || [];
      if (!definition || !['insertOne', 'updateOne', 'updateMany', 'replaceOne', 'deleteOne', 'deleteMany'].includes(operationName)) {
        return;
      }
      if (operationName === 'insertOne') {
        definition.document.companyId = companyId;
        return;
      }
      if (['deleteOne', 'deleteMany'].includes(operationName)) {
        throw new DestructiveOperationError(operationName);
      }
      definition.filter = scopeFilter(definition.filter || {}, companyId);
      if (['updateOne', 'updateMany'].includes(operationName)) {
        definition.update = scopeUpdate(definition.update, companyId, Boolean(definition.upsert));
      }
      if (operationName === 'replaceOne') {
        definition.replacement.companyId = companyId;
      }
    });
  });

  for (const operation of [
    'find',
    'findOne',
    'countDocuments',
    'updateOne',
    'updateMany',
    'replaceOne',
    'deleteOne',
    'deleteMany',
    'findOneAndUpdate',
    'findOneAndDelete',
    'findOneAndReplace'
  ]) {
    schema.pre(operation, function scopeTenantQuery() {
      const options = { ...this.getOptions() };
      if (options.skipTenantIsolation) {
        delete options.skipTenantIsolation;
        this.setOptions(options);
        return;
      }
      const companyId = getCompanyId();
      this.setQuery(scopeFilter(this.getFilter(), companyId));
      if (['updateOne', 'updateMany', 'replaceOne', 'findOneAndUpdate', 'findOneAndReplace'].includes(operation)) {
        this.setUpdate(scopeUpdate(this.getUpdate(), companyId, Boolean(this.getOptions().upsert)));
      }
    });
  }
  schema.pre('aggregate', function scopeTenantAggregate() {
    const companyId = getCompanyId();
    const pipeline = this.pipeline();
    pipeline.unshift({ $match: getCompanyQueryFilter(companyId) });
    scopeAggregateStages(pipeline, companyId);
  });
}
