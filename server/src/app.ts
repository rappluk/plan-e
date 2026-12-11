import fastifyMultipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import fastifyWebsocket from '@fastify/websocket';
import { DateStringSchema, SaveDailyPlanInputSchema } from '@plan-e/shared';
import { eq } from 'drizzle-orm';
import Fastify, { type FastifyInstance } from 'fastify';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { renderBuiltinSvg } from './assets/builtinSymbols.js';
import { ensureBootstrapData } from './db/bootstrap.js';
import { createDatabase, type DatabaseContext } from './db/index.js';
import {
  dailyPlansTable,
  displayOverridesTable,
  displaysTable,
  dutyAssignmentsTable,
} from './db/schema.js';
import { registerDisplayRoutes } from './routes/displays.js';
import { registerDutyRoutes } from './routes/duties.js';
import { registerLibraryAndSymbolRoutes } from './routes/libraries.js';
import { registerPeopleRoutes } from './routes/people.js';
import { registerRecurringAppointmentRoutes } from './routes/recurringAppointments.js';
import { registerTemplateRoutes } from './routes/templates.js';
import { listDuties, syncDutyAssignmentsForPlan } from './services/dutyService.js';
import { buildDisplayPayload } from './services/projectionService.js';
import {
  getDailyPlan,
  getLocalTodayDate,
  listDisplayAssignments,
  listDisplays,
  listEnabledSymbols,
  listLibraries,
  listPeople,
  listRecurringAppointments,
  listSymbolUsageStats,
  purgeExpiredOneDayPeople,
} from './services/repository.js';
import { TemplateFileStore } from './services/templateFileStore.js';
import { DisplayHub } from './ws/displayHub.js';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export interface BuildAppOptions {
  dbPath?: string;
  uploadsDir?: string;
  templatesDir?: string;
  watchTemplates?: boolean;
  clientDistDir?: string;
  logger?: boolean;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<{
  app: FastifyInstance;
  dbCtx: DatabaseContext;
  hub: DisplayHub;
  templateFileStore: TemplateFileStore;
}> {
  const repoRoot = path.resolve(import.meta.dirname, '../..');
  const dbPath = options.dbPath ?? path.join(repoRoot, 'data/plan_e.db');
  const uploadsDir = options.uploadsDir ?? path.join(repoRoot, 'data/uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });

  let autoTempTemplatesDir: string | null = null;
  let templatesDir: string;
  if (options.templatesDir) {
    templatesDir = options.templatesDir;
  } else if (dbPath === ':memory:') {
    autoTempTemplatesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'plan-e-templates-'));
    templatesDir = autoTempTemplatesDir;
  } else {
    templatesDir = process.env.TEMPLATES_DIR ?? path.join(repoRoot, 'data/templates');
  }

  const dbCtx = createDatabase(dbPath);
  const templateFileStore = new TemplateFileStore({
    templatesDir,
    db: dbCtx.db,
  });

  ensureBootstrapData(dbCtx.db, templateFileStore);
  purgeExpiredOneDayPeople(dbCtx.db, uploadsDir, getLocalTodayDate());

  const hub = new DisplayHub(dbCtx.db, templateFileStore);
  templateFileStore.setOnChange(() => hub.broadcastAllDisplays());
  if (options.watchTemplates !== false) {
    templateFileStore.startWatching();
  }

  const app = Fastify({ logger: options.logger ?? true });

  await app.register(fastifyMultipart, {
    limits: { fileSize: 50 * 1024 * 1024 },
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
  app.get<{ Querystring: { date?: string } }>('/api/bootstrap', async (req) => {
    const todayDate = getLocalTodayDate();
    purgeExpiredOneDayPeople(dbCtx.db, uploadsDir, todayDate);
    const symbolDateParsed = DateStringSchema.safeParse(req.query.date);
    const symbolDate = symbolDateParsed.success ? symbolDateParsed.data : todayDate;
    return {
      people: listPeople(dbCtx.db, { forDate: symbolDate }),
      recurringAppointments: listRecurringAppointments(dbCtx.db),
      libraries: listLibraries(dbCtx.db),
      symbols: listEnabledSymbols(dbCtx.db, symbolDate),
      symbolUsage: listSymbolUsageStats(dbCtx.db),
      duties: listDuties(dbCtx.db),
      templates: templateFileStore.listTemplates(),
      views: templateFileStore.listViews(),
      displays: listDisplays(dbCtx.db, (id) => hub.getOnlineCount(id)),
      displayAssignments: listDisplayAssignments(dbCtx.db),
      todayDate,
      todayPlan: getDailyPlan(dbCtx.db, todayDate),
    };
  });

  registerPeopleRoutes(app, dbCtx, hub, uploadsDir);
  registerRecurringAppointmentRoutes(app, dbCtx);
  registerLibraryAndSymbolRoutes(app, dbCtx, hub, uploadsDir, templateFileStore);
  registerDutyRoutes(app, dbCtx, hub, templateFileStore);
  registerDisplayRoutes(app, dbCtx, hub, templateFileStore);
  registerTemplateRoutes(app, dbCtx, hub, templateFileStore);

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

      // Sync duty assignment history idempotently for this date (only when published)
      if (input.status === 'published') {
        syncDutyAssignmentsForPlan(
          dbCtx.db,
          templateFileStore,
          date,
          input.templateId,
          input.slotEntries
        );
      }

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

  // Display Render & WebSocket endpoints
  app.get<{ Params: { displayId: string }; Querystring: { date?: string } }>(
    '/api/displays/:displayId/render',
    async (req, reply) => {
      const date = req.query.date ?? getLocalTodayDate();
      const payload = buildDisplayPayload(
        dbCtx.db,
        templateFileStore,
        req.params.displayId,
        date
      );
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
      const displayMatch = /^\/display\/([^/?#]+)/.exec(req.url);
      if (displayMatch) {
        const displayId = decodeURIComponent(displayMatch[1]);
        const indexPath = path.join(clientDistDir, 'index.html');
        let html = fs.readFileSync(indexPath, 'utf8').replace(
          'href="/manifest.webmanifest"',
          `href="/api/displays/${encodeURIComponent(displayId)}/manifest.webmanifest"`
        );
        const row = dbCtx.db
          .select({ name: displaysTable.name })
          .from(displaysTable)
          .where(eq(displaysTable.id, displayId))
          .get();
        if (row?.name) {
          const safeName = escapeHtml(row.name);
          html = html
            .replace(
              '<meta name="apple-mobile-web-app-title" content="Plan E" />',
              `<meta name="apple-mobile-web-app-title" content="${safeName}" />`
            )
            .replace(
              '<title>Plan E – Digitaler Tagesplan</title>',
              `<title>${safeName} – Plan E</title>`
            );
        }
        return reply.type('text/html; charset=utf-8').send(html);
      }
      return reply.sendFile('index.html');
    });
  }

  app.addHook('onClose', async () => {
    templateFileStore.close();
    dbCtx.sqlite.close();
    if (autoTempTemplatesDir && fs.existsSync(autoTempTemplatesDir)) {
      fs.rmSync(autoTempTemplatesDir, { recursive: true, force: true });
    }
  });

  return { app, dbCtx, hub, templateFileStore };
}
