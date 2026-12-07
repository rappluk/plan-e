import { useEffect, useRef } from 'react';

interface UseDisplayKioskOptions {
  displayId: string;
  displayName?: string | null;
}

interface NavigatorWithStandalone extends Navigator {
  standalone?: boolean;
}

function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia('(display-mode: standalone)').matches) return true;
  if (window.matchMedia('(display-mode: fullscreen)').matches) return true;
  return (navigator as NavigatorWithStandalone).standalone === true;
}

export function useDisplayKiosk({ displayId, displayName }: UseDisplayKioskOptions): void {
  const sentinelRef = useRef<WakeLockSentinel | null>(null);

  // Sync manifest link, document title, and iOS Home Screen title to this specific display
  useEffect(() => {
    const manifestLink = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    const prevManifestHref = manifestLink?.getAttribute('href') ?? null;
    if (manifestLink) {
      manifestLink.setAttribute(
        'href',
        `/api/displays/${encodeURIComponent(displayId)}/manifest.webmanifest`
      );
    }

    const prevTitle = document.title;
    const cleanName = displayName?.trim() || '';
    document.title = cleanName ? `${cleanName} – Plan E` : 'Plan E';

    const appleTitleMeta = document.querySelector<HTMLMetaElement>(
      'meta[name="apple-mobile-web-app-title"]'
    );
    const prevAppleTitle = appleTitleMeta?.getAttribute('content') ?? null;
    if (appleTitleMeta) {
      appleTitleMeta.setAttribute('content', cleanName || 'Plan E');
    }

    return () => {
      if (manifestLink && prevManifestHref !== null) {
        manifestLink.setAttribute('href', prevManifestHref);
      }
      document.title = prevTitle;
      if (appleTitleMeta && prevAppleTitle !== null) {
        appleTitleMeta.setAttribute('content', prevAppleTitle);
      }
    };
  }, [displayId, displayName]);

  // Automatic Screen Wake Lock with visibilitychange & interaction re-acquire
  useEffect(() => {
    let unmounted = false;
    let requesting = false;

    const acquireWakeLock = async () => {
      if (unmounted || requesting) return;
      if (!('wakeLock' in navigator) || !navigator.wakeLock?.request) return;
      if (sentinelRef.current && !sentinelRef.current.released) return;
      if (document.visibilityState !== 'visible') return;

      requesting = true;
      try {
        const sentinel = await navigator.wakeLock.request('screen');
        if (unmounted) {
          void sentinel.release().catch(() => {});
          return;
        }
        sentinelRef.current = sentinel;
        sentinel.addEventListener('release', () => {
          if (sentinelRef.current === sentinel) {
            sentinelRef.current = null;
          }
        });
      } catch {
        // Silently ignore if browser blocks Wake Lock until user gesture or unsupported
      } finally {
        requesting = false;
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void acquireWakeLock();
      }
    };

    const handleInteraction = () => {
      if (!sentinelRef.current || sentinelRef.current.released) {
        void acquireWakeLock();
      }
    };

    void acquireWakeLock();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pointerdown', handleInteraction, { passive: true });
    window.addEventListener('keydown', handleInteraction, { passive: true });

    return () => {
      unmounted = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pointerdown', handleInteraction);
      window.removeEventListener('keydown', handleInteraction);
      const current = sentinelRef.current;
      sentinelRef.current = null;
      if (current && !current.released) {
        void current.release().catch(() => {});
      }
    };
  }, []);

  // Gesture-assisted Fullscreen when opened in a regular browser (skipped in standalone PWA)
  useEffect(() => {
    if (isStandalonePwa()) return;
    const rootEl = document.documentElement;
    if (typeof rootEl.requestFullscreen !== 'function') return;

    const handlePointerDown = () => {
      if (document.fullscreenElement) return;
      try {
        const result = rootEl.requestFullscreen();
        if (result && typeof result.catch === 'function') {
          result.catch(() => {});
        }
      } catch {
        // Silently ignore if browser blocks fullscreen
      }
    };

    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
    };
  }, []);
}
