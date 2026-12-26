import {
  buildTemplateSlotContextKey,
  LibraryZipManifestSchema,
  normalizeCategoryPaths,
  SPECIAL_APPOINTMENTS_SLOT_KEY,
  type AssociationCard,
  type LibraryZipManifest,
  type RecordSymbolUsageInput,
  type SymbolCategoryMeta,
  type SymbolItem,
  type SymbolReference,
  type SymbolUsageStat,
} from '@plan-e/shared';
import { and, eq, gte } from 'drizzle-orm';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AppDb, DatabaseContext } from '../db/index.js';
import {
  dailyPlansTable,
  displayOverridesTable,
  dutiesTable,
  recurringAppointmentsTable,
  symbolLibrariesTable,
  symbolsTable,
  symbolUsageHistoryTable,
  symbolUsageStatsTable,
} from '../db/schema.js';
import { unlinkUploadIfOwned, validateImageExtension } from '../lib/multipart.js';
import { listAllSymbols, listLibraries, safeJsonParse } from './repository.js';
import { invalidateSymbolIndex } from './symbolIndexCache.js';
import type { TemplateFileStore } from './templateFileStore.js';

export const CUSTOM_DEFAULT_LIBRARY_ID = 'lib-custom-default';

export function getNextLibraryPriority(dbCtx: DatabaseContext): number {
  const libs = listLibraries(dbCtx.db);
  const maxPriority = libs.reduce((max, l) => Math.max(max, l.priority), 0);
  return Math.max(100, maxPriority + 10);
}

export function ensureCustomDefaultLibrary(dbCtx: DatabaseContext): string {
  const existing = dbCtx.db
    .select()
    .from(symbolLibrariesTable)
    .where(eq(symbolLibrariesTable.id, CUSTOM_DEFAULT_LIBRARY_ID))
    .get();
  if (!existing) {
    dbCtx.db
      .insert(symbolLibrariesTable)
      .values({
        id: CUSTOM_DEFAULT_LIBRARY_ID,
        name: 'Eigene Symbole',
        description: 'Selbst hochgeladene Fotos und Piktogramme',
        enabled: true,
        isBuiltin: false,
        priority: getNextLibraryPriority(dbCtx),
      })
      .run();
    invalidateSymbolIndex(dbCtx.db);
  }
  return CUSTOM_DEFAULT_LIBRARY_ID;
}

export function findSymbolReferences(
  dbCtx: DatabaseContext,
  templateFileStore: TemplateFileStore,
  symbolId: string,
  todayDate: string
): SymbolReference[] {
  const refs: SymbolReference[] = [];

  for (const tpl of templateFileStore.listTemplates()) {
    for (const slot of tpl.slots) {
      if (slot.fixedSymbolId === symbolId) {
        refs.push({ kind: 'template_slot', label: slot.title });
      }
    }
  }

  const duties = dbCtx.db
    .select()
    .from(dutiesTable)
    .where(eq(dutiesTable.symbolId, symbolId))
    .all();
  for (const d of duties) {
    refs.push({ kind: 'duty', label: d.name });
  }

  const recurring = dbCtx.db
    .select()
    .from(recurringAppointmentsTable)
    .where(eq(recurringAppointmentsTable.symbolId, symbolId))
    .all();
  for (const r of recurring) {
    refs.push({ kind: 'recurring_appointment', label: r.label || r.startTime });
  }

  const activePlans = dbCtx.db
    .select()
    .from(dailyPlansTable)
    .where(gte(dailyPlansTable.date, todayDate))
    .all();

  for (const plan of activePlans) {
    const slotEntries = safeJsonParse<Record<string, AssociationCard[]>>(
      plan.slotEntriesJson,
      {}
    );
    const specialAppts = safeJsonParse<AssociationCard[]>(
      plan.specialAppointmentsJson,
      []
    );
    const cards = [...Object.values(slotEntries).flat(), ...specialAppts];
    if (cards.some((c) => c.symbols.some((s) => s.symbolId === symbolId))) {
      refs.push({ kind: 'daily_plan', label: plan.date });
    }
  }

  const overrides = dbCtx.db
    .select()
    .from(displayOverridesTable)
    .where(gte(displayOverridesTable.date, todayDate))
    .all();
  for (const ov of overrides) {
    const items = safeJsonParse<Array<{ symbol?: { id?: string } }>>(ov.itemsJson, []);
    if (items.some((i) => i.symbol?.id === symbolId)) {
      refs.push({ kind: 'display_override', label: `${ov.date} (${ov.displayId})` });
    }
  }

  return refs;
}

