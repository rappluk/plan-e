import {
  CreateLibraryInputSchema,
  DateStringSchema,
  RecordSymbolUsageInputSchema,
  ReorderLibrariesInputSchema,
  UpdateLibraryInputSchema,
  UpdateSymbolInputSchema,
  type SymbolCategoryMeta,
  type SymbolReference,
} from '@plan-e/shared';
import { eq } from 'drizzle-orm';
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
  listEnabledSymbols,
  listLibraries,
  listSymbolUsageHistory,
  mapLibraryRow,
  mapSymbolRow,
  safeJsonParse,
} from '../services/repository.js';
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

export function registerLibraryAndSymbolRoutes(
  app: FastifyInstance,
  dbCtx: DatabaseContext,
  hub: DisplayHub,
  uploadsDir: string,
  templateFileStore: TemplateFileStore
): void {
  // Libraries
  app.get('/api/libraries', async () => listLibraries(dbCtx.db));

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
    hub.broadcastAllDisplays();
    return listLibraries(dbCtx.db);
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

      const category = decodeURIComponent(req.params.category).trim();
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

      const category = decodeURIComponent(req.params.category).trim();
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
    if (existing.isBuiltin) {
      return reply.code(400).send({
        error: 'Built-in library cannot be deleted; disable it instead.',
      });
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
  app.get<{ Querystring: { libraryId?: string; includeDisabled?: string } }>(
    '/api/symbols',
    async (req) => {
      if (req.query.libraryId || req.query.includeDisabled === 'true') {
        return listAllSymbols(dbCtx.db, req.query.libraryId);
      }
      return listEnabledSymbols(dbCtx.db);
    }
  );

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
    const category = (fields.category ?? 'activities').trim() || 'activities';
    const subcategory = (fields.subcategory ?? '').trim() || null;
    if (!label) {
      return reply.code(400).send({ error: 'Symbol label is required' });
    }

    const conceptKey = (fields.conceptKey ?? '').trim() || null;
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
        conceptKey,
        validForDate,
        tagsJson: JSON.stringify(tags),
        synonymsJson: JSON.stringify(synonyms),
        translationsJson: JSON.stringify(translations),
        customPropsJson: JSON.stringify(customProps),
      })
      .run();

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

    dbCtx.db
      .update(symbolsTable)
      .set({
        label: parsed.data.label ?? existing.label,
        category: parsed.data.category ?? existing.category,
        subcategory:
          parsed.data.subcategory !== undefined
            ? parsed.data.subcategory?.trim() || null
            : existing.subcategory,
        conceptKey:
          parsed.data.conceptKey !== undefined
            ? parsed.data.conceptKey || null
            : existing.conceptKey,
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
    if (existing.imageUrl.startsWith('/media/builtin/')) {
      return reply.code(400).send({ error: 'Cannot replace built-in pictogram image' });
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
    if (existing.imageUrl.startsWith('/media/builtin/')) {
      return reply.code(400).send({
        error: 'Built-in symbols cannot be deleted; disable the built-in library instead.',
      });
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
