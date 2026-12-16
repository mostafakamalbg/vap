import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatDealerCode,
  parseMoneyPaisa,
  parseQuantityMilli,
  parseValidDate
} from '../api-handlers/fosol-surokkha.js';
import apiDispatcher from '../api/index.js';

test('Fosol money and quantity values use exact minor units', () => {
  assert.equal(parseMoneyPaisa('123.45'), 12345);
  assert.equal(parseQuantityMilli('2.375'), 2375);
  assert.throws(() => parseMoneyPaisa('12.345'), { status: 400 });
  assert.throws(() => parseQuantityMilli('0'), { status: 400 });
});

test('Fosol dates reject impossible calendar days', () => {
  assert.equal(parseValidDate('2026-12-17'), '2026-12-17');
  assert.throws(() => parseValidDate('2026-02-29'), { status: 400 });
});

test('Fosol dealer codes are generated in a stable isolated format', () => {
  assert.equal(formatDealerCode(1), 'FS-DL-0001');
  assert.equal(formatDealerCode(10000), 'FS-DL-10000');
  assert.throws(() => formatDealerCode(0), { status: 400 });
});

test('Fosol API namespace dispatches before tenant API routing', async () => {
  const response = {
    statusCode: 200,
    headers: {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    setHeader(name, value) {
      this.headers[name] = value;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
  await apiDispatcher({
    method: 'GET',
    url: '/api/index.js?__path=fosol-surokkha/not-a-route',
    headers: { host: 'localhost' },
    query: { __path: 'fosol-surokkha/not-a-route' }
  }, response);

  assert.equal(response.statusCode, 404);
  assert.equal(response.body.code, 'not_found');
});
