import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getLogisticsDepotSummary,
  getLogisticsKpis,
  getLogisticsReportSummary,
  matchesLogisticsOfficerRecord
} from './logisticsKpis.js';

test('logistics KPIs count only active stock-in and dispatch records', () => {
  const result = getLogisticsKpis({
    products: [{
      id: 'p1',
      name: 'Product',
      variants: [
        { sku: 'available', size: '100ml', stock: 750, stockCartons: 25, packPerBox: 30 },
        { sku: 'low', size: '100ml', stock: 60, stockCartons: 2, packPerBox: 30 }
      ]
    }],
    stockInLogs: [
      { id: 'in-1', date: '2026-10-01', challanNo: 'C-1', cartons: 4 },
      { id: 'in-2', date: '2026-10-01', challanNo: 'C-1', cartons: 3 },
      { id: 'in-deleted', date: '2026-10-02', challanNo: 'C-2', cartons: 9, deletedAt: '2026-10-03' }
    ],
    invoices: [
      { id: 'sale-1', invoiceType: 'regular', totalCartons: 5 },
      { id: 'sale-deleted', invoiceType: 'regular', totalCartons: 7, deletedAt: '2026-10-03' },
      { id: 'sale-cancelled', invoiceType: 'regular', totalCartons: 8, status: 'cancelled' },
      { id: 'return', invoiceType: 'dealer_return', totalCartons: 2 }
    ]
  });

  assert.equal(result.stockInChallanCount, 1);
  assert.equal(result.incomingPackages, 7);
  assert.equal(result.dispatchChallanCount, 1);
  assert.equal(result.returnChallanCount, 1);
  assert.equal(result.dispatchPackages, 5);
  assert.equal(result.returnPackages, 2);
  assert.equal(result.currentStockPackages, 4);
  assert.equal(result.lowStockCount, 1);
});

test('live stock uses depot-scoped stock-in, sales, returns, and pack conversions', () => {
  const result = getLogisticsKpis({
    products: [{
      id: 'p1',
      name: 'Product',
      variants: [{ sku: 'sku-1', stock: 900, stockCartons: 30, packPerBox: 30 }]
    }],
    depotId: 'rangpur',
    stockInLogs: [
      { id: 'in-cartons', depotId: 'rangpur', cartons: 8, quantityUnit: 'কার্টুন' },
      { id: 'in-pieces', depotId: 'rangpur', cartons: 60, quantityPieces: 60, quantityUnit: 'পিস', productId: 'p1', sku: 'sku-1' },
      { id: 'other-depot-in', depotId: 'dhaka', cartons: 1000 }
    ],
    invoices: [
      {
        id: 'sale',
        depotId: 'rangpur',
        invoiceType: 'regular',
        items: [{ productId: 'p1', sku: 'sku-1', cartons: 2, retailPieces: 15 }]
      },
      {
        id: 'return',
        depotId: 'rangpur',
        invoiceType: 'dealer_return',
        items: [{ productId: 'p1', sku: 'sku-1', cartons: 1, retailPieces: 15 }]
      },
      { id: 'other-depot-sale', depotId: 'dhaka', invoiceType: 'regular', totalCartons: 900 },
      { id: 'factory-return', depotId: 'rangpur', invoiceType: 'depot_factory_return', totalCartons: 1 },
      { id: 'old-sale', depotId: 'rangpur', date: '2026-01-01', invoiceType: 'regular', totalCartons: 100 },
      { id: 'cancelled-sale', depotId: 'rangpur', invoiceType: 'regular', totalCartons: 100, status: 'cancelled' }
    ]
  });

  assert.equal(result.incomingPackages, 10);
  assert.equal(result.dispatchPackages, 2.5);
  assert.equal(result.returnPackages, 1.5);
  assert.equal(result.depotFactoryReturnPackages, 1);
  assert.equal(result.currentStockPackages, 8);
});

