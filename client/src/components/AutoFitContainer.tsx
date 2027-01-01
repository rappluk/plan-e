import { type ReactNode, useLayoutEffect, useRef } from 'react';

export interface AutoFitContainerProps {
  children: ReactNode;
  className?: string;
  fitKey?: string | number;
  minScale?: number;
  onScaleChange?: (scale: number) => void;
}

/**
 * Automatically scales its inner content uniformly so that the entire layout
 * fits within the available container width and height without scrollbars or
 * clipped overflow.
 */
export function AutoFitContainer({
  children,
  className = '',
  fitKey,
  minScale = 0.15,
  onScaleChange,
}: AutoFitContainerProps) {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const lastReportedScaleRef = useRef<number | null>(null);
  const lastOuterSizeRef = useRef<{ cw: number; ch: number }>({ cw: -1, ch: -1 });
  const lastFitKeyRef = useRef<string | number | undefined>(undefined);
  const onScaleChangeRef = useRef(onScaleChange);
  onScaleChangeRef.current = onScaleChange;

  useLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;

    let cancelled = false;
    let rafId: number | null = null;
    const fitKeyChanged = lastFitKeyRef.current !== fitKey;
    lastFitKeyRef.current = fitKey;

    const fit = (force = false) => {
      if (cancelled) return;
      const cw = Math.round(outer.clientWidth);
      const ch = Math.round(outer.clientHeight);
      if (cw <= 0 || ch <= 0) return;

      if (
        !force &&
        Math.abs(cw - lastOuterSizeRef.current.cw) < 2 &&
        Math.abs(ch - lastOuterSizeRef.current.ch) < 2
      ) {
        return;
      }
      lastOuterSizeRef.current = { cw, ch };

      // Reset prior scale and height constraints before measuring natural overflow.
      inner.style.transform = 'none';
      inner.style.transformOrigin = 'top left';
      inner.style.height = 'auto';
      inner.style.minHeight = '0px';

      const fitsAt = (scale: number): boolean => {
        const vw = cw / scale;
        const vh = ch / scale;
        inner.style.width = `${vw}px`;
        return inner.scrollWidth <= vw + 1 && inner.scrollHeight <= vh + 1;
      };

      let bestScale = minScale;
      if (fitsAt(1)) {
        bestScale = 1;
      } else {
        let lo = minScale;
        let hi = 1;
        for (let i = 0; i < 10; i++) {
          const mid = (lo + hi) / 2;
          if (fitsAt(mid)) {
            bestScale = mid;
            lo = mid;
          } else {
            hi = mid;
          }
        }
      }

      const finalScale =
        bestScale >= 0.999 ? 1 : Math.max(minScale, Math.floor(bestScale * 1000) / 1000);

      if (
        lastReportedScaleRef.current === null ||
        Math.abs(finalScale - lastReportedScaleRef.current) > 0.01
      ) {
        lastReportedScaleRef.current = finalScale;
        onScaleChangeRef.current?.(finalScale);
      }

      const finalWidth = cw / finalScale;
      const finalHeight = ch / finalScale;

      inner.style.width = `${finalWidth}px`;
      inner.style.height = `${finalHeight}px`;
      inner.style.minHeight = `${finalHeight}px`;
      inner.style.transform = finalScale < 1 ? `scale(${finalScale})` : 'none';
      inner.style.transformOrigin = 'top left';
    };

    const scheduleFit = (force = false) => {
      if (cancelled) return;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        fit(force);
      });
    };

    fit(fitKeyChanged);

    const ro = new ResizeObserver(() => {
      scheduleFit(false);
    });
    ro.observe(outer);

    const handleLoad = (ev: Event) => {
      if (ev.target instanceof HTMLImageElement) {
        scheduleFit(true);
      }
    };
    inner.addEventListener('load', handleLoad, true);

    if (document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!cancelled) scheduleFit(true);
      });
    }

    return () => {
      cancelled = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      ro.disconnect();
      inner.removeEventListener('load', handleLoad, true);
    };
  }, [fitKey, minScale]);

  return (
    <div ref={outerRef} className="relative h-full w-full overflow-hidden">
      <div ref={innerRef} className={`box-border flex flex-col ${className}`}>
        {children}
      </div>
    </div>
  );
}
