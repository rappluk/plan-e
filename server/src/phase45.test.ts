import {
  buildExpandedCategoryModel,
  buildPickerNeighborhoodModel,
  buildTemplateSlotContextKey,
  SPECIAL_APPOINTMENTS_SLOT_KEY,
  type BootstrapPayload,
  type DisplayRenderPayload,
  type Duty,
  type PortableTemplateFile,
  type SymbolItem,
  type SymbolLibrary,
  type SymbolUsageHistoryEntry,
  type SymbolUsageStat,
  type Template,
  type TemplateView,
} from '@plan-e/shared';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { BUILTIN_SYMBOLS } from './assets/builtinSymbols.js';
import {
  DEFAULT_CLIENT_DISPLAY_ID,
  DEFAULT_DISPLAY_ID,
  DEFAULT_TEMPLATE_ID,
  ensureBootstrapData,
  WEEKEND_TEMPLATE_ID,
} from './db/bootstrap.js';
import { createDatabase } from './db/index.js';
import {
  seedRandomPeople,
  seedSymbolUsageFrequencies,
} from './scripts/seedPeople.js';
import { TemplateFileStore } from './services/templateFileStore.js';

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8m0AAAAASUVORK5CYII=',
  'base64'
);

function buildMultipart(
  fields: Record<string, string>,
  file?: { fieldName: string; filename: string; contentType: string; data: Buffer }
): { body: Buffer; contentType: string } {
  const boundary = `----PlanEPhase45Boundary${Math.random().toString(16).slice(2)}`;
  const chunks: Buffer[] = [];
  for (const [key, value] of Object.entries(fields)) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`
      )
    );
  }
  if (file) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${file.fieldName}"; filename="${file.filename}"\r\nContent-Type: ${file.contentType}\r\n\r\n`
      )
    );
    chunks.push(file.data);
    chunks.push(Buffer.from('\r\n'));
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return {
    body: Buffer.concat(chunks),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

describe('Phase 4.5 Symbol Picker Overhaul, Usage History & Picker Categories', () => {
  const cleanups: Array<() => Promise<void> | void> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) await fn();
    }
  });

  async function createTestApp() {
    const uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'plan-e-p45-up-'));
    const templatesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'plan-e-p45-tpl-'));
    cleanups.push(() => fs.rmSync(uploadsDir, { recursive: true, force: true }));
    cleanups.push(() => fs.rmSync(templatesDir, { recursive: true, force: true }));

    const res = await buildApp({
      dbPath: ':memory:',
      uploadsDir,
      templatesDir,
      watchTemplates: false,
      logger: false,
    });
    cleanups.push(() => res.app.close());
    return { ...res, uploadsDir, templatesDir };
  }

  it('bootstraps 137 symbols with subcategories and default slot/duty picker categories', async () => {
    const { app } = await createTestApp();
    const boot = (
      await app.inject({ method: 'GET', url: '/api/bootstrap' })
    ).json() as BootstrapPayload;

    expect(BUILTIN_SYMBOLS).toHaveLength(137);
    expect(boot.symbols).toHaveLength(137);

    const walk = boot.symbols.find((s) => s.id === 'sym-walk')!;
    expect(walk.subcategory).toBe('Draußen & Bewegung');

    const intimacySpecs = [
      { id: 'sym-sex', conceptKey: 'activity:sex', slug: 'sex' },
      { id: 'sym-cuddling', conceptKey: 'activity:cuddling', slug: 'cuddling' },
      { id: 'sym-kissing', conceptKey: 'activity:kissing', slug: 'kissing' },
      { id: 'sym-masturbation', conceptKey: 'activity:masturbation', slug: 'masturbation' },
      { id: 'sym-private-time', conceptKey: 'activity:private-time', slug: 'private-time' },
    ];
    for (const spec of intimacySpecs) {
      const sym = boot.symbols.find((s) => s.id === spec.id)!;
      expect(sym).toBeDefined();
      expect(sym.category).toBe('activities');
      expect(sym.subcategory).toBe('Nähe & Sexualität');
      expect(sym.conceptKey).toBe(spec.conceptKey);
    }

    const sexSvgRes = await app.inject({ method: 'GET', url: '/media/builtin/sex.svg' });
    expect(sexSvgRes.statusCode).toBe(200);
    expect(sexSvgRes.headers['content-type']).toContain('image/svg+xml');
    expect(sexSvgRes.body).toContain('<svg');

    const water = boot.symbols.find((s) => s.id === 'sym-water')!;
    expect(water.category).toBe('food');
    expect(water.subcategory).toBe('Getränke');

    const kitchenDuty = boot.duties.find((d) => d.id === 'duty-kitchen')!;
    expect(kitchenDuty.pickerCategory).toBe('duties');

    const basic = boot.templates.find((t) => t.id === DEFAULT_TEMPLATE_ID)!;
    expect(basic.specialAppointmentsPickerCategory).toBeNull();
    const lunchSlot = basic.slots.find((s) => s.id === 'slot-lunch')!;
    const forenoonSlot = basic.slots.find((s) => s.id === 'slot-forenoon')!;
    const dutySlot = basic.slots.find((s) => s.id === 'slot-duty-kitchen')!;
    const infoSlot = basic.slots.find((s) => s.id === 'slot-day-info')!;
    expect(lunchSlot.pickerCategory).toBe('food');
    expect(forenoonSlot.pickerCategory).toBeNull();
    expect(forenoonSlot.alternativePickerCategory).toBeNull();
    expect(dutySlot.pickerCategory).toBe('duties');
    expect(infoSlot.pickerCategory).toBeNull();

    const weekend = boot.templates.find((t) => t.id === WEEKEND_TEMPLATE_ID)!;
    const wkLunch = weekend.slots.find((s) => s.id === 'slot-wk-lunch')!;
    expect(wkLunch.pickerCategory).toBe('food');
  });

  it('runs idempotent column migrations, one-time subcategory backfill, and daily_plans usage backfill', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'plan-e-p45-mig-'));
    cleanups.push(() => fs.rmSync(tempDir, { recursive: true, force: true }));
    const dbPath = path.join(tempDir, 'legacy.db');
    const templatesDir = path.join(tempDir, 'templates');

    // Create a pre-Phase 4.5 SQLite database missing new columns & symbol_usage_history
    const legacySql = new Database(dbPath);
    legacySql.exec(`
      CREATE TABLE symbol_libraries (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, is_builtin INTEGER NOT NULL DEFAULT 0, priority INTEGER NOT NULL DEFAULT 100);
      CREATE TABLE symbols (id TEXT PRIMARY KEY, library_id TEXT NOT NULL, label TEXT NOT NULL, image_url TEXT NOT NULL, category TEXT NOT NULL, concept_key TEXT, valid_for_date TEXT, tags_json TEXT NOT NULL DEFAULT '[]', synonyms_json TEXT NOT NULL DEFAULT '[]', translations_json TEXT NOT NULL DEFAULT '{}', custom_props_json TEXT NOT NULL DEFAULT '{}');
      CREATE TABLE symbol_usage_stats (id TEXT PRIMARY KEY, symbol_id TEXT NOT NULL, context_key TEXT NOT NULL, use_count INTEGER NOT NULL DEFAULT 0, last_used_at TEXT NOT NULL);
      CREATE UNIQUE INDEX idx_symbol_usage_ctx ON symbol_usage_stats(symbol_id, context_key);
      CREATE TABLE app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE duties (id TEXT PRIMARY KEY, name TEXT NOT NULL, name_translations_json TEXT NOT NULL DEFAULT '{}', description TEXT, symbol_id TEXT, assignee_count INTEGER NOT NULL DEFAULT 1, excluded_client_ids_json TEXT NOT NULL DEFAULT '[]');
      CREATE TABLE templates (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', enable_special_appointments INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE template_slots (id TEXT PRIMARY KEY, template_id TEXT NOT NULL, section TEXT NOT NULL, sort_order INTEGER NOT NULL, start_time TEXT, end_time TEXT, time_label TEXT, title TEXT NOT NULL, title_translations_json TEXT NOT NULL DEFAULT '{}', slot_type TEXT NOT NULL, fill_mode TEXT NOT NULL DEFAULT 'prompt_daily', fixed_symbol_id TEXT, duty_id TEXT, target_client_ids_json TEXT NOT NULL DEFAULT '[]', sub_steps_json TEXT NOT NULL DEFAULT '[]', wizard_hint TEXT);
      CREATE TABLE daily_plans (date TEXT PRIMARY KEY, status TEXT NOT NULL DEFAULT 'published', template_id TEXT NOT NULL, present_client_ids_json TEXT NOT NULL DEFAULT '[]', present_staff_ids_json TEXT NOT NULL DEFAULT '[]', slot_entries_json TEXT NOT NULL DEFAULT '{}', special_appointments_json TEXT NOT NULL DEFAULT '[]', updated_at TEXT NOT NULL);

      INSERT INTO symbol_libraries VALUES ('lib-builtin', 'Plan E Basis-Piktogramme', 'Starter', 1, 1, 10);
      INSERT INTO symbols VALUES ('sym-walk', 'lib-builtin', 'Spaziergang', '/media/builtin/walk.svg', 'activities', 'activity:walk', NULL, '[]', '[]', '{}', '{}');
      INSERT INTO symbols VALUES ('sym-crafts', 'lib-builtin', 'Basteln & Malen', '/media/builtin/crafts.svg', 'school', 'activity:crafts', NULL, '[]', '[]', '{}', '{}');
      INSERT INTO symbol_usage_stats VALUES ('u-1', 'sym-walk', 'global', 1, '2026-12-01T10:00:00.000Z');
      INSERT INTO symbol_usage_stats VALUES ('u-2', 'sym-walk', 'slot:slot-forenoon', 1, '2026-12-01T10:00:00.000Z');
      INSERT INTO daily_plans VALUES (
        '2026-12-01',
        'published',
        'basis-tagesplan',
        '[]',
        '[]',
        '{"slot-forenoon":[{"id":"c1","symbols":[{"symbolId":"sym-walk","role":"primary"}],"staffIds":[],"clientIds":[]}]}',
        '[{"id":"a1","symbols":[{"symbolId":"sym-doctor","role":"primary"}],"staffIds":[],"clientIds":[],"startTime":"14:00"}]',
        '2026-12-01T10:00:00.000Z'
      );
    `);
    legacySql.close();

    const dbCtx = createDatabase(dbPath);
    cleanups.push(() => {
      dbCtx.sqlite.close();
    });
    const store = new TemplateFileStore({ templatesDir, db: dbCtx.db });
    cleanups.push(() => store.close());

    ensureBootstrapData(dbCtx.db, store);

    // 1. Subcategory backfill: unmodified sym-walk got 'Draußen & Bewegung'; admin-recategorized sym-crafts stayed null
    const walkRow = dbCtx.sqlite
      .prepare('SELECT subcategory FROM symbols WHERE id = ?')
      .get('sym-walk') as { subcategory: string | null };
    const craftsRow = dbCtx.sqlite
      .prepare('SELECT subcategory FROM symbols WHERE id = ?')
      .get('sym-crafts') as { subcategory: string | null };
    expect(walkRow.subcategory).toBe('Draußen & Bewegung');
    expect(craftsRow.subcategory).toBeNull();

    // Clearing sym-walk subcategory stays cleared on subsequent ensureBootstrapData runs (app_meta guard)
    dbCtx.sqlite.prepare('UPDATE symbols SET subcategory = NULL WHERE id = ?').run('sym-walk');
    ensureBootstrapData(dbCtx.db, store);
    const walkAfterClear = dbCtx.sqlite
      .prepare('SELECT subcategory FROM symbols WHERE id = ?')
      .get('sym-walk') as { subcategory: string | null };
    expect(walkAfterClear.subcategory).toBeNull();

    // 2. Backfill from daily_plans: symbol_usage_history & tpl:basis-tagesplan:slot:slot-forenoon populated without double-counting global
    const histRows = dbCtx.sqlite
      .prepare('SELECT symbol_id, template_id, slot_id, plan_date FROM symbol_usage_history ORDER BY slot_id')
      .all() as Array<{
      symbol_id: string;
      template_id: string;
      slot_id: string;
      plan_date: string;
    }>;
    expect(histRows).toEqual([
      {
        symbol_id: 'sym-doctor',
        template_id: 'basis-tagesplan',
        slot_id: SPECIAL_APPOINTMENTS_SLOT_KEY,
        plan_date: '2026-12-01',
      },
      {
        symbol_id: 'sym-walk',
        template_id: 'basis-tagesplan',
        slot_id: 'slot-forenoon',
        plan_date: '2026-12-01',
      },
    ]);

    const walkGlobal = dbCtx.sqlite
      .prepare('SELECT use_count FROM symbol_usage_stats WHERE symbol_id = ? AND context_key = ?')
      .get('sym-walk', 'global') as { use_count: number };
    const walkTplSlot = dbCtx.sqlite
      .prepare('SELECT use_count FROM symbol_usage_stats WHERE symbol_id = ? AND context_key = ?')
      .get('sym-walk', 'tpl:basis-tagesplan:slot:slot-forenoon') as { use_count: number };
    expect(walkGlobal.use_count).toBe(1); // Not double-counted to 2!
    expect(walkTplSlot.use_count).toBe(1);

    const doctorGlobal = dbCtx.sqlite
      .prepare('SELECT use_count FROM symbol_usage_stats WHERE symbol_id = ? AND context_key = ?')
      .get('sym-doctor', 'global') as { use_count: number };
    const doctorTplSlot = dbCtx.sqlite
      .prepare('SELECT use_count FROM symbol_usage_stats WHERE symbol_id = ? AND context_key = ?')
      .get('sym-doctor', `tpl:basis-tagesplan:slot:${SPECIAL_APPOINTMENTS_SLOT_KEY}`) as {
      use_count: number;
    };
    expect(doctorGlobal.use_count).toBe(1);
    expect(doctorTplSlot.use_count).toBe(1);
  });

  it('persists, updates, exports, and imports symbol subcategories across API and .zip archives', async () => {
    const { app } = await createTestApp();

    const mp = buildMultipart(
      {
        label: 'Kletterhalle',
        category: 'activities',
        subcategory: 'Draußen & Bewegung',
      },
      { fieldName: 'file', filename: 'climb.png', contentType: 'image/png', data: TINY_PNG }
    );
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/symbols',
      headers: { 'content-type': mp.contentType },
      payload: mp.body,
    });
    expect(createRes.statusCode).toBe(201);
    const created = createRes.json() as SymbolItem;
    expect(created.subcategory).toBe('Draußen & Bewegung');

    // Export custom library as .zip and re-import into a fresh library
    const exportRes = await app.inject({
      method: 'GET',
      url: `/api/libraries/${created.libraryId}/export`,
    });
    expect(exportRes.statusCode).toBe(200);

    const importMp = buildMultipart(
      {},
      {
        fieldName: 'file',
        filename: 'custom.plan-e-lib.zip',
        contentType: 'application/zip',
        data: exportRes.rawPayload,
      }
    );
    const importRes = await app.inject({
      method: 'POST',
      url: '/api/libraries/import',
      headers: { 'content-type': importMp.contentType },
      payload: importMp.body,
    });
    expect(importRes.statusCode).toBe(201);
    const importedLibId = (importRes.json() as { library: { id: string } }).library.id;

    const importedSymbols = (
      await app.inject({ method: 'GET', url: `/api/symbols?libraryId=${importedLibId}` })
    ).json() as SymbolItem[];
    expect(importedSymbols).toHaveLength(1);
    expect(importedSymbols[0].subcategory).toBe('Draußen & Bewegung');

    // Update and clear subcategory via PUT /api/symbols/:id
    const upd1 = await app.inject({
      method: 'PUT',
      url: `/api/symbols/${created.id}`,
      payload: { subcategory: 'Ausflüge' },
    });
    expect(upd1.statusCode).toBe(200);
    expect((upd1.json() as SymbolItem).subcategory).toBe('Ausflüge');

    const upd2 = await app.inject({
      method: 'PUT',
      url: `/api/symbols/${created.id}`,
      payload: { subcategory: null },
    });
    expect(upd2.statusCode).toBe(200);
    expect((upd2.json() as SymbolItem).subcategory).toBeNull();
  });

  it('round-trips pickerCategory, alternativePickerCategory, specialAppointmentsPickerCategory, and duty.pickerCategory', async () => {
    const { app, templateFileStore } = await createTestApp();

    // 1. Duties: omitted -> 'duties', explicit null -> null, explicit custom -> 'hygiene'
    const dDefault = (
      await app.inject({
        method: 'POST',
        url: '/api/duties',
        payload: { name: 'Standarddienst', symbolId: 'sym-kitchen-duty' },
      })
    ).json() as Duty;
    expect(dDefault.pickerCategory).toBe('duties');

    const dNull = (
      await app.inject({
        method: 'POST',
        url: '/api/duties',
        payload: { name: 'Freier Dienst', symbolId: null, pickerCategory: null },
      })
    ).json() as Duty;
    expect(dNull.pickerCategory).toBeNull();

    const dHygiene = (
      await app.inject({
        method: 'POST',
        url: '/api/duties',
        payload: { name: 'Baddienst', symbolId: 'sym-shower', pickerCategory: 'hygiene' },
      })
    ).json() as Duty;
    expect(dHygiene.pickerCategory).toBe('hygiene');

    const dHygieneUpdated = (
      await app.inject({
        method: 'PUT',
        url: `/api/duties/${dHygiene.id}`,
        payload: { pickerCategory: null },
      })
    ).json() as Duty;
    expect(dHygieneUpdated.pickerCategory).toBeNull();

    // 2. Templates: explicit null on meal slot overrides default 'food' and survives JSON export/import
    const createTplRes = await app.inject({
      method: 'POST',
      url: '/api/templates',
      payload: {
        name: 'Picker-Kategorien',
        enableSpecialAppointments: true,
        specialAppointmentsPickerCategory: 'appointments',
        slots: [
          {
            id: 'slot-meal-default',
            section: 'chronology',
            sortOrder: 0,
            startTime: '12:00',
            endTime: '13:00',
            title: 'Standard-Mahlzeit',
            slotType: 'meal',
            fillMode: 'prompt_daily',
            fixedSymbolId: 'sym-lunch',
            // pickerCategory omitted -> resolves to 'food'
          },
          {
            id: 'slot-meal-all',
            section: 'chronology',
            sortOrder: 10,
            startTime: '16:00',
            endTime: '16:30',
            title: 'Offene Mahlzeit',
            slotType: 'meal',
            fillMode: 'prompt_daily',
            fixedSymbolId: 'sym-coffee-break',
            pickerCategory: null, // explicitly switched back to "Alle Kategorien"
          },
          {
            id: 'slot-act-custom',
            section: 'chronology',
            sortOrder: 20,
            startTime: '14:00',
            endTime: '15:30',
            title: 'Ausflug',
            slotType: 'activity',
            fillMode: 'prompt_daily',
            allowAlternative: true,
            pickerCategory: 'places',
            alternativePickerCategory: 'activities',
          },
          {
            id: 'slot-duty-free',
            section: 'plan_info',
            sortOrder: 30,
            title: 'Freier Dienst',
            slotType: 'duty',
            fillMode: 'prompt_daily',
            dutyId: dNull.id,
            pickerCategory: null,
          },
        ],
      },
    });
    expect(createTplRes.statusCode).toBe(201);
    const created = createTplRes.json() as { template: Template; views: TemplateView[] };
    expect(created.template.specialAppointmentsPickerCategory).toBe('appointments');
    expect(created.template.slots.find((s) => s.id === 'slot-meal-default')?.pickerCategory).toBe(
      'food'
    );
    expect(created.template.slots.find((s) => s.id === 'slot-meal-all')?.pickerCategory).toBeNull();
    const actSlot = created.template.slots.find((s) => s.id === 'slot-act-custom')!;
    expect(actSlot.pickerCategory).toBe('places');
    expect(actSlot.alternativePickerCategory).toBe('activities');

    // Inspect exported portable JSON file rules
    const exportRes = await app.inject({
      method: 'GET',
      url: `/api/templates/${created.template.id}/export`,
    });
    expect(exportRes.statusCode).toBe(200);
    const exported = JSON.parse(exportRes.body) as PortableTemplateFile;
    expect(exported.specialAppointmentsPickerCategory).toBe('appointments');

    const pMealDefault = exported.chronology.find((s) => s.id === 'slot-meal-default')!;
    const pMealAll = exported.chronology.find((s) => s.id === 'slot-meal-all')!;
    const pActCustom = exported.chronology.find((s) => s.id === 'slot-act-custom')!;
    const pDutyFree = exported.planInfo.find((s) => s.id === 'slot-duty-free')!;

    expect('pickerCategory' in pMealDefault).toBe(false); // omitted when matching default 'food'
    expect('pickerCategory' in pMealAll).toBe(true);
    expect(pMealAll.pickerCategory).toBeNull(); // explicit null emitted to override 'meal' -> 'food'
    expect(pActCustom.pickerCategory).toBe('places');
    expect(pActCustom.alternativePickerCategory).toBe('activities');
    expect(pDutyFree.pickerCategory).toBeNull();
    expect(pDutyFree.duty?.pickerCategory).toBeNull();

    // Force disk cache reload and verify values survive cleanly
    templateFileStore.invalidateCache();
    const reloaded = templateFileStore.getTemplate(created.template.id)!;
    expect(reloaded.specialAppointmentsPickerCategory).toBe('appointments');
    expect(reloaded.slots.find((s) => s.id === 'slot-meal-default')?.pickerCategory).toBe('food');
    expect(reloaded.slots.find((s) => s.id === 'slot-meal-all')?.pickerCategory).toBeNull();
    expect(reloaded.slots.find((s) => s.id === 'slot-act-custom')?.alternativePickerCategory).toBe(
      'activities'
    );

    // Duplicate preserves all pickerCategory fields
    const dupRes = await app.inject({
      method: 'POST',
      url: `/api/templates/${created.template.id}/duplicate`,
      payload: { name: 'Picker-Kopie' },
    });
    expect(dupRes.statusCode).toBe(201);
    const duplicated = (dupRes.json() as { template: Template }).template;
    expect(duplicated.specialAppointmentsPickerCategory).toBe('appointments');
    expect(duplicated.slots.find((s) => s.title === 'Offene Mahlzeit')?.pickerCategory).toBeNull();
    expect(duplicated.slots.find((s) => s.title === 'Ausflug')?.alternativePickerCategory).toBe(
      'activities'
    );
  });

  it('records template->slot usage stats & history and syncs published plans without double-counting', async () => {
    const { app } = await createTestApp();
    const planDate = '2026-12-12';

    // 1. Direct picker pick via POST /api/symbols/usage returns updated SymbolUsageStat[]
    const usageRes = await app.inject({
      method: 'POST',
      url: '/api/symbols/usage',
      payload: {
        symbolId: 'sym-walk',
        templateId: DEFAULT_TEMPLATE_ID,
        slotId: 'slot-forenoon',
        planDate,
      },
    });
    expect(usageRes.statusCode).toBe(200);
    const returnedStats = usageRes.json() as SymbolUsageStat[];
    expect(returnedStats).toHaveLength(3);
    expect(returnedStats).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ symbolId: 'sym-walk', contextKey: 'global', useCount: 1 }),
        expect.objectContaining({
          symbolId: 'sym-walk',
          contextKey: buildTemplateSlotContextKey(DEFAULT_TEMPLATE_ID, 'slot-forenoon'),
          useCount: 1,
        }),
        expect.objectContaining({
          symbolId: 'sym-walk',
          contextKey: 'slot:slot-forenoon',
          useCount: 1,
        }),
      ])
    );

    // 2. Saving a draft ('preplanned') does NOT record usage history
    const draftRes = await app.inject({
      method: 'PUT',
      url: `/api/plans/${planDate}`,
      payload: {
        status: 'preplanned',
        templateId: DEFAULT_TEMPLATE_ID,
        presentClientIds: [],
        presentStaffIds: [],
        slotEntries: {
          'slot-forenoon': [
            {
              id: 'card-1',
              symbols: [{ symbolId: 'sym-games', role: 'primary' }],
              staffIds: [],
              clientIds: [],
            },
          ],
        },
        specialAppointments: [],
      },
    });
    expect(draftRes.statusCode).toBe(200);

    const histAfterDraft = (
      await app.inject({ method: 'GET', url: '/api/symbols/usage/history' })
    ).json() as SymbolUsageHistoryEntry[];
    expect(histAfterDraft).toHaveLength(1);
    expect(histAfterDraft[0].symbolId).toBe('sym-walk');

    // 3. Publishing the plan logs sym-games (slot-forenoon) and sym-doctor (__special_appointments__)
    //    WITHOUT double-counting sym-walk (already logged via picker on the same day/template/slot)
    const publishPayload = {
      status: 'published',
      templateId: DEFAULT_TEMPLATE_ID,
      presentClientIds: [],
      presentStaffIds: [],
      slotEntries: {
        'slot-forenoon': [
          {
            id: 'card-1',
            symbols: [{ symbolId: 'sym-walk', role: 'primary' }],
            staffIds: [],
            clientIds: [],
          },
          {
            id: 'card-2',
            symbols: [{ symbolId: 'sym-games', role: 'primary' }],
            staffIds: [],
            clientIds: [],
          },
        ],
      },
      specialAppointments: [
        {
          id: 'appt-1',
          symbols: [{ symbolId: 'sym-doctor', role: 'primary' }],
          staffIds: [],
          clientIds: [],
          startTime: '14:30',
        },
      ],
    };

    const pub1 = await app.inject({
      method: 'PUT',
      url: `/api/plans/${planDate}`,
      payload: publishPayload,
    });
    expect(pub1.statusCode).toBe(200);

    // Re-publishing the same day also must not double-count
    const pub2 = await app.inject({
      method: 'PUT',
      url: `/api/plans/${planDate}`,
      payload: publishPayload,
    });
    expect(pub2.statusCode).toBe(200);

    const boot = (
      await app.inject({ method: 'GET', url: '/api/bootstrap' })
    ).json() as BootstrapPayload;

    const findStat = (symbolId: string, contextKey: string) =>
      boot.symbolUsage.find((u) => u.symbolId === symbolId && u.contextKey === contextKey);

    expect(findStat('sym-walk', 'global')?.useCount).toBe(1);
    expect(
      findStat('sym-walk', buildTemplateSlotContextKey(DEFAULT_TEMPLATE_ID, 'slot-forenoon'))
        ?.useCount
    ).toBe(1);
    expect(findStat('sym-games', 'global')?.useCount).toBe(1);
    expect(
      findStat('sym-games', buildTemplateSlotContextKey(DEFAULT_TEMPLATE_ID, 'slot-forenoon'))
        ?.useCount
    ).toBe(1);
    expect(findStat('sym-doctor', 'global')?.useCount).toBe(1);
    expect(
      findStat(
        'sym-doctor',
        buildTemplateSlotContextKey(DEFAULT_TEMPLATE_ID, SPECIAL_APPOINTMENTS_SLOT_KEY)
      )?.useCount
    ).toBe(1);

    // 4. GET /api/symbols/usage/history query filters
    const filteredSlot = (
      await app.inject({
        method: 'GET',
        url: `/api/symbols/usage/history?templateId=${DEFAULT_TEMPLATE_ID}&slotId=slot-forenoon`,
      })
    ).json() as SymbolUsageHistoryEntry[];
    expect(filteredSlot).toHaveLength(2);
    expect(filteredSlot.map((e) => e.symbolId).sort()).toEqual(['sym-games', 'sym-walk']);

    const limited = (
      await app.inject({ method: 'GET', url: '/api/symbols/usage/history?limit=1' })
    ).json() as SymbolUsageHistoryEntry[];
    expect(limited).toHaveLength(1);

    const invalidLimit = await app.inject({
      method: 'GET',
      url: '/api/symbols/usage/history?limit=0',
    });
    expect(invalidLimit.statusCode).toBe(400);
  });

  it('seeds content-weighted symbol frequencies and template->slot histories with distinct morning/afternoon & weekday/weekend top cards', async () => {
    const { app, dbCtx } = await createTestApp();

    const seeded = await seedRandomPeople(dbCtx, {
      reset: true,
      referenceDate: '2026-12-12',
    });
    expect(seeded.symbolUsage.seededStatsCount).toBeGreaterThan(100);
    expect(seeded.symbolUsage.seededHistoryCount).toBeGreaterThan(100);

    const boot = (
      await app.inject({ method: 'GET', url: '/api/bootstrap' })
    ).json() as BootstrapPayload;

    const statCount = (symbolId: string, contextKey = 'global') =>
      boot.symbolUsage.find((u) => u.symbolId === symbolId && u.contextKey === contextKey)
        ?.useCount ?? 0;

    // Content-weighted global popularity: everyday staples >> niche/seasonal
    expect(statCount('sym-walk')).toBeGreaterThan(25);
    expect(statCount('sym-water')).toBeGreaterThan(25);
    expect(statCount('sym-kitchen-duty')).toBeGreaterThan(20);
    expect(statCount('sym-doctor')).toBeGreaterThan(15);
    expect(statCount('sym-therapy-light')).toBe(0);
    expect(statCount('sym-vehicle-ferry')).toBe(0);

    // Morning vs Afternoon (basis-tagesplan) and Weekday vs Weekend surface different top cards
    const weekdayForenoon = buildExpandedCategoryModel({
      symbols: boot.symbols,
      category: 'activities',
      usageStats: boot.symbolUsage,
      templateId: DEFAULT_TEMPLATE_ID,
      slotId: 'slot-forenoon',
    });
    const weekdayAfternoon = buildExpandedCategoryModel({
      symbols: boot.symbols,
      category: 'activities',
      usageStats: boot.symbolUsage,
      templateId: DEFAULT_TEMPLATE_ID,
      slotId: 'slot-afternoon',
    });
    const weekendForenoon = buildExpandedCategoryModel({
      symbols: boot.symbols,
      category: 'activities',
      usageStats: boot.symbolUsage,
      templateId: WEEKEND_TEMPLATE_ID,
      slotId: 'slot-wk-forenoon',
    });
    const weekendAfternoon = buildPickerNeighborhoodModel({
      symbols: boot.symbols,
      usageStats: boot.symbolUsage,
      templateId: WEEKEND_TEMPLATE_ID,
      slotId: 'slot-wk-afternoon',
    });

    expect(weekdayForenoon.allCards[0].id).toBe('sym-crafts'); // 28 + 6*3 = 46
    expect(weekdayAfternoon.allCards[0].id).toBe('sym-walk'); // 38 + 8*3 = 62
    expect(weekendForenoon.allCards[0].id).not.toBe(weekdayForenoon.allCards[0].id);

    const placesZone = weekendAfternoon.zones.find((z) => z.category === 'places')!;
    expect(placesZone.coreCards[0].id).toBe('sym-place-park'); // weekend outing top place (18 + 6*3 = 36)

    // Verify opt-out (`seedSymbolUsage: false`) leaves existing symbol usage untouched
    const optOut = await seedRandomPeople(dbCtx, {
      reset: true,
      seedSymbolUsage: false,
      referenceDate: '2026-12-12',
    });
    expect(optOut.symbolUsage.seededStatsCount).toBe(0);
    expect(optOut.symbolUsage.seededHistoryCount).toBe(0);

    const afterOptOut = (
      await app.inject({ method: 'GET', url: '/api/bootstrap' })
    ).json() as BootstrapPayload;
    expect(afterOptOut.symbolUsage).toHaveLength(225);

    // Calling standalone seedSymbolUsageFrequencies with reset: true wipes and re-seeds cleanly
    const standalone = seedSymbolUsageFrequencies(dbCtx, {
      reset: true,
      referenceDate: '2026-12-12',
    });
    expect(standalone.seededStatsCount).toBeGreaterThan(100);
    expect(standalone.seededHistoryCount).toBeGreaterThan(100);

    const afterReset = (
      await app.inject({ method: 'GET', url: '/api/bootstrap' })
    ).json() as BootstrapPayload;
    expect(afterReset.symbolUsage).toHaveLength(225);
    expect(
      afterReset.symbolUsage.find(
        (u) => u.symbolId === 'sym-walk' && u.contextKey === 'global'
      )?.useCount
    ).toBe(38);
  });

  it('persists library categoryMeta color & image and round-trips them across .zip export/import', async () => {
    const { app } = await createTestApp();

    // 1. Create a custom library
    const createLibRes = await app.inject({
      method: 'POST',
      url: '/api/libraries',
      payload: { name: 'Kategorie-Test', description: 'Color & Image test' },
    });
    expect(createLibRes.statusCode).toBe(201);
    const createdLib = createLibRes.json() as SymbolLibrary;
    expect(createdLib.categoryMeta).toEqual({});

    // 2. Add a symbol so export has a symbol too
    const symMp = buildMultipart(
      { libraryId: createdLib.id, label: 'Test-Objekt', category: 'activities' },
      { fieldName: 'file', filename: 'obj.png', contentType: 'image/png', data: TINY_PNG }
    );
    const createSymRes = await app.inject({
      method: 'POST',
      url: '/api/symbols',
      headers: { 'content-type': symMp.contentType },
      payload: symMp.body,
    });
    expect(createSymRes.statusCode).toBe(201);

    // 3. Set category color via PUT /api/libraries/:id
    const colorRes = await app.inject({
      method: 'PUT',
      url: `/api/libraries/${createdLib.id}`,
      payload: {
        categoryMeta: {
          activities: { colorHex: '#ec4899' },
        },
      },
    });
    expect(colorRes.statusCode).toBe(200);
    const afterColor = colorRes.json() as SymbolLibrary;
    expect(afterColor.categoryMeta.activities?.colorHex).toBe('#ec4899');

    // 4. Upload category image via POST /api/libraries/:id/categories/:category/image
    const catImgMp = buildMultipart(
      {},
      { fieldName: 'file', filename: 'cat-act.png', contentType: 'image/png', data: TINY_PNG }
    );
    const uploadImgRes = await app.inject({
      method: 'POST',
      url: `/api/libraries/${createdLib.id}/categories/activities/image`,
      headers: { 'content-type': catImgMp.contentType },
      payload: catImgMp.body,
    });
    expect(uploadImgRes.statusCode).toBe(200);
    const afterImg = uploadImgRes.json() as SymbolLibrary;
    expect(afterImg.categoryMeta.activities?.colorHex).toBe('#ec4899');
    expect(afterImg.categoryMeta.activities?.imageUrl).toMatch(
      new RegExp(`^/media/uploads/libraries/${createdLib.id}/cat-activities-`)
    );

    // 5. Export as .zip and re-import as a new library
    const exportRes = await app.inject({
      method: 'GET',
      url: `/api/libraries/${createdLib.id}/export`,
    });
    expect(exportRes.statusCode).toBe(200);

    const importMp = buildMultipart(
      {},
      {
        fieldName: 'file',
        filename: 'kategorie-test.plan-e-lib.zip',
        contentType: 'application/zip',
        data: exportRes.rawPayload,
      }
    );
    const importRes = await app.inject({
      method: 'POST',
      url: '/api/libraries/import',
      headers: { 'content-type': importMp.contentType },
      payload: importMp.body,
    });
    expect(importRes.statusCode).toBe(201);
    const imported = importRes.json() as { library: SymbolLibrary; symbolCount: number };
    expect(imported.symbolCount).toBe(1);
    expect(imported.library.categoryMeta.activities?.colorHex).toBe('#ec4899');
    expect(imported.library.categoryMeta.activities?.imageUrl).toMatch(
      new RegExp(`^/media/uploads/libraries/${imported.library.id}/cat-activities-`)
    );

    // 6. Delete category image via DELETE /api/libraries/:id/categories/:category/image
    const delImgRes = await app.inject({
      method: 'DELETE',
      url: `/api/libraries/${createdLib.id}/categories/activities/image`,
    });
    expect(delImgRes.statusCode).toBe(200);
    const afterDel = delImgRes.json() as SymbolLibrary;
    expect(afterDel.categoryMeta.activities?.colorHex).toBe('#ec4899');
    expect(afterDel.categoryMeta.activities?.imageUrl).toBeUndefined();
  });

  it('persists and projects ad-hoc text-only note cards across slots without creating symbol library entries', async () => {
    const { app } = await createTestApp();
    const planDate = '2026-12-14';

    const staff = (
      await app.inject({
        method: 'POST',
        url: '/api/people',
        payload: { name: 'Sabine', role: 'staff' },
      })
    ).json();
    const client = (
      await app.inject({
        method: 'POST',
        url: '/api/people',
        payload: { name: 'Lukas', role: 'client' },
      })
    ).json();

    const bootBefore = (await app.inject({ method: 'GET', url: '/api/bootstrap' })).json() as {
      symbols: Array<{ id: string }>;
    };
    const symbolCountBefore = bootBefore.symbols.length;

    const saveRes = await app.inject({
      method: 'PUT',
      url: `/api/plans/${planDate}`,
      payload: {
        status: 'published',
        templateId: DEFAULT_TEMPLATE_ID,
        presentClientIds: [client.id],
        presentStaffIds: [staff.id],
        specialAppointments: [
          {
            id: 'appt-note-1',
            symbols: [{ kind: 'note', noteText: 'Abholung durch Eltern', role: 'primary' }],
            staffIds: [],
            clientIds: [client.id],
            startTime: '15:15',
            endTime: '15:30',
          },
        ],
        slotEntries: {
          'slot-afternoon': [
            {
              id: 'card-act-note',
              symbols: [
                { kind: 'note', noteText: 'Hochbeet gießen', role: 'primary' },
                { kind: 'note', noteText: 'Brettspiele drinnen', role: 'alternative' },
              ],
              staffIds: [staff.id],
              clientIds: [client.id],
            },
          ],
          'slot-lunch': [
            {
              id: 'card-meal-note',
              symbols: [
                { symbolId: 'sym-lunch', role: 'primary' },
                { kind: 'note', noteText: 'Kürbissuppe mit Brötchen', role: 'food' },
              ],
              staffIds: [],
              clientIds: [],
            },
          ],
          'slot-day-info': [
            {
              id: 'card-info-note',
              symbols: [{ kind: 'note', noteText: 'Heute kommt der Gärtner', role: 'primary' }],
              staffIds: [],
              clientIds: [],
            },
          ],
        },
      },
    });
    expect(saveRes.statusCode).toBe(200);

    // No library symbols were created
    const bootAfter = (await app.inject({ method: 'GET', url: '/api/bootstrap' })).json() as {
      symbols: Array<{ id: string }>;
    };
    expect(bootAfter.symbols).toHaveLength(symbolCountBefore);

    // Group overview projection contains ad-hoc note cards
    const tvPayload = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${DEFAULT_DISPLAY_ID}/render?date=${planDate}`,
      })
    ).json() as Extract<DisplayRenderPayload, { mode: 'structured' }>;

    const afternoon = tvPayload.slots.find((s) => s.slot.id === 'slot-afternoon')!;
    expect(afternoon.cards[0].symbols).toEqual([
      { kind: 'note', role: 'primary', noteText: 'Hochbeet gießen' },
      { kind: 'note', role: 'alternative', noteText: 'Brettspiele drinnen' },
    ]);

    const lunch = tvPayload.slots.find((s) => s.slot.id === 'slot-lunch')!;
    expect(lunch.cards[0].symbols[0].symbol?.id).toBe('sym-lunch');
    expect(lunch.cards[0].symbols[1]).toEqual({
      kind: 'note',
      role: 'food',
      noteText: 'Kürbissuppe mit Brötchen',
    });

    const dayInfo = tvPayload.slots.find((s) => s.slot.id === 'slot-day-info')!;
    expect(dayInfo.cards[0].symbols).toEqual([
      { kind: 'note', role: 'primary', noteText: 'Heute kommt der Gärtner' },
    ]);

    // Single-client projection also projects ad-hoc notes (including special appointments)
    await app.inject({
      method: 'PUT',
      url: `/api/displays/${DEFAULT_CLIENT_DISPLAY_ID}`,
      payload: { targetClientId: client.id },
    });
    const clientPayload = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${DEFAULT_CLIENT_DISPLAY_ID}/render?date=${planDate}`,
      })
    ).json() as Extract<DisplayRenderPayload, { mode: 'structured' }>;

    const clientAfternoon = clientPayload.slots.find((s) => s.slot.id === 'slot-afternoon')!;
    expect(clientAfternoon.cards[0].symbols).toEqual([
      { kind: 'note', role: 'primary', noteText: 'Hochbeet gießen' },
      { kind: 'note', role: 'alternative', noteText: 'Brettspiele drinnen' },
    ]);
    expect(clientPayload.specialAppointments[0].symbols[0]).toEqual({
      kind: 'note',
      role: 'primary',
      noteText: 'Abholung durch Eltern',
    });
  });
});
