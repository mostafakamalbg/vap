import { parseSessionDateRange } from './reportDateFilters.js';

const currentYear = new Date().getFullYear();

const FIRST_SESSION_YEAR = 2025;
const FIRST_SESSION_HALF = 1;

export function getSessionOrder(session) {
  const range = parseSessionDateRange(session);
  if (!range) return 0;
  const year = Number(range.start.slice(0, 4));
  return year * 2 + (range.start.endsWith('-01-01') ? 0 : 1);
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

export function getSessionCode(session) {
  const range = parseSessionDateRange(session);
  if (!range) return '';
  const year = range.start.slice(0, 4);
  return range.start.endsWith('-01-01') ? `JAN-JUN-${year}` : `JUL-DEC-${year}`;
}

export function getSessionLabel(sessionCode) {
  const range = parseSessionDateRange(sessionCode);
  if (!range) return '';
  const year = range.start.slice(0, 4);
  return range.start.endsWith('-01-01')
    ? `জানুয়ারি - জুন ${year}`
    : `জুলাই - ডিসেম্বর ${year}`;
}

export function getSessionCodeForLabel(label, options = []) {
  const suppliedCode = String(label || '').trim().toUpperCase();
  const codeOption = options.find((option) => (
    String(option.sessionCode || '').toUpperCase() === suppliedCode
  ));
  if (codeOption) return codeOption.sessionCode;
  const normalized = normalizeSessionText(label);
  return options.find((option) => (
    normalizeSessionText(option.label || option.session) === normalized
  ))?.sessionCode || getSessionCode(label);
}

export function getSessionLabelForCode(sessionCode, options = []) {
  return options.find((option) => (
    String(option.sessionCode || '').toUpperCase() === String(sessionCode || '').toUpperCase()
  ))?.label || getSessionLabel(sessionCode);
}

export function createSessionOption(label, sessionCode = getSessionCode(label)) {
  return { sessionCode, label, session: label };
}

export function mergeSessionOptions(...groups) {
  const byCode = new Map();
  groups.flat().filter(Boolean).forEach((option) => {
    const label = typeof option === 'string' ? option : option.label || option.session;
    const sessionCode = typeof option === 'string'
      ? getSessionCode(option)
      : String(option.sessionCode || getSessionCode(label)).trim().toUpperCase();
    const range = parseSessionDateRange(sessionCode);
    const key = range?.start || sessionCode;
    if (sessionCode && label && !byCode.has(key)) {
      byCode.set(key, { sessionCode, label, session: label });
    }
  });
  return [...byCode.values()].sort((left, right) => (
    getSessionOrder(left.sessionCode) - getSessionOrder(right.sessionCode)
  ));
}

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

export function getInvoiceSessionCodeForDate(date) {
  return getSessionCode(getInvoiceSessionForDate(date));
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
