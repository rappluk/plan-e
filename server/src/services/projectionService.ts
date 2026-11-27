import type {
  AssociationCard,
  DisplayRenderPayload,
  EmbeddedAppointment,
  OverrideCanvasItem,
  PersonRole,
  ProjectedCard,
  ProjectedSlot,
  ProjectedSymbol,
  ResolvedPerson,
  SymbolItem,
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

const UNKNOWN_PERSON_LABEL = 'Unbekannte Person';

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Classifies overlap between a special appointment and a chronology slot:
 * - 'none': no overlap
 * - 'full': appointment covers the entire slot duration
 * - 'partial': appointment overlaps part of the slot (renders next to client inside group card)
 */
export function classifyAppointmentOverlap(
  slotStart?: string | null,
  slotEnd?: string | null,
  apptStart?: string,
  apptEnd?: string
): 'none' | 'partial' | 'full' {
  if (!slotStart || !apptStart) return 'none';
  const sStart = timeToMinutes(slotStart);
  const sEnd = slotEnd ? timeToMinutes(slotEnd) : sStart + 60;
  const aStart = timeToMinutes(apptStart);
  const aEnd = apptEnd ? timeToMinutes(apptEnd) : aStart + 15;

  if (aEnd <= sStart || aStart >= sEnd) return 'none';
  if (aStart <= sStart && aEnd >= sEnd) return 'full';
  return 'partial';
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

  if (!selectedView) {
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
    if (assignment) {
      selectedView = templateViews.find((v) => v.id === assignment.viewId);
    }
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

  // 4. Build lookup maps (including DSGVO Unknown Person & conceptKey priority swap)
  const peopleById = new Map(listPeople(db).map((p) => [p.id, p]));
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

  const projectCard = (
    card: AssociationCard,
    slotStart?: string | null,
    slotEnd?: string | null
  ): ProjectedCard => ({
    id: card.id,
    symbols: resolveSymbols(card.symbols),
    staff: card.staffIds.map((id) => resolvePerson(id, 'staff')),
    clients: card.clientIds.map((clientId) => {
      const embeddedAppointments: EmbeddedAppointment[] = plan.specialAppointments
        .filter(
          (appt) =>
            appt.clientIds.includes(clientId) &&
            classifyAppointmentOverlap(slotStart, slotEnd, appt.startTime, appt.endTime) ===
              'partial'
        )
        .map((appt) => ({
          id: appt.id,
          startTime: appt.startTime,
          endTime: appt.endTime,
          label: appt.label,
          symbols: resolveSymbols(appt.symbols),
        }));

      return {
        person: resolvePerson(clientId, 'client'),
        embeddedAppointments,
      };
    }),
    startTime: card.startTime,
    endTime: card.endTime,
    label: card.label,
  });

  const projectedSlots: ProjectedSlot[] = template.slots
    .filter((slot) => selectedView.config.includedSections.includes(slot.section))
    .map((slot) => {
      const rawCards = plan.slotEntries[slot.id] ?? [];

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
        return {
          slot,
          cards: [
            {
              id: rawCards[0]?.id ?? `meal:${slot.id}`,
              symbols: mealSymbols,
              staff: [],
              clients: [],
              label: rawCards[0]?.label,
            },
          ],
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

      return {
        slot,
        cards: effectiveCards.map((c) => projectCard(c, slot.startTime, slot.endTime)),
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
    specialAppointments: plan.specialAppointments.map((a) => projectCard(a)),
    updatedAt: plan.updatedAt,
    serverTimeIso,
  };
}
