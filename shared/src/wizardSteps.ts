import { hasClientEndedDayBeforeSlot } from './appointmentOverlap.js';
import {
  isNoteSymbolRef,
  type AssociationCard,
  type CardSymbolRef,
  type Duty,
  type PersonRole,
  type SlotSection,
  type SlotType,
  type Template,
  type TemplateSlot,
} from './schemas.js';

export type WizardStep =
  | { id: 'attendance_staff'; kind: 'attendance_staff' }
  | { id: 'attendance_clients'; kind: 'attendance_clients' }
  | { id: 'template'; kind: 'template' }
  | { id: 'special_appointments'; kind: 'special_appointments' }
  | {
      id: `slot:${string}`;
      kind: 'slot';
      slot: TemplateSlot;
      slotStepNumber: number;
      totalSlotSteps: number;
    }
  | { id: 'review'; kind: 'review' };

const SECTION_ORDER: Record<SlotSection, number> = {
  chronology: 0,
  plan_info: 1,
};

/**
 * Returns true when a slot type assigns staff/clients to cards,
 * so the wizard should show the Client drag pool.
 */
export function slotAcceptsPeople(slotType: SlotType): boolean {
  return slotType === 'activity' || slotType === 'duty';
}

/**
 * Returns true for activity-planning slot types that should be prefilled with
 * one group card per present employee.
 */
export function isActivityPlanningSlot(slotType: SlotType): boolean {
  return slotType === 'activity';
}

/**
 * @deprecated Use `isActivityPlanningSlot` instead.
 */
export function slotPrefillsStaffGroups(slotType: SlotType): boolean {
  return isActivityPlanningSlot(slotType);
}

/**
 * Replaces or clears a symbol/note reference on a card for `'primary'` or `'alternative'`
 * without overwriting entries assigned to other roles.
 */
function replaceCardRefByRole(
  card: AssociationCard,
  role: 'primary' | 'alternative',
  nextRef: CardSymbolRef | null
): AssociationCard {
  const remaining = card.symbols.filter((s) => s.role !== role);
  if (!nextRef) {
    return { ...card, symbols: remaining };
  }

  if (role === 'primary') {
    return { ...card, symbols: [nextRef, ...remaining] };
  }

  const primaryIdx = remaining.findIndex((s) => s.role === 'primary');
  if (primaryIdx === -1) {
    return { ...card, symbols: [nextRef, ...remaining] };
  }
  return {
    ...card,
    symbols: [
      ...remaining.slice(0, primaryIdx + 1),
      nextRef,
      ...remaining.slice(primaryIdx + 1),
    ],
  };
}

/**
 * Sets or clears a library symbol on a card for `'primary'` or `'alternative'` without
 * overwriting symbols assigned to other roles.
 */
export function setCardSymbolByRole(
  card: AssociationCard,
  role: 'primary' | 'alternative',
  symbolId: string | null
): AssociationCard {
  return replaceCardRefByRole(
    card,
    role,
    symbolId ? { symbolId, role } : null
  );
}

/**
 * Sets or clears an ad-hoc text-only note on a card for `'primary'` or `'alternative'`
 * without overwriting entries assigned to other roles.
 */
export function setCardNoteByRole(
  card: AssociationCard,
  role: 'primary' | 'alternative',
  noteText: string | null
): AssociationCard {
  const trimmed = noteText?.trim() ?? '';
  return replaceCardRefByRole(
    card,
    role,
    trimmed ? { kind: 'note', noteText: trimmed, role } : null
  );
}

/**
 * Returns true when a card contains symbols or notes beyond the slot's default fixedSymbolId.
 */
export function hasNonDefaultSymbols(slot: TemplateSlot, card: AssociationCard): boolean {
  if (card.symbols.length === 0) return false;
  if (
    slot.fixedSymbolId &&
    card.symbols.length === 1 &&
    !isNoteSymbolRef(card.symbols[0]) &&
    card.symbols[0].symbolId === slot.fixedSymbolId &&
    card.symbols[0].role === 'primary'
  ) {
    return false;
  }
  return true;
}

/**
 * Returns true when a card has no non-default symbols, no people, and no label.
 */
export function isCardPristineEmpty(slot: TemplateSlot, card: AssociationCard): boolean {
  return (
    !hasNonDefaultSymbols(slot, card) &&
    card.staffIds.length === 0 &&
    card.clientIds.length === 0 &&
    !card.label?.trim()
  );
}

/**
 * Returns true when a single card holds meaningful daily configuration for its slot.
 * Untouched prefilled staff-only cards in activity slots are not considered configured.
 */
