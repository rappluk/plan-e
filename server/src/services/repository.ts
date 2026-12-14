import {
  getDefaultViewConfig,
  type AssociationCard,
  type DailyPlan,
  type Display,
  type DisplayViewAssignment,
  type IsoWeekday,
  type Person,
  type PersonPresenceMode,
  type PlannedAbsence,
  type RecurringAppointment,
  type SlotSection,
  type SymbolCategoryMeta,
  type SymbolItem,
  type SymbolLibrary,
  type SymbolUsageHistoryEntry,
  type SymbolUsageStat,
  type ViewType,
} from '@plan-e/shared';
import { and, asc, desc, eq, isNotNull, sql, type SQL } from 'drizzle-orm';
import type { AppDb } from '../db/index.js';
import {
  dailyPlansTable,
  displaysTable,
  displayViewAssignmentsTable,
  peopleTable,
  recurringAppointmentsTable,
  symbolLibrariesTable,
  symbolsTable,
  symbolUsageHistoryTable,
  symbolUsageStatsTable,
} from '../db/schema.js';
import { unlinkUploadIfOwned } from '../lib/multipart.js';

export function getLocalTodayDate(now = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function mapPersonRow(r: typeof peopleTable.$inferSelect): Person {
  const parsedWeekdays = r.regularWeekdaysJson
    ? safeJsonParse<IsoWeekday[]>(r.regularWeekdaysJson, [])
    : null;
  const presenceMode: PersonPresenceMode =
    r.presenceMode === 'irregular' || r.presenceMode === 'adjacent'
      ? r.presenceMode
      : 'regular';
  return {
    id: r.id,
    name: r.name,
    role: r.role as 'client' | 'staff',
    photoUrl: r.photoUrl,
    colorHex: r.colorHex,
    staffRoleTitle: r.staffRoleTitle ?? null,
    clientRoom: r.clientRoom ?? null,
    presenceMode,
    regularWeekdays: parsedWeekdays && parsedWeekdays.length > 0 ? parsedWeekdays : null,
    plannedAbsences: safeJsonParse<PlannedAbsence[]>(r.plannedAbsencesJson, []),
    validForDate: r.validForDate ?? null,
    validUntilDate: r.validUntilDate ?? null,
    createdAt: r.createdAt,
  };
}

export function listPeople(
  db: AppDb,
  options?: { forDate?: string; includeAllEphemeral?: boolean }
): Person[] {
  const rows = db
    .select()
    .from(peopleTable)
    .orderBy(asc(peopleTable.name))
    .all();

  return rows
    .filter((r) => {
      if (options?.includeAllEphemeral) return true;
      if (options?.forDate) {
        if (!r.validForDate) return true;
        const until = r.validUntilDate ?? r.validForDate;
        return r.validForDate <= options.forDate && options.forDate <= until;
      }
      return !r.validForDate;
    })
    .map(mapPersonRow);
}

export function listRecurringAppointments(
  db: AppDb,
  clientId?: string
): RecurringAppointment[] {
  const rows = clientId
    ? db
        .select()
        .from(recurringAppointmentsTable)
        .where(eq(recurringAppointmentsTable.clientId, clientId))
        .orderBy(asc(recurringAppointmentsTable.startTime))
        .all()
    : db
        .select()
        .from(recurringAppointmentsTable)
        .orderBy(asc(recurringAppointmentsTable.startTime))
        .all();

  return rows.map((r) => ({
    id: r.id,
    clientId: r.clientId,
    symbolId: r.symbolId,
    label: r.label ?? undefined,
    startTime: r.startTime,
    endTime: r.endTime ?? undefined,
    endsDay: r.endsDay,
    recurrenceType: r.recurrenceType === 'daily' ? 'daily' : 'weekly',
    weekdays: safeJsonParse<IsoWeekday[]>(r.weekdaysJson, []),
  }));
}

export function purgeExpiredOneDayPeople(
  db: AppDb,
  uploadsDir: string,
  todayDate: string
): number {
  const expired = db
    .select()
    .from(peopleTable)
    .where(
      and(
        isNotNull(peopleTable.validForDate),
        sql`COALESCE(${peopleTable.validUntilDate}, ${peopleTable.validForDate}) < ${todayDate}`
      )
    )
    .all();

  for (const row of expired) {
    unlinkUploadIfOwned(uploadsDir, row.photoUrl);
    db.delete(peopleTable).where(eq(peopleTable.id, row.id)).run();
  }

  return expired.length;
}

export function mapLibraryRow(
  r: typeof symbolLibrariesTable.$inferSelect
): SymbolLibrary {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    enabled: r.enabled,
    isBuiltin: r.isBuiltin,
    priority: r.priority,
    categoryMeta: safeJsonParse<Record<string, SymbolCategoryMeta>>(r.categoryMetaJson, {}),
  };
}

