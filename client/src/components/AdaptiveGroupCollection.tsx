import {
  computeAdaptiveGroupLayout,
  type GroupCardMetrics,
} from '@plan-e/shared';
import {
  type ReactNode,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

export interface AdaptiveGroupItem {
  key: string;
  node: ReactNode;
}

export interface AdaptiveGroupCollectionProps {
  /** Ordered list of group cards to display */
  items: AdaptiveGroupItem[];
  /**
   * When true, fills both the width and height of its `flex-1` parent container
   * without inflating parent scroll dimensions (compatible with AutoFitContainer).
   * When false, fits to container width and sizes its own height automatically.
   */
  fillHeight?: boolean;
  /** Base horizontal gap between adjacent cards in unscaled CSS px */
  gapX?: number;
  /** Base vertical gap between wrapped rows in unscaled CSS px */
  gapY?: number;
  /** Minimum uniform scale factor */
  minScale?: number;
  /** Maximum uniform scale factor */
  maxScale?: number;
  /** Scale threshold below which wrapping is actively favored */
  comfortScale?: number;
  /** Target minimum readable scale in auto-height mode before wrapping */
  autoWrapTargetScale?: number;
  /**
   * Minimum height floor (in CSS px) reserved when `fillHeight` is true so
   * outer `AutoFitContainer` still knows how much vertical room the slot needs
   * on very short viewports.
   */
  minHeightFloorPx?: number;
  /** Signature string that triggers re-measurement when card content changes */
  layoutKey?: string;
  /** Cross-axis alignment of cards within each horizontal row (defaults to 'stretch') */
  rowAlign?: 'start' | 'center' | 'stretch';
}

function rowsEqual(a: number[][], b: number[][]): boolean {
  if (a.length !== b.length) return false;
  for (let r = 0; r < a.length; r++) {
    if (a[r].length !== b[r].length) return false;
    for (let c = 0; c < a[r].length; c++) {
      if (a[r][c] !== b[r][c]) return false;
    }
  }
  return true;
}

/**
 * Displays a collection of read-only group cards with economical, sane spacing
 * and uniform scaling across every card. Keeps groups in a single horizontal
 * row when comfortably readable and automatically wraps into balanced rows when
 * many groups would otherwise become cramped while vertical space is available.
 */
export function AdaptiveGroupCollection({
  items,
  fillHeight = true,
  gapX = 112,
  gapY = 84,
  minScale = 0.2,
  maxScale = 1.25,
  comfortScale = 0.65,
  autoWrapTargetScale = 0.65,
  minHeightFloorPx = 190,
  layoutKey = '',
  rowAlign = 'stretch',
}: AdaptiveGroupCollectionProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const lastSizeRef = useRef<{ w: number; h: number }>({ w: -1, h: -1 });

  const [rowIndices, setRowIndices] = useState<number[][]>(() =>
    items.length > 0 ? [items.map((_, i) => i)] : []
  );
  const [isReady, setIsReady] = useState(false);

  const itemCount = items.length;
  // Always keep rendered row indices aligned with current `itemCount`.
  const validRows = useMemo(() => {
    if (itemCount === 0) return [];
    const seen = new Set<number>();
    const clean: number[][] = [];
    for (const row of rowIndices) {
      const filtered = row.filter(
        (idx) => idx >= 0 && idx < itemCount && !seen.has(idx)
      );
      for (const idx of filtered) seen.add(idx);
      if (filtered.length > 0) clean.push(filtered);
    }
    if (seen.size !== itemCount) {
      return [Array.from({ length: itemCount }, (_, i) => i)];
    }
    return clean;
  }, [itemCount, rowIndices]);

  const itemKeysSignature = items.map((item) => item.key).join('|');

  useLayoutEffect(() => {
    const container = containerRef.current;
    const stage = stageRef.current;
    if (!container || !stage || itemCount === 0) return;

    let cancelled = false;
    lastSizeRef.current = { w: -1, h: -1 };

    const measureAndApply = (force = false) => {
      if (cancelled) return;
      const cw = container.clientWidth;
      const ch = fillHeight ? container.clientHeight : null;
      if (cw <= 0) return;
      if (fillHeight && (ch === null || ch <= 0)) return;

      const roundedW = Math.round(cw);
      const roundedH = ch !== null ? Math.round(ch) : -1;
      if (
        !force &&
        roundedW === lastSizeRef.current.w &&
        (!fillHeight || roundedH === lastSizeRef.current.h)
      ) {
        return;
      }
      lastSizeRef.current = { w: roundedW, h: roundedH };

      const cardEls = stage.querySelectorAll<HTMLElement>(
        '[data-adaptive-card-idx]'
      );
      if (cardEls.length !== itemCount) return;

      const measured = new Array<GroupCardMetrics>(itemCount);
      for (let i = 0; i < cardEls.length; i++) {
        const el = cardEls[i];
        const idx = Number(el.dataset.adaptiveCardIdx);
        if (!Number.isInteger(idx) || idx < 0 || idx >= itemCount) return;
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        if (w <= 0 || h <= 0) return;
        measured[idx] = { width: w, height: h };
      }

      const layout = computeAdaptiveGroupLayout({
        items: measured,
        containerWidth: cw,
        containerHeight: ch,
        gapX,
        gapY,
        minScale,
        maxScale,
        comfortScale,
        autoWrapTargetScale,
      });

      if (!rowsEqual(layout.rows, validRows)) {
        setRowIndices(layout.rows);
        return;
      }

      const actualW = Math.max(layout.contentWidth, stage.offsetWidth);
      const actualH = Math.max(layout.contentHeight, stage.offsetHeight);
      const safeW = Math.max(1, cw - 2);
      const safeH = ch !== null ? Math.max(1, ch - 2) : Number.POSITIVE_INFINITY;
      const exactScale = Math.min(
        layout.scale,
        safeW / Math.max(1, actualW),
        safeH / Math.max(1, actualH)
      );
      const finalScale = Math.max(
        minScale,
        Math.floor(exactScale * 1000) / 1000
      );
      const scaledW = actualW * finalScale;
      const scaledH = actualH * finalScale;

      const offsetX = Math.max(0, (cw - scaledW) / 2);
      const offsetY =
        fillHeight && ch !== null ? Math.max(0, (ch - scaledH) / 2) : 0;

      stage.style.transformOrigin = 'top left';
      stage.style.transform = `translate3d(${offsetX}px, ${offsetY}px, 0) scale(${finalScale})`;

      if (!fillHeight) {
        container.style.height = `${Math.ceil(scaledH)}px`;
      }
      setIsReady(true);
    };

    measureAndApply(true);

    const ro = new ResizeObserver(() => {
      measureAndApply(false);
    });
    ro.observe(container);

    const handleLoad = (ev: Event) => {
      if (ev.target instanceof HTMLImageElement) {
        measureAndApply(true);
      }
    };
    stage.addEventListener('load', handleLoad, true);

    if (document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!cancelled) measureAndApply(true);
      });
    }

    return () => {
      cancelled = true;
      ro.disconnect();
      stage.removeEventListener('load', handleLoad, true);
    };
  }, [
    itemCount,
    itemKeysSignature,
    validRows,
    fillHeight,
    gapX,
    gapY,
    minScale,
    maxScale,
    comfortScale,
    autoWrapTargetScale,
    layoutKey,
  ]);

  if (items.length === 0) return null;

  return (
    <div
      ref={containerRef}
      className={
        fillHeight
          ? 'relative min-h-0 min-w-0 w-full flex-1 overflow-hidden'
          : 'relative min-w-0 w-full overflow-hidden'
      }
      style={fillHeight ? { minHeight: `${minHeightFloorPx}px` } : undefined}
    >
      <div
        ref={stageRef}
        className={`absolute top-0 left-0 flex flex-col items-center ${
          isReady ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          width: 'max-content',
          gap: `${gapY}px`,
        }}
      >
        {validRows.map((row, rowIdx) => (
          <div
            key={row.map((idx) => items[idx]?.key ?? idx).join('-')}
            className={`flex flex-nowrap justify-center ${
              rowAlign === 'center'
                ? 'items-center'
                : rowAlign === 'start'
                  ? 'items-start'
                  : 'items-stretch'
            }`}
            style={{ gap: `${gapX}px` }}
          >
            {row.map((itemIdx) => {
              const item = items[itemIdx];
              if (!item) return null;
              return (
                <div
                  key={item.key}
                  data-adaptive-card-idx={itemIdx}
                  className={
                    rowAlign === 'stretch'
                      ? 'flex shrink-0 flex-col [&>*]:h-full [&>*]:justify-center'
                      : 'shrink-0'
                  }
                >
                  {item.node}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
