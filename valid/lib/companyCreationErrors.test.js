import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyCompanyCreationError,
  COMPANY_CREATION_ERROR_CODES
} from './companyCreationErrors.js';

test('portal action=create classifies duplicate Mongo errors without exposing details', () => {
  const error = new Error('mongodb://user:secret@private-host/company');
  error.code = 11000;
  const response = classifyCompanyCreationError(error);

  assert.equal(response.statusCode, 409);
  assert.equal(response.code, COMPANY_CREATION_ERROR_CODES.duplicate);
  assert.doesNotMatch(response.error, /mongodb|secret|private-host/i);
});

test('portal action=create classifies database outages and timeouts safely', () => {
  const unavailable = classifyCompanyCreationError({ name: 'MongoNetworkError' });
  const timeout = classifyCompanyCreationError({ name: 'MongoOperationTimeoutError' });

  assert.equal(unavailable.statusCode, 503);
  assert.equal(unavailable.code, COMPANY_CREATION_ERROR_CODES.unavailable);
  assert.equal(timeout.statusCode, 504);
  assert.equal(timeout.code, COMPANY_CREATION_ERROR_CODES.timeout);
});

test('portal action=create never exposes an opaque 500 crash', () => {
  const error = new Error('mongodb://user:secret@private-host/company');
  error.name = 'UnexpectedError';
  const response = classifyCompanyCreationError(error);

  assert.deepEqual(response, {
    statusCode: 500,
    code: COMPANY_CREATION_ERROR_CODES.failed,
    error: 'কোম্পানি তৈরি করা যায়নি।'
  });
  assert.doesNotMatch(JSON.stringify(response), /mongodb|secret|private-host/i);
});
