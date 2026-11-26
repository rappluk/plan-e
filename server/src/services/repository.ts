import type {
  AssociationCard,
  DailyPlan,
  Display,
  Person,
  SymbolItem,
  SymbolLibrary,
  Template,
  TemplateSlot,
  TemplateView,
} from '@plan-e/shared';
import { asc, eq } from 'drizzle-orm';
import type { AppDb } from '../db/index.js';
import {
  dailyPlansTable,
  displaysTable,
  peopleTable,
  symbolLibrariesTable,
  symbolsTable,
  templateSlotsTable,
  templatesTable,
  templateViewsTable,
} from '../db/schema.js';

export function getLocalTodayDate(now = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function listPeople(db: AppDb): Person[] {
  return db
    .select()
    .from(peopleTable)
    .orderBy(asc(peopleTable.name))
    .all()
    .map((r) => ({
      id: r.id,
      name: r.name,
      role: r.role as 'client' | 'staff',
      photoUrl: r.photoUrl,
      colorHex: r.colorHex,
      createdAt: r.createdAt,
    }));
}

export function listLibraries(db: AppDb): SymbolLibrary[] {
  return db
    .select()
    .from(symbolLibrariesTable)
    .all()
    .map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      enabled: r.enabled,
      isBuiltin: r.isBuiltin,
    }));
}

export function listEnabledSymbols(db: AppDb): SymbolItem[] {
  const enabledLibIds = new Set(
    listLibraries(db)
      .filter((l) => l.enabled)
      .map((l) => l.id)
  );
  return db
    .select()
    .from(symbolsTable)
    .orderBy(asc(symbolsTable.label))
    .all()
    .filter((s) => enabledLibIds.has(s.libraryId))
    .map(mapSymbolRow);
}

export function mapSymbolRow(r: typeof symbolsTable.$inferSelect): SymbolItem {
  return {
    id: r.id,
    libraryId: r.libraryId,
    label: r.label,
    imageUrl: r.imageUrl,
    category: r.category,
    tags: safeJsonParse<string[]>(r.tagsJson, []),
    synonyms: safeJsonParse<string[]>(r.synonymsJson, []),
    customProps: safeJsonParse<Record<string, unknown>>(r.customPropsJson, {}),
  };
}

export function listTemplates(db: AppDb): Template[] {
  const tpls = db.select().from(templatesTable).all();
  const allSlots = db
    .select()
    .from(templateSlotsTable)
    .orderBy(asc(templateSlotsTable.sortOrder))
    .all();

  return tpls.map((t) => ({
    id: t.id,
    name: t.name,
    description: t.description,
    enableSpecialAppointments: t.enableSpecialAppointments,
    slots: allSlots
      .filter((s) => s.templateId === t.id)
      .map(mapSlotRow),
  }));
}

export function mapSlotRow(s: typeof templateSlotsTable.$inferSelect): TemplateSlot {
  return {
    id: s.id,
    templateId: s.templateId,
    section: s.section as TemplateSlot['section'],
    sortOrder: s.sortOrder,
    startTime: s.startTime,
    endTime: s.endTime,
    timeLabel: s.timeLabel,
    title: s.title,
    slotType: s.slotType as TemplateSlot['slotType'],
    fillMode: s.fillMode as TemplateSlot['fillMode'],
    fixedSymbolId: s.fixedSymbolId,
    dutyId: s.dutyId,
    targetClientIds: safeJsonParse<string[]>(s.targetClientIdsJson, []),
  };
}

export function listViews(db: AppDb): TemplateView[] {
  return db
    .select()
    .from(templateViewsTable)
    .all()
    .map(mapViewRow);
}

export function mapViewRow(v: typeof templateViewsTable.$inferSelect): TemplateView {
  const parsedCfg = safeJsonParse<Partial<TemplateView['config']>>(v.configJson, {});
  return {
    id: v.id,
    templateId: v.templateId,
    name: v.name,
    viewType: v.viewType as TemplateView['viewType'],
    targetClientId: v.targetClientId,
    isDefault: v.isDefault,
    config: {
      includedSections: parsedCfg.includedSections ?? ['chronology', 'plan_info'],
      showNowIndicator: parsedCfg.showNowIndicator ?? true,
      colorMode: parsedCfg.colorMode ?? 'weekday',
    },
  };
}

export function listDisplays(db: AppDb, getOnlineCount?: (id: string) => number): Display[] {
  return db
    .select()
    .from(displaysTable)
    .all()
    .map((d) => ({
      id: d.id,
      name: d.name,
      activeOverrideViewId: d.activeOverrideViewId,
      onlineCount: getOnlineCount ? getOnlineCount(d.id) : 0,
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
