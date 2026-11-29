import { UpdateDisplayAssignmentInputSchema } from '@plan-e/shared';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import { DEFAULT_TEMPLATE_ID } from '../db/bootstrap.js';
import type { DatabaseContext } from '../db/index.js';
import {
  displaysTable,
  displayViewAssignmentsTable,
  peopleTable,
  templatesTable,
  templateViewsTable,
} from '../db/schema.js';
import { listDisplayAssignments } from '../services/repository.js';
import type { DisplayHub } from '../ws/displayHub.js';

export function registerDisplayRoutes(
  app: FastifyInstance,
  dbCtx: DatabaseContext,
  hub: DisplayHub
): void {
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
      const template = dbCtx.db
        .select()
        .from(templatesTable)
        .where(eq(templatesTable.id, templateId))
        .get();
      if (!template) {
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

      const views = dbCtx.db
        .select()
        .from(templateViewsTable)
        .where(eq(templateViewsTable.templateId, templateId))
        .all();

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

      const nextShowSubStepsOverride =
        parsed.data.showSubStepsOverride !== undefined
          ? parsed.data.showSubStepsOverride
          : (existing?.showSubStepsOverride ?? null);

      if (existing) {
        dbCtx.db
          .update(displayViewAssignmentsTable)
          .set({
            viewId: nextViewId,
            targetClientId: nextTargetClientId,
            showSubStepsOverride: nextShowSubStepsOverride,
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
            showSubStepsOverride: nextShowSubStepsOverride,
          })
          .run();
      }

      hub.broadcastDisplay(display.id);
      return listDisplayAssignments(dbCtx.db).find(
        (a) => a.displayId === display.id && a.templateId === templateId
      );
    }
  );
}
