import { isFosolSurokkhaHost, isPlatformPortalHost } from './domains.js';

export const NEUTRAL_FAVICON = 'data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2064%2064%22%3E%3Crect%20width%3D%2264%22%20height%3D%2264%22%20rx%3D%2216%22%20fill%3D%22%230f766e%22%2F%3E%3Cpath%20d%3D%22M32%2010c-1%2016-8%2022-18%2025%2012%201%2017%207%2018%2019%202-12%208-18%2019-19-11-3-17-9-19-25Z%22%20fill%3D%22%23fff%22%2F%3E%3C%2Fsvg%3E';

let activeIconSource = '';
let activeIconVersion = 0;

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
  const configuredLogo = String(branding?.logoUrl || branding?.companyLogoUrl || '').trim();

  if (configuredLogo && !isSaraFavicon(configuredLogo)) return configuredLogo;
  if (isMohananda) return '/logos/mahananda-logo.png';
  if (isValidAgro) return '/logos/favicon.png';
  return NEUTRAL_FAVICON;
}

function getVersionedIconHref(source, version) {
  if (source.startsWith('data:')) return source;
  const iconUrl = new URL(source, `${window.location.origin}/`);
  iconUrl.searchParams.set('v', String(version));
  return iconUrl.href;
}

export function applyDocumentBranding({ title, favicon }) {
  if (typeof title === 'string' && title.trim()) document.title = title.trim();
  if (typeof favicon !== 'string' || !favicon.trim()) return;

  const iconSource = favicon.trim();
  if (iconSource !== activeIconSource) {
    activeIconSource = iconSource;
    activeIconVersion = Math.max(Date.now(), activeIconVersion + 1);
  }

  let versionedHref;
  try {
    versionedHref = getVersionedIconHref(iconSource, activeIconVersion);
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
    return { title: 'Sara ERP Business Management', favicon: '/Sara-erp-favicon.png' };
  }
  const host = String(hostname || '').toLowerCase();
  if (/mohananda|mahananda/.test(host)) {
    return { title: 'Mohananda', favicon: '/logos/mahananda-logo.png' };
  }
  if (/valid[-]?agro/.test(host)) {
    return { title: 'Valid Agro Product Limited', favicon: '/logos/favicon.png' };
  }
  return { title: 'Business Management', favicon: NEUTRAL_FAVICON };
}
