import {
  DndContext,
  DragOverlay,
  MeasuringStrategy,
  PointerSensor,
  pointerWithin,
  useDndMonitor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Active,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
  type DropAnimation,
} from '@dnd-kit/core';
import type {
  AssociationCard,
  BootstrapPayload,
  CardSymbolRef,
  Duty,
  DutyAutoAssignMode,
  IsoWeekday,
  Person,
  PersonRole,
  RecurrenceType,
  RecurringAppointment,
  SlotSection,
  SymbolItem,
  Template,
  TemplateSlot,
} from '@plan-e/shared';
import {
  ISO_WEEKDAYS,
  assignClientToCardInSlot,
  assignPersonToNewCardInSlot,
  assignStaffToCardInSlot,
  buildWizardSteps,
  classifyAppointmentOverlap,
  cleanSlotEntriesForPublish,
  cleanSpecialAppointmentsForPublish,
  computeDefaultAttendanceForDate,
  ensureSlotEntriesForTemplate,
  formatLocalizedDate,
  formatLocalizedShortDate,
  getActiveAbsenceForDate,
  getClientDayEndingAppointment,
  getClientSlotAppointmentState,
  getInitialWizardStepIndex,
  getIsoWeekday,
  hasClientEndedDayBeforeSlot,
  hasNonDefaultSymbols,
  isActivityPlanningSlot,
  isCardConfiguredForSlot,
  isClientEligibleForDuties,
  isNoteSymbolRef,
  isPersonDefaultPresentOnDate,
  isSlotConfigured,
  pruneEndedClientsFromSlotEntries,
  removePersonFromCardInSlot,
  resolveSlotWizardHint,
  setCardNoteByRole,
  setCardSymbolByRole,
  slotAcceptsPeople,
  sortClientsForDutyPool,
  SPECIAL_APPOINTMENTS_SLOT_KEY,
  splitDutyPoolClients,
  syncRecurringAppointmentsForAttendance,
  syncSlotEntriesForStaffToggle,
  timeToMinutes,
} from '@plan-e/shared';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  CalendarPlus,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  CloudRain,
  Eye,
  History,
  Home,
  ImagePlus,
  LogOut,
  Pencil,
  Plus,
  Repeat,
  RotateCcw,
  Save,
  Send,
  Shuffle,
  Sparkles,
  StickyNote,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import {
  type MutableRefObject,
  type ReactNode,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { AlwaysVisibleScrollArea } from '../components/AlwaysVisibleScrollArea';
import { DisplayPreviewModal } from '../components/DisplayPreviewModal';
import { FittedCardLabel } from '../components/FittedCardLabel';
import { NoteCardModal } from '../components/NoteCardModal';
import { PersonAvatar } from '../components/PersonAvatar';
import { SymbolPickerModal } from '../components/SymbolPickerModal';
import { WizardStepInfoBar } from '../components/WizardStepInfoBar';
import {
  autoAssignDuty,
  createPerson,
  createRecurringAppointment,
  deleteRecurringAppointment,
  fetchBootstrap,
  fetchDutyHistory,
  saveDailyPlan,
  uploadPersonPhoto,
} from '../lib/api';

const TRASH_DROPPABLE_ID = 'wizard-trash-dropzone';

const INVALID_DROP_ANIMATION: DropAnimation = {
  duration: 220,
  easing: 'cubic-bezier(0.18, 0.67, 0.6, 1.22)',
};

type ActivitySymbolRole = 'primary' | 'alternative';

interface ActiveSymbolDragItem {
  kind: 'card-symbol';
  slotId: string;
  cardId: string;
  symbolRole: ActivitySymbolRole;
  symbol?: SymbolItem;
  noteText?: string;
}

function getCardSymbolRefLabel(
  ref: CardSymbolRef | undefined,
  symbolsById: Map<string, SymbolItem>
): string {
  if (!ref) return '';
  if (isNoteSymbolRef(ref)) return ref.noteText?.trim() ?? '';
  return ref.symbolId ? (symbolsById.get(ref.symbolId)?.label ?? '') : '';
}

type WizardDropData =
  | { kind: 'trash' }
  | { kind: 'client-pool'; slotId: string }
  | { kind: 'card'; slotId: string; cardId: string }
  | { kind: 'symbol-slot'; slotId: string; cardId: string; symbolRole: ActivitySymbolRole }
  | { kind: 'add-group'; slotId: string };

const DND_MEASURING_CONFIG = {
  droppable: { strategy: MeasuringStrategy.WhileDragging },
};

const DND_AUTO_SCROLL_CONFIG = { interval: 16 };

const DROPPABLE_NO_RESIZE_OBSERVER = { disabled: true };

function getActiveDragInfo(active: Active | null): {
  personRole: PersonRole | null;
  sourceCardId: string | null;
  symbolDrag: ActiveSymbolDragItem | null;
} {
  const data = active?.data.current as
    | ActiveSymbolDragItem
    | { kind?: undefined; person?: Person; sourceSlotId?: string; sourceCardId?: string }
    | undefined;
  if (!data) {
    return { personRole: null, sourceCardId: null, symbolDrag: null };
  }
  if (data.kind === 'card-symbol') {
    return { personRole: null, sourceCardId: data.cardId, symbolDrag: data };
  }
  if (data.person) {
    return {
      personRole: data.person.role,
      sourceCardId: data.sourceCardId ?? null,
      symbolDrag: null,
    };
  }
  return { personRole: null, sourceCardId: null, symbolDrag: null };
}

const trashAwareCollisionDetection: CollisionDetection = (args) => {
  const activeData = args.active.data.current as
    | ActiveSymbolDragItem
    | { kind?: undefined; person?: Person; sourceSlotId?: string; sourceCardId?: string }
    | undefined;
  const isSymbolDrag = activeData?.kind === 'card-symbol';
  const hasSourceCard = Boolean(!isSymbolDrag && activeData?.sourceCardId);
  const canDropToTrash = isSymbolDrag || hasSourceCard;
  const canReturnToClientPool = Boolean(
    !isSymbolDrag && activeData?.person?.role === 'client' && activeData?.sourceCardId
  );

  const filteredContainers = args.droppableContainers.filter((container) => {
    const idStr = String(container.id);
    if (idStr === TRASH_DROPPABLE_ID) return canDropToTrash;
    if (idStr.startsWith('drop-client-pool:')) return canReturnToClientPool;
    if (idStr.startsWith('drop-symbol-slot:')) return isSymbolDrag;
    return true;
  });

  const collisions = pointerWithin({
    ...args,
    droppableContainers: filteredContainers,
  });

  if (canDropToTrash) {
    const trashCollision = collisions.find((c) => c.id === TRASH_DROPPABLE_ID);
    if (trashCollision) return [trashCollision];
  }

  if (isSymbolDrag) {
    const symbolSlotCollision = collisions.find((c) =>
      String(c.id).startsWith('drop-symbol-slot:')
    );
    if (symbolSlotCollision) return [symbolSlotCollision];
  }

  return collisions;
};

function makeCardId(): string {
  return `card-${Math.random().toString(36).slice(2, 10)}`;
}

const DraggablePersonChip = memo(function DraggablePersonChip({
  person,
  unassignedWarning,
  assigned = false,
  dimmed = false,
  disabled = false,
  onClick,
  blockingAppointment,
  onBlockedClick,
  badgeText,
  badgeTitle,
  badgeIcon,
  badgeTone = 'amber',
  cornerBubble,
  frameTone = 'default',
  overlayBadge,
}: {
  person: Person;
  unassignedWarning?: boolean;
  assigned?: boolean;
  dimmed?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  blockingAppointment?: AssociationCard;
  onBlockedClick?: (person: Person, appointment: AssociationCard) => void;
  badgeText?: string;
  badgeTitle?: string;
  badgeIcon?: ReactNode;
  badgeTone?: 'amber' | 'slate' | 'rose' | 'red';
  cornerBubble?: ReactNode;
  frameTone?: 'default' | 'teal';
  overlayBadge?: {
    title: string;
    time: string;
    activity: string;
    tone?: 'amber' | 'red';
  };
}) {
  const { t } = useTranslation();
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `person:${person.id}`,
    data: { person },
    disabled,
  });

  const badgeStyles =
    badgeTone === 'red'
      ? 'rounded-full border-red-600 bg-red-600 text-white shadow-2xs'
      : badgeTone === 'rose'
        ? 'rounded-md border-rose-200 bg-rose-50 text-rose-800'
        : badgeTone === 'slate'
          ? 'rounded-md border-slate-200 bg-slate-100 text-slate-700'
          : 'rounded-md border-amber-300 bg-amber-50 text-amber-900';

  const handleDisabledClick = useCallback(() => {
    if (blockingAppointment && onBlockedClick) {
      onBlockedClick(person, blockingAppointment);
      return;
    }
    onClick?.();
  }, [blockingAppointment, onBlockedClick, onClick, person]);

  const isClickableDisabled =
    disabled && (Boolean(onClick) || Boolean(blockingAppointment && onBlockedClick));

  // Intentionally no CSS transform or transition on source chip:
  // <DragOverlay> renders the floating card at 1:1 cursor speed with zero lag.
  return (
    <div
      ref={setNodeRef}
      {...(disabled ? {} : listeners)}
      {...(disabled ? {} : attributes)}
      role={isClickableDisabled ? 'button' : undefined}
      tabIndex={isClickableDisabled ? 0 : undefined}
      onClick={isClickableDisabled ? handleDisabledClick : undefined}
      onKeyDown={
        isClickableDisabled
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleDisabledClick();
              }
            }
          : undefined
      }
      title={isClickableDisabled ? badgeTitle : undefined}
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
      className={`touch-drag-item relative inline-flex w-22 flex-col items-center gap-0.5 ${
        isClickableDisabled
          ? `cursor-pointer rounded-2xl select-none transition hover:scale-[1.03] focus:outline-none focus-visible:ring-2 ${
              overlayBadge?.tone === 'red'
                ? 'focus-visible:ring-red-500'
                : 'focus-visible:ring-amber-500'
            }`
          : disabled
            ? 'cursor-not-allowed select-none'
            : 'cursor-grab active:cursor-grabbing'
      } ${
        isDragging ? 'opacity-35 scale-95' : dimmed && !overlayBadge ? 'opacity-55' : ''
      }`}
    >
      <div className="relative">
        <div
          className={
            disabled
              ? 'opacity-45'
              : overlayBadge
                ? 'opacity-65'
                : assigned
                  ? 'opacity-55 transition-opacity hover:opacity-90'
                  : ''
          }
        >
          <PersonAvatar person={person} size="sm" frameTone={frameTone} />
        </div>
        {overlayBadge && (() => {
          const isRed = overlayBadge.tone === 'red';
          return (
            <div
              title={`${overlayBadge.title}: ${overlayBadge.time} ${overlayBadge.activity}`}
              className={`pointer-events-none absolute top-1 right-1 left-1 z-10 flex h-14 flex-col items-center justify-center rounded-xl px-1 text-center text-white shadow-sm ${
                isRed ? 'bg-red-950/85' : 'bg-amber-950/85'
              }`}
            >
              <span
                className={`text-[9px] font-black tracking-wider uppercase leading-none ${
                  isRed ? 'text-red-200' : 'text-amber-300'
                }`}
              >
                {overlayBadge.title}
              </span>
              {overlayBadge.time && (
                <span className="mt-0.5 text-[9px] font-extrabold leading-none tabular-nums">
                  {overlayBadge.time}
                </span>
              )}
              {overlayBadge.activity && (
                <span
                  className={`mt-0.5 w-full truncate text-[9px] font-bold leading-none ${
                    isRed ? 'text-red-100' : 'text-amber-100'
                  }`}
                >
                  {overlayBadge.activity}
                </span>
              )}
            </div>
          );
        })()}
      </div>
      {unassignedWarning && (
        <span
          title={t('wizard.unassignedWarning')}
          className="absolute -top-1.5 -left-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-amber-400 text-amber-950 shadow-xs"
        >
          <AlertCircle className="h-3.5 w-3.5" />
        </span>
      )}
      {!unassignedWarning && assigned && !disabled && !overlayBadge && (
        <span
          title={t('wizard.assignedBadge')}
          aria-label={t('wizard.assignedBadge')}
          className="pointer-events-none absolute -top-1.5 -left-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-emerald-600 text-white shadow-xs"
        >
          <Check className="h-3.5 w-3.5 stroke-[3]" />
        </span>
      )}
      {!unassignedWarning && !(assigned && !disabled && !overlayBadge) && cornerBubble}
      {badgeText && !overlayBadge && (
        <span
          title={badgeTitle ?? badgeText}
          className={`inline-flex w-full items-center justify-center gap-1 border px-1.5 py-0.5 text-center text-[10px] font-extrabold leading-tight ${badgeStyles}`}
        >
          {badgeIcon}
          <span className={badgeIcon ? 'whitespace-nowrap tabular-nums' : 'truncate'}>
            {badgeText}
          </span>
        </span>
      )}
    </div>
  );
});

const DraggableAssignedPerson = memo(function DraggableAssignedPerson({
  slotId,
  cardId,
  person,
  onRemovePerson,
  removeIcon,
  extraBadges,
  cornerBubble,
  frameTone = 'default',
}: {
  slotId: string;
  cardId: string;
  person: Person;
  onRemovePerson: (personId: string) => void;
  removeIcon?: 'x' | 'trash';
  extraBadges?: ReactNode;
  cornerBubble?: ReactNode;
  frameTone?: 'default' | 'teal';
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `card-person:${slotId}:${cardId}:${person.role}:${person.id}`,
    data: { person, sourceSlotId: slotId, sourceCardId: cardId },
  });

  const handleRemove = useCallback(() => {
    onRemovePerson(person.id);
  }, [onRemovePerson, person.id]);

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
      className={`touch-drag-item relative inline-flex flex-col items-center gap-0.5 cursor-grab active:cursor-grabbing ${
        isDragging ? 'opacity-35 scale-95' : ''
      }`}
    >
      <PersonAvatar
        person={person}
        size="sm"
        onRemove={handleRemove}
        removeIcon={removeIcon}
        frameTone={frameTone}
      />
      {cornerBubble}
      {extraBadges}
    </div>
  );
});

const ClientPoolDropZone = memo(function ClientPoolDropZone({
  slotId,
  children,
}: {
  slotId: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { isOver, active, setNodeRef } = useDroppable({
    id: `drop-client-pool:${slotId}`,
    resizeObserverConfig: DROPPABLE_NO_RESIZE_OBSERVER,
    data: { kind: 'client-pool', slotId } satisfies WizardDropData,
  });

  const dragInfo = getActiveDragInfo(active);
  const isClientFromCardDrag = Boolean(
    dragInfo.personRole === 'client' && dragInfo.sourceCardId
  );
  const isActiveReturnOver = isOver && isClientFromCardDrag;

  return (
    <div
      ref={setNodeRef}
      className={`sticky top-0 z-20 -mx-4 px-4 py-2.5 transition-colors ${
        isActiveReturnOver
          ? 'bg-sky-100/95 ring-2 ring-blue-500 ring-inset'
          : isClientFromCardDrag
            ? 'bg-sky-50/95 ring-1 ring-blue-300/80 ring-inset'
            : 'bg-slate-50'
      }`}
    >
      {children}
      {isActiveReturnOver && (
        <div className="pointer-events-none absolute inset-x-4 bottom-1 z-30 flex justify-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-600 px-3 py-1 text-xs font-extrabold text-white shadow-md">
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('wizard.returnToPoolDropActive')}</span>
          </span>
        </div>
      )}
    </div>
  );
});

const TrashDropZone = memo(function TrashDropZone() {
  const { t } = useTranslation();
  const { isOver, active, setNodeRef } = useDroppable({
    id: TRASH_DROPPABLE_ID,
    resizeObserverConfig: DROPPABLE_NO_RESIZE_OBSERVER,
    data: { kind: 'trash' } satisfies WizardDropData,
  });

  const dragInfo = getActiveDragInfo(active);
  const visible = Boolean(dragInfo.sourceCardId) || Boolean(dragInfo.symbolDrag);

  return (
    <div
      aria-hidden={!visible}
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pt-3 pb-4"
    >
      <div ref={setNodeRef} className="w-full max-w-xl">
        <div
          className={`flex h-20 items-center justify-center gap-3 rounded-2xl border-2 px-6 transition-[transform,opacity] duration-200 ease-out ${
            visible
              ? 'translate-y-0 opacity-100 shadow-xl will-change-transform'
              : 'translate-y-[120%] opacity-0'
          } ${
            isOver
              ? 'scale-[1.03] border-rose-600 bg-rose-600 text-white shadow-2xl ring-4 ring-rose-300/80'
              : 'border-dashed border-rose-400 bg-rose-50/95 text-rose-700'
          }`}
        >
          <Trash2
            className={`shrink-0 transition-transform ${
              isOver ? 'h-7 w-7 scale-110' : 'h-6 w-6'
            }`}
          />
          <span className={`text-base ${isOver ? 'font-black' : 'font-extrabold'}`}>
            {isOver ? t('wizard.trashDropActive') : t('wizard.trashDropIdle')}
          </span>
        </div>
      </div>
    </div>
  );
});

const WizardDragOverlay = memo(function WizardDragOverlay({
  isDutySlot,
  longestSinceClientIds,
  skipNextDropAnimationRef,
}: {
  isDutySlot: boolean;
  longestSinceClientIds: Set<string>;
  skipNextDropAnimationRef: MutableRefObject<boolean>;
}) {
  const [overlayDrag, setOverlayDrag] = useState<ActiveDragItem | null>(null);
  const [overlaySymbolDrag, setOverlaySymbolDrag] =
    useState<ActiveSymbolDragItem | null>(null);
  const [isOverTrash, setIsOverTrash] = useState(false);
  const [dropAnimationConfig, setDropAnimationConfig] = useState<DropAnimation | null>(
    INVALID_DROP_ANIMATION
  );

  useDndMonitor({
    onDragStart(event) {
      const activeData = event.active.data.current as
        | ActiveSymbolDragItem
        | { kind?: undefined; person?: Person; sourceSlotId?: string; sourceCardId?: string }
        | undefined;
      if (activeData?.kind === 'card-symbol') {
        setOverlayDrag(null);
        setOverlaySymbolDrag(activeData);
      } else if (activeData?.person) {
        setOverlaySymbolDrag(null);
        setOverlayDrag({
          person: activeData.person,
          sourceSlotId: activeData.sourceSlotId,
          sourceCardId: activeData.sourceCardId,
        });
      } else {
        setOverlayDrag(null);
        setOverlaySymbolDrag(null);
      }
      setIsOverTrash(false);
      setDropAnimationConfig(INVALID_DROP_ANIMATION);
    },
    onDragOver(event) {
      const overTrash = event.over?.id === TRASH_DROPPABLE_ID;
      setIsOverTrash((prev) => (prev === overTrash ? prev : overTrash));
    },
    onDragEnd() {
      setIsOverTrash(false);
      setDropAnimationConfig(
        skipNextDropAnimationRef.current ? null : INVALID_DROP_ANIMATION
      );
    },
    onDragCancel() {
      setIsOverTrash(false);
      setDropAnimationConfig(INVALID_DROP_ANIMATION);
    },
  });

  if (typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <DragOverlay className="will-change-transform" dropAnimation={dropAnimationConfig}>
      {overlaySymbolDrag ? (
        overlaySymbolDrag.noteText ? (
          <div
            className={`pointer-events-none flex h-24 w-32 flex-col items-center justify-center gap-1 rounded-xl border-2 p-2 text-center shadow-lg select-none ${
              isOverTrash
                ? 'scale-90 border-rose-500 bg-rose-50 opacity-85 ring-4 ring-rose-500/80'
                : overlaySymbolDrag.symbolRole === 'alternative'
                  ? 'rotate-1 border-amber-400 bg-amber-50'
                  : 'rotate-1 border-amber-400 bg-white'
            }`}
          >
            <span className="line-clamp-3 text-[11px] leading-tight font-black text-slate-900">
              {overlaySymbolDrag.noteText}
            </span>
          </div>
        ) : overlaySymbolDrag.symbol ? (
          <div
            className={`pointer-events-none flex h-24 w-32 flex-col items-center justify-center gap-1 rounded-xl border-2 p-2 text-center shadow-lg select-none ${
              isOverTrash
                ? 'scale-90 border-rose-500 bg-rose-50 opacity-85 ring-4 ring-rose-500/80'
                : overlaySymbolDrag.symbolRole === 'alternative'
                  ? 'rotate-1 border-amber-400 bg-amber-50'
                  : 'rotate-1 border-blue-400 bg-white'
            }`}
          >
            <img
              src={overlaySymbolDrag.symbol.imageUrl}
              alt={overlaySymbolDrag.symbol.label}
              draggable={false}
              decoding="async"
              className="pointer-events-none h-12 w-12 select-none object-contain"
            />
            <span
              className={`line-clamp-1 text-xs font-black ${
                overlaySymbolDrag.symbolRole === 'alternative'
                  ? 'text-amber-950'
                  : 'text-slate-900'
              }`}
            >
              {overlaySymbolDrag.symbol.label}
            </span>
          </div>
        ) : null
      ) : overlayDrag ? (
        <div
          className={`pointer-events-none select-none rounded-2xl shadow-lg ${
            isOverTrash
              ? 'scale-90 opacity-85 ring-4 ring-rose-500/80'
              : 'rotate-1'
          }`}
        >
          <PersonAvatar
            person={overlayDrag.person}
            size="sm"
            frameTone={
              isDutySlot && longestSinceClientIds.has(overlayDrag.person.id)
                ? 'teal'
                : 'default'
            }
          />
        </div>
      ) : null}
    </DragOverlay>,
    document.body
  );
});

type QuickAssignTab = 'present' | 'extra' | 'guest';

