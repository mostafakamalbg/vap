import assert from 'node:assert/strict';
import test from 'node:test';
import { getSafeMongoLogDetails } from '../api/index.js';

test('Mongo log details expose code, codeName, and redacted errmsg', () => {
  const error = {
    code: 8000,
    codeName: 'AtlasError',
    errmsg: 'not authorized for mongodb+srv://user:secret@cluster.example/valid?authSource=admin'
  };

  assert.deepEqual(getSafeMongoLogDetails(error), {
    code: 8000,
    codeName: 'AtlasError',
    errmsg: 'not authorized for [redacted MongoDB URI]'
  });
});
