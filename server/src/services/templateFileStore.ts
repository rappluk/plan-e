import {
  DEFAULT_DUTY_PICKER_CATEGORY,
  DEFAULT_SPECIAL_APPOINTMENTS_PICKER_CATEGORY,
  getDefaultSlotPickerCategory,
  PortableTemplateFileSchema,
  TEMPLATE_V2_JSON_SCHEMA,
  type Duty,
  type MissingDutyIssue,
  type MissingSymbolIssue,
  type PortableDutySpec,
  type PortableSlot,
  type PortableTemplateFile,
  type SymbolItem,
  type Template,
  type TemplateSlot,
  type TemplateView,
} from '@plan-e/shared';
import { asc, desc } from 'drizzle-orm';
import fs from 'node:fs';
import path from 'node:path';
import type { AppDb } from '../db/index.js';
import { dutiesTable, symbolLibrariesTable, symbolsTable } from '../db/schema.js';
import { mapDutyRow } from './dutyService.js';
import { getLocalTodayDate, mapSymbolRow } from './repository.js';

export const TEMPLATE_SCHEMA_FILENAME = 'plan-e-template-v2.schema.json';
export const TEMPLATE_SCHEMA_REF = `./${TEMPLATE_SCHEMA_FILENAME}`;

const SAFE_TEMPLATE_ID_RE = /^[a-z0-9][a-z0-9-]{0,79}$/;

