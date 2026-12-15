import {
  pointerWithin,
  type Active,
  type CollisionDetection,
  type DropAnimation,
} from '@dnd-kit/core';
import {
  isNoteSymbolRef,
  timeToMinutes,
  type AssociationCard,
  type CardSymbolRef,
  type Person,
  type PersonRole,
  type SymbolItem,
} from '@plan-e/shared';

export const TRASH_DROPPABLE_ID = 'wizard-trash-dropzone';

export const INVALID_DROP_ANIMATION: DropAnimation = {
  duration: 220,
  easing: 'cubic-bezier(0.18, 0.67, 0.6, 1.22)',
};

export type ActivitySymbolRole = 'primary' | 'alternative';

export interface ActiveDragItem {
  person: Person;
  sourceSlotId?: string;
  sourceCardId?: string;
}

export interface ActiveSymbolDragItem {
  kind: 'card-symbol';
  slotId: string;
  cardId: string;
  symbolRole: ActivitySymbolRole;
  symbol?: SymbolItem;
  noteText?: string;
}

export type WizardDropData =
  | { kind: 'trash' }
  | { kind: 'client-pool'; slotId: string }
  | { kind: 'card'; slotId: string; cardId: string }
  | {
      kind: 'symbol-slot';
      slotId: string;
      cardId: string;
      symbolRole: ActivitySymbolRole;
    }
  | { kind: 'add-group'; slotId: string }
  | { kind: 'pinboard-page'; slotId: string; pageIndex: number };

export const DROPPABLE_NO_RESIZE_OBSERVER = { disabled: true };

export function makeCardId(): string {
  return `card-${Math.random().toString(36).slice(2, 10)}`;
}

export function getCardSymbolRefLabel(
  ref: CardSymbolRef | undefined,
  symbolsById: Map<string, SymbolItem>
): string {
  if (!ref) return '';
  if (isNoteSymbolRef(ref)) return ref.noteText?.trim() ?? '';
  return ref.symbolId ? (symbolsById.get(ref.symbolId)?.label ?? '') : '';
}

export function addMinutesToTime(hhmm: string, deltaMinutes: number): string {
  const mins = Math.min(23 * 60 + 59, timeToMinutes(hhmm) + deltaMinutes);
  const h = String(Math.floor(mins / 60)).padStart(2, '0');
  const m = String(mins % 60).padStart(2, '0');
  return `${h}:${m}`;
}

export function getActiveDragInfo(active: Active | null): {
  personRole: PersonRole | null;
  sourceCardId: string | null;
  symbolDrag: ActiveSymbolDragItem | null;
} {
  const data = active?.data.current as
    | ActiveSymbolDragItem
    | {
        kind?: undefined;
        person?: Person;
        sourceSlotId?: string;
        sourceCardId?: string;
      }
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

export const trashAwareCollisionDetection: CollisionDetection = (args) => {
  const activeData = args.active.data.current as
    | ActiveSymbolDragItem
    | {
        kind?: undefined;
        person?: Person;
        sourceSlotId?: string;
        sourceCardId?: string;
      }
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

  const pageCollision = collisions.find((c) =>
    String(c.id).startsWith('drop-pinboard-page:')
  );
  if (pageCollision) return [pageCollision];

  if (isSymbolDrag) {
    const symbolSlotCollision = collisions.find((c) =>
      String(c.id).startsWith('drop-symbol-slot:')
    );
    if (symbolSlotCollision) return [symbolSlotCollision];
  }

  return collisions;
};

export interface ClientActivityApptMeta {
  disabled: boolean;
  blockingAppointment?: AssociationCard;
  overlayBadge?: {
    title: string;
    time: string;
    activity: string;
    tone?: 'amber' | 'red';
  };
  partialTimeOnly?: string;
  badgeText?: string;
  badgeTitle?: string;
}
