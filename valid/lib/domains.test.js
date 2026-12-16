import test from 'node:test';
import assert from 'node:assert/strict';
import { hashExchangeCode, isMainAppHost, normalizeHost } from './domains.js';

test('normalizeHost removes ports and normalizes lowercase hosts', () => {
  assert.equal(normalizeHost('  Mohananda.Vercel.App:443  '), 'mohananda.vercel.app');
  assert.equal(normalizeHost('https://validagro.com/path'), 'validagro.com');
  assert.equal(normalizeHost('javascript:alert(1)'), '');
});

test('Sara ERP host remains a platform host alongside configured aliases', () => {
  const keys = ['MAIN_APP_DOMAIN', 'MAIN_APP_DOMAINS'];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  process.env.MAIN_APP_DOMAIN = 'custom-platform.example';
  process.env.MAIN_APP_DOMAINS = '';
  try {
    assert.equal(isMainAppHost('saraerp.vercel.app'), true);
    assert.equal(isMainAppHost('custom-platform.example'), true);
    assert.equal(isMainAppHost('valid-agro.vercel.app'), false);
  } finally {
    keys.forEach((key) => {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    });
  }
});

test('exchange code hashing is deterministic and not reversible', () => {
  const hashed = hashExchangeCode('single-use-secret');
  assert.match(hashed, /^[a-f0-9]{64}$/);
  assert.equal(hashed, hashExchangeCode('single-use-secret'));
  assert.notEqual(hashed, 'single-use-secret');
});
