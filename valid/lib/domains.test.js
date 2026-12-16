import test from 'node:test';
import assert from 'node:assert/strict';
import { hashExchangeCode, normalizeHost } from './domains.js';

test('normalizeHost removes ports and normalizes lowercase hosts', () => {
  assert.equal(normalizeHost('  Mohananda.Vercel.App:443  '), 'mohananda.vercel.app');
  assert.equal(normalizeHost('https://validagro.com/path'), 'validagro.com');
  assert.equal(normalizeHost('javascript:alert(1)'), '');
});

test('exchange code hashing is deterministic and not reversible', () => {
  const hashed = hashExchangeCode('single-use-secret');
  assert.match(hashed, /^[a-f0-9]{64}$/);
  assert.equal(hashed, hashExchangeCode('single-use-secret'));
  assert.notEqual(hashed, 'single-use-secret');
});
