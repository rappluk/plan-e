import { useLayoutEffect, useRef, useState } from 'react';
import {
  DisplayViewRenderer,
  type DisplayViewRendererProps,
} from './DisplayViewRenderer';

const LANDSCAPE_VIRTUAL_WIDTH = 1280;
const LANDSCAPE_VIRTUAL_HEIGHT = 720;
const PORTRAIT_VIRTUAL_WIDTH = 720;
const PORTRAIT_VIRTUAL_HEIGHT = 1280;

export interface ScaledDisplayPreviewProps
  extends Omit<DisplayViewRendererProps, 'isPreview'> {
  /** Whether the preview bezel represents a portrait tablet (9:16) or landscape TV (16:9). */
  isPortrait: boolean;
}

/**
 * Renders `DisplayViewRenderer` at an authentic virtual display resolution
 * (1280×720 landscape or 720×1280 portrait) and scales the entire screen
 * (header + AutoFitContainer body) uniformly to fit the preview bezel.
 * This ensures viewport breakpoints (`sm:`, `xl:`), header proportions, and
 * typography in the admin preview match real wall TVs and tablets 1:1.
 */
export function ScaledDisplayPreview({
  isPortrait,
  ...rendererProps
}: ScaledDisplayPreviewProps) {
  const outerRef = useRef<HTMLDivElement>(null);
  const virtualWidth = isPortrait
    ? PORTRAIT_VIRTUAL_WIDTH
    : LANDSCAPE_VIRTUAL_WIDTH;
  const virtualHeight = isPortrait
    ? PORTRAIT_VIRTUAL_HEIGHT
    : LANDSCAPE_VIRTUAL_HEIGHT;

  const [scale, setScale] = useState<number>(0.4);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  useLayoutEffect(() => {
    const outer = outerRef.current;
    if (!outer) return;

    const update = () => {
      const cw = outer.clientWidth;
      const ch = outer.clientHeight;
      if (cw <= 0 || ch <= 0) return;
      const nextScale = Math.min(cw / virtualWidth, ch / virtualHeight);
      const safeScale = Number.isFinite(nextScale) && nextScale > 0 ? nextScale : 0.4;
      setScale(safeScale);
      setOffset({
        x: Math.max(0, (cw - virtualWidth * safeScale) / 2),
        y: Math.max(0, (ch - virtualHeight * safeScale) / 2),
      });
    };

    update();
    const ro = new ResizeObserver(update);
    ro.observe(outer);
    return () => ro.disconnect();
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
        <DisplayViewRenderer {...rendererProps} isPreview={true} />
      </div>
    </div>
  );
}