export function isCardConfiguredForSlot(
  slot: TemplateSlot,
  card: AssociationCard
): boolean {
  if (slot.slotType === 'meal') {
    return card.symbols.some((s) => s.role === 'food') || Boolean(card.label?.trim());
  }
  if (slot.slotType === 'duty') {
    return card.clientIds.length > 0;
  }
  if (slot.slotType === 'info') {
    return hasNonDefaultSymbols(slot, card) || Boolean(card.label?.trim());
  }
  if (isActivityPlanningSlot(slot.slotType)) {
    return (
      hasNonDefaultSymbols(slot, card) ||
      card.clientIds.length > 0 ||
      Boolean(card.label?.trim())
    );
  }
  return (
    hasNonDefaultSymbols(slot, card) ||
    card.staffIds.length > 0 ||
    card.clientIds.length > 0 ||
    Boolean(card.label?.trim())
  );
}

/**
 * Returns true when at least one card in the slot is configured.
 */
export function isSlotConfigured(
  slot: TemplateSlot,
  cards: AssociationCard[]
): boolean {
  return cards.some((c) => isCardConfiguredForSlot(slot, c));
}

function createEmptyCardForSlot(
  slot: TemplateSlot,
  createCardId: () => string,
  staffIds: string[] = []
): AssociationCard {
  return {
    id: createCardId(),
    symbols: slot.fixedSymbolId
      ? [{ symbolId: slot.fixedSymbolId, role: 'primary' }]
      : [],
    staffIds,
    clientIds: [],
  };
}

/**
 * Ensures every slot in the active template has initial card entries.
 * Daily-prompted activity slots with present staff are prefilled with one card per present employee.
 */
export function ensureSlotEntriesForTemplate(
  template: Template,
  prev: Record<string, AssociationCard[]>,
  presentStaffIds: string[],
  createCardId: () => string
): Record<string, AssociationCard[]> {
  const next = { ...prev };
  for (const slot of template.slots) {
    if (!next[slot.id] || next[slot.id].length === 0) {
      if (
        slot.fillMode === 'prompt_daily' &&
        isActivityPlanningSlot(slot.slotType) &&
        presentStaffIds.length > 0
      ) {
        next[slot.id] = presentStaffIds.map((staffId) =>
          createEmptyCardForSlot(slot, createCardId, [staffId])
        );
      } else {
        next[slot.id] = [createEmptyCardForSlot(slot, createCardId)];
      }
    }
  }
  return next;
}

/**
 * Keeps prefilled activity-slot groups synchronized when an employee is toggled present/absent.
 */
export function syncSlotEntriesForStaffToggle(
  template: Template,
  prev: Record<string, AssociationCard[]>,
  staffId: string,
  isNowPresent: boolean,
  orderedPresentStaffIds: string[],
  createCardId: () => string
): Record<string, AssociationCard[]> {
  const next = { ...prev };
  for (const slot of template.slots) {
    if (slot.fillMode !== 'prompt_daily' || !isActivityPlanningSlot(slot.slotType)) {
      continue;
    }

    const cards = next[slot.id] ?? [];
    if (!isNowPresent) {
      const remaining: AssociationCard[] = [];
      for (const card of cards) {
        const hadStaff = card.staffIds.includes(staffId);
        const updatedCard = hadStaff
          ? { ...card, staffIds: card.staffIds.filter((id) => id !== staffId) }
          : card;
        if (hadStaff && isCardPristineEmpty(slot, updatedCard)) {
          continue;
        }
        remaining.push(updatedCard);
      }
      next[slot.id] =
        remaining.length > 0 ? remaining : [createEmptyCardForSlot(slot, createCardId)];
    } else {
      if (cards.some((c) => c.staffIds.includes(staffId))) {
        continue;
      }
      if (cards.length === 1 && isCardPristineEmpty(slot, cards[0])) {
        next[slot.id] = [{ ...cards[0], staffIds: [staffId] }];
        continue;
      }

      const newCard = createEmptyCardForSlot(slot, createCardId, [staffId]);
      const targetOrderIdx = orderedPresentStaffIds.indexOf(staffId);
      if (targetOrderIdx === -1) {
        next[slot.id] = [...cards, newCard];
        continue;
      }

      const insertIdx = cards.findIndex((c) => {
        const firstStaff = c.staffIds[0];
        if (!firstStaff) return false;
        const idx = orderedPresentStaffIds.indexOf(firstStaff);
        return idx > targetOrderIdx;
      });

      if (insertIdx === -1) {
        next[slot.id] = [...cards, newCard];
      } else {
        next[slot.id] = [
          ...cards.slice(0, insertIdx),
          newCard,
          ...cards.slice(insertIdx),
        ];
      }
    }
  }
  return next;
}

