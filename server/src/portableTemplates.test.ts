import {
  PortableTemplateFileSchema,
  type BootstrapPayload,
  type DisplayRenderPayload,
  type Duty,
  type ImportTemplatePreviewResponse,
  type PortableTemplateFile,
  type Template,
  type TemplateView,
} from '@plan-e/shared';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import {
  DEFAULT_DISPLAY_ID,
  DEFAULT_DUTY_ID,
  DEFAULT_TEMPLATE_ID,
  WEEKEND_TEMPLATE_ID,
} from './db/bootstrap.js';
import {
  slugifyTemplateId,
  TEMPLATE_SCHEMA_FILENAME,
} from './services/templateFileStore.js';
import { seedTestSymbolLibrary } from './testHelpers.js';

describe('Portable File-Backed Tagesablauf v2', () => {
  const appsToClose: Array<() => Promise<void>> = [];
  const dirsToRemove: string[] = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      const fn = appsToClose.pop();
      if (fn) await fn();
    }
    while (dirsToRemove.length > 0) {
      const dir = dirsToRemove.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  function makeTempDir(prefix: string): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    dirsToRemove.push(dir);
    return dir;
  }

  it('writes schema + starter JSON files in isolated templatesDir, slugifies IDs, and reloads hand-edited JSON', async () => {
    const templatesDir = makeTempDir('plan-e-tpls-');
    const uploadsDir = makeTempDir('plan-e-upl-');

    const { app, hub } = await buildApp({
      dbPath: ':memory:',
      uploadsDir,
      templatesDir,
      logger: false,
    });
    appsToClose.push(() => app.close());

    // Schema & starter files exist on disk, zero .tmp leftovers
    const files = fs.readdirSync(templatesDir).sort();
    expect(files).toContain(TEMPLATE_SCHEMA_FILENAME);
    expect(files).toContain(`${DEFAULT_TEMPLATE_ID}.json`);
    expect(files).toContain(`${WEEKEND_TEMPLATE_ID}.json`);
    expect(files.some((f) => f.endsWith('.tmp'))).toBe(false);

    // Pure slugifyTemplateId deduplication & umlaut folding
    expect(slugifyTemplateId('Basis-Tagesplan')).toBe('basis-tagesplan');
    expect(slugifyTemplateId('Büro & Küche!', ['buero-kueche'])).toBe('buero-kueche-2');
    expect(
      slugifyTemplateId('Sommerfest', ['sommerfest', 'sommerfest-2'])
    ).toBe('sommerfest-3');

    // Hand-edit basis-tagesplan.json on disk -> immediately detected on GET /api/templates and triggers watcher broadcast
    const broadcastSpy = vi.spyOn(hub, 'broadcastAllDisplays');
    const basicPath = path.join(templatesDir, `${DEFAULT_TEMPLATE_ID}.json`);
    const raw = JSON.parse(fs.readFileSync(basicPath, 'utf8')) as PortableTemplateFile;
    raw.description = 'Hand-editiert auf Festplatte';
    raw.chronology[1].title = 'Hand-Editierter Vormittag';
    fs.writeFileSync(basicPath, JSON.stringify(raw, null, 2) + '\n', 'utf8');

    const listRes = await app.inject({ method: 'GET', url: '/api/templates' });
    expect(listRes.statusCode).toBe(200);
    const tpls = listRes.json() as Template[];
    const edited = tpls.find((t) => t.id === DEFAULT_TEMPLATE_ID)!;
    expect(edited.description).toBe('Hand-editiert auf Festplatte');
    expect(edited.filePath).toBe(basicPath);
    expect(edited.slots.find((s) => s.id === 'slot-forenoon')?.title).toBe(
      'Hand-Editierter Vormittag'
    );

    // Also verify fs.watch debounce detects subsequent external edit and calls broadcastAllDisplays
    await new Promise((resolve) => setTimeout(resolve, 120));
    broadcastSpy.mockClear();
    raw.description = 'Zweiter Hand-Edit';
    fs.writeFileSync(basicPath, JSON.stringify(raw, null, 2) + '\n', 'utf8');
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(broadcastSpy).toHaveBeenCalled();
  });

  it('migrates legacy SQLite templates, drops subSteps/sub_chronology/targetClientIds, and removes display_view_assignments FKs', async () => {
    const workDir = makeTempDir('plan-e-migrate-');
    const dbPath = path.join(workDir, 'legacy.db');
    const templatesDir = path.join(workDir, 'templates');
    const uploadsDir = path.join(workDir, 'uploads');

    // Create a legacy SQLite DB with old FK constraints and legacy slot types
    const legacySql = new Database(dbPath);
    legacySql.exec(`
      CREATE TABLE people (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, photo_url TEXT,
        color_hex TEXT NOT NULL, created_at TEXT NOT NULL
      );
      CREATE TABLE templates (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
        enable_special_appointments INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE template_slots (
        id TEXT PRIMARY KEY,
        template_id TEXT NOT NULL REFERENCES templates(id) ON DELETE CASCADE,
        section TEXT NOT NULL, sort_order INTEGER NOT NULL,
        start_time TEXT, end_time TEXT, time_label TEXT, title TEXT NOT NULL,
        slot_type TEXT NOT NULL, fill_mode TEXT NOT NULL DEFAULT 'prompt_daily',
        fixed_symbol_id TEXT, duty_id TEXT,
        target_client_ids_json TEXT NOT NULL DEFAULT '[]',
        sub_steps_json TEXT NOT NULL DEFAULT '[]'
      );
      CREATE TABLE template_views (
        id TEXT PRIMARY KEY,
        template_id TEXT NOT NULL REFERENCES templates(id) ON DELETE CASCADE,
        name TEXT NOT NULL, view_type TEXT NOT NULL, target_client_id TEXT,
        is_default INTEGER NOT NULL DEFAULT 0, config_json TEXT NOT NULL DEFAULT '{}'
      );
      CREATE TABLE displays (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, active_override_view_id TEXT
      );
      CREATE TABLE display_view_assignments (
        id TEXT PRIMARY KEY,
        display_id TEXT NOT NULL REFERENCES displays(id) ON DELETE CASCADE,
        template_id TEXT NOT NULL REFERENCES templates(id) ON DELETE CASCADE,
        view_id TEXT NOT NULL REFERENCES template_views(id) ON DELETE CASCADE,
        target_client_id TEXT,
        show_sub_steps_override INTEGER
      );
      CREATE UNIQUE INDEX idx_display_template ON display_view_assignments(display_id, template_id);
      CREATE TABLE daily_plans (
        date TEXT PRIMARY KEY, status TEXT NOT NULL DEFAULT 'published',
        template_id TEXT NOT NULL, present_client_ids_json TEXT NOT NULL DEFAULT '[]',
        present_staff_ids_json TEXT NOT NULL DEFAULT '[]',
        slot_entries_json TEXT NOT NULL DEFAULT '{}',
        special_appointments_json TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT NOT NULL
      );
    `);

    legacySql
      .prepare('INSERT INTO people (id, name, role, color_hex, created_at) VALUES (?, ?, ?, ?, ?)')
      .run('c-1', 'Anna', 'client', '#2563eb', '2026-01-01T00:00:00Z');
    legacySql
      .prepare(
        'INSERT INTO templates (id, name, description, enable_special_appointments) VALUES (?, ?, ?, ?)'
      )
      .run('tpl-basic', 'Basis-Tagesplan', 'Legacy Beschreibung', 1);
    legacySql
      .prepare(
        `INSERT INTO template_slots
          (id, template_id, section, sort_order, start_time, end_time, title, slot_type, fill_mode, fixed_symbol_id, target_client_ids_json, sub_steps_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        'slot-1',
        'tpl-basic',
        'chronology',
        1,
        '10:00',
        '11:00',
        'Morgenrunde',
        'symbol_person_assoc',
        'prompt_daily',
        null,
        '["c-1"]',
        '[{"id":"sub-1","symbolId":"sym-wash-hands","label":"Waschen","targetClientIds":["c-1"]}]'
      );
    legacySql
      .prepare(
        `INSERT INTO template_slots
          (id, template_id, section, sort_order, start_time, end_time, title, slot_type, fill_mode)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        'slot-2',
        'tpl-basic',
        'chronology',
        2,
        '14:00',
        '16:00',
        'Nachmittag',
        'activity_group_alt',
        'prompt_daily'
      );
    legacySql
      .prepare(
        `INSERT INTO template_slots
          (id, template_id, section, sort_order, start_time, end_time, title, slot_type, fill_mode)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        'slot-sub',
        'tpl-basic',
        'sub_chronology',
        3,
        '10:00',
        '11:00',
        'Sub-Chrono Dropped',
        'activity_group',
        'prompt_daily'
      );
    legacySql
      .prepare(
        `INSERT INTO template_slots
          (id, template_id, section, sort_order, title, slot_type, fill_mode, fixed_symbol_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run('slot-info', 'tpl-basic', 'plan_info', 4, 'Hinweis', 'simple_symbol', 'fixed', 'sym-walk');

    legacySql
      .prepare(
        'INSERT INTO template_views (id, template_id, name, view_type, target_client_id, is_default, config_json) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        'view-legacy-1',
        'tpl-basic',
        'Klienten-Ansicht',
        'single_client',
        'c-1',
        1,
        JSON.stringify({ includedSections: ['chronology', 'sub_chronology'], showSubSteps: true })
      );
    legacySql
      .prepare('INSERT INTO displays (id, name) VALUES (?, ?)')
      .run('disp-legacy', 'Legacy Display');
    legacySql
      .prepare(
        'INSERT INTO display_view_assignments (id, display_id, template_id, view_id, target_client_id, show_sub_steps_override) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run('assign-leg', 'disp-legacy', 'tpl-basic', 'view-legacy-1', 'c-1', 1);
    legacySql
      .prepare(
        'INSERT INTO daily_plans (date, status, template_id, updated_at) VALUES (?, ?, ?, ?)'
      )
      .run('2026-11-26', 'published', 'tpl-basic', '2026-11-26T08:00:00Z');
    legacySql.close();

    const { app, dbCtx } = await buildApp({
      dbPath,
      uploadsDir,
      templatesDir,
      logger: false,
    });
    seedTestSymbolLibrary(dbCtx.db);
    appsToClose.push(() => app.close());

    // 1. display_view_assignments no longer has FK to templates or template_views
    const fkList = dbCtx.sqlite
      .prepare('PRAGMA foreign_key_list(display_view_assignments)')
      .all() as Array<{ table: string }>;
    expect(fkList.map((f) => f.table)).toEqual(['displays']);

    // 2. Migrated JSON file exists and maps slot types cleanly
    const migratedPath = path.join(templatesDir, 'basis-tagesplan.json');
    expect(fs.existsSync(migratedPath)).toBe(true);
    const parsedFile = PortableTemplateFileSchema.parse(
      JSON.parse(fs.readFileSync(migratedPath, 'utf8'))
    );
    expect(parsedFile.chronology.map((s) => s.id)).toEqual(['slot-1', 'slot-2']);
    expect(parsedFile.chronology[0].type).toBe('activity');
    expect(parsedFile.chronology[0].allowAlternative).toBeUndefined();
    expect(parsedFile.chronology[1].type).toBe('activity');
    expect(parsedFile.chronology[1].allowAlternative).toBe(true);
    expect(parsedFile.planInfo[0].type).toBe('info');
    expect(parsedFile.planInfo[0].symbol).toBeUndefined();
    expect(parsedFile.views[0].config.includedSections).toEqual(['chronology']);

    // 3. Existing daily_plans & display_view_assignments preserved & templateId migrated to basis-tagesplan
    const planRes = await app.inject({ method: 'GET', url: '/api/plans/2026-11-26' });
    expect(planRes.statusCode).toBe(200);
    expect(planRes.json().templateId).toBe('basis-tagesplan');

    const boot = (await app.inject({ method: 'GET', url: '/api/bootstrap' })).json() as BootstrapPayload;
    const legacyAssign = boot.displayAssignments.find((a) => a.displayId === 'disp-legacy');
    expect(legacyAssign?.templateId).toBe('basis-tagesplan');
    expect(legacyAssign?.targetClientId).toBe('c-1');
  });

  it('round-trips portable JSON export/import with zero DB UUIDs and enforces 409 TEMPLATE_EXISTS', async () => {
    const templatesDir = makeTempDir('plan-e-export-');
    const uploadsDir = makeTempDir('plan-e-upl-');

    const { app, dbCtx } = await buildApp({
      dbPath: ':memory:',
      uploadsDir,
      templatesDir,
      logger: false,
    });
    seedTestSymbolLibrary(dbCtx.db);
    appsToClose.push(() => app.close());

    const exportRes = await app.inject({
      method: 'GET',
      url: `/api/templates/${DEFAULT_TEMPLATE_ID}/export`,
    });
    expect(exportRes.statusCode).toBe(200);
    expect(exportRes.headers['content-disposition']).toContain(
      `filename="${DEFAULT_TEMPLATE_ID}.json"`
    );

    const exported = JSON.parse(exportRes.body) as PortableTemplateFile;
    expect(exported.format).toBe('plan-e-template-v2');
    expect(exported.chronology[0].symbol).toBe('Frühstück');
    expect(exported.planInfo[0].duty?.name).toBe('Küchendienst');
    expect(exported.planInfo[0].duty?.symbol).toBe('Küchendienst');
    // Zero DB UUIDs / dutyId / targetClientIds anywhere in JSON
    expect(exportRes.body).not.toContain('"dutyId"');
    expect(exportRes.body).not.toContain('"sym-lunch"');
    expect(exportRes.body).not.toContain('"sym-breakfast"');
    expect(exportRes.body).not.toContain('targetClientId');
    expect(exportRes.body).not.toContain('subSteps');

    // Create a custom duty with DB UUID + template referencing it -> export omits DB dutyId UUID
    const customDuty = (
      await app.inject({
        method: 'POST',
        url: '/api/duties',
        payload: {
          name: 'Blumendienst',
          symbolId: 'sym-walk',
          assigneeCount: 2,
          excludedClientIds: [],
        },
      })
    ).json() as Duty;
    const customTplRes = await app.inject({
      method: 'POST',
      url: '/api/templates',
      payload: {
        name: 'Blumen-Test',
        slots: [
          {
            section: 'plan_info',
            sortOrder: 0,
            title: 'Blumendienst',
            slotType: 'duty',
            fillMode: 'prompt_daily',
            dutyId: customDuty.id,
          },
        ],
      },
    });
    expect(customTplRes.statusCode).toBe(201);
    const customExportRes = await app.inject({
      method: 'GET',
      url: '/api/templates/blumen-test/export',
    });
    expect(customExportRes.statusCode).toBe(200);
    expect(customExportRes.body).not.toContain(customDuty.id);
    const customExportJson = JSON.parse(customExportRes.body) as PortableTemplateFile;
    expect(customExportJson.planInfo[0].duty).toEqual({
      name: 'Blumendienst',
      symbol: 'Spaziergang',
      assigneeCount: 2,
    });

    // Preview detects zero issues on local instance
    const previewRes = await app.inject({
      method: 'POST',
      url: '/api/templates/import/preview',
      payload: { fileContent: exported },
    });
    expect(previewRes.statusCode).toBe(200);
    const preview = previewRes.json() as ImportTemplatePreviewResponse;
    expect(preview.valid).toBe(true);
    expect(preview.suggestedId).toBe('basis-tagesplan-2');
    expect(preview.missingDuties).toEqual([]);
    expect(preview.missingSymbols).toEqual([]);

    // Explicit existing ID without overwrite -> 409 TEMPLATE_EXISTS
    const conflictRes = await app.inject({
      method: 'POST',
      url: '/api/templates/import',
      payload: {
        fileContent: exported,
        id: DEFAULT_TEMPLATE_ID,
        overwrite: false,
      },
    });
    expect(conflictRes.statusCode).toBe(409);
    expect(conflictRes.json().code).toBe('TEMPLATE_EXISTS');

    // Auto-allocated import succeeds with 201
    const importRes = await app.inject({
      method: 'POST',
      url: '/api/templates/import',
      payload: { fileContent: exported },
    });
    expect(importRes.statusCode).toBe(201);
    const imported = importRes.json() as { template: Template; views: TemplateView[] };
    expect(imported.template.id).toBe('basis-tagesplan-2');
    expect(imported.template.unresolvedIssues).toEqual({
      missingDuties: [],
      missingSymbols: [],
    });

    // Overwrite existing ID with overwrite: true succeeds
    const modifiedExport: PortableTemplateFile = {
      ...exported,
      description: 'Überschrieben per Import',
    };
    const overwriteRes = await app.inject({
      method: 'POST',
      url: '/api/templates/import',
      payload: {
        fileContent: modifiedExport,
        id: imported.template.id,
        overwrite: true,
      },
    });
    expect(overwriteRes.statusCode).toBe(201);
    expect(overwriteRes.json().template.description).toBe('Überschrieben per Import');
  });

  it('supports transparent missing-duty (create, map, remove) and missing-symbol resolution', async () => {
    const templatesDir = makeTempDir('plan-e-resolve-');
    const uploadsDir = makeTempDir('plan-e-upl-');

    const { app, dbCtx } = await buildApp({
      dbPath: ':memory:',
      uploadsDir,
      templatesDir,
      logger: false,
    });
    seedTestSymbolLibrary(dbCtx.db);
    appsToClose.push(() => app.close());

    const foreignPortableFile: PortableTemplateFile = {
      format: 'plan-e-template-v2',
      name: 'Fremder Plan',
      description: 'Export aus anderer Einrichtung',
      enableSpecialAppointments: true,
      chronology: [
        {
          id: 'slot-morning',
          title: 'Frühstück',
          startTime: '08:30',
          endTime: '09:30',
          type: 'meal',
          fillMode: 'fixed',
          symbol: 'Frühstück', // case-insensitive label match
          tags: [],
        },
        {
          id: 'slot-missing-sym',
          title: 'Besonderes Ritual',
          startTime: '11:00',
          endTime: '11:30',
          type: 'info',
          fillMode: 'fixed',
          symbol: 'custom:missing-ritual',
          tags: [],
        },
      ],
      planInfo: [
        {
          id: 'slot-garden',
          title: 'Gartendienst',
          type: 'duty',
          fillMode: 'prompt_daily',
          duty: {
            name: 'Gartendienst',
            symbol: 'Spaziergang',
            assigneeCount: 2,
            description: 'Blumen gießen',
          },
          tags: [],
        },
        {
          id: 'slot-table',
          title: 'Tischdienst',
          type: 'duty',
          fillMode: 'prompt_daily',
          duty: {
            name: 'Tischdienst',
            assigneeCount: 1,
          },
          tags: [],
        },
        {
          id: 'slot-drop-duty',
          title: 'Veralteter Dienst',
          type: 'duty',
          fillMode: 'prompt_daily',
          duty: {
            name: 'Postdienst',
            assigneeCount: 1,
          },
          tags: [],
        },
      ],
      views: [
        {
          id: 'v-custom',
          name: 'Fokus',
          viewType: 'custom_sections',
          config: {
            includedSections: ['chronology', 'plan_info'],
            includedSlotIds: ['slot-morning', 'slot-drop-duty'],
            focusSlotId: 'slot-drop-duty',
            showNowIndicator: true,
            showCardLabels: true,
            colorMode: 'weekday',
            chronologyWindowMode: 'full',
            layoutMode: 'standard',
          },
        },
      ],
    };

    // 1. Invalid preview returns valid: false with schema errors
    const badPreview = await app.inject({
      method: 'POST',
      url: '/api/templates/import/preview',
      payload: { fileContent: { format: 'wrong' } },
    });
    expect(badPreview.statusCode).toBe(200);
    expect(badPreview.json().valid).toBe(false);
    expect(badPreview.json().errors.length).toBeGreaterThan(0);

    // 2. Valid preview flags 3 missing duties & 1 missing symbol (while slot-morning resolves by label!)
    const previewRes = await app.inject({
      method: 'POST',
      url: '/api/templates/import/preview',
      payload: { fileContent: foreignPortableFile },
    });
    expect(previewRes.statusCode).toBe(200);
    const preview = previewRes.json() as ImportTemplatePreviewResponse;
    expect(preview.valid).toBe(true);
    expect(preview.missingDuties.map((d) => d.slotId)).toEqual([
      'slot-garden',
      'slot-table',
      'slot-drop-duty',
    ]);
    expect(preview.missingSymbols).toEqual([
      {
        slotId: 'slot-missing-sym',
        slotTitle: 'Besonderes Ritual',
        symbolRef: 'custom:missing-ritual',
      },
    ]);

    // 3. Import WITHOUT resolutions first -> saved cleanly on disk with unresolvedIssues populated
    const rawImportRes = await app.inject({
      method: 'POST',
      url: '/api/templates/import',
      payload: { fileContent: foreignPortableFile },
    });
    expect(rawImportRes.statusCode).toBe(201);
    const importedRaw = rawImportRes.json() as { template: Template; views: TemplateView[] };
    expect(importedRaw.template.id).toBe('fremder-plan');
    expect(
      importedRaw.template.slots.find((s) => s.id === 'slot-morning')?.fixedSymbolId
    ).toBe('sym-breakfast');
    expect(
      importedRaw.template.slots.find((s) => s.id === 'slot-missing-sym')?.fixedSymbolId
    ).toBeNull();
    expect(
      importedRaw.template.slots.find((s) => s.id === 'slot-garden')?.dutyId
    ).toBeNull();
    expect(importedRaw.template.unresolvedIssues?.missingDuties).toHaveLength(3);
    expect(importedRaw.template.unresolvedIssues?.missingSymbols).toHaveLength(1);

    // 4. Resolve on-disk template: create Gartendienst, map Tischdienst -> duty-kitchen, remove Postdienst, bind symbol
    const resolveRes = await app.inject({
      method: 'POST',
      url: `/api/templates/${importedRaw.template.id}/resolve`,
      payload: {
        dutyResolutions: [
          { slotId: 'slot-garden', action: 'create' },
          { slotId: 'slot-table', action: 'map', dutyId: DEFAULT_DUTY_ID },
          { slotId: 'slot-drop-duty', action: 'remove' },
        ],
        symbolResolutions: [{ slotId: 'slot-missing-sym', symbolId: 'sym-music' }],
      },
    });
    expect(resolveRes.statusCode).toBe(200);
    const resolved = resolveRes.json() as { template: Template; views: TemplateView[] };

    expect(resolved.template.unresolvedIssues).toEqual({
      missingDuties: [],
      missingSymbols: [],
    });
    expect(
      resolved.template.slots.some((s) => s.id === 'slot-drop-duty')
    ).toBe(false);
    expect(resolved.views[0].config.includedSlotIds).toEqual(['slot-morning']);
    expect(resolved.views[0].config.focusSlotId).toBeNull();

    const missingSymSlot = resolved.template.slots.find(
      (s) => s.id === 'slot-missing-sym'
    )!;
    expect(missingSymSlot.fixedSymbolId).toBe('sym-music');

    const tableSlot = resolved.template.slots.find((s) => s.id === 'slot-table')!;
    expect(tableSlot.dutyId).toBe(DEFAULT_DUTY_ID);

    const gardenSlot = resolved.template.slots.find((s) => s.id === 'slot-garden')!;
    expect(gardenSlot.dutyId).toBeTruthy();

    const duties = (await app.inject({ method: 'GET', url: '/api/duties' })).json() as Duty[];
    const createdGarden = duties.find((d) => d.name === 'Gartendienst');
    expect(createdGarden).toBeDefined();
    expect(createdGarden?.assigneeCount).toBe(2);
    expect(createdGarden?.symbolId).toBe('sym-walk');
    expect(createdGarden?.description).toBe('Blumen gießen');
  });

  it('projects all 4 v2 slot types (meal, activity + allowAlternative, duty, info) cleanly without subSteps', async () => {
    const templatesDir = makeTempDir('plan-e-proj-');
    const uploadsDir = makeTempDir('plan-e-upl-');

    const { app, dbCtx } = await buildApp({
      dbPath: ':memory:',
      uploadsDir,
      templatesDir,
      logger: false,
    });
    seedTestSymbolLibrary(dbCtx.db);
    appsToClose.push(() => app.close());

    const staff = (
      await app.inject({
        method: 'POST',
        url: '/api/people',
        payload: { name: 'Sabine', role: 'staff' },
      })
    ).json();
    const anna = (
      await app.inject({
        method: 'POST',
        url: '/api/people',
        payload: { name: 'Anna', role: 'client' },
      })
    ).json();

    // Save a plan with an 'alternative' symbol on BOTH slot-forenoon (allowAlternative: false)
    // and slot-afternoon (allowAlternative: true) -> projection strips alternative on forenoon!
    const saveRes = await app.inject({
      method: 'PUT',
      url: '/api/plans/2026-12-01',
      payload: {
        templateId: DEFAULT_TEMPLATE_ID,
        presentClientIds: [anna.id],
        presentStaffIds: [staff.id],
        slotEntries: {
          'slot-forenoon': [
            {
              id: 'c-fore',
              symbols: [
                { symbolId: 'sym-walk', role: 'primary' },
                { symbolId: 'sym-games', role: 'alternative' },
              ],
              staffIds: [staff.id],
              clientIds: [anna.id],
            },
          ],
          'slot-afternoon': [
            {
              id: 'c-after',
              symbols: [
                { symbolId: 'sym-walk', role: 'primary' },
                { symbolId: 'sym-games', role: 'alternative' },
              ],
              staffIds: [staff.id],
              clientIds: [anna.id],
            },
          ],
          'slot-duty-kitchen': [
            {
              id: 'c-duty',
              symbols: [{ symbolId: 'sym-kitchen-duty', role: 'primary' }],
              staffIds: [],
              clientIds: [anna.id],
            },
          ],
          'slot-day-info': [
            {
              id: 'c-info',
              symbols: [{ symbolId: 'sym-music', role: 'primary' }],
              staffIds: [],
              clientIds: [],
              label: 'Singen',
            },
          ],
        },
      },
    });
    expect(saveRes.statusCode).toBe(200);

    const renderRes = await app.inject({
      method: 'GET',
      url: `/api/displays/${DEFAULT_DISPLAY_ID}/render?date=2026-12-01`,
    });
    expect(renderRes.statusCode).toBe(200);
    const payload = renderRes.json() as Extract<DisplayRenderPayload, { mode: 'structured' }>;

    expect('effectiveShowSubSteps' in payload).toBe(false);
    const forenoon = payload.slots.find((s) => s.slot.id === 'slot-forenoon')!;
    expect(forenoon.slot.slotType).toBe('activity');
    expect(forenoon.cards[0].symbols.map((s) => s.role)).toEqual(['primary']);
    expect('subSteps' in forenoon).toBe(false);

    const afternoon = payload.slots.find((s) => s.slot.id === 'slot-afternoon')!;
    expect(afternoon.slot.slotType).toBe('activity');
    expect(afternoon.slot.allowAlternative).toBe(true);
    expect(afternoon.cards[0].symbols.map((s) => s.role)).toEqual([
      'primary',
      'alternative',
    ]);

    const info = payload.slots.find((s) => s.slot.id === 'slot-day-info')!;
    expect(info.slot.slotType).toBe('info');
    expect(info.cards[0].label).toBe('Singen');
  });
});
