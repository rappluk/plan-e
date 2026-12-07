import {
  CreateTemplateInputSchema,
  DuplicateTemplateInputSchema,
  UpdateTemplateInputSchema,
  type TemplateSlotSubStep,
  type TemplateView,
} from '@plan-e/shared';
import { and, eq, gte, inArray } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import type { DatabaseContext } from '../db/index.js';
import {
  dailyPlansTable,
  displayOverridesTable,
  dutyAssignmentsTable,
  templateSlotsTable,
  templatesTable,
  templateViewsTable,
} from '../db/schema.js';
import {
  getLocalTodayDate,
  listTemplates,
  listViews,
} from '../services/repository.js';
import type { DisplayHub } from '../ws/displayHub.js';

function remapViewConfigSlotIds(
  cfg: TemplateView['config'],
  slotIdMap: Map<string, string>
): TemplateView['config'] {
  return {
    ...cfg,
    includedSlotIds: (cfg.includedSlotIds ?? []).map((id) => slotIdMap.get(id) ?? id),
    focusSlotId: cfg.focusSlotId ? (slotIdMap.get(cfg.focusSlotId) ?? cfg.focusSlotId) : null,
  };
}

function normalizeSubStepsForSave(subSteps: TemplateSlotSubStep[] | undefined) {
  return (subSteps ?? []).map((step) => ({
    ...step,
    id: step.id.startsWith('tmp-') ? `sub-${crypto.randomUUID().slice(0, 8)}` : step.id,
    labelTranslations: step.labelTranslations ?? {},
    targetClientIds: step.targetClientIds ?? [],
  }));
}

