import React from 'react';
import { toBn } from '../../utils/bengali';
import { getCompanyBranding } from '../../../shared/companyBranding';
import { useAgro } from '../../context/AgroContext';

export default function CompanyLetterhead({ className = '' }) {
  const { currentUser } = useAgro();
  const company = getCompanyBranding(currentUser);
  return (
    <div className={`invoice-print-company-row company-letterhead ${className}`.trim()}>
      <div className="invoice-print-company-group">
        {company.isDefaultCompany && <div className="invoice-print-logo invoice-print-logo-valid">
          <img src="/logos/valid-logo.png" alt="" className="brand-logo-image" />
        </div>}
        <div className="invoice-company-copy">
          <h1>{company.name}</h1>
          {company.secondaryName && <h2>{company.secondaryName}</h2>}
          <p>হেড অফিস: {toBn(company.address)}</p>
          <p>হটলাইন: {toBn(company.hotline)} • ঠিকানা: {toBn(company.hotlineAddress)}</p>
        </div>
        {company.isDefaultCompany && <div className="invoice-print-logo invoice-print-logo-mahananda">
          <img src="/logos/mahananda-logo-transparent.png" alt="" className="brand-logo-image" />
        </div>}
      </div>
    </div>
  );
}
