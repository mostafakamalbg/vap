import assert from 'node:assert/strict';
import test from 'node:test';
import { isPlatformPortalHost } from './domains.js';

test('Sara ERP host is recognized as the platform portal', () => {
  assert.equal(isPlatformPortalHost('saraerp.vercel.app'), true);
});
