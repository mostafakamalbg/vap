import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LEDGER_PAYMENT_TYPES,
  PAYMENT_TYPES,
  canonicalizePaymentType,
  deduplicatePayments,
  getBanglaPaymentMethodLabel,
  getPaymentAmount,
  isDealerBalanceCredit,
  isDealerCollection,
  resolvePaymentRecordType,
  resolvePaymentType
} from './paymentMethods.js';

test('office payment is the only active category for legacy company, office and depot values', () => {
  const officePayment = PAYMENT_TYPES.find((entry) => entry.value === 'office_payment');

  assert.equal(officePayment.label, 'অফিস পেমেন্ট');
  assert.equal(PAYMENT_TYPES.some((entry) => ['company_transfer', 'office_pay'].includes(entry.value)), false);
  assert.ok(LEDGER_PAYMENT_TYPES.some((entry) => entry.value === 'office_payment'));

  [
    'office_payment',
    ' OFFICE PAYMENT ',
    'office_pay',
    'Office Pay',
    'Office / Depot',
    ' OFFICE /   DEPOT ',
    'office_depot',
    'Office',
    'Depot',
    'Depot Payment',
    'অফিস পেমেন্ট',
    'অফিস / ডিপো',
    'অফিস/ডিপো',
    'অফিস   /   ডিপো',
    'অফিস ও ডিপো',
    'office expense',
    'company_transfer',
    'Company Transfer',
    'কোম্পানিতে টাকা পাঠানো',
    'টাকা কোম্পানিতে পাঠানো'
  ].forEach((label) => assert.equal(resolvePaymentType(label), 'office_payment'));

  assert.equal(resolvePaymentRecordType({ purpose: 'Office Pay' }), 'office_payment');
  assert.equal(resolvePaymentRecordType({ category: 'office_depot' }), 'office_payment');
  assert.equal(isDealerCollection({ paymentType: 'company_transfer' }), true);
  assert.equal(resolvePaymentType('বেতন'), 'salary');
  assert.equal(resolvePaymentType('বেতন / Salary'), 'salary');
  assert.equal(resolvePaymentType('গাড়ি ভাড়া'), 'vehicle_rent');
  assert.equal(resolvePaymentType('লেস কমিশন (LC)'), 'lc_commission');
  assert.equal(resolvePaymentType('LC / খরচ'), 'lc_commission');
  assert.equal(resolvePaymentType('L/C খরচ'), 'lc_commission');
  assert.equal(resolvePaymentType('dealer_discount'), 'dealer_discount');
  assert.equal(isDealerCollection({ paymentType: 'dealer_discount' }), false);
  assert.equal(isDealerBalanceCredit({ paymentType: 'dealer_discount' }), true);
  assert.equal(canonicalizePaymentType('dealer_collection'), 'office_payment');
});

test('dealer collection copies deduplicate into one office payment without merging other categories', () => {
  const payments = deduplicatePayments([
    {
      id: 'PAY-1',
      reference: 'APR-1',
      date: '2026-10-12',
      dealerId: 'DL-1',
      paymentType: 'dealer_collection',
      amount: 100
    },
    {
      id: 'PAY-2',
      reference: 'APR-1',
      date: '2026-10-12',
      dealerId: 'DL-1',
      paymentType: 'office_payment',
      amount: 100
    },
    {
      id: 'PAY-3',
      reference: 'APR-1',
      date: '2026-10-12',
      dealerId: 'DL-1',
      paymentType: 'salary',
      amount: 100
    }
  ]);

  assert.deepEqual(payments.map(({ id }) => id), ['PAY-1', 'PAY-3']);
});

test('legacy L/C and travel expense labels resolve to live report categories', () => {
  ['L/C', 'l_c', 'LC', 'L C'].forEach((label) => {
    assert.equal(resolvePaymentType(label), 'lc_commission');
  });
  [
    'TA', 'travel', 'travel allowance', 'travelFare', 'journey', 'journeyFare',
    'journey fare', 'fare', 'FARE', 'ভাড়া', 'যাতায়াত', 'ফেয়ার', 'ফেয়ার'
  ].forEach((label) => {
    assert.equal(resolvePaymentType(label), 'vehicle_rent');
  });
});

test('Fare amount aliases identify and safely amount legacy payments', () => {
  [
    { travelFare: '125' },
    { journey: '125' },
    { ta: 125 },
    { travel: 125 },
    { Fare: '125' },
    { ভাড়া: 125 },
    { 'যাতায়াত': 125 },
    { paymentAndExpense: { ফেয়ার: 125 } }
  ].forEach((payment) => {
    assert.equal(resolvePaymentRecordType(payment), 'vehicle_rent');
    assert.equal(getPaymentAmount(payment), 125);
  });
  assert.equal(getPaymentAmount({ paymentType: 'fare', amount: 'invalid' }), 0);
  assert.equal(getPaymentAmount({ paymentType: 'fare', totalAmount: '80' }), 80);
  assert.equal(resolvePaymentRecordType({
    category: 'unrecognized',
    travelFare: 125
  }), '');
});

test('L/C amount aliases identify and safely amount legacy payments', () => {
  [
    { lc: '125' },
    { LC: '125' },
    { 'l/c': 125 },
    { l_c: 125 },
    { paymentAndExpense: { LC: '125' } }
  ].forEach((payment) => {
    assert.equal(resolvePaymentRecordType(payment), 'lc_commission');
    assert.equal(getPaymentAmount(payment), 125);
  });
  assert.equal(getPaymentAmount({ paymentType: 'L/C', amount: 'invalid', LC: '90' }), 90);
});

test('office, salary, and LC display-label fields resolve safe numeric legacy amounts', () => {
  [
    [{ 'অফিস পেমেন্ট': '125' }, 'office_payment'],
    [{ paymentAndExpense: { office_pay: '125' } }, 'office_payment'],
    [{ 'বেতন / Salary': '125' }, 'salary'],
    [{ paymentAndExpense: { বেতন: '125' } }, 'salary'],
    [{ 'LC / খরচ': '125' }, 'lc_commission'],
    [{ paymentAndExpense: { 'LC খরচ': '125' } }, 'lc_commission']
  ].forEach(([payment, expectedType]) => {
    assert.equal(resolvePaymentRecordType(payment), expectedType);
    assert.equal(getPaymentAmount(payment), 125);
  });
  assert.equal(getPaymentAmount({ paymentType: 'অফিস পেমেন্ট', amount: 'invalid' }), 0);
});

test('the first recognized category wins and unknown populated categories are not defaulted', () => {
  assert.equal(resolvePaymentRecordType({
    paymentType: 'unrecognized',
    expenseType: 'Depot'
  }), 'office_payment');
  assert.equal(resolvePaymentRecordType({ category: 'unrecognized category' }), '');
});

test('invoice print payment-method labels are Bangla for every supported method', () => {
  assert.equal(getBanglaPaymentMethodLabel('cash'), 'নগদ');
  assert.equal(getBanglaPaymentMethodLabel('credit'), 'ক্রেডিট');
  assert.equal(getBanglaPaymentMethodLabel('bank'), 'ব্যাংক');
  assert.equal(getBanglaPaymentMethodLabel('mobile_banking'), 'মোবাইল ব্যাংকিং');
  assert.equal(getBanglaPaymentMethodLabel('অজানা'), 'নগদ');
});
