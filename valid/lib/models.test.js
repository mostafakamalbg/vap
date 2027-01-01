import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AdminSeat,
  AdminDirectory,
  BusinessRecord,
  CompanySettings,
  Dealer,
  DealerSalesTarget,
  InvoiceSequence,
  OfficerDirectory,
  Order,
  Payment,
  Product,
  SalesOfficer,
  User
} from './models.js';
import {
  ADMIN_ROLE,
  LEGACY_ADMIN_ROLE,
  SUPER_ADMIN_ROLE,
  USER_STATUS_VALUES
} from '../shared/roles.js';

test('user role schema accepts canonical admin roles and the legacy admin role', () => {
  const allowedRoles = User.schema.path('role').enumValues;
  assert.ok(allowedRoles.includes(SUPER_ADMIN_ROLE));
  assert.ok(allowedRoles.includes(ADMIN_ROLE));
  assert.ok(allowedRoles.includes(LEGACY_ADMIN_ROLE));
  assert.ok(allowedRoles.includes('officer'));
});

test('administrator seats are limited to one primary and ten regular accounts', () => {
  const seatId = AdminSeat.schema.path('_id');
  assert.equal(seatId.options.min, 1);
  assert.equal(seatId.options.max, 11);
});

test('organization directories use separate MongoDB collections', () => {
  assert.equal(OfficerDirectory.collection.collectionName, 'officers');
  assert.equal(AdminDirectory.collection.collectionName, 'admins');
  assert.equal(Dealer.collection.collectionName, 'dealers');
  assert.equal(User.collection.collectionName, 'users');
  assert.equal(AdminDirectory.schema.path('passwordHash'), undefined);
});

test('tenant models rely on explicit provisioning instead of runtime DDL', () => {
  for (const Model of [BusinessRecord, CompanySettings, Product]) {
    assert.equal(Model.schema.options.autoCreate, false);
    assert.equal(Model.schema.options.autoIndex, false);
  }
});

test('invoice sequences support per-depot string keys and a nonnegative atomic counter field', () => {
  assert.equal(InvoiceSequence.schema.path('_id').instance, 'String');
  assert.equal(InvoiceSequence.schema.path('sequence').instance, 'Number');
  assert.equal(InvoiceSequence.schema.path('sequence').options.min, 0);
});

test('user status schema accepts canonical and legacy active values', () => {
  const allowedStatuses = User.schema.path('status').enumValues;
  for (const status of USER_STATUS_VALUES) {
    assert.ok(allowedStatuses.includes(status));
  }
});

test('payment schemas expose only the canonical office payment category', () => {
  const paymentTypes = Payment.schema.path('paymentType').enumValues;
  assert.ok(paymentTypes.includes('office_payment'));
  assert.equal(paymentTypes.includes('company_transfer'), false);
  assert.equal(paymentTypes.includes('office_pay'), false);
  assert.ok(SalesOfficer.schema.path('paymentAndExpense.officePayment'));
});

test('order approvals add optional audit fields while preserving legacy order status', async () => {
  const pendingOrder = new Order({
    id: 'ORD-2026-NEW',
    officerId: 'SO-1',
    status: 'pending_approval'
  });
  const legacyOrder = new Order({
    id: 'ORD-2025-LEGACY',
    officerId: 'SO-2',
    status: 'pending'
  });

  await assert.doesNotReject(pendingOrder.validate());
  await assert.doesNotReject(legacyOrder.validate());
  assert.equal(legacyOrder.approvedBy, '');
  assert.equal(legacyOrder.approvedByRole, '');
  assert.equal(legacyOrder.editedByLogistic, '');
  assert.equal(legacyOrder.approvedAt, null);
});

test('target uniqueness stays scoped to dealer identity and session', () => {
  const dealerUniqueIndexes = DealerSalesTarget.schema.indexes()
    .filter(([, options]) => options.unique)
    .map(([fields]) => fields);
  assert.deepEqual(dealerUniqueIndexes, [{ id: 1 }, { dealerId: 1, session: 1 }]);

  const officerUniqueIndexes = SalesOfficer.schema.indexes()
    .filter(([, options]) => options.unique)
    .map(([fields]) => fields);
  assert.deepEqual(officerUniqueIndexes, [{ slNo: 1 }]);
});

test('officer code has a single non-duplicate schema index', () => {
  const officerCodeIndexes = SalesOfficer.schema.indexes()
    .filter(([fields]) => Object.keys(fields).length === 1 && fields.officerCode === 1);
  assert.equal(officerCodeIndexes.length, 1);
});
