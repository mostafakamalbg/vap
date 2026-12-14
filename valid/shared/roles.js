export const SUPER_ADMIN_ROLE = 'SuperAdmin';
export const SUPER_ADMIN_ROLE_ALIASES = Object.freeze([
  'super_admin',
  'superadmin',
  'super admin'
]);
export const GENERAL_ADMIN_ROLE_ALIASES = Object.freeze(['general_admin']);
export const LOGISTIC_OFFICER_ROLE_ALIASES = Object.freeze([
  'logistic_officer',
  'logistic officer',
  'logistics'
]);
export const ADMIN_ROLE = 'Admin';
export const OFFICER_ROLE = 'officer';
export const LEGACY_ADMIN_ROLE = 'admin';
export const MD_ROLE = 'MD';
export const CHAIRMAN_ROLE = 'Chairman';
export const GENERAL_ADMIN_ROLE = 'General Admin';
export const LOGISTIC_OFFICER_ROLE = 'Logistic Officer';
export const RSM_ROLE = 'RSM';
export const ASM_ROLE = 'ASM';
export const SO_ROLE = 'SO';
export const DEALER_ROLE = 'Dealer';

export const ADMIN_ROLES = Object.freeze([
  SUPER_ADMIN_ROLE,
  ADMIN_ROLE,
  GENERAL_ADMIN_ROLE,
  MD_ROLE,
  CHAIRMAN_ROLE
]);
export const ADMIN_ROLE_VALUES = Object.freeze([
  ...ADMIN_ROLES,
  ...SUPER_ADMIN_ROLE_ALIASES,
  ...GENERAL_ADMIN_ROLE_ALIASES,
  LEGACY_ADMIN_ROLE
]);
export const DATA_WRITE_ROLES = Object.freeze([
  ...ADMIN_ROLE_VALUES,
  LOGISTIC_OFFICER_ROLE,
  ...LOGISTIC_OFFICER_ROLE_ALIASES
]);
export const HIERARCHY_ROLE_VALUES = Object.freeze([
  RSM_ROLE,
  ASM_ROLE,
  SO_ROLE,
  OFFICER_ROLE
]);
export const HIERARCHY_ROLE_REGEX = /^(?:rsm|regional[\s_-]+sales[\s_-]+manager|asm|area[\s_-]+sales[\s_-]+manager|so|sr[\s_-]+officer|sales[\s_-]+officer|officer)$/i;
export const ACTIVE_USER_STATUS_REGEX = /^\s*(?:active|একটিভ|এডমিন|সুপার\s+এডমিন)\s*$/i;
export const USER_ROLE_VALUES = Object.freeze([
  ...ADMIN_ROLE_VALUES,
  ...HIERARCHY_ROLE_VALUES,
  LOGISTIC_OFFICER_ROLE,
  ...LOGISTIC_OFFICER_ROLE_ALIASES,
  DEALER_ROLE
]);
export const LEGACY_ACTIVE_STATUSES = Object.freeze([
  'একটিভ',
  'এডমিন',
  'সুপার এডমিন'
]);
export const USER_STATUS_VALUES = Object.freeze([
  'pending',
  'active',
  'rejected',
  ...LEGACY_ACTIVE_STATUSES
]);

const ROLE_ALIASES = new Map([
  [SUPER_ADMIN_ROLE, SUPER_ADMIN_ROLE],
  ...SUPER_ADMIN_ROLE_ALIASES.map((alias) => [alias, SUPER_ADMIN_ROLE]),
  [ADMIN_ROLE.toLowerCase(), ADMIN_ROLE],
  [LEGACY_ADMIN_ROLE, ADMIN_ROLE],
  [GENERAL_ADMIN_ROLE.toLowerCase(), GENERAL_ADMIN_ROLE],
  ...GENERAL_ADMIN_ROLE_ALIASES.map((alias) => [alias, GENERAL_ADMIN_ROLE]),
  [MD_ROLE.toLowerCase(), MD_ROLE],
  [CHAIRMAN_ROLE.toLowerCase(), CHAIRMAN_ROLE],
  [LOGISTIC_OFFICER_ROLE.toLowerCase(), LOGISTIC_OFFICER_ROLE],
  ...LOGISTIC_OFFICER_ROLE_ALIASES.map((alias) => [alias, LOGISTIC_OFFICER_ROLE]),
  [RSM_ROLE.toLowerCase(), RSM_ROLE],
  ['regional sales manager', RSM_ROLE],
  [ASM_ROLE.toLowerCase(), ASM_ROLE],
  ['area sales manager', ASM_ROLE],
  [SO_ROLE.toLowerCase(), SO_ROLE],
  ['sr officer', SO_ROLE],
  ['sales officer', SO_ROLE],
  [OFFICER_ROLE, OFFICER_ROLE],
  [DEALER_ROLE.toLowerCase(), DEALER_ROLE]
]);

export function normalizeRole(role) {
  const rawRole = String(role || '').normalize('NFKC').trim();
  const alias = rawRole.toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  return ROLE_ALIASES.get(alias) || rawRole;
}

export function isAdminRole(role) {
  const normalizedRole = normalizeRole(role);
  return ADMIN_ROLE_VALUES.includes(normalizedRole) || isSuperAdminRole(normalizedRole);
}

export function isHierarchyRole(role) {
  return HIERARCHY_ROLE_VALUES.includes(normalizeRole(role));
}

export function isSalesOfficerRole(role) {
  const normalizedRole = normalizeRole(role);
  return normalizedRole === SO_ROLE || normalizedRole === OFFICER_ROLE;
}

export function isLogisticOfficerRole(role) {
  return normalizeRole(role) === LOGISTIC_OFFICER_ROLE;
}

export function isGeneralAdminRole(role) {
  return normalizeRole(role) === GENERAL_ADMIN_ROLE;
}

export function isCoreAdminRole(role) {
  return [SUPER_ADMIN_ROLE, ADMIN_ROLE].includes(normalizeRole(role))
    || isSuperAdminRole(role);
}

export function isDataWriterRole(role) {
  return isAdminRole(role) || isLogisticOfficerRole(role);
}

export function isSuperAdminRole(role) {
  return normalizeRole(role) === SUPER_ADMIN_ROLE;
}

export function normalizeAdminRole(role, isSuperAdmin = false) {
  if (!isCoreAdminRole(role)) return role;
  return isSuperAdmin ? SUPER_ADMIN_ROLE : ADMIN_ROLE;
}

export function isActiveUserStatus(status) {
  const normalizedStatus = String(status || '').normalize('NFKC').trim().toLocaleLowerCase();
  return normalizedStatus === 'active'
    || LEGACY_ACTIVE_STATUSES.some((legacyStatus) => (
      legacyStatus.toLocaleLowerCase() === normalizedStatus
    ));
}

export function normalizeUserStatus(status) {
  return isActiveUserStatus(status) ? 'active' : status;
}

export function matchesExpectedRole(expectedRole, actualRole) {
  if (!expectedRole) return true;
  const normalizedExpectedRole = normalizeRole(expectedRole);
  const normalizedActualRole = normalizeRole(actualRole);
  if (normalizedExpectedRole === ADMIN_ROLE) {
    return isAdminRole(actualRole);
  }
  if (normalizedExpectedRole === SUPER_ADMIN_ROLE) return isSuperAdminRole(actualRole);
  if (normalizedExpectedRole === OFFICER_ROLE) {
    return isHierarchyRole(actualRole) || isLogisticOfficerRole(actualRole);
  }
  return normalizedExpectedRole === normalizedActualRole;
}
