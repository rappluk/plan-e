import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const peopleTable = sqliteTable('people', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  role: text('role').notNull(), // 'client' | 'staff'
  photoUrl: text('photo_url'),
  colorHex: text('color_hex').notNull(),
  staffRoleTitle: text('staff_role_title'),
  clientRoom: text('client_room'),
  presenceMode: text('presence_mode').notNull().default('regular'),
  regularWeekdaysJson: text('regular_weekdays_json'),
  plannedAbsencesJson: text('planned_absences_json').notNull().default('[]'),
  validForDate: text('valid_for_date'),
  validUntilDate: text('valid_until_date'),
  createdAt: text('created_at').notNull(),
});

export const recurringAppointmentsTable = sqliteTable('recurring_appointments', {
  id: text('id').primaryKey(),
  clientId: text('client_id')
    .notNull()
    .references(() => peopleTable.id, { onDelete: 'cascade' }),
  symbolId: text('symbol_id').notNull(),
  label: text('label'),
  startTime: text('start_time').notNull(),
  endTime: text('end_time'),
  endsDay: integer('ends_day', { mode: 'boolean' }).notNull().default(false),
  recurrenceType: text('recurrence_type').notNull().default('weekly'),
  weekdaysJson: text('weekdays_json').notNull().default('[]'),
});

export const symbolLibrariesTable = sqliteTable('symbol_libraries', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
  isBuiltin: integer('is_builtin', { mode: 'boolean' }).notNull().default(false),
  priority: integer('priority').notNull().default(100),
  categoryMetaJson: text('category_meta_json').notNull().default('{}'),
});

export const symbolsTable = sqliteTable(
  'symbols',
  {
    id: text('id').primaryKey(),
    libraryId: text('library_id')
      .notNull()
      .references(() => symbolLibrariesTable.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    imageUrl: text('image_url').notNull(),
    category: text('category').notNull(),
    subcategory: text('subcategory'),
    categoryPathsJson: text('category_paths_json').notNull().default('[]'),
    validForDate: text('valid_for_date'),
    tagsJson: text('tags_json').notNull().default('[]'),
    synonymsJson: text('synonyms_json').notNull().default('[]'),
    translationsJson: text('translations_json').notNull().default('{}'),
    customPropsJson: text('custom_props_json').notNull().default('{}'),
  },
  (table) => [
    index('idx_symbols_library_category').on(table.libraryId, table.category),
    index('idx_symbols_category').on(table.category),
    index('idx_symbols_label').on(table.label),
  ]
);

export const symbolUsageStatsTable = sqliteTable(
  'symbol_usage_stats',
  {
    id: text('id').primaryKey(),
    symbolId: text('symbol_id')
      .notNull()
      .references(() => symbolsTable.id, { onDelete: 'cascade' }),
    contextKey: text('context_key').notNull(),
    useCount: integer('use_count').notNull().default(0),
    lastUsedAt: text('last_used_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_symbol_usage_ctx').on(table.symbolId, table.contextKey),
  ]
);

export const symbolUsageHistoryTable = sqliteTable(
  'symbol_usage_history',
  {
    id: text('id').primaryKey(),
    symbolId: text('symbol_id')
      .notNull()
      .references(() => symbolsTable.id, { onDelete: 'cascade' }),
    templateId: text('template_id'),
    slotId: text('slot_id'),
    planDate: text('plan_date'),
    usedAt: text('used_at').notNull(),
  },
  (table) => [
    index('idx_symbol_usage_history_ctx').on(
      table.templateId,
      table.slotId,
      table.symbolId
    ),
    index('idx_symbol_usage_history_sym').on(table.symbolId),
  ]
);

export const appMetaTable = sqliteTable('app_meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

export const dutiesTable = sqliteTable('duties', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  nameTranslationsJson: text('name_translations_json').notNull().default('{}'),
  description: text('description'),
  symbolId: text('symbol_id'),
  assigneeCount: integer('assignee_count').notNull().default(1),
  excludedClientIdsJson: text('excluded_client_ids_json').notNull().default('[]'),
  pickerCategory: text('picker_category').default('duties'),
});

export const dutyAssignmentsTable = sqliteTable(
  'duty_assignments',
  {
    id: text('id').primaryKey(),
    date: text('date').notNull(),
    dutyId: text('duty_id')
      .notNull()
      .references(() => dutiesTable.id, { onDelete: 'cascade' }),
    clientId: text('client_id')
      .notNull()
      .references(() => peopleTable.id, { onDelete: 'cascade' }),
  },
  (table) => [
    uniqueIndex('idx_duty_date_client').on(table.date, table.dutyId, table.clientId),
  ]
);

export const templatesTable = sqliteTable('templates', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  enableSpecialAppointments: integer('enable_special_appointments', { mode: 'boolean' })
    .notNull()
    .default(false),
  specialAppointmentsPickerCategory: text('special_appointments_picker_category'),
});