export function sanitizeTemplateId(rawId: string): string | null {
  const trimmed = rawId.trim().toLowerCase();
  if (!SAFE_TEMPLATE_ID_RE.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function slugifyTemplateBase(name: string): string {
  const folded = name
    .trim()
    .replaceAll('ä', 'ae')
    .replaceAll('Ä', 'ae')
    .replaceAll('ö', 'oe')
    .replaceAll('Ö', 'oe')
    .replaceAll('ü', 'ue')
    .replaceAll('Ü', 'ue')
    .replaceAll('ß', 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  const base = (folded || 'tagesablauf').slice(0, 72).replace(/-+$/g, '');
  return base || 'tagesablauf';
}

export function slugifyTemplateId(name: string, existingIds: Iterable<string> = []): string {
  const existing = new Set(Array.from(existingIds, (id) => id.toLowerCase()));
  const base = slugifyTemplateBase(name);
  if (!existing.has(base)) {
    return base;
  }
  let suffix = 2;
  while (existing.has(`${base}-${suffix}`)) {
    suffix += 1;
  }
  return `${base}-${suffix}`;
}

function listEnabledSymbolsByPriority(db: AppDb, forDate = getLocalTodayDate()): SymbolItem[] {
  const enabledLibs = db
    .select()
    .from(symbolLibrariesTable)
    .orderBy(desc(symbolLibrariesTable.priority), asc(symbolLibrariesTable.name))
    .all()
    .filter((l) => l.enabled);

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

export function resolveSymbolRef(symbolRef: string, db: AppDb): SymbolItem | null {
  const trimmed = symbolRef.trim();
  if (!trimmed) return null;

  const symbols = listEnabledSymbolsByPriority(db);

  // 1. Exact symbol id match
  const byId = symbols.find((s) => s.id === trimmed);
  if (byId) return byId;

  // 2. Case-insensitive label match (highest-priority enabled library wins)
  const lower = trimmed.toLowerCase();
  const byLabel = symbols.find((s) => s.label.trim().toLowerCase() === lower);
  if (byLabel) return byLabel;

  // 3. Fallback: case-insensitive match against synonyms or translations.de
  const bySynonymOrDe = symbols.find(
    (s) =>
      s.synonyms.some((syn) => syn.trim().toLowerCase() === lower) ||
      s.translations.de?.trim().toLowerCase() === lower
  );
  return bySynonymOrDe ?? null;
}

export function resolveDutyRef(dutyName: string, db: AppDb): Duty | null {
  const lower = dutyName.trim().toLowerCase();
  if (!lower) return null;

  const duties = db.select().from(dutiesTable).orderBy(asc(dutiesTable.name)).all();
  const match = duties.find((d) => d.name.trim().toLowerCase() === lower);
  return match ? mapDutyRow(match) : null;
}

export function symbolIdToPortableRef(
  symbolId: string | null | undefined,
  symbolsById: Map<string, SymbolItem>
): string | null {
  if (!symbolId) return null;
  const sym = symbolsById.get(symbolId);
  if (!sym) return null;
  return sym.label.trim() || sym.id;
}

export function resolvePortableTemplate(
  id: string,
  file: PortableTemplateFile,
  db: AppDb,
  filePath?: string
): { template: Template; views: TemplateView[] } {
  const missingDuties: MissingDutyIssue[] = [];
  const missingSymbols: MissingSymbolIssue[] = [];
  const slots: TemplateSlot[] = [];

  const convertSection = (
    section: 'chronology' | 'plan_info',
    items: PortableSlot[]
  ) => {
    items.forEach((pSlot, idx) => {
      let dutyId: string | null = null;
      let resolvedDuty: Duty | null = null;

      if (pSlot.type === 'duty' && pSlot.duty) {
        resolvedDuty = resolveDutyRef(pSlot.duty.name, db);
        if (resolvedDuty) {
          dutyId = resolvedDuty.id;
        } else {
          missingDuties.push({
            slotId: pSlot.id,
            slotTitle: pSlot.title,
            dutySpec: pSlot.duty,
          });
        }
      }

      let fixedSymbolId: string | null = null;
      if (pSlot.symbol) {
        const resolvedSym = resolveSymbolRef(pSlot.symbol, db);
        if (resolvedSym) {
          fixedSymbolId = resolvedSym.id;
        } else {
          missingSymbols.push({
            slotId: pSlot.id,
            slotTitle: pSlot.title,
            symbolRef: pSlot.symbol,
          });
        }
      } else if (pSlot.type === 'duty' && resolvedDuty) {
        fixedSymbolId = resolvedDuty.symbolId ?? null;
      }

      slots.push({
        id: pSlot.id,
        templateId: id,
        section,
        sortOrder: idx * 10,
        startTime: pSlot.startTime ?? null,
        endTime: pSlot.endTime ?? null,
        title: pSlot.title,
        titleTranslations: pSlot.titleTranslations ?? {},
        slotType: pSlot.type,
        fillMode: pSlot.fillMode ?? 'prompt_daily',
        allowAlternative: pSlot.type === 'activity' ? Boolean(pSlot.allowAlternative) : false,
        fixedSymbolId,
        dutyId,
        wizardHint: pSlot.wizardHint ?? null,
        pickerCategory:
          pSlot.pickerCategory !== undefined
            ? pSlot.pickerCategory?.trim() || null
            : getDefaultSlotPickerCategory(pSlot.type),
        alternativePickerCategory:
          pSlot.type === 'activity'
            ? pSlot.alternativePickerCategory?.trim() || null
            : null,
      });
    });
  };

  convertSection('chronology', file.chronology);
  convertSection('plan_info', file.planInfo);

  const views: TemplateView[] = file.views.map((v) => ({
    id: v.id,
    templateId: id,
    name: v.name,
    viewType: v.viewType,
    isDefault: Boolean(v.isDefault),
    config: {
      includedSections: v.config.includedSections,
      includedSlotIds: v.config.includedSlotIds,
      focusSlotId: v.config.focusSlotId,
      showNowIndicator: v.config.showNowIndicator,
      showCardLabels: v.config.showCardLabels,
      colorMode: v.config.colorMode,
      chronologyWindowMode: v.config.chronologyWindowMode,
      layoutMode: v.config.layoutMode,
    },
  }));

  const template: Template = {
    id,
    name: file.name,
    description: file.description ?? '',
    enableSpecialAppointments: file.enableSpecialAppointments ?? true,
    specialAppointmentsPickerCategory:
      file.specialAppointmentsPickerCategory !== undefined
        ? file.specialAppointmentsPickerCategory?.trim() || null
        : DEFAULT_SPECIAL_APPOINTMENTS_PICKER_CATEGORY,
    slots,
    unresolvedIssues: {
      missingDuties,
      missingSymbols,
    },
    ...(filePath ? { filePath } : {}),
  };

  return { template, views };
}

export function serializeTemplateToPortableFile(
  template: Pick<
    Template,
    | 'name'
    | 'description'
    | 'enableSpecialAppointments'
    | 'specialAppointmentsPickerCategory'
    | 'slots'
  >,
  views: Array<Pick<TemplateView, 'id' | 'name' | 'viewType' | 'isDefault' | 'config'>>,
  db: AppDb,
  previousFile?: PortableTemplateFile | null
): PortableTemplateFile {
  const symbolsById = new Map<string, SymbolItem>(
    db.select().from(symbolsTable).all().map(mapSymbolRow).map((s) => [s.id, s])
  );
  const dutiesById = new Map<string, Duty>(
    db.select().from(dutiesTable).all().map(mapDutyRow).map((d) => [d.id, d])
  );

  const prevSlotsById = new Map<string, PortableSlot>();
  if (previousFile) {
    for (const s of [...previousFile.chronology, ...previousFile.planInfo]) {
      prevSlotsById.set(s.id, s);
    }
  }

  const toPortableSlot = (slot: TemplateSlot): PortableSlot => {
    const prevSlot = prevSlotsById.get(slot.id);
    const duty = slot.dutyId ? dutiesById.get(slot.dutyId) : undefined;

    let symbolRef = symbolIdToPortableRef(slot.fixedSymbolId, symbolsById);
    if (!symbolRef && prevSlot?.symbol && !resolveSymbolRef(prevSlot.symbol, db)) {
      symbolRef = prevSlot.symbol;
    }

    let dutySpec: PortableDutySpec | undefined;
    if (slot.slotType === 'duty') {
      if (duty) {
        const dutySymRef = symbolIdToPortableRef(duty.symbolId, symbolsById);
        dutySpec = {
          name: duty.name,
          ...(dutySymRef ? { symbol: dutySymRef } : {}),
          ...(duty.pickerCategory !== DEFAULT_DUTY_PICKER_CATEGORY
            ? { pickerCategory: duty.pickerCategory }
            : {}),
          assigneeCount: duty.assigneeCount,
          ...(Object.keys(duty.nameTranslations).length > 0
            ? { nameTranslations: duty.nameTranslations }
            : {}),
          ...(duty.description ? { description: duty.description } : {}),
        };
        if (slot.fixedSymbolId && slot.fixedSymbolId === duty.symbolId) {
          symbolRef = null;
        }
      } else if (prevSlot?.duty) {
        dutySpec = prevSlot.duty;
      }
    }

    const defaultPickerCategory = getDefaultSlotPickerCategory(slot.slotType);
    const normalizedPickerCategory = slot.pickerCategory?.trim() || null;
    const normalizedAltPickerCategory =
      slot.slotType === 'activity'
        ? slot.alternativePickerCategory?.trim() || null
        : null;

    return {
      id: slot.id,
      title: slot.title,
      ...(slot.titleTranslations && Object.keys(slot.titleTranslations).length > 0
        ? { titleTranslations: slot.titleTranslations }
        : {}),
      ...(slot.section === 'chronology' && slot.startTime ? { startTime: slot.startTime } : {}),
      ...(slot.section === 'chronology' && slot.endTime ? { endTime: slot.endTime } : {}),
      type: slot.slotType,
      fillMode: slot.fillMode,
      ...(slot.slotType === 'activity' && slot.allowAlternative
        ? { allowAlternative: true }
        : {}),
      ...(symbolRef ? { symbol: symbolRef } : {}),
      ...(dutySpec ? { duty: dutySpec } : {}),
      ...(slot.wizardHint?.trim() ? { wizardHint: slot.wizardHint.trim() } : {}),
      ...(normalizedPickerCategory !== defaultPickerCategory
        ? { pickerCategory: normalizedPickerCategory }
        : {}),
      ...(normalizedAltPickerCategory
        ? { alternativePickerCategory: normalizedAltPickerCategory }
        : {}),
    };
  };

  const chronology = template.slots
    .filter((s) => s.section === 'chronology')
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(toPortableSlot);

  const planInfo = template.slots
    .filter((s) => s.section === 'plan_info')
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(toPortableSlot);

  const portableViews = views.map((v) => ({
    id: v.id,
    name: v.name,
    viewType: v.viewType,
    ...(v.isDefault ? { isDefault: true } : {}),
    config: {
      includedSections: v.config.includedSections,
      includedSlotIds: v.config.includedSlotIds,
      focusSlotId: v.config.focusSlotId,
      showNowIndicator: v.config.showNowIndicator,
      showCardLabels: v.config.showCardLabels,
      colorMode: v.config.colorMode,
      chronologyWindowMode: v.config.chronologyWindowMode,
      layoutMode: v.config.layoutMode,
    },
  }));

  const specialPickerCategory = template.specialAppointmentsPickerCategory?.trim() || null;

  return {
    $schema: TEMPLATE_SCHEMA_REF,
    format: 'plan-e-template-v2',
    name: template.name,
    description: template.description ?? '',
    enableSpecialAppointments: template.enableSpecialAppointments,
    ...(specialPickerCategory
      ? { specialAppointmentsPickerCategory: specialPickerCategory }
      : {}),
    chronology,
    planInfo,
    views: portableViews,
  };
}

interface CachedTemplateEntry {
  mtimeMs: number;
  size: number;
  file: PortableTemplateFile;
  filePath: string;
}

export interface TemplateFileStoreOptions {
  templatesDir: string;
  db: AppDb;
  onTemplatesChanged?: () => void;
}

export class TemplateFileStore {
  public readonly templatesDir: string;
  private readonly db: AppDb;
  private onTemplatesChanged?: () => void;
  private readonly cache = new Map<string, CachedTemplateEntry>();
  private watcher: fs.FSWatcher | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private closed = false;

  constructor(options: TemplateFileStoreOptions) {
    this.templatesDir = path.resolve(options.templatesDir);
    this.db = options.db;
    this.onTemplatesChanged = options.onTemplatesChanged;
    this.init();
  }

  setOnChange(cb: () => void): void {
    this.onTemplatesChanged = cb;
  }

  private init(): void {
    fs.mkdirSync(this.templatesDir, { recursive: true });
    const schemaPath = path.join(this.templatesDir, TEMPLATE_SCHEMA_FILENAME);
    const schemaContent = JSON.stringify(TEMPLATE_V2_JSON_SCHEMA, null, 2) + '\n';
    const existingSchema = fs.existsSync(schemaPath)
      ? fs.readFileSync(schemaPath, 'utf8')
      : null;
    if (existingSchema !== schemaContent) {
      const tmpSchemaPath = `${schemaPath}.tmp`;
      fs.writeFileSync(tmpSchemaPath, schemaContent, 'utf8');
      fs.renameSync(tmpSchemaPath, schemaPath);
    }
  }

  private listDiskTemplateFiles(): Array<{ id: string; filePath: string }> {
    if (!fs.existsSync(this.templatesDir)) return [];
    const entries = fs.readdirSync(this.templatesDir, { withFileTypes: true });
    const results: Array<{ id: string; filePath: string }> = [];

    for (const entry of entries) {
      if (!entry.isFile()) continue;
      if (!entry.name.endsWith('.json')) continue;
      if (entry.name.endsWith('.schema.json') || entry.name.startsWith('.')) continue;

      const rawId = entry.name.slice(0, -'.json'.length);
      const id = sanitizeTemplateId(rawId);
      if (!id || id !== rawId) continue;

      results.push({
        id,
        filePath: path.join(this.templatesDir, entry.name),
      });
    }

    results.sort((a, b) => {
      if (a.id === 'basis-tagesplan') return -1;
      if (b.id === 'basis-tagesplan') return 1;
      if (a.id === 'wochenende') return -1;
      if (b.id === 'wochenende') return 1;
      return a.id.localeCompare(b.id, 'de');
    });
    return results;
  }

  private syncCacheFromDisk(): boolean {
    const diskFiles = this.listDiskTemplateFiles();
    const diskIds = new Set(diskFiles.map((f) => f.id));
    let changed = false;

    for (const cachedId of Array.from(this.cache.keys())) {
      if (!diskIds.has(cachedId)) {
        this.cache.delete(cachedId);
        changed = true;
      }
    }

    for (const { id, filePath } of diskFiles) {
      let stat: fs.Stats;
      try {
        stat = fs.statSync(filePath);
      } catch {
        continue;
      }

      const cached = this.cache.get(id);
      if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
        continue;
      }

      try {
        const raw = fs.readFileSync(filePath, 'utf8');
        const json = JSON.parse(raw) as unknown;
        const parsed = PortableTemplateFileSchema.safeParse(json);
        if (!parsed.success) {
          console.warn(
            `[TemplateFileStore] Ignoring invalid template file ${filePath}: ${parsed.error.message}`
          );
          continue;
        }
        this.cache.set(id, {
          mtimeMs: stat.mtimeMs,
          size: stat.size,
          file: parsed.data,
          filePath,
        });
        changed = true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`[TemplateFileStore] Failed to read ${filePath}: ${msg}`);
      }
    }

    return changed;
  }

  listTemplateIds(): string[] {
    this.syncCacheFromDisk();
    return Array.from(this.cache.keys());
  }

  hasTemplate(id: string): boolean {
    const safeId = sanitizeTemplateId(id);
    if (!safeId) return false;
    this.syncCacheFromDisk();
    return this.cache.has(safeId);
  }

  allocateTemplateId(name: string): string {
    return slugifyTemplateId(name, this.listTemplateIds());
  }

  getRawTemplateFile(id: string): PortableTemplateFile | null {
    const safeId = sanitizeTemplateId(id);
    if (!safeId) return null;
    this.syncCacheFromDisk();
    return this.cache.get(safeId)?.file ?? null;
  }

  getTemplateFilePath(id: string): string | null {
    const safeId = sanitizeTemplateId(id);
    if (!safeId) return null;
    return path.join(this.templatesDir, `${safeId}.json`);
  }

  getTemplateWithViews(id: string): { template: Template; views: TemplateView[] } | null {
    const safeId = sanitizeTemplateId(id);
    if (!safeId) return null;
    this.syncCacheFromDisk();
    const entry = this.cache.get(safeId);
    if (!entry) return null;
    return resolvePortableTemplate(safeId, entry.file, this.db, entry.filePath);
  }

  getTemplate(id: string): Template | null {
    return this.getTemplateWithViews(id)?.template ?? null;
  }

  listTemplates(): Template[] {
    this.syncCacheFromDisk();
    const templates: Template[] = [];
    for (const [id, entry] of this.cache.entries()) {
      templates.push(resolvePortableTemplate(id, entry.file, this.db, entry.filePath).template);
    }
    return templates;
  }

  listViews(): TemplateView[] {
    this.syncCacheFromDisk();
    const allViews: TemplateView[] = [];
    for (const [id, entry] of this.cache.entries()) {
      allViews.push(...resolvePortableTemplate(id, entry.file, this.db, entry.filePath).views);
    }
    return allViews;
  }

  getViewsForTemplate(templateId: string): TemplateView[] {
    return this.getTemplateWithViews(templateId)?.views ?? [];
  }

  writeRawTemplateFile(id: string, file: PortableTemplateFile): void {
    const safeId = sanitizeTemplateId(id);
    if (!safeId) {
      throw new Error(`Invalid template ID: "${id}"`);
    }

    const validated = PortableTemplateFileSchema.parse({
      ...file,
      $schema: file.$schema ?? TEMPLATE_SCHEMA_REF,
    });

    fs.mkdirSync(this.templatesDir, { recursive: true });
    const finalPath = path.join(this.templatesDir, `${safeId}.json`);
    const tmpPath = path.join(this.templatesDir, `${safeId}.json.tmp`);
    const serialized = JSON.stringify(validated, null, 2) + '\n';

    fs.writeFileSync(tmpPath, serialized, 'utf8');
    fs.renameSync(tmpPath, finalPath);

    const stat = fs.statSync(finalPath);
    this.cache.set(safeId, {
      mtimeMs: stat.mtimeMs,
      size: stat.size,
      file: validated,
      filePath: finalPath,
    });
  }

  deleteTemplateFile(id: string): boolean {
    const safeId = sanitizeTemplateId(id);
    if (!safeId) return false;

    const finalPath = path.join(this.templatesDir, `${safeId}.json`);
    this.cache.delete(safeId);
    if (!fs.existsSync(finalPath)) {
      return false;
    }
    fs.unlinkSync(finalPath);
    return true;
  }

  invalidateCache(): void {
    this.cache.clear();
  }

  startWatching(): void {
    if (this.watcher || this.closed) return;
    if (!fs.existsSync(this.templatesDir)) return;

    this.watcher = fs.watch(
      this.templatesDir,
      { persistent: false },
      (_eventType, filename) => {
        if (this.closed) return;
        if (filename) {
          const name = String(filename);
          if (
            !name.endsWith('.json') ||
            name.endsWith('.schema.json') ||
            name.startsWith('.')
          ) {
            return;
          }
        }
        if (this.debounceTimer) {
          clearTimeout(this.debounceTimer);
        }
        this.debounceTimer = setTimeout(() => {
          this.debounceTimer = null;
          if (this.closed) return;
          const changed = this.syncCacheFromDisk();
          if (changed) {
            this.onTemplatesChanged?.();
          }
        }, 60);
      }
    );
  }

  close(): void {
    this.closed = true;
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.watcher) {
      this.watcher.close();
      this.watcher = null;
    }
  }
}
