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
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS symbol_libraries (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  is_builtin INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS symbols (
  id TEXT PRIMARY KEY,
  library_id TEXT NOT NULL REFERENCES symbol_libraries(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  image_url TEXT NOT NULL,
  category TEXT NOT NULL,
  tags_json TEXT NOT NULL DEFAULT '[]',
  synonyms_json TEXT NOT NULL DEFAULT '[]',
  custom_props_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS duties (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  symbol_id TEXT,
  assignee_count INTEGER NOT NULL DEFAULT 1,
  excluded_client_ids_json TEXT NOT NULL DEFAULT '[]'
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
  enable_special_appointments INTEGER NOT NULL DEFAULT 0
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
  slot_type TEXT NOT NULL,
  fill_mode TEXT NOT NULL DEFAULT 'prompt_daily',
  fixed_symbol_id TEXT,
  duty_id TEXT,
  target_client_ids_json TEXT NOT NULL DEFAULT '[]'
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

CREATE TABLE IF NOT EXISTS displays (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  active_override_view_id TEXT
);

CREATE TABLE IF NOT EXISTS display_view_assignments (
  id TEXT PRIMARY KEY,
  display_id TEXT NOT NULL REFERENCES displays(id) ON DELETE CASCADE,
  template_id TEXT NOT NULL REFERENCES templates(id) ON DELETE CASCADE,
  view_id TEXT NOT NULL REFERENCES template_views(id) ON DELETE CASCADE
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

  const db = drizzle(sqlite, { schema });
  return { sqlite, db };
}
