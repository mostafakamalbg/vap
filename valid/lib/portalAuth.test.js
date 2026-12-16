import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getPortalAdmin,
  setPortalSessionCookie,
  verifyPortalCredentials
} from './auth.js';

function withPortalEnvironment(callback) {
  const keys = ['SESSION_SECRET', 'PORTAL_ADMIN_EMAIL', 'PORTAL_ADMIN_PASSWORD', 'PORTAL_ADMIN_NAME', 'MAIN_APP_DOMAIN'];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  Object.assign(process.env, {
    SESSION_SECRET: 'test-secret-with-more-than-thirty-two-characters',
    PORTAL_ADMIN_EMAIL: 'owner@example.test',
    PORTAL_ADMIN_PASSWORD: 'a-unique-test-password',
    PORTAL_ADMIN_NAME: 'Portal Owner',
    MAIN_APP_DOMAIN: 'agro-erp-portal.vercel.app'
  });
  try {
    callback();
  } finally {
    keys.forEach((key) => {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    });
  }
}

test('platform credentials are separate and compared against portal-only environment values', () => {
  withPortalEnvironment(() => {
    assert.equal(verifyPortalCredentials('OWNER@example.test', 'a-unique-test-password'), true);
    assert.equal(verifyPortalCredentials('owner@example.test', 'wrong-password'), false);
    assert.equal(verifyPortalCredentials('tenant@example.test', 'a-unique-test-password'), false);
  });
});

test('portal session cookie is valid only on the configured platform hostname', () => {
  withPortalEnvironment(() => {
    const responseHeaders = {};
    setPortalSessionCookie({ setHeader: (name, value) => { responseHeaders[name] = value; } }, 'owner@example.test');
    const cookie = responseHeaders['Set-Cookie'].split(';')[0];
    assert.match(responseHeaders['Set-Cookie'], /HttpOnly/);
    assert.match(responseHeaders['Set-Cookie'], /SameSite=Strict/);
    assert.equal(
      getPortalAdmin({ headers: { host: 'agro-erp-portal.vercel.app', cookie } })?.email,
      'owner@example.test'
    );
    assert.equal(
      getPortalAdmin({ headers: { host: 'saraerp.vercel.app', cookie } })?.email,
      'owner@example.test'
    );
    assert.equal(
      getPortalAdmin({ headers: { host: 'valid-agro.vercel.app', cookie } }),
      null
    );
    assert.equal(
      getPortalAdmin({
        headers: {
          host: 'valid-agro.vercel.app',
          'x-vercel-forwarded-host': 'agro-erp-portal.vercel.app',
          cookie
        }
      }),
      null
    );
  });
});
