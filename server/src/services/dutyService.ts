import type {
  AssociationCard,
  Duty,
  DutyAssignmentRecord,
  DutyAutoAssignMode,
  DutyAutoAssignResult,
  DutyHistoryResponse,
} from '@plan-e/shared';
import { and, asc, desc, eq, inArray, lt } from 'drizzle-orm';
import crypto from 'node:crypto';
import type { AppDb } from '../db/index.js';
import {
  dutiesTable,
  dutyAssignmentsTable,
  peopleTable,
} from '../db/schema.js';
import { safeJsonParse } from './repository.js';
import type { TemplateFileStore } from './templateFileStore.js';

export function mapDutyRow(row: typeof dutiesTable.$inferSelect): Duty {
  return {
    id: row.id,
    name: row.name,
    nameTranslations: safeJsonParse<Record<string, string>>(row.nameTranslationsJson, {}),
    description: row.description ?? null,
    symbolId: row.symbolId ?? null,
    pickerCategory: row.pickerCategory ?? null,
    assigneeCount: row.assigneeCount,
    excludedClientIds: safeJsonParse<string[]>(row.excludedClientIdsJson, []),
  };
}

export function listDuties(db: AppDb): Duty[] {
  return db
    .select()
    .from(dutiesTable)
    .orderBy(asc(dutiesTable.name))
    .all()
    .map(mapDutyRow);
}

export function getDutyById(db: AppDb, dutyId: string): Duty | null {
  const row = db
    .select()
    .from(dutiesTable)
    .where(eq(dutiesTable.id, dutyId))
    .get();
  return row ? mapDutyRow(row) : null;
}

export function findDutySlotReferences(
  templateFileStore: TemplateFileStore,
  dutyId: string
): Array<{ kind: 'template_slot'; label: string }> {
  const refs: Array<{ kind: 'template_slot'; label: string }> = [];
  for (const tpl of templateFileStore.listTemplates()) {
    for (const slot of tpl.slots) {
      if (slot.dutyId === dutyId) {
        refs.push({ kind: 'template_slot', label: slot.title });
      }
    }
  }
  return refs;
}

export function getDutyHistory(
  db: AppDb,
  dutyId: string,
  beforeDate?: string
): DutyHistoryResponse {
  const whereClause = beforeDate
    ? and(
        eq(dutyAssignmentsTable.dutyId, dutyId),
        lt(dutyAssignmentsTable.date, beforeDate)
      )
    : eq(dutyAssignmentsTable.dutyId, dutyId);

  const rows = db
    .select()
    .from(dutyAssignmentsTable)
    .where(whereClause)
    .orderBy(desc(dutyAssignmentsTable.date))
    .all();

  const lastAssignedByClientId: Record<string, string | null> = {};
  for (const row of rows) {
    const prev = lastAssignedByClientId[row.clientId];
    if (!prev || row.date > prev) {
      lastAssignedByClientId[row.clientId] = row.date;
    }
  }

  const recentAssignments: DutyAssignmentRecord[] = rows.slice(0, 50).map((r) => ({
    id: r.id,
    date: r.date,
    dutyId: r.dutyId,
    clientId: r.clientId,
  }));

  return {
    dutyId,
    lastAssignedByClientId,
    recentAssignments,
  };
}

