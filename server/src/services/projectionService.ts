import {
  classifyAppointmentOverlap,
  hasClientEndedDayBeforeSlot,
  type AssociationCard,
  type DisplayRenderPayload,
  type EmbeddedAppointment,
  type OverrideCanvasItem,
  type PersonRole,
  type ProjectedCard,
  type ProjectedSlot,
  type ProjectedSubStep,
  type ProjectedSymbol,
  type ResolvedPerson,
  type SymbolItem,
  type TemplateSlot,
} from '@plan-e/shared';
import { and, eq } from 'drizzle-orm';
import type { AppDb } from '../db/index.js';
import {
  displayOverridesTable,
  displaysTable,
  displayViewAssignmentsTable,
  symbolsTable,
  templateViewsTable,
} from '../db/schema.js';
import { listDuties } from './dutyService.js';
import {
  getDailyPlan,
  getLocalTodayDate,
  listLibraries,
  listPeople,
  listTemplates,
  mapSymbolRow,
  mapViewRow,
  safeJsonParse,
} from './repository.js';

export { classifyAppointmentOverlap };

const UNKNOWN_PERSON_LABEL = 'Unbekannte Person';

export function buildDisplayPayload(
  db: AppDb,
  displayId: string,
  date = getLocalTodayDate(),
  now = new Date()
): DisplayRenderPayload | null {
  const displayRow = db
    .select()
    .from(displaysTable)
    .where(eq(displaysTable.id, displayId))
    .get();

  if (!displayRow) return null;

  const display = {
    id: displayRow.id,
    name: displayRow.name,
    activeOverrideViewId: displayRow.activeOverrideViewId,
  };
  const serverTimeIso = now.toISOString();

  // 1. Check active 2D Override for (date, displayId)
  const overrideRow = db
    .select()
    .from(displayOverridesTable)
    .where(
      and(
        eq(displayOverridesTable.date, date),
        eq(displayOverridesTable.displayId, displayId)
      )
    )
    .get();

  if (overrideRow) {
    return {
      mode: 'override',
      display,
      date,
      virtualWidth: overrideRow.virtualWidth,
      virtualHeight: overrideRow.virtualHeight,
      items: safeJsonParse<OverrideCanvasItem[]>(overrideRow.itemsJson, []),
      updatedAt: overrideRow.updatedAt,
      serverTimeIso,
    };
  }

  // 2. Check published DailyPlan for date
  const plan = getDailyPlan(db, date);
  if (!plan || plan.status !== 'published') {
    return {
      mode: 'unplanned',
      display,
      date,
      serverTimeIso,
    };
  }

  const templates = listTemplates(db);
  const template = templates.find((t) => t.id === plan.templateId);
  if (!template) {
    return {
      mode: 'unplanned',
      display,
      date,
      serverTimeIso,
    };
  }

  // 3. Resolve assigned TemplateView for this display
  const templateViews = db
    .select()
    .from(templateViewsTable)
    .where(eq(templateViewsTable.templateId, template.id))
    .all()
    .map(mapViewRow);

  let selectedView = display.activeOverrideViewId
    ? templateViews.find((v) => v.id === display.activeOverrideViewId)
    : undefined;

  const assignment = db
    .select()
    .from(displayViewAssignmentsTable)
    .where(
      and(
        eq(displayViewAssignmentsTable.displayId, display.id),
        eq(displayViewAssignmentsTable.templateId, template.id)
      )
    )
    .get();

  if (!selectedView && assignment) {
    selectedView = templateViews.find((v) => v.id === assignment.viewId);
  }

  if (!selectedView) {
    selectedView = templateViews.find((v) => v.isDefault) ?? templateViews[0];
  }

  if (!selectedView) {
    return {
      mode: 'unplanned',
      display,
      date,
      serverTimeIso,
    };
  }

  const effectiveTargetClientId =
    assignment?.targetClientId ?? selectedView.targetClientId ?? null;
  const effectiveShowSubSteps =
    assignment?.showSubStepsOverride ?? selectedView.config.showSubSteps;

  // 4. Build lookup maps (including DSGVO Unknown Person, Duties, & conceptKey priority swap)
  const peopleById = new Map(listPeople(db).map((p) => [p.id, p]));
  const dutiesById = new Map(listDuties(db).map((d) => [d.id, d]));
  const allSymbolRows = db.select().from(symbolsTable).all().map(mapSymbolRow);
  const symbolsById = new Map<string, SymbolItem>(
    allSymbolRows.map((s) => [s.id, s])
  );

  const enabledLibPriority = new Map(
    listLibraries(db)
      .filter((l) => l.enabled)
      .map((l) => [l.id, l.priority])
  );
  const winningConceptSymbol = new Map<string, SymbolItem>();
  const conceptCandidates = allSymbolRows
    .filter(
      (s) =>
        s.conceptKey &&
        enabledLibPriority.has(s.libraryId) &&
        (!s.validForDate || s.validForDate === date)
    )
    .sort((a, b) => {
      const pa = enabledLibPriority.get(a.libraryId) ?? 0;
      const pb = enabledLibPriority.get(b.libraryId) ?? 0;
      if (pb !== pa) return pb - pa;
      return a.label.localeCompare(b.label, 'de');
    });
  for (const cand of conceptCandidates) {
    if (cand.conceptKey && !winningConceptSymbol.has(cand.conceptKey)) {
      winningConceptSymbol.set(cand.conceptKey, cand);
    }
  }

  const resolveSymbolById = (symbolId: string): SymbolItem | undefined => {
    const raw = symbolsById.get(symbolId);
    if (!raw) return undefined;
    if (raw.conceptKey && winningConceptSymbol.has(raw.conceptKey)) {
      return winningConceptSymbol.get(raw.conceptKey)!;
    }
    return raw;
  };

  const resolvePerson = (id: string, fallbackRole: PersonRole): ResolvedPerson => {
    const found = peopleById.get(id);
    if (found) return found;
    return {
      id: `deleted:${id}`,
      name: UNKNOWN_PERSON_LABEL,
      role: fallbackRole,
      photoUrl: null,
      colorHex: '#94a3b8',
      createdAt: '',
      isPlaceholder: true,
    };
  };

  const resolveSymbols = (refs: AssociationCard['symbols']): ProjectedSymbol[] =>
    refs
      .map((ref): ProjectedSymbol | null => {
        const sym = resolveSymbolById(ref.symbolId);
        if (!sym) return null;
        return ref.customLabel
          ? { role: ref.role, symbol: sym, customLabel: ref.customLabel }
          : { role: ref.role, symbol: sym };
      })
      .filter((x): x is ProjectedSymbol => x !== null);

  const sortedSpecialAppointments = plan.specialAppointments
    .slice()
    .sort((a, b) => (a.startTime ?? '').localeCompare(b.startTime ?? ''));

  const projectCard = (
    card: AssociationCard,
    slotStart?: string | null,
    slotEnd?: string | null,
    embeddedPairs?: Set<string>
  ): ProjectedCard => ({
    id: card.id,
    symbols: resolveSymbols(card.symbols),
    staff: card.staffIds.map((id) => resolvePerson(id, 'staff')),
    clients: card.clientIds.map((clientId) => {
      const embeddedAppointments: EmbeddedAppointment[] = sortedSpecialAppointments
        .filter(
          (appt) =>
            appt.clientIds.includes(clientId) &&
            classifyAppointmentOverlap(slotStart, slotEnd, appt.startTime, appt.endTime) ===
              'partial'
        )
        .map((appt) => {
          embeddedPairs?.add(`${appt.id}:${clientId}`);
          return {
            id: appt.id,
            startTime: appt.startTime,
            endTime: appt.endTime,
            label: appt.label,
            endsDay: appt.endsDay,
            symbols: resolveSymbols(appt.symbols),
          };
        });

      return {
        person: resolvePerson(clientId, 'client'),
        embeddedAppointments,
      };
    }),
    startTime: card.startTime,
    endTime: card.endTime,
    label: card.label,
    endsDay: card.endsDay,
  });

  const buildOverlappingAppointmentCards = (
    slotId: string,
    slotStart: string | null,
    slotEnd: string | null,
    embeddedPairs: Set<string>
  ): ProjectedCard[] => {
    if (!slotStart) return [];
    const extras: ProjectedCard[] = [];

    for (const appt of sortedSpecialAppointments) {
      const overlap = classifyAppointmentOverlap(
        slotStart,
        slotEnd,
        appt.startTime,
        appt.endTime
      );
      if (overlap === 'full') {
        extras.push({
          id: `appt-full:${slotId}:${appt.id}`,
          symbols: resolveSymbols(appt.symbols),
          staff: [],
          clients: appt.clientIds.map((cid) => ({
            person: resolvePerson(cid, 'client'),
            embeddedAppointments: [],
          })),
          startTime: appt.startTime,
          endTime: appt.endTime,
          label: appt.label,
          endsDay: appt.endsDay,
          isSpecialAppointment: true,
        });
      } else if (overlap === 'partial') {
        const unembeddedClientIds = appt.clientIds.filter(
          (cid) => !embeddedPairs.has(`${appt.id}:${cid}`)
        );
        if (unembeddedClientIds.length > 0) {
          extras.push({
            id: `appt-partial:${slotId}:${appt.id}`,
            symbols: resolveSymbols(appt.symbols),
            staff: [],
            clients: unembeddedClientIds.map((cid) => ({
              person: resolvePerson(cid, 'client'),
              embeddedAppointments: [],
            })),
            startTime: appt.startTime,
            endTime: appt.endTime,
            label: appt.label,
            endsDay: appt.endsDay,
            isSpecialAppointment: true,
          });
        }
      }
    }

    return extras;
  };

  const resolveSlotSubSteps = (
    slot: TemplateSlot,
    targetClientId: string | null
  ): ProjectedSubStep[] => {
    if (!effectiveShowSubSteps) return [];
    const overrides = plan.slotSubStepOverrides;
    const hasOverride =
      Boolean(overrides) && Object.prototype.hasOwnProperty.call(overrides, slot.id);
    const rawSteps = hasOverride
      ? (overrides![slot.id] ?? []).filter((s) => s.enabled !== false)
      : (slot.subSteps ?? []);

    const steps: ProjectedSubStep[] = [];
    for (const step of rawSteps) {
      const targets = step.targetClientIds ?? [];
      if (targets.length > 0 && (!targetClientId || !targets.includes(targetClientId))) {
        continue;
      }
      const sym = resolveSymbolById(step.symbolId);
      if (!sym) continue;
      steps.push({
        id: step.id,
        symbol: sym,
        label: step.label?.trim() || sym.label,
        ...(step.durationLabel?.trim() ? { durationLabel: step.durationLabel.trim() } : {}),
        ...(step.attachDailyFood ? { attachDailyFood: true } : {}),
      });
    }
    return steps;
  };

  if (selectedView.viewType === 'single_client') {
    const targetPerson = effectiveTargetClientId
      ? peopleById.get(effectiveTargetClientId)
      : undefined;
    const presentClients = plan.presentClientIds.map((id) => resolvePerson(id, 'client'));
    const presentStaff = plan.presentStaffIds.map((id) => resolvePerson(id, 'staff'));

    if (!effectiveTargetClientId || !targetPerson || targetPerson.role !== 'client') {
      return {
        mode: 'structured',
        display,
        view: selectedView,
        date,
        templateName: template.name,
        presentClients,
        presentStaff,
        slots: [],
        specialAppointments: [],
        targetClient: null,
        targetClientMissing: true,
        targetClientAbsent: false,
        effectiveShowSubSteps,
        updatedAt: plan.updatedAt,
        serverTimeIso,
      };
    }

    if (!plan.presentClientIds.includes(effectiveTargetClientId)) {
      return {
        mode: 'structured',
        display,
        view: selectedView,
        date,
        templateName: template.name,
        presentClients,
        presentStaff,
        slots: [],
        specialAppointments: [],
        targetClient: targetPerson,
        targetClientMissing: false,
        targetClientAbsent: true,
        effectiveShowSubSteps,
        updatedAt: plan.updatedAt,
        serverTimeIso,
      };
    }

    const clientAppointments = sortedSpecialAppointments.filter((a) =>
      a.clientIds.includes(effectiveTargetClientId)
    );

    const projectCardWithoutTargetClient = (
      card: AssociationCard,
      isSpecial = false
    ): ProjectedCard => ({
      id: card.id,
      symbols: resolveSymbols(card.symbols),
      staff: isSpecial ? [] : card.staffIds.map((id) => resolvePerson(id, 'staff')),
      clients: card.clientIds
        .filter((cid) => cid !== effectiveTargetClientId)
        .map((cid) => ({
          person: resolvePerson(cid, 'client'),
          embeddedAppointments: [],
        })),
      startTime: card.startTime,
      endTime: card.endTime,
      label: card.label,
      endsDay: card.endsDay,
      ...(isSpecial ? { isSpecialAppointment: true } : {}),
    });

    const singleClientSlots: ProjectedSlot[] = [];

    for (const slot of template.slots) {
      if (!selectedView.config.includedSections.includes(slot.section)) continue;
      if (
        slot.targetClientIds.length > 0 &&
        !slot.targetClientIds.includes(effectiveTargetClientId)
      ) {
        continue;
      }

      const isTimedChronology = slot.section !== 'plan_info' && Boolean(slot.startTime);
      if (
        isTimedChronology &&
        hasClientEndedDayBeforeSlot(slot, effectiveTargetClientId, clientAppointments)
      ) {
        continue;
      }

      const rawCards = plan.slotEntries[slot.id] ?? [];
      const subSteps = resolveSlotSubSteps(slot, effectiveTargetClientId);

      const fullApptCards: ProjectedCard[] = isTimedChronology
        ? clientAppointments
            .filter(
              (appt) =>
                classifyAppointmentOverlap(
                  slot.startTime,
                  slot.endTime,
                  appt.startTime,
                  appt.endTime
                ) === 'full'
            )
            .map((appt) => ({
              ...projectCardWithoutTargetClient(appt, true),
              id: `appt-full:${slot.id}:${appt.id}`,
            }))
        : [];

      if (slot.slotType === 'duty') {
        const duty = slot.dutyId ? dutiesById.get(slot.dutyId) : undefined;
        const effectiveSlot = duty ? { ...slot, title: duty.name } : slot;
        const fallbackSymbolId = duty?.symbolId ?? slot.fixedSymbolId;

        const matchingCards = rawCards.filter((c) =>
          c.clientIds.includes(effectiveTargetClientId)
        );
        if (matchingCards.length === 0) {
          continue;
        }

        const dutyCards: ProjectedCard[] = matchingCards.map((c) => {
          const symId =
            duty?.symbolId ??
            c.symbols.find((s) => s.role === 'primary')?.symbolId ??
            fallbackSymbolId;
          const resolvedSym = symId ? resolveSymbolById(symId) : undefined;
          return {
            id: c.id,
            symbols: resolvedSym ? [{ role: 'primary', symbol: resolvedSym }] : [],
            staff: [],
            clients: c.clientIds
              .filter((cid) => cid !== effectiveTargetClientId)
              .map((cid) => ({
                person: resolvePerson(cid, 'client'),
                embeddedAppointments: [],
              })),
            label: c.label,
          };
        });

        singleClientSlots.push({
          slot: effectiveSlot,
          cards: dutyCards,
          subSteps,
        });
        continue;
      }

      if (slot.slotType === 'meal') {
        const anchorId =
          slot.fixedSymbolId ??
          rawCards[0]?.symbols.find((s) => s.role === 'primary')?.symbolId ??
          null;
        const anchorSym = anchorId ? resolveSymbolById(anchorId) : undefined;
        const foodRefs = rawCards.flatMap((c) => c.symbols.filter((s) => s.role === 'food'));
        const mealSymbols: ProjectedSymbol[] = [
          ...(anchorSym ? [{ role: 'primary' as const, symbol: anchorSym }] : []),
          ...resolveSymbols(foodRefs),
        ];
        const mealCard: ProjectedCard = {
          id: rawCards[0]?.id ?? `meal:${slot.id}`,
          symbols: mealSymbols,
          staff: [],
          clients: [],
          label: rawCards[0]?.label,
        };
        singleClientSlots.push({
          slot,
          cards: [mealCard, ...fullApptCards],
          subSteps,
        });
        continue;
      }

      if (slot.slotType === 'simple_symbol') {
        let effectiveCards = rawCards;
        if (effectiveCards.length === 0 && slot.fillMode === 'fixed' && slot.fixedSymbolId) {
          effectiveCards = [
            {
              id: `fixed:${slot.id}`,
              symbols: [{ symbolId: slot.fixedSymbolId, role: 'primary' }],
              staffIds: [],
              clientIds: [],
            },
          ];
        }
        const simpleCards = effectiveCards
          .map((c) => ({
            id: c.id,
            symbols: resolveSymbols(c.symbols),
            staff: [],
            clients: [],
            label: c.label,
          }))
          .filter((c) => c.symbols.length > 0 || Boolean(c.label?.trim()));
        singleClientSlots.push({
          slot,
          cards: [...simpleCards, ...fullApptCards],
          subSteps,
        });
        continue;
      }

      let effectiveCards = rawCards;
      if (effectiveCards.length === 0 && slot.fillMode === 'fixed' && slot.fixedSymbolId) {
        effectiveCards = [
          {
            id: `fixed:${slot.id}`,
            symbols: [{ symbolId: slot.fixedSymbolId, role: 'primary' }],
            staffIds: [],
            clientIds: [],
          },
        ];
      }

      const clientGroupCards = effectiveCards
        .filter((c) => c.clientIds.includes(effectiveTargetClientId))
        .map((c) => projectCardWithoutTargetClient(c, false));

      const combinedCards = [...clientGroupCards, ...fullApptCards];
      singleClientSlots.push({
        slot,
        cards: combinedCards,
        subSteps,
        ...(combinedCards.length === 0 ? { isFreeTime: true } : {}),
      });
    }

    return {
      mode: 'structured',
      display,
      view: selectedView,
      date,
      templateName: template.name,
      presentClients,
      presentStaff,
      slots: singleClientSlots,
      specialAppointments: clientAppointments.map((a) =>
        projectCardWithoutTargetClient(a, true)
      ),
      targetClient: targetPerson,
      targetClientMissing: false,
      targetClientAbsent: false,
      effectiveShowSubSteps,
      updatedAt: plan.updatedAt,
      serverTimeIso,
    };
  }

  const projectedSlots: ProjectedSlot[] = template.slots
    .filter((slot) => selectedView.config.includedSections.includes(slot.section))
    .map((slot) => {
      const rawCards = plan.slotEntries[slot.id] ?? [];
      const embeddedPairs = new Set<string>();
      const allowOverlappingAppointments =
        slot.section !== 'plan_info' && Boolean(slot.startTime);
      const subSteps = resolveSlotSubSteps(slot, null);

      if (slot.slotType === 'meal') {
        const anchorId =
          slot.fixedSymbolId ??
          rawCards[0]?.symbols.find((s) => s.role === 'primary')?.symbolId ??
          null;
        const anchorSym = anchorId ? resolveSymbolById(anchorId) : undefined;
        const foodRefs = rawCards.flatMap((c) =>
          c.symbols.filter((s) => s.role === 'food')
        );
        const mealSymbols: ProjectedSymbol[] = [
          ...(anchorSym ? [{ role: 'primary' as const, symbol: anchorSym }] : []),
          ...resolveSymbols(foodRefs),
        ];
        const mealCard: ProjectedCard = {
          id: rawCards[0]?.id ?? `meal:${slot.id}`,
          symbols: mealSymbols,
          staff: [],
          clients: [],
          label: rawCards[0]?.label,
        };
        const apptExtras = allowOverlappingAppointments
          ? buildOverlappingAppointmentCards(
              slot.id,
              slot.startTime,
              slot.endTime,
              embeddedPairs
            )
          : [];
        return {
          slot,
          cards: [mealCard, ...apptExtras],
          subSteps,
        };
      }

      if (slot.slotType === 'duty') {
        const duty = slot.dutyId ? dutiesById.get(slot.dutyId) : undefined;
        const effectiveSlot = duty ? { ...slot, title: duty.name } : slot;
        const fallbackSymbolId = duty?.symbolId ?? slot.fixedSymbolId;

        const dutyCards: ProjectedCard[] = rawCards.map((c) => {
          const symId =
            duty?.symbolId ??
            c.symbols.find((s) => s.role === 'primary')?.symbolId ??
            fallbackSymbolId;
          const resolvedSym = symId ? resolveSymbolById(symId) : undefined;
          return {
            id: c.id,
            symbols: resolvedSym ? [{ role: 'primary', symbol: resolvedSym }] : [],
            staff: [],
            clients: c.clientIds.map((cid) => ({
              person: resolvePerson(cid, 'client'),
              embeddedAppointments: [],
            })),
            label: c.label,
          };
        });

        return {
          slot: effectiveSlot,
          cards: dutyCards,
          subSteps,
        };
      }

      if (slot.slotType === 'simple_symbol') {
        let effectiveCards = rawCards;
        if (effectiveCards.length === 0 && slot.fillMode === 'fixed' && slot.fixedSymbolId) {
          effectiveCards = [
            {
              id: `fixed:${slot.id}`,
              symbols: [{ symbolId: slot.fixedSymbolId, role: 'primary' }],
              staffIds: [],
              clientIds: [],
            },
          ];
        }

        const simpleCards = effectiveCards
          .map((c) => ({
            id: c.id,
            symbols: resolveSymbols(c.symbols),
            staff: [],
            clients: [],
            label: c.label,
          }))
          .filter((c) => c.symbols.length > 0 || Boolean(c.label?.trim()));
        const apptExtras = allowOverlappingAppointments
          ? buildOverlappingAppointmentCards(
              slot.id,
              slot.startTime,
              slot.endTime,
              embeddedPairs
            )
          : [];

        return {
          slot,
          cards: [...simpleCards, ...apptExtras],
          subSteps,
        };
      }

      let effectiveCards = rawCards;

      if (effectiveCards.length === 0 && slot.fillMode === 'fixed' && slot.fixedSymbolId) {
        effectiveCards = [
          {
            id: `fixed:${slot.id}`,
            symbols: [{ symbolId: slot.fixedSymbolId, role: 'primary' }],
            staffIds: [],
            clientIds: [],
          },
        ];
      }

      const visibleRegularCards = allowOverlappingAppointments
        ? effectiveCards.map((c) => ({
            ...c,
            clientIds: c.clientIds.filter(
              (cid) =>
                !hasClientEndedDayBeforeSlot(slot, cid, sortedSpecialAppointments)
            ),
          }))
        : effectiveCards;

      const projectedRegular = visibleRegularCards.map((c) =>
        projectCard(c, slot.startTime, slot.endTime, embeddedPairs)
      );
      const apptExtras = allowOverlappingAppointments
        ? buildOverlappingAppointmentCards(
            slot.id,
            slot.startTime,
            slot.endTime,
            embeddedPairs
          )
        : [];

      return {
        slot,
        cards: [...projectedRegular, ...apptExtras],
        subSteps,
      };
    });

  return {
    mode: 'structured',
    display,
    view: selectedView,
    date,
    templateName: template.name,
    presentClients: plan.presentClientIds.map((id) => resolvePerson(id, 'client')),
    presentStaff: plan.presentStaffIds.map((id) => resolvePerson(id, 'staff')),
    slots: projectedSlots,
    specialAppointments: sortedSpecialAppointments.map((a) => projectCard(a)),
    effectiveShowSubSteps,
    updatedAt: plan.updatedAt,
    serverTimeIso,
  };
}
