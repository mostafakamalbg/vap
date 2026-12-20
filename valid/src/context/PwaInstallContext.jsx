import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

const PWA_INSTALLED_KEY = 'valid_agro_pwa_installed_v1';
const PwaInstallContext = createContext(null);

function isStandaloneDisplayMode() {
  return window.matchMedia?.('(display-mode: standalone)').matches === true
    || window.navigator.standalone === true;
}

function hasStoredInstallState() {
  try {
    return window.localStorage.getItem(PWA_INSTALLED_KEY) === 'true';
  } catch (error) {
    console.warn('PWA installation state could not be read:', error instanceof Error ? error.name : 'UnknownError');
    return false;
  }
}

function rememberInstallation() {
  try {
    window.localStorage.setItem(PWA_INSTALLED_KEY, 'true');
  } catch (error) {
    console.warn('PWA installation state could not be stored:', error instanceof Error ? error.name : 'UnknownError');
  }
}

function isAppInstalled() {
  return isStandaloneDisplayMode() || hasStoredInstallState();
}

export function PwaInstallProvider({ children }) {
  const [installed, setInstalled] = useState(isAppInstalled);
  const [promptEvent, setPromptEvent] = useState(null);
  const [instructionsTarget, setInstructionsTarget] = useState('');
  const [promptError, setPromptError] = useState('');

  useEffect(() => {
    const handleBeforeInstallPrompt = (event) => {
      event.preventDefault();
      if (isAppInstalled()) {
        setInstalled(true);
        return;
      }
      setPromptEvent(event);
    };
    const handleAppInstalled = () => {
      rememberInstallation();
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
  }, []);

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
        rememberInstallation();
        setInstalled(true);
        setInstructionsTarget('');
      }
    } catch (error) {
      console.error('PWA installation prompt could not be opened:', error);
      setPromptError('ইনস্টল প্রম্পট খোলা যায়নি। নিচের নির্দেশনা অনুসরণ করুন।');
      setInstructionsTarget(target);
    }
  }, [installed, promptEvent]);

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
