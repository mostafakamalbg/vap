import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_COMPANY_SETTINGS,
  normalizeCompanySettings,
  validateCompanySettings
} from './companySettings.js';

test('company settings default to no custom fields and default payment methods', () => {
  assert.deepEqual(normalizeCompanySettings(null), DEFAULT_COMPANY_SETTINGS);
});

test('company settings validation accepts supported optional fields', () => {
  const settings = {
    customFields: [{
      id: 'invoice-route',
      label: 'ডেলিভারি রুট',
      type: 'dropdown',
      module: 'invoice',
      options: ['উত্তর', 'দক্ষিণ'],
      required: false,
      enabled: true,
      order: 2
    }],
    paymentMethods: [{ value: 'bkash', label: 'বিকাশ' }],
    invoiceHeaderFields: [{ label: 'VAT/BIN', value: '12345', enabled: true }]
  };
  assert.equal(validateCompanySettings(normalizeCompanySettings(settings)), '');
});

test('company settings validation rejects invalid fields and duplicate method keys', () => {
  assert.match(validateCompanySettings({
    customFields: [{
      id: 'bad-field',
      label: 'Invalid',
      type: 'currency',
      module: 'invoice',
      options: [],
      required: false,
      enabled: true,
      order: 0
    }],
    paymentMethods: [{ value: 'cash', label: 'Cash' }],
    invoiceHeaderFields: []
  }), /কাস্টম ফিল্ড/);
  assert.match(validateCompanySettings({
    customFields: [],
    paymentMethods: [
      { value: 'cash', label: 'Cash' },
      { value: 'cash', label: 'Cash again' }
    ],
    invoiceHeaderFields: []
  }), /পেমেন্ট পদ্ধতি/);
});
