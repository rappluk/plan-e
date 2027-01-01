import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

interface ScrollMetrics {
  scrollable: boolean;
  thumbTop: number;
  thumbHeight: number;
  scrollPercent: number;
}

const EMPTY_METRICS: ScrollMetrics = {
  scrollable: false,
  thumbTop: 0,
  thumbHeight: 0,
  scrollPercent: 0,
};

const MIN_THUMB_HEIGHT = 28;

/**
 * Vertical scroll container that suppresses flaky OS overlay scrollbars and
 * renders a prominent, interactive, always-visible custom scrollbar whenever
 * its content overflows.
 */
export function AlwaysVisibleScrollArea({
  children,
  className = '',
  viewportClassName = '',
  resetKey,
  scrollbarSize = 'md',
  reserveGutter = true,
}: {
  children: ReactNode;
  className?: string;
  viewportClassName?: string;
  resetKey?: string | number;
  scrollbarSize?: 'sm' | 'md' | 'lg';
  reserveGutter?: boolean;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    startY: number;
    startScrollTop: number;
  } | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const [metrics, setMetrics] = useState<ScrollMetrics>(EMPTY_METRICS);

  const measure = useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const { scrollTop, scrollHeight, clientHeight } = viewport;
    const maxScroll = scrollHeight - clientHeight;

    if (maxScroll <= 1 || clientHeight <= 0) {
      setMetrics((prev) => (prev.scrollable ? EMPTY_METRICS : prev));
      return;
    }

    const trackHeight = trackRef.current?.clientHeight ?? Math.max(0, clientHeight - 12);
    if (trackHeight <= 0) {
      setMetrics({
        scrollable: true,
        thumbTop: 0,
        thumbHeight: MIN_THUMB_HEIGHT,
        scrollPercent: 0,
      });
      return;
    }

    const thumbHeight = Math.min(
      trackHeight,
      Math.max(MIN_THUMB_HEIGHT, Math.round((clientHeight / scrollHeight) * trackHeight))
    );
    const maxThumbTop = Math.max(0, trackHeight - thumbHeight);
    const scrollRatio = Math.min(1, Math.max(0, scrollTop / maxScroll));
    const thumbTop = Math.round(scrollRatio * maxThumbTop);
    const scrollPercent = Math.round(scrollRatio * 100);

    setMetrics((prev) => {
      if (
        prev.scrollable &&
        prev.thumbTop === thumbTop &&
        prev.thumbHeight === thumbHeight &&
        prev.scrollPercent === scrollPercent
      ) {
        return prev;
      }
      return { scrollable: true, thumbTop, thumbHeight, scrollPercent };
    });
  }, []);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (viewport && resetKey !== undefined) {
      viewport.scrollTop = 0;
    }
    measure();
    const rafId = window.requestAnimationFrame(() => measure());
    return () => window.cancelAnimationFrame(rafId);
  }, [measure, resetKey]);

  useEffect(() => {
    const viewport = viewportRef.current;
    const content = contentRef.current;
    if (!viewport || !content) return;

    measure();
    if (typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(() => measure());
    observer.observe(viewport);
    observer.observe(content);
    return () => observer.disconnect();
  }, [measure]);

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, []);

  const scheduleMeasure = useCallback(() => {
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      measure();
    });
  }, [measure]);

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const viewport = viewportRef.current;
    const track = trackRef.current;
    if (!viewport || !track) return;

    const maxScroll = viewport.scrollHeight - viewport.clientHeight;
    if (maxScroll <= 1) return;

    const trackRect = track.getBoundingClientRect();
    const clickY = e.clientY - trackRect.top;
    const maxThumbTop = Math.max(1, trackRect.height - metrics.thumbHeight);
    const targetThumbTop = Math.min(
      maxThumbTop,
      Math.max(0, clickY - metrics.thumbHeight / 2)
    );
    viewport.scrollTop = (targetThumbTop / maxThumbTop) * maxScroll;
    measure();
  };

  const handleThumbPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    const viewport = viewportRef.current;
    if (!viewport) return;

    dragStateRef.current = {
      startY: e.clientY,
      startScrollTop: viewport.scrollTop,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleThumbPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    const viewport = viewportRef.current;
    const track = trackRef.current;
    if (!drag || !viewport || !track) return;

    const maxScroll = viewport.scrollHeight - viewport.clientHeight;
    const maxThumbTop = Math.max(1, track.clientHeight - metrics.thumbHeight);
    if (maxScroll <= 1) return;

    const deltaY = e.clientY - drag.startY;
    const scrollDelta = (deltaY / maxThumbTop) * maxScroll;
    viewport.scrollTop = Math.min(
      maxScroll,
      Math.max(0, drag.startScrollTop + scrollDelta)
    );
    measure();
  };

  const handleThumbPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (dragStateRef.current) {
      dragStateRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  const showGutter = metrics.scrollable || reserveGutter;
  const gapClass = showGutter
    ? scrollbarSize === 'sm'
      ? 'gap-1'
      : 'gap-1.5'
    : '';

  return (
    <div
      className={`relative flex min-h-0 items-stretch ${gapClass} ${className}`}
    >
      <div
        ref={viewportRef}
        onScroll={scheduleMeasure}
        className={`no-native-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain touch-pan-y ${viewportClassName}`}
      >
        <div ref={contentRef}>{children}</div>
      </div>

      {metrics.scrollable ? (
        <div
          ref={trackRef}
          role="scrollbar"
          aria-orientation="vertical"
          aria-valuenow={metrics.scrollPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          onPointerDown={handleTrackPointerDown}
          className={
            scrollbarSize === 'lg'
              ? 'relative my-2 mr-2.5 w-6 shrink-0 cursor-pointer touch-none select-none rounded-full border-[1.5px] border-[#C9BCAA] bg-[#E5DAC7]'
              : scrollbarSize === 'sm'
                ? 'relative my-1.5 mr-1 w-2.5 shrink-0 cursor-pointer touch-none select-none rounded-full border border-[#D7CCB7] bg-[#EAE1D1]'
                : 'relative my-1.5 mr-1.5 w-3.5 shrink-0 cursor-pointer touch-none select-none rounded-full border border-[#D7CCB7] bg-[#EAE1D1]'
          }
        >
          <div
            onPointerDown={handleThumbPointerDown}
            onPointerMove={handleThumbPointerMove}
            onPointerUp={handleThumbPointerUp}
            onPointerCancel={handleThumbPointerUp}
            style={{
              top: metrics.thumbTop,
              height: metrics.thumbHeight,
            }}
            className={
              scrollbarSize === 'lg'
                ? 'absolute inset-x-1 cursor-grab touch-none rounded-full bg-[#9C8E77] shadow-sm transition-colors hover:bg-[#7A7164] active:cursor-grabbing active:bg-[#575046]'
                : 'absolute inset-x-0.5 cursor-grab touch-none rounded-full bg-[#B9AB94] shadow-xs transition-colors hover:bg-[#9C8E77] active:cursor-grabbing active:bg-[#7A7164]'
            }
          />
        </div>
      ) : reserveGutter ? (
        <div
          aria-hidden="true"
          className={
            scrollbarSize === 'lg'
              ? 'my-2 mr-2.5 w-6 shrink-0'
              : scrollbarSize === 'sm'
                ? 'my-1.5 mr-1 w-2.5 shrink-0'
                : 'my-1.5 mr-1.5 w-3.5 shrink-0'
          }
        />
      ) : null}
    </div>
  );
}
