import {
  applyOptimisticSymbolUsage,
  computeExpandedCloudLayout,
  computeGlobalSearchCloudLayout,
  computeOverviewConstellationLayout,
  evaluateFocalLens,
  formatLocalizedDate,
  getCategoryTheme,
  KNOWN_SYMBOL_CATEGORIES,
  SPECIAL_APPOINTMENTS_SLOT_KEY,
  type FocalLensResult,
  type SlotType,
  type SpatialCardNode,
  type SpatialCloudLayout,
  type SpatialTerritoryBlob,
  type SymbolItem,
  type SymbolUsageStat,
} from '@plan-e/shared';
import {
  ArrowLeft,
  Check,
  Crosshair,
  Home,
  ImagePlus,
  Maximize2,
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

const WARM_CANVAS = '#FAF9F6';
const SPATIAL_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';
const SPATIAL_TRANSITION_MS = 430;
const PAN_DRAG_THRESHOLD_PX = 6;
const RECENTER_THRESHOLD_PX = 48;
const PILL_Z_INDEX = 100000;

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

function buildPanTransform(x: number, y: number): string {
  return `translate3d(calc(-50% + ${x}px), calc(-50% + ${y}px), 0)`;
}

interface FloatingSymbolSquircleProps {
  node: SpatialCardNode;
  lens: FocalLensResult;
  panX: number;
  panY: number;
  transition: string;
  isSelected: boolean;
  categoryDotColor?: string;
  onTap: (node: SpatialCardNode) => void;
  onHoverChange: (symbolId: string | null) => void;
}

function FloatingSymbolSquircle({
  node,
  lens,
  panX,
  panY,
  transition,
  isSelected,
  categoryDotColor,
  onTap,
  onHoverChange,
}: FloatingSymbolSquircleProps) {
  const { symbol } = node;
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
      className="absolute block rounded-[28%] focus-visible:ring-4 focus-visible:ring-blue-500 focus-visible:outline-none"
      style={{
        left: '50%',
        top: '50%',
        width: node.baseSizePx,
        height: node.baseSizePx,
        transform: `${buildPanTransform(node.x + panX, node.y + panY)} scale(${lens.effectiveScale})`,
        opacity: lens.effectiveOpacity,
        zIndex: lens.zIndex,
        transition,
        willChange: 'transform',
      }}
    >
      <span
        className={`relative flex aspect-square h-full w-full items-center justify-center overflow-hidden rounded-[28%] bg-white shadow-[0_6px_18px_rgba(15,23,42,0.14)] ${
          isSelected ? 'ring-4 ring-blue-600' : ''
        }`}
      >
        <img
          src={symbol.imageUrl}
          alt=""
          draggable={false}
          className="pointer-events-none h-full w-full object-contain p-[12%] select-none"
        />
        {isSelected && (
          <span className="absolute top-[6%] right-[6%] inline-flex h-[24%] w-[24%] min-h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 text-white shadow-sm">
            <Check className="h-[70%] w-[70%]" strokeWidth={3.5} />
          </span>
        )}
      </span>

      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -bottom-2.5 flex max-w-[155%] items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] leading-tight font-extrabold whitespace-nowrap text-slate-900 shadow-[0_3px_10px_rgba(15,23,42,0.18)] transition-[opacity,transform] duration-300 ${
          node.pillSide === 'left' ? '-left-3' : '-right-3'
        } ${lens.showCapsuleLabel ? 'scale-100 opacity-100' : 'scale-90 opacity-0'}`}
      >
        {categoryDotColor && (
          <span
            className="inline-block h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: categoryDotColor }}
          />
        )}
        <span className="truncate">{symbol.label}</span>
      </span>
    </button>
  );
}

interface TerritoryBlobViewProps {
  blob: SpatialTerritoryBlob;
  label: string;
  ariaLabel: string;
  bg: string;
  panX: number;
  panY: number;
  transition: string;
  onExpand: (blob: SpatialTerritoryBlob) => void;
}

function TerritoryBlobView({
  blob,
  label,
  ariaLabel,
  bg,
  panX,
  panY,
  transition,
  onExpand,
}: TerritoryBlobViewProps) {
  return (
    <>
      <div
        aria-hidden="true"
        onClick={() => onExpand(blob)}
        className="absolute cursor-pointer"
        style={{
          left: '50%',
          top: '50%',
          width: blob.widthPx,
          height: blob.heightPx,
          borderRadius: blob.borderRadiusCss,
          backgroundColor: bg,
          transform: buildPanTransform(blob.x + panX, blob.y + panY),
          transition,
          zIndex: 0,
        }}
      />
      <button
        type="button"
        onClick={() => onExpand(blob)}
        aria-label={ariaLabel}
        className="absolute inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-blue-600 px-3.5 py-1.5 text-sm font-extrabold whitespace-nowrap text-white shadow-md hover:bg-blue-700 focus-visible:ring-2 focus-visible:ring-blue-800 focus-visible:outline-none"
        style={{
          left: '50%',
          top: '50%',
          transform: buildPanTransform(blob.pillX + panX, blob.pillY + panY),
          transition,
          zIndex: PILL_Z_INDEX,
        }}
      >
        <Maximize2 className="h-3.5 w-3.5 shrink-0" />
        <span className="max-w-[160px] truncate">{label}</span>
        <span className="rounded-full bg-blue-500/80 px-1.5 py-0.5 text-[11px] font-black tabular-nums">
          {blob.totalCount}
        </span>
      </button>
    </>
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
  const searchFocusedRef = useRef(false);

  // 2D stage state
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [isDraggingPan, setIsDraggingPan] = useState(false);
  const [prefersReducedMotion] = useState(
    () =>
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    panX: number;
    panY: number;
    active: boolean;
  } | null>(null);
  const suppressTapRef = useRef(false);
  const wheelTimerRef = useRef<number | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (wheelTimerRef.current !== null) {
        window.clearTimeout(wheelTimerRef.current);
      }
    };
  }, []);

  // Origin float-in animation (respects prefers-reduced-motion)
  useLayoutEffect(() => {
    const el = boardRef.current;
    if (!el) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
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
          'transform 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 210ms ease-out';
        boardRef.current.style.transform = 'translate3d(0px, 0px, 0px) scale(1)';
        boardRef.current.style.opacity = '1';
      });
    });

    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
    };
  }, [originRect]);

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

  // Preserve search input focus when switching between Level 0 Hub & Global Search Bar
  useLayoutEffect(() => {
    if (!searchFocusedRef.current) return;
    const input = searchInputRef.current;
    if (!input) return;
    if (document.activeElement !== input) {
      input.focus();
      const len = input.value.length;
      try {
        input.setSelectionRange(len, len);
      } catch {
        // ignore selection errors on unsupported input types
      }
    }
  }, [isSearching, viewState.level]);

  // Staged Escape handling: upload sheet -> search clear -> close modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      if (showUpload) {
        setShowUpload(false);
      } else if (query.length > 0) {
        setQuery('');
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [showUpload, query, onClose]);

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

  // Spatial cloud layout for the active view
  const stageWidth = stageSize.width > 0 ? stageSize.width : undefined;
  const stageHeight = stageSize.height > 0 ? stageSize.height : undefined;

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

  // Pan offset resets automatically whenever the view / search key changes.
  const viewKey = isSearching
    ? `search:${query.trim()}`
    : viewState.level === 'overview'
      ? 'overview'
      : viewState.level === 'category'
        ? `category:${viewState.category}`
        : `subcategory:${viewState.category}:${viewState.subcategory}`;
  const [panState, setPanState] = useState({ key: viewKey, x: 0, y: 0 });
  const panX = panState.key === viewKey ? panState.x : 0;
  const panY = panState.key === viewKey ? panState.y : 0;

  const setPanClamped = (x: number, y: number) => {
    const b = layout.panBounds;
    setPanState({
      key: viewKey,
      x: clamp(x, b.minX, b.maxX),
      y: clamp(y, b.minY, b.maxY),
    });
  };

  const isOverview = !isSearching && viewState.level === 'overview';
  const viewportRadius =
    stageSize.width > 0 && stageSize.height > 0
      ? Math.max(180, Math.min(stageSize.width, stageSize.height) * 0.55)
      : undefined;

  const evaluateLens = (node: SpatialCardNode): FocalLensResult =>
    evaluateFocalLens({
      node,
      panX,
      panY,
      isOverview,
      isHovered: hoveredId === node.symbol.id,
      viewportRadius,
    });

  const motionEnabled = !prefersReducedMotion && !isDraggingPan;
  const spatialTransition = motionEnabled
    ? `transform ${SPATIAL_TRANSITION_MS}ms ${SPATIAL_EASING}, opacity ${SPATIAL_TRANSITION_MS}ms ease-out`
    : 'none';

  const openCategoryLevel = (category: string) => {
    setViewState({ level: 'category', category });
  };

  const openSubcategoryLevel = (category: string, subcategory: string) => {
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

  // Tap disambiguation: select when the capsule label is shown, otherwise pan into focus / expand.
  const handleNodeTap = (node: SpatialCardNode) => {
    if (suppressTapRef.current) return;
    if (isOverview) {
      if (node.depthTier !== 'receded') {
        handleChoose(node.symbol);
      } else {
        openCategoryLevel(node.clusterCategory);
      }
      return;
    }
    if (evaluateLens(node).showCapsuleLabel) {
      handleChoose(node.symbol);
    } else {
      setPanClamped(-node.x, -node.y);
    }
  };

  const handleBlobExpand = (blob: SpatialTerritoryBlob) => {
    if (suppressTapRef.current) return;
    if (blob.isSubcategory && blob.subcategory) {
      openSubcategoryLevel(blob.category, blob.subcategory);
    } else {
      openCategoryLevel(blob.category);
    }
  };

  // 2D pointer panning
  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement).closest('[data-no-pan]')) return;
    suppressTapRef.current = false;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      panX,
      panY,
      active: false,
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.active) {
      if (Math.hypot(dx, dy) < PAN_DRAG_THRESHOLD_PX) return;
      drag.active = true;
      suppressTapRef.current = true;
      setIsDraggingPan(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore capture errors (e.g. synthetic pointers)
      }
    }
    setPanClamped(drag.panX + dx, drag.panY + dy);
  };

  const handleStagePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    if (drag.active) {
      setIsDraggingPan(false);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore release errors
      }
      window.setTimeout(() => {
        suppressTapRef.current = false;
      }, 0);
    }
  };

  const handleStageWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-no-pan]')) return;
    setIsDraggingPan(true);
    if (wheelTimerRef.current !== null) window.clearTimeout(wheelTimerRef.current);
    wheelTimerRef.current = window.setTimeout(() => {
      wheelTimerRef.current = null;
      setIsDraggingPan(false);
    }, 140);
    setPanClamped(panX - e.deltaX, panY - e.deltaY);
  };

  const showRecenter = Math.hypot(panX, panY) > RECENTER_THRESHOLD_PX;
  const showDock = isOverview && layout.dockCategories.length > 0;
  const isEmpty = layout.nodes.length === 0;

  const renderSearchInput = (variant: 'hub' | 'compact') => (
    <div
      data-no-pan
      className={`flex w-full items-center gap-1.5 rounded-full bg-white p-1 shadow-lg ${
        variant === 'hub' ? 'shadow-xl' : ''
      }`}
    >
      <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          ref={searchInputRef}
          type="text"
          value={query}
          onFocus={() => {
            searchFocusedRef.current = true;
          }}
          onBlur={() => {
            searchFocusedRef.current = false;
          }}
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
        <span className={variant === 'hub' ? 'inline' : 'hidden sm:inline'}>
          {t('symbolPicker.uploadOwnBtn')}
        </span>
      </button>
    </div>
  );

  const pillButtonClass =
    'inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-sm font-extrabold text-slate-700 shadow-md transition hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none';
  const bluePillClass =
    'inline-flex min-h-[44px] items-center rounded-full bg-blue-600 px-4 py-1.5 text-sm font-extrabold text-white shadow-md';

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
        className="relative flex h-[86dvh] max-h-[860px] w-[92vw] max-w-6xl flex-col overflow-hidden rounded-[2.25rem] shadow-2xl transition-colors duration-300"
        style={{
          backgroundColor: activeTheme ? activeTheme.zoneBg : WARM_CANVAS,
        }}
      >
        {/* Pure 2D Floating Spatial Cloud stage */}
        <div
          ref={stageRef}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerEnd}
          onPointerCancel={handleStagePointerEnd}
          onWheel={handleStageWheel}
          className={`relative isolate min-h-0 flex-1 touch-none overflow-hidden select-none ${
            isDraggingPan ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          {layout.territories.map((blob) => {
            const theme = getCategoryTheme(blob.category);
            const label = blob.isSubcategory && blob.subcategory
              ? blob.subcategory
              : getCategoryLabel(blob.category);
            return (
              <TerritoryBlobView
                key={blob.id}
                blob={blob}
                label={label}
                ariaLabel={
                  blob.isSubcategory && blob.subcategory
                    ? t('symbolPicker.expandSubcategoryAria', { subcategory: blob.subcategory })
                    : t('symbolPicker.expandCategoryAria', { category: label })
                }
                bg={blob.isSubcategory ? theme.subIslandBg : theme.zoneBg}
                panX={panX}
                panY={panY}
                transition={spatialTransition}
                onExpand={handleBlobExpand}
              />
            );
          })}

          {layout.nodes.map((node) => (
            <FloatingSymbolSquircle
              key={node.symbol.id}
              node={node}
              lens={evaluateLens(node)}
              panX={panX}
              panY={panY}
              transition={spatialTransition}
              isSelected={node.symbol.id === selectedSymbolId}
              categoryDotColor={
                isSearching ? getCategoryTheme(node.symbol.category).pillText : undefined
              }
              onTap={handleNodeTap}
              onHoverChange={setHoveredId}
            />
          ))}

          {/* Level 0: centered Search + upload pill at the constellation origin (0,0) */}
          {isOverview && (
            <div
              className="absolute w-[min(420px,86%)]"
              style={{
                left: '50%',
                top: '50%',
                transform: buildPanTransform(panX, panY),
                transition: spatialTransition,
                zIndex: PILL_Z_INDEX + 1,
              }}
            >
              {renderSearchInput('hub')}
            </div>
          )}

          {isEmpty && (
            <div
              data-no-pan
              className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center"
              style={{ zIndex: PILL_Z_INDEX }}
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

        {/* Floating chrome (pills only, no header/footer bars) */}
        {!isOverview && (
          <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex flex-wrap items-start gap-2 pr-14">
            <div className="pointer-events-auto flex flex-wrap items-center gap-2">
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
              ) : viewState.level === 'category' ? (
                <>
                  <button
                    type="button"
                    onClick={() => setViewState({ level: 'overview' })}
                    className={pillButtonClass}
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span>{t('symbolPicker.backToAllCategories')}</span>
                  </button>
                  <span className={bluePillClass}>{getCategoryLabel(viewState.category)}</span>
                </>
              ) : viewState.level === 'subcategory' ? (
                <>
                  <button
                    type="button"
                    onClick={() => setViewState({ level: 'overview' })}
                    aria-label={t('symbolPicker.backToAllCategories')}
                    title={t('symbolPicker.backToAllCategories')}
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-white text-slate-700 shadow-md transition hover:bg-slate-100"
                  >
                    <Home className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setViewState({ level: 'category', category: viewState.category })
                    }
                    className={pillButtonClass}
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span>{getCategoryLabel(viewState.category)}</span>
                  </button>
                  <span className={bluePillClass}>{viewState.subcategory}</span>
                </>
              ) : null}
            </div>

            <div className="pointer-events-auto mx-auto min-w-[220px] max-w-md flex-1 basis-[260px]">
              {renderSearchInput('compact')}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          aria-label={t('symbolPicker.closeAria')}
          className="absolute top-3 right-3 z-30 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-white text-slate-600 shadow-md transition hover:bg-slate-100 hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Level 0 docked category pills */}
        {showDock && (
          <div className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex justify-center">
            <div
              data-no-pan
              className="pointer-events-auto flex max-w-full items-center gap-2 overflow-x-auto px-1 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {layout.dockCategories.map((item) => {
                const theme = getCategoryTheme(item.category);
                return (
                  <button
                    key={item.category}
                    type="button"
                    onClick={() => openCategoryLevel(item.category)}
                    className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-extrabold shadow-md transition hover:brightness-95"
                    style={{
                      backgroundColor: theme.pillBg,
                      color: theme.pillText,
                    }}
                  >
                    <span>{getCategoryLabel(item.category)}</span>
                    <span className="text-xs opacity-75 tabular-nums">({item.totalCount})</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Recenter pill */}
        {showRecenter && (
          <button
            type="button"
            onClick={() => setPanClamped(0, 0)}
            className={`absolute right-3 z-30 inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-blue-600 px-4 py-1.5 text-sm font-extrabold text-white shadow-lg transition hover:bg-blue-700 focus-visible:ring-2 focus-visible:ring-blue-800 focus-visible:outline-none ${
              showDock ? 'bottom-[4.5rem]' : 'bottom-3'
            }`}
          >
            <Crosshair className="h-4 w-4" />
            <span>{t('symbolPicker.recenterCloud')}</span>
          </button>
        )}

        {/* Floating Upload Sheet (+ Eigenes Bild) */}
        {showUpload && (
          <div
            className="absolute inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4"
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
