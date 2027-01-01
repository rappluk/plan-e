import {
  DragOverlay,
  useDndMonitor,
  useDraggable,
  useDroppable,
  type DropAnimation,
} from '@dnd-kit/core';
import type { AssociationCard, Person, PersonRole } from '@plan-e/shared';
import {
  AlertCircle,
  Check,
  Plus,
  StickyNote,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { AlwaysVisibleScrollArea } from '../AlwaysVisibleScrollArea';
import { FittedCardLabel } from '../FittedCardLabel';
import { PersonAvatar } from '../PersonAvatar';
import { Button, SegmentedTabs, type SegmentedTabOption } from '../ui';
import {
  DROPPABLE_NO_RESIZE_OBSERVER,
  INVALID_DROP_ANIMATION,
  TRASH_DROPPABLE_ID,
  getActiveDragInfo,
  type ActiveDragItem,
  type ActiveSymbolDragItem,
  type WizardDropData,
} from './wizardDndTypes';

export const DraggablePersonChip = memo(function DraggablePersonChip({
  person,
  unassignedWarning = false,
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
  partialOverlayTime,
  cornerBubble,
  frameTone = 'default',
  scaleClass = '',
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
  badgeTone?: 'amber' | 'stone' | 'rose' | 'red';
  partialOverlayTime?: string;
  cornerBubble?: ReactNode;
  frameTone?: 'default' | 'teal';
  scaleClass?: string;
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
      ? 'rounded-[7px] border-[var(--sem-danger-deep)] bg-[var(--sem-danger)] text-[#FFFDF8]'
      : badgeTone === 'rose'
        ? 'rounded-[7px] border-[var(--sem-danger-border)] bg-[var(--sem-danger-soft)] text-[var(--sem-danger-deep)]'
        : badgeTone === 'stone'
          ? 'rounded-[7px] border-[var(--border-default)] bg-[var(--bg-card)] text-[var(--ink-secondary)]'
          : 'rounded-[7px] border-[var(--sem-warning-border)] bg-[var(--sem-warning-soft)] text-[var(--sem-warning-deep)]';

  const handleDisabledClick = useCallback(() => {
    if (blockingAppointment && onBlockedClick) {
      onBlockedClick(person, blockingAppointment);
      return;
    }
    onClick?.();
  }, [blockingAppointment, onBlockedClick, onClick, person]);

  const isClickableDisabled =
    disabled && (Boolean(onClick) || Boolean(blockingAppointment && onBlockedClick));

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
      title={isClickableDisabled ? badgeTitle : badgeTitle}
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
      className={[
        'touch-drag-item relative inline-flex flex-col items-center gap-0.5',
        scaleClass,
        isClickableDisabled
          ? 'cursor-pointer select-none rounded-[12px] transition-transform hover:scale-[1.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)]'
          : disabled
            ? 'cursor-not-allowed select-none'
            : 'cursor-grab active:cursor-grabbing',
        isDragging ? 'scale-95 opacity-35' : dimmed && !overlayBadge ? 'opacity-60' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="relative">
        <div
          className={
            disabled
              ? 'opacity-50'
              : overlayBadge
                ? 'opacity-65'
                : assigned
                  ? 'opacity-60 transition-opacity hover:opacity-95'
                  : ''
          }
        >
          <PersonAvatar person={person} size="sm" frameTone={frameTone} />
        </div>

        {partialOverlayTime && !overlayBadge && (
          <span
            title={badgeTitle ?? partialOverlayTime}
            className="font-mono tabular-nums pointer-events-none absolute top-1 right-1 z-10 whitespace-nowrap rounded-[5px] border border-[#FFFDF8] bg-[var(--sem-warning)] px-1 py-0.5 text-[8px] font-bold leading-none tracking-[-0.03em] text-[#FFFDF8] shadow-xs"
          >
            {partialOverlayTime}
          </span>
        )}

        {overlayBadge &&
          (() => {
            const isRed = overlayBadge.tone === 'red';
            return (
              <div
                title={`${overlayBadge.title}: ${overlayBadge.time} ${overlayBadge.activity}`}
                className={`pointer-events-none absolute inset-x-0.5 top-0.5 bottom-7 z-10 flex flex-col items-center justify-center rounded-t-[10px] px-1 text-center backdrop-blur-[1px] ${
                  isRed
                    ? 'bg-[#FCECEB]/92 text-[#7E201B]'
                    : 'bg-[#FEF5E4]/92 text-[#6F4104]'
                }`}
              >
                <span
                  className={`rounded-[5px] px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-[0.04em] leading-none text-[#FFFDF8] ${
                    isRed ? 'bg-[var(--sem-danger)]' : 'bg-[var(--sem-warning)]'
                  }`}
                >
                  {overlayBadge.title}
                </span>
                {overlayBadge.time && (
                  <span className="font-mono tabular-nums mt-1 text-[9.5px] font-bold leading-none">
                    {overlayBadge.time}
                  </span>
                )}
                {overlayBadge.activity && (
                  <span className="mt-0.5 w-full truncate text-[9px] font-bold leading-tight">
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
          className="pointer-events-none absolute -top-1 -left-1 z-10 inline-flex h-5 w-5 items-center justify-center rounded-full border-[1.5px] border-[#FFFDF8] bg-[var(--sem-warning)] text-[#FFFDF8] shadow-xs"
        >
          <AlertCircle className="h-3 w-3" />
        </span>
      )}
      {!unassignedWarning && assigned && !disabled && !overlayBadge && (
        <span
          title={t('wizard.assignedBadge')}
          aria-label={t('wizard.assignedBadge')}
          className="pointer-events-none absolute top-0.5 left-0.5 z-10 inline-flex h-[18px] w-[18px] items-center justify-center rounded-full border-[1.5px] border-[#FFFDF8] bg-[var(--sem-success)] text-[#FFFDF8] shadow-xs"
        >
          <Check className="h-2.5 w-2.5 stroke-[3]" />
        </span>
      )}
      {!unassignedWarning && !(assigned && !disabled && !overlayBadge) && cornerBubble}
      {badgeText && !overlayBadge && (
        <span
          title={badgeTitle ?? badgeText}
          className={`font-mono tabular-nums inline-flex w-[92px] items-center justify-center gap-1 border px-1.5 py-0.5 text-center text-[10px] font-bold leading-tight ${badgeStyles}`}
        >
          {badgeIcon}
          <span className={badgeIcon ? 'whitespace-nowrap' : 'truncate'}>
            {badgeText}
          </span>
        </span>
      )}
    </div>
  );
});

export const DraggableAssignedPerson = memo(function DraggableAssignedPerson({
  slotId,
  cardId,
  person,
  onRemovePerson,
  extraBadges,
  partialBottomPill,
  cornerBubble,
  frameTone = 'default',
  compactTile = false,
}: {
  slotId: string;
  cardId: string;
  person: Person;
  onRemovePerson: (personId: string) => void;
  extraBadges?: ReactNode;
  partialBottomPill?: { text: string; title: string } | null;
  cornerBubble?: ReactNode;
  frameTone?: 'default' | 'teal';
  compactTile?: boolean;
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
      className={[
        'touch-drag-item relative inline-flex shrink-0 cursor-grab flex-col items-center gap-0.5 active:cursor-grabbing',
        isDragging ? 'scale-95 opacity-35' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div
        className={
          compactTile
            ? 'relative flex h-[92px] w-[92px] items-center justify-center'
            : 'relative'
        }
      >
        <div>
          <PersonAvatar
            person={person}
            size="sm"
            onRemove={handleRemove}
            frameTone={frameTone}
          />
        </div>
        {partialBottomPill && (
          <span
            title={partialBottomPill.title}
            className="font-mono tabular-nums pointer-events-none absolute top-1 left-1 z-10 max-w-[64px] truncate rounded-[5px] border border-[#FFFDF8] bg-[var(--sem-warning)] px-1 py-0.5 text-[8px] font-bold leading-none tracking-[-0.03em] text-[#FFFDF8] shadow-xs"
          >
            {partialBottomPill.text}
          </span>
        )}
      </div>
      {cornerBubble}
      {extraBadges}
    </div>
  );
});

export const TrashDropZone = memo(function TrashDropZone({
  bottomOffsetClass = 'bottom-[76px]',
}: {
  bottomOffsetClass?: string;
}) {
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
      className={`pointer-events-none fixed ${bottomOffsetClass} left-1/2 z-40 -translate-x-1/2 px-4`}
    >
      <div ref={setNodeRef}>
        <div
          className={[
            'flex items-center justify-center gap-2.5 whitespace-nowrap rounded-[16px] border-2 px-7 py-3.5 transition-[transform,opacity,background-color,color,border-color] duration-150 ease-out',
            visible
              ? 'pointer-events-auto translate-y-0 opacity-100 will-change-transform'
              : 'translate-y-8 opacity-0',
            isOver
              ? 'scale-[1.04] border-[var(--sem-danger-deep)] bg-[var(--sem-danger)] text-[#FFFDF8] shadow-[0_10px_28px_rgba(197,58,52,0.34)]'
              : 'border-dashed border-[#C53A34] bg-[#FCECEB] text-[var(--sem-danger-deep)] shadow-[0_6px_24px_rgba(197,58,52,0.22)]',
          ].join(' ')}
        >
          <Trash2
            className={`shrink-0 transition-transform ${
              isOver ? 'h-5 w-5 scale-110' : 'h-5 w-5'
            }`}
            aria-hidden="true"
          />
          <span className="text-[14.5px] font-extrabold">
            {isOver ? t('wizard.trashDropActive') : t('wizard.trashDropIdle')}
          </span>
        </div>
      </div>
    </div>
  );
});

export const WizardDragOverlay = memo(function WizardDragOverlay({
  isDutySlot,
  longestSinceClientIds,
  skipNextDropAnimationRef,
}: {
  isDutySlot: boolean;
  longestSinceClientIds: Set<string>;
  skipNextDropAnimationRef: MutableRefObject<boolean>;
}) {
  const { i18n } = useTranslation();
  const [overlayDrag, setOverlayDrag] = useState<ActiveDragItem | null>(null);
  const [overlaySymbolDrag, setOverlaySymbolDrag] =
    useState<ActiveSymbolDragItem | null>(null);
  const [isOverTrash, setIsOverTrash] = useState(false);
  const [dropAnimationConfig, setDropAnimationConfig] =
    useState<DropAnimation | null>(INVALID_DROP_ANIMATION);

  useDndMonitor({
    onDragStart(event) {
      const activeData = event.active.data.current as
        | ActiveSymbolDragItem
        | {
            kind?: undefined;
            person?: Person;
            sourceSlotId?: string;
            sourceCardId?: string;
          }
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
            className={`pointer-events-none flex h-[92px] w-[92px] select-none flex-col items-center justify-center gap-1 rounded-[12px] border-[1.5px] p-1.5 text-center shadow-lg ${
              isOverTrash
                ? 'scale-90 border-[var(--sem-danger)] bg-[var(--sem-danger-soft)] opacity-85 ring-4 ring-[var(--sem-danger)]/50'
                : 'rotate-1 border-[#E4C796] bg-[#FFF9EC] shadow-[0_4px_14px_rgba(35,32,27,0.2)]'
            }`}
          >
            <StickyNote className="h-3.5 w-3.5 text-[#8E5306]" aria-hidden="true" />
            <FittedCardLabel
              text={overlaySymbolDrag.noteText}
              lang={i18n.language}
              baseFontPx={11.5}
              minFontPx={8}
              maxHeightPx={54}
              maxLines={3}
              className="font-bold text-[var(--ink-primary)]"
            />
          </div>
        ) : overlaySymbolDrag.symbol ? (
          <div
            className={`pointer-events-none flex h-[92px] w-[92px] select-none flex-col items-center justify-between rounded-[12px] border-[1.5px] px-1 pt-1 pb-0.5 text-center shadow-lg ${
              isOverTrash
                ? 'scale-90 border-[var(--sem-danger)] bg-[var(--sem-danger-soft)] opacity-85 ring-4 ring-[var(--sem-danger)]/50'
                : 'rotate-1 border-[var(--brand-petrol)] bg-[#FFFFFF] shadow-[0_4px_14px_rgba(35,32,27,0.2)]'
            }`}
          >
            <div className="flex min-h-0 w-full flex-1 items-center justify-center">
              <img
                src={overlaySymbolDrag.symbol.imageUrl}
                alt={overlaySymbolDrag.symbol.label}
                draggable={false}
                decoding="async"
                className="pointer-events-none h-14 w-14 select-none object-contain"
              />
            </div>
            <FittedCardLabel
              text={overlaySymbolDrag.symbol.label}
              lang={i18n.language}
              baseFontPx={11.5}
              minFontPx={8.5}
              maxHeightPx={20}
              lineHeight={1.1}
              maxLines={2}
              className="font-bold text-[var(--ink-primary)]"
            />
          </div>
        ) : null
      ) : overlayDrag ? (
        <div
          className={`pointer-events-none select-none rounded-[12px] shadow-lg ${
            isOverTrash
              ? 'scale-90 opacity-85 ring-4 ring-[var(--sem-danger)]/60'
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

export const QuickAssignPlusTile = memo(function QuickAssignPlusTile({
  acceptRole,
  availablePeople,
  extraAvailablePeople = [],
  tileSizeClass = 'h-[92px] w-[92px]',
  onQuickAssign,
  onQuickEnableAndAssign,
  onOpenOneDayCreate,
  renderPersonCornerBubble,
  getPersonFrameTone,
}: {
  acceptRole: PersonRole;
  availablePeople: Person[];
  extraAvailablePeople?: Person[];
  tileSizeClass?: string;
  onQuickAssign: (personId: string) => void;
  onQuickEnableAndAssign?: (person: Person) => void;
  onOpenOneDayCreate?: () => void;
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

  const tabOptions = useMemo(() => {
    const items: Array<SegmentedTabOption<QuickAssignTab>> = [];
    if (availablePeople.length > 0) {
      items.push({
        value: 'present',
        label: t('wizard.quickAssignTabPresent'),
        count: availablePeople.length,
      });
    }
    if (extraAvailablePeople.length > 0 && onQuickEnableAndAssign) {
      items.push({
        value: 'extra',
        label: t('wizard.quickAssignTabExtra'),
        count: extraAvailablePeople.length,
      });
    }
    if (onOpenOneDayCreate) {
      items.push({
        value: 'guest',
        label: t(
          isStaffZone ? 'wizard.quickAssignTabGuestStaff' : 'wizard.quickAssignTabGuestClient'
        ),
        icon: <UserPlus className="h-3.5 w-3.5" />,
      });
    }
    return items;
  }, [
    availablePeople.length,
    extraAvailablePeople.length,
    isStaffZone,
    onOpenOneDayCreate,
    onQuickEnableAndAssign,
    t,
  ]);

  const hasAnyOptions = tabOptions.length > 0;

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

  useEffect(() => {
    if (!hasAnyOptions) {
      setPickerOpen(false);
      return;
    }
    if (pickerOpen && !tabOptions.some((tab) => tab.value === activeTab)) {
      setActiveTab(tabOptions[0].value);
    }
  }, [activeTab, hasAnyOptions, pickerOpen, tabOptions]);

  if (!hasAnyOptions) {
    return null;
  }

  const togglePicker = () => {
    if (pickerOpen) {
      setPickerOpen(false);
      return;
    }
    setActiveTab(tabOptions[0]?.value ?? 'present');
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) {
      const popoverWidth = Math.min(368, window.innerWidth - 24);
      const estimatedHeight = 336;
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

  const actionLabel = isStaffZone
    ? t('wizard.quickAssignStaff')
    : t('wizard.quickAssignClient');

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={togglePicker}
        aria-label={actionLabel}
        title={actionLabel}
        aria-expanded={pickerOpen}
        className={[
          'inline-flex shrink-0 cursor-pointer items-center justify-center rounded-[12px] border-2 border-dashed border-[#B5AA96] bg-[#FFFDF8]/75 text-[var(--ink-secondary)] transition-colors hover:border-[var(--brand-petrol)] hover:bg-[#FFFFFF] hover:text-[var(--brand-petrol)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)]',
          tileSizeClass,
        ].join(' ')}
      >
        <Plus className="h-6 w-6 stroke-[2.4]" aria-hidden="true" />
      </button>

      {pickerOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            style={popoverStyle}
            className="fixed z-[65] flex w-[min(23rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-[18px] border-[1.5px] border-[var(--border-strong)] bg-[var(--bg-card)] shadow-[var(--shadow-modal)]"
          >
            {tabOptions.length > 1 && (
              <div className="border-b border-[var(--border-hairline)] bg-[var(--bg-card-sub)] p-2">
                <SegmentedTabs
                  options={tabOptions}
                  value={activeTab}
                  onChange={setActiveTab}
                  size="sm"
                  fullWidth
                  ariaLabel={actionLabel}
                />
              </div>
            )}

            <AlwaysVisibleScrollArea
              viewportClassName="max-h-64 p-3"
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
                      className="relative cursor-pointer rounded-[12px] transition-transform hover:scale-[1.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)]"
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
                          sectionIdx > 0
                            ? 'mt-3 border-t border-[var(--border-hairline)] pt-2.5'
                            : ''
                        }
                      >
                        <div className="mb-1.5 px-1 text-center text-[11px] font-extrabold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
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
                              className="relative cursor-pointer rounded-[12px] opacity-80 transition hover:scale-[1.03] hover:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)]"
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
                <div
                  role="tabpanel"
                  className="flex flex-col items-center gap-3 p-1.5 text-center"
                >
                  <p className="text-[13px] font-medium text-[var(--ink-secondary)]">
                    {t(
                      isStaffZone
                        ? 'wizard.quickAssignOneDayStaffHint'
                        : 'wizard.quickAssignOneDayClientHint'
                    )}
                  </p>
                  <Button
                    variant="dashed"
                    size="sm"
                    fullWidth
                    iconLeft={<UserPlus className="h-4 w-4" />}
                    onClick={() => {
                      setPickerOpen(false);
                      onOpenOneDayCreate();
                    }}
                  >
                    {t(
                      isStaffZone
                        ? 'wizard.quickAssignOneDayStaff'
                        : 'wizard.quickAssignOneDayClient'
                    )}
                  </Button>
                </div>
              )}
            </AlwaysVisibleScrollArea>
          </div>,
          document.body
        )}
    </>
  );
});
