import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
  prompt(): Promise<void>;
}

interface NavigatorWithStandalone extends Navigator {
  standalone?: boolean;
}

function checkIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia('(display-mode: standalone)').matches) return true;
  if (window.matchMedia('(display-mode: fullscreen)').matches) return true;
  return (navigator as NavigatorWithStandalone).standalone === true;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
let initialized = false;

function notifyListeners() {
  for (const fn of listeners) {
    fn();
  }
}

function ensureGlobalListeners() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    notifyListeners();
  });
}

export function usePwaInstallPrompt() {
  ensureGlobalListeners();

  const [, setTick] = useState(0);
  const [isStandalone, setIsStandalone] = useState<boolean>(() => checkIsStandalone());

  useEffect(() => {
    const refresh = () => {
      setIsStandalone(checkIsStandalone());
      setTick((n) => n + 1);
    };
    listeners.add(refresh);

    const standaloneMq = window.matchMedia('(display-mode: standalone)');
    const fullscreenMq = window.matchMedia('(display-mode: fullscreen)');
    standaloneMq.addEventListener?.('change', refresh);
    fullscreenMq.addEventListener?.('change', refresh);

    return () => {
      listeners.delete(refresh);
      standaloneMq.removeEventListener?.('change', refresh);
      fullscreenMq.removeEventListener?.('change', refresh);
    };
  }, []);

  const promptInstall = useCallback(async (): Promise<boolean> => {
    if (!deferredPrompt) return false;
    const promptEvent = deferredPrompt;
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      deferredPrompt = null;
      notifyListeners();
      return choice.outcome === 'accepted';
    } catch {
      return false;
    }
  }, []);

  return {
    isStandalone,
    canInstall: !isStandalone && deferredPrompt !== null,
    promptInstall,
  };
}