function assignPersonToCardInSlot(
  slot: TemplateSlot,
  cards: AssociationCard[],
  targetCardId: string,
  personId: string,
  role: PersonRole,
  sourceCardId?: string
): AssociationCard[] {
  if (sourceCardId && sourceCardId === targetCardId) {
    return cards;
  }
  if (!cards.some((card) => card.id === targetCardId)) {
    return cards;
  }

  const key = role === 'staff' ? 'staffIds' : 'clientIds';
  const updated = cards.map((card) => {
    if (card.id === targetCardId) {
      if (card[key].includes(personId)) return card;
      return { ...card, [key]: [...card[key], personId] };
    }
    if (sourceCardId && card.id === sourceCardId) {
      return {
        ...card,
        [key]: card[key].filter((id) => id !== personId),
      };
    }
    return card;
  });

  if (!sourceCardId || updated.length <= 1) {
    return updated;
  }

  return updated.filter(
    (card) => !(card.id === sourceCardId && isCardPristineEmpty(slot, card))
  );
}

/**
 * Assigns an employee to a target card inside a slot.
 * When `sourceCardId` is provided (drag & drop from an existing card), the employee is moved
 * out of the source card (never left as a copy) and the source card is destroyed if it becomes
 * completely empty; otherwise it is kept. Without `sourceCardId` (`+` quick-assign), the
 * assignment is additive so an employee can belong to multiple groups simultaneously.
 */
export function assignStaffToCardInSlot(
  slot: TemplateSlot,
  cards: AssociationCard[],
  targetCardId: string,
  staffId: string,
  sourceCardId?: string
): AssociationCard[] {
  return assignPersonToCardInSlot(slot, cards, targetCardId, staffId, 'staff', sourceCardId);
}

/**
 * Assigns a client to a target card inside a slot.
 * When `sourceCardId` is provided (drag & drop from an existing card), the client is moved
 * out of the source card and the source card is destroyed if it becomes completely empty
 * (unless it is the only card left). Without `sourceCardId` (drag from top pool or `+`
 * quick-assign), the assignment is additive.
 */
export function assignClientToCardInSlot(
  slot: TemplateSlot,
  cards: AssociationCard[],
  targetCardId: string,
  clientId: string,
  sourceCardId?: string
): AssociationCard[] {
  return assignPersonToCardInSlot(slot, cards, targetCardId, clientId, 'client', sourceCardId);
}

/**
 * Assigns a person (staff or client) to a newly created card appended at the end of a slot.
 * When `sourceCardId` is provided (drag & drop from an existing card), the person is moved out
 * of the source card and the source card is removed if it becomes completely empty.
 * Without `sourceCardId` (drag from top pool), a new card is appended with the person assigned.
 */
export function assignPersonToNewCardInSlot(
  slot: TemplateSlot,
  cards: AssociationCard[],
  personId: string,
  role: PersonRole,
  createCardId: () => string,
  sourceCardId?: string
): AssociationCard[] {
  const key = role === 'staff' ? 'staffIds' : 'clientIds';
  const updatedExisting = sourceCardId
    ? cards.map((card) =>
        card.id === sourceCardId
          ? { ...card, [key]: card[key].filter((id) => id !== personId) }
          : card
      )
    : cards;

  const newCard: AssociationCard = {
    ...createEmptyCardForSlot(slot, createCardId),
    [key]: [personId],
  };

  const withNewCard = [...updatedExisting, newCard];

  if (!sourceCardId) {
    return withNewCard;
  }

  return withNewCard.filter(
    (card) => !(card.id === sourceCardId && isCardPristineEmpty(slot, card))
  );
}

/**
 * Removes an assigned person (staff or client) from a card inside a slot.
 * Auto-removes the card if it becomes completely empty and more than one card exists;
 * always keeps at least one card in the slot.
 */
export function removePersonFromCardInSlot(
  slot: TemplateSlot,
  cards: AssociationCard[],
  cardId: string,
  personId: string,
  role: PersonRole
): AssociationCard[] {
  if (!cards.some((card) => card.id === cardId)) {
    return cards;
  }

  const updated = cards.map((card) => {
    if (card.id !== cardId) return card;
    return role === 'staff'
      ? { ...card, staffIds: card.staffIds.filter((id) => id !== personId) }
      : { ...card, clientIds: card.clientIds.filter((id) => id !== personId) };
  });

  if (updated.length <= 1) {
    return updated;
  }

  return updated.filter(
    (card) => !(card.id === cardId && isCardPristineEmpty(slot, card))
  );
}

