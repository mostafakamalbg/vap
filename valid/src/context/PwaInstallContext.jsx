import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAgro } from './AgroContext';

const PWA_INSTALLED_KEY = 'valid_agro_pwa_installed_v1';
const PWA_INSTALLED_KEY_PREFIX = 'valid_agro_pwa_installed_v2_';
const PwaInstallContext = createContext(null);

function isStandaloneDisplayMode() {
  return window.matchMedia?.('(display-mode: standalone)').matches === true
    || window.navigator.standalone === true;
}

function getInstallStorageKey(companyId) {
  return `${PWA_INSTALLED_KEY_PREFIX}${encodeURIComponent(companyId || 'valid-agro')}`;
}

function hasStoredInstallState(companyId) {
  try {
    return window.localStorage.getItem(getInstallStorageKey(companyId)) === 'true'
      || (companyId === 'valid-agro' && window.localStorage.getItem(PWA_INSTALLED_KEY) === 'true');
  } catch (error) {
    console.warn('PWA installation state could not be read:', error instanceof Error ? error.name : 'UnknownError');
    return false;
  }
}

function rememberInstallation(companyId) {
  try {
    window.localStorage.setItem(getInstallStorageKey(companyId), 'true');
  } catch (error) {
    console.warn('PWA installation state could not be stored:', error instanceof Error ? error.name : 'UnknownError');
  }
}

function isAppInstalled(companyId) {
  return isStandaloneDisplayMode() || hasStoredInstallState(companyId);
}

export function PwaInstallProvider({ children }) {
  const { currentUser, tenantBranding } = useAgro();
  const companyId = String(currentUser?.companyId || tenantBranding?.companyId || 'valid-agro');
  const [installed, setInstalled] = useState(() => isAppInstalled(companyId));
  const [promptEvent, setPromptEvent] = useState(null);
  const [instructionsTarget, setInstructionsTarget] = useState('');
  const [promptError, setPromptError] = useState('');

  useEffect(() => {
    setInstalled(isAppInstalled(companyId));
    setPromptEvent(null);
    const handleBeforeInstallPrompt = (event) => {
      event.preventDefault();
      if (isAppInstalled(companyId)) {
        setInstalled(true);
        return;
      }
      setPromptEvent(event);
    };
    const handleAppInstalled = () => {
      rememberInstallation(companyId);
      setInstalled(true);
      setPromptEvent(null);
      setInstructionsTarget('');
    };
    const syncStandaloneState = () => {
      if (isStandaloneDisplayMode()) {
        rememberInstallation();
        setInstalled(true);
      }
    };
    const displayMode = window.matchMedia?.('(display-mode: standalone)');

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('pageshow', syncStandaloneState);
    document.addEventListener('visibilitychange', syncStandaloneState);
    if (displayMode?.addEventListener) {
      displayMode.addEventListener('change', syncStandaloneState);
    } else {
      displayMode?.addListener?.(syncStandaloneState);
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('pageshow', syncStandaloneState);
      document.removeEventListener('visibilitychange', syncStandaloneState);
      if (displayMode?.removeEventListener) {
        displayMode.removeEventListener('change', syncStandaloneState);
      } else {
        displayMode?.removeListener?.(syncStandaloneState);
      }
    };
  }, [companyId]);

  const requestInstall = useCallback(async (target) => {
    setPromptError('');
    if (installed) return;
    if (!promptEvent) {
      setInstructionsTarget(target);
      return;
    }

    const installEvent = promptEvent;
    setPromptEvent(null);
    try {
      await installEvent.prompt();
      const choice = await installEvent.userChoice;
      if (choice?.outcome === 'accepted') {
        rememberInstallation(companyId);
        setInstalled(true);
        setInstructionsTarget('');
      }
    } catch (error) {
      console.error('PWA installation prompt could not be opened:', error);
      setPromptError('ইনস্টল প্রম্পট খোলা যায়নি। নিচের নির্দেশনা অনুসরণ করুন।');
      setInstructionsTarget(target);
    }
  }, [companyId, installed, promptEvent]);

  const dismissInstructions = useCallback(() => {
    setInstructionsTarget('');
    setPromptError('');
  }, []);

  const value = useMemo(() => ({
    installed,
    instructionsTarget,
    promptError,
    requestInstall,
    dismissInstructions
  }), [installed, instructionsTarget, promptError, requestInstall, dismissInstructions]);

  return (
    <PwaInstallContext.Provider value={value}>
      {children}
    </PwaInstallContext.Provider>
  );
}

export function usePwaInstall() {
  const context = useContext(PwaInstallContext);
  if (!context) throw new Error('usePwaInstall must be used within PwaInstallProvider.');
  return context;
}
