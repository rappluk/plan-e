import {
  classifyAppointmentOverlap,
  deriveCompositionCapabilities,
  hasClientEndedDayBeforeSlot,
  isDataBearingBlockKind,
  isNoteSymbolRef,
  normalizeLanguageCode,
  resolveEffectiveViewComposition,
  resolveLocalizedText,
  type AssociationCard,
  type ComposableViewSpec,
  type DailyPlan,
  type Display,
  type DisplayRenderPayload,
  type Duty,
  type EmbeddedAppointment,
  type OverrideCanvasItem,
  type PersonRole,
  type ProjectedCard,
  type ProjectedSlot,
  type ProjectedSymbol,
  type ResolvedPerson,
  type SymbolItem,
  type TemplateSlot,
  type TemplateView,
  type ViewEntryKind,
  type ViewLayoutBlock,
} from '@plan-e/shared';
import { and, eq, inArray } from 'drizzle-orm';
import type { AppDb } from '../db/index.js';
import {
  displayOverridesTable,
  displaysTable,
  displayViewAssignmentsTable,
  symbolsTable,
} from '../db/schema.js';
import { listDuties } from './dutyService.js';
import {
  getDailyPlan,
  getLocalTodayDate,
  getSavedViewById,
  listPeople,
  mapDisplayRow,
  mapSymbolRow,
  safeJsonParse,
} from './repository.js';
import type { TemplateFileStore } from './templateFileStore.js';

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
  return (
    UNKNOWN_PERSON_BY_LANG[norm] ??
    UNKNOWN_PERSON_BY_LANG[norm.split('-')[0]] ??
    UNKNOWN_PERSON_BY_LANG.de
  );
}

function resolveStaticSymbols(
  db: AppDb,
  composition: ComposableViewSpec
): Record<string, ProjectedSymbol> {
  const neededIds = new Set<string>();
  for (const block of composition.blocks) {
    if (block.presentation.symbolId) {
      neededIds.add(block.presentation.symbolId);
    }
    if (Array.isArray(block.presentation.staticItems)) {
      for (const item of block.presentation.staticItems) {
        if (item.symbolId) {
          neededIds.add(item.symbolId);
        }
      }
    }
  }
  if (neededIds.size === 0) return {};

  const rows = db
    .select()
    .from(symbolsTable)
    .where(inArray(symbolsTable.id, Array.from(neededIds)))
    .all();

  const result: Record<string, ProjectedSymbol> = {};
  for (const row of rows) {
    const sym = mapSymbolRow(row);
    result[sym.id] = {
      kind: 'symbol',
      role: 'primary',
      symbol: sym,
    };
  }
  return result;
}

function resolveDisplayBaseView(
  db: AppDb,
  display: Display,
  templateId: string
): TemplateView {
  if (display.linkedViewId) {
    const preset = getSavedViewById(db, display.linkedViewId);
    if (preset) {
      return {
        id: `saved-view:${preset.id}`,
        templateId,
        name: preset.name,
        viewType: preset.viewType,
        isDefault: false,
        config: preset.config,
      };
    }
  }

  return {
    id: `display-base:${display.id}`,
    templateId,
    name: display.name,
    viewType: display.viewType,
    isDefault: false,
    config: display.viewConfig,
  };
}

function buildUnplannedOrAlwaysOnPayload(
  db: AppDb,
  display: Display,
  date: string,
  serverTimeIso: string
): DisplayRenderPayload {
  const effectiveView = resolveDisplayBaseView(db, display, 'unplanned');
  const effectiveComposition = resolveEffectiveViewComposition(
    effectiveView.viewType,
    effectiveView.config
  );
  const caps = deriveCompositionCapabilities(effectiveComposition);

  if (caps.hasAlwaysOnBlocks) {
    return {
      mode: 'structured',
      display,
      view: {
        ...effectiveView,
        config: {
          ...effectiveView.config,
          composition: effectiveComposition,
        },
      },
      date,
      templateName: '',
      presentClients: [],
      presentStaff: [],
      slots: [],
      specialAppointments: [],
      targetClient: null,
      targetClientMissing: false,
      targetClientAbsent: false,
      isUnplanned: true,
      staticSymbols: resolveStaticSymbols(db, effectiveComposition),
      updatedAt: serverTimeIso,
      serverTimeIso,
    };
  }

  return {
    mode: 'unplanned',
    display,
    date,
    serverTimeIso,
  };
}

export function buildDisplayPayload(
  db: AppDb,
  templateFileStore: TemplateFileStore,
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
    return buildUnplannedOrAlwaysOnPayload(db, display, date, serverTimeIso);
  }

  return buildDisplayPayloadForPlan(db, templateFileStore, display, plan, date, now);
}

