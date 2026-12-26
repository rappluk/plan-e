import { DateStringSchema, SaveDailyPlanInputSchema } from '@plan-e/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { DatabaseContext } from '../db/index.js';
import {
  dailyPlansTable,
  displayOverridesTable,
  dutyAssignmentsTable,
} from '../db/schema.js';
import { syncDutyAssignmentsForPlan } from '../services/dutyService.js';
import { getDailyPlan } from '../services/repository.js';
import { syncPlanSymbolUsageHistory } from '../services/symbolService.js';
import type { TemplateFileStore } from '../services/templateFileStore.js';
import type { DisplayHub } from '../ws/displayHub.js';

export function registerPlanRoutes(
  app: FastifyInstance,
  dbCtx: DatabaseContext,
  hub: DisplayHub,
  templateFileStore: TemplateFileStore
): void {
  app.get<{ Params: { date: string } }>('/api/plans/:date', async (req, reply) => {
    const dateParsed = DateStringSchema.safeParse(req.params.date);
    if (!dateParsed.success) {
      return reply.code(400).send({ error: 'Invalid YYYY-MM-DD date' });
    }
    const plan = getDailyPlan(dbCtx.db, dateParsed.data);
    if (!plan) {
      return reply.code(404).send({ error: 'No plan for this date' });
    }
    return plan;
  });

  app.put<{ Params: { date: string } }>('/api/plans/:date', async (req, reply) => {
    const dateParsed = DateStringSchema.safeParse(req.params.date);
    if (!dateParsed.success) {
      return reply.code(400).send({ error: 'Invalid YYYY-MM-DD date' });
    }
    const bodyParsed = SaveDailyPlanInputSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      return reply.code(400).send({ error: bodyParsed.error.flatten() });
    }

    const date = dateParsed.data;
    const input = bodyParsed.data;
    const isPublishing = input.status === 'published';
    if (isPublishing) {
      const existingOverrides = dbCtx.db
        .select()
        .from(displayOverridesTable)
        .where(eq(displayOverridesTable.date, date))
        .all();

      if (existingOverrides.length > 0 && !input.confirmResetOverrides) {
        return reply.code(409).send({
          code: 'OVERRIDES_EXIST',
          affectedDisplayIds: existingOverrides.map((o) => o.displayId),
        });
      }
    }

    const updatedAt = new Date().toISOString();
    const saveTx = dbCtx.sqlite.transaction(() => {
      dbCtx.db
        .insert(dailyPlansTable)
        .values({
          date,
          status: input.status,
          templateId: input.templateId,
          presentClientIdsJson: JSON.stringify(input.presentClientIds),
          presentStaffIdsJson: JSON.stringify(input.presentStaffIds),
          slotEntriesJson: JSON.stringify(input.slotEntries),
          specialAppointmentsJson: JSON.stringify(input.specialAppointments),
          updatedAt,
        })
        .onConflictDoUpdate({
          target: dailyPlansTable.date,
          set: {
            status: input.status,
            templateId: input.templateId,
            presentClientIdsJson: JSON.stringify(input.presentClientIds),
            presentStaffIdsJson: JSON.stringify(input.presentStaffIds),
            slotEntriesJson: JSON.stringify(input.slotEntries),
            specialAppointmentsJson: JSON.stringify(input.specialAppointments),
            updatedAt,
          },
        })
        .run();

      // Sync duty assignment history, symbol usage history, and clear 2D overrides only when publishing
      if (isPublishing) {
        syncDutyAssignmentsForPlan(
          dbCtx.db,
          templateFileStore,
          date,
          input.templateId,
          input.slotEntries
        );
        syncPlanSymbolUsageHistory(dbCtx.db, {
          planDate: date,
          templateId: input.templateId,
          slotEntries: input.slotEntries,
          specialAppointments: input.specialAppointments,
          usedAt: updatedAt,
        });
        dbCtx.db
          .delete(displayOverridesTable)
          .where(eq(displayOverridesTable.date, date))
          .run();
      }
    });

    saveTx();
    hub.broadcastAllDisplays(date);
    return getDailyPlan(dbCtx.db, date);
  });

  app.delete<{ Params: { date: string } }>('/api/plans/:date', async (req, reply) => {
    const dateParse = DateStringSchema.safeParse(req.params.date);
    if (!dateParse.success) {
      return reply.code(400).send({ error: 'Invalid date format (YYYY-MM-DD)' });
    }
    const date = dateParse.data;

    const deleteTx = dbCtx.sqlite.transaction(() => {
      dbCtx.db.delete(dailyPlansTable).where(eq(dailyPlansTable.date, date)).run();
      dbCtx.db
        .delete(displayOverridesTable)
        .where(eq(displayOverridesTable.date, date))
        .run();
      dbCtx.db
        .delete(dutyAssignmentsTable)
        .where(eq(dutyAssignmentsTable.date, date))
        .run();
    });

    deleteTx();
    hub.broadcastAllDisplays(date);
    return reply.code(204).send();
  });
}