export function listLibraries(db: AppDb): SymbolLibrary[] {
  return db
    .select()
    .from(symbolLibrariesTable)
    .orderBy(desc(symbolLibrariesTable.priority), asc(symbolLibrariesTable.name))
    .all()
    .map(mapLibraryRow);
}

export function listEnabledSymbols(
  db: AppDb,
  forDate = getLocalTodayDate()
): SymbolItem[] {
  const enabledLibs = listLibraries(db).filter((l) => l.enabled);
  const libPriority = new Map(enabledLibs.map((l) => [l.id, l.priority]));

  const candidates = db
    .select()
    .from(symbolsTable)
    .orderBy(asc(symbolsTable.label))
    .all()
    .filter(
      (s) =>
        libPriority.has(s.libraryId) &&
        (!s.validForDate || s.validForDate === forDate)
    )
    .map(mapSymbolRow)
    .sort((a, b) => {
      const pa = libPriority.get(a.libraryId) ?? 0;
      const pb = libPriority.get(b.libraryId) ?? 0;
      if (pb !== pa) return pb - pa;
      return a.label.localeCompare(b.label, 'de');
    });

  // Deduplicate by conceptKey so highest-priority enabled library's icon wins
  const seenConcepts = new Set<string>();
  const result: SymbolItem[] = [];
  for (const sym of candidates) {
    if (sym.conceptKey) {
      if (seenConcepts.has(sym.conceptKey)) continue;
      seenConcepts.add(sym.conceptKey);
    }
    result.push(sym);
  }
  return result;
}

export function listAllSymbols(
  db: AppDb,
  libraryId?: string,
  includeEphemeral = false
): SymbolItem[] {
  const rows = libraryId
    ? db
        .select()
        .from(symbolsTable)
        .where(eq(symbolsTable.libraryId, libraryId))
        .orderBy(asc(symbolsTable.label))
        .all()
    : db.select().from(symbolsTable).orderBy(asc(symbolsTable.label)).all();
  return rows
    .filter((r) => includeEphemeral || !r.validForDate)
    .map(mapSymbolRow);
}

export function listSymbolUsageStats(db: AppDb): SymbolUsageStat[] {
  return db
    .select()
    .from(symbolUsageStatsTable)
    .all()
    .map((r) => ({
      symbolId: r.symbolId,
      contextKey: r.contextKey,
      useCount: r.useCount,
      lastUsedAt: r.lastUsedAt,
    }));
}

export function listSymbolUsageHistory(
  db: AppDb,
  filters?: { templateId?: string; slotId?: string; limit?: number }
): SymbolUsageHistoryEntry[] {
  const conditions: SQL[] = [];
  if (filters?.templateId) {
    conditions.push(eq(symbolUsageHistoryTable.templateId, filters.templateId));
  }
  if (filters?.slotId) {
    conditions.push(eq(symbolUsageHistoryTable.slotId, filters.slotId));
  }
  const limit = Math.max(1, Math.min(filters?.limit ?? 100, 500));

  const query =
    conditions.length > 0
      ? db
          .select()
          .from(symbolUsageHistoryTable)
          .where(and(...conditions))
      : db.select().from(symbolUsageHistoryTable);

  return query
    .orderBy(desc(symbolUsageHistoryTable.usedAt), desc(symbolUsageHistoryTable.id))
    .limit(limit)
    .all()
    .map((r) => ({
      id: r.id,
      symbolId: r.symbolId,
      templateId: r.templateId ?? null,
      slotId: r.slotId ?? null,
      planDate: r.planDate ?? null,
      usedAt: r.usedAt,
    }));
}