export function registerTemplateRoutes(
  app: FastifyInstance,
  dbCtx: DatabaseContext,
  hub: DisplayHub
): void {
  app.get('/api/templates', async () => listTemplates(dbCtx.db));

  app.post('/api/templates', async (req, reply) => {
    const parsed = CreateTemplateInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }

    const templateId = `tpl-${crypto.randomUUID().slice(0, 8)}`;
    const slotIdMap = new Map<string, string>();

    const tx = dbCtx.sqlite.transaction(() => {
      dbCtx.db
        .insert(templatesTable)
        .values({
          id: templateId,
          name: parsed.data.name,
          description: parsed.data.description,
          enableSpecialAppointments: parsed.data.enableSpecialAppointments,
        })
        .run();

      for (const slot of parsed.data.slots) {
        const newSlotId = `slot-${crypto.randomUUID().slice(0, 8)}`;
        if (slot.id) {
          slotIdMap.set(slot.id, newSlotId);
        }
        dbCtx.db
          .insert(templateSlotsTable)
          .values({
            id: newSlotId,
            templateId,
            section: slot.section,
            sortOrder: slot.sortOrder,
            startTime: slot.startTime,
            endTime: slot.endTime,
            timeLabel: slot.timeLabel,
            title: slot.title,
            titleTranslationsJson: JSON.stringify(slot.titleTranslations ?? {}),
            slotType: slot.slotType,
            fillMode: slot.fillMode,
            fixedSymbolId: slot.fixedSymbolId,
            dutyId: slot.dutyId,
            targetClientIdsJson: JSON.stringify(slot.targetClientIds ?? []),
            subStepsJson: JSON.stringify(normalizeSubStepsForSave(slot.subSteps)),
            wizardHint: slot.wizardHint?.trim() || null,
          })
          .run();
      }

      for (const view of parsed.data.views) {
        const viewId = `view-${crypto.randomUUID().slice(0, 8)}`;
        dbCtx.db
          .insert(templateViewsTable)
          .values({
            id: viewId,
            templateId,
            name: view.name,
            viewType: view.viewType,
            targetClientId: view.targetClientId,
            isDefault: view.isDefault,
            configJson: JSON.stringify(remapViewConfigSlotIds(view.config, slotIdMap)),
          })
          .run();
      }
    });

    tx();

    const template = listTemplates(dbCtx.db).find((t) => t.id === templateId)!;
    const views = listViews(dbCtx.db).filter((v) => v.templateId === templateId);
    return reply.code(201).send({ template, views });
  });

  app.post<{ Params: { id: string } }>(
    '/api/templates/:id/duplicate',
    async (req, reply) => {
      const source = listTemplates(dbCtx.db).find((t) => t.id === req.params.id);
      if (!source) {
        return reply.code(404).send({ error: 'Template not found' });
      }

      const parsed = DuplicateTemplateInputSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return reply.code(400).send({ error: parsed.error.flatten() });
      }

      const newTemplateId = `tpl-${crypto.randomUUID().slice(0, 8)}`;
      const newName = parsed.data.name || `${source.name} (Kopie)`;
      const sourceViews = listViews(dbCtx.db).filter((v) => v.templateId === source.id);
      const slotIdMap = new Map<string, string>();

      const tx = dbCtx.sqlite.transaction(() => {
        dbCtx.db
          .insert(templatesTable)
          .values({
            id: newTemplateId,
            name: newName,
            description: source.description,
            enableSpecialAppointments: source.enableSpecialAppointments,
          })
          .run();

        for (const slot of source.slots) {
          const newSlotId = `slot-${crypto.randomUUID().slice(0, 8)}`;
          slotIdMap.set(slot.id, newSlotId);
          const clonedSubSteps = (slot.subSteps ?? []).map((st) => ({
            ...st,
            id: `sub-${crypto.randomUUID().slice(0, 8)}`,
          }));
          dbCtx.db
            .insert(templateSlotsTable)
            .values({
              id: newSlotId,
              templateId: newTemplateId,
              section: slot.section,
              sortOrder: slot.sortOrder,
              startTime: slot.startTime,
              endTime: slot.endTime,
              timeLabel: slot.timeLabel,
              title: slot.title,
              titleTranslationsJson: JSON.stringify(slot.titleTranslations ?? {}),
              slotType: slot.slotType,
              fillMode: slot.fillMode,
              fixedSymbolId: slot.fixedSymbolId,
              dutyId: slot.dutyId,
              targetClientIdsJson: JSON.stringify(slot.targetClientIds ?? []),
              subStepsJson: JSON.stringify(clonedSubSteps),
              wizardHint: slot.wizardHint ?? null,
            })
            .run();
        }

        for (const view of sourceViews) {
          const newViewId = `view-${crypto.randomUUID().slice(0, 8)}`;
          dbCtx.db
            .insert(templateViewsTable)
            .values({
              id: newViewId,
              templateId: newTemplateId,
              name: view.name,
              viewType: view.viewType,
              targetClientId: view.targetClientId,
              isDefault: view.isDefault,
              configJson: JSON.stringify(remapViewConfigSlotIds(view.config, slotIdMap)),
            })
            .run();
        }
      });

      tx();

      const template = listTemplates(dbCtx.db).find((t) => t.id === newTemplateId)!;
      const views = listViews(dbCtx.db).filter((v) => v.templateId === newTemplateId);
      return reply.code(201).send({ template, views });
    }
  );

  app.put<{ Params: { id: string } }>('/api/templates/:id', async (req, reply) => {
    const existing = dbCtx.db
      .select()
      .from(templatesTable)
      .where(eq(templatesTable.id, req.params.id))
      .get();
    if (!existing) {
      return reply.code(404).send({ error: 'Template not found' });
    }

    const parsed = UpdateTemplateInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }

    const templateId = existing.id;
    const existingSlots = dbCtx.db
      .select()
      .from(templateSlotsTable)
      .where(eq(templateSlotsTable.templateId, templateId))
      .all();
    const existingSlotIds = new Set(existingSlots.map((s) => s.id));
    const slotIdMap = new Map<string, string>();
    const keptSlotIds = new Set<string>();

    const tx = dbCtx.sqlite.transaction(() => {
      dbCtx.db
        .update(templatesTable)
        .set({
          name: parsed.data.name,
          description: parsed.data.description,
          enableSpecialAppointments: parsed.data.enableSpecialAppointments,
        })
        .where(eq(templatesTable.id, templateId))
        .run();

      for (const slot of parsed.data.slots) {
        const isExisting = Boolean(slot.id && existingSlotIds.has(slot.id));
        const finalSlotId = isExisting ? slot.id! : `slot-${crypto.randomUUID().slice(0, 8)}`;
        if (slot.id) {
          slotIdMap.set(slot.id, finalSlotId);
        }
        keptSlotIds.add(finalSlotId);

        const rowValues = {
          section: slot.section,
          sortOrder: slot.sortOrder,
          startTime: slot.startTime,
          endTime: slot.endTime,
          timeLabel: slot.timeLabel,
          title: slot.title,
          titleTranslationsJson: JSON.stringify(slot.titleTranslations ?? {}),
          slotType: slot.slotType,
          fillMode: slot.fillMode,
          fixedSymbolId: slot.fixedSymbolId,
          dutyId: slot.dutyId,
          targetClientIdsJson: JSON.stringify(slot.targetClientIds ?? []),
          subStepsJson: JSON.stringify(normalizeSubStepsForSave(slot.subSteps)),
          wizardHint: slot.wizardHint?.trim() || null,
        };

        if (isExisting) {
          dbCtx.db
            .update(templateSlotsTable)
            .set(rowValues)
            .where(eq(templateSlotsTable.id, finalSlotId))
            .run();
        } else {
          dbCtx.db
            .insert(templateSlotsTable)
            .values({
              id: finalSlotId,
              templateId,
              ...rowValues,
            })
            .run();
        }
      }

      const removedSlotIds = existingSlots
        .map((s) => s.id)
        .filter((id) => !keptSlotIds.has(id));
      if (removedSlotIds.length > 0) {
        dbCtx.db
          .delete(templateSlotsTable)
          .where(
            and(
              eq(templateSlotsTable.templateId, templateId),
              inArray(templateSlotsTable.id, removedSlotIds)
            )
          )
          .run();
      }

      if (parsed.data.views !== undefined) {
        const existingViews = dbCtx.db
          .select()
          .from(templateViewsTable)
          .where(eq(templateViewsTable.templateId, templateId))
          .all();
        const existingViewIds = new Set(existingViews.map((v) => v.id));
        const keptViewIds = new Set<string>();

        for (const view of parsed.data.views) {
          const isExistingView = Boolean(view.id && existingViewIds.has(view.id));
          const finalViewId = isExistingView
            ? view.id!
            : `view-${crypto.randomUUID().slice(0, 8)}`;
          keptViewIds.add(finalViewId);

          const viewValues = {
            name: view.name,
            viewType: view.viewType,
            targetClientId: view.targetClientId,
            isDefault: view.isDefault,
            configJson: JSON.stringify(remapViewConfigSlotIds(view.config, slotIdMap)),
          };

          if (isExistingView) {
            dbCtx.db
              .update(templateViewsTable)
              .set(viewValues)
              .where(eq(templateViewsTable.id, finalViewId))
              .run();
          } else {
            dbCtx.db
              .insert(templateViewsTable)
              .values({
                id: finalViewId,
                templateId,
                ...viewValues,
              })
              .run();
          }
        }

        const removedViewIds = existingViews
          .map((v) => v.id)
          .filter((id) => !keptViewIds.has(id));
        if (removedViewIds.length > 0) {
          dbCtx.db
            .delete(templateViewsTable)
            .where(
              and(
                eq(templateViewsTable.templateId, templateId),
                inArray(templateViewsTable.id, removedViewIds)
              )
            )
            .run();
        }
      }
    });

    tx();
    hub.broadcastAllDisplays();

    const template = listTemplates(dbCtx.db).find((t) => t.id === templateId)!;
    const views = listViews(dbCtx.db).filter((v) => v.templateId === templateId);
    return { template, views };
  });

  app.delete<{ Params: { id: string }; Querystring: { force?: string } }>(
    '/api/templates/:id',
    async (req, reply) => {
      const existing = dbCtx.db
        .select()
        .from(templatesTable)
        .where(eq(templatesTable.id, req.params.id))
        .get();
      if (!existing) {
        return reply.code(404).send({ error: 'Template not found' });
      }

      const allTemplates = dbCtx.db.select().from(templatesTable).all();
      if (allTemplates.length <= 1) {
        return reply.code(400).send({
          code: 'LAST_TEMPLATE',
          error: 'At least one template must remain',
        });
      }

      const todayDate = getLocalTodayDate();
      const affectedPlans = dbCtx.db
        .select()
        .from(dailyPlansTable)
        .where(
          and(
            eq(dailyPlansTable.templateId, existing.id),
            gte(dailyPlansTable.date, todayDate)
          )
        )
        .all();

      const force = req.query.force === 'true';
      if (affectedPlans.length > 0 && !force) {
        return reply.code(409).send({
          code: 'TEMPLATE_IN_USE',
          affectedDates: affectedPlans.map((p) => p.date),
        });
      }

      const tx = dbCtx.sqlite.transaction(() => {
        if (affectedPlans.length > 0) {
          const affectedDates = affectedPlans.map((p) => p.date);
          dbCtx.db
            .delete(dailyPlansTable)
            .where(inArray(dailyPlansTable.date, affectedDates))
            .run();
          dbCtx.db
            .delete(displayOverridesTable)
            .where(inArray(displayOverridesTable.date, affectedDates))
            .run();
          dbCtx.db
            .delete(dutyAssignmentsTable)
            .where(inArray(dutyAssignmentsTable.date, affectedDates))
            .run();
        }
        dbCtx.db.delete(templatesTable).where(eq(templatesTable.id, existing.id)).run();
      });

      tx();
      hub.broadcastAllDisplays();
      return reply.code(204).send();
    }
  );
}
