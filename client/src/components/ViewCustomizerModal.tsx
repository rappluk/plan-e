import {
  BUILT_IN_VIEW_PRESETS,
  BUNDLED_DISPLAY_LANGUAGES,
  buildSamplePreviewPlan,
  createBlankViewPreset,
  deriveCompositionCapabilities,
  isAlwaysOnBlockKind,
  isClientEligibleForDuties,
  isDataBearingBlockKind,
  normalizeBlocksForLayout,
  normalizeUnifiedBlockFilter,
  resolveEffectiveViewComposition,
  syncLegacyConfigFromComposition,
  type BuiltInViewPreset,
  type ComposableViewSpec,
  type DailyPlan,
  type DisplayRenderPayload,
  type Duty,
  type Person,
  type ProjectedSymbol,
  type SaveDailyPlanInput,
  type SavedViewPreset,
  type StaticBoardItem,
  type SymbolItem,
  type Template,
  type TemplateViewConfig,
  type ViewBlockKind,
  type ViewBlockTone,
  type ViewBlockZone,
  type ViewCanvasLayout,
  type ViewClientScope,
  type ViewCompletedMode,
  type ViewDensity,
  type ViewEmptyStateMode,
  type ViewEntryKind,
  type ViewLayoutBlock,
  type ViewStaffScope,
  type ViewTimeWindow,
  type ViewType,
} from '@plan-e/shared';
import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  Globe,
  Hash,
  Image as ImageIcon,
  ImagePlus,
  Languages,
  Layers,
  LayoutGrid,
  Loader2,
  MessageSquareText,
  Monitor,
  Pencil,
  Plus,
  Radio,
  SlidersHorizontal,
  Sparkles,
  StickyNote,
  Trash2,
  Upload,
  User,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createSavedView,
  deleteSavedView,
  previewComposableView,
  previewDisplayPlan,
  updateSavedView,
  uploadViewMedia,
} from '../lib/api';
import {
  PREVIEW_HARDWARE_PRESETS,
  ScaledDisplayPreview,
} from './ScaledDisplayPreview';
import { SymbolPickerModal } from './SymbolPickerModal';
import {
  Button,
  Card,
  ConfirmDialog,
  FormField,
  ModalShell,
  NoticeBanner,
  SegmentedTabs,
  SelectField,
  TextareaField,
  TextInput,
  TimeInput,
  type SegmentedTabOption,
} from './ui';

export type ViewCustomizerMode =
  | 'display'
  | 'saved_view'
  | 'new_saved_view'
  | 'template_view';

type StudioTab = 'builder' | 'extras';

const CLOCK_PRESETS = ['08:45', '12:45', '14:30', '16:15', '18:00'] as const;
const PRESET_TAGS = ['morning', 'midday', 'afternoon', 'evening'] as const;
const ROLLING_HOUR_OPTIONS = [1, 2, 3, 4] as const;
const MAX_ITEMS_OPTIONS = [1, 2, 3, 4, 5, 6, 8, 10] as const;
const BUNDLED_CODES = new Set<string>(BUNDLED_DISPLAY_LANGUAGES.map((l) => l.code));
const FOREIGN_LANGS = BUNDLED_DISPLAY_LANGUAGES.filter((l) => l.code !== 'de');

const VALID_ZONES_MAP: Record<ViewCanvasLayout, ViewBlockZone[]> = {
  single_column: ['main', 'footer'],
  sidebar_main: ['sidebar', 'main', 'footer'],
  split_horizontal: ['main', 'secondary', 'footer'],
  split_vertical: ['main', 'secondary', 'footer'],
  grid: ['main', 'secondary', 'footer'],
};

const SIDEBAR_WIDTH_PRESETS: Array<{ key: 'narrow' | 'normal' | 'wide'; value: number }> = [
  { key: 'narrow', value: 18 },
  { key: 'normal', value: 22 },
  { key: 'wide', value: 30 },
];

const ADDABLE_BLOCK_KINDS: readonly ViewBlockKind[] = [
  'schedule_window',
  'slot_cards',
  'appointments_list',
  'client_focus_card',
  'staff_roster',
  'static_card',
  'static_board',
  'image_poster',
  'clock_widget',
];

const BLOCK_TONE_OPTIONS: readonly ViewBlockTone[] = [
  'neutral',
  'info',
  'amber',
  'emerald',
];

function stripDisplayTargetScope(
  spec: ComposableViewSpec,
  clientAgnostic: boolean
): ComposableViewSpec {
  if (!clientAgnostic) return spec;
  return {
    ...spec,
    blocks: spec.blocks.map((block) => ({
      ...block,
      filter: {
        ...block.filter,
        clientScope:
          block.filter.clientScope === 'display_target'
            ? 'all_clients'
            : block.filter.clientScope,
      },
    })),
  };
}

function makeBlockId(): string {
  return `block-${Math.random().toString(36).slice(2, 9)}`;
}

function makeStaticItemId(): string {
  return `item-${Math.random().toString(36).slice(2, 9)}`;
}

function createDefaultBlock(kind: ViewBlockKind, zone: ViewBlockZone): ViewLayoutBlock {
  const id = makeBlockId();
  const baseFilter = {
    sections: ['chronology', 'plan_info'] as Array<'chronology' | 'plan_info'>,
    slotTypes: [] as Array<'meal' | 'activity' | 'duty' | 'info'>,
    slotIds: [] as string[],
    slotTitles: [] as string[],
    tags: [] as string[],
    entryKinds: ['meals', 'activities', 'duties', 'infos', 'appointments'] as ViewEntryKind[],
    timeWindow: 'all_today' as ViewTimeWindow,
    timeRangeStart: null as string | null,
    timeRangeEnd: null as string | null,
    rollingMinutesAhead: 120,
    pinnedSlotId: null as string | null,
    pinnedSlotTitle: null as string | null,
    clientScope: 'all_clients' as ViewClientScope,
    staffScope: 'show' as ViewStaffScope,
    maxItems: null as number | null,
  };
  const basePresentation = {
    showTitle: true,
    emptyStateMessage: null as string | null,
    noteText: null as string | null,
    symbolId: null as string | null,
    imageUrl: null as string | null,
    titleTranslations: {} as Record<string, string>,
    noteTranslations: {} as Record<string, string>,
    tone: 'amber' as ViewBlockTone,
    staticItems: [] as StaticBoardItem[],
    showCountdown: true,
    showDate: true,
    showWeekday: true,
  };

  switch (kind) {
    case 'schedule_window':
      return {
        id,
        zone,
        kind,
        title: null,
        flexWeight: 1,
        filter: { ...baseFilter, timeWindow: 'current_and_next' },
        presentation: basePresentation,
      };
    case 'slot_cards':
      return {
        id,
        zone,
        kind,
        title: null,
        flexWeight: 1,
        filter: baseFilter,
        presentation: basePresentation,
      };
    case 'appointments_list':
      return {
        id,
        zone,
        kind,
        title: 'Besondere Termine',
        flexWeight: 1,
        filter: { ...baseFilter, entryKinds: ['appointments'] },
        presentation: basePresentation,
      };
    case 'client_focus_card':
      return {
        id,
        zone,
        kind,
        title: null,
        flexWeight: 1,
        filter: { ...baseFilter, clientScope: 'display_target' },
        presentation: basePresentation,
      };
    case 'staff_roster':
      return {
        id,
        zone,
        kind,
        title: 'Team heute',
        flexWeight: 1,
        filter: { ...baseFilter, clientScope: 'hide_clients', staffScope: 'show' },
        presentation: basePresentation,
      };
    case 'static_card':
      return {
        id,
        zone,
        kind,
        title: 'Hinweis',
        flexWeight: 1,
        filter: baseFilter,
        presentation: { ...basePresentation, tone: 'amber' },
      };
    case 'static_board':
      return {
        id,
        zone,
        kind,
        title: 'Hausregeln',
        flexWeight: 1,
        filter: baseFilter,
        presentation: { ...basePresentation, staticItems: [] },
      };
    case 'image_poster':
      return {
        id,
        zone,
        kind,
        title: null,
        flexWeight: 1,
        filter: baseFilter,
        presentation: { ...basePresentation, showTitle: false },
      };
    case 'clock_widget':
      return {
        id,
        zone,
        kind,
        title: null,
        flexWeight: 1,
        filter: baseFilter,
        presentation: { ...basePresentation, showTitle: false },
      };
    case 'text_note_banner':
      return {
        id,
        zone,
        kind,
        title: null,
        flexWeight: 1,
        filter: baseFilter,
        presentation: basePresentation,
      };
  }
}

function getBlockKindIcon(kind: ViewBlockKind) {
  switch (kind) {
    case 'schedule_window':
      return CalendarClock;
    case 'slot_cards':
      return LayoutGrid;
    case 'appointments_list':
      return Clock;
    case 'client_focus_card':
      return User;
    case 'staff_roster':
      return Users;
    case 'static_card':
      return StickyNote;
    case 'static_board':
      return Layers;
    case 'image_poster':
      return ImageIcon;
    case 'clock_widget':
      return Clock;
    case 'text_note_banner':
      return MessageSquareText;
  }
}

function LayoutArchetypeIcon({ layout }: { layout: ViewCanvasLayout }) {
  switch (layout) {
    case 'single_column':
      return (
        <svg viewBox="0 0 44 30" className="h-6 w-9 shrink-0" aria-hidden="true">
          <rect x="2" y="2" width="40" height="26" rx="4" fill="#FAF5EB" stroke="currentColor" strokeWidth="2" />
          <rect x="6" y="6" width="32" height="7" rx="2" fill="currentColor" opacity="0.35" />
          <rect x="6" y="16" width="32" height="8" rx="2" fill="currentColor" opacity="0.22" />
        </svg>
      );
    case 'sidebar_main':
      return (
        <svg viewBox="0 0 44 30" className="h-6 w-9 shrink-0" aria-hidden="true">
          <rect x="2" y="2" width="40" height="26" rx="4" fill="#FAF5EB" stroke="currentColor" strokeWidth="2" />
          <rect x="5" y="5" width="10" height="20" rx="2" fill="currentColor" opacity="0.45" />
          <rect x="18" y="5" width="21" height="20" rx="2" fill="currentColor" opacity="0.22" />
        </svg>
      );
    case 'split_horizontal':
      return (
        <svg viewBox="0 0 44 30" className="h-6 w-9 shrink-0" aria-hidden="true">
          <rect x="2" y="2" width="40" height="26" rx="4" fill="#FAF5EB" stroke="currentColor" strokeWidth="2" />
          <rect x="5" y="5" width="16" height="20" rx="2" fill="currentColor" opacity="0.38" />
          <rect x="23" y="5" width="16" height="20" rx="2" fill="currentColor" opacity="0.25" />
        </svg>
      );
    case 'split_vertical':
      return (
        <svg viewBox="0 0 44 30" className="h-6 w-9 shrink-0" aria-hidden="true">
          <rect x="2" y="2" width="40" height="26" rx="4" fill="#FAF5EB" stroke="currentColor" strokeWidth="2" />
          <rect x="5" y="5" width="34" height="9" rx="2" fill="currentColor" opacity="0.38" />
          <rect x="5" y="16" width="34" height="9" rx="2" fill="currentColor" opacity="0.25" />
        </svg>
      );
    case 'grid':
      return (
        <svg viewBox="0 0 44 30" className="h-6 w-9 shrink-0" aria-hidden="true">
          <rect x="2" y="2" width="40" height="26" rx="4" fill="#FAF5EB" stroke="currentColor" strokeWidth="2" />
          <rect x="5" y="5" width="16" height="9" rx="2" fill="currentColor" opacity="0.38" />
          <rect x="23" y="5" width="16" height="9" rx="2" fill="currentColor" opacity="0.28" />
          <rect x="5" y="16" width="16" height="9" rx="2" fill="currentColor" opacity="0.28" />
          <rect x="23" y="16" width="16" height="9" rx="2" fill="currentColor" opacity="0.2" />
        </svg>
      );
  }
}

