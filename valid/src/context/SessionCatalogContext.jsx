import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { INVOICE_SESSIONS, mergeSessionOptions } from '../../shared/sessions';
import { readJsonResponse } from '../utils/api';
import { useAgro } from './AgroContext';

const SessionCatalogContext = createContext(null);
const defaultSessions = mergeSessionOptions(INVOICE_SESSIONS);

export function SessionCatalogProvider({ children }) {
  const { currentUser } = useAgro();
  const [sessions, setSessions] = useState(defaultSessions);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    if (!currentUser) {
      setSessions(defaultSessions);
      setError('');
      return () => { cancelled = true; };
    }

    fetch('/api/sessions', { cache: 'no-store' })
      .then(readJsonResponse)
      .then((records) => {
        if (!Array.isArray(records)) throw new Error('সেশনের তালিকা সঠিকভাবে পাওয়া যায়নি।');
        if (!cancelled) {
          setSessions(mergeSessionOptions(records, defaultSessions));
          setError('');
        }
      })
      .catch((requestError) => {
        if (!cancelled) setError(requestError.message);
      });

    return () => { cancelled = true; };
  }, [currentUser?.id, refreshKey]);

  const addSession = async ({ sessionCode, label }) => {
    const response = await fetch('/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionCode, label })
    });
    const saved = await readJsonResponse(response);
    setSessions((current) => mergeSessionOptions(current, [saved]));
    setError('');
    return saved;
  };

  const refreshSessions = () => setRefreshKey((key) => key + 1);
  const value = useMemo(() => ({
    sessions,
    error,
    addSession,
    refreshSessions
  }), [sessions, error]);

  return (
    <SessionCatalogContext.Provider value={value}>
      {children}
    </SessionCatalogContext.Provider>
  );
}

export function useSessionCatalog() {
  const value = useContext(SessionCatalogContext);
  if (!value) throw new Error('useSessionCatalog must be used within SessionCatalogProvider');
  return value;
}
