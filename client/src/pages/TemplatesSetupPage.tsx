import {
  BUNDLED_DISPLAY_LANGUAGES,
  computeOverlapColumns,
  computeTimelineRange,
  DEFAULT_SPECIAL_APPOINTMENTS_PICKER_CATEGORY,
  expandTimelineRangeForDrag,
  formatLocalizedDate,
  formatMinutesToTime,
  getDefaultSlotPickerCategory,
  getDefaultViewConfig,
  KNOWN_SYMBOL_CATEGORIES,
  parseTimeToMinutes,
  PortableTemplateFileSchema,
  snapMinutes,
  type BootstrapPayload,
  type ChronologyWindowMode,
  type Duty,
  type DutyResolutionAction,
  type ImportTemplatePreviewResponse,
  type MissingDutyIssue,
  type MissingSymbolIssue,
  type PortableSlot,
  type PortableTemplateFile,
  type SlotFillMode,
  type SlotSection,
  type SlotType,
  type SymbolItem,
  type SymbolResolutionAction,
  type Template,
  type TemplateSlot,
  type TemplateView,
  type TimelineRange,
  type ViewLayoutMode,
  type ViewType,
} from '@plan-e/shared';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  CloudRain,
  Code2,
  Copy,
  Download,
  FileJson,
  GripVertical,
  ImagePlus,
  Info,
  Languages,
  LayoutGrid,
  Maximize2,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  StickyNote,
  Tablet,
  Trash2,
  Tv,
  Upload,
  Users,
  Utensils,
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
import { AdminHeader } from '../components/AdminHeader';
import { SymbolPickerModal } from '../components/SymbolPickerModal';
import {
  commitTemplateImport,
  createTemplate,
  deleteTemplate,
  duplicateTemplate,
  fetchBootstrap,
  getTemplateExportUrl,
  previewTemplateImport,
  resolveTemplateIssues,
  TemplateExistsError,
  TemplateInUseError,
  updateTemplate,
} from '../lib/api';

type SetupTab = 'chronology' | 'plan_info' | 'views';

const NORMAL_PIXELS_PER_HOUR = 240; // 60px per 15-min increment (4px per min)
const HIGH_DETAIL_PIXELS_PER_HOUR = 720; // 60px per 5-min increment (12px per min)
const MIN_CARD_HEIGHT_PX = 60;
const TIMELINE_BUFFER_MIN = 90;
const EMPTY_TIMELINE_CENTER_MIN = 720;
const TIMELINE_STEP_OPTIONS = [5, 10, 15, 30, 60] as const;

interface TimelineDragState {
  slotId: string;
  mode: 'move' | 'resize-top' | 'resize-bottom';
  startY: number;
  origStartMin: number;
  origEndMin: number;
  currentStartMin: number;
  currentEndMin: number;
}

interface DraftTemplateState {
  id: string;
  name: string;
  description: string;
  enableSpecialAppointments: boolean;
  specialAppointmentsPickerCategory: string | null;
  slots: TemplateSlot[];
  views: TemplateView[];
}

type DutyResolutionChoice =
  | { action: 'create' }
  | { action: 'map'; dutyId: string }
  | { action: 'remove' };

type ResolutionModalState =
  | {
      mode: 'import';
      fileContent: unknown;
      preview: ImportTemplatePreviewResponse;
      targetId: string;
      overwrite: boolean;
      dutyChoices: Record<string, DutyResolutionChoice>;
      symbolChoices: Record<string, string>;
      error: string | null;
      submitting: boolean;
    }
  | {
      mode: 'resolve';
      templateId: string;
      templateName: string;
      slotCount: number;
      viewCount: number;
      missingDuties: MissingDutyIssue[];
      missingSymbols: MissingSymbolIssue[];
      dutyChoices: Record<string, DutyResolutionChoice>;
      symbolChoices: Record<string, string>;
      error: string | null;
      submitting: boolean;
    };

type PendingDeleteState =
  | { kind: 'slot'; slot: TemplateSlot }
  | { kind: 'view'; view: TemplateView }
  | {
      kind: 'template';
      template: Template;
      inUseDates: string[] | null;
      busy: boolean;
      error: string | null;
    };

const FOREIGN_LANGS = BUNDLED_DISPLAY_LANGUAGES.filter((l) => l.code !== 'de');

function makeTempId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function cloneTemplateToDraft(tpl: Template, views: TemplateView[]): DraftTemplateState {
  return {
    id: tpl.id,
    name: tpl.name,
    description: tpl.description,
    enableSpecialAppointments: tpl.enableSpecialAppointments,
    specialAppointmentsPickerCategory:
      tpl.specialAppointmentsPickerCategory ?? DEFAULT_SPECIAL_APPOINTMENTS_PICKER_CATEGORY,
    slots: tpl.slots
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((s) => ({
        ...s,
        titleTranslations: { ...(s.titleTranslations ?? {}) },
        allowAlternative: Boolean(s.allowAlternative),
        pickerCategory: s.pickerCategory ?? null,
        alternativePickerCategory: s.alternativePickerCategory ?? null,
        wizardHint: s.wizardHint ?? null,
      })),
    views: views
      .filter((v) => v.templateId === tpl.id)
      .map((v) => ({
        ...v,
        config: {
          ...v.config,
          includedSections: [...v.config.includedSections],
          includedSlotIds: [...(v.config.includedSlotIds ?? [])],
        },
      })),
  };
}

function sortSlotsChronologically(slots: TemplateSlot[]): TemplateSlot[] {
  const chronology = slots
    .filter((s) => s.section === 'chronology')
    .sort((a, b) => {
      const aMin = parseTimeToMinutes(a.startTime) ?? 9999;
      const bMin = parseTimeToMinutes(b.startTime) ?? 9999;
      if (aMin !== bMin) return aMin - bMin;
      const aEnd = parseTimeToMinutes(a.endTime) ?? 9999;
      const bEnd = parseTimeToMinutes(b.endTime) ?? 9999;
      return aEnd - bEnd;
    });
  const planInfo = slots.filter((s) => s.section === 'plan_info');
  return [...chronology, ...planInfo];
}