export function mapSymbolRow(r: typeof symbolsTable.$inferSelect): SymbolItem {
  return {
    id: r.id,
    libraryId: r.libraryId,
    label: r.label,
    imageUrl: r.imageUrl,
    category: r.category,
    subcategory: r.subcategory ?? null,
    conceptKey: r.conceptKey ?? null,
    validForDate: r.validForDate ?? null,
    tags: safeJsonParse<string[]>(r.tagsJson, []),
    synonyms: safeJsonParse<string[]>(r.synonymsJson, []),
    translations: safeJsonParse<Record<string, string>>(r.translationsJson, {}),
    customProps: safeJsonParse<Record<string, unknown>>(r.customPropsJson, {}),
  };
}

export function mapDisplayRow(
  d: typeof displaysTable.$inferSelect,
  getOnlineCount?: (id: string) => number
): Display {
  const viewType = (d.viewType || 'group_overview') as ViewType;
  const defaults = getDefaultViewConfig(viewType);
  const parsedCfg = safeJsonParse<Partial<Display['viewConfig']>>(d.viewConfigJson, {});
  const rawSections = parsedCfg.includedSections ?? defaults.includedSections;
  const includedSections = rawSections.filter(
    (s): s is SlotSection => s === 'chronology' || s === 'plan_info'
  );
  return {
    id: d.id,
    name: d.name,
    language: d.language || 'de',
    viewType,
    viewConfig: {
      includedSections:
        includedSections.length > 0 ? includedSections : defaults.includedSections,
      includedSlotIds: parsedCfg.includedSlotIds ?? defaults.includedSlotIds,
      focusSlotId: parsedCfg.focusSlotId ?? defaults.focusSlotId,
      showNowIndicator: parsedCfg.showNowIndicator ?? defaults.showNowIndicator,
      showCardLabels: parsedCfg.showCardLabels ?? defaults.showCardLabels,
      colorMode: parsedCfg.colorMode ?? defaults.colorMode,
      chronologyWindowMode: parsedCfg.chronologyWindowMode ?? defaults.chronologyWindowMode,
      layoutMode: parsedCfg.layoutMode ?? defaults.layoutMode,
    },
    targetClientId: d.targetClientId ?? null,
    activeOverrideViewId: d.activeOverrideViewId,
    onlineCount: getOnlineCount ? getOnlineCount(d.id) : 0,
  };
}

export function listDisplays(db: AppDb, getOnlineCount?: (id: string) => number): Display[] {
  return db
    .select()
    .from(displaysTable)
    .all()
    .map((d) => mapDisplayRow(d, getOnlineCount));
}

export function listDisplayAssignments(db: AppDb): DisplayViewAssignment[] {
  return db
    .select()
    .from(displayViewAssignmentsTable)
    .all()
    .map((a) => ({
      id: a.id,
      displayId: a.displayId,
      templateId: a.templateId,
      viewId: a.viewId,
      targetClientId: a.targetClientId ?? null,
    }));
}

export function getDailyPlan(db: AppDb, date: string): DailyPlan | null {
  const row = db
    .select()
    .from(dailyPlansTable)
    .where(eq(dailyPlansTable.date, date))
    .get();
  if (!row) return null;

  return {
    date: row.date,
    status: row.status as DailyPlan['status'],
    templateId: row.templateId,
    presentClientIds: safeJsonParse<string[]>(row.presentClientIdsJson, []),
    presentStaffIds: safeJsonParse<string[]>(row.presentStaffIdsJson, []),
    slotEntries: safeJsonParse<Record<string, AssociationCard[]>>(row.slotEntriesJson, {}),
    specialAppointments: safeJsonParse<AssociationCard[]>(row.specialAppointmentsJson, []),
    updatedAt: row.updatedAt,
  };
}

export function safeJsonParse<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
