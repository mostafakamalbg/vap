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
  assert.equal('damageReturnNo' in values, false);
  assert.equal('damageReturnSeqNumber' in values, false);
});

test('invoice values remain compatible with saved invoices without a vehicle number', () => {
  const values = invoiceValues({
    ...invoiceWithoutNumber,
    transport: 'অটো'
  });

  assert.equal(values.transport, 'অটো');
  assert.equal(values.transportNumber, '');
});

test('invoice values keep optional company custom fields separate from calculated totals', () => {
  const values = invoiceValues({
    ...invoiceWithoutNumber,
    customValues: { 'field-route': 'উত্তর' },
    paymentCustomValues: { 'field-reference': 'TXN-01' }
  });

  assert.deepEqual(values.customValues, { 'field-route': 'উত্তর' });
  assert.deepEqual(values.paymentCustomValues, { 'field-reference': 'TXN-01' });
  assert.equal(values.totalAmount, 10);
  assert.equal(values.dueAmount, 10);
});

test('depot factory returns exclude officer and dealer data while preserving vehicle and reason details', () => {
  const values = invoiceValues({
    ...invoiceWithoutNumber,
    invoiceType: 'depot_factory_return',
    officerId: 'SO-01',
    officerCode: 'SO-01',
    officerName: 'অফিসার',
    dealerId: 'DL-01',
    dealerCode: 'DL-01',
    dealerName: 'ডিলার',
    transport: 'কাভার্ড ভ্যান',
    transportNumber: 'ঢাকা-মেট্রো-ট-১১-১২৩৪',
    note: 'মেয়াদ উত্তীর্ণ',
    returnReason: 'ড্যামেজ / এক্সপায়ারি ফেরত'
  });

  assert.equal(validateInvoice({
    ...invoiceWithoutNumber,
    invoiceType: 'depot_factory_return',
    officerId: '',
    dealerId: ''
  }, true), '');
  assert.equal(values.officerId, '');
  assert.equal(values.officerCode, '');
  assert.equal(values.officerName, '');
  assert.equal(values.dealerId, '');
  assert.equal(values.dealerCode, '');
  assert.equal(values.dealerName, '');
  assert.equal(values.transport, 'কাভার্ড ভ্যান');
  assert.equal(values.transportNumber, 'ঢাকা-মেট্রো-ট-১১-১২৩৪');
  assert.equal(values.note, 'মেয়াদ উত্তীর্ণ');
  assert.equal(values.returnReason, 'ড্যামেজ / এক্সপায়ারি ফেরত');
});
