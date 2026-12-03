import assert from 'node:assert/strict';
import test from 'node:test';
import { validateInvoice } from './invoices.js';

const invoiceWithoutNumber = {
  date: '2026-08-01',
  session: 'জুলাই - ডিসেম্বর 2026',
  invoiceType: 'regular',
  officerId: 'SO-01',
  dealerId: 'DL-01',
  items: [{
    productId: 'product-1',
    sku: 'sku-1',
    cartons: 1,
    retailPieces: 0,
    packPerBox: 1,
    unitPrice: 10,
    cartonPrice: 10,
    commission: 0
  }]
};

test('new invoice requests may omit the number for server-side reservation', () => {
  assert.equal(validateInvoice(invoiceWithoutNumber, true), '');
  assert.match(validateInvoice(invoiceWithoutNumber), /ইনভয়েস নম্বর/);
});
