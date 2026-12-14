import { useEffect, useState } from 'react';
import { DEFAULT_COMPANY_SETTINGS, normalizeCompanySettings } from '../../shared/companySettings';
import { readJsonResponse } from '../utils/api';

export default function useCompanySettings(companyId) {
  const [settings, setSettings] = useState(DEFAULT_COMPANY_SETTINGS);
  const [loading, setLoading] = useState(Boolean(companyId));
  const [error, setError] = useState('');

  useEffect(() => {
    if (!companyId) {
      setSettings(DEFAULT_COMPANY_SETTINGS);
      setLoading(false);
      return undefined;
    }
    let active = true;
    setLoading(true);
    fetch('/api/company-settings')
      .then(readJsonResponse)
      .then((result) => {
        if (active) {
          setSettings(normalizeCompanySettings(result));
          setError('');
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'কোম্পানির সেটিংস লোড করা যায়নি।');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [companyId]);

  return { settings, loading, error };
}
