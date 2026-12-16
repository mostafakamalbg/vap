import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizePortalCompanyEdit } from './portalCompanyEdit.js';

test('portal company edit normalizes email and hostname', () => {
  const edit = normalizePortalCompanyEdit({
    companyId: 'company-a',
    companyName: ' Example Company ',
    adminUserId: '0123456789abcdef01234567',
    adminEmail: ' ADMIN@EXAMPLE.COM ',
    domainId: 'fedcba9876543210fedcba98',
    domainName: ' TENANT.EXAMPLE.COM '
  });

  assert.equal(edit.companyName, 'Example Company');
  assert.equal(edit.adminEmail, 'admin@example.com');
  assert.equal(edit.domainHost, 'tenant.example.com');
});

test('portal company edit rejects invalid email, short password, and unmatched domain fields', () => {
  const base = {
    companyId: 'company-a',
    companyName: 'Example Company',
    adminUserId: '0123456789abcdef01234567',
    adminEmail: 'admin@example.com'
  };

  assert.equal(normalizePortalCompanyEdit({ ...base, adminEmail: 'not-an-email' }), null);
  assert.equal(normalizePortalCompanyEdit({ ...base, newPassword: 'short' }), null);
  assert.equal(normalizePortalCompanyEdit({
    companyId: 'company-a',
    companyName: 'Example Company',
    domainName: 'tenant.example.com'
  }), null);
  assert.equal(normalizePortalCompanyEdit(null), null);
});
