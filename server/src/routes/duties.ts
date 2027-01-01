import {
  CreateDutyInputSchema,
  DateStringSchema,
  DEFAULT_DUTY_PICKER_CATEGORY,
  DutyAutoAssignInputSchema,
  UpdateDutyInputSchema,
} from '@plan-e/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import type { DatabaseContext } from '../db/index.js';
import { dutiesTable, symbolsTable } from '../db/schema.js';
import {
  computeAutoAssignment,
  findDutySlotReferences,
  getDutyById,
  getDutyHistory,
  listDuties,
} from '../services/dutyService.js';
import type { TemplateFileStore } from '../services/templateFileStore.js';
import type { DisplayHub } from '../ws/displayHub.js';

export function registerDutyRoutes(
  app: FastifyInstance,
  dbCtx: DatabaseContext,
  hub: DisplayHub,
  templateFileStore: TemplateFileStore
): void {
  app.get('/api/duties', async () => listDuties(dbCtx.db));

  app.post('/api/duties', async (req, reply) => {
    const parsed = CreateDutyInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }

    if (parsed.data.symbolId !== null) {
      const sym = dbCtx.db
        .select({ id: symbolsTable.id })
        .from(symbolsTable)
        .where(eq(symbolsTable.id, parsed.data.symbolId))
        .get();
      if (!sym) {
        return reply.code(400).send({ error: 'Symbol not found' });
      }
    }

    const id = `duty-${crypto.randomUUID().slice(0, 8)}`;
    dbCtx.db
      .insert(dutiesTable)
      .values({
        id,
        name: parsed.data.name,
        nameTranslationsJson: JSON.stringify(parsed.data.nameTranslations ?? {}),
        description: parsed.data.description?.trim() || null,
        symbolId: parsed.data.symbolId,
        pickerCategory:
          parsed.data.pickerCategory === undefined
            ? DEFAULT_DUTY_PICKER_CATEGORY
            : parsed.data.pickerCategory?.trim() || null,
        assigneeCount: parsed.data.assigneeCount,
        excludedClientIdsJson: JSON.stringify(parsed.data.excludedClientIds),
      })
      .run();

    return reply.code(201).send(getDutyById(dbCtx.db, id));
  });

  app.put<{ Params: { id: string } }>('/api/duties/:id', async (req, reply) => {
    const existing = getDutyById(dbCtx.db, req.params.id);
    if (!existing) {
      return reply.code(404).send({ error: 'Duty not found' });
    }

    const parsed = UpdateDutyInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }

    const updates: Partial<typeof dutiesTable.$inferInsert> = {};
    if (parsed.data.name !== undefined) updates.name = parsed.data.name;
    if (parsed.data.nameTranslations !== undefined) {
      updates.nameTranslationsJson = JSON.stringify(parsed.data.nameTranslations);
    }
    if (parsed.data.description !== undefined) {
      updates.description = parsed.data.description?.trim() || null;
    }
    if (parsed.data.symbolId !== undefined) {
      if (parsed.data.symbolId !== null) {
        const sym = dbCtx.db
          .select({ id: symbolsTable.id })
          .from(symbolsTable)
          .where(eq(symbolsTable.id, parsed.data.symbolId))
          .get();
        if (!sym) {
          return reply.code(400).send({ error: 'Symbol not found' });
        }
      }
      updates.symbolId = parsed.data.symbolId;
    }
    if (parsed.data.pickerCategory !== undefined) {
      updates.pickerCategory = parsed.data.pickerCategory?.trim() || null;
    }
    if (parsed.data.assigneeCount !== undefined) {
      updates.assigneeCount = parsed.data.assigneeCount;
    }
    if (parsed.data.excludedClientIds !== undefined) {
      updates.excludedClientIdsJson = JSON.stringify(parsed.data.excludedClientIds);
    }

    if (Object.keys(updates).length > 0) {
      dbCtx.db
        .update(dutiesTable)
        .set(updates)
        .where(eq(dutiesTable.id, req.params.id))
        .run();

      const updated = getDutyById(dbCtx.db, req.params.id);
      if (updated) {
        const oldNameLower = existing.name.trim().toLowerCase();
        const updatedSymRef = updated.symbolId
          ? dbCtx.db
              .select({ id: symbolsTable.id, label: symbolsTable.label })
              .from(symbolsTable)
              .where(eq(symbolsTable.id, updated.symbolId))
              .get()
          : undefined;
        const portableSymbol =
          updatedSymRef?.label?.trim() || updatedSymRef?.id || null;

        for (const tplId of templateFileStore.listTemplateIds()) {
          const rawFile = templateFileStore.getRawTemplateFile(tplId);
          if (!rawFile) continue;
          let changed = false;

          const syncSlots = (slots: typeof rawFile.chronology) =>
            slots.map((pSlot) => {
              if (
                pSlot.type !== 'duty' ||
                !pSlot.duty ||
                pSlot.duty.name.trim().toLowerCase() !== oldNameLower
              ) {
                return pSlot;
              }
              changed = true;
              const nextTitle =
                pSlot.title.trim().toLowerCase() === oldNameLower
                  ? updated.name
                  : pSlot.title;
              return {
                ...pSlot,
                title: nextTitle,
                duty: {
                  ...pSlot.duty,
                  name: updated.name,
                  symbol: portableSymbol,
                  assigneeCount: updated.assigneeCount,
                  ...(Object.keys(updated.nameTranslations ?? {}).length > 0
                    ? { nameTranslations: updated.nameTranslations }
                    : {}),
                  ...(updated.description ? { description: updated.description } : {}),
                },
              };
            });

          const nextChronology = syncSlots(rawFile.chronology);
          const nextPlanInfo = syncSlots(rawFile.planInfo);
          if (changed) {
            templateFileStore.writeRawTemplateFile(tplId, {
              ...rawFile,
              chronology: nextChronology,
              planInfo: nextPlanInfo,
            });
          }
        }
      }

      hub.broadcastAllDisplays();
    }

    return getDutyById(dbCtx.db, req.params.id);
  });

  app.delete<{ Params: { id: string } }>('/api/duties/:id', async (req, reply) => {
    const existing = getDutyById(dbCtx.db, req.params.id);
    if (!existing) {
      return reply.code(404).send({ error: 'Duty not found' });
    }

    const references = findDutySlotReferences(templateFileStore, req.params.id);
    if (references.length > 0) {
      return reply.code(409).send({
        code: 'DUTY_IN_USE',
        references,
      });
    }

    dbCtx.db.delete(dutiesTable).where(eq(dutiesTable.id, req.params.id)).run();
    return reply.code(204).send();
  });

  app.get<{ Params: { id: string }; Querystring: { beforeDate?: string } }>(
    '/api/duties/:id/history',
    async (req, reply) => {
      const existing = getDutyById(dbCtx.db, req.params.id);
      if (!existing) {
        return reply.code(404).send({ error: 'Duty not found' });
      }
      let beforeDate: string | undefined;
      if (req.query.beforeDate) {
        const parsedDate = DateStringSchema.safeParse(req.query.beforeDate);
        if (!parsedDate.success) {
          return reply.code(400).send({ error: 'Invalid YYYY-MM-DD beforeDate' });
        }
        beforeDate = parsedDate.data;
      }
      return getDutyHistory(dbCtx.db, req.params.id, beforeDate);
    }
  );

  app.post<{ Params: { id: string } }>(
    '/api/duties/:id/auto-assign',
    async (req, reply) => {
      const parsed = DutyAutoAssignInputSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: parsed.error.flatten() });
      }

      const result = computeAutoAssignment(dbCtx.db, {
        date: parsed.data.date,
        dutyId: req.params.id,
        presentClientIds: parsed.data.presentClientIds,
        mode: parsed.data.mode,
      });
      if (!result) {
        return reply.code(404).send({ error: 'Duty not found' });
      }
      return result;
    }
  );
}
