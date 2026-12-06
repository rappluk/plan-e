import {
  CreateRecurringAppointmentInputSchema,
  UpdateRecurringAppointmentInputSchema,
} from '@plan-e/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import type { DatabaseContext } from '../db/index.js';
import {
  peopleTable,
  recurringAppointmentsTable,
  symbolsTable,
} from '../db/schema.js';
import { listRecurringAppointments } from '../services/repository.js';

export function registerRecurringAppointmentRoutes(
  app: FastifyInstance,
  dbCtx: DatabaseContext
): void {
  app.get<{ Querystring: { clientId?: string } }>(
    '/api/recurring-appointments',
    async (req) => {
      return listRecurringAppointments(dbCtx.db, req.query.clientId);
    }
  );

  app.post('/api/recurring-appointments', async (req, reply) => {
    const parsed = CreateRecurringAppointmentInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }

    const client = dbCtx.db
      .select()
      .from(peopleTable)
      .where(eq(peopleTable.id, parsed.data.clientId))
      .get();
    if (!client || client.role !== 'client') {
      return reply.code(400).send({ error: 'Target client not found' });
    }

    const sym = dbCtx.db
      .select()
      .from(symbolsTable)
      .where(eq(symbolsTable.id, parsed.data.symbolId))
      .get();
    if (!sym) {
      return reply.code(400).send({ error: 'Symbol not found' });
    }

    const weekdays =
      parsed.data.recurrenceType === 'daily'
        ? []
        : Array.from(new Set(parsed.data.weekdays)).sort((a, b) => a - b);

    const id = `rec-${crypto.randomUUID().slice(0, 8)}`;
    dbCtx.db
      .insert(recurringAppointmentsTable)
      .values({
        id,
        clientId: parsed.data.clientId,
        symbolId: parsed.data.symbolId,
        label: parsed.data.label || null,
        startTime: parsed.data.startTime,
        endTime: parsed.data.endsDay ? null : parsed.data.endTime || null,
        endsDay: parsed.data.endsDay,
        recurrenceType: parsed.data.recurrenceType,
        weekdaysJson: JSON.stringify(weekdays),
      })
      .run();

    const created = listRecurringAppointments(dbCtx.db, parsed.data.clientId).find(
      (r) => r.id === id
    );
    return reply.code(201).send(created);
  });

  app.put<{ Params: { id: string } }>(
    '/api/recurring-appointments/:id',
    async (req, reply) => {
      const existing = dbCtx.db
        .select()
        .from(recurringAppointmentsTable)
        .where(eq(recurringAppointmentsTable.id, req.params.id))
        .get();
      if (!existing) {
        return reply.code(404).send({ error: 'Recurring appointment not found' });
      }

      const parsed = UpdateRecurringAppointmentInputSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: parsed.error.flatten() });
      }

      if (parsed.data.symbolId) {
        const sym = dbCtx.db
          .select()
          .from(symbolsTable)
          .where(eq(symbolsTable.id, parsed.data.symbolId))
          .get();
        if (!sym) {
          return reply.code(400).send({ error: 'Symbol not found' });
        }
      }

      const nextType = parsed.data.recurrenceType ?? existing.recurrenceType;
      const nextWeekdays =
        nextType === 'daily'
          ? []
          : parsed.data.weekdays !== undefined
            ? Array.from(new Set(parsed.data.weekdays)).sort((a, b) => a - b)
            : (JSON.parse(existing.weekdaysJson) as number[]);

      if (nextType === 'weekly' && nextWeekdays.length === 0) {
        return reply
          .code(400)
          .send({ error: 'Weekly recurring appointments require at least one weekday' });
      }

      const nextEndsDay =
        parsed.data.endsDay !== undefined ? parsed.data.endsDay : existing.endsDay;

      dbCtx.db
        .update(recurringAppointmentsTable)
        .set({
          symbolId: parsed.data.symbolId ?? existing.symbolId,
          label:
            parsed.data.label !== undefined
              ? parsed.data.label || null
              : existing.label,
          startTime: parsed.data.startTime ?? existing.startTime,
          endTime: nextEndsDay
            ? null
            : parsed.data.endTime !== undefined
              ? parsed.data.endTime || null
              : existing.endTime,
          endsDay: nextEndsDay,
          recurrenceType: nextType,
          weekdaysJson: JSON.stringify(nextWeekdays),
        })
        .where(eq(recurringAppointmentsTable.id, req.params.id))
        .run();

      const updated = listRecurringAppointments(dbCtx.db).find(
        (r) => r.id === req.params.id
      );
      return updated;
    }
  );

  app.delete<{ Params: { id: string } }>(
    '/api/recurring-appointments/:id',
    async (req, reply) => {
      const existing = dbCtx.db
        .select()
        .from(recurringAppointmentsTable)
        .where(eq(recurringAppointmentsTable.id, req.params.id))
        .get();
      if (!existing) {
        return reply.code(404).send({ error: 'Recurring appointment not found' });
      }
      dbCtx.db
        .delete(recurringAppointmentsTable)
        .where(eq(recurringAppointmentsTable.id, req.params.id))
        .run();
      return reply.code(204).send();
    }
  );
}
