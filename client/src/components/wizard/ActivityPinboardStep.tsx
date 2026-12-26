import { useDraggable, useDroppable } from '@dnd-kit/core';
import {
  isNoteSymbolRef,
  type AssociationCard,
  type Person,
  type SymbolItem,
  type TemplateSlot,
} from '@plan-e/shared';
import {
  CloudRain,
  Plus,
  RotateCcw,
  StickyNote,
  Trash2,
} from 'lucide-react';
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { AlwaysVisibleScrollArea } from '../AlwaysVisibleScrollArea';
import { FittedCardLabel } from '../FittedCardLabel';
import { Button, Card, NoticeBanner } from '../ui';
import {
  DraggableAssignedPerson,
  DraggablePersonChip,
  QuickAssignPlusTile,
} from './WizardDndPrimitives';
import {
  DROPPABLE_NO_RESIZE_OBSERVER,
  getActiveDragInfo,
  getCardSymbolRefLabel,
  type ActiveSymbolDragItem,
  type ActivitySymbolRole,
  type ClientActivityApptMeta,
  type WizardDropData,
} from './wizardDndTypes';

const ActivitySymbolTile = memo(function ActivitySymbolTile({
  slotId,
  cardId,
  symbolRole,
  symbol,
  noteText,
  placeholderLabel,
  onPick,
  onClear,
}: {
  slotId: string;
  cardId: string;
  symbolRole: ActivitySymbolRole;
  symbol?: SymbolItem;
  noteText?: string;
  placeholderLabel: string;
  onPick: () => void;
  onClear?: () => void;
}) {
  const { t, i18n } = useTranslation();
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

  const isAlternative = symbolRole === 'alternative';
  const tileClasses = symbol
    ? isSymbolDropOver
      ? 'border-2 border-[var(--brand-petrol)] bg-[var(--brand-petrol-soft)] ring-2 ring-[var(--brand-petrol)]/40'
      : isAlternative
        ? 'border-[1.5px] border-dashed border-[#6D94B8] bg-[#EFF5FB] shadow-[0_2px_0_#BFD3E6] hover:-translate-y-[1px] hover:border-[var(--brand-petrol)]'
        : 'border-[1.5px] border-[#D9CEBC] bg-[#FFFFFF] shadow-[0_2px_0_#D4C8B3] hover:-translate-y-[1px] hover:border-[var(--brand-petrol)]'
    : hasNote
      ? isSymbolDropOver
        ? 'border-2 border-[var(--brand-petrol)] bg-[#FFF3D8] ring-2 ring-[var(--brand-petrol)]/40'
        : isAlternative
          ? 'border-[1.5px] border-dashed border-[#6D94B8] bg-[#EFF5FB] shadow-[0_2px_0_#BFD3E6] hover:-translate-y-[1px] hover:border-[var(--brand-petrol)]'
          : 'border-[1.5px] border-[#E4C796] bg-[#FFF9EC] shadow-[0_2px_0_#DFC08A] hover:-translate-y-[1px] hover:border-[var(--accent-honey)]'
      : isSymbolDropOver
        ? 'border-2 border-dashed border-[var(--brand-petrol)] bg-[var(--brand-petrol-soft)] text-[var(--brand-petrol)]'
        : isAlternative
          ? 'border-2 border-dashed border-[#8EAEC9] bg-[#F4F8FC]/85 text-[#476885] hover:border-[var(--brand-petrol)] hover:bg-[#FFFFFF] hover:text-[var(--brand-petrol)]'
          : 'border-2 border-dashed border-[#B5AA96] bg-[#FFFDF8]/75 text-[var(--ink-secondary)] hover:border-[var(--brand-petrol)] hover:bg-[#FFFFFF] hover:text-[var(--brand-petrol)]';

  return (
    <div className="relative h-[72px] w-[72px] shrink-0">
      <button
        ref={setCombinedRef}
        type="button"
        onClick={onPick}
        {...(hasContent ? listeners : {})}
        {...(hasContent ? attributes : {})}
        onContextMenu={hasContent ? (e) => e.preventDefault() : undefined}
        onDragStart={hasContent ? (e) => e.preventDefault() : undefined}
        className={[
          'flex h-[72px] w-[72px] cursor-pointer flex-col items-center justify-between rounded-[12px] p-1.5 text-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)]',
          tileClasses,
          hasContent ? 'touch-drag-item cursor-grab active:cursor-grabbing' : '',
          isDragging ? 'scale-95 opacity-35' : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {symbol ? (
          <>
            <div className="flex min-h-0 w-full flex-1 items-center justify-center">
              <img
                src={symbol.imageUrl}
                alt={symbol.label}
                draggable={false}
                decoding="async"
                className="pointer-events-none h-10 w-10 select-none object-contain"
              />
            </div>
            <FittedCardLabel
              text={symbol.label}
              lang={i18n.language}
              baseFontPx={10.5}
              minFontPx={8}
              maxHeightPx={22}
              maxLines={2}
              className="font-bold text-[var(--ink-primary)]"
            />
          </>
        ) : hasNote ? (
          <>
            <StickyNote
              className="h-3 w-3 shrink-0 text-[#8E5306]"
              aria-hidden="true"
            />
            <div className="flex min-h-0 w-full flex-1 items-center justify-center">
              <FittedCardLabel
                text={noteText!.trim()}
                lang={i18n.language}
                baseFontPx={10.5}
                minFontPx={7.5}
                maxHeightPx={46}
                maxLines={3}
                className="font-bold text-[#4A3008]"
              />
            </div>
          </>
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-0.5 px-0.5">
            <Plus className="h-4.5 w-4.5 stroke-[2.3]" aria-hidden="true" />
            <span className="text-[9.5px] font-bold leading-[1.15]">
              {placeholderLabel}
            </span>
            {isAlternative && (
              <span className="text-[8.5px] font-semibold leading-none opacity-75">
                (optional)
              </span>
            )}
          </div>
        )}
      </button>

      {isAlternative && hasContent && (
        <span
          title={t('wizard.alternativeActivityLabel')}
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-1.5 -right-1.5 z-10 flex h-5 w-5 items-center justify-center rounded-full border-[1.5px] border-[#FFFDF8] bg-[#476885] text-[#FFFDF8] shadow-xs"
        >
          <CloudRain className="h-3 w-3" />
        </span>
      )}

      {hasContent && onClear && (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onClear();
          }}
          title={t('wizard.clearAlternative')}
          aria-label={t('wizard.clearAlternative')}
          className="group/clear absolute -top-4 -left-4 z-20 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sem-danger)]"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-[7px] border-[1.5px] border-[var(--sem-danger-border)] bg-[var(--sem-danger-soft)] text-[var(--sem-danger-deep)] shadow-[0_1.5px_0_#DF9B97] transition-colors group-hover/clear:border-[var(--sem-danger)] group-hover/clear:bg-[var(--sem-danger)] group-hover/clear:text-[#FFFDF8]">
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </button>
      )}
    </div>
  );
});

const MagnettafelGroupCard = memo(function MagnettafelGroupCard({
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
  const isStaffDropOver = isActivePersonDropTarget && activeDragRole === 'staff';
  const isClientDropOver =
    isActivePersonDropTarget && activeDragRole === 'client';

  const primaryRef = card.symbols.find((s) => s.role === 'primary');
  const primarySymbol = primaryRef?.symbolId
    ? symbolsById.get(primaryRef.symbolId)
    : undefined;
  const primaryNoteText = isNoteSymbolRef(primaryRef)
    ? primaryRef?.noteText
    : undefined;

  const altRef = card.symbols.find((s) => s.role === 'alternative');
  const altSymbol = altRef?.symbolId ? symbolsById.get(altRef.symbolId) : undefined;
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

  return (
    <article
      ref={setNodeRef}
      aria-hidden={isExiting || undefined}
      className={[
        'relative rounded-[18px] border-[1.5px] bg-[#FFFDF8] p-3.5 shadow-[var(--shadow-card)] transition-all duration-150',
        isExiting ? 'pointer-events-none scale-95 opacity-0' : '',
        isActivePersonDropTarget || isActiveSymbolDropTarget
          ? 'border-[var(--brand-petrol)] ring-2 ring-[var(--brand-petrol)]/35'
          : 'border-[var(--border-default)]',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {/* Out-of-Flow Outer-Corner Group Delete Button (44px hit area, 34px visual laminated Trash2 button) */}
      {canRemove && (
        <div className="absolute -top-[16px] -right-[16px] z-10 flex h-11 w-11 items-center justify-center">
          <button
            type="button"
            onClick={() => onRemoveCard(slot, card)}
            title={t('wizard.removeCard')}
            aria-label={t('wizard.removeCard')}
            className="inline-flex h-[34px] w-[34px] cursor-pointer items-center justify-center rounded-[11px] border-[1.5px] border-[#E4A19D] bg-[#FFFDF8] text-[#C53A34] shadow-[0_2px_0_#DF9B97,0_4px_10px_rgba(35,32,27,0.12)] transition-all hover:scale-105 hover:border-[var(--sem-danger-deep)] hover:bg-[#C53A34] hover:text-[#FFFDF8] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C53A34]"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Row 1: Exact 12px horizontal gutter (px-3), NO green box, NO header bar */}
      <div className="flex flex-wrap items-start justify-between gap-3 px-3 pr-5">
        {/* Left Cluster: Staff directly on warm paper */}
        <div
          className={[
            'wizard-role-zone-staff flex min-w-0 flex-wrap items-start justify-center gap-2.5 rounded-[12px] transition-all sm:justify-start',
            isStaffDropOver
              ? 'bg-[var(--role-staff-soft)] ring-4 ring-[var(--role-staff-border)]/70'
              : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          {assignedStaff.map((person) => (
            <DraggableAssignedPerson
              key={person.id}
              slotId={slotId}
              cardId={card.id}
              person={person}
              compactTile
              onRemovePerson={(pid) =>
                onUpdateCard(slotId, {
                  ...card,
                  staffIds: card.staffIds.filter((id) => id !== pid),
                })
              }
            />
          ))}

          <QuickAssignPlusTile
            acceptRole="staff"
            availablePeople={availableStaff}
            extraAvailablePeople={extraStaff}
            tileSizeClass="h-[72px] w-[72px]"
            onQuickAssign={(pid) => onAssignStaff(slot, card.id, pid)}
            onQuickEnableAndAssign={
              onQuickEnableAndAssignStaff
                ? (staff) => onQuickEnableAndAssignStaff(staff, slot, card.id)
                : undefined
            }
            onOpenOneDayCreate={
              onOpenOneDayStaff
                ? () => onOpenOneDayStaff(slotId, card.id)
                : undefined
            }
          />
        </div>

        {/* Right Cluster: Primary Activity + optional CloudRain + Rain Alt */}
        <div className="flex shrink-0 flex-wrap items-center justify-center gap-2">
          <ActivitySymbolTile
            slotId={slotId}
            cardId={card.id}
            symbolRole="primary"
            symbol={primarySymbol}
            noteText={primaryNoteText}
            placeholderLabel={t('wizard.pickSymbol')}
            onPick={() => onPickSymbol(slotId, card.id)}
          />

          {supportsAlternative && (
            <>
              <div
                title={t('wizard.alternativeActivityLabel')}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#D9CEBC] bg-[#EAE2D3] text-[var(--ink-secondary)]"
              >
                <CloudRain className="h-4 w-4" aria-hidden="true" />
              </div>

              <ActivitySymbolTile
                slotId={slotId}
                cardId={card.id}
                symbolRole="alternative"
                symbol={altSymbol}
                noteText={altNoteText}
                placeholderLabel="Regen-Alt."
                onPick={() => onPickAlternative(slotId, card.id)}
                onClear={
                  altSymbol || altNoteText
                    ? () => onClearAlternative(slotId, card)
                    : undefined
                }
              />
            </>
          )}
        </div>
      </div>

      {/* Row 2: Full-width sky-blue Client Well with exact 12px inner padding (p-3) */}
      <div
        className={[
          'wizard-role-zone-client mt-3 flex flex-wrap items-start gap-2.5 rounded-[14px] border p-3 transition-all',
          isClientDropOver
            ? 'border-[#2162A8] bg-[#DCEBFC] ring-2 ring-[#2162A8]/50'
            : 'border-[#D8E8FA] bg-[#EAF3FD]',
        ].join(' ')}
      >
        {assignedClients.map((person) => {
          const partials = partialAppointmentsByClientId.get(person.id) ?? [];
          const firstPartial = partials[0];
          let partialBottomPill: { text: string; title: string } | null = null;
          if (firstPartial) {
            const symLbl = getCardSymbolRefLabel(
              firstPartial.symbols[0],
              symbolsById
            );
            const partialTimeRange = firstPartial.startTime
              ? `${firstPartial.startTime}${
                  firstPartial.endTime ? `–${firstPartial.endTime}` : ''
                }`
              : '';
            const fullText = `${partialTimeRange} ${
              firstPartial.label || symLbl
            }`.trim();
            partialBottomPill = {
              text: partialTimeRange || fullText,
              title: partials
                .map((appt) => {
                  const lbl =
                    appt.label ||
                    getCardSymbolRefLabel(appt.symbols[0], symbolsById);
                  return `${appt.startTime ?? ''}${
                    appt.endTime ? `–${appt.endTime}` : ''
                  } ${lbl}`.trim();
                })
                .join(' · '),
            };
          }

          return (
            <DraggableAssignedPerson
              key={person.id}
              slotId={slotId}
              cardId={card.id}
              person={person}
              compactTile
              partialBottomPill={partialBottomPill}
              onRemovePerson={(pid) =>
                onUpdateCard(slotId, {
                  ...card,
                  clientIds: card.clientIds.filter((id) => id !== pid),
                })
              }
            />
          );
        })}

        <QuickAssignPlusTile
          acceptRole="client"
          availablePeople={availableClients}
          extraAvailablePeople={extraClients}
          tileSizeClass="h-[72px] w-[72px]"
          onQuickAssign={(pid) => {
            if (pid && !card.clientIds.includes(pid)) {
              onUpdateCard(slotId, {
                ...card,
                clientIds: [...card.clientIds, pid],
              });
            }
          }}
          onQuickEnableAndAssign={
            onQuickEnableAndAssignClient
              ? (client) => onQuickEnableAndAssignClient(client, slot, card.id)
              : undefined
          }
          onOpenOneDayCreate={
            onOpenOneDayClient
              ? () => onOpenOneDayClient(slotId, card.id)
              : undefined
          }
        />
      </div>
    </article>
  );
});

const TrailingAddGroupCard = memo(function TrailingAddGroupCard({
  slot,
  onAdd,
}: {
  slot: TemplateSlot;
  onAdd: (slot: TemplateSlot) => void;
}) {
  const { isOver, active, setNodeRef } = useDroppable({
    id: `drop-add-group:${slot.id}`,
    resizeObserverConfig: DROPPABLE_NO_RESIZE_OBSERVER,
    data: { kind: 'add-group', slotId: slot.id } satisfies WizardDropData,
  });

  const dragInfo = getActiveDragInfo(active);
  const isDraggingAnything =
    dragInfo.personRole !== null || dragInfo.symbolDrag !== null;

  return (
    <div ref={setNodeRef}>
      <Card
        variant="dashed"
        role="button"
        tabIndex={0}
        onClick={() => onAdd(slot)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onAdd(slot);
          }
        }}
        className={[
          'flex min-h-[196px] cursor-pointer flex-col items-center justify-center gap-2 p-5 text-center transition-all',
          isOver && isDraggingAnything
            ? 'scale-[1.01] border-[var(--brand-petrol)] bg-[var(--brand-petrol-soft)] ring-2 ring-[var(--brand-petrol)]/40'
            : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <span className="inline-flex h-11 w-11 items-center justify-center rounded-[12px] border-[1.5px] border-[var(--border-default)] bg-[var(--bg-card)] text-[var(--brand-petrol)] shadow-2xs">
          <Plus className="h-5 w-5 stroke-[2.5]" aria-hidden="true" />
        </span>
        <span className="text-[15px] font-bold text-[var(--ink-primary)]">
          Neue Gruppe
        </span>
        <span className="max-w-[220px] text-[12.5px] font-medium leading-snug text-[var(--ink-secondary)]">
          Tippen oder Person bzw. Symbol direkt hierher ziehen
        </span>
      </Card>
    </div>
  );
});

export function ActivityPinboardStep({
  slot,
  cards,
  exitingCardIds,
  presentStaff,
  presentClients,
  slotPresentClients,
  staffMap,
  clientMap,
  extraStaffForPopover,
  extraClientsForPopover,
  symbolsById,
  partialAppointmentsByClientId,
  activityClientApptMetaById,
  currentSlotAssignedClientSet,
  unassignedStaffCount,
  jumpToLastPageSignal,
  onBlockedClientClick,
  onPickPrimarySymbol,
  onPickAlternativeSymbol,
  onClearAlternative,
  onAssignStaff,
  onQuickEnableAndAssignStaff,
  onQuickEnableAndAssignClient,
  onOpenOneDayStaff,
  onOpenOneDayClient,
  onUpdateCard,
  onRequestRemoveCard,
  onAddCardToSlot,
}: {
  slot: TemplateSlot;
  cards: AssociationCard[];
  exitingCardIds: Set<string>;
  presentStaff: Person[];
  presentClients: Person[];
  slotPresentClients: Person[];
  staffMap: Map<string, Person>;
  clientMap: Map<string, Person>;
  extraStaffForPopover: Person[];
  extraClientsForPopover: Person[];
  symbolsById: Map<string, SymbolItem>;
  partialAppointmentsByClientId: Map<string, AssociationCard[]>;
  activityClientApptMetaById: Map<string, ClientActivityApptMeta>;
  currentSlotAssignedClientSet: Set<string>;
  unassignedStaffCount: number;
  jumpToLastPageSignal: number;
  onBlockedClientClick: (client: Person, appointment: AssociationCard) => void;
  onPickPrimarySymbol: (slotId: string, cardId: string) => void;
  onPickAlternativeSymbol: (slotId: string, cardId: string) => void;
  onClearAlternative: (slotId: string, card: AssociationCard) => void;
  onAssignStaff: (slot: TemplateSlot, cardId: string, staffId: string) => void;
  onQuickEnableAndAssignStaff: (
    staff: Person,
    targetSlot?: TemplateSlot,
    targetCardId?: string
  ) => void;
  onQuickEnableAndAssignClient: (
    client: Person,
    targetSlot?: TemplateSlot,
    targetCardId?: string
  ) => void;
  onOpenOneDayStaff: (slotId: string, cardId: string) => void;
  onOpenOneDayClient: (slotId: string, cardId: string) => void;
  onUpdateCard: (slotId: string, next: AssociationCard) => void;
  onRequestRemoveCard: (slot: TemplateSlot, card: AssociationCard) => void;
  onAddCardToSlot: (slot: TemplateSlot) => void;
}) {
  const { t } = useTranslation();
  const workspaceRef = useRef<HTMLDivElement>(null);
  const railGridAreaRef = useRef<HTMLDivElement>(null);
  const pinboardStageRef = useRef<HTMLDivElement>(null);

  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );
  const [railBodyHeight, setRailBodyHeight] = useState<number>(520);

  useEffect(() => {
    const updateVp = () => setViewportWidth(window.innerWidth);
    updateVp();
    window.addEventListener('resize', updateVp);
    return () => window.removeEventListener('resize', updateVp);
  }, []);

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      if (railGridAreaRef.current) {
        setRailBodyHeight(railGridAreaRef.current.clientHeight);
      }
    });
    if (railGridAreaRef.current) ro.observe(railGridAreaRef.current);
    if (workspaceRef.current) ro.observe(workspaceRef.current);
    return () => ro.disconnect();
  }, []);

  const isDesktopRail = viewportWidth >= 768; // md+

  // Drop-back target on Client Pool Rail
  const {
    isOver: isClientPoolOver,
    active: activeDrag,
    setNodeRef: setClientPoolDropRef,
  } = useDroppable({
    id: `drop-client-pool:${slot.id}`,
    resizeObserverConfig: DROPPABLE_NO_RESIZE_OBSERVER,
    data: { kind: 'client-pool', slotId: slot.id } satisfies WizardDropData,
  });

  const dragInfo = getActiveDragInfo(activeDrag);
  const isClientFromCardDrag = Boolean(
    dragInfo.personRole === 'client' && dragInfo.sourceCardId
  );
  const isClientReturnOver = isClientPoolOver && isClientFromCardDrag;

  // Sort unassigned clients first, then assigned, then blocked at the end so Page 1 prioritizes unassigned clients
  const sortedPoolClients = useMemo(() => {
    const unassigned: Person[] = [];
    const assigned: Person[] = [];
    const blocked: Person[] = [];
    for (const person of presentClients) {
      const meta = activityClientApptMetaById.get(person.id);
      if (meta?.disabled) {
        blocked.push(person);
      } else if (currentSlotAssignedClientSet.has(person.id)) {
        assigned.push(person);
      } else {
        unassigned.push(person);
      }
    }
    return {
      unassignedCount: unassigned.length,
      ordered: [...unassigned, ...assigned, ...blocked],
    };
  }, [activityClientApptMetaById, currentSlotAssignedClientSet, presentClients]);

  const totalClients = sortedPoolClients.ordered.length;

  // Client Pool Adaptive Column Layout Math
  const clientLayout = useMemo(() => {
    if (!isDesktopRail) {
      return {
        cols: 6,
        railWidthClass: 'w-full',
        tileScaleMode: 'compact' as const,
      };
    }

    // md+ Vertical Magnetic Client Rail (keep 2 compact columns on md/tablet portrait)
    const useThreeCols =
      viewportWidth >= 1024 &&
      (totalClients >= 9 ||
        (totalClients > 0 && Math.ceil(totalClients / 2) * 96 + 20 > railBodyHeight));

    if (!useThreeCols) {
      return {
        cols: 2,
        railWidthClass: 'md:w-[196px] lg:w-[216px]',
        tileScaleMode: 'normal' as const,
      };
    }

    const rowsWithoutCompact = Math.max(1, Math.floor((railBodyHeight - 24) / 82));
    const capacityWithoutCompact = Math.min(18, rowsWithoutCompact * 3);
    if (totalClients <= capacityWithoutCompact) {
      return {
        cols: 3,
        railWidthClass: 'md:w-[244px] lg:w-[266px]',
        tileScaleMode: 'medium' as const,
      };
    }

    return {
      cols: 3,
      railWidthClass: 'md:w-[244px] lg:w-[266px]',
      tileScaleMode: 'compact' as const,
    };
  }, [isDesktopRail, railBodyHeight, totalClients, viewportWidth]);

  useEffect(() => {
    if (jumpToLastPageSignal === 0) return;
    const rafId = window.requestAnimationFrame(() => {
      const viewport =
        pinboardStageRef.current?.querySelector<HTMLElement>('.overflow-y-auto');
      if (viewport) {
        viewport.scrollTo({ top: viewport.scrollHeight, behavior: 'smooth' });
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [jumpToLastPageSignal]);

  const activeCardCount = useMemo(
    () => cards.filter((c) => !exitingCardIds.has(c.id)).length,
    [cards, exitingCardIds]
  );

  return (
    <div
      ref={workspaceRef}
      className="flex h-full min-h-0 flex-1 flex-col overflow-hidden"
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
        {/* LEFT PANE (md+) / TOP TRAY (< md): Magnetic Client Pool Rail — STRICTLY ZERO SCROLLBARS */}
        <aside
          ref={setClientPoolDropRef}
          className={[
            'relative flex shrink-0 flex-col overflow-hidden border-b border-[#D7CCB7] transition-colors md:border-r md:border-b-0',
            clientLayout.railWidthClass,
            isClientReturnOver
              ? 'bg-[#EAF2FB] ring-2 ring-dashed ring-[#2162A8] ring-inset'
              : isClientFromCardDrag
                ? 'bg-[#EAF2FB]/65 ring-1 ring-dashed ring-[#2162A8]/60 ring-inset'
                : 'bg-[var(--bg-well)]',
          ].join(' ')}
        >
          {/* Pinned Header */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#D7CCB7] bg-[#E5DAC7] px-3.5 py-2.5">
            <span className="text-[13.5px] font-extrabold text-[var(--ink-primary)]">
              {t('common.clients')}
            </span>
            <span
              className={[
                'font-mono tabular-nums rounded-[7px] px-2 py-0.5 text-[11.5px] font-semibold',
                sortedPoolClients.unassignedCount > 0
                  ? 'bg-[var(--brand-petrol-soft)] text-[var(--brand-petrol)]'
                  : 'bg-[var(--sem-success-soft)] text-[var(--sem-success)]',
              ].join(' ')}
            >
              {sortedPoolClients.unassignedCount > 0
                ? `${sortedPoolClients.unassignedCount} offen`
                : 'Alle geplant'}
            </span>
          </div>

          {/* Scrollable Client Tile Grid (large right-side scrollbar on md+) */}
          <div
            ref={railGridAreaRef}
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            {presentClients.length === 0 ? (
              <div className="p-4 text-center text-[12.5px] font-medium text-[var(--ink-muted)]">
                {t('people.noClientsYet')}
              </div>
            ) : !isDesktopRail ? (
              <AlwaysVisibleScrollArea
                scrollbarSize="md"
                reserveGutter={false}
                className="max-h-[152px] min-h-0"
                viewportClassName="px-3 py-2"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  {sortedPoolClients.ordered.map((person) => {
                    const meta = activityClientApptMetaById.get(person.id);
                    const isDisabled = meta?.disabled ?? false;
                    const isAssigned = currentSlotAssignedClientSet.has(person.id);
                    return (
                      <div
                        key={person.id}
                        className="flex h-[62px] w-[62px] items-center justify-center"
                      >
                        <div className="origin-center scale-[0.69] transform-gpu">
                          <DraggablePersonChip
                            person={person}
                            disabled={isDisabled}
                            blockingAppointment={meta?.blockingAppointment}
                            onBlockedClick={
                              meta?.blockingAppointment
                                ? onBlockedClientClick
                                : undefined
                            }
                            unassignedWarning={false}
                            assigned={isAssigned && !isDisabled}
                            dimmed={isDisabled}
                            partialOverlayTime={meta?.partialTimeOnly}
                            overlayBadge={meta?.overlayBadge}
                            badgeTitle={meta?.badgeTitle}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </AlwaysVisibleScrollArea>
            ) : (
              <AlwaysVisibleScrollArea
                scrollbarSize="md"
                reserveGutter={false}
                className="min-h-0 flex-1"
                viewportClassName="p-3"
              >
                <div
                  className={[
                    'grid justify-items-center',
                    clientLayout.cols === 3
                      ? clientLayout.tileScaleMode === 'compact'
                        ? 'grid-cols-3 gap-2'
                        : 'grid-cols-3 gap-2.5'
                      : 'grid-cols-2 gap-3',
                  ].join(' ')}
                >
                  {sortedPoolClients.ordered.map((person) => {
                    const meta = activityClientApptMetaById.get(person.id);
                    const isDisabled = meta?.disabled ?? false;
                    const isAssigned = currentSlotAssignedClientSet.has(person.id);
                    const sizeBoxClass =
                      clientLayout.cols === 3
                        ? clientLayout.tileScaleMode === 'compact'
                          ? 'h-[66px] w-[66px]'
                          : 'h-[72px] w-[72px]'
                        : 'h-[82px] w-[82px]';
                    const scaleClass =
                      clientLayout.cols === 3
                        ? clientLayout.tileScaleMode === 'compact'
                          ? 'scale-[0.75]'
                          : 'scale-[0.818]'
                        : 'scale-[0.932]';

                    return (
                      <div
                        key={person.id}
                        className={`flex items-center justify-center ${sizeBoxClass}`}
                      >
                        <div className={`origin-center transform-gpu ${scaleClass}`}>
                          <DraggablePersonChip
                            person={person}
                            disabled={isDisabled}
                            blockingAppointment={meta?.blockingAppointment}
                            onBlockedClick={
                              meta?.blockingAppointment
                                ? onBlockedClientClick
                                : undefined
                            }
                            unassignedWarning={false}
                            assigned={isAssigned && !isDisabled}
                            dimmed={isDisabled}
                            partialOverlayTime={meta?.partialTimeOnly}
                            overlayBadge={meta?.overlayBadge}
                            badgeTitle={meta?.badgeTitle}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </AlwaysVisibleScrollArea>
            )}
          </div>

          {isClientReturnOver && (
            <div className="pointer-events-none absolute inset-x-2 bottom-2 z-20 flex justify-center">
              <span className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#2162A8] px-3 py-1.5 text-[11.5px] font-bold text-[#FFFDF8] shadow-md">
                <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{t('wizard.returnToPoolDropActive')}</span>
              </span>
            </div>
          )}
        </aside>

        {/* RIGHT PANE: Magnetic Pinboard Group Grid with large right-side scrollbar */}
        <div
          ref={pinboardStageRef}
          className="bg-magnet-dots flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
        >
          <AlwaysVisibleScrollArea
            scrollbarSize="lg"
            className="min-h-0 flex-1"
            viewportClassName="p-5"
          >
            <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
              {cards.map((card) => (
                <MagnettafelGroupCard
                  key={card.id}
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
                  isExiting={exitingCardIds.has(card.id)}
                  onPickSymbol={onPickPrimarySymbol}
                  onPickAlternative={onPickAlternativeSymbol}
                  onClearAlternative={onClearAlternative}
                  onAssignStaff={onAssignStaff}
                  onQuickEnableAndAssignStaff={onQuickEnableAndAssignStaff}
                  onQuickEnableAndAssignClient={onQuickEnableAndAssignClient}
                  onOpenOneDayStaff={onOpenOneDayStaff}
                  onOpenOneDayClient={onOpenOneDayClient}
                  onUpdateCard={onUpdateCard}
                  onRemoveCard={onRequestRemoveCard}
                />
              ))}
              <TrailingAddGroupCard
                key="trailing-add-group"
                slot={slot}
                onAdd={onAddCardToSlot}
              />
            </div>
          </AlwaysVisibleScrollArea>
        </div>
      </div>

      {/* Calm inline Unassigned Staff Warning pinned directly above Wizard footer */}
      {unassignedStaffCount > 0 && (
        <div className="shrink-0 border-t border-[var(--border-hairline)] bg-[var(--bg-card-sub)] px-5 py-2">
          <div className="mx-auto max-w-5xl">
            <NoticeBanner tone="warning" className="py-2">
              {t(
                unassignedStaffCount === 1
                  ? 'wizard.unassignedStaffWarningOne'
                  : 'wizard.unassignedStaffWarningMany',
                { count: unassignedStaffCount }
              )}
            </NoticeBanner>
          </div>
        </div>
      )}
    </div>
  );
}