export function buildUsageContextKeys(
  templateId?: string | null,
  slotId?: string | null
): string[] {
  const keys = ['global'];
  if (templateId && slotId) {
    keys.push(buildTemplateSlotContextKey(templateId, slotId));
  }
  if (slotId) {
    keys.push(`slot:${slotId}`);
  }
  return keys;
}

export function upsertSymbolUsageStat(
  db: AppDb,
  symbolId: string,
  contextKey: string,
  usedAt: string,
  amount = 1,
  mode: 'increment' | 'min' = 'increment'
): void {
  const existing = db
    .select()
    .from(symbolUsageStatsTable)
    .where(
      and(
        eq(symbolUsageStatsTable.symbolId, symbolId),
        eq(symbolUsageStatsTable.contextKey, contextKey)
      )
    )
    .get();

  if (existing) {
    const nextCount =
      mode === 'min'
        ? Math.max(existing.useCount, amount)
        : existing.useCount + amount;
    const nextLastUsedAt = usedAt > existing.lastUsedAt ? usedAt : existing.lastUsedAt;
    db.update(symbolUsageStatsTable)
      .set({ useCount: nextCount, lastUsedAt: nextLastUsedAt })
      .where(eq(symbolUsageStatsTable.id, existing.id))
      .run();
  } else {
    db.insert(symbolUsageStatsTable)
      .values({
        id: `usage-${crypto.randomUUID().slice(0, 10)}`,
        symbolId,
        contextKey,
        useCount: amount,
        lastUsedAt: usedAt,
      })
      .run();
  }
}

export function recordSymbolUsage(
  dbCtx: DatabaseContext,
  input: RecordSymbolUsageInput
): SymbolUsageStat[] {
  const sym = dbCtx.db
    .select()
    .from(symbolsTable)
    .where(eq(symbolsTable.id, input.symbolId))
    .get();
  if (!sym) return [];

  const nowIso = new Date().toISOString();
  const keys = buildUsageContextKeys(input.templateId, input.slotId);

  const tx = dbCtx.sqlite.transaction(() => {
    dbCtx.db
      .insert(symbolUsageHistoryTable)
      .values({
        id: `uh-${crypto.randomUUID().slice(0, 10)}`,
        symbolId: input.symbolId,
        templateId: input.templateId ?? null,
        slotId: input.slotId ?? null,
        planDate: input.planDate ?? null,
        usedAt: nowIso,
      })
      .run();

    for (const contextKey of keys) {
      upsertSymbolUsageStat(dbCtx.db, input.symbolId, contextKey, nowIso);
    }
  });

  tx();

  return dbCtx.db
    .select()
    .from(symbolUsageStatsTable)
    .where(eq(symbolUsageStatsTable.symbolId, input.symbolId))
    .all()
    .map((r) => ({
      symbolId: r.symbolId,
      contextKey: r.contextKey,
      useCount: r.useCount,
      lastUsedAt: r.lastUsedAt,
    }));
}

/**
 * Ensures every `(planDate, templateId, slotId, symbolId)` present in a published
 * plan is recorded once in `symbol_usage_history` + `symbol_usage_stats` without
 * double-counting picks already logged that day via the picker.
 */
