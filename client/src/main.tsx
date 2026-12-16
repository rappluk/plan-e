import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/fraunces';
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-mono/600.css';
import { App } from './App';
import './i18n';
import './index.css';

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

// Lock down PWA gestures: pinch-zoom, iOS double-tap zoom, left/right edge swipe-back/forward,
// stray document overscroll/pull-to-refresh, and non-editable browser context menus.
function isEditableTarget(node: EventTarget | Element | null): boolean {
  if (!(node instanceof Element)) return false;
  const tag = node.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return node instanceof HTMLElement && node.isContentEditable;
}

function findClickableTarget(node: EventTarget | null): HTMLElement | null {
  if (!(node instanceof Element)) return null;
  return node.closest<HTMLElement>(
    'button, a, [role="button"], label, summary, input[type="checkbox"], input[type="radio"]'
  );
}

function hasScrollableAncestor(node: EventTarget | null): boolean {
  if (!(node instanceof Element)) return false;
  let el: Element | null = node;
  while (el && el !== document.documentElement && el !== document.body) {
    const style = window.getComputedStyle(el);
    const canScrollY =
      (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
      el.scrollHeight > el.clientHeight + 1;
    const canScrollX =
      (style.overflowX === 'auto' || style.overflowX === 'scroll') &&
      el.scrollWidth > el.clientWidth + 1;
    if (canScrollY || canScrollX) return true;
    el = el.parentElement;
  }
  return false;
}

const preventZoomGesture: EventListener = (event) => {
  event.preventDefault();
};
document.addEventListener('gesturestart', preventZoomGesture, {
  passive: false,
  capture: true,
});
document.addEventListener('gesturechange', preventZoomGesture, {
  passive: false,
  capture: true,
});
document.addEventListener('gestureend', preventZoomGesture, {
  passive: false,
  capture: true,
});

document.addEventListener(
  'dblclick',
  (event) => {
    if (!isEditableTarget(event.target)) {
      event.preventDefault();
    }
  },
  { passive: false, capture: true }
);

window.addEventListener(
  'wheel',
  (event) => {
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
    }
  },
  { passive: false }
);

window.addEventListener(
  'contextmenu',
  (event) => {
    if (!isEditableTarget(event.target)) {
      event.preventDefault();
    }
  },
  { capture: true }
);

// Track touches to block:
// 1. Multi-touch pinch-zoom
// 2. Left/right screen-edge swipe-back/forward navigation on iOS Safari / standalone PWA
// 3. Rapid double-tap-to-zoom on iOS WebKit
// 4. Pull-to-refresh / overscroll on non-scrollable surfaces
const EDGE_SWIPE_GUARD_PX = 32;
const DOUBLE_TAP_WINDOW_MS = 380;
const DOUBLE_TAP_DISTANCE_PX = 48;
const TAP_MAX_MOVE_PX = 12;

let activeTouchStart: {
  x: number;
  y: number;
  time: number;
  target: EventTarget | null;
  edgePrevented: boolean;
  moved: boolean;
} | null = null;
let lastTouchEnd = { time: 0, x: 0, y: 0 };

document.addEventListener(
  'touchstart',
  (event) => {
    if (event.touches.length > 1) {
      activeTouchStart = null;
      event.preventDefault();
      return;
    }

    const touch = event.touches[0];
    if (!touch) return;

    const editable = isEditableTarget(event.target);
    const nearEdge =
      touch.clientX <= EDGE_SWIPE_GUARD_PX ||
      touch.clientX >= window.innerWidth - EDGE_SWIPE_GUARD_PX;
    let edgePrevented = false;

    // On iOS Safari / standalone PWA, preventing touchstart near left/right edges
    // cancels native swipe-back / swipe-forward navigation before WebKit latches it.
    if (nearEdge && !editable && event.cancelable) {
      event.preventDefault();
      edgePrevented = true;
    }

    activeTouchStart = {
      x: touch.clientX,
      y: touch.clientY,
      time: Date.now(),
      target: event.target,
      edgePrevented,
      moved: false,
    };
  },
  { passive: false, capture: true }
);

document.addEventListener(
  'touchmove',
  (event) => {
    if (event.touches.length > 1) {
      if (event.cancelable) event.preventDefault();
      return;
    }

    const touch = event.touches[0];
    if (touch && activeTouchStart && !activeTouchStart.moved) {
      const dist = Math.hypot(
        touch.clientX - activeTouchStart.x,
        touch.clientY - activeTouchStart.y
      );
      if (dist > TAP_MAX_MOVE_PX) {
        activeTouchStart.moved = true;
      }
    }

    if (activeTouchStart?.edgePrevented && event.cancelable) {
      event.preventDefault();
      return;
    }

    const target = event.target;
    const isRangeInput =
      target instanceof HTMLInputElement && target.type === 'range';
    const isDragItem =
      target instanceof Element && Boolean(target.closest('.touch-drag-item'));

    // Block pull-to-refresh / rubber-band overscroll whenever not inside a real scrollable container
    if (
      !isRangeInput &&
      !isDragItem &&
      !isEditableTarget(target) &&
      !hasScrollableAncestor(target) &&
      event.cancelable
    ) {
      event.preventDefault();
    }
  },
  { passive: false, capture: true }
);

document.addEventListener(
  'touchend',
  (event) => {
    const startInfo = activeTouchStart;
    activeTouchStart = null;

    if (event.touches.length > 0 || event.changedTouches.length !== 1) {
      return;
    }

    const touch = event.changedTouches[0];
    const now = Date.now();
    const isDoubleTap =
      now - lastTouchEnd.time <= DOUBLE_TAP_WINDOW_MS &&
      Math.hypot(touch.clientX - lastTouchEnd.x, touch.clientY - lastTouchEnd.y) <=
        DOUBLE_TAP_DISTANCE_PX;

    lastTouchEnd = { time: now, x: touch.clientX, y: touch.clientY };

    const editable = isEditableTarget(event.target);
    const isCleanTap =
      startInfo !== null &&
      !startInfo.moved &&
      now - startInfo.time < 500 &&
      Math.hypot(touch.clientX - startInfo.x, touch.clientY - startInfo.y) <=
        TAP_MAX_MOVE_PX;

    // Prevent iOS double-tap-to-zoom while preserving rapid consecutive button taps
    if (isDoubleTap && !editable && event.cancelable) {
      event.preventDefault();
      if (isCleanTap) {
        const clickable = findClickableTarget(event.target);
        if (clickable && !clickable.closest('.touch-drag-item')) {
          clickable.click();
        }
      }
      return;
    }

    // Because edge touchstart called preventDefault(), re-dispatch a clean tap click on edge buttons
    if (startInfo?.edgePrevented && isCleanTap && !editable) {
      const clickable = findClickableTarget(event.target);
      if (clickable && !clickable.closest('.touch-drag-item')) {
        clickable.click();
      }
    }
  },
  { passive: false, capture: true }
);

document.addEventListener(
  'touchcancel',
  () => {
    activeTouchStart = null;
  },
  { passive: true, capture: true }
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
