import {
  LibraryZipManifestSchema,
  type AssociationCard,
  type DailySubStepItem,
  type LibraryZipManifest,
  type SymbolItem,
  type SymbolReference,
  type TemplateSlotSubStep,
} from '@plan-e/shared';
import { and, eq, gte } from 'drizzle-orm';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { BUILTIN_SYMBOLS, renderBuiltinSvg } from '../assets/builtinSymbols.js';
import type { DatabaseContext } from '../db/index.js';
import {
  dailyPlansTable,
  displayOverridesTable,
  dutiesTable,
  recurringAppointmentsTable,
  symbolLibrariesTable,
  symbolsTable,
  symbolUsageStatsTable,
  templateSlotsTable,
} from '../db/schema.js';
import { unlinkUploadIfOwned, validateImageExtension } from '../lib/multipart.js';
import { listAllSymbols, listLibraries, safeJsonParse } from './repository.js';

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
  }
  return CUSTOM_DEFAULT_LIBRARY_ID;
}

export function findSymbolReferences(
  dbCtx: DatabaseContext,
  symbolId: string,
  todayDate: string
): SymbolReference[] {
  const refs: SymbolReference[] = [];

  const allSlots = dbCtx.db.select().from(templateSlotsTable).all();
  for (const s of allSlots) {
    const subSteps = safeJsonParse<TemplateSlotSubStep[]>(s.subStepsJson, []);
    if (s.fixedSymbolId === symbolId || subSteps.some((step) => step.symbolId === symbolId)) {
      refs.push({ kind: 'template_slot', label: s.title });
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
    const subStepOverrides = safeJsonParse<Record<string, DailySubStepItem[]>>(
      plan.slotSubStepOverridesJson,
      {}
    );
    const cards = [...Object.values(slotEntries).flat(), ...specialAppts];
    const usedInSubSteps = Object.values(subStepOverrides)
      .flat()
      .some((step) => step.symbolId === symbolId);
    if (cards.some((c) => c.symbols.some((s) => s.symbolId === symbolId)) || usedInSubSteps) {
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

export function recordSymbolUsage(
  dbCtx: DatabaseContext,
  symbolId: string,
  slotId?: string
): void {
  const sym = dbCtx.db
    .select()
    .from(symbolsTable)
    .where(eq(symbolsTable.id, symbolId))
    .get();
  if (!sym) return;

  const nowIso = new Date().toISOString();
  const keys = slotId ? ['global', `slot:${slotId}`] : ['global'];

  const tx = dbCtx.sqlite.transaction(() => {
    for (const contextKey of keys) {
      const existing = dbCtx.db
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
        dbCtx.db
          .update(symbolUsageStatsTable)
          .set({ useCount: existing.useCount + 1, lastUsedAt: nowIso })
          .where(eq(symbolUsageStatsTable.id, existing.id))
          .run();
      } else {
        dbCtx.db
          .insert(symbolUsageStatsTable)
          .values({
            id: `usage-${crypto.randomUUID().slice(0, 10)}`,
            symbolId,
            contextKey,
            useCount: 1,
            lastUsedAt: nowIso,
          })
          .run();
      }
    }
  });

  tx();
}

function resolveSymbolImageBuffer(
  sym: SymbolItem,
  uploadsDir: string
): { buffer: Buffer; ext: string } | null {
  if (sym.imageUrl.startsWith('/media/builtin/')) {
    const slug = sym.imageUrl.slice('/media/builtin/'.length).replace(/\.svg$/i, '');
    const builtin = BUILTIN_SYMBOLS.find((b) => b.slug === slug);
    const svg = builtin ? renderBuiltinSvg(builtin.slug) : null;
    if (!svg) return null;
    return { buffer: Buffer.from(svg, 'utf-8'), ext: 'svg' };
  }

  if (sym.imageUrl.startsWith('/media/uploads/')) {
    const rel = sym.imageUrl.slice('/media/uploads/'.length);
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
      ...(sym.conceptKey ? { conceptKey: sym.conceptKey } : {}),
      tags: sym.tags,
      synonyms: sym.synonyms,
      translations: sym.translations ?? {},
      customProps: sym.customProps ?? {},
    });
  });

  const manifest: LibraryZipManifest = {
    format: 'plan-e-symbol-library-v1',
    name: lib.name,
    description: lib.description,
    exportedAt: new Date().toISOString(),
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
    conceptKey: string | null;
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

      preparedSymbols.push({
        id: `sym-${crypto.randomUUID().slice(0, 8)}`,
        label: symDef.label,
        imageUrl: `/media/uploads/libraries/${newLibId}/${outName}`,
        category: symDef.category,
        conceptKey: symDef.conceptKey ?? null,
        tagsJson: JSON.stringify(symDef.tags),
        synonymsJson: JSON.stringify(symDef.synonyms),
        translationsJson: JSON.stringify(symDef.translations),
        customPropsJson: JSON.stringify(symDef.customProps),
      });
    });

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
            conceptKey: s.conceptKey,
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
