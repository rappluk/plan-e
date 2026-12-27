import {
  BUILT_IN_VIEW_PRESETS,
  BUNDLED_DISPLAY_LANGUAGES,
  buildSamplePreviewPlan,
  createBlankViewPreset,
  isClientEligibleForDuties,
  normalizeBlocksForLayout,
  resolveEffectiveViewComposition,
  syncLegacyConfigFromComposition,
  type BuiltInViewPreset,
  type ComposableViewSpec,
  type DailyPlan,
  type DisplayRenderPayload,
  type Duty,
  type Person,
  type SaveDailyPlanInput,
  type SavedViewPreset,
  type SlotSection,
  type SlotType,
  type SymbolItem,
  type Template,
  type TemplateViewConfig,
  type ViewBlockKind,
  type ViewBlockZone,
  type ViewCanvasLayout,
  type ViewClientScope,
  type ViewCompletedMode,
  type ViewDensity,
  type ViewEmptyStateMode,
  type ViewEntryKind,
  type ViewLayoutBlock,
  type ViewOrientationHint,
  type ViewStaffScope,
  type ViewTimeWindow,
  type ViewType,
} from '@plan-e/shared';
import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  Check,
  Clock,
  Eye,
  Globe,
  Layers,
  LayoutGrid,
  Loader2,
  Monitor,
  Pencil,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createSavedView,
  deleteSavedView,
  previewComposableView,
  previewDisplayPlan,
  updateSavedView,
} from '../lib/api';
import { ScaledDisplayPreview } from './ScaledDisplayPreview';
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

type CustomizerTab = 'presets' | 'layout' | 'content' | 'presentation';

const CLOCK_PRESETS = ['08:45', '12:45', '14:30', '16:15', '18:00'] as const;
const BUNDLED_CODES = new Set<string>(BUNDLED_DISPLAY_LANGUAGES.map((l) => l.code));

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

function LayoutArchetypeIcon({ layout }: { layout: ViewCanvasLayout }) {
  switch (layout) {
    case 'single_column':
      return (
        <svg viewBox="0 0 44 30" className="h-7 w-10 shrink-0" aria-hidden="true">
          <rect
            x="2"
            y="2"
            width="40"
            height="26"
            rx="4"
            fill="#FAF5EB"
            stroke="currentColor"
            strokeWidth="2"
          />
          <rect x="6" y="6" width="32" height="7" rx="2" fill="currentColor" opacity="0.35" />
          <rect x="6" y="16" width="32" height="8" rx="2" fill="currentColor" opacity="0.22" />
        </svg>
      );
    case 'sidebar_main':
      return (
        <svg viewBox="0 0 44 30" className="h-7 w-10 shrink-0" aria-hidden="true">
          <rect
            x="2"
            y="2"
            width="40"
            height="26"
            rx="4"
            fill="#FAF5EB"
            stroke="currentColor"
            strokeWidth="2"
          />
          <rect x="5" y="5" width="10" height="20" rx="2" fill="currentColor" opacity="0.45" />
          <rect x="18" y="5" width="21" height="20" rx="2" fill="currentColor" opacity="0.22" />
        </svg>
      );
    case 'split_horizontal':
      return (
        <svg viewBox="0 0 44 30" className="h-7 w-10 shrink-0" aria-hidden="true">
          <rect
            x="2"
            y="2"
            width="40"
            height="26"
            rx="4"
            fill="#FAF5EB"
            stroke="currentColor"
            strokeWidth="2"
          />
          <rect x="5" y="5" width="16" height="20" rx="2" fill="currentColor" opacity="0.38" />
          <rect x="23" y="5" width="16" height="20" rx="2" fill="currentColor" opacity="0.25" />
        </svg>
      );
    case 'split_vertical':
      return (
        <svg viewBox="0 0 44 30" className="h-7 w-10 shrink-0" aria-hidden="true">
          <rect
            x="2"
            y="2"
            width="40"
            height="26"
            rx="4"
            fill="#FAF5EB"
            stroke="currentColor"
            strokeWidth="2"
          />
          <rect x="5" y="5" width="34" height="9" rx="2" fill="currentColor" opacity="0.38" />
          <rect x="5" y="16" width="34" height="9" rx="2" fill="currentColor" opacity="0.25" />
        </svg>
      );
    case 'grid':
      return (
        <svg viewBox="0 0 44 30" className="h-7 w-10 shrink-0" aria-hidden="true">
          <rect
            x="2"
            y="2"
            width="40"
            height="26"
            rx="4"
            fill="#FAF5EB"
            stroke="currentColor"
            strokeWidth="2"
          />
          <rect x="5" y="5" width="16" height="9" rx="2" fill="currentColor" opacity="0.38" />
          <rect x="23" y="5" width="16" height="9" rx="2" fill="currentColor" opacity="0.28" />
          <rect x="5" y="16" width="16" height="9" rx="2" fill="currentColor" opacity="0.28" />
          <rect x="23" y="16" width="16" height="9" rx="2" fill="currentColor" opacity="0.2" />
        </svg>
      );
  }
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

export interface ViewCustomizerModalProps {
  open: boolean;
  onClose: () => void;
  clientAgnostic?: boolean;
  displayId?: string;
  initialName: string;
  initialLanguage?: string;
  initialTargetClientId?: string | null;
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
    viewType: ViewType;
    viewConfig: TemplateViewConfig;
  }) => Promise<void> | void;
  onSaveTemplateView?: (data: {
    name: string;
    isDefault: boolean;
    viewType: ViewType;
    config: TemplateViewConfig;
  }) => Promise<void> | void;
}

