import {
  applyLegacyPatchToComposition,
  CreateDisplayInputSchema,
  getDefaultViewConfig,
  PreviewDisplayPlanInputSchema,
  syncLegacyConfigFromComposition,
  UpdateDisplayAssignmentInputSchema,
  UpdateDisplayInputSchema,
  type DailyPlan,
  type Display,
  type TemplateViewConfig,
  type ViewType,
} from '@plan-e/shared';
import { and, eq, inArray } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import { DEFAULT_TEMPLATE_ID } from '../db/bootstrap.js';
import type { DatabaseContext } from '../db/index.js';
import {
  displaysTable,
  displayViewAssignmentsTable,
  peopleTable,
} from '../db/schema.js';
import { buildDisplayPayloadForPlan } from '../services/projectionService.js';
import {
  getSavedViewById,
  listDisplayAssignments,
  listDisplays,
  mapDisplayRow,
} from '../services/repository.js';
import type { TemplateFileStore } from '../services/templateFileStore.js';
import type { DisplayHub } from '../ws/displayHub.js';

function reconcileDisplayViewConfig(
  currentViewType: ViewType,
  currentViewConfig: TemplateViewConfig,
  nextViewType: ViewType,
  patch: Partial<TemplateViewConfig> | undefined
): TemplateViewConfig {
  const viewTypeChanged = nextViewType !== currentViewType;
  if (patch?.composition) {
    return syncLegacyConfigFromComposition(nextViewType, patch.composition);
  }
  if (patch) {
    if (!viewTypeChanged && currentViewConfig.composition) {
      const nextComposition = applyLegacyPatchToComposition(
        currentViewConfig.composition,
        patch
      );
      return {
        ...currentViewConfig,
        ...patch,
        composition: nextComposition,
      };
    }
    const baseCfg = viewTypeChanged
      ? getDefaultViewConfig(nextViewType)
      : currentViewConfig;
    return {
      ...baseCfg,
      ...patch,
    };
  }
  return viewTypeChanged ? getDefaultViewConfig(nextViewType) : currentViewConfig;
}

function normalizeClientSubsetIds(
  dbCtx: DatabaseContext,
  rawIds: string[]
): string[] {
  const uniqueIds = Array.from(
    new Set(rawIds.map((id) => id.trim()).filter((id) => id.length > 0))
  );
  if (uniqueIds.length === 0) return [];
  const rows = dbCtx.db
    .select({ id: peopleTable.id })
    .from(peopleTable)
    .where(inArray(peopleTable.id, uniqueIds))
    .all();
  const validSet = new Set(rows.map((r) => r.id));
  return uniqueIds.filter((id) => validSet.has(id));
}

