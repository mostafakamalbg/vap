import dbConnect, { isMongoUnavailableError } from '../lib/mongodb.js';
import { authorize } from '../lib/auth.js';
import {
  SalesOfficer,
  User
} from '../lib/models.js';
import {
  ACTIVE_USER_STATUS_REGEX,
  ADMIN_ROLES,
  HIERARCHY_ROLE_REGEX,
  HIERARCHY_ROLE_VALUES,
  isAdminRole,
  isLogisticOfficerRole,
  LOGISTIC_OFFICER_ROLE,
  normalizeRole
} from '../shared/roles.js';
import { resolveHierarchyScope } from '../lib/hierarchy.js';
import { matchesOfficerScope } from '../shared/hierarchy.js';
import { mergeOfficerRecords, isRemovedOfficerRosterEntry } from '../shared/officerIdentity.js';
import { getOfficerDirectoryRecords } from '../lib/officerDirectory.js';
import { getOfficerSalesTarget } from '../shared/officerSalesTargets.js';
import { getLogisticOfficerDepotId } from '../shared/depots.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method Not Allowed' });
  if (!await dbConnect()) return res.status(503).json({ error: 'MongoDB is not configured.' });
  const user = await authorize(req, res, [
    ...ADMIN_ROLES,
    ...HIERARCHY_ROLE_VALUES,
    LOGISTIC_OFFICER_ROLE
  ]);
  if (!user) return;

  try {
    const [directoryRecords, salesRecords, users] = await Promise.all([
      getOfficerDirectoryRecords(),
      SalesOfficer.find({}).sort({ slNo: 1 }).lean(),
      User.find({
        status: { $regex: ACTIVE_USER_STATUS_REGEX }
      })
        .select('name role officerId officerCode phone territory depotId assignedDepotId primaryDepotId logisticDepotId depotIds depot asmId rsmId')
        .lean()
    ]);

    const officers = mergeOfficerRecords([
      ...directoryRecords,
      ...salesRecords.filter((record) => !isRemovedOfficerRosterEntry(record)).map((record) => ({
        id: record.officerId,
        officerId: record.officerId,
        code: record.officerCode,
        officerCode: record.officerCode,
        name: record.officerName,
        officerName: record.officerName,
        phone: record.mobileNo,
        mobileNo: record.mobileNo
      })),
      ...users.filter((record) => (
        normalizeRole(record.role) === LOGISTIC_OFFICER_ROLE
        || HIERARCHY_ROLE_REGEX.test(normalizeRole(record.role))
      )).filter((record) => !isRemovedOfficerRosterEntry({
        ...record,
        designation: normalizeRole(record.role)
      })).map((record) => ({
        id: record.officerId || String(record._id),
        officerId: record.officerId,
        code: record.officerCode,
        officerCode: record.officerCode,
        name: record.name,
        phone: record.phone,
        designation: normalizeRole(record.role),
        territory: record.territory,
        role: normalizeRole(record.role),
        asmId: record.asmId ? String(record.asmId) : '',
        rsmId: record.rsmId ? String(record.rsmId) : '',
        depotId: record.depotId || '',
        assignedDepotId: record.assignedDepotId || '',
        primaryDepotId: record.primaryDepotId || '',
        logisticDepotId: record.logisticDepotId || '',
        depotIds: Array.isArray(record.depotIds) ? record.depotIds : [],
        depot: record.depot || '',
        userId: String(record._id),
        hierarchyUserId: String(record._id)
      }))
    ])
      .filter((officer) => officer.name)
      .filter((officer) => !isRemovedOfficerRosterEntry(officer))
      .map((officer) => ({
        ...officer,
        annualSalesTarget: getOfficerSalesTarget(officer, 'ALL')
      }));
    if (isAdminRole(user.role)) {
      return res.status(200).json(officers);
    }
    if (isLogisticOfficerRole(user.role)) {
      const depotId = getLogisticOfficerDepotId(user);
      return res.status(200).json(officers.filter((officer) => (
        !isLogisticOfficerRole(officer.role || officer.designation)
        && [
          officer.depotId,
          officer.assignedDepotId,
          officer.primaryDepotId,
          officer.logisticDepotId,
          ...(Array.isArray(officer.depotIds) ? officer.depotIds : []),
          typeof officer.depot === 'string' ? officer.depot : officer.depot?.id,
          officer.depot?.depotId
        ].some((value) => String(value || '').trim() === depotId)
      )));
    }
    const scope = await resolveHierarchyScope(user);
    return res.status(200).json(officers.filter((officer) => matchesOfficerScope({
      officerId: officer.id,
      officerCode: officer.code,
      officerName: officer.name
    }, scope)));
  } catch (error) {
    console.error('Officer lookup failed:', error);
    const unavailable = isMongoUnavailableError(error);
    return res.status(unavailable ? 503 : 500).json({
      error: unavailable
        ? 'Database is temporarily unavailable.'
        : 'অফিসারের তালিকা লোড করা যায়নি।'
    });
  }
}
