import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyDocumentBranding,
  getInitialDocumentBranding,
  NEUTRAL_FAVICON,
  resolveFavicon,
  resolveManifestHref
} from './documentBranding.js';
import { isFosolSurokkhaHost } from './domains.js';
import { resolveSessionCookiePath } from '../../api-handlers/fosol-surokkha.js';

test('Sara ERP always uses its own favicon on the platform host', () => {
  assert.equal(
    resolveFavicon('saraerp.vercel.app', { logoUrl: '/logos/valid-logo.png' }),
    '/Sara-erp-favicon.png'
  );
  assert.equal(
    resolveManifestHref(null, 'saraerp.vercel.app'),
    '/sara-erp-manifest.webmanifest?v=sara-pwa-v3'
  );
});

test('Fosol Surokkha hosts resolve to the standalone brand and favicon', () => {
  for (const host of ['fosolsurokkha.vercel.app', 'www.fosolsurokkha.vercel.app']) {
    assert.equal(isFosolSurokkhaHost(host), true);
    assert.equal(resolveFavicon(host, { logoUrl: '/logos/valid-logo.png' }), '/fosol-surokkha/favicon.svg');
    assert.deepEqual(getInitialDocumentBranding(host), {
      title: 'ফসল সুরক্ষা | কৃষি জ্ঞান ও নিরাপদ পরামর্শ',
      favicon: '/fosol-surokkha/favicon.svg'
    });
    assert.equal(resolveSessionCookiePath(host), '/');
  }
  assert.equal(isFosolSurokkhaHost('valid-agro.example.com'), false);
  assert.equal(resolveSessionCookiePath('saraerp.vercel.app'), '/fosol-surokkha');
});

test('Valid Agro and Mohananda use brand-specific fallback icons', () => {
  assert.equal(resolveFavicon('valid-agro.example.com', {}), '/logos/valid-agro-app-192.png');
  assert.equal(
    resolveFavicon('valid-agro.vercel.app', { logoUrl: '/logos/sara-erp-favicon.png' }),
    '/logos/valid-agro-app-192.png'
  );
  assert.equal(
    resolveManifestHref(null, 'valid-agro.vercel.app'),
    '/manifest.webmanifest?v=valid-pwa-v3'
  );
  assert.equal(resolveFavicon('mohananda.example.com', {}), '/logos/mahananda-logo.png');
  assert.equal(resolveFavicon('tenant.example.com', { name: 'Mohananda Industries' }), '/logos/mahananda-logo.png');
  assert.equal(
    getInitialDocumentBranding('valid-agro.example.com').title,
    'ভ্যালিড এগ্রো প্রোডাক্ট লিমিটেড'
  );
});

test('custom tenants use their configured logo and otherwise get a neutral icon', () => {
  assert.equal(
    resolveFavicon('tenant.example.com', { logoUrl: 'https://tenant.example/logo.png' }),
    'https://tenant.example/logo.png'
  );
  assert.equal(resolveFavicon('tenant.example.com', {}), NEUTRAL_FAVICON);
});

test('a configured Sara icon is not reused on another tenant host', () => {
  assert.equal(
    resolveFavicon('valid-agro.example.com', { logoUrl: '/Sara-erp-favicon.png' }),
    '/logos/valid-agro-app-192.png'
  );
});

test('document updates all icon link types with a versioned public URL', () => {
  const previousDocument = globalThis.document;
  const previousWindow = globalThis.window;
  const links = new Map();
  const metas = new Map();
  globalThis.window = { location: { origin: 'https://tenant.example' } };
  globalThis.document = {
    title: '',
    head: {
      querySelector(selector) {
        const rel = selector.match(/rel="([^"]+)"/)?.[1];
        if (rel) return links.get(rel) || null;
        const name = selector.match(/name="([^"]+)"/)?.[1];
        return metas.get(name) || null;
      },
      appendChild(link) {
        if (link.rel) links.set(link.rel, link);
        else metas.set(link.name, link);
      }
    },
    createElement() {
      return {
        attributes: {},
        set href(value) { this.attributes.href = value; },
        get href() { return this.attributes.href; },
        setAttribute(name, value) { this.attributes[name] = value; },
        removeAttribute(name) { delete this.attributes[name]; }
      };
    }
  };

  try {
    applyDocumentBranding({
      title: 'Tenant Portal',
      shortName: 'Tenant',
      favicon: '/logos/tenant.png',
      manifest: '/api/manifest?company=tenant-a&v=logo-v1',
      iconVersion: 'logo-v1',
      themeColor: '#123abc'
    });
    const firstVersion = new URL(links.get('icon').href).searchParams.get('v');
    applyDocumentBranding({
      title: 'Tenant Portal',
      shortName: 'Tenant',
      favicon: 'logos/tenant-next.png',
      manifest: '/api/manifest?company=tenant-a&v=logo-v2',
      iconVersion: 'logo-v2',
      themeColor: '#123abc'
    });
    const secondVersion = new URL(links.get('icon').href).searchParams.get('v');
    applyDocumentBranding({
      title: 'Tenant Portal',
      shortName: 'Tenant',
      favicon: 'logos/tenant-next.png',
      manifest: '/api/manifest?company=tenant-a&v=logo-v3',
      iconVersion: 'logo-v3',
      themeColor: '#123abc'
    });
    const thirdVersion = new URL(links.get('icon').href).searchParams.get('v');

    assert.equal(document.title, 'Tenant Portal');
    assert.deepEqual([...links.keys()], ['manifest', 'icon', 'shortcut icon', 'apple-touch-icon']);
    assert.match(links.get('icon').href, /^https:\/\/tenant\.example\/logos\/tenant-next\.png\?v=/);
    assert.notEqual(firstVersion, secondVersion);
    assert.notEqual(secondVersion, thirdVersion);
    assert.equal(links.get('icon').href, links.get('shortcut icon').href);
    assert.equal(links.get('icon').href, links.get('apple-touch-icon').href);
    assert.equal(links.get('manifest').href, '/api/manifest?company=tenant-a&v=logo-v3');
    assert.equal(metas.get('apple-mobile-web-app-title').content, 'Tenant');
    assert.equal(metas.get('theme-color').content, '#123abc');
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});

test('company branding links to a tenant-isolated, versioned manifest', () => {
  const firstManifest = resolveManifestHref({
    companyId: 'tenant-one',
    iconVersion: 'logo-v1'
  });
  const secondManifest = resolveManifestHref({
    companyId: 'tenant-two',
    iconVersion: 'logo-v1'
  });
  const changedLogoManifest = resolveManifestHref({
    companyId: 'tenant-one',
    iconVersion: 'logo-v2'
  });

  assert.notEqual(firstManifest, secondManifest);
  assert.notEqual(firstManifest, changedLogoManifest);
  assert.equal(resolveManifestHref(null), '/manifest.webmanifest?v=valid-pwa-v3');
});