function suggestNextTime(
  slots: TemplateSlot[],
  section: SlotSection
): { startTime: string | null; endTime: string | null } {
  if (section === 'plan_info') return { startTime: null, endTime: null };
  const timed = slots
    .filter((s) => s.section === section && s.startTime)
    .map((s) => s.endTime || s.startTime!)
    .sort();
  if (timed.length === 0) return { startTime: '11:30', endTime: '12:30' };
  const last = timed[timed.length - 1];
  const [h, m] = last.split(':').map(Number);
  const startTotal = Math.min(22 * 60, h * 60 + m);
  const endTotal = Math.min(23 * 60 + 30, startTotal + 60);
  const fmt = (mins: number) =>
    `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
  return { startTime: fmt(startTotal), endTime: fmt(endTotal) };
}

function formatAxisTick(tickMinutes: number): string {
  if (tickMinutes >= 1440) return '24:00';
  return formatMinutesToTime(tickMinutes);
}

function getSlotVisualMeta(slotType: SlotType) {
  switch (slotType) {
    case 'meal':
      return {
        Icon: Utensils,
        bg: 'bg-amber-50',
        border: 'border-amber-200',
        badgeBg: 'bg-amber-100 text-amber-900',
        iconColor: 'text-amber-700',
        dotColor: 'bg-amber-500',
        accentBorder: 'border-l-amber-400',
      };
    case 'activity':
      return {
        Icon: Users,
        bg: 'bg-sky-50',
        border: 'border-sky-200',
        badgeBg: 'bg-sky-100 text-sky-900',
        iconColor: 'text-sky-700',
        dotColor: 'bg-sky-500',
        accentBorder: 'border-l-sky-500',
      };
    case 'duty':
      return {
        Icon: ClipboardCheck,
        bg: 'bg-teal-50',
        border: 'border-teal-200',
        badgeBg: 'bg-teal-100 text-teal-900',
        iconColor: 'text-teal-700',
        dotColor: 'bg-teal-500',
        accentBorder: 'border-l-teal-500',
      };
    case 'info':
      return {
        Icon: Info,
        bg: 'bg-violet-50',
        border: 'border-violet-200',
        badgeBg: 'bg-violet-100 text-violet-900',
        iconColor: 'text-violet-700',
        dotColor: 'bg-violet-500',
        accentBorder: 'border-l-violet-500',
      };
  }
}

function getViewVisualMeta(viewType: ViewType) {
  switch (viewType) {
    case 'group_overview':
      return {
        Icon: Tv,
        bg: 'bg-indigo-50',
        border: 'border-indigo-200',
        iconColor: 'text-indigo-700',
      };
    case 'single_client':
      return {
        Icon: Tablet,
        bg: 'bg-sky-50',
        border: 'border-sky-200',
        iconColor: 'text-sky-700',
      };
    case 'current_item_focus':
      return {
        Icon: Maximize2,
        bg: 'bg-amber-50',
        border: 'border-amber-200',
        iconColor: 'text-amber-700',
      };
    case 'custom_sections':
      return {
        Icon: LayoutGrid,
        bg: 'bg-violet-50',
        border: 'border-violet-200',
        iconColor: 'text-violet-700',
      };
  }
}

function serializeDraftToPortableFile(
  draft: DraftTemplateState,
  symbolsById: Map<string, SymbolItem>,
  dutiesById: Map<string, Duty>
): PortableTemplateFile {
  const serializeSlot = (slot: TemplateSlot): PortableSlot => {
    const sym = slot.fixedSymbolId ? symbolsById.get(slot.fixedSymbolId) : undefined;
    const duty = slot.dutyId ? dutiesById.get(slot.dutyId) : undefined;
    const dutySym = duty?.symbolId ? symbolsById.get(duty.symbolId) : undefined;

    const cleanTranslations = Object.fromEntries(
      Object.entries(slot.titleTranslations ?? {}).filter(([, val]) => val.trim().length > 0)
    );

    const out: PortableSlot = {
      id: slot.id,
      title: slot.title.trim() || 'Ohne Titel',
      type: slot.slotType,
      fillMode: slot.fillMode,
    };
    if (Object.keys(cleanTranslations).length > 0) {
      out.titleTranslations = cleanTranslations;
    }
    if (slot.section === 'chronology') {
      if (slot.startTime) out.startTime = slot.startTime;
      if (slot.endTime) out.endTime = slot.endTime;
    }
    if (slot.slotType === 'activity' && slot.allowAlternative) {
      out.allowAlternative = true;
    }
    if (slot.slotType !== 'duty' && slot.fixedSymbolId) {
      out.symbol = sym?.conceptKey ?? sym?.id ?? slot.fixedSymbolId;
    }
    if (slot.slotType === 'duty' && duty) {
      out.duty = {
        name: duty.name,
        symbol: dutySym?.conceptKey ?? dutySym?.id ?? duty.symbolId ?? null,
        assigneeCount: duty.assigneeCount,
        ...(Object.keys(duty.nameTranslations ?? {}).length > 0
          ? { nameTranslations: duty.nameTranslations }
          : {}),
        ...(duty.description ? { description: duty.description } : {}),
      };
    }
    if (slot.wizardHint?.trim()) {
      out.wizardHint = slot.wizardHint.trim();
    }
    if (slot.pickerCategory !== getDefaultSlotPickerCategory(slot.slotType)) {
      out.pickerCategory = slot.pickerCategory ?? null;
    }
    if (
      slot.slotType === 'activity' &&
      slot.allowAlternative &&
      slot.alternativePickerCategory
    ) {
      out.alternativePickerCategory = slot.alternativePickerCategory;
    }
    return out;
  };

  return {
    $schema: './plan-e-template-v2.schema.json',
    format: 'plan-e-template-v2',
    name: draft.name.trim() || 'Tagesablauf',
    description: draft.description.trim(),
    enableSpecialAppointments: draft.enableSpecialAppointments,
    ...(draft.specialAppointmentsPickerCategory
      ? {
          specialAppointmentsPickerCategory:
            draft.specialAppointmentsPickerCategory,
        }
      : {}),
    chronology: draft.slots.filter((s) => s.section === 'chronology').map(serializeSlot),
    planInfo: draft.slots.filter((s) => s.section === 'plan_info').map(serializeSlot),
    views: draft.views.map((v) => ({
      id: v.id,
      name: v.name.trim() || 'Ansicht',
      viewType: v.viewType,
      isDefault: v.isDefault,
      config: {
        ...v.config,
        includedSections: [...v.config.includedSections],
        includedSlotIds: [...(v.config.includedSlotIds ?? [])],
      },
    })),
  };
}

function buildInitialDutyChoices(
  missingDuties: MissingDutyIssue[],
  duties: Duty[]
): Record<string, DutyResolutionChoice> {
  const choices: Record<string, DutyResolutionChoice> = {};
  for (const issue of missingDuties) {
    const exactMatch = duties.find(
      (d) => d.name.trim().toLowerCase() === issue.dutySpec.name.trim().toLowerCase()
    );
    if (exactMatch) {
      choices[issue.slotId] = { action: 'map', dutyId: exactMatch.id };
    } else {
      choices[issue.slotId] = { action: 'create' };
    }
  }
  return choices;
}

function toDutyResolutionsPayload(
  missingDuties: MissingDutyIssue[],
  choices: Record<string, DutyResolutionChoice>
): DutyResolutionAction[] {
  return missingDuties.map((issue) => {
    const choice = choices[issue.slotId] ?? { action: 'create' };
    if (choice.action === 'map') {
      return { slotId: issue.slotId, action: 'map', dutyId: choice.dutyId };
    }
    if (choice.action === 'remove') {
      return { slotId: issue.slotId, action: 'remove' };
    }
    return { slotId: issue.slotId, action: 'create' };
  });
}

function toSymbolResolutionsPayload(
  missingSymbols: MissingSymbolIssue[],
  choices: Record<string, string>
): SymbolResolutionAction[] {
  const result: SymbolResolutionAction[] = [];
  for (const issue of missingSymbols) {
    const picked = choices[issue.slotId];
    if (picked) {
      result.push({ slotId: issue.slotId, symbolId: picked });
    }
  }
  return result;
}

export function TemplatesSetupPage() {
  const { t, i18n } = useTranslation();
  const [boot, setBoot] = useState<BootstrapPayload | null>(null);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [draft, setDraft] = useState<DraftTemplateState | null>(null);
  const [baselineJson, setBaselineJson] = useState<string>('');
  const [activeTab, setActiveTab] = useState<SetupTab>('chronology');

  const [saving, setSaving] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Timeline interaction state
  const [timelineStepMin, setTimelineStepMin] = useState<number>(15);
  const [highDetailScale, setHighDetailScale] = useState<boolean>(false);
  const [sub15WarningDismissed, setSub15WarningDismissed] = useState<boolean>(false);
  const [timelineDrag, setTimelineDrag] = useState<TimelineDragState | null>(null);
  const [dragRange, setDragRange] = useState<TimelineRange | null>(null);
  const [initialDragRange, setInitialDragRange] = useState<TimelineRange | null>(null);
  const dragRangeRef = useRef<TimelineRange | null>(null);
  const pendingTopScrollDeltaRef = useRef<number>(0);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [hoveredSlotId, setHoveredSlotId] = useState<string | null>(null);

  const safeStepMin = TIMELINE_STEP_OPTIONS.includes(
    timelineStepMin as (typeof TIMELINE_STEP_OPTIONS)[number]
  )
    ? timelineStepMin
    : 15;
  const pixelsPerHour = highDetailScale
    ? HIGH_DETAIL_PIXELS_PER_HOUR
    : NORMAL_PIXELS_PER_HOUR;

  useEffect(() => {
    setHighDetailScale(false);
    setSub15WarningDismissed(false);
  }, [editingTemplateId]);

  const hasSub15ChronologySlots = useMemo(() => {
    if (!draft) return false;
    return draft.slots.some((s) => {
      if (s.section !== 'chronology') return false;
      const st = parseTimeToMinutes(s.startTime);
      const en = parseTimeToMinutes(s.endTime);
      return st !== null && en !== null && en > st && en - st < 15;
    });
  }, [draft]);

  useEffect(() => {
    if (!hasSub15ChronologySlots) {
      setSub15WarningDismissed(false);
    }
  }, [hasSub15ChronologySlots]);

  // Modals
  const [addModalSection, setAddModalSection] = useState<SlotSection | null>(null);
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  const [slotAdvancedOpen, setSlotAdvancedOpen] = useState(false);
  const [editingViewId, setEditingViewId] = useState<string | null>(null);
  const [leaveDirtyModal, setLeaveDirtyModal] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<PendingDeleteState | null>(null);

  const [jsonModalOpen, setJsonModalOpen] = useState(false);
  const [jsonEditorText, setJsonEditorText] = useState('');
  const [jsonEditorError, setJsonEditorError] = useState<string | null>(null);
  const [jsonCopied, setJsonCopied] = useState(false);
  const [jsonApplying, setJsonApplying] = useState(false);
  const [resolutionModal, setResolutionModal] = useState<ResolutionModalState | null>(null);

  const [pickerTarget, setPickerTarget] = useState<
    | { kind: 'slot_fixed'; slotId: string; slotType: SlotType }
    | { kind: 'resolution_symbol'; slotId: string }
    | null
  >(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3000);
  }, []);

  const load = useCallback(async (openTemplateId: string | null = null) => {
    const res = await fetchBootstrap();
    setBoot(res);
    if (openTemplateId) {
      const tpl = res.templates.find((item) => item.id === openTemplateId);
      if (tpl) {
        const nextDraft = cloneTemplateToDraft(tpl, res.views);
        setEditingTemplateId(tpl.id);
        setDraft(nextDraft);
        setBaselineJson(JSON.stringify(nextDraft));
        return;
      }
    }
    setEditingTemplateId(null);
    setDraft(null);
    setBaselineJson('');
  }, []);

  useEffect(() => {
    void load(null);
  }, [load]);

  const isDirty = useMemo(() => {
    if (!draft) return false;
    return JSON.stringify(draft) !== baselineJson;
  }, [draft, baselineJson]);

  const symbolsById = useMemo(
    () => new Map((boot?.symbols ?? []).map((s) => [s.id, s])),
    [boot?.symbols]
  );
  const duties: Duty[] = boot?.duties ?? [];
  const dutiesById = useMemo(() => new Map(duties.map((d) => [d.id, d])), [duties]);

  const availablePickerCategories = useMemo(() => {
    const fromSymbols = (boot?.symbols ?? []).map((s) => s.category);
    return Array.from(new Set([...KNOWN_SYMBOL_CATEGORIES, ...fromSymbols]));
  }, [boot?.symbols]);

  const editingTemplate = useMemo(
    () => boot?.templates.find((tpl) => tpl.id === editingTemplateId) ?? null,
    [boot?.templates, editingTemplateId]
  );

  const unresolvedIssues = editingTemplate?.unresolvedIssues;
  const unresolvedMissingDuties = unresolvedIssues?.missingDuties ?? [];
  const unresolvedMissingSymbols = unresolvedIssues?.missingSymbols ?? [];
  const hasUnresolvedIssues =
    unresolvedMissingDuties.length > 0 || unresolvedMissingSymbols.length > 0;

  const missingDutySlotIds = useMemo(
    () => new Set(unresolvedMissingDuties.map((d) => d.slotId)),
    [unresolvedMissingDuties]
  );
  const missingSymbolSlotIds = useMemo(
    () => new Set(unresolvedMissingSymbols.map((s) => s.slotId)),
    [unresolvedMissingSymbols]
  );

  const openTemplateForEditing = (tpl: Template) => {
    if (!boot) return;
    const nextDraft = cloneTemplateToDraft(tpl, boot.views);
    setEditingTemplateId(tpl.id);
    setDraft(nextDraft);
    setBaselineJson(JSON.stringify(nextDraft));
    setActiveTab('chronology');
    setErrorMsg(null);
    setEditingSlotId(null);
    setEditingViewId(null);
    setLeaveDirtyModal(false);
  };

  const exitEditModeImmediately = () => {
    setEditingTemplateId(null);
    setDraft(null);
    setBaselineJson('');
    setEditingSlotId(null);
    setEditingViewId(null);
    setLeaveDirtyModal(false);
    setErrorMsg(null);
  };

  const handleBackToSelection = () => {
    if (isDirty) {
      setLeaveDirtyModal(true);
    } else {
      exitEditModeImmediately();
    }
  };

  const handleCreateTemplate = async () => {
    setBusyAction(true);
    setErrorMsg(null);
    try {
      const res = await createTemplate({
        name: t('templates.newTemplateDefaultName'),
        description: '',
        enableSpecialAppointments: true,
        slots: [
          {
            section: 'chronology',
            sortOrder: 1,
            startTime: '09:30',
            endTime: '11:30',
            title: 'Vormittags-Angebot',
            slotType: 'activity',
            fillMode: 'prompt_daily',
            allowAlternative: false,
            pickerCategory: getDefaultSlotPickerCategory('activity'),
            alternativePickerCategory: null,
          },
          {
            section: 'chronology',
            sortOrder: 2,
            startTime: '12:00',
            endTime: '13:00',
            title: 'Mittagessen',
            slotType: 'meal',
            fillMode: 'prompt_daily',
            fixedSymbolId: symbolsById.has('sym-lunch') ? 'sym-lunch' : null,
            pickerCategory: getDefaultSlotPickerCategory('meal'),
            alternativePickerCategory: null,
          },
        ],
      });
      setActiveTab('chronology');
      await load(res.template.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(false);
    }
  };

  const handleDuplicate = async (templateId: string) => {
    setBusyAction(true);
    setErrorMsg(null);
    try {
      const res = await duplicateTemplate(templateId, {});
      setActiveTab('chronology');
      await load(res.template.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveDraft = async (returnToOverviewAfter = false): Promise<boolean> => {
    if (!draft) return false;
    setSaving(true);
    setErrorMsg(null);
    try {
      const orderedSlots = sortSlotsChronologically(draft.slots);
      const sectionCounters: Record<SlotSection, number> = {
        chronology: 0,
        plan_info: 0,
      };
      const normalizedSlots = orderedSlots.map((slot) => {
        sectionCounters[slot.section] += 1;
        return {
          ...(slot.id.startsWith('tmp-') ? {} : { id: slot.id }),
          section: slot.section,
          sortOrder: sectionCounters[slot.section],
          startTime: slot.section === 'plan_info' ? null : slot.startTime || null,
          endTime: slot.section === 'plan_info' ? null : slot.endTime || null,
          title: slot.title.trim() || 'Ohne Titel',
          titleTranslations: slot.titleTranslations ?? {},
          slotType: slot.slotType,
          fillMode: slot.fillMode,
          allowAlternative: slot.slotType === 'activity' ? Boolean(slot.allowAlternative) : false,
          fixedSymbolId: slot.slotType === 'duty' ? null : slot.fixedSymbolId || null,
          dutyId: slot.slotType === 'duty' ? slot.dutyId || duties[0]?.id || null : null,
          pickerCategory: slot.pickerCategory ?? null,
          alternativePickerCategory:
            slot.slotType === 'activity' && slot.allowAlternative
              ? (slot.alternativePickerCategory ?? null)
              : null,
          wizardHint: slot.wizardHint?.trim() || null,
        };
      });

      const normalizedViews = draft.views.map((v) => ({
        ...(v.id.startsWith('tmp-') ? {} : { id: v.id }),
        name: v.name.trim() || 'Ansicht',
        viewType: v.viewType,
        isDefault: v.isDefault,
        config: v.config,
      }));

      await updateTemplate(draft.id, {
        name: draft.name.trim() || 'Tagesablauf',
        description: draft.description.trim(),
        enableSpecialAppointments: draft.enableSpecialAppointments,
        specialAppointmentsPickerCategory: draft.specialAppointmentsPickerCategory ?? null,
        slots: normalizedSlots,
        views: normalizedViews,
      });

      await load(returnToOverviewAfter ? null : draft.id);
      showToast(t('templates.savedToast'));
      return true;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleDiscard = () => {
    if (!boot || !editingTemplateId) return;
    const tpl = boot.templates.find((item) => item.id === editingTemplateId);
    if (tpl) {
      const nextDraft = cloneTemplateToDraft(tpl, boot.views);
      setDraft(nextDraft);
      setBaselineJson(JSON.stringify(nextDraft));
      setErrorMsg(null);
      setEditingSlotId(null);
      setEditingViewId(null);
    }
  };

  const handleConfirmPendingDelete = async (forceTemplate = false) => {
    if (!pendingDelete) return;
    if (pendingDelete.kind === 'slot') {
      const targetId = pendingDelete.slot.id;
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              slots: prev.slots.filter((s) => s.id !== targetId),
              views: prev.views.map((v) => ({
                ...v,
                config: {
                  ...v.config,
                  includedSlotIds: (v.config.includedSlotIds ?? []).filter((id) => id !== targetId),
                  focusSlotId: v.config.focusSlotId === targetId ? null : v.config.focusSlotId,
                },
              })),
            }
          : prev
      );
      if (editingSlotId === targetId) setEditingSlotId(null);
      setPendingDelete(null);
      return;
    }

    if (pendingDelete.kind === 'view') {
      const targetId = pendingDelete.view.id;
      setDraft((prev) =>
        prev ? { ...prev, views: prev.views.filter((v) => v.id !== targetId) } : prev
      );
      if (editingViewId === targetId) setEditingViewId(null);
      setPendingDelete(null);
      return;
    }

    // Template delete (with 409 TEMPLATE_IN_USE handling)
    const tplId = pendingDelete.template.id;
    setPendingDelete((prev) =>
      prev && prev.kind === 'template' ? { ...prev, busy: true, error: null } : prev
    );
    try {
      await deleteTemplate(tplId, forceTemplate);
      setPendingDelete(null);
      await load(null);
    } catch (err) {
      if (err instanceof TemplateInUseError) {
        setPendingDelete((prev) =>
          prev && prev.kind === 'template'
            ? { ...prev, busy: false, inUseDates: err.affectedDates }
            : prev
        );
      } else {
        setPendingDelete((prev) =>
          prev && prev.kind === 'template'
            ? { ...prev, busy: false, error: err instanceof Error ? err.message : String(err) }
            : prev
        );
      }
    }
  };

  const handleFileImportSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusyAction(true);
    setErrorMsg(null);
    try {
      const text = await file.text();
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(text);
      } catch (parseErr) {
        throw new Error(
          t('templates.jsonParseError', {
            message: parseErr instanceof Error ? parseErr.message : String(parseErr),
          })
        );
      }

      const preview = await previewTemplateImport({ fileContent: parsedJson });
      setResolutionModal({
        mode: 'import',
        fileContent: parsedJson,
        preview,
        targetId: preview.suggestedId,
        overwrite: false,
        dutyChoices: buildInitialDutyChoices(preview.missingDuties, duties),
        symbolChoices: {},
        error: null,
        submitting: false,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(false);
    }
  };

  const openResolveModalForTemplate = (tpl: Template) => {
    if (!boot) return;
    const issues = tpl.unresolvedIssues;
    const missingDuties = issues?.missingDuties ?? [];
    const missingSymbols = issues?.missingSymbols ?? [];
    const viewCount =
      draft && draft.id === tpl.id
        ? draft.views.length
        : boot.views.filter((v) => v.templateId === tpl.id).length;
    setResolutionModal({
      mode: 'resolve',
      templateId: tpl.id,
      templateName: tpl.name,
      slotCount: tpl.slots.length,
      viewCount,
      missingDuties,
      missingSymbols,
      dutyChoices: buildInitialDutyChoices(missingDuties, duties),
      symbolChoices: {},
      error: null,
      submitting: false,
    });
  };

  const handleResolutionSubmit = async () => {
    if (!resolutionModal) return;
    setResolutionModal((prev) => (prev ? { ...prev, submitting: true, error: null } : prev));
    try {
      if (resolutionModal.mode === 'import') {
        const dutyResolutions = toDutyResolutionsPayload(
          resolutionModal.preview.missingDuties,
          resolutionModal.dutyChoices
        );
        const symbolResolutions = toSymbolResolutionsPayload(
          resolutionModal.preview.missingSymbols,
          resolutionModal.symbolChoices
        );
        const res = await commitTemplateImport({
          fileContent: resolutionModal.fileContent,
          id: resolutionModal.targetId.trim() || undefined,
          overwrite: resolutionModal.overwrite,
          dutyResolutions,
          symbolResolutions,
        });
        setResolutionModal(null);
        setActiveTab('chronology');
        await load(res.template.id);
        showToast(t('templates.importSuccessToast'));
      } else {
        const dutyResolutions = toDutyResolutionsPayload(
          resolutionModal.missingDuties,
          resolutionModal.dutyChoices
        );
        const symbolResolutions = toSymbolResolutionsPayload(
          resolutionModal.missingSymbols,
          resolutionModal.symbolChoices
        );
        const res = await resolveTemplateIssues(resolutionModal.templateId, {
          dutyResolutions,
          symbolResolutions,
        });
        setResolutionModal(null);
        await load(editingTemplateId ? res.template.id : null);
        showToast(t('templates.resolveSuccessToast'));
      }
    } catch (err) {
      const msg =
        err instanceof TemplateExistsError
          ? t('templates.importExistsError')
          : err instanceof Error
            ? err.message
            : String(err);
      setResolutionModal((prev) => (prev ? { ...prev, submitting: false, error: msg } : prev));
    }
  };

  const openJsonModal = () => {
    if (!draft) return;
    const portable = serializeDraftToPortableFile(draft, symbolsById, dutiesById);
    setJsonEditorText(JSON.stringify(portable, null, 2));
    setJsonEditorError(null);
    setJsonCopied(false);
    setJsonModalOpen(true);
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(jsonEditorText);
      setJsonCopied(true);
      window.setTimeout(() => setJsonCopied(false), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleApplyJson = async () => {
    if (!draft) return;
    setJsonEditorError(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonEditorText);
    } catch (err) {
      setJsonEditorError(
        t('templates.jsonParseError', {
          message: err instanceof Error ? err.message : String(err),
        })
      );
      return;
    }

    const schemaCheck = PortableTemplateFileSchema.safeParse(parsed);
    if (!schemaCheck.success) {
      setJsonEditorError(
        `${t('templates.jsonSchemaError')} (${schemaCheck.error.issues[0]?.message ?? ''})`
      );
      return;
    }

    setJsonApplying(true);
    try {
      const preview = await previewTemplateImport({
        fileContent: parsed,
        suggestedId: draft.id,
      });

      if (!preview.valid) {
        setJsonEditorError(preview.errors.join(' '));
        return;
      }

      if (preview.missingDuties.length === 0 && preview.missingSymbols.length === 0) {
        const res = await commitTemplateImport({
          fileContent: parsed,
          id: draft.id,
          overwrite: true,
          dutyResolutions: [],
          symbolResolutions: [],
        });
        setJsonModalOpen(false);
        await load(res.template.id);
        showToast(t('templates.savedToast'));
      } else {
        setJsonModalOpen(false);
        setResolutionModal({
          mode: 'import',
          fileContent: parsed,
          preview,
          targetId: draft.id,
          overwrite: true,
          dutyChoices: buildInitialDutyChoices(preview.missingDuties, duties),
          symbolChoices: {},
          error: null,
          submitting: false,
        });
      }
    } catch (err) {
      setJsonEditorError(err instanceof Error ? err.message : String(err));
    } finally {
      setJsonApplying(false);
    }
  };

  const updateSlot = (slotId: string, updater: (prev: TemplateSlot) => TemplateSlot) => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            slots: prev.slots.map((s) => (s.id === slotId ? updater(s) : s)),
          }
        : prev
    );
  };

  const createSlotOfType = (section: SlotSection, slotType: SlotType) => {
    if (!draft) return;
    const times = suggestNextTime(draft.slots, section);
    const defaultDuty = duties[0];
    const defaultTitle =
      slotType === 'duty' && defaultDuty
        ? defaultDuty.name
        : t(`templates.addTiles.${slotType}.defaultTitle`);

    const defaultMealSym =
      slotType === 'meal'
        ? (boot?.symbols.find((s) => s.category === 'meals')?.id ?? null)
        : null;

    const newSlot: TemplateSlot = {
      id: makeTempId('tmp-slot'),
      templateId: draft.id,
      section,
      sortOrder: draft.slots.filter((s) => s.section === section).length + 1,
      startTime: times.startTime,
      endTime: times.endTime,
      title: defaultTitle,
      titleTranslations:
        slotType === 'duty' && defaultDuty ? { ...(defaultDuty.nameTranslations ?? {}) } : {},
      slotType,
      fillMode: 'prompt_daily',
      allowAlternative: false,
      fixedSymbolId: defaultMealSym,
      dutyId: slotType === 'duty' ? (defaultDuty?.id ?? null) : null,
      pickerCategory: getDefaultSlotPickerCategory(slotType),
      alternativePickerCategory: null,
      wizardHint: null,
    };

    setDraft({ ...draft, slots: [...draft.slots, newSlot] });
    setAddModalSection(null);
    setSlotAdvancedOpen(false);
    setEditingSlotId(newSlot.id);
  };

  const moveSlotInSection = (section: SlotSection, slotId: string, dir: -1 | 1) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const inSec = prev.slots.filter((s) => s.section === section);
      const others = prev.slots.filter((s) => s.section !== section);
      const idx = inSec.findIndex((s) => s.id === slotId);
      const targetIdx = idx + dir;
      if (idx < 0 || targetIdx < 0 || targetIdx >= inSec.length) return prev;
      const reordered = [...inSec];
      [reordered[idx], reordered[targetIdx]] = [reordered[targetIdx], reordered[idx]];
      return { ...prev, slots: [...others, ...reordered] };
    });
  };

  useLayoutEffect(() => {
    const deltaPx = pendingTopScrollDeltaRef.current;
    if (deltaPx !== 0) {
      pendingTopScrollDeltaRef.current = 0;
      scrollContainerRef.current?.scrollBy(0, deltaPx);
    }
  }, [dragRange]);

  const beginTimelineGesture = (
    slotId: string,
    mode: TimelineDragState['mode'],
    clientY: number,
    origStartMin: number,
    origEndMin: number,
    baseRange: TimelineRange
  ) => {
    pendingTopScrollDeltaRef.current = 0;
    dragRangeRef.current = baseRange;
    setInitialDragRange(baseRange);
    setDragRange(baseRange);
    setTimelineDrag({
      slotId,
      mode,
      startY: clientY,
      origStartMin,
      origEndMin,
      currentStartMin: origStartMin,
      currentEndMin: origEndMin,
    });
  };

  const updateTimelineGesture = (nextStartMin: number, nextEndMin: number) => {
    setTimelineDrag((prev) =>
      prev ? { ...prev, currentStartMin: nextStartMin, currentEndMin: nextEndMin } : prev
    );
    const currentBase = dragRangeRef.current;
    if (currentBase) {
      const expanded = expandTimelineRangeForDrag(
        currentBase,
        nextStartMin,
        nextEndMin,
        TIMELINE_BUFFER_MIN,
        safeStepMin
      );
      if (expanded !== currentBase) {
        if (expanded.startMinutes < currentBase.startMinutes) {
          const deltaPx =
            ((currentBase.startMinutes - expanded.startMinutes) / 60) * pixelsPerHour;
          pendingTopScrollDeltaRef.current += deltaPx;
        }
        dragRangeRef.current = expanded;
        setDragRange(expanded);
      }
    }
  };

  const finishTimelineGesture = (commit: boolean) => {
    if (commit && timelineDrag) {
      const formattedStart = formatMinutesToTime(timelineDrag.currentStartMin);
      const formattedEnd = formatMinutesToTime(timelineDrag.currentEndMin);
      const targetId = timelineDrag.slotId;
      setDraft((prev) => {
        if (!prev) return prev;
        const updated = prev.slots.map((s) =>
          s.id === targetId ? { ...s, startTime: formattedStart, endTime: formattedEnd } : s
        );
        return { ...prev, slots: sortSlotsChronologically(updated) };
      });
    }
    pendingTopScrollDeltaRef.current = 0;
    dragRangeRef.current = null;
    setTimelineDrag(null);
    setDragRange(null);
    setInitialDragRange(null);
  };

  const updateView = (viewId: string, updater: (prev: TemplateView) => TemplateView) => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            views: prev.views.map((v) => (v.id === viewId ? updater(v) : v)),
          }
        : prev
    );
  };

  const addNewView = () => {
    if (!draft) return;
    const newView: TemplateView = {
      id: makeTempId('tmp-view'),
      templateId: draft.id,
      name: t('templates.newViewDefaultName'),
      viewType: 'custom_sections',
      isDefault: draft.views.length === 0,
      config: getDefaultViewConfig('custom_sections'),
    };
    setDraft({ ...draft, views: [...draft.views, newView] });
    setEditingViewId(newView.id);
  };

  if (!boot) {
    return (
      <div className="flex h-dvh items-center justify-center text-slate-600">
        {t('common.loading')}
      </div>
    );
  }

  const canDeleteTemplate = boot.templates.length > 1;
  const chronologySlots = draft ? draft.slots.filter((s) => s.section === 'chronology') : [];
  const planInfoSlots = draft ? draft.slots.filter((s) => s.section === 'plan_info') : [];
  const isUsedToday = draft ? boot.todayPlan?.templateId === draft.id : false;
  const editingSlot =
    draft && editingSlotId ? (draft.slots.find((s) => s.id === editingSlotId) ?? null) : null;
  const editingView =
    draft && editingViewId ? (draft.views.find((v) => v.id === editingViewId) ?? null) : null;

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-slate-50">
      <AdminHeader
        backTo="/admin/system"
        backLabel={t('dashboard.backToAdminArea')}
        title={t('templates.pageTitle')}
        subtitle={t('templates.pageSubtitle')}
      />

      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => void handleFileImportSelected(e)}
      />

      <div
        ref={scrollContainerRef}
        className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain"
      >
        <main className="mx-auto max-w-5xl space-y-6 px-4 pt-6 pb-24 sm:px-6">
        {/* Global Status / Toast / Error Bar when in Overview (or sticky in Edit mode below) */}
        {!draft && (toastMsg || errorMsg) && (
          <div
            className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 px-5 py-3 shadow-xs ${
              errorMsg ? 'border-rose-300 bg-rose-50' : 'border-emerald-300 bg-emerald-50'
            }`}
          >
            {errorMsg ? (
              <p className="text-sm font-bold text-rose-800">{errorMsg}</p>
            ) : (
              <p className="inline-flex items-center gap-1.5 text-sm font-extrabold text-emerald-900">
                <Check className="h-4 w-4" />
                <span>{toastMsg}</span>
              </p>
            )}
          </div>
        )}

        {/* SCREEN 1: Template Selection Overview */}
        {!editingTemplateId || !draft ? (
          <section className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border-2 border-slate-200 bg-white p-5 shadow-xs sm:p-6">
              <div>
                <h2 className="text-xl font-black text-slate-900">{t('templates.pageTitle')}</h2>
                <p className="text-sm font-medium text-slate-500">
                  {t('templates.selectionSubtitle')}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-2xl border-2 border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50"
                >
                  <Upload className="h-4 w-4" />
                  <span>{t('templates.importFileBtn')}</span>
                </button>

                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleCreateTemplate()}
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-2xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  <span>{t('templates.newTemplateBtn')}</span>
                </button>
              </div>
            </div>

            <div className="space-y-3.5">
              {boot.templates.map((tpl) => {
                const activeToday = boot.todayPlan?.templateId === tpl.id;
                const issueCount =
                  (tpl.unresolvedIssues?.missingDuties.length ?? 0) +
                  (tpl.unresolvedIssues?.missingSymbols.length ?? 0);
                const viewCount = boot.views.filter((v) => v.templateId === tpl.id).length;

                return (
                  <div key={tpl.id} className="flex items-stretch gap-2.5 sm:gap-3">
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => openTemplateForEditing(tpl)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openTemplateForEditing(tpl);
                        }
                      }}
                      className="flex min-w-0 flex-1 cursor-pointer flex-col justify-between gap-3 rounded-3xl border-2 border-slate-200 bg-white p-5 shadow-xs transition hover:border-violet-400 hover:shadow-md sm:p-6"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xl font-black text-slate-900">{tpl.name}</span>
                            {activeToday && (
                              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-extrabold text-emerald-800">
                                {t('templates.activeTodayBadge')}
                              </span>
                            )}
                            {issueCount > 0 && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openResolveModalForTemplate(tpl);
                                }}
                                className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-extrabold text-amber-900 hover:bg-amber-200"
                              >
                                <AlertTriangle className="h-3.5 w-3.5" />
                                <span>{t('templates.resolveNowBtn')}</span>
                              </button>
                            )}
                          </div>
                          {tpl.description && (
                            <p className="text-sm font-medium text-slate-500">{tpl.description}</p>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDuplicate(tpl.id);
                          }}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
                        >
                          <Copy className="h-4 w-4" />
                          <span>{t('templates.duplicateBtn')}</span>
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700">
                          {t('templates.slotCount', { count: tpl.slots.length })}
                        </span>
                        <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700">
                          {t('templates.viewCount', { count: viewCount })}
                        </span>
                      </div>
                    </div>

                    {/* External Full-Height Blue Edit Button */}
                    <button
                      type="button"
                      onClick={() => openTemplateForEditing(tpl)}
                      aria-label={t('templates.editItemAria', { title: tpl.name })}
                      title={t('templates.editTemplateBtn')}
                      className="flex w-14 shrink-0 items-center justify-center rounded-2xl border-2 border-blue-200 bg-blue-50/70 text-blue-600 shadow-xs transition hover:border-blue-400 hover:bg-blue-100 hover:text-blue-700 sm:w-16"
                    >
                      <Pencil className="h-5 w-5 sm:h-6 sm:w-6" />
                    </button>

                    {/* External Full-Height Rose Delete Button */}
                    {canDeleteTemplate && (
                      <button
                        type="button"
                        onClick={() =>
                          setPendingDelete({
                            kind: 'template',
                            template: tpl,
                            inUseDates: null,
                            busy: false,
                            error: null,
                          })
                        }
                        aria-label={t('common.delete')}
                        title={t('common.delete')}
                        className="flex w-14 shrink-0 items-center justify-center rounded-2xl border-2 border-rose-200 bg-rose-50/70 text-rose-600 shadow-xs transition hover:border-rose-400 hover:bg-rose-100 hover:text-rose-700 sm:w-16"
                      >
                        <Trash2 className="h-5 w-5 sm:h-6 sm:w-6" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ) : (
          /* SCREEN 2: Focused Edit Mode for Single Selected Template */
          <>
            <section className="space-y-4 rounded-3xl border-2 border-slate-200 bg-white p-4 shadow-xs sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={handleBackToSelection}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl border-2 border-slate-200 bg-slate-50 px-4 py-2 text-sm font-extrabold text-slate-800 transition hover:border-slate-300 hover:bg-slate-100"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>{t('templates.backToSelectionBtn')}</span>
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={getTemplateExportUrl(draft.id)}
                    download={`${draft.id}.json`}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border-2 border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
                  >
                    <Download className="h-4 w-4" />
                    <span>{t('templates.exportFileBtn')}</span>
                  </a>

                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleDuplicate(draft.id)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border-2 border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <Copy className="h-4 w-4" />
                    <span>{t('templates.duplicateBtn')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={openJsonModal}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-100"
                  >
                    <Code2 className="h-4 w-4" />
                    <span>{t('templates.jsonCodeBtn')}</span>
                  </button>

                  {!canDeleteTemplate ? (
                    <span className="px-2 text-xs font-semibold text-slate-400">
                      {t('templates.lastTemplateHint')}
                    </span>
                  ) : (
                    editingTemplate && (
                      <button
                        type="button"
                        onClick={() =>
                          setPendingDelete({
                            kind: 'template',
                            template: editingTemplate,
                            inUseDates: null,
                            busy: false,
                            error: null,
                          })
                        }
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border-2 border-rose-200 bg-rose-50/70 px-3.5 py-2 text-xs font-bold text-rose-700 transition hover:border-rose-400 hover:bg-rose-100"
                      >
                        <Trash2 className="h-4 w-4" />
                        <span>{t('templates.deleteBtn')}</span>
                      </button>
                    )
                  )}
                </div>
              </div>

              {/* Template Name & Description */}
              <div className="grid gap-3 border-t border-slate-100 pt-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
                <div>
                  <label className="mb-1 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                    {t('templates.metaNameLabel')}
                  </label>
                  <input
                    type="text"
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-lg font-black text-slate-900 focus:border-violet-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                    {t('templates.metaDescLabel')}
                  </label>
                  <input
                    type="text"
                    value={draft.description}
                    placeholder={t('templates.metaDescPlaceholder')}
                    onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-semibold text-slate-800 focus:border-violet-500 focus:outline-none"
                  />
                </div>
              </div>
            </section>

            {/* Unresolved Issues Amber Banner */}
            {hasUnresolvedIssues && editingTemplate && (
              <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border-2 border-amber-400 bg-amber-50 px-5 py-4 shadow-xs">
                <div className="flex items-start gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-200 text-amber-900">
                    <AlertTriangle className="h-6 w-6" />
                  </div>
                  <div>
                    <h2 className="text-base font-black text-amber-950">
                      {t('templates.unresolvedBannerTitle')}
                    </h2>
                    <p className="text-sm font-semibold text-amber-900">
                      {t('templates.unresolvedBannerDesc', {
                        duties: unresolvedMissingDuties.length,
                        symbols: unresolvedMissingSymbols.length,
                      })}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => openResolveModalForTemplate(editingTemplate)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-amber-600 px-5 py-2.5 text-sm font-extrabold text-white shadow-xs transition hover:bg-amber-700"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>{t('templates.resolveNowBtn')}</span>
                </button>
              </section>
            )}

            {/* Sticky Dirty Save / Status Bar */}
            {(isDirty || toastMsg || errorMsg) && (
              <div
                className={`sticky top-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 px-5 py-3 shadow-md ${
                  errorMsg
                    ? 'border-rose-300 bg-rose-50'
                    : toastMsg && !isDirty
                      ? 'border-emerald-300 bg-emerald-50'
                      : 'border-amber-400 bg-amber-50'
                }`}
              >
                <div className="space-y-0.5">
                  {errorMsg ? (
                    <p className="text-sm font-bold text-rose-800">{errorMsg}</p>
                  ) : toastMsg && !isDirty ? (
                    <p className="inline-flex items-center gap-1.5 text-sm font-extrabold text-emerald-900">
                      <Check className="h-4 w-4" />
                      <span>{toastMsg}</span>
                    </p>
                  ) : (
                    <>
                      <div className="text-sm font-black text-amber-950">
                        {t('templates.unsavedChanges')}
                      </div>
                      {isUsedToday && (
                        <div className="inline-flex items-center gap-1 text-xs font-bold text-amber-900">
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>{t('templates.liveRolloutHint')}</span>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {isDirty && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleDiscard}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100"
                    >
                      <RotateCcw className="h-4 w-4" />
                      <span>{t('templates.discardBtn')}</span>
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSaveDraft(false)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-violet-600 px-5 py-2 text-sm font-extrabold text-white shadow-xs hover:bg-violet-700 disabled:opacity-60"
                    >
                      <Save className="h-4 w-4" />
                      <span>
                        {saving ? t('templates.savingBtn') : t('templates.saveChangesBtn')}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* 3 Large, Tablet-Friendly Category Tabs */}
            <nav aria-label={t('templates.pageTitle')} className="grid gap-2.5 sm:grid-cols-3">
              {(
                [
                  {
                    key: 'chronology' as SetupTab,
                    label: t('templates.tabTimeline'),
                    count: chronologySlots.length,
                    Icon: CalendarClock,
                  },
                  {
                    key: 'plan_info' as SetupTab,
                    label: t('templates.tabPlanInfo'),
                    count: planInfoSlots.length,
                    Icon: ClipboardCheck,
                  },
                  {
                    key: 'views' as SetupTab,
                    label: t('templates.tabViews'),
                    count: draft.views.length,
                    Icon: Tv,
                  },
                ] as const
              ).map((tab) => {
                const active = activeTab === tab.key;
                const TabIcon = tab.Icon;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setActiveTab(tab.key)}
                    className={`flex min-h-[48px] items-center justify-between gap-3 rounded-2xl border-2 px-5 py-3 text-left transition ${
                      active
                        ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 text-base font-black">
                      <TabIcon className="h-5 w-5 shrink-0" />
                      <span>{tab.label}</span>
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold tabular-nums ${
                        active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </nav>

            {/* Tab 1: Tagesverlauf (Besondere Termine Switch + Dynamic ±1.5h 15-Min Scale Timeline) */}
            {activeTab === 'chronology' &&
              (() => {
                const timedChronologySlots = chronologySlots.filter(
                  (s) => parseTimeToMinutes(s.startTime) !== null
                );
                const untimedChronologySlots = chronologySlots.filter(
                  (s) => parseTimeToMinutes(s.startTime) === null
                );

                const effectiveTimedSlots = timelineDrag
                  ? timedChronologySlots.map((s) =>
                      s.id === timelineDrag.slotId
                        ? {
                            ...s,
                            startTime: formatMinutesToTime(timelineDrag.currentStartMin),
                            endTime: formatMinutesToTime(timelineDrag.currentEndMin),
                          }
                        : s
                    )
                  : timedChronologySlots;

                const idleRange = computeTimelineRange(
                  timedChronologySlots,
                  TIMELINE_BUFFER_MIN,
                  EMPTY_TIMELINE_CENTER_MIN,
                  safeStepMin
                );
                const activeTimelineRange = dragRange ?? idleRange;
                const overlapEntries = computeOverlapColumns(effectiveTimedSlots);
                const sub15Slots = effectiveTimedSlots.filter((s) => {
                  const st = parseTimeToMinutes(s.startTime);
                  const en = parseTimeToMinutes(s.endTime);
                  return st !== null && en !== null && en > st && en - st < 15;
                });
                const canvasHeightPx = Math.max(
                  pixelsPerHour,
                  ((activeTimelineRange.endMinutes - activeTimelineRange.startMinutes) / 60) *
                    pixelsPerHour
                );
                const activeHighlightSlotId = timelineDrag?.slotId ?? hoveredSlotId;

                const topExpandedPx =
                  dragRange && initialDragRange && dragRange.startMinutes < initialDragRange.startMinutes
                    ? ((initialDragRange.startMinutes - dragRange.startMinutes) / 60) *
                      pixelsPerHour
                    : 0;
                const bottomExpandedTopPx =
                  dragRange && initialDragRange && dragRange.endMinutes > initialDragRange.endMinutes
                    ? ((initialDragRange.endMinutes - dragRange.startMinutes) / 60) *
                      pixelsPerHour
                    : 0;
                const bottomExpandedPx =
                  dragRange && initialDragRange && dragRange.endMinutes > initialDragRange.endMinutes
                    ? ((dragRange.endMinutes - initialDragRange.endMinutes) / 60) *
                      pixelsPerHour
                    : 0;

                const layoutTransitionClass = timelineDrag
                  ? ''
                  : 'transition-[top,height] duration-300 ease-out';

                return (
                  <section className="space-y-5">
                    {/* Prominent Besondere Termine Toggle Switch Card */}
                    <div className="rounded-3xl border-2 border-slate-200 bg-white p-5 shadow-xs sm:p-6">
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex items-start gap-3.5">
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-violet-200 bg-violet-50 text-violet-700">
                            <CalendarClock className="h-6 w-6" />
                          </div>
                          <div className="space-y-1">
                            <div className="text-base font-black text-slate-900 sm:text-lg">
                              {t('templates.metaSpecialAppts')}
                            </div>
                            <p className="text-sm font-medium text-slate-500">
                              {t('templates.metaSpecialApptsDesc')}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          role="switch"
                          aria-checked={draft.enableSpecialAppointments}
                          onClick={() =>
                            setDraft({
                              ...draft,
                              enableSpecialAppointments: !draft.enableSpecialAppointments,
                            })
                          }
                          className={`relative inline-flex min-h-[44px] w-16 shrink-0 cursor-pointer items-center rounded-full border-2 p-1 transition ${
                            draft.enableSpecialAppointments
                              ? 'border-violet-600 bg-violet-600'
                              : 'border-slate-300 bg-slate-200'
                          }`}
                        >
                          <span
                            className={`inline-block h-7 w-7 rounded-full bg-white shadow-sm transition ${
                              draft.enableSpecialAppointments ? 'translate-x-7' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>

                      {draft.enableSpecialAppointments && (
                        <div className="mt-4 border-t border-slate-100 pt-4">
                          <label className="mb-1.5 block text-xs font-extrabold tracking-wide text-slate-600 uppercase">
                            {t('templates.specialApptsPickerCategoryLabel')}
                          </label>
                          <select
                            value={draft.specialAppointmentsPickerCategory ?? ''}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                specialAppointmentsPickerCategory: e.target.value || null,
                              })
                            }
                            className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-bold text-slate-900 focus:border-violet-500 focus:outline-none sm:max-w-md"
                          >
                            <option value="">{t('symbolPicker.allOverviewOption')}</option>
                            {availablePickerCategories.map((cat) => (
                              <option key={cat} value={cat}>
                                {t('symbolPicker.directCategoryPrefix')}{' '}
                                {t(`symbolPicker.categories.${cat}`, cat)}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>

                    {/* Realistic-Scale 15-Minute Timeline Card */}
                    <div className="space-y-5 rounded-3xl border-2 border-slate-200 bg-white p-5 shadow-xs sm:p-7">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <h2 className="text-xl font-black text-slate-900">
                            {t('templates.boardChronologyTitle')}
                          </h2>
                          <p className="text-sm font-medium text-slate-500">
                            {t('templates.boardChronologySubtitle')}
                          </p>
                          {timedChronologySlots.length > 0 && (
                            <p className="text-xs font-semibold text-slate-400">
                              {t('templates.timelineHint')}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {highDetailScale && (
                            <button
                              type="button"
                              onClick={() => setHighDetailScale(false)}
                              className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl border-2 border-violet-200 bg-violet-50 px-3.5 py-1.5 text-xs font-extrabold text-violet-900 transition hover:border-violet-300 hover:bg-violet-100"
                            >
                              <span>{t('templates.sub15ResetScaleBtn')}</span>
                            </button>
                          )}

                          <label className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700">
                            <span>{t('templates.timelineStepLabel')}</span>
                            <select
                              value={safeStepMin}
                              onChange={(e) => setTimelineStepMin(Number(e.target.value))}
                              className="min-h-[34px] cursor-pointer rounded-xl border border-slate-300 bg-white px-2.5 py-1 text-sm font-black text-slate-900 focus:border-violet-500 focus:outline-none"
                            >
                              {TIMELINE_STEP_OPTIONS.map((stepOpt) => (
                                <option key={stepOpt} value={stepOpt}>
                                  {t(`templates.timelineSteps.${stepOpt}`)}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>
                      </div>

                      {/* Floating Bottom Sub-15-Min Warning Popup */}
                      {sub15Slots.length > 0 && !highDetailScale && !sub15WarningDismissed && (
                        <div className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-4">
                          <div
                            role="status"
                            className="pointer-events-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-amber-400 bg-amber-50/95 px-4 py-3 shadow-2xl backdrop-blur-xs"
                          >
                            <div className="flex min-w-0 flex-1 items-start gap-3">
                              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                              <div className="min-w-0 space-y-0.5">
                                <div className="text-sm font-black text-amber-950">
                                  {t('templates.sub15WarningTitle')}
                                </div>
                                <p className="text-xs font-medium text-amber-900">
                                  {t('templates.sub15WarningDesc')}
                                </p>
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setHighDetailScale(true)}
                                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-600 px-4 py-2 text-xs font-black text-white shadow-xs transition hover:bg-amber-700 sm:text-sm"
                              >
                                <Maximize2 className="h-4 w-4" />
                                <span>{t('templates.sub15IncreaseScaleBtn')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setSub15WarningDismissed(true)}
                                aria-label={t('common.close')}
                                title={t('common.close')}
                                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-amber-300 bg-white/85 text-amber-900 transition hover:bg-amber-100"
                              >
                                <X className="h-5 w-5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="pt-2">
                        <div className="flex items-stretch gap-2 sm:gap-3">
                          {/* Left Step-Scaled Time Axis & Vertical Rail */}
                          <div
                            className={`relative w-20 shrink-0 select-none sm:w-24 ${layoutTransitionClass}`}
                            style={{ height: canvasHeightPx }}
                          >
                            {activeTimelineRange.ticks.map((tick, idx) => {
                              const topPx =
                                ((tick - activeTimelineRange.startMinutes) / 60) * pixelsPerHour;
                              const mod = tick % 60;
                              const isHour = mod === 0;
                              const isHalf = mod === 30;
                              const isQuarter = mod === 15 || mod === 45;
                              const isFirst = idx === 0;
                              const isLast = idx === activeTimelineRange.ticks.length - 1;
                              const showLabel =
                                highDetailScale ||
                                safeStepMin >= 15 ||
                                isFirst ||
                                isLast ||
                                tick % 15 === 0;

                              return (
                                <div key={`tick-${tick}`}>
                                  {showLabel && (
                                    <div
                                      style={{ top: topPx }}
                                      className={`absolute right-6 -translate-y-1/2 text-right tabular-nums ${layoutTransitionClass} ${
                                        isHour
                                          ? 'text-xs font-extrabold text-slate-700 sm:text-sm'
                                          : isHalf
                                            ? 'text-[11px] font-bold text-slate-500 sm:text-xs'
                                            : 'text-[10px] font-semibold text-slate-400'
                                      }`}
                                    >
                                      {formatAxisTick(tick)}
                                    </div>
                                  )}

                                  {/* Rail Tick Mark */}
                                  <div
                                    style={{ top: topPx }}
                                    className={`pointer-events-none absolute right-2 -translate-y-1/2 ${layoutTransitionClass} ${
                                      isHour
                                        ? 'h-0.5 w-3.5 bg-slate-500'
                                        : isHalf
                                          ? 'h-0.5 w-2.5 bg-slate-400'
                                          : isQuarter
                                            ? 'h-px w-2 bg-slate-300'
                                            : 'h-px w-1.5 bg-slate-200'
                                    }`}
                                  />
                                </div>
                              );
                            })}

                            {/* Continuous Vertical Rail */}
                            <div className="absolute top-0 right-1.5 bottom-0 w-1 rounded-full bg-slate-300" />

                            {/* Slot Span Markers & Active Hover/Drag Bracket on Rail */}
                            {overlapEntries.map((entry) => {
                              const meta = getSlotVisualMeta(entry.item.slotType);
                              const topPx =
                                ((entry.startMin - activeTimelineRange.startMinutes) / 60) *
                                pixelsPerHour;
                              const spanPx = Math.max(
                                10,
                                ((entry.endMin - entry.startMin) / 60) * pixelsPerHour
                              );
                              const isActive = entry.item.id === activeHighlightSlotId;

                              if (isActive) {
                                return (
                                  <div
                                    key={`rail-${entry.item.id}`}
                                    style={{ top: topPx, height: spanPx }}
                                    className={`pointer-events-none absolute right-0.5 z-20 flex w-3 flex-col items-center justify-between rounded-full bg-violet-600 py-0.5 shadow-sm ${layoutTransitionClass}`}
                                  >
                                    <span className="-mx-1 h-1.5 w-3 rounded-full bg-violet-900" />
                                    <span className="-mx-1 h-1.5 w-3 rounded-full bg-violet-900" />
                                  </div>
                                );
                              }

                              return (
                                <div
                                  key={`rail-${entry.item.id}`}
                                  style={{ top: topPx, height: spanPx }}
                                  className={`pointer-events-none absolute right-1 z-10 w-2 rounded-full opacity-55 ${meta.dotColor} ${layoutTransitionClass}`}
                                />
                              );
                            })}
                          </div>

                          {/* Right Timeline Canvas */}
                          <div
                            className={`relative min-w-0 flex-1 overflow-hidden rounded-2xl border border-slate-100 bg-slate-50/30 ${layoutTransitionClass}`}
                            style={{ height: canvasHeightPx }}
                          >
                            {/* Visual Highlight for Expanded Top Buffer Zone */}
                            {topExpandedPx > 0 && (
                              <div
                                style={{ top: 0, height: topExpandedPx }}
                                className="pointer-events-none absolute inset-x-0 z-0 flex items-start justify-end border-b-2 border-dashed border-violet-300 bg-violet-50/75 p-2"
                              >
                                <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-extrabold text-violet-800">
                                  {t('templates.timelineRangeExpanded')}
                                </span>
                              </div>
                            )}

                            {/* Visual Highlight for Expanded Bottom Buffer Zone */}
                            {bottomExpandedPx > 0 && (
                              <div
                                style={{ top: bottomExpandedTopPx, height: bottomExpandedPx }}
                                className="pointer-events-none absolute inset-x-0 z-0 flex items-end justify-end border-t-2 border-dashed border-violet-300 bg-violet-50/75 p-2"
                              >
                                <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-extrabold text-violet-800">
                                  {t('templates.timelineRangeExpanded')}
                                </span>
                              </div>
                            )}

                            {/* 15-Min Grid Lines */}
                            {activeTimelineRange.ticks.map((tick) => {
                              const topPx =
                                ((tick - activeTimelineRange.startMinutes) / 60) * pixelsPerHour;
                              const mod = tick % 60;
                              const lineClass =
                                mod === 0
                                  ? 'border-t border-slate-200'
                                  : mod === 30
                                    ? 'border-t border-dashed border-slate-200/80'
                                    : mod === 15 || mod === 45
                                      ? 'border-t border-slate-100'
                                      : 'border-t border-slate-100/60';
                              return (
                                <div
                                  key={`grid-${tick}`}
                                  style={{ top: topPx }}
                                  className={`pointer-events-none absolute inset-x-0 ${lineClass} ${layoutTransitionClass}`}
                                />
                              );
                            })}

                            {/* Empty Timeline Centered Hint Button at 12:00 */}
                            {timedChronologySlots.length === 0 && (
                              <div
                                style={{
                                  top:
                                    ((EMPTY_TIMELINE_CENTER_MIN -
                                      activeTimelineRange.startMinutes) /
                                      60) *
                                    pixelsPerHour,
                                }}
                                className="absolute inset-x-4 z-10 flex -translate-y-1/2 justify-center"
                              >
                                <button
                                  type="button"
                                  onClick={() => setAddModalSection('chronology')}
                                  className="inline-flex min-h-[56px] items-center gap-2.5 rounded-2xl border-2 border-dashed border-violet-400 bg-white/95 px-6 py-3.5 text-base font-black text-violet-900 shadow-sm transition hover:border-violet-600 hover:bg-violet-50 hover:shadow-md"
                                >
                                  <Plus className="h-5 w-5" />
                                  <span>{t('templates.emptyTimelineAddBtn')}</span>
                                </button>
                              </div>
                            )}

                            {/* Positioned Slot Columns */}
                            {overlapEntries.map((entry) => {
                              const slot = entry.item;
                              const meta = getSlotVisualMeta(slot.slotType);
                              const TypeIcon = meta.Icon;
                              const duty = slot.dutyId ? dutiesById.get(slot.dutyId) : undefined;
                              const resolvedSymId =
                                slot.slotType === 'duty'
                                  ? (duty?.symbolId ?? slot.fixedSymbolId)
                                  : slot.fixedSymbolId;
                              const sym = resolvedSymId
                                ? symbolsById.get(resolvedSymId)
                                : undefined;
                              const hasMissingDuty = missingDutySlotIds.has(slot.id);
                              const hasMissingSymbol = missingSymbolSlotIds.has(slot.id);
                              const typeLabelKey =
                                slot.slotType === 'activity' && slot.allowAlternative
                                  ? 'templates.slotTypes.activityAlt'
                                  : `templates.slotTypes.${slot.slotType}`;

                              const isDraggingThis = timelineDrag?.slotId === slot.id;
                              const isHovered = hoveredSlotId === slot.id;
                              const topPx =
                                ((entry.startMin - activeTimelineRange.startMinutes) / 60) *
                                pixelsPerHour;
                              const heightPx = Math.max(
                                MIN_CARD_HEIGHT_PX,
                                ((entry.endMin - entry.startMin) / 60) * pixelsPerHour
                              );
                              const compact = heightPx < 96;
                              const veryShort = heightPx <= 64;
                              const liveTimeLabel = `${formatMinutesToTime(entry.startMin)} – ${formatMinutesToTime(entry.endMin)}`;
                              const sideBtnWidth =
                                entry.columnCount > 1 ? 'w-10 sm:w-12' : 'w-12 sm:w-14';

                              return (
                                <div
                                  key={slot.id}
                                  onMouseEnter={() => setHoveredSlotId(slot.id)}
                                  onMouseLeave={() =>
                                    setHoveredSlotId((prev) => (prev === slot.id ? null : prev))
                                  }
                                  style={{
                                    top: topPx,
                                    height: heightPx,
                                    left: `calc(${(entry.columnIndex / entry.columnCount) * 100}% + 4px)`,
                                    width: `calc(${100 / entry.columnCount}% - 8px)`,
                                  }}
                                  className={`absolute flex items-stretch gap-1.5 ${
                                    timelineDrag
                                      ? 'transition-[left,width] duration-150'
                                      : 'transition-[top,height,left,width] duration-300 ease-out'
                                  } ${isDraggingThis ? 'z-30' : isHovered ? 'z-20' : 'z-10'}`}
                                >
                                  {/* Main Slot Card with Left Drag Grip + Top/Bottom Pull Resizers */}
                                  <div
                                    className={`relative flex min-w-0 flex-1 items-stretch overflow-hidden rounded-2xl border-2 border-l-4 ${meta.accentBorder} bg-white transition ${
                                      isDraggingThis
                                        ? 'border-violet-500 shadow-xl ring-2 ring-violet-400'
                                        : 'border-slate-200 shadow-xs hover:border-violet-400 hover:shadow-md'
                                    }`}
                                  >
                                    {/* Top-Edge Pull Resizer */}
                                    <div
                                      role="slider"
                                      aria-label={t('templates.dragToResizeTop')}
                                      aria-valuetext={liveTimeLabel}
                                      title={t('templates.dragToResizeTop')}
                                      style={{ touchAction: 'none' }}
                                      onClick={(e) => e.stopPropagation()}
                                      onPointerDown={(e) => {
                                        e.stopPropagation();
                                        e.preventDefault();
                                        e.currentTarget.setPointerCapture(e.pointerId);
                                        const origStart = entry.startMin;
                                        const origEnd = Math.min(
                                          1439,
                                          Math.max(origStart + 1, entry.endMin)
                                        );
                                        beginTimelineGesture(
                                          slot.id,
                                          'resize-top',
                                          e.clientY,
                                          origStart,
                                          origEnd,
                                          activeTimelineRange
                                        );
                                      }}
                                      onPointerMove={(e) => {
                                        if (
                                          !timelineDrag ||
                                          timelineDrag.slotId !== slot.id ||
                                          timelineDrag.mode !== 'resize-top'
                                        ) {
                                          return;
                                        }
                                        const rawDeltaMin =
                                          ((e.clientY - timelineDrag.startY) / pixelsPerHour) * 60;
                                        const snappedStart = snapMinutes(
                                          timelineDrag.origStartMin + rawDeltaMin,
                                          safeStepMin
                                        );
                                        const nextStart = Math.max(
                                          0,
                                          Math.min(
                                            timelineDrag.origEndMin - safeStepMin,
                                            snappedStart
                                          )
                                        );
                                        updateTimelineGesture(nextStart, timelineDrag.origEndMin);
                                      }}
                                      onPointerUp={(e) => {
                                        e.stopPropagation();
                                        if (
                                          timelineDrag &&
                                          timelineDrag.slotId === slot.id &&
                                          timelineDrag.mode === 'resize-top'
                                        ) {
                                          finishTimelineGesture(true);
                                        }
                                      }}
                                      onPointerCancel={() => {
                                        if (timelineDrag?.slotId === slot.id) {
                                          finishTimelineGesture(false);
                                        }
                                      }}
                                      className={`absolute inset-x-0 top-0 z-10 flex cursor-ns-resize items-center justify-center bg-transparent transition select-none hover:bg-violet-100/70 ${
                                        veryShort ? 'h-2' : 'h-3.5'
                                      }`}
                                    >
                                      <span className="h-0.5 w-8 rounded-full bg-slate-300" />
                                    </div>

                                    {/* Left Drag Grip Strip (Move) */}
                                    <div
                                      role="slider"
                                      aria-label={t('templates.dragToMove')}
                                      aria-valuetext={liveTimeLabel}
                                      title={t('templates.dragToMove')}
                                      style={{ touchAction: 'none' }}
                                      onClick={(e) => e.stopPropagation()}
                                      onPointerDown={(e) => {
                                        e.stopPropagation();
                                        e.preventDefault();
                                        e.currentTarget.setPointerCapture(e.pointerId);
                                        const origStart = entry.startMin;
                                        const origEnd = Math.min(
                                          1439,
                                          Math.max(origStart + 1, entry.endMin)
                                        );
                                        beginTimelineGesture(
                                          slot.id,
                                          'move',
                                          e.clientY,
                                          origStart,
                                          origEnd,
                                          activeTimelineRange
                                        );
                                      }}
                                      onPointerMove={(e) => {
                                        if (
                                          !timelineDrag ||
                                          timelineDrag.slotId !== slot.id ||
                                          timelineDrag.mode !== 'move'
                                        ) {
                                          return;
                                        }
                                        const rawDeltaMin =
                                          ((e.clientY - timelineDrag.startY) / pixelsPerHour) * 60;
                                        const duration = Math.min(
                                          1439,
                                          Math.max(
                                            1,
                                            timelineDrag.origEndMin - timelineDrag.origStartMin
                                          )
                                        );
                                        const snappedStart = snapMinutes(
                                          timelineDrag.origStartMin + rawDeltaMin,
                                          safeStepMin
                                        );
                                        const nextStart = Math.max(
                                          0,
                                          Math.min(1439 - duration, snappedStart)
                                        );
                                        updateTimelineGesture(nextStart, nextStart + duration);
                                      }}
                                      onPointerUp={(e) => {
                                        e.stopPropagation();
                                        if (
                                          timelineDrag &&
                                          timelineDrag.slotId === slot.id &&
                                          timelineDrag.mode === 'move'
                                        ) {
                                          finishTimelineGesture(true);
                                        }
                                      }}
                                      onPointerCancel={() => {
                                        if (timelineDrag?.slotId === slot.id) {
                                          finishTimelineGesture(false);
                                        }
                                      }}
                                      className="relative z-10 flex min-w-[34px] shrink-0 cursor-grab items-center justify-center border-r border-slate-100 bg-slate-50/90 text-slate-400 transition select-none hover:bg-violet-50 hover:text-violet-600 active:cursor-grabbing sm:min-w-[40px]"
                                    >
                                      <GripVertical className="h-5 w-5" />
                                    </div>

                                    {/* Clickable Card Body */}
                                    <div
                                      role="button"
                                      tabIndex={0}
                                      onClick={() => {
                                        if (timelineDrag) return;
                                        setSlotAdvancedOpen(false);
                                        setEditingSlotId(slot.id);
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                          e.preventDefault();
                                          setSlotAdvancedOpen(false);
                                          setEditingSlotId(slot.id);
                                        }
                                      }}
                                      className={`flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 px-2.5 sm:gap-3 sm:px-4 ${
                                        veryShort ? 'py-1.5' : 'py-3.5'
                                      }`}
                                    >
                                      <div
                                        className={`flex shrink-0 items-center justify-center rounded-xl border-2 ${meta.border} ${meta.bg} p-1 ${
                                          veryShort
                                            ? 'h-8 w-8 sm:h-9 sm:w-9'
                                            : compact
                                              ? 'h-11 w-11 sm:h-12 sm:w-12'
                                              : 'h-14 w-14 sm:h-16 sm:w-16'
                                        }`}
                                      >
                                        {sym ? (
                                          <img
                                            src={sym.imageUrl}
                                            alt={sym.label}
                                            className="h-full w-full object-contain"
                                          />
                                        ) : (
                                          <TypeIcon
                                            className={`${
                                              veryShort
                                                ? 'h-4 w-4'
                                                : compact
                                                  ? 'h-5 w-5'
                                                  : 'h-7 w-7 sm:h-8 sm:w-8'
                                            } ${meta.iconColor}`}
                                          />
                                        )}
                                      </div>

                                      <div
                                        className={`min-w-0 flex-1 ${
                                          veryShort ? 'space-y-0' : 'space-y-0.5'
                                        }`}
                                      >
                                        <div
                                          className={`truncate font-black text-slate-900 ${
                                            veryShort
                                              ? 'text-xs leading-tight sm:text-sm'
                                              : compact
                                                ? 'text-sm sm:text-base'
                                                : 'text-base sm:text-lg'
                                          }`}
                                        >
                                          {slot.title}
                                        </div>

                                        <div
                                          className={`flex items-center gap-1.5 ${
                                            veryShort ? 'overflow-hidden' : 'flex-wrap'
                                          }`}
                                        >
                                          <span
                                            className={`shrink-0 rounded-full px-2 font-extrabold ${meta.badgeBg} ${
                                              veryShort ? 'py-0 text-[10px]' : 'py-0.5 text-[11px]'
                                            }`}
                                          >
                                            {t(typeLabelKey)}
                                          </span>

                                          <span
                                            className={`shrink-0 rounded-full px-2 font-bold ${
                                              veryShort ? 'py-0 text-[10px]' : 'py-0.5 text-[11px]'
                                            } ${
                                              slot.fillMode === 'prompt_daily'
                                                ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
                                                : 'bg-slate-100 text-slate-600 ring-1 ring-slate-200'
                                            }`}
                                          >
                                            {slot.fillMode === 'prompt_daily'
                                              ? t('templates.fillPromptDailyShort')
                                              : t('templates.fillFixedShort')}
                                          </span>

                                          {!veryShort &&
                                            slot.slotType === 'activity' &&
                                            slot.allowAlternative && (
                                              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-800 ring-1 ring-indigo-200">
                                                <CloudRain className="h-3 w-3" />
                                                {t('templates.allowAltBadge')}
                                              </span>
                                            )}

                                          {hasMissingDuty && (
                                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-extrabold text-amber-900">
                                              <AlertTriangle className="h-3 w-3" />
                                              {t('templates.unresolvedDutyBadge')}
                                            </span>
                                          )}

                                          {hasMissingSymbol && (
                                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-extrabold text-amber-900">
                                              <AlertTriangle className="h-3 w-3" />
                                              {t('templates.unresolvedSymbolBadge')}
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                    </div>

                                    {/* Floating Live Time Badge During Drag / Resize */}
                                    {isDraggingThis && (
                                      <span className="pointer-events-none absolute top-2 right-2 z-20 rounded-lg bg-violet-700 px-2 py-0.5 text-xs font-black text-white shadow-sm tabular-nums">
                                        {liveTimeLabel}
                                      </span>
                                    )}

                                    {/* Bottom-Edge Pull Resizer */}
                                    <div
                                      role="slider"
                                      aria-label={t('templates.dragToResizeBottom')}
                                      aria-valuetext={liveTimeLabel}
                                      title={t('templates.dragToResizeBottom')}
                                      style={{ touchAction: 'none' }}
                                      onClick={(e) => e.stopPropagation()}
                                      onPointerDown={(e) => {
                                        e.stopPropagation();
                                        e.preventDefault();
                                        e.currentTarget.setPointerCapture(e.pointerId);
                                        const origStart = entry.startMin;
                                        const origEnd = Math.min(
                                          1439,
                                          Math.max(origStart + 1, entry.endMin)
                                        );
                                        beginTimelineGesture(
                                          slot.id,
                                          'resize-bottom',
                                          e.clientY,
                                          origStart,
                                          origEnd,
                                          activeTimelineRange
                                        );
                                      }}
                                      onPointerMove={(e) => {
                                        if (
                                          !timelineDrag ||
                                          timelineDrag.slotId !== slot.id ||
                                          timelineDrag.mode !== 'resize-bottom'
                                        ) {
                                          return;
                                        }
                                        const rawDeltaMin =
                                          ((e.clientY - timelineDrag.startY) / pixelsPerHour) * 60;
                                        const snappedEnd = snapMinutes(
                                          timelineDrag.origEndMin + rawDeltaMin,
                                          safeStepMin
                                        );
                                        const nextEnd = Math.max(
                                          timelineDrag.origStartMin + safeStepMin,
                                          Math.min(1439, snappedEnd)
                                        );
                                        updateTimelineGesture(timelineDrag.origStartMin, nextEnd);
                                      }}
                                      onPointerUp={(e) => {
                                        e.stopPropagation();
                                        if (
                                          timelineDrag &&
                                          timelineDrag.slotId === slot.id &&
                                          timelineDrag.mode === 'resize-bottom'
                                        ) {
                                          finishTimelineGesture(true);
                                        }
                                      }}
                                      onPointerCancel={() => {
                                        if (timelineDrag?.slotId === slot.id) {
                                          finishTimelineGesture(false);
                                        }
                                      }}
                                      className={`absolute inset-x-0 bottom-0 z-10 flex cursor-ns-resize items-center justify-center bg-transparent transition select-none hover:bg-violet-100/70 ${
                                        veryShort ? 'h-2' : 'h-3.5'
                                      }`}
                                    >
                                      <span className="h-0.5 w-8 rounded-full bg-slate-300" />
                                    </div>
                                  </div>

                                  {/* External Full-Height Blue Edit Button */}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSlotAdvancedOpen(false);
                                      setEditingSlotId(slot.id);
                                    }}
                                    aria-label={t('templates.editItemAria', { title: slot.title })}
                                    title={t('templates.editTemplateBtn')}
                                    className={`flex ${sideBtnWidth} shrink-0 items-center justify-center rounded-2xl border-2 border-blue-200 bg-blue-50/70 text-blue-600 shadow-xs transition hover:border-blue-400 hover:bg-blue-100 hover:text-blue-700`}
                                  >
                                    <Pencil className="h-4 w-4 sm:h-5 sm:w-5" />
                                  </button>

                                  {/* External Full-Height Rose Delete Button (Confirmation Guarded) */}
                                  <button
                                    type="button"
                                    onClick={() => setPendingDelete({ kind: 'slot', slot })}
                                    aria-label={t('common.delete')}
                                    title={t('common.delete')}
                                    className={`flex ${sideBtnWidth} shrink-0 items-center justify-center rounded-2xl border-2 border-rose-200 bg-rose-50/70 text-rose-600 shadow-xs transition hover:border-rose-400 hover:bg-rose-100 hover:text-rose-700`}
                                  >
                                    <Trash2 className="h-4 w-4 sm:h-5 sm:w-5" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* Terminating Downward Arrowhead Aligned Under Rail */}
                        <div className="flex items-start gap-2 sm:gap-3">
                          <div className="relative flex w-20 shrink-0 justify-end sm:w-24">
                            <div className="-mr-1 flex flex-col items-center">
                              <div className="h-4 w-1 bg-slate-300" />
                              <svg
                                viewBox="0 0 24 16"
                                className="-mt-0.5 h-4 w-6 text-slate-400"
                                fill="currentColor"
                                aria-hidden="true"
                              >
                                <path d="M12 16L2 2h20L12 16z" />
                              </svg>
                            </div>
                          </div>
                          <div className="flex-1" />
                        </div>
                      </div>

                      {/* Untimed Chronology Slots Strip (below timeline arrow) */}
                      {untimedChronologySlots.length > 0 && (
                        <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                          <div className="text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                            {t('templates.untimedSlots', {
                              count: untimedChronologySlots.length,
                            })}
                          </div>
                          <div className="space-y-2.5">
                            {untimedChronologySlots.map((slot) => {
                              const meta = getSlotVisualMeta(slot.slotType);
                              const TypeIcon = meta.Icon;
                              const duty = slot.dutyId ? dutiesById.get(slot.dutyId) : undefined;
                              const resolvedSymId =
                                slot.slotType === 'duty'
                                  ? (duty?.symbolId ?? slot.fixedSymbolId)
                                  : slot.fixedSymbolId;
                              const sym = resolvedSymId
                                ? symbolsById.get(resolvedSymId)
                                : undefined;

                              return (
                                <div key={slot.id} className="flex items-stretch gap-2">
                                  <div
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => {
                                      setSlotAdvancedOpen(false);
                                      setEditingSlotId(slot.id);
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        setSlotAdvancedOpen(false);
                                        setEditingSlotId(slot.id);
                                      }
                                    }}
                                    className={`flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-2xl border-2 border-l-4 ${meta.accentBorder} border-slate-200 bg-white p-3.5 transition hover:border-violet-400 hover:shadow-md`}
                                  >
                                    <div
                                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border-2 ${meta.border} ${meta.bg} p-1.5`}
                                    >
                                      {sym ? (
                                        <img
                                          src={sym.imageUrl}
                                          alt={sym.label}
                                          className="h-full w-full object-contain"
                                        />
                                      ) : (
                                        <TypeIcon className={`h-6 w-6 ${meta.iconColor}`} />
                                      )}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <div className="truncate text-base font-black text-slate-900">
                                        {slot.title}
                                      </div>
                                      <span
                                        className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-extrabold ${meta.badgeBg}`}
                                      >
                                        {t(`templates.slotTypes.${slot.slotType}`)}
                                      </span>
                                    </div>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSlotAdvancedOpen(false);
                                      setEditingSlotId(slot.id);
                                    }}
                                    aria-label={t('templates.editItemAria', { title: slot.title })}
                                    title={t('templates.editTemplateBtn')}
                                    className="flex w-11 shrink-0 items-center justify-center rounded-2xl border-2 border-blue-200 bg-blue-50/70 text-blue-600 shadow-xs transition hover:border-blue-400 hover:bg-blue-100 hover:text-blue-700 sm:w-14"
                                  >
                                    <Pencil className="h-5 w-5 sm:h-6 sm:w-6" />
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => setPendingDelete({ kind: 'slot', slot })}
                                    aria-label={t('common.delete')}
                                    title={t('common.delete')}
                                    className="flex w-11 shrink-0 items-center justify-center rounded-2xl border-2 border-rose-200 bg-rose-50/70 text-rose-600 shadow-xs transition hover:border-rose-400 hover:bg-rose-100 hover:text-rose-700 sm:w-14"
                                  >
                                    <Trash2 className="h-5 w-5 sm:h-6 sm:w-6" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => setAddModalSection('chronology')}
                        className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-violet-300 bg-violet-50/70 px-5 py-4 text-base font-black text-violet-900 transition hover:border-violet-500 hover:bg-violet-100"
                      >
                        <Plus className="h-5 w-5" />
                        <span>{t('templates.addChronologySlotBtn')}</span>
                      </button>
                    </div>
                  </section>
                );
              })()}

            {/* Tab 2: Ganztags-Infos & Dienste (Single-Column Layout with External Edit + Rose Delete Buttons) */}
            {activeTab === 'plan_info' && (
              <section className="space-y-4 rounded-3xl border-2 border-slate-200 bg-white p-5 shadow-xs sm:p-6">
                <div>
                  <h2 className="text-xl font-black text-slate-900">
                    {t('templates.boardPlanInfoTitle')}
                  </h2>
                  <p className="text-sm font-medium text-slate-500">
                    {t('templates.boardPlanInfoSubtitle')}
                  </p>
                </div>

                {planInfoSlots.length === 0 ? (
                  <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-10 text-center text-sm font-semibold text-slate-500">
                    {t('templates.emptyPlanInfoHint')}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {planInfoSlots.map((slot, idx) => {
                      const meta = getSlotVisualMeta(slot.slotType);
                      const TypeIcon = meta.Icon;
                      const duty = slot.dutyId ? dutiesById.get(slot.dutyId) : undefined;
                      const resolvedSymId =
                        slot.slotType === 'duty'
                          ? (duty?.symbolId ?? slot.fixedSymbolId)
                          : slot.fixedSymbolId;
                      const sym = resolvedSymId ? symbolsById.get(resolvedSymId) : undefined;
                      const hasMissingDuty = missingDutySlotIds.has(slot.id);
                      const hasMissingSymbol = missingSymbolSlotIds.has(slot.id);

                      return (
                        <div key={slot.id} className="flex items-stretch gap-2.5 sm:gap-3">
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={() => {
                              setSlotAdvancedOpen(false);
                              setEditingSlotId(slot.id);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setSlotAdvancedOpen(false);
                                setEditingSlotId(slot.id);
                              }
                            }}
                            className={`flex min-w-0 flex-1 cursor-pointer flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-l-4 ${meta.accentBorder} border-slate-200 bg-white p-4 transition hover:border-violet-400 hover:shadow-md`}
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-4">
                              <div
                                className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border-2 sm:h-20 sm:w-20 ${meta.border} ${meta.bg} p-2`}
                              >
                                {sym ? (
                                  <img
                                    src={sym.imageUrl}
                                    alt={sym.label}
                                    className="h-full w-full object-contain"
                                  />
                                ) : (
                                  <TypeIcon
                                    className={`h-8 w-8 sm:h-10 sm:w-10 ${meta.iconColor}`}
                                  />
                                )}
                              </div>

                              <div className="min-w-0 flex-1 space-y-2">
                                <div className="truncate text-lg font-black text-slate-900 sm:text-xl">
                                  {slot.title}
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${meta.badgeBg}`}
                                  >
                                    {t(`templates.slotTypes.${slot.slotType}`)}
                                  </span>
                                  <span
                                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                                      slot.fillMode === 'prompt_daily'
                                        ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
                                        : 'bg-slate-100 text-slate-600 ring-1 ring-slate-200'
                                    }`}
                                  >
                                    {slot.fillMode === 'prompt_daily'
                                      ? t('templates.fillPromptDailyShort')
                                      : t('templates.fillFixedShort')}
                                  </span>
                                  {hasMissingDuty && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-extrabold text-amber-900">
                                      <AlertTriangle className="h-3 w-3" />
                                      {t('templates.unresolvedDutyBadge')}
                                    </span>
                                  )}
                                  {hasMissingSymbol && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-extrabold text-amber-900">
                                      <AlertTriangle className="h-3 w-3" />
                                      {t('templates.unresolvedSymbolBadge')}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div
                              className="flex shrink-0 items-center gap-1.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveSlotInSection('plan_info', slot.id, -1)}
                                aria-label={t('templates.moveUp')}
                                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 disabled:opacity-30"
                              >
                                <ArrowUp className="h-5 w-5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === planInfoSlots.length - 1}
                                onClick={() => moveSlotInSection('plan_info', slot.id, 1)}
                                aria-label={t('templates.moveDown')}
                                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 disabled:opacity-30"
                              >
                                <ArrowDown className="h-5 w-5" />
                              </button>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setSlotAdvancedOpen(false);
                              setEditingSlotId(slot.id);
                            }}
                            aria-label={t('templates.editItemAria', { title: slot.title })}
                            title={t('templates.editTemplateBtn')}
                            className="flex w-14 shrink-0 items-center justify-center rounded-2xl border-2 border-blue-200 bg-blue-50/70 text-blue-600 shadow-xs transition hover:border-blue-400 hover:bg-blue-100 hover:text-blue-700 sm:w-16"
                          >
                            <Pencil className="h-5 w-5 sm:h-6 sm:w-6" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setPendingDelete({ kind: 'slot', slot })}
                            aria-label={t('common.delete')}
                            title={t('common.delete')}
                            className="flex w-14 shrink-0 items-center justify-center rounded-2xl border-2 border-rose-200 bg-rose-50/70 text-rose-600 shadow-xs transition hover:border-rose-400 hover:bg-rose-100 hover:text-rose-700 sm:w-16"
                          >
                            <Trash2 className="h-5 w-5 sm:h-6 sm:w-6" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setAddModalSection('plan_info')}
                  className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-teal-300 bg-teal-50/70 px-5 py-4 text-base font-black text-teal-900 transition hover:border-teal-500 hover:bg-teal-100"
                >
                  <Plus className="h-5 w-5" />
                  <span>{t('templates.addPlanInfoSlotBtn')}</span>
                </button>
              </section>
            )}

            {/* Tab 3: Ansichten (Displays) */}
            {activeTab === 'views' && (
              <section className="space-y-5 rounded-3xl border-2 border-slate-200 bg-white p-5 shadow-xs sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-black text-slate-900">
                      {t('templates.viewsSectionTitle')}
                    </h2>
                    <p className="text-sm font-medium text-slate-500">
                      {t('templates.viewsSectionSubtitle')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addNewView}
                    className="inline-flex min-h-[48px] items-center gap-2 rounded-2xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-slate-800"
                  >
                    <Plus className="h-4 w-4" />
                    <span>{t('templates.addViewBtn')}</span>
                  </button>
                </div>

                {draft.views.length === 0 ? (
                  <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-10 text-center text-sm font-semibold text-slate-500">
                    {t('templates.emptyViewsHint')}
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    {draft.views.map((view) => {
                      const meta = getViewVisualMeta(view.viewType);
                      const DeviceIcon = meta.Icon;
                      const focusSlot = view.config.focusSlotId
                        ? draft.slots.find((s) => s.id === view.config.focusSlotId)
                        : null;
                      const customSlotCount = view.config.includedSlotIds?.length ?? 0;

                      return (
                        <div key={view.id} className="flex items-stretch gap-2.5 sm:gap-3">
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={() => setEditingViewId(view.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setEditingViewId(view.id);
                              }
                            }}
                            className="flex min-w-0 flex-1 cursor-pointer flex-col justify-between gap-3 rounded-2xl border-2 border-slate-200 bg-slate-50/40 p-4 transition hover:border-violet-400 hover:bg-white hover:shadow-md sm:p-5"
                          >
                            <div className="flex min-w-0 items-center gap-3.5">
                              <div
                                className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border-2 ${meta.border} ${meta.bg}`}
                              >
                                <DeviceIcon className={`h-7 w-7 ${meta.iconColor}`} />
                              </div>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="truncate text-lg font-black text-slate-900">
                                    {view.name}
                                  </span>
                                  {view.isDefault && (
                                    <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-extrabold text-violet-800">
                                      {t('templates.defaultViewBadge')}
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs font-bold text-slate-500">
                                  {t(`displaysPage.viewTypes.${view.viewType}`)}
                                </div>
                              </div>
                            </div>

                            {/* Miniature Layout / Window Badges */}
                            <div className="flex flex-wrap gap-2">
                              <span className="rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-slate-700 ring-1 ring-slate-200">
                                {t(`displaysPage.layouts.${view.config.layoutMode}`)}
                              </span>
                              <span className="rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-slate-700 ring-1 ring-slate-200">
                                {t(`displaysPage.windows.${view.config.chronologyWindowMode}`)}
                              </span>
                              {focusSlot && (
                                <span className="rounded-lg bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-900">
                                  {focusSlot.title}
                                </span>
                              )}
                              {view.config.showCardLabels === false && (
                                <span className="rounded-lg bg-slate-200 px-2.5 py-1 text-xs font-bold text-slate-700">
                                  {t('displaysPage.cardLabelsHiddenBadge')}
                                </span>
                              )}
                              {customSlotCount > 0 && (
                                <span className="rounded-lg bg-violet-100 px-2.5 py-1 text-xs font-bold text-violet-900">
                                  {t('templates.slotCount', { count: customSlotCount })}
                                </span>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => setEditingViewId(view.id)}
                            aria-label={t('templates.editItemAria', { title: view.name })}
                            title={t('templates.editTemplateBtn')}
                            className="flex w-14 shrink-0 items-center justify-center rounded-2xl border-2 border-blue-200 bg-blue-50/70 text-blue-600 shadow-xs transition hover:border-blue-400 hover:bg-blue-100 hover:text-blue-700 sm:w-16"
                          >
                            <Pencil className="h-5 w-5 sm:h-6 sm:w-6" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setPendingDelete({ kind: 'view', view })}
                            aria-label={t('templates.viewDeleteBtn')}
                            title={t('templates.viewDeleteBtn')}
                            className="flex w-14 shrink-0 items-center justify-center rounded-2xl border-2 border-rose-200 bg-rose-50/70 text-rose-600 shadow-xs transition hover:border-rose-400 hover:bg-rose-100 hover:text-rose-700 sm:w-16"
                          >
                            <Trash2 className="h-5 w-5 sm:h-6 sm:w-6" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}
          </>
        )}
        </main>
      </div>

      {/* 4-Tile Big Visual "Add Slot" Modal */}
      {addModalSection && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/60 p-4"
          onClick={() => setAddModalSection(null)}
        >
          <div
            className="flex max-h-[90dvh] w-[90vw] max-w-3xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h2 className="text-xl font-black text-slate-900">
                  {t('templates.addModalTitle')}
                </h2>
                <p className="text-sm font-medium text-slate-500">
                  {t('templates.addModalSubtitle')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddModalSection(null)}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid gap-4 overflow-y-auto p-6 sm:grid-cols-2">
              {(['meal', 'activity', 'duty', 'info'] as SlotType[]).map((slotType) => {
                const meta = getSlotVisualMeta(slotType);
                const TileIcon = meta.Icon;
                const recommended =
                  addModalSection === 'plan_info' && (slotType === 'duty' || slotType === 'info');

                return (
                  <button
                    key={slotType}
                    type="button"
                    onClick={() => createSlotOfType(addModalSection, slotType)}
                    className={`flex flex-col items-start gap-3 rounded-3xl border-2 ${meta.border} ${meta.bg} p-6 text-left transition hover:scale-[1.01] hover:shadow-lg`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white shadow-xs">
                        <TileIcon className={`h-8 w-8 ${meta.iconColor}`} />
                      </div>
                      {recommended && (
                        <span className="rounded-full bg-white px-2.5 py-1 text-xs font-extrabold text-slate-700 shadow-xs">
                          {t('templates.recommendedForSidebar')}
                        </span>
                      )}
                    </div>
                    <div>
                      <div className="text-lg font-black text-slate-900">
                        {t(`templates.addTiles.${slotType}.title`)}
                      </div>
                      <p className="mt-1 text-sm font-medium text-slate-600">
                        {t(`templates.addTiles.${slotType}.desc`)}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Calm Slot Edit Modal */}
      {editingSlot && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/60 p-4"
          onClick={() => setEditingSlotId(null)}
        >
          <div
            className="flex max-h-[90dvh] w-[90vw] max-w-2xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="text-xl font-black text-slate-900">
                {t('templates.editModalTitle')}
              </h2>
              <button
                type="button"
                onClick={() => setEditingSlotId(null)}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-5 overflow-y-auto p-6">
              {/* Slot Type Pills */}
              <div>
                <label className="mb-2 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                  {t('templates.slotTypeLabel')}
                </label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(['meal', 'activity', 'duty', 'info'] as SlotType[]).map((typeOption) => {
                    const meta = getSlotVisualMeta(typeOption);
                    const TypeIcon = meta.Icon;
                    const active = editingSlot.slotType === typeOption;
                    return (
                      <button
                        key={typeOption}
                        type="button"
                        onClick={() =>
                          updateSlot(editingSlot.id, (prev) => {
                            const keepCustomPicker =
                              prev.pickerCategory !==
                              getDefaultSlotPickerCategory(prev.slotType);
                            const nextPicker = keepCustomPicker
                              ? prev.pickerCategory
                              : getDefaultSlotPickerCategory(typeOption);
                            if (typeOption === 'duty') {
                              const duty =
                                duties.find((d) => d.id === prev.dutyId) ?? duties[0];
                              return {
                                ...prev,
                                slotType: 'duty',
                                dutyId: duty?.id ?? null,
                                fixedSymbolId: null,
                                allowAlternative: false,
                                pickerCategory: nextPicker,
                                alternativePickerCategory: null,
                                title: duty ? duty.name : prev.title,
                              };
                            }
                            return {
                              ...prev,
                              slotType: typeOption,
                              dutyId: null,
                              allowAlternative:
                                typeOption === 'activity' ? prev.allowAlternative : false,
                              pickerCategory: nextPicker,
                              alternativePickerCategory:
                                typeOption === 'activity'
                                  ? prev.alternativePickerCategory
                                  : null,
                            };
                          })
                        }
                        className={`flex min-h-[44px] items-center gap-2 rounded-xl border-2 px-3 py-2 text-left text-xs font-extrabold transition ${
                          active
                            ? 'border-violet-600 bg-violet-50 text-violet-950'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <TypeIcon className={`h-4 w-4 shrink-0 ${meta.iconColor}`} />
                        <span className="truncate">{t(`templates.slotTypes.${typeOption}`)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Title */}
              <div>
                <label className="mb-1 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                  {t('templates.slotTitleLabel')}
                </label>
                <input
                  type="text"
                  value={editingSlot.title}
                  onChange={(e) =>
                    updateSlot(editingSlot.id, (prev) => ({ ...prev, title: e.target.value }))
                  }
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base font-bold text-slate-900 focus:border-violet-500 focus:outline-none"
                />
              </div>

              {/* Time Inputs (Chronology only — Start & End) */}
              {editingSlot.section === 'chronology' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                      {t('templates.slotStartLabel')}
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="time"
                        value={editingSlot.startTime ?? ''}
                        onChange={(e) =>
                          updateSlot(editingSlot.id, (prev) => ({
                            ...prev,
                            startTime: e.target.value || null,
                          }))
                        }
                        className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold text-slate-900 tabular-nums"
                      />
                      {editingSlot.startTime && (
                        <button
                          type="button"
                          onClick={() =>
                            updateSlot(editingSlot.id, (prev) => ({ ...prev, startTime: null }))
                          }
                          title={t('templates.clearTimeBtn')}
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                      {t('templates.slotEndLabel')}
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="time"
                        value={editingSlot.endTime ?? ''}
                        onChange={(e) =>
                          updateSlot(editingSlot.id, (prev) => ({
                            ...prev,
                            endTime: e.target.value || null,
                          }))
                        }
                        className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold text-slate-900 tabular-nums"
                      />
                      {editingSlot.endTime && (
                        <button
                          type="button"
                          onClick={() =>
                            updateSlot(editingSlot.id, (prev) => ({ ...prev, endTime: null }))
                          }
                          title={t('templates.clearTimeBtn')}
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Daily Planning Toggle */}
              <div>
                <label className="mb-2 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                  {t('templates.fillModeQuestion')}
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  {(
                    [
                      {
                        mode: 'prompt_daily' as SlotFillMode,
                        title: t('templates.fillPromptDaily'),
                        desc: t('templates.fillPromptDailyDesc'),
                      },
                      {
                        mode: 'fixed' as SlotFillMode,
                        title: t('templates.fillFixed'),
                        desc: t('templates.fillFixedDesc'),
                      },
                    ] as const
                  ).map((opt) => {
                    const selected = editingSlot.fillMode === opt.mode;
                    return (
                      <button
                        key={opt.mode}
                        type="button"
                        onClick={() =>
                          updateSlot(editingSlot.id, (prev) => ({
                            ...prev,
                            fillMode: opt.mode,
                          }))
                        }
                        className={`min-h-[44px] rounded-2xl border-2 p-3.5 text-left transition ${
                          selected
                            ? 'border-violet-600 bg-violet-50'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-black text-slate-900">{opt.title}</span>
                          {selected && <Check className="h-4 w-4 text-violet-700" />}
                        </div>
                        <p className="mt-1 text-xs font-medium text-slate-600">{opt.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Rain / Alternative Switch (when activity) */}
              {editingSlot.slotType === 'activity' && (
                <div className="flex items-center justify-between gap-4 rounded-2xl border-2 border-sky-200 bg-sky-50/70 p-4">
                  <div className="flex items-start gap-3">
                    <CloudRain className="mt-0.5 h-5 w-5 shrink-0 text-sky-700" />
                    <div>
                      <div className="text-sm font-black text-slate-900">
                        {t('templates.allowAlternativeLabel')}
                      </div>
                      <p className="text-xs font-medium text-slate-600">
                        {t('templates.allowAlternativeDesc')}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={editingSlot.allowAlternative}
                    onClick={() =>
                      updateSlot(editingSlot.id, (prev) => ({
                        ...prev,
                        allowAlternative: !prev.allowAlternative,
                      }))
                    }
                    className={`relative inline-flex min-h-[44px] w-14 shrink-0 cursor-pointer items-center rounded-full border-2 p-1 transition ${
                      editingSlot.allowAlternative
                        ? 'border-sky-600 bg-sky-600'
                        : 'border-slate-300 bg-slate-200'
                    }`}
                  >
                    <span
                      className={`inline-block h-6 w-6 rounded-full bg-white shadow-sm transition ${
                        editingSlot.allowAlternative ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              )}

              {/* Duty Selector (when duty) */}
              {editingSlot.slotType === 'duty' && (
                <div>
                  <label className="mb-1 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                    {t('templates.slotDutyLabel')}
                  </label>
                  {duties.length === 0 ? (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-bold text-amber-900">
                      {t('templates.noDutiesHint')}
                    </div>
                  ) : (
                    <select
                      value={editingSlot.dutyId ?? ''}
                      onChange={(e) => {
                        const duty = duties.find((d) => d.id === e.target.value);
                        updateSlot(editingSlot.id, (prev) => ({
                          ...prev,
                          dutyId: e.target.value || null,
                          title: duty ? duty.name : prev.title,
                          titleTranslations: duty
                            ? { ...(duty.nameTranslations ?? {}) }
                            : prev.titleTranslations,
                        }));
                      }}
                      className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-bold text-slate-900"
                    >
                      {duties.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {/* Symbol Picker (for meal or info) */}
              {(editingSlot.slotType === 'meal' || editingSlot.slotType === 'info') && (
                <div>
                  <label className="mb-1.5 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                    {editingSlot.fillMode === 'fixed' || editingSlot.slotType === 'meal'
                      ? t('templates.slotSymbolLabel')
                      : t('templates.slotSymbolOptionalLabel')}
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setPickerTarget({
                          kind: 'slot_fixed',
                          slotId: editingSlot.id,
                          slotType: editingSlot.slotType,
                        })
                      }
                      className="inline-flex min-h-[48px] items-center gap-3 rounded-2xl border-2 border-slate-300 bg-slate-50 px-4 py-2 text-sm font-bold text-slate-900 transition hover:border-violet-400 hover:bg-white"
                    >
                      {editingSlot.fixedSymbolId && symbolsById.get(editingSlot.fixedSymbolId) ? (
                        <>
                          <img
                            src={symbolsById.get(editingSlot.fixedSymbolId)!.imageUrl}
                            alt={symbolsById.get(editingSlot.fixedSymbolId)!.label}
                            className="h-10 w-10 object-contain"
                          />
                          <span>{symbolsById.get(editingSlot.fixedSymbolId)!.label}</span>
                          <span className="text-xs font-semibold text-violet-700">
                            ({t('templates.slotChangeSymbol')})
                          </span>
                        </>
                      ) : (
                        <>
                          <ImagePlus className="h-6 w-6 text-slate-500" />
                          <span>{t('templates.slotPickSymbol')}</span>
                        </>
                      )}
                    </button>

                    {editingSlot.fixedSymbolId && editingSlot.slotType === 'info' && (
                      <button
                        type="button"
                        onClick={() =>
                          updateSlot(editingSlot.id, (prev) => ({
                            ...prev,
                            fixedSymbolId: null,
                          }))
                        }
                        className="min-h-[44px] rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100"
                      >
                        {t('templates.slotClearSymbol')}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Symbol Picker Start Category (for prompt_daily meal, activity, info) */}
              {editingSlot.fillMode === 'prompt_daily' &&
                (editingSlot.slotType === 'meal' ||
                  editingSlot.slotType === 'activity' ||
                  editingSlot.slotType === 'info') && (
                  <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                    <div>
                      <label className="mb-1.5 block text-xs font-extrabold tracking-wide text-slate-600 uppercase">
                        {t('templates.slotPickerCategoryLabel')}
                      </label>
                      <select
                        value={editingSlot.pickerCategory ?? ''}
                        onChange={(e) =>
                          updateSlot(editingSlot.id, (prev) => ({
                            ...prev,
                            pickerCategory: e.target.value || null,
                          }))
                        }
                        className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-bold text-slate-900 focus:border-violet-500 focus:outline-none"
                      >
                        <option value="">{t('symbolPicker.allOverviewOption')}</option>
                        {availablePickerCategories.map((cat) => (
                          <option key={cat} value={cat}>
                            {t('symbolPicker.directCategoryPrefix')}{' '}
                            {t(`symbolPicker.categories.${cat}`, cat)}
                          </option>
                        ))}
                      </select>
                      <p className="mt-1 text-xs text-slate-500">
                        {t('templates.slotPickerCategoryHelp')}
                      </p>
                    </div>

                    {editingSlot.slotType === 'activity' && editingSlot.allowAlternative && (
                      <div>
                        <label className="mb-1.5 block text-xs font-extrabold tracking-wide text-slate-600 uppercase">
                          {t('templates.slotAltPickerCategoryLabel')}
                        </label>
                        <select
                          value={editingSlot.alternativePickerCategory ?? ''}
                          onChange={(e) =>
                            updateSlot(editingSlot.id, (prev) => ({
                              ...prev,
                              alternativePickerCategory: e.target.value || null,
                            }))
                          }
                          className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-bold text-slate-900 focus:border-violet-500 focus:outline-none"
                        >
                          <option value="">{t('symbolPicker.allOverviewOption')}</option>
                          {availablePickerCategories.map((cat) => (
                            <option key={cat} value={cat}>
                              {t('symbolPicker.directCategoryPrefix')}{' '}
                              {t(`symbolPicker.categories.${cat}`, cat)}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                )}

              {/* Collapsed "Erweitert (Übersetzungen & Planungs-Hinweis)" Accordion */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70">
                <button
                  type="button"
                  onClick={() => setSlotAdvancedOpen((v) => !v)}
                  className="flex min-h-[48px] w-full items-center justify-between px-4 py-3 text-left text-sm font-extrabold text-slate-700"
                >
                  <span className="inline-flex items-center gap-2">
                    <Languages className="h-4 w-4 text-slate-500" />
                    {t('templates.advancedAccordionTitle')}
                  </span>
                  {slotAdvancedOpen ? (
                    <ChevronDown className="h-4 w-4 text-slate-500" />
                  ) : (
                    <ChevronRight className="h-4 w-4 text-slate-500" />
                  )}
                </button>

                {slotAdvancedOpen && (
                  <div className="space-y-4 border-t border-slate-200 p-4">
                    <div>
                      <div className="mb-2 text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                        {t('templates.slotTitleTranslations')}
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {FOREIGN_LANGS.map((lang) => (
                          <div key={lang.code} className="flex items-center gap-2">
                            <span className="w-8 shrink-0 text-xs font-black text-slate-500 uppercase">
                              {lang.code}
                            </span>
                            <input
                              type="text"
                              placeholder={lang.nativeName}
                              value={editingSlot.titleTranslations?.[lang.code] ?? ''}
                              onChange={(e) =>
                                updateSlot(editingSlot.id, (prev) => ({
                                  ...prev,
                                  titleTranslations: {
                                    ...(prev.titleTranslations ?? {}),
                                    [lang.code]: e.target.value,
                                  },
                                }))
                              }
                              className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                            />
                          </div>
                        ))}
                      </div>
                    </div>

                    {editingSlot.fillMode === 'prompt_daily' && (
                      <div className="space-y-1.5">
                        <label className="flex items-center gap-1.5 text-xs font-extrabold tracking-wide text-amber-950 uppercase">
                          <StickyNote className="h-3.5 w-3.5 text-amber-700" />
                          <span>{t('templates.slotWizardHintLabel')}</span>
                        </label>
                        <input
                          type="text"
                          maxLength={240}
                          placeholder={t('templates.slotWizardHintPlaceholder')}
                          value={editingSlot.wizardHint ?? ''}
                          onChange={(e) =>
                            updateSlot(editingSlot.id, (prev) => ({
                              ...prev,
                              wizardHint: e.target.value,
                            }))
                          }
                          className="min-h-[44px] w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-amber-500 focus:outline-none"
                        />
                        <p className="text-xs text-slate-500">{t('templates.slotWizardHintHelp')}</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-slate-200 px-6 py-4">
              <button
                type="button"
                onClick={() => setPendingDelete({ kind: 'slot', slot: editingSlot })}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-200 px-4 py-2 text-sm font-bold text-rose-700 hover:bg-rose-50"
              >
                <Trash2 className="h-4 w-4" />
                <span>{t('common.delete')}</span>
              </button>
              <button
                type="button"
                onClick={() => setEditingSlotId(null)}
                className="min-h-[44px] rounded-xl bg-slate-900 px-6 py-2 text-sm font-extrabold text-white hover:bg-slate-800"
              >
                {t('templates.doneEditingBtn')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* View Edit Modal */}
      {editingView && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/60 p-4"
          onClick={() => setEditingViewId(null)}
        >
          <div
            className="flex max-h-[90dvh] w-[90vw] max-w-2xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="text-xl font-black text-slate-900">
                {t('templates.viewEditModalTitle')}
              </h2>
              <button
                type="button"
                onClick={() => setEditingViewId(null)}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-5 overflow-y-auto p-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                    {t('templates.viewNameLabel')}
                  </label>
                  <input
                    type="text"
                    value={editingView.name}
                    onChange={(e) =>
                      updateView(editingView.id, (prev) => ({ ...prev, name: e.target.value }))
                    }
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-bold text-slate-900"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                    {t('templates.viewTypeLabel')}
                  </label>
                  <select
                    value={editingView.viewType}
                    onChange={(e) => {
                      const nextType = e.target.value as ViewType;
                      updateView(editingView.id, (prev) => ({
                        ...prev,
                        viewType: nextType,
                        config: {
                          ...getDefaultViewConfig(nextType),
                          showCardLabels: prev.config.showCardLabels,
                        },
                      }));
                    }}
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-bold text-slate-900"
                  >
                    <option value="group_overview">
                      {t('displaysPage.viewTypes.group_overview')}
                    </option>
                    <option value="single_client">
                      {t('displaysPage.viewTypes.single_client')}
                    </option>
                    <option value="current_item_focus">
                      {t('displaysPage.viewTypes.current_item_focus')}
                    </option>
                    <option value="custom_sections">
                      {t('displaysPage.viewTypes.custom_sections')}
                    </option>
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                    {t('templates.viewLayoutLabel')}
                  </label>
                  <select
                    value={editingView.config.layoutMode}
                    onChange={(e) =>
                      updateView(editingView.id, (prev) => ({
                        ...prev,
                        config: {
                          ...prev.config,
                          layoutMode: e.target.value as ViewLayoutMode,
                        },
                      }))
                    }
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900"
                  >
                    <option value="standard">{t('displaysPage.layouts.standard')}</option>
                    <option value="tv_landscape">{t('displaysPage.layouts.tv_landscape')}</option>
                    <option value="tablet_portrait">
                      {t('displaysPage.layouts.tablet_portrait')}
                    </option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                    {t('templates.viewWindowLabel')}
                  </label>
                  <select
                    value={editingView.config.chronologyWindowMode}
                    onChange={(e) =>
                      updateView(editingView.id, (prev) => ({
                        ...prev,
                        config: {
                          ...prev.config,
                          chronologyWindowMode: e.target.value as ChronologyWindowMode,
                        },
                      }))
                    }
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900"
                  >
                    <option value="full">{t('displaysPage.windows.full')}</option>
                    <option value="current_and_next">
                      {t('displaysPage.windows.current_and_next')}
                    </option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                    {t('templates.viewColorModeLabel')}
                  </label>
                  <select
                    value={editingView.config.colorMode}
                    onChange={(e) =>
                      updateView(editingView.id, (prev) => ({
                        ...prev,
                        config: {
                          ...prev.config,
                          colorMode: e.target.value as 'weekday' | 'client' | 'none',
                        },
                      }))
                    }
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900"
                  >
                    <option value="weekday">{t('templates.viewColorModes.weekday')}</option>
                    <option value="client">{t('templates.viewColorModes.client')}</option>
                    <option value="none">{t('templates.viewColorModes.none')}</option>
                  </select>
                </div>
              </div>

              {/* Included Sections */}
              <div>
                <label className="mb-2 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                  {t('templates.viewSectionsLabel')}
                </label>
                <div className="flex flex-wrap gap-3">
                  {(
                    [
                      { id: 'chronology' as SlotSection, label: t('wizard.sectionChronology') },
                      { id: 'plan_info' as SlotSection, label: t('wizard.sectionPlanInfo') },
                    ] as const
                  ).map((sec) => {
                    const checked = editingView.config.includedSections.includes(sec.id);
                    return (
                      <label
                        key={sec.id}
                        className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border-2 px-4 py-2 text-xs font-extrabold ${
                          checked
                            ? 'border-violet-600 bg-violet-50 text-violet-950'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            updateView(editingView.id, (prev) => ({
                              ...prev,
                              config: {
                                ...prev.config,
                                includedSections: e.target.checked
                                  ? [...prev.config.includedSections, sec.id]
                                  : prev.config.includedSections.filter((s) => s !== sec.id),
                              },
                            }))
                          }
                          className="accent-violet-600"
                        />
                        <span>{sec.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Focus Slot Selector (for current_item_focus) */}
              {editingView.viewType === 'current_item_focus' && (
                <div>
                  <label className="mb-1 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                    {t('templates.viewFocusSlotLabel')}
                  </label>
                  <select
                    value={editingView.config.focusSlotId ?? ''}
                    onChange={(e) =>
                      updateView(editingView.id, (prev) => ({
                        ...prev,
                        config: { ...prev.config, focusSlotId: e.target.value || null },
                      }))
                    }
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-bold text-slate-900"
                  >
                    <option value="">{t('templates.viewFocusAuto')}</option>
                    {chronologySlots.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.startTime ? `${s.startTime} · ` : ''}
                        {s.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Included Slots (for custom_sections) */}
              {editingView.viewType === 'custom_sections' && draft && (
                <div>
                  <label className="mb-1 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                    {t('templates.viewIncludedSlotsLabel')}
                  </label>
                  <p className="mb-2 text-xs text-slate-500">
                    {t('templates.viewIncludedSlotsHint')}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {draft.slots.map((s) => {
                      const checked = (editingView.config.includedSlotIds ?? []).includes(s.id);
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() =>
                            updateView(editingView.id, (prev) => ({
                              ...prev,
                              config: {
                                ...prev.config,
                                includedSlotIds: checked
                                  ? (prev.config.includedSlotIds ?? []).filter((id) => id !== s.id)
                                  : [...(prev.config.includedSlotIds ?? []), s.id],
                              },
                            }))
                          }
                          className={`min-h-[44px] rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                            checked
                              ? 'border-violet-600 bg-violet-100 text-violet-950'
                              : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {s.startTime ? `${s.startTime} ` : ''}
                          {s.title}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Checkboxes: showNowIndicator & isDefault */}
              <div className="flex flex-wrap gap-4 border-t border-slate-100 pt-4">
                <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-sm font-bold text-slate-800">
                  <input
                    type="checkbox"
                    checked={editingView.config.showNowIndicator}
                    onChange={(e) =>
                      updateView(editingView.id, (prev) => ({
                        ...prev,
                        config: { ...prev.config, showNowIndicator: e.target.checked },
                      }))
                    }
                    className="h-5 w-5 accent-violet-600"
                  />
                  <span>{t('templates.viewShowNowLabel')}</span>
                </label>

                <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-sm font-bold text-slate-800">
                  <input
                    type="checkbox"
                    checked={editingView.config.showCardLabels ?? true}
                    onChange={(e) =>
                      updateView(editingView.id, (prev) => ({
                        ...prev,
                        config: { ...prev.config, showCardLabels: e.target.checked },
                      }))
                    }
                    className="h-5 w-5 accent-violet-600"
                  />
                  <span>{t('templates.viewShowCardLabelsLabel')}</span>
                </label>

                <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-sm font-bold text-slate-800">
                  <input
                    type="checkbox"
                    checked={editingView.isDefault}
                    onChange={(e) => {
                      const nextDefault = e.target.checked;
                      setDraft((prev) =>
                        prev
                          ? {
                              ...prev,
                              views: prev.views.map((v) =>
                                v.id === editingView.id
                                  ? { ...v, isDefault: nextDefault }
                                  : nextDefault
                                    ? { ...v, isDefault: false }
                                    : v
                              ),
                            }
                          : prev
                      );
                    }}
                    className="h-5 w-5 accent-violet-600"
                  />
                  <span>{t('templates.viewIsDefaultLabel')}</span>
                </label>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-slate-200 px-6 py-4">
              <button
                type="button"
                onClick={() => setPendingDelete({ kind: 'view', view: editingView })}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-200 px-4 py-2 text-sm font-bold text-rose-700 hover:bg-rose-50"
              >
                <Trash2 className="h-4 w-4" />
                <span>{t('common.delete')}</span>
              </button>
              <button
                type="button"
                onClick={() => setEditingViewId(null)}
                className="min-h-[44px] rounded-xl bg-slate-900 px-6 py-2 text-sm font-extrabold text-white hover:bg-slate-800"
              >
                {t('templates.doneEditingBtn')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unsaved Changes Leave-Edit-Mode Confirmation Modal */}
      {leaveDirtyModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          onClick={() => !saving && setLeaveDirtyModal(false)}
        >
          <div
            className="w-full max-w-md space-y-4 rounded-3xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-xl font-black text-slate-900">{t('templates.leaveDirtyTitle')}</h2>
            <p className="text-sm font-medium text-slate-600">{t('templates.leaveDirtyDesc')}</p>
            <div className="flex flex-col gap-2 pt-2">
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  const ok = await handleSaveDraft(true);
                  if (ok) setLeaveDirtyModal(false);
                }}
                className="min-h-[48px] w-full rounded-2xl bg-violet-600 px-4 py-2.5 text-sm font-extrabold text-white hover:bg-violet-700 disabled:opacity-60"
              >
                {saving ? t('templates.savingBtn') : t('templates.leaveSaveBtn')}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={exitEditModeImmediately}
                className="min-h-[48px] w-full rounded-2xl border-2 border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-extrabold text-rose-700 hover:bg-rose-100"
              >
                {t('templates.leaveDiscardBtn')}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => setLeaveDirtyModal(false)}
                className="min-h-[44px] w-full rounded-2xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
              >
                {t('templates.leaveStayBtn')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Universal Delete Confirmation Modal */}
      {pendingDelete && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          onClick={() => {
            if (pendingDelete.kind === 'template' && pendingDelete.busy) return;
            setPendingDelete(null);
          }}
        >
          <div
            className="w-full max-w-md space-y-4 rounded-3xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {pendingDelete.kind === 'template' ? (
              <>
                <div className="flex items-start gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-100 text-rose-700">
                    <Trash2 className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-xl font-black text-slate-900">
                      {t('templates.deleteTemplateModalTitle')}
                    </h2>
                    <p className="mt-1 text-sm font-medium text-slate-600">
                      {t('templates.deleteTemplateModalDesc', {
                        name: pendingDelete.template.name,
                      })}
                    </p>
                  </div>
                </div>

                {pendingDelete.inUseDates && (
                  <div className="rounded-2xl border-2 border-rose-300 bg-rose-50 p-3.5 text-xs font-bold text-rose-900">
                    {t('templates.deleteInUseWarning')}{' '}
                    {pendingDelete.inUseDates
                      .map((d) => formatLocalizedDate(d, i18n.language))
                      .join(', ')}
                  </div>
                )}

                {pendingDelete.error && (
                  <div className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs font-bold text-rose-800">
                    {pendingDelete.error}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    disabled={pendingDelete.busy}
                    onClick={() => setPendingDelete(null)}
                    className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
                  >
                    {t('common.cancel')}
                  </button>
                  {pendingDelete.inUseDates ? (
                    <button
                      type="button"
                      disabled={pendingDelete.busy}
                      onClick={() => void handleConfirmPendingDelete(true)}
                      className="min-h-[44px] rounded-xl bg-rose-600 px-5 py-2 text-sm font-extrabold text-white hover:bg-rose-700 disabled:opacity-60"
                    >
                      {t('templates.deleteForceConfirm')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={pendingDelete.busy}
                      onClick={() => void handleConfirmPendingDelete(false)}
                      className="min-h-[44px] rounded-xl bg-rose-600 px-5 py-2 text-sm font-extrabold text-white hover:bg-rose-700 disabled:opacity-60"
                    >
                      {t('common.delete')}
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="flex items-start gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-100 text-rose-700">
                    <Trash2 className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-xl font-black text-slate-900">
                      {t('templates.deleteItemModalTitle')}
                    </h2>
                    <p className="mt-1 text-sm font-medium text-slate-600">
                      {t('templates.deleteItemModalDesc', {
                        title:
                          pendingDelete.kind === 'slot'
                            ? pendingDelete.slot.title
                            : pendingDelete.view.name,
                        kind:
                          pendingDelete.kind === 'view'
                            ? t('templates.deleteKindView')
                            : pendingDelete.slot.section === 'plan_info'
                              ? t('templates.deleteKindPlanInfo')
                              : t('templates.deleteKindChronology'),
                      })}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setPendingDelete(null)}
                    className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
                  >
                    {t('common.cancel')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleConfirmPendingDelete(false)}
                    className="min-h-[44px] rounded-xl bg-rose-600 px-5 py-2 text-sm font-extrabold text-white hover:bg-rose-700"
                  >
                    {t('templates.deleteItemConfirmBtn')}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Raw JSON Inspect / Edit Modal */}
      {jsonModalOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/60 p-4"
          onClick={() => setJsonModalOpen(false)}
        >
          <div
            className="flex max-h-[90dvh] w-[90vw] max-w-4xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
              <div className="flex items-center gap-3">
                <FileJson className="h-6 w-6 text-violet-600" />
                <div>
                  <h2 className="text-xl font-black text-slate-900">
                    {t('templates.jsonModalTitle')}
                  </h2>
                  <p className="text-xs font-medium text-slate-500">
                    {t('templates.jsonModalSubtitle')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setJsonModalOpen(false)}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-6">
              {jsonEditorError && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-800">
                  {jsonEditorError}
                </div>
              )}
              <textarea
                value={jsonEditorText}
                onChange={(e) => setJsonEditorText(e.target.value)}
                spellCheck={false}
                className="h-[55dvh] w-full rounded-2xl border border-slate-300 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-emerald-100 focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-6 py-4">
              <button
                type="button"
                onClick={() => void handleCopyJson()}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
              >
                <Copy className="h-4 w-4" />
                <span>{jsonCopied ? t('templates.jsonCopiedBtn') : t('templates.jsonCopyBtn')}</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setJsonModalOpen(false)}
                  className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  disabled={jsonApplying}
                  onClick={() => void handleApplyJson()}
                  className="min-h-[44px] rounded-xl bg-violet-600 px-5 py-2 text-sm font-extrabold text-white hover:bg-violet-700 disabled:opacity-60"
                >
                  {jsonApplying ? t('templates.jsonApplyingBtn') : t('templates.jsonApplyBtn')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Transparent Import & Resolution Modal */}
      {resolutionModal && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/60 p-4"
          onClick={() => !resolutionModal.submitting && setResolutionModal(null)}
        >
          <div
            className="flex max-h-[90dvh] w-[90vw] max-w-3xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="text-xl font-black text-slate-900">
                {resolutionModal.mode === 'import'
                  ? t('templates.importModalTitle')
                  : t('templates.resolveModalTitle')}
              </h2>
              <button
                type="button"
                disabled={resolutionModal.submitting}
                onClick={() => setResolutionModal(null)}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-6">
              {/* Summary Card */}
              <div className="rounded-2xl border-2 border-slate-200 bg-slate-50 p-4">
                <div className="text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                  {t('templates.importSummaryTitle')}
                </div>
                <div className="mt-1 text-lg font-black text-slate-900">
                  {resolutionModal.mode === 'import'
                    ? resolutionModal.preview.name
                    : resolutionModal.templateName}
                </div>
                {resolutionModal.mode === 'import' && resolutionModal.preview.description && (
                  <p className="mt-0.5 text-sm text-slate-600">
                    {resolutionModal.preview.description}
                  </p>
                )}
                <div className="mt-2 text-xs font-bold text-slate-600">
                  {t('templates.importSummaryCounts', {
                    slots:
                      resolutionModal.mode === 'import'
                        ? resolutionModal.preview.slotCount
                        : resolutionModal.slotCount,
                    views:
                      resolutionModal.mode === 'import'
                        ? resolutionModal.preview.viewCount
                        : resolutionModal.viewCount,
                  })}
                </div>
              </div>

              {/* Validation Errors (import mode) */}
              {resolutionModal.mode === 'import' && !resolutionModal.preview.valid && (
                <div className="rounded-2xl border-2 border-rose-300 bg-rose-50 p-4">
                  <div className="text-sm font-black text-rose-900">
                    {t('templates.importErrorsTitle')}
                  </div>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-xs font-semibold text-rose-800">
                    {resolutionModal.preview.errors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Slug / Overwrite Options (import mode) */}
              {resolutionModal.mode === 'import' && resolutionModal.preview.valid && (
                <div className="space-y-3 rounded-2xl border border-slate-200 p-4">
                  <div>
                    <label className="mb-1 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                      {t('templates.importSlugLabel')}
                    </label>
                    <input
                      type="text"
                      value={resolutionModal.targetId}
                      onChange={(e) =>
                        setResolutionModal((prev) =>
                          prev && prev.mode === 'import'
                            ? { ...prev, targetId: e.target.value, error: null }
                            : prev
                        )
                      }
                      className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2 font-mono text-sm font-bold text-slate-900"
                    />
                    <p className="mt-1 text-xs text-slate-500">{t('templates.importSlugHint')}</p>
                  </div>

                  <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-sm font-bold text-slate-800">
                    <input
                      type="checkbox"
                      checked={resolutionModal.overwrite}
                      onChange={(e) =>
                        setResolutionModal((prev) =>
                          prev && prev.mode === 'import'
                            ? { ...prev, overwrite: e.target.checked, error: null }
                            : prev
                        )
                      }
                      className="h-5 w-5 accent-violet-600"
                    />
                    <span>{t('templates.importOverwriteLabel')}</span>
                  </label>
                </div>
              )}

              {/* Missing Duties & Symbols Lists */}
              {(() => {
                const missingDutiesList =
                  resolutionModal.mode === 'import'
                    ? resolutionModal.preview.missingDuties
                    : resolutionModal.missingDuties;
                const missingSymbolsList =
                  resolutionModal.mode === 'import'
                    ? resolutionModal.preview.missingSymbols
                    : resolutionModal.missingSymbols;

                return (
                  <>
                    {resolutionModal.mode === 'import' &&
                      resolutionModal.preview.valid &&
                      missingDutiesList.length === 0 &&
                      missingSymbolsList.length === 0 && (
                        <div className="flex items-center gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-sm font-bold text-emerald-900">
                          <Check className="h-5 w-5 shrink-0" />
                          <span>{t('templates.importAllGoodHint')}</span>
                        </div>
                      )}

                    {missingDutiesList.length > 0 && (
                      <div className="space-y-3">
                        <div>
                          <h3 className="text-base font-black text-slate-900">
                            {t('templates.missingDutiesTitle', {
                              count: missingDutiesList.length,
                            })}
                          </h3>
                          <p className="text-xs font-medium text-slate-600">
                            {t('templates.missingDutiesHint')}
                          </p>
                        </div>

                        {missingDutiesList.map((issue) => {
                          const choice =
                            resolutionModal.dutyChoices[issue.slotId] ?? { action: 'create' };
                          return (
                            <div
                              key={issue.slotId}
                              className="space-y-3 rounded-2xl border-2 border-amber-300 bg-amber-50/40 p-4"
                            >
                              <div className="text-sm font-black text-slate-900">
                                {t('templates.missingDutySlotInfo', {
                                  slot: issue.slotTitle,
                                  duty: issue.dutySpec.name,
                                  count: issue.dutySpec.assigneeCount ?? 1,
                                })}
                              </div>

                              <div className="space-y-2">
                                <label className="flex min-h-[44px] cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-3">
                                  <input
                                    type="radio"
                                    name={`duty-res-${issue.slotId}`}
                                    checked={choice.action === 'create'}
                                    onChange={() =>
                                      setResolutionModal((prev) =>
                                        prev
                                          ? {
                                              ...prev,
                                              dutyChoices: {
                                                ...prev.dutyChoices,
                                                [issue.slotId]: { action: 'create' },
                                              },
                                            }
                                          : prev
                                      )
                                    }
                                    className="mt-1 accent-violet-600"
                                  />
                                  <div>
                                    <div className="text-sm font-extrabold text-slate-900">
                                      {t('templates.dutyActionCreate', {
                                        name: issue.dutySpec.name,
                                      })}
                                    </div>
                                    <div className="text-xs text-slate-500">
                                      {t('templates.dutyActionCreateHint')}
                                    </div>
                                  </div>
                                </label>

                                <div className="rounded-xl border border-slate-200 bg-white p-3">
                                  <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5">
                                    <input
                                      type="radio"
                                      name={`duty-res-${issue.slotId}`}
                                      disabled={duties.length === 0}
                                      checked={choice.action === 'map'}
                                      onChange={() => {
                                        if (duties.length === 0) return;
                                        setResolutionModal((prev) =>
                                          prev
                                            ? {
                                                ...prev,
                                                dutyChoices: {
                                                  ...prev.dutyChoices,
                                                  [issue.slotId]: {
                                                    action: 'map',
                                                    dutyId: duties[0].id,
                                                  },
                                                },
                                              }
                                            : prev
                                        );
                                      }}
                                      className="accent-violet-600"
                                    />
                                    <span className="text-sm font-extrabold text-slate-900">
                                      {duties.length === 0
                                        ? t('templates.dutyActionMapNoDuties')
                                        : t('templates.dutyActionMap')}
                                    </span>
                                  </label>

                                  {choice.action === 'map' && duties.length > 0 && (
                                    <select
                                      value={choice.dutyId}
                                      onChange={(e) =>
                                        setResolutionModal((prev) =>
                                          prev
                                            ? {
                                                ...prev,
                                                dutyChoices: {
                                                  ...prev.dutyChoices,
                                                  [issue.slotId]: {
                                                    action: 'map',
                                                    dutyId: e.target.value,
                                                  },
                                                },
                                              }
                                            : prev
                                        )
                                      }
                                      className="mt-2 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-bold text-slate-900"
                                    >
                                      {duties.map((d) => (
                                        <option key={d.id} value={d.id}>
                                          {d.name}
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                </div>

                                <label className="flex min-h-[44px] cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-3">
                                  <input
                                    type="radio"
                                    name={`duty-res-${issue.slotId}`}
                                    checked={choice.action === 'remove'}
                                    onChange={() =>
                                      setResolutionModal((prev) =>
                                        prev
                                          ? {
                                              ...prev,
                                              dutyChoices: {
                                                ...prev.dutyChoices,
                                                [issue.slotId]: { action: 'remove' },
                                              },
                                            }
                                          : prev
                                      )
                                    }
                                    className="mt-1 accent-rose-600"
                                  />
                                  <div>
                                    <div className="text-sm font-extrabold text-rose-800">
                                      {t('templates.dutyActionRemove')}
                                    </div>
                                    <div className="text-xs text-slate-500">
                                      {t('templates.dutyActionRemoveHint')}
                                    </div>
                                  </div>
                                </label>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {missingSymbolsList.length > 0 && (
                      <div className="space-y-3">
                        <div>
                          <h3 className="text-base font-black text-slate-900">
                            {t('templates.missingSymbolsTitle', {
                              count: missingSymbolsList.length,
                            })}
                          </h3>
                          <p className="text-xs font-medium text-slate-600">
                            {t('templates.missingSymbolsHint')}
                          </p>
                        </div>

                        {missingSymbolsList.map((issue) => {
                          const chosenId = resolutionModal.symbolChoices[issue.slotId];
                          const chosenSym = chosenId ? symbolsById.get(chosenId) : undefined;
                          return (
                            <div
                              key={issue.slotId}
                              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-amber-300 bg-amber-50/40 p-4"
                            >
                              <div className="space-y-1">
                                <div className="text-sm font-black text-slate-900">
                                  {t('templates.missingSymbolSlotInfo', {
                                    slot: issue.slotTitle,
                                  })}
                                </div>
                                <div className="text-xs font-semibold text-slate-600">
                                  {t('templates.missingSymbolRefLabel', {
                                    ref: issue.symbolRef,
                                  })}
                                </div>
                                {!chosenSym && (
                                  <div className="text-xs font-medium text-amber-800">
                                    {t('templates.missingSymbolPendingHint')}
                                  </div>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={() =>
                                  setPickerTarget({
                                    kind: 'resolution_symbol',
                                    slotId: issue.slotId,
                                  })
                                }
                                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border-2 border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800 hover:border-violet-400"
                              >
                                {chosenSym ? (
                                  <>
                                    <img
                                      src={chosenSym.imageUrl}
                                      alt={chosenSym.label}
                                      className="h-7 w-7 object-contain"
                                    />
                                    <span>
                                      {t('templates.missingSymbolChosen', {
                                        label: chosenSym.label,
                                      })}
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <ImagePlus className="h-4 w-4 text-violet-600" />
                                    <span>{t('templates.missingSymbolPickBtn')}</span>
                                  </>
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                );
              })()}

              {resolutionModal.error && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-800">
                  {resolutionModal.error}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-slate-200 px-6 py-4">
              <button
                type="button"
                disabled={resolutionModal.submitting}
                onClick={() => setResolutionModal(null)}
                className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
              >
                {t('common.cancel')}
              </button>
              {!(resolutionModal.mode === 'import' && !resolutionModal.preview.valid) && (
                <button
                  type="button"
                  disabled={resolutionModal.submitting}
                  onClick={() => void handleResolutionSubmit()}
                  className="min-h-[44px] rounded-xl bg-violet-600 px-5 py-2 text-sm font-extrabold text-white shadow-xs hover:bg-violet-700 disabled:opacity-60"
                >
                  {resolutionModal.submitting
                    ? t('templates.importCommitSaving')
                    : resolutionModal.mode === 'import'
                      ? t('templates.importCommitBtn')
                      : t('templates.resolveCommitBtn')}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Symbol Picker Modal (z-50 sits above all z-40 setup modals) */}
      {pickerTarget && (
        <SymbolPickerModal
          symbols={boot.symbols}
          libraries={boot.libraries}
          usageStats={boot.symbolUsage}
          templateId={editingTemplate?.id}
          slotType={pickerTarget.kind === 'slot_fixed' ? pickerTarget.slotType : undefined}
          initialCategory={
            pickerTarget.kind === 'slot_fixed' && pickerTarget.slotType === 'meal'
              ? 'meals'
              : undefined
          }
          onSymbolCreated={(sym: SymbolItem) =>
            setBoot((prev) =>
              prev ? { ...prev, symbols: [...prev.symbols, sym] } : prev
            )
          }
          onUsageRecorded={(nextStats) =>
            setBoot((prev) =>
              prev ? { ...prev, symbolUsage: nextStats } : prev
            )
          }
          onSelect={(sym) => {
            if (pickerTarget.kind === 'slot_fixed') {
              updateSlot(pickerTarget.slotId, (prev) => ({
                ...prev,
                fixedSymbolId: sym.id,
              }));
            } else {
              setResolutionModal((prev) =>
                prev
                  ? {
                      ...prev,
                      symbolChoices: {
                        ...prev.symbolChoices,
                        [pickerTarget.slotId]: sym.id,
                      },
                    }
                  : prev
              );
            }
            setPickerTarget(null);
          }}
          onClose={() => setPickerTarget(null)}
        />
      )}
    </div>
  );
}
