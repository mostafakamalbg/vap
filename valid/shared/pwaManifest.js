export const PWA_ICON_VERSION = 'pwa-icons-v2';

const STATIC_ICONS = [
  {
    src: `/logos/sara-erp-app-192.png?v=${PWA_ICON_VERSION}`,
    sizes: '192x192',
    type: 'image/png',
    purpose: 'any'
  },
  {
    src: `/logos/sara-erp-app-192.png?v=${PWA_ICON_VERSION}`,
    sizes: '192x192',
    type: 'image/png',
    purpose: 'maskable'
  },
  {
    src: `/logos/sara-erp-app-512.png?v=${PWA_ICON_VERSION}`,
    sizes: '512x512',
    type: 'image/png',
    purpose: 'any'
  },
  {
    src: `/logos/sara-erp-app-512.png?v=${PWA_ICON_VERSION}`,
    sizes: '512x512',
    type: 'image/png',
    purpose: 'maskable'
  }
];

function getVersionedLogoUrl(logoUrl, version) {
  try {
    const url = new URL(logoUrl);
    if (url.protocol !== 'https:' || url.username || url.password) return '';
    url.searchParams.set('v', version);
    return url.href;
  } catch {
    return '';
  }
}

export function buildCompanyManifest({
  companyId = '',
  name = '',
  shortName = '',
  description = '',
  logoUrl = '',
  themeColor = '',
  iconVersion = ''
} = {}) {
  const appName = String(name || 'Valid Agro').trim().slice(0, 160) || 'Valid Agro';
  const appShortName = String(shortName || appName).trim().slice(0, 24) || appName.slice(0, 24);
  const color = /^#[0-9a-f]{6}$/i.test(String(themeColor)) ? themeColor : '#065f46';
  const version = String(iconVersion || PWA_ICON_VERSION).trim() || PWA_ICON_VERSION;
  const companyLogo = getVersionedLogoUrl(String(logoUrl || '').trim(), version);
  const icons = companyLogo
    ? [{ src: companyLogo, purpose: 'any' }, ...STATIC_ICONS]
    : STATIC_ICONS;
  const appId = String(companyId || '').trim();

  return {
    name: appName,
    short_name: appShortName,
    description: String(description || appName).trim(),
    id: appId ? `/?company=${encodeURIComponent(appId)}` : '/',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#f8fafc',
    theme_color: color,
    icons
  };
}