/**
 * Removes clients whose day has ended (`endsDay` appointment with `startTime <= slot.startTime`)
 * from any timed non-`plan_info` slot cards in `slotEntries`.
 */
export function pruneEndedClientsFromSlotEntries(
  template: Template,
  slotEntries: Record<string, AssociationCard[]>,
  specialAppointments: AssociationCard[]
): Record<string, AssociationCard[]> {
  const slotsById = new Map(template.slots.map((s) => [s.id, s]));
  let changed = false;
  const next: Record<string, AssociationCard[]> = {};

  for (const [slotId, cards] of Object.entries(slotEntries)) {
    const slot = slotsById.get(slotId);
    if (!slot || !slot.startTime || slot.section === 'plan_info') {
      next[slotId] = cards;
      continue;
    }

    const updatedCards = cards.map((card) => {
      const filtered = card.clientIds.filter(
        (cid) => !hasClientEndedDayBeforeSlot(slot, cid, specialAppointments)
      );
      if (filtered.length !== card.clientIds.length) {
        changed = true;
        return { ...card, clientIds: filtered };
      }
      return card;
    });

    next[slotId] = updatedCards;
  }

  return changed ? next : slotEntries;
}

/**
 * Strips absent people and omits untouched prefilled staff-only cards in activity slots before publishing.
 */
export function cleanSlotEntriesForPublish(
  template: Template,
  slotEntries: Record<string, AssociationCard[]>,
  presentStaffIds: string[],
  presentClientIds: string[],
  specialAppointments: AssociationCard[] = []
): Record<string, AssociationCard[]> {
  const presentStaffSet = new Set(presentStaffIds);
  const presentClientSet = new Set(presentClientIds);
  const slotsById = new Map(template.slots.map((s) => [s.id, s]));

  const cleaned: Record<string, AssociationCard[]> = {};
  for (const [slotId, cards] of Object.entries(slotEntries)) {
    const slot = slotsById.get(slotId);
    const checkEndsDay =
      Boolean(slot?.startTime) && slot?.section !== 'plan_info';
    const mapped = cards.map((card) => {
      const symbols =
        slot && !slot.allowAlternative
          ? card.symbols.filter((s) => s.role !== 'alternative')
          : card.symbols;
      if (slot?.slotType === 'duty') {
        return {
          ...card,
          symbols,
          staffIds: [],
          clientIds: card.clientIds.filter((id) => presentClientSet.has(id)),
        };
      }
      if (slot?.slotType === 'info' || slot?.slotType === 'meal') {
        return {
          ...card,
          symbols,
          staffIds: [],
          clientIds: [],
        };
      }
      return {
        ...card,
        symbols,
        staffIds: card.staffIds.filter((id) => presentStaffSet.has(id)),
        clientIds: card.clientIds.filter(
          (id) =>
            presentClientSet.has(id) &&
            (!checkEndsDay ||
              !hasClientEndedDayBeforeSlot(slot!, id, specialAppointments))
        ),
      };
    });

    if (
      slot &&
      slot.fillMode === 'prompt_daily' &&
      isActivityPlanningSlot(slot.slotType)
    ) {
      cleaned[slotId] = mapped.filter((card) => isCardConfiguredForSlot(slot, card));
    } else {
      cleaned[slotId] = mapped;
    }
  }
  return cleaned;
}

/**
 * Filters special appointments to present clients, removes incomplete items,
 * and sorts chronologically by `startTime`.
 */
export function cleanSpecialAppointmentsForPublish(
  appointments: AssociationCard[],
  presentClientIds: string[]
): AssociationCard[] {
  const presentClientSet = new Set(presentClientIds);
  return appointments
    .map((appt) => ({
      ...appt,
      staffIds: [],
      clientIds: appt.clientIds.filter((id) => presentClientSet.has(id)),
    }))
    .filter(
      (appt) =>
        Boolean(appt.startTime) &&
        appt.clientIds.length > 0 &&
        (appt.symbols.length > 0 || Boolean(appt.label?.trim()))
    )
    .sort((a, b) => (a.startTime ?? '').localeCompare(b.startTime ?? ''));
}

/**
 * Builds the ordered step-by-step progression for the daily planning wizard:
 * 1. Template selection (when multiple templates exist)
 * 2. Employee attendance (`attendance_staff`)
 * 3. Client attendance (`attendance_clients`)
 * 4. Special appointments (when enabled on template)
 * 5. One focused step per daily-prompted chronology or plan-info slot
 * 6. Review & publish
 */
