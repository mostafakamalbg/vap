import {
  HEAD_OFFICE_ADDRESS,
  HOTLINE_ADDRESS,
  HOTLINE_NUMBER
} from './companyContact.js';
import {
  SARA_ERP_PWA_VERSION,
  VALID_AGRO_PWA_VERSION
} from './pwaManifest.js';

export const DEFAULT_COMPANY_NAME = 'ভ্যালিড এগ্রো প্রোডাক্ট লিমিটেড';
export const DEFAULT_COMPANY_SECONDARY_NAME = 'মহানন্দা এগ্রো ইন্ডাস্ট্রিজ';
export const PORTAL_NAME = import.meta.env?.VITE_PORTAL_NAME?.trim() || 'Sara ERP Business Management';

export function getCompanyBranding(company) {
  const companyData = company && typeof company === 'object' ? company : null;
  const companyId = String(companyData?.companyId || companyData?._id || '').trim();
  const companyName = String(companyData?.companyName || companyData?.name || '').trim();
  const isDefaultCompany = Boolean(companyData)
    && (companyId ? companyId === 'valid-agro' : !companyName);
  const name = String(
    companyName || (isDefaultCompany ? DEFAULT_COMPANY_NAME : PORTAL_NAME)
  ).trim();
  const shortName = String(
    companyData?.companyShortName || companyData?.shortName || name
  ).trim();
  const logoUrl = String(companyData?.companyLogoUrl || companyData?.logoUrl || '').trim();
  const defaultIconVersion = companyId && companyId !== 'valid-agro'
    ? SARA_ERP_PWA_VERSION
    : VALID_AGRO_PWA_VERSION;
  return {
    companyId: companyId || (isDefaultCompany ? 'valid-agro' : ''),
    name,
    shortName,
    displayName: isDefaultCompany ? 'Valid Agro Product Limited' : name,
    secondaryName: String(
      companyData?.companySecondaryName
        || companyData?.secondaryName
        || (isDefaultCompany ? DEFAULT_COMPANY_SECONDARY_NAME : '')
    ).trim(),
    tagline: String(companyData?.companyTagline || companyData?.tagline || '').trim(),
    logoUrl,
    iconVersion: String(
      companyData?.companyIconVersion
        || companyData?.iconVersion
        || companyData?.updatedAt
        || logoUrl
        || defaultIconVersion
    ).trim(),
    themeColor: /^#[0-9a-f]{6}$/i.test(String(companyData?.companyThemeColor || companyData?.themeColor || ''))
      ? String(companyData?.companyThemeColor || companyData?.themeColor)
      : isDefaultCompany ? '#f8fafc' : '#065f46',
    address: String(
      companyData?.companyAddress || companyData?.address || (isDefaultCompany ? HEAD_OFFICE_ADDRESS : '')
    ).trim(),
    hotline: String(
      companyData?.companyHotline || companyData?.hotline || (isDefaultCompany ? HOTLINE_NUMBER : '')
    ).trim(),
    hotlineAddress: String(
      companyData?.companyHotlineAddress
        || companyData?.hotlineAddress
        || (isDefaultCompany ? HOTLINE_ADDRESS : '')
    ).trim(),
    isDefaultCompany
  };
}
