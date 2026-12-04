import { AdminDirectory } from './models.js';
import { isAdminRole, normalizeRole, normalizeUserStatus } from '../shared/roles.js';

export async function syncAdminDirectoryRecord(user, options = {}) {
  if (!user) return null;
  const accountId = String(user._id || user.accountId || user.id || '').trim();
  if (!accountId) throw new Error('Administrator account ID is required for directory sync.');
  if (!isAdminRole(user.role)) {
    return AdminDirectory.updateOne(
      { accountId },
      { $set: { status: 'inactive' } },
      options
    );
  }

  const values = {
    id: accountId,
    accountId,
    name: String(user.name || '').trim(),
    email: String(user.email || '').trim().toLowerCase(),
    role: normalizeRole(user.role),
    status: normalizeUserStatus(user.status) || 'pending',
    phone: String(user.phone || '').trim()
  };
  return AdminDirectory.findOneAndUpdate(
    { accountId },
    { $set: values },
    { ...options, upsert: true, new: true, runValidators: true }
  );
}
