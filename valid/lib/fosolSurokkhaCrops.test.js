import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const expectedCategories = [
  'দানাদার',
  'কন্দাল ফসল',
  'চিনি জাতীয় ফসল',
  'পাট জাতীয় ফসল',
  'তৈল জাতীয় ফসল',
  'ডাল জাতীয় ফসল',
  'মসলা জাতীয় ফসল',
  'শাকসবজি',
  'ফল',
  'পানীয়'
];

test('Fosol crop catalog contains the ten isolated categories and named varieties', async () => {
  const contents = await readFile(new URL('../modules/fosol-surokkha/data/crops.json', import.meta.url), 'utf8');
  const categories = JSON.parse(contents);

  assert.deepEqual(categories.map(({ category }) => category), expectedCategories);
  for (const { crops } of categories) {
    assert.ok(crops.length > 0);
    for (const crop of crops) {
      assert.ok(crop.name);
      assert.ok(Array.isArray(crop.varieties) && crop.varieties.length > 0);
    }
  }
});

test('Fosol service worker precaches the isolated crop catalog for offline lookup', async () => {
  const serviceWorker = await readFile(new URL('../modules/fosol-surokkha/sw.js', import.meta.url), 'utf8');

  assert.match(serviceWorker, /'\.\/data\/crops\.json'/);
  assert.match(serviceWorker, /json/);
});
