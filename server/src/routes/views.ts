import {
  BUILT_IN_VIEW_PRESETS,
  CreateSavedViewInputSchema,
  getBuiltInViewPreset,
  getDefaultViewConfig,
  StatelessViewPreviewInputSchema,
  syncLegacyConfigFromComposition,
  TemplateViewConfigSchema,
  UpdateSavedViewInputSchema,
  type DailyPlan,
  type Display,
  type SavedViewPreset,
  type TemplateViewConfig,
  type ViewType,
} from '@plan-e/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import type { DatabaseContext } from '../db/index.js';
import { displaysTable } from '../db/schema.js';
import { parseMultipartRequest } from '../lib/multipart.js';
import { buildDisplayPayloadForPlan } from '../services/projectionService.js';
import {
  createSavedView,
  deleteSavedView,
  getSavedViewById,
  listSavedViews,
  updateSavedView,
} from '../services/repository.js';
import type { TemplateFileStore } from '../services/templateFileStore.js';
import type { DisplayHub } from '../ws/displayHub.js';

const ALLOWED_VIEW_MEDIA_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/svg+xml',
  'image/gif',
]);

function isBuiltinPresetId(id: string): boolean {
  return Boolean(getBuiltInViewPreset(id)) || id === 'blank';
}

function sanitizeClientAgnosticConfig(
  viewType: ViewType,
  rawConfig: TemplateViewConfig
): TemplateViewConfig {
  const parsed = TemplateViewConfigSchema.parse(rawConfig);
  if (parsed.composition) {
    return syncLegacyConfigFromComposition(viewType, parsed.composition);
  }
  return parsed;
}

