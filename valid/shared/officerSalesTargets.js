import { normalizeOfficerCode } from './codes.js';
import { getSessionLabel, normalizeSessionText } from './sessions.js';

export const OFFICER_SESSION_SALES_TARGETS = Object.freeze({
  'SO-05': Object.freeze({
    'জুলাই - ডিসেম্বর 2026': 2500000,
    'জানুয়ারি - জুন 2027': 9000000
  }),
  'SO-09': Object.freeze({
    'জুলাই - ডিসেম্বর 2026': 3000000,
    'জানুয়ারি - জুন 2027': 8000000
  }),
  'SO-07': Object.freeze({
    'জুলাই - ডিসেম্বর 2026': 1500000,
    'জানুয়ারি - জুন 2027': 3500000
  }),
  'SO-04': Object.freeze({
    'জুলাই - ডিসেম্বর 2026': 1000000,
    'জানুয়ারি - জুন 2027': 3000000
  })
});

export const OFFICER_TARGET_SESSIONS = Object.freeze([
  'জুলাই - ডিসেম্বর 2026',
  'জানুয়ারি - জুন 2027'
]);

export function mergeOfficerSalesTargets(existingTargets, updates) {
  return {
    ...(existingTargets && typeof existingTargets === 'object' && !Array.isArray(existingTargets)
      ? existingTargets
      : {}),
    ...(updates && typeof updates === 'object' && !Array.isArray(updates) ? updates : {})
  };
}

function getSessionTarget(officer, session) {
  const sessionText = normalizeSessionText(getSessionLabel(session) || session);
  const storedTargets = officer?.salesTargets || {};
  const canonical = canonicalTargetSession(sessionText);
  const savedTarget = Object.entries(storedTargets).find(([savedSession]) => (
    canonicalTargetSession(savedSession) === canonical
  ))?.[1];
  const stored = storedTargets[session]
    ?? storedTargets[sessionText]
    ?? storedTargets[canonical]
    ?? savedTarget;
  if (stored != null) return roundTarget(stored);
  const isJanuaryJune2027 = canonical === 'জানুয়ারি - জুন 2027';
  const isJulyDecember2026 = canonical === 'জুলাই - ডিসেম্বর 2026';
  const targetField = isJanuaryJune2027
    ? 'salesTargetJanJune2027'
    : isJulyDecember2026 ? 'salesTargetJulyDec2026' : '';
  if (targetField && officer?.[targetField] != null) {
    return roundTarget(officer[targetField]);
  }
  const legacySession = isJanuaryJune2027
    ? OFFICER_TARGET_SESSIONS[1]
    : isJulyDecember2026 ? OFFICER_TARGET_SESSIONS[0] : '';
  const code = normalizeOfficerCode(officer?.code, officer?.designation);
  return roundTarget(OFFICER_SESSION_SALES_TARGETS[code]?.[legacySession || canonical]);
}

function roundTarget(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? Math.round(amount) : 0;
}

export function getOfficerSalesTarget(officer, session = 'ALL') {
  if (session === 'ALL') {
    const annualTarget = OFFICER_TARGET_SESSIONS.reduce(
      (sum, targetSession) => sum + getSessionTarget(officer, targetSession),
      0
    );
    return Number.isFinite(annualTarget) ? annualTarget : 0;
  }

  const sessionText = normalizeSessionText(getSessionLabel(session) || session);
  const target = getSessionTarget(officer, sessionText);
  if (
    OFFICER_TARGET_SESSIONS.includes(canonicalTargetSession(sessionText))
  ) return target;
  return roundTarget(
    officer?.sessionSalesTarget
    ?? officer?.salesTarget
    ?? officer?.monthlyTarget
    ?? officer?.target
  );
}

export function hasOfficerSessionSalesTarget(officer, session) {
  const requestedSession = canonicalTargetSession(session);
  const savedTargets = officer?.salesTargets;
  if (savedTargets && typeof savedTargets === 'object' && !Array.isArray(savedTargets)) {
    if (Object.entries(savedTargets).some(([savedSession, amount]) => (
      canonicalTargetSession(savedSession) === requestedSession && amount != null
    ))) return true;
  }

  if (requestedSession === OFFICER_TARGET_SESSIONS[1]) {
    const amount = Number(officer?.salesTargetJanJune2027);
    return Number.isFinite(amount) && amount > 0;
  }
  if (requestedSession === OFFICER_TARGET_SESSIONS[0]) {
    const amount = Number(officer?.salesTargetJulyDec2026);
    return Number.isFinite(amount) && amount > 0;
  }
  return false;
}

function canonicalTargetSession(session) {
  const text = normalizeSessionText(getSessionLabel(session) || session);
  const year = text.match(/\b(20\d{2})\b/)?.[1];
  if (!year) return text.trim().toLowerCase();
  if (/জানুয়ারি|january/i.test(text)) return `জানুয়ারি - জুন ${year}`;
  if (/জুলাই|july/i.test(text)) return `জুলাই - ডিসেম্বর ${year}`;
  return text.trim().toLowerCase();
}
