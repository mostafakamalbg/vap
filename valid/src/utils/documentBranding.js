import { isFosolSurokkhaHost, isPlatformPortalHost } from './domains.js';
import {
  PWA_ICON_VERSION,
  SARA_ERP_PWA_VERSION
} from '../../shared/pwaManifest.js';

export const NEUTRAL_FAVICON = 'data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2064%2064%22%3E%3Crect%20width%3D%2264%22%20height%3D%2264%22%20rx%3D%2216%22%20fill%3D%22%230f766e%22%2F%3E%3Cpath%20d%3D%22M32%2010c-1%2016-8%2022-18%2025%2012%201%2017%207%2018%2019%202-12%208-18%2019-19-11-3-17-9-19-25Z%22%20fill%3D%22%23fff%22%2F%3E%3C%2Fsvg%3E';

let activeIconSource = '';
let activeBrandIconVersion = '';
let activeIconCacheVersion = '';

function isSaraFavicon(source) {
  return /(?:sara-erp-favicon|saraerp)/i.test(source);
}

export function resolveFavicon(hostname, branding) {
  const host = String(hostname || '').trim().toLowerCase().replace(/\.$/, '');
  if (isFosolSurokkhaHost(host)) return '/fosol-surokkha/favicon.svg';
  if (isPlatformPortalHost(host)) return '/Sara-erp-favicon.png';

  const name = String(branding?.name || branding?.companyName || '').toLowerCase();
  const isMohananda = /mohananda|mahananda|মহানন্দা|মোহানন্দা/.test(host)
    || /mohananda|mahananda|মহানন্দা|মোহানন্দা/.test(name);
  const isValidAgro = branding?.isDefaultCompany
    || /valid[-]?agro/.test(host);
  if (/^(?:www\.)?valid-agro\.vercel\.app$/.test(host)) {
    return '/logos/valid-agro-app-192.png';
  }
  const configuredLogo = String(branding?.logoUrl || branding?.companyLogoUrl || '').trim();

  if (configuredLogo && !isSaraFavicon(configuredLogo)) return configuredLogo;
  if (isMohananda) return '/logos/mahananda-logo.png';
  if (isValidAgro) return '/logos/valid-agro-app-192.png';
  return NEUTRAL_FAVICON;
}

export function resolveManifestHref(branding, hostname = '') {
  const host = String(
    hostname || (typeof window !== 'undefined' ? window.location.hostname : '')
  ).trim().toLowerCase();
  if (isPlatformPortalHost(host)) {
    return `/sara-erp-manifest.webmanifest?v=${SARA_ERP_PWA_VERSION}`;
  }
  const companyId = String(branding?.companyId || '').trim();
  if (!companyId) return `/manifest.webmanifest?v=${PWA_ICON_VERSION}`;
  const query = new URLSearchParams({
    company: companyId,
    v: String(branding?.iconVersion || PWA_ICON_VERSION)
  });
  return `/api/manifest?${query.toString()}`;
}

export function getVersionedAssetHref(source, version = PWA_ICON_VERSION) {
  if (source.startsWith('data:')) return source;
  const iconUrl = new URL(source, `${window.location.origin}/`);
  if (!['http:', 'https:'].includes(iconUrl.protocol)) {
    throw new Error('Favicon URL must use HTTP or HTTPS.');
  }
  iconUrl.searchParams.set('v', String(version));
  return iconUrl.href;
}

function setMetaContent(name, content) {
  let meta = document.head.querySelector(`meta[name="${name}"]`);
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = name;
    document.head.appendChild(meta);
  }
  meta.content = content;
}

export function applyDocumentBranding({
  title,
  shortName,
  favicon,
  manifest,
  themeColor,
  iconVersion
}) {
  if (typeof title === 'string' && title.trim()) document.title = title.trim();
  if (typeof title === 'string' && title.trim()) {
    setMetaContent('apple-mobile-web-app-title', String(shortName || title).trim());
  }
  if (/^#[0-9a-f]{6}$/i.test(String(themeColor || ''))) {
    setMetaContent('theme-color', themeColor);
  }
  if (typeof manifest === 'string' && manifest.trim()) {
    let manifestLink = document.head.querySelector('link[rel="manifest"]');
    if (!manifestLink) {
      manifestLink = document.createElement('link');
      manifestLink.rel = 'manifest';
      document.head.appendChild(manifestLink);
    }
    manifestLink.href = manifest.trim();
  }
  if (typeof favicon !== 'string' || !favicon.trim()) return;

  const iconSource = favicon.trim();
  const brandIconVersion = String(iconVersion || '').trim();
  if (iconSource !== activeIconSource || brandIconVersion !== activeBrandIconVersion) {
    activeIconSource = iconSource;
    activeBrandIconVersion = brandIconVersion;
    activeIconCacheVersion = brandIconVersion
      || String(Math.max(Date.now(), Number(activeIconCacheVersion) + 1));
  }

  let versionedHref;
  try {
    versionedHref = getVersionedAssetHref(iconSource, activeIconCacheVersion);
  } catch (error) {
    console.error('Tenant favicon URL is invalid:', error instanceof Error ? error.message : 'UnknownError');
    versionedHref = NEUTRAL_FAVICON;
  }

  [
    ['icon', 'image/png'],
    ['shortcut icon', 'image/png'],
    ['apple-touch-icon', 'image/png']
  ].forEach(([rel, type]) => {
    let link = document.head.querySelector(`link[rel="${rel}"]`);
    if (!link) {
      link = document.createElement('link');
      link.rel = rel;
      document.head.appendChild(link);
    }
    link.href = versionedHref;
    if (!iconSource.startsWith('data:')) link.type = type;
    else link.removeAttribute('type');
  });
}

export function getInitialDocumentBranding(hostname) {
  if (isFosolSurokkhaHost(hostname)) {
    return {
      title: 'ফসল সুরক্ষা | কৃষি জ্ঞান ও নিরাপদ পরামর্শ',
      favicon: '/fosol-surokkha/favicon.svg'
    };
  }
  if (isPlatformPortalHost(hostname)) {
    return {
      title: 'Sara ERP Business Management',
      favicon: '/Sara-erp-favicon.png',
      manifest: `/sara-erp-manifest.webmanifest?v=${SARA_ERP_PWA_VERSION}`
    };
  }
  const host = String(hostname || '').toLowerCase();
  if (/mohananda|mahananda/.test(host)) {
    return { title: 'Mohananda', favicon: '/logos/mahananda-logo.png' };
  }
  if (/valid[-]?agro/.test(host)) {
    return {
      title: 'ভ্যালিড এগ্রো প্রোডাক্ট লিমিটেড',
      favicon: '/logos/valid-agro-app-192.png',
      manifest: `/manifest.webmanifest?v=${PWA_ICON_VERSION}`
    };
  }
  return {
    title: 'Business Management',
    favicon: NEUTRAL_FAVICON,
    manifest: `/manifest.webmanifest?v=${PWA_ICON_VERSION}`
  };
}
