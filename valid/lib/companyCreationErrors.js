import { isMongoUnavailableError } from './mongodb.js';

export const COMPANY_CREATION_ERROR_CODES = {
  duplicate: 'COMPANY_CREATION_DUPLICATE',
  unavailable: 'DATABASE_UNAVAILABLE',
  timeout: 'COMPANY_CREATION_TIMEOUT',
  invalid: 'COMPANY_CREATION_INVALID',
  failed: 'COMPANY_CREATION_FAILED'
};

export function classifyCompanyCreationError(error) {
  if (error?.code === 11000) {
    return {
      statusCode: 409,
      code: COMPANY_CREATION_ERROR_CODES.duplicate,
      error: 'এই ইমেইল, স্লাগ অথবা ডোমেইনটি ইতোমধ্যে ব্যবহৃত।'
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
