import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearMatchingDealerDueFields,
  clearMatchingMonthlyReportDue,
  isLionTradersStaleDue
} from './staleDealerDues.js';

const staleDue = 215322;

test('only the exact Lion Traders stale due amount is targeted', () => {
  assert.equal(isLionTradersStaleDue('মেসার্স লিয়ন ট্রেডার্স', '৳২,১৫,৩২২'), true);
  assert.equal(isLionTradersStaleDue('অন্য ডিলার', staleDue), false);
  assert.equal(isLionTradersStaleDue('মেসার্স লিয়ন ট্রেডার্স', staleDue - 1), false);
});

test('only matching dealer due fields and history entries are zeroed', () => {
  const dealer = {
    lastSessionDue: '৳2,15,322',
    lastMonthDues: staleDue,
    lastMonthDue: 1200,
    previousDue: staleDue,
    openingDue: 800,
    previousDueHistory: [
      { amount: '২,১৫,৩২২', session: 'Old session' },
      { amount: 500, session: 'Current session' }
    ],
    creditLimit: 500000
  };

  const result = clearMatchingDealerDueFields(dealer, staleDue);

  assert.deepEqual(result, {
    patch: {
      lastSessionDue: 0,
      lastMonthDues: 0,
      previousDue: 0,
      previousDueHistory: [
        { amount: 0, session: 'Old session' },
        { amount: 500, session: 'Current session' }
      ]
    },
    clearedFields: ['lastSessionDue', 'lastMonthDues', 'previousDue', 'previousDueHistory'],
    clearedHistoryEntries: 1
  });
  assert.equal(dealer.creditLimit, 500000);
});

test('only matching dealer report rows have their due-derived totals recalculated', () => {
  const untouchedParty = {
    nameOfTheParty: 'অন্য ডিলার',
    lastMonthDues: staleDue,
    presentMonth: { sales: 300, return: 0 },
    lastAndPresent: { netSales: 300, collection: 10 }
  };
  const report = {
    parties: [
      {
        nameOfTheParty: 'মেসার্স লিয়ন ট্রেডার্স',
        lastMonthDues: '2,15,322',
        presentMonth: { sales: 1000, return: 250 },
        lastAndPresent: { netSales: 216072, salary: 10, collection: 20, fare: 5, l_c: 5 },
        presentMonthTotalCollection: 40,
        presentMonthNetDues: 216032
      },
      untouchedParty
    ]
  };

  const result = clearMatchingMonthlyReportDue(report, 'মেসার্স লিয়ন ট্রেডার্স', staleDue);

  assert.equal(result.updatedPartyCount, 1);
  assert.deepEqual(result.parties[0], {
    nameOfTheParty: 'মেসার্স লিয়ন ট্রেডার্স',
    lastMonthDues: 0,
    presentMonth: { sales: 1000, return: 250, netSales: 750 },
    lastAndPresent: { netSales: 750, salary: 10, collection: 20, fare: 5, l_c: 5 },
    presentMonthTotalCollection: 40,
    presentMonthNetDues: 710
  });
  assert.equal(result.parties[1], untouchedParty);
});

test('matching report rows with no stale balance remain unchanged', () => {
  const party = {
    nameOfTheParty: 'মেসার্স লিয়ন ট্রেডার্স',
    lastMonthDues: 100,
    presentMonth: { sales: 500, return: 0 }
  };
  const report = { parties: [party] };

  const result = clearMatchingMonthlyReportDue(report, 'মেসার্স লিয়ন ট্রেডার্স', staleDue);

  assert.equal(result.updatedPartyCount, 0);
  assert.equal(result.parties[0], party);
});
