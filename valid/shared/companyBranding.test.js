import assert from 'node:assert/strict';
import test from 'node:test';
import { getCompanyBranding } from './companyBranding.js';

test('company branding safely falls back for null or missing company state', () => {
  for (const company of [null, undefined]) {
    const branding = getCompanyBranding(company);
    assert.equal(branding.name, 'Agro ERP Portal');
    assert.equal(branding.secondaryName, '');
    assert.equal(branding.isDefaultCompany, false);
  }
});

test('company branding preserves the Valid Agro default and supports tenant fields', () => {
  const defaultBranding = getCompanyBranding({});
  assert.equal(defaultBranding.name, 'ভ্যালিড এগ্রো প্রোডাক্ট লিমিটেড');
  assert.equal(defaultBranding.secondaryName, 'মহানন্দা এগ্রো ইন্ডাস্ট্রিজ');

  const customBranding = getCompanyBranding({
    companyName: 'Example Agro',
    companyAddress: 'Dhaka',
    companyHotline: '0123'
  });
  assert.equal(customBranding.name, 'Example Agro');
  assert.equal(customBranding.address, 'Dhaka');
  assert.equal(customBranding.hotline, '0123');
  assert.equal(customBranding.secondaryName, '');
});
