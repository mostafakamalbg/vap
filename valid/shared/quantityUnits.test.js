import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getInventoryStockQuantity,
  getInventoryStockSummary,
  isGypsumProduct
} from './quantityUnits.js';

test('Gypsum identification uses product names and generics without classifying magnesium as gypsum', () => {
  assert.equal(isGypsumProduct({ productName: 'মহাশক্তি প্লাস জিপসাম' }), true);
  assert.equal(isGypsumProduct({ generic: 'Gypsum fertilizer' }), true);
  assert.equal(isGypsumProduct({ productName: 'মহা ম্যাগ' }), false);
});

test('inventory stock quantities use bags for Gypsum and cartons for carton products', () => {
  assert.equal(getInventoryStockQuantity({
    productName: 'মহাশক্তি প্লাস জিপসাম',
    stock: 18,
    stockCartons: 3,
    packPerBox: 6
  }), 18);
  assert.equal(getInventoryStockQuantity({
    productName: 'পণ্য',
    stock: 74,
    stockCartons: 5,
    packPerBox: 12
  }), 5);
  assert.equal(getInventoryStockQuantity({
    productName: 'পণ্য',
    stock: 74,
    packPerBox: 12
  }), 6);
});

test('inventory stock summary separates positive and negative quantities using catalog identity', () => {
  const summary = getInventoryStockSummary([
    {
      name: 'মহাশক্তি প্লাস জিপসাম',
      generic: 'উন্নত জিপসাম সার',
      variants: [
        { stock: 18, stockCartons: 3, packPerBox: 6 },
        { stock: -4, stockCartons: -1, packPerBox: 6 }
      ]
    },
    {
      name: 'পণ্য',
      variants: [{ stock: 50, stockCartons: 2, packPerBox: 25 }]
    }
  ]);

  assert.deepEqual(summary, { remaining: 20, minus: 4 });
});