export function registerViewRoutes(
  app: FastifyInstance,
  dbCtx: DatabaseContext,
  templateFileStore: TemplateFileStore,
  hub: DisplayHub,
  uploadsDir: string
): void {
  app.get('/api/views/presets', async () => {
    const builtin: SavedViewPreset[] = BUILT_IN_VIEW_PRESETS.map((preset) => ({
      id: preset.id,
      name: preset.name,
      description: preset.description,
      viewType: preset.viewType,
      config: preset.config,
      isBuiltin: true,
      createdAt: '',
      updatedAt: '',
    }));
    const saved = listSavedViews(dbCtx.db);
    return { builtin, saved };
  });

  app.post('/api/views/presets', async (req, reply) => {
    const parsed = CreateSavedViewInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }

    const sanitizedConfig = sanitizeClientAgnosticConfig(
      parsed.data.viewType,
      parsed.data.config
    );

    const created = createSavedView(dbCtx.db, {
      name: parsed.data.name,
      description: parsed.data.description,
      viewType: parsed.data.viewType,
      config: sanitizedConfig,
    });

    return reply.code(201).send(created);
  });

  app.put<{ Params: { id: string } }>(
    '/api/views/presets/:id',
    async (req, reply) => {
      const presetId = req.params.id;
      if (isBuiltinPresetId(presetId)) {
        return reply
          .code(400)
          .send({ error: 'Built-in presets cannot be modified' });
      }

      const existing = getSavedViewById(dbCtx.db, presetId);
      if (!existing) {
        return reply.code(404).send({ error: 'Saved view preset not found' });
      }

      const parsed = UpdateSavedViewInputSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: parsed.error.flatten() });
      }

      const nextViewType = parsed.data.viewType ?? existing.viewType;
      const viewTypeChanged =
        parsed.data.viewType !== undefined &&
        parsed.data.viewType !== existing.viewType;

      let nextConfig: TemplateViewConfig;
      if (parsed.data.config !== undefined) {
        nextConfig = sanitizeClientAgnosticConfig(nextViewType, parsed.data.config);
      } else if (viewTypeChanged) {
        nextConfig = getDefaultViewConfig(nextViewType);
      } else {
        nextConfig = existing.config;
      }

      const updated = updateSavedView(dbCtx.db, presetId, {
        name: parsed.data.name,
        description: parsed.data.description,
        viewType: nextViewType,
        config: nextConfig,
      });
      if (!updated) {
        return reply.code(404).send({ error: 'Saved view preset not found' });
      }

      const linkedDisplays = dbCtx.db
        .select({ id: displaysTable.id })
        .from(displaysTable)
        .where(eq(displaysTable.linkedViewId, presetId))
        .all();
      for (const d of linkedDisplays) {
        dbCtx.db
          .update(displaysTable)
          .set({
            viewType: updated.viewType,
            viewConfigJson: JSON.stringify(updated.config),
          })
          .where(eq(displaysTable.id, d.id))
          .run();
        hub.broadcastDisplay(d.id);
      }

      return updated;
    }
  );

  app.delete<{ Params: { id: string } }>(
    '/api/views/presets/:id',
    async (req, reply) => {
      const presetId = req.params.id;
      if (isBuiltinPresetId(presetId)) {
        return reply
          .code(400)
          .send({ error: 'Built-in presets cannot be deleted' });
      }

      const existing = getSavedViewById(dbCtx.db, presetId);
      if (!existing) {
        return reply.code(404).send({ error: 'Saved view preset not found' });
      }

      const linkedDisplays = dbCtx.db
        .select({ id: displaysTable.id })
        .from(displaysTable)
        .where(eq(displaysTable.linkedViewId, presetId))
        .all();
      for (const d of linkedDisplays) {
        dbCtx.db
          .update(displaysTable)
          .set({
            linkedViewId: null,
            viewType: existing.viewType,
            viewConfigJson: JSON.stringify(existing.config),
          })
          .where(eq(displaysTable.id, d.id))
          .run();
      }

      const deleted = deleteSavedView(dbCtx.db, presetId);
      if (!deleted) {
        return reply.code(404).send({ error: 'Saved view preset not found' });
      }

      for (const d of linkedDisplays) {
        hub.broadcastDisplay(d.id);
      }

      return reply.code(204).send();
    }
  );

  app.post('/api/views/media', async (req, reply) => {
    const { file } = await parseMultipartRequest(req);
    if (!file || file.buffer.length === 0) {
      return reply.code(400).send({ error: 'Missing image file' });
    }

    const mime = file.mimetype.toLowerCase().trim();
    if (!ALLOWED_VIEW_MEDIA_MIMES.has(mime)) {
      return reply.code(400).send({ error: 'Unsupported image MIME type' });
    }

    const viewsDir = path.join(uploadsDir, 'views');
    fs.mkdirSync(viewsDir, { recursive: true });

    let filename: string;
    if (mime === 'image/svg+xml') {
      filename = `view-${crypto.randomUUID().slice(0, 12)}.svg`;
      fs.writeFileSync(path.join(viewsDir, filename), file.buffer);
    } else {
      try {
        const outputBuffer = await sharp(file.buffer)
          .rotate()
          .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 88 })
          .toBuffer();
        filename = `view-${crypto.randomUUID().slice(0, 12)}.webp`;
        fs.writeFileSync(path.join(viewsDir, filename), outputBuffer);
      } catch {
        return reply.code(400).send({ error: 'Invalid image file' });
      }
    }

    return reply.code(201).send({ imageUrl: `/media/uploads/views/${filename}` });
  });

  app.post('/api/views/preview', async (req, reply) => {
    const parsed = StatelessViewPreviewInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }

    const {
      date,
      plan,
      viewType,
      viewConfig,
      language,
      targetClientId,
      linkedViewId,
      clientSubsetIds,
    } = parsed.data;
    const baseCfg = getDefaultViewConfig(viewType);
    const mergedCfg: TemplateViewConfig = {
      ...baseCfg,
      ...(viewConfig ?? {}),
    };
    const effectiveCfg = mergedCfg.composition
      ? syncLegacyConfigFromComposition(viewType, mergedCfg.composition)
      : mergedCfg;

    const ephemeralDisplay: Display = {
      id: 'preview-stateless',
      name: 'Vorschau',
      language: language || 'de',
      viewType,
      viewConfig: effectiveCfg,
      targetClientId: targetClientId ?? null,
      linkedViewId: linkedViewId ?? null,
      clientSubsetIds: Array.from(new Set(clientSubsetIds ?? [])),
      activeOverrideViewId: null,
    };

    const draftPlan: DailyPlan = {
      date,
      status: 'published',
      templateId: plan.templateId,
      presentClientIds: plan.presentClientIds,
      presentStaffIds: plan.presentStaffIds,
      slotEntries: plan.slotEntries,
      specialAppointments: plan.specialAppointments ?? [],
      updatedAt: new Date().toISOString(),
    };

    return buildDisplayPayloadForPlan(
      dbCtx.db,
      templateFileStore,
      ephemeralDisplay,
      draftPlan,
      date,
      new Date(),
      {
        ignoreDisplayAssignments: true,
        overrideTargetClientId: true,
      }
    );
  });
}