export function syncPlanSymbolUsageHistory(
  db: AppDb,
  params: {
    planDate: string;
    templateId: string;
    slotEntries: Record<string, AssociationCard[]>;
    specialAppointments: AssociationCard[];
    usedAt?: string;
  }
): void {
  const pairs = new Map<string, { slotId: string; symbolId: string }>();
  const addCards = (slotId: string, cards: AssociationCard[]) => {
    for (const card of cards) {
      for (const symRef of card.symbols) {
        if (!symRef.symbolId) continue;
        const key = `${slotId}\0${symRef.symbolId}`;
        if (!pairs.has(key)) {
          pairs.set(key, { slotId, symbolId: symRef.symbolId });
        }
      }
    }
  };

  for (const [slotId, cards] of Object.entries(params.slotEntries)) {
    addCards(slotId, cards);
  }
  addCards(SPECIAL_APPOINTMENTS_SLOT_KEY, params.specialAppointments);

  if (pairs.size === 0) return;

  const existingSymbolIds = new Set(
    db
      .select({ id: symbolsTable.id })
      .from(symbolsTable)
      .all()
      .map((s) => s.id)
  );
  const usedAt = params.usedAt ?? new Date().toISOString();

  for (const { slotId, symbolId } of pairs.values()) {
    if (!existingSymbolIds.has(symbolId)) continue;

    const alreadyLogged = db
      .select({ id: symbolUsageHistoryTable.id })
      .from(symbolUsageHistoryTable)
      .where(
        and(
          eq(symbolUsageHistoryTable.planDate, params.planDate),
          eq(symbolUsageHistoryTable.templateId, params.templateId),
          eq(symbolUsageHistoryTable.slotId, slotId),
          eq(symbolUsageHistoryTable.symbolId, symbolId)
        )
      )
      .get();

    if (alreadyLogged) continue;

    db.insert(symbolUsageHistoryTable)
      .values({
        id: `uh-${crypto.randomUUID().slice(0, 10)}`,
        symbolId,
        templateId: params.templateId,
        slotId,
        planDate: params.planDate,
        usedAt,
      })
      .run();

    for (const contextKey of buildUsageContextKeys(params.templateId, slotId)) {
      upsertSymbolUsageStat(db, symbolId, contextKey, usedAt);
    }
  }
}

function resolveMediaUrlBuffer(
  imageUrl: string,
  uploadsDir: string
): { buffer: Buffer; ext: string } | null {
  if (imageUrl.startsWith('/media/uploads/')) {
    const rel = imageUrl.slice('/media/uploads/'.length);
    const resolvedRoot = path.resolve(uploadsDir);
    const fullPath = path.resolve(resolvedRoot, rel);
    if (
      (fullPath === resolvedRoot || fullPath.startsWith(`${resolvedRoot}${path.sep}`)) &&
      fs.existsSync(fullPath)
    ) {
      const ext = path.extname(fullPath).replace(/^\./, '').toLowerCase() || 'png';
      return { buffer: fs.readFileSync(fullPath), ext };
    }
  }
  return null;
}

function resolveSymbolImageBuffer(
  sym: SymbolItem,
  uploadsDir: string
): { buffer: Buffer; ext: string } | null {
  return resolveMediaUrlBuffer(sym.imageUrl, uploadsDir);
}

function sanitizeSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'symbol-library'
  );
}

