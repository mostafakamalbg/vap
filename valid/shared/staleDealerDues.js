function parseAmount(value) {
  const bengaliDigits = '০১২৩৪৫৬৭৮৯';
  const normalized = String(value ?? '')
    .replace(/[০-৯]/g, (digit) => String(bengaliDigits.indexOf(digit)))
    .replace(/[৳,\s]/g, '');
  if (!normalized) return NaN;
  return Number(normalized);
}

function roundAmount(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? Math.round(amount) : 0;
}

export function isLionTradersStaleDue(dealerName, amount) {
  return String(dealerName || '').trim() === 'মেসার্স লিয়ন ট্রেডার্স'
    && parseAmount(amount) === 215322;
}

export function clearMatchingDealerDueFields(dealer, staleAmount) {
  const patch = {};
  const clearedFields = [];
  const dueFields = [
    'lastSessionDue',
    'lastMonthDue',
    'lastMonthDues',
    'previousDue',
    'openingDue'
  ];

  dueFields.forEach((field) => {
    if (parseAmount(dealer?.[field]) === staleAmount) {
      patch[field] = 0;
      clearedFields.push(field);
    }
  });

  if (Array.isArray(dealer?.previousDueHistory)) {
    let clearedHistoryEntries = 0;
    const previousDueHistory = dealer.previousDueHistory.map((entry) => {
      if (parseAmount(entry?.amount) !== staleAmount) return entry;
      clearedHistoryEntries += 1;
      return { ...entry, amount: 0 };
    });
    if (clearedHistoryEntries) {
      patch.previousDueHistory = previousDueHistory;
      clearedFields.push('previousDueHistory');
    }
    return { patch, clearedFields, clearedHistoryEntries };
  }

  return { patch, clearedFields, clearedHistoryEntries: 0 };
}

export function clearMatchingMonthlyReportDue(report, dealerName, staleAmount) {
  let updatedPartyCount = 0;
  const parties = (Array.isArray(report?.parties) ? report.parties : []).map((party) => {
    if (
      String(party?.nameOfTheParty || '').trim() !== dealerName
      || parseAmount(party?.lastMonthDues) !== staleAmount
    ) {
      return party;
    }

    updatedPartyCount += 1;
    const sales = roundAmount(party.presentMonth?.sales);
    const returned = roundAmount(party.presentMonth?.return);
    const netSales = sales - returned;
    const lastAndPresent = party.lastAndPresent || {};
    const totalCollection = ['salary', 'collection', 'fare', 'l_c'].reduce(
      (sum, field) => sum + roundAmount(lastAndPresent[field]),
      0
    );

    return {
      ...party,
      lastMonthDues: 0,
      presentMonth: { ...party.presentMonth, sales, return: returned, netSales },
      lastAndPresent: { ...lastAndPresent, netSales },
      presentMonthTotalCollection: totalCollection,
      presentMonthNetDues: netSales - totalCollection
    };
  });

  return { parties, updatedPartyCount };
}
