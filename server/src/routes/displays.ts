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
import { and, eq } from 'drizzle-orm';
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
      const orientationHint =
        display.viewConfig.composition?.presentation.orientationHint;
      const orientation =
        orientationHint === 'portrait'
          ? 'portrait'
          : orientationHint === 'landscape'
            ? 'landscape'
            : display.viewConfig.layoutMode === 'tablet_portrait'
              ? 'portrait'
              : display.viewConfig.layoutMode === 'tv_landscape'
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

    const id = `disp-${crypto.randomUUID().slice(0, 8)}`;
    const baseConfig = getDefaultViewConfig(parsed.data.viewType);
    const mergedConfig = { ...baseConfig, ...(parsed.data.viewConfig ?? {}) };
    const viewConfig = mergedConfig.composition
      ? syncLegacyConfigFromComposition(
          parsed.data.viewType,
          mergedConfig.composition
        )
      : mergedConfig;

    dbCtx.db
      .insert(displaysTable)
      .values({
        id,
        name: parsed.data.name,
        language: parsed.data.language,
        viewType: parsed.data.viewType,
        viewConfigJson: JSON.stringify(viewConfig),
        targetClientId: parsed.data.targetClientId,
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

      const nextViewType = parsed.data.viewType ?? currentDisplay.viewType;
      const nextViewConfig = reconcileDisplayViewConfig(
        currentDisplay.viewType,
        currentDisplay.viewConfig,
        nextViewType,
        parsed.data.viewConfig
      );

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
          activeOverrideViewId: null,
        })
        .where(eq(displaysTable.id, existingRow.id))
        .run();

      // Changing base viewType or viewConfig clears old per-template overrides so Model A takes effect immediately;
      // otherwise keep optional per-template assignments aligned on targetClientId.
      if (parsed.data.viewType !== undefined || parsed.data.viewConfig !== undefined) {
        dbCtx.db
          .delete(displayViewAssignmentsTable)
          .where(eq(displayViewAssignmentsTable.displayId, existingRow.id))
          .run();
      } else if (parsed.data.targetClientId !== undefined) {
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
      const hasViewOverride =
        parsed.data.viewType !== undefined || parsed.data.viewConfig !== undefined;
      const nextViewType = parsed.data.viewType ?? baseDisplay.viewType;
      const nextViewConfig = reconcileDisplayViewConfig(
        baseDisplay.viewType,
        baseDisplay.viewConfig,
        nextViewType,
        parsed.data.viewConfig
      );

      const previewDisplay: Display = {
        ...baseDisplay,
        language: parsed.data.language ?? baseDisplay.language,
        viewType: nextViewType,
        viewConfig: nextViewConfig,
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
