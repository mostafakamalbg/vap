const configuredPortalHost = String(import.meta.env?.VITE_MAIN_APP_DOMAIN || 'agro-erp-portal.vercel.app')
  .trim()
  .toLowerCase()
  .replace(/^https?:\/\//, '')
  .split('/')[0]
  .split(':')[0];

export function isPlatformPortalHost(hostname = window.location.hostname) {
  const normalizedHost = String(hostname || '').trim().toLowerCase().replace(/\.$/, '');
  return normalizedHost === configuredPortalHost || normalizedHost === 'saraerp.vercel.app';
}

export function isSaraErpLandingHost(hostname = window.location.hostname) {
  const normalizedHost = String(hostname || '').trim().toLowerCase().replace(/\.$/, '');
  return normalizedHost === 'saraerp.vercel.app';
}
