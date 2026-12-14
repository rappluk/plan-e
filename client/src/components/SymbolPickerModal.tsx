import {
  applyOptimisticSymbolUsage,
  computeDockedSearchPosition,
  computeEdgeClampedPillPositions,
  computeExpandedCloudLayout,
  computeGlobalSearchCloudLayout,
  computeOverviewConstellationLayout,
  evaluateFocalLens,
  formatLocalizedDate,
  getCategoryTheme,
  getSubcategoryShade,
  KNOWN_SYMBOL_CATEGORIES,
  MAX_PICKER_ZOOM,
  MIN_PICKER_ZOOM,
  SPECIAL_APPOINTMENTS_SLOT_KEY,
  type FocalLensResult,
  type ScreenPillPlacement,
  type SlotType,
  type SpatialCardNode,
  type SpatialCloudLayout,
  type SpatialTerritoryRegion,
  type SymbolItem,
  type SymbolUsageStat,
} from '@plan-e/shared';
import {
  ArrowLeft,
  Check,
  Crosshair,
  Home,
  ImagePlus,
  LayoutGrid,
  Maximize2,
  Minus,
  Plus,
  Search,
  Upload,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { createCustomSymbol, recordSymbolUsage } from '../lib/api';
import { FittedCardLabel } from './FittedCardLabel';

export interface SymbolPickerModalProps {
  symbols: SymbolItem[];
  selectedSymbolId?: string;
  initialCategory?: string | null;
  templateId?: string;
  slotId?: string;
  slotType?: SlotType;
  planDate?: string;
  usageStats?: SymbolUsageStat[];
  triggerRect?: DOMRectReadOnly | null;
  onSymbolCreated?: (symbol: SymbolItem) => void;
  onUsageRecorded?: (nextStats: SymbolUsageStat[]) => void;
  onSelect: (symbol: SymbolItem) => void;
  onClose: () => void;
}

type PickerViewState =
  | { level: 'overview' }
  | { level: 'category'; category: string }
  | { level: 'subcategory'; category: string; subcategory: string };

interface CameraState {
  key: string;
  x: number;
  y: number;
  zoom: number;
}

const SEARCH_NEUTRAL_BG = '#f1f5f9';
const SPATIAL_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';
const SPATIAL_TRANSITION_MS = 380;
const PAN_DRAG_THRESHOLD_PX = 6;
const RECENTER_PAN_THRESHOLD_PX = 28;
const RECENTER_ZOOM_THRESHOLD = 0.03;
const ZOOM_STEP = 0.2;

function captureActiveElementRect(): DOMRectReadOnly | null {
  if (typeof document === 'undefined') return null;
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || active === document.body) {
    return null;
  }
  const rect = active.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  return rect;
}

function mergeSymbolUsageStats(
  base: SymbolUsageStat[],
  incoming: SymbolUsageStat[]
): SymbolUsageStat[] {
  if (incoming.length === 0) return base;
  const byKey = new Map<string, SymbolUsageStat>();
  for (const stat of base) {
    byKey.set(`${stat.symbolId}::${stat.contextKey}`, stat);
  }
  for (const stat of incoming) {
    byKey.set(`${stat.symbolId}::${stat.contextKey}`, stat);
  }
  return Array.from(byKey.values());
}

function clamp(value: number, min: number, max: number): number {
  if (min > max) return (min + max) / 2;
  return Math.min(max, Math.max(min, value));
}

function applyRubberBand(value: number, min: number, max: number, softness = 0.28): number {
  if (value < min) return min + (value - min) * softness;
  if (value > max) return max + (value - max) * softness;
  return value;
}

function buildCenterTransform(x: number, y: number, scale = 1): string {
  return `translate3d(calc(-50% + ${x}px), calc(-50% + ${y}px), 0) scale(${scale})`;
}

interface SpatialSymbolTileProps {
  node: SpatialCardNode;
  lang: string;
  lens: FocalLensResult;
  panX: number;
  panY: number;
  zoom: number;
  transition: string;
  isSelected: boolean;
  categoryDotColor?: string;
  onTap: (node: SpatialCardNode) => void;
  onHoverChange: (symbolId: string | null) => void;
}

