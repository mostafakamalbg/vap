import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getCompanyId,
  getCompanyQueryFilter,
  runWithCompanyId,
  VALID_COMPANY_ID
} from './companyContext.js';

test('legacy company reads include records without a company identifier', () => {
  assert.deepEqual(getCompanyQueryFilter(VALID_COMPANY_ID), {
    $or: [
      { companyId: VALID_COMPANY_ID },
      { companyId: { $exists: false } },
      { companyId: null },
      { companyId: '' }
    ]
  });
});

test('tenant context stays isolated across asynchronous work', async () => {
  const companyIds = await Promise.all([
    runWithCompanyId('c_company_one', async () => {
      await Promise.resolve();
      return getCompanyId();
    }),
    runWithCompanyId('c_company_two', async () => {
      await Promise.resolve();
      return getCompanyId();
    })
  ]);
  assert.deepEqual(companyIds, ['c_company_one', 'c_company_two']);
  assert.deepEqual(getCompanyQueryFilter(companyIds[0]), { companyId: companyIds[0] });
  assert.deepEqual(getCompanyQueryFilter(companyIds[1]), { companyId: companyIds[1] });
  assert.equal(getCompanyId(), VALID_COMPANY_ID);
});
