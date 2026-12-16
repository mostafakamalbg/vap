import assert from 'node:assert/strict';
import test from 'node:test';
import handler, { getApiErrorResponse, isAuthRouteAvailableOnHost } from './index.js';
import authDispatcher from '../api-handlers/auth.js';
import { isMongoUnavailableError, MongoConnectionError } from '../lib/mongodb.js';

test('API route errors always include a JSON error message', async () => {
  const res = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return body;
    }
  };

  await handler({
    query: { __path: 'missing-route' },
    headers: {}
  }, res);

  assert.equal(res.statusCode, 404);
  assert.deepEqual(res.body, {
    error: 'Not Found',
    success: false,
    message: 'Not Found'
  });
});

test('invoice number reservation route is registered', async () => {
  const res = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return body;
    }
  };

  await handler({
    method: 'GET',
    query: { __path: 'invoice-number' },
    headers: {}
  }, res);

  assert.equal(res.statusCode, 405);
  assert.equal(res.body.error, 'Method Not Allowed');
});

test('API handler maps connection failures to a retryable service error', () => {
  const response = getApiErrorResponse(new MongoConnectionError(new Error('private connection detail')));

  assert.deepEqual(response, {
    statusCode: 503,
    message: 'Database is temporarily unavailable.'
  });
});

test('database load handlers can recognize query-time Mongo network failures', () => {
  assert.equal(isMongoUnavailableError(new MongoConnectionError(new Error('offline'))), true);
  assert.equal(isMongoUnavailableError({ name: 'MongoNetworkTimeoutError' }), true);
  assert.equal(isMongoUnavailableError({ name: 'ValidationError' }), false);
});

test('session check is available on platform host without enabling tenant login there', () => {
  assert.equal(isAuthRouteAvailableOnHost('me', true), true);
  assert.equal(isAuthRouteAvailableOnHost('portal-me', true), true);
  assert.equal(isAuthRouteAvailableOnHost('login', true), false);
  assert.equal(isAuthRouteAvailableOnHost('me', false), true);
  assert.equal(isAuthRouteAvailableOnHost('portal-me', false), false);
});

test('portal auth dispatcher returns JSON session status on Sara ERP host', async () => {
  const res = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return body;
    }
  };

  authDispatcher({
    method: 'GET',
    query: { route: 'portal-me' },
    headers: { host: 'saraerp.vercel.app' }
  }, res);

  assert.equal(res.statusCode, 401);
  assert.equal(res.body.error, 'Platform administrator sign-in is required.');
});

test('API handler maps invalid Mongo identifiers to a client error', () => {
  const response = getApiErrorResponse({ name: 'CastError', message: 'private cast detail' });

  assert.deepEqual(response, {
    statusCode: 400,
    message: 'Request data is invalid.'
  });
});
