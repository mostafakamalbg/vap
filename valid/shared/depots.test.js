import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DEPOT_ID,
  DEPOTS,
  HEAD_OFFICE_DEPOT_ID,
  applyGypsumStockBalances,
  canAccessHeadOfficeStock,
  getActiveDepot,
  getActiveDepots,
  getDepotRecordFilter,
  getLogisticOfficerDepotId,
  getGypsumStockBalances,
  getProductsForDepot,
  resolveRecordDepotId
} from './depots.js';

test('active logistic depots exclude Head Office and resolve canonical depot names', () => {
  assert.equal(getActiveDepots().some(({ id }) => id === HEAD_OFFICE_DEPOT_ID), false);
  assert.deepEqual(getActiveDepot(' dhaka '), DEPOTS.find(({ id }) => id === 'dhaka'));
  assert.equal(getActiveDepot(HEAD_OFFICE_DEPOT_ID), null);
  assert.equal(getActiveDepot('unknown'), null);
});

test('legacy records without a depot remain mapped to Rangpur without changing explicit mappings', () => {
  assert.equal(resolveRecordDepotId({}), DEFAULT_DEPOT_ID);
  assert.equal(resolveRecordDepotId({ depotId: null }), DEFAULT_DEPOT_ID);
  assert.equal(resolveRecordDepotId({ depotId: 'dhaka' }), 'dhaka');
});

test('logistic depot scope trusts only the authenticated profile depot and fails closed', () => {
  assert.equal(getLogisticOfficerDepotId({
    role: 'logistic_officer',
    depotId: 'dhaka',
    depotIds: ['rangpur']
  }), 'dhaka');
  assert.equal(getLogisticOfficerDepotId({
    role: 'logistic_officer',
    depotIds: ['rangpur']
  }), '');
  assert.equal(getLogisticOfficerDepotId({
    role: 'logistic_officer',
    depotId: HEAD_OFFICE_DEPOT_ID
  }), '');
  assert.equal(getLogisticOfficerDepotId({ role: 'Admin', depotId: 'dhaka' }), '');
});

test('depot filters include only legacy Rangpur records for the Rangpur scope', () => {
  assert.deepEqual(getDepotRecordFilter(DEFAULT_DEPOT_ID, 'data.depotId'), {
    $or: [
      { 'data.depotId': DEFAULT_DEPOT_ID },
      { 'data.depotId': { $exists: false } },
      { 'data.depotId': null },
      { 'data.depotId': '' }
    ]
  });
  assert.deepEqual(getDepotRecordFilter('dhaka'), { depotId: 'dhaka' });
});

test('legacy global stock stays in Rangpur and Head Office and other depots start empty', () => {
  const products = [{
    id: 'p1',
    variants: [{ sku: 's1', stock: 120, stockCartons: 10, damageStock: 8 }]
  }];
  const invoices = [];
  const stockInLogs = [];

  assert.deepEqual(
    getProductsForDepot(products, invoices, stockInLogs, DEFAULT_DEPOT_ID)[0].variants[0],
    products[0].variants[0]
  );
  for (const depot of DEPOTS.filter(({ id }) => id !== DEFAULT_DEPOT_ID)) {
    assert.deepEqual(
      getProductsForDepot(products, invoices, stockInLogs, depot.id)[0].variants[0],
      { ...products[0].variants[0], stock: 0, stockCartons: 0, damageStock: 0 }
    );
  }
});

