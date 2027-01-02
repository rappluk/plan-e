import {
  applyOptimisticSymbolUsage,
  formatLocalizedDate,
  KNOWN_SYMBOL_CATEGORIES,
  resolveCategoryAppearance,
  type PickerBranchChildNode,
  type PickerOverviewResponse,
  type SlotType,
  type SymbolItem,
  type SymbolLibrary,
  type SymbolUsageStat,
} from '@plan-e/shared';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ImagePlus,
  LayoutGrid,
  Loader2,
  Search,
  SlidersHorizontal,
  Star,
  StickyNote,
  Upload,
  X,
} from 'lucide-react';
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import {
  createCustomSymbol,
  fetchPickerBranch,
  fetchPickerOverview,
  fetchPickerSearch,
  recordSymbolUsage,
} from '../lib/api';
import { AlwaysVisibleScrollArea } from './AlwaysVisibleScrollArea';
import { FittedCardLabel } from './FittedCardLabel';
import { NoteCardModal } from './NoteCardModal';
import { Button, FormField, registerEscapeHandler, SegmentedTabs, TextInput } from './ui';

export interface SymbolPickerModalProps {
  symbols?: SymbolItem[];
  libraries?: SymbolLibrary[];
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
  onSelectNote?: (noteText: string) => void;
  onClose: () => void;
}

const FREQUENT_KEY = '__frequent__';
const VISIBLE_BATCH_SIZE = 72;
const OVERVIEW_TOP_LIMIT = 16; // Max columnsPerRow (8) * 2 rows
const BRANCH_TOP_LIMIT = 8; // Max columnsPerRow (8) * 1 row
const SEARCH_DEBOUNCE_MS = 120;
const COLUMNS_STORAGE_KEY = 'plan-e.symbolPicker.columnsPerRow';
const COLUMN_OPTIONS = [4, 5, 6, 7, 8] as const;
type ColumnsPerRow = (typeof COLUMN_OPTIONS)[number];
const DEFAULT_COLUMNS_PER_ROW: ColumnsPerRow = 6;

const GRID_CLASS_BY_COLUMNS: Record<ColumnsPerRow, string> = {
  4: 'grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4',
  5: 'grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5',
  6: 'grid grid-cols-3 gap-1.5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6',
  7: 'grid grid-cols-4 gap-1.5 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-7',
  8: 'grid grid-cols-4 gap-1.5 sm:grid-cols-6 md:grid-cols-7 lg:grid-cols-8',
};