function SpatialSymbolTile({
  node,
  lang,
  lens,
  panX,
  panY,
  zoom,
  transition,
  isSelected,
  categoryDotColor,
  onTap,
  onHoverChange,
}: SpatialSymbolTileProps) {
  const { symbol } = node;
  const screenX = node.x * zoom + panX;
  const screenY = node.y * zoom + panY;
  const finalScale = zoom * lens.effectiveScale;
  const labelHeight = Math.max(22, Math.round(node.baseSizePx * 0.27));
  const baseFont = node.baseSizePx >= 100 ? 12 : 11;

  return (
    <button
      type="button"
      aria-label={symbol.label}
      onClick={() => onTap(node)}
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') onHoverChange(symbol.id);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') onHoverChange(null);
      }}
      className={`absolute flex flex-col items-center justify-between overflow-hidden rounded-2xl border-2 bg-white p-1.5 text-center shadow-[0_6px_16px_rgba(15,23,42,0.13)] focus-visible:ring-4 focus-visible:ring-blue-500 focus-visible:outline-none ${
        isSelected
          ? 'border-blue-600 bg-blue-50/95 ring-3 ring-blue-500/35'
          : 'border-slate-200/95'
      }`}
      style={{
        left: '50%',
        top: '50%',
        width: node.baseSizePx,
        height: node.baseSizePx,
        transform: buildCenterTransform(screenX, screenY, finalScale),
        opacity: lens.effectiveOpacity,
        zIndex: lens.zIndex,
        transition,
        willChange: 'transform',
      }}
    >
      {categoryDotColor && (
        <span
          aria-hidden="true"
          className="absolute top-1.5 left-1.5 h-2.5 w-2.5 rounded-full border border-white shadow-2xs"
          style={{ backgroundColor: categoryDotColor }}
        />
      )}

      {isSelected && (
        <span className="absolute top-1 right-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-blue-600 text-white shadow-xs">
          <Check className="h-3.5 w-3.5" strokeWidth={3.5} />
        </span>
      )}

      <div className="flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden p-0.5">
        <img
          src={symbol.imageUrl}
          alt=""
          draggable={false}
          className="pointer-events-none h-full max-h-full w-full max-w-full object-contain select-none"
        />
      </div>

      <FittedCardLabel
        text={symbol.label}
        lang={lang}
        baseFontPx={baseFont}
        minFontPx={9}
        maxHeightPx={labelHeight}
        lineHeight={1.1}
        className="font-extrabold text-slate-900"
      />
    </button>
  );
}

