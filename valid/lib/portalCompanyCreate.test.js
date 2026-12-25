import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizeCompanySlug,
  normalizePortalCompanyCreate
} from './portalCompanyCreate.js';

const validCreate = {
  companyName: 'Test Company',
  slug: '',
  ownerName: 'Test Admin',
  ownerEmail: 'admin@example.com',
  password: '0123456789'
};

test('company slug normalization strips non-ASCII text and keeps ASCII identifiers', () => {
  assert.equal(normalizeCompanySlug('মহানন্দা এগ্রো'), '');
  assert.equal(normalizeCompanySlug('Valid--Agro 2026'), 'valid-agro-2026');
  assert.equal(normalizeCompanySlug('valid_আগ্রো'), 'valid');
});

test('company create validation reports the exact password field reason', () => {
  const result = normalizePortalCompanyCreate({
    ...validCreate,
    password: 'short'
  });
  assert.deepEqual(
    {
      field: result.field,
      reason: result.reason,
      error: result.error
    },
    {
      field: 'password',
      reason: 'passwordTooShort',
      error: 'পাসওয়ার্ড কমপক্ষে ১০ অক্ষরের হতে হবে।'
    }
  );
});

test('company create accepts empty or non-ASCII slugs and normalizes the requested slug', () => {
  assert.equal(normalizePortalCompanyCreate(validCreate).requestedSlug, '');
  assert.equal(normalizePortalCompanyCreate({
    ...validCreate,
    slug: 'মহানন্দা-Agro'
  }).requestedSlug, 'agro');
});
