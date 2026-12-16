const configuredPortalHost = String(import.meta.env?.VITE_MAIN_APP_DOMAIN || 'agro-erp-portal.vercel.app')
  .trim()
  .toLowerCase()
  .replace(/^https?:\/\//, '')
  .split('/')[0]
  .split(':')[0];
const fosolSurokkhaHosts = new Set([
  'fosolsurokkha.vercel.app',
  'www.fosolsurokkha.vercel.app'
]);

function normalizeHostname(hostname) {
  return String(hostname || '').trim().toLowerCase().replace(/\.$/, '');
}

export function isFosolSurokkhaHost(hostname = window.location.hostname) {
  return fosolSurokkhaHosts.has(normalizeHostname(hostname));
}

export function isPlatformPortalHost(hostname = window.location.hostname) {
  const normalizedHost = normalizeHostname(hostname);
  return normalizedHost === configuredPortalHost || normalizedHost === 'saraerp.vercel.app';
}

export function isSaraErpLandingHost(hostname = window.location.hostname) {
  const normalizedHost = normalizeHostname(hostname);
  return normalizedHost === 'saraerp.vercel.app';
}
