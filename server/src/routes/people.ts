import type { TemplateSlotSubStep } from '@plan-e/shared';
import {
  CreatePersonInputSchema,
  ROLE_COLORS,
  UpdatePersonInputSchema,
} from '@plan-e/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseContext } from '../db/index.js';
import {
  displaysTable,
  displayViewAssignmentsTable,
  dutyAssignmentsTable,
  peopleTable,
  templateSlotsTable,
} from '../db/schema.js';
import {
  parseMultipartRequest,
  unlinkUploadIfOwned,
  validateImageExtension,
} from '../lib/multipart.js';
import { removeClientFromDutyExclusions } from '../services/dutyService.js';
import { listPeople, safeJsonParse } from '../services/repository.js';
import type { DisplayHub } from '../ws/displayHub.js';

export function registerPeopleRoutes(
  app: FastifyInstance,
  dbCtx: DatabaseContext,
  hub: DisplayHub,
  uploadsDir: string
): void {
  app.get('/api/people', async () => listPeople(dbCtx.db));

  app.post('/api/people', async (req, reply) => {
    const parsed = CreatePersonInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }
    const role = parsed.data.role;
    const person = {
      id: `person-${crypto.randomUUID().slice(0, 8)}`,
      name: parsed.data.name,
      role,
      photoUrl: null,
      colorHex: ROLE_COLORS[role],
      staffRoleTitle: role === 'staff' ? parsed.data.staffRoleTitle || null : null,
      clientRoom: role === 'client' ? parsed.data.clientRoom || null : null,
      createdAt: new Date().toISOString(),
    };
    dbCtx.db.insert(peopleTable).values(person).run();
    return reply.code(201).send(person);
  });

  app.put<{ Params: { id: string } }>('/api/people/:id', async (req, reply) => {
    const existing = dbCtx.db
      .select()
      .from(peopleTable)
      .where(eq(peopleTable.id, req.params.id))
      .get();
    if (!existing) {
      return reply.code(404).send({ error: 'Person not found' });
    }

    const parsed = UpdatePersonInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }

    dbCtx.db
      .update(peopleTable)
      .set({ name: parsed.data.name })
      .where(eq(peopleTable.id, req.params.id))
      .run();

    hub.broadcastAllDisplays();
    return listPeople(dbCtx.db).find((p) => p.id === req.params.id);
  });

  app.post<{ Params: { id: string } }>('/api/people/:id/photo', async (req, reply) => {
    const existing = dbCtx.db
      .select()
      .from(peopleTable)
      .where(eq(peopleTable.id, req.params.id))
      .get();
    if (!existing) {
      return reply.code(404).send({ error: 'Person not found' });
    }

    const { file } = await parseMultipartRequest(req);
    if (!file || file.buffer.length === 0) {
      return reply.code(400).send({ error: 'Missing image file' });
    }

    const ext = validateImageExtension(file.filename, file.mimetype);
    if (!ext) {
      return reply.code(400).send({ error: 'Unsupported image format' });
    }

    const peopleDir = path.join(uploadsDir, 'people');
    fs.mkdirSync(peopleDir, { recursive: true });
    const filename = `${existing.id}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
    fs.writeFileSync(path.join(peopleDir, filename), file.buffer);

    unlinkUploadIfOwned(uploadsDir, existing.photoUrl);

    const photoUrl = `/media/uploads/people/${filename}`;
    dbCtx.db
      .update(peopleTable)
      .set({ photoUrl })
      .where(eq(peopleTable.id, existing.id))
      .run();

    hub.broadcastAllDisplays();
    return listPeople(dbCtx.db).find((p) => p.id === existing.id);
  });

  app.delete<{ Params: { id: string } }>(
    '/api/people/:id/photo',
    async (req, reply) => {
      const existing = dbCtx.db
        .select()
        .from(peopleTable)
        .where(eq(peopleTable.id, req.params.id))
        .get();
      if (!existing) {
        return reply.code(404).send({ error: 'Person not found' });
      }

      unlinkUploadIfOwned(uploadsDir, existing.photoUrl);
      dbCtx.db
        .update(peopleTable)
        .set({ photoUrl: null })
        .where(eq(peopleTable.id, existing.id))
        .run();

      hub.broadcastAllDisplays();
      return listPeople(dbCtx.db).find((p) => p.id === existing.id);
    }
  );

  app.delete<{ Params: { id: string } }>('/api/people/:id', async (req, reply) => {
    const existing = dbCtx.db
      .select()
      .from(peopleTable)
      .where(eq(peopleTable.id, req.params.id))
      .get();

    if (!existing) {
      return reply.code(404).send({ error: 'Person not found' });
    }

    // DSGVO: remove local photo file + duty history + duty exclusions + display client bindings + template targeting + person row immediately
    unlinkUploadIfOwned(uploadsDir, existing.photoUrl);
    removeClientFromDutyExclusions(dbCtx.db, req.params.id);
    dbCtx.db
      .update(displaysTable)
      .set({ targetClientId: null })
      .where(eq(displaysTable.targetClientId, req.params.id))
      .run();
    dbCtx.db
      .update(displayViewAssignmentsTable)
      .set({ targetClientId: null })
      .where(eq(displayViewAssignmentsTable.targetClientId, req.params.id))
      .run();

    const slots = dbCtx.db.select().from(templateSlotsTable).all();
    for (const s of slots) {
      const slotTargets = safeJsonParse<string[]>(s.targetClientIdsJson, []);
      const subSteps = safeJsonParse<TemplateSlotSubStep[]>(s.subStepsJson, []);
      const targetsChanged = slotTargets.includes(req.params.id);
      const subStepsChanged = subSteps.some((st) =>
        (st.targetClientIds ?? []).includes(req.params.id)
      );
      if (targetsChanged || subStepsChanged) {
        dbCtx.db
          .update(templateSlotsTable)
          .set({
            targetClientIdsJson: JSON.stringify(
              slotTargets.filter((cid) => cid !== req.params.id)
            ),
            subStepsJson: JSON.stringify(
              subSteps.map((st) => ({
                ...st,
                targetClientIds: (st.targetClientIds ?? []).filter(
                  (cid) => cid !== req.params.id
                ),
              }))
            ),
          })
          .where(eq(templateSlotsTable.id, s.id))
          .run();
      }
    }

    dbCtx.db
      .delete(dutyAssignmentsTable)
      .where(eq(dutyAssignmentsTable.clientId, req.params.id))
      .run();
    dbCtx.db.delete(peopleTable).where(eq(peopleTable.id, req.params.id)).run();

    hub.broadcastAllDisplays();
    return reply.code(204).send();
  });
}
