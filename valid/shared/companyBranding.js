import {
  HEAD_OFFICE_ADDRESS,
  HOTLINE_ADDRESS,
  HOTLINE_NUMBER
} from './companyContact.js';

export const DEFAULT_COMPANY_NAME = 'ভ্যালিড এগ্রো প্রোডাক্ট লিমিটেড';
export const DEFAULT_COMPANY_SECONDARY_NAME = 'মহানন্দা এগ্রো ইন্ডাস্ট্রিজ';
export const PORTAL_NAME = import.meta.env?.VITE_PORTAL_NAME?.trim() || 'Sara ERP Business Management';

export function getCompanyBranding(company) {
  const companyData = company && typeof company === 'object' ? company : null;
  const companyId = String(companyData?.companyId || '').trim();
  const isDefaultCompany = Boolean(companyData)
    && (companyId ? companyId === 'valid-agro' : !String(companyData?.companyName || '').trim());
  const name = String(
    companyData?.companyName || (isDefaultCompany ? DEFAULT_COMPANY_NAME : PORTAL_NAME)
  ).trim();
  return {
    name,
    displayName: isDefaultCompany ? 'Valid Agro Product Limited' : name,
    secondaryName: String(
      companyData?.companySecondaryName
        || (isDefaultCompany ? DEFAULT_COMPANY_SECONDARY_NAME : '')
    ).trim(),
    tagline: String(companyData?.companyTagline || '').trim(),
    logoUrl: String(companyData?.companyLogoUrl || '').trim(),
    address: String(companyData?.companyAddress || (isDefaultCompany ? HEAD_OFFICE_ADDRESS : '')).trim(),
    hotline: String(companyData?.companyHotline || (isDefaultCompany ? HOTLINE_NUMBER : '')).trim(),
    hotlineAddress: String(
      companyData?.companyHotlineAddress || (isDefaultCompany ? HOTLINE_ADDRESS : '')
    ).trim(),
    isDefaultCompany
  };
}