export function registerDisplayRoutes(
  app: FastifyInstance,
  dbCtx: DatabaseContext,
  hub: DisplayHub,
  templateFileStore: TemplateFileStore
): void {
  app.get('/api/displays', async () =>
    listDisplays(dbCtx.db, (id) => hub.getOnlineCount(id))
  );

  app.get<{ Params: { displayId: string } }>(
    '/api/displays/:displayId/manifest.webmanifest',
    async (req, reply) => {
      const existingRow = dbCtx.db
        .select()
        .from(displaysTable)
        .where(eq(displaysTable.id, req.params.displayId))
        .get();
      if (!existingRow) {
        return reply.code(404).send({ error: 'Display not found' });
      }

      const display = mapDisplayRow(existingRow);
      const linkedPreset = display.linkedViewId
        ? getSavedViewById(dbCtx.db, display.linkedViewId)
        : null;
      const effectiveConfig = linkedPreset ? linkedPreset.config : display.viewConfig;
      const orientationHint =
        effectiveConfig.composition?.presentation.orientationHint;
      const orientation =
        orientationHint === 'portrait'
          ? 'portrait'
          : orientationHint === 'landscape'
            ? 'landscape'
            : effectiveConfig.layoutMode === 'tablet_portrait'
              ? 'portrait'
              : effectiveConfig.layoutMode === 'tv_landscape'
                ? 'landscape'
                : 'any';

      const manifest = {
        id: `/display/${display.id}`,
        name: `Plan E – ${display.name}`,
        short_name: display.name.slice(0, 24) || 'Plan E',
        start_url: `/display/${display.id}`,
        scope: '/',
        display: 'standalone',
        display_override: ['fullscreen', 'standalone'],
        orientation,
        background_color: '#F3EDE2',
        theme_color: '#216778',
        lang: display.language || 'de',
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      };

      return reply
        .header('Content-Type', 'application/manifest+json; charset=utf-8')
        .header('Cache-Control', 'no-cache')
        .send(JSON.stringify(manifest));
    }
  );

  app.post('/api/displays', async (req, reply) => {
    const parsed = CreateDisplayInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }

    if (parsed.data.targetClientId !== null) {
      const person = dbCtx.db
        .select()
        .from(peopleTable)
        .where(eq(peopleTable.id, parsed.data.targetClientId))
        .get();
      if (!person || person.role !== 'client') {
        return reply.code(400).send({ error: 'targetClientId must reference a client' });
      }
    }

    const linkedViewId = parsed.data.linkedViewId ?? null;
    let nextViewType: ViewType = parsed.data.viewType;
    let viewConfig: TemplateViewConfig;

    if (linkedViewId !== null) {
      const preset = getSavedViewById(dbCtx.db, linkedViewId);
      if (!preset) {
        return reply.code(400).send({ error: 'linkedViewId must reference a saved view preset' });
      }
      nextViewType = preset.viewType;
      viewConfig = preset.config;
    } else {
      const baseConfig = getDefaultViewConfig(parsed.data.viewType);
      const mergedConfig = { ...baseConfig, ...(parsed.data.viewConfig ?? {}) };
      viewConfig = mergedConfig.composition
        ? syncLegacyConfigFromComposition(
            parsed.data.viewType,
            mergedConfig.composition
          )
        : mergedConfig;
    }

    const clientSubsetIds = normalizeClientSubsetIds(
      dbCtx,
      parsed.data.clientSubsetIds ?? []
    );

    const id = `disp-${crypto.randomUUID().slice(0, 8)}`;

    dbCtx.db
      .insert(displaysTable)
      .values({
        id,
        name: parsed.data.name,
        language: parsed.data.language,
        viewType: nextViewType,
        viewConfigJson: JSON.stringify(viewConfig),
        targetClientId: parsed.data.targetClientId,
        linkedViewId,
        clientSubsetIdsJson: JSON.stringify(clientSubsetIds),
        activeOverrideViewId: null,
      })
      .run();

    const created = listDisplays(dbCtx.db, (did) => hub.getOnlineCount(did)).find(
      (d) => d.id === id
    )!;
    return reply.code(201).send(created);
  });

  app.put<{ Params: { displayId: string } }>(
    '/api/displays/:displayId',
    async (req, reply) => {
      const existingRow = dbCtx.db
        .select()
        .from(displaysTable)
        .where(eq(displaysTable.id, req.params.displayId))
        .get();
      if (!existingRow) {
        return reply.code(404).send({ error: 'Display not found' });
      }

      const parsed = UpdateDisplayInputSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: parsed.error.flatten() });
      }

      const currentDisplay = mapDisplayRow(existingRow);

      if (
        parsed.data.targetClientId !== undefined &&
        parsed.data.targetClientId !== null
      ) {
        const person = dbCtx.db
          .select()
          .from(peopleTable)
          .where(eq(peopleTable.id, parsed.data.targetClientId))
          .get();
        if (!person || person.role !== 'client') {
          return reply.code(400).send({ error: 'targetClientId must reference a client' });
        }
      }

      const nextLinkedViewId =
        parsed.data.linkedViewId !== undefined
          ? parsed.data.linkedViewId
          : currentDisplay.linkedViewId;

      let nextViewType = parsed.data.viewType ?? currentDisplay.viewType;
      let nextViewConfig = reconcileDisplayViewConfig(
        currentDisplay.viewType,
        currentDisplay.viewConfig,
        nextViewType,
        parsed.data.viewConfig
      );

      if (parsed.data.linkedViewId !== undefined && parsed.data.linkedViewId !== null) {
        const preset = getSavedViewById(dbCtx.db, parsed.data.linkedViewId);
        if (!preset) {
          return reply
            .code(400)
            .send({ error: 'linkedViewId must reference a saved view preset' });
        }
        nextViewType = preset.viewType;
        nextViewConfig = preset.config;
      }

      const nextClientSubsetIds =
        parsed.data.clientSubsetIds !== undefined
          ? normalizeClientSubsetIds(dbCtx, parsed.data.clientSubsetIds)
          : currentDisplay.clientSubsetIds;

      const nextTargetClientId =
        parsed.data.targetClientId !== undefined
          ? parsed.data.targetClientId
          : currentDisplay.targetClientId;

      dbCtx.db
        .update(displaysTable)
        .set({
          name: parsed.data.name ?? currentDisplay.name,
          language: parsed.data.language ?? currentDisplay.language,
          viewType: nextViewType,
          viewConfigJson: JSON.stringify(nextViewConfig),
          targetClientId: nextTargetClientId,
          linkedViewId: nextLinkedViewId,
          clientSubsetIdsJson: JSON.stringify(nextClientSubsetIds),
          activeOverrideViewId: null,
        })
        .where(eq(displaysTable.id, existingRow.id))
        .run();

      // Keep explicit per-template overrides intact (never silently wipe display_view_assignments).
      // Propagate targetClientId updates when explicitly changed.
      if (parsed.data.targetClientId !== undefined) {
        dbCtx.db
          .update(displayViewAssignmentsTable)
          .set({ targetClientId: parsed.data.targetClientId })
          .where(eq(displayViewAssignmentsTable.displayId, existingRow.id))
          .run();
      }

      hub.broadcastDisplay(existingRow.id);
      return listDisplays(dbCtx.db, (did) => hub.getOnlineCount(did)).find(
        (d) => d.id === existingRow.id
      );
    }
  );

  app.delete<{ Params: { displayId: string } }>(
    '/api/displays/:displayId',
    async (req, reply) => {
      const existing = dbCtx.db
        .select()
        .from(displaysTable)
        .where(eq(displaysTable.id, req.params.displayId))
        .get();
      if (!existing) {
        return reply.code(404).send({ error: 'Display not found' });
      }

      dbCtx.db
        .delete(displaysTable)
        .where(eq(displaysTable.id, existing.id))
        .run();
      return reply.code(204).send();
    }
  );

  app.put<{ Params: { displayId: string } }>(
    '/api/displays/:displayId/assignment',
    async (req, reply) => {
      const display = dbCtx.db
        .select()
        .from(displaysTable)
        .where(eq(displaysTable.id, req.params.displayId))
        .get();
      if (!display) {
        return reply.code(404).send({ error: 'Display not found' });
      }

      const parsed = UpdateDisplayAssignmentInputSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: parsed.error.flatten() });
      }

      const templateId = parsed.data.templateId ?? DEFAULT_TEMPLATE_ID;
      const templateWithViews = templateFileStore.getTemplateWithViews(templateId);
      if (!templateWithViews) {
        return reply.code(404).send({ error: 'Template not found' });
      }

      const existing = dbCtx.db
        .select()
        .from(displayViewAssignmentsTable)
        .where(
          and(
            eq(displayViewAssignmentsTable.displayId, display.id),
            eq(displayViewAssignmentsTable.templateId, templateId)
          )
        )
        .get();

      const views = templateWithViews.views;

      const nextViewId =
        parsed.data.viewId ??
        existing?.viewId ??
        views.find((v) => v.isDefault)?.id ??
        views[0]?.id;

      if (!nextViewId || !views.some((v) => v.id === nextViewId)) {
        return reply.code(400).send({ error: 'Invalid viewId for template' });
      }

      const nextTargetClientId =
        parsed.data.targetClientId !== undefined
          ? parsed.data.targetClientId
          : (existing?.targetClientId ?? null);

      if (nextTargetClientId !== null) {
        const person = dbCtx.db
          .select()
          .from(peopleTable)
          .where(eq(peopleTable.id, nextTargetClientId))
          .get();
        if (!person || person.role !== 'client') {
          return reply.code(400).send({ error: 'targetClientId must reference a client' });
        }
      }

      if (existing) {
        dbCtx.db
          .update(displayViewAssignmentsTable)
          .set({
            viewId: nextViewId,
            targetClientId: nextTargetClientId,
          })
          .where(eq(displayViewAssignmentsTable.id, existing.id))
          .run();
      } else {
        dbCtx.db
          .insert(displayViewAssignmentsTable)
          .values({
            id: `assign-${crypto.randomUUID().slice(0, 8)}`,
            displayId: display.id,
            templateId,
            viewId: nextViewId,
            targetClientId: nextTargetClientId,
          })
          .run();
      }

      if (parsed.data.targetClientId !== undefined) {
        dbCtx.db
          .update(displaysTable)
          .set({ targetClientId: nextTargetClientId })
          .where(eq(displaysTable.id, display.id))
          .run();
      }

      hub.broadcastDisplay(display.id);
      return listDisplayAssignments(dbCtx.db).find(
        (a) => a.displayId === display.id && a.templateId === templateId
      );
    }
  );

  app.delete<{ Params: { displayId: string; templateId: string } }>(
    '/api/displays/:displayId/assignment/:templateId',
    async (req, reply) => {
      const display = dbCtx.db
        .select()
        .from(displaysTable)
        .where(eq(displaysTable.id, req.params.displayId))
        .get();
      if (!display) {
        return reply.code(404).send({ error: 'Display not found' });
      }

      dbCtx.db
        .delete(displayViewAssignmentsTable)
        .where(
          and(
            eq(displayViewAssignmentsTable.displayId, req.params.displayId),
            eq(displayViewAssignmentsTable.templateId, req.params.templateId)
          )
        )
        .run();

      hub.broadcastDisplay(req.params.displayId);
      return reply.code(204).send();
    }
  );

  app.post<{ Params: { displayId: string } }>(
    '/api/displays/:displayId/preview',
    async (req, reply) => {
      const displayRow = dbCtx.db
        .select()
        .from(displaysTable)
        .where(eq(displaysTable.id, req.params.displayId))
        .get();
      if (!displayRow) {
        return reply.code(404).send({ error: 'Display not found' });
      }

      const parsed = PreviewDisplayPlanInputSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: parsed.error.flatten() });
      }

      const { date, plan } = parsed.data;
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

      const baseDisplay = mapDisplayRow(displayRow);
      const rawBody =
        typeof req.body === 'object' && req.body !== null
          ? (req.body as Record<string, unknown>)
          : {};
      const hasLinkedViewProp = Object.prototype.hasOwnProperty.call(
        rawBody,
        'linkedViewId'
      );
      const hasClientSubsetProp = Object.prototype.hasOwnProperty.call(
        rawBody,
        'clientSubsetIds'
      );

      const hasViewOverride =
        parsed.data.viewType !== undefined ||
        parsed.data.viewConfig !== undefined ||
        hasLinkedViewProp;

      const nextLinkedViewId = hasLinkedViewProp
        ? parsed.data.linkedViewId
        : baseDisplay.linkedViewId;

      let nextViewType = parsed.data.viewType ?? baseDisplay.viewType;
      let nextViewConfig = reconcileDisplayViewConfig(
        baseDisplay.viewType,
        baseDisplay.viewConfig,
        nextViewType,
        parsed.data.viewConfig
      );

      if (hasLinkedViewProp && parsed.data.linkedViewId !== null) {
        const preset = getSavedViewById(dbCtx.db, parsed.data.linkedViewId);
        if (!preset) {
          return reply
            .code(400)
            .send({ error: 'linkedViewId must reference a saved view preset' });
        }
        if (parsed.data.viewType === undefined && parsed.data.viewConfig === undefined) {
          nextViewType = preset.viewType;
          nextViewConfig = preset.config;
        }
      }

      const nextClientSubsetIds = hasClientSubsetProp
        ? normalizeClientSubsetIds(dbCtx, parsed.data.clientSubsetIds)
        : baseDisplay.clientSubsetIds;

      const previewDisplay: Display = {
        ...baseDisplay,
        language: parsed.data.language ?? baseDisplay.language,
        viewType: nextViewType,
        viewConfig: nextViewConfig,
        linkedViewId: nextLinkedViewId,
        clientSubsetIds: nextClientSubsetIds,
        targetClientId:
          parsed.data.targetClientId !== undefined
            ? parsed.data.targetClientId
            : baseDisplay.targetClientId,
        activeOverrideViewId: hasViewOverride
          ? null
          : baseDisplay.activeOverrideViewId,
      };

      return buildDisplayPayloadForPlan(
        dbCtx.db,
        templateFileStore,
        previewDisplay,
        draftPlan,
        date,
        new Date(),
        {
          ignoreDisplayAssignments: hasViewOverride,
          overrideTargetClientId: parsed.data.targetClientId !== undefined,
        }
      );
    }
  );
}
