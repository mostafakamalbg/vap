import assert from 'node:assert/strict';
import test from 'node:test';
import { invoiceValues, validateInvoice } from './invoices.js';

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

test('invoice values preserve transport mode and optional vehicle number', () => {
  const values = invoiceValues({
    ...invoiceWithoutNumber,
    transport: 'ট্রাক',
    transportNumber: 'ঢাকা-মেট্রো-ট-১১-১২৩৪'
  });

  assert.equal(values.transport, 'ট্রাক');
  assert.equal(values.transportNumber, 'ঢাকা-মেট্রো-ট-১১-১২৩৪');
});

test('invoice values remain compatible with saved invoices without a vehicle number', () => {
  const values = invoiceValues({
    ...invoiceWithoutNumber,
    transport: 'অটো'
  });

  assert.equal(values.transport, 'অটো');
  assert.equal(values.transportNumber, '');
});
