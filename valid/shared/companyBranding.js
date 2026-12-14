import {
  HEAD_OFFICE_ADDRESS,
  HOTLINE_ADDRESS,
  HOTLINE_NUMBER
} from './companyContact.js';

export const DEFAULT_COMPANY_NAME = 'ভ্যালিড এগ্রো প্রোডাক্ট লিমিটেড';
export const DEFAULT_COMPANY_SECONDARY_NAME = 'মহানন্দা এগ্রো ইন্ডাস্ট্রিজ';

export function getCompanyBranding(company) {
  const companyData = company && typeof company === 'object' ? company : null;
  const isDefaultCompany = Boolean(companyData)
    && !String(companyData?.companyName || '').trim();
  const name = String(
    companyData?.companyName || (companyData ? DEFAULT_COMPANY_NAME : 'Agro ERP Portal')
  ).trim();
  return {
    name,
    displayName: isDefaultCompany ? 'Valid Agro Product Limited' : name,
    secondaryName: String(
      companyData?.companySecondaryName
        || (isDefaultCompany ? DEFAULT_COMPANY_SECONDARY_NAME : '')
    ).trim(),
    address: String(companyData?.companyAddress || HEAD_OFFICE_ADDRESS).trim(),
    hotline: String(companyData?.companyHotline || HOTLINE_NUMBER).trim(),
    hotlineAddress: String(companyData?.companyHotlineAddress || HOTLINE_ADDRESS).trim(),
    isDefaultCompany
  };
}
