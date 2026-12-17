import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyDocumentBranding,
  getInitialDocumentBranding,
  NEUTRAL_FAVICON,
  resolveFavicon
} from './documentBranding.js';
import { isFosolSurokkhaHost } from './domains.js';
import { resolveSessionCookiePath } from '../../api-handlers/fosol-surokkha.js';

test('Sara ERP always uses its own favicon on the platform host', () => {
  assert.equal(
    resolveFavicon('saraerp.vercel.app', { logoUrl: '/logos/valid-logo.png' }),
    '/Sara-erp-favicon.png'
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
  assert.equal(resolveFavicon('valid-agro.example.com', {}), '/logos/favicon.png');
  assert.equal(resolveFavicon('mohananda.example.com', {}), '/logos/mahananda-logo.png');
  assert.equal(resolveFavicon('tenant.example.com', { name: 'Mohananda Industries' }), '/logos/mahananda-logo.png');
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
    '/logos/favicon.png'
  );
});

test('document updates all icon link types with a versioned public URL', () => {
  const previousDocument = globalThis.document;
  const previousWindow = globalThis.window;
  const links = new Map();
  globalThis.window = { location: { origin: 'https://tenant.example' } };
  globalThis.document = {
    title: '',
    head: {
      querySelector(selector) {
        const rel = selector.match(/rel="([^"]+)"/)?.[1];
        return links.get(rel) || null;
      },
      appendChild(link) {
        links.set(link.rel, link);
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
    applyDocumentBranding({ title: 'Tenant Portal', favicon: '/logos/tenant.png' });
    const firstVersion = new URL(links.get('icon').href).searchParams.get('v');
    applyDocumentBranding({ title: 'Tenant Portal', favicon: 'logos/tenant-next.png' });
    const secondVersion = new URL(links.get('icon').href).searchParams.get('v');

    assert.equal(document.title, 'Tenant Portal');
    assert.deepEqual([...links.keys()], ['icon', 'shortcut icon', 'apple-touch-icon']);
    assert.match(links.get('icon').href, /^https:\/\/tenant\.example\/logos\/tenant-next\.png\?v=/);
    assert.notEqual(firstVersion, secondVersion);
    assert.equal(links.get('icon').href, links.get('shortcut icon').href);
    assert.equal(links.get('icon').href, links.get('apple-touch-icon').href);
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});