export function SymbolPickerModal({
  symbols,
  selectedSymbolId,
  initialCategory,
  templateId,
  slotId,
  planDate,
  usageStats = [],
  triggerRect,
  onSymbolCreated,
  onUsageRecorded,
  onSelect,
  onClose,
}: SymbolPickerModalProps) {
  const { t, i18n } = useTranslation();

  const [viewState, setViewState] = useState<PickerViewState>(() => {
    if (
      initialCategory &&
      initialCategory !== 'all' &&
      symbols.some((s) => s.category === initialCategory)
    ) {
      return { level: 'category', category: initialCategory };
    }
    return { level: 'overview' };
  });

  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false);
  const isSearching = query.trim().length > 0;

  // Floating upload sheet state
  const [showUpload, setShowUpload] = useState(false);
  const [uploadLabel, setUploadLabel] = useState('');
  const [uploadCategory, setUploadCategory] = useState(
    initialCategory && initialCategory !== 'all' ? initialCategory : 'activities'
  );
  const [uploadSubcategory, setUploadSubcategory] = useState('');
  const [isOneOff, setIsOneOff] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Origin Float-In Shell refs
  const [originRect] = useState<DOMRectReadOnly | null>(
    () => triggerRect ?? captureActiveElementRect()
  );
  const boardRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(true);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // 2D Stage & Camera State (panX, panY, zoom)
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [isCameraInteractive, setIsCameraInteractive] = useState(false);
  const [prefersReducedMotion] = useState(
    () =>
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );

  // Multi-touch pinch + 1-finger pan + inertia refs
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const panGestureRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
    lastX: number;
    lastY: number;
    lastTime: number;
    vx: number;
    vy: number;
    moved: boolean;
  } | null>(null);
  const pinchGestureRef = useRef<{
    startDist: number;
    startZoom: number;
    worldMidX: number;
    worldMidY: number;
  } | null>(null);
  const suppressTapRef = useRef(false);
  const momentumRafRef = useRef<number | null>(null);
  const wheelTimerRef = useRef<number | null>(null);

  const cancelMomentum = useCallback(() => {
    if (momentumRafRef.current !== null) {
      window.cancelAnimationFrame(momentumRafRef.current);
      momentumRafRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cancelMomentum();
      if (wheelTimerRef.current !== null) {
        window.clearTimeout(wheelTimerRef.current);
      }
    };
  }, [cancelMomentum]);

  // Origin float-in animation (respects prefers-reduced-motion)
  useLayoutEffect(() => {
    const el = boardRef.current;
    if (!el) return;

    if (prefersReducedMotion) {
      el.style.opacity = '1';
      el.style.transform = 'none';
      return;
    }

    const boardRect = el.getBoundingClientRect();
    let initialTransform = 'translate3d(0px, 12px, 0px) scale(0.94)';
    if (originRect && boardRect.width > 0 && boardRect.height > 0) {
      const originCenterX = originRect.left + originRect.width / 2;
      const originCenterY = originRect.top + originRect.height / 2;
      const boardCenterX = boardRect.left + boardRect.width / 2;
      const boardCenterY = boardRect.top + boardRect.height / 2;
      const dx = originCenterX - boardCenterX;
      const dy = originCenterY - boardCenterY;
      const scale = Math.max(
        0.22,
        Math.min(
          0.88,
          Math.min(originRect.width / boardRect.width, originRect.height / boardRect.height)
        )
      );
      initialTransform = `translate3d(${dx}px, ${dy}px, 0px) scale(${scale})`;
    }

    el.style.transition = 'none';
    el.style.transformOrigin = 'center center';
    el.style.transform = initialTransform;
    el.style.opacity = '0.35';

    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        if (!boardRef.current) return;
        boardRef.current.style.transition =
          'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease-out';
        boardRef.current.style.transform = 'translate3d(0px, 0px, 0px) scale(1)';
        boardRef.current.style.opacity = '1';
      });
    });

    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
    };
  }, [originRect, prefersReducedMotion]);

  // Measure the 2D stage viewport
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const width = Math.round(el.clientWidth);
      const height = Math.round(el.clientHeight);
      setStageSize((prev) =>
        prev.width === width && prev.height === height ? prev : { width, height }
      );
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Staged Escape handling: upload sheet -> category menu -> search clear -> close modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      if (showUpload) {
        setShowUpload(false);
      } else if (categoryMenuOpen) {
        setCategoryMenuOpen(false);
      } else if (query.length > 0) {
        setQuery('');
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [showUpload, categoryMenuOpen, query, onClose]);

  const categories = useMemo(() => {
    const set = new Set(symbols.map((s) => s.category));
    return Array.from(set);
  }, [symbols]);

  const categorySuggestions = useMemo(() => {
    return Array.from(new Set([...KNOWN_SYMBOL_CATEGORIES, ...categories]));
  }, [categories]);

  const subcategorySuggestions = useMemo(() => {
    const targetCat = uploadCategory.trim();
    const subs = symbols
      .filter((s) => (!targetCat || s.category === targetCat) && Boolean(s.subcategory?.trim()))
      .map((s) => s.subcategory!.trim());
    return Array.from(new Set(subs)).sort((a, b) => a.localeCompare(b, 'de'));
  }, [symbols, uploadCategory]);

  const getCategoryLabel = useCallback(
    (categoryKey: string) => t(`symbolPicker.categories.${categoryKey}`, categoryKey),
    [t]
  );

  const categoryLabelsMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const cat of categorySuggestions) {
      map[cat] = getCategoryLabel(cat);
    }
    return map;
  }, [categorySuggestions, getCategoryLabel]);

  const includeAppointmentsZone = slotId === SPECIAL_APPOINTMENTS_SLOT_KEY;

  const activeTheme = useMemo(() => {
    if (isSearching || viewState.level === 'overview') return null;
    return getCategoryTheme(viewState.category);
  }, [isSearching, viewState]);

  const stageWidth = stageSize.width > 0 ? stageSize.width : 960;
  const stageHeight = stageSize.height > 0 ? stageSize.height : 640;

  const layout = useMemo<SpatialCloudLayout>(() => {
    if (isSearching) {
      return computeGlobalSearchCloudLayout({
        symbols,
        usageStats,
        templateId,
        slotId,
        query,
        categoryLabels: categoryLabelsMap,
        stageWidth,
        stageHeight,
      });
    }
    if (viewState.level === 'overview') {
      return computeOverviewConstellationLayout({
        symbols,
        usageStats,
        templateId,
        slotId,
        includeAppointmentsZone,
        stageWidth,
        stageHeight,
      });
    }
    return computeExpandedCloudLayout({
      symbols,
      category: viewState.category,
      subcategory: viewState.level === 'subcategory' ? viewState.subcategory : null,
      usageStats,
      templateId,
      slotId,
      stageWidth,
      stageHeight,
    });
  }, [
    isSearching,
    symbols,
    usageStats,
    templateId,
    slotId,
    query,
    categoryLabelsMap,
    viewState,
    includeAppointmentsZone,
    stageWidth,
    stageHeight,
  ]);

  const viewKey = isSearching
    ? `search:${query.trim()}`
    : viewState.level === 'overview'
      ? 'overview'
      : viewState.level === 'category'
        ? `category:${viewState.category}`
        : `subcategory:${viewState.category}:${viewState.subcategory}`;

  const [cameraState, setCameraState] = useState<CameraState>({
    key: viewKey,
    x: 0,
    y: 0,
    zoom: 1,
  });

  const panX = cameraState.key === viewKey ? cameraState.x : 0;
  const panY = cameraState.key === viewKey ? cameraState.y : 0;
  const zoom = cameraState.key === viewKey ? cameraState.zoom : 1;

  const cameraRef = useRef({ x: panX, y: panY, zoom });
  cameraRef.current = { x: panX, y: panY, zoom };

  const getScaledBounds = useCallback(
    (z: number) => ({
      minX: layout.panBounds.minX * z,
      maxX: layout.panBounds.maxX * z,
      minY: layout.panBounds.minY * z,
      maxY: layout.panBounds.maxY * z,
    }),
    [layout.panBounds]
  );

  const setCameraClamped = useCallback(
    (nextX: number, nextY: number, nextZoom: number, rubberBand = false) => {
      const z = clamp(nextZoom, MIN_PICKER_ZOOM, MAX_PICKER_ZOOM);
      const b = getScaledBounds(z);
      const x = rubberBand
        ? applyRubberBand(nextX, b.minX, b.maxX)
        : clamp(nextX, b.minX, b.maxX);
      const y = rubberBand
        ? applyRubberBand(nextY, b.minY, b.maxY)
        : clamp(nextY, b.minY, b.maxY);
      setCameraState({ key: viewKey, x, y, zoom: z });
    },
    [getScaledBounds, viewKey]
  );

  const startMomentumAndSnap = useCallback(
    (initialVx: number, initialVy: number) => {
      cancelMomentum();
      const b = getScaledBounds(cameraRef.current.zoom);
      const outOfBounds =
        cameraRef.current.x < b.minX ||
        cameraRef.current.x > b.maxX ||
        cameraRef.current.y < b.minY ||
        cameraRef.current.y > b.maxY;

      if (prefersReducedMotion || (!outOfBounds && Math.hypot(initialVx, initialVy) < 0.35)) {
        setIsCameraInteractive(false);
        setCameraClamped(cameraRef.current.x, cameraRef.current.y, cameraRef.current.zoom, false);
        return;
      }

      let x = cameraRef.current.x;
      let y = cameraRef.current.y;
      let vx = clamp(initialVx, -38, 38);
      let vy = clamp(initialVy, -38, 38);
      const z = cameraRef.current.zoom;
      setIsCameraInteractive(true);

      const step = () => {
        x += vx;
        y += vy;
        vx *= 0.91;
        vy *= 0.91;

        const targetX = clamp(x, b.minX, b.maxX);
        const targetY = clamp(y, b.minY, b.maxY);

        if (x !== targetX) {
          x += (targetX - x) * 0.24;
          vx *= 0.65;
        }
        if (y !== targetY) {
          y += (targetY - y) * 0.24;
          vy *= 0.65;
        }

        setCameraState({ key: viewKey, x, y, zoom: z });

        const distSnap = Math.hypot(x - targetX, y - targetY);
        if (Math.hypot(vx, vy) < 0.25 && distSnap < 0.8) {
          momentumRafRef.current = null;
          setCameraState({ key: viewKey, x: targetX, y: targetY, zoom: z });
          setIsCameraInteractive(false);
          return;
        }
        momentumRafRef.current = window.requestAnimationFrame(step);
      };

      momentumRafRef.current = window.requestAnimationFrame(step);
    },
    [cancelMomentum, getScaledBounds, prefersReducedMotion, setCameraClamped, viewKey]
  );

  const isOverview = !isSearching && viewState.level === 'overview';
  const viewportRadius = Math.max(180, Math.min(stageWidth, stageHeight) * 0.52);

  const searchPosition = useMemo(
    () =>
      computeDockedSearchPosition({
        panX,
        panY,
        stageWidth,
        stageHeight,
        isFocusedOrSearching: searchFocused || isSearching,
      }),
    [panX, panY, stageWidth, stageHeight, searchFocused, isSearching]
  );

  const pillPlacements = useMemo<ScreenPillPlacement[]>(
    () =>
      computeEdgeClampedPillPositions({
        territories: layout.territories,
        panX,
        panY,
        zoom,
        stageWidth,
        stageHeight,
        searchDockState: searchPosition.dockState,
      }),
    [layout.territories, panX, panY, zoom, stageWidth, stageHeight, searchPosition.dockState]
  );

  const evaluateLens = (node: SpatialCardNode): FocalLensResult =>
    evaluateFocalLens({
      node,
      panX,
      panY,
      zoom,
      isOverview,
      isHovered: hoveredId === node.symbol.id,
      viewportRadius,
    });

  const motionEnabled = !prefersReducedMotion && !isCameraInteractive;
  const spatialTransition = motionEnabled
    ? `transform ${SPATIAL_TRANSITION_MS}ms ${SPATIAL_EASING}, opacity 240ms ease-out`
    : 'none';

  const openCategoryLevel = (category: string) => {
    cancelMomentum();
    setCategoryMenuOpen(false);
    setViewState({ level: 'category', category });
  };

  const openSubcategoryLevel = (category: string, subcategory: string) => {
    cancelMomentum();
    setCategoryMenuOpen(false);
    setViewState({ level: 'subcategory', category, subcategory });
  };

  const openUploadSheet = (prefillQuery?: string) => {
    const activeCat =
      viewState.level !== 'overview'
        ? viewState.category
        : initialCategory && initialCategory !== 'all'
          ? initialCategory
          : 'activities';
    const activeSub = viewState.level === 'subcategory' ? viewState.subcategory : '';
    setUploadCategory(activeCat);
    setUploadSubcategory(activeSub);
    setUploadLabel((prefillQuery ?? query).trim());
    setUploadError(null);
    setShowUpload(true);
  };

  const handleChoose = (sym: SymbolItem) => {
    const optimistic = applyOptimisticSymbolUsage(usageStats, {
      symbolId: sym.id,
      templateId,
      slotId,
    });
    onUsageRecorded?.(optimistic);

    void recordSymbolUsage({
      symbolId: sym.id,
      templateId,
      slotId,
      planDate,
    }).then((serverStats) => {
      if (mountedRef.current && serverStats.length > 0) {
        onUsageRecorded?.(mergeSymbolUsageStats(optimistic, serverStats));
      }
    });

    onSelect(sym);
  };

  const handleInlineUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile || !uploadLabel.trim() || uploading) return;
    setUploading(true);
    setUploadError(null);
    try {
      const created = await createCustomSymbol({
        file: uploadFile,
        label: uploadLabel.trim(),
        category: uploadCategory.trim() || 'activities',
        subcategory: uploadSubcategory.trim() || undefined,
        validForDate: isOneOff && planDate ? planDate : undefined,
      });
      onSymbolCreated?.(created);
      handleChoose(created);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed');
      setUploading(false);
    }
  };

  // Every visible symbol card selects directly on 1 tap!
  const handleNodeTap = (node: SpatialCardNode) => {
    if (suppressTapRef.current) return;
    handleChoose(node.symbol);
  };

  const handleRegionPillExpand = (region: SpatialTerritoryRegion) => {
    if (suppressTapRef.current) return;
    if (region.isSubcategory && region.subcategory) {
      openSubcategoryLevel(region.category, region.subcategory);
    } else {
      openCategoryLevel(region.category);
    }
  };

  // Zoom helper anchored around an optional viewport-relative screen point (cx, cy)
  const applyZoomAroundPoint = useCallback(
    (nextZoomRaw: number, screenOffsetX = 0, screenOffsetY = 0) => {
      cancelMomentum();
      const cur = cameraRef.current;
      const nextZoom = clamp(nextZoomRaw, MIN_PICKER_ZOOM, MAX_PICKER_ZOOM);
      if (Math.abs(nextZoom - cur.zoom) < 1e-4) return;
      const worldX = (screenOffsetX - cur.x) / cur.zoom;
      const worldY = (screenOffsetY - cur.y) / cur.zoom;
      const nextPanX = screenOffsetX - worldX * nextZoom;
      const nextPanY = screenOffsetY - worldY * nextZoom;
      setCameraClamped(nextPanX, nextPanY, nextZoom, false);
    },
    [cancelMomentum, setCameraClamped]
  );

  // Unified Multi-Touch Pinch-to-Zoom + 1-Finger Pan with Momentum
  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement).closest('[data-no-pan]')) return;

    cancelMomentum();
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 1) {
      suppressTapRef.current = false;
      pinchGestureRef.current = null;
      panGestureRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startPanX: cameraRef.current.x,
        startPanY: cameraRef.current.y,
        lastX: e.clientX,
        lastY: e.clientY,
        lastTime: performance.now(),
        vx: 0,
        vy: 0,
        moved: false,
      };
    } else if (activePointersRef.current.size === 2 && stageRef.current) {
      // Transition cleanly into two-finger pinch-to-zoom
      panGestureRef.current = null;
      suppressTapRef.current = true;
      setIsCameraInteractive(true);

      const pts = Array.from(activePointersRef.current.values());
      const rect = stageRef.current.getBoundingClientRect();
      const midX = (pts[0].x + pts[1].x) / 2 - (rect.left + rect.width / 2);
      const midY = (pts[0].y + pts[1].y) / 2 - (rect.top + rect.height / 2);
      const startDist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const cur = cameraRef.current;

      pinchGestureRef.current = {
        startDist,
        startZoom: cur.zoom,
        worldMidX: (midX - cur.x) / cur.zoom,
        worldMidY: (midY - cur.y) / cur.zoom,
      };
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // 2-finger pinch-to-zoom
    if (activePointersRef.current.size >= 2 && pinchGestureRef.current && stageRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const rect = stageRef.current.getBoundingClientRect();
      const midX = (pts[0].x + pts[1].x) / 2 - (rect.left + rect.width / 2);
      const midY = (pts[0].y + pts[1].y) / 2 - (rect.top + rect.height / 2);
      const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const pinch = pinchGestureRef.current;
      const nextZoom = clamp(
        pinch.startZoom * (dist / pinch.startDist),
        MIN_PICKER_ZOOM,
        MAX_PICKER_ZOOM
      );
      const nextPanX = midX - pinch.worldMidX * nextZoom;
      const nextPanY = midY - pinch.worldMidY * nextZoom;
      setCameraClamped(nextPanX, nextPanY, nextZoom, true);
      return;
    }

    // 1-finger pan
    const drag = panGestureRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < PAN_DRAG_THRESHOLD_PX) return;
      drag.moved = true;
      suppressTapRef.current = true;
      setIsCameraInteractive(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore capture errors on synthetic pointers
      }
    }

    const now = performance.now();
    const dt = Math.max(1, now - drag.lastTime);
    const instVx = ((e.clientX - drag.lastX) / dt) * 16;
    const instVy = ((e.clientY - drag.lastY) / dt) * 16;
    drag.vx = drag.vx * 0.55 + instVx * 0.45;
    drag.vy = drag.vy * 0.55 + instVy * 0.45;
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
    drag.lastTime = now;

    setCameraClamped(drag.startPanX + dx, drag.startPanY + dy, cameraRef.current.zoom, true);
  };

  const handleStagePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);

    if (pinchGestureRef.current && activePointersRef.current.size < 2) {
      pinchGestureRef.current = null;
      setIsCameraInteractive(false);
      setCameraClamped(cameraRef.current.x, cameraRef.current.y, cameraRef.current.zoom, false);
      window.setTimeout(() => {
        suppressTapRef.current = false;
      }, 0);
      return;
    }

    const drag = panGestureRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    panGestureRef.current = null;

    if (drag.moved) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore release errors
      }
      startMomentumAndSnap(drag.vx, drag.vy);
      window.setTimeout(() => {
        suppressTapRef.current = false;
      }, 0);
    }
  };

  // Desktop fallback: wheel zooms smoothly around cursor
  const handleStageWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-no-pan]')) return;
    if (!stageRef.current) return;
    e.preventDefault();

    setIsCameraInteractive(true);
    if (wheelTimerRef.current !== null) window.clearTimeout(wheelTimerRef.current);
    wheelTimerRef.current = window.setTimeout(() => {
      wheelTimerRef.current = null;
      setIsCameraInteractive(false);
    }, 140);

    const rect = stageRef.current.getBoundingClientRect();
    const cursorX = e.clientX - (rect.left + rect.width / 2);
    const cursorY = e.clientY - (rect.top + rect.height / 2);
    const factor = Math.exp(-e.deltaY * 0.0016);
    applyZoomAroundPoint(cameraRef.current.zoom * factor, cursorX, cursorY);
  };

  const showRecenter =
    Math.hypot(panX, panY) > RECENTER_PAN_THRESHOLD_PX ||
    Math.abs(zoom - 1) > RECENTER_ZOOM_THRESHOLD;
  const isEmpty = layout.nodes.length === 0;

  const allCategoryMenuItems = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of symbols) {
      counts.set(s.category, (counts.get(s.category) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => getCategoryLabel(a.category).localeCompare(getCategoryLabel(b.category), 'de'));
  }, [symbols, getCategoryLabel]);

  const pillButtonClass =
    'inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-sm font-extrabold text-slate-700 shadow-md transition hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none';
  const bluePillClass =
    'inline-flex min-h-[44px] items-center rounded-full bg-blue-600 px-4 py-1.5 text-sm font-extrabold text-white shadow-md';

  const boardBg = isSearching
    ? SEARCH_NEUTRAL_BG
    : activeTheme
      ? activeTheme.zoneBg
      : layout.territories[0]
        ? getCategoryTheme(layout.territories[0].category).zoneBg
        : '#f8fafc';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        ref={boardRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('symbolPicker.title')}
        onClick={(e) => e.stopPropagation()}
        className="relative flex h-[88dvh] max-h-[880px] w-[94vw] max-w-6xl flex-col overflow-hidden rounded-[2.25rem] shadow-2xl transition-colors duration-300"
        style={{ backgroundColor: boardBg }}
      >
        {/* Pure 2D Zoomable & Pannable Spatial Stage */}
        <div
          ref={stageRef}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerEnd}
          onPointerCancel={handleStagePointerEnd}
          onWheel={handleStageWheel}
          className={`relative isolate min-h-0 flex-1 touch-none overflow-hidden select-none ${
            isCameraInteractive ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          {/* Seamless Full-World Voronoi Pastel Territory Layer (strictly pan-only!) */}
          {layout.territories.length > 0 && (
            <svg
              aria-hidden="true"
              viewBox="-2600 -2600 5200 5200"
              width="5200"
              height="5200"
              className="pointer-events-none absolute"
              style={{
                left: '50%',
                top: '50%',
                transform: buildCenterTransform(panX, panY, zoom),
                transition: spatialTransition,
                zIndex: 0,
                willChange: 'transform',
              }}
            >
              {layout.territories.map((region) => {
                const theme = getCategoryTheme(region.category);
                const fill =
                  viewState.level === 'category'
                    ? getSubcategoryShade(region.category, region.shadeIndex)
                    : theme.zoneBg;
                return (
                  <path
                    key={region.id}
                    d={region.svgPath}
                    fill={fill}
                    stroke={theme.zoneBorder}
                    strokeWidth={3 / zoom}
                    strokeLinejoin="round"
                  />
                );
              })}
            </svg>
          )}

          {/* Integrated Zero-Overlap Rounded-Square Symbol Tiles (100% 1-Tap Clickable) */}
          {layout.nodes.map((node) => (
            <SpatialSymbolTile
              key={node.symbol.id}
              node={node}
              lang={i18n.language}
              lens={evaluateLens(node)}
              panX={panX}
              panY={panY}
              zoom={zoom}
              transition={spatialTransition}
              isSelected={node.symbol.id === selectedSymbolId}
              categoryDotColor={
                isSearching ? getCategoryTheme(node.symbol.category).pillBorder : undefined
              }
              onTap={handleNodeTap}
              onHoverChange={setHoveredId}
            />
          ))}

          {/* Docked & Screen-Boundary Edge-Hovered [⤢ Category / Subcategory] Pills */}
          {pillPlacements.map(({ id, region, x, y, isEdgeDocked }) => {
            const theme = getCategoryTheme(region.category);
            const label =
              region.isSubcategory && region.subcategory
                ? region.subcategory
                : getCategoryLabel(region.category);
            const ariaLabel =
              region.isSubcategory && region.subcategory
                ? t('symbolPicker.expandSubcategoryAria', { subcategory: region.subcategory })
                : t('symbolPicker.expandCategoryAria', { category: label });

            return (
              <button
                key={id}
                type="button"
                data-no-pan
                onClick={() => handleRegionPillExpand(region)}
                aria-label={ariaLabel}
                className={`absolute inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-extrabold whitespace-nowrap shadow-md transition-[background-color,box-shadow] focus-visible:ring-2 focus-visible:ring-blue-800 focus-visible:outline-none ${
                  isEdgeDocked
                    ? 'border-2 hover:brightness-95'
                    : 'bg-blue-600 text-white hover:bg-blue-700'
                }`}
                style={{
                  left: '50%',
                  top: '50%',
                  transform: buildCenterTransform(x, y, 1),
                  transition: spatialTransition,
                  zIndex: isEdgeDocked ? 45 : 42,
                  ...(isEdgeDocked
                    ? {
                        backgroundColor: theme.pillBg,
                        borderColor: theme.pillBorder,
                        color: theme.pillText,
                      }
                    : {}),
                }}
              >
                <Maximize2 className="h-3.5 w-3.5 shrink-0" />
                <span className="max-w-[155px] truncate">{label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[11px] font-black tabular-nums ${
                    isEdgeDocked ? 'bg-white/75' : 'bg-blue-500/85 text-white'
                  }`}
                >
                  {region.totalCount}
                </span>
              </button>
            );
          })}

          {/* Single Persistent Virtual-Keyboard-Safe Docked Search Pill */}
          <div
            data-no-pan
            className="absolute w-[min(410px,calc(100%-8.5rem))]"
            style={{
              left: '50%',
              top: '50%',
              transform: buildCenterTransform(searchPosition.x, searchPosition.y, 1),
              transition: motionEnabled
                ? `transform 320ms ${SPATIAL_EASING}`
                : 'none',
              zIndex: 55,
            }}
          >
            <div className="flex w-full items-center gap-1.5 rounded-full border-2 border-slate-200/95 bg-white p-1 shadow-xl">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => setSearchFocused(false)}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('symbolPicker.searchPlaceholder')}
                  className="min-h-[44px] w-full rounded-full bg-transparent pr-10 pl-10 text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
                {query.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label={t('common.clear', 'Clear')}
                    className="absolute top-1/2 right-1 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => openUploadSheet()}
                aria-label={t('symbolPicker.uploadOwnBtn')}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full bg-indigo-50 px-3.5 py-2 text-sm font-extrabold text-indigo-800 transition hover:bg-indigo-100"
              >
                <ImagePlus className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">{t('symbolPicker.uploadOwnBtn')}</span>
              </button>
            </div>
          </div>

          {/* Empty state (0 results) */}
          {isEmpty && (
            <div
              data-no-pan
              className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-4 px-6 text-center"
            >
              <p className="text-base font-bold text-slate-600">{t('symbolPicker.noResults')}</p>
              <button
                type="button"
                onClick={() => openUploadSheet(isSearching ? query.trim() : undefined)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-indigo-600 px-5 py-2.5 text-sm font-extrabold text-white shadow-md transition hover:bg-indigo-700"
              >
                <ImagePlus className="h-4 w-4" />
                <span>
                  {isSearching
                    ? t('symbolPicker.uploadForQueryBtn', { query: query.trim() })
                    : t('symbolPicker.uploadOwnBtn')}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Top-Left Navigation / Quick-Jump Chrome */}
        <div className="pointer-events-none absolute top-3 left-3 z-50 flex flex-wrap items-center gap-2 pr-16">
          <div className="pointer-events-auto relative flex flex-wrap items-center gap-2">
            {isSearching ? (
              <button type="button" onClick={() => setQuery('')} className={pillButtonClass}>
                <ArrowLeft className="h-4 w-4" />
                <span>
                  {viewState.level === 'overview'
                    ? t('symbolPicker.backToAllCategories')
                    : viewState.level === 'category'
                      ? getCategoryLabel(viewState.category)
                      : viewState.subcategory}
                </span>
              </button>
            ) : viewState.level === 'overview' ? (
              <>
                <button
                  type="button"
                  onClick={() => setCategoryMenuOpen((v) => !v)}
                  className={pillButtonClass}
                >
                  <LayoutGrid className="h-4 w-4 text-blue-600" />
                  <span>{t('symbolPicker.allCategoriesMenuBtn')}</span>
                </button>
                {categoryMenuOpen && (
                  <div className="absolute top-13 left-0 z-50 w-64 max-h-[60dvh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl">
                    {allCategoryMenuItems.map(({ category, count }) => {
                      const theme = getCategoryTheme(category);
                      return (
                        <button
                          key={category}
                          type="button"
                          onClick={() => openCategoryLevel(category)}
                          className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm font-extrabold text-slate-800 transition hover:bg-slate-100"
                        >
                          <span className="flex items-center gap-2.5 truncate">
                            <span
                              className="h-3.5 w-3.5 shrink-0 rounded-full border"
                              style={{
                                backgroundColor: theme.zoneBg,
                                borderColor: theme.pillBorder,
                              }}
                            />
                            <span className="truncate">{getCategoryLabel(category)}</span>
                          </span>
                          <span className="text-xs font-bold text-slate-500 tabular-nums">
                            {count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            ) : viewState.level === 'category' ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    cancelMomentum();
                    setViewState({ level: 'overview' });
                  }}
                  className={pillButtonClass}
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>{t('symbolPicker.backToAllCategories')}</span>
                </button>
                <span className={bluePillClass}>{getCategoryLabel(viewState.category)}</span>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    cancelMomentum();
                    setViewState({ level: 'overview' });
                  }}
                  aria-label={t('symbolPicker.backToAllCategories')}
                  title={t('symbolPicker.backToAllCategories')}
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-white text-slate-700 shadow-md transition hover:bg-slate-100"
                >
                  <Home className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    cancelMomentum();
                    setViewState({ level: 'category', category: viewState.category });
                  }}
                  className={pillButtonClass}
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>{getCategoryLabel(viewState.category)}</span>
                </button>
                <span className={bluePillClass}>{viewState.subcategory}</span>
              </>
            )}
          </div>
        </div>

        {/* Top-Right Floating Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label={t('symbolPicker.closeAria')}
          className="absolute top-3 right-3 z-50 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-white text-slate-600 shadow-md transition hover:bg-slate-100 hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Bottom-Right Tablet-First Zoom & Recenter Pills */}
        <div
          data-no-pan
          className="absolute right-3 bottom-3 z-50 flex items-center gap-1.5"
        >
          {showRecenter && (
            <button
              type="button"
              onClick={() => {
                cancelMomentum();
                setCameraState({ key: viewKey, x: 0, y: 0, zoom: 1 });
              }}
              aria-label={t('symbolPicker.recenterCloud')}
              title={t('symbolPicker.recenterCloud')}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-blue-600 px-3.5 py-1.5 text-sm font-extrabold text-white shadow-lg transition hover:bg-blue-700 focus-visible:ring-2 focus-visible:ring-blue-800 focus-visible:outline-none"
            >
              <Crosshair className="h-4 w-4" />
              <span className="hidden sm:inline">{t('symbolPicker.recenterCloud')}</span>
            </button>
          )}

          <div className="flex items-center overflow-hidden rounded-full border border-slate-200/90 bg-white shadow-md">
            <button
              type="button"
              onClick={() => applyZoomAroundPoint(zoom - ZOOM_STEP)}
              disabled={zoom <= MIN_PICKER_ZOOM + 0.01}
              aria-label={t('symbolPicker.zoomOutAria')}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center text-slate-700 transition hover:bg-slate-100 disabled:opacity-35"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="min-w-[3rem] text-center text-xs font-black text-slate-600 tabular-nums">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => applyZoomAroundPoint(zoom + ZOOM_STEP)}
              disabled={zoom >= MAX_PICKER_ZOOM - 0.01}
              aria-label={t('symbolPicker.zoomInAria')}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center text-slate-700 transition hover:bg-slate-100 disabled:opacity-35"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Floating Upload Sheet (+ Eigenes Bild) */}
        {showUpload && (
          <div
            className="absolute inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4"
            onClick={() => setShowUpload(false)}
          >
            <form
              onSubmit={(e) => void handleInlineUpload(e)}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg space-y-4 rounded-3xl border border-indigo-200 bg-white p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-lg font-black text-indigo-950">
                  {t('symbolPicker.uploadTitle')}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowUpload(false)}
                  aria-label={t('common.cancel')}
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="space-y-3">
                <input
                  type="text"
                  required
                  value={uploadLabel}
                  onChange={(e) => setUploadLabel(e.target.value)}
                  placeholder={t('symbolPicker.uploadLabelPlaceholder')}
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold focus:border-indigo-600 focus:outline-none"
                />

                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    list="picker-category-options"
                    value={uploadCategory}
                    onChange={(e) => setUploadCategory(e.target.value)}
                    placeholder={t('symbolPicker.uploadCategoryPlaceholder')}
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold focus:border-indigo-600 focus:outline-none"
                  />
                  <datalist id="picker-category-options">
                    {categorySuggestions.map((cat) => (
                      <option key={cat} value={cat}>
                        {getCategoryLabel(cat)}
                      </option>
                    ))}
                  </datalist>

                  <input
                    type="text"
                    list="picker-subcategory-options"
                    value={uploadSubcategory}
                    onChange={(e) => setUploadSubcategory(e.target.value)}
                    placeholder={t('symbolPicker.uploadSubcategoryPlaceholder')}
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold focus:border-indigo-600 focus:outline-none"
                  />
                  <datalist id="picker-subcategory-options">
                    {subcategorySuggestions.map((sub) => (
                      <option key={sub} value={sub} />
                    ))}
                  </datalist>
                </div>

                <label className="flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-indigo-300 bg-indigo-50/40 px-4 py-2.5 text-sm font-bold text-indigo-800 hover:bg-indigo-50">
                  <Upload className="h-4 w-4 shrink-0" />
                  <span className="truncate">
                    {uploadFile ? uploadFile.name : t('symbolPicker.uploadImageLabel')}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    required
                    className="hidden"
                    onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                  />
                </label>

                {planDate && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setIsOneOff(false)}
                      className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                        !isOneOff
                          ? 'bg-indigo-600 text-white'
                          : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {t('symbolPicker.uploadScopePermanent')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsOneOff(true)}
                      className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                        isOneOff
                          ? 'bg-amber-500 text-white'
                          : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {t('symbolPicker.uploadScopeOneOff', {
                        date: formatLocalizedDate(planDate, i18n.language),
                      })}
                    </button>
                  </div>
                )}

                {uploadError && (
                  <div className="text-xs font-bold text-rose-600">{uploadError}</div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowUpload(false)}
                  className="min-h-[44px] rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={uploading || !uploadFile || !uploadLabel.trim()}
                  className="min-h-[44px] rounded-xl bg-indigo-600 px-5 py-2 text-sm font-extrabold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {t('symbolPicker.uploadSubmit')}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
