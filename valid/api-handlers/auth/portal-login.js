import {
  setPortalSessionCookie,
  verifyPortalCredentials
} from '../../lib/auth.js';

export default function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  try {
    if (!verifyPortalCredentials(req.body?.email, req.body?.password)) {
      return res.status(401).json({ error: 'ইমেইল অথবা পাসওয়ার্ড সঠিক নয়।' });
    }
    const email = String(process.env.PORTAL_ADMIN_EMAIL).trim().toLowerCase();
    setPortalSessionCookie(res, email);
    return res.status(200).json({
      user: {
        id: 'portal-admin',
        name: String(process.env.PORTAL_ADMIN_NAME || 'Platform Admin').trim(),
        email,
        role: 'PlatformAdmin',
        isPortalAdmin: true
      }
    });
  } catch (error) {
    console.error('Platform portal login failed:', error instanceof Error ? error.message : 'UnknownError');
    return res.status(503).json({ error: 'Platform administrator credentials are not configured.' });
  }
}
