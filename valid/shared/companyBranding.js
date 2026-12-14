import {
  HEAD_OFFICE_ADDRESS,
  HOTLINE_ADDRESS,
  HOTLINE_NUMBER
} from './companyContact.js';

export const DEFAULT_COMPANY_NAME = 'ভ্যালিড এগ্রো প্রোডাক্ট লিমিটেড';
export const DEFAULT_COMPANY_SECONDARY_NAME = 'মহানন্দা এগ্রো ইন্ডাস্ট্রিজ';

export function getCompanyBranding(company = {}) {
  const isDefaultCompany = !String(company.companyName || '').trim();
  return {
    name: String(company.companyName || DEFAULT_COMPANY_NAME).trim(),
    displayName: isDefaultCompany
      ? 'Valid Agro Product Limited'
      : String(company.companyName || '').trim(),
    secondaryName: String(
      company.companySecondaryName
        || (isDefaultCompany ? DEFAULT_COMPANY_SECONDARY_NAME : '')
    ).trim(),
    address: String(company.companyAddress || HEAD_OFFICE_ADDRESS).trim(),
    hotline: String(company.companyHotline || HOTLINE_NUMBER).trim(),
    hotlineAddress: String(company.companyHotlineAddress || HOTLINE_ADDRESS).trim(),
    isDefaultCompany
  };
}
