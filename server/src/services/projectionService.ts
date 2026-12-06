import {
  classifyAppointmentOverlap,
  hasClientEndedDayBeforeSlot,
  mergeSingleClientSubChronology,
  normalizeLanguageCode,
  resolveLocalizedSymbolLabel,
  resolveLocalizedText,
  type AssociationCard,
  type DailyPlan,
  type Display,
  type DisplayRenderPayload,
  type Duty,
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
  type TemplateView,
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
  mapDisplayRow,
  mapSymbolRow,
  mapViewRow,
  safeJsonParse,
} from './repository.js';

export { classifyAppointmentOverlap };

const UNKNOWN_PERSON_BY_LANG: Record<string, string> = {
  de: 'Unbekannte Person',
  en: 'Unknown person',
  tr: 'Bilinmeyen kişi',
  uk: 'Невідома особа',
  ru: 'Неизвестный человек',
  pl: 'Nieznana osoba',
  fr: 'Personne inconnue',
};

function resolveUnknownPersonLabel(lang: string): string {
  const norm = normalizeLanguageCode(lang);
  return UNKNOWN_PERSON_BY_LANG[norm] ?? UNKNOWN_PERSON_BY_LANG[norm.split('-')[0]] ?? UNKNOWN_PERSON_BY_LANG.de;
}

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

  const display = mapDisplayRow(displayRow);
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

  return buildDisplayPayloadForPlan(db, display, plan, date, now);
}

export function buildDisplayPayloadForPlan(
  db: AppDb,
  display: Display,
  plan: DailyPlan,
  date = plan.date,
  now = new Date()
): DisplayRenderPayload {
  const serverTimeIso = now.toISOString();
  const lang = normalizeLanguageCode(display.language);
  const unknownPersonLabel = resolveUnknownPersonLabel(lang);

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

  // 3. Resolve assigned TemplateView (optional per-template special view) or Model A Display base view
  const templateViews = db
    .select()
    .from(templateViewsTable)
    .where(eq(templateViewsTable.templateId, template.id))
    .all()
    .map(mapViewRow);

  let selectedView: TemplateView | undefined = display.activeOverrideViewId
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

  const usingTemplateAssignmentView = Boolean(selectedView);
  if (!selectedView) {
    selectedView = {
      id: `display-base:${display.id}`,
      templateId: template.id,
      name: display.name,
      viewType: display.viewType,
      targetClientId: display.targetClientId,
      isDefault: false,
      config: display.viewConfig,
    };
  }

  const effectiveTargetClientId = usingTemplateAssignmentView
    ? (assignment?.targetClientId ?? display.targetClientId ?? selectedView.targetClientId ?? null)
    : (display.targetClientId ?? null);

  const effectiveShowSubSteps = usingTemplateAssignmentView
    ? (assignment?.showSubStepsOverride ?? display.showSubStepsOverride ?? selectedView.config.showSubSteps)
    : (display.showSubStepsOverride ?? selectedView.config.showSubSteps);

  // 4. Build lookup maps (DSGVO Unknown Person, Duties, & conceptKey priority swap)
  const peopleById = new Map(
    listPeople(db, { includeAllEphemeral: true }).map((p) => [p.id, p])
  );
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
      name: unknownPersonLabel,
      role: fallbackRole,
      photoUrl: null,
      colorHex: '#94a3b8',
      presenceMode: 'regular',
      regularWeekdays: null,
      plannedAbsences: [],
      validForDate: null,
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

  const localizeSlot = (slot: TemplateSlot, duty?: Duty): TemplateSlot => ({
    ...slot,
    title: duty
      ? resolveLocalizedText(duty.name, duty.nameTranslations, lang)
      : resolveLocalizedText(slot.title, slot.titleTranslations, lang),
  });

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
      const rawSym = symbolsById.get(step.symbolId);
      const sym = resolveSymbolById(step.symbolId);
      if (!sym) continue;

      const trimmedLabel = step.label?.trim();
      const explicitTranslation =
        lang !== 'de' && step.labelTranslations
          ? resolveLocalizedText('', step.labelTranslations, lang)
          : '';
      let resolvedLabel: string;
      if (explicitTranslation) {
        resolvedLabel = explicitTranslation;
      } else if (!trimmedLabel || (rawSym && trimmedLabel === rawSym.label)) {
        resolvedLabel = resolveLocalizedSymbolLabel(sym, lang);
      } else {
        resolvedLabel = trimmedLabel;
      }

      steps.push({
        id: step.id,
        symbol: sym,
        label: resolvedLabel,
        ...(step.durationLabel?.trim() ? { durationLabel: step.durationLabel.trim() } : {}),
        ...(step.attachDailyFood ? { attachDailyFood: true } : {}),
      });
    }
    return steps;
  };

  const includedSlotIds = selectedView.config.includedSlotIds ?? [];
  const focusSlotId = selectedView.config.focusSlotId ?? null;

  const isSlotIncludedByView = (slot: TemplateSlot): boolean => {
    if (selectedView!.viewType === 'current_item_focus' && focusSlotId) {
      return slot.id === focusSlotId || selectedView!.config.includedSections.includes(slot.section);
    }
    if (includedSlotIds.length > 0) {
      return includedSlotIds.includes(slot.id);
    }
    return selectedView!.config.includedSections.includes(slot.section);
  };

  const shouldUseClientFilter =
    selectedView.viewType === 'single_client' ||
    (selectedView.viewType === 'current_item_focus' && effectiveTargetClientId !== null);

  if (shouldUseClientFilter) {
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
      if (!isSlotIncludedByView(slot)) continue;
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
        const effectiveSlot = localizeSlot(slot, duty);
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

      const localizedSlot = localizeSlot(slot);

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
          slot: localizedSlot,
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
          slot: localizedSlot,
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
        slot: localizedSlot,
        cards: combinedCards,
        subSteps,
        ...(combinedCards.length === 0 ? { isFreeTime: true } : {}),
      });
    }

    const mergedClientSlots = mergeSingleClientSubChronology(singleClientSlots);

    return {
      mode: 'structured',
      display,
      view: selectedView,
      date,
      templateName: template.name,
      presentClients,
      presentStaff,
      slots: mergedClientSlots,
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

  const rawProjectedSlots: ProjectedSlot[] = template.slots
    .filter((slot) => isSlotIncludedByView(slot))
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
          slot: localizeSlot(slot),
          cards: [mealCard, ...apptExtras],
          subSteps,
        };
      }

      if (slot.slotType === 'duty') {
        const duty = slot.dutyId ? dutiesById.get(slot.dutyId) : undefined;
        const effectiveSlot = localizeSlot(slot, duty);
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
          slot: localizeSlot(slot),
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
        slot: localizeSlot(slot),
        cards: [...projectedRegular, ...apptExtras],
        subSteps,
      };
    });

  // Sort chronology & sub_chronology together chronologically when sub_chronology is included
  const chronoGroup = rawProjectedSlots
    .filter((s) => s.slot.section !== 'plan_info')
    .sort((a, b) => {
      if (a.slot.startTime && b.slot.startTime) {
        const diff = a.slot.startTime.localeCompare(b.slot.startTime);
        if (diff !== 0) return diff;
      } else if (Boolean(a.slot.startTime) !== Boolean(b.slot.startTime)) {
        return a.slot.startTime ? -1 : 1;
      }
      return a.slot.sortOrder - b.slot.sortOrder;
    });
  const planInfoGroup = rawProjectedSlots.filter((s) => s.slot.section === 'plan_info');
  const projectedSlots = [...chronoGroup, ...planInfoGroup];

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
