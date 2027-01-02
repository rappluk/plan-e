import {
  CreateLibraryInputSchema,
  DateStringSchema,
  getSymbolCategoryPaths,
  getTranslationValuesForLanguage,
  normalizeCategoryPaths,
  normalizeLanguageCode,
  RecordSymbolUsageInputSchema,
  ReorderLibrariesInputSchema,
  UpdateLibraryInputSchema,
  UpdateSymbolInputSchema,
  type SlotType,
  type SymbolCategoryMeta,
  type SymbolReference,
} from '@plan-e/shared';
import { and, asc, desc, eq, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseContext } from '../db/index.js';
import { symbolLibrariesTable, symbolsTable } from '../db/schema.js';
import {
  parseMultipartRequest,
  unlinkUploadIfOwned,
  validateImageExtension,
} from '../lib/multipart.js';
import {
  getLocalTodayDate,
  listAllSymbols,
  listLibrariesWithCategories,
  listSymbolUsageHistory,
  listSymbolUsageStats,
  mapLibraryRow,
  mapSymbolRow,
  safeJsonParse,
} from '../services/repository.js';
import {
  buildPickerBranch,
  buildPickerOverview,
  getSymbolIndex,
  invalidateSymbolIndex,
  searchPickerSymbols,
} from '../services/symbolIndexCache.js';
import {
  deleteLibraryUploads,
  ensureCustomDefaultLibrary,
  exportLibraryZip,
  findSymbolReferences,
  getNextLibraryPriority,
  importLibraryZip,
  recordSymbolUsage,
} from '../services/symbolService.js';
import type { TemplateFileStore } from '../services/templateFileStore.js';
import type { DisplayHub } from '../ws/displayHub.js';

