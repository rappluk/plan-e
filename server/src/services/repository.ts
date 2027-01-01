import {
  getDefaultViewConfig,
  TemplateViewConfigSchema,
  ViewTypeSchema,
  type AssociationCard,
  type DailyPlan,
  type Display,
  type DisplayViewAssignment,
  type IsoWeekday,
  type Person,
  type PersonPresenceMode,
  type PlannedAbsence,
  type RecurringAppointment,
  type SavedViewPreset,
  type SlotSection,
  type SymbolCategoryMeta,
  type SymbolItem,
  type SymbolLibrary,
  type SymbolLibraryCategoryCount,
  type SymbolUsageHistoryEntry,
  type SymbolUsageStat,
  type TemplateViewConfig,
  type ViewType,
} from '@plan-e/shared';
import { and, asc, desc, eq, isNotNull, isNull, sql, type SQL } from 'drizzle-orm';
import crypto from 'node:crypto';
import type { AppDb } from '../db/index.js';
import {
  dailyPlansTable,
  displaysTable,
  displayViewAssignmentsTable,
  peopleTable,
  recurringAppointmentsTable,
  savedViewsTable,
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

export function listLibraryCategoryCounts(
  db: AppDb,
  libraryId?: string
): Map<string, SymbolLibraryCategoryCount[]> {
  const rows = db
    .select({
      libraryId: symbolsTable.libraryId,
      category: symbolsTable.category,
      count: sql<number>`count(*)`,
      representativeImageUrl: sql<string | null>`min(${symbolsTable.imageUrl})`,
    })
    .from(symbolsTable)
    .where(
      libraryId
        ? and(isNull(symbolsTable.validForDate), eq(symbolsTable.libraryId, libraryId))
        : isNull(symbolsTable.validForDate)
    )
    .groupBy(symbolsTable.libraryId, symbolsTable.category)
    .all();

  const byLibrary = new Map<string, SymbolLibraryCategoryCount[]>();
  for (const row of rows) {
    const list = byLibrary.get(row.libraryId) ?? [];
    list.push({
      name: row.category,
      count: Number(row.count),
      representativeImageUrl:
        row.representativeImageUrl && row.representativeImageUrl.trim().length > 0
          ? row.representativeImageUrl
          : null,
    });
    byLibrary.set(row.libraryId, list);
  }
  for (const list of byLibrary.values()) {
    list.sort((a, b) => a.name.localeCompare(b.name, 'de'));
  }
  return byLibrary;
}

export function listLibrariesWithCategories(db: AppDb): SymbolLibrary[] {
  const libs = listLibraries(db);
  const categoryCounts = listLibraryCategoryCounts(db);
  return libs.map((lib) => ({
    ...lib,
    categories: categoryCounts.get(lib.id) ?? [],
  }));
}

export function listEnabledSymbols(
  db: AppDb,
  forDate = getLocalTodayDate()
): SymbolItem[] {
  const enabledLibs = listLibraries(db).filter((l) => l.enabled);
  const libPriority = new Map(enabledLibs.map((l) => [l.id, l.priority]));

  return db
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
    categoryPaths: safeJsonParse<string[][]>(r.categoryPathsJson, []),
    validForDate: r.validForDate ?? null,
    tags: safeJsonParse<string[]>(r.tagsJson, []),
    synonyms: safeJsonParse<string[]>(r.synonymsJson, []),
    translations: safeJsonParse<Record<string, string>>(r.translationsJson, {}),
    customProps: safeJsonParse<Record<string, unknown>>(r.customPropsJson, {}),
  };
}

export function parseTemplateViewConfig(
  rawConfig: unknown,
  viewType: ViewType
): TemplateViewConfig {
  const defaults = getDefaultViewConfig(viewType);
  const obj =
    typeof rawConfig === 'object' && rawConfig !== null && !Array.isArray(rawConfig)
      ? (rawConfig as Record<string, unknown>)
      : {};

  const rawSections = Array.isArray(obj.includedSections)
    ? obj.includedSections
    : defaults.includedSections;
  const includedSections = rawSections.filter(
    (s): s is SlotSection => s === 'chronology' || s === 'plan_info'
  );

  const candidate = {
    ...defaults,
    ...obj,
    includedSections:
      includedSections.length > 0 ? includedSections : defaults.includedSections,
  };

  const parsed = TemplateViewConfigSchema.safeParse(candidate);
  if (parsed.success) {
    return parsed.data;
  }

  // Fallback without composition if persisted composition was malformed
  const { composition: _ignored, ...withoutComposition } = candidate as Record<
    string,
    unknown
  >;
  const fallbackParsed = TemplateViewConfigSchema.safeParse(withoutComposition);
  return fallbackParsed.success ? fallbackParsed.data : defaults;
}