function readStoredColumnsPerRow(): ColumnsPerRow {
  try {
    const raw = window.localStorage.getItem(COLUMNS_STORAGE_KEY);
    if (!raw) return DEFAULT_COLUMNS_PER_ROW;
    const parsed = Number.parseInt(raw, 10);
    if ((COLUMN_OPTIONS as readonly number[]).includes(parsed)) {
      return parsed as ColumnsPerRow;
    }
  } catch {
    // Ignore storage access errors (e.g. private browsing)
  }
  return DEFAULT_COLUMNS_PER_ROW;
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

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

interface PickerSymbolTileProps {
  symbol: SymbolItem;
  lang: string;
  isSelected: boolean;
  columnsPerRow: ColumnsPerRow;
  onSelect: (symbol: SymbolItem) => void;
}

const PickerSymbolTile = memo(function PickerSymbolTile({
  symbol,
  lang,
  isSelected,
  columnsPerRow,
  onSelect,
}: PickerSymbolTileProps) {
  const isCompact = columnsPerRow >= 7;
  const paddingClass = isCompact ? 'p-1' : 'p-1.5';

  return (
    <button
      type="button"
      onClick={() => onSelect(symbol)}
      aria-pressed={isSelected}
      className={`group relative flex aspect-square w-full cursor-pointer flex-col items-center justify-between gap-0.5 rounded-[12px] ${paddingClass} text-center transition-[transform,border-color,box-shadow,background-color] duration-100 select-none [-webkit-user-select:none] focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)] focus-visible:ring-offset-1 focus-visible:outline-none active:translate-y-[1px] ${
        isSelected
          ? 'border-2 border-[var(--sem-success)] bg-[var(--sem-success-soft)] shadow-[0_2px_0_var(--sem-success-border)] ring-2 ring-[var(--sem-success)]/20'
          : 'border-[1.5px] border-[#D9CEBC] bg-[#FFFFFF] shadow-[0_2px_0_#D4C8B3] hover:border-[var(--brand-petrol)] hover:shadow-[0_2px_0_#9EC7D0]'
      }`}
    >
      {isSelected && (
        <span
          className="absolute top-1 right-1 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--sem-success)] text-[#FFFDF8] shadow-xs"
          aria-hidden="true"
        >
          <Check className="h-3 w-3 stroke-[3]" />
        </span>
      )}

      <div className="flex min-h-0 w-full flex-1 items-center justify-center">
        <img
          src={symbol.imageUrl}
          alt=""
          width={96}
          height={96}
          draggable={false}
          loading="lazy"
          decoding="async"
          className="pointer-events-none h-full w-full object-contain select-none [-webkit-touch-callout:none]"
        />
      </div>

      <div className={`flex w-full shrink-0 items-center justify-center ${isCompact ? 'h-6' : 'h-7'}`}>
        <FittedCardLabel
          text={symbol.label}
          lang={lang}
          baseFontPx={isCompact ? 11 : 12}
          minFontPx={isCompact ? 9 : 9.5}
          maxHeightPx={isCompact ? 24 : 28}
          className="w-full text-center font-extrabold text-[var(--ink-primary)]"
        />
      </div>
    </button>
  );
});

interface BranchState {
  path: string[];
  breadcrumbs: string[][];
  totalCount: number;
  childNodes: PickerBranchChildNode[];
  topFrequent: SymbolItem[];
  items: SymbolItem[];
  hasMore: boolean;
}

interface SearchState {
  items: SymbolItem[];
  total: number;
  hasMore: boolean;
}

export function SymbolPickerModal({
  symbols = [],
  libraries = [],
  selectedSymbolId,
  initialCategory,
  templateId,
  slotId,
  slotType,
  planDate,
  usageStats = [],
  onSymbolCreated,
  onUsageRecorded,
  onSelect,
  onSelectNote,
  onClose,
}: SymbolPickerModalProps) {
  const { t, i18n } = useTranslation();

  const [overview, setOverview] = useState<PickerOverviewResponse | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [overviewVersion, setOverviewVersion] = useState(0);

  const [activePath, setActivePath] = useState<string[]>([]);
  const activeCategory = activePath[0] ?? FREQUENT_KEY;
  const activePathKey = activePath.join('\0');
  const [subcategoriesExpanded, setSubcategoriesExpanded] = useState(false);

  useEffect(() => {
    setSubcategoriesExpanded(false);
  }, [activePathKey]);

  const userSelectedCategoryRef = useRef(false);
  const lastInitialCategoryRef = useRef<string | null | undefined>(initialCategory);

  const [branchState, setBranchState] = useState<BranchState | null>(null);
  const [branchLoading, setBranchLoading] = useState(false);
  const [branchLoadingMore, setBranchLoadingMore] = useState(false);
  const [branchError, setBranchError] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const isSearching = debouncedQuery.trim().length > 0;
  const [searchState, setSearchState] = useState<SearchState>({
    items: [],
    total: 0,
    hasMore: false,
  });
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchLoadingMore, setSearchLoadingMore] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [columnsPerRow, setColumnsPerRow] = useState<ColumnsPerRow>(readStoredColumnsPerRow);
  const [showSettings, setShowSettings] = useState(false);

  const loadMoreRef = useRef<HTMLDivElement>(null);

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

  // Ad-hoc text-only note modal state
  const [showNoteModal, setShowNoteModal] = useState(false);
  const [noteInitialText, setNoteInitialText] = useState('');

  const mountedRef = useRef(true);
  const settingsContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Load lightweight server-side picker overview (categories + topFrequent + category sections)
  useEffect(() => {
    const controller = new AbortController();
    setOverviewLoading(true);
    setOverviewError(null);

    void fetchPickerOverview({
      templateId,
      slotId,
      slotType,
      preferredCategory:
        initialCategory && initialCategory !== 'all' ? initialCategory : undefined,
      date: planDate,
      limit: OVERVIEW_TOP_LIMIT,
      signal: controller.signal,
    })
      .then((res) => {
        if (!mountedRef.current || controller.signal.aborted) return;
        setOverview(res);
        setOverviewLoading(false);
      })
      .catch((err) => {
        if (isAbortError(err) || !mountedRef.current) return;
        setOverviewError(err instanceof Error ? err.message : 'Failed to load symbols');
        setOverviewLoading(false);
      });

    return () => controller.abort();
  }, [templateId, slotId, slotType, initialCategory, planDate, overviewVersion]);

  // Apply initialCategory once overview categories are known
  useEffect(() => {
    const initialChanged = lastInitialCategoryRef.current !== initialCategory;
    if (initialChanged) {
      lastInitialCategoryRef.current = initialCategory;
      userSelectedCategoryRef.current = false;
    }
    if (userSelectedCategoryRef.current) return;
    if (!overview) return;

    if (
      initialCategory &&
      initialCategory !== 'all' &&
      overview.categories.some((c) => c.category === initialCategory)
    ) {
      setActivePath((prev) =>
        prev.length === 1 && prev[0] === initialCategory ? prev : [initialCategory]
      );
    } else if (initialChanged) {
      setActivePath([]);
    }
  }, [initialCategory, overview]);

  // Debounce search query so typing stays 60fps even with 10,000+ symbols
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setDebouncedQuery('');
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [query]);

  // Lock background page scroll and rubber-band bounce while modal is open
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevHtmlOverscroll = html.style.overscrollBehavior;
    const prevBodyOverflow = body.style.overflow;
    const prevBodyOverscroll = body.style.overscrollBehavior;

    html.style.overflow = 'hidden';
    html.style.overscrollBehavior = 'none';
    body.style.overflow = 'hidden';
    body.style.overscrollBehavior = 'none';

    return () => {
      html.style.overflow = prevHtmlOverflow;
      html.style.overscrollBehavior = prevHtmlOverscroll;
      body.style.overflow = prevBodyOverflow;
      body.style.overscrollBehavior = prevBodyOverscroll;
    };
  }, []);

  const handleChangeColumns = (cols: ColumnsPerRow) => {
    setColumnsPerRow(cols);
    try {
      window.localStorage.setItem(COLUMNS_STORAGE_KEY, String(cols));
    } catch {
      // Ignore storage access errors
    }
  };

  // Close settings popover on outside pointerdown
  useEffect(() => {
    if (!showSettings) return;
    const handlePointerDown = (e: PointerEvent) => {
      const container = settingsContainerRef.current;
      if (container && e.target instanceof Node && !container.contains(e.target)) {
        setShowSettings(false);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    return () => window.removeEventListener('pointerdown', handlePointerDown);
  }, [showSettings]);

  // Staged Escape handling via shared ModalShell LIFO stack
  const escapeHandlerRef = useRef<() => void>(() => {});
  escapeHandlerRef.current = () => {
    if (showNoteModal) {
      setShowNoteModal(false);
    } else if (showUpload) {
      setShowUpload(false);
    } else if (showSettings) {
      setShowSettings(false);
    } else if (query.length > 0) {
      setQuery('');
    } else {
      onClose();
    }
  };

  useEffect(() => {
    return registerEscapeHandler(() => escapeHandlerRef.current());
  }, []);

  const categoryList = overview?.categories ?? [];

  const categorySuggestions = useMemo(() => {
    const existing = categoryList.map((entry) => entry.category);
    return Array.from(new Set([...KNOWN_SYMBOL_CATEGORIES, ...existing]));
  }, [categoryList]);

  const subcategorySuggestions = useMemo(() => {
    const targetCat = uploadCategory.trim();
    const fromBranch =
      branchState && branchState.path[0] === targetCat
        ? branchState.childNodes.map((n) => n.name)
        : [];
    const fromProps = symbols
      .filter((s) => (!targetCat || s.category === targetCat) && Boolean(s.subcategory?.trim()))
      .map((s) => s.subcategory!.trim());
    return Array.from(new Set([...fromBranch, ...fromProps])).sort((a, b) =>
      a.localeCompare(b, 'de')
    );
  }, [branchState, symbols, uploadCategory]);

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

  // Map representative symbols from overview so rail dots & category cards resolve images cleanly
  const representativeSymbolsByCat = useMemo(() => {
    const map = new Map<string, SymbolItem>();
    for (const section of overview?.frequentCategorySections ?? []) {
      if (section.representativeSymbol) {
        map.set(section.category, section.representativeSymbol);
      }
    }
    return map;
  }, [overview]);

  // Server-side global search (runs in ~5-15ms across 13k+ pre-normalized entries)
  useEffect(() => {
    if (!isSearching) {
      setSearchState({ items: [], total: 0, hasMore: false });
      setSearchLoading(false);
      setSearchError(null);
      return;
    }

    const controller = new AbortController();
    setSearchLoading(true);
    setSearchError(null);

    void fetchPickerSearch({
      q: debouncedQuery,
      templateId,
      slotId,
      date: planDate,
      limit: VISIBLE_BATCH_SIZE,
      offset: 0,
      categoryLabels: categoryLabelsMap,
      lang: i18n.language,
      signal: controller.signal,
    })
      .then((res) => {
        if (!mountedRef.current || controller.signal.aborted) return;
        setSearchState(res);
        setSearchLoading(false);
      })
      .catch((err) => {
        if (isAbortError(err) || !mountedRef.current) return;
        setSearchError(err instanceof Error ? err.message : 'Search failed');
        setSearchLoading(false);
      });

    return () => controller.abort();
  }, [isSearching, debouncedQuery, templateId, slotId, planDate, categoryLabelsMap, i18n.language]);

  // Server-side branch browsing for active category path
  useEffect(() => {
    if (isSearching || activePath.length === 0) {
      if (activePath.length === 0) {
        setBranchState(null);
        setBranchLoading(false);
        setBranchError(null);
      }
      return;
    }

    const controller = new AbortController();
    setBranchLoading(true);
    setBranchError(null);

    void fetchPickerBranch({
      path: activePath,
      templateId,
      slotId,
      date: planDate,
      limit: VISIBLE_BATCH_SIZE,
      offset: 0,
      topFrequentLimit: BRANCH_TOP_LIMIT,
      signal: controller.signal,
    })
      .then((res) => {
        if (!mountedRef.current || controller.signal.aborted) return;
        setBranchState(res);
        setBranchLoading(false);
      })
      .catch((err) => {
        if (isAbortError(err) || !mountedRef.current) return;
        setBranchError(err instanceof Error ? err.message : 'Failed to load category');
        setBranchLoading(false);
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSearching, activePathKey, templateId, slotId, planDate, overviewVersion]);

  const handleLoadMoreSearch = useCallback(() => {
    if (searchLoading || searchLoadingMore || !searchState.hasMore || !isSearching) return;
    setSearchLoadingMore(true);
    const nextOffset = searchState.items.length;

    void fetchPickerSearch({
      q: debouncedQuery,
      templateId,
      slotId,
      date: planDate,
      limit: VISIBLE_BATCH_SIZE,
      offset: nextOffset,
      categoryLabels: categoryLabelsMap,
      lang: i18n.language,
    })
      .then((res) => {
        if (!mountedRef.current) return;
        setSearchState((prev) => ({
          items: [...prev.items, ...res.items],
          total: res.total,
          hasMore: res.hasMore,
        }));
      })
      .catch(() => {
        // Keep current items on transient load-more failure
      })
      .finally(() => {
        if (mountedRef.current) setSearchLoadingMore(false);
      });
  }, [
    searchLoading,
    searchLoadingMore,
    searchState.hasMore,
    searchState.items.length,
    isSearching,
    debouncedQuery,
    templateId,
    slotId,
    planDate,
    categoryLabelsMap,
    i18n.language,
  ]);

  const handleLoadMoreBranch = useCallback(() => {
    if (branchLoading || branchLoadingMore || !branchState?.hasMore || activePath.length === 0) {
      return;
    }
    setBranchLoadingMore(true);
    const nextOffset = branchState.items.length;
    const requestedPathKey = activePathKey;

    void fetchPickerBranch({
      path: activePath,
      templateId,
      slotId,
      date: planDate,
      limit: VISIBLE_BATCH_SIZE,
      offset: nextOffset,
      topFrequentLimit: BRANCH_TOP_LIMIT,
    })
      .then((res) => {
        if (!mountedRef.current) return;
        setBranchState((prev) => {
          if (!prev || prev.path.join('\0') !== requestedPathKey) return prev;
          return {
            ...prev,
            items: [...prev.items, ...res.items],
            totalCount: res.totalCount,
            hasMore: res.hasMore,
          };
        });
      })
      .catch(() => {
        // Keep current items on transient load-more failure
      })
      .finally(() => {
        if (mountedRef.current) setBranchLoadingMore(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    branchLoading,
    branchLoadingMore,
    branchState?.hasMore,
    branchState?.items.length,
    activePathKey,
    templateId,
    slotId,
    planDate,
  ]);

  const hasMoreTiles = isSearching
    ? searchState.hasMore
    : Boolean(branchState?.hasMore);

  useEffect(() => {
    if (!hasMoreTiles) return;
    const node = loadMoreRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          if (isSearching) {
            handleLoadMoreSearch();
          } else {
            handleLoadMoreBranch();
          }
        }
      },
      { rootMargin: '240px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMoreTiles, isSearching, handleLoadMoreSearch, handleLoadMoreBranch]);

  const handleSelectRailItem = (nextKey: string) => {
    userSelectedCategoryRef.current = true;
    setQuery('');
    if (nextKey === FREQUENT_KEY) {
      setActivePath([]);
    } else {
      setActivePath([nextKey]);
    }
  };

  const openUploadSheet = (prefillQuery?: string) => {
    const fallbackCat =
      initialCategory && initialCategory !== 'all' ? initialCategory : 'activities';
    const activeCat = activePath[0] ?? fallbackCat;
    const activeSub = activePath[1] ?? '';

    setUploadCategory(activeCat);
    setUploadSubcategory(activeSub);
    setUploadLabel((prefillQuery ?? query).trim());
    setUploadError(null);
    setShowUpload(true);
  };

  const openNoteModal = (prefillText = '') => {
    setNoteInitialText(prefillText);
    setShowNoteModal(true);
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
    if (uploading) return;
    if (!uploadLabel.trim()) {
      setUploadError(t('symbolPicker.uploadLabelPlaceholder'));
      return;
    }
    if (!uploadFile) {
      setUploadError(t('symbolPicker.uploadImageLabel'));
      return;
    }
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
      setOverviewVersion((v) => v + 1);
      onSymbolCreated?.(created);
      handleChoose(created);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed');
      setUploading(false);
    }
  };

  const renderTile = (sym: SymbolItem) => (
    <PickerSymbolTile
      key={sym.id}
      symbol={sym}
      lang={i18n.language}
      isSelected={sym.id === selectedSymbolId}
      columnsPerRow={columnsPerRow}
      onSelect={handleChoose}
    />
  );

  const dedupeByNormalizedLabel = (items: SymbolItem[]): SymbolItem[] => {
    const seen = new Set<string>();
    const result: SymbolItem[] = [];
    for (const sym of items) {
      const key = sym.label.trim().toLocaleLowerCase('de');
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(sym);
    }
    return result;
  };

  const gridClass = GRID_CLASS_BY_COLUMNS[columnsPerRow];
  const frequentLimit = columnsPerRow * 2;
  const frequentTopSymbols = dedupeByNormalizedLabel(
    overview?.topFrequent ?? []
  ).slice(0, frequentLimit);
  const hasUsageHistory = overview?.hasUsageHistory ?? false;
  const frequentCategorySections = overview?.frequentCategorySections ?? [];

  const activeCategoryTheme =
    activeCategory !== FREQUENT_KEY
      ? resolveCategoryAppearance(
          activeCategory,
          libraries,
          representativeSymbolsByCat.has(activeCategory)
            ? [representativeSymbolsByCat.get(activeCategory)!]
            : undefined
        ).theme
      : null;

  const categoryTopFrequent =
    branchState && activePath.length === 1
      ? dedupeByNormalizedLabel(branchState.topFrequent).slice(0, columnsPerRow)
      : [];

  const modalContent = (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-5 overscroll-none"
      role="dialog"
      aria-modal="true"
      aria-label={t('symbolPicker.title')}
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 bg-[#23201B]/45 backdrop-blur-[3px] touch-none overscroll-none"
      />
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative z-10 flex h-[86dvh] max-h-[820px] w-full max-w-5xl flex-col overflow-hidden rounded-[22px] border-[1.5px] border-[var(--border-strong)] bg-[var(--bg-card)] shadow-[var(--shadow-modal)]"
      >
        {/* Fixed 1-Row Top Toolbar */}
        <header className="flex shrink-0 items-center gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-card-sub)] px-3 py-2.5 sm:gap-3 sm:px-4">
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
              aria-hidden="true"
            />
            <TextInput
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('symbolPicker.searchPlaceholder')}
              aria-label={t('symbolPicker.searchPlaceholder')}
              className="pr-10 pl-10 text-sm font-semibold"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label={t('common.cancel')}
                className="absolute top-1/2 right-1.5 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[8px] text-[var(--ink-muted)] hover:bg-[var(--bg-well)] hover:text-[var(--ink-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => openUploadSheet()}
            iconLeft={<ImagePlus className="h-4 w-4 shrink-0 text-[var(--brand-petrol)]" aria-hidden="true" />}
            className="min-h-[44px] shrink-0"
          >
            <span className="hidden sm:inline">{t('symbolPicker.uploadOwnBtn')}</span>
          </Button>

          <div ref={settingsContainerRef} className="relative shrink-0">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowSettings((prev) => !prev)}
              aria-expanded={showSettings}
              aria-haspopup="dialog"
              aria-label={t('symbolPicker.displaySettingsAria')}
              title={t('symbolPicker.displaySettingsAria')}
              className={`min-h-[44px] min-w-[44px] px-2.5 ${
                showSettings
                  ? 'border-[var(--brand-petrol)] bg-[var(--brand-petrol-soft)] text-[var(--brand-petrol)]'
                  : ''
              }`}
            >
              <SlidersHorizontal className="h-4 w-4" />
            </Button>

            {showSettings && (
              <div
                role="dialog"
                aria-label={t('symbolPicker.displaySettingsTitle')}
                className="absolute right-0 z-30 mt-2 w-64 rounded-[16px] border-[1.5px] border-[var(--border-strong)] bg-[var(--bg-card)] p-3.5 shadow-[var(--shadow-modal)]"
              >
                <div className="mb-2.5 font-display text-[15px] font-semibold text-[var(--ink-primary)]">
                  {t('symbolPicker.displaySettingsTitle')}
                </div>
                <div className="mb-1.5 text-xs font-bold text-[var(--ink-secondary)]">
                  {t('symbolPicker.cardsPerRowLabel')}
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {COLUMN_OPTIONS.map((cols) => {
                    const isActive = columnsPerRow === cols;
                    return (
                      <button
                        key={cols}
                        type="button"
                        onClick={() => handleChangeColumns(cols)}
                        aria-pressed={isActive}
                        className={`min-h-[44px] cursor-pointer rounded-[9px] font-mono text-sm font-semibold tabular-nums transition focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)] focus-visible:outline-none ${
                          isActive
                            ? 'border-[1.5px] border-[var(--brand-petrol-deep)] bg-[var(--brand-petrol)] text-[#FFFDF8] shadow-[0_2px_0_#14434F]'
                            : 'border-[1.5px] border-[var(--border-default)] bg-[var(--bg-card-sub)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-well)]'
                        }`}
                      >
                        {cols}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] font-semibold text-[var(--ink-muted)]">
                  <span>{t('symbolPicker.sizeLarge')}</span>
                  <span>{t('symbolPicker.sizeCompact')}</span>
                </div>
              </div>
            )}
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={onClose}
            aria-label={t('symbolPicker.closeAria')}
            className="min-h-[44px] min-w-[44px] shrink-0 px-2"
          >
            <X className="h-5 w-5" />
          </Button>
        </header>

        {/* Split-Pane Body */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
          {/* Left Category Rail (horizontal scrollable pill strip on narrow screens) */}
          <nav
            aria-label={t('symbolPicker.categoriesAria')}
            className="flex shrink-0 flex-row gap-1 overflow-x-auto overscroll-contain touch-pan-x border-b border-[#D7CCB7] bg-[var(--bg-well)] px-2.5 py-2 md:hidden"
          >
            <button
              type="button"
              onClick={() => handleSelectRailItem(FREQUENT_KEY)}
              aria-current={!isSearching && activeCategory === FREQUENT_KEY ? 'page' : undefined}
              className={`inline-flex min-h-[44px] shrink-0 cursor-pointer items-center justify-between gap-2 rounded-[11px] border-[1.5px] px-2.5 py-1.5 text-left text-sm transition focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)] focus-visible:outline-none ${
                !isSearching && activeCategory === FREQUENT_KEY
                  ? 'border-[var(--brand-petrol)] bg-[var(--bg-card)] font-extrabold text-[var(--ink-primary)] shadow-[0_2px_0_#C9BCA7]'
                  : 'border-transparent font-bold text-[var(--ink-secondary)] hover:bg-[#E2D8C6] hover:text-[var(--ink-primary)]'
              }`}
            >
              <span className="flex min-w-0 items-center gap-2">
                <Star
                  className={`h-4 w-4 shrink-0 ${
                    !isSearching && activeCategory === FREQUENT_KEY
                      ? 'fill-[var(--accent-honey)] text-[var(--accent-honey)]'
                      : 'text-[var(--accent-honey)]'
                  }`}
                />
                <span className="truncate">{t('symbolPicker.frequentRailLabel')}</span>
              </span>
            </button>

            {categoryList.map((entry) => {
              const rep = representativeSymbolsByCat.get(entry.category);
              const theme = resolveCategoryAppearance(
                entry.category,
                libraries,
                rep ? [rep] : undefined
              ).theme;
              const isActive = !isSearching && activeCategory === entry.category;
              return (
                <button
                  key={entry.category}
                  type="button"
                  onClick={() => handleSelectRailItem(entry.category)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`inline-flex min-h-[44px] shrink-0 cursor-pointer items-center justify-between gap-2 rounded-[11px] border-[1.5px] px-2.5 py-1.5 text-left text-sm transition focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)] focus-visible:outline-none ${
                    isActive
                      ? 'border-[var(--brand-petrol)] bg-[var(--bg-card)] font-extrabold text-[var(--ink-primary)] shadow-[0_2px_0_#C9BCA7]'
                      : 'border-transparent font-bold text-[var(--ink-secondary)] hover:bg-[#E2D8C6] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: theme.pillBorder }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{getCategoryLabel(entry.category)}</span>
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Vertical 248px Rail on md+ */}
          <AlwaysVisibleScrollArea
            className="hidden min-h-0 w-[248px] shrink-0 border-r border-[#D7CCB7] bg-[var(--bg-well)] md:flex"
            viewportClassName="p-2"
            scrollbarSize="md"
          >
            <nav
              aria-label={t('symbolPicker.categoriesAria')}
              className="flex flex-col gap-1"
            >
              <button
                type="button"
                onClick={() => handleSelectRailItem(FREQUENT_KEY)}
                aria-current={!isSearching && activeCategory === FREQUENT_KEY ? 'page' : undefined}
                className={`inline-flex min-h-[42px] w-full shrink-0 cursor-pointer items-center justify-between gap-2 rounded-[11px] border-[1.5px] px-2.5 py-1.5 text-left text-sm transition focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)] focus-visible:outline-none ${
                  !isSearching && activeCategory === FREQUENT_KEY
                    ? 'border-[var(--brand-petrol)] bg-[var(--bg-card)] font-extrabold text-[var(--ink-primary)] shadow-[0_2px_0_#C9BCA7]'
                    : 'border-transparent font-bold text-[var(--ink-secondary)] hover:bg-[#E2D8C6] hover:text-[var(--ink-primary)]'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Star
                    className={`h-4 w-4 shrink-0 ${
                      !isSearching && activeCategory === FREQUENT_KEY
                        ? 'fill-[var(--accent-honey)] text-[var(--accent-honey)]'
                        : 'text-[var(--accent-honey)]'
                    }`}
                  />
                  <span className="truncate">{t('symbolPicker.frequentRailLabel')}</span>
                </span>
              </button>

              <div className="my-1 border-t border-[#D7CCB7]" />

              {categoryList.map((entry) => {
                const rep = representativeSymbolsByCat.get(entry.category);
                const theme = resolveCategoryAppearance(
                  entry.category,
                  libraries,
                  rep ? [rep] : undefined
                ).theme;
                const isActive = !isSearching && activeCategory === entry.category;
                return (
                  <button
                    key={entry.category}
                    type="button"
                    onClick={() => handleSelectRailItem(entry.category)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`inline-flex min-h-[42px] w-full shrink-0 cursor-pointer items-center justify-between gap-2 rounded-[11px] border-[1.5px] px-2.5 py-1.5 text-left text-sm transition focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)] focus-visible:outline-none ${
                      isActive
                        ? 'border-[var(--brand-petrol)] bg-[var(--bg-card)] font-extrabold text-[var(--ink-primary)] shadow-[0_2px_0_#C9BCA7]'
                        : 'border-transparent font-bold text-[var(--ink-secondary)] hover:bg-[#E2D8C6] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: theme.pillBorder }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{getCategoryLabel(entry.category)}</span>
                    </span>
                  </button>
                );
              })}
            </nav>
          </AlwaysVisibleScrollArea>

          {/* Right Content Area */}
          <AlwaysVisibleScrollArea
            className="min-h-0 flex-1 bg-magnet-dots"
            viewportClassName="p-2.5 sm:p-3.5"
            resetKey={`${isSearching ? `search:${debouncedQuery}` : activePathKey}`}
          >
            <main>
              {isSearching ? (
                <div className="space-y-4">
                  {searchError ? (
                    <div className="flex min-h-[180px] flex-col items-center justify-center gap-2 px-4 pt-6 text-center">
                      <p className="text-sm font-bold text-[var(--sem-danger-deep)]" role="alert">
                        {searchError}
                      </p>
                    </div>
                  ) : searchLoading && searchState.items.length === 0 ? (
                    <div className="flex min-h-[180px] items-center justify-center gap-2 text-sm font-bold text-[var(--ink-secondary)]">
                      <Loader2 className="h-5 w-5 animate-spin text-[var(--brand-petrol)]" aria-hidden="true" />
                    </div>
                  ) : searchState.total === 0 ? (
                    <div className="flex min-h-[180px] flex-col items-center justify-center gap-2 px-4 pt-6 text-center">
                      <p className="text-base font-bold text-[var(--ink-secondary)]">
                        {t('symbolPicker.noResults')}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-sm font-extrabold text-[var(--ink-primary)]">
                          {t('symbolPicker.searchResultsTitle', { count: searchState.total })}
                        </h2>
                        {searchLoading && (
                          <Loader2 className="h-4 w-4 animate-spin text-[var(--brand-petrol)]" aria-hidden="true" />
                        )}
                      </div>
                      <div className={gridClass}>
                        {searchState.items.map((sym) => renderTile(sym))}
                      </div>
                      {searchState.hasMore && (
                        <div ref={loadMoreRef} className="flex justify-center pt-2">
                          <Button
                            variant="secondary"
                            size="md"
                            loading={searchLoadingMore}
                            onClick={handleLoadMoreSearch}
                          >
                            +{Math.min(VISIBLE_BATCH_SIZE, searchState.total - searchState.items.length)}{' '}
                            ({searchState.items.length}/{searchState.total})
                          </Button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Search Footer Prompt: Always shown at bottom of search results (0 or >0) */}
                  <div className="rounded-[16px] border-[1.5px] border-[var(--border-default)] bg-[var(--bg-card)] p-3.5 shadow-[var(--shadow-tile)] sm:p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-xs font-semibold text-[var(--ink-secondary)] sm:text-sm">
                        {t('symbolPicker.searchFooterPrompt')}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="secondary"
                          size="md"
                          onClick={() => openUploadSheet(query.trim())}
                          iconLeft={<ImagePlus className="h-4 w-4 shrink-0 text-[var(--brand-petrol)]" aria-hidden="true" />}
                        >
                          {t('symbolPicker.searchFooterAddSymbol')}
                        </Button>

                        {onSelectNote && (
                          <button
                            type="button"
                            onClick={() => openNoteModal(query.trim())}
                            className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[12px] border-2 border-dashed border-[#DFC08A] bg-[#FFF9EC] px-4 py-2 text-sm font-bold text-[#7C4805] transition hover:border-[var(--accent-honey)] hover:bg-[#FDF3E3] focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)] focus-visible:outline-none active:translate-y-[1px]"
                          >
                            <StickyNote className="h-4 w-4 shrink-0 text-[var(--accent-honey)]" aria-hidden="true" />
                            <span>{t('symbolPicker.searchFooterAddNote')}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ) : activeCategory === FREQUENT_KEY ? (
                overviewError ? (
                  <div className="flex h-full min-h-[260px] flex-col items-center justify-center gap-3 px-4 text-center">
                    <p className="text-sm font-bold text-[var(--sem-danger-deep)]" role="alert">
                      {overviewError}
                    </p>
                    <Button
                      variant="secondary"
                      size="md"
                      onClick={() => setOverviewVersion((v) => v + 1)}
                    >
                      {t('common.retry', 'Erneut versuchen')}
                    </Button>
                  </div>
                ) : overviewLoading && !overview ? (
                  <div className="flex h-full min-h-[260px] items-center justify-center">
                    <Loader2 className="h-6 w-6 animate-spin text-[var(--brand-petrol)]" aria-hidden="true" />
                  </div>
                ) : (overview?.totalSymbols ?? 0) === 0 ? (
                  <div className="flex h-full min-h-[260px] flex-col items-center justify-center gap-4 px-4 text-center">
                    <p className="text-base font-bold text-[var(--ink-secondary)]">
                      {t('symbolPicker.noResults')}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2.5">
                      <Button
                        variant="primary"
                        size="md"
                        onClick={() => openUploadSheet()}
                        iconLeft={<ImagePlus className="h-4 w-4" aria-hidden="true" />}
                      >
                        {t('symbolPicker.uploadOwnBtn')}
                      </Button>
                      {onSelectNote && (
                        <button
                          type="button"
                          onClick={() => openNoteModal('')}
                          className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[12px] border-2 border-dashed border-[#DFC08A] bg-[#FFF9EC] px-5 py-2.5 text-sm font-bold text-[#7C4805] transition hover:border-[var(--accent-honey)] hover:bg-[#FDF3E3]"
                        >
                          <StickyNote className="h-4 w-4 text-[var(--accent-honey)]" aria-hidden="true" />
                          <span>{t('symbolPicker.addNoteBtn')}</span>
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {(hasUsageHistory ? frequentTopSymbols.length > 0 : true) && (
                      <section className="space-y-2">
                        <h2 className="text-[12px] font-bold uppercase tracking-[0.08em] text-[var(--ink-secondary)]">
                          {hasUsageHistory
                            ? t('symbolPicker.frequentSectionTitle')
                            : t('symbolPicker.frequentFallbackTitle')}
                        </h2>
                        {hasUsageHistory ? (
                          <div className={gridClass}>
                            {frequentTopSymbols.map((sym) => renderTile(sym))}
                          </div>
                        ) : (
                          <div className="flex items-center gap-3 rounded-[14px] border border-dashed border-[#D4C8B3] bg-[#FBF7EE] px-4 py-3.5 text-sm text-[var(--ink-secondary)]">
                            <Star
                              className="h-5 w-5 shrink-0 text-[var(--accent-honey)]"
                              aria-hidden="true"
                            />
                            <p className="leading-snug">
                              {t('symbolPicker.frequentEmptyHint')}
                            </p>
                          </div>
                        )}
                      </section>
                    )}

                    {onSelectNote && (
                      <div>
                        <button
                          type="button"
                          onClick={() => openNoteModal('')}
                          className="flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-[14px] border-2 border-dashed border-[#DFC08A] bg-[#FFF9EC] px-4 py-2.5 text-sm font-bold text-[#7C4805] transition hover:border-[var(--accent-honey)] hover:bg-[#FDF3E3] focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)] focus-visible:outline-none active:translate-y-[1px]"
                        >
                          <StickyNote className="h-4 w-4 shrink-0 text-[var(--accent-honey)]" aria-hidden="true" />
                          <span>{t('symbolPicker.addNoteBtn')}</span>
                        </button>
                      </div>
                    )}

                    {frequentCategorySections.length > 0 && (
                      <section className="space-y-2">
                        <h2 className="text-[12px] font-bold uppercase tracking-[0.08em] text-[var(--ink-secondary)]">
                          {t('symbolPicker.frequentCategoriesSectionTitle')}
                        </h2>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                          {frequentCategorySections.map((section) => {
                            const appearance = resolveCategoryAppearance(
                              section.category,
                              libraries,
                              section.representativeSymbol
                                ? [section.representativeSymbol]
                                : undefined
                            );
                            const catLabel = getCategoryLabel(section.category);
                            return (
                              <button
                                key={section.category}
                                type="button"
                                onClick={() => handleSelectRailItem(section.category)}
                                className="group flex min-h-[54px] w-full cursor-pointer items-center justify-between gap-2 rounded-[14px] border-[1.5px] px-2.5 py-2 text-left shadow-[0_2px_0_#D4C8B3] transition select-none [-webkit-user-select:none] hover:brightness-97 focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)] focus-visible:outline-none active:translate-y-[1px]"
                                style={{
                                  backgroundColor: appearance.theme.zoneBg,
                                  borderColor: appearance.theme.pillBorder,
                                  color: appearance.theme.pillText,
                                }}
                              >
                                <div className="flex min-w-0 flex-1 items-center gap-2">
                                  <span
                                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                                    style={{ backgroundColor: appearance.theme.pillBorder }}
                                    aria-hidden="true"
                                  />
                                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#FFFFFF]/90 p-1 shadow-2xs">
                                    {appearance.imageUrl ? (
                                      <img
                                        src={appearance.imageUrl}
                                        alt=""
                                        width={40}
                                        height={40}
                                        draggable={false}
                                        loading="lazy"
                                        decoding="async"
                                        className="pointer-events-none h-full w-full object-contain select-none [-webkit-touch-callout:none]"
                                      />
                                    ) : (
                                      <LayoutGrid className="h-5 w-5 opacity-60" />
                                    )}
                                  </div>
                                  <span
                                    title={catLabel}
                                    className="min-w-0 flex-1 truncate text-sm leading-tight font-bold"
                                  >
                                    {catLabel}
                                  </span>
                                </div>

                                <ChevronRight
                                  className="h-4 w-4 shrink-0 opacity-70 transition-transform group-hover:translate-x-0.5"
                                  aria-hidden="true"
                                />
                              </button>
                            );
                          })}
                        </div>
                      </section>
                    )}
                  </div>
                )
              ) : branchError ? (
                <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 px-4 text-center">
                  <p className="text-sm font-bold text-[var(--sem-danger-deep)]" role="alert">
                    {branchError}
                  </p>
                </div>
              ) : branchLoading && !branchState ? (
                <div className="flex min-h-[260px] items-center justify-center">
                  <Loader2 className="h-6 w-6 animate-spin text-[var(--brand-petrol)]" aria-hidden="true" />
                </div>
              ) : branchState && activeCategoryTheme ? (
                <div className="space-y-3.5">
                  {/* Category Header with Clear "Up one level" Button & Breadcrumbs */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {activePath.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setActivePath((prev) => prev.slice(0, -1))}
                          className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-[12px] border-[1.5px] border-[var(--border-default)] bg-[var(--bg-card)] px-3 py-1.5 text-sm font-bold text-[var(--ink-primary)] shadow-[0_2px_0_#D4C8B3] transition hover:border-[var(--brand-petrol)] hover:bg-[var(--bg-card-sub)] focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)] focus-visible:outline-none active:translate-y-[1px]"
                        >
                          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>{t('symbolPicker.upOneLevel')}</span>
                        </button>
                      )}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="h-3 w-3 shrink-0 rounded-full"
                          style={{ backgroundColor: activeCategoryTheme.pillBorder }}
                          aria-hidden="true"
                        />
                        {branchState.breadcrumbs.map((crumbPath, idx) => {
                          const segName = crumbPath[crumbPath.length - 1];
                          const displayName =
                            idx === 0 ? getCategoryLabel(segName) : segName;
                          const isLast = idx === branchState.breadcrumbs.length - 1;
                          return (
                            <div key={crumbPath.join('\0')} className="flex items-center gap-1.5">
                              {idx > 0 && (
                                <ChevronRight
                                  className="h-4 w-4 shrink-0 text-[var(--ink-muted)]"
                                  aria-hidden="true"
                                />
                              )}
                              {isLast ? (
                                <h2 className="font-display text-[18px] font-semibold text-[var(--ink-primary)]">
                                  {displayName}
                                </h2>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setActivePath(crumbPath)}
                                  className="cursor-pointer rounded-[8px] px-1.5 py-0.5 text-[15px] font-bold text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-well)] hover:text-[var(--ink-primary)]"
                                >
                                  {displayName}
                                </button>
                              )}
                            </div>
                          );
                        })}
                        {branchLoading && (
                          <Loader2 className="h-4 w-4 animate-spin text-[var(--brand-petrol)]" aria-hidden="true" />
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Child Category Cards (same colored & image preview panes as top-level, capped at 2 rows) */}
                  {branchState.childNodes.length > 0 && (() => {
                    const SUBCATEGORY_COLLAPSED_LIMIT = 6;
                    const hasOverflow =
                      branchState.childNodes.length > SUBCATEGORY_COLLAPSED_LIMIT;
                    const visibleChildren = subcategoriesExpanded
                      ? branchState.childNodes
                      : branchState.childNodes.slice(0, SUBCATEGORY_COLLAPSED_LIMIT);

                    return (
                      <section className="space-y-2" aria-label={t('symbolPicker.subcategoriesAria')}>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                          {visibleChildren.map((child) => (
                            <button
                              key={child.pathKey}
                              type="button"
                              onClick={() => setActivePath(child.path)}
                              className="group flex min-h-[54px] w-full cursor-pointer items-center justify-between gap-2 rounded-[14px] border-[1.5px] px-2.5 py-2 text-left shadow-[0_2px_0_#D4C8B3] transition select-none [-webkit-user-select:none] hover:brightness-97 focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)] focus-visible:outline-none active:translate-y-[1px]"
                              style={{
                                backgroundColor: activeCategoryTheme.zoneBg,
                                borderColor: activeCategoryTheme.pillBorder,
                                color: activeCategoryTheme.pillText,
                              }}
                            >
                              <div className="flex min-w-0 flex-1 items-center gap-2">
                                <span
                                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                                  style={{ backgroundColor: activeCategoryTheme.pillBorder }}
                                  aria-hidden="true"
                                />
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#FFFFFF]/90 p-1 shadow-2xs">
                                  {child.imageUrl ? (
                                    <img
                                      src={child.imageUrl}
                                      alt=""
                                      width={40}
                                      height={40}
                                      draggable={false}
                                      loading="lazy"
                                      decoding="async"
                                      className="pointer-events-none h-full w-full object-contain select-none [-webkit-touch-callout:none]"
                                    />
                                  ) : (
                                    <LayoutGrid className="h-5 w-5 opacity-60" />
                                  )}
                                </div>
                                <span
                                  title={child.name}
                                  className="min-w-0 flex-1 truncate text-sm leading-tight font-bold"
                                >
                                  {child.name}
                                </span>
                              </div>
                              <ChevronRight
                                className="h-4 w-4 shrink-0 opacity-70 transition-transform group-hover:translate-x-0.5"
                                aria-hidden="true"
                              />
                            </button>
                          ))}
                        </div>
                        {hasOverflow && (
                          <div className="flex justify-center pt-0.5">
                            <button
                              type="button"
                              onClick={() => setSubcategoriesExpanded((prev) => !prev)}
                              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-[10px] border-[1.5px] border-[var(--border-default)] bg-[var(--bg-card)] px-3.5 py-1.5 text-xs font-bold text-[var(--ink-secondary)] transition hover:border-[var(--brand-petrol)] hover:text-[var(--ink-primary)] focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)] focus-visible:outline-none"
                            >
                              {subcategoriesExpanded ? (
                                <>
                                  <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                                  <span>{t('symbolPicker.showFewerSubcategories')}</span>
                                </>
                              ) : (
                                <>
                                  <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                                  <span>
                                    {t('symbolPicker.showAllSubcategories', {
                                      count: branchState.childNodes.length,
                                    })}
                                  </span>
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </section>
                    );
                  })()}

                  {/* Frequent strip at root category level (inner grid aligned pixel-for-pixel with main list) */}
                  {categoryTopFrequent.length > 0 && (
                    <section
                      className="-mx-[10px] space-y-2 rounded-[16px] border-[1.5px] px-[8.5px] py-2.5 sm:-mx-[10.5px] sm:px-[9px]"
                      style={{
                        backgroundColor: `${activeCategoryTheme.zoneBg}70`,
                        borderColor: activeCategoryTheme.zoneBorder,
                      }}
                    >
                      <h3
                        className="text-[11.5px] font-bold uppercase tracking-[0.08em]"
                        style={{ color: activeCategoryTheme.pillText }}
                      >
                        {t('symbolPicker.frequentSectionTitle')}
                      </h3>
                      <div className={gridClass}>
                        {categoryTopFrequent.map((sym) => renderTile(sym))}
                      </div>
                    </section>
                  )}

                  {/* Unique Symbols in This Branch (server-paginated 72-tile batches) */}
                  <div className="space-y-3">
                    <div className={gridClass}>
                      {branchState.items.map((sym) => renderTile(sym))}
                    </div>
                    {branchState.hasMore && (
                      <div ref={loadMoreRef} className="flex justify-center pt-2">
                        <Button
                          variant="secondary"
                          size="md"
                          loading={branchLoadingMore}
                          onClick={handleLoadMoreBranch}
                        >
                          +{Math.min(VISIBLE_BATCH_SIZE, branchState.totalCount - branchState.items.length)}{' '}
                          ({branchState.items.length}/{branchState.totalCount})
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              ) : null}
            </main>
          </AlwaysVisibleScrollArea>
        </div>

        {/* Floating Upload Sheet (+ Eigenes Symbol) */}
        {showUpload && (
          <div
            className="absolute inset-0 z-[60] flex items-center justify-center bg-[#23201B]/45 p-4 backdrop-blur-[2px]"
            onClick={() => setShowUpload(false)}
          >
            <form
              onSubmit={(e) => void handleInlineUpload(e)}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg overflow-hidden rounded-[22px] border-[1.5px] border-[var(--border-strong)] bg-[var(--bg-card)] shadow-[var(--shadow-modal)]"
            >
              <div className="flex items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-5 py-4">
                <h3 className="font-display text-[20px] font-semibold text-[var(--ink-primary)]">
                  {t('symbolPicker.uploadTitle')}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowUpload(false)}
                  aria-label={t('common.cancel')}
                  className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-[12px] text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-well)] hover:text-[var(--ink-primary)]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="space-y-3.5 p-5">
                <FormField label={t('symbolPicker.uploadLabelPlaceholder')} required>
                  <TextInput
                    type="text"
                    required
                    value={uploadLabel}
                    onChange={(e) => setUploadLabel(e.target.value)}
                    placeholder={t('symbolPicker.uploadLabelPlaceholder')}
                  />
                </FormField>

                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField label={t('symbolPicker.uploadCategoryPlaceholder')} required>
                    <TextInput
                      type="text"
                      required
                      list="picker-category-options"
                      value={uploadCategory}
                      onChange={(e) => setUploadCategory(e.target.value)}
                      placeholder={t('symbolPicker.uploadCategoryPlaceholder')}
                    />
                    <datalist id="picker-category-options">
                      {categorySuggestions.map((cat) => (
                        <option key={cat} value={cat}>
                          {getCategoryLabel(cat)}
                        </option>
                      ))}
                    </datalist>
                  </FormField>

                  <FormField label={t('symbolPicker.uploadSubcategoryPlaceholder')}>
                    <TextInput
                      type="text"
                      list="picker-subcategory-options"
                      value={uploadSubcategory}
                      onChange={(e) => setUploadSubcategory(e.target.value)}
                      placeholder={t('symbolPicker.uploadSubcategoryPlaceholder')}
                    />
                    <datalist id="picker-subcategory-options">
                      {subcategorySuggestions.map((sub) => (
                        <option key={sub} value={sub} />
                      ))}
                    </datalist>
                  </FormField>
                </div>

                <label className="flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-[14px] border-2 border-dashed border-[#BFB29A] bg-[#FFFDF8]/75 px-4 py-2.5 text-sm font-bold text-[var(--ink-secondary)] transition hover:border-[var(--brand-petrol)] hover:bg-[var(--brand-petrol-soft)] hover:text-[var(--brand-petrol-deep)]">
                  <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {uploadFile ? uploadFile.name : t('symbolPicker.uploadImageLabel')}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      setUploadFile(e.target.files?.[0] ?? null);
                      setUploadError(null);
                    }}
                  />
                </label>

                {planDate && (
                  <SegmentedTabs
                    size="sm"
                    fullWidth
                    value={isOneOff ? 'oneoff' : 'permanent'}
                    onChange={(val) => setIsOneOff(val === 'oneoff')}
                    options={[
                      {
                        value: 'permanent',
                        label: t('symbolPicker.uploadScopePermanent'),
                      },
                      {
                        value: 'oneoff',
                        label: t('symbolPicker.uploadScopeOneOff', {
                          date: formatLocalizedDate(planDate, i18n.language),
                        }),
                      },
                    ]}
                  />
                )}

                {uploadError && (
                  <div className="text-xs font-bold text-[var(--sem-danger-deep)]" role="alert">
                    {uploadError}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2.5 border-t border-[var(--border-hairline)] bg-[var(--bg-card-sub)] px-5 py-3.5">
                <Button variant="secondary" size="md" onClick={() => setShowUpload(false)}>
                  {t('common.cancel')}
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  loading={uploading}
                  disabled={!uploadFile || !uploadLabel.trim()}
                >
                  {t('symbolPicker.uploadSubmit')}
                </Button>
              </div>
            </form>
          </div>
        )}
        <NoteCardModal
          open={showNoteModal}
          mode="create"
          initialText={noteInitialText}
          zIndexClass="z-[90]"
          onConfirm={(text) => {
            setShowNoteModal(false);
            onSelectNote?.(text);
          }}
          onClose={() => setShowNoteModal(false)}
        />
      </div>
    </div>
  );

  if (typeof document === 'undefined') return modalContent;
  return createPortal(modalContent, document.body);
}
