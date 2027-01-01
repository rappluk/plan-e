import fastifyMultipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import fastifyWebsocket from '@fastify/websocket';
import { DateStringSchema } from '@plan-e/shared';
import { eq } from 'drizzle-orm';
import Fastify, { type FastifyInstance } from 'fastify';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ensureBootstrapData } from './db/bootstrap.js';
import { createDatabase, type DatabaseContext } from './db/index.js';
import { displaysTable } from './db/schema.js';
import { registerDisplayRoutes } from './routes/displays.js';
import { registerDutyRoutes } from './routes/duties.js';
import { registerLibraryAndSymbolRoutes } from './routes/libraries.js';
import { registerPeopleRoutes } from './routes/people.js';
import { registerPlanRoutes } from './routes/plans.js';
import { registerRecurringAppointmentRoutes } from './routes/recurringAppointments.js';
import { registerTemplateRoutes } from './routes/templates.js';
import { registerViewRoutes } from './routes/views.js';
import { listDuties } from './services/dutyService.js';
import { buildDisplayPayload } from './services/projectionService.js';
import {
  getDailyPlan,
  getLocalTodayDate,
  listDisplayAssignments,
  listDisplays,
  listLibraries,
  listPeople,
  listRecurringAppointments,
  listSavedViews,
  listSymbolUsageStats,
  purgeExpiredOneDayPeople,
} from './services/repository.js';
import { getSymbolIndex, toCategorySummaries } from './services/symbolIndexCache.js';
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
  seedStarterSavedViews?: boolean;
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

  ensureBootstrapData(dbCtx.db, templateFileStore, {
    seedStarterSavedViews: options.seedStarterSavedViews ?? false,
  });
  purgeExpiredOneDayPeople(dbCtx.db, uploadsDir, getLocalTodayDate());

  const hub = new DisplayHub(dbCtx.db, templateFileStore);
  templateFileStore.setOnChange(() => hub.broadcastAllDisplays());
  if (options.watchTemplates !== false) {
    templateFileStore.startWatching();
  }

  const app = Fastify({ logger: options.logger ?? true });

  await app.register(fastifyMultipart, {
    limits: { fileSize: 250 * 1024 * 1024 },
  });
  await app.register(fastifyWebsocket);

  await app.register(fastifyStatic, {
    root: uploadsDir,
    prefix: '/media/uploads/',
    decorateReply: false,
  });

  // Health & Bootstrap
  app.get<{ Querystring: { date?: string; symbols?: string } }>(
    '/api/bootstrap',
    async (req) => {
      const todayDate = getLocalTodayDate();
      purgeExpiredOneDayPeople(dbCtx.db, uploadsDir, todayDate);
      const symbolDateParsed = DateStringSchema.safeParse(req.query.date);
      const symbolDate = symbolDateParsed.success ? symbolDateParsed.data : todayDate;

      const people = listPeople(dbCtx.db, { forDate: symbolDate });
      const recurringAppointments = listRecurringAppointments(dbCtx.db);
      const libraries = listLibraries(dbCtx.db);
      const symbolUsage = listSymbolUsageStats(dbCtx.db);
      const duties = listDuties(dbCtx.db);
      const templates = templateFileStore.listTemplates();
      const views = templateFileStore.listViews();
      const savedViews = listSavedViews(dbCtx.db);
      const displays = listDisplays(dbCtx.db, (id) => hub.getOnlineCount(id));
      const displayAssignments = listDisplayAssignments(dbCtx.db);
      const todayPlan = getDailyPlan(dbCtx.db, todayDate);

      const index = getSymbolIndex(dbCtx.db, symbolDate);
      const symbolCategories = toCategorySummaries(index);

      let symbols = index.enabledSymbols;
      if (req.query.symbols === 'referenced') {
        const refIds = new Set<string>();
        for (const tpl of templates) {
          for (const slot of tpl.slots) {
            if (slot.fixedSymbolId) refIds.add(slot.fixedSymbolId);
          }
        }
        for (const duty of duties) {
          if (duty.symbolId) refIds.add(duty.symbolId);
        }
        for (const appt of recurringAppointments) {
          if (appt.symbolId) refIds.add(appt.symbolId);
        }
        if (todayPlan) {
          for (const cards of Object.values(todayPlan.slotEntries)) {
            for (const card of cards) {
              for (const symRef of card.symbols) {
                if (symRef.symbolId) refIds.add(symRef.symbolId);
              }
            }
          }
          for (const card of todayPlan.specialAppointments) {
            for (const symRef of card.symbols) {
              if (symRef.symbolId) refIds.add(symRef.symbolId);
            }
          }
        }
        for (const stat of symbolUsage) {
          if (stat.symbolId) refIds.add(stat.symbolId);
        }

        const resolvedReferenced = [];
        const included = new Set<string>();
        for (const id of refIds) {
          const sym = index.byId.get(id);
          if (sym && !included.has(sym.id)) {
            included.add(sym.id);
            resolvedReferenced.push(sym);
          }
        }
        // Always include ephemeral symbols valid for symbolDate so newly uploaded one-off images show immediately
        for (const sym of index.enabledSymbols) {
          if (sym.validForDate === symbolDate && !included.has(sym.id)) {
            included.add(sym.id);
            resolvedReferenced.push(sym);
          }
        }
        symbols = resolvedReferenced;
      }

      return {
        people,
        recurringAppointments,
        libraries,
        symbols,
        symbolCategories,
        symbolUsage,
        duties,
        templates,
        views,
        savedViews,
        displays,
        displayAssignments,
        todayDate,
        todayPlan,
      };
    }
  );

  registerPeopleRoutes(app, dbCtx, hub, uploadsDir);
  registerRecurringAppointmentRoutes(app, dbCtx);
  registerLibraryAndSymbolRoutes(app, dbCtx, hub, uploadsDir, templateFileStore);
  registerDutyRoutes(app, dbCtx, hub, templateFileStore);
  registerDisplayRoutes(app, dbCtx, hub, templateFileStore);
  registerTemplateRoutes(app, dbCtx, hub, templateFileStore);
  registerViewRoutes(app, dbCtx, templateFileStore, hub, uploadsDir);
  registerPlanRoutes(app, dbCtx, hub, templateFileStore);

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
