import {
  BUILT_IN_VIEW_PRESETS,
  buildSamplePreviewPlan,
  buildWizardSteps,
  BUNDLED_DISPLAY_LANGUAGES,
  computeOverlapColumns,
  computeTimelineRange,
  DEFAULT_SPECIAL_APPOINTMENTS_PICKER_CATEGORY,
  expandTimelineRangeForDrag,
  formatLocalizedDate,
  formatMinutesToTime,
  getDefaultSlotPickerCategory,
  KNOWN_SYMBOL_CATEGORIES,
  parseTimeToMinutes,
  PortableTemplateFileSchema,
  pruneCompositionSlotIds,
  remapCompositionSlotIds,
  snapMinutes,
  type BootstrapPayload,
  type DisplayRenderPayload,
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
} from '@plan-e/shared';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Clock,
  CloudRain,
  Code2,
  Copy,
  Download,
  Eye,
  FileJson,
  FolderCog,
  GripVertical,
  Hash,
  ImagePlus,
  Info,
  Languages,
  List,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  StickyNote,
  Trash2,
  Upload,
  Users,
  Utensils,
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
import { ScaledDisplayPreview } from '../components/ScaledDisplayPreview';
import { SymbolPickerModal } from '../components/SymbolPickerModal';
import {
  Button,
  Card,
  ConfirmDialog,
  FloatingToast,
  FormField,
  ICON_TONE_CLASSES,
  ModalShell,
  NoticeBanner,
  SegmentedTabs,
  SelectField,
  TextInput,
  TimeInput,
  type CardIconTone,
  type SegmentedTabOption,
} from '../components/ui';
import {
  commitTemplateImport,
  createTemplate,
  deleteTemplate,
  duplicateTemplate,
  fetchBootstrap,
  getTemplateExportUrl,
  previewComposableView,
  previewDisplayPlan,
  previewTemplateImport,
  resolveTemplateIssues,
  TemplateExistsError,
  TemplateInUseError,
  updateTemplate,
} from '../lib/api';

type SetupTab = 'chronology' | 'plan_info';

