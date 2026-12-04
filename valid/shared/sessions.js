import { parseSessionDateRange } from './reportDateFilters.js';

const currentYear = new Date().getFullYear();

const FIRST_SESSION_YEAR = 2025;
const FIRST_SESSION_HALF = 1;

export function getSessionOrder(session) {
  const value = normalizeSessionText(session);
  const year = Number(value.match(/\b(20\d{2})\b/)?.[1]) || 0;
  const half = /জানুয়ারি|january/i.test(value) ? 0
    : /জুলাই|july/i.test(value) ? 1
      : -1;
  return year ? year * 2 + half : 0;
}

export function isCurrentSession(session) {
  return getSessionOrder(session) >= FIRST_SESSION_YEAR * 2 + FIRST_SESSION_HALF;
}

export function sortSessionsNewestFirst(sessions) {
  return [...new Set(sessions.filter(Boolean))]
    .sort((left, right) => getSessionOrder(right) - getSessionOrder(left)
      || String(right).localeCompare(String(left)));
}

export function sortSessionsOldestFirst(sessions) {
  return [...new Set(sessions.filter(Boolean))]
    .sort((left, right) => getSessionOrder(left) - getSessionOrder(right)
      || String(left).localeCompare(String(right)));
}

export function getInvoiceSessionsForDealer(invoices, dealerId) {
  if (!dealerId) return [];
  const sessions = (Array.isArray(invoices) ? invoices : [])
    .filter((invoice) => String(invoice.dealerId || '') === String(dealerId))
    .map((invoice) => {
      const session = normalizeSessionText(invoice.session);
      const range = parseSessionDateRange(session)
        || parseSessionDateRange(getInvoiceSessionForDate(invoice.date));
      if (!range) return '';
      const year = range.start.slice(0, 4);
      return range.start.endsWith('-01-01')
        ? `জানুয়ারি - জুন ${year}`
        : `জুলাই - ডিসেম্বর ${year}`;
    });
  return sortSessionsNewestFirst(sessions);
}

export const INVOICE_SESSIONS = Array.from(
  { length: currentYear + 3 - FIRST_SESSION_YEAR },
  (_, index) => FIRST_SESSION_YEAR + index
).flatMap((year) => [
  ...(year >= FIRST_SESSION_YEAR + 1 ? [`জানুয়ারি - জুন ${year}`] : []),
  `জুলাই - ডিসেম্বর ${year}`
]);

export const LEGACY_INVOICE_SESSION = 'সেশন নির্ধারিত নয়';

export function normalizeSessionText(value) {
  const banglaDigits = '০১২৩৪৫৬৭৮৯';
  return String(value || '')
    .replace(/[০-৯]/g, (digit) => String(banglaDigits.indexOf(digit)))
    .replace(/[‐‑‒–—−]/g, '-')
    .replace(/\s*-\s*/g, ' - ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getInvoiceSessionForDate(date) {
  const match = String(date || '').match(/^(\d{4})-(\d{2})-\d{2}$/);
  if (!match) return '';
  return Number(match[2]) <= 6
    ? `জানুয়ারি - জুন ${match[1]}`
    : `জুলাই - ডিসেম্বর ${match[1]}`;
}

export function getBangladeshBusinessDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}
