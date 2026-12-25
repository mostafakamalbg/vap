import { isMongoUnavailableError } from './mongodb.js';

export const COMPANY_CREATION_ERROR_CODES = {
  duplicate: 'COMPANY_CREATION_DUPLICATE',
  unavailable: 'DATABASE_UNAVAILABLE',
  timeout: 'COMPANY_CREATION_TIMEOUT',
  invalid: 'COMPANY_CREATION_INVALID',
  failed: 'COMPANY_CREATION_FAILED'
};

function lower(value) {
  return String(value || '').toLowerCase();
}

function isDuplicateMongoError(error) {
  const code = error?.code;
  const codeName = lower(error?.codeName);
  const message = lower(error?.message);
  return code === 11000
    || code === 11001
    || code === 12582
    || codeName === 'duplicatekey'
    || message.includes('e11000 duplicate key')
    || message.includes('duplicate key')
    || message.includes('duplicate constraint');
}

function isConstraintMongoError(error) {
  const code = error?.code;
  const codeName = lower(error?.codeName);
  const message = lower(error?.message);
  return code === 121
    || code === 66
    || ['documentvalidationfailure', 'constraintviolation', 'immutablefield']
      .includes(codeName)
    || message.includes('document failed validation')
    || message.includes('constraint violation')
    || message.includes('validation failed')
    || message.includes('immutable field');
}

export function safeMongoErrorDetails(error) {
  const code = typeof error?.code === 'string' || typeof error?.code === 'number'
    ? error.code
    : 'UNKNOWN';
  const codeName = typeof error?.codeName === 'string'
    ? error.codeName
    : '';
  const errorLabels = error?.errorLabels instanceof Set
    ? [...error.errorLabels]
    : Array.isArray(error?.errorLabels)
      ? error.errorLabels
      : [];
  const keyPattern = error?.keyPattern && typeof error.keyPattern === 'object'
    ? Object.keys(error.keyPattern).sort()
    : [];
  return {
    code,
    codeName,
    errorLabels: errorLabels
      .filter((label) => typeof label === 'string')
      .sort(),
    keyPattern
  };
}

export function classifyCompanyCreationError(error) {
  if (isDuplicateMongoError(error)) {
    return {
      statusCode: 409,
      code: COMPANY_CREATION_ERROR_CODES.duplicate,
      error: 'এই ইমেইল, স্লাগ অথবা ডোমেইনটি ইতোমধ্যে ব্যবহৃত।'
    };
  }

  if (isConstraintMongoError(error)) {
    return {
      statusCode: 400,
      code: COMPANY_CREATION_ERROR_CODES.invalid,
      error: 'কোম্পানির তথ্য সঠিক নয়।'
    };
  }

  if (isMongoUnavailableError(error)) {
    return {
      statusCode: 503,
      code: COMPANY_CREATION_ERROR_CODES.unavailable,
      error: 'ডাটাবেস সাময়িকভাবে উপলব্ধ নয়।'
    };
  }

  if (error?.name === 'MongoOperationTimeoutError'
    || error?.name === 'MongoNetworkTimeoutError'
    || error?.code === 'ETIMEDOUT') {
    return {
      statusCode: 504,
      code: COMPANY_CREATION_ERROR_CODES.timeout,
      error: 'কোম্পানি তৈরি করতে সময় শেষ হয়েছে। আবার চেষ্টা করুন।'
    };
  }

  if (['CastError', 'ValidationError'].includes(error?.name)) {
    return {
      statusCode: 400,
      code: COMPANY_CREATION_ERROR_CODES.invalid,
      error: 'কোম্পানির তথ্য সঠিক নয়।'
    };
  }

  return {
    statusCode: 500,
    code: COMPANY_CREATION_ERROR_CODES.failed,
    error: 'কোম্পানি তৈরি করা যায়নি।'
  };
}
