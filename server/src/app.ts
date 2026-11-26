import fastifyMultipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import fastifyWebsocket from '@fastify/websocket';
import {
  CreatePersonInputSchema,
  DateStringSchema,
  SaveDailyPlanInputSchema,
} from '@plan-e/shared';
import { eq } from 'drizzle-orm';
import Fastify, { type FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { renderBuiltinSvg } from './assets/builtinSymbols.js';
import { ensureBootstrapData } from './db/bootstrap.js';
import { createDatabase, type DatabaseContext } from './db/index.js';
import {
  dailyPlansTable,
  displayOverridesTable,
  peopleTable,
} from './db/schema.js';
import { buildDisplayPayload } from './services/projectionService.js';
import {
  getDailyPlan,
  getLocalTodayDate,
  listDisplays,
  listEnabledSymbols,
  listLibraries,
  listPeople,
  listTemplates,
  listViews,
} from './services/repository.js';
import { DisplayHub } from './ws/displayHub.js';

export interface BuildAppOptions {
  dbPath?: string;
  uploadsDir?: string;
  clientDistDir?: string;
  logger?: boolean;
}

const DEFAULT_PERSON_COLORS = [
  '#2563eb',
  '#059669',
  '#d97706',
  '#7c3aed',
  '#db2777',
  '#0891b2',
];

export async function buildApp(options: BuildAppOptions = {}): Promise<{
  app: FastifyInstance;
  dbCtx: DatabaseContext;
  hub: DisplayHub;
}> {
  const repoRoot = path.resolve(import.meta.dirname, '../..');
  const dbPath = options.dbPath ?? path.join(repoRoot, 'data/plan_e.db');
  const uploadsDir = options.uploadsDir ?? path.join(repoRoot, 'data/uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });

  const dbCtx = createDatabase(dbPath);
  ensureBootstrapData(dbCtx.db);

  const hub = new DisplayHub(dbCtx.db);
  const app = Fastify({ logger: options.logger ?? true });

  await app.register(fastifyMultipart, {
    limits: { fileSize: 10 * 1024 * 1024 },
  });
  await app.register(fastifyWebsocket);

  await app.register(fastifyStatic, {
    root: uploadsDir,
    prefix: '/media/uploads/',
    decorateReply: false,
  });

  // Built-in crisp TEACCH SVG pictograms (zero network dependencies)
  app.get<{ Params: { file: string } }>('/media/builtin/:file', async (req, reply) => {
    const slug = req.params.file.replace(/\.svg$/i, '');
    const svg = renderBuiltinSvg(slug);
    if (!svg) {
      return reply.code(404).send({ error: 'Symbol not found' });
    }
    return reply
      .header('Content-Type', 'image/svg+xml; charset=utf-8')
      .header('Cache-Control', 'public, max-age=86400')
      .send(svg);
  });

  // Health & Bootstrap
  app.get('/api/bootstrap', async () => {
    const todayDate = getLocalTodayDate();
    return {
      people: listPeople(dbCtx.db),
      libraries: listLibraries(dbCtx.db),
      symbols: listEnabledSymbols(dbCtx.db),
      templates: listTemplates(dbCtx.db),
      views: listViews(dbCtx.db),
      displays: listDisplays(dbCtx.db, (id) => hub.getOnlineCount(id)),
      todayDate,
      todayPlan: getDailyPlan(dbCtx.db, todayDate),
    };
  });

  // People endpoints (with immediate DSGVO hard-delete + placeholder fallback)
  app.get('/api/people', async () => listPeople(dbCtx.db));

  app.post('/api/people', async (req, reply) => {
    const parsed = CreatePersonInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }
    const existingCount = listPeople(dbCtx.db).length;
    const colorHex =
      parsed.data.colorHex ??
      DEFAULT_PERSON_COLORS[existingCount % DEFAULT_PERSON_COLORS.length];

    const person = {
      id: `person-${crypto.randomUUID().slice(0, 8)}`,
      name: parsed.data.name,
      role: parsed.data.role,
      photoUrl: null,
      colorHex,
      createdAt: new Date().toISOString(),
    };
    dbCtx.db.insert(peopleTable).values(person).run();
    return reply.code(201).send(person);
  });

  app.delete<{ Params: { id: string } }>('/api/people/:id', async (req, reply) => {
    const existing = dbCtx.db
      .select()
      .from(peopleTable)
      .where(eq(peopleTable.id, req.params.id))
      .get();

    if (!existing) {
      return reply.code(404).send({ error: 'Person not found' });
    }

    // DSGVO: remove local photo file if uploaded
    if (existing.photoUrl?.startsWith('/media/uploads/')) {
      const rel = existing.photoUrl.replace('/media/uploads/', '');
      const fullPath = path.resolve(uploadsDir, rel);
      if (fullPath.startsWith(uploadsDir) && fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
      }
    }

    dbCtx.db.delete(peopleTable).where(eq(peopleTable.id, req.params.id)).run();
    hub.broadcastAllDisplays();
    return reply.code(204).send();
  });

  // Daily Plan endpoints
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

      // Clear any 2D overrides for this date when re-planning
      dbCtx.db
        .delete(displayOverridesTable)
        .where(eq(displayOverridesTable.date, date))
        .run();
    });

    saveTx();
    hub.broadcastAllDisplays(date);
    return getDailyPlan(dbCtx.db, date);
  });

  // Display Render & WebSocket endpoints
  app.get<{ Params: { displayId: string }; Querystring: { date?: string } }>(
    '/api/displays/:displayId/render',
    async (req, reply) => {
      const date = req.query.date ?? getLocalTodayDate();
      const payload = buildDisplayPayload(dbCtx.db, req.params.displayId, date);
      if (!payload) {
        return reply.code(404).send({ error: 'Display not found' });
      }
      return payload;
    }
  );

  app.get<{ Querystring: { displayId?: string; date?: string } }>(
    '/ws/displays',
    { websocket: true },
    (socket, req) => {
      const displayId = req.query.displayId;
      if (!displayId) {
        socket.close(1008, 'Missing displayId query param');
        return;
      }
      hub.register(displayId, socket, req.query.date);
    }
  );

  // Production SPA static serving when built
  const clientDistDir =
    options.clientDistDir ?? path.join(repoRoot, 'client/dist');
  if (process.env.NODE_ENV === 'production' && fs.existsSync(clientDistDir)) {
    await app.register(fastifyStatic, {
      root: clientDistDir,
      prefix: '/',
      wildcard: false,
    });

    app.setNotFoundHandler(async (req, reply) => {
      if (req.url.startsWith('/api/') || req.url.startsWith('/media/')) {
        return reply.code(404).send({ error: 'Not found' });
      }
      return reply.sendFile('index.html');
    });
  }

  app.addHook('onClose', async () => {
    dbCtx.sqlite.close();
  });

  return { app, dbCtx, hub };
}
