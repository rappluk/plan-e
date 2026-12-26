import {
  normalizeCategoryPaths,
  type LibraryZipManifest,
  type SymbolCategoryMeta,
} from '@plan-e/shared';
import { eq } from 'drizzle-orm';
import { strToU8, zipSync } from 'fflate';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseContext } from '../../db/index.js';
import { symbolLibrariesTable, symbolsTable } from '../../db/schema.js';
import { safeJsonParse } from '../../services/repository.js';
import { invalidateSymbolIndex } from '../../services/symbolIndexCache.js';
import { getNextLibraryPriority } from '../../services/symbolService.js';
import type { NormalizedSymbolPack } from './types.js';

function sanitizeFileSegment(raw: string): string {
  return (
    raw
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'item'
  );
}

/**
 * Writes a normalized symbol pack as a portable `.plan-e-lib.zip` archive.
 * Uses ZIP store level 0 for already-compressed raster images (.webp/.png/.jpg)
 * to keep memory usage and CPU overhead low even for 10,000+ symbol libraries.
 */
export function writePlanELibZip(
  pack: NormalizedSymbolPack,
  outputPath: string
): { outputPath: string; symbolCount: number; sizeBytes: number } {
  const files: Record<string, [Uint8Array, { level: 0 | 6 }]> = {};
  const manifestSymbols: LibraryZipManifest['symbols'] = [];

  pack.symbols.forEach((sym, idx) => {
    const ext = sym.imageExt;
    const relPath = `images/${idx}-${sanitizeFileSegment(sym.externalId || sym.label)}.${ext}`;
    const level: 0 | 6 = ext === 'svg' ? 6 : 0;
    files[relPath] = [new Uint8Array(sym.imageBuffer), { level }];

    const normalizedPaths =
      sym.categoryPaths && sym.categoryPaths.length > 0
        ? normalizeCategoryPaths(sym.categoryPaths)
        : [];
    const primaryCategory = normalizedPaths[0]?.[0] ?? sym.category;
    const primarySubcategory = normalizedPaths[0]?.[1] ?? sym.subcategory ?? undefined;

    manifestSymbols.push({
      file: relPath,
      label: sym.label,
      category: primaryCategory,
      ...(primarySubcategory ? { subcategory: primarySubcategory } : {}),
      ...(normalizedPaths.length > 0 ? { categoryPaths: normalizedPaths } : {}),
      tags: sym.tags,
      synonyms: sym.synonyms,
      translations: sym.translations,
      customProps: {
        ...(sym.customProps ?? {}),
        externalId: sym.externalId,
      },
    });
  });

  const manifestCategories: NonNullable<LibraryZipManifest['categories']> = {};
  if (pack.categories) {
    for (const [catKey, meta] of Object.entries(pack.categories)) {
      const entry: { colorHex?: string; imageFile?: string } = {};
      if (meta.colorHex) {
        entry.colorHex = meta.colorHex;
      }
      if (meta.imageBuffer && meta.imageExt) {
        const relPath = `categories/${sanitizeFileSegment(catKey)}.${meta.imageExt}`;
        const level: 0 | 6 = meta.imageExt === 'svg' ? 6 : 0;
        files[relPath] = [new Uint8Array(meta.imageBuffer), { level }];
        entry.imageFile = relPath;
      }
      if (entry.colorHex || entry.imageFile) {
        manifestCategories[catKey] = entry;
      }
    }
  }

  const manifest: LibraryZipManifest = {
    format: 'plan-e-symbol-library-v1',
    name: pack.name,
    description: pack.description,
    exportedAt: new Date().toISOString(),
    ...(Object.keys(manifestCategories).length > 0
      ? { categories: manifestCategories }
      : {}),
    symbols: manifestSymbols,
  };

  files['manifest.json'] = [strToU8(JSON.stringify(manifest, null, 2)), { level: 6 }];

  const zipped = zipSync(files);
  const resolvedOut = path.resolve(outputPath);
  fs.mkdirSync(path.dirname(resolvedOut), { recursive: true });
  fs.writeFileSync(resolvedOut, Buffer.from(zipped));

  return {
    outputPath: resolvedOut,
    symbolCount: manifestSymbols.length,
    sizeBytes: zipped.byteLength,
  };
}

export interface DirectImportResult {
  libraryId: string;
  inserted: number;
  updated: number;
  total: number;
}

/**
 * Atomically upserts a normalized symbol pack directly into SQLite and `data/uploads/libraries/<libraryId>/`.
 * Matching is done by `customProps.externalId` (falling back to label + category) so re-running
 * an import updates metadata/images without breaking existing symbol IDs referenced in plans or duties.
 */
