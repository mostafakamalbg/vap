import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCompanyManifest,
  PWA_ICON_VERSION,
  SARA_ERP_PWA_VERSION,
  VALID_AGRO_PWA_VERSION
} from './pwaManifest.js';

test('company manifests include tenant branding and a cache-busted public logo', () => {
  const manifest = buildCompanyManifest({
    companyId: 'tenant-123',
    name: 'Example Agro Limited',
    shortName: 'Example Agro',
    description: 'Company tagline',
    logoUrl: 'https://cdn.example/logo.png?width=512',
    themeColor: '#123abc',
    iconVersion: '2026-12-22T12:00:00.000Z'
  });
  const logoIcon = manifest.icons[0];

  assert.equal(manifest.name, 'Example Agro Limited');
  assert.equal(manifest.short_name, 'Example Agro');
  assert.equal(manifest.id, '/?company=tenant-123');
  assert.equal(manifest.theme_color, '#123abc');
  assert.equal(logoIcon.src, 'https://cdn.example/logo.png?width=512&v=2026-12-22T12%3A00%3A00.000Z');
  assert.equal(logoIcon.purpose, 'any');
  assert.ok(manifest.icons.some((icon) => icon.sizes === '512x512' && icon.purpose === 'maskable'));
});

test('invalid external logos and theme colors fall back to the versioned app icons', () => {
  const manifest = buildCompanyManifest({
    name: 'Fallback Company',
    logoUrl: 'javascript:alert(1)',
    themeColor: 'red'
  });

  assert.equal(manifest.theme_color, '#f8fafc');
  assert.equal(manifest.icons.length, 4);
  assert.ok(manifest.icons.every((icon) => icon.src.includes(PWA_ICON_VERSION)));
});

test('Valid Agro and SARA use separate fallback icon sets', () => {
  const validManifest = buildCompanyManifest({ companyId: 'valid-agro' });
  const saraManifest = buildCompanyManifest({ companyId: 'sara-platform' });
  const defaultManifest = buildCompanyManifest();

  assert.ok(validManifest.icons.every((icon) => icon.src.includes('/logos/valid-agro-app-')));
  assert.ok(validManifest.icons.every((icon) => icon.src.includes(VALID_AGRO_PWA_VERSION)));
  assert.ok(saraManifest.icons.every((icon) => icon.src.includes('/logos/sara-erp-app-')));
  assert.ok(saraManifest.icons.every((icon) => icon.src.includes(SARA_ERP_PWA_VERSION)));
  assert.equal(saraManifest.theme_color, '#065f46');
  assert.equal(defaultManifest.name, 'ভ্যালিড এগ্রো প্রোডাক্ট লিমিটেড');
  assert.equal(defaultManifest.short_name, 'ভ্যালিড এগ্রো');
});
