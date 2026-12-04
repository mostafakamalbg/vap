import { isDealerAssignedToOfficer, normalizeOfficerCode } from './codes.js';
import { parseSessionDateRange, sessionsMatch } from './reportDateFilters.js';
import { isLionTradersStaleDue } from './staleDealerDues.js';

function getDueEntries(dealer) {
  if (Array.isArray(dealer?.previousDueHistory) && dealer.previousDueHistory.length) {
    return dealer.previousDueHistory.map((entry) => (
      isLionTradersStaleDue(dealer.shopName, entry?.amount)
        ? { ...entry, amount: 0 }
        : entry
    ));
  }

  const hasMetadata = dealer?.previousDueDate
    || dealer?.previousDueSession
    || dealer?.previousDueOfficerId;
  const previousDue = dealer?.previousDue;
  const amount = hasMetadata || Number(previousDue) !== 0
    ? previousDue ?? dealer?.lastSessionDue ?? dealer?.openingDue
    : dealer?.lastSessionDue ?? dealer?.openingDue ?? previousDue;
  if (amount == null || (!hasMetadata && Number(amount) === 0)) return [];

  return [{
    amount: isLionTradersStaleDue(dealer.shopName, amount) ? 0 : amount,
    date: dealer.previousDueDate,
    session: dealer.previousDueSession,
    officerId: dealer.previousDueOfficerId
  }];
}

function matchesOfficer(entry, dealer, identity) {
  const officerIds = new Set((identity.officerIds || [])
    .map((id) => String(id || '').trim())
    .filter(Boolean));
  const officerCode = normalizeOfficerCode(identity.officerCode, identity.designation);
  const entryOfficerId = String(entry.officerId || '').trim();

  if (entryOfficerId) {
    return officerIds.has(entryOfficerId)
      || Boolean(officerCode && normalizeOfficerCode(entryOfficerId) === officerCode);
  }
  return isDealerAssignedToOfficer(dealer, officerCode, identity.designation);
}

function matchesPeriod(entry, { session = 'ALL', month = 'ALL', date = 'ALL' } = {}) {
  const entryDate = String(entry.date || '');

  if (date !== 'ALL' && entryDate !== date) return false;
  if (month !== 'ALL' && !entryDate.startsWith(month)) return false;

  if (session !== 'ALL') {
    const selectedRange = parseSessionDateRange(session);
    if (entry.session && entry.session !== 'সেশন নির্ধারিত নয়') {
      if (!sessionsMatch(entry.session, session)) return false;
    } else if (selectedRange && entryDate) {
      if (entryDate < selectedRange.start || entryDate >= selectedRange.end) return false;
    } else {
      const entryRange = parseSessionDateRange(entry.session);
      if (selectedRange && entryRange) {
        if (selectedRange.start !== entryRange.start || selectedRange.end !== entryRange.end) return false;
      } else if (!sessionsMatch(entry.session, session)) {
        return false;
      }
    }
  }

  return true;
}

function dueEntryTimestamp(entry) {
  const postedAt = Date.parse(entry.postedAt || '');
  if (Number.isFinite(postedAt)) return postedAt;
  const date = Date.parse(`${String(entry.date || '')}T00:00:00.000Z`);
  return Number.isFinite(date) ? date : 0;
}

export function dealerHasOfficerPreviousDue(dealer, identity) {
  return getDueEntries(dealer).some((entry) => matchesOfficer(entry, dealer, identity));
}

export function getOfficerPreviousDueByDealer(dealers, identity, filters = {}) {
  const dueByDealer = new Map();

  dealers.forEach((dealer) => {
    let eligibleEntries = getDueEntries(dealer)
      .filter((entry) => matchesOfficer(entry, dealer, identity))
      .filter((entry) => matchesPeriod(entry, filters));
    if (
      filters.openingBalance
      && !dealer?.previousDueHistory?.length
      && dealer?.openingDue != null
      && eligibleEntries.length
    ) {
      eligibleEntries = [{ ...eligibleEntries[0], amount: dealer.openingDue }];
    }
    const openingBalance = Boolean(filters.openingBalance);
    const selectedEntry = eligibleEntries.reduce((selected, entry) => {
      if (!selected) return entry;
      const currentTimestamp = dueEntryTimestamp(entry);
      const selectedTimestamp = dueEntryTimestamp(selected);
      return openingBalance
        ? currentTimestamp < selectedTimestamp ? entry : selected
        : currentTimestamp >= selectedTimestamp ? entry : selected;
    }, null);

    if (!selectedEntry) return;
    dueByDealer.set(String(dealer.id), {
      amount: Number.isFinite(Number(selectedEntry.amount))
        ? Number(selectedEntry.amount)
        : 0,
      date: String(selectedEntry.date || ''),
      session: String(selectedEntry.session || ''),
      officerId: String(selectedEntry.officerId || '')
    });
  });

  return dueByDealer;
}

export function getOfficerPreviousDueTotal(dealers, identity, filters = {}) {
  return [...getOfficerPreviousDueByDealer(dealers, identity, filters).values()]
    .reduce((sum, due) => sum + due.amount, 0);
}