export function mapDisplayRow(
  d: typeof displaysTable.$inferSelect,
  getOnlineCount?: (id: string) => number
): Display {
  const viewTypeResult = ViewTypeSchema.safeParse(d.viewType);
  const viewType: ViewType = viewTypeResult.success
    ? viewTypeResult.data
    : 'group_overview';
  const parsedCfg = safeJsonParse<Record<string, unknown>>(d.viewConfigJson, {});
  const parsedSubset = safeJsonParse<unknown>(d.clientSubsetIdsJson, []);
  const clientSubsetIds = Array.isArray(parsedSubset)
    ? Array.from(
        new Set(
          parsedSubset.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
        )
      )
    : [];
  return {
    id: d.id,
    name: d.name,
    language: d.language || 'de',
    viewType,
    viewConfig: parseTemplateViewConfig(parsedCfg, viewType),
    targetClientId: d.targetClientId ?? null,
    linkedViewId: d.linkedViewId ?? null,
    clientSubsetIds,
    activeOverrideViewId: d.activeOverrideViewId,
    onlineCount: getOnlineCount ? getOnlineCount(d.id) : 0,
  };
}

export function mapSavedViewRow(
  r: typeof savedViewsTable.$inferSelect
): SavedViewPreset {
  const viewTypeResult = ViewTypeSchema.safeParse(r.viewType);
  const viewType: ViewType = viewTypeResult.success
    ? viewTypeResult.data
    : 'custom_sections';
  const parsedCfg = safeJsonParse<Record<string, unknown>>(r.configJson, {});
  return {
    id: r.id,
    name: r.name,
    description: r.description ?? '',
    viewType,
    config: parseTemplateViewConfig(parsedCfg, viewType),
    isBuiltin: false,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

export function listSavedViews(db: AppDb): SavedViewPreset[] {
  return db
    .select()
    .from(savedViewsTable)
    .orderBy(asc(savedViewsTable.name), asc(savedViewsTable.createdAt))
    .all()
    .map(mapSavedViewRow);
}

export function getSavedViewById(db: AppDb, id: string): SavedViewPreset | null {
  const row = db
    .select()
    .from(savedViewsTable)
    .where(eq(savedViewsTable.id, id))
    .get();
  return row ? mapSavedViewRow(row) : null;
}

export function createSavedView(
  db: AppDb,
  input: {
    name: string;
    description: string;
    viewType: ViewType;
    config: TemplateViewConfig;
  }
): SavedViewPreset {
  const id = `sv-${crypto.randomUUID().slice(0, 8)}`;
  const nowIso = new Date().toISOString();
  const normalizedConfig = parseTemplateViewConfig(input.config, input.viewType);

  db.insert(savedViewsTable)
    .values({
      id,
      name: input.name,
      description: input.description,
      viewType: input.viewType,
      configJson: JSON.stringify(normalizedConfig),
      createdAt: nowIso,
      updatedAt: nowIso,
    })
    .run();

  return getSavedViewById(db, id)!;
}

export function updateSavedView(
  db: AppDb,
  id: string,
  patch: {
    name?: string;
    description?: string;
    viewType?: ViewType;
    config?: TemplateViewConfig;
  }
): SavedViewPreset | null {
  const existing = getSavedViewById(db, id);
  if (!existing) return null;

  const nextViewType = patch.viewType ?? existing.viewType;
  const nextConfig = patch.config
    ? parseTemplateViewConfig(patch.config, nextViewType)
    : existing.config;
  const nowIso = new Date().toISOString();

  db.update(savedViewsTable)
    .set({
      name: patch.name ?? existing.name,
      description: patch.description ?? existing.description,
      viewType: nextViewType,
      configJson: JSON.stringify(nextConfig),
      updatedAt: nowIso,
    })
    .where(eq(savedViewsTable.id, id))
    .run();

  return getSavedViewById(db, id)!;
}

export function deleteSavedView(db: AppDb, id: string): boolean {
  const existing = db
    .select({ id: savedViewsTable.id })
    .from(savedViewsTable)
    .where(eq(savedViewsTable.id, id))
    .get();
  if (!existing) return false;
  db.delete(savedViewsTable).where(eq(savedViewsTable.id, id)).run();
  return true;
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
