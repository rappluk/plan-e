import { memo, useLayoutEffect, useRef } from 'react';

export interface FittedCardLabelProps {
  text: string;
  lang?: string;
  /** Default single-line font size in CSS px */
  baseFontPx: number;
  /** Minimum font size in CSS px when wrapped to 2 lines */
  minFontPx?: number;
  /** Maximum height of the reserved label box in CSS px */
  maxHeightPx: number;
  /** Unitless line-height ratio (default 1.15) */
  lineHeight?: number;
  /** Maximum number of visible lines (default 2) */
  maxLines?: number;
  className?: string;
}

interface FitCacheEntry {
  fontSize: number;
  singleLineNoWrap: boolean;
}

const FIT_CACHE_MAX = 500;
const FIT_CACHE = new Map<string, FitCacheEntry>();

const fontReadySubscribers = new Set<() => void>();
let fontReadyListenerAttached = false;

function subscribeFontsReady(cb: () => void): () => void {
  if (typeof document === 'undefined' || !document.fonts || document.fonts.status === 'loaded') {
    return () => {};
  }
  fontReadySubscribers.add(cb);
  if (!fontReadyListenerAttached) {
    fontReadyListenerAttached = true;
    void document.fonts.ready.then(() => {
      FIT_CACHE.clear();
      for (const subscriber of fontReadySubscribers) {
        subscriber();
      }
      fontReadySubscribers.clear();
    });
  }
  return () => {
    fontReadySubscribers.delete(cb);
  };
}

function setFitCache(key: string, value: FitCacheEntry): void {
  if (FIT_CACHE.size >= FIT_CACHE_MAX) {
    const oldestKey = FIT_CACHE.keys().next().value;
    if (oldestKey !== undefined) {
      FIT_CACHE.delete(oldestKey);
    }
  }
  FIT_CACHE.set(key, value);
}

/**
 * Renders a card label constrained to at most 2 lines with locale-dependent
 * automatic hyphenation. Automatically reduces the font size whenever the
 * text wraps onto 2 lines or overflows the reserved label box so the parent
 * square card never stretches or clips its image.
 */
