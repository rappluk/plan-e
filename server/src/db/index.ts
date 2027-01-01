import { getDefaultViewConfig, type ViewType } from '@plan-e/shared';
import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import * as schema from './schema.js';

export type AppDb = BetterSQLite3Database<typeof schema>;

export interface DatabaseContext {
  sqlite: Database.Database;
  db: AppDb;
}

const INIT_SQL = `
CREATE TABLE IF NOT EXISTS people (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  photo_url TEXT,
  color_hex TEXT NOT NULL,
  staff_role_title TEXT,
  client_room TEXT,
  presence_mode TEXT NOT NULL DEFAULT 'regular',
  regular_weekdays_json TEXT,
  planned_absences_json TEXT NOT NULL DEFAULT '[]',
  valid_for_date TEXT,
  valid_until_date TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS recurring_appointments (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  symbol_id TEXT NOT NULL,
  label TEXT,
  start_time TEXT NOT NULL,
  end_time TEXT,
  ends_day INTEGER NOT NULL DEFAULT 0,
  recurrence_type TEXT NOT NULL DEFAULT 'weekly',
  weekdays_json TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS symbol_libraries (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  is_builtin INTEGER NOT NULL DEFAULT 0,
  priority INTEGER NOT NULL DEFAULT 100,
  category_meta_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS symbols (
  id TEXT PRIMARY KEY,
  library_id TEXT NOT NULL REFERENCES symbol_libraries(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  image_url TEXT NOT NULL,
  category TEXT NOT NULL,
  subcategory TEXT,
  category_paths_json TEXT NOT NULL DEFAULT '[]',
  valid_for_date TEXT,
  tags_json TEXT NOT NULL DEFAULT '[]',
  synonyms_json TEXT NOT NULL DEFAULT '[]',
  translations_json TEXT NOT NULL DEFAULT '{}',
  custom_props_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_symbols_library_category ON symbols(library_id, category);
CREATE INDEX IF NOT EXISTS idx_symbols_category ON symbols(category);
CREATE INDEX IF NOT EXISTS idx_symbols_label ON symbols(label);

CREATE TABLE IF NOT EXISTS symbol_usage_stats (
  id TEXT PRIMARY KEY,
  symbol_id TEXT NOT NULL REFERENCES symbols(id) ON DELETE CASCADE,
  context_key TEXT NOT NULL,
  use_count INTEGER NOT NULL DEFAULT 0,
  last_used_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_symbol_usage_ctx ON symbol_usage_stats(symbol_id, context_key);

CREATE TABLE IF NOT EXISTS symbol_usage_history (
  id TEXT PRIMARY KEY,
  symbol_id TEXT NOT NULL REFERENCES symbols(id) ON DELETE CASCADE,
  template_id TEXT,
  slot_id TEXT,
  plan_date TEXT,
  used_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_symbol_usage_history_ctx ON symbol_usage_history(template_id, slot_id, symbol_id);
CREATE INDEX IF NOT EXISTS idx_symbol_usage_history_sym ON symbol_usage_history(symbol_id);

CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS duties (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_translations_json TEXT NOT NULL DEFAULT '{}',
  description TEXT,
  symbol_id TEXT,
  assignee_count INTEGER NOT NULL DEFAULT 1,
  excluded_client_ids_json TEXT NOT NULL DEFAULT '[]',
  picker_category TEXT DEFAULT 'duties'
);

CREATE TABLE IF NOT EXISTS duty_assignments (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  duty_id TEXT NOT NULL REFERENCES duties(id) ON DELETE CASCADE,
  client_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_duty_date_client ON duty_assignments(date, duty_id, client_id);

CREATE TABLE IF NOT EXISTS templates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  enable_special_appointments INTEGER NOT NULL DEFAULT 0,
  special_appointments_picker_category TEXT
);

CREATE TABLE IF NOT EXISTS template_slots (
  id TEXT PRIMARY KEY,
  template_id TEXT NOT NULL REFERENCES templates(id) ON DELETE CASCADE,
  section TEXT NOT NULL,
  sort_order INTEGER NOT NULL,
  start_time TEXT,
  end_time TEXT,
  time_label TEXT,
  title TEXT NOT NULL,
  title_translations_json TEXT NOT NULL DEFAULT '{}',
  slot_type TEXT NOT NULL,
  fill_mode TEXT NOT NULL DEFAULT 'prompt_daily',
  fixed_symbol_id TEXT,
  duty_id TEXT,
  target_client_ids_json TEXT NOT NULL DEFAULT '[]',
  sub_steps_json TEXT NOT NULL DEFAULT '[]',
  wizard_hint TEXT,
  picker_category TEXT,
  alternative_picker_category TEXT
);

CREATE TABLE IF NOT EXISTS template_views (
  id TEXT PRIMARY KEY,
  template_id TEXT NOT NULL REFERENCES templates(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  view_type TEXT NOT NULL,
  target_client_id TEXT,
  is_default INTEGER NOT NULL DEFAULT 0,
  config_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS saved_views (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  view_type TEXT NOT NULL,
  config_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS displays (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'de',
  view_type TEXT NOT NULL DEFAULT 'group_overview',
  view_config_json TEXT NOT NULL DEFAULT '{}',
  target_client_id TEXT,
  linked_view_id TEXT,
  client_subset_ids_json TEXT NOT NULL DEFAULT '[]',
  active_override_view_id TEXT
);

CREATE TABLE IF NOT EXISTS display_view_assignments (
  id TEXT PRIMARY KEY,
  display_id TEXT NOT NULL REFERENCES displays(id) ON DELETE CASCADE,
  template_id TEXT NOT NULL,
  view_id TEXT NOT NULL,
  target_client_id TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_display_template ON display_view_assignments(display_id, template_id);

CREATE TABLE IF NOT EXISTS daily_plans (
  date TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'published',
  template_id TEXT NOT NULL,
  present_client_ids_json TEXT NOT NULL DEFAULT '[]',
  present_staff_ids_json TEXT NOT NULL DEFAULT '[]',
  slot_entries_json TEXT NOT NULL DEFAULT '{}',
  special_appointments_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS display_overrides (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  display_id TEXT NOT NULL REFERENCES displays(id) ON DELETE CASCADE,
  virtual_width INTEGER NOT NULL DEFAULT 1920,
  virtual_height INTEGER NOT NULL DEFAULT 1080,
  items_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_override_date_display ON display_overrides(date, display_id);
`;