export interface BuildDisplayPayloadOptions {
  ignoreDisplayAssignments?: boolean;
  overrideTargetClientId?: boolean;
}

export function buildDisplayPayloadForPlan(
  db: AppDb,
  templateFileStore: TemplateFileStore,
  display: Display,
  plan: DailyPlan,
  date = plan.date,
  now = new Date(),
  options?: BuildDisplayPayloadOptions
): DisplayRenderPayload {
  const serverTimeIso = now.toISOString();
  const lang = normalizeLanguageCode(display.language);
  const unknownPersonLabel = resolveUnknownPersonLabel(lang);

  const templateWithViews = templateFileStore.getTemplateWithViews(plan.templateId);
  if (!templateWithViews) {
    return buildUnplannedOrAlwaysOnPayload(db, display, date, serverTimeIso);
  }

  const { template, views: templateViews } = templateWithViews;

  // 3. Resolve active view:
  //    (1) Explicit display_view_assignments template override (or activeOverrideViewId)
  //    (2) Linked SavedViewPreset from saved_views via display.linkedViewId
  //    (3) Display fallback viewConfig
  let selectedView: TemplateView | undefined =
    !options?.ignoreDisplayAssignments && display.activeOverrideViewId
      ? templateViews.find((v) => v.id === display.activeOverrideViewId)
      : undefined;

  const assignment = !options?.ignoreDisplayAssignments
    ? db
        .select()
        .from(displayViewAssignmentsTable)
        .where(
          and(
            eq(displayViewAssignmentsTable.displayId, display.id),
            eq(displayViewAssignmentsTable.templateId, template.id)
          )
        )
        .get()
    : undefined;

  if (!selectedView && assignment) {
    selectedView = templateViews.find((v) => v.id === assignment.viewId);
  }

  const usingTemplateAssignmentView = Boolean(selectedView);
  if (!selectedView) {
    selectedView = resolveDisplayBaseView(db, display, template.id);
  }

  const effectiveTargetClientId = options?.overrideTargetClientId
    ? (display.targetClientId ?? null)
    : usingTemplateAssignmentView
      ? (assignment?.targetClientId ?? display.targetClientId ?? null)
      : (display.targetClientId ?? null);

  // 4. Build lookup maps (DSGVO Unknown Person, Duties, & Symbols)
  const peopleById = new Map(
    listPeople(db, { includeAllEphemeral: true }).map((p) => [p.id, p])
  );
  const dutiesById = new Map(listDuties(db).map((d) => [d.id, d]));
  const allSymbolRows = db.select().from(symbolsTable).all().map(mapSymbolRow);
  const symbolsById = new Map<string, SymbolItem>(
    allSymbolRows.map((s) => [s.id, s])
  );

  const resolveSymbolById = (symbolId: string): SymbolItem | undefined => {
    return symbolsById.get(symbolId);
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
        if (isNoteSymbolRef(ref)) {
          const noteText = ref.noteText?.trim();
          if (!noteText) return null;
          return { kind: 'note', role: ref.role, noteText };
        }
        if (!ref.symbolId) return null;
        const sym = resolveSymbolById(ref.symbolId);
        if (!sym) return null;
        return ref.customLabel
          ? { kind: 'symbol', role: ref.role, symbol: sym, customLabel: ref.customLabel }
          : { kind: 'symbol', role: ref.role, symbol: sym };
      })
      .filter((x): x is ProjectedSymbol => x !== null);

  const filterCardSymbolsForSlot = (
    slot: TemplateSlot,
    refs: AssociationCard['symbols']
  ): AssociationCard['symbols'] =>
    slot.slotType === 'activity' && !slot.allowAlternative
      ? refs.filter((s) => s.role !== 'alternative')
      : refs;

  const localizeSlot = (slot: TemplateSlot, duty?: Duty): TemplateSlot => {
    const origTitle = duty ? duty.name : slot.title;
    const mergedTranslations: Record<string, string> = {
      ...(slot.titleTranslations ?? {}),
      ...(duty?.nameTranslations ?? {}),
    };
    if (origTitle.trim() && !mergedTranslations.de) {
      mergedTranslations.de = origTitle;
    }
    if (slot.title.trim() && slot.title.trim() !== origTitle.trim()) {
      mergedTranslations._orig = slot.title;
    }
    return {
      ...slot,
      title: duty
        ? resolveLocalizedText(duty.name, duty.nameTranslations, lang)
        : resolveLocalizedText(slot.title, slot.titleTranslations, lang),
      titleTranslations: mergedTranslations,
    };
  };

  const sortedSpecialAppointments = plan.specialAppointments
    .slice()
    .sort((a, b) => (a.startTime ?? '').localeCompare(b.startTime ?? ''));

  const projectCard = (
    card: AssociationCard,
    slot?: TemplateSlot,
    embeddedPairs?: Set<string>
  ): ProjectedCard => {
    const refs = slot ? filterCardSymbolsForSlot(slot, card.symbols) : card.symbols;
    const slotStart = slot?.startTime;
    const slotEnd = slot?.endTime;
    return {
      id: card.id,
      symbols: resolveSymbols(refs),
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
    };
  };

  const sortProjectedSlots = (rawSlots: ProjectedSlot[]): ProjectedSlot[] => {
    const chronoGroup = rawSlots
      .filter((s) => s.slot.section === 'chronology')
      .sort((a, b) => {
        if (a.slot.startTime && b.slot.startTime) {
          const diff = a.slot.startTime.localeCompare(b.slot.startTime);
          if (diff !== 0) return diff;
        } else if (Boolean(a.slot.startTime) !== Boolean(b.slot.startTime)) {
          return a.slot.startTime ? -1 : 1;
        }
        return a.slot.sortOrder - b.slot.sortOrder;
      });
    const planInfoGroup = rawSlots.filter((s) => s.slot.section === 'plan_info');
    return [...chronoGroup, ...planInfoGroup];
  };

  const rawEffectiveComposition = resolveEffectiveViewComposition(
    selectedView.viewType,
    selectedView.config
  );
  const legacyFocusSlotId =
    !selectedView.config.composition &&
    selectedView.viewType === 'current_item_focus'
      ? (selectedView.config.focusSlotId ?? null)
      : null;

  // Preserve legacy current_item_focus behavior when a targetClientId is assigned
  const effectiveComposition: ComposableViewSpec =
    !selectedView.config.composition &&
    selectedView.viewType === 'current_item_focus' &&
    effectiveTargetClientId !== null
      ? {
          ...rawEffectiveComposition,
          blocks: rawEffectiveComposition.blocks.map((b) => ({
            ...b,
            filter: { ...b.filter, clientScope: 'display_target' as const },
          })),
        }
      : rawEffectiveComposition;

  const staticSymbols = resolveStaticSymbols(db, effectiveComposition);
  const caps = deriveCompositionCapabilities(effectiveComposition);
  const contentBlocks = effectiveComposition.blocks.filter((b) =>
    isDataBearingBlockKind(b.kind)
  );
  const clientBearingBlocks = contentBlocks.filter(
    (b) => b.kind !== 'staff_roster'
  );
  const scheduleBlocks = contentBlocks.filter(
    (b) => b.kind === 'schedule_window' || b.kind === 'slot_cards'
  );
  const hasClientFocusBlock = contentBlocks.some(
    (b) => b.kind === 'client_focus_card'
  );
  const hasAllClientsBlock = clientBearingBlocks.some(
    (b) => b.filter.clientScope === 'all_clients'
  );
  const hasDisplayTargetBlock = clientBearingBlocks.some(
    (b) => b.filter.clientScope === 'display_target'
  );
  const hasClientSubsetBlock = caps.usesClientSubset;
  const allHideStaff = contentBlocks.length === 0 || caps.hidesAllStaff;
  const anyIncludesAppointments = clientBearingBlocks.some((b) =>
    b.filter.entryKinds.includes('appointments')
  );
  const subsetSet = new Set(display.clientSubsetIds ?? []);

  const SLOT_TYPE_TO_ENTRY_KIND: Record<TemplateSlot['slotType'], ViewEntryKind> = {
    meal: 'meals',
    activity: 'activities',
    duty: 'duties',
    info: 'infos',
  };

  const doesBlockMatchSlot = (
    block: ViewLayoutBlock,
    slot: TemplateSlot
  ): boolean => {
    if (legacyFocusSlotId && slot.id === legacyFocusSlotId) {
      return true;
    }
    if (!block.filter.sections.includes(slot.section)) return false;
    if (
      block.filter.slotTypes.length > 0 &&
      !block.filter.slotTypes.includes(slot.slotType)
    ) {
      return false;
    }
    if (!block.filter.entryKinds.includes(SLOT_TYPE_TO_ENTRY_KIND[slot.slotType])) {
      return false;
    }
    const slotIds = block.filter.slotIds;
    const slotTitlesLower = block.filter.slotTitles
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    if (slotIds.length > 0 || slotTitlesLower.length > 0) {
      const duty = slot.dutyId ? dutiesById.get(slot.dutyId) : undefined;
      const candidateTitles = [
        slot.title,
        duty?.name ?? '',
        ...Object.values(slot.titleTranslations ?? {}),
        ...Object.values(duty?.nameTranslations ?? {}),
        duty
          ? resolveLocalizedText(duty.name, duty.nameTranslations, lang)
          : resolveLocalizedText(slot.title, slot.titleTranslations, lang),
      ]
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);
      if (
        !slotIds.includes(slot.id) &&
        !candidateTitles.some((t) => slotTitlesLower.includes(t))
      ) {
        return false;
      }
    }
    const filterTagsLower = new Set(
      (block.filter.tags ?? [])
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean)
    );
    if (filterTagsLower.size > 0) {
      const slotTagsLower = (slot.tags ?? [])
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);
      if (!slotTagsLower.some((t) => filterTagsLower.has(t))) {
        return false;
      }
    }
    return true;
  };

    const projectStandardSlot = (
      slot: TemplateSlot,
      includeAppointments: boolean,
      stripClients: boolean,
      stripStaff: boolean,
      appointmentSource: AssociationCard[] = sortedSpecialAppointments
    ): ProjectedSlot => {
      const rawCards = plan.slotEntries[slot.id] ?? [];
      const embeddedPairs = new Set<string>();
      const allowOverlappingAppointments =
        includeAppointments && slot.section !== 'plan_info' && Boolean(slot.startTime);

      const finalizeCard = (card: ProjectedCard): ProjectedCard => ({
        ...card,
        staff: stripStaff ? [] : card.staff,
        clients: stripClients
          ? []
          : includeAppointments
            ? card.clients
            : card.clients.map((m) => ({ ...m, embeddedAppointments: [] })),
      });

      const buildAnonApptExtras = (): ProjectedCard[] => {
        if (!allowOverlappingAppointments || !slot.startTime) return [];
        const extras: ProjectedCard[] = [];
        for (const appt of appointmentSource) {
          const overlap = classifyAppointmentOverlap(
            slot.startTime,
            slot.endTime,
            appt.startTime,
            appt.endTime
          );
          if (overlap === 'full') {
            extras.push({
              id: `appt-full:${slot.id}:${appt.id}`,
              symbols: resolveSymbols(appt.symbols),
              staff: [],
              clients: stripClients
                ? []
                : appt.clientIds.map((cid) => ({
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
            const unembeddedClientIds = stripClients
              ? appt.clientIds
              : appt.clientIds.filter(
                  (cid) => !embeddedPairs.has(`${appt.id}:${cid}`)
                );
            if (unembeddedClientIds.length > 0) {
              extras.push({
                id: `appt-partial:${slot.id}:${appt.id}`,
                symbols: resolveSymbols(appt.symbols),
                staff: [],
                clients: stripClients
                  ? []
                  : unembeddedClientIds.map((cid) => ({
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

      if (slot.slotType === 'meal') {
        const anchorId =
          slot.fixedSymbolId ??
          rawCards[0]?.symbols.find((s) => s.role === 'primary' && s.symbolId)?.symbolId ??
          null;
        const anchorSym = anchorId ? resolveSymbolById(anchorId) : undefined;
        const foodRefs = rawCards.flatMap((c) =>
          c.symbols.filter((s) => s.role === 'food')
        );
        const mealSymbols: ProjectedSymbol[] = [
          ...(anchorSym
            ? [{ kind: 'symbol' as const, role: 'primary' as const, symbol: anchorSym }]
            : []),
          ...resolveSymbols(foodRefs),
        ];
        const mealCard: ProjectedCard = {
          id: rawCards[0]?.id ?? `meal:${slot.id}`,
          symbols: mealSymbols,
          staff: [],
          clients: [],
          label: rawCards[0]?.label,
        };
        return {
          slot: localizeSlot(slot),
          cards: [mealCard, ...buildAnonApptExtras()].map(finalizeCard),
        };
      }

      if (slot.slotType === 'duty') {
        const duty = slot.dutyId ? dutiesById.get(slot.dutyId) : undefined;
        const effectiveSlot = localizeSlot(slot, duty);
        const fallbackSymbolId = duty?.symbolId ?? slot.fixedSymbolId;
        const dutyTitleOverride = duty?.name?.trim()
          ? effectiveSlot.title
          : undefined;
        const dutyCards: ProjectedCard[] = rawCards.map((c) => {
          const symId =
            duty?.symbolId ??
            c.symbols.find((s) => s.role === 'primary' && s.symbolId)?.symbolId ??
            fallbackSymbolId;
          const resolvedSym = symId ? resolveSymbolById(symId) : undefined;
          return finalizeCard({
            id: c.id,
            symbols: resolvedSym
              ? [
                  {
                    kind: 'symbol',
                    role: 'primary',
                    symbol: resolvedSym,
                    ...(dutyTitleOverride ? { customLabel: dutyTitleOverride } : {}),
                  },
                ]
              : [],
            staff: [],
            clients: stripClients
              ? []
              : c.clientIds.map((cid) => ({
                  person: resolvePerson(cid, 'client'),
                  embeddedAppointments: [],
                })),
            label: c.label,
          });
        });
        return { slot: effectiveSlot, cards: dutyCards };
      }

      if (slot.slotType === 'info') {
        let effectiveCards = rawCards;
        if (
          effectiveCards.length === 0 &&
          slot.fillMode === 'fixed' &&
          slot.fixedSymbolId
        ) {
          effectiveCards = [
            {
              id: `fixed:${slot.id}`,
              symbols: [{ symbolId: slot.fixedSymbolId, role: 'primary' }],
              staffIds: [],
              clientIds: [],
            },
          ];
        }
        const infoCards = effectiveCards
          .map((c) =>
            finalizeCard({
              id: c.id,
              symbols: resolveSymbols(c.symbols),
              staff: [],
              clients: [],
              label: c.label,
            })
          )
          .filter((c) => c.symbols.length > 0 || Boolean(c.label?.trim()));
        return {
          slot: localizeSlot(slot),
          cards: [...infoCards, ...buildAnonApptExtras()].map(finalizeCard),
        };
      }

      // 'activity' slot
      let effectiveCards = rawCards;
      if (
        effectiveCards.length === 0 &&
        slot.fillMode === 'fixed' &&
        slot.fixedSymbolId
      ) {
        effectiveCards = [
          {
            id: `fixed:${slot.id}`,
            symbols: [{ symbolId: slot.fixedSymbolId, role: 'primary' }],
            staffIds: [],
            clientIds: [],
          },
        ];
      }

      const visibleRegularCards =
        !stripClients && slot.section !== 'plan_info' && Boolean(slot.startTime)
          ? effectiveCards.map((c) => ({
              ...c,
              clientIds: c.clientIds.filter(
                (cid) => !hasClientEndedDayBeforeSlot(slot, cid, appointmentSource)
              ),
            }))
          : effectiveCards;

      const projectedRegular = visibleRegularCards.map((c) => {
        if (stripClients || !includeAppointments) {
          const refs = filterCardSymbolsForSlot(slot, c.symbols);
          return finalizeCard({
            id: c.id,
            symbols: resolveSymbols(refs),
            staff: stripStaff ? [] : c.staffIds.map((id) => resolvePerson(id, 'staff')),
            clients: stripClients
              ? []
              : c.clientIds.map((cid) => ({
                  person: resolvePerson(cid, 'client'),
                  embeddedAppointments: [],
                })),
            startTime: c.startTime,
            endTime: c.endTime,
            label: c.label,
            endsDay: c.endsDay,
          });
        }
        return finalizeCard(projectCard(c, slot, embeddedPairs));
      });

      return {
        slot: localizeSlot(slot),
        cards: [...projectedRegular, ...buildAnonApptExtras()].map(finalizeCard),
      };
    };

    const presentStaff = allHideStaff
      ? []
      : plan.presentStaffIds.map((id) => resolvePerson(id, 'staff'));

    // Case A — Pure Anonymous or Pure Static (no client-bearing blocks, or all client-bearing blocks use `hide_clients`)
    if (clientBearingBlocks.length === 0 || caps.isPureAnonymous) {
      const rawSlots: ProjectedSlot[] = [];
      for (const slot of template.slots) {
        const matchingBlocks = scheduleBlocks.filter((b) =>
          doesBlockMatchSlot(b, slot)
        );
        if (matchingBlocks.length === 0) continue;
        const includeAppts = matchingBlocks.some((b) =>
          b.filter.entryKinds.includes('appointments')
        );
        const stripStaff =
          allHideStaff ||
          matchingBlocks.every((b) => b.filter.staffScope === 'hide');
        rawSlots.push(
          projectStandardSlot(slot, includeAppts, true, stripStaff)
        );
      }

      const anonymousAppointments: ProjectedCard[] =
        clientBearingBlocks.length > 0 && anyIncludesAppointments
          ? sortedSpecialAppointments.map((a) => ({
              ...projectCard(a),
              staff: allHideStaff
                ? []
                : a.staffIds.map((id) => resolvePerson(id, 'staff')),
              clients: [],
            }))
          : [];

      return {
        mode: 'structured',
        display,
        view: selectedView,
        date,
        templateName: template.name,
        presentClients: [],
        presentStaff,
        slots: sortProjectedSlots(rawSlots),
        specialAppointments: anonymousAppointments,
        targetClient: null,
        targetClientMissing: false,
        targetClientAbsent: false,
        isUnplanned: false,
        staticSymbols,
        updatedAt: plan.updatedAt,
        serverTimeIso,
      };
    }

    // Case B — Target-Client Only (at least one `display_target` block AND no `all_clients` or `client_subset`)
    if (hasDisplayTargetBlock && !hasAllClientsBlock && !hasClientSubsetBlock) {
      const targetPerson = effectiveTargetClientId
        ? peopleById.get(effectiveTargetClientId)
        : undefined;

      if (!effectiveTargetClientId || !targetPerson || targetPerson.role !== 'client') {
        return {
          mode: 'structured',
          display,
          view: selectedView,
          date,
          templateName: template.name,
          presentClients: [],
          presentStaff,
          slots: [],
          specialAppointments: [],
          targetClient: null,
          targetClientMissing: true,
          targetClientAbsent: false,
          isUnplanned: false,
          staticSymbols,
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
          presentClients: [],
          presentStaff,
          slots: [],
          specialAppointments: [],
          targetClient: targetPerson,
          targetClientMissing: false,
          targetClientAbsent: true,
          isUnplanned: false,
          staticSymbols,
          updatedAt: plan.updatedAt,
          serverTimeIso,
        };
      }

      const clientAppointments = sortedSpecialAppointments.filter((a) =>
        a.clientIds.includes(effectiveTargetClientId)
      );

      const projectCardWithoutTargetClient = (
        card: AssociationCard,
        slot?: TemplateSlot,
        isSpecial = false,
        stripStaff = false
      ): ProjectedCard => {
        const refs = slot ? filterCardSymbolsForSlot(slot, card.symbols) : card.symbols;
        return {
          id: card.id,
          symbols: resolveSymbols(refs),
          staff:
            isSpecial || stripStaff
              ? []
              : card.staffIds.map((id) => resolvePerson(id, 'staff')),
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
        };
      };

      const targetSlots: ProjectedSlot[] = [];
      for (const slot of template.slots) {
        const matchingBlocks = scheduleBlocks.filter((b) =>
          doesBlockMatchSlot(b, slot)
        );
        const includeDutyForFocus =
          matchingBlocks.length === 0 &&
          hasClientFocusBlock &&
          slot.slotType === 'duty';
        if (matchingBlocks.length === 0 && !includeDutyForFocus) continue;

        const hasTargetMatch =
          includeDutyForFocus ||
          matchingBlocks.some((b) => b.filter.clientScope === 'display_target');
        const includeAppts = matchingBlocks.some((b) =>
          b.filter.entryKinds.includes('appointments')
        );
        const stripStaff =
          allHideStaff ||
          (matchingBlocks.length > 0 &&
            matchingBlocks.every((b) => b.filter.staffScope === 'hide'));

        if (!hasTargetMatch) {
          // Matched exclusively by `hide_clients` block(s) -> never leak other residents
          targetSlots.push(
            projectStandardSlot(
              slot,
              includeAppts,
              true,
              stripStaff,
              clientAppointments
            )
          );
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
        const fullApptCards: ProjectedCard[] =
          isTimedChronology && includeAppts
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
                  ...projectCardWithoutTargetClient(appt, undefined, true, stripStaff),
                  id: `appt-full:${slot.id}:${appt.id}`,
                }))
            : [];

        if (slot.slotType === 'duty') {
          const duty = slot.dutyId ? dutiesById.get(slot.dutyId) : undefined;
          const effectiveSlot = localizeSlot(slot, duty);
          const fallbackSymbolId = duty?.symbolId ?? slot.fixedSymbolId;
          const dutyTitleOverride = duty?.name?.trim()
            ? effectiveSlot.title
            : undefined;

          const matchingCards = rawCards.filter((c) =>
            c.clientIds.includes(effectiveTargetClientId)
          );
          if (matchingCards.length === 0) {
            continue;
          }

          const dutyCards: ProjectedCard[] = matchingCards.map((c) => {
            const symId =
              duty?.symbolId ??
              c.symbols.find((s) => s.role === 'primary' && s.symbolId)?.symbolId ??
              fallbackSymbolId;
            const resolvedSym = symId ? resolveSymbolById(symId) : undefined;
            return {
              id: c.id,
              symbols: resolvedSym
                ? [
                    {
                      kind: 'symbol',
                      role: 'primary',
                      symbol: resolvedSym,
                      ...(dutyTitleOverride ? { customLabel: dutyTitleOverride } : {}),
                    },
                  ]
                : [],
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
          targetSlots.push({ slot: effectiveSlot, cards: dutyCards });
          continue;
        }

        const localizedSlot = localizeSlot(slot);

        if (slot.slotType === 'meal') {
          const anchorId =
            slot.fixedSymbolId ??
            rawCards[0]?.symbols.find((s) => s.role === 'primary' && s.symbolId)
              ?.symbolId ??
            null;
          const anchorSym = anchorId ? resolveSymbolById(anchorId) : undefined;
          const foodRefs = rawCards.flatMap((c) =>
            c.symbols.filter((s) => s.role === 'food')
          );
          const mealSymbols: ProjectedSymbol[] = [
            ...(anchorSym
              ? [{ kind: 'symbol' as const, role: 'primary' as const, symbol: anchorSym }]
              : []),
            ...resolveSymbols(foodRefs),
          ];
          const mealCard: ProjectedCard = {
            id: rawCards[0]?.id ?? `meal:${slot.id}`,
            symbols: mealSymbols,
            staff: [],
            clients: [],
            label: rawCards[0]?.label,
          };
          targetSlots.push({
            slot: localizedSlot,
            cards: [mealCard, ...fullApptCards],
          });
          continue;
        }

        if (slot.slotType === 'info') {
          let effectiveCards = rawCards;
          if (
            effectiveCards.length === 0 &&
            slot.fillMode === 'fixed' &&
            slot.fixedSymbolId
          ) {
            effectiveCards = [
              {
                id: `fixed:${slot.id}`,
                symbols: [{ symbolId: slot.fixedSymbolId, role: 'primary' }],
                staffIds: [],
                clientIds: [],
              },
            ];
          }
          const infoCards = effectiveCards
            .map((c) => ({
              id: c.id,
              symbols: resolveSymbols(c.symbols),
              staff: [],
              clients: [],
              label: c.label,
            }))
            .filter((c) => c.symbols.length > 0 || Boolean(c.label?.trim()));
          targetSlots.push({
            slot: localizedSlot,
            cards: [...infoCards, ...fullApptCards],
          });
          continue;
        }

        // 'activity' slot
        let effectiveCards = rawCards;
        if (
          effectiveCards.length === 0 &&
          slot.fillMode === 'fixed' &&
          slot.fixedSymbolId
        ) {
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
          .map((c) => projectCardWithoutTargetClient(c, slot, false, stripStaff));

        const combinedCards = [...clientGroupCards, ...fullApptCards];
        targetSlots.push({
          slot: localizedSlot,
          cards: combinedCards,
          ...(combinedCards.length === 0 ? { isFreeTime: true } : {}),
        });
      }

      const displayTargetWantsAppts = contentBlocks.some(
        (b) =>
          b.filter.clientScope === 'display_target' &&
          b.filter.entryKinds.includes('appointments')
      );

      const targetSpecialAppointments: ProjectedCard[] = anyIncludesAppointments
        ? clientAppointments.map((a) => {
            const card = projectCardWithoutTargetClient(a, undefined, true, allHideStaff);
            return displayTargetWantsAppts ? card : { ...card, clients: [] };
          })
        : [];

      return {
        mode: 'structured',
        display,
        view: selectedView,
        date,
        templateName: template.name,
        presentClients: [targetPerson],
        presentStaff,
        slots: sortProjectedSlots(targetSlots),
        specialAppointments: targetSpecialAppointments,
        targetClient: targetPerson,
        targetClientMissing: false,
        targetClientAbsent: false,
        isUnplanned: false,
        staticSymbols,
        updatedAt: plan.updatedAt,
        serverTimeIso,
      };
    }

    // Case C — Subset Only (or Subset + Target without `all_clients`): strictly limit clients server-side
    if (hasClientSubsetBlock && !hasAllClientsBlock) {
      const allowedClientIds = new Set<string>(subsetSet);
      if (hasDisplayTargetBlock && effectiveTargetClientId) {
        allowedClientIds.add(effectiveTargetClientId);
      }

      const subsetAppointments = sortedSpecialAppointments
        .filter((a) => a.clientIds.some((cid) => allowedClientIds.has(cid)))
        .map((a) => ({
          ...a,
          clientIds: a.clientIds.filter((cid) => allowedClientIds.has(cid)),
        }));

      const filterCardToAllowedClients = (card: ProjectedCard): ProjectedCard => ({
        ...card,
        clients: card.clients
          .filter((m) => allowedClientIds.has(m.person.id))
          .map((m) => ({
            ...m,
            embeddedAppointments: m.embeddedAppointments.filter((ea) =>
              subsetAppointments.some((sa) => sa.id === ea.id)
            ),
          })),
      });

      const rawSlots: ProjectedSlot[] = [];
      for (const slot of template.slots) {
        const matchingBlocks = scheduleBlocks.filter((b) =>
          doesBlockMatchSlot(b, slot)
        );
        const includeDutyForFocus =
          matchingBlocks.length === 0 &&
          hasClientFocusBlock &&
          slot.slotType === 'duty';
        if (matchingBlocks.length === 0 && !includeDutyForFocus) continue;

        const hasVisibleClientsMatch =
          includeDutyForFocus ||
          matchingBlocks.some((b) => b.filter.clientScope !== 'hide_clients');
        const includeAppts = matchingBlocks.some((b) =>
          b.filter.entryKinds.includes('appointments')
        );
        const stripStaff =
          allHideStaff ||
          (matchingBlocks.length > 0 &&
            matchingBlocks.every((b) => b.filter.staffScope === 'hide'));

        const projected = projectStandardSlot(
          slot,
          includeAppts,
          !hasVisibleClientsMatch,
          stripStaff,
          subsetAppointments
        );
        rawSlots.push({
          ...projected,
          cards: hasVisibleClientsMatch
            ? projected.cards.map(filterCardToAllowedClients)
            : projected.cards,
        });
      }

      const specialAppointments: ProjectedCard[] = anyIncludesAppointments
        ? subsetAppointments.map((a) => {
            const card = projectCard(a);
            return filterCardToAllowedClients(
              allHideStaff ? { ...card, staff: [] } : card
            );
          })
        : [];

      const targetPerson = effectiveTargetClientId
        ? peopleById.get(effectiveTargetClientId)
        : undefined;
      const targetClientMeta =
        hasDisplayTargetBlock && effectiveTargetClientId
          ? targetPerson && targetPerson.role === 'client'
            ? {
                targetClient: targetPerson,
                targetClientMissing: false,
                targetClientAbsent: !plan.presentClientIds.includes(
                  effectiveTargetClientId
                ),
              }
            : {
                targetClient: null,
                targetClientMissing: true,
                targetClientAbsent: false,
              }
          : {};

      return {
        mode: 'structured',
        display,
        view: selectedView,
        date,
        templateName: template.name,
        presentClients: plan.presentClientIds
          .filter((id) => allowedClientIds.has(id))
          .map((id) => resolvePerson(id, 'client')),
        presentStaff,
        slots: sortProjectedSlots(rawSlots),
        specialAppointments,
        ...targetClientMeta,
        isUnplanned: false,
        staticSymbols,
        updatedAt: plan.updatedAt,
        serverTimeIso,
      };
    }

    // Case D — Group / Mixed (at least one `all_clients` content block)
    const rawSlots: ProjectedSlot[] = [];
    for (const slot of template.slots) {
      const matchingBlocks = scheduleBlocks.filter((b) =>
        doesBlockMatchSlot(b, slot)
      );
      const includeDutyForFocus =
        matchingBlocks.length === 0 &&
        hasClientFocusBlock &&
        slot.slotType === 'duty';
      if (matchingBlocks.length === 0 && !includeDutyForFocus) continue;

      const hasVisibleClientsMatch =
        includeDutyForFocus ||
        matchingBlocks.some((b) => b.filter.clientScope !== 'hide_clients');
      const includeAppts = matchingBlocks.some((b) =>
        b.filter.entryKinds.includes('appointments')
      );
      const stripStaff =
        allHideStaff ||
        (matchingBlocks.length > 0 &&
          matchingBlocks.every((b) => b.filter.staffScope === 'hide'));

      rawSlots.push(
        projectStandardSlot(
          slot,
          includeAppts,
          !hasVisibleClientsMatch,
          stripStaff
        )
      );
    }

    const groupAppointments: ProjectedCard[] = anyIncludesAppointments
      ? sortedSpecialAppointments.map((a) => {
          const card = projectCard(a);
          return allHideStaff ? { ...card, staff: [] } : card;
        })
      : [];

    const targetPerson = effectiveTargetClientId
      ? peopleById.get(effectiveTargetClientId)
      : undefined;
    const targetClientMeta = effectiveTargetClientId
      ? targetPerson && targetPerson.role === 'client'
        ? {
            targetClient: targetPerson,
            targetClientMissing: false,
            targetClientAbsent: !plan.presentClientIds.includes(effectiveTargetClientId),
          }
        : {
            targetClient: null,
            targetClientMissing: true,
            targetClientAbsent: false,
          }
      : {};

    return {
      mode: 'structured',
      display,
      view: selectedView,
      date,
      templateName: template.name,
      presentClients: plan.presentClientIds.map((id) => resolvePerson(id, 'client')),
      presentStaff,
      slots: sortProjectedSlots(rawSlots),
      specialAppointments: groupAppointments,
      ...targetClientMeta,
      isUnplanned: false,
      staticSymbols,
      updatedAt: plan.updatedAt,
      serverTimeIso,
    };
}