export function importPackDirect(
  dbCtx: DatabaseContext,
  uploadsDir: string,
  pack: NormalizedSymbolPack
): DirectImportResult {
  const libDir = path.join(uploadsDir, 'libraries', pack.libraryId);
  fs.mkdirSync(libDir, { recursive: true });

  // Write category images first
  const categoryMeta: Record<string, SymbolCategoryMeta> = {};
  if (pack.categories) {
    for (const [catKey, meta] of Object.entries(pack.categories)) {
      const entry: SymbolCategoryMeta = {};
      if (meta.colorHex) entry.colorHex = meta.colorHex;
      if (meta.imageBuffer && meta.imageExt) {
        const filename = `cat-${sanitizeFileSegment(catKey)}.${meta.imageExt}`;
        fs.writeFileSync(path.join(libDir, filename), meta.imageBuffer);
        entry.imageUrl = `/media/uploads/libraries/${pack.libraryId}/${filename}`;
      }
      if (entry.colorHex || entry.imageUrl) {
        categoryMeta[catKey] = entry;
      }
    }
  }

  // Write symbol assets to disk before SQLite transaction
  const staged = pack.symbols.map((sym) => {
    const safeExtId = sanitizeFileSegment(sym.externalId);
    const filename = `${safeExtId}.${sym.imageExt}`;
    const fullPath = path.join(libDir, filename);
    fs.writeFileSync(fullPath, sym.imageBuffer);
    return {
      sym,
      imageUrl: `/media/uploads/libraries/${pack.libraryId}/${filename}`,
      customProps: {
        ...(sym.customProps ?? {}),
        externalId: sym.externalId,
      },
    };
  });

  let inserted = 0;
  let updated = 0;

  const tx = dbCtx.sqlite.transaction(() => {
    const existingLib = dbCtx.db
      .select()
      .from(symbolLibrariesTable)
      .where(eq(symbolLibrariesTable.id, pack.libraryId))
      .get();

    if (!existingLib) {
      dbCtx.db
        .insert(symbolLibrariesTable)
        .values({
          id: pack.libraryId,
          name: pack.name,
          description: pack.description,
          enabled: true,
          isBuiltin: false,
          priority: getNextLibraryPriority(dbCtx),
          categoryMetaJson: JSON.stringify(categoryMeta),
        })
        .run();
    } else {
      const prevMeta = safeJsonParse<Record<string, SymbolCategoryMeta>>(
        existingLib.categoryMetaJson,
        {}
      );
      dbCtx.db
        .update(symbolLibrariesTable)
        .set({
          name: pack.name,
          description: pack.description,
          categoryMetaJson: JSON.stringify({ ...prevMeta, ...categoryMeta }),
        })
        .where(eq(symbolLibrariesTable.id, pack.libraryId))
        .run();
    }

    const existingRows = dbCtx.db
      .select()
      .from(symbolsTable)
      .where(eq(symbolsTable.libraryId, pack.libraryId))
      .all();

    const byExternalId = new Map<string, typeof symbolsTable.$inferSelect>();
    for (const row of existingRows) {
      const props = safeJsonParse<Record<string, unknown>>(row.customPropsJson, {});
      if (typeof props.externalId === 'string' && props.externalId.trim()) {
        byExternalId.set(props.externalId.trim(), row);
      }
    }

    for (const { sym, imageUrl, customProps } of staged) {
      const normalizedPaths =
        sym.categoryPaths && sym.categoryPaths.length > 0
          ? normalizeCategoryPaths(sym.categoryPaths)
          : [];
      const primaryCategory = normalizedPaths[0]?.[0] ?? sym.category;
      const primarySubcategory =
        normalizedPaths[0]?.[1] ?? sym.subcategory?.trim() ?? null;
      const existing = byExternalId.get(sym.externalId);
      if (existing) {
        dbCtx.db
          .update(symbolsTable)
          .set({
            label: sym.label,
            imageUrl,
            category: primaryCategory,
            subcategory: primarySubcategory,
            categoryPathsJson: JSON.stringify(normalizedPaths),
            tagsJson: JSON.stringify(sym.tags),
            synonymsJson: JSON.stringify(sym.synonyms),
            translationsJson: JSON.stringify(sym.translations),
            customPropsJson: JSON.stringify(customProps),
          })
          .where(eq(symbolsTable.id, existing.id))
          .run();
        updated += 1;
      } else {
        const shortHash = crypto
          .createHash('sha1')
          .update(`${pack.libraryId}:${sym.externalId}`)
          .digest('hex')
          .slice(0, 10);
        const symId = `sym-${sanitizeFileSegment(pack.libraryId.replace(/^lib-/, ''))}-${shortHash}`;
        dbCtx.db
          .insert(symbolsTable)
          .values({
            id: symId,
            libraryId: pack.libraryId,
            label: sym.label,
            imageUrl,
            category: primaryCategory,
            subcategory: primarySubcategory,
            categoryPathsJson: JSON.stringify(normalizedPaths),
            validForDate: null,
            tagsJson: JSON.stringify(sym.tags),
            synonymsJson: JSON.stringify(sym.synonyms),
            translationsJson: JSON.stringify(sym.translations),
            customPropsJson: JSON.stringify(customProps),
          })
          .run();
        inserted += 1;
      }
    }
  });

  tx();
  invalidateSymbolIndex(dbCtx.db);

  return {
    libraryId: pack.libraryId,
    inserted,
    updated,
    total: staged.length,
  };
}