export function buildWizardSteps(
  templates: Template[],
  activeTemplate: Template
): WizardStep[] {
  const steps: WizardStep[] = [];

  if (templates.length > 1) {
    steps.push({ id: 'template', kind: 'template' });
  }

  steps.push(
    { id: 'attendance_staff', kind: 'attendance_staff' },
    { id: 'attendance_clients', kind: 'attendance_clients' }
  );

  if (activeTemplate.enableSpecialAppointments) {
    steps.push({ id: 'special_appointments', kind: 'special_appointments' });
  }

  const promptSlots = activeTemplate.slots
    .filter((slot) => slot.fillMode === 'prompt_daily')
    .sort((a, b) => {
      const secDiff = SECTION_ORDER[a.section] - SECTION_ORDER[b.section];
      if (secDiff !== 0) return secDiff;
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      return (a.startTime ?? '').localeCompare(b.startTime ?? '');
    });

  promptSlots.forEach((slot, index) => {
    steps.push({
      id: `slot:${slot.id}`,
      kind: 'slot',
      slot,
      slotStepNumber: index + 1,
      totalSlotSteps: promptSlots.length,
    });
  });

  steps.push({ id: 'review', kind: 'review' });
  return steps;
}

/**
 * Returns the starting step index when opening the planning wizard:
 * - If a plan already exists for the target date, jump straight to the final 'review' summary step.
 * - Otherwise start at step 0 (`template` when multiple templates exist, else `attendance_staff`).
 */
export function getInitialWizardStepIndex(
  steps: WizardStep[],
  hasExistingPlan: boolean
): number {
  if (!hasExistingPlan || steps.length === 0) {
    return 0;
  }
  const reviewIdx = steps.findIndex((step) => step.kind === 'review');
  return reviewIdx >= 0 ? reviewIdx : steps.length - 1;
}

/**
 * Sorts clients for the duty planning pool and `+` quick-assign picker:
 * 1. Non-excluded clients before excluded clients.
 * 2. Never-assigned clients (`null` / missing date) first, then oldest ISO date to most recent.
 * Preserves relative order on ties and never mutates the input array.
 */
export function sortClientsForDutyPool<T extends { id: string }>(
  clients: T[],
  excludedClientIds: Iterable<string>,
  lastAssignedByClientId: Record<string, string | null | undefined>
): T[] {
  const excludedSet = new Set(excludedClientIds);
  return [...clients].sort((a, b) => {
    const aExcluded = excludedSet.has(a.id);
    const bExcluded = excludedSet.has(b.id);
    if (aExcluded !== bExcluded) {
      return aExcluded ? 1 : -1;
    }

    const aDate = lastAssignedByClientId[a.id] ?? null;
    const bDate = lastAssignedByClientId[b.id] ?? null;
    if (aDate === null && bDate === null) return 0;
    if (aDate === null) return -1;
    if (bDate === null) return 1;
    return aDate.localeCompare(bDate);
  });
}

/**
 * Splits a pre-sorted duty client pool into:
 * - `longestSinceClients`: up to `assigneeCount` eligible (non-excluded) clients at the front
 * - `remainingClients`: all other clients (including excluded ones), preserving order
 * When duty history has not loaded yet, keeps everyone in `remainingClients`.
 */
export function splitDutyPoolClients<T extends { id: string }>(
  sortedClients: T[],
  excludedClientIds: Iterable<string>,
  assigneeCount: number,
  hasLoadedHistory: boolean
): { longestSinceClients: T[]; remainingClients: T[] } {
  if (!hasLoadedHistory) {
    return { longestSinceClients: [], remainingClients: sortedClients };
  }

  const excludedSet = new Set(excludedClientIds);
  const eligible = sortedClients.filter((c) => !excludedSet.has(c.id));
  const limit = Math.max(0, assigneeCount);
  const longestSinceClients = eligible.slice(0, limit);
  const longestSinceIds = new Set(longestSinceClients.map((c) => c.id));

  return {
    longestSinceClients,
    remainingClients: sortedClients.filter((c) => !longestSinceIds.has(c.id)),
  };
}

/**
 * Resolves the optional custom wizard hint for a slot step:
 * 1. Slot's own `wizardHint` if non-empty
 * 2. Linked Duty's `description` for `duty` slots if non-empty
 * 3. `null` (caller falls back to built-in default flavor text)
 */
export function resolveSlotWizardHint(
  slot: Pick<TemplateSlot, 'slotType' | 'wizardHint'>,
  duty?: Pick<Duty, 'description'> | null
): string | null {
  const slotHint = slot.wizardHint?.trim();
  if (slotHint) return slotHint;

  if (slot.slotType === 'duty') {
    const dutyDesc = duty?.description?.trim();
    if (dutyDesc) return dutyDesc;
  }

  return null;
}