export function computeAutoAssignment(
  db: AppDb,
  input: {
    date: string;
    dutyId: string;
    presentClientIds: string[];
    mode: DutyAutoAssignMode;
    rng?: () => number;
  }
): DutyAutoAssignResult | null {
  const duty = getDutyById(db, input.dutyId);
  if (!duty) return null;

  const uniquePresentIds = Array.from(new Set(input.presentClientIds));
  const presentClients =
    uniquePresentIds.length > 0
      ? db
          .select()
          .from(peopleTable)
          .where(
            and(
              eq(peopleTable.role, 'client'),
              inArray(peopleTable.id, uniquePresentIds)
            )
          )
          .all()
      : [];

  // Only look at dates strictly before target date so re-running on the same day
  // never penalizes a client for today's already-saved assignment.
  const historyRows = db
    .select()
    .from(dutyAssignmentsTable)
    .where(
      and(
        eq(dutyAssignmentsTable.dutyId, duty.id),
        lt(dutyAssignmentsTable.date, input.date)
      )
    )
    .all();

  const lastDateMap = new Map<string, string>();
  const countMap = new Map<string, number>();

  for (const row of historyRows) {
    countMap.set(row.clientId, (countMap.get(row.clientId) ?? 0) + 1);
    const prev = lastDateMap.get(row.clientId);
    if (!prev || row.date > prev) {
      lastDateMap.set(row.clientId, row.date);
    }
  }

  const lastAssignedByClientId: Record<string, string | null> = {};
  for (const client of presentClients) {
    lastAssignedByClientId[client.id] = lastDateMap.get(client.id) ?? null;
  }

  const excludedSet = new Set(duty.excludedClientIds);
  const eligible = presentClients.filter(
    (c) => !excludedSet.has(c.id) && c.presenceMode === 'regular' && !c.validForDate
  );

  let ordered = [...eligible];
  if (input.mode === 'longest_since') {
    ordered.sort((a, b) => {
      const dateA = lastDateMap.get(a.id) ?? null;
      const dateB = lastDateMap.get(b.id) ?? null;
      if (dateA === null && dateB !== null) return -1;
      if (dateA !== null && dateB === null) return 1;
      if (dateA !== null && dateB !== null && dateA !== dateB) {
        return dateA.localeCompare(dateB);
      }
      const countDiff = (countMap.get(a.id) ?? 0) - (countMap.get(b.id) ?? 0);
      if (countDiff !== 0) return countDiff;
      return a.name.localeCompare(b.name, 'de');
    });
  } else {
    const rng = input.rng ?? Math.random;
    for (let i = ordered.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
    }
  }

  const assignedClientIds = ordered.slice(0, duty.assigneeCount).map((c) => c.id);

  return {
    dutyId: duty.id,
    mode: input.mode,
    assignedClientIds,
    lastAssignedByClientId,
    excludedClientIds: duty.excludedClientIds,
    shortfall: assignedClientIds.length < duty.assigneeCount,
  };
}

/**
 * Idempotently syncs `duty_assignments` for `date` based on the saved plan's duty slots.
 * Intended to be called inside the `PUT /api/plans/:date` transaction.
 */
export function syncDutyAssignmentsForPlan(
  db: AppDb,
  templateFileStore: TemplateFileStore,
  date: string,
  templateId: string,
  slotEntries: Record<string, AssociationCard[]>
): void {
  db.delete(dutyAssignmentsTable).where(eq(dutyAssignmentsTable.date, date)).run();

  const template = templateFileStore.getTemplate(templateId);
  const dutySlots = (template?.slots ?? []).filter(
    (s) => s.slotType === 'duty' && Boolean(s.dutyId)
  );

  if (dutySlots.length === 0) return;

  const existingDutyIds = new Set(
    db
      .select({ id: dutiesTable.id })
      .from(dutiesTable)
      .all()
      .map((d) => d.id)
  );
  const existingClientIds = new Set(
    db
      .select({ id: peopleTable.id })
      .from(peopleTable)
      .where(eq(peopleTable.role, 'client'))
      .all()
      .map((p) => p.id)
  );

  for (const slot of dutySlots) {
    const dutyId = slot.dutyId;
    if (!dutyId || !existingDutyIds.has(dutyId)) continue;
    const cards = slotEntries[slot.id] ?? [];
    const uniqueClients = new Set(cards.flatMap((c) => c.clientIds));
    for (const clientId of uniqueClients) {
      if (!existingClientIds.has(clientId)) continue;
      db.insert(dutyAssignmentsTable)
        .values({
          id: `da-${crypto.randomUUID().slice(0, 10)}`,
          date,
          dutyId,
          clientId,
        })
        .onConflictDoNothing()
        .run();
    }
  }
}

/**
 * Scrubs a DSGVO-deleted client ID from all duty opt-out exclusion lists.
 */
export function removeClientFromDutyExclusions(db: AppDb, clientId: string): void {
  const rows = db.select().from(dutiesTable).all();
  for (const row of rows) {
    const excluded = safeJsonParse<string[]>(row.excludedClientIdsJson, []);
    if (!excluded.includes(clientId)) continue;
    const filtered = excluded.filter((id) => id !== clientId);
    db.update(dutiesTable)
      .set({ excludedClientIdsJson: JSON.stringify(filtered) })
      .where(eq(dutiesTable.id, row.id))
      .run();
  }
}