const BUILTIN_TEMPLATE_IDS = new Set(['basis-tagesplan', 'wochenende']);
const PRESET_SLOT_TAGS = ['morning', 'midday', 'afternoon', 'evening'] as const;
const MEAL_CATEGORY_MATCHES = new Set([
  'meals',
  'mahlzeiten',
  'essen',
  'ernährung',
  'speisen',
]);
const QUICK_DURATION_OPTIONS = [
  { label: '+30 Min.', minutes: 30 },
  { label: '+45 Min.', minutes: 45 },
  { label: '+1 Std.', minutes: 60 },
  { label: '+2 Std.', minutes: 120 },
] as const;
const TEST_CLOCK_PRESETS = ['08:45', '12:45', '14:30', '16:15', '18:00'] as const;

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
        tags: [...(s.tags ?? [])],
      })),
    views: views
      .filter((v) => v.templateId === tpl.id)
      .map((v) => ({
        ...v,
        config: {
          ...v.config,
          includedSections: [...v.config.includedSections],
          includedSlotIds: [...(v.config.includedSlotIds ?? [])],
          ...(v.config.composition
            ? {
                composition: remapCompositionSlotIds(
                  v.config.composition,
                  new Map()
                ),
              }
            : {}),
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

function getSlotVisualMeta(slotType: SlotType): {
  Icon: typeof Utensils;
  iconTone: CardIconTone;
  bg: string;
  border: string;
  badgeClass: string;
  iconColor: string;
  dotColor: string;
} {
  switch (slotType) {
    case 'meal':
      return {
        Icon: Utensils,
        iconTone: 'honey',
        bg: 'bg-[var(--accent-honey-soft)]',
        border: 'border-[var(--accent-honey-border)]',
        badgeClass:
          'border border-[var(--accent-honey-border)] bg-[var(--accent-honey-soft)] text-[var(--accent-honey-deep)]',
        iconColor: 'text-[var(--accent-honey-deep)]',
        dotColor: 'bg-[var(--accent-honey)]',
      };
    case 'activity':
      return {
        Icon: Users,
        iconTone: 'petrol',
        bg: 'bg-[var(--brand-petrol-soft)]',
        border: 'border-[var(--brand-petrol-border)]',
        badgeClass:
          'border border-[var(--brand-petrol-border)] bg-[var(--brand-petrol-soft)] text-[var(--brand-petrol-deep)]',
        iconColor: 'text-[var(--brand-petrol-deep)]',
        dotColor: 'bg-[var(--brand-petrol)]',
      };
    case 'duty':
      return {
        Icon: ClipboardCheck,
        iconTone: 'due',
        bg: 'bg-[var(--role-due-soft)]',
        border: 'border-[var(--role-due-border)]',
        badgeClass:
          'border border-[var(--role-due-border)] bg-[var(--role-due-soft)] text-[var(--role-due-deep)]',
        iconColor: 'text-[var(--role-due-deep)]',
        dotColor: 'bg-[var(--role-due)]',
      };
    case 'info':
      return {
        Icon: Info,
        iconTone: 'terracotta',
        bg: 'bg-[var(--accent-terracotta-soft)]',
        border: 'border-[var(--accent-terracotta-border)]',
        badgeClass:
          'border border-[var(--accent-terracotta-border)] bg-[var(--accent-terracotta-soft)] text-[var(--accent-terracotta-deep)]',
        iconColor: 'text-[var(--accent-terracotta-deep)]',
        dotColor: 'bg-[var(--accent-terracotta)]',
      };
  }
}

function getFileBasename(filePath: string): string {
  const parts = filePath.split(/[/\\]/);
  return parts[parts.length - 1] || filePath;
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
      tags: [...(slot.tags ?? [])],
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
      out.symbol = sym?.label ?? sym?.id ?? slot.fixedSymbolId;
    }
    if (slot.slotType === 'duty' && duty) {
      out.duty = {
        name: duty.name,
        symbol: dutySym?.label ?? dutySym?.id ?? duty.symbolId ?? null,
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

  // Modals & Editor UI State
  const [chronologyMode, setChronologyMode] = useState<'timeline' | 'list'>('timeline');
  const [expertMenuOpen, setExpertMenuOpen] = useState(false);
  const expertMenuRef = useRef<HTMLDivElement | null>(null);
  const [starterModal, setStarterModal] = useState<{
    sourceTemplateId: string | 'blank';
    name: string;
    description: string;
    submitting: boolean;
    error: string | null;
  } | null>(null);

  const [addModalSection, setAddModalSection] = useState<SlotSection | null>(null);
  // Buffered Slot Modal state (real Cancel, zero orphan slots!)
  const [slotDraft, setSlotDraft] = useState<TemplateSlot | null>(null);
  const [cachedSlotTimes, setCachedSlotTimes] = useState<{
    startTime: string | null;
    endTime: string | null;
  }>({ startTime: null, endTime: null });
  const [isNewSlot, setIsNewSlot] = useState(false);
  const [slotValidationError, setSlotValidationError] = useState<string | null>(null);
  const [slotTagInput, setSlotTagInput] = useState('');
  const [slotAdvancedOpen, setSlotAdvancedOpen] = useState(false);
  const [leaveDirtyModal, setLeaveDirtyModal] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<PendingDeleteState | null>(null);

  // "Auf Display testen" Preview Modal State
  const [testPreviewOpen, setTestPreviewOpen] = useState(false);
  const [testDisplayId, setTestDisplayId] = useState<string>('__default__');
  const [testSimTime, setTestSimTime] = useState<string>('12:45');
  const [testPayload, setTestPayload] = useState<DisplayRenderPayload | null>(null);
  const [testLoading, setTestLoading] = useState(false);

  useEffect(() => {
    if (!expertMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        expertMenuRef.current &&
        e.target instanceof Node &&
        !expertMenuRef.current.contains(e.target)
      ) {
        setExpertMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [expertMenuOpen]);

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
    const fromMeta = (boot?.symbolCategories ?? []).map((c) => c.category);
    const fromSymbols = (boot?.symbols ?? []).map((s) => s.category);
    return Array.from(new Set([...KNOWN_SYMBOL_CATEGORIES, ...fromMeta, ...fromSymbols]));
  }, [boot?.symbolCategories, boot?.symbols]);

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
    setSlotDraft(null);
    setIsNewSlot(false);
    setSlotValidationError(null);
    setLeaveDirtyModal(false);
  };

  const exitEditModeImmediately = () => {
    setEditingTemplateId(null);
    setDraft(null);
    setBaselineJson('');
    setSlotDraft(null);
    setIsNewSlot(false);
    setSlotValidationError(null);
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

  const openStarterModal = () => {
    const defaultSource =
      boot?.templates.find((tpl) => tpl.id === 'basis-tagesplan')?.id ??
      boot?.templates[0]?.id ??
      'blank';
    setStarterModal({
      sourceTemplateId: defaultSource,
      name: '',
      description: '',
      submitting: false,
      error: null,
    });
  };

  const handleCreateFromStarter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!starterModal || !boot) return;
    const trimmedName = starterModal.name.trim() || t('templates.newTemplateDefaultName');
    setStarterModal((prev) =>
      prev ? { ...prev, submitting: true, error: null } : prev
    );

    try {
      const sourceTpl =
        starterModal.sourceTemplateId === 'blank'
          ? null
          : boot.templates.find((tpl) => tpl.id === starterModal.sourceTemplateId) ?? null;

      if (!sourceTpl) {
        const res = await createTemplate({
          name: trimmedName,
          description: starterModal.description.trim(),
          enableSpecialAppointments: true,
          slots: [],
          views: [],
        });
        setStarterModal(null);
        setActiveTab('chronology');
        await load(res.template.id);
        return;
      }

      const slotIdMap = new Map<string, string>();
      const clonedSlots = sourceTpl.slots
        .slice()
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((slot, idx) => {
          const tmpId = `tmp-starter-${idx + 1}`;
          slotIdMap.set(slot.id, tmpId);
          return {
            id: tmpId,
            section: slot.section,
            sortOrder: slot.sortOrder,
            startTime: slot.startTime,
            endTime: slot.endTime,
            title: slot.title,
            titleTranslations: { ...(slot.titleTranslations ?? {}) },
            slotType: slot.slotType,
            fillMode: slot.fillMode,
            allowAlternative: Boolean(slot.allowAlternative),
            fixedSymbolId: slot.fixedSymbolId,
            dutyId: slot.dutyId,
            wizardHint: slot.wizardHint ?? null,
            pickerCategory: slot.pickerCategory ?? null,
            alternativePickerCategory: slot.alternativePickerCategory ?? null,
            tags: [...(slot.tags ?? [])],
          };
        });

      const clonedViews = boot.views
        .filter((v) => v.templateId === sourceTpl.id)
        .map((v, idx) => ({
          id: `tmp-view-${idx + 1}`,
          name: v.name,
          viewType: v.viewType,
          isDefault: v.isDefault,
          config: {
            ...v.config,
            includedSections: [...v.config.includedSections],
            includedSlotIds: (v.config.includedSlotIds ?? []).map(
              (id) => slotIdMap.get(id) ?? id
            ),
            focusSlotId: v.config.focusSlotId
              ? (slotIdMap.get(v.config.focusSlotId) ?? v.config.focusSlotId)
              : null,
            ...(v.config.composition
              ? {
                  composition: remapCompositionSlotIds(
                    v.config.composition,
                    slotIdMap
                  ),
                }
              : {}),
          },
        }));

      const res = await createTemplate({
        name: trimmedName,
        description: starterModal.description.trim() || sourceTpl.description,
        enableSpecialAppointments: sourceTpl.enableSpecialAppointments,
        specialAppointmentsPickerCategory:
          sourceTpl.specialAppointmentsPickerCategory ?? null,
        slots: clonedSlots,
        views: clonedViews,
      });

      setStarterModal(null);
      setActiveTab('chronology');
      await load(res.template.id);
    } catch (err) {
      setStarterModal((prev) =>
        prev
          ? {
              ...prev,
              submitting: false,
              error: err instanceof Error ? err.message : String(err),
            }
          : prev
      );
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
          tags: (slot.tags ?? []).map((tag) => tag.trim()).filter(Boolean),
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
      setSlotDraft(null);
      setIsNewSlot(false);
      setSlotValidationError(null);
    }
  };

  const handleConfirmPendingDelete = async (forceTemplate = false) => {
    if (!pendingDelete) return;
    if (pendingDelete.kind === 'slot') {
      const targetId = pendingDelete.slot.id;
      setDraft((prev) => {
        if (!prev) return prev;
        const remainingSlots = prev.slots.filter((s) => s.id !== targetId);
        const validSlotIds = new Set(remainingSlots.map((s) => s.id));
        return {
          ...prev,
          slots: remainingSlots,
          views: prev.views.map((v) => {
            const nextComposition = v.config.composition
              ? pruneCompositionSlotIds(v.config.composition, validSlotIds)
              : undefined;
            return {
              ...v,
              config: {
                ...v.config,
                includedSlotIds: (v.config.includedSlotIds ?? []).filter(
                  (id) => id !== targetId
                ),
                focusSlotId:
                  v.config.focusSlotId === targetId ? null : v.config.focusSlotId,
                ...(nextComposition ? { composition: nextComposition } : {}),
              },
            };
          }),
        };
      });
      if (slotDraft?.id === targetId) {
        setSlotDraft(null);
        setIsNewSlot(false);
        setSlotValidationError(null);
      }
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

  const formatSlotTagLabel = (tag: string): string => {
    const normalized = tag.trim().toLowerCase();
    const key = `viewCustomizer.presetTags.${normalized}`;
    const translated = t(key, { defaultValue: '' });
    return translated || tag;
  };

  const openEditSlotModal = (slot: TemplateSlot) => {
    setSlotAdvancedOpen(false);
    setSlotValidationError(null);
    setSlotTagInput('');
    setIsNewSlot(false);
    setCachedSlotTimes({
      startTime: slot.startTime ?? null,
      endTime: slot.endTime ?? null,
    });
    setSlotDraft({
      ...slot,
      titleTranslations: { ...(slot.titleTranslations ?? {}) },
      tags: [...(slot.tags ?? [])],
    });
  };

  const closeSlotModal = () => {
    setSlotDraft(null);
    setIsNewSlot(false);
    setSlotValidationError(null);
    setSlotTagInput('');
    setCachedSlotTimes({ startTime: null, endTime: null });
  };

  const updateSlotDraft = (updater: (prev: TemplateSlot) => TemplateSlot) => {
    setSlotDraft((prev) => (prev ? updater(prev) : prev));
    if (slotValidationError) setSlotValidationError(null);
  };

  const commitSlotDraft = () => {
    if (!slotDraft || !draft) return;
    if (!slotDraft.title.trim()) {
      setSlotValidationError(t('templates.slotValidationTitleRequired'));
      return;
    }
    if (slotDraft.section === 'chronology') {
      const st = parseTimeToMinutes(slotDraft.startTime);
      const en = parseTimeToMinutes(slotDraft.endTime);
      if (st !== null && en !== null && en <= st) {
        setSlotValidationError(t('templates.slotValidationEndAfterStart'));
        return;
      }
    }
    const cleanSlot: TemplateSlot = {
      ...slotDraft,
      title: slotDraft.title.trim(),
      startTime: slotDraft.section === 'plan_info' ? null : slotDraft.startTime || null,
      endTime: slotDraft.section === 'plan_info' ? null : slotDraft.endTime || null,
      tags: Array.from(
        new Set((slotDraft.tags ?? []).map((x) => x.trim()).filter(Boolean))
      ),
    };
    setDraft((prev) => {
      if (!prev) return prev;
      const nextSlots = isNewSlot
        ? [...prev.slots, cleanSlot]
        : prev.slots.map((s) => (s.id === cleanSlot.id ? cleanSlot : s));
      return { ...prev, slots: sortSlotsChronologically(nextSlots) };
    });
    closeSlotModal();
  };

  const handleDuplicateSlot = (source: TemplateSlot) => {
    if (!draft) return;
    let nextStart = source.startTime;
    let nextEnd = source.endTime;
    if (source.section === 'chronology' && source.startTime) {
      const st = parseTimeToMinutes(source.startTime);
      const en = parseTimeToMinutes(source.endTime);
      if (st !== null) {
        const dur = en !== null && en > st ? en - st : 60;
        const maxStart = 23 * 60 + 55 - dur;
        const occupied = draft.slots
          .filter((s) => s.section === 'chronology' && s.startTime)
          .map((s) => {
            const sMin = parseTimeToMinutes(s.startTime) ?? 0;
            const eMin = parseTimeToMinutes(s.endTime) ?? sMin + 60;
            return { start: sMin, end: Math.max(eMin, sMin + 15) };
          })
          .sort((a, b) => a.start - b.start);

        const collides = (candStart: number, candEnd: number) =>
          occupied.some((r) => candStart < r.end && candEnd > r.start);

        // Start searching right after the source slot (rounded to 15 min) for the first non-colliding gap
        const baseCandidate = Math.max(
          st + 15,
          en !== null && en > st ? en : st + dur
        );
        let chosenStart: number | null = null;
        for (let cand = baseCandidate; cand <= maxStart; cand += 15) {
          if (!collides(cand, cand + dur)) {
            chosenStart = cand;
            break;
          }
        }
        // Fallback: after the latest slot if fitting
        if (chosenStart === null && occupied.length > 0) {
          const afterAll = occupied[occupied.length - 1].end;
          if (afterAll <= maxStart) {
            chosenStart = afterAll;
          }
        }
        if (chosenStart !== null) {
          nextStart = formatMinutesToTime(chosenStart);
          nextEnd = en !== null ? formatMinutesToTime(chosenStart + dur) : null;
        }
      }
    }
    const clone: TemplateSlot = {
      ...source,
      id: makeTempId('tmp-slot'),
      title: `${source.title}${t('templates.slotCopySuffix')}`,
      titleTranslations: { ...(source.titleTranslations ?? {}) },
      tags: [...(source.tags ?? [])],
      startTime: nextStart,
      endTime: nextEnd,
    };
    setDraft((prev) =>
      prev ? { ...prev, slots: sortSlotsChronologically([...prev.slots, clone]) } : prev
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
        ? (boot?.symbols.find((s) =>
            MEAL_CATEGORY_MATCHES.has(s.category.trim().toLowerCase())
          )?.id ?? null)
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
      tags: [],
    };

    // Buffered: do NOT mutate draft.slots until user commits!
    setAddModalSection(null);
    setSlotAdvancedOpen(false);
    setSlotValidationError(null);
    setSlotTagInput('');
    setIsNewSlot(true);
    setSlotDraft(newSlot);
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

  const moveUntimedChronologySlot = (slotId: string, dir: -1 | 1) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const untimed = prev.slots.filter(
        (s) => s.section === 'chronology' && parseTimeToMinutes(s.startTime) === null
      );
      const idx = untimed.findIndex((s) => s.id === slotId);
      const targetIdx = idx + dir;
      if (idx < 0 || targetIdx < 0 || targetIdx >= untimed.length) return prev;
      const reordered = [...untimed];
      [reordered[idx], reordered[targetIdx]] = [reordered[targetIdx], reordered[idx]];
      let untimedCursor = 0;
      return {
        ...prev,
        slots: prev.slots.map((s) =>
          s.section === 'chronology' && parseTimeToMinutes(s.startTime) === null
            ? reordered[untimedCursor++]
            : s
        ),
      };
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

  const draftAsTemplate = useMemo<Template | null>(() => {
    if (!draft) return null;
    const orderedSlots = sortSlotsChronologically(draft.slots);
    const counters: Record<SlotSection, number> = { chronology: 0, plan_info: 0 };
    return {
      id: draft.id,
      name: draft.name.trim() || 'Tagesablauf',
      description: draft.description.trim(),
      enableSpecialAppointments: draft.enableSpecialAppointments,
      specialAppointmentsPickerCategory: draft.specialAppointmentsPickerCategory,
      slots: orderedSlots.map((s) => {
        counters[s.section] += 1;
        return { ...s, sortOrder: counters[s.section] };
      }),
    };
  }, [draft]);

  const wizardStepsPreview = useMemo(() => {
    if (!draftAsTemplate) return [];
    return buildWizardSteps([draftAsTemplate], draftAsTemplate);
  }, [draftAsTemplate]);

  // "Auf Display testen" live preview effect
  const selectedTestDisplay = useMemo(
    () =>
      testDisplayId !== '__default__'
        ? (boot?.displays.find((d) => d.id === testDisplayId) ?? null)
        : null,
    [boot?.displays, testDisplayId]
  );

  useEffect(() => {
    if (!testPreviewOpen || !draftAsTemplate || !boot) return;
    let cancelled = false;
    setTestLoading(true);
    const samplePlan = buildSamplePreviewPlan(
      draftAsTemplate,
      boot.symbols,
      boot.people,
      duties
    );
    const fallbackPreset = BUILT_IN_VIEW_PRESETS[0];
    const req = selectedTestDisplay
      ? previewDisplayPlan(selectedTestDisplay.id, {
          date: boot.todayDate,
          plan: samplePlan,
          linkedViewId: selectedTestDisplay.linkedViewId ?? null,
          clientSubsetIds: selectedTestDisplay.clientSubsetIds ?? [],
        })
      : previewComposableView({
          date: boot.todayDate,
          plan: samplePlan,
          viewType: fallbackPreset.viewType,
          viewConfig: fallbackPreset.config,
          language: 'de',
          linkedViewId: null,
          clientSubsetIds: [],
        });

    void req
      .then((res) => {
        if (!cancelled) setTestPayload(res);
      })
      .catch(() => {
        if (!cancelled) setTestPayload(null);
      })
      .finally(() => {
        if (!cancelled) setTestLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [testPreviewOpen, draftAsTemplate, boot, duties, selectedTestDisplay]);

  const testEffectiveNow = useMemo(() => {
    const baseDate = boot?.todayDate ?? '2026-01-01';
    const [y, m, d] = baseDate.split('-').map(Number);
    const [hh, mm] = testSimTime.split(':').map(Number);
    return new Date(
      Number.isFinite(y) ? y : 2026,
      Number.isFinite(m) ? m - 1 : 0,
      Number.isFinite(d) ? d : 1,
      Number.isFinite(hh) ? hh : 12,
      Number.isFinite(mm) ? mm : 45,
      0,
      0
    );
  }, [boot?.todayDate, testSimTime]);

  if (!boot) {
    return (
      <div className="bg-magnet-dots flex h-dvh items-center justify-center font-medium text-[var(--ink-secondary)]">
        {t('common.loading')}
      </div>
    );
  }

  const canDeleteTemplate = boot.templates.length > 1;
  const chronologySlots = draft ? draft.slots.filter((s) => s.section === 'chronology') : [];
  const planInfoSlots = draft ? draft.slots.filter((s) => s.section === 'plan_info') : [];
  const isUsedToday = draft ? boot.todayPlan?.templateId === draft.id : false;

  const editorTabOptions: Array<SegmentedTabOption<SetupTab>> = draft
    ? [
        {
          value: 'chronology',
          label: t('templates.tabTimeline'),
          count: chronologySlots.length,
          icon: <CalendarClock className="h-5 w-5" />,
        },
        {
          value: 'plan_info',
          label: t('templates.tabPlanInfo'),
          count: planInfoSlots.length,
          icon: <ClipboardCheck className="h-5 w-5" />,
        },
      ]
    : [];

  return (
    <div className="bg-magnet-dots flex h-dvh flex-col overflow-hidden">
      <AdminHeader
        backTo="/admin/system"
        backLabel={editingTemplateId ? t('templates.backToSelectionBtn') : t('dashboard.backToAdminArea')}
        onBack={editingTemplateId ? handleBackToSelection : undefined}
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
        className="pe-scroll min-h-0 flex-1 overflow-y-auto overscroll-y-contain"
      >
        <main className="mx-auto max-w-5xl space-y-6 px-4 pt-6 pb-24 sm:px-6">
        {/* Global Status / Toast / Error Bar when in Overview */}
        {!draft && errorMsg && (
          <NoticeBanner tone="danger">{errorMsg}</NoticeBanner>
        )}
        {!draft && !errorMsg && toastMsg && (
          <NoticeBanner tone="success">{toastMsg}</NoticeBanner>
        )}

        {/* SCREEN 1: Template Selection Overview */}
        {!editingTemplateId || !draft ? (
          <section className="space-y-5">
            <Card
              variant="paper"
              padding="md"
              className="flex flex-wrap items-center justify-between gap-4 sm:p-6"
            >
              <div className="min-w-0">
                <h2 className="font-display text-[22px] font-semibold leading-tight tracking-[-0.015em] text-[var(--ink-primary)] sm:text-[24px]">
                  {t('templates.pageTitle')}
                </h2>
                <p className="mt-1 text-[14px] font-medium text-[var(--ink-secondary)]">
                  {t('templates.selectionSubtitle')}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  variant="secondary"
                  disabled={busyAction}
                  iconLeft={<Upload className="h-4 w-4" />}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {t('templates.importFileBtn')}
                </Button>

                <Button
                  variant="primary"
                  disabled={busyAction}
                  iconLeft={<Plus className="h-4 w-4" />}
                  onClick={openStarterModal}
                >
                  {t('templates.newTemplateBtn').replace(/^\+\s*/, '')}
                </Button>
              </div>
            </Card>

            <div className="space-y-3.5">
              {boot.templates.map((tpl) => {
                const activeToday = boot.todayPlan?.templateId === tpl.id;
                const missingDutyCount = tpl.unresolvedIssues?.missingDuties.length ?? 0;
                const missingSymbolCount = tpl.unresolvedIssues?.missingSymbols.length ?? 0;
                const issueCount = missingDutyCount + missingSymbolCount;

                return (
                  <div key={tpl.id} className="flex items-stretch gap-2.5 sm:gap-3">
                    <Card
                      variant="paper"
                      padding="md"
                      className="flex min-w-0 flex-1 flex-col justify-between gap-3.5 transition-[border-color,transform] duration-120 hover:border-[var(--brand-petrol)] sm:p-6"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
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
                          className="min-w-0 flex-1 cursor-pointer space-y-1 rounded-[8px] focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)] focus-visible:outline-none"
                        >
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="font-display text-[20px] font-semibold leading-snug tracking-[-0.01em] text-[var(--ink-primary)]">
                              {tpl.name}
                            </span>
                            {activeToday && (
                              <span className="inline-flex items-center gap-1 rounded-[9px] border border-[var(--sem-success-border)] bg-[var(--sem-success-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--sem-success-deep)]">
                                <Check className="h-3.5 w-3.5 text-[var(--sem-success)]" />
                                <span>{t('templates.activeTodayBadge')}</span>
                              </span>
                            )}
                          </div>
                          {tpl.description && (
                            <p className="text-[14px] font-medium text-[var(--ink-secondary)]">
                              {tpl.description}
                            </p>
                          )}
                        </div>

                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busyAction}
                          iconLeft={<Copy className="h-4 w-4" />}
                          aria-label={`${t('templates.duplicateBtn')}: ${tpl.name}`}
                          onClick={() => void handleDuplicate(tpl.id)}
                          className="min-h-[44px]"
                        >
                          {t('templates.duplicateBtn')}
                        </Button>
                      </div>

                      {issueCount > 0 && (
                        <div>
                          <NoticeBanner
                            tone="warning"
                            title={t('templates.unresolvedBannerTitle')}
                            action={
                              <Button
                                variant="warm"
                                size="sm"
                                iconLeft={<Sparkles className="h-3.5 w-3.5" />}
                                onClick={() => openResolveModalForTemplate(tpl)}
                                className="min-h-[44px]"
                              >
                                {t('templates.resolveNowBtn')}
                              </Button>
                            }
                          >
                            {t('templates.unresolvedBannerDesc', {
                              duties: missingDutyCount,
                              symbols: missingSymbolCount,
                            })}
                          </NoticeBanner>
                        </div>
                      )}

                      <div className="font-mono tabular-nums flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] font-semibold text-[var(--ink-muted)]">
                        <span>{t('templates.slotCount', { count: tpl.slots.length })}</span>
                      </div>
                    </Card>

                    {/* External Equal-Height Primary Edit Button */}
                    <Button
                      variant="primary"
                      onClick={() => openTemplateForEditing(tpl)}
                      aria-label={t('templates.editItemAria', { title: tpl.name })}
                      title={t('templates.editTemplateBtn')}
                      iconLeft={<Pencil className="h-5 w-5" />}
                      className="w-14 shrink-0 self-stretch rounded-[16px] !px-0 sm:w-16"
                    />

                    {/* External Equal-Height Danger-Soft Trashbin Delete Button */}
                    {canDeleteTemplate && (
                      <Button
                        variant="danger-soft"
                        onClick={() =>
                          setPendingDelete({
                            kind: 'template',
                            template: tpl,
                            inUseDates: null,
                            busy: false,
                            error: null,
                          })
                        }
                        aria-label={`${t('common.delete')}: ${tpl.name}`}
                        title={t('common.delete')}
                        iconLeft={<Trash2 className="h-5 w-5" />}
                        className="w-14 shrink-0 self-stretch rounded-[16px] !px-0 sm:w-16"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ) : (
          /* SCREEN 2: Focused Edit Mode for Single Selected Template */
          <>
            <Card variant="paper" padding="md" className="space-y-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-end gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="warm"
                    size="sm"
                    iconLeft={<Eye className="h-4 w-4" />}
                    onClick={() => {
                      setTestDisplayId(boot.displays[0]?.id ?? '__default__');
                      setTestPreviewOpen(true);
                    }}
                    className="min-h-[44px]"
                  >
                    {t('templates.testOnDisplayBtn')}
                  </Button>

                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busyAction}
                    iconLeft={<Copy className="h-4 w-4" />}
                    onClick={() => void handleDuplicate(draft.id)}
                    className="min-h-[44px]"
                  >
                    {t('templates.duplicateBtn')}
                  </Button>

                  {/* Discreet Secondary "Datei & Experten" Dropdown */}
                  <div ref={expertMenuRef} className="relative">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-expanded={expertMenuOpen}
                      iconLeft={<FolderCog className="h-4 w-4" />}
                      iconRight={<ChevronDown className="h-3.5 w-3.5" />}
                      onClick={() => setExpertMenuOpen((v) => !v)}
                      className="min-h-[44px]"
                    >
                      {t('templates.expertMenuBtn')}
                    </Button>

                    {expertMenuOpen && (
                      <div className="absolute right-0 z-30 mt-2 w-64 space-y-1 rounded-[16px] border-[1.5px] border-[var(--border-strong)] bg-[var(--bg-card)] p-2 shadow-[var(--shadow-modal)]">
                        <a
                          href={getTemplateExportUrl(draft.id)}
                          download={`${draft.id}.json`}
                          onClick={() => setExpertMenuOpen(false)}
                          className="flex min-h-[44px] w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-sm font-bold text-[var(--ink-primary)] transition hover:bg-[var(--bg-card-sub)]"
                        >
                          <Download className="h-4 w-4 shrink-0 text-[var(--brand-petrol)]" />
                          <span>{t('templates.exportFileBtn')}</span>
                        </a>

                        <button
                          type="button"
                          onClick={() => {
                            setExpertMenuOpen(false);
                            fileInputRef.current?.click();
                          }}
                          className="flex min-h-[44px] w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-sm font-bold text-[var(--ink-primary)] transition hover:bg-[var(--bg-card-sub)]"
                        >
                          <Upload className="h-4 w-4 shrink-0 text-[var(--brand-petrol)]" />
                          <span>{t('templates.importFileBtn')}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setExpertMenuOpen(false);
                            openJsonModal();
                          }}
                          className="flex min-h-[44px] w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-sm font-bold text-[var(--ink-primary)] transition hover:bg-[var(--bg-card-sub)]"
                        >
                          <Code2 className="h-4 w-4 shrink-0 text-[var(--ink-secondary)]" />
                          <span>{t('templates.jsonCodeBtn')}</span>
                        </button>

                        {editingTemplate?.filePath && (
                          <div className="border-t border-[var(--border-hairline)] px-3 pt-2 pb-1 font-mono text-[11px] font-medium break-all text-[var(--ink-muted)]">
                            {t('templates.filePathLabel', {
                              path: getFileBasename(editingTemplate.filePath),
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {!canDeleteTemplate ? (
                    <span className="px-2 text-xs font-semibold text-[var(--ink-muted)]">
                      {t('templates.lastTemplateHint')}
                    </span>
                  ) : (
                    editingTemplate && (
                      <Button
                        variant="danger-soft"
                        size="sm"
                        iconLeft={<Trash2 className="h-4 w-4" />}
                        onClick={() =>
                          setPendingDelete({
                            kind: 'template',
                            template: editingTemplate,
                            inUseDates: null,
                            busy: false,
                            error: null,
                          })
                        }
                        className="min-h-[44px]"
                      >
                        {t('templates.deleteBtn')}
                      </Button>
                    )
                  )}
                </div>
              </div>

              {/* Template Name & Description */}
              <div className="grid gap-3.5 border-t border-[var(--border-hairline)] pt-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
                <FormField label={t('templates.metaNameLabel')} htmlFor="template-meta-name">
                  <TextInput
                    id="template-meta-name"
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    className="font-display text-[18px] font-semibold"
                  />
                </FormField>
                <FormField label={t('templates.metaDescLabel')} htmlFor="template-meta-desc">
                  <TextInput
                    id="template-meta-desc"
                    value={draft.description}
                    placeholder={t('templates.metaDescPlaceholder')}
                    onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  />
                </FormField>
              </div>
            </Card>

            {/* Unresolved Issues Warning Banner */}
            {hasUnresolvedIssues && editingTemplate && (
              <NoticeBanner
                tone="warning"
                title={t('templates.unresolvedBannerTitle')}
                action={
                  <Button
                    variant="warm"
                    size="sm"
                    iconLeft={<Sparkles className="h-4 w-4" />}
                    onClick={() => openResolveModalForTemplate(editingTemplate)}
                  >
                    {t('templates.resolveNowBtn')}
                  </Button>
                }
              >
                {t('templates.unresolvedBannerDesc', {
                  duties: unresolvedMissingDuties.length,
                  symbols: unresolvedMissingSymbols.length,
                })}
              </NoticeBanner>
            )}

            {/* Sticky Dirty Save / Status Bar */}
            {(isDirty || toastMsg || errorMsg) && (
              <div className="sticky top-3 z-20">
                <NoticeBanner
                  tone={errorMsg ? 'danger' : toastMsg && !isDirty ? 'success' : 'warning'}
                  className="shadow-[var(--shadow-card)]"
                  title={
                    !errorMsg && !(toastMsg && !isDirty)
                      ? t('templates.unsavedChanges')
                      : undefined
                  }
                  action={
                    isDirty ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={saving}
                          iconLeft={<RotateCcw className="h-4 w-4" />}
                          onClick={handleDiscard}
                        >
                          {t('templates.discardBtn')}
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          loading={saving}
                          iconLeft={<Save className="h-4 w-4" />}
                          onClick={() => void handleSaveDraft(false)}
                        >
                          {saving ? t('templates.savingBtn') : t('templates.saveChangesBtn')}
                        </Button>
                      </div>
                    ) : undefined
                  }
                >
                  {errorMsg ? (
                    errorMsg
                  ) : toastMsg && !isDirty ? (
                    toastMsg
                  ) : isUsedToday ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                      <Sparkles className="h-3.5 w-3.5 shrink-0" />
                      <span>{t('templates.liveRolloutHint')}</span>
                    </span>
                  ) : null}
                </NoticeBanner>
              </div>
            )}

            {/* Live "So läuft Heute planen ab" Wizard-Flow Preview Strip */}
            {(() => {
              const skippedFixedCount = draft.slots.filter(
                (s) => s.fillMode === 'fixed'
              ).length;
              return (
                <Card variant="well" padding="sm" className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold tracking-[0.06em] text-[var(--ink-secondary)] uppercase">
                      <Sparkles className="h-3.5 w-3.5 text-[var(--accent-honey)]" />
                      <span>{t('templates.wizardPreviewTitle')}</span>
                    </span>
                    {skippedFixedCount > 0 && (
                      <span className="rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-card)] px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--ink-secondary)]">
                        {skippedFixedCount === 1
                          ? t('templates.wizardPreviewSkippedFixedOne')
                          : t('templates.wizardPreviewSkippedFixedMany', {
                              count: skippedFixedCount,
                            })}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {wizardStepsPreview.map((step, idx) => {
                      let label = '';
                      if (step.kind === 'attendance_staff') {
                        label = t('templates.wizardPreviewStepAttendanceStaff');
                      } else if (step.kind === 'attendance_clients') {
                        label = t('templates.wizardPreviewStepAttendanceClients');
                      } else if (step.kind === 'special_appointments') {
                        label = t('templates.wizardPreviewStepAppointments');
                      } else if (step.kind === 'review') {
                        label = t('templates.wizardPreviewStepReview');
                      } else if (step.kind === 'slot') {
                        label = step.slot.startTime
                          ? `${step.slot.startTime} ${step.slot.title}`
                          : step.slot.title;
                      }
                      const isReview = step.kind === 'review';
                      return (
                        <div key={step.id} className="inline-flex items-center gap-1.5">
                          {idx > 0 && (
                            <ArrowRight
                              className="h-3 w-3 shrink-0 text-[var(--ink-muted)]"
                              aria-hidden="true"
                            />
                          )}
                          <span
                            className={`rounded-[8px] border px-2.5 py-1 text-xs font-bold ${
                              isReview
                                ? 'border-[var(--sem-success-border)] bg-[var(--sem-success-soft)] text-[var(--sem-success-deep)]'
                                : step.kind === 'slot'
                                  ? 'border-[var(--brand-petrol-border)] bg-[var(--bg-card)] text-[var(--brand-petrol-deep)]'
                                  : 'border-[var(--border-default)] bg-[var(--bg-card)] text-[var(--ink-primary)]'
                            }`}
                          >
                            {label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </Card>
              );
            })()}

            {/* 2 Large, Tablet-Friendly Category Segmented Tabs (min-h-[48px]) */}
            <SegmentedTabs
              options={editorTabOptions}
              value={activeTab}
              onChange={setActiveTab}
              fullWidth
              ariaLabel={t('templates.pageTitle')}
              className="[&>button]:min-h-[48px]"
            />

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
                    <Card variant="paper" padding="md" className="sm:p-6">
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex items-start gap-3.5">
                          <span
                            aria-hidden="true"
                            className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border-[1.5px] ${ICON_TONE_CLASSES.petrol}`}
                          >
                            <CalendarClock className="h-5 w-5" />
                          </span>
                          <div className="space-y-0.5">
                            <div className="font-display text-[19px] font-semibold leading-snug tracking-[-0.01em] text-[var(--ink-primary)]">
                              {t('templates.metaSpecialAppts')}
                            </div>
                            <p className="text-[14px] font-medium text-[var(--ink-secondary)]">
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
                          className={`relative inline-flex min-h-[44px] w-16 shrink-0 cursor-pointer items-center rounded-full border-2 p-1 transition-colors focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)] focus-visible:outline-none ${
                            draft.enableSpecialAppointments
                              ? 'border-[var(--brand-petrol-deep)] bg-[var(--brand-petrol)]'
                              : 'border-[var(--border-strong)] bg-[var(--bg-well)]'
                          }`}
                        >
                          <span
                            className={`inline-block h-7 w-7 rounded-full bg-[#FFFDF8] shadow-sm transition-transform ${
                              draft.enableSpecialAppointments ? 'translate-x-7' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>

                      {draft.enableSpecialAppointments && (
                        <div className="mt-4 border-t border-[var(--border-hairline)] pt-4">
                          <FormField
                            label={t('templates.specialApptsPickerCategoryLabel')}
                            htmlFor="special-appts-picker-cat"
                            className="sm:max-w-md"
                          >
                            <SelectField
                              id="special-appts-picker-cat"
                              value={draft.specialAppointmentsPickerCategory ?? ''}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  specialAppointmentsPickerCategory: e.target.value || null,
                                })
                              }
                            >
                              <option value="">{t('symbolPicker.allOverviewOption')}</option>
                              {availablePickerCategories.map((cat) => (
                                <option key={cat} value={cat}>
                                  {t('symbolPicker.directCategoryPrefix')}{' '}
                                  {t(`symbolPicker.categories.${cat}`, cat)}
                                </option>
                              ))}
                            </SelectField>
                          </FormField>
                        </div>
                      )}
                    </Card>

                    {/* Realistic-Scale 15-Minute Timeline Card */}
                    <Card variant="paper" padding="md" className="space-y-5 sm:p-6">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <h2 className="font-display text-[21px] font-semibold leading-tight tracking-[-0.01em] text-[var(--ink-primary)]">
                            {t('templates.boardChronologyTitle')}
                          </h2>
                          <p className="text-[14px] font-medium text-[var(--ink-secondary)]">
                            {t('templates.boardChronologySubtitle')}
                          </p>
                          {chronologyMode === 'timeline' && timedChronologySlots.length > 0 && (
                            <p className="text-[12.5px] font-medium text-[var(--ink-muted)]">
                              {t('templates.timelineHint')}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <SegmentedTabs
                            options={[
                              {
                                value: 'timeline',
                                label: t('templates.modeTimeline'),
                                icon: <CalendarClock className="h-4 w-4" />,
                              },
                              {
                                value: 'list',
                                label: t('templates.modeList'),
                                icon: <List className="h-4 w-4" />,
                              },
                            ]}
                            value={chronologyMode}
                            onChange={setChronologyMode}
                            size="md"
                            ariaLabel={t('templates.boardChronologyTitle')}
                          />

                          {chronologyMode === 'timeline' && highDetailScale && (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => setHighDetailScale(false)}
                            >
                              {t('templates.sub15ResetScaleBtn')}
                            </Button>
                          )}

                          {chronologyMode === 'timeline' && (
                            <label className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-[12px] border-[1.5px] border-[#D7CCB7] bg-[var(--bg-well)] px-3 py-1.5 text-xs font-bold text-[var(--ink-secondary)]">
                              <span>{t('templates.timelineStepLabel')}</span>
                              <SelectField
                                value={safeStepMin}
                                onChange={(e) => setTimelineStepMin(Number(e.target.value))}
                                className="font-mono tabular-nums !min-h-[44px] !w-auto cursor-pointer !rounded-[9px] !px-2.5 !py-1 !text-[13.5px] font-semibold"
                              >
                                {TIMELINE_STEP_OPTIONS.map((stepOpt) => (
                                  <option key={stepOpt} value={stepOpt}>
                                    {t(`templates.timelineSteps.${stepOpt}`)}
                                  </option>
                                ))}
                              </SelectField>
                            </label>
                          )}
                        </div>
                      </div>

                      {chronologyMode === 'list' ? (
                        /* Calm Chronological List Overview Mode */
                        <div className="space-y-3">
                          {timedChronologySlots.length === 0 ? (
                            <Card
                              variant="dashed"
                              padding="md"
                              className="p-8 text-center text-sm font-medium text-[var(--ink-muted)]"
                            >
                              {t('templates.listEmptyHint')}
                            </Card>
                          ) : (
                            timedChronologySlots
                              .slice()
                              .sort(
                                (a, b) =>
                                  (parseTimeToMinutes(a.startTime) ?? 0) -
                                  (parseTimeToMinutes(b.startTime) ?? 0)
                              )
                              .map((slot) => {
                                const meta = getSlotVisualMeta(slot.slotType);
                                const TypeIcon = meta.Icon;
                                const duty = slot.dutyId
                                  ? dutiesById.get(slot.dutyId)
                                  : undefined;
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
                                const timeBadge = slot.endTime
                                  ? `${slot.startTime} – ${slot.endTime}`
                                  : slot.startTime;

                                return (
                                  <div
                                    key={slot.id}
                                    className="flex items-stretch gap-2.5 sm:gap-3"
                                  >
                                    <Card
                                      variant="paper"
                                      padding="sm"
                                      role="button"
                                      tabIndex={0}
                                      onClick={() => openEditSlotModal(slot)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                          e.preventDefault();
                                          openEditSlotModal(slot);
                                        }
                                      }}
                                      className="flex min-w-0 flex-1 cursor-pointer flex-wrap items-center justify-between gap-3 transition-[border-color] hover:border-[var(--brand-petrol)] focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)] focus-visible:outline-none sm:p-4"
                                    >
                                      <div className="flex min-w-0 flex-1 items-center gap-3.5">
                                        <div
                                          className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-[12px] border-[1.5px] p-1.5 shadow-[var(--shadow-tile)] ${
                                            sym
                                              ? 'border-[var(--border-default)] bg-[#FFFFFF]'
                                              : `${meta.border} ${meta.bg}`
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
                                              className={`h-7 w-7 ${meta.iconColor}`}
                                            />
                                          )}
                                        </div>

                                        <div className="min-w-0 flex-1 space-y-1.5">
                                          <div className="flex flex-wrap items-center gap-2">
                                            {timeBadge && (
                                              <span className="inline-flex items-center gap-1 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-card-sub)] px-2.5 py-0.5 font-mono text-xs font-bold text-[var(--ink-primary)] tabular-nums">
                                                <Clock className="h-3 w-3 text-[var(--brand-petrol)]" />
                                                <span>{timeBadge}</span>
                                              </span>
                                            )}
                                            <span className="font-display truncate text-[18px] font-semibold leading-snug text-[var(--ink-primary)]">
                                              {slot.title}
                                            </span>
                                          </div>

                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <span
                                              className={`rounded-[7px] px-2 py-0.5 text-[11px] font-bold ${meta.badgeClass}`}
                                            >
                                              {t(typeLabelKey)}
                                            </span>
                                            <span
                                              className={`rounded-[7px] border px-2 py-0.5 text-[11px] font-semibold ${
                                                slot.fillMode === 'prompt_daily'
                                                  ? 'border-transparent bg-[var(--sem-success)] text-[#FFFDF8]'
                                                  : 'border-[var(--border-default)] bg-[var(--bg-well)] text-[var(--ink-secondary)]'
                                              }`}
                                            >
                                              {slot.fillMode === 'prompt_daily'
                                                ? t('templates.fillPromptDailyShort')
                                                : t('templates.fillFixedShort')}
                                            </span>
                                            {slot.slotType === 'activity' &&
                                              slot.allowAlternative && (
                                                <span className="inline-flex items-center gap-1 rounded-[7px] border border-[var(--brand-petrol-border)] bg-[var(--brand-petrol-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--brand-petrol-deep)]">
                                                  <CloudRain className="h-3 w-3" />
                                                  {t('templates.allowAltBadge')}
                                                </span>
                                              )}
                                            {hasMissingDuty && (
                                              <span className="inline-flex items-center gap-1 rounded-[7px] border border-[var(--sem-warning-border)] bg-[var(--sem-warning-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--sem-warning-deep)]">
                                                <AlertTriangle className="h-3 w-3" />
                                                {t('templates.unresolvedDutyBadge')}
                                              </span>
                                            )}
                                            {hasMissingSymbol && (
                                              <span className="inline-flex items-center gap-1 rounded-[7px] border border-[var(--sem-warning-border)] bg-[var(--sem-warning-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--sem-warning-deep)]">
                                                <AlertTriangle className="h-3 w-3" />
                                                {t('templates.unresolvedSymbolBadge')}
                                              </span>
                                            )}
                                            {(slot.tags ?? []).map((tag) => (
                                              <span
                                                key={tag}
                                                className="inline-flex items-center gap-0.5 rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-card-sub)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ink-secondary)]"
                                              >
                                                <Hash className="h-2.5 w-2.5" />
                                                {formatSlotTagLabel(tag)}
                                              </span>
                                            ))}
                                          </div>
                                        </div>
                                      </div>
                                    </Card>

                                    <Button
                                      variant="secondary"
                                      onClick={() => handleDuplicateSlot(slot)}
                                      aria-label={`${t('templates.duplicateSlotBtn')}: ${slot.title}`}
                                      title={t('templates.duplicateSlotBtn')}
                                      iconLeft={<Copy className="h-4.5 w-4.5" />}
                                      className="w-12 shrink-0 self-stretch rounded-[16px] !px-0 sm:w-14"
                                    />

                                    <Button
                                      variant="primary"
                                      onClick={() => openEditSlotModal(slot)}
                                      aria-label={t('templates.editItemAria', {
                                        title: slot.title,
                                      })}
                                      title={t('templates.editTemplateBtn')}
                                      iconLeft={<Pencil className="h-5 w-5" />}
                                      className="w-14 shrink-0 self-stretch rounded-[16px] !px-0 sm:w-16"
                                    />

                                    <Button
                                      variant="danger-soft"
                                      onClick={() =>
                                        setPendingDelete({ kind: 'slot', slot })
                                      }
                                      aria-label={`${t('common.delete')}: ${slot.title}`}
                                      title={t('common.delete')}
                                      iconLeft={<Trash2 className="h-5 w-5" />}
                                      className="w-14 shrink-0 self-stretch rounded-[16px] !px-0 sm:w-16"
                                    />
                                  </div>
                                );
                              })
                          )}
                        </div>
                      ) : (
                        <>
                      {/* Floating Bottom Sub-15-Min Zoom Suggestion Toast */}
                      <FloatingToast
                        open={
                          sub15Slots.length > 0 && !highDetailScale && !sub15WarningDismissed
                        }
                        icon={<AlertTriangle className="h-5 w-5" />}
                        message={
                          <div className="space-y-0.5">
                            <div className="font-bold text-[#FFFDF8]">
                              {t('templates.sub15WarningTitle')}
                            </div>
                            <div className="text-[12.5px] text-[#DED5C7]">
                              {t('templates.sub15WarningDesc')}
                            </div>
                          </div>
                        }
                        actionLabel={t('templates.sub15IncreaseScaleBtn')}
                        onAction={() => setHighDetailScale(true)}
                        onClose={() => setSub15WarningDismissed(true)}
                        closeLabel={t('common.close')}
                      />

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
                                      className={`font-mono tabular-nums absolute right-6 -translate-y-1/2 text-right ${layoutTransitionClass} ${
                                        isHour
                                          ? 'text-xs font-semibold text-[var(--ink-primary)] sm:text-[13px]'
                                          : isHalf
                                            ? 'text-[11px] font-medium text-[var(--ink-secondary)] sm:text-xs'
                                            : 'text-[10.5px] font-medium text-[var(--ink-muted)]'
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
                                        ? 'h-0.5 w-3.5 bg-[var(--ink-secondary)]'
                                        : isHalf
                                          ? 'h-0.5 w-2.5 bg-[var(--border-strong)]'
                                          : isQuarter
                                            ? 'h-px w-2 bg-[var(--border-default)]'
                                            : 'h-px w-1.5 bg-[var(--border-hairline)]'
                                    }`}
                                  />
                                </div>
                              );
                            })}

                            {/* Continuous Vertical Rail */}
                            <div className="absolute top-0 right-1.5 bottom-0 w-1 rounded-full bg-[var(--border-strong)]" />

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
                                    className={`pointer-events-none absolute right-0.5 z-20 flex w-3 flex-col items-center justify-between rounded-full bg-[var(--brand-petrol)] py-0.5 shadow-sm ${layoutTransitionClass}`}
                                  >
                                    <span className="-mx-1 h-1.5 w-3 rounded-full bg-[var(--brand-petrol-deep)]" />
                                    <span className="-mx-1 h-1.5 w-3 rounded-full bg-[var(--brand-petrol-deep)]" />
                                  </div>
                                );
                              }

                              return (
                                <div
                                  key={`rail-${entry.item.id}`}
                                  style={{ top: topPx, height: spanPx }}
                                  className={`pointer-events-none absolute right-1 z-10 w-2 rounded-full opacity-65 ${meta.dotColor} ${layoutTransitionClass}`}
                                />
                              );
                            })}
                          </div>

                          {/* Right Timeline Canvas — L0 Dotted Magnetic Board */}
                          <div
                            className={`bg-magnet-dots box-content relative min-w-0 flex-1 overflow-hidden rounded-[16px] border-[1.5px] border-[var(--border-default)] ${layoutTransitionClass}`}
                            style={{ height: canvasHeightPx }}
                          >
                            {/* Visual Highlight for Expanded Top Buffer Zone */}
                            {topExpandedPx > 0 && (
                              <div
                                style={{ top: 0, height: topExpandedPx }}
                                className="pointer-events-none absolute inset-x-0 z-0 flex items-start justify-end border-b-2 border-dashed border-[var(--brand-petrol-border)] bg-[var(--brand-petrol-soft)]/75 p-2"
                              >
                                <span className="rounded-[8px] border border-[var(--brand-petrol-border)] bg-[var(--bg-card)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--brand-petrol-deep)]">
                                  {t('templates.timelineRangeExpanded')}
                                </span>
                              </div>
                            )}

                            {/* Visual Highlight for Expanded Bottom Buffer Zone */}
                            {bottomExpandedPx > 0 && (
                              <div
                                style={{ top: bottomExpandedTopPx, height: bottomExpandedPx }}
                                className="pointer-events-none absolute inset-x-0 z-0 flex items-end justify-end border-t-2 border-dashed border-[var(--brand-petrol-border)] bg-[var(--brand-petrol-soft)]/75 p-2"
                              >
                                <span className="rounded-[8px] border border-[var(--brand-petrol-border)] bg-[var(--bg-card)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--brand-petrol-deep)]">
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
                                  ? 'border-t border-[var(--border-strong)]/80'
                                  : mod === 30
                                    ? 'border-t border-dashed border-[var(--border-default)]'
                                    : mod === 15 || mod === 45
                                      ? 'border-t border-[var(--border-hairline)]'
                                      : 'border-t border-[var(--border-hairline)]/60';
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
                                <Button
                                  variant="dashed"
                                  size="lg"
                                  iconLeft={<Plus className="h-5 w-5" />}
                                  onClick={() => setAddModalSection('chronology')}
                                  className="min-h-[56px] bg-[var(--bg-card)]/95 shadow-[var(--shadow-card)]"
                                >
                                  {t('templates.emptyTimelineAddBtn')}
                                </Button>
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
                                  {/* Main Magnettafel Laminated Slot Card with Left Drag Grip + Top/Bottom Pull Resizers */}
                                  <div
                                    className={`relative flex min-w-0 flex-1 items-stretch overflow-hidden rounded-[14px] border-[1.5px] bg-[#FFFDF8] transition-[border-color,box-shadow] ${
                                      isDraggingThis
                                        ? 'border-[var(--brand-petrol)] shadow-[var(--shadow-modal)] ring-2 ring-[var(--brand-petrol)]/30'
                                        : 'border-[var(--border-default)] shadow-[var(--shadow-card)] hover:border-[var(--brand-petrol)]'
                                    }`}
                                  >
                                    {/* Top-Edge Pull Resizer */}
                                    <div
                                      aria-label={t('templates.dragToResizeTop')}
                                      title={`${t('templates.dragToResizeTop')} (${liveTimeLabel})`}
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
                                      className={`absolute inset-x-0 top-0 z-10 flex cursor-ns-resize items-center justify-center bg-transparent transition select-none hover:bg-[var(--brand-petrol-soft)]/80 ${
                                        veryShort ? 'h-2' : 'h-3.5'
                                      }`}
                                    >
                                      <span className="h-0.5 w-8 rounded-full bg-[var(--border-strong)]" />
                                    </div>

                                    {/* Left Tactile Drag Grip Strip (Move) */}
                                    <div
                                      aria-label={t('templates.dragToMove')}
                                      title={`${t('templates.dragToMove')} (${liveTimeLabel})`}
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
                                      className="relative z-10 flex min-w-[34px] shrink-0 cursor-grab items-center justify-center border-r border-[var(--border-hairline)] bg-[var(--bg-well)]/80 text-[var(--ink-muted)] transition select-none hover:bg-[var(--brand-petrol-soft)] hover:text-[var(--brand-petrol)] active:cursor-grabbing sm:min-w-[40px]"
                                    >
                                      <GripVertical className="h-5 w-5" />
                                    </div>

                                    {/* Clickable Card Body */}
                                    <div
                                      role="button"
                                      tabIndex={0}
                                      onClick={() => {
                                        if (timelineDrag) return;
                                        openEditSlotModal(slot);
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                          e.preventDefault();
                                          openEditSlotModal(slot);
                                        }
                                      }}
                                      className={`flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 px-2.5 sm:gap-3 sm:px-4 ${
                                        veryShort ? 'py-1.5' : 'py-3.5'
                                      }`}
                                    >
                                      <div
                                        className={`flex shrink-0 items-center justify-center rounded-[10px] border-[1.5px] p-1 shadow-[var(--shadow-tile)] ${
                                          sym
                                            ? 'border-[var(--border-default)] bg-[#FFFFFF]'
                                            : `${meta.border} ${meta.bg}`
                                        } ${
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
                                          veryShort ? 'space-y-0' : 'space-y-1'
                                        }`}
                                      >
                                        <div
                                          className={`truncate font-bold text-[var(--ink-primary)] ${
                                            veryShort
                                              ? 'text-xs leading-tight sm:text-sm'
                                              : compact
                                                ? 'text-sm sm:text-base'
                                                : 'text-base sm:text-[17px]'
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
                                            className={`shrink-0 rounded-[7px] px-2 font-bold ${meta.badgeClass} ${
                                              veryShort ? 'py-0 text-[10px]' : 'py-0.5 text-[11px]'
                                            }`}
                                          >
                                            {t(typeLabelKey)}
                                          </span>

                                          <span
                                            className={`shrink-0 rounded-[7px] border px-2 font-semibold ${
                                              veryShort ? 'py-0 text-[10px]' : 'py-0.5 text-[11px]'
                                            } ${
                                            slot.fillMode === 'prompt_daily'
                                              ? 'border-transparent bg-[var(--sem-success)] text-[#FFFDF8]'
                                              : 'border-[var(--border-default)] bg-[var(--bg-well)] text-[var(--ink-secondary)]'
                                            }`}
                                          >
                                            {slot.fillMode === 'prompt_daily'
                                              ? t('templates.fillPromptDailyShort')
                                              : t('templates.fillFixedShort')}
                                          </span>

                                          {!veryShort &&
                                            slot.slotType === 'activity' &&
                                            slot.allowAlternative && (
                                              <span className="inline-flex shrink-0 items-center gap-1 rounded-[7px] border border-[var(--brand-petrol-border)] bg-[var(--brand-petrol-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--brand-petrol-deep)]">
                                                <CloudRain className="h-3 w-3" />
                                                {t('templates.allowAltBadge')}
                                              </span>
                                            )}

                                          {hasMissingDuty && (
                                            <span className="inline-flex shrink-0 items-center gap-1 rounded-[7px] border border-[var(--sem-warning-border)] bg-[var(--sem-warning-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--sem-warning-deep)]">
                                              <AlertTriangle className="h-3 w-3" />
                                              {t('templates.unresolvedDutyBadge')}
                                            </span>
                                          )}

                                          {hasMissingSymbol && (
                                            <span className="inline-flex shrink-0 items-center gap-1 rounded-[7px] border border-[var(--sem-warning-border)] bg-[var(--sem-warning-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--sem-warning-deep)]">
                                              <AlertTriangle className="h-3 w-3" />
                                              {t('templates.unresolvedSymbolBadge')}
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                    </div>

                                    {/* Floating Live Time Badge During Drag / Resize */}
                                    {isDraggingThis && (
                                      <span className="font-mono tabular-nums pointer-events-none absolute top-2 right-2 z-20 rounded-[8px] bg-[var(--brand-petrol)] px-2 py-0.5 text-xs font-semibold text-[#FFFDF8] shadow-sm">
                                        {liveTimeLabel}
                                      </span>
                                    )}

                                    {/* Bottom-Edge Pull Resizer */}
                                    <div
                                      aria-label={t('templates.dragToResizeBottom')}
                                      title={`${t('templates.dragToResizeBottom')} (${liveTimeLabel})`}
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
                                      className={`absolute inset-x-0 bottom-0 z-10 flex cursor-ns-resize items-center justify-center bg-transparent transition select-none hover:bg-[var(--brand-petrol-soft)]/80 ${
                                        veryShort ? 'h-2' : 'h-3.5'
                                      }`}
                                    >
                                      <span className="h-0.5 w-8 rounded-full bg-[var(--border-strong)]" />
                                    </div>
                                  </div>

                                  {/* External Equal-Height Primary Edit Button */}
                                  <Button
                                    variant="primary"
                                    onClick={() => openEditSlotModal(slot)}
                                    aria-label={t('templates.editItemAria', { title: slot.title })}
                                    title={t('templates.editTemplateBtn')}
                                    iconLeft={<Pencil className="h-4 w-4 sm:h-5 sm:w-5" />}
                                    className={`${sideBtnWidth} shrink-0 self-stretch !min-h-0 rounded-[14px] !px-0`}
                                  />

                                  {/* External Equal-Height Danger-Soft Trashbin Delete Button */}
                                  <Button
                                    variant="danger-soft"
                                    onClick={() => setPendingDelete({ kind: 'slot', slot })}
                                    aria-label={`${t('common.delete')}: ${slot.title}`}
                                    title={t('common.delete')}
                                    iconLeft={<Trash2 className="h-4 w-4 sm:h-5 sm:w-5" />}
                                    className={`${sideBtnWidth} shrink-0 self-stretch !min-h-0 rounded-[14px] !px-0`}
                                  />
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* Terminating Downward Arrowhead Aligned Under Rail */}
                        <div className="flex items-start gap-2 sm:gap-3">
                          <div className="relative flex w-20 shrink-0 justify-end sm:w-24">
                            <div className="-mr-1 flex flex-col items-center">
                              <div className="h-4 w-1 bg-[var(--border-strong)]" />
                              <svg
                                viewBox="0 0 24 16"
                                className="-mt-0.5 h-4 w-6 text-[var(--border-strong)]"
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
                        </>
                      )}

                      {/* Untimed Chronology Slots Strip (shown in both Timeline & List modes) */}
                      {untimedChronologySlots.length > 0 && (
                        <Card variant="well" padding="sm" className="space-y-3">
                          <div className="text-[11.5px] font-extrabold tracking-[0.08em] text-[var(--ink-secondary)] uppercase">
                            {t('templates.untimedSlots', {
                              count: untimedChronologySlots.length,
                            })}
                          </div>
                          <div className="space-y-2.5">
                            {untimedChronologySlots.map((slot, idx) => {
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
                                  <Card
                                    variant="paper"
                                    padding="none"
                                    className="flex min-w-0 flex-1 items-center justify-between gap-3 rounded-[14px] p-3.5 transition-[border-color] hover:border-[var(--brand-petrol)]"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => openEditSlotModal(slot)}
                                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-[8px] text-left focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)] focus-visible:outline-none"
                                    >
                                      <div
                                        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-[11px] border-[1.5px] p-1.5 shadow-[var(--shadow-tile)] ${
                                          sym
                                            ? 'border-[var(--border-default)] bg-[#FFFFFF]'
                                            : `${meta.border} ${meta.bg}`
                                        }`}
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
                                      <div className="min-w-0 flex-1 space-y-1">
                                        <div className="truncate text-base font-bold text-[var(--ink-primary)]">
                                          {slot.title}
                                        </div>
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <span
                                            className={`inline-block rounded-[7px] px-2 py-0.5 text-[11px] font-bold ${meta.badgeClass}`}
                                          >
                                            {t(`templates.slotTypes.${slot.slotType}`)}
                                          </span>
                                          <span
                                            className={`rounded-[7px] border px-2 py-0.5 text-[11px] font-semibold ${
                                              slot.fillMode === 'prompt_daily'
                                                ? 'border-transparent bg-[var(--sem-success)] text-[#FFFDF8]'
                                                : 'border-[var(--border-default)] bg-[var(--bg-well)] text-[var(--ink-secondary)]'
                                            }`}
                                          >
                                            {slot.fillMode === 'prompt_daily'
                                              ? t('templates.fillPromptDailyShort')
                                              : t('templates.fillFixedShort')}
                                          </span>
                                          {(slot.tags ?? []).map((tag) => (
                                            <span
                                              key={tag}
                                              className="inline-flex items-center gap-0.5 rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-card-sub)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ink-secondary)]"
                                            >
                                              <Hash className="h-2.5 w-2.5" />
                                              {tag}
                                            </span>
                                          ))}
                                        </div>
                                      </div>
                                    </button>

                                    <div className="flex shrink-0 items-center gap-1.5">
                                      <Button
                                        variant="secondary"
                                        size="sm"
                                        disabled={idx === 0}
                                        onClick={() => moveUntimedChronologySlot(slot.id, -1)}
                                        aria-label={t('templates.moveUp')}
                                        iconLeft={<ArrowUp className="h-4 w-4" />}
                                        className="min-h-[44px] min-w-[44px] !px-0"
                                      />
                                      <Button
                                        variant="secondary"
                                        size="sm"
                                        disabled={idx === untimedChronologySlots.length - 1}
                                        onClick={() => moveUntimedChronologySlot(slot.id, 1)}
                                        aria-label={t('templates.moveDown')}
                                        iconLeft={<ArrowDown className="h-4 w-4" />}
                                        className="min-h-[44px] min-w-[44px] !px-0"
                                      />
                                    </div>
                                  </Card>

                                  <Button
                                    variant="secondary"
                                    onClick={() => handleDuplicateSlot(slot)}
                                    aria-label={`${t('templates.duplicateSlotBtn')}: ${slot.title}`}
                                    title={t('templates.duplicateSlotBtn')}
                                    iconLeft={<Copy className="h-4.5 w-4.5" />}
                                    className="w-12 shrink-0 self-stretch rounded-[14px] !px-0 sm:w-14"
                                  />

                                  <Button
                                    variant="primary"
                                    onClick={() => openEditSlotModal(slot)}
                                    aria-label={t('templates.editItemAria', { title: slot.title })}
                                    title={t('templates.editTemplateBtn')}
                                    iconLeft={<Pencil className="h-5 w-5" />}
                                    className="w-12 shrink-0 self-stretch rounded-[14px] !px-0 sm:w-14"
                                  />

                                  <Button
                                    variant="danger-soft"
                                    onClick={() => setPendingDelete({ kind: 'slot', slot })}
                                    aria-label={`${t('common.delete')}: ${slot.title}`}
                                    title={t('common.delete')}
                                    iconLeft={<Trash2 className="h-5 w-5" />}
                                    className="w-12 shrink-0 self-stretch rounded-[14px] !px-0 sm:w-14"
                                  />
                                </div>
                              );
                            })}
                          </div>
                        </Card>
                      )}

                      <Button
                        variant="dashed"
                        fullWidth
                        size="lg"
                        iconLeft={<Plus className="h-5 w-5" />}
                        onClick={() => setAddModalSection('chronology')}
                        className="min-h-[56px]"
                      >
                        {t('templates.addChronologySlotBtn').replace(/^\+\s*/, '')}
                      </Button>
                    </Card>
                  </section>
                );
              })()}

            {/* Tab 2: Ganztags-Infos & Dienste (Single-Column Layout with External Edit + Danger-Soft Delete) */}
            {activeTab === 'plan_info' && (
              <Card variant="paper" padding="md" className="space-y-4 sm:p-6">
                <div>
                  <h2 className="font-display text-[21px] font-semibold leading-tight tracking-[-0.01em] text-[var(--ink-primary)]">
                    {t('templates.boardPlanInfoTitle')}
                  </h2>
                  <p className="mt-1 text-[14px] font-medium text-[var(--ink-secondary)]">
                    {t('templates.boardPlanInfoSubtitle')}
                  </p>
                </div>

                {planInfoSlots.length === 0 ? (
                  <Card
                    variant="dashed"
                    padding="md"
                    className="p-10 text-center text-sm font-medium text-[var(--ink-muted)]"
                  >
                    {t('templates.emptyPlanInfoHint')}
                  </Card>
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
                          <Card
                            variant="paper"
                            padding="sm"
                            className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-4 transition-[border-color] hover:border-[var(--brand-petrol)]"
                          >
                            <button
                              type="button"
                              onClick={() => openEditSlotModal(slot)}
                              className="flex min-w-0 flex-1 cursor-pointer items-center gap-4 rounded-[10px] text-left focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)] focus-visible:outline-none"
                            >
                              <div
                                className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-[12px] border-[1.5px] p-2 shadow-[var(--shadow-tile)] sm:h-[72px] sm:w-[72px] ${
                                  sym
                                    ? 'border-[var(--border-default)] bg-[#FFFFFF]'
                                    : `${meta.border} ${meta.bg}`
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
                                    className={`h-8 w-8 sm:h-9 sm:w-9 ${meta.iconColor}`}
                                  />
                                )}
                              </div>

                              <div className="min-w-0 flex-1 space-y-2">
                                <div className="font-display truncate text-[19px] font-semibold leading-snug tracking-[-0.01em] text-[var(--ink-primary)] sm:text-[20px]">
                                  {slot.title}
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className={`rounded-[8px] px-2.5 py-0.5 text-xs font-bold ${meta.badgeClass}`}
                                  >
                                    {t(`templates.slotTypes.${slot.slotType}`)}
                                  </span>
                                  <span
                                    className={`rounded-[8px] border px-2.5 py-0.5 text-xs font-semibold ${
                                      slot.fillMode === 'prompt_daily'
                                        ? 'border-transparent bg-[var(--sem-success)] text-[#FFFDF8]'
                                        : 'border-[var(--border-default)] bg-[var(--bg-well)] text-[var(--ink-secondary)]'
                                    }`}
                                  >
                                    {slot.fillMode === 'prompt_daily'
                                      ? t('templates.fillPromptDailyShort')
                                      : t('templates.fillFixedShort')}
                                  </span>
                                  {hasMissingDuty && (
                                    <span className="inline-flex items-center gap-1 rounded-[8px] border border-[var(--sem-warning-border)] bg-[var(--sem-warning-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--sem-warning-deep)]">
                                      <AlertTriangle className="h-3 w-3" />
                                      {t('templates.unresolvedDutyBadge')}
                                    </span>
                                  )}
                                  {hasMissingSymbol && (
                                    <span className="inline-flex items-center gap-1 rounded-[8px] border border-[var(--sem-warning-border)] bg-[var(--sem-warning-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--sem-warning-deep)]">
                                      <AlertTriangle className="h-3 w-3" />
                                      {t('templates.unresolvedSymbolBadge')}
                                    </span>
                                  )}
                                  {(slot.tags ?? []).map((tag) => (
                                    <span
                                      key={tag}
                                      className="inline-flex items-center gap-0.5 rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-card-sub)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ink-secondary)]"
                                    >
                                      <Hash className="h-2.5 w-2.5" />
                                      {formatSlotTagLabel(tag)}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            </button>

                            <div className="flex shrink-0 items-center gap-1.5">
                              <Button
                                variant="secondary"
                                size="sm"
                                disabled={idx === 0}
                                onClick={() => moveSlotInSection('plan_info', slot.id, -1)}
                                aria-label={t('templates.moveUp')}
                                iconLeft={<ArrowUp className="h-4 w-4" />}
                                className="min-h-[44px] min-w-[44px] !px-0"
                              />
                              <Button
                                variant="secondary"
                                size="sm"
                                disabled={idx === planInfoSlots.length - 1}
                                onClick={() => moveSlotInSection('plan_info', slot.id, 1)}
                                aria-label={t('templates.moveDown')}
                                iconLeft={<ArrowDown className="h-4 w-4" />}
                                className="min-h-[44px] min-w-[44px] !px-0"
                              />
                            </div>
                          </Card>

                          <Button
                            variant="secondary"
                            onClick={() => handleDuplicateSlot(slot)}
                            aria-label={`${t('templates.duplicateSlotBtn')}: ${slot.title}`}
                            title={t('templates.duplicateSlotBtn')}
                            iconLeft={<Copy className="h-4.5 w-4.5" />}
                            className="w-12 shrink-0 self-stretch rounded-[16px] !px-0 sm:w-14"
                          />

                          <Button
                            variant="primary"
                            onClick={() => openEditSlotModal(slot)}
                            aria-label={t('templates.editItemAria', { title: slot.title })}
                            title={t('templates.editTemplateBtn')}
                            iconLeft={<Pencil className="h-5 w-5" />}
                            className="w-14 shrink-0 self-stretch rounded-[16px] !px-0 sm:w-16"
                          />

                          <Button
                            variant="danger-soft"
                            onClick={() => setPendingDelete({ kind: 'slot', slot })}
                            aria-label={`${t('common.delete')}: ${slot.title}`}
                            title={t('common.delete')}
                            iconLeft={<Trash2 className="h-5 w-5" />}
                            className="w-14 shrink-0 self-stretch rounded-[16px] !px-0 sm:w-16"
                          />
                        </div>
                      );
                    })}
                  </div>
                )}

                <Button
                  variant="dashed"
                  fullWidth
                  size="lg"
                  iconLeft={<Plus className="h-5 w-5" />}
                  onClick={() => setAddModalSection('plan_info')}
                  className="min-h-[56px]"
                >
                  {t('templates.addPlanInfoSlotBtn').replace(/^\+\s*/, '')}
                </Button>
              </Card>
            )}
          </>
        )}
        </main>
      </div>

      {/* 4-Tile Big Visual "Add Slot" Modal */}
      <ModalShell
        open={addModalSection !== null}
        onClose={() => setAddModalSection(null)}
        size="md"
        title={t('templates.addModalTitle')}
        subtitle={t('templates.addModalSubtitle')}
        headerIcon={<Plus className="h-5 w-5" />}
        headerIconTone="petrol"
        closeLabel={t('common.close')}
      >
        {addModalSection && (
          <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
            {(['meal', 'activity', 'duty', 'info'] as SlotType[]).map((slotType) => {
              const meta = getSlotVisualMeta(slotType);
              const TileIcon = meta.Icon;
              const recommended =
                addModalSection === 'plan_info' && (slotType === 'duty' || slotType === 'info');

              return (
                <Card
                  key={slotType}
                  variant="interactive"
                  padding="md"
                  role="button"
                  tabIndex={0}
                  onClick={() => createSlotOfType(addModalSection, slotType)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      createSlotOfType(addModalSection, slotType);
                    }
                  }}
                  className="flex cursor-pointer flex-col items-start gap-3.5 text-left sm:p-6"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span
                      aria-hidden="true"
                      className={`inline-flex h-13 w-13 items-center justify-center rounded-[13px] border-[1.5px] ${ICON_TONE_CLASSES[meta.iconTone]}`}
                    >
                      <TileIcon className="h-7 w-7" />
                    </span>
                    {recommended && (
                      <span className="rounded-[8px] border border-[var(--brand-petrol-border)] bg-[var(--brand-petrol-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--brand-petrol-deep)]">
                        {t('templates.recommendedForSidebar')}
                      </span>
                    )}
                  </div>
                  <div>
                    <div className="font-display text-[19px] font-semibold leading-snug tracking-[-0.01em] text-[var(--ink-primary)]">
                      {t(`templates.addTiles.${slotType}.title`)}
                    </div>
                    <p className="mt-1 text-[13.5px] font-medium leading-[1.45] text-[var(--ink-secondary)]">
                      {t(`templates.addTiles.${slotType}.desc`)}
                    </p>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </ModalShell>

      {/* Buffered Slot Create/Edit Modal (real Cancel, zero orphan slots!) */}
      <ModalShell
        open={slotDraft !== null}
        onClose={closeSlotModal}
        size="md"
        zIndexClass="z-[60]"
        closeOnEscape={!pickerTarget && !pendingDelete}
        title={isNewSlot ? t('templates.addModalTitle') : t('templates.editModalTitle')}
        headerIcon={isNewSlot ? <Plus className="h-5 w-5" /> : <Pencil className="h-5 w-5" />}
        headerIconTone="petrol"
        closeLabel={t('common.close')}
        footer={
          slotDraft ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="secondary" onClick={closeSlotModal}>
                  {t('common.cancel')}
                </Button>
                {!isNewSlot && (
                  <>
                    <Button
                      variant="secondary"
                      iconLeft={<Copy className="h-4 w-4" />}
                      onClick={() => {
                        handleDuplicateSlot(slotDraft);
                        closeSlotModal();
                      }}
                    >
                      {t('templates.duplicateSlotBtn')}
                    </Button>
                    <Button
                      variant="danger-soft"
                      iconLeft={<Trash2 className="h-4 w-4" />}
                      onClick={() => setPendingDelete({ kind: 'slot', slot: slotDraft })}
                    >
                      {t('common.delete')}
                    </Button>
                  </>
                )}
              </div>
              <Button variant="primary" iconLeft={<Check className="h-4 w-4" />} onClick={commitSlotDraft}>
                {isNewSlot ? t('templates.slotModalAddBtn') : t('templates.slotModalApplyBtn')}
              </Button>
            </>
          ) : undefined
        }
      >
        {slotDraft && (
          <div className="space-y-5 p-5 sm:p-6">
            {slotValidationError && (
              <NoticeBanner tone="danger">{slotValidationError}</NoticeBanner>
            )}

            {/* Slot Type Selector */}
            <FormField label={t('templates.slotTypeLabel')}>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {(['meal', 'activity', 'duty', 'info'] as SlotType[]).map((typeOption) => {
                  const meta = getSlotVisualMeta(typeOption);
                  const TypeIcon = meta.Icon;
                  const active = slotDraft.slotType === typeOption;
                  return (
                    <button
                      key={typeOption}
                      type="button"
                      onClick={() =>
                        updateSlotDraft((prev) => {
                          const keepCustomPicker =
                            prev.pickerCategory !== getDefaultSlotPickerCategory(prev.slotType);
                          const nextPicker = keepCustomPicker
                            ? prev.pickerCategory
                            : getDefaultSlotPickerCategory(typeOption);
                          if (typeOption === 'duty') {
                            const duty = duties.find((d) => d.id === prev.dutyId) ?? duties[0];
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
                              typeOption === 'activity' ? prev.alternativePickerCategory : null,
                          };
                        })
                      }
                      className={`flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[11px] border-[1.5px] px-3 py-2 text-left text-xs font-bold transition ${
                        active
                          ? 'border-[var(--brand-petrol)] bg-[var(--brand-petrol-soft)] text-[var(--brand-petrol-deep)] shadow-[0_2px_0_#9EC7D0]'
                          : 'border-[var(--border-default)] bg-[#FFFFFF] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-card-sub)]'
                      }`}
                    >
                      <TypeIcon className={`h-4 w-4 shrink-0 ${meta.iconColor}`} />
                      <span className="leading-snug">{t(`templates.slotTypes.${typeOption}`)}</span>
                    </button>
                  );
                })}
              </div>
            </FormField>

            {/* Title */}
            <FormField label={t('templates.slotTitleLabel')} htmlFor="slot-edit-title" required>
              <TextInput
                id="slot-edit-title"
                value={slotDraft.title}
                onChange={(e) => updateSlotDraft((prev) => ({ ...prev, title: e.target.value }))}
                className="font-bold"
              />
            </FormField>

            {/* Flip Timed <-> All-Day Toggle */}
            <FormField label={t('templates.slotSectionToggleLabel')}>
              <div className="grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() =>
                    updateSlotDraft((prev) => ({
                      ...prev,
                      section: 'chronology',
                      startTime: prev.startTime || cachedSlotTimes.startTime || '10:00',
                      endTime: prev.endTime || cachedSlotTimes.endTime || '11:00',
                    }))
                  }
                  className={`flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[11px] border-[1.5px] px-3 py-2 text-left text-xs font-bold transition ${
                    slotDraft.section === 'chronology'
                      ? 'border-[var(--brand-petrol)] bg-[var(--brand-petrol-soft)] text-[var(--brand-petrol-deep)]'
                      : 'border-[var(--border-default)] bg-[#FFFFFF] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <CalendarClock className="h-4 w-4 shrink-0" />
                  <span>{t('templates.slotSectionTimed')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (slotDraft.section === 'chronology') {
                      setCachedSlotTimes({
                        startTime: slotDraft.startTime ?? null,
                        endTime: slotDraft.endTime ?? null,
                      });
                    }
                    updateSlotDraft((prev) => ({
                      ...prev,
                      section: 'plan_info',
                      startTime: null,
                      endTime: null,
                    }));
                  }}
                  className={`flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[11px] border-[1.5px] px-3 py-2 text-left text-xs font-bold transition ${
                    slotDraft.section === 'plan_info'
                      ? 'border-[var(--brand-petrol)] bg-[var(--brand-petrol-soft)] text-[var(--brand-petrol-deep)]'
                      : 'border-[var(--border-default)] bg-[#FFFFFF] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <ClipboardCheck className="h-4 w-4 shrink-0" />
                  <span>{t('templates.slotSectionAllDay')}</span>
                </button>
              </div>
            </FormField>

            {/* Time Inputs + Quick Duration Chips (Chronology only) */}
            {slotDraft.section === 'chronology' && (
              <div className="space-y-3">
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <FormField label={t('templates.slotStartLabel')} htmlFor="slot-edit-start">
                    <div className="flex items-center gap-1.5">
                      <TimeInput
                        id="slot-edit-start"
                        value={slotDraft.startTime ?? ''}
                        onChange={(e) =>
                          updateSlotDraft((prev) => ({
                            ...prev,
                            startTime: e.target.value || null,
                          }))
                        }
                      />
                      {slotDraft.startTime && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            updateSlotDraft((prev) => ({ ...prev, startTime: null }))
                          }
                          title={t('templates.clearTimeBtn')}
                          aria-label={t('templates.clearTimeBtn')}
                          iconLeft={<RotateCcw className="h-4 w-4" />}
                          className="min-h-[44px] min-w-[44px] shrink-0 !px-0"
                        />
                      )}
                    </div>
                  </FormField>

                  <FormField label={t('templates.slotEndLabel')} htmlFor="slot-edit-end">
                    <div className="flex items-center gap-1.5">
                      <TimeInput
                        id="slot-edit-end"
                        value={slotDraft.endTime ?? ''}
                        onChange={(e) =>
                          updateSlotDraft((prev) => ({
                            ...prev,
                            endTime: e.target.value || null,
                          }))
                        }
                        className={
                          slotValidationError === t('templates.slotValidationEndAfterStart')
                            ? '!border-[var(--sem-danger)] !ring-2 !ring-[var(--sem-danger)]/20'
                            : ''
                        }
                      />
                      {slotDraft.endTime && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            updateSlotDraft((prev) => ({ ...prev, endTime: null }))
                          }
                          title={t('templates.clearTimeBtn')}
                          aria-label={t('templates.clearTimeBtn')}
                          iconLeft={<RotateCcw className="h-4 w-4" />}
                          className="min-h-[44px] min-w-[44px] shrink-0 !px-0"
                        />
                      )}
                    </div>
                  </FormField>
                </div>

                {slotValidationError === t('templates.slotValidationEndAfterStart') && (
                  <p
                    role="alert"
                    className="rounded-[9px] border border-[var(--sem-danger-border)] bg-[var(--sem-danger-soft)] px-3 py-2 text-xs font-bold text-[var(--sem-danger-deep)]"
                  >
                    {slotValidationError}
                  </p>
                )}

                {slotDraft.startTime && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="mr-1 text-[11.5px] font-bold text-[var(--ink-muted)]">
                      {t('templates.slotQuickDurationsLabel')}:
                    </span>
                    {QUICK_DURATION_OPTIONS.map((opt) => (
                      <Button
                        key={opt.minutes}
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          const startMin = parseTimeToMinutes(slotDraft.startTime);
                          if (startMin === null) return;
                          const endMin = Math.min(23 * 60 + 55, startMin + opt.minutes);
                          updateSlotDraft((prev) => ({
                            ...prev,
                            endTime: formatMinutesToTime(endMin),
                          }));
                        }}
                        className="!min-h-[36px] px-2.5 text-xs font-mono tabular-nums"
                      >
                        {opt.label}
                      </Button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Semantic Tags (#tags) */}
            <FormField label={t('templates.slotTagsLabel')}>
              <div className="space-y-2.5">
                <div className="flex flex-wrap gap-1.5">
                  {PRESET_SLOT_TAGS.map((tag) => {
                    const active = (slotDraft.tags ?? []).includes(tag);
                    return (
                      <Button
                        key={tag}
                        size="sm"
                        aria-pressed={active}
                        variant={active ? 'warm' : 'secondary'}
                        onClick={() =>
                          updateSlotDraft((prev) => {
                            const curr = prev.tags ?? [];
                            return {
                              ...prev,
                              tags: active ? curr.filter((x) => x !== tag) : [...curr, tag],
                            };
                          })
                        }
                        className="!min-h-[38px] px-3 text-xs"
                      >
                        {t(`viewCustomizer.presetTags.${tag}`, tag)}
                      </Button>
                    );
                  })}
                </div>

                {(slotDraft.tags ?? []).filter(
                  (tag) => !(PRESET_SLOT_TAGS as readonly string[]).includes(tag)
                ).length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {(slotDraft.tags ?? [])
                      .filter(
                        (tag) => !(PRESET_SLOT_TAGS as readonly string[]).includes(tag)
                      )
                      .map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() =>
                            updateSlotDraft((prev) => ({
                              ...prev,
                              tags: (prev.tags ?? []).filter((x) => x !== tag),
                            }))
                          }
                          className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-[8px] border border-[var(--brand-petrol-border)] bg-[var(--brand-petrol-soft)] px-2.5 text-xs font-bold text-[var(--brand-petrol-deep)] hover:bg-[var(--sem-danger-soft)] hover:text-[var(--sem-danger-deep)]"
                        >
                          <Hash className="h-3 w-3" />
                          <span>{formatSlotTagLabel(tag)}</span>
                          <span aria-hidden="true">×</span>
                        </button>
                      ))}
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <TextInput
                    id="slot-tag-input"
                    name="slot-tag-input"
                    aria-label={t('templates.slotTagsLabel')}
                    value={slotTagInput}
                    placeholder={t('templates.slotTagsPlaceholder')}
                    onChange={(e) => setSlotTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const cleaned = slotTagInput.trim().replace(/^#+/, '').toLowerCase();
                        if (!cleaned) return;
                        updateSlotDraft((prev) => ({
                          ...prev,
                          tags: Array.from(new Set([...(prev.tags ?? []), cleaned])),
                        }));
                        setSlotTagInput('');
                      }
                    }}
                    className="!min-h-[40px] flex-1 !text-xs"
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    iconLeft={<Plus className="h-4 w-4" />}
                    disabled={!slotTagInput.trim()}
                    onClick={() => {
                      const cleaned = slotTagInput.trim().replace(/^#+/, '').toLowerCase();
                      if (!cleaned) return;
                      updateSlotDraft((prev) => ({
                        ...prev,
                        tags: Array.from(new Set([...(prev.tags ?? []), cleaned])),
                      }));
                      setSlotTagInput('');
                    }}
                    className="!min-h-[40px]"
                  >
                    {t('templates.slotTagsAddBtn')}
                  </Button>
                </div>
              </div>
            </FormField>

            {/* Daily Planning Toggle */}
            <FormField label={t('templates.fillModeQuestion')}>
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
                  const selected = slotDraft.fillMode === opt.mode;
                  return (
                    <button
                      key={opt.mode}
                      type="button"
                      onClick={() =>
                        updateSlotDraft((prev) => ({
                          ...prev,
                          fillMode: opt.mode,
                        }))
                      }
                      className={`min-h-[44px] cursor-pointer rounded-[14px] border-2 p-3.5 text-left transition ${
                        selected
                          ? 'border-[var(--brand-petrol)] bg-[var(--brand-petrol-soft)] shadow-[0_2px_0_#9EC7D0]'
                          : 'border-[var(--border-default)] bg-[#FAF7F1] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-[var(--ink-primary)]">
                          {opt.title}
                        </span>
                        {selected && <Check className="h-4 w-4 text-[var(--brand-petrol)]" />}
                      </div>
                      <p className="mt-1 text-xs font-medium text-[var(--ink-secondary)]">
                        {opt.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </FormField>

            {/* Rain / Alternative Switch (when activity) */}
            {slotDraft.slotType === 'activity' && (
              <div className="flex items-center justify-between gap-4 rounded-[14px] border-[1.5px] border-[var(--brand-petrol-border)] bg-[var(--brand-petrol-soft)]/70 p-4">
                <div className="flex items-start gap-3">
                  <CloudRain className="mt-0.5 h-5 w-5 shrink-0 text-[var(--brand-petrol)]" />
                  <div>
                    <div className="text-sm font-bold text-[var(--ink-primary)]">
                      {t('templates.allowAlternativeLabel')}
                    </div>
                    <p className="text-xs font-medium text-[var(--ink-secondary)]">
                      {t('templates.allowAlternativeDesc')}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={slotDraft.allowAlternative}
                  onClick={() =>
                    updateSlotDraft((prev) => ({
                      ...prev,
                      allowAlternative: !prev.allowAlternative,
                    }))
                  }
                  className={`relative inline-flex min-h-[44px] w-14 shrink-0 cursor-pointer items-center rounded-full border-2 p-1 transition-colors focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)] focus-visible:outline-none ${
                    slotDraft.allowAlternative
                      ? 'border-[var(--brand-petrol-deep)] bg-[var(--brand-petrol)]'
                      : 'border-[var(--border-strong)] bg-[var(--bg-well)]'
                  }`}
                >
                  <span
                    className={`inline-block h-6 w-6 rounded-full bg-[#FFFDF8] shadow-sm transition-transform ${
                      slotDraft.allowAlternative ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            )}

            {/* Duty Selector (when duty) */}
            {slotDraft.slotType === 'duty' && (
              <FormField label={t('templates.slotDutyLabel')} htmlFor="slot-edit-duty">
                {duties.length === 0 ? (
                  <NoticeBanner tone="warning">{t('templates.noDutiesHint')}</NoticeBanner>
                ) : (
                  <SelectField
                    id="slot-edit-duty"
                    value={slotDraft.dutyId ?? ''}
                    onChange={(e) => {
                      const duty = duties.find((d) => d.id === e.target.value);
                      updateSlotDraft((prev) => ({
                        ...prev,
                        dutyId: e.target.value || null,
                        title: duty ? duty.name : prev.title,
                        titleTranslations: duty
                          ? { ...(duty.nameTranslations ?? {}) }
                          : prev.titleTranslations,
                      }));
                    }}
                  >
                    {duties.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </SelectField>
                )}
              </FormField>
            )}

            {/* Symbol Picker (for meal or info) */}
            {(slotDraft.slotType === 'meal' || slotDraft.slotType === 'info') && (
              <FormField
                label={
                  slotDraft.fillMode === 'fixed' || slotDraft.slotType === 'meal'
                    ? t('templates.slotSymbolLabel')
                    : t('templates.slotSymbolOptionalLabel')
                }
              >
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setPickerTarget({
                        kind: 'slot_fixed',
                        slotId: slotDraft.id,
                        slotType: slotDraft.slotType,
                      })
                    }
                    className="inline-flex min-h-[52px] cursor-pointer items-center gap-3 rounded-[12px] border-[1.5px] border-[var(--border-default)] bg-[#FFFFFF] px-4 py-2 text-sm font-bold text-[var(--ink-primary)] shadow-[var(--shadow-tile)] transition hover:border-[var(--brand-petrol)]"
                  >
                    {slotDraft.fixedSymbolId && symbolsById.get(slotDraft.fixedSymbolId) ? (
                      <>
                        <img
                          src={symbolsById.get(slotDraft.fixedSymbolId)!.imageUrl}
                          alt={symbolsById.get(slotDraft.fixedSymbolId)!.label}
                          className="h-10 w-10 object-contain"
                        />
                        <span>{symbolsById.get(slotDraft.fixedSymbolId)!.label}</span>
                        <span className="text-xs font-semibold text-[var(--brand-petrol)]">
                          ({t('templates.slotChangeSymbol')})
                        </span>
                      </>
                    ) : (
                      <>
                        <ImagePlus className="h-6 w-6 text-[var(--ink-muted)]" />
                        <span>{t('templates.slotPickSymbol')}</span>
                      </>
                    )}
                  </button>

                  {slotDraft.fixedSymbolId && slotDraft.slotType === 'info' && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        updateSlotDraft((prev) => ({
                          ...prev,
                          fixedSymbolId: null,
                        }))
                      }
                    >
                      {t('templates.slotClearSymbol')}
                    </Button>
                  )}
                </div>
              </FormField>
            )}

            {/* Symbol Picker Start Category (for prompt_daily meal, activity, info) */}
            {slotDraft.fillMode === 'prompt_daily' &&
              (slotDraft.slotType === 'meal' ||
                slotDraft.slotType === 'activity' ||
                slotDraft.slotType === 'info') && (
                <Card variant="well" padding="sm" className="space-y-3.5">
                  <FormField
                    label={t('templates.slotPickerCategoryLabel')}
                    htmlFor="slot-edit-picker-cat"
                  >
                    <SelectField
                      id="slot-edit-picker-cat"
                      value={slotDraft.pickerCategory ?? ''}
                      onChange={(e) =>
                        updateSlotDraft((prev) => ({
                          ...prev,
                          pickerCategory: e.target.value || null,
                        }))
                      }
                    >
                      <option value="">{t('symbolPicker.allOverviewOption')}</option>
                      {availablePickerCategories.map((cat) => (
                        <option key={cat} value={cat}>
                          {t('symbolPicker.directCategoryPrefix')}{' '}
                          {t(`symbolPicker.categories.${cat}`, cat)}
                        </option>
                      ))}
                    </SelectField>
                    <p className="text-xs font-medium text-[var(--ink-secondary)]">
                      {t('templates.slotPickerCategoryHelp')}
                    </p>
                  </FormField>

                  {slotDraft.slotType === 'activity' && slotDraft.allowAlternative && (
                    <FormField
                      label={t('templates.slotAltPickerCategoryLabel')}
                      htmlFor="slot-edit-alt-picker-cat"
                    >
                      <SelectField
                        id="slot-edit-alt-picker-cat"
                        value={slotDraft.alternativePickerCategory ?? ''}
                        onChange={(e) =>
                          updateSlotDraft((prev) => ({
                            ...prev,
                            alternativePickerCategory: e.target.value || null,
                          }))
                        }
                      >
                        <option value="">{t('symbolPicker.allOverviewOption')}</option>
                        {availablePickerCategories.map((cat) => (
                          <option key={cat} value={cat}>
                            {t('symbolPicker.directCategoryPrefix')}{' '}
                            {t(`symbolPicker.categories.${cat}`, cat)}
                          </option>
                        ))}
                      </SelectField>
                    </FormField>
                  )}
                </Card>
              )}

            {/* Collapsible "Erweitert (Übersetzungen & Planungs-Hinweis)" Section */}
            <Card variant="well" padding="none">
              <button
                type="button"
                aria-expanded={slotAdvancedOpen}
                onClick={() => setSlotAdvancedOpen((v) => !v)}
                className="flex min-h-[48px] w-full cursor-pointer items-center justify-between px-4 py-3 text-left text-sm font-bold text-[var(--ink-primary)] transition hover:text-[var(--brand-petrol-deep)]"
              >
                <span className="inline-flex items-center gap-2">
                  <Languages className="h-4 w-4 text-[var(--ink-secondary)]" />
                  <span>{t('templates.advancedAccordionTitle')}</span>
                </span>
                {slotAdvancedOpen ? (
                  <ChevronDown className="h-4 w-4 text-[var(--ink-secondary)]" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-[var(--ink-secondary)]" />
                )}
              </button>

              {slotAdvancedOpen && (
                <div className="space-y-4 border-t border-[#D7CCB7] p-4">
                  <FormField label={t('templates.slotTitleTranslations')}>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {FOREIGN_LANGS.map((lang) => (
                        <div key={lang.code} className="flex items-center gap-2">
                          <span className="font-mono w-8 shrink-0 text-xs font-semibold text-[var(--ink-secondary)] uppercase">
                            {lang.code}
                          </span>
                          <TextInput
                            placeholder={lang.nativeName}
                            value={slotDraft.titleTranslations?.[lang.code] ?? ''}
                            onChange={(e) =>
                              updateSlotDraft((prev) => ({
                                ...prev,
                                titleTranslations: {
                                  ...(prev.titleTranslations ?? {}),
                                  [lang.code]: e.target.value,
                                },
                              }))
                            }
                            className="min-w-0 flex-1 !text-[13.5px]"
                          />
                        </div>
                      ))}
                    </div>
                  </FormField>

                  {slotDraft.fillMode === 'prompt_daily' && (
                    <FormField
                      label={
                        <span className="inline-flex items-center gap-1.5 text-[var(--accent-honey-deep)]">
                          <StickyNote className="h-3.5 w-3.5" />
                          <span>{t('templates.slotWizardHintLabel')}</span>
                        </span>
                      }
                      htmlFor="slot-edit-wizard-hint"
                    >
                      <TextInput
                        id="slot-edit-wizard-hint"
                        maxLength={240}
                        placeholder={t('templates.slotWizardHintPlaceholder')}
                        value={slotDraft.wizardHint ?? ''}
                        onChange={(e) =>
                          updateSlotDraft((prev) => ({
                            ...prev,
                            wizardHint: e.target.value,
                          }))
                        }
                      />
                      <p className="text-xs font-medium text-[var(--ink-secondary)]">
                        {t('templates.slotWizardHintHelp')}
                      </p>
                    </FormField>
                  )}
                </div>
              )}
            </Card>
          </div>
        )}
      </ModalShell>

      {/* "Auf Display testen" Preview Modal */}
      <ModalShell
        open={testPreviewOpen}
        onClose={() => setTestPreviewOpen(false)}
        size="xl"
        title={t('templates.testOnDisplayTitle')}
        subtitle={t('templates.testOnDisplaySubtitle')}
        headerIcon={<Eye className="h-5 w-5" />}
        headerIconTone="honey"
        closeLabel={t('common.close')}
        bodyClassName="space-y-4 p-5"
        footer={
          <Button variant="primary" onClick={() => setTestPreviewOpen(false)}>
            {t('common.close')}
          </Button>
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-[var(--ink-secondary)]">
              {t('templates.testOnDisplaySelectLabel')}:
            </span>
            <SelectField
              value={testDisplayId}
              onChange={(e) => setTestDisplayId(e.target.value)}
              className="!min-h-[40px] !w-auto min-w-[200px] !text-xs font-bold"
            >
              {boot.displays.length === 0 ? (
                <option value="__default__">{t('templates.testOnDisplayDefaultPreset')}</option>
              ) : (
                boot.displays.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))
              )}
            </SelectField>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Clock className="h-4 w-4 text-[var(--accent-honey)]" />
            {TEST_CLOCK_PRESETS.map((preset) => (
              <Button
                key={preset}
                size="sm"
                variant={testSimTime === preset ? 'warm' : 'secondary'}
                onClick={() => setTestSimTime(preset)}
                className="font-mono tabular-nums !min-h-[38px]"
              >
                {preset}
              </Button>
            ))}
          </div>
        </div>

        <div className="mx-auto aspect-video w-full max-w-[920px] overflow-hidden rounded-[20px] bg-[#F3EDE2] ring-[5px] ring-[#23201B] shadow-[var(--shadow-modal)]">
          {testLoading && !testPayload ? (
            <div className="flex h-full items-center justify-center text-sm font-semibold text-[var(--ink-secondary)]">
              {t('common.loading')}
            </div>
          ) : (
            <ScaledDisplayPreview
              isPortrait={false}
              virtualWidth={1920}
              virtualHeight={1080}
              payload={testPayload}
              fallbackDisplayId={selectedTestDisplay?.id ?? 'template-test-preview'}
              effectiveNow={testEffectiveNow}
              wsConnected={true}
              simulatedTimeLabel={testSimTime}
            />
          )}
        </div>
      </ModalShell>

      {/* Preset Starter Picker Modal ("+ Neuer Tagesablauf") */}
      <ModalShell
        open={starterModal !== null}
        onClose={() => {
          if (!starterModal?.submitting) setStarterModal(null);
        }}
        size="md"
        title={t('templates.starterTitle')}
        subtitle={t('templates.starterSubtitle')}
        headerIcon={<Plus className="h-5 w-5" />}
        headerIconTone="petrol"
        closeLabel={t('common.close')}
        bodyClassName="p-5 sm:p-6"
        footer={
          starterModal ? (
            <>
              <Button
                variant="secondary"
                disabled={starterModal.submitting}
                onClick={() => setStarterModal(null)}
              >
                {t('common.cancel')}
              </Button>
              <Button
                variant="primary"
                type="submit"
                form="starter-template-form"
                loading={starterModal.submitting}
                disabled={!starterModal.name.trim()}
              >
                {t('templates.starterCreateSubmit')}
              </Button>
            </>
          ) : undefined
        }
      >
        {starterModal && (
          <form
            id="starter-template-form"
            onSubmit={(e) => void handleCreateFromStarter(e)}
            className="space-y-5"
          >
            {starterModal.error && (
              <NoticeBanner tone="danger">{starterModal.error}</NoticeBanner>
            )}

            <div className="space-y-4">
              <FormField label={t('templates.starterBuiltinsHeading')}>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {boot.templates
                    .filter((tpl) => BUILTIN_TEMPLATE_IDS.has(tpl.id))
                    .map((tpl) => {
                      const selected = starterModal.sourceTemplateId === tpl.id;
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() =>
                            setStarterModal((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    sourceTemplateId: tpl.id,
                                    name:
                                      prev.name.trim() === ''
                                        ? `${tpl.name} (Kopie)`
                                        : prev.name,
                                  }
                                : prev
                            )
                          }
                          className={`flex min-h-[44px] cursor-pointer flex-col items-start justify-between gap-1 rounded-[14px] border-[1.5px] p-3.5 text-left transition sm:col-span-2 ${
                            selected
                              ? 'border-[var(--brand-petrol)] bg-[var(--brand-petrol-soft)] shadow-[0_2px_0_#9EC7D0]'
                              : 'border-[var(--border-default)] bg-[#FFFFFF] hover:border-[var(--brand-petrol)]'
                          }`}
                        >
                          <div className="flex w-full items-center justify-between gap-2">
                            <span className="text-sm font-bold text-[var(--ink-primary)]">
                              {tpl.name}
                            </span>
                            {selected && (
                              <Check className="h-4 w-4 shrink-0 text-[var(--brand-petrol)]" />
                            )}
                          </div>
                          <span className="text-xs font-medium text-[var(--ink-secondary)]">
                            {t('templates.starterCopyBadge')} ·{' '}
                            {t('templates.slotCount', { count: tpl.slots.length })}
                          </span>
                        </button>
                      );
                    })}

                  <button
                    type="button"
                    onClick={() =>
                      setStarterModal((prev) =>
                        prev ? { ...prev, sourceTemplateId: 'blank' } : prev
                      )
                    }
                    className={`flex min-h-[44px] cursor-pointer flex-col items-start justify-between gap-1 rounded-[14px] border-[1.5px] p-3.5 text-left transition sm:col-span-2 ${
                      starterModal.sourceTemplateId === 'blank'
                        ? 'border-[var(--brand-petrol)] bg-[var(--brand-petrol-soft)] shadow-[0_2px_0_#9EC7D0]'
                        : 'border-dashed border-[var(--border-strong)] bg-[var(--bg-card-sub)] hover:border-[var(--brand-petrol)]'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[var(--ink-primary)]">
                        {t('templates.starterBlankTitle')}
                      </span>
                      {starterModal.sourceTemplateId === 'blank' && (
                        <Check className="h-4 w-4 shrink-0 text-[var(--brand-petrol)]" />
                      )}
                    </div>
                    <span className="text-xs font-medium text-[var(--ink-secondary)]">
                      {t('templates.starterBlankDesc')}
                    </span>
                  </button>
                </div>
              </FormField>

              {boot.templates.some((tpl) => !BUILTIN_TEMPLATE_IDS.has(tpl.id)) && (
                <FormField label={t('templates.starterCustomHeading')}>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {boot.templates
                      .filter((tpl) => !BUILTIN_TEMPLATE_IDS.has(tpl.id))
                      .map((tpl) => {
                        const selected = starterModal.sourceTemplateId === tpl.id;
                        return (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() =>
                              setStarterModal((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      sourceTemplateId: tpl.id,
                                      name:
                                        prev.name.trim() === ''
                                          ? `${tpl.name} (Kopie)`
                                          : prev.name,
                                    }
                                  : prev
                              )
                            }
                            className={`flex min-h-[44px] cursor-pointer flex-col items-start justify-between gap-1 rounded-[14px] border-[1.5px] p-3.5 text-left transition sm:col-span-2 ${
                              selected
                                ? 'border-[var(--brand-petrol)] bg-[var(--brand-petrol-soft)] shadow-[0_2px_0_#9EC7D0]'
                                : 'border-[var(--border-default)] bg-[#FFFFFF] hover:border-[var(--brand-petrol)]'
                            }`}
                          >
                            <div className="flex w-full items-center justify-between gap-2">
                              <span className="text-sm font-bold text-[var(--ink-primary)]">
                                {tpl.name}
                              </span>
                              {selected && (
                                <Check className="h-4 w-4 shrink-0 text-[var(--brand-petrol)]" />
                              )}
                            </div>
                            <span className="text-xs font-medium text-[var(--ink-secondary)]">
                              {t('templates.starterCopyBadge')} ·{' '}
                              {t('templates.slotCount', { count: tpl.slots.length })}
                            </span>
                          </button>
                        );
                      })}
                  </div>
                </FormField>
              )}
            </div>

            <FormField
              label={t('templates.starterNameLabel')}
              htmlFor="starter-tpl-name"
              required
            >
              <TextInput
                id="starter-tpl-name"
                required
                value={starterModal.name}
                placeholder={t('templates.starterNamePlaceholder')}
                onChange={(e) =>
                  setStarterModal((prev) =>
                    prev ? { ...prev, name: e.target.value } : prev
                  )
                }
              />
            </FormField>

            <FormField
              label={t('templates.starterDescLabel')}
              htmlFor="starter-tpl-desc"
            >
              <TextInput
                id="starter-tpl-desc"
                value={starterModal.description}
                placeholder={t('templates.metaDescPlaceholder')}
                onChange={(e) =>
                  setStarterModal((prev) =>
                    prev ? { ...prev, description: e.target.value } : prev
                  )
                }
              />
            </FormField>
          </form>
        )}
      </ModalShell>

      {/* Unsaved Changes Leave-Edit-Mode Confirmation Dialog */}
      <ConfirmDialog
        open={leaveDirtyModal}
        title={t('templates.leaveDirtyTitle')}
        destructive
        loading={saving}
        cancelLabel={t('templates.leaveStayBtn')}
        confirmLabel={t('templates.leaveDiscardBtn')}
        onCancel={() => {
          if (!saving) setLeaveDirtyModal(false);
        }}
        onConfirm={exitEditModeImmediately}
        message={
          <div className="space-y-3.5">
            <p>{t('templates.leaveDirtyDesc')}</p>
            <Button
              variant="primary"
              fullWidth
              loading={saving}
              iconLeft={<Save className="h-4 w-4" />}
              onClick={async () => {
                const ok = await handleSaveDraft(true);
                if (ok) setLeaveDirtyModal(false);
              }}
            >
              {saving ? t('templates.savingBtn') : t('templates.leaveSaveBtn')}
            </Button>
          </div>
        }
      />

      {/* Universal Delete Confirmation Dialog (Slot, View, Template + 409 force=true) */}
      <ConfirmDialog
        open={pendingDelete !== null}
        destructive
        loading={pendingDelete?.kind === 'template' ? pendingDelete.busy : false}
        title={
          pendingDelete?.kind === 'template'
            ? t('templates.deleteTemplateModalTitle')
            : t('templates.deleteItemModalTitle')
        }
        cancelLabel={t('common.cancel')}
        confirmLabel={
          pendingDelete?.kind === 'template'
            ? pendingDelete.inUseDates
              ? t('templates.deleteForceConfirm')
              : t('common.delete')
            : t('templates.deleteItemConfirmBtn')
        }
        onCancel={() => {
          if (pendingDelete?.kind === 'template' && pendingDelete.busy) return;
          setPendingDelete(null);
        }}
        onConfirm={() =>
          void handleConfirmPendingDelete(
            pendingDelete?.kind === 'template' && Boolean(pendingDelete.inUseDates)
          )
        }
        message={
          pendingDelete ? (
            pendingDelete.kind === 'template' ? (
              <div className="space-y-3">
                <p>
                  {t('templates.deleteTemplateModalDesc', {
                    name: pendingDelete.template.name,
                  })}
                </p>

                {pendingDelete.inUseDates && (
                  <NoticeBanner tone="danger">
                    {t('templates.deleteInUseWarning')}{' '}
                    <span className="font-mono tabular-nums font-bold">
                      {pendingDelete.inUseDates
                        .map((d) => formatLocalizedDate(d, i18n.language))
                        .join(', ')}
                    </span>
                  </NoticeBanner>
                )}

                {pendingDelete.error && (
                  <NoticeBanner tone="danger">{pendingDelete.error}</NoticeBanner>
                )}
              </div>
            ) : (
              <p>
                {t('templates.deleteItemModalDesc', {
                  title: pendingDelete.slot.title,
                  kind:
                    pendingDelete.slot.section === 'plan_info'
                      ? t('templates.deleteKindPlanInfo')
                      : t('templates.deleteKindChronology'),
                })}
              </p>
            )
          ) : null
        }
      />

      {/* Raw JSON Inspect / Edit Modal */}
      <ModalShell
        open={jsonModalOpen}
        onClose={() => setJsonModalOpen(false)}
        size="lg"
        title={t('templates.jsonModalTitle')}
        subtitle={t('templates.jsonModalSubtitle')}
        headerIcon={<FileJson className="h-5 w-5" />}
        headerIconTone="petrol"
        closeLabel={t('common.close')}
        footer={
          <>
            <Button
              variant="secondary"
              iconLeft={jsonCopied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              onClick={() => void handleCopyJson()}
            >
              {jsonCopied ? t('templates.jsonCopiedBtn') : t('templates.jsonCopyBtn')}
            </Button>

            <div className="flex items-center gap-2">
              <Button variant="secondary" onClick={() => setJsonModalOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="primary"
                loading={jsonApplying}
                onClick={() => void handleApplyJson()}
              >
                {jsonApplying ? t('templates.jsonApplyingBtn') : t('templates.jsonApplyBtn')}
              </Button>
            </div>
          </>
        }
      >
        <div className="space-y-3.5 p-5 sm:p-6">
          {jsonEditorError && <NoticeBanner tone="danger">{jsonEditorError}</NoticeBanner>}
          <textarea
            value={jsonEditorText}
            onChange={(e) => setJsonEditorText(e.target.value)}
            spellCheck={false}
            className="font-mono h-[55dvh] w-full rounded-[14px] border-[1.5px] border-[var(--border-strong)] bg-[#23201B] p-4 text-xs leading-relaxed text-[#F3EDE2] focus:border-[var(--brand-petrol)] focus:ring-2 focus:ring-[var(--brand-petrol)]/30 focus:outline-none"
          />
        </div>
      </ModalShell>

      {/* Transparent Import & Unresolved-References Resolution Modal */}
      <ModalShell
        open={resolutionModal !== null}
        onClose={() => {
          if (resolutionModal && !resolutionModal.submitting) {
            setResolutionModal(null);
          }
        }}
        size="lg"
        zIndexClass="z-[60]"
        closeOnBackdrop={!resolutionModal?.submitting}
        closeOnEscape={!pickerTarget && !resolutionModal?.submitting}
        title={
          resolutionModal?.mode === 'import'
            ? t('templates.importModalTitle')
            : t('templates.resolveModalTitle')
        }
        headerIcon={<Sparkles className="h-5 w-5" />}
        headerIconTone="honey"
        closeLabel={t('common.close')}
        footer={
          resolutionModal ? (
            <>
              <Button
                variant="secondary"
                disabled={resolutionModal.submitting}
                onClick={() => setResolutionModal(null)}
              >
                {t('common.cancel')}
              </Button>
              {!(resolutionModal.mode === 'import' && !resolutionModal.preview.valid) && (
                <Button
                  variant="primary"
                  loading={resolutionModal.submitting}
                  onClick={() => void handleResolutionSubmit()}
                >
                  {resolutionModal.submitting
                    ? t('templates.importCommitSaving')
                    : resolutionModal.mode === 'import'
                      ? t('templates.importCommitBtn')
                      : t('templates.resolveCommitBtn')}
                </Button>
              )}
            </>
          ) : undefined
        }
      >
        {resolutionModal && (
          <div className="space-y-5 p-5 sm:p-6">
            {/* Summary Card */}
            <Card variant="well" padding="sm">
              <div className="text-[11px] font-extrabold tracking-[0.09em] text-[var(--ink-muted)] uppercase">
                {t('templates.importSummaryTitle')}
              </div>
              <div className="font-display mt-1 text-[20px] font-semibold leading-snug text-[var(--ink-primary)]">
                {resolutionModal.mode === 'import'
                  ? resolutionModal.preview.name
                  : resolutionModal.templateName}
              </div>
              {resolutionModal.mode === 'import' && resolutionModal.preview.description && (
                <p className="mt-0.5 text-sm font-medium text-[var(--ink-secondary)]">
                  {resolutionModal.preview.description}
                </p>
              )}
              <div className="font-mono tabular-nums mt-2 text-xs font-semibold text-[var(--ink-secondary)]">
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
            </Card>

            {/* Validation Errors (import mode) */}
            {resolutionModal.mode === 'import' && !resolutionModal.preview.valid && (
              <NoticeBanner tone="danger" title={t('templates.importErrorsTitle')}>
                <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs font-semibold">
                  {resolutionModal.preview.errors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              </NoticeBanner>
            )}

            {/* Slug / Overwrite Options (import mode) */}
            {resolutionModal.mode === 'import' && resolutionModal.preview.valid && (
              <Card variant="paper" padding="sm" className="space-y-3">
                <FormField label={t('templates.importSlugLabel')} htmlFor="import-template-slug">
                  <TextInput
                    id="import-template-slug"
                    value={resolutionModal.targetId}
                    onChange={(e) =>
                      setResolutionModal((prev) =>
                        prev && prev.mode === 'import'
                          ? { ...prev, targetId: e.target.value, error: null }
                          : prev
                      )
                    }
                    className="font-mono font-semibold"
                  />
                  <p className="text-xs font-medium text-[var(--ink-muted)]">
                    {t('templates.importSlugHint')}
                  </p>
                </FormField>

                <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-sm font-bold text-[var(--ink-primary)]">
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
                    className="h-5 w-5 accent-[var(--brand-petrol)]"
                  />
                  <span>{t('templates.importOverwriteLabel')}</span>
                </label>
              </Card>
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
                      <NoticeBanner tone="success">{t('templates.importAllGoodHint')}</NoticeBanner>
                    )}

                  {missingDutiesList.length > 0 && (
                    <div className="space-y-3">
                      <div>
                        <h3 className="font-display text-[18px] font-semibold text-[var(--ink-primary)]">
                          {t('templates.missingDutiesTitle', {
                            count: missingDutiesList.length,
                          })}
                        </h3>
                        <p className="text-xs font-medium text-[var(--ink-secondary)]">
                          {t('templates.missingDutiesHint')}
                        </p>
                      </div>

                      {missingDutiesList.map((issue) => {
                        const choice =
                          resolutionModal.dutyChoices[issue.slotId] ?? { action: 'create' };
                        return (
                          <div
                            key={issue.slotId}
                            className="space-y-3 rounded-[16px] border-[1.5px] border-[var(--sem-warning-border)] bg-[var(--sem-warning-soft)]/50 p-4"
                          >
                            <div className="text-sm font-bold text-[var(--ink-primary)]">
                              {t('templates.missingDutySlotInfo', {
                                slot: issue.slotTitle,
                                duty: issue.dutySpec.name,
                                count: issue.dutySpec.assigneeCount ?? 1,
                              })}
                            </div>

                            <div className="space-y-2">
                              <label className="flex min-h-[44px] cursor-pointer items-start gap-2.5 rounded-[12px] border-[1.5px] border-[var(--border-default)] bg-[#FFFFFF] p-3">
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
                                  className="mt-1 accent-[var(--brand-petrol)]"
                                />
                                <div>
                                  <div className="text-sm font-bold text-[var(--ink-primary)]">
                                    {t('templates.dutyActionCreate', {
                                      name: issue.dutySpec.name,
                                    })}
                                  </div>
                                  <div className="text-xs font-medium text-[var(--ink-secondary)]">
                                    {t('templates.dutyActionCreateHint')}
                                  </div>
                                </div>
                              </label>

                              <div className="rounded-[12px] border-[1.5px] border-[var(--border-default)] bg-[#FFFFFF] p-3">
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
                                    className="accent-[var(--brand-petrol)]"
                                  />
                                  <span className="text-sm font-bold text-[var(--ink-primary)]">
                                    {duties.length === 0
                                      ? t('templates.dutyActionMapNoDuties')
                                      : t('templates.dutyActionMap')}
                                  </span>
                                </label>

                                {choice.action === 'map' && duties.length > 0 && (
                                  <SelectField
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
                                    className="mt-2"
                                  >
                                    {duties.map((d) => (
                                      <option key={d.id} value={d.id}>
                                        {d.name}
                                      </option>
                                    ))}
                                  </SelectField>
                                )}
                              </div>

                              <label className="flex min-h-[44px] cursor-pointer items-start gap-2.5 rounded-[12px] border-[1.5px] border-[var(--border-default)] bg-[#FFFFFF] p-3">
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
                                  className="mt-1 accent-[var(--sem-danger)]"
                                />
                                <div>
                                  <div className="text-sm font-bold text-[var(--sem-danger-deep)]">
                                    {t('templates.dutyActionRemove')}
                                  </div>
                                  <div className="text-xs font-medium text-[var(--ink-secondary)]">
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
                        <h3 className="font-display text-[18px] font-semibold text-[var(--ink-primary)]">
                          {t('templates.missingSymbolsTitle', {
                            count: missingSymbolsList.length,
                          })}
                        </h3>
                        <p className="text-xs font-medium text-[var(--ink-secondary)]">
                          {t('templates.missingSymbolsHint')}
                        </p>
                      </div>

                      {missingSymbolsList.map((issue) => {
                        const chosenId = resolutionModal.symbolChoices[issue.slotId];
                        const chosenSym = chosenId ? symbolsById.get(chosenId) : undefined;
                        return (
                          <div
                            key={issue.slotId}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border-[1.5px] border-[var(--sem-warning-border)] bg-[var(--sem-warning-soft)]/50 p-4"
                          >
                            <div className="space-y-1">
                              <div className="text-sm font-bold text-[var(--ink-primary)]">
                                {t('templates.missingSymbolSlotInfo', {
                                  slot: issue.slotTitle,
                                })}
                              </div>
                              <div className="font-mono text-xs font-semibold text-[var(--ink-secondary)]">
                                {t('templates.missingSymbolRefLabel', {
                                  ref: issue.symbolRef,
                                })}
                              </div>
                              {!chosenSym && (
                                <div className="text-xs font-semibold text-[var(--sem-warning-deep)]">
                                  {t('templates.missingSymbolPendingHint')}
                                </div>
                              )}
                            </div>

                            <Button
                              variant="secondary"
                              onClick={() =>
                                setPickerTarget({
                                  kind: 'resolution_symbol',
                                  slotId: issue.slotId,
                                })
                              }
                              iconLeft={
                                chosenSym ? (
                                  <img
                                    src={chosenSym.imageUrl}
                                    alt={chosenSym.label}
                                    className="h-7 w-7 object-contain"
                                  />
                                ) : (
                                  <ImagePlus className="h-4 w-4 text-[var(--brand-petrol)]" />
                                )
                              }
                            >
                              {chosenSym
                                ? t('templates.missingSymbolChosen', {
                                    label: chosenSym.label,
                                  })
                                : t('templates.missingSymbolPickBtn')}
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              );
            })()}

            {resolutionModal.error && (
              <NoticeBanner tone="danger">{resolutionModal.error}</NoticeBanner>
            )}
          </div>
        )}
      </ModalShell>

      {/* Symbol Picker Modal (z-[85] sits above z-[60] setup modals and below z-[90] ConfirmDialog) */}
      {pickerTarget && (
        <div className="relative z-[85]">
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
              setBoot((prev) =>
                prev && !prev.symbols.some((s) => s.id === sym.id)
                  ? { ...prev, symbols: [...prev.symbols, sym] }
                  : prev
              );
              if (pickerTarget.kind === 'slot_fixed') {
                updateSlotDraft((prev) => ({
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
        </div>
      )}
    </div>
  );
}