test('depot summary separates sales, collections, expenses, and returns', () => {
  const result = getLogisticsDepotSummary({
    depotId: 'rangpur',
    invoices: [
      { id: 'sale', depotId: 'rangpur', invoiceType: 'regular', totalAmount: 500 },
      { id: 'return', depotId: 'rangpur', invoiceType: 'dealer_return', totalAmount: 100 },
      { id: 'other-depot-sale', depotId: 'dhaka', invoiceType: 'regular', totalAmount: 900 }
    ],
    payments: [
      { id: 'collection', depotId: 'rangpur', paymentType: 'dealer_collection', amount: 200 },
      { id: 'fare', depotId: 'rangpur', paymentType: 'vehicle_rent', amount: 50 },
      { id: 'salary', depotId: 'rangpur', paymentType: 'salary', amount: 25 },
      { id: 'other-depot-fare', depotId: 'dhaka', paymentType: 'vehicle_rent', amount: 500 }
    ]
  });

  assert.deepEqual(result, {
    salesAmount: 500,
    collectionAmount: 200,
    expenseAmount: 75,
    netDue: 200
  });
  assert.deepEqual(getLogisticsDepotSummary({ invoices: [{ totalAmount: 500 }] }), {
    salesAmount: 0,
    collectionAmount: 0,
    expenseAmount: 0,
    netDue: 0
  });
});

test('logistics fare totals use safe amounts and deduplicate matching transactions', () => {
  const result = getLogisticsKpis({
    payments: [
      { id: 'fare-1', paymentType: 'fare', amount: '125' },
      { id: 'fare-1', paymentType: 'fare', amount: '125' },
      { id: 'fare-invalid', paymentType: 'fare', amount: 'NaN' },
      { id: 'salary', paymentType: 'salary', amount: 80 }
    ]
  });

  assert.equal(result.fareAmount, 125);
});

test('filtered logistics report summarizes dispatch, returns, stock-in, and remaining stock', () => {
  const result = getLogisticsReportSummary({
    products: [{
      id: 'p1',
      name: 'Product',
      variants: [{ sku: 'sku-1', stock: 90, stockCartons: 3, packPerBox: 30, cartonPrice: 200 }]
    }],
    stockInLogs: [
      { id: 'in-1', challanNo: 'C-1', cartons: 4 },
      { id: 'in-2', challanNo: 'C-1', cartons: 2 },
      { id: 'deleted', challanNo: 'C-2', cartons: 8, deletedAt: '2026-10-02' }
    ],
    invoices: [
      { id: 'sale', invoiceType: 'regular', totalAmount: 1000, totalCartons: 5 },
      { id: 'return', invoiceType: 'dealer_return', totalAmount: 200, totalCartons: 1 },
      { id: 'cancelled', invoiceType: 'regular', totalAmount: 500, totalCartons: 4, status: 'cancelled' },
      { id: 'factory-return', invoiceType: 'factory_damage', totalAmount: 100, totalCartons: 2 }
    ]
  });

  assert.equal(result.salesValue, 1000);
  assert.equal(result.returnValue, 200);
  assert.equal(result.dispatchPackages, 5);
  assert.equal(result.returnPackages, 1);
  assert.equal(result.incomingPackages, 6);
  assert.equal(result.currentStockPackages, 3);
  assert.equal(result.currentStockValue, 600);
  assert.equal(result.dispatchCount, 1);
  assert.equal(result.returnChallanCount, 1);
});

test('logistics records match by receiver identity without matching unrelated sales officers', () => {
  const officer = {
    id: 'log-1',
    officerCode: 'LOG-01',
    officerName: 'লজিস্টিক অফিসার'
  };

  assert.equal(matchesLogisticsOfficerRecord({ receivedBy: 'লজিস্টিক অফিসার' }, officer), true);
  assert.equal(matchesLogisticsOfficerRecord({ logisticOfficerId: 'log-1' }, officer), true);
  assert.equal(matchesLogisticsOfficerRecord({ officerId: 'so-1', officerName: 'Sales Officer' }, officer), false);
});