const RoleDropZone = memo(function RoleDropZone({
  slotId,
  cardId,
  acceptRole,
  isMatchingDropOver,
  assignedPeople,
  availablePeople,
  extraAvailablePeople = [],
  grow = false,
  removeIcon,
  onRemovePerson,
  onQuickAssign,
  onQuickEnableAndAssign,
  onOpenOneDayCreate,
  renderPersonBadges,
  renderPersonCornerBubble,
  getPersonFrameTone,
}: {
  slotId: string;
  cardId: string;
  acceptRole: PersonRole;
  isMatchingDropOver: boolean;
  assignedPeople: Person[];
  availablePeople: Person[];
  extraAvailablePeople?: Person[];
  grow?: boolean;
  removeIcon?: 'x' | 'trash';
  onRemovePerson: (personId: string) => void;
  onQuickAssign: (personId: string) => void;
  onQuickEnableAndAssign?: (person: Person) => void;
  onOpenOneDayCreate?: () => void;
  renderPersonBadges?: (person: Person) => ReactNode;
  renderPersonCornerBubble?: (person: Person) => ReactNode;
  getPersonFrameTone?: (person: Person) => 'default' | 'teal';
}) {
  const { t } = useTranslation();
  const isStaffZone = acceptRole === 'staff';
  const [pickerOpen, setPickerOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<QuickAssignTab>('present');
  const [popoverStyle, setPopoverStyle] = useState<{
    left: number;
    top?: number;
    bottom?: number;
  }>({ left: 12, top: 12 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const extraSections = useMemo(() => {
    const absent = extraAvailablePeople.filter((p) => p.presenceMode !== 'adjacent');
    const adjacent = extraAvailablePeople.filter((p) => p.presenceMode === 'adjacent');
    const sections: Array<{ key: string; label: string; people: Person[] }> = [];
    if (absent.length > 0) {
      sections.push({
        key: 'absent',
        label: t('wizard.quickAssignSubAbsent'),
        people: absent,
      });
    }
    if (adjacent.length > 0) {
      sections.push({
        key: 'adjacent',
        label: t('wizard.quickAssignSubAdjacent'),
        people: adjacent,
      });
    }
    return sections;
  }, [extraAvailablePeople, t]);

  const tabs = useMemo(() => {
    const items: Array<{ id: QuickAssignTab; label: string; count?: number }> = [];
    if (availablePeople.length > 0) {
      items.push({
        id: 'present',
        label: t('wizard.quickAssignTabPresent'),
        count: availablePeople.length,
      });
    }
    if (extraAvailablePeople.length > 0 && onQuickEnableAndAssign) {
      items.push({
        id: 'extra',
        label: t('wizard.quickAssignTabExtra'),
        count: extraAvailablePeople.length,
      });
    }
    if (onOpenOneDayCreate) {
      items.push({
        id: 'guest',
        label: t(
          isStaffZone ? 'wizard.quickAssignTabGuestStaff' : 'wizard.quickAssignTabGuestClient'
        ),
      });
    }
    return items;
  }, [availablePeople.length, extraAvailablePeople.length, isStaffZone, onOpenOneDayCreate, onQuickEnableAndAssign, t]);

  useEffect(() => {
    if (!pickerOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setPickerOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPickerOpen(false);
      }
    };
    const handleResize = () => setPickerOpen(false);

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [pickerOpen]);

  const hasAnyOptions = tabs.length > 0;

  useEffect(() => {
    if (!hasAnyOptions) {
      setPickerOpen(false);
      return;
    }
    if (pickerOpen && !tabs.some((tab) => tab.id === activeTab)) {
      setActiveTab(tabs[0].id);
    }
  }, [activeTab, hasAnyOptions, pickerOpen, tabs]);

  const togglePicker = () => {
    if (pickerOpen) {
      setPickerOpen(false);
      return;
    }
    setActiveTab(tabs[0]?.id ?? 'present');
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) {
      const popoverWidth = Math.min(352, window.innerWidth - 24);
      const estimatedHeight = 320;
      const left = Math.max(
        12,
        Math.min(rect.left, window.innerWidth - popoverWidth - 12)
      );
      const openAbove =
        rect.bottom + 8 + estimatedHeight > window.innerHeight - 12 &&
        rect.top > estimatedHeight + 12;
      setPopoverStyle(
        openAbove
          ? { left, bottom: window.innerHeight - rect.top + 8 }
          : { left, top: rect.bottom + 8 }
      );
    }
    setPickerOpen(true);
  };

  const containerStyle = isStaffZone
    ? isMatchingDropOver
      ? 'border-emerald-600 bg-emerald-100 ring-2 ring-emerald-400'
      : 'border-emerald-300 bg-emerald-50/50'
    : isMatchingDropOver
      ? 'border-blue-600 bg-sky-100 ring-2 ring-blue-400'
      : 'border-blue-300 bg-sky-50/50';

  const placeholderButtonStyle = isStaffZone
    ? 'border-emerald-400/80 bg-white/60 text-emerald-600 hover:border-emerald-600 hover:bg-emerald-50 hover:text-emerald-700'
    : 'border-blue-400/80 bg-white/60 text-blue-600 hover:border-blue-600 hover:bg-sky-50 hover:text-blue-700';

  const actionLabel = isStaffZone
    ? t('wizard.quickAssignStaff')
    : t('wizard.quickAssignClient');

  return (
    <div
      className={`wizard-role-zone-${acceptRole} rounded-2xl border-2 border-dashed p-2 transition-colors ${containerStyle} ${
        grow ? 'flex flex-1 flex-col' : ''
      }`}
    >
      <div
        className={`flex flex-wrap gap-2 ${
          assignedPeople.length === 0 && !hasAnyOptions ? 'min-h-[86px]' : ''
        }`}
      >
        {assignedPeople.map((person) => (
          <DraggableAssignedPerson
            key={person.id}
            slotId={slotId}
            cardId={cardId}
            person={person}
            onRemovePerson={onRemovePerson}
            removeIcon={removeIcon}
            extraBadges={renderPersonBadges?.(person)}
            cornerBubble={renderPersonCornerBubble?.(person)}
            frameTone={getPersonFrameTone?.(person)}
          />
        ))}

        {hasAnyOptions && (
          <button
            ref={triggerRef}
            type="button"
            onClick={togglePicker}
            aria-label={actionLabel}
            title={actionLabel}
            aria-expanded={pickerOpen}
            className={`inline-flex h-[86px] w-22 shrink-0 items-center justify-center rounded-xl border-2 border-dashed transition ${placeholderButtonStyle}`}
          >
            <Plus className="h-8 w-8 stroke-[2.25]" />
          </button>
        )}
      </div>

      {pickerOpen &&
        hasAnyOptions &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            style={popoverStyle}
            className="fixed z-50 flex w-[min(22rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl ring-1 ring-slate-900/5"
          >
            {tabs.length > 1 && (
              <div
                role="tablist"
                aria-label={actionLabel}
                className="flex shrink-0 items-center gap-1 border-b border-slate-200 bg-slate-100/80 p-1.5"
              >
                {tabs.map((tab) => {
                  const isSelected = activeTab === tab.id;
                  const activeTabStyle = isStaffZone
                    ? 'bg-white text-emerald-800 shadow-xs ring-1 ring-emerald-200'
                    : 'bg-white text-blue-800 shadow-xs ring-1 ring-blue-200';
                  const badgeStyle = isSelected
                    ? isStaffZone
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-blue-100 text-blue-800'
                    : 'bg-slate-200/80 text-slate-600';

                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      title={
                        tab.id === 'extra'
                          ? t(
                              isStaffZone
                                ? 'wizard.quickAssignAbsentStaff'
                                : 'wizard.quickAssignMoreClients'
                            )
                          : undefined
                      }
                      onClick={() => setActiveTab(tab.id)}
                      className={`flex flex-1 items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-xs font-extrabold transition ${
                        isSelected
                          ? activeTabStyle
                          : 'text-slate-600 hover:bg-white/60 hover:text-slate-900'
                      }`}
                    >
                      {tab.id === 'guest' && <UserPlus className="h-3.5 w-3.5 shrink-0" />}
                      <span className="truncate">{tab.label}</span>
                      {tab.count !== undefined && (
                        <span
                          className={`inline-flex min-w-4.5 items-center justify-center rounded-full px-1 py-0.25 text-[10px] font-black tabular-nums ${badgeStyle}`}
                        >
                          {tab.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            <AlwaysVisibleScrollArea
              viewportClassName="max-h-64 p-2.5"
              resetKey={`${pickerOpen}-${activeTab}`}
            >
              {activeTab === 'present' && availablePeople.length > 0 && (
                <div role="tabpanel" className="flex flex-wrap justify-center gap-2 p-0.5">
                  {availablePeople.map((person) => (
                    <button
                      key={person.id}
                      type="button"
                      onClick={() => {
                        onQuickAssign(person.id);
                        setPickerOpen(false);
                      }}
                      className="relative rounded-2xl transition hover:scale-[1.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    >
                      <PersonAvatar
                        person={person}
                        size="sm"
                        frameTone={getPersonFrameTone?.(person)}
                      />
                      {renderPersonCornerBubble?.(person)}
                    </button>
                  ))}
                </div>
              )}

              {activeTab === 'extra' &&
                extraSections.length > 0 &&
                onQuickEnableAndAssign && (
                  <div role="tabpanel">
                    {extraSections.map((section, sectionIdx) => (
                      <div
                        key={section.key}
                        className={
                          sectionIdx > 0 ? 'mt-2.5 border-t border-slate-200 pt-2.5' : ''
                        }
                      >
                        <div className="mb-1.5 px-1 text-center text-[10px] font-extrabold tracking-wider text-slate-500 uppercase">
                          {section.label}
                        </div>
                        <div className="flex flex-wrap justify-center gap-2 p-0.5">
                          {section.people.map((person) => (
                            <button
                              key={person.id}
                              type="button"
                              onClick={() => {
                                onQuickEnableAndAssign(person);
                                setPickerOpen(false);
                              }}
                              className="relative rounded-2xl opacity-80 transition hover:scale-[1.03] hover:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                            >
                              <PersonAvatar person={person} size="sm" />
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

              {activeTab === 'guest' && onOpenOneDayCreate && (
                <div role="tabpanel" className="flex flex-col items-center gap-2.5 p-1 text-center">
                  <p className="text-xs font-semibold text-slate-600">
                    {t(
                      isStaffZone
                        ? 'wizard.quickAssignOneDayStaffHint'
                        : 'wizard.quickAssignOneDayClientHint'
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setPickerOpen(false);
                      onOpenOneDayCreate();
                    }}
                    className={`flex w-full items-center justify-center gap-1.5 rounded-xl border-2 border-dashed px-3 py-2.5 text-xs font-extrabold transition ${
                      isStaffZone
                        ? 'border-emerald-300 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100'
                        : 'border-blue-300 bg-sky-50/70 text-blue-800 hover:bg-sky-100'
                    }`}
                  >
                    <UserPlus className="h-4 w-4" />
                    <span>
                      {t(
                        isStaffZone
                          ? 'wizard.quickAssignOneDayStaff'
                          : 'wizard.quickAssignOneDayClient'
                      )}
                    </span>
                  </button>
                </div>
              )}
            </AlwaysVisibleScrollArea>
          </div>,
          document.body
        )}
    </div>
  );
});

const ActivitySymbolSlotBox = memo(function ActivitySymbolSlotBox({
  slotId,
  cardId,
  symbolRole,
  symbol,
  noteText,
  compact,
  placeholderLabel,
  onPick,
}: {
  slotId: string;
  cardId: string;
  symbolRole: ActivitySymbolRole;
  symbol?: SymbolItem;
  noteText?: string;
  compact: boolean;
  placeholderLabel: string;
  onPick: () => void;
}) {
  const { i18n } = useTranslation();
  const isAlternative = symbolRole === 'alternative';
  const hasNote = Boolean(noteText?.trim());
  const hasContent = Boolean(symbol || hasNote);
  const { isOver, active, setNodeRef: setDropRef } = useDroppable({
    id: `drop-symbol-slot:${slotId}:${cardId}:${symbolRole}`,
    resizeObserverConfig: DROPPABLE_NO_RESIZE_OBSERVER,
    data: {
      kind: 'symbol-slot',
      slotId,
      cardId,
      symbolRole,
    } satisfies WizardDropData,
  });

  const activeSymbolDrag = getActiveDragInfo(active).symbolDrag;

  const {
    attributes,
    listeners,
    setNodeRef: setDragRef,
    isDragging,
  } = useDraggable({
    id: `card-symbol:${slotId}:${cardId}:${symbolRole}`,
    disabled: !hasContent,
    data: symbol
      ? ({
          kind: 'card-symbol',
          slotId,
          cardId,
          symbolRole,
          symbol,
        } satisfies ActiveSymbolDragItem)
      : hasNote
        ? ({
            kind: 'card-symbol',
            slotId,
            cardId,
            symbolRole,
            noteText: noteText!.trim(),
          } satisfies ActiveSymbolDragItem)
        : undefined,
  });

  const setCombinedRef = useCallback(
    (node: HTMLButtonElement | null) => {
      setDropRef(node);
      setDragRef(node);
    },
    [setDropRef, setDragRef]
  );

  const isSameSource =
    activeSymbolDrag !== null &&
    activeSymbolDrag.cardId === cardId &&
    activeSymbolDrag.symbolRole === symbolRole;
  const isSymbolDropOver = isOver && activeSymbolDrag !== null && !isSameSource;

  const baseTone = hasNote
    ? isAlternative
      ? isSymbolDropOver
        ? 'border-amber-500 bg-amber-100/90 ring-2 ring-amber-400'
        : 'border-amber-300 bg-amber-50/70 hover:border-amber-500 hover:bg-amber-50'
      : isSymbolDropOver
        ? 'border-blue-500 bg-blue-100/80 ring-2 ring-blue-400'
        : 'border-amber-300 bg-amber-50/40 hover:border-amber-500 hover:bg-amber-50/70'
    : isAlternative
      ? isSymbolDropOver
        ? 'border-amber-500 bg-amber-100/90 ring-2 ring-amber-400'
        : 'border-amber-300 bg-amber-50/50 hover:border-amber-500 hover:bg-amber-50'
      : isSymbolDropOver
        ? 'border-blue-500 bg-blue-100/80 ring-2 ring-blue-400'
        : 'border-slate-300 bg-slate-50 hover:border-blue-500 hover:bg-blue-50';

  return (
    <button
      ref={setCombinedRef}
      type="button"
      onClick={onPick}
      {...(hasContent ? listeners : {})}
      {...(hasContent ? attributes : {})}
      onContextMenu={hasContent ? (e) => e.preventDefault() : undefined}
      onDragStart={hasContent ? (e) => e.preventDefault() : undefined}
      className={`relative flex h-24 w-full shrink-0 flex-col items-center justify-center gap-1 rounded-xl ${
        hasNote ? 'border-2 border-solid' : 'border-2 border-dashed'
      } text-center transition ${compact ? 'p-1.5' : 'p-2'} ${baseTone} ${
        hasContent ? 'touch-drag-item cursor-grab active:cursor-grabbing' : ''
      } ${isDragging ? 'scale-95 opacity-35' : ''}`}
    >
      {symbol ? (
        <>
          <img
            src={symbol.imageUrl}
            alt={symbol.label}
            draggable={false}
            decoding="async"
            className={`pointer-events-none select-none object-contain ${
              compact ? 'h-12 w-12' : 'h-14 w-14'
            }`}
          />
          <span
            className={`line-clamp-1 font-black ${
              compact ? 'text-[11px]' : 'text-xs'
            } ${isAlternative ? 'text-amber-950' : 'text-slate-900'}`}
          >
            {symbol.label}
          </span>
        </>
      ) : hasNote ? (
        <>
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100/90 px-2 py-0.5 text-[10px] font-black text-amber-900 uppercase">
            <StickyNote className="h-3 w-3 shrink-0" aria-hidden="true" />
          </span>
          <div className="flex w-full min-w-0 flex-1 items-center justify-center">
            <FittedCardLabel
              text={noteText!.trim()}
              lang={i18n.language}
              baseFontPx={compact ? 11.5 : 13}
              minFontPx={8}
              maxHeightPx={56}
              maxLines={4}
              className={`font-black ${
                isAlternative ? 'text-amber-950' : 'text-slate-900'
              }`}
            />
          </div>
        </>
      ) : (
        <>
          <ImagePlus
            className={`${compact ? 'h-6 w-6' : 'h-7 w-7'} ${
              isAlternative ? 'text-amber-500' : 'text-slate-400'
            }`}
          />
          <span
            className={`font-bold ${compact ? 'text-[11px]' : 'text-xs'} ${
              isAlternative ? 'text-amber-900' : 'text-slate-600'
            }`}
          >
            {placeholderLabel}
          </span>
        </>
      )}
    </button>
  );
});

const AssociationCardEditor = memo(function AssociationCardEditor({
  slot,
  card,
  supportsAlternative,
  symbolsById,
  presentStaff,
  presentClients,
  staffMap,
  clientMap,
  extraStaff = [],
  extraClients = [],
  partialAppointmentsByClientId,
  canRemove,
  isExiting = false,
  onPickSymbol,
  onPickAlternative,
  onClearAlternative,
  onAssignStaff,
  onQuickEnableAndAssignStaff,
  onQuickEnableAndAssignClient,
  onOpenOneDayStaff,
  onOpenOneDayClient,
  onUpdateCard,
  onRemoveCard,
}: {
  slot: TemplateSlot;
  card: AssociationCard;
  supportsAlternative: boolean;
  symbolsById: Map<string, SymbolItem>;
  presentStaff: Person[];
  presentClients: Person[];
  staffMap: Map<string, Person>;
  clientMap: Map<string, Person>;
  extraStaff?: Person[];
  extraClients?: Person[];
  partialAppointmentsByClientId: Map<string, AssociationCard[]>;
  canRemove: boolean;
  isExiting?: boolean;
  onPickSymbol: (slotId: string, cardId: string) => void;
  onPickAlternative: (slotId: string, cardId: string) => void;
  onClearAlternative: (slotId: string, card: AssociationCard) => void;
  onAssignStaff: (slot: TemplateSlot, cardId: string, staffId: string) => void;
  onQuickEnableAndAssignStaff?: (
    staff: Person,
    targetSlot?: TemplateSlot,
    targetCardId?: string
  ) => void;
  onQuickEnableAndAssignClient?: (
    client: Person,
    targetSlot?: TemplateSlot,
    targetCardId?: string
  ) => void;
  onOpenOneDayStaff?: (slotId: string, cardId: string) => void;
  onOpenOneDayClient?: (slotId: string, cardId: string) => void;
  onUpdateCard: (slotId: string, next: AssociationCard) => void;
  onRemoveCard: (slot: TemplateSlot, card: AssociationCard) => void;
}) {
  const { t } = useTranslation();
  const slotId = slot.id;

  const { isOver, active, setNodeRef } = useDroppable({
    id: `drop-card:${slotId}:${card.id}`,
    disabled: isExiting,
    resizeObserverConfig: DROPPABLE_NO_RESIZE_OBSERVER,
    data: { kind: 'card', slotId, cardId: card.id } satisfies WizardDropData,
  });

  const dragInfo = getActiveDragInfo(active);
  const activeDragRole = dragInfo.personRole;
  const activeDragSourceCardId = dragInfo.sourceCardId;
  const activeSymbolDrag = dragInfo.symbolDrag;

  const isActivePersonDropTarget =
    isOver && activeDragRole !== null && activeDragSourceCardId !== card.id;
  const isActiveSymbolDropTarget =
    isOver && activeSymbolDrag !== null && activeSymbolDrag.cardId !== card.id;

  const primaryRef = card.symbols.find((s) => s.role === 'primary');
  const primarySymbolId = primaryRef?.symbolId;
  const primarySymbol = primarySymbolId ? symbolsById.get(primarySymbolId) : undefined;
  const primaryNoteText = isNoteSymbolRef(primaryRef) ? primaryRef?.noteText : undefined;
  const altRef = card.symbols.find((s) => s.role === 'alternative');
  const altSymbolId = altRef?.symbolId;
  const altSymbol = altSymbolId ? symbolsById.get(altSymbolId) : undefined;
  const altNoteText = isNoteSymbolRef(altRef) ? altRef?.noteText : undefined;

  const assignedStaff = useMemo(
    () =>
      card.staffIds
        .map((id) => staffMap.get(id))
        .filter((p): p is Person => Boolean(p)),
    [card.staffIds, staffMap]
  );
  const assignedClients = useMemo(
    () =>
      card.clientIds
        .map((id) => clientMap.get(id))
        .filter((p): p is Person => Boolean(p)),
    [card.clientIds, clientMap]
  );

  const availableStaff = useMemo(
    () => presentStaff.filter((p) => !card.staffIds.includes(p.id)),
    [presentStaff, card.staffIds]
  );
  const availableClients = useMemo(
    () => presentClients.filter((p) => !card.clientIds.includes(p.id)),
    [presentClients, card.clientIds]
  );

  const handlePickPrimary = useCallback(() => {
    onPickSymbol(slotId, card.id);
  }, [onPickSymbol, slotId, card.id]);

  const handlePickAlt = useCallback(() => {
    onPickAlternative(slotId, card.id);
  }, [onPickAlternative, slotId, card.id]);

  const handleRemoveStaffPerson = useCallback(
    (pid: string) =>
      onUpdateCard(slotId, {
        ...card,
        staffIds: card.staffIds.filter((id) => id !== pid),
      }),
    [card, onUpdateCard, slotId]
  );

  const handleQuickAssignStaff = useCallback(
    (pid: string) => {
      if (pid) {
        onAssignStaff(slot, card.id, pid);
      }
    },
    [card.id, onAssignStaff, slot]
  );

  const handleQuickEnableStaff = useCallback(
    (staff: Person) => onQuickEnableAndAssignStaff?.(staff, slot, card.id),
    [card.id, onQuickEnableAndAssignStaff, slot]
  );

  const handleOpenOneDayStaffForCard = useCallback(
    () => onOpenOneDayStaff?.(slotId, card.id),
    [card.id, onOpenOneDayStaff, slotId]
  );

  const handleRemoveClientPerson = useCallback(
    (pid: string) =>
      onUpdateCard(slotId, {
        ...card,
        clientIds: card.clientIds.filter((id) => id !== pid),
      }),
    [card, onUpdateCard, slotId]
  );

  const handleQuickAssignClient = useCallback(
    (pid: string) => {
      if (pid && !card.clientIds.includes(pid)) {
        onUpdateCard(slotId, { ...card, clientIds: [...card.clientIds, pid] });
      }
    },
    [card, onUpdateCard, slotId]
  );

  const handleQuickEnableClient = useCallback(
    (client: Person) => onQuickEnableAndAssignClient?.(client, slot, card.id),
    [card.id, onQuickEnableAndAssignClient, slot]
  );

  const handleOpenOneDayClientForCard = useCallback(
    () => onOpenOneDayClient?.(slotId, card.id),
    [card.id, onOpenOneDayClient, slotId]
  );

  const renderClientPartialBadges = useCallback(
    (person: Person) => {
      const partials = partialAppointmentsByClientId.get(person.id) ?? [];
      if (partials.length === 0) return null;
      return (
        <div className="flex w-22 flex-col gap-0.5">
          {partials.map((appt) => {
            const symLabel = getCardSymbolRefLabel(appt.symbols[0], symbolsById);
            const text = `${appt.startTime ?? ''} ${appt.label || symLabel}`.trim();
            return (
              <span
                key={appt.id}
                title={text}
                className="truncate rounded-md border border-amber-300 bg-amber-50 px-1 py-0.5 text-center text-[10px] font-extrabold text-amber-900"
              >
                {text}
              </span>
            );
          })}
        </div>
      );
    },
    [partialAppointmentsByClientId, symbolsById]
  );

  const cardContainerHighlight = isActivePersonDropTarget
    ? activeDragRole === 'staff'
      ? 'border-emerald-500 bg-emerald-50/30 ring-2 ring-emerald-400/70'
      : 'border-blue-500 bg-sky-50/30 ring-2 ring-blue-400/70'
    : isActiveSymbolDropTarget
      ? 'border-blue-500 bg-blue-50/30 ring-2 ring-blue-400/70'
      : 'border-slate-200 bg-white';

  return (
    <div
      ref={setNodeRef}
      className={`relative flex h-full flex-col rounded-3xl border-2 p-2.5 shadow-xs transition-colors [contain:layout_style] ${cardContainerHighlight}`}
    >
      {canRemove && (
        <div className="mb-1.5 flex items-center justify-end border-b border-slate-100 pb-1.5">
          <button
            type="button"
            onClick={() => onRemoveCard(slot, card)}
            title={t('wizard.removeCard')}
            aria-label={t('wizard.removeCard')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-400 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="flex flex-1 flex-col gap-2">
        {/* Prominent Visual Symbol Button(s) */}
        {supportsAlternative ? (
          <div className="grid grid-cols-2 gap-1.5">
            <ActivitySymbolSlotBox
              slotId={slotId}
              cardId={card.id}
              symbolRole="primary"
              symbol={primarySymbol}
              noteText={primaryNoteText}
              compact
              placeholderLabel={t('wizard.primaryActivityLabel')}
              onPick={handlePickPrimary}
            />

            <div className="relative">
              <ActivitySymbolSlotBox
                slotId={slotId}
                cardId={card.id}
                symbolRole="alternative"
                symbol={altSymbol}
                noteText={altNoteText}
                compact
                placeholderLabel={t('wizard.pickAlternative')}
                onPick={handlePickAlt}
              />
              {(altSymbol || altNoteText) && (
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onClearAlternative(slotId, card);
                  }}
                  title={t('wizard.clearAlternative')}
                  aria-label={t('wizard.clearAlternative')}
                  className="absolute -top-1.5 -left-1.5 z-10 flex h-6 w-6 items-center justify-center rounded-full border border-amber-300 bg-white text-xs font-bold text-slate-600 shadow-xs hover:border-rose-400 hover:bg-rose-50 hover:text-rose-600"
                >
                  ×
                </button>
              )}
            </div>
          </div>
        ) : (
          <ActivitySymbolSlotBox
            slotId={slotId}
            cardId={card.id}
            symbolRole="primary"
            symbol={primarySymbol}
            noteText={primaryNoteText}
            compact={false}
            placeholderLabel={t('wizard.pickSymbol')}
            onPick={handlePickPrimary}
          />
        )}

        {/* Strictly Separated Staff Pool (Top) & Client Pool (Bottom) */}
        <RoleDropZone
          slotId={slotId}
          cardId={card.id}
          acceptRole="staff"
          isMatchingDropOver={isActivePersonDropTarget && activeDragRole === 'staff'}
          assignedPeople={assignedStaff}
          availablePeople={availableStaff}
          extraAvailablePeople={extraStaff}
          removeIcon="trash"
          onRemovePerson={handleRemoveStaffPerson}
          onQuickAssign={handleQuickAssignStaff}
          onQuickEnableAndAssign={onQuickEnableAndAssignStaff ? handleQuickEnableStaff : undefined}
          onOpenOneDayCreate={onOpenOneDayStaff ? handleOpenOneDayStaffForCard : undefined}
        />

        <RoleDropZone
          slotId={slotId}
          cardId={card.id}
          acceptRole="client"
          isMatchingDropOver={isActivePersonDropTarget && activeDragRole === 'client'}
          assignedPeople={assignedClients}
          availablePeople={availableClients}
          extraAvailablePeople={extraClients}
          grow
          onRemovePerson={handleRemoveClientPerson}
          onQuickAssign={handleQuickAssignClient}
          onQuickEnableAndAssign={onQuickEnableAndAssignClient ? handleQuickEnableClient : undefined}
          onOpenOneDayCreate={onOpenOneDayClient ? handleOpenOneDayClientForCard : undefined}
          renderPersonBadges={renderClientPartialBadges}
        />
      </div>
    </div>
  );
});

function DutySlotEditor({
  slot,
  duty,
  card,
  symbolsById,
  presentClients,
  lastAssignedByClientId,
  longestSinceClientIds,
  autoFillBadge,
  shortfall,
  busyMode,
  onSuggest,
  onUpdateCard,
}: {
  slot: TemplateSlot;
  duty?: Duty;
  card: AssociationCard;
  symbolsById: Map<string, SymbolItem>;
  presentClients: Person[];
  lastAssignedByClientId: Record<string, string | null>;
  longestSinceClientIds: Set<string>;
  autoFillBadge: boolean;
  shortfall: boolean;
  busyMode: DutyAutoAssignMode | null;
  onSuggest: (mode: DutyAutoAssignMode) => void;
  onUpdateCard: (next: AssociationCard) => void;
}) {
  const { t, i18n } = useTranslation();

  const { isOver, active, setNodeRef } = useDroppable({
    id: `drop-card:${slot.id}:${card.id}`,
    resizeObserverConfig: DROPPABLE_NO_RESIZE_OBSERVER,
    data: { kind: 'card', slotId: slot.id, cardId: card.id } satisfies WizardDropData,
  });

  const activeDragRole = getActiveDragInfo(active).personRole;
  const isCardOver = isOver && activeDragRole === 'client';
  const symbolId =
    duty?.symbolId ??
    card.symbols.find((s) => s.role === 'primary')?.symbolId ??
    slot.fixedSymbolId;
  const dutySym = symbolId ? symbolsById.get(symbolId) : undefined;
  const targetCount = duty?.assigneeCount ?? 1;
  const excludedSet = useMemo(
    () => new Set(duty?.excludedClientIds ?? []),
    [duty?.excludedClientIds]
  );

  const clientMap = useMemo(
    () => new Map(presentClients.map((p) => [p.id, p])),
    [presentClients]
  );
  const assignedClients = card.clientIds
    .map((id) => clientMap.get(id))
    .filter((p): p is Person => Boolean(p));
  const availableClients = presentClients.filter((p) => !card.clientIds.includes(p.id));
  const capacityMet = assignedClients.length >= targetCount;

  return (
    <div
      ref={setNodeRef}
      className={`rounded-3xl border-2 p-5 shadow-xs transition-colors ${
        isCardOver
          ? 'border-blue-500 bg-sky-50/40 ring-2 ring-blue-400/70'
          : 'border-teal-200 bg-white'
      }`}
    >
      <div className="mb-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-2xl border-2 border-teal-300 bg-teal-50/60 p-2">
            {dutySym ? (
              <img
                src={dutySym.imageUrl}
                alt={dutySym.label}
                draggable={false}
                decoding="async"
                className="pointer-events-none h-20 w-20 select-none object-contain"
              />
            ) : (
              <ClipboardCheck className="h-10 w-10 text-teal-600" />
            )}
          </div>
          <div className="space-y-1.5">
            <h2 className="text-2xl font-black text-slate-900">
              {duty?.name ?? slot.title}
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full px-3 py-0.5 text-xs font-extrabold ${
                  capacityMet
                    ? 'bg-emerald-100 text-emerald-900'
                    : 'bg-amber-100 text-amber-900'
                }`}
              >
                {t('wizard.dutyCapacityCounter', {
                  assigned: assignedClients.length,
                  target: targetCount,
                })}
              </span>
              {autoFillBadge && (
                <span className="inline-flex items-center gap-1 rounded-full bg-teal-100 px-3 py-0.5 text-xs font-extrabold text-teal-900">
                  <Sparkles className="h-3.5 w-3.5" />
                  {t('wizard.dutyAutoFilledBadge')}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busyMode !== null}
            onClick={() => onSuggest('longest_since')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-teal-300 bg-teal-50 px-3.5 py-2 text-sm font-extrabold text-teal-900 transition hover:bg-teal-100 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            <span>{t('wizard.dutyAutoSuggestBtn')}</span>
          </button>
          <button
            type="button"
            disabled={busyMode !== null}
            onClick={() => onSuggest('random')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            <Shuffle className="h-4 w-4" />
            <span>{t('wizard.dutyRandomBtn')}</span>
          </button>
        </div>
      </div>

      {shortfall && assignedClients.length < targetCount && (
        <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-900">
          {t('wizard.dutyShortfallHint', {
            assigned: assignedClients.length,
            target: targetCount,
          })}
        </div>
      )}

      <RoleDropZone
        slotId={slot.id}
        cardId={card.id}
        acceptRole="client"
        isMatchingDropOver={isCardOver}
        assignedPeople={assignedClients}
        availablePeople={availableClients}
        onRemovePerson={(pid) =>
          onUpdateCard({
            ...card,
            staffIds: [],
            clientIds: card.clientIds.filter((id) => id !== pid),
          })
        }
        onQuickAssign={(pid) => {
          if (pid && !card.clientIds.includes(pid)) {
            onUpdateCard({
              ...card,
              staffIds: [],
              clientIds: [...card.clientIds, pid],
            });
          }
        }}
        renderPersonBadges={(person) => {
          const lastDate = lastAssignedByClientId[person.id] ?? null;
          const isExcluded =
            excludedSet.has(person.id) || !isClientEligibleForDuties(person);
          const formattedShortDate = lastDate
            ? formatLocalizedShortDate(lastDate, i18n.language)
            : null;
          return (
            <div className="flex w-22 flex-col gap-0.5">
              <span
                title={
                  formattedShortDate
                    ? t('wizard.dutyLastDone', { date: formattedShortDate })
                    : t('wizard.dutyNeverDone')
                }
                className="inline-flex w-full items-center justify-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-1 py-0.5 text-center text-[10px] font-extrabold leading-tight text-slate-700"
              >
                {formattedShortDate ? (
                  <>
                    <Clock className="h-3 w-3 shrink-0 text-slate-500" aria-hidden="true" />
                    <span className="whitespace-nowrap tabular-nums">
                      {formattedShortDate}
                    </span>
                  </>
                ) : (
                  <span className="truncate">{t('wizard.dutyNeverDone')}</span>
                )}
              </span>
              {isExcluded && (
                <span className="w-full truncate rounded-md border border-rose-300 bg-rose-50 px-1 py-0.5 text-center text-[10px] font-extrabold leading-tight text-rose-800">
                  {t('wizard.dutyExcludedOverride')}
                </span>
              )}
            </div>
          );
        }}
        renderPersonCornerBubble={(person) =>
          longestSinceClientIds.has(person.id) ? (
            <span
              title={t('wizard.dutyLongestSinceBubble')}
              className="pointer-events-none absolute -top-1.5 -left-1.5 z-10 inline-flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-teal-600 text-white shadow-xs"
            >
              <History className="h-3.5 w-3.5" />
            </span>
          ) : null
        }
        getPersonFrameTone={(person) =>
          longestSinceClientIds.has(person.id) ? 'teal' : 'default'
        }
      />
    </div>
  );
}

function addMinutesToTime(hhmm: string, deltaMinutes: number): string {
  const mins = Math.min(23 * 60 + 59, timeToMinutes(hhmm) + deltaMinutes);
  const h = String(Math.floor(mins / 60)).padStart(2, '0');
  const m = String(mins % 60).padStart(2, '0');
  return `${h}:${m}`;
}

function DeleteAppointmentConfirmDialog({
  appointment,
  symbolsById,
  onDeleteToday,
  onDeleteRecurring,
  onClose,
}: {
  appointment: AssociationCard | null;
  symbolsById: Map<string, SymbolItem>;
  onDeleteToday: (appointmentId: string) => void;
  onDeleteRecurring?: (
    appointmentId: string,
    recurringAppointmentId: string
  ) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [step, setStep] = useState<'choose' | 'confirm_series'>('choose');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setStep('choose');
    setBusy(false);
    setError(null);
  }, [appointment]);

  useEffect(() => {
    if (!appointment) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        event.stopPropagation();
        if (step === 'confirm_series') {
          setStep('choose');
        } else {
          onClose();
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [appointment, busy, step, onClose]);

  if (!appointment || typeof document === 'undefined') {
    return null;
  }

  const symLabel = getCardSymbolRefLabel(appointment.symbols[0], symbolsById);
  const title = symLabel || appointment.label || t('display.specialAppointmentBadge');
  const time = appointment.startTime
    ? appointment.endTime
      ? `${appointment.startTime} – ${appointment.endTime}`
      : appointment.startTime
    : '';
  const recurringId = appointment.recurringAppointmentId;

  const handleConfirmSeriesDelete = async () => {
    if (!recurringId || !onDeleteRecurring || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onDeleteRecurring(appointment.id, recurringId);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-appointment-confirm-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) {
          onClose();
        }
      }}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/65 p-4 backdrop-blur-[2px]"
    >
      <div className="w-[90vw] max-w-md space-y-4 rounded-3xl bg-white p-6 shadow-2xl">
        {!recurringId ? (
          <>
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-100 text-rose-700">
                <Trash2 className="h-5 w-5" />
              </div>
              <div className="min-w-0 space-y-1">
                <h3
                  id="delete-appointment-confirm-title"
                  className="text-lg font-black text-slate-900"
                >
                  {t('wizard.appointmentDeleteConfirmTitle')}
                </h3>
                <p className="text-sm font-medium text-slate-600">
                  {t('wizard.appointmentDeleteConfirmDesc', { title, time })}
                </p>
              </div>
            </div>
            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-2xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 transition hover:bg-slate-50"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteToday(appointment.id);
                  onClose();
                }}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-rose-600 px-5 py-2 text-sm font-extrabold text-white transition hover:bg-rose-700"
              >
                <Trash2 className="h-4 w-4" />
                <span>{t('wizard.appointmentDeleteConfirmBtn')}</span>
              </button>
            </div>
          </>
        ) : step === 'choose' ? (
          <>
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blue-100 text-blue-700">
                <Repeat className="h-5 w-5" />
              </div>
              <div className="min-w-0 space-y-1">
                <h3
                  id="delete-appointment-confirm-title"
                  className="text-lg font-black text-slate-900"
                >
                  {t('wizard.appointmentDeleteRecurringTitle')}
                </h3>
                <p className="text-sm font-medium text-slate-600">
                  {t('wizard.appointmentDeleteRecurringDesc', { title, time })}
                </p>
              </div>
            </div>
            <div className="flex flex-col gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  onDeleteToday(appointment.id);
                  onClose();
                }}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-extrabold text-amber-950 transition hover:border-amber-400 hover:bg-amber-100"
              >
                <Trash2 className="h-4 w-4" />
                <span>{t('wizard.appointmentDeleteTodayOnlyBtn')}</span>
              </button>
              {onDeleteRecurring && (
                <button
                  type="button"
                  onClick={() => setStep('confirm_series')}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-rose-600 px-4 py-2.5 text-sm font-extrabold text-white transition hover:bg-rose-700"
                >
                  <Repeat className="h-4 w-4" />
                  <span>{t('wizard.appointmentDeleteSeriesBtn')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] w-full rounded-2xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 transition hover:bg-slate-50"
              >
                {t('common.cancel')}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-100 text-rose-700">
                <AlertCircle className="h-5 w-5" />
              </div>
              <div className="min-w-0 space-y-1">
                <h3
                  id="delete-appointment-confirm-title"
                  className="text-lg font-black text-slate-900"
                >
                  {t('wizard.appointmentDeleteSeriesConfirmTitle')}
                </h3>
                <p className="text-sm font-medium text-slate-600">
                  {t('wizard.appointmentDeleteSeriesConfirmDesc', { title })}
                </p>
              </div>
            </div>
            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700">
                {error}
              </div>
            )}
            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={busy}
                onClick={() => setStep('choose')}
                className="min-h-[44px] rounded-2xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
              >
                {t('wizard.appointmentDeleteSeriesBackBtn')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmSeriesDelete()}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-rose-600 px-5 py-2 text-sm font-extrabold text-white transition hover:bg-rose-700 disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" />
                <span>
                  {busy
                    ? t('wizard.appointmentDeleteSeriesBusy')
                    : t('wizard.appointmentDeleteSeriesConfirmBtn')}
                </span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}

function SpecialAppointmentModal({
  open,
  editingAppointment,
  draftSymbolId,
  draftNoteText,
  onOpenSymbolPicker,
  onEditDraftNote,
  isSymbolPickerOpen,
  presentClients,
  symbolsById,
  targetDate,
  onCreateRecurring,
  onSave,
  onDelete,
  onDeleteRecurring,
  onClose,
}: {
  open: boolean;
  editingAppointment: AssociationCard | null;
  draftSymbolId: string | null;
  draftNoteText: string | null;
  onOpenSymbolPicker: () => void;
  onEditDraftNote?: () => void;
  isSymbolPickerOpen: boolean;
  presentClients: Person[];
  symbolsById: Map<string, SymbolItem>;
  targetDate?: string;
  onCreateRecurring?: (input: {
    clientIds: string[];
    symbolId: string;
    startTime: string;
    endTime?: string;
    endsDay: boolean;
    recurrenceType: RecurrenceType;
    weekdays: IsoWeekday[];
  }) => Promise<RecurringAppointment[]>;
  onSave: (card: AssociationCard, isEdit: boolean) => void;
  onDelete?: (appointmentId: string) => void;
  onDeleteRecurring?: (
    appointmentId: string,
    recurringAppointmentId: string
  ) => Promise<void>;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [startTime, setStartTime] = useState('14:00');
  const [endTime, setEndTime] = useState('');
  const [endsDay, setEndsDay] = useState(false);
  const [selectedClientIds, setSelectedClientIds] = useState<string[]>([]);
  const [saveAsRecurring, setSaveAsRecurring] = useState(false);
  const [recurrenceType, setRecurrenceType] = useState<RecurrenceType>('weekly');
  const [recurrenceWeekdays, setRecurrenceWeekdays] = useState<IsoWeekday[]>([1]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  const draftSym = draftSymbolId ? symbolsById.get(draftSymbolId) : undefined;
  const trimmedDraftNote = draftNoteText?.trim() || null;

  const initialSnapshot = useMemo(() => {
    const defaultDay: IsoWeekday = targetDate ? getIsoWeekday(targetDate) : 1;
    const initialRef = editingAppointment?.symbols[0];
    return {
      symbolId: initialRef?.symbolId ?? null,
      noteText: isNoteSymbolRef(initialRef) ? (initialRef?.noteText?.trim() ?? null) : null,
      startTime: editingAppointment?.startTime ?? '14:00',
      endTime: editingAppointment?.endTime ?? '',
      endsDay: Boolean(editingAppointment?.endsDay),
      clientIds: editingAppointment ? [...editingAppointment.clientIds].sort() : [],
      saveAsRecurring: false,
      recurrenceType: 'weekly' as RecurrenceType,
      recurrenceWeekdays: [defaultDay] as IsoWeekday[],
    };
  }, [editingAppointment, targetDate]);

  const isDirty = useMemo(() => {
    if (draftSymbolId !== initialSnapshot.symbolId) return true;
    if (trimmedDraftNote !== initialSnapshot.noteText) return true;
    if (startTime !== initialSnapshot.startTime) return true;
    if (endTime !== initialSnapshot.endTime) return true;
    if (endsDay !== initialSnapshot.endsDay) return true;
    const sortedClients = [...selectedClientIds].sort();
    if (
      sortedClients.length !== initialSnapshot.clientIds.length ||
      sortedClients.some((id, idx) => id !== initialSnapshot.clientIds[idx])
    ) {
      return true;
    }
    if (!editingAppointment) {
      if (saveAsRecurring !== initialSnapshot.saveAsRecurring) return true;
      if (saveAsRecurring) {
        if (recurrenceType !== initialSnapshot.recurrenceType) return true;
        const sortedDays = [...recurrenceWeekdays].sort((a, b) => a - b);
        if (
          sortedDays.length !== initialSnapshot.recurrenceWeekdays.length ||
          sortedDays.some((d, idx) => d !== initialSnapshot.recurrenceWeekdays[idx])
        ) {
          return true;
        }
      }
    }
    return false;
  }, [
    draftSymbolId,
    trimmedDraftNote,
    startTime,
    endTime,
    endsDay,
    selectedClientIds,
    editingAppointment,
    saveAsRecurring,
    recurrenceType,
    recurrenceWeekdays,
    initialSnapshot,
  ]);

  const requestClose = useCallback(() => {
    if (isDirty) {
      setDiscardConfirmOpen(true);
    } else {
      onClose();
    }
  }, [isDirty, onClose]);

  useEffect(() => {
    if (!open) return;
    if (editingAppointment) {
      setStartTime(editingAppointment.startTime ?? '14:00');
      setEndTime(editingAppointment.endTime ?? '');
      setEndsDay(Boolean(editingAppointment.endsDay));
      setSelectedClientIds(editingAppointment.clientIds);
    } else {
      setStartTime('14:00');
      setEndTime('');
      setEndsDay(false);
      setSelectedClientIds([]);
    }
    setSaveAsRecurring(false);
    setRecurrenceType('weekly');
    setRecurrenceWeekdays([targetDate ? getIsoWeekday(targetDate) : 1]);
    setSubmitting(false);
    setFormError(null);
    setDiscardConfirmOpen(false);
    setDeleteConfirmOpen(false);
  }, [open, editingAppointment, targetDate]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (deleteConfirmOpen) return;
      if (discardConfirmOpen) {
        setDiscardConfirmOpen(false);
        return;
      }
      if (!isSymbolPickerOpen) {
        requestClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, isSymbolPickerOpen, discardConfirmOpen, deleteConfirmOpen, requestClose]);

  if (!open || typeof document === 'undefined') {
    return null;
  }

  const toggleClient = (cid: string) => {
    setSelectedClientIds((prev) =>
      prev.includes(cid) ? prev.filter((id) => id !== cid) : [...prev, cid]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);
    if (!startTime || selectedClientIds.length === 0 || (!draftSymbolId && !trimmedDraftNote)) return;
    if (!endsDay && endTime && timeToMinutes(endTime) <= timeToMinutes(startTime)) {
      setFormError(t('wizard.appointmentEndError'));
      return;
    }
    if (
      !editingAppointment &&
      saveAsRecurring &&
      draftSymbolId &&
      recurrenceType === 'weekly' &&
      recurrenceWeekdays.length === 0
    ) {
      setFormError('Bitte mindestens einen Wochentag auswählen.');
      return;
    }

    let createdRuleId: string | undefined;
    if (!editingAppointment && saveAsRecurring && draftSymbolId && onCreateRecurring) {
      setSubmitting(true);
      try {
        const created = await onCreateRecurring({
          clientIds: selectedClientIds,
          symbolId: draftSymbolId,
          startTime,
          endTime: endsDay ? undefined : endTime || undefined,
          endsDay,
          recurrenceType,
          weekdays: recurrenceType === 'daily' ? [] : recurrenceWeekdays,
        });
        if (created.length === 1) {
          createdRuleId = created[0].id;
        }
      } catch (err) {
        setFormError(err instanceof Error ? err.message : String(err));
        setSubmitting(false);
        return;
      } finally {
        setSubmitting(false);
      }
    }

    const nextCard: AssociationCard = {
      id:
        editingAppointment?.id ?? `appt-${Math.random().toString(36).slice(2, 10)}`,
      symbols: trimmedDraftNote
        ? [{ kind: 'note', noteText: trimmedDraftNote, role: 'primary' }]
        : [{ symbolId: draftSymbolId!, role: 'primary' }],
      staffIds: [],
      clientIds: selectedClientIds,
      startTime,
      endTime: endsDay ? undefined : endTime || undefined,
      endsDay: endsDay || undefined,
      recurringAppointmentId:
        editingAppointment?.recurringAppointmentId ?? createdRuleId,
    };

    onSave(nextCard, Boolean(editingAppointment));
  };

  const canSubmit =
    !submitting &&
    Boolean(startTime) &&
    selectedClientIds.length > 0 &&
    Boolean(draftSymbolId || trimmedDraftNote);

  return createPortal(
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="special-appointment-modal-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            requestClose();
          }
        }}
        className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-[2px]"
      >
        <form
          noValidate
          onSubmit={handleSubmit}
          className="flex max-h-[90%] w-[90vw] max-w-5xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl"
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2
                id="special-appointment-modal-title"
                className="text-xl font-black text-slate-900"
              >
                {editingAppointment
                  ? t('wizard.appointmentEditTitle')
                  : t('wizard.appointmentAddTitle')}
              </h2>
              {editingAppointment?.recurringAppointmentId && (
                <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-extrabold text-blue-900">
                  <Repeat className="h-3.5 w-3.5" />
                  {t('wizard.recurringBadge')}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={requestClose}
              aria-label={t('common.cancel')}
              className="rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

        <div className="space-y-5 overflow-y-auto px-6 py-5">
          {/* Row 1: Symbol Button + Mode Selector */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-stretch">
            <button
              type="button"
              onClick={
                trimmedDraftNote && onEditDraftNote
                  ? onEditDraftNote
                  : onOpenSymbolPicker
              }
              className={`flex min-h-[144px] w-full shrink-0 flex-col items-center justify-center gap-1.5 rounded-2xl p-3 text-center transition sm:w-40 ${
                trimmedDraftNote
                  ? 'border-2 border-amber-400 bg-amber-50/60 hover:border-amber-500 hover:bg-amber-50'
                  : 'border-2 border-dashed border-amber-300 bg-amber-50/50 hover:border-amber-500 hover:bg-amber-50'
              }`}
            >
              {draftSym ? (
                <>
                  <img
                    src={draftSym.imageUrl}
                    alt={draftSym.label}
                    className="h-20 w-20 object-contain"
                  />
                  <span className="line-clamp-1 text-xs font-black text-slate-900">
                    {draftSym.label}
                  </span>
                </>
              ) : trimmedDraftNote ? (
                <>
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-200/80 px-2.5 py-0.5 text-[10px] font-black text-amber-950 uppercase">
                    <StickyNote className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>{t('symbolPicker.noteBadge')}</span>
                  </span>
                  <div className="flex w-full min-w-0 flex-1 items-center justify-center">
                    <FittedCardLabel
                      text={trimmedDraftNote}
                      lang={i18n.language}
                      baseFontPx={13}
                      minFontPx={8.5}
                      maxHeightPx={88}
                      maxLines={4}
                      className="font-black text-slate-900"
                    />
                  </div>
                </>
              ) : (
                <>
                  <ImagePlus className="h-9 w-9 text-amber-600" />
                  <span className="text-xs font-bold text-amber-900">
                    {t('wizard.pickSymbol')}
                  </span>
                </>
              )}
            </button>

            <div className="flex flex-1 flex-col justify-center gap-2">
              <label
                className={`flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-3 transition ${
                  !endsDay
                    ? 'border-amber-500 bg-amber-50/70'
                    : 'border-slate-200 bg-slate-50 hover:border-slate-300'
                }`}
              >
                <input
                  type="radio"
                  name="appointment-mode"
                  checked={!endsDay}
                  onChange={() => setEndsDay(false)}
                  className="mt-0.5 h-5 w-5 shrink-0 accent-amber-600"
                />
                <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                <div className="min-w-0">
                  <div className="text-sm font-black text-slate-900">
                    {t('wizard.appointmentModeTimeRangeTitle')}
                  </div>
                  <div className="text-xs font-medium text-slate-600">
                    ({t('wizard.appointmentModeTimeRangeHint')})
                  </div>
                </div>
              </label>

              <div className="flex items-center gap-2 px-2">
                <div className="h-px flex-1 bg-slate-200" />
                <span className="text-[11px] font-extrabold tracking-wider text-slate-400 uppercase">
                  -- {t('wizard.appointmentModeOr')} --
                </span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>

              <label
                className={`flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-3 transition ${
                  endsDay
                    ? 'border-indigo-500 bg-indigo-50/70'
                    : 'border-slate-200 bg-slate-50 hover:border-slate-300'
                }`}
              >
                <input
                  type="radio"
                  name="appointment-mode"
                  checked={endsDay}
                  onChange={() => {
                    setEndsDay(true);
                    setEndTime('');
                  }}
                  className="mt-0.5 h-5 w-5 shrink-0 accent-indigo-600"
                />
                <LogOut className="mt-0.5 h-5 w-5 shrink-0 text-indigo-700" />
                <div className="min-w-0">
                  <div className="text-sm font-black text-slate-900">
                    {t('wizard.appointmentEndsDayLabel')}
                  </div>
                  <div className="text-xs font-medium text-slate-600">
                    ({t('wizard.appointmentEndsDayHint')})
                  </div>
                </div>
              </label>
            </div>
          </div>

          {/* Row 2: Conditional Time Inputs */}
          {endsDay ? (
            <div className="space-y-1">
              <label className="block text-xs font-extrabold tracking-wider text-slate-600 uppercase">
                {t('wizard.appointmentPointInTimeLabel')}
              </label>
              <input
                type="time"
                step={300}
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full rounded-xl border-2 border-slate-200 px-3.5 py-2.5 text-base font-black text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none sm:max-w-xs"
              />
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="block text-xs font-extrabold tracking-wider text-slate-600 uppercase">
                  {t('wizard.appointmentStartLabel')}
                </label>
                <input
                  type="time"
                  step={300}
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full rounded-xl border-2 border-slate-200 px-3.5 py-2.5 text-base font-black text-slate-900 tabular-nums focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-extrabold tracking-wider text-slate-600 uppercase">
                  {t('wizard.appointmentEndLabel')}
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="time"
                    step={300}
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full rounded-xl border-2 border-slate-200 px-3.5 py-2.5 text-base font-black text-slate-900 tabular-nums focus:border-amber-500 focus:outline-none"
                  />
                  {endTime && (
                    <button
                      type="button"
                      onClick={() => setEndTime('')}
                      title={t('wizard.appointmentClearEnd')}
                      aria-label={t('wizard.appointmentClearEnd')}
                      className="shrink-0 rounded-xl border-2 border-slate-200 px-2.5 py-2.5 text-slate-500 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {[
                    { label: '+15 Min.', mins: 15 },
                    { label: '+30 Min.', mins: 30 },
                    { label: '+45 Min.', mins: 45 },
                    { label: '+1 h', mins: 60 },
                    { label: '+1:30 h', mins: 90 },
                    { label: '+2 h', mins: 120 },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        setEndTime(
                          addMinutesToTime(startTime || '14:00', preset.mins)
                        )
                      }
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-700 transition hover:border-amber-300 hover:bg-amber-50"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="text-xs font-extrabold tracking-wider text-slate-600 uppercase">
              {t('wizard.appointmentClientsLabel')}
            </div>
            {presentClients.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-4 text-sm text-slate-500">
                {t('people.noClientsYet')}
              </div>
            ) : (
              <div className="flex flex-wrap gap-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
                {presentClients.map((client) => {
                  const selected = selectedClientIds.includes(client.id);
                  return (
                    <button
                      key={client.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleClient(client.id)}
                      className={`relative rounded-2xl p-1.5 transition ${
                        selected
                          ? 'bg-emerald-50 ring-2 ring-emerald-500 shadow-sm'
                          : 'opacity-45 grayscale hover:opacity-75 hover:grayscale-0'
                      }`}
                    >
                      <PersonAvatar person={client} size="sm" />
                      {selected && (
                        <span
                          aria-hidden="true"
                          className="absolute -top-1.5 -right-1.5 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-emerald-600 text-white shadow-sm"
                        >
                          <Check className="h-3.5 w-3.5 stroke-[3]" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {!editingAppointment && !trimmedDraftNote && onCreateRecurring && (
            <div className="space-y-3 rounded-2xl border border-blue-200 bg-blue-50/50 p-3.5">
              <label className="flex cursor-pointer items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={saveAsRecurring}
                  onChange={(e) => setSaveAsRecurring(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-blue-600"
                />
                <div>
                  <div className="flex items-center gap-1.5 text-sm font-black text-slate-900">
                    <Repeat className="h-4 w-4 text-blue-600" />
                    <span>{t('wizard.saveAsRecurringToggle')}</span>
                  </div>
                  <p className="text-xs text-slate-600">
                    {t('wizard.saveAsRecurringHint')}
                  </p>
                </div>
              </label>

              {saveAsRecurring && (
                <div className="flex flex-wrap items-center gap-2 pl-6">
                  <button
                    type="button"
                    onClick={() => setRecurrenceType('daily')}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-extrabold ${
                      recurrenceType === 'daily'
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    {t('people.recurringDaily')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRecurrenceType('weekly')}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-extrabold ${
                      recurrenceType === 'weekly'
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    {t('people.recurringWeekly')}
                  </button>

                  {recurrenceType === 'weekly' && (
                    <div className="flex flex-wrap gap-1">
                      {ISO_WEEKDAYS.map((day) => {
                        const active = recurrenceWeekdays.includes(day);
                        return (
                          <button
                            key={day}
                            type="button"
                            onClick={() =>
                              setRecurrenceWeekdays((prev) =>
                                active
                                  ? prev.filter((d) => d !== day)
                                  : [...prev, day].sort((a, b) => a - b)
                              )
                            }
                            className={`rounded-lg border px-2 py-1 text-[11px] font-extrabold ${
                              active
                                ? 'border-blue-600 bg-blue-100 text-blue-900'
                                : 'border-slate-200 bg-white text-slate-600'
                            }`}
                          >
                            {t(`people.weekdaysShort.${day}`)}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {formError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700">
              {formError}
            </div>
          )}
        </div>

        <div
          className={`flex flex-wrap items-center gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4 ${
            editingAppointment && onDelete ? 'justify-between' : 'justify-end'
          }`}
        >
          {editingAppointment && onDelete && (
            <button
              type="button"
              onClick={() => setDeleteConfirmOpen(true)}
              className="inline-flex items-center gap-2 rounded-2xl border-2 border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-extrabold text-rose-700 transition hover:border-rose-400 hover:bg-rose-100"
            >
              <Trash2 className="h-4 w-4" />
              <span>{t('wizard.appointmentDeleteBtn')}</span>
            </button>
          )}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={requestClose}
              className="rounded-2xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 transition hover:bg-slate-100"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="inline-flex items-center gap-2 rounded-2xl bg-amber-500 px-5 py-2.5 text-sm font-extrabold text-slate-950 shadow-xs transition hover:bg-amber-400 disabled:opacity-45"
            >
              <Plus className="h-4 w-4" />
              <span>
                {editingAppointment
                  ? t('wizard.appointmentSaveBtn')
                  : t('wizard.appointmentAddBtn')}
              </span>
            </button>
          </div>
        </div>
      </form>
    </div>

    {discardConfirmOpen && (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="discard-appointment-confirm-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            setDiscardConfirmOpen(false);
          }
        }}
        className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/65 p-4 backdrop-blur-[2px]"
      >
        <div className="w-[90vw] max-w-md space-y-4 rounded-3xl bg-white p-6 shadow-2xl">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
              <AlertCircle className="h-5 w-5" />
            </div>
            <div className="min-w-0 space-y-1">
              <h3
                id="discard-appointment-confirm-title"
                className="text-lg font-black text-slate-900"
              >
                {t('wizard.appointmentDiscardTitle')}
              </h3>
              <p className="text-sm font-medium text-slate-600">
                {t('wizard.appointmentDiscardDesc')}
              </p>
            </div>
          </div>
          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setDiscardConfirmOpen(false)}
              className="min-h-[44px] rounded-2xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 transition hover:bg-slate-50"
            >
              {t('wizard.appointmentDiscardKeepBtn')}
            </button>
            <button
              type="button"
              onClick={() => {
                setDiscardConfirmOpen(false);
                onClose();
              }}
              className="min-h-[44px] rounded-2xl bg-rose-600 px-5 py-2 text-sm font-extrabold text-white transition hover:bg-rose-700"
            >
              {t('wizard.appointmentDiscardConfirmBtn')}
            </button>
          </div>
        </div>
      </div>
    )}

    {deleteConfirmOpen && editingAppointment && onDelete && (
      <DeleteAppointmentConfirmDialog
        appointment={editingAppointment}
        symbolsById={symbolsById}
        onDeleteToday={(apptId) => {
          setDeleteConfirmOpen(false);
          onDelete(apptId);
        }}
        onDeleteRecurring={
          onDeleteRecurring
            ? async (apptId, recurringId) => {
                await onDeleteRecurring(apptId, recurringId);
                setDeleteConfirmOpen(false);
              }
            : undefined
        }
        onClose={() => setDeleteConfirmOpen(false)}
      />
    )}
    </>,
    document.body
  );
}

function SpecialAppointmentsStep({
  appointments,
  draftSymbolId,
  draftNoteText,
  onSetDraftSymbolId,
  onSetDraftNoteText,
  onOpenSymbolPicker,
  onEditDraftNote,
  isSymbolPickerOpen,
  presentClients,
  allClientsById,
  chronologySlots,
  symbolsById,
  targetDate,
  onCreateRecurring,
  onDeleteRecurring,
  onChangeAppointments,
}: {
  appointments: AssociationCard[];
  draftSymbolId: string | null;
  draftNoteText: string | null;
  onSetDraftSymbolId: (id: string | null) => void;
  onSetDraftNoteText: (text: string | null) => void;
  onOpenSymbolPicker: () => void;
  onEditDraftNote: () => void;
  isSymbolPickerOpen: boolean;
  presentClients: Person[];
  allClientsById: Map<string, Person>;
  chronologySlots: TemplateSlot[];
  symbolsById: Map<string, SymbolItem>;
  targetDate: string;
  onCreateRecurring: (input: {
    clientIds: string[];
    symbolId: string;
    startTime: string;
    endTime?: string;
    endsDay: boolean;
    recurrenceType: RecurrenceType;
    weekdays: IsoWeekday[];
  }) => Promise<RecurringAppointment[]>;
  onDeleteRecurring: (
    appointmentId: string,
    recurringAppointmentId: string
  ) => Promise<void>;
  onChangeAppointments: (next: AssociationCard[]) => void;
}) {
  const { t, i18n } = useTranslation();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAppointment, setEditingAppointment] = useState<AssociationCard | null>(
    null
  );
  const [pendingDeleteAppt, setPendingDeleteAppt] = useState<AssociationCard | null>(
    null
  );

  const presentSet = useMemo(
    () => new Set(presentClients.map((c) => c.id)),
    [presentClients]
  );

  const sortedAppointments = useMemo(
    () =>
      appointments
        .slice()
        .sort((a, b) => (a.startTime ?? '').localeCompare(b.startTime ?? '')),
    [appointments]
  );

  const closeModal = useCallback(() => {
    setModalOpen(false);
    setEditingAppointment(null);
    onSetDraftSymbolId(null);
    onSetDraftNoteText(null);
  }, [onSetDraftSymbolId, onSetDraftNoteText]);

  const openNewModal = () => {
    setEditingAppointment(null);
    onSetDraftSymbolId(null);
    onSetDraftNoteText(null);
    setModalOpen(true);
  };

  const startEdit = (appt: AssociationCard) => {
    setEditingAppointment(appt);
    const firstRef = appt.symbols[0];
    if (isNoteSymbolRef(firstRef)) {
      onSetDraftSymbolId(null);
      onSetDraftNoteText(firstRef?.noteText ?? null);
    } else {
      onSetDraftSymbolId(firstRef?.symbolId ?? null);
      onSetDraftNoteText(null);
    }
    setModalOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* Scheduled Appointments List */}
      <div className="space-y-3">
        <h3 className="text-sm font-extrabold tracking-wider text-slate-500 uppercase">
          {t('wizard.appointmentListTitle', { count: sortedAppointments.length })}
        </h3>

        {sortedAppointments.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            {t('wizard.appointmentEmptyList')}
          </div>
        ) : (
          <div className="space-y-3">
            {sortedAppointments.map((appt) => {
              const firstRef = appt.symbols[0];
              const isNote = isNoteSymbolRef(firstRef);
              const symId = firstRef?.symbolId;
              const sym = symId ? symbolsById.get(symId) : undefined;
              const apptTitle =
                (isNote ? firstRef?.noteText : sym?.label) ||
                t('display.specialAppointmentBadge');
              const hasAbsent = appt.clientIds.some((cid) => !presentSet.has(cid));

              const overlaps = chronologySlots
                .map((slot) => ({
                  slot,
                  kind: classifyAppointmentOverlap(
                    slot.startTime,
                    slot.endTime,
                    appt.startTime,
                    appt.endTime
                  ),
                }))
                .filter((x) => x.kind !== 'none');

              return (
                <div key={appt.id} className="flex items-stretch gap-3">
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => startEdit(appt)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        startEdit(appt);
                      }
                    }}
                    aria-label={t('wizard.editStep')}
                    className="group flex flex-1 cursor-pointer flex-col justify-between gap-4 rounded-2xl border-2 border-amber-200 bg-white p-4 shadow-xs transition hover:border-blue-400 hover:shadow-sm sm:flex-row sm:items-center"
                  >
                    <div className="flex flex-wrap items-center gap-4">
                      <div className="rounded-xl bg-slate-900 px-3 py-1.5 text-sm font-black text-white tabular-nums">
                        {appt.startTime}
                        {appt.endTime ? ` – ${appt.endTime}` : ''}
                      </div>
                      {sym ? (
                        <img
                          src={sym.imageUrl}
                          alt={sym.label}
                          className="h-14 w-14 rounded-xl border border-slate-200 bg-slate-50 p-1 object-contain"
                        />
                      ) : isNote && firstRef?.noteText ? (
                        <div className="flex h-14 w-14 items-center justify-center rounded-xl border-2 border-amber-300 bg-amber-50/70 px-1 py-0.5">
                          <FittedCardLabel
                            text={firstRef.noteText}
                            lang={i18n.language}
                            baseFontPx={10}
                            minFontPx={7.5}
                            maxHeightPx={46}
                            maxLines={3}
                            className="font-black text-slate-900"
                          />
                        </div>
                      ) : null}
                      <div className="space-y-1">
                        <div className="text-base font-black text-slate-900">
                          {apptTitle}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {appt.recurringAppointmentId && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-extrabold text-blue-900">
                              <Repeat className="h-3 w-3" />
                              {t('wizard.recurringBadge')}
                            </span>
                          )}
                          {appt.endsDay && appt.startTime && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-extrabold text-indigo-900">
                              <LogOut className="h-3 w-3" />
                              {t('wizard.appointmentEndsDayBadge', {
                                time: appt.startTime,
                              })}
                            </span>
                          )}
                          {overlaps.length === 0 ? (
                            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-900">
                              {t('wizard.appointmentOverlapBetween')}
                            </span>
                          ) : (
                            overlaps.map(({ slot, kind }) => (
                              <span
                                key={slot.id}
                                className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                                  kind === 'full'
                                    ? 'bg-amber-200 text-amber-950'
                                    : 'bg-sky-100 text-sky-900'
                                }`}
                              >
                                {kind === 'full'
                                  ? t('wizard.appointmentOverlapFull', {
                                      slot: slot.title,
                                    })
                                  : t('wizard.appointmentOverlapPartial', {
                                      slot: slot.title,
                                    })}
                              </span>
                            ))
                          )}
                          {hasAbsent && (
                            <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-extrabold text-rose-800">
                              {t('wizard.appointmentAbsentWarning')}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <div className="flex flex-wrap gap-1.5">
                        {appt.clientIds.map((cid) => {
                          const person = allClientsById.get(cid);
                          if (!person) return null;
                          return (
                            <div
                              key={cid}
                              className={!presentSet.has(cid) ? 'opacity-45 grayscale' : ''}
                            >
                              <PersonAvatar person={person} size="sm" />
                            </div>
                          );
                        })}
                      </div>

                      <span
                        aria-hidden="true"
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-500 transition group-hover:border-blue-300 group-hover:bg-blue-50 group-hover:text-blue-700"
                      >
                        <Pencil className="h-4 w-4" />
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setPendingDeleteAppt(appt)}
                    aria-label={t('common.delete')}
                    title={t('common.delete')}
                    className="flex w-16 shrink-0 items-center justify-center rounded-2xl border-2 border-rose-200 bg-rose-50/70 text-rose-600 shadow-xs transition hover:border-rose-400 hover:bg-rose-100 hover:text-rose-700 sm:w-20"
                  >
                    <Trash2 className="h-6 w-6 sm:h-7 sm:w-7" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Big Add Appointment Button */}
      <button
        type="button"
        onClick={openNewModal}
        className="group flex min-h-[104px] w-full items-center justify-center gap-4 rounded-3xl border-3 border-dashed border-amber-400 bg-gradient-to-br from-amber-50 via-white to-orange-50 px-6 py-5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-amber-500 hover:shadow-md"
      >
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-amber-500 text-white shadow-sm transition group-hover:scale-105">
          <CalendarPlus className="h-8 w-8" />
        </div>
        <div className="min-w-0">
          <div className="text-lg font-black text-slate-900 sm:text-xl">
            {t('wizard.appointmentAddTileTitle')}
          </div>
          <div className="text-sm font-medium text-slate-600">
            {t('wizard.appointmentAddTileDesc')}
          </div>
        </div>
      </button>

      <SpecialAppointmentModal
        open={modalOpen}
        editingAppointment={editingAppointment}
        draftSymbolId={draftSymbolId}
        draftNoteText={draftNoteText}
        onOpenSymbolPicker={onOpenSymbolPicker}
        onEditDraftNote={onEditDraftNote}
        isSymbolPickerOpen={isSymbolPickerOpen}
        presentClients={presentClients}
        symbolsById={symbolsById}
        targetDate={targetDate}
        onCreateRecurring={onCreateRecurring}
        onSave={(nextCard, isEdit) => {
          if (isEdit) {
            onChangeAppointments(
              appointments.map((a) => (a.id === nextCard.id ? nextCard : a))
            );
          } else {
            onChangeAppointments([...appointments, nextCard]);
          }
          closeModal();
        }}
        onDelete={(apptId) => {
          onChangeAppointments(appointments.filter((a) => a.id !== apptId));
          closeModal();
        }}
        onDeleteRecurring={async (apptId, recurringId) => {
          await onDeleteRecurring(apptId, recurringId);
          closeModal();
        }}
        onClose={closeModal}
      />

      <DeleteAppointmentConfirmDialog
        appointment={pendingDeleteAppt}
        symbolsById={symbolsById}
        onDeleteToday={(apptId) => {
          onChangeAppointments(appointments.filter((a) => a.id !== apptId));
          setPendingDeleteAppt(null);
        }}
        onDeleteRecurring={async (apptId, recurringId) => {
          await onDeleteRecurring(apptId, recurringId);
          setPendingDeleteAppt(null);
        }}
        onClose={() => setPendingDeleteAppt(null)}
      />
    </div>
  );
}

function OneDayPersonModal({
  open,
  role,
  targetDate,
  onCreated,
  onClose,
}: {
  open: boolean;
  role: PersonRole;
  targetDate: string;
  onCreated: (person: Person) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const isStaff = role === 'staff';
  const [name, setName] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName('');
    setExpiryDate('');
    setPhotoFile(null);
    setPhotoPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setBusy(false);
  }, [open]);

  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

  if (!open || typeof document === 'undefined') return null;

  const handleSelectPhoto = (file: File | null) => {
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(file);
    setPhotoPreview(file ? URL.createObjectURL(file) : null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    if (expiryDate && expiryDate < targetDate) return;
    setBusy(true);
    try {
      let created = await createPerson({
        name: name.trim(),
        role,
        validForDate: targetDate,
        validUntilDate: expiryDate || null,
      });
      if (photoFile) {
        created = await uploadPersonPhoto(created.id, photoFile);
      }
      onCreated(created);
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-[90vw] max-w-md space-y-4 rounded-3xl bg-white p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-black text-slate-900">
            {t(isStaff ? 'wizard.addOneDayStaffTitle' : 'wizard.oneDayGuestSection')}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="text-xs font-medium text-slate-600">
          {t(isStaff ? 'wizard.addOneDayStaffHint' : 'wizard.oneDayGuestHint')}
        </p>

        <input
          type="text"
          required
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('wizard.oneDayNamePlaceholder')}
          className="w-full rounded-xl border-2 border-slate-300 px-3.5 py-2.5 text-sm font-bold text-slate-900 focus:border-slate-900 focus:outline-none"
        />

        <div className="space-y-1.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="one-day-guest-expiry"
              className="text-xs font-extrabold tracking-wider text-slate-700 uppercase"
            >
              {t('wizard.oneDayGuestExpiryLabel')}
            </label>
            {expiryDate && (
              <button
                type="button"
                onClick={() => setExpiryDate('')}
                className="text-xs font-bold text-slate-500 hover:text-rose-600"
              >
                {t('wizard.oneDayGuestExpiryClear')}
              </button>
            )}
          </div>
          <input
            id="one-day-guest-expiry"
            type="date"
            min={targetDate}
            value={expiryDate}
            onChange={(e) => setExpiryDate(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
          />
          <p className="text-xs font-medium leading-relaxed text-slate-600">
            {t('wizard.oneDayGuestExpiryHint')}
          </p>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-3.5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100">
          {photoPreview ? (
            <img
              src={photoPreview}
              alt=""
              className={`h-8 w-8 object-cover ${isStaff ? 'rounded-lg' : 'rounded-full'}`}
            />
          ) : (
            <Camera className="h-4 w-4 text-slate-500" />
          )}
          <span>{t('people.choosePhoto')}</span>
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => handleSelectPhoto(e.target.files?.[0] ?? null)}
          />
        </label>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={!name.trim() || busy}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-extrabold text-white disabled:opacity-45 ${
              isStaff
                ? 'bg-emerald-600 hover:bg-emerald-700'
                : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            <UserPlus className="h-4 w-4" />
            <span>
              {t(
                expiryDate
                  ? 'wizard.oneDayAddGuestUntilSubmit'
                  : 'wizard.oneDayAddSubmit'
              )}
            </span>
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}

function AttendanceUtilityIcon({
  variant,
}: {
  variant: 'adjacent' | 'one_day';
}) {
  return (
    <div className="relative h-28 w-28">
      <div className="flex h-28 w-28 items-center justify-center rounded-full border-4 border-slate-300 bg-white text-slate-600">
        {variant === 'adjacent' ? (
          <Users className="h-11 w-11 stroke-[1.9]" />
        ) : (
          <UserPlus className="h-11 w-11 stroke-[1.9]" />
        )}
      </div>
      <span
        aria-hidden="true"
        className="absolute right-0 bottom-0 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-slate-700 text-white shadow-sm"
      >
        {variant === 'adjacent' ? (
          <Plus className="h-4 w-4 stroke-[2.75]" />
        ) : (
          <CalendarClock className="h-4 w-4 stroke-[2.2]" />
        )}
      </span>
    </div>
  );
}

function AttendancePoolLayout({
  itemCount,
  hasMultipleRows = false,
  poolContent,
  actionCards,
}: {
  itemCount: number;
  hasMultipleRows?: boolean;
  poolContent: ReactNode;
  actionCards: ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState<number>(1024);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => setContainerWidth(el.clientWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const poolSlots = Math.max(itemCount, 1);
  const fitsSingleRow =
    !hasMultipleRows && containerWidth >= (poolSlots + 2) * 160 + 28;
  const useSideDivider = fitsSingleRow || containerWidth >= 640;

  return (
    <div
      ref={containerRef}
      className={`flex ${useSideDivider ? 'flex-row items-start gap-4' : 'flex-col gap-3'}`}
    >
      <div className="min-w-0 flex-1">{poolContent}</div>
      <div
        className={`shrink-0 ${
          useSideDivider
            ? 'border-l-2 border-slate-200 pl-4'
            : 'border-t-2 border-slate-200 pt-3'
        }`}
      >
        <div
          className={`flex gap-2 ${
            fitsSingleRow
              ? 'flex-row'
              : useSideDivider
                ? 'flex-col'
                : 'flex-wrap'
          }`}
        >
          {actionCards}
        </div>
      </div>
    </div>
  );
}

function AdjacentPeopleModal({
  open,
  role,
  adjacentPeople,
  presentPersonIds,
  onToggleAdjacent,
  onCreatedAdjacent,
  onClose,
}: {
  open: boolean;
  role: PersonRole;
  adjacentPeople: Person[];
  presentPersonIds: string[];
  onToggleAdjacent: (person: Person) => void;
  onCreatedAdjacent: (person: Person) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const isStaff = role === 'staff';
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setShowCreateForm(false);
    setNewName('');
    setPhotoFile(null);
    setPhotoPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setBusy(false);
  }, [open, role]);

  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, busy, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const handleSelectPhoto = (file: File | null) => {
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(file);
    setPhotoPreview(file ? URL.createObjectURL(file) : null);
  };

  const handleCreateAdjacent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || busy) return;
    setBusy(true);
    try {
      let created = await createPerson({
        name: newName.trim(),
        role,
        presenceMode: 'adjacent',
      });
      if (photoFile) {
        created = await uploadPersonPhoto(created.id, photoFile);
      }
      onCreatedAdjacent(created);
      setNewName('');
      handleSelectPhoto(null);
      setShowCreateForm(false);
    } finally {
      setBusy(false);
    }
  };

  const presentSet = new Set(presentPersonIds);
  const activeRing = isStaff
    ? 'bg-emerald-100 ring-2 ring-emerald-600'
    : 'bg-blue-100 ring-2 ring-blue-600';
  const activePill = isStaff ? 'bg-emerald-600 text-white' : 'bg-blue-600 text-white';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
    >
      <div className="flex max-h-[90%] w-[90vw] max-w-2xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h3 className="text-lg font-black text-slate-900">
            {t(isStaff ? 'wizard.adjacentModalStaffTitle' : 'wizard.adjacentModalClientTitle')}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto px-6 py-5">
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-xs font-medium text-indigo-950">
            {t(
              isStaff
                ? 'wizard.adjacentModalStaffExplain'
                : 'wizard.adjacentModalClientExplain'
            )}
          </div>

          {adjacentPeople.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
              {t(isStaff ? 'wizard.adjacentStaffEmpty' : 'wizard.adjacentClientsEmpty')}
            </div>
          ) : (
            <div className="flex flex-wrap gap-2.5 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-3.5">
              {adjacentPeople.map((person) => {
                const active = presentSet.has(person.id);
                return (
                  <button
                    key={person.id}
                    type="button"
                    onClick={() => onToggleAdjacent(person)}
                    className={`flex flex-col items-center gap-1 rounded-2xl p-1.5 transition ${
                      active ? activeRing : 'bg-white opacity-75 hover:opacity-100'
                    }`}
                  >
                    <PersonAvatar person={person} size="md" />
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                        active ? activePill : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {active ? t('wizard.present') : t('common.add')}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {!showCreateForm ? (
            <button
              type="button"
              onClick={() => setShowCreateForm(true)}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-indigo-300 bg-indigo-50/40 px-4 py-3 text-sm font-extrabold text-indigo-900 transition hover:border-indigo-500 hover:bg-indigo-50"
            >
              <UserPlus className="h-4 w-4" />
              <span>
                {t(
                  isStaff
                    ? 'wizard.adjacentCreateBtnStaff'
                    : 'wizard.adjacentCreateBtnClient'
                )}
              </span>
            </button>
          ) : (
            <form
              onSubmit={(e) => void handleCreateAdjacent(e)}
              className="space-y-3 rounded-2xl border-2 border-indigo-300 bg-indigo-50/40 p-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold tracking-wide text-indigo-900 uppercase">
                  {t(
                    isStaff
                      ? 'wizard.adjacentCreateBtnStaff'
                      : 'wizard.adjacentCreateBtnClient'
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="rounded-lg p-1 text-slate-500 hover:bg-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="text"
                  required
                  autoFocus
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder={t('wizard.oneDayNamePlaceholder')}
                  className="min-w-48 flex-1 rounded-xl border-2 border-slate-300 bg-white px-3.5 py-2 text-sm font-bold text-slate-900 focus:border-indigo-600 focus:outline-none"
                />
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
                  {photoPreview ? (
                    <img
                      src={photoPreview}
                      alt=""
                      className={`h-7 w-7 object-cover ${
                        isStaff ? 'rounded-lg' : 'rounded-full'
                      }`}
                    />
                  ) : (
                    <Camera className="h-4 w-4 text-slate-500" />
                  )}
                  <span>{t('people.choosePhoto')}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleSelectPhoto(e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={!newName.trim() || busy}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-indigo-700 disabled:opacity-45"
                >
                  <UserPlus className="h-4 w-4" />
                  <span>{t('wizard.adjacentCreateSubmit')}</span>
                </button>
              </div>
            </form>
          )}
        </div>

        <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-6 py-4">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-xl bg-slate-900 px-5 py-2 text-sm font-extrabold text-white hover:bg-slate-800"
          >
            {t('common.save')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

const AddGroupDropButton = memo(function AddGroupDropButton({
  slot,
  onAdd,
}: {
  slot: TemplateSlot;
  onAdd: (slot: TemplateSlot) => void;
}) {
  const { t } = useTranslation();
  const { isOver, active, setNodeRef } = useDroppable({
    id: `drop-add-group:${slot.id}`,
    resizeObserverConfig: DROPPABLE_NO_RESIZE_OBSERVER,
    data: { kind: 'add-group', slotId: slot.id } satisfies WizardDropData,
  });

  const dragInfo = getActiveDragInfo(active);
  const activeDragRole = dragInfo.personRole;
  const isDraggingSymbol = dragInfo.symbolDrag !== null;

  const buttonStyle =
    isOver && activeDragRole === 'staff'
      ? 'border-emerald-600 bg-emerald-100 text-emerald-700 ring-2 ring-emerald-400 scale-[1.02]'
      : isOver && (activeDragRole === 'client' || isDraggingSymbol)
        ? 'border-blue-600 bg-sky-100 text-blue-700 ring-2 ring-blue-400 scale-[1.02]'
        : activeDragRole === 'staff'
          ? 'border-emerald-300 bg-emerald-50/40 text-emerald-500'
          : activeDragRole === 'client' || isDraggingSymbol
            ? 'border-blue-300 bg-sky-50/40 text-blue-500'
            : 'border-slate-300 bg-white/70 text-slate-400 hover:border-blue-400 hover:bg-blue-50/60 hover:text-blue-600';

  return (
    <button
      ref={setNodeRef}
      type="button"
      onClick={() => onAdd(slot)}
      title={t('wizard.addCard')}
      aria-label={t('wizard.addCard')}
      className={`flex min-h-[240px] w-24 shrink-0 items-center justify-center rounded-3xl border-2 border-dashed transition ${buttonStyle}`}
    >
      <Plus className="h-10 w-10 stroke-[2.25]" />
    </button>
  );
});

const HorizontalGroupsTrack = memo(function HorizontalGroupsTrack({
  count,
  scrollToEndSignal,
  trailingAction,
  children,
}: {
  count: number;
  scrollToEndSignal: number;
  trailingAction?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const trackRef = useRef<HTMLDivElement>(null);
  const scrollRafRef = useRef<number | null>(null);
  const [hasOverflow, setHasOverflow] = useState(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    setHasOverflow(maxScroll > 2);
    setCanScrollLeft(el.scrollLeft > 2);
    setCanScrollRight(el.scrollLeft < maxScroll - 2);
  }, []);

  const scheduleScrollStateUpdate = useCallback(() => {
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      updateScrollState();
    });
  }, [updateScrollState]);

  useEffect(() => {
    updateScrollState();
    const el = trackRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => scheduleScrollStateUpdate());
    observer.observe(el);
    return () => {
      observer.disconnect();
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
    };
  }, [scheduleScrollStateUpdate, updateScrollState]);

  useEffect(() => {
    scheduleScrollStateUpdate();
  }, [count, scheduleScrollStateUpdate]);

  useEffect(() => {
    if (scrollToEndSignal === 0) return;
    const frame = window.requestAnimationFrame(() => {
      const el = trackRef.current;
      if (!el) return;
      el.scrollTo({ left: el.scrollWidth, behavior: 'smooth' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [scrollToEndSignal]);

  return (
    <div className="flex items-stretch gap-3">
      <div className="relative min-w-0 w-fit max-w-full">
        {hasOverflow && canScrollLeft && (
          <div className="pointer-events-none absolute inset-y-0 left-0 z-[5] w-10 bg-gradient-to-r from-slate-50 via-slate-50/80 to-transparent" />
        )}
        {hasOverflow && canScrollRight && (
          <div className="pointer-events-none absolute inset-y-0 right-0 z-[5] w-10 bg-gradient-to-l from-slate-50 via-slate-50/80 to-transparent" />
        )}

        {hasOverflow && canScrollLeft && (
          <button
            type="button"
            aria-label={t('wizard.scrollGroupsLeft')}
            onClick={() => trackRef.current?.scrollBy({ left: -340, behavior: 'smooth' })}
            className="absolute top-1/2 -left-3 z-10 inline-flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-blue-600 text-white shadow-lg ring-1 ring-slate-900/15 transition hover:bg-blue-700 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 sm:-left-4"
          >
            <ChevronLeft className="h-6 w-6 stroke-[2.75]" />
          </button>
        )}
        {hasOverflow && canScrollRight && (
          <button
            type="button"
            aria-label={t('wizard.scrollGroupsRight')}
            onClick={() => trackRef.current?.scrollBy({ left: 340, behavior: 'smooth' })}
            className="absolute top-1/2 right-1 z-10 inline-flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-blue-600 text-white shadow-lg ring-1 ring-slate-900/15 transition hover:bg-blue-700 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <ChevronRight className="h-6 w-6 stroke-[2.75]" />
          </button>
        )}

        <div
          ref={trackRef}
          onScroll={scheduleScrollStateUpdate}
          className={`groups-scroll-track flex w-fit max-w-full flex-nowrap items-stretch gap-3.5 overflow-x-auto ${
            hasOverflow ? 'pb-2.5' : 'pb-0.5'
          }`}
        >
          {children}
        </div>
      </div>

      {trailingAction && (
        <div
          className={`flex shrink-0 items-stretch ${hasOverflow ? 'pb-2.5' : 'pb-0.5'}`}
        >
          {trailingAction}
        </div>
      )}
    </div>
  );
});

function MealSlotEditor({
  slot,
  card,
  symbolsById,
  onAddFood,
  onReplaceFood,
  onUpdateCard,
}: {
  slot: TemplateSlot;
  card: AssociationCard;
  symbolsById: Map<string, SymbolItem>;
  onAddFood: () => void;
  onReplaceFood: (foodIndex: number) => void;
  onUpdateCard: (next: AssociationCard) => void;
}) {
  const { t, i18n } = useTranslation();

  const anchorSymbolId =
    slot.fixedSymbolId ??
    card.symbols.find((s) => s.role === 'primary' && s.symbolId)?.symbolId;
  const anchorSymbol = anchorSymbolId ? symbolsById.get(anchorSymbolId) : undefined;
  const foodRefs = card.symbols.filter((s) => s.role === 'food');

  const updateFoodLabel = (foodIndex: number, nextLabel: string) => {
    let seen = -1;
    const nextSymbols = card.symbols.map((symRef) => {
      if (symRef.role !== 'food') return symRef;
      seen += 1;
      if (seen !== foodIndex) return symRef;
      return { ...symRef, customLabel: nextLabel || undefined };
    });
    onUpdateCard({ ...card, symbols: nextSymbols, staffIds: [], clientIds: [] });
  };

  const removeFoodAt = (foodIndex: number) => {
    let seen = -1;
    const nextSymbols = card.symbols.filter((symRef) => {
      if (symRef.role !== 'food') return true;
      seen += 1;
      return seen !== foodIndex;
    });
    onUpdateCard({ ...card, symbols: nextSymbols, staffIds: [], clientIds: [] });
  };

  return (
    <div className="rounded-3xl border-2 border-amber-200 bg-amber-50/40 p-4">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        {/* Always-set locked Meal Anchor Symbol */}
        <div className="flex h-32 w-full shrink-0 flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-amber-400 bg-white p-2 text-center shadow-xs lg:w-32">
          {anchorSymbol ? (
            <>
              <img
                src={anchorSymbol.imageUrl}
                alt={anchorSymbol.label}
                className="h-20 w-20 object-contain"
              />
              <span className="line-clamp-1 text-sm font-black text-slate-900">
                {anchorSymbol.label}
              </span>
            </>
          ) : (
            <span className="text-sm font-bold text-slate-500">{slot.title}</span>
          )}
        </div>

        {/* 0..N Optional Food Items */}
        <div className="flex-1 space-y-3">
          <div className="text-xs font-extrabold tracking-wider text-amber-900 uppercase">
            {t('wizard.mealItemsLabel')}
          </div>

          <div className="flex flex-wrap gap-3">
            {foodRefs.map((symRef, idx) => {
              if (isNoteSymbolRef(symRef)) {
                const noteText = symRef.noteText?.trim() ?? '';
                return (
                  <div
                    key={`note-${idx}`}
                    className="relative flex h-32 w-32 flex-col justify-between rounded-2xl border-2 border-amber-300 bg-white p-2 shadow-xs"
                  >
                    <button
                      type="button"
                      onClick={() => removeFoodAt(idx)}
                      aria-label={t('common.delete')}
                      className="absolute -top-2 -right-2 z-10 flex h-6 w-6 items-center justify-center rounded-full border border-slate-300 bg-white text-sm font-bold text-slate-600 shadow-xs hover:border-rose-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      ×
                    </button>

                    <button
                      type="button"
                      onClick={() => onReplaceFood(idx)}
                      title={t('symbolPicker.noteModalEditTitle')}
                      className="flex h-full w-full flex-col items-center justify-center gap-1 rounded-xl px-1 py-1 text-center transition hover:bg-amber-50/70"
                    >
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-900 uppercase">
                        <StickyNote className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>{t('symbolPicker.noteBadge')}</span>
                      </span>
                      <div className="flex w-full min-w-0 flex-1 items-center justify-center">
                        <FittedCardLabel
                          text={noteText}
                          lang={i18n.language}
                          baseFontPx={12}
                          minFontPx={8}
                          maxHeightPx={76}
                          maxLines={4}
                          className="font-black text-slate-900"
                        />
                      </div>
                    </button>
                  </div>
                );
              }

              const sym = symRef.symbolId ? symbolsById.get(symRef.symbolId) : undefined;
              if (!sym) return null;
              return (
                <div
                  key={`${symRef.symbolId}-${idx}`}
                  className="relative flex h-32 w-32 flex-col items-center justify-between gap-1 rounded-2xl border-2 border-slate-200 bg-white p-2 shadow-xs"
                >
                  <button
                    type="button"
                    onClick={() => removeFoodAt(idx)}
                    aria-label={t('common.delete')}
                    className="absolute -top-2 -right-2 z-10 flex h-6 w-6 items-center justify-center rounded-full border border-slate-300 bg-white text-sm font-bold text-slate-600 shadow-xs hover:border-rose-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    ×
                  </button>

                  <button
                    type="button"
                    onClick={() => onReplaceFood(idx)}
                    className="rounded-xl p-1 hover:bg-slate-50"
                    title={t('wizard.changeSymbol')}
                  >
                    <img
                      src={sym.imageUrl}
                      alt={sym.label}
                      draggable={false}
                      className="pointer-events-none h-16 w-16 select-none object-contain"
                    />
                  </button>

                  <input
                    type="text"
                    value={symRef.customLabel ?? ''}
                    onChange={(e) => updateFoodLabel(idx, e.target.value)}
                    placeholder={sym.label}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-center text-xs font-bold text-slate-900 placeholder:text-slate-500 focus:border-amber-500 focus:bg-white focus:outline-none"
                  />
                </div>
              );
            })}

            <button
              type="button"
              onClick={onAddFood}
              className="flex h-32 w-32 flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-amber-400 bg-white/80 p-2 text-center text-amber-900 transition hover:border-amber-500 hover:bg-amber-50"
            >
              <Plus className="h-7 w-7 text-amber-600" />
              <span className="text-xs font-extrabold">{t('wizard.addFoodItem')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function InfoSlotEditor({
  slot,
  card,
  symbolsById,
  onPickSymbol,
  onUpdateCard,
}: {
  slot: TemplateSlot;
  card: AssociationCard;
  symbolsById: Map<string, SymbolItem>;
  onPickSymbol: () => void;
  onUpdateCard: (next: AssociationCard) => void;
}) {
  const { t, i18n } = useTranslation();
  const primaryRef = card.symbols.find((s) => s.role === 'primary');
  const primarySymbolId = primaryRef?.symbolId;
  const primarySymbol = primarySymbolId ? symbolsById.get(primarySymbolId) : undefined;
  const primaryNoteText = isNoteSymbolRef(primaryRef) ? primaryRef?.noteText?.trim() : undefined;

  return (
    <div className="rounded-3xl border-2 border-slate-200 bg-white p-4 shadow-xs">
      <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-stretch">
        <button
          type="button"
          onClick={onPickSymbol}
          className={`flex h-32 w-full shrink-0 flex-col items-center justify-center gap-1.5 rounded-2xl p-2.5 text-center transition sm:w-36 ${
            primaryNoteText
              ? 'border-2 border-amber-300 bg-amber-50/60 hover:border-amber-500 hover:bg-amber-50'
              : 'border-2 border-dashed border-slate-300 bg-slate-50 hover:border-blue-500 hover:bg-blue-50'
          }`}
        >
          {primarySymbol ? (
            <>
              <img
                src={primarySymbol.imageUrl}
                alt={primarySymbol.label}
                draggable={false}
                className="pointer-events-none h-20 w-20 select-none object-contain"
              />
              <span className="line-clamp-1 text-sm font-black text-slate-900">
                {primarySymbol.label}
              </span>
            </>
          ) : primaryNoteText ? (
            <>
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-900 uppercase">
                <StickyNote className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{t('symbolPicker.noteBadge')}</span>
              </span>
              <div className="flex w-full min-w-0 flex-1 items-center justify-center">
                <FittedCardLabel
                  text={primaryNoteText}
                  lang={i18n.language}
                  baseFontPx={13}
                  minFontPx={8.5}
                  maxHeightPx={80}
                  maxLines={4}
                  className="font-black text-slate-900"
                />
              </div>
            </>
          ) : (
            <>
              <ImagePlus className="h-8 w-8 text-slate-400" />
              <span className="text-xs font-bold text-slate-600">
                {t('wizard.pickSymbol')}
              </span>
            </>
          )}
        </button>

        <div className="flex flex-1 flex-col justify-center space-y-2">
          <div className="text-xs font-extrabold tracking-wider text-slate-500 uppercase">
            {slot.title}
          </div>
          <input
            type="text"
            value={card.label ?? ''}
            onChange={(e) =>
              onUpdateCard({
                ...card,
                staffIds: [],
                clientIds: [],
                label: e.target.value || undefined,
              })
            }
            placeholder={t('wizard.cardLabelPlaceholder')}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-base focus:border-blue-600 focus:bg-white focus:outline-none"
          />
        </div>
      </div>
    </div>
  );
}

const SECTION_BADGE_STYLES: Record<SlotSection, string> = {
  chronology: 'bg-blue-100 text-blue-900',
  plan_info: 'bg-teal-100 text-teal-900',
};

type PickerTarget =
  | { mode: 'assoc_primary'; slotId: string; cardId: string }
  | { mode: 'assoc_alternative'; slotId: string; cardId: string }
  | { mode: 'meal_add_food'; slotId: string; cardId: string }
  | { mode: 'meal_replace_food'; slotId: string; cardId: string; foodIndex: number }
  | { mode: 'appointment_draft' };

type EditingNoteTarget =
  | { mode: 'assoc_primary'; slotId: string; cardId: string; initialText: string }
  | { mode: 'assoc_alternative'; slotId: string; cardId: string; initialText: string }
  | { mode: 'meal_replace_food'; slotId: string; cardId: string; foodIndex: number; initialText: string }
  | { mode: 'appointment_draft'; initialText: string };

interface ActiveDragItem {
  person: Person;
  sourceSlotId?: string;
  sourceCardId?: string;
}

function serializeWizardState(state: {
  templateId: string;
  presentClientIds: string[];
  presentStaffIds: string[];
  slotEntries: Record<string, AssociationCard[]>;
  specialAppointments: AssociationCard[];
}): string {
  return JSON.stringify(state);
}

export function PlanningWizardPage() {
  const { t, i18n } = useTranslation();
  const { date: routeDate } = useParams<{ date: string }>();
  const navigate = useNavigate();

  const [boot, setBoot] = useState<BootstrapPayload | null>(null);
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [returnToReview, setReturnToReview] = useState<boolean>(false);
  const [presentClientIds, setPresentClientIds] = useState<string[]>([]);
  const [presentStaffIds, setPresentStaffIds] = useState<string[]>([]);
  const [templateId, setTemplateId] = useState<string>('');
  const [expandedTemplateIds, setExpandedTemplateIds] = useState<Set<string>>(() => new Set());
  const [slotEntries, setSlotEntries] = useState<Record<string, AssociationCard[]>>({});
  const [specialAppointments, setSpecialAppointments] = useState<AssociationCard[]>([]);
  const [appointmentDraftSymbolId, setAppointmentDraftSymbolId] = useState<string | null>(
    null
  );
  const [appointmentDraftNoteText, setAppointmentDraftNoteText] = useState<string | null>(
    null
  );
  const [editingNoteTarget, setEditingNoteTarget] = useState<EditingNoteTarget | null>(
    null
  );
  const [editingBlockingAppt, setEditingBlockingAppt] = useState<AssociationCard | null>(
    null
  );
  const [blockingApptNotice, setBlockingApptNotice] = useState<{
    client: Person;
    appointment: AssociationCard;
  } | null>(null);
  const [dutyLastAssignedByDutyId, setDutyLastAssignedByDutyId] = useState<
    Record<string, Record<string, string | null>>
  >({});
  const [dutyMetaBySlotId, setDutyMetaBySlotId] = useState<
    Record<string, { autoFilled: boolean; shortfall: boolean }>
  >({});
  const [dutyBusyBySlotId, setDutyBusyBySlotId] = useState<
    Record<string, DutyAutoAssignMode | null>
  >({});
  const autoFilledDutySlotsRef = useRef<Set<string>>(new Set());
  const fetchedDutyHistoryRef = useRef<Set<string>>(new Set());
  const dismissedRecurringRuleIdsRef = useRef<Set<string>>(new Set());
  const [oneDayModalState, setOneDayModalState] = useState<{
    role: PersonRole;
    slotId?: string;
    cardId?: string;
  } | null>(null);
  const [addPeopleModalRole, setAddPeopleModalRole] = useState<PersonRole | null>(null);
  const skipNextDropAnimationRef = useRef(false);
  const [pickerTarget, setPickerTarget] = useState<PickerTarget | null>(null);
  const [saving, setSaving] = useState(false);
  const [scrollToEndSignal, setScrollToEndSignal] = useState(0);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const stepMenuRef = useRef<HTMLDivElement>(null);
  const [stepMenuOpen, setStepMenuOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [baselineSnapshot, setBaselineSnapshot] = useState<string>('');
  const [pendingLeaveTarget, setPendingLeaveTarget] = useState<string | null>(null);
  const [leaveSaving, setLeaveSaving] = useState(false);
  const [pendingDeleteCard, setPendingDeleteCard] = useState<{
    slot: TemplateSlot;
    card: AssociationCard;
  } | null>(null);
  const [exitingCardIds, setExitingCardIds] = useState<Set<string>>(() => new Set());
  const exitTimersRef = useRef<Map<string, number>>(new Map());
  const prefilledStaffByCardIdRef = useRef<Map<string, string[]>>(new Map());

  useEffect(() => {
    const timers = exitTimersRef.current;
    return () => {
      for (const timerId of timers.values()) {
        window.clearTimeout(timerId);
      }
      timers.clear();
    };
  }, []);

  const scheduleCardExit = useCallback((slotId: string, cardId: string) => {
    if (exitTimersRef.current.has(cardId)) return;
    setExitingCardIds((prev) => {
      if (prev.has(cardId)) return prev;
      const next = new Set(prev);
      next.add(cardId);
      return next;
    });
    const timerId = window.setTimeout(() => {
      exitTimersRef.current.delete(cardId);
      setSlotEntries((prev) => ({
        ...prev,
        [slotId]: (prev[slotId] ?? []).filter((c) => c.id !== cardId),
      }));
      setExitingCardIds((prev) => {
        if (!prev.has(cardId)) return prev;
        const next = new Set(prev);
        next.delete(cardId);
        return next;
      });
    }, 240);
    exitTimersRef.current.set(cardId, timerId);
  }, []);

  const stripExitingCards = useCallback(
    (entries: Record<string, AssociationCard[]>): Record<string, AssociationCard[]> => {
      if (exitingCardIds.size === 0) return entries;
      const next: Record<string, AssociationCard[]> = {};
      for (const [slotId, cards] of Object.entries(entries)) {
        next[slotId] = cards.filter((c) => !exitingCardIds.has(c.id));
      }
      return next;
    },
    [exitingCardIds]
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  const clearDragBodyState = useCallback(() => {
    document.body.classList.remove('is-dragging');
    delete document.body.dataset.dragRole;
  }, []);

  useEffect(() => {
    return () => {
      clearDragBodyState();
    };
  }, [clearDragBodyState]);

  useEffect(() => {
    let cancelled = false;
    setReturnToReview(false);
    autoFilledDutySlotsRef.current.clear();
    fetchedDutyHistoryRef.current.clear();
    dismissedRecurringRuleIdsRef.current.clear();
    void (async () => {
      const data = await fetchBootstrap(routeDate);
      if (cancelled) return;
      setBoot(data);
      const effectiveDate = routeDate ?? data.todayDate;
      const tplId = data.todayPlan?.templateId ?? data.templates[0]?.id ?? '';
      const activeTpl =
        data.templates.find((tpl) => tpl.id === tplId) ?? data.templates[0];
      const resolvedTplId = activeTpl?.id ?? tplId;
      setTemplateId(resolvedTplId);
      setExpandedTemplateIds(resolvedTplId ? new Set([resolvedTplId]) : new Set());

      const hasExistingTodayPlan = Boolean(
        data.todayPlan && (!routeDate || routeDate === data.todayDate)
      );
      const hasPublishedTodayPlan = Boolean(
        data.todayPlan?.status === 'published' && (!routeDate || routeDate === data.todayDate)
      );

      let initPresentClientIds: string[];
      let initPresentStaffIds: string[];
      let initSpecialAppointments: AssociationCard[];
      let initSlotEntries: Record<string, AssociationCard[]>;

      if (hasExistingTodayPlan && data.todayPlan) {
        initPresentClientIds = data.todayPlan.presentClientIds;
        initPresentStaffIds = data.todayPlan.presentStaffIds;
        initSpecialAppointments = data.todayPlan.specialAppointments ?? [];
        initSlotEntries = activeTpl
          ? ensureSlotEntriesForTemplate(
              activeTpl,
              data.todayPlan.slotEntries,
              data.todayPlan.presentStaffIds,
              makeCardId
            )
          : data.todayPlan.slotEntries;
      } else {
        const defaults = computeDefaultAttendanceForDate(data.people, effectiveDate);
        initPresentStaffIds = defaults.presentStaffIds;
        initPresentClientIds = defaults.presentClientIds;
        initSpecialAppointments = syncRecurringAppointmentsForAttendance({
          rules: data.recurringAppointments ?? [],
          dateStr: effectiveDate,
          presentClientIds: initPresentClientIds,
          existingCards: [],
          dismissedRuleIds: dismissedRecurringRuleIdsRef.current,
          createCardId: makeCardId,
        });
        initSlotEntries = activeTpl
          ? ensureSlotEntriesForTemplate(activeTpl, {}, initPresentStaffIds, makeCardId)
          : {};
      }

      const initTemplateId = activeTpl?.id ?? tplId;
      const initialPrefilledMap = new Map<string, string[]>();
      if (activeTpl) {
        for (const tplSlot of activeTpl.slots) {
          for (const card of initSlotEntries[tplSlot.id] ?? []) {
            if (
              !hasNonDefaultSymbols(tplSlot, card) &&
              card.clientIds.length === 0 &&
              !card.label?.trim() &&
              card.staffIds.length <= 1
            ) {
              initialPrefilledMap.set(card.id, [...card.staffIds]);
            }
          }
        }
      }
      prefilledStaffByCardIdRef.current = initialPrefilledMap;
      setPresentClientIds(initPresentClientIds);
      setPresentStaffIds(initPresentStaffIds);
      setSpecialAppointments(initSpecialAppointments);
      setSlotEntries(initSlotEntries);
      setBaselineSnapshot(
        serializeWizardState({
          templateId: initTemplateId,
          presentClientIds: initPresentClientIds,
          presentStaffIds: initPresentStaffIds,
          slotEntries: initSlotEntries,
          specialAppointments: initSpecialAppointments,
        })
      );

      const initialSteps = activeTpl
        ? buildWizardSteps(data.templates, activeTpl)
        : [];
      setStepIndex(getInitialWizardStepIndex(initialSteps, hasPublishedTodayPlan));
    })();
    return () => {
      cancelled = true;
    };
  }, [routeDate]);

  const targetDate = routeDate ?? boot?.todayDate ?? '';
  const activeTemplate = useMemo(
    () => boot?.templates.find((tpl) => tpl.id === templateId) ?? boot?.templates[0],
    [boot, templateId]
  );

  const steps = useMemo(
    () => (boot && activeTemplate ? buildWizardSteps(boot.templates, activeTemplate) : []),
    [boot, activeTemplate]
  );
  const reviewStepIndex = useMemo(() => {
    const idx = steps.findIndex((s) => s.kind === 'review');
    return idx >= 0 ? idx : Math.max(0, steps.length - 1);
  }, [steps]);
  const safeStepIndex = Math.min(stepIndex, Math.max(0, steps.length - 1));
  const currentStep = steps[safeStepIndex];

  useEffect(() => {
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [safeStepIndex]);

  useEffect(() => {
    setStepMenuOpen(false);
  }, [safeStepIndex]);

  useEffect(() => {
    if (!stepMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (stepMenuRef.current && !stepMenuRef.current.contains(event.target as Node)) {
        setStepMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setStepMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [stepMenuOpen]);

  const isLoaded = Boolean(boot && activeTemplate && currentStep);

  const symbolsById = useMemo(
    () => new Map((boot?.symbols ?? []).map((s) => [s.id, s])),
    [boot]
  );

  const dutiesById = useMemo(
    () => new Map((boot?.duties ?? []).map((d) => [d.id, d])),
    [boot]
  );

  // Auto-fill Duty slots once on first entry if unplanned, and load history dates
  useEffect(() => {
    if (
      !isLoaded ||
      currentStep?.kind !== 'slot' ||
      currentStep.slot.slotType !== 'duty' ||
      !currentStep.slot.dutyId ||
      !targetDate
    ) {
      return;
    }

    const slot = currentStep.slot;
    const dutyId = slot.dutyId!;
    const existingCards = slotEntries[slot.id] ?? [];
    const hasAssignedClients = existingCards.some((c) => c.clientIds.length > 0);
    let cancelled = false;

    if (
      !hasAssignedClients &&
      !autoFilledDutySlotsRef.current.has(slot.id) &&
      presentClientIds.length > 0
    ) {
      autoFilledDutySlotsRef.current.add(slot.id);
      fetchedDutyHistoryRef.current.add(dutyId);
      setDutyBusyBySlotId((prev) => ({ ...prev, [slot.id]: 'longest_since' }));
      void autoAssignDuty(dutyId, {
        date: targetDate,
        presentClientIds,
        mode: 'longest_since',
      })
        .then((res) => {
          if (cancelled) return;
          setDutyLastAssignedByDutyId((prev) => ({
            ...prev,
            [dutyId]: res.lastAssignedByClientId,
          }));
          setDutyMetaBySlotId((prev) => ({
            ...prev,
            [slot.id]: { autoFilled: true, shortfall: res.shortfall },
          }));
          setSlotEntries((prev) => {
            const currCards = prev[slot.id] ?? [];
            if (currCards.some((c) => c.clientIds.length > 0)) {
              return prev;
            }
            const baseCard = currCards[0] ?? {
              id: makeCardId(),
              symbols: slot.fixedSymbolId
                ? [{ symbolId: slot.fixedSymbolId, role: 'primary' as const }]
                : [],
              staffIds: [],
              clientIds: [],
            };
            return {
              ...prev,
              [slot.id]: [
                {
                  ...baseCard,
                  staffIds: [],
                  clientIds: res.assignedClientIds,
                },
              ],
            };
          });
        })
        .finally(() => {
          if (!cancelled) {
            setDutyBusyBySlotId((prev) => ({ ...prev, [slot.id]: null }));
          }
        });
    } else if (!fetchedDutyHistoryRef.current.has(dutyId)) {
      fetchedDutyHistoryRef.current.add(dutyId);
      void fetchDutyHistory(dutyId, targetDate).then((hist) => {
        if (cancelled) return;
        setDutyLastAssignedByDutyId((prev) => ({
          ...prev,
          [dutyId]: hist.lastAssignedByClientId,
        }));
      });
    }

    return () => {
      cancelled = true;
    };
  }, [isLoaded, currentStep, targetDate, presentClientIds, slotEntries]);

  const allStaff = useMemo(
    () => (boot?.people ?? []).filter((p) => p.role === 'staff'),
    [boot]
  );
  const allClients = useMemo(
    () => (boot?.people ?? []).filter((p) => p.role === 'client'),
    [boot]
  );

  const presentStaff = useMemo(() => {
    const set = new Set(presentStaffIds);
    return allStaff.filter((p) => set.has(p.id));
  }, [allStaff, presentStaffIds]);

  const presentClients = useMemo(() => {
    const set = new Set(presentClientIds);
    return allClients.filter((p) => set.has(p.id));
  }, [allClients, presentClientIds]);

  const activeSlotId = currentStep?.kind === 'slot' ? currentStep.slot.id : null;
  const activeSlot = currentStep?.kind === 'slot' ? currentStep.slot : null;
  const activeSlotIsDuty = activeSlot?.slotType === 'duty';
  const activeDuty = activeSlot?.dutyId ? dutiesById.get(activeSlot.dutyId) : undefined;

  const staffMap = useMemo(
    () => new Map(presentStaff.map((p) => [p.id, p])),
    [presentStaff]
  );
  const clientMap = useMemo(
    () => new Map(presentClients.map((p) => [p.id, p])),
    [presentClients]
  );
  const allClientsById = useMemo(
    () => new Map(allClients.map((p) => [p.id, p])),
    [allClients]
  );
  const chronologySlots = useMemo(
    () =>
      (activeTemplate?.slots ?? []).filter(
        (s) => s.section !== 'plan_info' && Boolean(s.startTime)
      ),
    [activeTemplate]
  );
  const extraStaffForPopover = useMemo(() => {
    const presentStaffIdSet = new Set(presentStaffIds);
    return allStaff.filter((p) => !presentStaffIdSet.has(p.id));
  }, [allStaff, presentStaffIds]);
  const extraClientsForPopover = useMemo(() => {
    const presentClientIdSet = new Set(presentClientIds);
    return allClients.filter((p) => !presentClientIdSet.has(p.id));
  }, [allClients, presentClientIds]);

  const activeSlotCards = useMemo(
    () => (activeSlot ? slotEntries[activeSlot.id] ?? [] : []),
    [activeSlot, slotEntries]
  );

  const dutyExcludedSet = useMemo(
    () =>
      new Set([
        ...(activeDuty?.excludedClientIds ?? []),
        ...presentClients.filter((c) => !isClientEligibleForDuties(c)).map((c) => c.id),
      ]),
    [activeDuty?.excludedClientIds, presentClients]
  );

  const dutyLastAssignedMap = useMemo(
    () => (activeSlot?.dutyId ? dutyLastAssignedByDutyId[activeSlot.dutyId] ?? {} : {}),
    [activeSlot?.dutyId, dutyLastAssignedByDutyId]
  );

  const dutyHasLoadedHistory = Boolean(
    activeSlot?.dutyId && dutyLastAssignedByDutyId[activeSlot.dutyId]
  );

  const dutySortedClients = useMemo(
    () =>
      activeSlotIsDuty
        ? sortClientsForDutyPool(presentClients, dutyExcludedSet, dutyLastAssignedMap)
        : presentClients,
    [activeSlotIsDuty, dutyExcludedSet, dutyLastAssignedMap, presentClients]
  );

  const {
    longestSinceClients: dutyLongestSinceClients,
    remainingClients: dutyRemainingClients,
  } = useMemo(() => {
    if (!activeSlotIsDuty) {
      return { longestSinceClients: [] as Person[], remainingClients: presentClients };
    }
    return splitDutyPoolClients(
      dutySortedClients,
      dutyExcludedSet,
      activeDuty?.assigneeCount ?? 1,
      dutyHasLoadedHistory
    );
  }, [
    activeDuty?.assigneeCount,
    activeSlotIsDuty,
    dutyExcludedSet,
    dutyHasLoadedHistory,
    dutySortedClients,
    presentClients,
  ]);

  const longestSinceClientIds = useMemo(
    () => new Set(dutyLongestSinceClients.map((c) => c.id)),
    [dutyLongestSinceClients]
  );

  const slotPresentClients = useMemo(() => {
    if (
      !activeSlot ||
      activeSlotIsDuty ||
      !activeSlot.startTime ||
      activeSlot.section === 'plan_info'
    ) {
      return presentClients;
    }
    return presentClients.filter(
      (c) => !hasClientEndedDayBeforeSlot(activeSlot, c.id, specialAppointments)
    );
  }, [activeSlot, activeSlotIsDuty, presentClients, specialAppointments]);

  const partialAppointmentsByClientId = useMemo(() => {
    const map = new Map<string, AssociationCard[]>();
    if (!activeSlot || activeSlotIsDuty || !activeSlot.startTime) {
      return map;
    }
    for (const client of slotPresentClients) {
      const state = getClientSlotAppointmentState(
        activeSlot,
        client.id,
        specialAppointments
      );
      if (state.partialAppointments.length > 0) {
        map.set(client.id, state.partialAppointments);
      }
    }
    return map;
  }, [activeSlot, activeSlotIsDuty, slotPresentClients, specialAppointments]);

  const activityClientApptMetaById = useMemo(() => {
    const map = new Map<
      string,
      {
        disabled: boolean;
        blockingAppointment?: AssociationCard;
        overlayBadge?: {
          title: string;
          time: string;
          activity: string;
          tone?: 'amber' | 'red';
        };
        badgeText?: string;
        badgeTitle?: string;
      }
    >();
    if (!activeSlot || activeSlotIsDuty) {
      return map;
    }

    for (const person of presentClients) {
      const endedAppt =
        activeSlot.startTime && activeSlot.section !== 'plan_info'
          ? getClientDayEndingAppointment(activeSlot, person.id, specialAppointments)
          : null;
      if (endedAppt) {
        const endedActivityLabel =
          endedAppt.label ||
          getCardSymbolRefLabel(endedAppt.symbols[0], symbolsById);
        const endedPillText = t('wizard.endedDayPill', {
          time: endedAppt.startTime ?? '',
        });
        map.set(person.id, {
          disabled: true,
          blockingAppointment: endedAppt,
          overlayBadge: {
            title: t('wizard.endedDayOverlayTitle'),
            time: endedAppt.startTime
              ? t('wizard.endedDayOverlayTime', {
                  time: endedAppt.startTime,
                })
              : '',
            activity: endedActivityLabel,
            tone: 'red',
          },
          badgeTitle: `${endedPillText}${
            endedActivityLabel ? ` (${endedActivityLabel})` : ''
          } – ${t('wizard.endedDayClickHint')}`,
        });
        continue;
      }

      const apptState = getClientSlotAppointmentState(
        activeSlot,
        person.id,
        specialAppointments
      );
      const fullAppt = apptState.fullAppointments[0];
      const partialAppt = apptState.partialAppointments[0];
      const fullTimeLabel = fullAppt
        ? `${fullAppt.startTime ?? ''}${
            fullAppt.endTime ? `–${fullAppt.endTime}` : ''
          }`
        : '';
      const fullActivityLabel = fullAppt
        ? fullAppt.label ||
          getCardSymbolRefLabel(fullAppt.symbols[0], symbolsById)
        : '';
      const partialLabel = partialAppt
        ? `${partialAppt.startTime ?? ''} ${
            partialAppt.label ||
            getCardSymbolRefLabel(partialAppt.symbols[0], symbolsById)
          }`.trim()
        : undefined;

      map.set(person.id, {
        disabled: apptState.isFullOverlap,
        blockingAppointment: apptState.isFullOverlap ? fullAppt : undefined,
        overlayBadge: apptState.isFullOverlap
          ? {
              title: t('wizard.fullOverlapTitle'),
              time: fullTimeLabel,
              activity: fullActivityLabel,
            }
          : undefined,
        badgeText: apptState.isFullOverlap ? undefined : partialLabel,
        badgeTitle:
          apptState.isFullOverlap && fullAppt
            ? `${t('wizard.fullOverlapBadge', {
                time: fullTimeLabel,
              })}${
                fullActivityLabel ? ` (${fullActivityLabel})` : ''
              } – ${t('wizard.endedDayClickHint')}`
            : undefined,
      });
    }
    return map;
  }, [activeSlot, activeSlotIsDuty, presentClients, specialAppointments, symbolsById, t]);

  const currentSlotAssignedClientSet = useMemo(() => {
    const set = new Set<string>();
    if (!activeSlotId) return set;
    for (const card of slotEntries[activeSlotId] ?? []) {
      for (const cid of card.clientIds) {
        set.add(cid);
      }
    }
    return set;
  }, [activeSlotId, slotEntries]);

  const handleBlockedClientClick = useCallback(
    (client: Person, appointment: AssociationCard) => {
      setBlockingApptNotice({ client, appointment });
    },
    []
  );

  const updateCard = useCallback((slotId: string, nextCard: AssociationCard) => {
    setDutyMetaBySlotId((prev) =>
      prev[slotId]?.autoFilled
        ? { ...prev, [slotId]: { ...prev[slotId], autoFilled: false } }
        : prev
    );
    setSlotEntries((prev) => ({
      ...prev,
      [slotId]: (prev[slotId] ?? []).map((c) => (c.id === nextCard.id ? nextCard : c)),
    }));
  }, []);

  const handlePickPrimarySymbol = useCallback(
    (slotId: string, cardId: string) => {
      const card = (slotEntries[slotId] ?? []).find((c) => c.id === cardId);
      const primaryRef = card?.symbols.find((s) => s.role === 'primary');
      if (isNoteSymbolRef(primaryRef) && primaryRef?.noteText) {
        setEditingNoteTarget({
          mode: 'assoc_primary',
          slotId,
          cardId,
          initialText: primaryRef.noteText,
        });
        return;
      }
      setPickerTarget({ mode: 'assoc_primary', slotId, cardId });
    },
    [slotEntries]
  );

  const handlePickAlternativeSymbol = useCallback(
    (slotId: string, cardId: string) => {
      const card = (slotEntries[slotId] ?? []).find((c) => c.id === cardId);
      const altRef = card?.symbols.find((s) => s.role === 'alternative');
      if (isNoteSymbolRef(altRef) && altRef?.noteText) {
        setEditingNoteTarget({
          mode: 'assoc_alternative',
          slotId,
          cardId,
          initialText: altRef.noteText,
        });
        return;
      }
      setPickerTarget({ mode: 'assoc_alternative', slotId, cardId });
    },
    [slotEntries]
  );

  const handleClearAlternative = useCallback(
    (slotId: string, card: AssociationCard) => {
      updateCard(slotId, setCardSymbolByRole(card, 'alternative', null));
    },
    [updateCard]
  );

  const handleAssignStaff = useCallback(
    (slot: TemplateSlot, cardId: string, staffId: string) => {
      setSlotEntries((prev) => ({
        ...prev,
        [slot.id]: assignStaffToCardInSlot(slot, prev[slot.id] ?? [], cardId, staffId),
      }));
    },
    []
  );

  const handleOpenOneDayStaff = useCallback((slotId: string, cardId: string) => {
    setOneDayModalState({ role: 'staff', slotId, cardId });
  }, []);

  const handleOpenOneDayClient = useCallback((slotId: string, cardId: string) => {
    setOneDayModalState({ role: 'client', slotId, cardId });
  }, []);

  const addCardToSlot = useCallback((slot: TemplateSlot) => {
    setSlotEntries((prev) => ({
      ...prev,
      [slot.id]: [
        ...(prev[slot.id] ?? []),
        {
          id: makeCardId(),
          symbols: slot.fixedSymbolId
            ? [{ symbolId: slot.fixedSymbolId, role: 'primary' }]
            : [],
          staffIds: [],
          clientIds: [],
        },
      ],
    }));
    setScrollToEndSignal((n) => n + 1);
  }, []);

  const requestRemoveCardFromSlot = useCallback(
    (slot: TemplateSlot, card: AssociationCard) => {
      const isModified =
        hasNonDefaultSymbols(slot, card) ||
        card.clientIds.length > 0 ||
        Boolean(card.label?.trim()) ||
        (() => {
          const initialStaff = prefilledStaffByCardIdRef.current.get(card.id) ?? [];
          return (
            card.staffIds.length !== initialStaff.length ||
            card.staffIds.some((id) => !initialStaff.includes(id))
          );
        })();
      if (isModified) {
        setPendingDeleteCard({ slot, card });
        return;
      }
      scheduleCardExit(slot.id, card.id);
    },
    [scheduleCardExit]
  );

  const handleDragStart = useCallback(
    (event: DragStartEvent) => {
      skipNextDropAnimationRef.current = false;
      const activeData = event.active.data.current as
        | ActiveSymbolDragItem
        | { kind?: undefined; person?: Person; sourceSlotId?: string; sourceCardId?: string }
        | undefined;
      if (activeData?.kind === 'card-symbol') {
        document.body.classList.add('is-dragging');
        document.body.dataset.dragRole = 'symbol';
      } else if (activeData?.person) {
        document.body.classList.add('is-dragging');
        document.body.dataset.dragRole = activeData.person.role;
      } else {
        clearDragBodyState();
      }
    },
    [clearDragBodyState]
  );

  const handleDragCancel = useCallback(() => {
    skipNextDropAnimationRef.current = false;
    clearDragBodyState();
  }, [clearDragBodyState]);

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      clearDragBodyState();
      const activeData = event.active.data.current as
        | ActiveSymbolDragItem
        | { kind?: undefined; person?: Person; sourceSlotId?: string; sourceCardId?: string }
        | undefined;
      const dropData = event.over?.data.current as WizardDropData | undefined;

      if (activeData?.kind === 'card-symbol') {
        const {
          slotId: srcSlotId,
          cardId: srcCardId,
          symbolRole: srcRole,
          symbol: draggedSymbol,
          noteText: draggedNoteText,
        } = activeData;

        const applyCardRefByRole = (
          card: AssociationCard,
          role: ActivitySymbolRole,
          ref: CardSymbolRef | null | undefined
        ): AssociationCard => {
          if (!ref) return setCardSymbolByRole(card, role, null);
          if (isNoteSymbolRef(ref) && ref.noteText) {
            return setCardNoteByRole(card, role, ref.noteText);
          }
          if (ref.symbolId) {
            return setCardSymbolByRole(card, role, ref.symbolId);
          }
          return setCardSymbolByRole(card, role, null);
        };

        const draggedRef: CardSymbolRef | null = draggedNoteText
          ? { kind: 'note', noteText: draggedNoteText, role: 'primary' }
          : draggedSymbol
            ? { symbolId: draggedSymbol.id, role: 'primary' }
            : null;

        if (!draggedRef) {
          skipNextDropAnimationRef.current = false;
          return;
        }

        if (event.over?.id === TRASH_DROPPABLE_ID || dropData?.kind === 'trash') {
          const srcCards = slotEntries[srcSlotId] ?? [];
          const srcCard = srcCards.find((c) => c.id === srcCardId);
          if (!srcCard) {
            skipNextDropAnimationRef.current = false;
            return;
          }
          skipNextDropAnimationRef.current = true;
          setSlotEntries((prev) => ({
            ...prev,
            [srcSlotId]: (prev[srcSlotId] ?? []).map((c) =>
              c.id === srcCardId ? setCardSymbolByRole(c, srcRole, null) : c
            ),
          }));
          return;
        }

        if (!dropData || dropData.kind === 'client-pool') {
          skipNextDropAnimationRef.current = false;
          return;
        }

        const targetSlot = activeTemplate?.slots.find((s) => s.id === dropData.slotId);
        if (!targetSlot) {
          skipNextDropAnimationRef.current = false;
          return;
        }

        if (dropData.kind === 'add-group') {
          skipNextDropAnimationRef.current = true;
          setSlotEntries((prev) => {
            const prevCards = prev[targetSlot.id] ?? [];
            const withoutSource = prevCards.map((c) =>
              c.id === srcCardId ? setCardSymbolByRole(c, srcRole, null) : c
            );
            const newCard: AssociationCard = {
              id: makeCardId(),
              symbols: [draggedRef],
              staffIds: [],
              clientIds: [],
            };
            return {
              ...prev,
              [targetSlot.id]: [...withoutSource, newCard],
            };
          });
          setScrollToEndSignal((n) => n + 1);
          return;
        }

        const targetCardId = dropData.cardId;
        const targetRole: ActivitySymbolRole =
          dropData.kind === 'symbol-slot'
            ? dropData.symbolRole
            : targetSlot.slotType === 'activity' && targetSlot.allowAlternative
              ? srcRole
              : 'primary';

        if (
          dropData.slotId === srcSlotId &&
          targetCardId === srcCardId &&
          targetRole === srcRole
        ) {
          skipNextDropAnimationRef.current = false;
          return;
        }

        const currentCards = slotEntries[targetSlot.id] ?? [];
        const srcCard = currentCards.find((c) => c.id === srcCardId);
        const targetCard = currentCards.find((c) => c.id === targetCardId);
        if (!srcCard || !targetCard) {
          skipNextDropAnimationRef.current = false;
          return;
        }

        const targetExistingRef = targetCard.symbols.find((s) => s.role === targetRole);

        skipNextDropAnimationRef.current = true;
        setSlotEntries((prev) => ({
          ...prev,
          [targetSlot.id]: (prev[targetSlot.id] ?? []).map((c) => {
            if (srcCardId === targetCardId && c.id === srcCardId) {
              const withSrcUpdated = applyCardRefByRole(
                c,
                srcRole,
                targetExistingRef
              );
              return applyCardRefByRole(withSrcUpdated, targetRole, draggedRef);
            }
            if (c.id === srcCardId) {
              return applyCardRefByRole(c, srcRole, targetExistingRef);
            }
            if (c.id === targetCardId) {
              return applyCardRefByRole(c, targetRole, draggedRef);
            }
            return c;
          }),
        }));
        return;
      }

      const person = activeData?.person;
      if (!person) {
        skipNextDropAnimationRef.current = false;
        return;
      }

      const commitPersonCardTransition = (
        slotId: string,
        sourceCardId: string | undefined,
        movedPerson: Person,
        computeNext: (prevCards: AssociationCard[]) => AssociationCard[]
      ) => {
        const currentCards = slotEntries[slotId] ?? [];
        const activeCards =
          exitingCardIds.size > 0
            ? currentCards.filter((c) => !exitingCardIds.has(c.id))
            : currentCards;
        const nextActiveCards = computeNext(activeCards);
        const sourceIdx = sourceCardId
          ? activeCards.findIndex((c) => c.id === sourceCardId)
          : -1;
        const sourceVanished =
          Boolean(sourceCardId) &&
          sourceIdx !== -1 &&
          !nextActiveCards.some((c) => c.id === sourceCardId);

        if (sourceVanished && sourceCardId) {
          const key = movedPerson.role === 'staff' ? 'staffIds' : 'clientIds';
          const emptiedSource: AssociationCard = {
            ...activeCards[sourceIdx],
            [key]: activeCards[sourceIdx][key].filter((id) => id !== movedPerson.id),
          };
          const nextWithPlaceholder = [
            ...nextActiveCards.slice(0, sourceIdx),
            emptiedSource,
            ...nextActiveCards.slice(sourceIdx),
          ];
          setSlotEntries((prev) => {
            const stillExiting = (prev[slotId] ?? []).filter(
              (c) => exitingCardIds.has(c.id) && c.id !== sourceCardId
            );
            return {
              ...prev,
              [slotId]: [...nextWithPlaceholder, ...stillExiting],
            };
          });
          scheduleCardExit(slotId, sourceCardId);
          return;
        }

        setSlotEntries((prev) => {
          const prevCards = prev[slotId] ?? [];
          const stillExiting =
            exitingCardIds.size > 0
              ? prevCards.filter((c) => exitingCardIds.has(c.id))
              : [];
          const prevActive =
            exitingCardIds.size > 0
              ? prevCards.filter((c) => !exitingCardIds.has(c.id))
              : prevCards;
          return {
            ...prev,
            [slotId]: [...computeNext(prevActive), ...stillExiting],
          };
        });
      };

      const isTrashDrop =
        event.over?.id === TRASH_DROPPABLE_ID || dropData?.kind === 'trash';
      const isClientReturnToPoolDrop =
        dropData?.kind === 'client-pool' && person.role === 'client';

      if (isTrashDrop || isClientReturnToPoolDrop) {
        if (!activeData.sourceSlotId || !activeData.sourceCardId) {
          skipNextDropAnimationRef.current = false;
          return;
        }
        const targetSlot = activeTemplate?.slots.find(
          (s) => s.id === activeData.sourceSlotId
        );
        if (!targetSlot) {
          skipNextDropAnimationRef.current = false;
          return;
        }
        skipNextDropAnimationRef.current = true;
        setDutyMetaBySlotId((prev) =>
          prev[targetSlot.id]?.autoFilled
            ? { ...prev, [targetSlot.id]: { ...prev[targetSlot.id], autoFilled: false } }
            : prev
        );
        commitPersonCardTransition(
          targetSlot.id,
          activeData.sourceCardId,
          person,
          (prevCards) =>
            removePersonFromCardInSlot(
              targetSlot,
              prevCards,
              activeData.sourceCardId!,
              person.id,
              person.role
            )
        );
        return;
      }

      if (
        !dropData ||
        dropData.kind === 'client-pool' ||
        dropData.kind === 'symbol-slot'
      ) {
        skipNextDropAnimationRef.current = false;
        return;
      }

      const targetSlot = activeTemplate?.slots.find((s) => s.id === dropData.slotId);
      if (!targetSlot) {
        skipNextDropAnimationRef.current = false;
        return;
      }

      if (dropData.kind === 'add-group') {
        skipNextDropAnimationRef.current = true;
        setDutyMetaBySlotId((prev) =>
          prev[targetSlot.id]?.autoFilled
            ? { ...prev, [targetSlot.id]: { ...prev[targetSlot.id], autoFilled: false } }
            : prev
        );
        commitPersonCardTransition(
          targetSlot.id,
          activeData?.sourceCardId,
          person,
          (prevCards) =>
            assignPersonToNewCardInSlot(
              targetSlot,
              prevCards,
              person.id,
              person.role,
              makeCardId,
              activeData?.sourceCardId
            )
        );
        setScrollToEndSignal((n) => n + 1);
        return;
      }

      const currentCards = slotEntries[targetSlot.id] ?? [];
      const targetCard = currentCards.find(
        (c) => c.id === dropData.cardId && !exitingCardIds.has(c.id)
      );
      const personKey = person.role === 'staff' ? 'staffIds' : 'clientIds';
      const isSameCard = Boolean(
        activeData?.sourceCardId && activeData.sourceCardId === dropData.cardId
      );
      const isAlreadyInTargetFromPool = Boolean(
        !activeData?.sourceCardId && targetCard && targetCard[personKey].includes(person.id)
      );

      if (!targetCard || isSameCard || isAlreadyInTargetFromPool) {
        skipNextDropAnimationRef.current = false;
        return;
      }

      skipNextDropAnimationRef.current = true;
      setDutyMetaBySlotId((prev) =>
        prev[targetSlot.id]?.autoFilled
          ? { ...prev, [targetSlot.id]: { ...prev[targetSlot.id], autoFilled: false } }
          : prev
      );

      commitPersonCardTransition(
        targetSlot.id,
        activeData?.sourceCardId,
        person,
        (slotCards) =>
          person.role === 'staff'
            ? assignStaffToCardInSlot(
                targetSlot,
                slotCards,
                dropData.cardId,
                person.id,
                activeData?.sourceCardId
              )
            : assignClientToCardInSlot(
                targetSlot,
                slotCards,
                dropData.cardId,
                person.id,
                activeData?.sourceCardId
              )
      );
    },
    [activeTemplate, clearDragBodyState, exitingCardIds, scheduleCardExit, slotEntries]
  );

  const quickEnableActionsRef = useRef<{
    enableStaff: (staff: Person, targetSlot?: TemplateSlot, targetCardId?: string) => void;
    enableClient: (client: Person, targetSlot?: TemplateSlot, targetCardId?: string) => void;
  }>({
    enableStaff: () => {},
    enableClient: () => {},
  });

  const handleQuickEnableAndAssignStaff = useCallback(
    (staff: Person, targetSlot?: TemplateSlot, targetCardId?: string) => {
      quickEnableActionsRef.current.enableStaff(staff, targetSlot, targetCardId);
    },
    []
  );

  const handleQuickEnableAndAssignClient = useCallback(
    (client: Person, targetSlot?: TemplateSlot, targetCardId?: string) => {
      quickEnableActionsRef.current.enableClient(client, targetSlot, targetCardId);
    },
    []
  );

  useEffect(() => {
    if (pendingLeaveTarget === null) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !leaveSaving) {
        setPendingLeaveTarget(null);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [pendingLeaveTarget, leaveSaving]);

  useEffect(() => {
    if (!pendingDeleteCard) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPendingDeleteCard(null);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [pendingDeleteCard]);

  useEffect(() => {
    if (!blockingApptNotice) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setBlockingApptNotice(null);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [blockingApptNotice]);

  if (!boot || !activeTemplate || !currentStep) {
    return (
      <div className="flex h-dvh items-center justify-center text-slate-600">
        {t('common.loading')}
      </div>
    );
  }

  const sectionLabel = (section: SlotSection): string => {
    if (section === 'chronology') return t('wizard.sectionChronology');
    return t('wizard.sectionPlanInfo');
  };

  const stepTitle = (stepItem: (typeof steps)[number]): string => {
    switch (stepItem.kind) {
      case 'attendance_staff':
        return t('wizard.stepAttendanceStaffShort');
      case 'attendance_clients':
        return t('wizard.stepAttendanceClientsShort');
      case 'template':
        return t('wizard.stepTemplateShort');
      case 'special_appointments':
        return t('wizard.stepSpecialAppointmentsShort');
      case 'slot':
        return stepItem.slot.title;
      case 'review':
        return t('wizard.stepReviewShort');
    }
  };

  const registerUntouchedPrefilledCards = (
    tpl: Template,
    prevEntries: Record<string, AssociationCard[]>,
    nextEntries: Record<string, AssociationCard[]>
  ) => {
    for (const tplSlot of tpl.slots) {
      const prevIds = new Set((prevEntries[tplSlot.id] ?? []).map((c) => c.id));
      for (const card of nextEntries[tplSlot.id] ?? []) {
        const isNewCard = !prevIds.has(card.id);
        const wasSingleEmptyCard =
          (prevEntries[tplSlot.id]?.length ?? 0) === 1 &&
          prevEntries[tplSlot.id]?.[0]?.id === card.id &&
          !prefilledStaffByCardIdRef.current.has(card.id);
        if (
          (isNewCard || wasSingleEmptyCard) &&
          !hasNonDefaultSymbols(tplSlot, card) &&
          card.clientIds.length === 0 &&
          !card.label?.trim() &&
          card.staffIds.length <= 1
        ) {
          prefilledStaffByCardIdRef.current.set(card.id, [...card.staffIds]);
        }
      }
    }
  };

  const selectTemplate = (nextTpl: Template) => {
    setTemplateId(nextTpl.id);
    const nextEntries = ensureSlotEntriesForTemplate(
      nextTpl,
      slotEntries,
      presentStaffIds,
      makeCardId
    );
    registerUntouchedPrefilledCards(nextTpl, slotEntries, nextEntries);
    setSlotEntries(nextEntries);
  };

  const toggleTemplateExpanded = (tplId: string) => {
    setExpandedTemplateIds((prev) => {
      const next = new Set(prev);
      if (next.has(tplId)) {
        next.delete(tplId);
      } else {
        next.add(tplId);
      }
      return next;
    });
  };

  const handleSelectTemplateItem = (nextTpl: Template) => {
    selectTemplate(nextTpl);
    setExpandedTemplateIds(new Set([nextTpl.id]));
  };

  const toggleAttendance = (person: Person) => {
    if (person.role === 'client') {
      const nextClientIds = presentClientIds.includes(person.id)
        ? presentClientIds.filter((id) => id !== person.id)
        : [...presentClientIds, person.id];
      setPresentClientIds(nextClientIds);
      const nextAppts = syncRecurringAppointmentsForAttendance({
        rules: boot.recurringAppointments ?? [],
        dateStr: targetDate,
        presentClientIds: nextClientIds,
        existingCards: specialAppointments,
        dismissedRuleIds: dismissedRecurringRuleIdsRef.current,
        createCardId: makeCardId,
      });
      setSpecialAppointments(nextAppts);
      setSlotEntries((prev) =>
        pruneEndedClientsFromSlotEntries(activeTemplate, prev, nextAppts)
      );
    } else {
      const isNowPresent = !presentStaffIds.includes(person.id);
      const nextPresentStaffIds = allStaff
        .filter((p) =>
          p.id === person.id ? isNowPresent : presentStaffIds.includes(p.id)
        )
        .map((p) => p.id);

      setPresentStaffIds(nextPresentStaffIds);
      const nextEntries = syncSlotEntriesForStaffToggle(
        activeTemplate,
        slotEntries,
        person.id,
        isNowPresent,
        nextPresentStaffIds,
        makeCardId
      );
      if (isNowPresent) {
        registerUntouchedPrefilledCards(activeTemplate, slotEntries, nextEntries);
      }
      setSlotEntries(nextEntries);
    }
  };

  const enableStaffAndOptionallyAssign = (
    staff: Person,
    targetSlot?: TemplateSlot,
    targetCardId?: string
  ) => {
    const nextPresentStaffIds = Array.from(new Set([...presentStaffIds, staff.id]));
    setPresentStaffIds(nextPresentStaffIds);
    const synced = syncSlotEntriesForStaffToggle(
      activeTemplate,
      slotEntries,
      staff.id,
      true,
      nextPresentStaffIds,
      makeCardId
    );
    registerUntouchedPrefilledCards(activeTemplate, slotEntries, synced);
    if (targetSlot && targetCardId) {
      const cleanedTarget = (synced[targetSlot.id] ?? []).filter(
        (c) =>
          !(
            c.id !== targetCardId &&
            c.staffIds.length === 1 &&
            c.staffIds[0] === staff.id &&
            c.clientIds.length === 0 &&
            c.symbols.length === 0
          )
      );
      synced[targetSlot.id] = assignStaffToCardInSlot(
        targetSlot,
        cleanedTarget,
        targetCardId,
        staff.id
      );
    }
    setSlotEntries(synced);
  };

  const enableClientAndOptionallyAssign = (
    client: Person,
    targetSlot?: TemplateSlot,
    targetCardId?: string
  ) => {
    const nextClientIds = Array.from(new Set([...presentClientIds, client.id]));
    setPresentClientIds(nextClientIds);
    const nextAppts = syncRecurringAppointmentsForAttendance({
      rules: boot.recurringAppointments ?? [],
      dateStr: targetDate,
      presentClientIds: nextClientIds,
      existingCards: specialAppointments,
      dismissedRuleIds: dismissedRecurringRuleIdsRef.current,
      createCardId: makeCardId,
    });
    setSpecialAppointments(nextAppts);
    setSlotEntries((prev) => {
      const pruned = pruneEndedClientsFromSlotEntries(activeTemplate, prev, nextAppts);
      if (targetSlot && targetCardId) {
        return {
          ...pruned,
          [targetSlot.id]: assignClientToCardInSlot(
            targetSlot,
            pruned[targetSlot.id] ?? [],
            targetCardId,
            client.id
          ),
        };
      }
      return pruned;
    });
  };

  quickEnableActionsRef.current = {
    enableStaff: enableStaffAndOptionallyAssign,
    enableClient: enableClientAndOptionallyAssign,
  };

  const handleOneDayPersonCreated = (person: Person) => {
    setBoot((prev) =>
      prev ? { ...prev, people: [...prev.people, person] } : prev
    );
    const targetSlot = oneDayModalState?.slotId
      ? activeTemplate.slots.find((s) => s.id === oneDayModalState.slotId)
      : undefined;
    const targetCardId = oneDayModalState?.cardId;
    setOneDayModalState(null);

    if (person.role === 'staff') {
      enableStaffAndOptionallyAssign(person, targetSlot, targetCardId);
    } else {
      enableClientAndOptionallyAssign(person, targetSlot, targetCardId);
    }
  };

  const handleCreateRecurringFromModal = async (input: {
    clientIds: string[];
    symbolId: string;
    startTime: string;
    endTime?: string;
    endsDay: boolean;
    recurrenceType: RecurrenceType;
    weekdays: IsoWeekday[];
  }): Promise<RecurringAppointment[]> => {
    const createdList: RecurringAppointment[] = [];
    for (const clientId of input.clientIds) {
      const created = await createRecurringAppointment({
        clientId,
        symbolId: input.symbolId,
        startTime: input.startTime,
        endTime: input.endTime,
        endsDay: input.endsDay,
        recurrenceType: input.recurrenceType,
        weekdays: input.weekdays,
      });
      createdList.push(created);
    }
    setBoot((prev) =>
      prev
        ? {
            ...prev,
            recurringAppointments: [
              ...(prev.recurringAppointments ?? []),
              ...createdList,
            ],
          }
        : prev
    );
    return createdList;
  };

  const handleDeleteRecurringAppointment = async (
    appointmentId: string,
    recurringAppointmentId: string
  ): Promise<void> => {
    await deleteRecurringAppointment(recurringAppointmentId);
    setBoot((prev) =>
      prev
        ? {
            ...prev,
            recurringAppointments: (prev.recurringAppointments ?? []).filter(
              (r) => r.id !== recurringAppointmentId
            ),
          }
        : prev
    );
    handleChangeSpecialAppointments(
      specialAppointments.filter(
        (a) =>
          a.id !== appointmentId &&
          a.recurringAppointmentId !== recurringAppointmentId
      )
    );
  };

  const handleDutySuggest = async (
    slot: TemplateSlot,
    mode: DutyAutoAssignMode
  ) => {
    if (!slot.dutyId || !targetDate) return;
    setDutyBusyBySlotId((prev) => ({ ...prev, [slot.id]: mode }));
    try {
      const res = await autoAssignDuty(slot.dutyId, {
        date: targetDate,
        presentClientIds,
        mode,
      });
      setDutyLastAssignedByDutyId((prev) => ({
        ...prev,
        [slot.dutyId!]: res.lastAssignedByClientId,
      }));
      setDutyMetaBySlotId((prev) => ({
        ...prev,
        [slot.id]: { autoFilled: mode === 'longest_since', shortfall: res.shortfall },
      }));
      setSlotEntries((prev) => {
        const curr = prev[slot.id] ?? [];
        const baseCard = curr[0] ?? {
          id: makeCardId(),
          symbols: slot.fixedSymbolId
            ? [{ symbolId: slot.fixedSymbolId, role: 'primary' as const }]
            : [],
          staffIds: [],
          clientIds: [],
        };
        return {
          ...prev,
          [slot.id]: [
            {
              ...baseCard,
              staffIds: [],
              clientIds: res.assignedClientIds,
            },
          ],
        };
      });
    } finally {
      setDutyBusyBySlotId((prev) => ({ ...prev, [slot.id]: null }));
    }
  };

  const removeCardFromSlot = (slotId: string, cardId: string) => {
    scheduleCardExit(slotId, cardId);
  };

  const handleChangeSpecialAppointments = (nextAppointments: AssociationCard[]) => {
    const nextIds = new Set(nextAppointments.map((a) => a.id));
    for (const prevAppt of specialAppointments) {
      if (prevAppt.recurringAppointmentId && !nextIds.has(prevAppt.id)) {
        dismissedRecurringRuleIdsRef.current.add(prevAppt.recurringAppointmentId);
      }
    }
    setSpecialAppointments(nextAppointments);
    setSlotEntries((prev) =>
      pruneEndedClientsFromSlotEntries(activeTemplate, prev, nextAppointments)
    );
  };

  const openStepFromReview = (idx: number) => {
    setReturnToReview(true);
    setStepIndex(idx);
  };

  const handleSaveAndReturnToReview = async () => {
    if (boot.todayPlan !== null) {
      setSaving(true);
      try {
        const nextStatus = boot.todayPlan.status;
        const apptsToSave =
          nextStatus === 'published'
            ? cleanSpecialAppointmentsForPublish(specialAppointments, presentClientIds)
            : specialAppointments;
        const activeEntries = stripExitingCards(slotEntries);
        const entriesToSave =
          nextStatus === 'published'
            ? cleanSlotEntriesForPublish(
                activeTemplate,
                activeEntries,
                presentStaffIds,
                presentClientIds,
                apptsToSave
              )
            : activeEntries;

        const savedPlan = await saveDailyPlan(targetDate, {
          status: nextStatus,
          templateId: activeTemplate.id,
          presentClientIds,
          presentStaffIds,
          slotEntries: entriesToSave,
          specialAppointments: apptsToSave,
          confirmResetOverrides: true,
        });
        setBoot((prev) => (prev ? { ...prev, todayPlan: savedPlan } : prev));
        setBaselineSnapshot(
          serializeWizardState({
            templateId: activeTemplate.id,
            presentClientIds,
            presentStaffIds,
            slotEntries: activeEntries,
            specialAppointments,
          })
        );
        setReturnToReview(false);
        setStepIndex(reviewStepIndex);
      } finally {
        setSaving(false);
      }
      return;
    }

    setReturnToReview(false);
    setStepIndex(reviewStepIndex);
  };

  const handleNavigateAway = (target: string) => {
    const currentSnapshot = serializeWizardState({
      templateId: activeTemplate.id,
      presentClientIds,
      presentStaffIds,
      slotEntries,
      specialAppointments,
    });
    const hasUnsavedChanges =
      Boolean(baselineSnapshot) && currentSnapshot !== baselineSnapshot;
    if (!hasUnsavedChanges) {
      navigate(target);
      return;
    }
    setPendingLeaveTarget(target);
  };

  const handleHomeClick = () => {
    handleNavigateAway('/admin');
  };

  const handleLeaveSave = async () => {
    if (leaveSaving) return;
    const target = pendingLeaveTarget ?? '/admin';
    setLeaveSaving(true);
    try {
      const saveStatus =
        boot.todayPlan?.status === 'published' ? 'published' : 'preplanned';
      const apptsToSave =
        saveStatus === 'published'
          ? cleanSpecialAppointmentsForPublish(specialAppointments, presentClientIds)
          : specialAppointments;
      const activeEntries = stripExitingCards(slotEntries);
      const entriesToSave =
        saveStatus === 'published'
          ? cleanSlotEntriesForPublish(
              activeTemplate,
              activeEntries,
              presentStaffIds,
              presentClientIds,
              apptsToSave
            )
          : activeEntries;

      await saveDailyPlan(targetDate, {
        status: saveStatus,
        templateId: activeTemplate.id,
        presentClientIds,
        presentStaffIds,
        slotEntries: entriesToSave,
        specialAppointments: apptsToSave,
        confirmResetOverrides: true,
      });
      setPendingLeaveTarget(null);
      navigate(target);
    } finally {
      setLeaveSaving(false);
    }
  };

  const handlePublish = async () => {
    setSaving(true);
    try {
      const cleanedAppointments = cleanSpecialAppointmentsForPublish(
        specialAppointments,
        presentClientIds
      );
      const cleanedEntries = cleanSlotEntriesForPublish(
        activeTemplate,
        stripExitingCards(slotEntries),
        presentStaffIds,
        presentClientIds,
        cleanedAppointments
      );

      await saveDailyPlan(targetDate, {
        status: 'published',
        templateId: activeTemplate.id,
        presentClientIds,
        presentStaffIds,
        slotEntries: cleanedEntries,
        specialAppointments: cleanedAppointments,
        confirmResetOverrides: true,
      });
      navigate('/admin');
    } finally {
      setSaving(false);
    }
  };

  const activePickerCard =
    pickerTarget && 'cardId' in pickerTarget
      ? (slotEntries[pickerTarget.slotId] ?? []).find((c) => c.id === pickerTarget.cardId)
      : undefined;

  const activePickerSlot =
    pickerTarget && pickerTarget.mode !== 'appointment_draft'
      ? activeTemplate?.slots.find((s) => s.id === pickerTarget.slotId)
      : undefined;

  const isLastStep = safeStepIndex >= steps.length - 1;
  const isEditingFromReview = returnToReview && currentStep.kind !== 'review';
  const isPeopleSlotStep =
    currentStep.kind === 'slot' && slotAcceptsPeople(currentStep.slot.slotType);

  const currentStepGuidance = (() => {
    let guidanceKey: string;
    let customNote: { label: string; text: string } | null = null;
    let customFlavor: string | null = null;

    switch (currentStep.kind) {
      case 'attendance_staff':
        guidanceKey = 'attendance_staff';
        break;
      case 'attendance_clients':
        guidanceKey = 'attendance_clients';
        break;
      case 'template':
        guidanceKey = 'template';
        break;
      case 'special_appointments':
        guidanceKey = 'special_appointments';
        break;
      case 'review':
        guidanceKey = 'review';
        break;
      case 'slot': {
        const slot = currentStep.slot;
        if (slot.slotType === 'activity') {
          const preferred = slot.allowAlternative
            ? 'slot_activity_alt'
            : 'slot_activity';
          const legacy = slot.allowAlternative
            ? 'slot_activity_group_alt'
            : 'slot_activity_group';
          guidanceKey = i18n.exists(`wizard.stepGuidance.${preferred}.flavor`)
            ? preferred
            : legacy;
        } else if (slot.slotType === 'info') {
          guidanceKey = i18n.exists('wizard.stepGuidance.slot_info.flavor')
            ? 'slot_info'
            : 'slot_simple_symbol';
        } else {
          guidanceKey = `slot_${slot.slotType}`;
        }
        const slotDuty = currentStep.slot.dutyId
          ? dutiesById.get(currentStep.slot.dutyId)
          : undefined;
        const resolvedHint = resolveSlotWizardHint(currentStep.slot, slotDuty);
        if (resolvedHint) {
          customFlavor = resolvedHint;
          const isFromSlot = Boolean(currentStep.slot.wizardHint?.trim());
          customNote = {
            label: t(
              isFromSlot
                ? 'wizard.infoModalCustomSlotNote'
                : 'wizard.infoModalCustomDutyNote'
            ),
            text: resolvedHint,
          };
        }
        break;
      }
    }

    const defaultFlavor = t(`wizard.stepGuidance.${guidanceKey}.flavor`);
    const rawHowItWorks = t(`wizard.stepGuidance.${guidanceKey}.howItWorks`, {
      returnObjects: true,
    });
    const rawHowItConnects = t(`wizard.stepGuidance.${guidanceKey}.howItConnects`, {
      returnObjects: true,
    });

    return {
      flavorText: customFlavor ?? defaultFlavor,
      customNote,
      howItWorks: Array.isArray(rawHowItWorks)
        ? rawHowItWorks.filter((x): x is string => typeof x === 'string')
        : [],
      howItConnects: Array.isArray(rawHowItConnects)
        ? rawHowItConnects.filter((x): x is string => typeof x === 'string')
        : [],
    };
  })();

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-slate-50">
      <header className="relative z-30 shrink-0 border-b border-slate-200 bg-white shadow-2xs overscroll-none">
        <div className="mx-auto max-w-7xl px-6 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
              <div className="flex shrink-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleHomeClick}
                  aria-label={t('common.backToHome')}
                  title={t('common.backToHome')}
                  className="rounded-xl border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                >
                  <Home className="h-5 w-5" />
                </button>
                <div className="leading-tight">
                  <div className="text-xs font-extrabold text-slate-600">
                    {t('wizard.title', {
                      date: formatLocalizedDate(targetDate, i18n.language),
                    })}
                  </div>
                  <div className="text-[11px] font-extrabold text-blue-700">
                    {t('wizard.stepCounter', {
                      current: safeStepIndex + 1,
                      total: steps.length,
                    })}
                  </div>
                </div>
              </div>

              <div className="hidden h-7 w-px bg-slate-200 sm:block" aria-hidden="true" />

              <div ref={stepMenuRef} className="relative inline-block">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={stepMenuOpen}
                  aria-label={t('wizard.stepMenuLabel')}
                  onClick={() => setStepMenuOpen((v) => !v)}
                  className="group -mx-2 inline-flex flex-wrap items-center gap-2.5 rounded-2xl px-2 py-1 text-left transition hover:bg-slate-100/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  {currentStep.kind === 'slot' && currentStep.slot.startTime && (
                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1 text-sm font-black tracking-tight text-white shadow-2xs tabular-nums sm:text-base">
                      <Clock className="h-4 w-4 text-slate-300" aria-hidden="true" />
                      <span>
                        {currentStep.slot.startTime}
                        {currentStep.slot.endTime ? ` – ${currentStep.slot.endTime}` : ''}
                      </span>
                    </span>
                  )}
                  <h1 className="text-xl font-black tracking-tight text-slate-900 sm:text-2xl">
                    {stepTitle(currentStep)}
                  </h1>
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 transition group-hover:border-blue-300 group-hover:bg-blue-50 group-hover:text-blue-700">
                    <ChevronDown
                      className={`h-4 w-4 transition-transform duration-150 ${
                        stepMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </span>
                </button>

                {stepMenuOpen && (
                  <div
                    role="menu"
                    aria-label={t('wizard.stepMenuLabel')}
                    className="absolute top-full left-0 z-40 mt-2 w-80 max-w-[calc(100vw-3rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white py-1.5 shadow-xl ring-1 ring-slate-900/5"
                  >
                    <div className="border-b border-slate-100 px-3.5 py-2 text-[11px] font-extrabold tracking-wider text-slate-400 uppercase">
                      {t('wizard.stepMenuHeading')}
                    </div>
                    <div className="max-h-[min(65vh,420px)] overflow-y-auto py-1">
                      {steps.map((stepItem, idx) => {
                        const isActive = idx === safeStepIndex;
                        const configured =
                          (stepItem.kind === 'slot' &&
                            isSlotConfigured(
                              stepItem.slot,
                              slotEntries[stepItem.slot.id] ?? []
                            )) ||
                          (stepItem.kind === 'special_appointments' &&
                            specialAppointments.length > 0);

                        return (
                          <button
                            key={stepItem.id}
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              if (stepItem.kind === 'review') {
                                setReturnToReview(false);
                              }
                              setStepIndex(idx);
                              setStepMenuOpen(false);
                            }}
                            className={`flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-sm transition ${
                              isActive
                                ? 'bg-blue-50 text-blue-900'
                                : 'text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span
                                className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${
                                  isActive
                                    ? 'bg-blue-600 text-white'
                                    : configured
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {configured && !isActive ? (
                                  <Check className="h-3.5 w-3.5" />
                                ) : (
                                  idx + 1
                                )}
                              </span>
                              <div className="min-w-0">
                                <div className="truncate font-bold">
                                  {stepTitle(stepItem)}
                                </div>
                                {stepItem.kind === 'slot' && stepItem.slot.startTime && (
                                  <div className="text-xs font-semibold text-slate-500 tabular-nums">
                                    {stepItem.slot.startTime}
                                    {stepItem.slot.endTime ? ` – ${stepItem.slot.endTime}` : ''}
                                  </div>
                                )}
                              </div>
                            </div>
                            {isActive && (
                              <span className="shrink-0 rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-extrabold text-blue-800">
                                {t('wizard.currentStepBadge')}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {currentStep.kind !== 'review' &&
              boot.todayPlan?.status === 'published' &&
              !returnToReview && (
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handlePublish()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-sm font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  <span>{saving ? t('wizard.saving') : t('wizard.publishQuick')}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div
        ref={scrollContainerRef}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-y-contain"
      >
        <main
          className={`mx-auto w-full max-w-7xl flex-[1_0_auto] px-6 ${
            isPeopleSlotStep ? 'pt-0 pb-1' : 'py-4'
          }`}
        >
        <div className={isPeopleSlotStep ? 'pt-2 pb-1' : 'mb-4'}>
          <WizardStepInfoBar
            key={currentStep.id}
            stepTitle={stepTitle(currentStep)}
            flavorText={currentStepGuidance.flavorText}
            customNote={currentStepGuidance.customNote}
            howItWorks={currentStepGuidance.howItWorks}
            howItConnects={currentStepGuidance.howItConnects}
          />
        </div>
        {(currentStep.kind === 'attendance_staff' ||
          currentStep.kind === 'attendance_clients') && (() => {
          const getReasonPill = (person: Person): string | null => {
            if (person.validForDate) {
              if (person.validUntilDate) {
                return t('wizard.reasonGuestUntil', {
                  date: formatLocalizedShortDate(person.validUntilDate, i18n.language),
                });
              }
              return t('wizard.reasonOneDay');
            }
            if (person.presenceMode === 'adjacent') return t('wizard.reasonAdjacent');
            if (person.presenceMode === 'irregular') return t('wizard.reasonSpringer');
            const abs = targetDate ? getActiveAbsenceForDate(person, targetDate) : null;
            if (abs) {
              return t('wizard.reasonAbsentUntil', {
                date: formatLocalizedShortDate(abs.endDate, i18n.language),
              });
            }
            if (
              targetDate &&
              person.regularWeekdays &&
              person.regularWeekdays.length > 0 &&
              !person.regularWeekdays.includes(getIsoWeekday(targetDate))
            ) {
              return t('wizard.reasonOffDay');
            }
            return null;
          };

          if (currentStep.kind === 'attendance_staff') {
            const adjacentStaff = allStaff.filter((p) => p.presenceMode === 'adjacent');
            const unaddedAdjacentStaffCount = adjacentStaff.filter(
              (p) => !presentStaffIds.includes(p.id)
            ).length;
            const visibleStaff = allStaff.filter(
              (p) => p.presenceMode !== 'adjacent' || presentStaffIds.includes(p.id)
            );
            const defaultPresentStaff = visibleStaff.filter(
              (p) =>
                p.presenceMode === 'adjacent' ||
                isPersonDefaultPresentOnDate(p, targetDate)
            );
            const systemAbsentStaff = visibleStaff.filter(
              (p) =>
                p.presenceMode !== 'adjacent' &&
                !isPersonDefaultPresentOnDate(p, targetDate)
            );

            const renderStaffButton = (person: Person) => {
              const isPresent = presentStaffIds.includes(person.id);
              const reasonPill = getReasonPill(person);
              return (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => toggleAttendance(person)}
                  className={`flex flex-col items-center gap-1 rounded-2xl p-1 transition ${
                    isPresent
                      ? 'bg-emerald-100/70 ring-2 ring-emerald-500'
                      : 'opacity-45 grayscale hover:opacity-75'
                  }`}
                >
                  <PersonAvatar person={person} size="lg" />
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-extrabold ${
                      isPresent
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-300 text-slate-700'
                    }`}
                  >
                    {isPresent && <Check className="h-3.5 w-3.5" />}
                    {isPresent ? t('wizard.present') : t('wizard.absent')}
                  </span>
                  {reasonPill && (
                    <span className="rounded-full bg-slate-200/90 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                      {reasonPill}
                    </span>
                  )}
                </button>
              );
            };

            return (
              <section className="rounded-3xl border-4 border-emerald-500 bg-white p-4 shadow-xs">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white">
                      <UserCheck className="h-5 w-5" />
                    </div>
                    <h2 className="text-xl font-black text-slate-900">
                      {t('wizard.attendanceStaffTitle')}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleNavigateAway('/admin/staff')}
                    className="text-sm font-bold text-emerald-700 hover:underline"
                  >
                    {t('wizard.manageStaffLink')} →
                  </button>
                </div>

                <AttendancePoolLayout
                  itemCount={Math.max(
                    defaultPresentStaff.length,
                    systemAbsentStaff.length
                  )}
                  hasMultipleRows={
                    defaultPresentStaff.length > 0 && systemAbsentStaff.length > 0
                  }
                  poolContent={
                    visibleStaff.length === 0 ? (
                      <div className="rounded-2xl border-2 border-dashed border-emerald-200 p-8 text-center text-slate-500">
                        {t('people.noStaffYet')}
                      </div>
                    ) : (
                      <div>
                        {defaultPresentStaff.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {defaultPresentStaff.map(renderStaffButton)}
                          </div>
                        )}
                        {systemAbsentStaff.length > 0 && (
                          <div
                            className={
                              defaultPresentStaff.length > 0
                                ? 'mt-4 border-t border-slate-200 pt-3'
                                : ''
                            }
                          >
                            <div className="mb-2 text-xs font-extrabold tracking-wider text-slate-500 uppercase">
                              {t('wizard.attendanceSystemAbsentHeader')}
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {systemAbsentStaff.map(renderStaffButton)}
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  }
                  actionCards={
                    <>
                      <button
                        type="button"
                        onClick={() => setAddPeopleModalRole('staff')}
                        className="flex flex-col items-center gap-1 rounded-2xl p-1 transition hover:scale-[1.02]"
                      >
                        <div className="flex w-36 flex-col items-center gap-1.5 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/80 p-1.5 text-center transition hover:border-slate-400 hover:bg-slate-100/80">
                          <AttendanceUtilityIcon variant="adjacent" />
                          <span className="line-clamp-2 text-center text-sm font-extrabold leading-tight text-slate-800">
                            {t('wizard.adjacentCardStaffLabel')}
                          </span>
                        </div>
                        {unaddedAdjacentStaffCount > 0 && (
                          <span className="rounded-full bg-slate-200/90 px-2.5 py-0.5 text-[11px] font-extrabold text-slate-700">
                            {t('wizard.adjacentAvailableCount', {
                              count: unaddedAdjacentStaffCount,
                            })}
                          </span>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => setOneDayModalState({ role: 'staff' })}
                        className="flex flex-col items-center gap-1 rounded-2xl p-1 transition hover:scale-[1.02]"
                      >
                        <div className="flex w-36 flex-col items-center gap-1.5 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/80 p-1.5 text-center transition hover:border-slate-400 hover:bg-slate-100/80">
                          <AttendanceUtilityIcon variant="one_day" />
                          <span className="line-clamp-2 text-center text-sm font-extrabold leading-tight text-slate-800">
                            {t('wizard.oneDayCardStaffLabel')}
                          </span>
                        </div>
                        <span className="rounded-full bg-slate-200/90 px-2.5 py-0.5 text-[11px] font-extrabold text-slate-700">
                          {t('wizard.reasonOneDay')}
                        </span>
                      </button>
                    </>
                  }
                />
              </section>
            );
          }

          const adjacentClients = allClients.filter((p) => p.presenceMode === 'adjacent');
          const unaddedAdjacentClientsCount = adjacentClients.filter(
            (p) => !presentClientIds.includes(p.id)
          ).length;
          const visibleClients = allClients.filter(
            (p) => p.presenceMode !== 'adjacent' || presentClientIds.includes(p.id)
          );
          const defaultPresentClients = visibleClients.filter(
            (p) =>
              p.presenceMode === 'adjacent' ||
              isPersonDefaultPresentOnDate(p, targetDate)
          );
          const systemAbsentClients = visibleClients.filter(
            (p) =>
              p.presenceMode !== 'adjacent' &&
              !isPersonDefaultPresentOnDate(p, targetDate)
          );

          const renderClientButton = (person: Person) => {
            const isPresent = presentClientIds.includes(person.id);
            const reasonPill = getReasonPill(person);
            return (
              <button
                key={person.id}
                type="button"
                onClick={() => toggleAttendance(person)}
                className={`flex flex-col items-center gap-1 rounded-2xl p-1 transition ${
                  isPresent
                    ? 'bg-sky-100/70 ring-2 ring-blue-500'
                    : 'opacity-45 grayscale hover:opacity-75'
                }`}
              >
                <PersonAvatar person={person} size="lg" />
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-extrabold ${
                    isPresent
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-300 text-slate-700'
                  }`}
                >
                  {isPresent && <Check className="h-3.5 w-3.5" />}
                  {isPresent ? t('wizard.present') : t('wizard.absent')}
                </span>
                {reasonPill && (
                  <span className="rounded-full bg-slate-200/90 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                    {reasonPill}
                  </span>
                )}
              </button>
            );
          };

          return (
            <section className="rounded-3xl border-4 border-blue-500 bg-white p-4 shadow-xs">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-600 text-white">
                    <Users className="h-5 w-5" />
                  </div>
                  <h2 className="text-xl font-black text-slate-900">
                    {t('wizard.attendanceClientsTitle')}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => handleNavigateAway('/admin/clients')}
                  className="text-sm font-bold text-blue-700 hover:underline"
                >
                  {t('wizard.manageClientsLink')} →
                </button>
              </div>

              <AttendancePoolLayout
                itemCount={Math.max(
                  defaultPresentClients.length,
                  systemAbsentClients.length
                )}
                hasMultipleRows={
                  defaultPresentClients.length > 0 && systemAbsentClients.length > 0
                }
                poolContent={
                  visibleClients.length === 0 ? (
                    <div className="rounded-2xl border-2 border-dashed border-blue-200 p-8 text-center text-slate-500">
                      {t('people.noClientsYet')}
                    </div>
                  ) : (
                    <div>
                      {defaultPresentClients.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {defaultPresentClients.map(renderClientButton)}
                        </div>
                      )}
                      {systemAbsentClients.length > 0 && (
                        <div
                          className={
                            defaultPresentClients.length > 0
                              ? 'mt-4 border-t border-slate-200 pt-3'
                              : ''
                          }
                        >
                          <div className="mb-2 text-xs font-extrabold tracking-wider text-slate-500 uppercase">
                            {t('wizard.attendanceSystemAbsentHeader')}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {systemAbsentClients.map(renderClientButton)}
                          </div>
                        </div>
                      )}
                    </div>
                  )
                }
                actionCards={
                  <>
                    <button
                      type="button"
                      onClick={() => setAddPeopleModalRole('client')}
                      className="flex flex-col items-center gap-1 rounded-2xl p-1 transition hover:scale-[1.02]"
                    >
                      <div className="flex w-36 flex-col items-center gap-1.5 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/80 p-1.5 text-center transition hover:border-slate-400 hover:bg-slate-100/80">
                        <AttendanceUtilityIcon variant="adjacent" />
                        <span className="line-clamp-2 text-center text-sm font-extrabold leading-tight text-slate-800">
                          {t('wizard.adjacentCardClientLabel')}
                        </span>
                      </div>
                      {unaddedAdjacentClientsCount > 0 && (
                        <span className="rounded-full bg-slate-200/90 px-2.5 py-0.5 text-[11px] font-extrabold text-slate-700">
                          {t('wizard.adjacentAvailableCount', {
                            count: unaddedAdjacentClientsCount,
                          })}
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setOneDayModalState({ role: 'client' })}
                      className="flex flex-col items-center gap-1 rounded-2xl p-1 transition hover:scale-[1.02]"
                    >
                      <div className="flex w-36 flex-col items-center gap-1.5 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/80 p-1.5 text-center transition hover:border-slate-400 hover:bg-slate-100/80">
                        <AttendanceUtilityIcon variant="one_day" />
                        <span className="line-clamp-2 text-center text-sm font-extrabold leading-tight text-slate-800">
                          {t('wizard.oneDayCardClientLabel')}
                        </span>
                      </div>
                      <span className="rounded-full bg-slate-200/90 px-2.5 py-0.5 text-[11px] font-extrabold text-slate-700">
                        {t('wizard.reasonOneDay')}
                      </span>
                    </button>
                  </>
                }
              />
            </section>
          );
        })()}

        {currentStep.kind === 'template' && (
          <div className="mx-auto max-w-3xl space-y-5">
            <h2 className="text-lg font-bold text-slate-700">
              {t('wizard.stepTemplateTitle')}
            </h2>
            <div className="flex flex-col gap-3.5">
              {boot.templates.map((tpl) => {
                const selected = tpl.id === activeTemplate.id;
                const isExpanded = expandedTemplateIds.has(tpl.id);
                const tplChronologySlots = [...tpl.slots]
                  .filter((s) => s.section === 'chronology')
                  .sort((a, b) => a.sortOrder - b.sortOrder);
                const tplPlanInfoSlots = [...tpl.slots]
                  .filter((s) => s.section === 'plan_info')
                  .sort((a, b) => a.sortOrder - b.sortOrder);
                const totalSlotCount = tpl.slots.length;

                const resolveSlotPreviewSymbol = (slotItem: TemplateSlot): SymbolItem | undefined => {
                  if (slotItem.fixedSymbolId) {
                    return symbolsById.get(slotItem.fixedSymbolId);
                  }
                  if (slotItem.slotType === 'duty' && slotItem.dutyId) {
                    const linkedDuty = dutiesById.get(slotItem.dutyId);
                    if (linkedDuty?.symbolId) {
                      return symbolsById.get(linkedDuty.symbolId);
                    }
                  }
                  return undefined;
                };

                const renderSlotPreviewIcon = (slotItem: TemplateSlot) => {
                  const sym = resolveSlotPreviewSymbol(slotItem);
                  if (sym) {
                    return (
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-white p-1">
                        <img
                          src={sym.imageUrl}
                          alt={sym.label}
                          draggable={false}
                          className="h-full w-full object-contain"
                        />
                      </div>
                    );
                  }
                  const iconStyle =
                    slotItem.slotType === 'meal'
                      ? 'bg-amber-100/80 text-amber-700'
                      : slotItem.slotType === 'activity'
                        ? 'bg-blue-100/80 text-blue-700'
                        : slotItem.slotType === 'duty'
                          ? 'bg-teal-100/80 text-teal-700'
                          : 'bg-violet-100/80 text-violet-700';
                  return (
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${iconStyle}`}
                    >
                      {slotItem.slotType === 'meal' ? (
                        <Utensils className="h-4 w-4" aria-hidden="true" />
                      ) : slotItem.slotType === 'activity' ? (
                        <Users className="h-4 w-4" aria-hidden="true" />
                      ) : slotItem.slotType === 'duty' ? (
                        <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Sparkles className="h-4 w-4" aria-hidden="true" />
                      )}
                    </div>
                  );
                };

                return (
                  <div
                    key={tpl.id}
                    className={`overflow-hidden rounded-3xl border-3 transition ${
                      selected
                        ? 'border-blue-600 bg-blue-50/50 shadow-sm'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-3 px-5 py-4 sm:px-6 sm:py-5">
                      <button
                        type="button"
                        onClick={() => handleSelectTemplateItem(tpl)}
                        aria-pressed={selected}
                        className="flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                            <span className="text-xl font-black tracking-tight text-slate-900">
                              {tpl.name}
                            </span>
                            {!isExpanded && totalSlotCount > 0 && (
                              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600">
                                {t('wizard.templateSummaryItems', { count: totalSlotCount })}
                              </span>
                            )}
                          </div>
                          {tpl.description && (
                            <p className="mt-0.5 text-sm text-slate-600">{tpl.description}</p>
                          )}
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
                        <button
                          type="button"
                          onClick={() => toggleTemplateExpanded(tpl.id)}
                          aria-expanded={isExpanded}
                          aria-label={
                            isExpanded
                              ? t('wizard.templateHideDetails')
                              : t('wizard.templateShowDetails')
                          }
                          className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl border px-3 py-2 text-xs font-extrabold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                            selected
                              ? 'border-blue-200 bg-white/90 text-blue-800 hover:bg-blue-100/70'
                              : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          <span className="hidden sm:inline">
                            {isExpanded
                              ? t('wizard.templateHideDetails')
                              : t('wizard.templateShowDetails')}
                          </span>
                          <ChevronDown
                            className={`h-4 w-4 transition-transform duration-200 ${
                              isExpanded ? 'rotate-180' : ''
                            }`}
                          />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleSelectTemplateItem(tpl)}
                          aria-label={tpl.name}
                          aria-pressed={selected}
                          className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                            selected
                              ? 'border-blue-600 bg-blue-600 text-white shadow-xs'
                              : 'border-slate-300 bg-white text-transparent hover:border-blue-400'
                          }`}
                        >
                          <Check className="h-5 w-5 stroke-[3]" />
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div
                        className={`space-y-4 border-t px-5 pt-4 pb-5 sm:px-6 ${
                          selected
                            ? 'border-blue-200/80 bg-white/80'
                            : 'border-slate-200/80 bg-slate-50/70'
                        }`}
                      >
                        {totalSlotCount === 0 && !tpl.enableSpecialAppointments ? (
                          <p className="text-sm font-medium text-slate-500">
                            {t('wizard.templateNoSlots')}
                          </p>
                        ) : (
                          <>
                            <div className="text-xs font-extrabold tracking-wider text-slate-500 uppercase">
                              {t('wizard.templateIncludesHeading')}
                            </div>

                            {tplChronologySlots.length > 0 && (
                              <div className="space-y-2">
                                <div className="text-xs font-extrabold text-slate-600">
                                  {t('templates.boardChronologyTitle')}
                                </div>
                                <ul className="space-y-2">
                                  {tplChronologySlots.map((slotItem) => (
                                    <li
                                      key={slotItem.id}
                                      className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-2xl border border-slate-200/80 bg-white px-3.5 py-2.5 shadow-2xs"
                                    >
                                      <span className="inline-flex w-28 shrink-0 items-center gap-1.5 text-xs font-extrabold text-slate-700 tabular-nums">
                                        <Clock
                                          className="h-3.5 w-3.5 shrink-0 text-slate-400"
                                          aria-hidden="true"
                                        />
                                        <span>
                                          {slotItem.startTime
                                            ? `${slotItem.startTime}${
                                                slotItem.endTime ? ` – ${slotItem.endTime}` : ''
                                              }`
                                            : t('wizard.templateUntimed')}
                                        </span>
                                      </span>

                                      {renderSlotPreviewIcon(slotItem)}

                                      <span className="min-w-0 flex-1 text-sm font-bold text-slate-900">
                                        {slotItem.title}
                                      </span>

                                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                                        {slotItem.slotType === 'activity' &&
                                          slotItem.allowAlternative && (
                                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 ring-1 ring-amber-200/80">
                                              <CloudRain
                                                className="h-3 w-3 shrink-0"
                                                aria-hidden="true"
                                              />
                                              <span>{t('templates.slotTypes.activityAlt')}</span>
                                            </span>
                                          )}
                                        {slotItem.fillMode === 'fixed' ? (
                                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-600">
                                            {t('wizard.fixedSlotBadge')}
                                          </span>
                                        ) : (
                                          !(
                                            slotItem.slotType === 'activity' &&
                                            slotItem.allowAlternative
                                          ) && (
                                            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
                                              {t(`templates.slotTypes.${slotItem.slotType}`)}
                                            </span>
                                          )
                                        )}
                                      </div>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}

                            {tplPlanInfoSlots.length > 0 && (
                              <div className="space-y-2">
                                <div className="text-xs font-extrabold text-slate-600">
                                  {t('templates.boardPlanInfoTitle')}
                                </div>
                                <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                  {tplPlanInfoSlots.map((slotItem) => (
                                    <li
                                      key={slotItem.id}
                                      className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white px-3.5 py-2.5 shadow-2xs"
                                    >
                                      {renderSlotPreviewIcon(slotItem)}
                                      <span className="min-w-0 flex-1 truncate text-sm font-bold text-slate-900">
                                        {slotItem.title}
                                      </span>
                                      {slotItem.fillMode === 'fixed' ? (
                                        <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-600">
                                          {t('wizard.fixedSlotBadge')}
                                        </span>
                                      ) : (
                                        <span className="shrink-0 rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold text-teal-800">
                                          {t(`templates.slotTypes.${slotItem.slotType}`)}
                                        </span>
                                      )}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}

                            {tpl.enableSpecialAppointments && (
                              <div className="flex items-center gap-2 rounded-2xl border border-violet-200/80 bg-violet-50/60 px-3.5 py-2 text-xs font-bold text-violet-900">
                                <CalendarClock
                                  className="h-4 w-4 shrink-0 text-violet-600"
                                  aria-hidden="true"
                                />
                                <span>{t('wizard.templateSpecialAppointmentsEnabled')}</span>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {currentStep.kind === 'special_appointments' && (
          <SpecialAppointmentsStep
            appointments={specialAppointments}
            draftSymbolId={appointmentDraftSymbolId}
            draftNoteText={appointmentDraftNoteText}
            onSetDraftSymbolId={setAppointmentDraftSymbolId}
            onSetDraftNoteText={setAppointmentDraftNoteText}
            onOpenSymbolPicker={() => setPickerTarget({ mode: 'appointment_draft' })}
            onEditDraftNote={() => {
              if (appointmentDraftNoteText) {
                setEditingNoteTarget({
                  mode: 'appointment_draft',
                  initialText: appointmentDraftNoteText,
                });
              }
            }}
            isSymbolPickerOpen={pickerTarget?.mode === 'appointment_draft'}
            presentClients={presentClients}
            allClientsById={allClientsById}
            chronologySlots={chronologySlots}
            symbolsById={symbolsById}
            targetDate={targetDate}
            onCreateRecurring={handleCreateRecurringFromModal}
            onDeleteRecurring={handleDeleteRecurringAppointment}
            onChangeAppointments={handleChangeSpecialAppointments}
          />
        )}

        {currentStep.kind === 'slot' && (() => {
          const slot = currentStep.slot;
          const cards = activeSlotCards;
          const acceptsPeople = slotAcceptsPeople(slot.slotType);
          const isDutySlot = slot.slotType === 'duty';
          const duty = activeDuty;
          const excludedSet = dutyExcludedSet;
          const lastAssignedMap = dutyLastAssignedMap;

          const singleCard = cards[0] ?? {
            id: `${slot.slotType}-${slot.id}`,
            symbols: slot.fixedSymbolId
              ? [{ symbolId: slot.fixedSymbolId, role: 'primary' as const }]
              : [],
            staffIds: [],
            clientIds: [],
          };

          const isActivitySlot = isActivityPlanningSlot(slot.slotType);
          const assignedStaffSet = new Set<string>();
          if (isActivitySlot) {
            for (const c of cards) {
              for (const sid of c.staffIds) {
                assignedStaffSet.add(sid);
              }
            }
          }
          const unassignedStaffCount = isActivitySlot
            ? presentStaff.filter((p) => !assignedStaffSet.has(p.id)).length
            : 0;

          const slotBody = (
            <div className="space-y-6">
              {slot.slotType === 'meal' ? (
                <MealSlotEditor
                  slot={slot}
                  card={singleCard}
                  symbolsById={symbolsById}
                  onAddFood={() =>
                    setPickerTarget({
                      mode: 'meal_add_food',
                      slotId: slot.id,
                      cardId: singleCard.id,
                    })
                  }
                  onReplaceFood={(foodIndex) => {
                    const foodRefs = singleCard.symbols.filter((s) => s.role === 'food');
                    const targetRef = foodRefs[foodIndex];
                    if (isNoteSymbolRef(targetRef) && targetRef?.noteText) {
                      setEditingNoteTarget({
                        mode: 'meal_replace_food',
                        slotId: slot.id,
                        cardId: singleCard.id,
                        foodIndex,
                        initialText: targetRef.noteText,
                      });
                      return;
                    }
                    setPickerTarget({
                      mode: 'meal_replace_food',
                      slotId: slot.id,
                      cardId: singleCard.id,
                      foodIndex,
                    });
                  }}
                  onUpdateCard={(next) =>
                    setSlotEntries((prev) => ({
                      ...prev,
                      [slot.id]: [next],
                    }))
                  }
                />
              ) : slot.slotType === 'info' ? (
                <InfoSlotEditor
                  slot={slot}
                  card={singleCard}
                  symbolsById={symbolsById}
                  onPickSymbol={() => handlePickPrimarySymbol(slot.id, singleCard.id)}
                  onUpdateCard={(next) =>
                    setSlotEntries((prev) => ({
                      ...prev,
                      [slot.id]: [next],
                    }))
                  }
                />
              ) : isDutySlot ? (
                <DutySlotEditor
                  slot={slot}
                  duty={duty}
                  card={singleCard}
                  symbolsById={symbolsById}
                  presentClients={dutySortedClients}
                  lastAssignedByClientId={lastAssignedMap}
                  longestSinceClientIds={longestSinceClientIds}
                  autoFillBadge={Boolean(dutyMetaBySlotId[slot.id]?.autoFilled)}
                  shortfall={Boolean(dutyMetaBySlotId[slot.id]?.shortfall)}
                  busyMode={dutyBusyBySlotId[slot.id] ?? null}
                  onSuggest={(mode) => void handleDutySuggest(slot, mode)}
                  onUpdateCard={(next) => {
                    setDutyMetaBySlotId((prev) =>
                      prev[slot.id]?.autoFilled
                        ? { ...prev, [slot.id]: { ...prev[slot.id], autoFilled: false } }
                        : prev
                    );
                    setSlotEntries((prev) => ({
                      ...prev,
                      [slot.id]: [next],
                    }));
                  }}
                />
              ) : (
                <HorizontalGroupsTrack
                  count={cards.length}
                  scrollToEndSignal={scrollToEndSignal}
                  trailingAction={
                    <AddGroupDropButton
                      slot={slot}
                      onAdd={addCardToSlot}
                    />
                  }
                >
                  {cards.map((card, cardIdx) => {
                    const isExiting = exitingCardIds.has(card.id);
                    const activeCardCount = cards.filter(
                      (c) => !exitingCardIds.has(c.id)
                    ).length;
                    const collapseGapMargin = isExiting
                      ? cardIdx < cards.length - 1
                        ? '-mr-3.5'
                        : cards.length > 1
                          ? '-ml-3.5'
                          : ''
                      : '';
                    return (
                      <div
                        key={card.id}
                        aria-hidden={isExiting || undefined}
                        className={
                          isExiting
                            ? `shrink-0 pointer-events-none w-0 overflow-hidden opacity-0 scale-95 transition-[width,margin,opacity,transform] duration-[240ms] ease-out ${collapseGapMargin}`
                            : 'shrink-0 w-[326px]'
                        }
                      >
                        <div className="h-full w-[326px]">
                          <AssociationCardEditor
                            slot={slot}
                            card={card}
                            supportsAlternative={
                              slot.slotType === 'activity' && slot.allowAlternative
                            }
                            symbolsById={symbolsById}
                            presentStaff={presentStaff}
                            presentClients={slotPresentClients}
                            staffMap={staffMap}
                            clientMap={clientMap}
                            extraStaff={extraStaffForPopover}
                            extraClients={extraClientsForPopover}
                            partialAppointmentsByClientId={partialAppointmentsByClientId}
                            canRemove={activeCardCount > 1}
                            isExiting={isExiting}
                            onPickSymbol={handlePickPrimarySymbol}
                            onPickAlternative={handlePickAlternativeSymbol}
                            onClearAlternative={handleClearAlternative}
                            onAssignStaff={handleAssignStaff}
                            onQuickEnableAndAssignStaff={handleQuickEnableAndAssignStaff}
                            onQuickEnableAndAssignClient={handleQuickEnableAndAssignClient}
                            onOpenOneDayStaff={handleOpenOneDayStaff}
                            onOpenOneDayClient={handleOpenOneDayClient}
                            onUpdateCard={updateCard}
                            onRemoveCard={requestRemoveCardFromSlot}
                          />
                        </div>
                      </div>
                    );
                  })}
                </HorizontalGroupsTrack>
              )}

              {isActivitySlot && unassignedStaffCount > 0 && (
                <div
                  role="alert"
                  className="flex items-center gap-2 text-sm font-extrabold text-red-600"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    {t(
                      unassignedStaffCount === 1
                        ? 'wizard.unassignedStaffWarningOne'
                        : 'wizard.unassignedStaffWarningMany',
                      { count: unassignedStaffCount }
                    )}
                  </span>
                </div>
              )}
            </div>
          );

          if (!acceptsPeople) {
            return slotBody;
          }

          return (
            <DndContext
              sensors={sensors}
              collisionDetection={trashAwareCollisionDetection}
              measuring={DND_MEASURING_CONFIG}
              autoScroll={DND_AUTO_SCROLL_CONFIG}
              onDragStart={handleDragStart}
              onDragEnd={handleDragEnd}
              onDragCancel={handleDragCancel}
            >
              <div className="flex flex-col">
                {/* Sticky Client Pool shown only when this slot assigns people */}
                <ClientPoolDropZone slotId={slot.id}>
                  {isDutySlot ? (() => {
                    const renderDutyChip = (person: Person) => {
                      const isExcluded = excludedSet.has(person.id);
                      const lastDate = lastAssignedMap[person.id] ?? null;
                      const isDue = longestSinceClientIds.has(person.id);
                      const formattedShortDate = lastDate
                        ? formatLocalizedShortDate(lastDate, i18n.language)
                        : null;
                      return (
                        <DraggablePersonChip
                          key={person.id}
                          person={person}
                          unassignedWarning={false}
                          dimmed={isExcluded}
                          badgeTone={isExcluded ? 'rose' : 'slate'}
                          frameTone={isDue ? 'teal' : 'default'}
                          badgeIcon={
                            !isExcluded && formattedShortDate ? (
                              <Clock
                                className="h-3 w-3 shrink-0 text-slate-500"
                                aria-hidden="true"
                              />
                            ) : undefined
                          }
                          badgeText={
                            isExcluded
                              ? t('duties.excludedBadge')
                              : formattedShortDate ?? t('wizard.dutyNeverDone')
                          }
                          badgeTitle={
                            isExcluded
                              ? t('duties.excludedBadge')
                              : formattedShortDate
                                ? t('wizard.dutyLastDone', { date: formattedShortDate })
                                : t('wizard.dutyNeverDone')
                          }
                        />
                      );
                    };

                    return (
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
                        {dutyLongestSinceClients.length > 0 && (
                          <div className="shrink-0 rounded-2xl border-2 border-teal-500 bg-teal-50/90 p-2 shadow-sm ring-1 ring-teal-500/20">
                            <div className="mb-1.5 flex items-center gap-1 text-[10px] font-black tracking-wide text-teal-800 uppercase">
                              <History className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>{t('wizard.dutyLongestSinceBubble')}</span>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {dutyLongestSinceClients.map(renderDutyChip)}
                            </div>
                          </div>
                        )}
                        {(dutyRemainingClients.length > 0 || presentClients.length === 0) && (
                          <div className="flex-1 rounded-2xl border-2 border-blue-200 bg-sky-50 p-2 shadow-sm">
                            <div className="mb-1.5 flex items-center gap-1 text-[10px] font-black tracking-wide text-blue-800 uppercase">
                              <span>
                                {t('wizard.dutyRemainingPoolHeader', {
                                  duty: duty?.name ?? slot.title,
                                })}
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {dutyRemainingClients.map(renderDutyChip)}
                              {presentClients.length === 0 && (
                                <span className="text-xs text-slate-500">
                                  {t('people.noClientsYet')}
                                </span>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })() : (
                    <div className="rounded-2xl border-2 border-blue-200 bg-sky-50 p-1.5 shadow-sm">
                      <div className="flex flex-wrap gap-1.5">
                        {presentClients.map((person) => {
                          const meta = activityClientApptMetaById.get(person.id);
                          const isDisabled = meta?.disabled ?? false;
                          const isAssigned = currentSlotAssignedClientSet.has(person.id);

                          return (
                            <DraggablePersonChip
                              key={person.id}
                              person={person}
                              disabled={isDisabled}
                              blockingAppointment={meta?.blockingAppointment}
                              onBlockedClick={
                                meta?.blockingAppointment
                                  ? handleBlockedClientClick
                                  : undefined
                              }
                              unassignedWarning={!isAssigned && !isDisabled}
                              assigned={isAssigned && !isDisabled}
                              dimmed={isDisabled}
                              badgeTone="amber"
                              overlayBadge={meta?.overlayBadge}
                              badgeText={meta?.badgeText}
                              badgeTitle={meta?.badgeTitle}
                            />
                          );
                        })}
                        {presentClients.length === 0 && (
                          <span className="text-xs text-slate-500">
                            {t('people.noClientsYet')}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </ClientPoolDropZone>

                {slotBody}
              </div>

              <TrashDropZone />

              <WizardDragOverlay
                isDutySlot={isDutySlot}
                longestSinceClientIds={longestSinceClientIds}
                skipNextDropAnimationRef={skipNextDropAnimationRef}
              />
            </DndContext>
          );
        })()}

        {currentStep.kind === 'review' && (
          <div className="space-y-6">
            {boot.displays.length > 0 && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setPreviewOpen(true)}
                  className="inline-flex items-center gap-2 rounded-2xl border-2 border-slate-300 bg-white px-4 py-2 text-sm font-extrabold text-slate-800 shadow-2xs transition hover:border-slate-400 hover:bg-slate-50"
                >
                  <Eye className="h-4 w-4" />
                  <span>{t('wizard.displayPreviewBtn')}</span>
                </button>
              </div>
            )}

            {/* Attendance Summary (Staff & Clients as two separate step cards) */}
            {(() => {
              const staffStepIdx = steps.findIndex((s) => s.kind === 'attendance_staff');
              const clientsStepIdx = steps.findIndex((s) => s.kind === 'attendance_clients');
              const canEditStaff = staffStepIdx >= 0;
              const canEditClients = clientsStepIdx >= 0;

              return (
                <div className="grid gap-4 md:grid-cols-2">
                  <section
                    onClick={canEditStaff ? () => openStepFromReview(staffStepIdx) : undefined}
                    className={`rounded-3xl border border-slate-200 bg-white p-6 shadow-xs ${
                      canEditStaff
                        ? 'group cursor-pointer transition hover:border-emerald-400 hover:shadow-sm'
                        : ''
                    }`}
                  >
                    <div className="mb-4 flex items-center justify-between gap-2">
                      <h3 className="text-xl font-black text-slate-900">
                        {t('wizard.stepAttendanceStaffShort')} ({presentStaff.length})
                      </h3>
                      {canEditStaff && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openStepFromReview(staffStepIdx);
                          }}
                          className="rounded-xl border border-slate-300 px-3.5 py-1.5 text-xs font-extrabold text-slate-700 transition hover:bg-slate-50 group-hover:border-emerald-400 group-hover:bg-emerald-50 group-hover:text-emerald-700"
                        >
                          {t('wizard.editStep')}
                        </button>
                      )}
                    </div>
                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3">
                      <div className="flex flex-wrap gap-1.5">
                        {presentStaff.map((p) => (
                          <PersonAvatar key={p.id} person={p} size="sm" />
                        ))}
                      </div>
                    </div>
                  </section>

                  <section
                    onClick={
                      canEditClients ? () => openStepFromReview(clientsStepIdx) : undefined
                    }
                    className={`rounded-3xl border border-slate-200 bg-white p-6 shadow-xs ${
                      canEditClients
                        ? 'group cursor-pointer transition hover:border-blue-400 hover:shadow-sm'
                        : ''
                    }`}
                  >
                    <div className="mb-4 flex items-center justify-between gap-2">
                      <h3 className="text-xl font-black text-slate-900">
                        {t('wizard.stepAttendanceClientsShort')} ({presentClients.length})
                      </h3>
                      {canEditClients && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openStepFromReview(clientsStepIdx);
                          }}
                          className="rounded-xl border border-slate-300 px-3.5 py-1.5 text-xs font-extrabold text-slate-700 transition hover:bg-slate-50 group-hover:border-blue-400 group-hover:bg-blue-50 group-hover:text-blue-700"
                        >
                          {t('wizard.editStep')}
                        </button>
                      )}
                    </div>
                    <div className="rounded-2xl border border-blue-200 bg-sky-50/50 p-3">
                      <div className="flex flex-wrap gap-1.5">
                        {presentClients.map((p) => (
                          <PersonAvatar key={p.id} person={p} size="sm" />
                        ))}
                      </div>
                    </div>
                  </section>
                </div>
              );
            })()}

            {/* Special Appointments Summary */}
            {activeTemplate.enableSpecialAppointments && (() => {
              const apptsIdx = steps.findIndex((s) => s.kind === 'special_appointments');
              const canEditAppts = apptsIdx >= 0;
              const sortedAppts = cleanSpecialAppointmentsForPublish(
                specialAppointments,
                presentClientIds
              );

              return (
                <section
                  onClick={canEditAppts ? () => openStepFromReview(apptsIdx) : undefined}
                  className={`rounded-3xl border border-slate-200 bg-white p-6 shadow-xs ${
                    canEditAppts
                      ? 'group cursor-pointer transition hover:border-blue-400 hover:shadow-sm'
                      : ''
                  }`}
                >
                  <div className="mb-4 flex items-center justify-between gap-2">
                    <h3 className="text-xl font-black text-slate-900">
                      {t('wizard.stepSpecialAppointmentsShort')} ({sortedAppts.length})
                    </h3>
                    {canEditAppts && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openStepFromReview(apptsIdx);
                        }}
                        className="rounded-xl border border-slate-300 px-3.5 py-1.5 text-xs font-extrabold text-slate-700 transition hover:bg-slate-50 group-hover:border-blue-400 group-hover:bg-blue-50 group-hover:text-blue-700"
                      >
                        {t('wizard.editStep')}
                      </button>
                    )}
                  </div>

                  {sortedAppts.length === 0 ? (
                    <p className="text-sm font-medium text-slate-400">
                      {t('wizard.appointmentEmptyList')}
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {sortedAppts.map((appt) => {
                        const firstRef = appt.symbols[0];
                        const isNote = isNoteSymbolRef(firstRef);
                        const symId = firstRef?.symbolId;
                        const sym = symId ? symbolsById.get(symId) : undefined;
                        return (
                          <div
                            key={appt.id}
                            className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50/40 p-3"
                          >
                            <span className="rounded-xl bg-slate-900 px-3 py-1 text-xs font-black text-white tabular-nums">
                              {appt.startTime}
                              {appt.endTime ? `–${appt.endTime}` : ''}
                            </span>
                            {sym && (
                              <img
                                src={sym.imageUrl}
                                alt={sym.label}
                                className="h-10 w-10 object-contain"
                              />
                            )}
                            {isNote && firstRef?.noteText ? (
                              <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-1 text-sm font-extrabold text-slate-900">
                                <StickyNote className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
                                <span>{firstRef.noteText}</span>
                              </span>
                            ) : (
                              <span className="text-sm font-extrabold text-slate-900">
                                {appt.label || sym?.label}
                              </span>
                            )}
                            {appt.endsDay && appt.startTime && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-extrabold text-indigo-900">
                                <LogOut className="h-3 w-3" />
                                {t('wizard.appointmentEndsDayBadge', {
                                  time: appt.startTime,
                                })}
                              </span>
                            )}
                            <div className="flex flex-wrap gap-1.5">
                              {appt.clientIds
                                .map((cid) => clientMap.get(cid))
                                .filter((p): p is Person => Boolean(p))
                                .map((p) => (
                                  <PersonAvatar key={p.id} person={p} size="sm" />
                                ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })()}

            {/* All Slots Summary */}
            <div className="space-y-4">
              {activeTemplate.slots.map((slot) => {
                const cards = slotEntries[slot.id] ?? [];
                const targetIdx = steps.findIndex((s) => s.id === `slot:${slot.id}`);
                const configured = isSlotConfigured(slot, cards);
                const canEdit = slot.fillMode !== 'fixed' && targetIdx >= 0;

                return (
                  <section
                    key={slot.id}
                    onClick={canEdit ? () => openStepFromReview(targetIdx) : undefined}
                    className={`rounded-3xl border border-slate-200 bg-white p-6 shadow-xs ${
                      canEdit
                        ? 'group cursor-pointer transition hover:border-blue-400 hover:shadow-sm'
                        : ''
                    }`}
                  >
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-extrabold ${SECTION_BADGE_STYLES[slot.section]}`}
                        >
                          {sectionLabel(slot.section)}
                        </span>
                        {slot.startTime && (
                          <span className="rounded-full bg-slate-900 px-3 py-1 text-xs font-extrabold text-white tabular-nums">
                            {slot.startTime}
                            {slot.endTime ? ` – ${slot.endTime}` : ''}
                          </span>
                        )}
                        <h3 className="text-xl font-black text-slate-900">
                          {slot.title}
                        </h3>
                      </div>

                      {slot.fillMode === 'fixed' ? (
                        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-extrabold text-slate-600">
                          {t('wizard.fixedSlotBadge')}
                        </span>
                      ) : (
                        canEdit && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openStepFromReview(targetIdx);
                            }}
                            className="rounded-xl border border-slate-300 px-3.5 py-1.5 text-xs font-extrabold text-slate-700 transition hover:bg-slate-50 group-hover:border-blue-400 group-hover:bg-blue-50 group-hover:text-blue-700"
                          >
                            {t('wizard.editStep')}
                          </button>
                        )
                      )}
                    </div>

                    {slot.slotType === 'meal' ? (
                      (() => {
                        const mealCard = cards[0];
                        const anchorId =
                          slot.fixedSymbolId ??
                          mealCard?.symbols.find((s) => s.role === 'primary')?.symbolId;
                        const anchorSym = anchorId ? symbolsById.get(anchorId) : undefined;
                        const foodRefs =
                          mealCard?.symbols.filter((s) => s.role === 'food') ?? [];

                        return (
                          <div className="flex flex-wrap items-center gap-3">
                            {anchorSym && (
                              <div className="flex items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-3 py-2">
                                <img
                                  src={anchorSym.imageUrl}
                                  alt={anchorSym.label}
                                  className="h-12 w-12 object-contain"
                                />
                                <span className="text-sm font-black text-slate-900">
                                  {anchorSym.label}
                                </span>
                              </div>
                            )}
                            {foodRefs.length > 0 && (
                              <>
                                <ArrowRight className="h-5 w-5 text-amber-500" />
                                {foodRefs.map((ref, idx) => {
                                  if (isNoteSymbolRef(ref) && ref.noteText) {
                                    return (
                                      <div
                                        key={`note-${idx}`}
                                        className="flex items-center gap-1.5 rounded-2xl border border-amber-300 bg-amber-50/70 px-3 py-2"
                                      >
                                        <StickyNote className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                                        <span className="text-xs font-extrabold text-slate-900">
                                          {ref.noteText}
                                        </span>
                                      </div>
                                    );
                                  }
                                  const sym = ref.symbolId
                                    ? symbolsById.get(ref.symbolId)
                                    : undefined;
                                  if (!sym) return null;
                                  return (
                                    <div
                                      key={`${ref.symbolId}-${idx}`}
                                      className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2"
                                    >
                                      <img
                                        src={sym.imageUrl}
                                        alt={ref.customLabel ?? sym.label}
                                        className="h-10 w-10 object-contain"
                                      />
                                      <span className="text-xs font-extrabold text-slate-800">
                                        {ref.customLabel || sym.label}
                                      </span>
                                    </div>
                                  );
                                })}
                              </>
                            )}
                          </div>
                        );
                      })()
                    ) : !configured ? (
                      <p className="text-sm font-medium text-slate-400">
                        {t('wizard.emptySlotSummary')}
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {cards
                          .filter((c) => isCardConfiguredForSlot(slot, c))
                          .map((card) => {
                            const primaryRef = card.symbols.find(
                              (s) => s.role === 'primary'
                            );
                            const primaryId = primaryRef?.symbolId;
                            const primarySym = primaryId
                              ? symbolsById.get(primaryId)
                              : undefined;
                            const primaryNote = isNoteSymbolRef(primaryRef)
                              ? primaryRef?.noteText
                              : undefined;
                            const altRef = card.symbols.find(
                              (s) => s.role === 'alternative'
                            );
                            const altId = altRef?.symbolId;
                            const altSym = altId ? symbolsById.get(altId) : undefined;
                            const altNote = isNoteSymbolRef(altRef)
                              ? altRef?.noteText
                              : undefined;
                            const staff = card.staffIds
                              .map((id) => staffMap.get(id))
                              .filter((p): p is Person => Boolean(p));
                            const clients = card.clientIds
                              .filter(
                                (id) =>
                                  !(
                                    slot.startTime &&
                                    slot.section !== 'plan_info' &&
                                    hasClientEndedDayBeforeSlot(
                                      slot,
                                      id,
                                      specialAppointments
                                    )
                                  )
                              )
                              .map((id) => clientMap.get(id))
                              .filter((p): p is Person => Boolean(p));

                            const isActivitySlot = isActivityPlanningSlot(slot.slotType);

                            if (isActivitySlot) {
                              return (
                                <div
                                  key={card.id}
                                  className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 sm:flex-row sm:items-start"
                                >
                                  {(primarySym || primaryNote || altSym || altNote || card.label) && (
                                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                                      {primarySym ? (
                                        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
                                          <img
                                            src={primarySym.imageUrl}
                                            alt={primarySym.label}
                                            className="h-12 w-12 object-contain"
                                          />
                                          <span className="text-sm font-black text-slate-900">
                                            {primarySym.label}
                                          </span>
                                        </div>
                                      ) : primaryNote ? (
                                        <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50/70 px-3.5 py-2.5">
                                          <StickyNote className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                                          <span className="text-sm font-black text-slate-900">
                                            {primaryNote}
                                          </span>
                                        </div>
                                      ) : null}
                                      {altSym ? (
                                        <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2">
                                          <img
                                            src={altSym.imageUrl}
                                            alt={altSym.label}
                                            className="h-12 w-12 object-contain"
                                          />
                                          <span className="text-sm font-black text-amber-950">
                                            {altSym.label}
                                          </span>
                                        </div>
                                      ) : altNote ? (
                                        <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5">
                                          <StickyNote className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                                          <span className="text-sm font-black text-amber-950">
                                            {altNote}
                                          </span>
                                        </div>
                                      ) : null}
                                      {card.label && (
                                        <span className="text-sm font-bold text-slate-800">
                                          {card.label}
                                        </span>
                                      )}
                                    </div>
                                  )}

                                  {(staff.length > 0 || clients.length > 0) && (
                                    <div className="flex min-w-0 flex-1 flex-col gap-2">
                                      {staff.length > 0 && (
                                        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/60 p-2">
                                          {staff.map((p) => (
                                            <PersonAvatar key={p.id} person={p} size="sm" />
                                          ))}
                                        </div>
                                      )}
                                      {clients.length > 0 && (
                                        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-blue-200 bg-sky-50/60 p-2">
                                          {clients.map((p) => (
                                            <PersonAvatar key={p.id} person={p} size="sm" />
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            }

                            return (
                              <div
                                key={card.id}
                                className="flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-3.5"
                              >
                                {primarySym ? (
                                  <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
                                    <img
                                      src={primarySym.imageUrl}
                                      alt={primarySym.label}
                                      className="h-12 w-12 object-contain"
                                    />
                                    <span className="text-sm font-black text-slate-900">
                                      {primarySym.label}
                                    </span>
                                  </div>
                                ) : primaryNote ? (
                                  <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50/70 px-3.5 py-2.5">
                                    <StickyNote className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                                    <span className="text-sm font-black text-slate-900">
                                      {primaryNote}
                                    </span>
                                  </div>
                                ) : null}
                                {altSym ? (
                                  <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2">
                                    <img
                                      src={altSym.imageUrl}
                                      alt={altSym.label}
                                      className="h-12 w-12 object-contain"
                                    />
                                    <span className="text-sm font-black text-amber-950">
                                      {altSym.label}
                                    </span>
                                  </div>
                                ) : altNote ? (
                                  <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5">
                                    <StickyNote className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                                    <span className="text-sm font-black text-amber-950">
                                      {altNote}
                                    </span>
                                  </div>
                                ) : null}
                                {card.label && (
                                  <span className="text-sm font-bold text-slate-800">
                                    {card.label}
                                  </span>
                                )}
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {staff.map((p) => (
                                    <PersonAvatar key={p.id} person={p} size="sm" />
                                  ))}
                                  {clients.map((p) => (
                                    <PersonAvatar key={p.id} person={p} size="sm" />
                                  ))}
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          </div>
        )}
      </main>

      {/* Floating Bottom Navigation Buttons */}
      <div className="pointer-events-none sticky bottom-0 z-20 shrink-0 px-6 pt-2 pb-3">
        <div
          className={`mx-auto flex max-w-7xl items-center gap-4 ${
            isEditingFromReview ? 'justify-end' : 'justify-between'
          }`}
        >
          {isEditingFromReview ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveAndReturnToReview()}
              className="pointer-events-auto inline-flex items-center gap-2 rounded-2xl bg-emerald-600 px-6 py-2.5 font-bold text-white shadow-lg transition hover:bg-emerald-700 disabled:opacity-50"
            >
              <Check className="h-4 w-4" />
              <span>
                {saving ? t('wizard.saving') : t('wizard.saveAndReturnToOverview')}
              </span>
            </button>
          ) : (
            <>
              {safeStepIndex > 0 ? (
                <button
                  type="button"
                  onClick={() => setStepIndex(safeStepIndex - 1)}
                  className="pointer-events-auto inline-flex items-center gap-2 rounded-2xl border border-slate-300 bg-white/95 px-5 py-2.5 font-bold text-slate-700 shadow-lg transition hover:bg-slate-50"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>{t('common.back')}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleHomeClick}
                  className="pointer-events-auto inline-flex items-center gap-2 rounded-2xl border border-slate-300 bg-white/95 px-5 py-2.5 font-bold text-slate-700 shadow-lg transition hover:bg-slate-50"
                >
                  <Home className="h-4 w-4" />
                  <span>{t('common.backToHome')}</span>
                </button>
              )}

              {!isLastStep ? (
                <button
                  type="button"
                  onClick={() => setStepIndex(safeStepIndex + 1)}
                  className="pointer-events-auto inline-flex items-center gap-2 rounded-2xl bg-blue-600 px-6 py-2.5 font-bold text-white shadow-lg transition hover:bg-blue-700"
                >
                  <span>{t('common.next')}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handlePublish()}
                  className="pointer-events-auto inline-flex items-center gap-2 rounded-2xl bg-emerald-600 px-6 py-2.5 font-bold text-white shadow-lg transition hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  <span>{saving ? t('wizard.saving') : t('wizard.publishPlan')}</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>
      </div>

      {pickerTarget &&
        (pickerTarget.mode === 'appointment_draft' || activePickerCard) && (
        <SymbolPickerModal
          symbols={boot.symbols}
          libraries={boot.libraries}
          templateId={activeTemplate.id}
          slotId={
            pickerTarget.mode === 'appointment_draft'
              ? SPECIAL_APPOINTMENTS_SLOT_KEY
              : pickerTarget.slotId
          }
          slotType={
            pickerTarget.mode === 'appointment_draft'
              ? undefined
              : activePickerSlot?.slotType
          }
          planDate={targetDate}
          usageStats={boot.symbolUsage}
          initialCategory={
            pickerTarget.mode === 'appointment_draft'
              ? activeTemplate.specialAppointmentsPickerCategory ?? null
              : pickerTarget.mode === 'assoc_alternative'
                ? activePickerSlot?.alternativePickerCategory ?? null
                : pickerTarget.mode === 'meal_add_food' ||
                    pickerTarget.mode === 'meal_replace_food'
                  ? activePickerSlot
                    ? activePickerSlot.pickerCategory
                    : 'food'
                  : activePickerSlot?.pickerCategory ?? null
          }
          selectedSymbolId={
            pickerTarget.mode === 'appointment_draft'
              ? appointmentDraftSymbolId ?? undefined
              : pickerTarget.mode === 'assoc_primary'
                ? activePickerCard?.symbols.find((s) => s.role === 'primary')?.symbolId
                : pickerTarget.mode === 'assoc_alternative'
                  ? activePickerCard?.symbols.find((s) => s.role === 'alternative')?.symbolId
                  : undefined
          }
          onSymbolCreated={(createdSym) => {
            setBoot((prev) =>
              prev ? { ...prev, symbols: [...prev.symbols, createdSym] } : prev
            );
          }}
          onUsageRecorded={(nextStats) => {
            setBoot((prev) =>
              prev ? { ...prev, symbolUsage: nextStats } : prev
            );
          }}
          onSelect={(sym) => {
            if (pickerTarget.mode === 'appointment_draft') {
              setAppointmentDraftSymbolId(sym.id);
              setAppointmentDraftNoteText(null);
              setPickerTarget(null);
              return;
            }
            if (!activePickerCard) {
              setPickerTarget(null);
              return;
            }
            if (pickerTarget.mode === 'assoc_primary') {
              updateCard(
                pickerTarget.slotId,
                setCardSymbolByRole(activePickerCard, 'primary', sym.id)
              );
            } else if (pickerTarget.mode === 'assoc_alternative') {
              updateCard(
                pickerTarget.slotId,
                setCardSymbolByRole(activePickerCard, 'alternative', sym.id)
              );
            } else if (pickerTarget.mode === 'meal_add_food') {
              updateCard(pickerTarget.slotId, {
                ...activePickerCard,
                symbols: [
                  ...activePickerCard.symbols,
                  { symbolId: sym.id, role: 'food' },
                ],
                staffIds: [],
                clientIds: [],
              });
            } else {
              let seen = -1;
              const nextSymbols = activePickerCard.symbols.map((ref) => {
                if (ref.role !== 'food') return ref;
                seen += 1;
                if (seen !== pickerTarget.foodIndex) return ref;
                return { symbolId: sym.id, role: 'food' as const };
              });
              updateCard(pickerTarget.slotId, {
                ...activePickerCard,
                symbols: nextSymbols,
                staffIds: [],
                clientIds: [],
              });
            }
            setPickerTarget(null);
          }}
          onSelectNote={(noteText) => {
            if (pickerTarget.mode === 'appointment_draft') {
              setAppointmentDraftSymbolId(null);
              setAppointmentDraftNoteText(noteText);
              setPickerTarget(null);
              return;
            }
            if (!activePickerCard) {
              setPickerTarget(null);
              return;
            }
            if (pickerTarget.mode === 'assoc_primary') {
              updateCard(
                pickerTarget.slotId,
                setCardNoteByRole(activePickerCard, 'primary', noteText)
              );
            } else if (pickerTarget.mode === 'assoc_alternative') {
              updateCard(
                pickerTarget.slotId,
                setCardNoteByRole(activePickerCard, 'alternative', noteText)
              );
            } else if (pickerTarget.mode === 'meal_add_food') {
              updateCard(pickerTarget.slotId, {
                ...activePickerCard,
                symbols: [
                  ...activePickerCard.symbols,
                  { kind: 'note', noteText, role: 'food' },
                ],
                staffIds: [],
                clientIds: [],
              });
            } else {
              let seen = -1;
              const nextSymbols = activePickerCard.symbols.map((ref) => {
                if (ref.role !== 'food') return ref;
                seen += 1;
                if (seen !== pickerTarget.foodIndex) return ref;
                return { kind: 'note' as const, noteText, role: 'food' as const };
              });
              updateCard(pickerTarget.slotId, {
                ...activePickerCard,
                symbols: nextSymbols,
                staffIds: [],
                clientIds: [],
              });
            }
            setPickerTarget(null);
          }}
          onClose={() => setPickerTarget(null)}
        />
      )}

      {editingNoteTarget && (
        <NoteCardModal
          open={Boolean(editingNoteTarget)}
          mode="edit"
          initialText={editingNoteTarget.initialText}
          onConfirm={(nextText) => {
            if (editingNoteTarget.mode === 'appointment_draft') {
              setAppointmentDraftSymbolId(null);
              setAppointmentDraftNoteText(nextText);
              setEditingNoteTarget(null);
              return;
            }
            const targetCard = (slotEntries[editingNoteTarget.slotId] ?? []).find(
              (c) => c.id === editingNoteTarget.cardId
            );
            if (targetCard) {
              if (editingNoteTarget.mode === 'assoc_primary') {
                updateCard(
                  editingNoteTarget.slotId,
                  setCardNoteByRole(targetCard, 'primary', nextText)
                );
              } else if (editingNoteTarget.mode === 'assoc_alternative') {
                updateCard(
                  editingNoteTarget.slotId,
                  setCardNoteByRole(targetCard, 'alternative', nextText)
                );
              } else {
                let seen = -1;
                const nextSymbols = targetCard.symbols.map((ref) => {
                  if (ref.role !== 'food') return ref;
                  seen += 1;
                  if (seen !== editingNoteTarget.foodIndex) return ref;
                  return { kind: 'note' as const, noteText: nextText, role: 'food' as const };
                });
                updateCard(editingNoteTarget.slotId, {
                  ...targetCard,
                  symbols: nextSymbols,
                  staffIds: [],
                  clientIds: [],
                });
              }
            }
            setEditingNoteTarget(null);
          }}
          onReplaceWithSymbol={() => {
            const current = editingNoteTarget;
            setEditingNoteTarget(null);
            if (current.mode === 'appointment_draft') {
              setPickerTarget({ mode: 'appointment_draft' });
            } else if (current.mode === 'assoc_primary') {
              setPickerTarget({
                mode: 'assoc_primary',
                slotId: current.slotId,
                cardId: current.cardId,
              });
            } else if (current.mode === 'assoc_alternative') {
              setPickerTarget({
                mode: 'assoc_alternative',
                slotId: current.slotId,
                cardId: current.cardId,
              });
            } else {
              setPickerTarget({
                mode: 'meal_replace_food',
                slotId: current.slotId,
                cardId: current.cardId,
                foodIndex: current.foodIndex,
              });
            }
          }}
          onRemove={() => {
            if (editingNoteTarget.mode === 'appointment_draft') {
              setAppointmentDraftNoteText(null);
              setEditingNoteTarget(null);
              return;
            }
            const targetCard = (slotEntries[editingNoteTarget.slotId] ?? []).find(
              (c) => c.id === editingNoteTarget.cardId
            );
            if (targetCard) {
              if (editingNoteTarget.mode === 'assoc_primary') {
                updateCard(
                  editingNoteTarget.slotId,
                  setCardNoteByRole(targetCard, 'primary', null)
                );
              } else if (editingNoteTarget.mode === 'assoc_alternative') {
                updateCard(
                  editingNoteTarget.slotId,
                  setCardNoteByRole(targetCard, 'alternative', null)
                );
              } else {
                let seen = -1;
                const nextSymbols = targetCard.symbols.filter((ref) => {
                  if (ref.role !== 'food') return true;
                  seen += 1;
                  return seen !== editingNoteTarget.foodIndex;
                });
                updateCard(editingNoteTarget.slotId, {
                  ...targetCard,
                  symbols: nextSymbols,
                  staffIds: [],
                  clientIds: [],
                });
              }
            }
            setEditingNoteTarget(null);
          }}
          onClose={() => setEditingNoteTarget(null)}
        />
      )}

      {previewOpen && (() => {
        const cleanedAppointments = cleanSpecialAppointmentsForPublish(
          specialAppointments,
          presentClientIds
        );
        const cleanedEntries = cleanSlotEntriesForPublish(
          activeTemplate,
          slotEntries,
          presentStaffIds,
          presentClientIds,
          cleanedAppointments
        );
        return (
          <DisplayPreviewModal
            date={targetDate}
            displays={boot.displays}
            draftPlan={{
              status: 'published',
              templateId: activeTemplate.id,
              presentClientIds,
              presentStaffIds,
              slotEntries: cleanedEntries,
              specialAppointments: cleanedAppointments,
            }}
            onClose={() => setPreviewOpen(false)}
          />
        );
      })()}

      {blockingApptNotice &&
        typeof document !== 'undefined' &&
        (() => {
          const { client, appointment } = blockingApptNotice;
          const firstRef = appointment.symbols[0];
          const symId = firstRef?.symbolId;
          const sym = symId ? symbolsById.get(symId) : undefined;
          const noteText = isNoteSymbolRef(firstRef) ? firstRef?.noteText : undefined;
          const activityLabel =
            appointment.label ||
            noteText ||
            sym?.label ||
            t('display.specialAppointmentBadge');
          const hasRange = !appointment.endsDay && Boolean(appointment.endTime);

          return createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="blocking-appt-notice-title"
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  setBlockingApptNotice(null);
                }
              }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-4 backdrop-blur-xs"
            >
              <div className="max-h-[90%] w-[90vw] max-w-lg overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
                <div className="flex flex-col items-center text-center">
                  <div className="mb-4 flex items-center justify-center gap-4">
                    <PersonAvatar person={client} size="md" />
                    <div className="flex flex-col items-center gap-1.5 rounded-2xl border-2 border-amber-200 bg-amber-50/70 px-3.5 py-2.5">
                      {sym ? (
                        <img
                          src={sym.imageUrl}
                          alt={sym.label}
                          className="h-12 w-12 object-contain"
                        />
                      ) : noteText ? (
                        <span className="max-w-[160px] text-center text-xs font-black text-slate-900">
                          {noteText}
                        </span>
                      ) : null}
                      <span className="rounded-lg bg-slate-900 px-2.5 py-0.5 text-xs font-black text-white tabular-nums">
                        {appointment.startTime}
                        {appointment.endTime ? ` – ${appointment.endTime}` : ''}
                      </span>
                    </div>
                  </div>

                  <h2
                    id="blocking-appt-notice-title"
                    className="text-xl font-black text-slate-900 sm:text-2xl"
                  >
                    {t('wizard.blockingApptTitle', { name: client.name })}
                  </h2>
                  <p className="mt-2.5 text-sm font-medium text-slate-600">
                    {hasRange
                      ? t('wizard.blockingApptDescRange', {
                          name: client.name,
                          start: appointment.startTime ?? '',
                          end: appointment.endTime ?? '',
                          activity: activityLabel,
                        })
                      : t('wizard.blockingApptDescEndsDay', {
                          name: client.name,
                          time: appointment.startTime ?? '',
                          activity: activityLabel,
                        })}
                  </p>
                </div>

                <div className="mt-6 flex flex-col gap-2.5">
                  <button
                    type="button"
                      onClick={() => {
                      setBlockingApptNotice(null);
                      const firstRef = appointment.symbols[0];
                      if (isNoteSymbolRef(firstRef)) {
                        setAppointmentDraftSymbolId(null);
                        setAppointmentDraftNoteText(firstRef?.noteText ?? null);
                      } else {
                        setAppointmentDraftSymbolId(firstRef?.symbolId ?? null);
                        setAppointmentDraftNoteText(null);
                      }
                      setEditingBlockingAppt(appointment);
                    }}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-500 px-5 py-3 text-base font-extrabold text-slate-950 shadow-sm transition hover:bg-amber-400"
                  >
                    <Pencil className="h-4 w-4" />
                    <span>{t('wizard.blockingApptEditBtn')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBlockingApptNotice(null)}
                    className="inline-flex w-full items-center justify-center rounded-2xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-bold text-slate-700 transition hover:bg-slate-50"
                  >
                    {t('wizard.blockingApptCloseBtn')}
                  </button>
                </div>
              </div>
            </div>,
            document.body
          );
        })()}

      {editingBlockingAppt && (
        <SpecialAppointmentModal
          open={Boolean(editingBlockingAppt)}
          editingAppointment={editingBlockingAppt}
          draftSymbolId={appointmentDraftSymbolId}
          draftNoteText={appointmentDraftNoteText}
          onOpenSymbolPicker={() => setPickerTarget({ mode: 'appointment_draft' })}
          onEditDraftNote={() => {
            if (appointmentDraftNoteText) {
              setEditingNoteTarget({
                mode: 'appointment_draft',
                initialText: appointmentDraftNoteText,
              });
            }
          }}
          isSymbolPickerOpen={pickerTarget?.mode === 'appointment_draft'}
          presentClients={presentClients}
          symbolsById={symbolsById}
          onSave={(nextCard) => {
            handleChangeSpecialAppointments(
              specialAppointments.map((a) => (a.id === nextCard.id ? nextCard : a))
            );
            setEditingBlockingAppt(null);
            setAppointmentDraftSymbolId(null);
            setAppointmentDraftNoteText(null);
          }}
          onDelete={(apptId) => {
            handleChangeSpecialAppointments(
              specialAppointments.filter((a) => a.id !== apptId)
            );
            setEditingBlockingAppt(null);
            setAppointmentDraftSymbolId(null);
            setAppointmentDraftNoteText(null);
          }}
          onDeleteRecurring={async (apptId, recurringId) => {
            await handleDeleteRecurringAppointment(apptId, recurringId);
            setEditingBlockingAppt(null);
            setAppointmentDraftSymbolId(null);
            setAppointmentDraftNoteText(null);
          }}
          onClose={() => {
            setEditingBlockingAppt(null);
            setAppointmentDraftSymbolId(null);
            setAppointmentDraftNoteText(null);
          }}
        />
      )}

      {oneDayModalState && (
        <OneDayPersonModal
          open={Boolean(oneDayModalState)}
          role={oneDayModalState.role}
          targetDate={targetDate}
          onCreated={handleOneDayPersonCreated}
          onClose={() => setOneDayModalState(null)}
        />
      )}

      {addPeopleModalRole && (
        <AdjacentPeopleModal
          open={Boolean(addPeopleModalRole)}
          role={addPeopleModalRole}
          adjacentPeople={(addPeopleModalRole === 'staff' ? allStaff : allClients).filter(
            (p) => p.presenceMode === 'adjacent'
          )}
          presentPersonIds={
            addPeopleModalRole === 'staff' ? presentStaffIds : presentClientIds
          }
          onToggleAdjacent={(person) => toggleAttendance(person)}
          onCreatedAdjacent={(person) => {
            setBoot((prev) =>
              prev ? { ...prev, people: [...prev.people, person] } : prev
            );
            if (person.role === 'staff') {
              enableStaffAndOptionallyAssign(person);
            } else {
              enableClientAndOptionallyAssign(person);
            }
          }}
          onClose={() => setAddPeopleModalRole(null)}
        />
      )}

      {pendingDeleteCard &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-card-dialog-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setPendingDeleteCard(null);
              }
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-4 backdrop-blur-xs"
          >
            <div className="max-h-[90%] w-[90vw] max-w-md overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
              <div className="flex flex-col items-center text-center">
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-100 text-rose-600">
                  <Trash2 className="h-8 w-8" />
                </div>
                <h2
                  id="delete-card-dialog-title"
                  className="text-2xl font-black text-slate-900"
                >
                  {t('wizard.deleteCardConfirmTitle')}
                </h2>
                <p className="mt-2 text-sm font-medium text-slate-600">
                  {t('wizard.deleteCardConfirmDesc')}
                </p>
              </div>

              <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row">
                <button
                  type="button"
                  onClick={() => setPendingDeleteCard(null)}
                  className="inline-flex flex-1 items-center justify-center rounded-2xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-bold text-slate-700 transition hover:bg-slate-50"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    removeCardFromSlot(
                      pendingDeleteCard.slot.id,
                      pendingDeleteCard.card.id
                    );
                    setPendingDeleteCard(null);
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-rose-600 px-5 py-2.5 text-sm font-extrabold text-white shadow-sm transition hover:bg-rose-700"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>{t('common.delete')}</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {pendingLeaveTarget !== null &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="leave-wizard-dialog-title"
            onClick={(e) => {
              if (e.target === e.currentTarget && !leaveSaving) {
                setPendingLeaveTarget(null);
              }
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-4 backdrop-blur-xs"
          >
            <div className="max-h-[90%] w-[90vw] max-w-lg overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
              <div className="flex flex-col items-center text-center">
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
                  <Home className="h-8 w-8" />
                </div>
                <h2
                  id="leave-wizard-dialog-title"
                  className="text-2xl font-black text-slate-900"
                >
                  {t('wizard.leaveDialogTitle')}
                </h2>
                <p className="mt-2 text-sm font-medium text-slate-600">
                  {boot.todayPlan?.status === 'published'
                    ? t('wizard.leaveDialogDescPublished')
                    : t('wizard.leaveDialogDescDraft')}
                </p>
              </div>

              <div className="mt-6 flex flex-col gap-2.5">
                <button
                  type="button"
                  disabled={leaveSaving}
                  onClick={() => void handleLeaveSave()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 py-3 text-base font-extrabold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
                >
                  <Save className="h-5 w-5" />
                  <span>
                    {leaveSaving
                      ? t('wizard.leaveDialogSaving')
                      : boot.todayPlan?.status === 'published'
                        ? t('wizard.leaveDialogSaveChanges')
                        : t('wizard.leaveDialogSaveDraft')}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={leaveSaving}
                  onClick={() => {
                    const target = pendingLeaveTarget ?? '/admin';
                    setPendingLeaveTarget(null);
                    navigate(target);
                  }}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-rose-600 px-5 py-3 text-base font-extrabold text-white shadow-sm transition hover:bg-rose-700 disabled:opacity-60"
                >
                  <Trash2 className="h-5 w-5" />
                  <span>{t('wizard.leaveDialogDiscard')}</span>
                </button>
                <button
                  type="button"
                  disabled={leaveSaving}
                  onClick={() => setPendingLeaveTarget(null)}
                  className="inline-flex w-full items-center justify-center rounded-2xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
                >
                  {t('wizard.leaveDialogStay')}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
