import { getOfficerCodeAliases, normalizeOfficerCode } from './codes.js';
import { normalizeOfficerName } from './officerIdentity.js';
import {
  ASM_ROLE,
  RSM_ROLE,
  isAdminRole,
  isDataWriterRole,
  isSalesOfficerRole,
  normalizeRole,
  SO_ROLE
} from './roles.js';

const userId = (user) => String(user?._id || user?.id || '');
const normalizeName = (name) => normalizeOfficerName(name);

export function getHierarchyUsers(user, users) {
  if (isAdminRole(user?.role)) return users;
  const byId = new Map(users.map((entry) => [userId(entry), entry]));
  const visible = new Map();
  const add = (entry) => {
    const id = userId(entry);
    if (id) visible.set(id, entry);
  };
  add(byId.get(userId(user)) || user);

  const role = normalizeRole(user?.role);
  if (role === RSM_ROLE) {
    const asmIds = new Set(users
      .filter((entry) => normalizeRole(entry.role) === ASM_ROLE
        && String(entry.rsmId || '') === userId(user))
      .map(userId));
    users.forEach((entry) => {
      if (asmIds.has(userId(entry))
        || ((isSalesOfficerRole(entry.role) || normalizeRole(entry.role) === SO_ROLE)
          && (asmIds.has(String(entry.asmId || ''))
            || String(entry.rsmId || '') === userId(user)))) {
        add(entry);
      }
    });
  } else if (role === ASM_ROLE) {
    users.forEach((entry) => {
      if (isSalesOfficerRole(entry.role) && String(entry.asmId || '') === userId(user)) add(entry);
    });
  }
  return [...visible.values()];
}

function getOfficerIdentityIds(officer) {
  return [
    officer?._id,
    officer?.id,
    officer?.userId,
    officer?.hierarchyUserId,
    officer?.officerId
  ].map((value) => String(value || '').trim()).filter(Boolean);
}

export function getOfficerHierarchyMembers(officer, officers = []) {
  if (!officer) return [];
  const role = normalizeRole(officer.role);
  const officerIds = new Set(getOfficerIdentityIds(officer));
  const members = [officer];
  if (![RSM_ROLE, ASM_ROLE].includes(role)) return members;

  const isDirectReport = (candidate, field) => (
    officerIds.has(String(candidate?.[field] || '').trim())
  );
  const childAsms = role === RSM_ROLE
    ? officers.filter((candidate) => (
      normalizeRole(candidate.role) === ASM_ROLE && isDirectReport(candidate, 'rsmId')
    ))
    : [];
  const childAsmIds = new Set(childAsms.flatMap(getOfficerIdentityIds));
  officers.forEach((candidate) => {
    const candidateRole = normalizeRole(candidate.role);
    const isSalesOfficer = isSalesOfficerRole(candidateRole) || candidateRole === SO_ROLE;
    const reportsToSelectedAsm = role === ASM_ROLE
      && isSalesOfficer
      && isDirectReport(candidate, 'asmId');
    const reportsToSelectedRsm = role === RSM_ROLE
      && isSalesOfficer
      && (isDirectReport(candidate, 'rsmId')
        || childAsmIds.has(String(candidate.asmId || '').trim()));
    if (reportsToSelectedAsm || reportsToSelectedRsm) members.push(candidate);
  });
  members.push(...childAsms);
  return [...new Map(members.map((member) => [
    getOfficerIdentityIds(member)[0] || member,
    member
  ])).values()];
}

export function createHierarchyScope(user, users) {
  const global = isDataWriterRole(user?.role);
  const visibleUsers = global ? [] : getHierarchyUsers(user, users);
  const officerIds = new Set();
  const officerCodes = new Set();
  const officerNames = new Set();
  const territories = new Set();
  visibleUsers.forEach((entry) => {
    if (entry.officerId) officerIds.add(String(entry.officerId));
    getOfficerCodeAliases(entry.officerCode).forEach((alias) => officerCodes.add(alias));
    const normalizedCode = normalizeOfficerCode(entry.officerCode);
    const codeDigits = normalizedCode.match(/\d+$/)?.[0];
    if (codeDigits && normalizedCode.startsWith('SO-')) {
      officerCodes.add(codeDigits);
      officerCodes.add(`FSO-${codeDigits}`);
      officerIds.add(`OFF-${codeDigits}`);
      officerIds.add(`OFF-${codeDigits.padStart(2, '0')}`);
    }
    if (entry.name) officerNames.add(String(entry.name));
    if (entry.territory) territories.add(String(entry.territory));
  });
  return {
    global,
    users: visibleUsers,
    userIds: new Set(visibleUsers.map(userId).filter(Boolean)),
    officerIds,
    officerCodes,
    officerNames,
    territories
  };
}