export function exportLibraryZip(
  dbCtx: DatabaseContext,
  libraryId: string,
  uploadsDir: string
): { zipBuffer: Buffer; filename: string } | null {
  const lib = dbCtx.db
    .select()
    .from(symbolLibrariesTable)
    .where(eq(symbolLibrariesTable.id, libraryId))
    .get();
  if (!lib) return null;

  const symbols = listAllSymbols(dbCtx.db, libraryId, false);
  const files: Record<string, Uint8Array> = {};
  const manifestSymbols: LibraryZipManifest['symbols'] = [];

  symbols.forEach((sym, idx) => {
    const resolved = resolveSymbolImageBuffer(sym, uploadsDir);
    if (!resolved) return;
    const fileRel = `images/${idx}-${sanitizeSlug(sym.label)}.${resolved.ext}`;
    files[fileRel] = new Uint8Array(resolved.buffer);
    manifestSymbols.push({
      file: fileRel,
      label: sym.label,
      category: sym.category,
      ...(sym.subcategory ? { subcategory: sym.subcategory } : {}),
      ...(sym.categoryPaths && sym.categoryPaths.length > 0
        ? { categoryPaths: sym.categoryPaths }
        : {}),
      tags: sym.tags,
      synonyms: sym.synonyms,
      translations: sym.translations ?? {},
      customProps: sym.customProps ?? {},
    });
  });

  const categoryMeta = safeJsonParse<Record<string, SymbolCategoryMeta>>(
    lib.categoryMetaJson,
    {}
  );
  const manifestCategories: NonNullable<LibraryZipManifest['categories']> = {};
  for (const [catKey, meta] of Object.entries(categoryMeta)) {
    const entry: { colorHex?: string; imageFile?: string } = {};
    if (meta.colorHex) {
      entry.colorHex = meta.colorHex;
    }
    if (meta.imageUrl) {
      const resolved = resolveMediaUrlBuffer(meta.imageUrl, uploadsDir);
      if (resolved) {
        const catFileRel = `categories/${sanitizeSlug(catKey)}.${resolved.ext}`;
        files[catFileRel] = new Uint8Array(resolved.buffer);
        entry.imageFile = catFileRel;
      }
    }
    if (entry.colorHex || entry.imageFile) {
      manifestCategories[catKey] = entry;
    }
  }

  const manifest: LibraryZipManifest = {
    format: 'plan-e-symbol-library-v1',
    name: lib.name,
    description: lib.description,
    exportedAt: new Date().toISOString(),
    ...(Object.keys(manifestCategories).length > 0
      ? { categories: manifestCategories }
      : {}),
    symbols: manifestSymbols,
  };

  files['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2));
  const zipped = zipSync(files, { level: 6 });

  return {
    zipBuffer: Buffer.from(zipped),
    filename: `${sanitizeSlug(lib.name)}.plan-e-lib.zip`,
  };
}

export function importLibraryZip(
  dbCtx: DatabaseContext,
  zipBuffer: Buffer,
  uploadsDir: string
): { libraryId: string; name: string; symbolCount: number } {
  const entries = unzipSync(new Uint8Array(zipBuffer));
  const manifestRaw = entries['manifest.json'];
  if (!manifestRaw) {
    throw new Error('Archive is missing manifest.json');
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(strFromU8(manifestRaw));
  } catch {
    throw new Error('manifest.json is not valid JSON');
  }

  const parsedManifest = LibraryZipManifestSchema.safeParse(parsedJson);
  if (!parsedManifest.success) {
    throw new Error(`Invalid manifest.json: ${parsedManifest.error.message}`);
  }
  const manifest = parsedManifest.data;

  const newLibId = `lib-${crypto.randomUUID().slice(0, 8)}`;
  const targetDir = path.join(uploadsDir, 'libraries', newLibId);
  fs.mkdirSync(targetDir, { recursive: true });

  const preparedSymbols: Array<{
    id: string;
    label: string;
    imageUrl: string;
    category: string;
    subcategory: string | null;
    categoryPathsJson: string;
    tagsJson: string;
    synonymsJson: string;
    translationsJson: string;
    customPropsJson: string;
  }> = [];

  try {
    manifest.symbols.forEach((symDef, idx) => {
      const normalizedRel = symDef.file.replace(/^\.\//, '').replace(/\\/g, '/');
      if (normalizedRel.includes('..')) {
        throw new Error(`Unsafe archive path: ${symDef.file}`);
      }
      const imgBytes = entries[normalizedRel];
      if (!imgBytes) {
        throw new Error(`Missing image in archive: ${symDef.file}`);
      }
      const ext = validateImageExtension(normalizedRel);
      if (!ext) {
        throw new Error(`Unsupported image extension in archive: ${symDef.file}`);
      }

      const outName = `${idx}-${crypto.randomUUID().slice(0, 6)}.${ext}`;
      fs.writeFileSync(path.join(targetDir, outName), Buffer.from(imgBytes));

      const normalizedPaths =
        symDef.categoryPaths && symDef.categoryPaths.length > 0
          ? normalizeCategoryPaths(symDef.categoryPaths)
          : [];
      const primaryCategory = normalizedPaths[0]?.[0] ?? symDef.category;
      const primarySubcategory =
        normalizedPaths[0]?.[1] ?? symDef.subcategory?.trim() ?? null;

      preparedSymbols.push({
        id: `sym-${crypto.randomUUID().slice(0, 8)}`,
        label: symDef.label,
        imageUrl: `/media/uploads/libraries/${newLibId}/${outName}`,
        category: primaryCategory,
        subcategory: primarySubcategory,
        categoryPathsJson: JSON.stringify(normalizedPaths),
        tagsJson: JSON.stringify(symDef.tags),
        synonymsJson: JSON.stringify(symDef.synonyms),
        translationsJson: JSON.stringify(symDef.translations),
        customPropsJson: JSON.stringify(symDef.customProps),
      });
    });

    const importedCategoryMeta: Record<string, SymbolCategoryMeta> = {};
    if (manifest.categories) {
      for (const [rawCat, catDef] of Object.entries(manifest.categories)) {
        const catKey = rawCat.trim();
        if (!catKey) continue;
        const entry: SymbolCategoryMeta = {};
        if (catDef.colorHex) {
          entry.colorHex = catDef.colorHex;
        }
        if (catDef.imageFile) {
          const normalizedRel = catDef.imageFile.replace(/^\.\//, '').replace(/\\/g, '/');
          if (normalizedRel.includes('..')) {
            throw new Error(`Unsafe archive path: ${catDef.imageFile}`);
          }
          const imgBytes = entries[normalizedRel];
          if (!imgBytes) {
            throw new Error(`Missing category image in archive: ${catDef.imageFile}`);
          }
          const ext = validateImageExtension(normalizedRel);
          if (!ext) {
            throw new Error(
              `Unsupported category image extension in archive: ${catDef.imageFile}`
            );
          }
          const outName = `cat-${sanitizeSlug(catKey)}-${crypto.randomUUID().slice(0, 6)}.${ext}`;
          fs.writeFileSync(path.join(targetDir, outName), Buffer.from(imgBytes));
          entry.imageUrl = `/media/uploads/libraries/${newLibId}/${outName}`;
        }
        if (entry.colorHex || entry.imageUrl) {
          importedCategoryMeta[catKey] = entry;
        }
      }
    }

    const nextPriority = getNextLibraryPriority(dbCtx);
    const tx = dbCtx.sqlite.transaction(() => {
      dbCtx.db
        .insert(symbolLibrariesTable)
        .values({
          id: newLibId,
          name: manifest.name,
          description: manifest.description,
          enabled: true,
          isBuiltin: false,
          priority: nextPriority,
          categoryMetaJson: JSON.stringify(importedCategoryMeta),
        })
        .run();

      for (const s of preparedSymbols) {
        dbCtx.db
          .insert(symbolsTable)
          .values({
            id: s.id,
            libraryId: newLibId,
            label: s.label,
            imageUrl: s.imageUrl,
            category: s.category,
            subcategory: s.subcategory,
            categoryPathsJson: s.categoryPathsJson,
            validForDate: null,
            tagsJson: s.tagsJson,
            synonymsJson: s.synonymsJson,
            translationsJson: s.translationsJson,
            customPropsJson: s.customPropsJson,
          })
          .run();
      }
    });

    tx();
    invalidateSymbolIndex(dbCtx.db);
  } catch (err) {
    fs.rmSync(targetDir, { recursive: true, force: true });
    throw err;
  }

  return {
    libraryId: newLibId,
    name: manifest.name,
    symbolCount: preparedSymbols.length,
  };
}

export function deleteLibraryUploads(
  uploadsDir: string,
  libraryId: string,
  symbols: SymbolItem[]
): void {
  for (const sym of symbols) {
    unlinkUploadIfOwned(uploadsDir, sym.imageUrl);
  }
  const libDir = path.join(uploadsDir, 'libraries', libraryId);
  if (fs.existsSync(libDir)) {
    fs.rmSync(libDir, { recursive: true, force: true });
  }
}
