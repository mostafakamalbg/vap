import { User } from './models.js';
import { createHierarchyScope } from '../shared/hierarchy.js';
import {
  ACTIVE_USER_STATUS_REGEX,
  HIERARCHY_ROLE_REGEX,
  isAdminRole
} from '../shared/roles.js';

export async function resolveHierarchyScope(user) {
  if (!user) throw new Error('A signed-in user is required to resolve hierarchy access.');
  if (isAdminRole(user.role)) {
    return createHierarchyScope(user, []);
  }
  const users = await User.find({
    role: { $regex: HIERARCHY_ROLE_REGEX },
    status: { $regex: ACTIVE_USER_STATUS_REGEX }
  }).select('_id role officerId officerCode name territory rsmId asmId').lean();
  return createHierarchyScope(user, users);
}