export function ViewCustomizerModal({
  open,
  onClose,
  clientAgnostic = false,
  displayId,
  initialName,
  initialLanguage = 'de',
  initialTargetClientId = null,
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
  onSaveTemplateView,
}: ViewCustomizerModalProps) {
  const { t } = useTranslation();

  const [activeTab, setActiveTab] = useState<CustomizerTab>('presets');
  const [name, setName] = useState(initialName);
  const [isDefault, setIsDefault] = useState(initialIsDefault);
  const [viewType, setViewType] = useState<ViewType>(initialViewType);
  const [composition, setComposition] = useState<ComposableViewSpec>(() =>
    stripDisplayTargetScope(
      resolveEffectiveViewComposition(initialViewType, initialConfig),
      clientAgnostic
    )
  );
  const [selectedBlockId, setSelectedBlockId] = useState<string>(
    () =>
      resolveEffectiveViewComposition(initialViewType, initialConfig).blocks[0]?.id ?? ''
  );

  // Display-specific settings (hidden when clientAgnostic === true)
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

  // Preview state
  const [simTime, setSimTime] = useState<string>('12:45');
  const [previewTemplateId, setPreviewTemplateId] = useState<string>(
    () =>
      activeTemplateId ??
      todayPlan?.templateId ??
      templates[0]?.id ??
      ''
  );
  const [previewPayload, setPreviewPayload] = useState<DisplayRenderPayload | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // Save / Preset actions state
  const [savingMain, setSavingMain] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [studioToast, setStudioToast] = useState<string | null>(null);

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

  // Re-initialize when modal opens or target item changes
  useEffect(() => {
    if (!open) return;
    const resolved = stripDisplayTargetScope(
      resolveEffectiveViewComposition(initialViewType, initialConfig),
      clientAgnostic
    );
    setName(initialName);
    setIsDefault(initialIsDefault);
    setViewType(initialViewType);
    setComposition(resolved);
    setSelectedBlockId(resolved.blocks[0]?.id ?? '');
    const isBundled = BUNDLED_CODES.has(initialLanguage);
    setLanguageChoice(isBundled ? initialLanguage : '__custom__');
    setCustomLanguage(isBundled ? '' : initialLanguage);
    setTargetClientId(initialTargetClientId ?? '');
    setPreviewTemplateId(
      activeTemplateId ?? todayPlan?.templateId ?? templates[0]?.id ?? ''
    );
    setSaveError(null);
    setPreviewError(null);
    setActiveTab('presets');
  }, [
    open,
    initialName,
    initialLanguage,
    initialTargetClientId,
    initialIsDefault,
    initialViewType,
    initialConfig,
    clientAgnostic,
    activeTemplateId,
    todayPlan?.templateId,
    templates,
  ]);

  const eligibleClients = useMemo(
    () => people.filter((p) => isClientEligibleForDuties(p)),
    [people]
  );

  const resolvedLanguage = useMemo(() => {
    if (clientAgnostic) return 'de';
    return languageChoice === '__custom__'
      ? customLanguage.trim().toLowerCase() || 'de'
      : languageChoice;
  }, [clientAgnostic, languageChoice, customLanguage]);

  const needsResidentSelector = useMemo(() => {
    if (clientAgnostic) return false;
    return (
      viewType === 'single_client' ||
      composition.blocks.some(
        (b) =>
          b.filter.clientScope === 'display_target' ||
          b.kind === 'client_focus_card'
      )
    );
  }, [clientAgnostic, viewType, composition.blocks]);

  const effectiveTargetClientId = useMemo(() => {
    if (clientAgnostic) return null;
    if (needsResidentSelector || viewType === 'current_item_focus') {
      return targetClientId || null;
    }
    return null;
  }, [clientAgnostic, needsResidentSelector, viewType, targetClientId]);

  const previewTemplate = useMemo(
    () =>
      templates.find((tpl) => tpl.id === previewTemplateId) ??
      templates[0] ??
      null,
    [templates, previewTemplateId]
  );

  const usesTodayPublishedPlan = Boolean(
    todayPlan && previewTemplate && todayPlan.templateId === previewTemplate.id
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
        stripDisplayTargetScope(composition, clientAgnostic)
      ),
    [viewType, composition, clientAgnostic]
  );

  // Debounced live preview fetch
  useEffect(() => {
    if (!open || !previewPlanInput) return;
    let cancelled = false;
    setPreviewLoading(true);
    setPreviewError(null);

    const timer = window.setTimeout(() => {
      const request =
        !clientAgnostic && displayId
          ? previewDisplayPlan(displayId, {
              date: todayDate,
              plan: previewPlanInput,
              viewType,
              viewConfig: syncedViewConfig,
              targetClientId: effectiveTargetClientId,
              language: resolvedLanguage,
            })
          : previewComposableView({
              date: todayDate,
              plan: previewPlanInput,
              viewType,
              viewConfig: syncedViewConfig,
              language: resolvedLanguage,
              targetClientId: clientAgnostic ? null : effectiveTargetClientId,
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
    clientAgnostic,
    displayId,
    todayDate,
    viewType,
    syncedViewConfig,
    effectiveTargetClientId,
    resolvedLanguage,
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

  const isPortraitPreview = useMemo(() => {
    const hint = composition.presentation.orientationHint;
    if (hint === 'portrait') return true;
    if (hint === 'landscape') return false;
    return viewType === 'single_client';
  }, [composition.presentation.orientationHint, viewType]);

  const selectedBlock = useMemo(
    () =>
      composition.blocks.find((b) => b.id === selectedBlockId) ??
      composition.blocks[0] ??
      null,
    [composition.blocks, selectedBlockId]
  );

  // Mutation helpers
  const applyPreset = (preset: {
    name: string;
    viewType: ViewType;
    config: TemplateViewConfig;
  }) => {
    const nextComp = stripDisplayTargetScope(
      resolveEffectiveViewComposition(preset.viewType, preset.config),
      clientAgnostic
    );
    setViewType(preset.viewType);
    setComposition(nextComp);
    setSelectedBlockId(nextComp.blocks[0]?.id ?? '');
    showToast(t('viewCustomizer.presetAppliedToast', { name: preset.name }));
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

  const handleAddBlock = () => {
    const newId = makeBlockId();
    const newBlock: ViewLayoutBlock = {
      id: newId,
      zone: 'main',
      kind: 'slot_cards',
      title: null,
      flexWeight: 1,
      filter: {
        sections: ['chronology', 'plan_info'],
        slotTypes: [],
        slotIds: [],
        slotTitles: [],
        entryKinds: ['meals', 'activities', 'duties', 'infos', 'appointments'],
        timeWindow: 'all_today',
        pinnedSlotId: null,
        pinnedSlotTitle: null,
        clientScope: 'all_clients',
        staffScope: 'show',
        maxItems: null,
      },
      presentation: {
        showTitle: true,
        emptyStateMessage: null,
        noteText: null,
      },
    };
    setComposition((prev) => ({
      ...prev,
      blocks: [...prev.blocks, newBlock],
    }));
    setSelectedBlockId(newId);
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
    setComposition((prev) => ({
      ...prev,
      blocks: remaining,
    }));
    if (selectedBlockId === removeId) {
      setSelectedBlockId(remaining[0]?.id ?? '');
    }
    setDeleteBlockTarget(null);
  };

  const handleSaveMain = async () => {
    const trimmedName = name.trim();
    if (!trimmedName) return;
    setSavingMain(true);
    setSaveError(null);
    try {
      const cleanedComp = stripDisplayTargetScope(composition, clientAgnostic);
      const finalConfig = syncLegacyConfigFromComposition(viewType, cleanedComp);

      if (clientAgnostic && onSaveTemplateView) {
        await onSaveTemplateView({
          name: trimmedName,
          isDefault,
          viewType,
          config: finalConfig,
        });
      } else if (!clientAgnostic && onSaveDisplay) {
        await onSaveDisplay({
          name: trimmedName,
          language: resolvedLanguage,
          targetClientId: effectiveTargetClientId,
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

  const handleSaveAsPresetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = presetNameInput.trim();
    if (!trimmed) return;
    setSavingPreset(true);
    setSavePresetError(null);
    try {
      const cleanComp = stripDisplayTargetScope(composition, clientAgnostic);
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

  const tabOptions: Array<SegmentedTabOption<CustomizerTab>> = [
    { value: 'presets', label: t('viewCustomizer.tabs.presets') },
    {
      value: 'layout',
      label: t('viewCustomizer.tabs.layout'),
      count: composition.blocks.length,
    },
    { value: 'content', label: t('viewCustomizer.tabs.content') },
    { value: 'presentation', label: t('viewCustomizer.tabs.presentation') },
  ];

  const availableZones = VALID_ZONES_MAP[composition.canvasLayout];
  const blankPreset: BuiltInViewPreset = useMemo(() => createBlankViewPreset(), []);

  // All slots available from the preview template for slot filter / pinned slot
  const previewTemplateSlots = previewTemplate?.slots ?? [];

  const getSidebarWidthKey = (pct: number): 'narrow' | 'normal' | 'wide' => {
    if (pct <= 19) return 'narrow';
    if (pct >= 27) return 'wide';
    return 'normal';
  };

  return (
    <>
      <ModalShell
        open={open}
        onClose={() => {
          if (!savingMain) onClose();
        }}
        size="xl"
        className="!max-w-[1260px]"
        closeOnBackdrop={!savingMain && !savePresetOpen}
        closeOnEscape={
          !savingMain &&
          !savePresetOpen &&
          !deletePresetTarget &&
          !deleteBlockTarget
        }
        title={
          clientAgnostic
            ? t('viewCustomizer.titleTemplateView', {
                name: name.trim() || initialName,
              })
            : t('viewCustomizer.titleDisplay', {
                name: name.trim() || initialName,
              })
        }
        subtitle={
          clientAgnostic
            ? t('viewCustomizer.subtitleTemplateView')
            : t('viewCustomizer.subtitleDisplay')
        }
        headerIcon={<SlidersHorizontal className="h-5 w-5" />}
        headerIconTone="petrol"
        closeLabel={t('common.close')}
        bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden"
        footer={
          <>
            <Button
              variant="secondary"
              disabled={savingMain}
              onClick={onClose}
            >
              {t('common.cancel')}
            </Button>

            <div className="flex flex-wrap items-center gap-2.5">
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

              <Button
                variant="primary"
                loading={savingMain}
                disabled={!name.trim()}
                iconLeft={<Check className="h-4 w-4" />}
                onClick={() => void handleSaveMain()}
              >
                {clientAgnostic
                  ? t('viewCustomizer.saveTemplateViewBtn')
                  : t('viewCustomizer.saveDisplayBtn')}
              </Button>
            </div>
          </>
        }
      >
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
          {/* LEFT PANE: L0 Dotted Magnettafel Canvas Live Preview */}
          <section className="bg-magnet-dots flex shrink-0 flex-col gap-3 border-b border-[var(--border-hairline)] p-4 lg:w-[48%] lg:border-r lg:border-b-0 lg:overflow-y-auto">
            {/* Preview Top Controls: Status Badge + Clock Simulation */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-card)] px-3.5 py-2.5 shadow-[var(--shadow-tile)]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[var(--ink-primary)]">
                  <Eye className="h-4 w-4 text-[var(--brand-petrol)]" />
                  <span>{t('viewCustomizer.previewHeaderTitle')}</span>
                </span>
                <span
                  className={`rounded-[7px] border px-2 py-0.5 text-[11px] font-bold ${
                    usesTodayPublishedPlan
                      ? 'border-[var(--sem-success-border)] bg-[var(--sem-success-soft)] text-[var(--sem-success-deep)]'
                      : 'border-[var(--accent-honey-border)] bg-[var(--accent-honey-soft)] text-[var(--accent-honey-deep)]'
                  }`}
                >
                  {usesTodayPublishedPlan
                    ? t('viewCustomizer.previewTodayBadge')
                    : t('viewCustomizer.previewSampleBadge')}
                </span>
                {previewLoading && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--ink-muted)]">
                    <Loader2 className="h-3 w-3 animate-spin text-[var(--brand-petrol)]" />
                    <span>{t('viewCustomizer.previewUpdating')}</span>
                  </span>
                )}
              </div>

              {templates.length > 1 && (
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-bold text-[var(--ink-muted)]">
                    {t('viewCustomizer.previewTemplateLabel')}:
                  </span>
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
                </div>
              )}
            </div>

            {/* Simulated Clock Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-card-sub)] px-3 py-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-[var(--accent-honey)]" />
                {CLOCK_PRESETS.map((preset) => (
                  <Button
                    key={preset}
                    size="sm"
                    variant={simTime === preset ? 'warm' : 'secondary'}
                    onClick={() => setSimTime(preset)}
                    className="font-mono tabular-nums !min-h-[36px] px-2.5 text-xs"
                  >
                    {preset}
                  </Button>
                ))}
              </div>
              <div className="w-[116px]">
                <TimeInput
                  aria-label={t('wizard.displayPreviewTimeLabel')}
                  value={simTime}
                  onChange={(e) => setSimTime(e.target.value)}
                  className="!min-h-[36px] !px-2 !py-1 !text-xs"
                />
              </div>
            </div>

            {/* Quick Display Language & Target Resident Selectors (only when !clientAgnostic) */}
            {!clientAgnostic && (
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

                {needsResidentSelector && (
                  <FormField
                    label={
                      <span className="inline-flex items-center gap-1 text-[var(--role-client-deep)]">
                        <User className="h-3.5 w-3.5 text-[var(--role-client)]" />
                        <span>{t('displaysPage.targetClientLabel')}</span>
                      </span>
                    }
                    htmlFor="customizer-target-client"
                    className={
                      languageChoice === '__custom__' ? 'sm:col-span-2' : ''
                    }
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

            {/* Bounded Scaled Preview Frame */}
            <div className="flex min-h-[260px] flex-1 flex-col items-center justify-center py-1">
              {previewError && !previewPayload ? (
                <NoticeBanner tone="warning" className="max-w-md">
                  {t('viewCustomizer.previewFallbackNotice')}
                </NoticeBanner>
              ) : (
                <div
                  className={`mx-auto overflow-hidden rounded-[20px] bg-[#F3EDE2] ring-[5px] ring-[#23201B] shadow-[var(--shadow-modal)] ${
                    isPortraitPreview
                      ? 'aspect-[9/16] h-[min(58dvh,560px)] max-w-[420px]'
                      : 'aspect-video w-full max-w-[min(680px,calc(54dvh*16/9))]'
                  }`}
                >
                  <ScaledDisplayPreview
                    isPortrait={isPortraitPreview}
                    payload={previewPayload}
                    fallbackDisplayId={displayId ?? 'preview-stateless'}
                    effectiveNow={effectiveNow}
                    wsConnected={true}
                    simulatedTimeLabel={simTime}
                  />
                </div>
              )}
            </div>
          </section>

          {/* RIGHT PANE: L2 Paper #FFFDF8 Studio Controls */}
          <section className="flex min-h-0 flex-1 flex-col bg-[var(--bg-card)]">
            {/* Name & Tabs Header */}
            <div className="shrink-0 space-y-3 border-b border-[var(--border-hairline)] bg-[var(--bg-card)] px-5 py-4">
              {saveError && <NoticeBanner tone="danger">{saveError}</NoticeBanner>}
              {studioToast && <NoticeBanner tone="success">{studioToast}</NoticeBanner>}

              <div className="flex flex-wrap items-end justify-between gap-3">
                <FormField
                  label={
                    clientAgnostic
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

                {clientAgnostic && (
                  <span className="inline-flex items-center gap-1.5 rounded-[9px] border border-[var(--sem-success-border)] bg-[var(--sem-success-soft)] px-2.5 py-1.5 text-xs font-bold text-[var(--sem-success-deep)]">
                    <Check className="h-3.5 w-3.5" />
                    <span>{t('viewCustomizer.clientAgnosticBadge')}</span>
                  </span>
                )}
              </div>

              {clientAgnostic && (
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

              <SegmentedTabs
                options={tabOptions}
                value={activeTab}
                onChange={setActiveTab}
                fullWidth
                size="sm"
                ariaLabel={t('viewCustomizer.previewHeaderTitle')}
              />
            </div>

            {/* Scrollable Tab Body */}
            <div className="pe-modal-scroll min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
              {/* TAB 1: VORLAGEN (PRESETS) */}
              {activeTab === 'presets' && (
                <div className="space-y-6">
                  <div className="space-y-3">
                    <div>
                      <h4 className="font-display text-[17px] font-semibold text-[var(--ink-primary)]">
                        {t('viewCustomizer.presetsBuiltinHeading')}
                      </h4>
                      <p className="text-[13px] font-medium text-[var(--ink-secondary)]">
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
                            onClick={() => applyPreset(preset)}
                            className={`flex min-h-[44px] cursor-pointer flex-col items-start justify-between gap-1.5 rounded-[14px] border-[1.5px] p-3.5 text-left transition ${
                              isActive
                                ? 'border-[var(--brand-petrol)] bg-[var(--brand-petrol-soft)] shadow-[0_2px_0_#9EC7D0]'
                                : 'border-[var(--border-default)] bg-[#FFFFFF] hover:border-[var(--brand-petrol)] hover:bg-[var(--bg-card-sub)]'
                            }`}
                          >
                            <div className="flex w-full items-center justify-between gap-2">
                              <span className="text-[14px] font-bold text-[var(--ink-primary)]">
                                {preset.id === 'blank'
                                  ? t('viewCustomizer.presetsBlankTitle')
                                  : preset.name}
                              </span>
                              {isActive && (
                                <Check className="h-4 w-4 shrink-0 text-[var(--brand-petrol)]" />
                              )}
                            </div>
                            <span className="text-[12px] font-medium leading-snug text-[var(--ink-secondary)]">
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
                      <div className="space-y-2.5">
                        {savedViews.map((sv) => {
                          const isRenaming = renamingPresetId === sv.id;
                          return (
                            <div
                              key={sv.id}
                              className="flex flex-wrap items-center justify-between gap-2.5 rounded-[14px] border-[1.5px] border-[var(--border-default)] bg-[#FFFFFF] p-3.5"
                            >
                              {isRenaming ? (
                                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                                  <TextInput
                                    value={renamePresetText}
                                    onChange={(e) => setRenamePresetText(e.target.value)}
                                    className="!min-h-[40px] min-w-[160px] flex-1"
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
                                    onClick={() => applyPreset(sv)}
                                    className="min-w-0 flex-1 cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)] rounded-[8px]"
                                  >
                                    <div className="flex items-center gap-2">
                                      <Sparkles className="h-4 w-4 shrink-0 text-[var(--accent-honey)]" />
                                      <span className="truncate text-[14.5px] font-bold text-[var(--ink-primary)]">
                                        {sv.name}
                                      </span>
                                    </div>
                                    {sv.description && (
                                      <p className="mt-0.5 text-[12px] font-medium text-[var(--ink-secondary)]">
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
                </div>
              )}

              {/* TAB 2: AUFBAU & BLÖCKE (LAYOUT) */}
              {activeTab === 'layout' && (
                <div className="space-y-6">
                  <div className="space-y-3">
                    <div>
                      <h4 className="font-display text-[17px] font-semibold text-[var(--ink-primary)]">
                        {t('viewCustomizer.layoutArchetypeHeading')}
                      </h4>
                      <p className="text-[13px] font-medium text-[var(--ink-secondary)]">
                        {t('viewCustomizer.layoutArchetypeHint')}
                      </p>
                    </div>

                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {(
                        [
                          'single_column',
                          'sidebar_main',
                          'split_horizontal',
                          'split_vertical',
                          'grid',
                        ] as ViewCanvasLayout[]
                      ).map((layout) => {
                        const active = composition.canvasLayout === layout;
                        return (
                          <button
                            key={layout}
                            type="button"
                            onClick={() => handleLayoutChange(layout)}
                            className={`flex min-h-[44px] cursor-pointer items-center gap-3 rounded-[14px] border-[1.5px] p-3 text-left transition ${
                              active
                                ? 'border-[var(--brand-petrol)] bg-[var(--brand-petrol-soft)] text-[var(--brand-petrol-deep)] shadow-[0_2px_0_#9EC7D0]'
                                : 'border-[var(--border-default)] bg-[#FFFFFF] text-[var(--ink-secondary)] hover:border-[var(--brand-petrol)]'
                            }`}
                          >
                            <LayoutArchetypeIcon layout={layout} />
                            <div className="min-w-0">
                              <div className="text-[13.5px] font-bold text-[var(--ink-primary)]">
                                {t(`viewCustomizer.archetypes.${layout}.label`)}
                              </div>
                              <div className="text-[11.5px] font-medium text-[var(--ink-secondary)]">
                                {t(`viewCustomizer.archetypes.${layout}.desc`)}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Ordered Blocks */}
                  <div className="space-y-3 border-t border-[var(--border-hairline)] pt-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-display text-[17px] font-semibold text-[var(--ink-primary)]">
                        {t('viewCustomizer.blocksHeading', {
                          count: composition.blocks.length,
                        })}
                      </h4>
                      <Button
                        size="sm"
                        variant="secondary"
                        iconLeft={<Plus className="h-4 w-4" />}
                        onClick={handleAddBlock}
                      >
                        {t('viewCustomizer.addBlockBtn')}
                      </Button>
                    </div>

                    {composition.blocks.length <= 1 && (
                      <p className="text-xs font-medium text-[var(--ink-muted)]">
                        {t('viewCustomizer.blockMinOneHint')}
                      </p>
                    )}

                    <div className="space-y-3">
                      {composition.blocks.map((block, idx) => {
                        const isSelected = block.id === selectedBlock?.id;
                        const displayTitle =
                          block.title?.trim() ||
                          t(`viewCustomizer.blockKinds.${block.kind}`);
                        return (
                          <div
                            key={block.id}
                            className={`space-y-3 rounded-[16px] border-[1.5px] p-4 transition ${
                              isSelected
                                ? 'border-[var(--brand-petrol)] bg-[var(--brand-petrol-soft)]/35'
                                : 'border-[var(--border-default)] bg-[#FFFFFF]'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => setSelectedBlockId(block.id)}
                                className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                              >
                                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-card-sub)] font-mono text-xs font-bold text-[var(--ink-primary)]">
                                  {idx + 1}
                                </span>
                                <span className="truncate text-[14.5px] font-bold text-[var(--ink-primary)]">
                                  {displayTitle}
                                </span>
                              </button>

                              <div className="flex shrink-0 items-center gap-1.5">
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  disabled={idx === 0}
                                  aria-label={t('viewCustomizer.blockMoveUp')}
                                  iconLeft={<ArrowUp className="h-3.5 w-3.5" />}
                                  onClick={() => handleMoveBlock(idx, -1)}
                                  className="!min-h-[38px] !min-w-[38px] !px-0"
                                />
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  disabled={idx === composition.blocks.length - 1}
                                  aria-label={t('viewCustomizer.blockMoveDown')}
                                  iconLeft={<ArrowDown className="h-3.5 w-3.5" />}
                                  onClick={() => handleMoveBlock(idx, 1)}
                                  className="!min-h-[38px] !min-w-[38px] !px-0"
                                />
                                <Button
                                  size="sm"
                                  variant="danger-soft"
                                  disabled={composition.blocks.length <= 1}
                                  aria-label={`${t('common.delete')}: ${displayTitle}`}
                                  iconLeft={<Trash2 className="h-3.5 w-3.5" />}
                                  onClick={() => setDeleteBlockTarget(block)}
                                  className="!min-h-[38px] !min-w-[38px] !px-0"
                                />
                              </div>
                            </div>

                            <div className="grid gap-3 sm:grid-cols-2">
                              <FormField
                                label={t('viewCustomizer.blockZoneLabel')}
                                htmlFor={`block-zone-${block.id}`}
                              >
                                <SelectField
                                  id={`block-zone-${block.id}`}
                                  value={block.zone}
                                  onChange={(e) =>
                                    updateBlock(block.id, (prev) => ({
                                      ...prev,
                                      zone: e.target.value as ViewBlockZone,
                                    }))
                                  }
                                  className="!min-h-[40px] !text-[13.5px]"
                                >
                                  {availableZones.map((zone) => (
                                    <option key={zone} value={zone}>
                                      {t(`viewCustomizer.zones.${zone}`)}
                                    </option>
                                  ))}
                                </SelectField>
                              </FormField>

                              <FormField
                                label={t('viewCustomizer.blockKindLabel')}
                                htmlFor={`block-kind-${block.id}`}
                              >
                                <SelectField
                                  id={`block-kind-${block.id}`}
                                  value={block.kind}
                                  onChange={(e) =>
                                    updateBlock(block.id, (prev) => ({
                                      ...prev,
                                      kind: e.target.value as ViewBlockKind,
                                    }))
                                  }
                                  className="!min-h-[40px] !text-[13.5px]"
                                >
                                  {(
                                    [
                                      'schedule_window',
                                      'slot_cards',
                                      'appointments_list',
                                      'client_focus_card',
                                      'text_note_banner',
                                    ] as ViewBlockKind[]
                                  ).map((kind) => (
                                    <option key={kind} value={kind}>
                                      {t(`viewCustomizer.blockKinds.${kind}`)}
                                    </option>
                                  ))}
                                </SelectField>
                              </FormField>
                            </div>

                            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                              <FormField
                                label={t('viewCustomizer.blockTitleLabel')}
                                htmlFor={`block-title-${block.id}`}
                              >
                                <TextInput
                                  id={`block-title-${block.id}`}
                                  value={block.title ?? ''}
                                  placeholder={t('viewCustomizer.blockTitlePlaceholder')}
                                  onChange={(e) =>
                                    updateBlock(block.id, (prev) => ({
                                      ...prev,
                                      title: e.target.value || null,
                                    }))
                                  }
                                  className="!min-h-[40px] !text-[13.5px]"
                                />
                              </FormField>

                              <FormField label={t('viewCustomizer.blockWeightLabel')}>
                                <div className="flex gap-1.5">
                                  <Button
                                    size="sm"
                                    variant={block.flexWeight <= 1 ? 'primary' : 'secondary'}
                                    onClick={() =>
                                      updateBlock(block.id, (prev) => ({
                                        ...prev,
                                        flexWeight: 1,
                                      }))
                                    }
                                    className="!min-h-[40px]"
                                  >
                                    {t('viewCustomizer.blockWeightNormal')}
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant={block.flexWeight > 1 ? 'primary' : 'secondary'}
                                    onClick={() =>
                                      updateBlock(block.id, (prev) => ({
                                        ...prev,
                                        flexWeight: 2,
                                      }))
                                    }
                                    className="!min-h-[40px]"
                                  >
                                    {t('viewCustomizer.blockWeightEmphasized')}
                                  </Button>
                                </div>
                              </FormField>
                            </div>

                            {block.kind === 'text_note_banner' && (
                              <FormField
                                label={t('viewCustomizer.blockNoteTextLabel')}
                                htmlFor={`block-note-${block.id}`}
                              >
                                <TextareaField
                                  id={`block-note-${block.id}`}
                                  rows={2}
                                  maxLength={240}
                                  value={block.presentation.noteText ?? ''}
                                  placeholder={t('viewCustomizer.blockNoteTextPlaceholder')}
                                  onChange={(e) =>
                                    updateBlock(block.id, (prev) => ({
                                      ...prev,
                                      presentation: {
                                        ...prev.presentation,
                                        noteText: e.target.value || null,
                                      },
                                    }))
                                  }
                                />
                              </FormField>
                            )}

                            <div className="flex justify-end">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  setSelectedBlockId(block.id);
                                  setActiveTab('content');
                                }}
                              >
                                {t('viewCustomizer.blockEditFilterBtn')} →
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: INHALTE & FILTER */}
              {activeTab === 'content' && selectedBlock && (
                <div className="space-y-5">
                  {composition.blocks.length > 1 && (
                    <div className="space-y-2">
                      <div className="text-xs font-extrabold tracking-[0.06em] text-[var(--ink-secondary)] uppercase">
                        {t('viewCustomizer.filterSelectBlockHeading')}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {composition.blocks.map((block, idx) => {
                          const active = block.id === selectedBlock.id;
                          return (
                            <Button
                              key={block.id}
                              size="sm"
                              variant={active ? 'primary' : 'secondary'}
                              onClick={() => setSelectedBlockId(block.id)}
                              className="!min-h-[40px]"
                            >
                              {idx + 1}.{' '}
                              {block.title?.trim() ||
                                t(`viewCustomizer.blockKinds.${block.kind}`)}
                            </Button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {selectedBlock.kind === 'text_note_banner' ? (
                    <div className="space-y-3">
                      <NoticeBanner tone="info">
                        {t('viewCustomizer.filterNoteBannerHint')}
                      </NoticeBanner>
                      <FormField
                        label={t('viewCustomizer.blockNoteTextLabel')}
                        htmlFor="filter-note-text"
                      >
                        <TextareaField
                          id="filter-note-text"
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
                    </div>
                  ) : (
                    <>
                      {selectedBlock.kind === 'client_focus_card' && (
                        <NoticeBanner tone="info">
                          {t('viewCustomizer.filterClientFocusHint')}
                        </NoticeBanner>
                      )}

                      {(selectedBlock.kind === 'schedule_window' ||
                        selectedBlock.kind === 'slot_cards') && (
                        <>
                          {/* Time Window */}
                          <FormField
                            label={t('viewCustomizer.filterTimeWindowLabel')}
                            htmlFor="filter-time-window"
                          >
                            <SelectField
                              id="filter-time-window"
                              value={selectedBlock.filter.timeWindow}
                              onChange={(e) =>
                                updateBlock(selectedBlock.id, (prev) => ({
                                  ...prev,
                                  filter: {
                                    ...prev.filter,
                                    timeWindow: e.target.value as ViewTimeWindow,
                                  },
                                }))
                              }
                            >
                              {(
                                [
                                  'current_and_next',
                                  'current',
                                  'next',
                                  'upcoming_pair',
                                  'remaining_today',
                                  'all_today',
                                  'pinned_slot',
                                ] as ViewTimeWindow[]
                              ).map((tw) => (
                                <option key={tw} value={tw}>
                                  {t(`viewCustomizer.timeWindows.${tw}`)}
                                </option>
                              ))}
                            </SelectField>
                          </FormField>

                          {/* Pinned Slot Picker */}
                          {selectedBlock.filter.timeWindow === 'pinned_slot' && (
                            <FormField
                              label={t('viewCustomizer.filterPinnedSlotLabel')}
                              htmlFor="filter-pinned-slot"
                            >
                              <SelectField
                                id="filter-pinned-slot"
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

                          {/* Sections */}
                          <FormField label={t('viewCustomizer.filterSectionsLabel')}>
                            <div className="flex flex-wrap gap-2">
                              {(
                                [
                                  {
                                    id: 'chronology' as SlotSection,
                                    label: t('viewCustomizer.filterSectionsChronology'),
                                  },
                                  {
                                    id: 'plan_info' as SlotSection,
                                    label: t('viewCustomizer.filterSectionsPlanInfo'),
                                  },
                                ] as const
                              ).map((sec) => {
                                const checked = selectedBlock.filter.sections.includes(sec.id);
                                return (
                                  <Button
                                    key={sec.id}
                                    size="sm"
                                    variant={checked ? 'primary' : 'secondary'}
                                    onClick={() =>
                                      updateBlock(selectedBlock.id, (prev) => {
                                        const next = checked
                                          ? prev.filter.sections.filter((s) => s !== sec.id)
                                          : [...prev.filter.sections, sec.id];
                                        if (next.length === 0) return prev;
                                        return {
                                          ...prev,
                                          filter: { ...prev.filter, sections: next },
                                        };
                                      })
                                    }
                                  >
                                    {sec.label}
                                  </Button>
                                );
                              })}
                            </div>
                          </FormField>

                          {/* Slot Types */}
                          <FormField
                            label={t('viewCustomizer.filterSlotTypesLabel')}
                            hint={t('viewCustomizer.filterSlotTypesHint')}
                          >
                            <div className="flex flex-wrap gap-2">
                              {(['meal', 'activity', 'duty', 'info'] as SlotType[]).map(
                                (st) => {
                                  const active = selectedBlock.filter.slotTypes.includes(st);
                                  return (
                                    <Button
                                      key={st}
                                      size="sm"
                                      variant={active ? 'primary' : 'secondary'}
                                      onClick={() =>
                                        updateBlock(selectedBlock.id, (prev) => ({
                                          ...prev,
                                          filter: {
                                            ...prev.filter,
                                            slotTypes: active
                                              ? prev.filter.slotTypes.filter((x) => x !== st)
                                              : [...prev.filter.slotTypes, st],
                                          },
                                        }))
                                      }
                                    >
                                      {t(`viewCustomizer.slotTypeChips.${st}`)}
                                    </Button>
                                  );
                                }
                              )}
                            </div>
                          </FormField>

                          {/* Entry Kinds */}
                          <FormField label={t('viewCustomizer.filterEntryKindsLabel')}>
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
                                    variant={active ? 'primary' : 'secondary'}
                                    onClick={() =>
                                      updateBlock(selectedBlock.id, (prev) => {
                                        const next = active
                                          ? prev.filter.entryKinds.filter((x) => x !== ek)
                                          : [...prev.filter.entryKinds, ek];
                                        if (next.length === 0) return prev;
                                        return {
                                          ...prev,
                                          filter: { ...prev.filter, entryKinds: next },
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

                          {/* Specific Slots Multi-Select (slotIds + portable slotTitles) */}
                          {previewTemplateSlots.length > 0 && (
                            <FormField
                              label={t('viewCustomizer.filterSpecificSlotsLabel')}
                              hint={t('viewCustomizer.filterSpecificSlotsHint')}
                            >
                              <div className="flex flex-wrap gap-2">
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

                                {previewTemplateSlots.map((slot) => {
                                  const isSelected =
                                    selectedBlock.filter.slotIds.includes(slot.id) ||
                                    selectedBlock.filter.slotTitles.some(
                                      (title) =>
                                        title.trim().toLowerCase() ===
                                        slot.title.trim().toLowerCase()
                                    );
                                  return (
                                    <Button
                                      key={slot.id}
                                      size="sm"
                                      variant={isSelected ? 'primary' : 'secondary'}
                                      onClick={() =>
                                        updateBlock(selectedBlock.id, (prev) => {
                                          const nextIds = isSelected
                                            ? prev.filter.slotIds.filter(
                                                (id) => id !== slot.id
                                              )
                                            : Array.from(
                                                new Set([...prev.filter.slotIds, slot.id])
                                              );
                                          const titleLower = slot.title
                                            .trim()
                                            .toLowerCase();
                                          const nextTitles = isSelected
                                            ? prev.filter.slotTitles.filter(
                                                (tVal) =>
                                                  tVal.trim().toLowerCase() !==
                                                  titleLower
                                              )
                                            : Array.from(
                                                new Set([
                                                  ...prev.filter.slotTitles,
                                                  slot.title,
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
                                      {slot.startTime && (
                                        <span className="font-mono tabular-nums mr-1">
                                          {slot.startTime}
                                        </span>
                                      )}
                                      <span>{slot.title}</span>
                                    </Button>
                                  );
                                })}
                              </div>
                            </FormField>
                          )}
                        </>
                      )}

                      {/* Client Visibility */}
                      <FormField label={t('viewCustomizer.filterClientScopeLabel')}>
                        <div className="flex flex-wrap gap-2">
                          {(
                            [
                              'all_clients',
                              ...(clientAgnostic
                                ? []
                                : (['display_target'] as const)),
                              'hide_clients',
                            ] as ViewClientScope[]
                          ).map((scope) => {
                            const active = selectedBlock.filter.clientScope === scope;
                            return (
                              <Button
                                key={scope}
                                size="sm"
                                variant={active ? 'primary' : 'secondary'}
                                onClick={() =>
                                  updateBlock(selectedBlock.id, (prev) => ({
                                    ...prev,
                                    filter: { ...prev.filter, clientScope: scope },
                                  }))
                                }
                              >
                                {t(`viewCustomizer.clientScopes.${scope}`)}
                              </Button>
                            );
                          })}
                        </div>
                      </FormField>

                      {/* Staff Visibility */}
                      <FormField label={t('viewCustomizer.filterStaffScopeLabel')}>
                        <div className="flex flex-wrap gap-2">
                          {(['show', 'hide'] as ViewStaffScope[]).map((scope) => {
                            const active = selectedBlock.filter.staffScope === scope;
                            return (
                              <Button
                                key={scope}
                                size="sm"
                                variant={active ? 'primary' : 'secondary'}
                                onClick={() =>
                                  updateBlock(selectedBlock.id, (prev) => ({
                                    ...prev,
                                    filter: { ...prev.filter, staffScope: scope },
                                  }))
                                }
                              >
                                {t(`viewCustomizer.staffScopes.${scope}`)}
                              </Button>
                            );
                          })}
                        </div>
                      </FormField>

                      {/* Per-Block Empty State Override */}
                      <div className="grid gap-3 border-t border-[var(--border-hairline)] pt-4 sm:grid-cols-2">
                        <FormField
                          label={t('viewCustomizer.filterEmptyOverrideLabel')}
                          htmlFor="filter-empty-mode"
                        >
                          <SelectField
                            id="filter-empty-mode"
                            value={selectedBlock.presentation.emptyStateMode ?? '__inherit__'}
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
                          htmlFor="filter-empty-message"
                        >
                          <TextInput
                            id="filter-empty-message"
                            maxLength={160}
                            value={selectedBlock.presentation.emptyStateMessage ?? ''}
                            placeholder={t('viewCustomizer.filterEmptyMessagePlaceholder')}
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
                    </>
                  )}
                </div>
              )}

              {/* TAB 4: DARSTELLUNG (PRESENTATION RULES) */}
              {activeTab === 'presentation' && (
                <div className="space-y-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField label={t('viewCustomizer.presOrientationLabel')}>
                      <SelectField
                        value={composition.presentation.orientationHint}
                        onChange={(e) =>
                          setComposition((prev) => ({
                            ...prev,
                            presentation: {
                              ...prev.presentation,
                              orientationHint: e.target.value as ViewOrientationHint,
                            },
                          }))
                        }
                      >
                        <option value="auto">
                          {t('viewCustomizer.orientations.auto')}
                        </option>
                        <option value="landscape">
                          {t('viewCustomizer.orientations.landscape')}
                        </option>
                        <option value="portrait">
                          {t('viewCustomizer.orientations.portrait')}
                        </option>
                      </SelectField>
                    </FormField>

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
                  </div>

                  {/* Sidebar width presets & Grid columns */}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField label={t('viewCustomizer.presSidebarWidthLabel')}>
                      <div className="flex gap-2">
                        {SIDEBAR_WIDTH_PRESETS.map((preset) => {
                          const active =
                            getSidebarWidthKey(
                              composition.presentation.sidebarWidthPercent
                            ) === preset.key;
                          return (
                            <Button
                              key={preset.key}
                              size="sm"
                              variant={active ? 'primary' : 'secondary'}
                              onClick={() =>
                                setComposition((prev) => ({
                                  ...prev,
                                  presentation: {
                                    ...prev.presentation,
                                    sidebarWidthPercent: preset.value,
                                  },
                                }))
                              }
                              className="flex-1"
                            >
                              {t(`viewCustomizer.sidebarWidths.${preset.key}`)}
                            </Button>
                          );
                        })}
                      </div>
                    </FormField>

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
                  </div>

                  {/* Switches */}
                  <div className="space-y-2 border-t border-[var(--border-hairline)] pt-4">
                    <div className="text-xs font-extrabold tracking-[0.06em] text-[var(--ink-secondary)] uppercase">
                      {t('viewCustomizer.presSwitchesHeading')}
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2">
                      <ToggleSwitch
                        checked={composition.presentation.showCardLabels}
                        onChange={(val) =>
                          setComposition((prev) => ({
                            ...prev,
                            presentation: { ...prev.presentation, showCardLabels: val },
                          }))
                        }
                        label={t('viewCustomizer.switchShowCardLabels')}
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
                      <ToggleSwitch
                        checked={composition.presentation.showRainAlternatives}
                        onChange={(val) =>
                          setComposition((prev) => ({
                            ...prev,
                            presentation: {
                              ...prev.presentation,
                              showRainAlternatives: val,
                            },
                          }))
                        }
                        label={t('viewCustomizer.switchShowRainAlternatives')}
                      />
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
                    </div>
                  </div>

                  {/* Global Empty State */}
                  <div className="grid gap-3 border-t border-[var(--border-hairline)] pt-4 sm:grid-cols-2">
                    <FormField
                      label={t('viewCustomizer.presEmptyStateLabel')}
                      htmlFor="pres-empty-mode"
                    >
                      <SelectField
                        id="pres-empty-mode"
                        value={composition.presentation.emptyStateMode}
                        onChange={(e) =>
                          setComposition((prev) => ({
                            ...prev,
                            presentation: {
                              ...prev.presentation,
                              emptyStateMode: e.target.value as ViewEmptyStateMode,
                            },
                          }))
                        }
                      >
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
                      label={t('viewCustomizer.presEmptyMessageLabel')}
                      htmlFor="pres-empty-message"
                    >
                      <TextInput
                        id="pres-empty-message"
                        maxLength={160}
                        value={composition.presentation.emptyStateMessage ?? ''}
                        placeholder={t('viewCustomizer.presEmptyMessagePlaceholder')}
                        onChange={(e) =>
                          setComposition((prev) => ({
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
                </div>
              )}
            </div>
          </section>
        </div>
      </ModalShell>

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
          {savePresetError && (
            <NoticeBanner tone="danger">{savePresetError}</NoticeBanner>
          )}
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

// Re-export Monitor & Layers for DisplaysOverviewPage if needed
export { Layers, Monitor };