function parseStringListField(raw: string | undefined): string[] {
  if (!raw || !raw.trim()) return [];
  const trimmed = raw.trim();
  if (trimmed.startsWith('[')) {
    return safeJsonParse<string[]>(trimmed, []);
  }
  return trimmed
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function safeDecodeCategory(raw: string): string | null {
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    return null;
  }
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

function isSafeAsciiLikeToken(token: string): boolean {
  return /^[\x20-\x7E]+$/.test(token) && !token.includes('"') && !token.includes('\\');
}

export function registerLibraryAndSymbolRoutes(
  app: FastifyInstance,
  dbCtx: DatabaseContext,
  hub: DisplayHub,
  uploadsDir: string,
  templateFileStore: TemplateFileStore
): void {
  // Libraries
  app.get('/api/libraries', async () => listLibrariesWithCategories(dbCtx.db));

  app.post('/api/libraries', async (req, reply) => {
    const parsed = CreateLibraryInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }
    const lib = {
      id: `lib-${crypto.randomUUID().slice(0, 8)}`,
      name: parsed.data.name,
      description: parsed.data.description,
      enabled: true,
      isBuiltin: false,
      priority: getNextLibraryPriority(dbCtx),
      categoryMetaJson: '{}',
    };
    dbCtx.db.insert(symbolLibrariesTable).values(lib).run();
    invalidateSymbolIndex(dbCtx.db);
    const created = dbCtx.db
      .select()
      .from(symbolLibrariesTable)
      .where(eq(symbolLibrariesTable.id, lib.id))
      .get();
    return reply.code(201).send(mapLibraryRow(created!));
  });

  app.post('/api/libraries/reorder', async (req, reply) => {
    const parsed = ReorderLibrariesInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }
    const orderedIds = parsed.data.orderedLibraryIds;
    const total = orderedIds.length;
    const tx = dbCtx.sqlite.transaction(() => {
      orderedIds.forEach((libId, idx) => {
        const priority = (total - idx) * 10;
        dbCtx.db
          .update(symbolLibrariesTable)
          .set({ priority })
          .where(eq(symbolLibrariesTable.id, libId))
          .run();
      });
    });
    tx();
    invalidateSymbolIndex(dbCtx.db);
    hub.broadcastAllDisplays();
    return listLibrariesWithCategories(dbCtx.db);
  });

  app.put<{ Params: { id: string } }>('/api/libraries/:id', async (req, reply) => {
    const existing = dbCtx.db
      .select()
      .from(symbolLibrariesTable)
      .where(eq(symbolLibrariesTable.id, req.params.id))
      .get();
    if (!existing) {
      return reply.code(404).send({ error: 'Library not found' });
    }

    const parsed = UpdateLibraryInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }

    let nextCategoryMetaJson = existing.categoryMetaJson;
    if (parsed.data.categoryMeta !== undefined) {
      const currentMeta = safeJsonParse<Record<string, SymbolCategoryMeta>>(
        existing.categoryMetaJson,
        {}
      );
      const nextMeta: Record<string, SymbolCategoryMeta> = { ...currentMeta };
      for (const [rawCat, patch] of Object.entries(parsed.data.categoryMeta)) {
        const cat = rawCat.trim();
        if (!cat) continue;
        const prev = nextMeta[cat] ?? {};
        const colorHex =
          patch.colorHex === undefined ? prev.colorHex : patch.colorHex;
        const imageUrl =
          patch.imageUrl === undefined ? prev.imageUrl : patch.imageUrl;
        if (!colorHex && !imageUrl) {
          delete nextMeta[cat];
        } else {
          nextMeta[cat] = {
            ...(colorHex ? { colorHex } : {}),
            ...(imageUrl ? { imageUrl } : {}),
          };
        }
      }
      nextCategoryMetaJson = JSON.stringify(nextMeta);
    }

    dbCtx.db
      .update(symbolLibrariesTable)
      .set({
        name: parsed.data.name ?? existing.name,
        description: parsed.data.description ?? existing.description,
        enabled: parsed.data.enabled ?? existing.enabled,
        categoryMetaJson: nextCategoryMetaJson,
      })
      .where(eq(symbolLibrariesTable.id, existing.id))
      .run();

    invalidateSymbolIndex(dbCtx.db);
    hub.broadcastAllDisplays();
    const updated = dbCtx.db
      .select()
      .from(symbolLibrariesTable)
      .where(eq(symbolLibrariesTable.id, existing.id))
      .get();
    return mapLibraryRow(updated!);
  });

  app.post<{ Params: { id: string; category: string } }>(
    '/api/libraries/:id/categories/:category/image',
    async (req, reply) => {
      const existing = dbCtx.db
        .select()
        .from(symbolLibrariesTable)
        .where(eq(symbolLibrariesTable.id, req.params.id))
        .get();
      if (!existing) {
        return reply.code(404).send({ error: 'Library not found' });
      }

      const category = safeDecodeCategory(req.params.category);
      if (category === null) {
        return reply.code(400).send({ error: 'Invalid category encoding' });
      }
      if (!category) {
        return reply.code(400).send({ error: 'Category is required' });
      }

      const { file } = await parseMultipartRequest(req);
      if (!file || file.buffer.length === 0) {
        return reply.code(400).send({ error: 'Image file is required' });
      }
      const ext = validateImageExtension(file.filename);
      if (!ext) {
        return reply.code(400).send({ error: 'Unsupported image format' });
      }

      const slug =
        category
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '') || 'category';
      const targetDir = path.join(uploadsDir, 'libraries', existing.id);
      fs.mkdirSync(targetDir, { recursive: true });
      const filename = `cat-${slug}-${crypto.randomUUID().slice(0, 6)}.${ext}`;
      fs.writeFileSync(path.join(targetDir, filename), file.buffer);

      const currentMeta = safeJsonParse<Record<string, SymbolCategoryMeta>>(
        existing.categoryMetaJson,
        {}
      );
      unlinkUploadIfOwned(uploadsDir, currentMeta[category]?.imageUrl);

      const nextMeta: Record<string, SymbolCategoryMeta> = {
        ...currentMeta,
        [category]: {
          ...(currentMeta[category]?.colorHex
            ? { colorHex: currentMeta[category].colorHex }
            : {}),
          imageUrl: `/media/uploads/libraries/${existing.id}/${filename}`,
        },
      };

      dbCtx.db
        .update(symbolLibrariesTable)
        .set({ categoryMetaJson: JSON.stringify(nextMeta) })
        .where(eq(symbolLibrariesTable.id, existing.id))
        .run();

      hub.broadcastAllDisplays();
      const updated = dbCtx.db
        .select()
        .from(symbolLibrariesTable)
        .where(eq(symbolLibrariesTable.id, existing.id))
        .get();
      return mapLibraryRow(updated!);
    }
  );

  app.delete<{ Params: { id: string; category: string } }>(
    '/api/libraries/:id/categories/:category/image',
    async (req, reply) => {
      const existing = dbCtx.db
        .select()
        .from(symbolLibrariesTable)
        .where(eq(symbolLibrariesTable.id, req.params.id))
        .get();
      if (!existing) {
        return reply.code(404).send({ error: 'Library not found' });
      }

      const category = safeDecodeCategory(req.params.category);
      if (category === null) {
        return reply.code(400).send({ error: 'Invalid category encoding' });
      }
      const currentMeta = safeJsonParse<Record<string, SymbolCategoryMeta>>(
        existing.categoryMetaJson,
        {}
      );
      const prevEntry = currentMeta[category];
      unlinkUploadIfOwned(uploadsDir, prevEntry?.imageUrl);

      const nextMeta: Record<string, SymbolCategoryMeta> = { ...currentMeta };
      if (prevEntry?.colorHex) {
        nextMeta[category] = { colorHex: prevEntry.colorHex };
      } else {
        delete nextMeta[category];
      }

      dbCtx.db
        .update(symbolLibrariesTable)
        .set({ categoryMetaJson: JSON.stringify(nextMeta) })
        .where(eq(symbolLibrariesTable.id, existing.id))
        .run();

      hub.broadcastAllDisplays();
      const updated = dbCtx.db
        .select()
        .from(symbolLibrariesTable)
        .where(eq(symbolLibrariesTable.id, existing.id))
        .get();
      return mapLibraryRow(updated!);
    }
  );

  app.delete<{ Params: { id: string } }>('/api/libraries/:id', async (req, reply) => {
    const existing = dbCtx.db
      .select()
      .from(symbolLibrariesTable)
      .where(eq(symbolLibrariesTable.id, req.params.id))
      .get();
    if (!existing) {
      return reply.code(404).send({ error: 'Library not found' });
    }

    const libSymbols = listAllSymbols(dbCtx.db, existing.id);
    const today = getLocalTodayDate();
    const allRefs: SymbolReference[] = [];
    for (const sym of libSymbols) {
      allRefs.push(...findSymbolReferences(dbCtx, templateFileStore, sym.id, today));
    }

    if (allRefs.length > 0) {
      return reply.code(409).send({
        code: 'LIBRARY_IN_USE',
        references: allRefs,
      });
    }

    deleteLibraryUploads(uploadsDir, existing.id, libSymbols);
    dbCtx.db
      .delete(symbolLibrariesTable)
      .where(eq(symbolLibrariesTable.id, existing.id))
      .run();
    invalidateSymbolIndex(dbCtx.db);
    hub.broadcastAllDisplays();
    return reply.code(204).send();
  });

  app.get<{ Params: { id: string } }>(
    '/api/libraries/:id/export',
    async (req, reply) => {
      const exported = exportLibraryZip(dbCtx, req.params.id, uploadsDir);
      if (!exported) {
        return reply.code(404).send({ error: 'Library not found' });
      }
      return reply
        .header('Content-Type', 'application/zip')
        .header('Content-Disposition', `attachment; filename="${exported.filename}"`)
        .send(exported.zipBuffer);
    }
  );

  app.post('/api/libraries/import', async (req, reply) => {
    const { file } = await parseMultipartRequest(req);
    if (!file || file.buffer.length === 0) {
      return reply.code(400).send({ error: 'Missing .zip archive file' });
    }
    try {
      const result = importLibraryZip(dbCtx, file.buffer, uploadsDir);
      const library = dbCtx.db
        .select()
        .from(symbolLibrariesTable)
        .where(eq(symbolLibrariesTable.id, result.libraryId))
        .get();
      return reply.code(201).send({
        library: mapLibraryRow(library!),
        symbolCount: result.symbolCount,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Invalid library archive';
      return reply.code(400).send({ error: message });
    }
  });

  // Symbols
  app.get<{ Querystring: { libraryId?: string; includeDisabled?: string; date?: string } }>(
    '/api/symbols',
    async (req) => {
      if (req.query.libraryId || req.query.includeDisabled === 'true') {
        return listAllSymbols(dbCtx.db, req.query.libraryId);
      }
      const parsedDate = DateStringSchema.safeParse(req.query.date);
      const symbolDate = parsedDate.success ? parsedDate.data : getLocalTodayDate();
      return getSymbolIndex(dbCtx.db, symbolDate).enabledSymbols;
    }
  );

  // Server-side fast endpoints for SymbolPickerModal (B-scale 13k+ symbols)
  app.get<{
    Querystring: {
      templateId?: string;
      slotId?: string;
      slotType?: string;
      preferredCategory?: string;
      date?: string;
      limit?: string;
    };
  }>('/api/symbols/picker/overview', async (req) => {
    const parsedDate = DateStringSchema.safeParse(req.query.date);
    const symbolDate = parsedDate.success ? parsedDate.data : getLocalTodayDate();
    const rawLimit = req.query.limit ? Number.parseInt(req.query.limit, 10) : 16;
    const limit = Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(rawLimit, 48) : 16;
    const rawSlotType = req.query.slotType;
    const slotType: SlotType | undefined =
      rawSlotType === 'meal' ||
      rawSlotType === 'activity' ||
      rawSlotType === 'duty' ||
      rawSlotType === 'info'
        ? rawSlotType
        : undefined;

    const index = getSymbolIndex(dbCtx.db, symbolDate);
    const usageStats = listSymbolUsageStats(dbCtx.db);
    return buildPickerOverview(index, usageStats, {
      templateId: req.query.templateId?.trim() || undefined,
      slotId: req.query.slotId?.trim() || undefined,
      slotType,
      preferredCategory: req.query.preferredCategory?.trim() || undefined,
      limit,
    });
  });

  app.get<{
    Querystring: {
      path?: string;
      templateId?: string;
      slotId?: string;
      date?: string;
      limit?: string;
      offset?: string;
      topFrequentLimit?: string;
    };
  }>('/api/symbols/picker/branch', async (req, reply) => {
    const rawPath = req.query.path;
    let parsedPath: string[] = [];
    if (rawPath) {
      try {
        const jsonVal = JSON.parse(rawPath);
        if (Array.isArray(jsonVal)) {
          parsedPath = jsonVal
            .filter((item): item is string => typeof item === 'string')
            .map((s) => s.trim())
            .filter(Boolean);
        }
      } catch {
        return reply.code(400).send({ error: 'Invalid path query parameter (expected JSON string array)' });
      }
    }
    const rawLimit = req.query.limit ? Number.parseInt(req.query.limit, 10) : 72;
    const rawOffset = req.query.offset ? Number.parseInt(req.query.offset, 10) : 0;
    const rawTopFreq = req.query.topFrequentLimit
      ? Number.parseInt(req.query.topFrequentLimit, 10)
      : 8;
    if (
      !Number.isFinite(rawLimit) ||
      rawLimit < 1 ||
      !Number.isFinite(rawOffset) ||
      rawOffset < 0
    ) {
      return reply.code(400).send({ error: 'Invalid limit or offset query parameter' });
    }
    const parsedDate = DateStringSchema.safeParse(req.query.date);
    const symbolDate = parsedDate.success ? parsedDate.data : getLocalTodayDate();
    const index = getSymbolIndex(dbCtx.db, symbolDate);
    const usageStats = listSymbolUsageStats(dbCtx.db);
    return buildPickerBranch(index, usageStats, {
      path: parsedPath,
      templateId: req.query.templateId?.trim() || undefined,
      slotId: req.query.slotId?.trim() || undefined,
      limit: Math.min(rawLimit, 200),
      offset: rawOffset,
      topFrequentLimit:
        Number.isFinite(rawTopFreq) && rawTopFreq >= 1 ? Math.min(rawTopFreq, 24) : 8,
    });
  });

  app.get<{
    Querystring: {
      q?: string;
      templateId?: string;
      slotId?: string;
      date?: string;
      limit?: string;
      offset?: string;
      categoryLabels?: string;
      lang?: string;
    };
  }>('/api/symbols/picker/search', async (req, reply) => {
    const rawLimit = req.query.limit ? Number.parseInt(req.query.limit, 10) : 72;
    const rawOffset = req.query.offset ? Number.parseInt(req.query.offset, 10) : 0;
    if (
      !Number.isFinite(rawLimit) ||
      rawLimit < 1 ||
      !Number.isFinite(rawOffset) ||
      rawOffset < 0
    ) {
      return reply.code(400).send({ error: 'Invalid limit or offset query parameter' });
    }
    const parsedDate = DateStringSchema.safeParse(req.query.date);
    const symbolDate = parsedDate.success ? parsedDate.data : getLocalTodayDate();
    const categoryLabels = req.query.categoryLabels
      ? safeJsonParse<Record<string, string>>(req.query.categoryLabels, {})
      : undefined;
    const index = getSymbolIndex(dbCtx.db, symbolDate);
    const usageStats = listSymbolUsageStats(dbCtx.db);
    return searchPickerSymbols(index, usageStats, {
      query: req.query.q ?? '',
      templateId: req.query.templateId?.trim() || undefined,
      slotId: req.query.slotId?.trim() || undefined,
      limit: Math.min(rawLimit, 200),
      offset: rawOffset,
      categoryLabels,
      lang: req.query.lang?.trim() || undefined,
    });
  });

  app.get<{
    Querystring: {
      q?: string;
      category?: string;
      subcategory?: string;
      categoryPath?: string;
      libraryId?: string;
      limit?: string;
      offset?: string;
      includeDisabled?: string;
      lang?: string;
    };
  }>('/api/symbols/search', async (req, reply) => {
    const rawLimit = req.query.limit ? Number.parseInt(req.query.limit, 10) : 60;
    const rawOffset = req.query.offset ? Number.parseInt(req.query.offset, 10) : 0;
    if (!Number.isFinite(rawLimit) || rawLimit < 1 || !Number.isFinite(rawOffset) || rawOffset < 0) {
      return reply.code(400).send({ error: 'Invalid limit or offset query parameter' });
    }
    const limit = Math.min(rawLimit, 200);
    const offset = rawOffset;

    const includeAll = Boolean(req.query.libraryId || req.query.includeDisabled === 'true');
    const conditions: SQL[] = [];

    if (includeAll) {
      conditions.push(isNull(symbolsTable.validForDate));
      if (req.query.libraryId) {
        conditions.push(eq(symbolsTable.libraryId, req.query.libraryId));
      }
    } else {
      const today = getLocalTodayDate();
      conditions.push(eq(symbolLibrariesTable.enabled, true));
      conditions.push(
        or(isNull(symbolsTable.validForDate), eq(symbolsTable.validForDate, today))!
      );
    }

    const categoryFilter = req.query.category?.trim();
    if (categoryFilter) {
      const catPattern = `%${escapeLikePattern(categoryFilter.toLowerCase())}%`;
      conditions.push(
        sql`(
          LOWER(${symbolsTable.category}) = ${categoryFilter.toLowerCase()}
          OR LOWER(${symbolsTable.categoryPathsJson}) LIKE ${catPattern} ESCAPE '\\'
        )`
      );
    }

    const subcategoryFilter = req.query.subcategory?.trim();
    if (subcategoryFilter) {
      const subPattern = `%${escapeLikePattern(subcategoryFilter.toLowerCase())}%`;
      conditions.push(
        sql`(
          LOWER(COALESCE(${symbolsTable.subcategory}, '')) = ${subcategoryFilter.toLowerCase()}
          OR LOWER(${symbolsTable.categoryPathsJson}) LIKE ${subPattern} ESCAPE '\\'
        )`
      );
    }

    const categoryPathFilter = req.query.categoryPath?.trim();
    const targetPathSegs = categoryPathFilter
      ? categoryPathFilter
          .split(/[|>›]+/)
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean)
      : [];
    if (targetPathSegs.length > 0) {
      for (const seg of targetPathSegs) {
        if (isSafeAsciiLikeToken(seg)) {
          const segPattern = `%${escapeLikePattern(seg)}%`;
          conditions.push(
            sql`(
              LOWER(${symbolsTable.categoryPathsJson}) LIKE ${segPattern} ESCAPE '\\'
              OR LOWER(${symbolsTable.category}) LIKE ${segPattern} ESCAPE '\\'
              OR LOWER(COALESCE(${symbolsTable.subcategory}, '')) LIKE ${segPattern} ESCAPE '\\'
            )`
          );
        }
      }
    }

    const rawQ = req.query.q?.trim().toLowerCase() ?? '';
    const tokens = rawQ ? rawQ.split(/\s+/).filter(Boolean) : [];
    for (const tok of tokens) {
      if (isSafeAsciiLikeToken(tok)) {
        const pattern = `%${escapeLikePattern(tok)}%`;
        conditions.push(
          sql`(
            LOWER(${symbolsTable.label}) LIKE ${pattern} ESCAPE '\\'
            OR LOWER(${symbolsTable.category}) LIKE ${pattern} ESCAPE '\\'
            OR LOWER(COALESCE(${symbolsTable.subcategory}, '')) LIKE ${pattern} ESCAPE '\\'
            OR LOWER(${symbolsTable.categoryPathsJson}) LIKE ${pattern} ESCAPE '\\'
            OR LOWER(${symbolsTable.tagsJson}) LIKE ${pattern} ESCAPE '\\'
            OR LOWER(${symbolsTable.synonymsJson}) LIKE ${pattern} ESCAPE '\\'
            OR LOWER(${symbolsTable.translationsJson}) LIKE ${pattern} ESCAPE '\\'
          )`
        );
      }
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const needsJsFilter =
      tokens.length > 0 ||
      Boolean(categoryFilter) ||
      Boolean(subcategoryFilter) ||
      targetPathSegs.length > 0;

    if (!needsJsFilter) {
      const totalRow = includeAll
        ? dbCtx.db
            .select({ count: sql<number>`count(*)` })
            .from(symbolsTable)
            .where(whereClause)
            .get()
        : dbCtx.db
            .select({ count: sql<number>`count(*)` })
            .from(symbolsTable)
            .innerJoin(
              symbolLibrariesTable,
              eq(symbolsTable.libraryId, symbolLibrariesTable.id)
            )
            .where(whereClause)
            .get();
      const total = Number(totalRow?.count ?? 0);

      const pageRows = includeAll
        ? dbCtx.db
            .select({ symbol: symbolsTable })
            .from(symbolsTable)
            .where(whereClause)
            .orderBy(asc(symbolsTable.label), asc(symbolsTable.id))
            .limit(limit)
            .offset(offset)
            .all()
        : dbCtx.db
            .select({ symbol: symbolsTable })
            .from(symbolsTable)
            .innerJoin(
              symbolLibrariesTable,
              eq(symbolsTable.libraryId, symbolLibrariesTable.id)
            )
            .where(whereClause)
            .orderBy(
              desc(symbolLibrariesTable.priority),
              asc(symbolsTable.label),
              asc(symbolsTable.id)
            )
            .limit(limit)
            .offset(offset)
            .all();

      const items = pageRows.map((r) => mapSymbolRow(r.symbol));
      return {
        items,
        total,
        hasMore: offset + items.length < total,
      };
    }

    const candidateRows = includeAll
      ? dbCtx.db
          .select({ symbol: symbolsTable })
          .from(symbolsTable)
          .where(whereClause)
          .orderBy(asc(symbolsTable.label), asc(symbolsTable.id))
          .all()
      : dbCtx.db
          .select({ symbol: symbolsTable })
          .from(symbolsTable)
          .innerJoin(
            symbolLibrariesTable,
            eq(symbolsTable.libraryId, symbolLibrariesTable.id)
          )
          .where(whereClause)
          .orderBy(
            desc(symbolLibrariesTable.priority),
            asc(symbolsTable.label),
            asc(symbolsTable.id)
          )
          .all();

    const activeLang = normalizeLanguageCode(req.query.lang);
    const matched = candidateRows
      .map((r) => mapSymbolRow(r.symbol))
      .filter((s) => {
        const symPaths = getSymbolCategoryPaths(s);
        if (targetPathSegs.length > 0) {
          const matchesPrefix = symPaths.some(
            (p) =>
              p.length >= targetPathSegs.length &&
              targetPathSegs.every((seg, i) => p[i].toLowerCase() === seg)
          );
          if (!matchesPrefix) return false;
        }
        if (categoryFilter) {
          const targetCat = categoryFilter.toLowerCase();
          if (
            !symPaths.some((p) => p.some((seg) => seg.toLowerCase() === targetCat))
          ) {
            return false;
          }
        }
        if (subcategoryFilter) {
          const targetSub = subcategoryFilter.toLowerCase();
          if (
            !symPaths.some((p) =>
              p.slice(1).some((seg) => seg.toLowerCase() === targetSub)
            )
          ) {
            return false;
          }
        }
        if (tokens.length > 0) {
          const haystack = [
            s.label,
            ...symPaths.flat(),
            ...s.tags,
            ...s.synonyms,
            ...getTranslationValuesForLanguage(s.translations, activeLang),
          ]
            .join(' ')
            .toLowerCase();
          return tokens.every((tok) => haystack.includes(tok));
        }
        return true;
      });

    const total = matched.length;
    const items = matched.slice(offset, offset + limit);
    return {
      items,
      total,
      hasMore: offset + items.length < total,
    };
  });

  app.post('/api/symbols', async (req, reply) => {
    const { fields, file } = await parseMultipartRequest(req);
    if (!file || file.buffer.length === 0) {
      return reply.code(400).send({ error: 'Missing image file' });
    }

    const ext = validateImageExtension(file.filename, file.mimetype);
    if (!ext) {
      return reply.code(400).send({ error: 'Unsupported image format' });
    }

    const label = (fields.label ?? '').trim();
    const rawCategoryPaths = fields.categoryPaths
      ? safeJsonParse<string[][]>(fields.categoryPaths, [])
      : [];
    const normalizedPaths = normalizeCategoryPaths(rawCategoryPaths);
    const category =
      normalizedPaths[0]?.[0] ?? ((fields.category ?? 'activities').trim() || 'activities');
    const subcategory =
      normalizedPaths[0]?.[1] ?? ((fields.subcategory ?? '').trim() || null);
    if (!label) {
      return reply.code(400).send({ error: 'Symbol label is required' });
    }

    const rawValidDate = (fields.validForDate ?? '').trim();
    let validForDate: string | null = null;
    if (rawValidDate) {
      const parsedDate = DateStringSchema.safeParse(rawValidDate);
      if (!parsedDate.success) {
        return reply.code(400).send({ error: 'Invalid validForDate (expected YYYY-MM-DD)' });
      }
      validForDate = parsedDate.data;
    }

    let libraryId = (fields.libraryId ?? '').trim();
    if (!libraryId || libraryId === 'custom-default') {
      libraryId = ensureCustomDefaultLibrary(dbCtx);
    } else {
      const lib = dbCtx.db
        .select()
        .from(symbolLibrariesTable)
        .where(eq(symbolLibrariesTable.id, libraryId))
        .get();
      if (!lib) {
        return reply.code(404).send({ error: 'Target library not found' });
      }
    }

    const symbolsDir = path.join(uploadsDir, 'symbols');
    fs.mkdirSync(symbolsDir, { recursive: true });
    const symId = `sym-${crypto.randomUUID().slice(0, 8)}`;
    const filename = `${symId}.${ext}`;
    fs.writeFileSync(path.join(symbolsDir, filename), file.buffer);

    const tags = parseStringListField(fields.tags);
    const synonyms = parseStringListField(fields.synonyms);
    const translations = safeJsonParse<Record<string, string>>(
      fields.translations ?? '{}',
      {}
    );
    const customProps = safeJsonParse<Record<string, unknown>>(
      fields.customProps ?? '{}',
      {}
    );

    dbCtx.db
      .insert(symbolsTable)
      .values({
        id: symId,
        libraryId,
        label,
        imageUrl: `/media/uploads/symbols/${filename}`,
        category,
        subcategory,
        categoryPathsJson: JSON.stringify(normalizedPaths),
        validForDate,
        tagsJson: JSON.stringify(tags),
        synonymsJson: JSON.stringify(synonyms),
        translationsJson: JSON.stringify(translations),
        customPropsJson: JSON.stringify(customProps),
      })
      .run();

    invalidateSymbolIndex(dbCtx.db);
    const row = dbCtx.db
      .select()
      .from(symbolsTable)
      .where(eq(symbolsTable.id, symId))
      .get();
    return reply.code(201).send(mapSymbolRow(row!));
  });

  app.put<{ Params: { id: string } }>('/api/symbols/:id', async (req, reply) => {
    const existing = dbCtx.db
      .select()
      .from(symbolsTable)
      .where(eq(symbolsTable.id, req.params.id))
      .get();
    if (!existing) {
      return reply.code(404).send({ error: 'Symbol not found' });
    }

    const parsed = UpdateSymbolInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }

    const nextPaths =
      parsed.data.categoryPaths !== undefined
        ? normalizeCategoryPaths(parsed.data.categoryPaths)
        : undefined;

    dbCtx.db
      .update(symbolsTable)
      .set({
        label: parsed.data.label ?? existing.label,
        category:
          nextPaths && nextPaths.length > 0
            ? nextPaths[0][0]
            : (parsed.data.category ?? existing.category),
        subcategory:
          nextPaths && nextPaths.length > 0
            ? (nextPaths[0][1] ?? null)
            : parsed.data.subcategory !== undefined
              ? parsed.data.subcategory?.trim() || null
              : existing.subcategory,
        ...(nextPaths !== undefined
          ? { categoryPathsJson: JSON.stringify(nextPaths) }
          : {}),
        tagsJson: parsed.data.tags
          ? JSON.stringify(parsed.data.tags)
          : existing.tagsJson,
        synonymsJson: parsed.data.synonyms
          ? JSON.stringify(parsed.data.synonyms)
          : existing.synonymsJson,
        translationsJson: parsed.data.translations
          ? JSON.stringify(parsed.data.translations)
          : existing.translationsJson,
        customPropsJson: parsed.data.customProps
          ? JSON.stringify(parsed.data.customProps)
          : existing.customPropsJson,
      })
      .where(eq(symbolsTable.id, existing.id))
      .run();

    invalidateSymbolIndex(dbCtx.db);
    hub.broadcastAllDisplays();
    const updated = dbCtx.db
      .select()
      .from(symbolsTable)
      .where(eq(symbolsTable.id, existing.id))
      .get();
    return mapSymbolRow(updated!);
  });

  app.post<{ Params: { id: string } }>('/api/symbols/:id/image', async (req, reply) => {
    const existing = dbCtx.db
      .select()
      .from(symbolsTable)
      .where(eq(symbolsTable.id, req.params.id))
      .get();
    if (!existing) {
      return reply.code(404).send({ error: 'Symbol not found' });
    }

    const { file } = await parseMultipartRequest(req);
    if (!file || file.buffer.length === 0) {
      return reply.code(400).send({ error: 'Missing image file' });
    }

    const ext = validateImageExtension(file.filename, file.mimetype);
    if (!ext) {
      return reply.code(400).send({ error: 'Unsupported image format' });
    }

    const symbolsDir = path.join(uploadsDir, 'symbols');
    fs.mkdirSync(symbolsDir, { recursive: true });
    const filename = `${existing.id}-${crypto.randomUUID().slice(0, 6)}.${ext}`;
    fs.writeFileSync(path.join(symbolsDir, filename), file.buffer);

    unlinkUploadIfOwned(uploadsDir, existing.imageUrl);

    dbCtx.db
      .update(symbolsTable)
      .set({ imageUrl: `/media/uploads/symbols/${filename}` })
      .where(eq(symbolsTable.id, existing.id))
      .run();

    invalidateSymbolIndex(dbCtx.db);
    hub.broadcastAllDisplays();
    const updated = dbCtx.db
      .select()
      .from(symbolsTable)
      .where(eq(symbolsTable.id, existing.id))
      .get();
    return mapSymbolRow(updated!);
  });

  app.delete<{ Params: { id: string } }>('/api/symbols/:id', async (req, reply) => {
    const existing = dbCtx.db
      .select()
      .from(symbolsTable)
      .where(eq(symbolsTable.id, req.params.id))
      .get();
    if (!existing) {
      return reply.code(404).send({ error: 'Symbol not found' });
    }

    const references = findSymbolReferences(
      dbCtx,
      templateFileStore,
      existing.id,
      getLocalTodayDate()
    );
    if (references.length > 0) {
      return reply.code(409).send({
        code: 'SYMBOL_IN_USE',
        references,
      });
    }

    unlinkUploadIfOwned(uploadsDir, existing.imageUrl);
    dbCtx.db.delete(symbolsTable).where(eq(symbolsTable.id, existing.id)).run();
    invalidateSymbolIndex(dbCtx.db);
    hub.broadcastAllDisplays();
    return reply.code(204).send();
  });

  app.post('/api/symbols/usage', async (req, reply) => {
    const parsed = RecordSymbolUsageInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }
    const stats = recordSymbolUsage(dbCtx, parsed.data);
    return reply.code(200).send(stats);
  });

  app.get<{
    Querystring: { templateId?: string; slotId?: string; limit?: string };
  }>('/api/symbols/usage/history', async (req, reply) => {
    let limit = 100;
    if (req.query.limit !== undefined && req.query.limit !== '') {
      const parsedLimit = Number(req.query.limit);
      if (!Number.isInteger(parsedLimit) || parsedLimit < 1) {
        return reply.code(400).send({ error: 'Invalid limit query parameter' });
      }
      limit = Math.min(parsedLimit, 500);
    }
    return listSymbolUsageHistory(dbCtx.db, {
      templateId: req.query.templateId?.trim() || undefined,
      slotId: req.query.slotId?.trim() || undefined,
      limit,
    });
  });
}
