import assert from 'node:assert/strict';
import test from 'node:test';
import { getLogisticsKpis } from './logisticsKpis.js';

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
  assert.equal(result.dispatchPackages, 5);
  assert.equal(result.currentStockPackages, 27);
  assert.equal(result.lowStockCount, 1);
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
