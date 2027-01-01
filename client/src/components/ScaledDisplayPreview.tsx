import { useLayoutEffect, useRef, useState } from 'react';
import {
  DisplayViewRenderer,
  type DisplayViewRendererProps,
} from './DisplayViewRenderer';

const LANDSCAPE_VIRTUAL_WIDTH = 1280;
const LANDSCAPE_VIRTUAL_HEIGHT = 720;
const PORTRAIT_VIRTUAL_WIDTH = 720;
const PORTRAIT_VIRTUAL_HEIGHT = 1280;

export const PREVIEW_HARDWARE_PRESETS = [
  { id: 'tv_16_9', labelKey: 'viewCustomizer.hwTv169', fallbackLabel: '16:9 TV', width: 1920, height: 1080 },
  { id: 'tablet_4_3', labelKey: 'viewCustomizer.hwTablet43', fallbackLabel: '4:3 Tablet', width: 1024, height: 768 },
  { id: 'portrait_9_16', labelKey: 'viewCustomizer.hwPortrait916', fallbackLabel: 'Hochformat', width: 768, height: 1024 },
  { id: 'strip_21_9', labelKey: 'viewCustomizer.hwStrip219', fallbackLabel: 'Breitbild', width: 1440, height: 540 },
] as const;

export interface ScaledDisplayPreviewProps
  extends Omit<DisplayViewRendererProps, 'isPreview'> {
  /** Whether the preview bezel represents a portrait tablet (9:16) or landscape TV (16:9). */
  isPortrait: boolean;
  /** Optional explicit virtual display width overriding portrait/landscape defaults. */
  virtualWidth?: number;
  /** Optional explicit virtual display height overriding portrait/landscape defaults. */
  virtualHeight?: number;
  /** Reports the AutoFitContainer scale factor whenever it changes meaningfully. */
  onContentScaleChange?: (scale: number) => void;
  /** Currently selected block ID for preview click-to-select highlighting. */
  selectedBlockId?: string | null;
  /** Callback fired when a block is clicked in the preview. */
  onSelectBlock?: (blockId: string) => void;
}

/**
 * Renders `DisplayViewRenderer` at an authentic virtual display resolution
 * (1280×720 landscape, 720×1280 portrait, or custom hardware dimensions) and
 * scales the entire screen (header + AutoFitContainer body) uniformly to fit
 * the preview bezel.
 * This ensures viewport breakpoints (`sm:`, `xl:`), header proportions, and
 * typography in the admin preview match real wall TVs and tablets 1:1.
 */
export function ScaledDisplayPreview({
  isPortrait,
  virtualWidth: virtualWidthProp,
  virtualHeight: virtualHeightProp,
  onContentScaleChange,
  selectedBlockId,
  onSelectBlock,
  ...rendererProps
}: ScaledDisplayPreviewProps) {
  const outerRef = useRef<HTMLDivElement>(null);
  const virtualWidth =
    virtualWidthProp ??
    (isPortrait ? PORTRAIT_VIRTUAL_WIDTH : LANDSCAPE_VIRTUAL_WIDTH);
  const virtualHeight =
    virtualHeightProp ??
    (isPortrait ? PORTRAIT_VIRTUAL_HEIGHT : LANDSCAPE_VIRTUAL_HEIGHT);

  const [scale, setScale] = useState<number>(0.4);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  useLayoutEffect(() => {
    const outer = outerRef.current;
    if (!outer) return;

    let rafId: number | null = null;

    const update = () => {
      const cw = Math.round(outer.clientWidth);
      const ch = Math.round(outer.clientHeight);
      if (cw <= 0 || ch <= 0) return;
      const nextScale = Math.min(cw / virtualWidth, ch / virtualHeight);
      const safeScale = Number.isFinite(nextScale) && nextScale > 0 ? nextScale : 0.4;
      const nextX = Math.max(0, (cw - virtualWidth * safeScale) / 2);
      const nextY = Math.max(0, (ch - virtualHeight * safeScale) / 2);

      setScale((prev) => (Math.abs(safeScale - prev) < 0.002 ? prev : safeScale));
      setOffset((prev) =>
        Math.abs(nextX - prev.x) < 1 && Math.abs(nextY - prev.y) < 1
          ? prev
          : { x: nextX, y: nextY }
      );
    };

    update();
    const ro = new ResizeObserver(() => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        update();
      });
    });
    ro.observe(outer);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [virtualWidth, virtualHeight]);

  return (
    <div ref={outerRef} className="relative h-full w-full overflow-hidden bg-[#F3EDE2]">
      <div
        style={{
          width: `${virtualWidth}px`,
          height: `${virtualHeight}px`,
          transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
          transformOrigin: 'top left',
        }}
        className="absolute top-0 left-0 overflow-hidden"
      >
        <DisplayViewRenderer
          {...rendererProps}
          isPreview={true}
          onContentScaleChange={onContentScaleChange}
          selectedBlockId={selectedBlockId}
          onSelectBlock={onSelectBlock}
        />
      </div>
    </div>
  );
}
