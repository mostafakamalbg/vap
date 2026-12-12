import dbConnect from '../lib/mongodb.js';
import { authorize } from '../lib/auth.js';
import { PresenceSession, User } from '../lib/models.js';
import { SUPER_ADMIN_ROLE } from '../shared/roles.js';
import { isRemovedOfficerRosterEntry } from '../shared/officerIdentity.js';

const ONLINE_WINDOW_MS = 90 * 1000;
const MAX_HEARTBEAT_INCREMENT_MS = 45 * 1000;

function currentDateKey(now) {
  return now.toISOString().slice(0, 10);
}

export default async function handler(req, res) {
  if (!['GET', 'POST'].includes(req.method)) return res.status(405).json({ error: 'Method Not Allowed' });
  if (!await dbConnect()) return res.status(503).json({ error: 'MongoDB is not configured.' });
  const user = await authorize(
    req,
    res,
    req.method === 'GET' ? [SUPER_ADMIN_ROLE] : null
  );
  if (!user) return;

  try {
    if (req.method === 'POST') {
      const now = new Date();
      const action = String(req.body?.action || 'heartbeat');
      const record = await PresenceSession.findOne({ userId: String(user._id) }).lean();

      if (action === 'offline') {
        await PresenceSession.updateOne(
          { userId: String(user._id) },
          { $set: { status: 'offline', lastActiveAt: now } },
          { upsert: true }
        );
        return res.status(200).json({ status: 'offline', lastActiveAt: now });
      }

      const previousHeartbeat = record?.lastHeartbeatAt ? new Date(record.lastHeartbeatAt).valueOf() : 0;
      const elapsedMs = previousHeartbeat
        ? Math.min(Math.max(0, now.valueOf() - previousHeartbeat), MAX_HEARTBEAT_INCREMENT_MS)
        : 0;
      const dateKey = currentDateKey(now);
      const todayDurationMs = record?.todayKey === dateKey
        ? (Number(record.todayDurationMs) || 0) + elapsedMs
        : elapsedMs;

      await PresenceSession.updateOne(
        { userId: String(user._id) },
        {
          $set: {
            status: 'online',
            lastActiveAt: now,
            lastHeartbeatAt: now,
            todayKey: dateKey,
            todayDurationMs
          },
          $inc: { activeDurationMs: elapsedMs }
        },
        { upsert: true }
      );
      return res.status(200).json({ status: 'online', lastActiveAt: now });
    }

    const now = Date.now();
    const presence = await PresenceSession.find({})
      .select('userId lastActiveAt activeDurationMs todayDurationMs todayKey status')
      .sort({ lastActiveAt: -1 })
      .lean();
    const userIds = presence.map((entry) => entry.userId);
    const users = userIds.length
      ? await User.find({ _id: { $in: userIds } })
        .select('name role officerCode')
        .lean()
      : [];
    const usersById = new Map(users.map((entry) => [String(entry._id), entry]));

    return res.status(200).json(presence
      .filter((entry) => !isRemovedOfficerRosterEntry({
        ...usersById.get(entry.userId),
        code: usersById.get(entry.userId)?.officerCode
      }))
      .map((entry) => ({
      userId: entry.userId,
      name: usersById.get(entry.userId)?.name || 'অজানা ব্যবহারকারী',
      role: usersById.get(entry.userId)?.role || '',
      officerCode: usersById.get(entry.userId)?.officerCode || '',
      lastActiveAt: entry.lastActiveAt,
      activeDurationMs: Number(entry.activeDurationMs) || 0,
      todayDurationMs: entry.todayKey === currentDateKey(new Date(now))
        ? (Number(entry.todayDurationMs) || 0)
        : 0,
      status: entry.status === 'online'
        && entry.lastActiveAt
        && now - new Date(entry.lastActiveAt).valueOf() <= ONLINE_WINDOW_MS
        ? 'online'
        : 'offline'
    })));
  } catch (error) {
    console.error('Presence request failed:', error);
    return res.status(500).json({ error: 'সক্রিয় ব্যবহারকারীর তথ্য লোড করা যায়নি।' });
  }
}