export const templateSlotsTable = sqliteTable('template_slots', {
  id: text('id').primaryKey(),
  templateId: text('template_id')
    .notNull()
    .references(() => templatesTable.id, { onDelete: 'cascade' }),
  section: text('section').notNull(), // 'chronology' | 'plan_info' | 'sub_chronology'
  sortOrder: integer('sort_order').notNull(),
  startTime: text('start_time'),
  endTime: text('end_time'),
  timeLabel: text('time_label'),
  title: text('title').notNull(),
  titleTranslationsJson: text('title_translations_json').notNull().default('{}'),
  slotType: text('slot_type').notNull(),
  fillMode: text('fill_mode').notNull().default('prompt_daily'),
  fixedSymbolId: text('fixed_symbol_id'),
  dutyId: text('duty_id'),
  targetClientIdsJson: text('target_client_ids_json').notNull().default('[]'),
  subStepsJson: text('sub_steps_json').notNull().default('[]'),
  wizardHint: text('wizard_hint'),
  pickerCategory: text('picker_category'),
  alternativePickerCategory: text('alternative_picker_category'),
});

export const templateViewsTable = sqliteTable('template_views', {
  id: text('id').primaryKey(),
  templateId: text('template_id')
    .notNull()
    .references(() => templatesTable.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  viewType: text('view_type').notNull(), // 'group_overview' | 'single_client' | 'current_item_focus' | 'custom_sections'
  targetClientId: text('target_client_id'),
  isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
  configJson: text('config_json').notNull().default('{}'),
});

export const savedViewsTable = sqliteTable('saved_views', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  viewType: text('view_type').notNull(),
  configJson: text('config_json').notNull().default('{}'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const displaysTable = sqliteTable('displays', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  language: text('language').notNull().default('de'),
  viewType: text('view_type').notNull().default('group_overview'),
  viewConfigJson: text('view_config_json').notNull().default('{}'),
  targetClientId: text('target_client_id'),
  linkedViewId: text('linked_view_id'),
  clientSubsetIdsJson: text('client_subset_ids_json').notNull().default('[]'),
  activeOverrideViewId: text('active_override_view_id'),
});

export const displayViewAssignmentsTable = sqliteTable(
  'display_view_assignments',
  {
    id: text('id').primaryKey(),
    displayId: text('display_id')
      .notNull()
      .references(() => displaysTable.id, { onDelete: 'cascade' }),
    templateId: text('template_id').notNull(),
    viewId: text('view_id').notNull(),
    targetClientId: text('target_client_id'),
  },
  (table) => [uniqueIndex('idx_display_template').on(table.displayId, table.templateId)]
);

export const dailyPlansTable = sqliteTable('daily_plans', {
  date: text('date').primaryKey(), // YYYY-MM-DD
  status: text('status').notNull().default('published'), // 'preplanned' | 'published'
  templateId: text('template_id').notNull(),
  presentClientIdsJson: text('present_client_ids_json').notNull().default('[]'),
  presentStaffIdsJson: text('present_staff_ids_json').notNull().default('[]'),
  slotEntriesJson: text('slot_entries_json').notNull().default('{}'),
  specialAppointmentsJson: text('special_appointments_json').notNull().default('[]'),
  updatedAt: text('updated_at').notNull(),
});

export const displayOverridesTable = sqliteTable(
  'display_overrides',
  {
    id: text('id').primaryKey(),
    date: text('date').notNull(),
    displayId: text('display_id')
      .notNull()
      .references(() => displaysTable.id, { onDelete: 'cascade' }),
    virtualWidth: integer('virtual_width').notNull().default(1920),
    virtualHeight: integer('virtual_height').notNull().default(1080),
    itemsJson: text('items_json').notNull().default('[]'),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [uniqueIndex('idx_override_date_display').on(table.date, table.displayId)]
);