export function buildOfficerOwnerFilter(scope, {
  idField = 'officerId',
  codeField = 'officerCode',
  nameField = 'officerName'
} = {}) {
  if (scope.global) return {};
  const conditions = [];
  const fieldPrefix = idField.includes('.')
    ? idField.slice(0, idField.lastIndexOf('.') + 1)
    : '';
  const scopedField = (field) => `${fieldPrefix}${field}`;
  const identityFields = [...new Set([
    idField,
    ...[
      'userId',
      'officerUserId',
      'employeeId',
      'createdBy',
      'hierarchyUserId',
      'assignedOfficerId',
      'salesOfficerId',
      'soId',
      'asmId',
      'rsmId'
    ].map(scopedField)
  ])];
  const codeFields = [...new Set([
    codeField,
    ...['assignedOfficerCode', 'soCode', 'asmCode', 'rsmCode'].map(scopedField)
  ])];
  const nameFields = [...new Set([
    nameField,
    scopedField('name'),
    scopedField('assignedOfficerName')
  ])];
  if (scope.officerIds.size) {
    identityFields.forEach((field) => {
      conditions.push({ [field]: { $in: [...scope.officerIds] } });
    });
  }
  if (scope.userIds?.size) {
    identityFields.forEach((field) => {
      conditions.push({ [field]: { $in: [...scope.userIds] } });
    });
  }
  [...scope.officerCodes].forEach((code) => {
    const escaped = String(code).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    codeFields.forEach((field) => {
      conditions.push({ [field]: { $regex: `^${escaped}$`, $options: 'i' } });
    });
  });
  if (scope.officerNames.size) {
    const namePatterns = [...scope.officerNames].map((name) => {
      const escaped = String(name)
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        .replace(/\s+/g, '\\s+');
      return new RegExp(`^${escaped}$`, 'i');
    });
    conditions.push({
      $and: [
        ...identityFields.map((field) => ({ [field]: { $in: ['', null] } })),
        ...codeFields.map((field) => ({ [field]: { $in: ['', null] } })),
        { $or: nameFields.map((field) => ({ [field]: { $in: namePatterns } })) }
      ]
    });
  }
  return conditions.length ? { $or: conditions } : { _id: null };
}

export function buildDealerOwnerFilter(scope) {
  if (scope.global) return {};
  const conditions = [];
  const officerIds = [...scope.officerIds];
  const hierarchyIds = [
    ...scope.userIds,
    ...(scope.users || []).map((entry) => entry._id).filter(Boolean)
  ];
  if (officerIds.length) {
    conditions.push(
      { officerId: { $in: officerIds } },
      { assignedOfficerId: { $in: officerIds } }
    );
  }
  if (hierarchyIds.length) {
    ['soId', 'asmId', 'rsmId', 'userId', 'officerUserId', 'salesOfficerId'].forEach((field) => {
      conditions.push({ [field]: { $in: hierarchyIds } });
    });
    conditions.push({ previousDueOfficerId: { $in: hierarchyIds } });
  }
  if (scope.officerIds.size) {
    conditions.push({ previousDueOfficerId: { $in: [...scope.officerIds] } });
  }
  [...scope.officerCodes].forEach((code) => {
    const escaped = String(code).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = { $regex: `^${escaped}$`, $options: 'i' };
    conditions.push(
      { officerCode: regex },
      { assignedOfficerCode: regex }
    );
  });
  return conditions.length ? { $or: conditions } : { _id: null };
}

export function buildReportOwnerMatch(scope, dealerIds = []) {
  const ownerMatch = buildOfficerOwnerFilter(scope);
  if (scope.global || !dealerIds.length) return ownerMatch;
  const directConditions = ownerMatch.$or || [ownerMatch];
  return {
    $or: [
      ...directConditions,
      {
        officerId: { $in: ['', null] },
        officerCode: { $in: ['', null] },
        officerName: { $in: ['', null] },
        userId: { $in: ['', null] },
        officerUserId: { $in: ['', null] },
        employeeId: { $in: ['', null] },
        dealerId: { $in: dealerIds }
      }
    ]
  };
}

export function matchesOfficerScope(record, scope) {
  if (scope.global) return true;
  const primaryIds = [
    record?.userId,
    record?.employeeId,
    record?.hierarchyUserId,
    record?.officerId,
    record?.assignedOfficerId,
    record?.salesOfficerId,
    record?.soId,
    record?.asmId,
    record?.rsmId
  ].map((value) => String(value || '').trim()).filter(Boolean);
  if (!primaryIds.length && record?.createdBy) primaryIds.push(String(record.createdBy).trim());
  const ids = [...new Set([
    ...primaryIds,
    record?._id,
    record?.id
  ].map((value) => String(value || '').trim()).filter(Boolean))];
  const codes = [
    record?.code,
    record?.officerCode,
    record?.assignedOfficerCode,
    record?.soCode,
    record?.asmCode,
    record?.rsmCode
  ].map((value) => (
    normalizeOfficerCode(value) || String(value || '').trim().toUpperCase()
  )).filter(Boolean);
  const name = normalizeName(record?.officerName || record?.assignedOfficerName || record?.name);
  return ids.some((id) => scope.officerIds.has(id) || scope.userIds?.has(id))
    || codes.some((code) => scope.officerCodes.has(code))
    || (!primaryIds.length && !codes.length && name
      && [...scope.officerNames].some((scopeName) => normalizeName(scopeName) === name));
}