export const FittedCardLabel = memo(function FittedCardLabel({
  text,
  lang = 'de',
  baseFontPx,
  minFontPx = 9,
  maxHeightPx,
  lineHeight = 1.15,
  maxLines = 2,
  className = '',
}: FittedCardLabelProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const lastWidthRef = useRef<number>(-1);

  useLayoutEffect(() => {
    const wrapper = wrapperRef.current;
    const el = textRef.current;
    if (!wrapper || !el) return;

    let cancelled = false;
    lastWidthRef.current = -1;

    const fit = (knownWidth?: number, forceRefit = false) => {
      if (cancelled) return;
      const roundedWidth = Math.round(knownWidth ?? wrapper.clientWidth);
      if (roundedWidth <= 0) return;
      if (!forceRefit && roundedWidth === lastWidthRef.current) return;
      lastWidthRef.current = roundedWidth;

      const cacheKey = `${text}|${lang}|${baseFontPx}|${minFontPx}|${maxHeightPx}|${lineHeight}|${maxLines}|${roundedWidth}`;
      const cached = FIT_CACHE.get(cacheKey);
      if (cached !== undefined) {
        el.style.fontSize = `${cached.fontSize}px`;
        if (cached.singleLineNoWrap) {
          el.style.whiteSpace = 'nowrap';
          el.style.hyphens = 'none';
          el.style.setProperty('-webkit-hyphens', 'none');
        } else {
          el.style.whiteSpace = '';
          el.style.hyphens = '';
          el.style.removeProperty('-webkit-hyphens');
        }
        return;
      }

      // Temporarily lift line-clamp so scrollHeight reflects true wrapped height.
      el.style.display = 'block';
      el.style.setProperty('-webkit-line-clamp', 'unset');
      el.style.overflow = 'visible';
      el.style.whiteSpace = '';
      el.style.hyphens = '';
      el.style.removeProperty('-webkit-hyphens');
      el.style.lineHeight = String(lineHeight);
      el.style.fontSize = `${baseFontPx}px`;

      const singleLineThreshold = baseFontPx * lineHeight * 1.45;
      const fitsSingleLine =
        el.scrollHeight <= singleLineThreshold &&
        el.scrollWidth <= roundedWidth + 1;

      let chosenPx = baseFontPx;
      let singleLineNoWrap = false;

      if (!fitsSingleLine) {
        const isSingleWord = !/\s/.test(text.trim());
        // For long compound words (e.g. "Schubkarrenrennen"), prefer a mild
        // single-line step-down (>= 72% baseFontPx) over awkward mid-word orphan breaks.
        if (isSingleWord) {
          const singleFloor = Math.max(minFontPx, Math.ceil(baseFontPx * 0.72 * 2) / 2);
          el.style.whiteSpace = 'nowrap';
          el.style.hyphens = 'none';
          el.style.setProperty('-webkit-hyphens', 'none');
          let lowSingle = Math.round(singleFloor * 2);
          let highSingle = Math.round(baseFontPx * 2) - 1;
          let bestSingle = -1;
          while (lowSingle <= highSingle) {
            const mid = Math.floor((lowSingle + highSingle) / 2);
            const fs = mid / 2;
            el.style.fontSize = `${fs}px`;
            if (el.scrollWidth <= roundedWidth + 1) {
              bestSingle = mid;
              lowSingle = mid + 1;
            } else {
              highSingle = mid - 1;
            }
          }
          if (bestSingle !== -1) {
            chosenPx = bestSingle / 2;
            singleLineNoWrap = true;
          } else {
            el.style.whiteSpace = '';
            el.style.hyphens = '';
            el.style.removeProperty('-webkit-hyphens');
          }
        }
      }

      if (!fitsSingleLine && !singleLineNoWrap) {
        // Step down immediately when wrapping onto 2 lines, then binary-search the 0.5px grid.
        const maxStepFs = Math.max(minFontPx, Math.floor(baseFontPx * 0.85 * 2) / 2);
        const minUnits = Math.round(minFontPx * 2);
        const maxUnits = Math.round(maxStepFs * 2);

        let low = minUnits;
        let high = maxUnits;
        let bestUnits = minUnits;

        while (low <= high) {
          const mid = Math.floor((low + high) / 2);
          const fs = mid / 2;
          el.style.fontSize = `${fs}px`;
          const maxAllowedHeight = Math.min(maxHeightPx + 1, fs * lineHeight * (maxLines + 0.25));
          if (
            el.scrollHeight <= maxAllowedHeight &&
            el.scrollWidth <= roundedWidth + 1
          ) {
            bestUnits = mid;
            low = mid + 1;
          } else {
            high = mid - 1;
          }
        }

        chosenPx = bestUnits / 2;
      }

      setFitCache(cacheKey, { fontSize: chosenPx, singleLineNoWrap });
      el.style.fontSize = `${chosenPx}px`;
      if (singleLineNoWrap) {
        el.style.whiteSpace = 'nowrap';
        el.style.hyphens = 'none';
        el.style.setProperty('-webkit-hyphens', 'none');
      } else {
        el.style.whiteSpace = '';
        el.style.hyphens = '';
        el.style.removeProperty('-webkit-hyphens');
      }
      el.style.display = '';
      if (maxLines === 2) {
        el.style.removeProperty('-webkit-line-clamp');
      } else {
        el.style.setProperty('-webkit-line-clamp', String(maxLines));
      }
      el.style.overflow = '';
    };

    fit();

    const ro = new ResizeObserver((entries) => {
      const entryWidth = entries[0]?.contentRect.width;
      fit(entryWidth);
    });
    ro.observe(wrapper);

    const unsubscribeFonts = subscribeFontsReady(() => {
      fit(undefined, true);
    });

    return () => {
      cancelled = true;
      ro.disconnect();
      unsubscribeFonts();
    };
  }, [text, lang, baseFontPx, minFontPx, maxHeightPx, lineHeight, maxLines]);

  return (
    <div
      ref={wrapperRef}
      lang={lang}
      className="flex w-full min-w-0 shrink-0 items-center justify-center overflow-hidden"
      style={{ height: `${maxHeightPx}px` }}
    >
      <span
        ref={textRef}
        lang={lang}
        className={`card-label-hyphen w-full min-w-0 pb-[2px] text-center ${
          maxLines === 2 ? 'line-clamp-2' : 'overflow-hidden'
        } ${className}`}
        style={{
          fontSize: `${baseFontPx}px`,
          lineHeight,
          ...(maxLines !== 2
            ? {
                display: '-webkit-box',
                WebkitBoxOrient: 'vertical',
                WebkitLineClamp: maxLines,
              }
            : {}),
        }}
      >
        {text}
      </span>
    </div>
  );
});
