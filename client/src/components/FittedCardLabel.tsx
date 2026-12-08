import { useLayoutEffect, useRef } from 'react';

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
  className?: string;
}

/**
 * Renders a card label constrained to at most 2 lines with locale-dependent
 * automatic hyphenation. Automatically reduces the font size whenever the
 * text wraps onto 2 lines or overflows the reserved label box so the parent
 * square card never stretches or clips its image.
 */
export function FittedCardLabel({
  text,
  lang = 'de',
  baseFontPx,
  minFontPx = 9,
  maxHeightPx,
  lineHeight = 1.15,
  className = '',
}: FittedCardLabelProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const wrapper = wrapperRef.current;
    const el = textRef.current;
    if (!wrapper || !el) return;

    let cancelled = false;

    const fit = () => {
      if (cancelled) return;
      const availableWidth = wrapper.clientWidth;
      if (availableWidth <= 0) return;

      // Temporarily lift line-clamp so scrollHeight reflects true wrapped height.
      el.style.display = 'block';
      el.style.setProperty('-webkit-line-clamp', 'unset');
      el.style.overflow = 'visible';
      el.style.lineHeight = String(lineHeight);
      el.style.fontSize = `${baseFontPx}px`;

      const singleLineThreshold = baseFontPx * lineHeight * 1.45;
      const fitsSingleLine =
        el.scrollHeight <= singleLineThreshold &&
        el.scrollWidth <= availableWidth + 1;

      let chosenPx = baseFontPx;

      if (!fitsSingleLine) {
        // Step down immediately when wrapping onto 2 lines, then shrink until it fits cleanly.
        let fs = Math.max(minFontPx, Math.floor(baseFontPx * 0.85 * 2) / 2);
        chosenPx = minFontPx;

        while (fs >= minFontPx) {
          el.style.fontSize = `${fs}px`;
          const maxAllowedHeight = Math.min(maxHeightPx + 1, fs * lineHeight * 2.25);
          if (
            el.scrollHeight <= maxAllowedHeight &&
            el.scrollWidth <= availableWidth + 1
          ) {
            chosenPx = fs;
            break;
          }
          fs = Math.round((fs - 0.5) * 10) / 10;
        }
      }

      el.style.fontSize = `${chosenPx}px`;
      el.style.display = '';
      el.style.removeProperty('-webkit-line-clamp');
      el.style.overflow = '';
    };

    fit();

    const ro = new ResizeObserver(() => {
      fit();
    });
    ro.observe(wrapper);

    if (document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!cancelled) fit();
      });
    }

    return () => {
      cancelled = true;
      ro.disconnect();
    };
  }, [text, lang, baseFontPx, minFontPx, maxHeightPx, lineHeight]);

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
        className={`card-label-hyphen line-clamp-2 w-full min-w-0 text-center ${className}`}
        style={{ fontSize: `${baseFontPx}px`, lineHeight }}
      >
        {text}
      </span>
    </div>
  );
}