function VisualDropdown<T extends string>({
  id,
  ariaLabel,
  value,
  options,
  onChange,
}: {
  id: string;
  ariaLabel: string;
  value: T;
  options: Array<{ value: T; label: string; icon: React.ReactNode }>;
  onChange: (next: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeOption = options.find((opt) => opt.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative min-w-0">
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`flex min-h-[44px] w-full min-w-0 cursor-pointer items-center justify-between gap-2.5 rounded-[12px] border-[1.5px] bg-[#FFFFFF] px-3 py-1.5 text-left transition ${
          open
            ? 'border-[var(--brand-petrol)] ring-2 ring-[var(--brand-petrol-soft)]'
            : 'border-[var(--border-default)] hover:border-[var(--brand-petrol)]'
        }`}
      >
        <span className="flex min-w-0 items-center gap-2.5 text-[var(--brand-petrol-deep)]">
          {activeOption?.icon}
          <span className="truncate text-[13.5px] font-bold text-[var(--ink-primary)]">
            {activeOption?.label}
          </span>
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[var(--ink-secondary)] transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={ariaLabel}
          className="absolute right-0 left-0 z-30 mt-1.5 space-y-1 rounded-[14px] border-[1.5px] border-[var(--border-default)] bg-[var(--bg-card)] p-1.5 shadow-[var(--shadow-modal)]"
        >
          {options.map((opt) => {
            const active = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-2.5 rounded-[10px] border-[1.5px] px-2.5 py-1.5 text-left transition ${
                  active
                    ? 'border-[var(--brand-petrol)] bg-[var(--brand-petrol-soft)] text-[var(--brand-petrol-deep)]'
                    : 'border-transparent bg-transparent text-[var(--ink-secondary)] hover:border-[var(--border-default)] hover:bg-[#FFFFFF] hover:text-[var(--ink-primary)]'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  {opt.icon}
                  <span className="truncate text-[13.5px] font-bold">{opt.label}</span>
                </span>
                {active && (
                  <Check className="h-4 w-4 shrink-0 text-[var(--brand-petrol-deep)]" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ToggleSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-card-sub)] px-3.5 py-2 transition-colors hover:border-[var(--border-default)]">
      <span className="text-[13.5px] font-bold text-[var(--ink-primary)]">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className="inline-flex min-h-[44px] min-w-[50px] shrink-0 cursor-pointer items-center justify-end rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)]"
      >
        <span
          className={`relative inline-flex h-7 w-12 items-center rounded-full border transition-colors ${
            checked
              ? 'border-[var(--brand-petrol-deep)] bg-[var(--brand-petrol)]'
              : 'border-[#BFB29A] bg-[#D9CEBC]'
          }`}
        >
          <span
            className={`inline-block h-5 w-5 transform rounded-full bg-[#FFFDF8] shadow-xs transition-transform ${
              checked ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </span>
      </button>
    </label>
  );
}

const TONE_SWATCH_CLASSES: Record<ViewBlockTone, string> = {
  neutral: 'border-[var(--border-strong)] bg-[var(--bg-well)] text-[var(--ink-primary)]',
  info: 'border-[var(--brand-petrol-border)] bg-[var(--brand-petrol-soft)] text-[var(--brand-petrol-deep)]',
  amber: 'border-[var(--accent-honey-border)] bg-[var(--accent-honey-soft)] text-[var(--accent-honey-deep)]',
  emerald: 'border-[var(--sem-success-border)] bg-[var(--sem-success-soft)] text-[var(--sem-success-deep)]',
};

export interface ViewCustomizerModalProps {
  open: boolean;
  onClose: () => void;
  mode?: ViewCustomizerMode;
  clientAgnostic?: boolean;
  displayId?: string;
  linkedDisplayCount?: number;
  deviceResolution?: { width: number; height: number } | null;
  initialName: string;
  initialDescription?: string;
  initialLanguage?: string;
  initialTargetClientId?: string | null;
  initialClientSubsetIds?: string[];
  initialIsDefault?: boolean;
  initialViewType: ViewType;
  initialConfig: TemplateViewConfig;
  templates: Template[];
  activeTemplateId?: string;
  symbols: SymbolItem[];
  people: Person[];
  duties: Duty[];
  todayDate: string;
  todayPlan: DailyPlan | null;
  savedViews: SavedViewPreset[];
  onSavedViewsChange?: (nextSavedViews: SavedViewPreset[]) => void;
  onSaveDisplay?: (data: {
    name: string;
    language: string;
    targetClientId: string | null;
    clientSubsetIds: string[];
    viewType: ViewType;
    viewConfig: TemplateViewConfig;
  }) => Promise<void> | void;
  onSaveSavedView?: (data: {
    name: string;
    description: string;
    viewType: ViewType;
    config: TemplateViewConfig;
  }) => Promise<void> | void;
  onSaveTemplateView?: (data: {
    name: string;
    isDefault: boolean;
    viewType: ViewType;
    config: TemplateViewConfig;
  }) => Promise<void> | void;
  onApplyDisplayLive?: (data: {
    name: string;
    language: string;
    targetClientId: string | null;
    clientSubsetIds: string[];
    viewType: ViewType;
    viewConfig: TemplateViewConfig;
  }) => Promise<void> | void;
  onApplySavedViewLive?: (data: {
    name: string;
    description: string;
    viewType: ViewType;
    config: TemplateViewConfig;
  }) => Promise<void> | void;
}

export function ViewCustomizerModal({
  open,
  onClose,
  mode: modeProp,
  clientAgnostic: clientAgnosticProp = false,
  displayId,
  linkedDisplayCount = 0,
  deviceResolution = null,
  initialName,
  initialDescription = '',
  initialLanguage = 'de',
  initialTargetClientId = null,
  initialClientSubsetIds = [],
  initialIsDefault = false,
  initialViewType,
  initialConfig,
  templates,
  activeTemplateId,
  symbols,
  people,
  duties,
  todayDate,
  todayPlan,
  savedViews,
  onSavedViewsChange,
  onSaveDisplay,
  onSaveSavedView,
  onSaveTemplateView,
  onApplyDisplayLive,
  onApplySavedViewLive,
}: ViewCustomizerModalProps) {
  const { t } = useTranslation();

  const resolvedMode: ViewCustomizerMode =
    modeProp ?? (clientAgnosticProp ? 'template_view' : 'display');
  const isDisplayMode = resolvedMode === 'display';
  const isSavedViewMode =
    resolvedMode === 'saved_view' || resolvedMode === 'new_saved_view';
  const isCreatingNewView = resolvedMode === 'new_saved_view';
  const isTemplateViewMode = resolvedMode === 'template_view';
  const isClientAgnostic = isTemplateViewMode;

  const [activeTab, setActiveTab] = useState<StudioTab>('builder');
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [isDefault, setIsDefault] = useState(initialIsDefault);
  const [viewType, setViewType] = useState<ViewType>(initialViewType);
  const [composition, setComposition] = useState<ComposableViewSpec>(() =>
    stripDisplayTargetScope(
      resolveEffectiveViewComposition(initialViewType, initialConfig),
      isClientAgnostic
    )
  );
  const [selectedBlockId, setSelectedBlockId] = useState<string>(
    () =>
      resolveEffectiveViewComposition(initialViewType, initialConfig).blocks[0]?.id ?? ''
  );
  const [activeZoneOverride, setActiveZoneOverride] = useState<ViewBlockZone | null>(
    null
  );

  // Display-specific settings
  const isInitBundledLang = BUNDLED_CODES.has(initialLanguage);
  const [languageChoice, setLanguageChoice] = useState<string>(
    isInitBundledLang ? initialLanguage : '__custom__'
  );
  const [customLanguage, setCustomLanguage] = useState<string>(
    isInitBundledLang ? '' : initialLanguage
  );
  const [targetClientId, setTargetClientId] = useState<string>(
    initialTargetClientId ?? ''
  );
  const [clientSubsetIds, setClientSubsetIds] = useState<string[]>(
    initialClientSubsetIds
  );

  // Preview state
  const [simTime, setSimTime] = useState<string>('12:45');
  const [simulateUnplanned, setSimulateUnplanned] = useState(false);
  const [hardwarePresetId, setHardwarePresetId] = useState<string>('tv_16_9');
  const [applyingLive, setApplyingLive] = useState<boolean>(false);
  const [previewTemplateId, setPreviewTemplateId] = useState<string>(
    () => activeTemplateId ?? todayPlan?.templateId ?? templates[0]?.id ?? ''
  );
  const [previewPayload, setPreviewPayload] = useState<DisplayRenderPayload | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // Extra picked symbols (ensures newly picked symbols show immediately even before server reload)
  const [extraSymbols, setExtraSymbols] = useState<Record<string, SymbolItem>>({});

  // Collapsible sections in right inspector
  const [specificSlotsOpen, setSpecificSlotsOpen] = useState(false);
  const [translationsOpen, setTranslationsOpen] = useState(false);

  // Modals inside Studio
  const [addBlockPickerOpen, setAddBlockPickerOpen] = useState(false);
  const [addBlockZone, setAddBlockZone] = useState<ViewBlockZone>('main');
  const [symbolPickerTarget, setSymbolPickerTarget] = useState<
    | { kind: 'block'; blockId: string }
    | { kind: 'board_item'; blockId: string; itemId: string }
    | null
  >(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [mediaUploadError, setMediaUploadError] = useState<string | null>(null);
  const posterInputRef = useRef<HTMLInputElement | null>(null);
  const staticCardInputRef = useRef<HTMLInputElement | null>(null);
  const boardItemInputRef = useRef<HTMLInputElement | null>(null);
  const pendingBoardItemIdRef = useRef<string | null>(null);

  // Save / Toast / Confirmations
  const [savingMain, setSavingMain] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [studioToast, setStudioToast] = useState<string | null>(null);
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);
  const [pendingPresetApply, setPendingPresetApply] = useState<{
    name: string;
    viewType: ViewType;
    config: TemplateViewConfig;
  } | null>(null);
  const [clearMediaTarget, setClearMediaTarget] = useState<
    | { kind: 'block'; blockId: string }
    | { kind: 'board_item'; blockId: string; itemId: string }
    | null
  >(null);
  const [deleteBoardItemTarget, setDeleteBoardItemTarget] = useState<{
    blockId: string;
    itemId: string;
  } | null>(null);

  // Save-as-reusable-preset modal
  const [savePresetOpen, setSavePresetOpen] = useState(false);
  const [presetNameInput, setPresetNameInput] = useState('');
  const [presetDescInput, setPresetDescInput] = useState('');
  const [savingPreset, setSavingPreset] = useState(false);
  const [savePresetError, setSavePresetError] = useState<string | null>(null);

  // Inline rename & delete for saved views
  const [renamingPresetId, setRenamingPresetId] = useState<string | null>(null);
  const [renamePresetText, setRenamePresetText] = useState('');
  const [renamingBusy, setRenamingBusy] = useState(false);
  const [deletePresetTarget, setDeletePresetTarget] = useState<SavedViewPreset | null>(null);
  const [deletingPreset, setDeletingPreset] = useState(false);

  // Block delete confirmation
  const [deleteBlockTarget, setDeleteBlockTarget] = useState<ViewLayoutBlock | null>(null);

  // P0/P2 FIX: Strictly initialize draft ONLY on closed -> open transition!
  const wasOpenRef = useRef(false);
  const baselineSnapshotRef = useRef<string>('');

  const toastTimerRef = useRef<number | null>(null);
  const showToast = (msg: string) => {
    setStudioToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setStudioToast((prev) => (prev === msg ? null : prev));
    }, 3000);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const makeSnapshot = (snap: {
    name: string;
    description: string;
    isDefault: boolean;
    viewType: ViewType;
    composition: ComposableViewSpec;
    languageChoice: string;
    customLanguage: string;
    targetClientId: string;
    clientSubsetIds: string[];
  }) => JSON.stringify(snap);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      const resolved = stripDisplayTargetScope(
        resolveEffectiveViewComposition(initialViewType, initialConfig),
        isClientAgnostic
      );
      const isBundled = BUNDLED_CODES.has(initialLanguage);
      const initLangChoice = isBundled ? initialLanguage : '__custom__';
      const initCustomLang = isBundled ? '' : initialLanguage;
      const initTarget = initialTargetClientId ?? '';
      const initSubset = [...initialClientSubsetIds];
      const defaultHw =
        resolved.presentation.orientationHint === 'portrait' ||
        (resolved.presentation.orientationHint === 'auto' &&
          initialViewType === 'single_client')
          ? 'portrait_9_16'
          : 'tv_16_9';

      setName(initialName);
      setDescription(initialDescription);
      setIsDefault(initialIsDefault);
      setViewType(initialViewType);
      setComposition(resolved);
      setSelectedBlockId(resolved.blocks[0]?.id ?? '');
      setActiveZoneOverride(null);
      setLanguageChoice(initLangChoice);
      setCustomLanguage(initCustomLang);
      setTargetClientId(initTarget);
      setClientSubsetIds(initSubset);
      setPreviewTemplateId(
        activeTemplateId ?? todayPlan?.templateId ?? templates[0]?.id ?? ''
      );
      setHardwarePresetId(deviceResolution ? '__device__' : defaultHw);
      setSimulateUnplanned(false);
      setApplyingLive(false);
      setSaveError(null);
      setPreviewError(null);
      setMediaUploadError(null);
      setActiveTab('builder');
      setSpecificSlotsOpen(false);
      setTranslationsOpen(false);
      setAddBlockPickerOpen(false);
      setDiscardConfirmOpen(false);
      setPendingPresetApply(null);

      baselineSnapshotRef.current = makeSnapshot({
        name: initialName,
        description: initialDescription,
        isDefault: initialIsDefault,
        viewType: initialViewType,
        composition: resolved,
        languageChoice: initLangChoice,
        customLanguage: initCustomLang,
        targetClientId: initTarget,
        clientSubsetIds: initSubset,
      });
    }
    wasOpenRef.current = open;
  }, [
    open,
    initialName,
    initialDescription,
    initialLanguage,
    initialTargetClientId,
    initialClientSubsetIds,
    initialIsDefault,
    initialViewType,
    initialConfig,
    isClientAgnostic,
    activeTemplateId,
    todayPlan?.templateId,
    templates,
    deviceResolution,
  ]);

  const isDirty = useMemo(() => {
    if (!open || !baselineSnapshotRef.current) return false;
    const current = makeSnapshot({
      name,
      description,
      isDefault,
      viewType,
      composition,
      languageChoice,
      customLanguage,
      targetClientId,
      clientSubsetIds,
    });
    return current !== baselineSnapshotRef.current;
  }, [
    open,
    name,
    description,
    isDefault,
    viewType,
    composition,
    languageChoice,
    customLanguage,
    targetClientId,
    clientSubsetIds,
  ]);

  const eligibleClients = useMemo(
    () => people.filter((p) => isClientEligibleForDuties(p)),
    [people]
  );

  const symbolsById = useMemo(() => {
    const map = new Map<string, SymbolItem>();
    for (const s of symbols) map.set(s.id, s);
    for (const [id, s] of Object.entries(extraSymbols)) map.set(id, s);
    return map;
  }, [symbols, extraSymbols]);

  const resolvedLanguage = useMemo(() => {
    if (!isDisplayMode) return 'de';
    return languageChoice === '__custom__'
      ? customLanguage.trim().toLowerCase() || 'de'
      : languageChoice;
  }, [isDisplayMode, languageChoice, customLanguage]);

  const capabilities = useMemo(
    () => deriveCompositionCapabilities(composition),
    [composition]
  );

  const effectiveTargetClientId = useMemo(() => {
    if (!isDisplayMode) return null;
    if (capabilities.usesTargetClient) {
      return targetClientId || null;
    }
    return null;
  }, [isDisplayMode, capabilities.usesTargetClient, targetClientId]);

  const previewTemplate = useMemo(
    () => templates.find((tpl) => tpl.id === previewTemplateId) ?? templates[0] ?? null,
    [templates, previewTemplateId]
  );

  const usesTodayPublishedPlan = Boolean(
    !simulateUnplanned &&
      todayPlan &&
      previewTemplate &&
      todayPlan.templateId === previewTemplate.id
  );

  const previewPlanInput = useMemo<SaveDailyPlanInput | null>(() => {
    if (!previewTemplate) return null;
    if (todayPlan && todayPlan.templateId === previewTemplate.id) {
      return {
        status: 'published',
        templateId: todayPlan.templateId,
        presentClientIds: todayPlan.presentClientIds,
        presentStaffIds: todayPlan.presentStaffIds,
        slotEntries: todayPlan.slotEntries,
        specialAppointments: todayPlan.specialAppointments,
      };
    }
    return buildSamplePreviewPlan(previewTemplate, symbols, people, duties);
  }, [previewTemplate, todayPlan, symbols, people, duties]);

  const syncedViewConfig = useMemo(
    () =>
      syncLegacyConfigFromComposition(
        viewType,
        stripDisplayTargetScope(composition, isClientAgnostic)
      ),
    [viewType, composition, isClientAgnostic]
  );

  // Build local staticSymbols map for instant preview & unplanned simulation
  const localStaticSymbols = useMemo(() => {
    const map: Record<string, ProjectedSymbol> = {};
    for (const block of composition.blocks) {
      if (block.presentation.symbolId) {
        const sym = symbolsById.get(block.presentation.symbolId);
        if (sym) {
          map[sym.id] = { kind: 'symbol', role: 'primary', symbol: sym };
        }
      }
      for (const item of block.presentation.staticItems ?? []) {
        if (item.symbolId) {
          const sym = symbolsById.get(item.symbolId);
          if (sym) {
            map[sym.id] = { kind: 'symbol', role: 'primary', symbol: sym };
          }
        }
      }
    }
    return map;
  }, [composition.blocks, symbolsById]);

  // Aggregate unique semantic tags across ALL templates
  const allAvailableTags = useMemo(() => {
    const tagSet = new Set<string>(PRESET_TAGS);
    for (const tpl of templates) {
      for (const slot of tpl.slots) {
        for (const tag of slot.tags ?? []) {
          if (tag.trim()) tagSet.add(tag.trim());
        }
      }
    }
    return Array.from(tagSet);
  }, [templates]);

  // Cross-template slot list deduped by normalized title for "Bestimmte Punkte"
  const crossTemplateSlots = useMemo(() => {
    const byTitle = new Map<
      string,
      {
        title: string;
        ids: string[];
        startTime: string | null;
        slotType: string;
        templateNames: string[];
      }
    >();
    for (const tpl of templates) {
      for (const slot of tpl.slots) {
        const key = slot.title.trim().toLowerCase();
        const existing = byTitle.get(key);
        if (existing) {
          if (!existing.ids.includes(slot.id)) existing.ids.push(slot.id);
          if (!existing.templateNames.includes(tpl.name)) {
            existing.templateNames.push(tpl.name);
          }
        } else {
          byTitle.set(key, {
            title: slot.title,
            ids: [slot.id],
            startTime: slot.startTime,
            slotType: slot.slotType,
            templateNames: [tpl.name],
          });
        }
      }
    }
    return Array.from(byTitle.values()).sort((a, b) =>
      a.title.localeCompare(b.title, 'de')
    );
  }, [templates]);

  // Active hardware preset dimensions
  const activeHardware = useMemo(() => {
    if (hardwarePresetId === '__device__' && deviceResolution) {
      return {
        id: '__device__',
        label: t('viewCustomizer.previewThisDevice', {
          width: deviceResolution.width,
          height: deviceResolution.height,
        }),
        width: deviceResolution.width,
        height: deviceResolution.height,
      };
    }
    const found =
      PREVIEW_HARDWARE_PRESETS.find((p) => p.id === hardwarePresetId) ??
      PREVIEW_HARDWARE_PRESETS[0];
    return {
      id: found.id,
      label: t(found.labelKey, found.fallbackLabel),
      width: found.width,
      height: found.height,
    };
  }, [hardwarePresetId, deviceResolution, t]);

  const isPortraitFrame = activeHardware.height > activeHardware.width;

  // Debounced live preview fetch (skipped during unplanned simulation)
  useEffect(() => {
    if (!open || !previewPlanInput || simulateUnplanned) return;
    let cancelled = false;
    setPreviewLoading(true);
    setPreviewError(null);

    const timer = window.setTimeout(() => {
      const request =
        isDisplayMode && displayId
          ? previewDisplayPlan(displayId, {
              date: todayDate,
              plan: previewPlanInput,
              viewType,
              viewConfig: syncedViewConfig,
              targetClientId: effectiveTargetClientId,
              clientSubsetIds,
              linkedViewId: null,
              language: resolvedLanguage,
            })
          : previewComposableView({
              date: todayDate,
              plan: previewPlanInput,
              viewType,
              viewConfig: syncedViewConfig,
              language: resolvedLanguage,
              targetClientId: isClientAgnostic ? null : effectiveTargetClientId,
              clientSubsetIds: isClientAgnostic ? [] : clientSubsetIds,
              linkedViewId: null,
            });

      void request
        .then((res) => {
          if (!cancelled) {
            setPreviewPayload(res);
            setPreviewError(null);
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setPreviewError(err instanceof Error ? err.message : String(err));
          }
        })
        .finally(() => {
          if (!cancelled) setPreviewLoading(false);
        });
    }, 140);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    open,
    previewPlanInput,
    simulateUnplanned,
    isDisplayMode,
    isClientAgnostic,
    displayId,
    todayDate,
    viewType,
    syncedViewConfig,
    effectiveTargetClientId,
    clientSubsetIds,
    resolvedLanguage,
  ]);

  // Effective render payload (merges local staticSymbols & handles unplanned simulation)
  const effectivePreviewPayload = useMemo<DisplayRenderPayload | null>(() => {
    const baseDisplay = {
      id: displayId ?? 'preview-stateless',
      name: name.trim() || initialName || 'Vorschau',
      language: resolvedLanguage,
      viewType,
      viewConfig: syncedViewConfig,
      targetClientId: effectiveTargetClientId,
      linkedViewId: null,
      clientSubsetIds,
      activeOverrideViewId: null,
    };

    if (simulateUnplanned) {
      return {
        mode: 'structured',
        display: baseDisplay,
        view: {
          id: 'preview-unplanned',
          templateId: previewTemplate?.id ?? 'none',
          name: baseDisplay.name,
          viewType,
          isDefault: true,
          config: syncedViewConfig,
        },
        date: todayDate,
        templateName: previewTemplate?.name ?? '',
        presentClients: [],
        presentStaff: [],
        slots: [],
        specialAppointments: [],
        targetClient: null,
        isUnplanned: true,
        staticSymbols: localStaticSymbols,
        updatedAt: 'preview-unplanned',
        serverTimeIso: 'preview-unplanned',
      };
    }

    if (!previewPayload) return null;
    if (previewPayload.mode === 'structured') {
      return {
        ...previewPayload,
        display: {
          ...previewPayload.display,
          targetClientId: effectiveTargetClientId,
          clientSubsetIds,
        },
        view: {
          ...previewPayload.view,
          viewType,
          config: syncedViewConfig,
        },
        staticSymbols: {
          ...localStaticSymbols,
          ...(previewPayload.staticSymbols ?? {}),
        },
      };
    }
    return previewPayload;
  }, [
    simulateUnplanned,
    previewPayload,
    displayId,
    name,
    initialName,
    resolvedLanguage,
    viewType,
    syncedViewConfig,
    effectiveTargetClientId,
    clientSubsetIds,
    previewTemplate,
    todayDate,
    localStaticSymbols,
  ]);

  const effectiveNow = useMemo(() => {
    const [y, m, d] = todayDate.split('-').map(Number);
    const [hh, mm] = simTime.split(':').map(Number);
    return new Date(
      Number.isFinite(y) ? y : 2026,
      Number.isFinite(m) ? m - 1 : 0,
      Number.isFinite(d) ? d : 1,
      Number.isFinite(hh) ? hh : 12,
      Number.isFinite(mm) ? mm : 45,
      0,
      0
    );
  }, [todayDate, simTime]);

  const selectedBlock = useMemo(
    () =>
      composition.blocks.find((b) => b.id === selectedBlockId) ??
      composition.blocks[0] ??
      null,
    [composition.blocks, selectedBlockId]
  );

  // Mutation helpers
  const requestClose = () => {
    if (savingMain) return;
    if (isDirty) {
      setDiscardConfirmOpen(true);
    } else {
      onClose();
    }
  };

  const applyPresetImmediately = (preset: {
    name: string;
    viewType: ViewType;
    config: TemplateViewConfig;
  }) => {
    const nextComp = stripDisplayTargetScope(
      resolveEffectiveViewComposition(preset.viewType, preset.config),
      isClientAgnostic
    );
    setViewType(preset.viewType);
    setComposition(nextComp);
    setSelectedBlockId(nextComp.blocks[0]?.id ?? '');
    setActiveTab('builder');
    showToast(t('viewCustomizer.presetAppliedToast', { name: preset.name }));
  };

  const requestApplyPreset = (preset: {
    name: string;
    viewType: ViewType;
    config: TemplateViewConfig;
  }) => {
    if (isDirty) {
      setPendingPresetApply(preset);
    } else {
      applyPresetImmediately(preset);
    }
  };

  const updateBlock = (
    blockId: string,
    updater: (prev: ViewLayoutBlock) => ViewLayoutBlock
  ) => {
    setComposition((prev) => ({
      ...prev,
      blocks: prev.blocks.map((b) => (b.id === blockId ? updater(b) : b)),
    }));
  };

  const handleLayoutChange = (nextLayout: ViewCanvasLayout) => {
    setComposition((prev) => ({
      ...prev,
      canvasLayout: nextLayout,
      blocks: normalizeBlocksForLayout(prev.blocks, nextLayout),
    }));
  };

  const handleAddBlockOfKind = (kind: ViewBlockKind) => {
    const validZones = VALID_ZONES_MAP[composition.canvasLayout];
    const targetZone = validZones.includes(addBlockZone) ? addBlockZone : 'main';
    const newBlock = createDefaultBlock(kind, targetZone);
    setComposition((prev) => ({
      ...prev,
      blocks: [...prev.blocks, newBlock],
    }));
    setSelectedBlockId(newBlock.id);
    setActiveZoneOverride(targetZone);
    setAddBlockPickerOpen(false);
    setActiveTab('builder');
  };

  const handleMoveBlock = (index: number, dir: -1 | 1) => {
    const targetIdx = index + dir;
    setComposition((prev) => {
      if (targetIdx < 0 || targetIdx >= prev.blocks.length) return prev;
      const copy = [...prev.blocks];
      [copy[index], copy[targetIdx]] = [copy[targetIdx], copy[index]];
      return { ...prev, blocks: copy };
    });
  };

  const handleConfirmDeleteBlock = () => {
    if (!deleteBlockTarget || composition.blocks.length <= 1) {
      setDeleteBlockTarget(null);
      return;
    }
    const removeId = deleteBlockTarget.id;
    const remaining = composition.blocks.filter((b) => b.id !== removeId);
    setComposition((prev) => ({ ...prev, blocks: remaining }));
    if (selectedBlockId === removeId) {
      setSelectedBlockId(remaining[0]?.id ?? '');
    }
    setDeleteBlockTarget(null);
  };

  const handleUploadImage = async (
    file: File,
    onSuccess: (imageUrl: string) => void
  ) => {
    setUploadingMedia(true);
    setMediaUploadError(null);
    try {
      const res = await uploadViewMedia(file);
      onSuccess(res.imageUrl);
    } catch (err) {
      setMediaUploadError(err instanceof Error ? err.message : String(err));
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleConfirmClearMedia = () => {
    if (!clearMediaTarget) return;
    if (clearMediaTarget.kind === 'block') {
      updateBlock(clearMediaTarget.blockId, (prev) => ({
        ...prev,
        presentation: {
          ...prev.presentation,
          symbolId: null,
          imageUrl: null,
        },
      }));
    } else {
      updateBlock(clearMediaTarget.blockId, (prev) => ({
        ...prev,
        presentation: {
          ...prev.presentation,
          staticItems: (prev.presentation.staticItems ?? []).map((item) =>
            item.id === clearMediaTarget.itemId
              ? { ...item, symbolId: null, imageUrl: null }
              : item
          ),
        },
      }));
    }
    setClearMediaTarget(null);
  };

  const handleConfirmDeleteBoardItem = () => {
    if (!deleteBoardItemTarget) return;
    updateBlock(deleteBoardItemTarget.blockId, (prev) => ({
      ...prev,
      presentation: {
        ...prev.presentation,
        staticItems: (prev.presentation.staticItems ?? []).filter(
          (item) => item.id !== deleteBoardItemTarget.itemId
        ),
      },
    }));
    setDeleteBoardItemTarget(null);
  };

  const handleMoveBoardItem = (blockId: string, itemIdx: number, dir: -1 | 1) => {
    updateBlock(blockId, (prev) => {
      const items = [...(prev.presentation.staticItems ?? [])];
      const nextIdx = itemIdx + dir;
      if (nextIdx < 0 || nextIdx >= items.length) return prev;
      [items[itemIdx], items[nextIdx]] = [items[nextIdx], items[itemIdx]];
      return {
        ...prev,
        presentation: { ...prev.presentation, staticItems: items },
      };
    });
  };

  const handleSaveMain = async () => {
    const trimmedName = name.trim();
    if (!trimmedName) return;
    setSavingMain(true);
    setSaveError(null);
    try {
      const cleanedComp = stripDisplayTargetScope(composition, isClientAgnostic);
      const finalConfig = syncLegacyConfigFromComposition(viewType, cleanedComp);

      if (isSavedViewMode && onSaveSavedView) {
        await onSaveSavedView({
          name: trimmedName,
          description: description.trim(),
          viewType,
          config: finalConfig,
        });
      } else if (isTemplateViewMode && onSaveTemplateView) {
        await onSaveTemplateView({
          name: trimmedName,
          isDefault,
          viewType,
          config: finalConfig,
        });
      } else if (isDisplayMode && onSaveDisplay) {
        await onSaveDisplay({
          name: trimmedName,
          language: resolvedLanguage,
          targetClientId: effectiveTargetClientId,
          clientSubsetIds,
          viewType,
          viewConfig: finalConfig,
        });
      }
      onClose();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingMain(false);
    }
  };

  const canApplyLive =
    (isDisplayMode && Boolean(onApplyDisplayLive)) ||
    (isSavedViewMode && Boolean(onApplySavedViewLive));

  const handleApplyLive = async () => {
    const trimmedName = name.trim();
    if (!trimmedName || !canApplyLive) return;
    setApplyingLive(true);
    setSaveError(null);
    try {
      const cleanedComp = stripDisplayTargetScope(composition, isClientAgnostic);
      const finalConfig = syncLegacyConfigFromComposition(viewType, cleanedComp);

      if (isSavedViewMode && onApplySavedViewLive) {
        await onApplySavedViewLive({
          name: trimmedName,
          description: description.trim(),
          viewType,
          config: finalConfig,
        });
      } else if (isDisplayMode && onApplyDisplayLive) {
        await onApplyDisplayLive({
          name: trimmedName,
          language: resolvedLanguage,
          targetClientId: effectiveTargetClientId,
          clientSubsetIds,
          viewType,
          viewConfig: finalConfig,
        });
      }

      baselineSnapshotRef.current = makeSnapshot({
        name: trimmedName,
        description,
        isDefault,
        viewType,
        composition: cleanedComp,
        languageChoice,
        customLanguage,
        targetClientId,
        clientSubsetIds,
      });
      showToast(t('viewCustomizer.applyLiveSuccess'));
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err));
    } finally {
      setApplyingLive(false);
    }
  };

  const handleSaveAsPresetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = presetNameInput.trim();
    if (!trimmed) return;
    setSavingPreset(true);
    setSavePresetError(null);
    try {
      const cleanComp = stripDisplayTargetScope(composition, isClientAgnostic);
      const configToSave = syncLegacyConfigFromComposition(viewType, cleanComp);
      const created = await createSavedView({
        name: trimmed,
        description: presetDescInput.trim(),
        viewType,
        config: configToSave,
      });
      onSavedViewsChange?.([...savedViews, created]);
      setSavePresetOpen(false);
      setPresetNameInput('');
      setPresetDescInput('');
      showToast(t('viewCustomizer.saveAsPresetSuccess', { name: created.name }));
    } catch (err) {
      setSavePresetError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingPreset(false);
    }
  };

  const handleSaveRenamePreset = async (preset: SavedViewPreset) => {
    const trimmed = renamePresetText.trim();
    if (!trimmed) return;
    setRenamingBusy(true);
    try {
      const updated = await updateSavedView(preset.id, { name: trimmed });
      onSavedViewsChange?.(
        savedViews.map((sv) => (sv.id === preset.id ? updated : sv))
      );
      setRenamingPresetId(null);
      showToast(t('viewCustomizer.presetRenamedToast'));
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err));
    } finally {
      setRenamingBusy(false);
    }
  };

  const handleConfirmDeletePreset = async () => {
    if (!deletePresetTarget) return;
    setDeletingPreset(true);
    try {
      await deleteSavedView(deletePresetTarget.id);
      onSavedViewsChange?.(
        savedViews.filter((sv) => sv.id !== deletePresetTarget.id)
      );
      setDeletePresetTarget(null);
      showToast(t('viewCustomizer.presetDeletedToast'));
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err));
      setDeletePresetTarget(null);
    } finally {
      setDeletingPreset(false);
    }
  };

  const tabOptions: Array<SegmentedTabOption<StudioTab>> = [
    {
      value: 'builder',
      label: t('viewCustomizer.tabs.builder'),
      count: composition.blocks.length,
    },
    {
      value: 'extras',
      label: isCreatingNewView
        ? t('viewCustomizer.tabs.extras')
        : t('viewCustomizer.tabs.presentation'),
    },
  ];

  const availableZones = VALID_ZONES_MAP[composition.canvasLayout];
  const blankPreset: BuiltInViewPreset = useMemo(() => createBlankViewPreset(), []);
  const previewTemplateSlots = previewTemplate?.slots ?? [];

  const blocksByZone = useMemo(() => {
    const groups: Array<{ zone: ViewBlockZone; items: Array<{ block: ViewLayoutBlock; index: number }> }> = [];
    for (const zone of availableZones) {
      const items = composition.blocks
        .map((block, index) => ({ block, index }))
        .filter((entry) => entry.block.zone === zone);
      if (items.length > 0) {
        groups.push({ zone, items });
      }
    }
    const leftovers = composition.blocks
      .map((block, index) => ({ block, index }))
      .filter((entry) => !availableZones.includes(entry.block.zone));
    if (leftovers.length > 0) {
      groups.push({ zone: 'main', items: leftovers });
    }
    return groups;
  }, [availableZones, composition.blocks]);

  const activeZone: ViewBlockZone =
    activeZoneOverride && availableZones.includes(activeZoneOverride)
      ? activeZoneOverride
      : selectedBlock && availableZones.includes(selectedBlock.zone)
        ? selectedBlock.zone
        : (availableZones[0] ?? 'main');

  const activeZoneBlocks = useMemo(
    () =>
      blocksByZone.find((g) => g.zone === activeZone)?.items ?? [],
    [blocksByZone, activeZone]
  );

  const getSidebarWidthKey = (pct: number): 'narrow' | 'normal' | 'wide' => {
    if (pct <= 19) return 'narrow';
    if (pct >= 27) return 'wide';
    return 'normal';
  };

  const modalTitle =
    resolvedMode === 'saved_view'
      ? t('viewCustomizer.titleSavedView', { name: name.trim() || initialName })
      : resolvedMode === 'new_saved_view'
        ? t('viewCustomizer.titleNewSavedView')
        : resolvedMode === 'template_view'
          ? t('viewCustomizer.titleTemplateView', { name: name.trim() || initialName })
          : t('viewCustomizer.titleDisplay', { name: name.trim() || initialName });

  const modalSubtitle =
    isSavedViewMode
      ? t('viewCustomizer.subtitleSavedView')
      : isTemplateViewMode
        ? t('viewCustomizer.subtitleTemplateView')
        : t('viewCustomizer.subtitleDisplay');

  const anyNestedModalOpen =
    savePresetOpen ||
    addBlockPickerOpen ||
    symbolPickerTarget !== null ||
    discardConfirmOpen ||
    pendingPresetApply !== null ||
    clearMediaTarget !== null ||
    deleteBoardItemTarget !== null ||
    deletePresetTarget !== null ||
    deleteBlockTarget !== null;

  return (
    <>
      <ModalShell
        open={open}
        onClose={requestClose}
        size="xl"
        className="!max-w-[1320px]"
        closeOnBackdrop={!savingMain && !anyNestedModalOpen}
        closeOnEscape={!savingMain && !anyNestedModalOpen}
        title={modalTitle}
        subtitle={modalSubtitle}
        headerIcon={<SlidersHorizontal className="h-5 w-5" />}
        headerIconTone="petrol"
        closeLabel={t('common.close')}
        bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden"
        footer={
          <>
            <Button
              variant="secondary"
              disabled={savingMain}
              onClick={requestClose}
            >
              {t('common.cancel')}
            </Button>

            <div className="flex flex-wrap items-center gap-2.5">
              {!isSavedViewMode && (
                <Button
                  variant="secondary"
                  disabled={savingMain}
                  iconLeft={<BookmarkPlus className="h-4 w-4 text-[var(--accent-honey)]" />}
                  onClick={() => {
                    setPresetNameInput(name.trim() || '');
                    setPresetDescInput('');
                    setSavePresetError(null);
                    setSavePresetOpen(true);
                  }}
                >
                  {t('viewCustomizer.saveAsPresetBtn')}
                </Button>
              )}

              {canApplyLive && (
                <Button
                  variant="warm"
                  loading={applyingLive}
                  disabled={savingMain || !name.trim()}
                  iconLeft={<Radio className="h-4 w-4" />}
                  onClick={() => void handleApplyLive()}
                >
                  {t('viewCustomizer.applyLiveBtn')}
                </Button>
              )}

              <Button
                variant="primary"
                loading={savingMain}
                disabled={applyingLive || !name.trim()}
                iconLeft={<Check className="h-4 w-4" />}
                onClick={() => void handleSaveMain()}
              >
                {isSavedViewMode
                  ? t('viewCustomizer.saveSavedViewBtn')
                  : isTemplateViewMode
                    ? t('viewCustomizer.saveTemplateViewBtn')
                    : t('viewCustomizer.saveDisplayBtn')}
              </Button>
            </div>
          </>
        }
      >
        {/* Hidden file inputs for media uploads */}
        <input
          ref={posterInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file && selectedBlock) {
              void handleUploadImage(file, (imageUrl) => {
                updateBlock(selectedBlock.id, (prev) => ({
                  ...prev,
                  presentation: {
                    ...prev.presentation,
                    imageUrl,
                    symbolId: null,
                  },
                }));
              });
            }
          }}
        />
        <input
          ref={staticCardInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file && selectedBlock) {
              void handleUploadImage(file, (imageUrl) => {
                updateBlock(selectedBlock.id, (prev) => ({
                  ...prev,
                  presentation: {
                    ...prev.presentation,
                    imageUrl,
                    symbolId: null,
                  },
                }));
              });
            }
          }}
        />
        <input
          ref={boardItemInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            const targetItemId = pendingBoardItemIdRef.current;
            pendingBoardItemIdRef.current = null;
            if (file && selectedBlock && targetItemId) {
              void handleUploadImage(file, (imageUrl) => {
                updateBlock(selectedBlock.id, (prev) => ({
                  ...prev,
                  presentation: {
                    ...prev.presentation,
                    staticItems: (prev.presentation.staticItems ?? []).map((item) =>
                      item.id === targetItemId
                        ? { ...item, imageUrl, symbolId: null }
                        : item
                    ),
                  },
                }));
              });
            }
          }}
        />

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
          {/* LEFT PANE: Hardware Frame Switcher + Live Direct-Click Preview */}
          <section className="bg-magnet-dots flex shrink-0 flex-col gap-3 border-b border-[var(--border-hairline)] p-4 lg:w-[50%] lg:border-r lg:border-b-0 lg:overflow-y-auto">
            {/* Preview Display Format Switcher */}
            <div className="space-y-1.5 rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-card)] px-3 py-2.5 shadow-[var(--shadow-tile)]">
              <div className="text-[11px] font-extrabold tracking-[0.06em] text-[var(--ink-secondary)] uppercase">
                {t('viewCustomizer.previewDisplayLabel')}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {PREVIEW_HARDWARE_PRESETS.map((hw) => {
                  const active = hardwarePresetId === hw.id;
                  return (
                    <Button
                      key={hw.id}
                      size="sm"
                      variant={active ? 'primary' : 'secondary'}
                      onClick={() => setHardwarePresetId(hw.id)}
                      className="!min-h-[38px] px-2.5 text-xs"
                    >
                      {t(hw.labelKey, hw.fallbackLabel)}
                    </Button>
                  );
                })}
                {deviceResolution && (
                  <Button
                    size="sm"
                    variant={hardwarePresetId === '__device__' ? 'primary' : 'secondary'}
                    onClick={() => setHardwarePresetId('__device__')}
                    className="!min-h-[38px] px-2.5 text-xs font-mono tabular-nums"
                  >
                    {t('viewCustomizer.previewThisDevice', {
                      width: deviceResolution.width,
                      height: deviceResolution.height,
                    })}
                  </Button>
                )}
              </div>
            </div>

            {/* Preview Status + Template Switcher + Unplanned Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-card-sub)] px-3 py-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 text-xs font-extrabold text-[var(--ink-primary)]">
                  <Eye className="h-3.5 w-3.5 text-[var(--brand-petrol)]" />
                  <span>{t('viewCustomizer.previewHeaderTitle')}</span>
                </span>
                <span
                  className={`rounded-[7px] border px-2 py-0.5 text-[11px] font-bold ${
                    simulateUnplanned
                      ? 'border-[var(--sem-warning-border)] bg-[var(--sem-warning-soft)] text-[var(--sem-warning-deep)]'
                      : usesTodayPublishedPlan
                        ? 'border-[var(--sem-success-border)] bg-[var(--sem-success-soft)] text-[var(--sem-success-deep)]'
                        : 'border-[var(--accent-honey-border)] bg-[var(--accent-honey-soft)] text-[var(--accent-honey-deep)]'
                  }`}
                >
                  {simulateUnplanned
                    ? t('viewCustomizer.previewUnplannedBadge')
                    : usesTodayPublishedPlan
                      ? t('viewCustomizer.previewTodayBadge')
                      : t('viewCustomizer.previewSampleBadge')}
                </span>
                {previewLoading && !simulateUnplanned && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--brand-petrol)]" />
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant={simulateUnplanned ? 'warm' : 'secondary'}
                  onClick={() => setSimulateUnplanned((v) => !v)}
                  className="!min-h-[36px] px-2.5 text-xs"
                >
                  {t('viewCustomizer.previewUnplannedToggle')}
                </Button>
                {templates.length > 1 && !simulateUnplanned && (
                  <SelectField
                    aria-label={t('viewCustomizer.previewTemplateLabel')}
                    value={previewTemplate?.id ?? ''}
                    onChange={(e) => setPreviewTemplateId(e.target.value)}
                    className="!min-h-[36px] !w-auto !rounded-[8px] !px-2.5 !py-1 !text-xs font-bold"
                  >
                    {templates.map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>
                        {tpl.name}
                      </option>
                    ))}
                  </SelectField>
                )}
              </div>
            </div>

            {/* Simulated Clock Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-card-sub)] px-3 py-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-[var(--accent-honey)]" />
                {CLOCK_PRESETS.map((preset) => (
                  <Button
                    key={preset}
                    size="sm"
                    variant={simTime === preset ? 'warm' : 'secondary'}
                    onClick={() => setSimTime(preset)}
                    className="font-mono tabular-nums !min-h-[36px] px-2 text-xs"
                  >
                    {preset}
                  </Button>
                ))}
              </div>
              <div className="w-[112px]">
                <TimeInput
                  aria-label={t('wizard.displayPreviewTimeLabel')}
                  value={simTime}
                  onChange={(e) => setSimTime(e.target.value)}
                  className="!min-h-[36px] !px-2 !py-1 !text-xs"
                />
              </div>
            </div>

            {/* Quick Display Language & Target Resident Selectors (only in display mode) */}
            {isDisplayMode && (
              <div className="grid gap-2.5 rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-card)] p-3 sm:grid-cols-2">
                <FormField
                  label={
                    <span className="inline-flex items-center gap-1">
                      <Globe className="h-3.5 w-3.5 text-[var(--brand-petrol)]" />
                      <span>{t('displaysPage.languageLabel')}</span>
                    </span>
                  }
                  htmlFor="customizer-display-lang"
                >
                  <SelectField
                    id="customizer-display-lang"
                    value={languageChoice}
                    onChange={(e) => setLanguageChoice(e.target.value)}
                    className="!min-h-[40px] !text-[13.5px]"
                  >
                    {BUNDLED_DISPLAY_LANGUAGES.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.nativeName} ({lang.code.toUpperCase()})
                      </option>
                    ))}
                    <option value="__custom__">
                      {t('displaysPage.customLanguageOption')}
                    </option>
                  </SelectField>
                </FormField>

                {languageChoice === '__custom__' && (
                  <FormField
                    label={t('displaysPage.customLanguageOption')}
                    htmlFor="customizer-custom-lang"
                  >
                    <TextInput
                      id="customizer-custom-lang"
                      value={customLanguage}
                      placeholder={t('displaysPage.customLanguagePlaceholder')}
                      onChange={(e) => setCustomLanguage(e.target.value)}
                      className="!min-h-[40px] !text-[13.5px]"
                    />
                  </FormField>
                )}

                {capabilities.usesTargetClient && (
                  <FormField
                    label={
                      <span className="inline-flex items-center gap-1 text-[var(--role-client-deep)]">
                        <User className="h-3.5 w-3.5 text-[var(--role-client)]" />
                        <span>{t('displaysPage.targetClientLabel')}</span>
                      </span>
                    }
                    htmlFor="customizer-target-client"
                    className={languageChoice === '__custom__' ? 'sm:col-span-2' : ''}
                  >
                    <SelectField
                      id="customizer-target-client"
                      value={targetClientId}
                      onChange={(e) => setTargetClientId(e.target.value)}
                      className="!min-h-[40px] !border-[var(--role-client-border)] !bg-[var(--role-client-soft)]/50 !text-[13.5px] font-bold"
                    >
                      <option value="">{t('displaysPage.noClientSelected')}</option>
                      {eligibleClients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </SelectField>
                  </FormField>
                )}
              </div>
            )}

            {/* Bounded Scaled Hardware Preview Frame with Direct Block Selection */}
            <div className="flex min-h-[260px] flex-1 flex-col items-center justify-center gap-2 py-1">
              {previewError && !effectivePreviewPayload ? (
                <NoticeBanner tone="warning" className="max-w-md">
                  {t('viewCustomizer.previewFallbackNotice')}
                </NoticeBanner>
              ) : (
                <div
                  style={{
                    aspectRatio: `${activeHardware.width} / ${activeHardware.height}`,
                  }}
                  className={`mx-auto overflow-hidden rounded-[20px] bg-[#F3EDE2] ring-[5px] ring-[#23201B] shadow-[var(--shadow-modal)] ${
                    isPortraitFrame
                      ? 'h-[min(42dvh,380px)] max-w-full lg:h-[min(56dvh,540px)]'
                      : 'w-full max-w-[min(680px,calc(52dvh*16/9))]'
                  }`}
                >
                  <ScaledDisplayPreview
                    isPortrait={isPortraitFrame}
                    virtualWidth={activeHardware.width}
                    virtualHeight={activeHardware.height}
                    selectedBlockId={selectedBlock?.id ?? null}
                    onSelectBlock={(id) => {
                      setSelectedBlockId(id);
                      setActiveZoneOverride(null);
                      setActiveTab('builder');
                    }}
                    payload={effectivePreviewPayload}
                    fallbackDisplayId={displayId ?? 'preview-stateless'}
                    effectiveNow={effectiveNow}
                    wsConnected={true}
                    simulatedTimeLabel={simTime}
                  />
                </div>
              )}
              <p className="text-[11.5px] font-medium text-[var(--ink-muted)]">
                {t('viewCustomizer.previewClickToSelectHint')} ·{' '}
                <span className="font-mono tabular-nums">
                  {activeHardware.width}×{activeHardware.height}
                </span>
              </p>
            </div>
          </section>

          {/* RIGHT PANE: Direct Contextual Studio */}
          <section className="flex min-h-0 flex-1 flex-col bg-[var(--bg-card)]">
            <div className="shrink-0 space-y-3 border-b border-[var(--border-hairline)] bg-[var(--bg-card)] px-5 py-4">
              {saveError && <NoticeBanner tone="danger">{saveError}</NoticeBanner>}
              {mediaUploadError && <NoticeBanner tone="danger">{mediaUploadError}</NoticeBanner>}
              {studioToast && <NoticeBanner tone="success">{studioToast}</NoticeBanner>}
              {resolvedMode === 'saved_view' && linkedDisplayCount > 0 && (
                <NoticeBanner tone="info">
                  {t('viewCustomizer.liveLinkedDisplaysNotice', {
                    count: linkedDisplayCount,
                  })}
                </NoticeBanner>
              )}

              <div className="flex flex-wrap items-end justify-between gap-3">
                <FormField
                  label={
                    isSavedViewMode
                      ? t('viewCustomizer.savedViewNameLabel')
                      : isTemplateViewMode
                        ? t('viewCustomizer.templateViewNameLabel')
                        : t('viewCustomizer.displayNameLabel')
                  }
                  htmlFor="customizer-view-name"
                  className="min-w-[200px] flex-1"
                >
                  <TextInput
                    id="customizer-view-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="font-bold"
                  />
                </FormField>

                {(isTemplateViewMode || isSavedViewMode) && (
                  <span className="inline-flex items-center gap-1.5 rounded-[9px] border border-[var(--sem-success-border)] bg-[var(--sem-success-soft)] px-2.5 py-1.5 text-xs font-bold text-[var(--sem-success-deep)]">
                    <Check className="h-3.5 w-3.5" />
                    <span>{t('viewCustomizer.clientAgnosticBadge')}</span>
                  </span>
                )}
              </div>

              {isSavedViewMode && (
                <FormField
                  label={t('viewCustomizer.savedViewDescLabel')}
                  htmlFor="customizer-saved-desc"
                >
                  <TextInput
                    id="customizer-saved-desc"
                    maxLength={240}
                    value={description}
                    placeholder={t('viewCustomizer.savedViewDescPlaceholder')}
                    onChange={(e) => setDescription(e.target.value)}
                    className="!min-h-[40px] !text-[13.5px]"
                  />
                </FormField>
              )}

              {isTemplateViewMode && (
                <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 text-xs font-bold text-[var(--ink-secondary)]">
                  <input
                    type="checkbox"
                    checked={isDefault}
                    onChange={(e) => setIsDefault(e.target.checked)}
                    className="h-4 w-4 accent-[var(--brand-petrol)]"
                  />
                  <span>{t('viewCustomizer.templateViewDefaultLabel')}</span>
                </label>
              )}

              <FormField
                label={t('viewCustomizer.layoutArchetypeHeading')}
                htmlFor="customizer-canvas-layout"
              >
                <VisualDropdown<ViewCanvasLayout>
                  id="customizer-canvas-layout"
                  ariaLabel={t('viewCustomizer.layoutArchetypeHeading')}
                  value={composition.canvasLayout}
                  onChange={handleLayoutChange}
                  options={(
                    [
                      'single_column',
                      'sidebar_main',
                      'split_horizontal',
                      'split_vertical',
                      'grid',
                    ] as ViewCanvasLayout[]
                  ).map((layout) => ({
                    value: layout,
                    label: t(`viewCustomizer.archetypes.${layout}.label`),
                    icon: <LayoutArchetypeIcon layout={layout} />,
                  }))}
                />
              </FormField>

              <SegmentedTabs
                options={tabOptions}
                value={activeTab}
                onChange={setActiveTab}
                fullWidth
                size="sm"
                ariaLabel={t('viewCustomizer.previewHeaderTitle')}
              />
            </div>

            <div className="pe-modal-scroll min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
              {/* TAB 1: AUFBAU & BLOCK (Direct Contextual Studio) */}
              {activeTab === 'builder' && (
                <div className="space-y-4">
                  {/* Block Tabs & Contextual Selected-Block Inspector */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11.5px] font-extrabold tracking-[0.06em] text-[var(--ink-secondary)] uppercase">
                        {t('viewCustomizer.blocksHeading', {
                          count: composition.blocks.length,
                        })}
                      </span>
                      <Button
                        size="sm"
                        variant="primary"
                        iconLeft={<Plus className="h-4 w-4" />}
                        onClick={() => {
                          setAddBlockZone(activeZone);
                          setAddBlockPickerOpen(true);
                        }}
                      >
                        {t('viewCustomizer.addBlockBtn')}
                      </Button>
                    </div>

                    {/* Area / Zone Tabs (e.g. Seitenleiste, Hauptbereich, Fußbereich) */}
                    <div
                      role="tablist"
                      aria-label={t('viewCustomizer.blocksHeading', {
                        count: composition.blocks.length,
                      })}
                      className="flex flex-wrap gap-1.5"
                    >
                      {availableZones.map((zone) => {
                        const zoneItems =
                          blocksByZone.find((g) => g.zone === zone)?.items ?? [];
                        const isZoneActive = zone === activeZone;
                        return (
                          <button
                            key={zone}
                            type="button"
                            role="tab"
                            aria-selected={isZoneActive}
                            onClick={() => {
                              setActiveZoneOverride(zone);
                              if (
                                zoneItems.length > 0 &&
                                !zoneItems.some((entry) => entry.block.id === selectedBlock?.id)
                              ) {
                                setSelectedBlockId(zoneItems[0].block.id);
                              }
                            }}
                            className={`flex min-h-[42px] cursor-pointer items-center gap-2 rounded-[11px] border-[1.5px] px-3.5 py-1.5 text-[13px] font-bold transition ${
                              isZoneActive
                                ? 'border-[var(--brand-petrol)] bg-[var(--brand-petrol-soft)]/70 text-[var(--brand-petrol-deep)] shadow-[0_2px_0_#9EC7D0]'
                                : 'border-[var(--border-default)] bg-[#FFFFFF] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
                            }`}
                          >
                            <span>{t(`viewCustomizer.zones.${zone}`)}</span>
                            <span
                              className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 font-mono text-[11px] font-bold tabular-nums ${
                                isZoneActive
                                  ? 'bg-[var(--brand-petrol)] text-[#FFFFFF]'
                                  : 'bg-[var(--bg-card-sub)] text-[var(--ink-muted)]'
                              }`}
                            >
                              {zoneItems.length}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Block Selector (shown only when the active area contains 2+ blocks) */}
                    {activeZoneBlocks.length > 1 && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {activeZoneBlocks.map(({ block }) => {
                          const isSelected = block.id === selectedBlock?.id;
                          const BlockIcon = getBlockKindIcon(block.kind);
                          const displayTitle =
                            block.title?.trim() ||
                            t(`viewCustomizer.blockKinds.${block.kind}`);
                          return (
                            <button
                              key={block.id}
                              type="button"
                              aria-pressed={isSelected}
                              onClick={() => setSelectedBlockId(block.id)}
                              className={`flex min-h-[38px] max-w-full cursor-pointer items-center gap-1.5 rounded-[9px] border px-2.5 py-1 text-left text-[12px] font-bold transition ${
                                isSelected
                                  ? 'border-[var(--brand-petrol)] bg-[#FFFDF8] text-[var(--brand-petrol-deep)] shadow-[0_1px_0_#9EC7D0]'
                                  : 'border-[var(--border-default)] bg-[var(--bg-card-sub)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
                              }`}
                            >
                              <BlockIcon className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate">{displayTitle}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* EMPTY ZONE STATE */}
                  {activeZoneBlocks.length === 0 && (
                    <Card
                      variant="well"
                      padding="md"
                      className="flex flex-col items-center justify-center gap-2.5 border-dashed border-[var(--border-strong)] py-6 text-center"
                    >
                      <span className="text-[13px] font-semibold text-[var(--ink-secondary)]">
                        {t(`viewCustomizer.zones.${activeZone}`)}
                      </span>
                      <Button
                        size="sm"
                        variant="secondary"
                        iconLeft={<Plus className="h-4 w-4" />}
                        onClick={() => {
                          setAddBlockZone(activeZone);
                          setAddBlockPickerOpen(true);
                        }}
                      >
                        {t('viewCustomizer.addBlockBtn')}
                      </Button>
                    </Card>
                  )}

                  {/* CONTEXTUAL SELECTED-BLOCK INSPECTOR */}
                  {activeZoneBlocks.length > 0 && selectedBlock && (() => {
                    const selectedBlockIndex = composition.blocks.findIndex(
                      (b) => b.id === selectedBlock.id
                    );
                    const selectedDisplayTitle =
                      selectedBlock.title?.trim() ||
                      t(`viewCustomizer.blockKinds.${selectedBlock.kind}`);
                    return (
                    <Card
                      variant="well"
                      padding="md"
                      className="space-y-4 border-[var(--brand-petrol-border)]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          {(() => {
                            const Icon = getBlockKindIcon(selectedBlock.kind);
                            return <Icon className="h-4.5 w-4.5 shrink-0 text-[var(--brand-petrol)]" />;
                          })()}
                          <h4 className="truncate font-display text-[17px] font-semibold text-[var(--ink-primary)]">
                            {selectedDisplayTitle}
                          </h4>
                          <span className="shrink-0 rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-card)] px-2 py-0.5 text-[11px] font-bold text-[var(--ink-secondary)]">
                            {t(`viewCustomizer.blockKinds.${selectedBlock.kind}`)}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={selectedBlockIndex <= 0}
                            aria-label={t('viewCustomizer.blockMoveUp')}
                            title={t('viewCustomizer.blockMoveUp')}
                            iconLeft={<ArrowUp className="h-3.5 w-3.5" />}
                            onClick={() => handleMoveBlock(selectedBlockIndex, -1)}
                            className="!min-h-[38px] !min-w-[38px] !px-0"
                          />
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={
                              selectedBlockIndex === -1 ||
                              selectedBlockIndex >= composition.blocks.length - 1
                            }
                            aria-label={t('viewCustomizer.blockMoveDown')}
                            title={t('viewCustomizer.blockMoveDown')}
                            iconLeft={<ArrowDown className="h-3.5 w-3.5" />}
                            onClick={() => handleMoveBlock(selectedBlockIndex, 1)}
                            className="!min-h-[38px] !min-w-[38px] !px-0"
                          />
                          <Button
                            size="sm"
                            variant="danger-soft"
                            disabled={composition.blocks.length <= 1}
                            aria-label={`${t('common.delete')}: ${selectedDisplayTitle}`}
                            title={t('common.delete')}
                            iconLeft={<Trash2 className="h-3.5 w-3.5" />}
                            onClick={() => setDeleteBlockTarget(selectedBlock)}
                            className="!min-h-[38px] !min-w-[38px] !px-0"
                          />
                        </div>
                      </div>

                      {/* Common: Zone + Weight (only when weight affects layout) + Title + showTitle */}
                      {(() => {
                        const canAdjustWeight =
                          (composition.canvasLayout === 'grid' &&
                            selectedBlock.zone !== 'sidebar' &&
                            composition.presentation.gridColumns > 1) ||
                          ((composition.canvasLayout === 'split_horizontal' ||
                            composition.canvasLayout === 'split_vertical') &&
                            (selectedBlock.zone === 'main' ||
                              selectedBlock.zone === 'secondary')) ||
                          (selectedBlock.zone !== 'sidebar' &&
                            activeZoneBlocks.length > 1);
                        return (
                          <div
                            className={`grid gap-3 ${canAdjustWeight ? 'sm:grid-cols-2' : ''}`}
                          >
                            <FormField
                              label={t('viewCustomizer.blockZoneLabel')}
                              htmlFor={`sel-zone-${selectedBlock.id}`}
                            >
                              <SelectField
                                id={`sel-zone-${selectedBlock.id}`}
                                value={selectedBlock.zone}
                                onChange={(e) => {
                                  const nextZone = e.target.value as ViewBlockZone;
                                  updateBlock(selectedBlock.id, (prev) => ({
                                    ...prev,
                                    zone: nextZone,
                                  }));
                                  setActiveZoneOverride(nextZone);
                                }}
                                className="!min-h-[44px]"
                              >
                                {availableZones.map((z) => (
                                  <option key={z} value={z}>
                                    {t(`viewCustomizer.zones.${z}`)}
                                  </option>
                                ))}
                              </SelectField>
                            </FormField>

                            {canAdjustWeight && (
                              <FormField label={t('viewCustomizer.blockWeightLabel')}>
                                <div className="flex gap-1.5">
                                  <Button
                                    size="sm"
                                    variant={selectedBlock.flexWeight <= 1 ? 'primary' : 'secondary'}
                                    onClick={() =>
                                      updateBlock(selectedBlock.id, (prev) => ({
                                        ...prev,
                                        flexWeight: 1,
                                      }))
                                    }
                                    className="flex-1"
                                  >
                                    {t('viewCustomizer.blockWeightNormal')}
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant={selectedBlock.flexWeight > 1 ? 'primary' : 'secondary'}
                                    onClick={() =>
                                      updateBlock(selectedBlock.id, (prev) => ({
                                        ...prev,
                                        flexWeight: 2,
                                      }))
                                    }
                                    className="flex-1"
                                  >
                                    {t('viewCustomizer.blockWeightEmphasized')}
                                  </Button>
                                </div>
                              </FormField>
                            )}
                          </div>
                        );
                      })()}

                      {selectedBlock.kind !== 'image_poster' && (
                        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                          <FormField
                            label={t('viewCustomizer.blockTitleLabel')}
                            htmlFor={`sel-title-${selectedBlock.id}`}
                          >
                            <TextInput
                              id={`sel-title-${selectedBlock.id}`}
                              value={selectedBlock.title ?? ''}
                              placeholder={t('viewCustomizer.blockTitlePlaceholder')}
                              onChange={(e) =>
                                updateBlock(selectedBlock.id, (prev) => ({
                                  ...prev,
                                  title: e.target.value || null,
                                }))
                              }
                            />
                          </FormField>
                          <ToggleSwitch
                            checked={selectedBlock.presentation.showTitle}
                            onChange={(val) =>
                              updateBlock(selectedBlock.id, (prev) => ({
                                ...prev,
                                presentation: { ...prev.presentation, showTitle: val },
                              }))
                            }
                            label={t('viewCustomizer.blockTitleShowToggle')}
                          />
                        </div>
                      )}

                      {/* SCHEDULE_WINDOW & SLOT_CARDS INSPECTOR */}
                      {(selectedBlock.kind === 'schedule_window' ||
                        selectedBlock.kind === 'slot_cards') && (
                        <div className="space-y-4 border-t border-[#D7CCB7] pt-4">
                          <FormField
                            label={t('viewCustomizer.filterTimeWindowLabel')}
                            htmlFor="sel-time-window"
                          >
                            <SelectField
                              id="sel-time-window"
                              value={selectedBlock.filter.timeWindow}
                              onChange={(e) => {
                                const nextTw = e.target.value as ViewTimeWindow;
                                updateBlock(selectedBlock.id, (prev) => ({
                                  ...prev,
                                  filter: {
                                    ...prev.filter,
                                    timeWindow: nextTw,
                                    timeRangeStart:
                                      nextTw === 'time_range'
                                        ? prev.filter.timeRangeStart || '07:00'
                                        : prev.filter.timeRangeStart,
                                    timeRangeEnd:
                                      nextTw === 'time_range'
                                        ? prev.filter.timeRangeEnd || '13:00'
                                        : prev.filter.timeRangeEnd,
                                  },
                                }));
                              }}
                            >
                              {(
                                [
                                  'current_and_next',
                                  'current',
                                  'next',
                                  'upcoming_pair',
                                  'remaining_today',
                                  'all_today',
                                  'time_range',
                                  'rolling_window',
                                  'pinned_slot',
                                ] as ViewTimeWindow[]
                              ).map((tw) => (
                                <option key={tw} value={tw}>
                                  {t(`viewCustomizer.timeWindows.${tw}`)}
                                </option>
                              ))}
                            </SelectField>
                          </FormField>

                          {/* Time Range controls */}
                          {selectedBlock.filter.timeWindow === 'time_range' && (
                            <div className="space-y-2.5 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] p-3">
                              <div className="grid grid-cols-2 gap-3">
                                <FormField
                                  label={t('viewCustomizer.filterTimeRangeStart')}
                                  htmlFor="sel-range-start"
                                >
                                  <TimeInput
                                    id="sel-range-start"
                                    value={selectedBlock.filter.timeRangeStart ?? '07:00'}
                                    onChange={(e) =>
                                      updateBlock(selectedBlock.id, (prev) => ({
                                        ...prev,
                                        filter: {
                                          ...prev.filter,
                                          timeRangeStart: e.target.value || null,
                                        },
                                      }))
                                    }
                                  />
                                </FormField>
                                <FormField
                                  label={t('viewCustomizer.filterTimeRangeEnd')}
                                  htmlFor="sel-range-end"
                                >
                                  <TimeInput
                                    id="sel-range-end"
                                    value={selectedBlock.filter.timeRangeEnd ?? '13:00'}
                                    onChange={(e) =>
                                      updateBlock(selectedBlock.id, (prev) => ({
                                        ...prev,
                                        filter: {
                                          ...prev.filter,
                                          timeRangeEnd: e.target.value || null,
                                        },
                                      }))
                                    }
                                  />
                                </FormField>
                              </div>
                              <div className="flex flex-wrap gap-2">
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() =>
                                    updateBlock(selectedBlock.id, (prev) => ({
                                      ...prev,
                                      filter: {
                                        ...prev.filter,
                                        timeRangeStart: '07:00',
                                        timeRangeEnd: '13:00',
                                      },
                                    }))
                                  }
                                >
                                  {t('viewCustomizer.filterTimeRangeMorning')}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() =>
                                    updateBlock(selectedBlock.id, (prev) => ({
                                      ...prev,
                                      filter: {
                                        ...prev.filter,
                                        timeRangeStart: '13:00',
                                        timeRangeEnd: '18:00',
                                      },
                                    }))
                                  }
                                >
                                  {t('viewCustomizer.filterTimeRangeAfternoon')}
                                </Button>
                              </div>
                            </div>
                          )}

                          {/* Rolling Window controls */}
                          {selectedBlock.filter.timeWindow === 'rolling_window' && (
                            <FormField label={t('viewCustomizer.filterRollingLabel')}>
                              <div className="flex flex-wrap gap-2">
                                {ROLLING_HOUR_OPTIONS.map((hrs) => {
                                  const mins = hrs * 60;
                                  const active =
                                    selectedBlock.filter.rollingMinutesAhead === mins;
                                  return (
                                    <Button
                                      key={hrs}
                                      size="sm"
                                      variant={active ? 'primary' : 'secondary'}
                                      onClick={() =>
                                        updateBlock(selectedBlock.id, (prev) => ({
                                          ...prev,
                                          filter: {
                                            ...prev.filter,
                                            rollingMinutesAhead: mins,
                                          },
                                        }))
                                      }
                                    >
                                      {t('viewCustomizer.filterRollingHours', { hours: hrs })}
                                    </Button>
                                  );
                                })}
                              </div>
                            </FormField>
                          )}

                          {/* Pinned Slot Picker */}
                          {selectedBlock.filter.timeWindow === 'pinned_slot' && (
                            <FormField
                              label={t('viewCustomizer.filterPinnedSlotLabel')}
                              htmlFor="sel-pinned-slot"
                            >
                              <SelectField
                                id="sel-pinned-slot"
                                value={selectedBlock.filter.pinnedSlotId ?? ''}
                                onChange={(e) => {
                                  const nextId = e.target.value || null;
                                  const found = previewTemplateSlots.find(
                                    (s) => s.id === nextId
                                  );
                                  updateBlock(selectedBlock.id, (prev) => ({
                                    ...prev,
                                    filter: {
                                      ...prev.filter,
                                      pinnedSlotId: nextId,
                                      pinnedSlotTitle: found?.title ?? null,
                                    },
                                  }));
                                }}
                              >
                                <option value="">
                                  {t('viewCustomizer.filterPinnedSlotAuto')}
                                </option>
                                {previewTemplateSlots.map((slot) => (
                                  <option key={slot.id} value={slot.id}>
                                    {slot.startTime ? `${slot.startTime} · ` : ''}
                                    {slot.title}
                                  </option>
                                ))}
                              </SelectField>
                            </FormField>
                          )}

                          {/* SINGLE UNIFIED CONTENT FILTER (entryKinds + normalizeUnifiedBlockFilter) */}
                          <FormField
                            label={t('viewCustomizer.filterUnifiedKindsLabel')}
                            hint={t('viewCustomizer.filterUnifiedKindsHint')}
                          >
                            <div className="flex flex-wrap gap-2">
                              {(
                                [
                                  'meals',
                                  'activities',
                                  'duties',
                                  'infos',
                                  'appointments',
                                ] as ViewEntryKind[]
                              ).map((ek) => {
                                const active = selectedBlock.filter.entryKinds.includes(ek);
                                return (
                                  <Button
                                    key={ek}
                                    size="sm"
                                    aria-pressed={active}
                                    variant={active ? 'primary' : 'secondary'}
                                    onClick={() =>
                                      updateBlock(selectedBlock.id, (prev) => {
                                        const next = active
                                          ? prev.filter.entryKinds.filter((x) => x !== ek)
                                          : [...prev.filter.entryKinds, ek];
                                        if (next.length === 0) return prev;
                                        return {
                                          ...prev,
                                          filter: normalizeUnifiedBlockFilter({
                                            ...prev.filter,
                                            entryKinds: next,
                                          }),
                                        };
                                      })
                                    }
                                  >
                                    {t(`viewCustomizer.entryKindChips.${ek}`)}
                                  </Button>
                                );
                              })}
                            </div>
                          </FormField>

                          {/* Semantic Tags (#tags) */}
                          <FormField
                            label={
                              <span className="inline-flex items-center gap-1">
                                <Hash className="h-3.5 w-3.5 text-[var(--brand-petrol)]" />
                                <span>{t('viewCustomizer.filterTagsLabel')}</span>
                              </span>
                            }
                            hint={t('viewCustomizer.filterTagsHint')}
                          >
                            <div className="flex flex-wrap gap-2">
                              {allAvailableTags.map((tag) => {
                                const active = (selectedBlock.filter.tags ?? []).includes(tag);
                                const translated = t(`viewCustomizer.presetTags.${tag}`, {
                                  defaultValue: '',
                                });
                                return (
                                  <Button
                                    key={tag}
                                    size="sm"
                                    aria-pressed={active}
                                    variant={active ? 'warm' : 'secondary'}
                                    onClick={() =>
                                      updateBlock(selectedBlock.id, (prev) => {
                                        const current = prev.filter.tags ?? [];
                                        const next = active
                                          ? current.filter((x) => x !== tag)
                                          : [...current, tag];
                                        return {
                                          ...prev,
                                          filter: { ...prev.filter, tags: next },
                                        };
                                      })
                                    }
                                  >
                                    {translated || `#${tag}`}
                                  </Button>
                                );
                              })}
                            </div>
                          </FormField>

                          {/* Collapsible Cross-Template Specific Slots Picker */}
                          {crossTemplateSlots.length > 0 && (
                            <div className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)]">
                              <button
                                type="button"
                                aria-expanded={specificSlotsOpen}
                                onClick={() => setSpecificSlotsOpen((v) => !v)}
                                className="flex min-h-[44px] w-full cursor-pointer items-center justify-between px-3.5 py-2 text-left text-xs font-bold text-[var(--ink-primary)]"
                              >
                                <span>
                                  {t('viewCustomizer.filterSpecificSlotsToggle')}
                                  {(selectedBlock.filter.slotTitles.length > 0 ||
                                    selectedBlock.filter.slotIds.length > 0) &&
                                    ` (${Math.max(
                                      selectedBlock.filter.slotTitles.length,
                                      selectedBlock.filter.slotIds.length
                                    )})`}
                                </span>
                                {specificSlotsOpen ? (
                                  <ChevronDown className="h-4 w-4 text-[var(--ink-secondary)]" />
                                ) : (
                                  <ChevronRight className="h-4 w-4 text-[var(--ink-secondary)]" />
                                )}
                              </button>
                              {specificSlotsOpen && (
                                <div className="space-y-2.5 border-t border-[var(--border-hairline)] p-3">
                                  <p className="text-[11.5px] font-medium text-[var(--ink-secondary)]">
                                    {t('viewCustomizer.filterSpecificSlotsCrossHint')}
                                  </p>
                                  <div className="flex flex-wrap gap-1.5">
                                    <Button
                                      size="sm"
                                      variant={
                                        selectedBlock.filter.slotIds.length === 0 &&
                                        selectedBlock.filter.slotTitles.length === 0
                                          ? 'primary'
                                          : 'secondary'
                                      }
                                      onClick={() =>
                                        updateBlock(selectedBlock.id, (prev) => ({
                                          ...prev,
                                          filter: {
                                            ...prev.filter,
                                            slotIds: [],
                                            slotTitles: [],
                                          },
                                        }))
                                      }
                                    >
                                      {t('viewCustomizer.filterSpecificSlotsAll')}
                                    </Button>
                                    {crossTemplateSlots.map((entry) => {
                                      const titleLower = entry.title.trim().toLowerCase();
                                      const isSelected =
                                        selectedBlock.filter.slotTitles.some(
                                          (x) => x.trim().toLowerCase() === titleLower
                                        ) ||
                                        entry.ids.some((id) =>
                                          selectedBlock.filter.slotIds.includes(id)
                                        );
                                      return (
                                        <Button
                                          key={titleLower}
                                          size="sm"
                                          variant={isSelected ? 'primary' : 'secondary'}
                                          onClick={() =>
                                            updateBlock(selectedBlock.id, (prev) => {
                                              const nextIds = isSelected
                                                ? prev.filter.slotIds.filter(
                                                    (id) => !entry.ids.includes(id)
                                                  )
                                                : Array.from(
                                                    new Set([
                                                      ...prev.filter.slotIds,
                                                      ...entry.ids,
                                                    ])
                                                  );
                                              const nextTitles = isSelected
                                                ? prev.filter.slotTitles.filter(
                                                    (tv) =>
                                                      tv.trim().toLowerCase() !==
                                                      titleLower
                                                  )
                                                : Array.from(
                                                    new Set([
                                                      ...prev.filter.slotTitles,
                                                      entry.title,
                                                    ])
                                                  );
                                              return {
                                                ...prev,
                                                filter: {
                                                  ...prev.filter,
                                                  slotIds: nextIds,
                                                  slotTitles: nextTitles,
                                                },
                                              };
                                            })
                                          }
                                        >
                                          {entry.title}
                                        </Button>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {/* CLIENT_FOCUS_CARD NOTICE */}
                      {selectedBlock.kind === 'client_focus_card' && (
                        <NoticeBanner tone="info">
                          {t('viewCustomizer.filterClientFocusHint')}
                        </NoticeBanner>
                      )}

                      {/* STAFF_ROSTER INSPECTOR */}
                      {selectedBlock.kind === 'staff_roster' && (
                        <div className="space-y-3 border-t border-[#D7CCB7] pt-4">
                          <NoticeBanner tone="info">
                            {t('viewCustomizer.blockStaffRosterHint')}
                          </NoticeBanner>
                          <ToggleSwitch
                            checked={
                              selectedBlock.presentation.showCardLabels ??
                              composition.presentation.showCardLabels
                            }
                            onChange={(val) =>
                              updateBlock(selectedBlock.id, (prev) => ({
                                ...prev,
                                presentation: {
                                  ...prev.presentation,
                                  showCardLabels: val,
                                },
                              }))
                            }
                            label={t('viewCustomizer.blockStaffLabelsOverride')}
                          />
                        </div>
                      )}

                      {/* STATIC_CARD & TEXT_NOTE_BANNER INSPECTOR */}
                      {(selectedBlock.kind === 'static_card' ||
                        selectedBlock.kind === 'text_note_banner') && (
                        <div className="space-y-3.5 border-t border-[#D7CCB7] pt-4">
                          {/* Media: Symbol or Uploaded Image */}
                          <div className="flex flex-wrap items-center gap-2.5">
                            <Button
                              size="sm"
                              variant="secondary"
                              iconLeft={<ImagePlus className="h-4 w-4 text-[var(--brand-petrol)]" />}
                              onClick={() =>
                                setSymbolPickerTarget({
                                  kind: 'block',
                                  blockId: selectedBlock.id,
                                })
                              }
                            >
                              {selectedBlock.presentation.symbolId
                                ? t('viewCustomizer.blockChangeSymbolBtn')
                                : t('viewCustomizer.blockPickSymbolBtn')}
                            </Button>

                            <Button
                              size="sm"
                              variant="secondary"
                              loading={uploadingMedia}
                              iconLeft={<Upload className="h-4 w-4 text-[var(--brand-petrol)]" />}
                              onClick={() => staticCardInputRef.current?.click()}
                            >
                              {uploadingMedia
                                ? t('viewCustomizer.blockUploadingImage')
                                : t('viewCustomizer.blockUploadImageBtn')}
                            </Button>

                            {(selectedBlock.presentation.symbolId ||
                              selectedBlock.presentation.imageUrl) && (
                              <Button
                                size="sm"
                                variant="danger-soft"
                                iconLeft={<Trash2 className="h-4 w-4" />}
                                onClick={() =>
                                  setClearMediaTarget({
                                    kind: 'block',
                                    blockId: selectedBlock.id,
                                  })
                                }
                              >
                                {t('viewCustomizer.blockClearMediaBtn')}
                              </Button>
                            )}
                          </div>

                          {/* Thumbnail preview if symbol/image attached */}
                          {(selectedBlock.presentation.imageUrl ||
                            (selectedBlock.presentation.symbolId &&
                              symbolsById.get(selectedBlock.presentation.symbolId))) && (
                            <div className="flex items-center gap-3 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] p-2.5">
                              <img
                                src={
                                  selectedBlock.presentation.imageUrl ||
                                  symbolsById.get(selectedBlock.presentation.symbolId!)?.imageUrl
                                }
                                alt=""
                                className="h-14 w-14 rounded-[8px] object-contain"
                              />
                              <span className="truncate text-xs font-bold text-[var(--ink-secondary)]">
                                {selectedBlock.presentation.imageUrl
                                  ? 'Bild hochgeladen'
                                  : symbolsById.get(selectedBlock.presentation.symbolId!)?.label}
                              </span>
                            </div>
                          )}

                          <FormField
                            label={t('viewCustomizer.blockNoteTextLabel')}
                            htmlFor={`sel-note-${selectedBlock.id}`}
                          >
                            <TextareaField
                              id={`sel-note-${selectedBlock.id}`}
                              rows={3}
                              maxLength={240}
                              value={selectedBlock.presentation.noteText ?? ''}
                              placeholder={t('viewCustomizer.blockNoteTextPlaceholder')}
                              onChange={(e) =>
                                updateBlock(selectedBlock.id, (prev) => ({
                                  ...prev,
                                  presentation: {
                                    ...prev.presentation,
                                    noteText: e.target.value || null,
                                  },
                                }))
                              }
                            />
                          </FormField>

                          {/* Color tone pills */}
                          <FormField label={t('viewCustomizer.blockToneLabel')}>
                            <div className="flex flex-wrap gap-2">
                              {BLOCK_TONE_OPTIONS.map((tone) => {
                                const active =
                                  (selectedBlock.presentation.tone ?? 'amber') === tone;
                                return (
                                  <button
                                    key={tone}
                                    type="button"
                                    onClick={() =>
                                      updateBlock(selectedBlock.id, (prev) => ({
                                        ...prev,
                                        presentation: { ...prev.presentation, tone },
                                      }))
                                    }
                                    className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-[10px] border-2 px-3 text-xs font-bold transition ${
                                      TONE_SWATCH_CLASSES[tone]
                                    } ${
                                      active
                                        ? 'ring-2 ring-[var(--brand-petrol)] ring-offset-1'
                                        : 'opacity-80 hover:opacity-100'
                                    }`}
                                  >
                                    {active && <Check className="h-3.5 w-3.5" />}
                                    <span>{t(`viewCustomizer.blockTones.${tone}`)}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </FormField>

                          {/* Collapsible Multilingual Translations */}
                          <div className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)]">
                            <button
                              type="button"
                              aria-expanded={translationsOpen}
                              onClick={() => setTranslationsOpen((v) => !v)}
                              className="flex min-h-[44px] w-full cursor-pointer items-center justify-between px-3.5 py-2 text-left text-xs font-bold text-[var(--ink-primary)]"
                            >
                              <span className="inline-flex items-center gap-1.5">
                                <Languages className="h-4 w-4 text-[var(--ink-secondary)]" />
                                <span>{t('viewCustomizer.blockTranslationsToggle')}</span>
                              </span>
                              {translationsOpen ? (
                                <ChevronDown className="h-4 w-4 text-[var(--ink-secondary)]" />
                              ) : (
                                <ChevronRight className="h-4 w-4 text-[var(--ink-secondary)]" />
                              )}
                            </button>
                            {translationsOpen && (
                              <div className="space-y-3 border-t border-[var(--border-hairline)] p-3">
                                <div className="space-y-2">
                                  <div className="text-[11px] font-bold text-[var(--ink-muted)] uppercase">
                                    {t('viewCustomizer.blockTitleTranslationsLabel')}
                                  </div>
                                  <div className="grid gap-2 sm:grid-cols-2">
                                    {FOREIGN_LANGS.map((lang) => (
                                      <div key={lang.code} className="flex items-center gap-2">
                                        <span className="w-7 shrink-0 font-mono text-[11px] font-bold uppercase text-[var(--ink-muted)]">
                                          {lang.code}
                                        </span>
                                        <TextInput
                                          placeholder={lang.nativeName}
                                          value={
                                            selectedBlock.presentation.titleTranslations?.[
                                              lang.code
                                            ] ?? ''
                                          }
                                          onChange={(e) =>
                                            updateBlock(selectedBlock.id, (prev) => ({
                                              ...prev,
                                              presentation: {
                                                ...prev.presentation,
                                                titleTranslations: {
                                                  ...(prev.presentation.titleTranslations ??
                                                    {}),
                                                  [lang.code]: e.target.value,
                                                },
                                              },
                                            }))
                                          }
                                          className="!min-h-[38px] flex-1 !text-xs"
                                        />
                                      </div>
                                    ))}
                                  </div>
                                </div>
                                <div className="space-y-2">
                                  <div className="text-[11px] font-bold text-[var(--ink-muted)] uppercase">
                                    {t('viewCustomizer.blockNoteTranslationsLabel')}
                                  </div>
                                  <div className="grid gap-2 sm:grid-cols-2">
                                    {FOREIGN_LANGS.map((lang) => (
                                      <div key={lang.code} className="flex items-center gap-2">
                                        <span className="w-7 shrink-0 font-mono text-[11px] font-bold uppercase text-[var(--ink-muted)]">
                                          {lang.code}
                                        </span>
                                        <TextInput
                                          placeholder={lang.nativeName}
                                          value={
                                            selectedBlock.presentation.noteTranslations?.[
                                              lang.code
                                            ] ?? ''
                                          }
                                          onChange={(e) =>
                                            updateBlock(selectedBlock.id, (prev) => ({
                                              ...prev,
                                              presentation: {
                                                ...prev.presentation,
                                                noteTranslations: {
                                                  ...(prev.presentation.noteTranslations ?? {}),
                                                  [lang.code]: e.target.value,
                                                },
                                              },
                                            }))
                                          }
                                          className="!min-h-[38px] flex-1 !text-xs"
                                        />
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {/* STATIC_BOARD INSPECTOR */}
                      {selectedBlock.kind === 'static_board' && (
                        <div className="space-y-3 border-t border-[#D7CCB7] pt-4">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[var(--ink-primary)]">
                              {t('viewCustomizer.blockStaticBoardItemsHeading', {
                                count: (selectedBlock.presentation.staticItems ?? []).length,
                              })}
                            </span>
                            <Button
                              size="sm"
                              variant="secondary"
                              iconLeft={<Plus className="h-4 w-4" />}
                              onClick={() =>
                                updateBlock(selectedBlock.id, (prev) => ({
                                  ...prev,
                                  presentation: {
                                    ...prev.presentation,
                                    staticItems: [
                                      ...(prev.presentation.staticItems ?? []),
                                      {
                                        id: makeStaticItemId(),
                                        symbolId: null,
                                        imageUrl: null,
                                        label: '',
                                        labelTranslations: {},
                                      },
                                    ],
                                  },
                                }))
                              }
                            >
                              {t('viewCustomizer.blockStaticBoardAddItemBtn')}
                            </Button>
                          </div>

                          {(selectedBlock.presentation.staticItems ?? []).length === 0 ? (
                            <p className="rounded-[10px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-card)] p-4 text-center text-xs font-medium text-[var(--ink-muted)]">
                              {t('viewCustomizer.blockStaticBoardEmpty')}
                            </p>
                          ) : (
                            <div className="space-y-2">
                              {(selectedBlock.presentation.staticItems ?? []).map(
                                (item, itemIdx, allItems) => {
                                  const sym = item.symbolId
                                    ? symbolsById.get(item.symbolId)
                                    : null;
                                  const imgSrc = item.imageUrl || sym?.imageUrl || null;
                                  return (
                                    <div
                                      key={item.id}
                                      className="flex flex-wrap items-center gap-2 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] p-2.5"
                                    >
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setSymbolPickerTarget({
                                            kind: 'board_item',
                                            blockId: selectedBlock.id,
                                            itemId: item.id,
                                          })
                                        }
                                        className="flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-[10px] border-[1.5px] border-[var(--border-default)] bg-[#FFFFFF] p-1 hover:border-[var(--brand-petrol)]"
                                        title={t('viewCustomizer.blockPickSymbolBtn')}
                                      >
                                        {imgSrc ? (
                                          <img
                                            src={imgSrc}
                                            alt={item.label}
                                            className="h-full w-full object-contain"
                                          />
                                        ) : (
                                          <ImagePlus className="h-5 w-5 text-[var(--ink-muted)]" />
                                        )}
                                      </button>

                                      <TextInput
                                        value={item.label}
                                        placeholder={t(
                                          'viewCustomizer.blockStaticBoardItemLabelPlaceholder'
                                        )}
                                        onChange={(e) =>
                                          updateBlock(selectedBlock.id, (prev) => ({
                                            ...prev,
                                            presentation: {
                                              ...prev.presentation,
                                              staticItems: (
                                                prev.presentation.staticItems ?? []
                                              ).map((it) =>
                                                it.id === item.id
                                                  ? { ...it, label: e.target.value }
                                                  : it
                                              ),
                                            },
                                          }))
                                        }
                                        className="!min-h-[40px] min-w-[120px] flex-1 !text-[13px]"
                                      />

                                      <div className="flex shrink-0 items-center gap-1">
                                        <Button
                                          size="sm"
                                          variant="secondary"
                                          aria-label={t('viewCustomizer.blockUploadImageBtn')}
                                          iconLeft={<Upload className="h-3.5 w-3.5" />}
                                          onClick={() => {
                                            pendingBoardItemIdRef.current = item.id;
                                            boardItemInputRef.current?.click();
                                          }}
                                          className="!min-h-[40px] !min-w-[40px] !px-0"
                                        />
                                        <Button
                                          size="sm"
                                          variant="secondary"
                                          disabled={itemIdx === 0}
                                          aria-label={t('viewCustomizer.blockMoveUp')}
                                          iconLeft={<ArrowUp className="h-3.5 w-3.5" />}
                                          onClick={() =>
                                            handleMoveBoardItem(selectedBlock.id, itemIdx, -1)
                                          }
                                          className="!min-h-[40px] !min-w-[40px] !px-0"
                                        />
                                        <Button
                                          size="sm"
                                          variant="secondary"
                                          disabled={itemIdx === allItems.length - 1}
                                          aria-label={t('viewCustomizer.blockMoveDown')}
                                          iconLeft={<ArrowDown className="h-3.5 w-3.5" />}
                                          onClick={() =>
                                            handleMoveBoardItem(selectedBlock.id, itemIdx, 1)
                                          }
                                          className="!min-h-[40px] !min-w-[40px] !px-0"
                                        />
                                        <Button
                                          size="sm"
                                          variant="danger-soft"
                                          aria-label={t('common.delete')}
                                          iconLeft={<Trash2 className="h-3.5 w-3.5" />}
                                          onClick={() =>
                                            setDeleteBoardItemTarget({
                                              blockId: selectedBlock.id,
                                              itemId: item.id,
                                            })
                                          }
                                          className="!min-h-[40px] !min-w-[40px] !px-0"
                                        />
                                      </div>
                                    </div>
                                  );
                                }
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {/* IMAGE_POSTER INSPECTOR */}
                      {selectedBlock.kind === 'image_poster' && (
                        <div className="space-y-3.5 border-t border-[#D7CCB7] pt-4">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <Button
                              size="sm"
                              variant="primary"
                              loading={uploadingMedia}
                              iconLeft={<Upload className="h-4 w-4" />}
                              onClick={() => posterInputRef.current?.click()}
                            >
                              {uploadingMedia
                                ? t('viewCustomizer.blockUploadingImage')
                                : t('viewCustomizer.blockUploadImageBtn')}
                            </Button>
                            {selectedBlock.presentation.imageUrl && (
                              <Button
                                size="sm"
                                variant="danger-soft"
                                iconLeft={<Trash2 className="h-4 w-4" />}
                                onClick={() =>
                                  setClearMediaTarget({
                                    kind: 'block',
                                    blockId: selectedBlock.id,
                                  })
                                }
                              >
                                {t('viewCustomizer.blockClearMediaBtn')}
                              </Button>
                            )}
                          </div>

                          {selectedBlock.presentation.imageUrl && (
                            <div className="overflow-hidden rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] p-2">
                              <img
                                src={selectedBlock.presentation.imageUrl}
                                alt={selectedBlock.presentation.noteText ?? ''}
                                className="max-h-48 w-full rounded-[8px] object-contain"
                              />
                            </div>
                          )}

                          <FormField
                            label={t('viewCustomizer.blockPosterCaptionLabel')}
                            htmlFor={`sel-caption-${selectedBlock.id}`}
                          >
                            <TextInput
                              id={`sel-caption-${selectedBlock.id}`}
                              maxLength={240}
                              value={selectedBlock.presentation.noteText ?? ''}
                              placeholder={t('viewCustomizer.blockPosterCaptionPlaceholder')}
                              onChange={(e) =>
                                updateBlock(selectedBlock.id, (prev) => ({
                                  ...prev,
                                  presentation: {
                                    ...prev.presentation,
                                    noteText: e.target.value || null,
                                  },
                                }))
                              }
                            />
                          </FormField>
                        </div>
                      )}

                      {/* CLOCK_WIDGET INSPECTOR */}
                      {selectedBlock.kind === 'clock_widget' && (
                        <div className="space-y-2 border-t border-[#D7CCB7] pt-4">
                          <ToggleSwitch
                            checked={selectedBlock.presentation.showWeekday ?? true}
                            onChange={(val) =>
                              updateBlock(selectedBlock.id, (prev) => ({
                                ...prev,
                                presentation: { ...prev.presentation, showWeekday: val },
                              }))
                            }
                            label={t('viewCustomizer.blockClockShowWeekday')}
                          />
                          <ToggleSwitch
                            checked={selectedBlock.presentation.showDate ?? true}
                            onChange={(val) =>
                              updateBlock(selectedBlock.id, (prev) => ({
                                ...prev,
                                presentation: { ...prev.presentation, showDate: val },
                              }))
                            }
                            label={t('viewCustomizer.blockClockShowDate')}
                          />
                          <ToggleSwitch
                            checked={selectedBlock.presentation.showCountdown ?? true}
                            onChange={(val) =>
                              updateBlock(selectedBlock.id, (prev) => ({
                                ...prev,
                                presentation: { ...prev.presentation, showCountdown: val },
                              }))
                            }
                            label={t('viewCustomizer.blockClockShowCountdown')}
                          />
                        </div>
                      )}

                      {/* Shared PEOPLE & PRIVACY & MAX ITEMS for data blocks (except client_focus_card / staff_roster) */}
                      {(selectedBlock.kind === 'schedule_window' ||
                        selectedBlock.kind === 'slot_cards' ||
                        selectedBlock.kind === 'appointments_list') && (
                        <div className="space-y-3.5 border-t border-[#D7CCB7] pt-4">
                          <FormField
                            label={t('viewCustomizer.filterClientScopeLabel')}
                            htmlFor={`sel-client-scope-${selectedBlock.id}`}
                          >
                            <VisualDropdown<ViewClientScope>
                              id={`sel-client-scope-${selectedBlock.id}`}
                              ariaLabel={t('viewCustomizer.filterClientScopeLabel')}
                              value={selectedBlock.filter.clientScope}
                              onChange={(scope) =>
                                updateBlock(selectedBlock.id, (prev) => ({
                                  ...prev,
                                  filter: { ...prev.filter, clientScope: scope },
                                }))
                              }
                              options={(
                                [
                                  'all_clients',
                                  ...(isClientAgnostic ? [] : (['display_target'] as const)),
                                  'client_subset',
                                  'hide_clients',
                                ] as ViewClientScope[]
                              ).map((scope) => ({
                                value: scope,
                                label: t(`viewCustomizer.clientScopes.${scope}`),
                                icon: (
                                  <span
                                    className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] border ${
                                      scope === 'hide_clients'
                                        ? 'border-[var(--border-default)] bg-[var(--bg-card-sub)] text-[var(--ink-secondary)]'
                                        : 'border-[var(--role-client-border)] bg-[var(--role-client-soft)] text-[var(--role-client-deep)]'
                                    }`}
                                  >
                                    {scope === 'all_clients' && <Users className="h-4 w-4" />}
                                    {scope === 'display_target' && <User className="h-4 w-4" />}
                                    {scope === 'client_subset' && (
                                      <SlidersHorizontal className="h-4 w-4" />
                                    )}
                                    {scope === 'hide_clients' && <EyeOff className="h-4 w-4" />}
                                  </span>
                                ),
                              }))}
                            />
                          </FormField>

                          {selectedBlock.filter.clientScope === 'display_target' &&
                            !isDisplayMode && (
                              <NoticeBanner tone="info">
                                {t('viewCustomizer.displayTargetNotice')}
                              </NoticeBanner>
                            )}

                          {selectedBlock.filter.clientScope === 'client_subset' &&
                            !isDisplayMode && (
                              <NoticeBanner tone="info">
                                {t('viewCustomizer.clientSubsetNotice')}
                              </NoticeBanner>
                            )}

                          {selectedBlock.filter.clientScope === 'client_subset' &&
                            isDisplayMode && (
                              <div className="flex flex-wrap gap-1.5 rounded-[12px] border border-[var(--role-client-border)] bg-[var(--role-client-soft)]/50 p-3">
                                {eligibleClients.map((c) => {
                                  const checked = clientSubsetIds.includes(c.id);
                                  return (
                                    <Button
                                      key={c.id}
                                      size="sm"
                                      aria-pressed={checked}
                                      variant={checked ? 'primary' : 'secondary'}
                                      onClick={() =>
                                        setClientSubsetIds((prev) =>
                                          checked
                                            ? prev.filter((id) => id !== c.id)
                                            : [...prev, c.id]
                                        )
                                      }
                                    >
                                      {c.name}
                                    </Button>
                                  );
                                })}
                              </div>
                            )}

                          <div className="grid gap-3 sm:grid-cols-2">
                            <FormField
                              label={t('viewCustomizer.filterStaffScopeLabel')}
                              htmlFor={`sel-staff-scope-${selectedBlock.id}`}
                              className="min-w-0"
                            >
                              <VisualDropdown<ViewStaffScope>
                                id={`sel-staff-scope-${selectedBlock.id}`}
                                ariaLabel={t('viewCustomizer.filterStaffScopeLabel')}
                                value={selectedBlock.filter.staffScope}
                                onChange={(scope) =>
                                  updateBlock(selectedBlock.id, (prev) => ({
                                    ...prev,
                                    filter: { ...prev.filter, staffScope: scope },
                                  }))
                                }
                                options={(['show', 'hide'] as ViewStaffScope[]).map(
                                  (scope) => ({
                                    value: scope,
                                    label: t(`viewCustomizer.staffScopes.${scope}`),
                                    icon: (
                                      <span
                                        className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] border ${
                                          scope === 'hide'
                                            ? 'border-[var(--border-default)] bg-[var(--bg-card-sub)] text-[var(--ink-secondary)]'
                                            : 'border-[var(--role-staff-border)] bg-[var(--role-staff-soft)] text-[var(--role-staff-deep)]'
                                        }`}
                                      >
                                        {scope === 'show' ? (
                                          <Eye className="h-4 w-4" />
                                        ) : (
                                          <EyeOff className="h-4 w-4" />
                                        )}
                                      </span>
                                    ),
                                  })
                                )}
                              />
                            </FormField>

                            <FormField
                              label={t('viewCustomizer.blockMaxItemsLabel')}
                              htmlFor="sel-max-items"
                              className="min-w-0"
                            >
                              <SelectField
                                id="sel-max-items"
                                value={selectedBlock.filter.maxItems ?? ''}
                                className="!min-h-[44px]"
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  updateBlock(selectedBlock.id, (prev) => ({
                                    ...prev,
                                    filter: {
                                      ...prev.filter,
                                      maxItems: raw ? Number(raw) : null,
                                    },
                                  }));
                                }}
                              >
                                <option value="">
                                  {t('viewCustomizer.blockMaxItemsAll')}
                                </option>
                                {MAX_ITEMS_OPTIONS.map((n) => (
                                  <option key={n} value={n}>
                                    {n}
                                  </option>
                                ))}
                              </SelectField>
                            </FormField>
                          </div>
                        </div>
                      )}

                      {/* Card Display Toggles per Section (moved from global Darstellung tab) */}
                      {isDataBearingBlockKind(selectedBlock.kind) &&
                        selectedBlock.kind !== 'staff_roster' && (
                        <div className="grid gap-2 border-t border-[#D7CCB7] pt-4 sm:grid-cols-2">
                          <ToggleSwitch
                            checked={
                              selectedBlock.presentation.showCardLabels ??
                              composition.presentation.showCardLabels
                            }
                            onChange={(val) =>
                              updateBlock(selectedBlock.id, (prev) => ({
                                ...prev,
                                presentation: {
                                  ...prev.presentation,
                                  showCardLabels: val,
                                },
                              }))
                            }
                            label={t('viewCustomizer.switchShowCardLabels')}
                          />
                          {(selectedBlock.kind === 'schedule_window' ||
                            selectedBlock.kind === 'slot_cards' ||
                            selectedBlock.kind === 'client_focus_card') && (
                            <ToggleSwitch
                              checked={
                                selectedBlock.presentation.showRainAlternatives ??
                                composition.presentation.showRainAlternatives
                              }
                              onChange={(val) =>
                                updateBlock(selectedBlock.id, (prev) => ({
                                  ...prev,
                                  presentation: {
                                    ...prev.presentation,
                                    showRainAlternatives: val,
                                  },
                                }))
                              }
                              label={t('viewCustomizer.switchShowRainAlternatives')}
                            />
                          )}
                        </div>
                      )}

                      {/* Empty State Rule for all data-bearing blocks */}
                      {isDataBearingBlockKind(selectedBlock.kind) && (
                        <div className="grid gap-3 border-t border-[#D7CCB7] pt-4 sm:grid-cols-2">
                          <FormField
                            label={t('viewCustomizer.filterEmptyOverrideLabel')}
                            htmlFor="sel-empty-mode"
                          >
                            <SelectField
                              id="sel-empty-mode"
                              value={
                                selectedBlock.presentation.emptyStateMode ?? '__inherit__'
                              }
                              onChange={(e) => {
                                const raw = e.target.value;
                                updateBlock(selectedBlock.id, (prev) => ({
                                  ...prev,
                                  presentation: {
                                    ...prev.presentation,
                                    emptyStateMode:
                                      raw === '__inherit__'
                                        ? undefined
                                        : (raw as ViewEmptyStateMode),
                                  },
                                }));
                              }}
                            >
                              <option value="__inherit__">
                                {t('viewCustomizer.emptyModes.inherit')}
                              </option>
                              <option value="calm_message">
                                {t('viewCustomizer.emptyModes.calm_message')}
                              </option>
                              <option value="free_time">
                                {t('viewCustomizer.emptyModes.free_time')}
                              </option>
                              <option value="hide_block">
                                {t('viewCustomizer.emptyModes.hide_block')}
                              </option>
                            </SelectField>
                          </FormField>

                          <FormField
                            label={t('viewCustomizer.filterEmptyMessageLabel')}
                            htmlFor="sel-empty-message"
                          >
                            <TextInput
                              id="sel-empty-message"
                              maxLength={160}
                              value={selectedBlock.presentation.emptyStateMessage ?? ''}
                              placeholder={t(
                                'viewCustomizer.filterEmptyMessagePlaceholder'
                              )}
                              onChange={(e) =>
                                updateBlock(selectedBlock.id, (prev) => ({
                                  ...prev,
                                  presentation: {
                                    ...prev.presentation,
                                    emptyStateMessage: e.target.value || null,
                                  },
                                }))
                              }
                            />
                          </FormField>
                        </div>
                      )}
                    </Card>
                    );
                  })()}
                </div>
              )}

              {/* TAB 2: VORLAGEN & DARSTELLUNG */}
              {activeTab === 'extras' && (
                <div className="space-y-6">
                  {/* Global Presentation Settings */}
                  <div className="space-y-4">
                    <h4 className="font-display text-[17px] font-semibold text-[var(--ink-primary)]">
                      {t('viewCustomizer.tabs.presentation')}
                    </h4>

                    <div className="grid gap-3.5 sm:grid-cols-2">
                      <FormField label={t('viewCustomizer.presDensityLabel')}>
                        <SelectField
                          value={composition.presentation.density}
                          onChange={(e) =>
                            setComposition((prev) => ({
                              ...prev,
                              presentation: {
                                ...prev.presentation,
                                density: e.target.value as ViewDensity,
                              },
                            }))
                          }
                        >
                          <option value="spacious">
                            {t('viewCustomizer.densities.spacious')}
                          </option>
                          <option value="balanced">
                            {t('viewCustomizer.densities.balanced')}
                          </option>
                          <option value="compact">
                            {t('viewCustomizer.densities.compact')}
                          </option>
                        </SelectField>
                      </FormField>

                      <FormField label={t('viewCustomizer.presCompletedLabel')}>
                        <SelectField
                          value={composition.presentation.completedItems}
                          onChange={(e) =>
                            setComposition((prev) => ({
                              ...prev,
                              presentation: {
                                ...prev.presentation,
                                completedItems: e.target.value as ViewCompletedMode,
                              },
                            }))
                          }
                        >
                          <option value="dimmed_with_check">
                            {t('viewCustomizer.completedModes.dimmed_with_check')}
                          </option>
                          <option value="hide">
                            {t('viewCustomizer.completedModes.hide')}
                          </option>
                          <option value="normal">
                            {t('viewCustomizer.completedModes.normal')}
                          </option>
                        </SelectField>
                      </FormField>

                      <FormField label={t('viewCustomizer.presColorModeLabel')}>
                        <SelectField
                          value={composition.presentation.colorMode}
                          onChange={(e) =>
                            setComposition((prev) => ({
                              ...prev,
                              presentation: {
                                ...prev.presentation,
                                colorMode: e.target.value as 'weekday' | 'client' | 'none',
                              },
                            }))
                          }
                        >
                          <option value="weekday">
                            {t('templates.viewColorModes.weekday')}
                          </option>
                          <option value="client">
                            {t('templates.viewColorModes.client')}
                          </option>
                          <option value="none">
                            {t('templates.viewColorModes.none')}
                          </option>
                        </SelectField>
                      </FormField>

                      {/* Conditional Sidebar Width Dropdown */}
                      {composition.canvasLayout === 'sidebar_main' && (
                        <FormField
                          label={t('viewCustomizer.presSidebarWidthLabel')}
                          htmlFor="pres-sidebar-width"
                        >
                          <SelectField
                            id="pres-sidebar-width"
                            value={getSidebarWidthKey(
                              composition.presentation.sidebarWidthPercent
                            )}
                            onChange={(e) => {
                              const preset = SIDEBAR_WIDTH_PRESETS.find(
                                (p) => p.key === e.target.value
                              );
                              if (!preset) return;
                              setComposition((prev) => ({
                                ...prev,
                                presentation: {
                                  ...prev.presentation,
                                  sidebarWidthPercent: preset.value,
                                },
                              }));
                            }}
                          >
                            {SIDEBAR_WIDTH_PRESETS.map((preset) => (
                              <option key={preset.key} value={preset.key}>
                                {t(`viewCustomizer.sidebarWidths.${preset.key}`)}
                              </option>
                            ))}
                          </SelectField>
                        </FormField>
                      )}
                    </div>

                    {/* Conditional Grid Columns */}
                    {composition.canvasLayout === 'grid' && (
                      <FormField label={t('viewCustomizer.presGridColumnsLabel')}>
                        <div className="flex gap-2">
                          {[1, 2, 3, 4].map((cols) => (
                            <Button
                              key={cols}
                              size="sm"
                              variant={
                                composition.presentation.gridColumns === cols
                                  ? 'primary'
                                  : 'secondary'
                              }
                              onClick={() =>
                                setComposition((prev) => ({
                                  ...prev,
                                  presentation: {
                                    ...prev.presentation,
                                    gridColumns: cols,
                                  },
                                }))
                              }
                              className="flex-1 font-mono"
                            >
                              {cols}
                            </Button>
                          ))}
                        </div>
                      </FormField>
                    )}

                    {/* Display Element Switches */}
                    <div className="grid gap-2 sm:grid-cols-2">
                      <ToggleSwitch
                        checked={composition.presentation.showWeekdayHeader}
                        onChange={(val) =>
                          setComposition((prev) => ({
                            ...prev,
                            presentation: {
                              ...prev.presentation,
                              showWeekdayHeader: val,
                            },
                          }))
                        }
                        label={t('viewCustomizer.switchShowWeekdayHeader')}
                      />
                      <ToggleSwitch
                        checked={composition.presentation.showClock}
                        onChange={(val) =>
                          setComposition((prev) => ({
                            ...prev,
                            presentation: { ...prev.presentation, showClock: val },
                          }))
                        }
                        label={t('viewCustomizer.switchShowClock')}
                      />
                      <ToggleSwitch
                        checked={composition.presentation.showTimeBadges}
                        onChange={(val) =>
                          setComposition((prev) => ({
                            ...prev,
                            presentation: { ...prev.presentation, showTimeBadges: val },
                          }))
                        }
                        label={t('viewCustomizer.switchShowTimeBadges')}
                      />
                      <ToggleSwitch
                        checked={composition.presentation.showNowIndicator}
                        onChange={(val) =>
                          setComposition((prev) => ({
                            ...prev,
                            presentation: { ...prev.presentation, showNowIndicator: val },
                          }))
                        }
                        label={t('viewCustomizer.switchShowNowIndicator')}
                      />
                    </div>
                  </div>

                  {/* Starting templates are ONLY offered when creating a new view (never on existing customized views) */}
                  {isCreatingNewView && (
                    <>
                      {/* Built-in Presets */}
                      <div className="space-y-3 border-t border-[var(--border-hairline)] pt-5">
                        <div>
                          <h4 className="font-display text-[17px] font-semibold text-[var(--ink-primary)]">
                            {t('viewCustomizer.presetsBuiltinHeading')}
                          </h4>
                          <p className="text-[12.5px] font-medium text-[var(--ink-secondary)]">
                            {t('viewCustomizer.presetsBuiltinHint')}
                          </p>
                        </div>
                        <div className="grid gap-2.5 sm:grid-cols-2">
                          {[...BUILT_IN_VIEW_PRESETS, blankPreset].map((preset) => {
                            const isActive = composition.presetId === preset.id;
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() => requestApplyPreset(preset)}
                                className={`flex min-h-[44px] cursor-pointer flex-col items-start justify-between gap-1 rounded-[14px] border-[1.5px] p-3 text-left transition ${
                                  isActive
                                    ? 'border-[var(--brand-petrol)] bg-[var(--brand-petrol-soft)] shadow-[0_2px_0_#9EC7D0]'
                                    : 'border-[var(--border-default)] bg-[#FFFFFF] hover:border-[var(--brand-petrol)]'
                                }`}
                              >
                                <div className="flex w-full items-center justify-between gap-2">
                                  <span className="text-[13.5px] font-bold text-[var(--ink-primary)]">
                                    {preset.id === 'blank'
                                      ? t('viewCustomizer.presetsBlankTitle')
                                      : preset.name}
                                  </span>
                                  {isActive && (
                                    <Check className="h-4 w-4 shrink-0 text-[var(--brand-petrol)]" />
                                  )}
                                </div>
                                <span className="text-[11.5px] font-medium leading-snug text-[var(--ink-secondary)]">
                                  {preset.id === 'blank'
                                    ? t('viewCustomizer.presetsBlankDesc')
                                    : preset.description}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Facility Saved View Presets */}
                      <div className="space-y-3 border-t border-[var(--border-hairline)] pt-5">
                        <h4 className="font-display text-[17px] font-semibold text-[var(--ink-primary)]">
                          {t('viewCustomizer.presetsCustomHeading')}
                        </h4>
                        {savedViews.length === 0 ? (
                          <Card variant="well" padding="sm">
                            <p className="text-[13px] font-medium text-[var(--ink-secondary)]">
                              {t('viewCustomizer.presetsCustomEmpty')}
                            </p>
                          </Card>
                        ) : (
                          <div className="space-y-2">
                            {savedViews.map((sv) => {
                              const isRenaming = renamingPresetId === sv.id;
                              return (
                                <div
                                  key={sv.id}
                                  className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border-[1.5px] border-[var(--border-default)] bg-[#FFFFFF] p-3"
                                >
                                  {isRenaming ? (
                                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                                      <TextInput
                                        value={renamePresetText}
                                        onChange={(e) => setRenamePresetText(e.target.value)}
                                        className="!min-h-[40px] min-w-[140px] flex-1"
                                      />
                                      <Button
                                        size="sm"
                                        variant="primary"
                                        loading={renamingBusy}
                                        disabled={!renamePresetText.trim()}
                                        onClick={() => void handleSaveRenamePreset(sv)}
                                      >
                                        {t('viewCustomizer.presetSaveRenameBtn')}
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="secondary"
                                        disabled={renamingBusy}
                                        onClick={() => setRenamingPresetId(null)}
                                      >
                                        {t('common.cancel')}
                                      </Button>
                                    </div>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => requestApplyPreset(sv)}
                                        className="min-w-0 flex-1 cursor-pointer rounded-[8px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)]"
                                      >
                                        <div className="flex items-center gap-2">
                                          <Sparkles className="h-4 w-4 shrink-0 text-[var(--accent-honey)]" />
                                          <span className="truncate text-[14px] font-bold text-[var(--ink-primary)]">
                                            {sv.name}
                                          </span>
                                        </div>
                                        {sv.description && (
                                          <p className="mt-0.5 text-[11.5px] font-medium text-[var(--ink-secondary)]">
                                            {sv.description}
                                          </p>
                                        )}
                                      </button>
                                      <div className="flex shrink-0 items-center gap-1.5">
                                        <Button
                                          size="sm"
                                          variant="secondary"
                                          iconLeft={<Pencil className="h-3.5 w-3.5" />}
                                          aria-label={`${t('viewCustomizer.presetRenameBtn')}: ${sv.name}`}
                                          onClick={() => {
                                            setRenamingPresetId(sv.id);
                                            setRenamePresetText(sv.name);
                                          }}
                                        >
                                          {t('viewCustomizer.presetRenameBtn')}
                                        </Button>
                                        <Button
                                          size="sm"
                                          variant="danger-soft"
                                          iconLeft={<Trash2 className="h-3.5 w-3.5" />}
                                          aria-label={`${t('common.delete')}: ${sv.name}`}
                                          onClick={() => setDeletePresetTarget(sv)}
                                        />
                                      </div>
                                    </>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </section>
        </div>
      </ModalShell>

      {/* Add Block Tile Picker Modal */}
      <ModalShell
        open={addBlockPickerOpen}
        onClose={() => setAddBlockPickerOpen(false)}
        size="lg"
        zIndexClass="z-[85]"
        title={t('viewCustomizer.blockPickerTitle')}
        subtitle={t('viewCustomizer.blockPickerSubtitle')}
        headerIcon={<Plus className="h-5 w-5" />}
        headerIconTone="petrol"
        closeLabel={t('common.close')}
        bodyClassName="space-y-4 p-5"
      >
        <FormField label={t('viewCustomizer.blockPickerZoneLabel')}>
          <div className="flex flex-wrap gap-2">
            {availableZones.map((z) => (
              <Button
                key={z}
                size="sm"
                variant={addBlockZone === z ? 'primary' : 'secondary'}
                onClick={() => setAddBlockZone(z)}
              >
                {t(`viewCustomizer.zones.${z}`)}
              </Button>
            ))}
          </div>
        </FormField>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {ADDABLE_BLOCK_KINDS.map((kind) => {
            const Icon = getBlockKindIcon(kind);
            const alwaysOn = isAlwaysOnBlockKind(kind);
            return (
              <button
                key={kind}
                type="button"
                onClick={() => handleAddBlockOfKind(kind)}
                className="flex min-h-[44px] cursor-pointer flex-col items-start gap-2 rounded-[14px] border-[1.5px] border-[var(--border-default)] bg-[#FFFFFF] p-3.5 text-left transition hover:border-[var(--brand-petrol)] hover:bg-[var(--brand-petrol-soft)]/35"
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] border border-[var(--brand-petrol-border)] bg-[var(--brand-petrol-soft)] text-[var(--brand-petrol-deep)]">
                    <Icon className="h-5 w-5" />
                  </span>
                  {alwaysOn && (
                    <span className="rounded-[6px] bg-[var(--sem-success-soft)] px-2 py-0.5 text-[10.5px] font-bold text-[var(--sem-success-deep)]">
                      {t('viewCustomizer.alwaysOnBadge')}
                    </span>
                  )}
                </div>
                <div>
                  <div className="text-[14px] font-bold text-[var(--ink-primary)]">
                    {t(`viewCustomizer.blockKinds.${kind}`)}
                  </div>
                  <p className="mt-0.5 text-[12px] font-medium leading-snug text-[var(--ink-secondary)]">
                    {t(`viewCustomizer.blockKindDescs.${kind}`)}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </ModalShell>

      {/* Symbol Picker Modal for Static Card / Static Board Items */}
      {symbolPickerTarget && (
        <div className="relative z-[90]">
          <SymbolPickerModal
            symbols={symbols}
            onSelect={(sym) => {
              setExtraSymbols((prev) => ({ ...prev, [sym.id]: sym }));
              if (symbolPickerTarget.kind === 'block') {
                updateBlock(symbolPickerTarget.blockId, (prev) => ({
                  ...prev,
                  presentation: {
                    ...prev.presentation,
                    symbolId: sym.id,
                    imageUrl: null,
                  },
                }));
              } else {
                updateBlock(symbolPickerTarget.blockId, (prev) => ({
                  ...prev,
                  presentation: {
                    ...prev.presentation,
                    staticItems: (prev.presentation.staticItems ?? []).map((it) =>
                      it.id === symbolPickerTarget.itemId
                        ? {
                            ...it,
                            symbolId: sym.id,
                            imageUrl: null,
                            label: it.label.trim() ? it.label : sym.label,
                          }
                        : it
                    ),
                  },
                }));
              }
              setSymbolPickerTarget(null);
            }}
            onClose={() => setSymbolPickerTarget(null)}
          />
        </div>
      )}

      {/* Save as Reusable Preset Modal */}
      <ModalShell
        open={savePresetOpen}
        onClose={() => {
          if (!savingPreset) setSavePresetOpen(false);
        }}
        size="sm"
        zIndexClass="z-[85]"
        title={t('viewCustomizer.saveAsPresetTitle')}
        subtitle={t('viewCustomizer.saveAsPresetSubtitle')}
        headerIcon={<BookmarkPlus className="h-5 w-5" />}
        headerIconTone="honey"
        closeLabel={t('common.close')}
        bodyClassName="p-5"
        footer={
          <>
            <Button
              variant="secondary"
              disabled={savingPreset}
              onClick={() => setSavePresetOpen(false)}
            >
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              type="submit"
              form="save-as-preset-form"
              loading={savingPreset}
              disabled={!presetNameInput.trim()}
            >
              {t('viewCustomizer.saveAsPresetConfirmBtn')}
            </Button>
          </>
        }
      >
        <form
          id="save-as-preset-form"
          onSubmit={(e) => void handleSaveAsPresetSubmit(e)}
          className="space-y-4"
        >
          {savePresetError && <NoticeBanner tone="danger">{savePresetError}</NoticeBanner>}
          <FormField
            label={t('viewCustomizer.saveAsPresetNameLabel')}
            htmlFor="save-preset-name"
            required
          >
            <TextInput
              id="save-preset-name"
              required
              maxLength={80}
              value={presetNameInput}
              placeholder={t('viewCustomizer.saveAsPresetNamePlaceholder')}
              onChange={(e) => setPresetNameInput(e.target.value)}
            />
          </FormField>
          <FormField
            label={t('viewCustomizer.saveAsPresetDescLabel')}
            htmlFor="save-preset-desc"
          >
            <TextInput
              id="save-preset-desc"
              maxLength={240}
              value={presetDescInput}
              placeholder={t('viewCustomizer.saveAsPresetDescPlaceholder')}
              onChange={(e) => setPresetDescInput(e.target.value)}
            />
          </FormField>
        </form>
      </ModalShell>

      {/* Discard Unsaved Changes Confirmation */}
      <ConfirmDialog
        open={discardConfirmOpen}
        destructive
        title={t('viewCustomizer.discardConfirmTitle')}
        message={t('viewCustomizer.discardConfirmDesc')}
        confirmLabel={t('viewCustomizer.discardConfirmBtn')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          setDiscardConfirmOpen(false);
          onClose();
        }}
        onCancel={() => setDiscardConfirmOpen(false)}
      />

      {/* Apply Preset Over Dirty Canvas Confirmation */}
      <ConfirmDialog
        open={pendingPresetApply !== null}
        destructive
        title={t('viewCustomizer.applyPresetDirtyTitle')}
        message={
          pendingPresetApply
            ? t('viewCustomizer.applyPresetDirtyDesc', {
                name: pendingPresetApply.name,
              })
            : null
        }
        confirmLabel={t('viewCustomizer.applyPresetDirtyConfirm')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          if (pendingPresetApply) {
            applyPresetImmediately(pendingPresetApply);
          }
          setPendingPresetApply(null);
        }}
        onCancel={() => setPendingPresetApply(null)}
      />

      {/* Clear Media Confirmation */}
      <ConfirmDialog
        open={clearMediaTarget !== null}
        destructive
        title={t('viewCustomizer.blockClearMediaTitle')}
        message={t('viewCustomizer.blockClearMediaDesc')}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        onConfirm={handleConfirmClearMedia}
        onCancel={() => setClearMediaTarget(null)}
      />

      {/* Delete Board Item Confirmation */}
      <ConfirmDialog
        open={deleteBoardItemTarget !== null}
        destructive
        title={t('viewCustomizer.blockStaticBoardDeleteTitle')}
        message={t('viewCustomizer.blockStaticBoardDeleteDesc')}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        onConfirm={handleConfirmDeleteBoardItem}
        onCancel={() => setDeleteBoardItemTarget(null)}
      />

      {/* Delete Saved Preset Confirmation */}
      <ConfirmDialog
        open={deletePresetTarget !== null}
        destructive
        loading={deletingPreset}
        title={t('viewCustomizer.presetDeleteTitle')}
        message={
          deletePresetTarget
            ? t('viewCustomizer.presetDeleteDesc', {
                name: deletePresetTarget.name,
              })
            : null
        }
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => void handleConfirmDeletePreset()}
        onCancel={() => {
          if (!deletingPreset) setDeletePresetTarget(null);
        }}
      />

      {/* Delete Layout Block Confirmation */}
      <ConfirmDialog
        open={deleteBlockTarget !== null}
        destructive
        title={t('viewCustomizer.blockDeleteTitle')}
        message={
          deleteBlockTarget
            ? t('viewCustomizer.blockDeleteDesc', {
                title:
                  deleteBlockTarget.title?.trim() ||
                  t(`viewCustomizer.blockKinds.${deleteBlockTarget.kind}`),
              })
            : null
        }
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        onConfirm={handleConfirmDeleteBlock}
        onCancel={() => setDeleteBlockTarget(null)}
      />
    </>
  );
}

export { Layers, Monitor };
