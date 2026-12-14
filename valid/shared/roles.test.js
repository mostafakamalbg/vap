import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ADMIN_ROLE,
  LEGACY_ADMIN_ROLE,
  SUPER_ADMIN_ROLE,
  GENERAL_ADMIN_ROLE,
  LOGISTIC_OFFICER_ROLE,
  DATA_WRITE_ROLES,
  RSM_ROLE,
  ASM_ROLE,
  SO_ROLE,
  isDataWriterRole,
  isActiveUserStatus,
  isAdminRole,
  isHierarchyRole,
  isLogisticOfficerRole,
  isGeneralAdminRole,
  matchesExpectedRole,
  normalizeAdminRole,
  normalizeRole,
  normalizeUserStatus
} from './roles.js';

test('legacy admin role normalizes to the assigned canonical admin role', () => {
  assert.equal(normalizeAdminRole(LEGACY_ADMIN_ROLE), ADMIN_ROLE);
  assert.equal(normalizeAdminRole(LEGACY_ADMIN_ROLE, true), SUPER_ADMIN_ROLE);
});

test('Admin login accepts both admin roles while SuperAdmin expectation stays strict', () => {
  assert.equal(matchesExpectedRole(ADMIN_ROLE, ADMIN_ROLE), true);
  assert.equal(matchesExpectedRole(ADMIN_ROLE, SUPER_ADMIN_ROLE), true);
  assert.equal(matchesExpectedRole(SUPER_ADMIN_ROLE, ADMIN_ROLE), false);
  assert.equal(matchesExpectedRole(SUPER_ADMIN_ROLE, SUPER_ADMIN_ROLE), true);
  for (const role of ['super_admin', 'superadmin', 'super admin']) {
    assert.equal(matchesExpectedRole(SUPER_ADMIN_ROLE, role), true);
    assert.equal(isAdminRole(role), true);
    assert.equal(normalizeAdminRole(role, true), SUPER_ADMIN_ROLE);
    assert.equal(normalizeAdminRole(role), ADMIN_ROLE);
  }
});

test('legacy active status values remain usable and normalize to active', () => {
  assert.equal(isActiveUserStatus('একটিভ'), true);
  assert.equal(isActiveUserStatus('সুপার এডমিন'), true);
  assert.equal(normalizeUserStatus('এডমিন'), 'active');
  assert.equal(isActiveUserStatus('pending'), false);
});

test('new role types preserve admin and reporting authorization categories', () => {
  assert.equal(isAdminRole(GENERAL_ADMIN_ROLE), true);
  assert.equal(isAdminRole('MD'), true);
  assert.equal(isAdminRole('Chairman'), true);
  for (const role of [RSM_ROLE, ASM_ROLE, SO_ROLE, 'officer']) {
    assert.equal(isHierarchyRole(role), true);
    assert.equal(matchesExpectedRole('officer', role), true);
  }
  assert.equal(matchesExpectedRole('officer', LOGISTIC_OFFICER_ROLE), true);
});

test('role aliases normalize consistently for login, routing, and write permissions', () => {
  for (const role of ['general_admin', 'general admin', 'Admin', 'admin']) {
    assert.equal(isAdminRole(role), true);
    assert.equal(matchesExpectedRole(ADMIN_ROLE, role), true);
  }
  assert.equal(normalizeRole('general_admin'), GENERAL_ADMIN_ROLE);
  assert.equal(normalizeRole('ADMIN'), ADMIN_ROLE);

  for (const role of ['logistic_officer', 'Logistic Officer', 'logistics']) {
    assert.equal(normalizeRole(role), LOGISTIC_OFFICER_ROLE);
    assert.equal(isLogisticOfficerRole(role), true);
    assert.equal(isDataWriterRole(role), true);
    assert.equal(matchesExpectedRole(LOGISTIC_OFFICER_ROLE, role), true);
  }
  assert.equal(matchesExpectedRole(SUPER_ADMIN_ROLE, 'general_admin'), false);
});

test('officer role and active-status aliases normalize case-insensitively', () => {
  for (const [alias, expected] of [
    ['SO', SO_ROLE],
    ['sr_officer', SO_ROLE],
    ['Sales-Officer', SO_ROLE],
    ['area_sales_manager', ASM_ROLE],
    ['REGIONAL_SALES_MANAGER', RSM_ROLE]
  ]) {
    assert.equal(normalizeRole(alias), expected);
    assert.equal(isHierarchyRole(alias), true);
  }
  assert.equal(isActiveUserStatus(' ACTIVE '), true);
  assert.equal(normalizeUserStatus('ACTIVE'), 'active');
});

test('business-write access excludes hierarchy and dealer roles', () => {
  assert.ok(DATA_WRITE_ROLES.includes(SUPER_ADMIN_ROLE));
  assert.ok(DATA_WRITE_ROLES.includes(ADMIN_ROLE));
  assert.ok(DATA_WRITE_ROLES.includes(LOGISTIC_OFFICER_ROLE));
  for (const role of [RSM_ROLE, ASM_ROLE, SO_ROLE, 'officer', 'Dealer']) {
    assert.equal(DATA_WRITE_ROLES.includes(role), false);
    assert.equal(isDataWriterRole(role), false);
  }
});
