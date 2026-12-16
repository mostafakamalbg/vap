import {
  authorizePortalAdmin,
  clearPortalSessionCookie
} from '../../lib/auth.js';

export default function handler(req, res) {
  if (req.method === 'POST') {
    clearPortalSessionCookie(res);
    return res.status(200).json({ message: 'Platform session ended.' });
  }
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method Not Allowed' });
  const user = authorizePortalAdmin(req, res);
  if (!user) return;
  return res.status(200).json({ user });
}