export function createDatabase(dbPath: string): DatabaseContext {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const sqlite = new Database(dbPath);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.exec(INIT_SQL);

  // Idempotent migration for existing SQLite databases created before role-specific fields
  const peopleCols = (
    sqlite.prepare('PRAGMA table_info(people)').all() as Array<{ name: string }>
  ).map((c) => c.name);
  if (!peopleCols.includes('staff_role_title')) {
    sqlite.exec('ALTER TABLE people ADD COLUMN staff_role_title TEXT;');
  }
  if (!peopleCols.includes('client_room')) {
    sqlite.exec('ALTER TABLE people ADD COLUMN client_room TEXT;');
  }
  if (!peopleCols.includes('presence_mode')) {
    sqlite.exec("ALTER TABLE people ADD COLUMN presence_mode TEXT NOT NULL DEFAULT 'regular';");
  }
  if (!peopleCols.includes('regular_weekdays_json')) {
    sqlite.exec('ALTER TABLE people ADD COLUMN regular_weekdays_json TEXT;');
  }
  if (!peopleCols.includes('planned_absences_json')) {
    sqlite.exec("ALTER TABLE people ADD COLUMN planned_absences_json TEXT NOT NULL DEFAULT '[]';");
  }
  if (!peopleCols.includes('valid_for_date')) {
    sqlite.exec('ALTER TABLE people ADD COLUMN valid_for_date TEXT;');
  }
  if (!peopleCols.includes('valid_until_date')) {
    sqlite.exec('ALTER TABLE people ADD COLUMN valid_until_date TEXT;');
  }
  // Enforce strictly reserved role colors across any pre-existing rows
  sqlite.exec(
    "UPDATE people SET color_hex = CASE WHEN role = 'staff' THEN '#059669' ELSE '#2563eb' END;"
  );

  // Idempotent migration for symbol_libraries.priority & symbols columns
  const libCols = (
    sqlite.prepare('PRAGMA table_info(symbol_libraries)').all() as Array<{ name: string }>
  ).map((c) => c.name);
  if (!libCols.includes('priority')) {
    sqlite.exec('ALTER TABLE symbol_libraries ADD COLUMN priority INTEGER NOT NULL DEFAULT 100;');
    sqlite.exec('UPDATE symbol_libraries SET priority = 10 WHERE is_builtin = 1;');
  }
  if (!libCols.includes('category_meta_json')) {
    sqlite.exec(
      "ALTER TABLE symbol_libraries ADD COLUMN category_meta_json TEXT NOT NULL DEFAULT '{}';"
    );
  }

  const symbolCols = (
    sqlite.prepare('PRAGMA table_info(symbols)').all() as Array<{ name: string }>
  ).map((c) => c.name);
  if (!symbolCols.includes('translations_json')) {
    sqlite.exec("ALTER TABLE symbols ADD COLUMN translations_json TEXT NOT NULL DEFAULT '{}';");
  }
  if (!symbolCols.includes('valid_for_date')) {
    sqlite.exec('ALTER TABLE symbols ADD COLUMN valid_for_date TEXT;');
  }
  if (!symbolCols.includes('subcategory')) {
    sqlite.exec('ALTER TABLE symbols ADD COLUMN subcategory TEXT;');
  }
  if (!symbolCols.includes('category_paths_json')) {
    sqlite.exec("ALTER TABLE symbols ADD COLUMN category_paths_json TEXT NOT NULL DEFAULT '[]';");
  }
  sqlite.exec('CREATE INDEX IF NOT EXISTS idx_symbols_library_category ON symbols(library_id, category);');
  sqlite.exec('CREATE INDEX IF NOT EXISTS idx_symbols_category ON symbols(category);');
  sqlite.exec('CREATE INDEX IF NOT EXISTS idx_symbols_label ON symbols(label);');

  // Phase 3.5 idempotent column migrations for subSteps, parameterized display assignments, and daily subStep overrides
  const templateSlotCols = (
    sqlite.prepare('PRAGMA table_info(template_slots)').all() as Array<{ name: string }>
  ).map((c) => c.name);
  if (!templateSlotCols.includes('sub_steps_json')) {
    sqlite.exec("ALTER TABLE template_slots ADD COLUMN sub_steps_json TEXT NOT NULL DEFAULT '[]';");
  }

  const assignmentCols = (
    sqlite
      .prepare('PRAGMA table_info(display_view_assignments)')
      .all() as Array<{ name: string }>
  ).map((c) => c.name);
  if (!assignmentCols.includes('target_client_id')) {
    sqlite.exec('ALTER TABLE display_view_assignments ADD COLUMN target_client_id TEXT;');
  }
  if (!assignmentCols.includes('show_sub_steps_override')) {
    sqlite.exec(
      'ALTER TABLE display_view_assignments ADD COLUMN show_sub_steps_override INTEGER;'
    );
  }

  const dailyPlanCols = (
    sqlite.prepare('PRAGMA table_info(daily_plans)').all() as Array<{ name: string }>
  ).map((c) => c.name);
  if (!dailyPlanCols.includes('slot_sub_step_overrides_json')) {
    sqlite.exec(
      "ALTER TABLE daily_plans ADD COLUMN slot_sub_step_overrides_json TEXT NOT NULL DEFAULT '{}';"
    );
  }

  // Phase 4 idempotent column migrations for translations and Model A display configuration
  const dutyCols = (
    sqlite.prepare('PRAGMA table_info(duties)').all() as Array<{ name: string }>
  ).map((c) => c.name);
  if (!dutyCols.includes('name_translations_json')) {
    sqlite.exec("ALTER TABLE duties ADD COLUMN name_translations_json TEXT NOT NULL DEFAULT '{}';");
  }
  if (!dutyCols.includes('description')) {
    sqlite.exec('ALTER TABLE duties ADD COLUMN description TEXT;');
  }
  if (!dutyCols.includes('picker_category')) {
    sqlite.exec("ALTER TABLE duties ADD COLUMN picker_category TEXT DEFAULT 'duties';");
  }
  const templateCols = (
    sqlite.prepare('PRAGMA table_info(templates)').all() as Array<{ name: string }>
  ).map((c) => c.name);
  if (!templateCols.includes('special_appointments_picker_category')) {
    sqlite.exec('ALTER TABLE templates ADD COLUMN special_appointments_picker_category TEXT;');
  }
  if (!templateSlotCols.includes('title_translations_json')) {
    sqlite.exec(
      "ALTER TABLE template_slots ADD COLUMN title_translations_json TEXT NOT NULL DEFAULT '{}';"
    );
  }
  if (!templateSlotCols.includes('wizard_hint')) {
    sqlite.exec('ALTER TABLE template_slots ADD COLUMN wizard_hint TEXT;');
  }
  if (!templateSlotCols.includes('picker_category')) {
    sqlite.exec('ALTER TABLE template_slots ADD COLUMN picker_category TEXT;');
  }
  if (!templateSlotCols.includes('alternative_picker_category')) {
    sqlite.exec('ALTER TABLE template_slots ADD COLUMN alternative_picker_category TEXT;');
  }

  const displayCols = (
    sqlite.prepare('PRAGMA table_info(displays)').all() as Array<{ name: string }>
  ).map((c) => c.name);
  if (!displayCols.includes('language')) {
    sqlite.exec("ALTER TABLE displays ADD COLUMN language TEXT NOT NULL DEFAULT 'de';");
  }
  if (!displayCols.includes('view_type')) {
    sqlite.exec(
      "ALTER TABLE displays ADD COLUMN view_type TEXT NOT NULL DEFAULT 'group_overview';"
    );
  }
  if (!displayCols.includes('view_config_json')) {
    sqlite.exec("ALTER TABLE displays ADD COLUMN view_config_json TEXT NOT NULL DEFAULT '{}';");
  }
  if (!displayCols.includes('target_client_id')) {
    sqlite.exec('ALTER TABLE displays ADD COLUMN target_client_id TEXT;');
  }
  if (!displayCols.includes('linked_view_id')) {
    sqlite.exec('ALTER TABLE displays ADD COLUMN linked_view_id TEXT;');
  }
  if (!displayCols.includes('client_subset_ids_json')) {
    sqlite.exec("ALTER TABLE displays ADD COLUMN client_subset_ids_json TEXT NOT NULL DEFAULT '[]';");
  }
  if (!displayCols.includes('show_sub_steps_override')) {
    sqlite.exec('ALTER TABLE displays ADD COLUMN show_sub_steps_override INTEGER;');
  }

  // One-time backfill for displays created before Phase 4 (view_config_json = '{}')
  const unconfiguredDisplays = sqlite
    .prepare("SELECT id FROM displays WHERE view_config_json = '{}' OR view_config_json = ''")
    .all() as Array<{ id: string }>;
  for (const d of unconfiguredDisplays) {
    const assignRow = sqlite
      .prepare(
        `SELECT dva.target_client_id, tv.view_type, tv.config_json
         FROM display_view_assignments dva
         JOIN template_views tv ON tv.id = dva.view_id
         WHERE dva.display_id = ?
         LIMIT 1`
      )
      .get(d.id) as
      | {
          target_client_id: string | null;
          view_type: string;
          config_json: string;
        }
      | undefined;

    if (assignRow) {
      const vt = (
        ['group_overview', 'single_client', 'current_item_focus', 'custom_sections'].includes(
          assignRow.view_type
        )
          ? assignRow.view_type
          : 'group_overview'
      ) as ViewType;
      let parsedCfg: Record<string, unknown> = {};
      try {
        parsedCfg = JSON.parse(assignRow.config_json) as Record<string, unknown>;
      } catch {
        parsedCfg = {};
      }
      delete parsedCfg.showSubSteps;
      const mergedCfg = { ...getDefaultViewConfig(vt), ...parsedCfg };
      sqlite
        .prepare(
          `UPDATE displays
           SET view_type = ?, view_config_json = ?, target_client_id = ?
           WHERE id = ?`
        )
        .run(
          vt,
          JSON.stringify(mergedCfg),
          assignRow.target_client_id ?? null,
          d.id
        );
    } else {
      sqlite
        .prepare('UPDATE displays SET view_config_json = ? WHERE id = ?')
        .run(JSON.stringify(getDefaultViewConfig('group_overview')), d.id);
    }
  }

  // Idempotent migration: remove legacy FKs from display_view_assignments to SQLite template_views / templates
  const assignmentFks = sqlite
    .prepare('PRAGMA foreign_key_list(display_view_assignments)')
    .all() as Array<{ table: string }>;
  const hasLegacyTemplateFk = assignmentFks.some(
    (fk) => fk.table === 'templates' || fk.table === 'template_views'
  );
  if (hasLegacyTemplateFk) {
    sqlite.pragma('foreign_keys = OFF');
    try {
      const migrateFks = sqlite.transaction(() => {
        sqlite.exec(`
          CREATE TABLE display_view_assignments_new (
            id TEXT PRIMARY KEY,
            display_id TEXT NOT NULL REFERENCES displays(id) ON DELETE CASCADE,
            template_id TEXT NOT NULL,
            view_id TEXT NOT NULL,
            target_client_id TEXT
          );
          INSERT INTO display_view_assignments_new (id, display_id, template_id, view_id, target_client_id)
          SELECT id, display_id, template_id, view_id, target_client_id
          FROM display_view_assignments;
          DROP TABLE display_view_assignments;
          ALTER TABLE display_view_assignments_new RENAME TO display_view_assignments;
          CREATE UNIQUE INDEX IF NOT EXISTS idx_display_template ON display_view_assignments(display_id, template_id);
        `);
      });
      migrateFks();
    } finally {
      sqlite.pragma('foreign_keys = ON');
    }
  }

  const db = drizzle(sqlite, { schema });
  return { sqlite, db };
}
