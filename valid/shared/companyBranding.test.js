import assert from 'node:assert/strict';
import test from 'node:test';
import { getCompanyBranding } from './companyBranding.js';

test('company branding safely falls back for null or missing company state', () => {
  for (const company of [null, undefined]) {
    const branding = getCompanyBranding(company);
    assert.equal(branding.name, 'Sara ERP Business Management');
    assert.equal(branding.secondaryName, '');
    assert.equal(branding.isDefaultCompany, false);
    assert.equal(branding.themeColor, '#065f46');
  }
});

test('company branding preserves the Valid Agro default and supports tenant fields', () => {
  const defaultBranding = getCompanyBranding({});
  assert.equal(defaultBranding.name, 'ভ্যালিড এগ্রো প্রোডাক্ট লিমিটেড');
  assert.equal(defaultBranding.shortName, 'ভ্যালিড এগ্রো');
  assert.equal(defaultBranding.displayName, 'ভ্যালিড এগ্রো প্রোডাক্ট লিমিটেড');
  assert.equal(defaultBranding.secondaryName, 'মহানন্দা এগ্রো ইন্ডাস্ট্রিজ');
  assert.equal(defaultBranding.themeColor, '#f8fafc');

  const legacyDefaultBranding = getCompanyBranding({
    companyName: 'Valid Agro Limited',
    companyShortName: 'Valid Agro'
  });
  assert.equal(legacyDefaultBranding.name, 'ভ্যালিড এগ্রো প্রোডাক্ট লিমিটেড');
  assert.equal(legacyDefaultBranding.shortName, 'ভ্যালিড এগ্রো');
  assert.equal(legacyDefaultBranding.isDefaultCompany, true);

  const validTenantBranding = getCompanyBranding({
    companyId: 'valid-agro',
    companyName: 'Valid Agro Product Limited',
    companyShortName: 'Valid Agro'
  });
  assert.equal(validTenantBranding.name, 'ভ্যালিড এগ্রো প্রোডাক্ট লিমিটেড');
  assert.equal(validTenantBranding.shortName, 'ভ্যালিড এগ্রো');
  assert.equal(validTenantBranding.isDefaultCompany, true);
  assert.equal(validTenantBranding.secondaryName, 'মহানন্দা এগ্রো ইন্ডাস্ট্রিজ');
  assert.equal(validTenantBranding.companyId, 'valid-agro');

  const customBranding = getCompanyBranding({
    companyName: 'Example Agro',
    companyAddress: 'Dhaka',
    companyHotline: '0123'
  });
  assert.equal(customBranding.name, 'Example Agro');
  assert.equal(customBranding.address, 'Dhaka');
  assert.equal(customBranding.hotline, '0123');
  assert.equal(customBranding.secondaryName, '');
  assert.equal(customBranding.shortName, 'Example Agro');

  const completeBranding = getCompanyBranding({
    companyId: 'tenant-123',
    companyName: 'Example Agro',
    companyShortName: 'Example',
    companyLogoUrl: 'https://cdn.example/logo.png',
    companyIconVersion: 'logo-v3',
    companyThemeColor: '#123abc'
  });
  assert.equal(completeBranding.shortName, 'Example');
  assert.equal(completeBranding.logoUrl, 'https://cdn.example/logo.png');
  assert.equal(completeBranding.iconVersion, 'logo-v3');
  assert.equal(completeBranding.themeColor, '#123abc');

  const customWithoutContact = getCompanyBranding({ companyName: 'New Company' });
  assert.equal(customWithoutContact.address, '');
  assert.equal(customWithoutContact.hotline, '');
  assert.equal(customWithoutContact.hotlineAddress, '');

  const unidentifiedTenant = getCompanyBranding({ companyId: 'new-company' });
  assert.equal(unidentifiedTenant.name, 'Sara ERP Business Management');
  assert.equal(unidentifiedTenant.isDefaultCompany, false);
  assert.equal(unidentifiedTenant.address, '');
});
