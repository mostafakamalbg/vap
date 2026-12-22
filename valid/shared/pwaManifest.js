export const VALID_AGRO_PWA_VERSION = 'valid-pwa-v3';
export const SARA_ERP_PWA_VERSION = 'sara-pwa-v3';
export const PWA_ICON_VERSION = VALID_AGRO_PWA_VERSION;

const VALID_AGRO_ICONS = [
  {
    src: `/logos/valid-agro-app-192.png?v=${VALID_AGRO_PWA_VERSION}`,
    sizes: '192x192',
    type: 'image/png',
    purpose: 'any'
  },
  {
    src: `/logos/valid-agro-app-192.png?v=${VALID_AGRO_PWA_VERSION}`,
    sizes: '192x192',
    type: 'image/png',
    purpose: 'maskable'
  },
  {
    src: `/logos/valid-agro-app-512.png?v=${VALID_AGRO_PWA_VERSION}`,
    sizes: '512x512',
    type: 'image/png',
    purpose: 'any'
  },
  {
    src: `/logos/valid-agro-app-512.png?v=${VALID_AGRO_PWA_VERSION}`,
    sizes: '512x512',
    type: 'image/png',
    purpose: 'maskable'
  }
];

const SARA_ERP_ICONS = [
  {
    src: `/logos/sara-erp-app-192.png?v=${SARA_ERP_PWA_VERSION}`,
    sizes: '192x192',
    type: 'image/png',
    purpose: 'any'
  },
  {
    src: `/logos/sara-erp-app-192.png?v=${SARA_ERP_PWA_VERSION}`,
    sizes: '192x192',
    type: 'image/png',
    purpose: 'maskable'
  },
  {
    src: `/logos/sara-erp-app-512.png?v=${SARA_ERP_PWA_VERSION}`,
    sizes: '512x512',
    type: 'image/png',
    purpose: 'any'
  },
  {
    src: `/logos/sara-erp-app-512.png?v=${SARA_ERP_PWA_VERSION}`,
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
  iconVersion = '',
  iconBrand = ''
} = {}) {
  const defaultCompanyName = 'ভ্যালিড এগ্রো প্রোডাক্ট লিমিটেড';
  const defaultCompanyShortName = 'ভ্যালিড এগ্রো';
  const appName = String(name || defaultCompanyName).trim().slice(0, 160) || defaultCompanyName;
  const appShortName = String(shortName || (name ? appName : defaultCompanyShortName))
    .trim()
    .slice(0, 24) || defaultCompanyShortName;
  const appId = String(companyId || '').trim();
  const isSaraBrand = iconBrand === 'sara-erp'
    || (iconBrand !== 'valid-agro' && appId && appId !== 'valid-agro');
  const color = /^#[0-9a-f]{6}$/i.test(String(themeColor))
    ? themeColor
    : isSaraBrand ? '#065f46' : '#f8fafc';
  const version = String(iconVersion || PWA_ICON_VERSION).trim() || PWA_ICON_VERSION;
  const companyLogo = getVersionedLogoUrl(String(logoUrl || '').trim(), version);
  const staticIcons = isSaraBrand ? SARA_ERP_ICONS : VALID_AGRO_ICONS;
  const icons = companyLogo
    ? [{ src: companyLogo, purpose: 'any' }, ...staticIcons]
    : staticIcons;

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