test('Head Office balance counts only explicit Head Office stock-in and invoice movements', () => {
  const products = [{ id: 'p1', variants: [{ sku: 's1', stock: 120, stockCartons: 10 }] }];
  const invoices = [{
    id: 'office-sale',
    date: '2026-10-10',
    depotId: HEAD_OFFICE_DEPOT_ID,
    invoiceType: 'regular',
    items: [{ productId: 'p1', sku: 's1', cartons: 2, packPerBox: 12 }]
  }];
  const stockInLogs = [{
    id: 'office-receipt',
    date: '2026-10-09',
    depotId: HEAD_OFFICE_DEPOT_ID,
    productId: 'p1',
    sku: 's1',
    cartons: 5,
    quantityPieces: 60
  }];

  assert.deepEqual(
    getProductsForDepot(products, invoices, stockInLogs, HEAD_OFFICE_DEPOT_ID)[0].variants[0],
    { ...products[0].variants[0], stock: 36, stockCartons: 3, damageStock: 0 }
  );
  assert.deepEqual(
    getProductsForDepot(products, invoices, stockInLogs, DEFAULT_DEPOT_ID)[0].variants[0],
    { ...products[0].variants[0], stock: 84, stockCartons: 7, damageStock: 0 }
  );
  assert.deepEqual(products[0].variants[0], { sku: 's1', stock: 120, stockCartons: 10 });
});

test('legacy gypsum stock-in movements count bags instead of multiplying by pack size', () => {
  const products = [{
    id: 'gypsum',
    name: 'মহাশক্তি প্লাস জিপসাম',
    variants: [{ sku: 'bag', stock: 100, stockCartons: 8, packPerBox: 20 }]
  }];
  const stockInLogs = [{
    date: '2026-10-09',
    depotId: 'dhaka',
    productId: ' gypsum ',
    sku: ' bag ',
    cartons: 1,
    packPerBox: 20
  }];

  assert.deepEqual(
    getProductsForDepot(products, [], stockInLogs, 'dhaka')[0].variants[0],
    { ...products[0].variants[0], stock: 1, stockCartons: 1, damageStock: 0 }
  );
  assert.deepEqual(
    getProductsForDepot(products, [], stockInLogs, DEFAULT_DEPOT_ID)[0].variants[0],
    { ...products[0].variants[0], stock: 99, stockCartons: 7, damageStock: 0 }
  );
});

test('Rangpur gypsum stock includes net movement from another depot', () => {
  const products = [{
    id: 'gypsum',
    name: 'মহাশক্তি প্লাস জিপসাম',
    variants: [{ sku: 'bag', stock: -107, stockCartons: -107, packPerBox: 6 }]
  }, {
    id: 'other',
    name: 'অন্য পণ্য',
    variants: [{ sku: 'other-sku', stock: 30, stockCartons: 2, packPerBox: 12 }]
  }];
  const stockInLogs = [{
    id: 'rajshahi-gypsum-stock-in',
    date: '2026-10-09',
    depotId: 'rajshahi',
    productId: 'gypsum',
    sku: 'bag',
    cartons: 20
  }];
  const invoices = [{
    id: 'rajshahi-gypsum-sale',
    date: '2026-10-10',
    depotId: 'rajshahi',
    invoiceType: 'regular',
    items: [{
      productId: 'gypsum',
      productName: 'মহাশক্তি প্লাস জিপসাম',
      sku: 'bag',
      cartons: 10,
      packPerBox: 6
    }]
  }];

  const adminSnapshot = getGypsumStockBalances(products, invoices, stockInLogs, DEFAULT_DEPOT_ID);
  const officerBalance = getProductsForDepot(products, [], [], DEFAULT_DEPOT_ID);
  const correctedOfficerBalance = applyGypsumStockBalances(officerBalance, adminSnapshot);

  assert.equal(officerBalance[0].variants[0].stock, -107);
  assert.equal(correctedOfficerBalance[0].variants[0].stock, -117);
  assert.equal(correctedOfficerBalance[1].variants[0].stock, 30);
});

test('Head Office stock access is limited to admin, general admin, and super admin roles', () => {
  assert.equal(canAccessHeadOfficeStock('Admin'), true);
  assert.equal(canAccessHeadOfficeStock('General Admin'), true);
  assert.equal(canAccessHeadOfficeStock('SuperAdmin'), true);
  assert.equal(canAccessHeadOfficeStock('MD'), false);
  assert.equal(canAccessHeadOfficeStock('Logistic Officer'), false);
});
