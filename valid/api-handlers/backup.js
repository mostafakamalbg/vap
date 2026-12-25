export default async function handler(req, res) {
  if (!['PUT', 'POST'].includes(req.method)) {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  return res.status(403).json({
    error: 'Zero Destructive Operations: backup restore, factory reset, and stock recalculation are disabled.'
  });
}
