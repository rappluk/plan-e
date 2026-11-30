import { getDefaultViewConfig, type TemplateSlotSubStep } from '@plan-e/shared';
import { eq } from 'drizzle-orm';
import { BUILTIN_LIBRARY_ID, BUILTIN_SYMBOLS } from '../assets/builtinSymbols.js';
import type { AppDb } from './index.js';
import {
  appMetaTable,
  displaysTable,
  displayViewAssignmentsTable,
  dutiesTable,
  symbolLibrariesTable,
  symbolsTable,
  templateSlotsTable,
  templatesTable,
  templateViewsTable,
} from './schema.js';

export const DEFAULT_DISPLAY_ID = 'disp-1';
export const DEFAULT_CLIENT_DISPLAY_ID = 'disp-2';
export const DEFAULT_FOCUS_DISPLAY_ID = 'disp-3';
export const DEFAULT_TEMPLATE_ID = 'tpl-basic';
export const WEEKEND_TEMPLATE_ID = 'tpl-weekend';
export const DEFAULT_VIEW_ID = 'view-basic-group';
export const DEFAULT_CLIENT_VIEW_ID = 'view-basic-client';
export const DEFAULT_DUTY_ID = 'duty-kitchen';

const KITCHEN_DUTY_TRANSLATIONS: Record<string, string> = {
  en: 'Kitchen duty',
  tr: 'Mutfak nöbeti',
  uk: 'Чергування на кухні',
  ru: 'Дежурство на кухне',
  pl: 'Dyżur kuchenny',
  fr: 'Service de cuisine',
};

const SLOT_TITLE_TRANSLATIONS: Record<string, Record<string, string>> = {
  'slot-morning': {
    en: 'Breakfast',
    tr: 'Kahvaltı',
    uk: 'Сніданок',
    ru: 'Завтрак',
    pl: 'Śniadanie',
    fr: 'Petit-déjeuner',
  },
  'slot-forenoon': {
    en: 'Morning activity',
    tr: 'Sabah etkinliği',
    uk: 'Ранкове заняття',
    ru: 'Утреннее занятие',
    pl: 'Zajęcia poranne',
    fr: 'Activité du matin',
  },
  'slot-lunch': {
    en: 'Lunch',
    tr: 'Öğle yemeği',
    uk: 'Обід',
    ru: 'Обед',
    pl: 'Obiad',
    fr: 'Déjeuner',
  },
  'slot-afternoon': {
    en: 'Afternoon activity',
    tr: 'Öğleden sonra etkinliği',
    uk: 'Денне заняття',
    ru: 'Дневное занятие',
    pl: 'Zajęcia popołudniowe',
    fr: "Activité de l'après-midi",
  },
  'slot-teatime': {
    en: 'Tea time',
    tr: 'Çay saati',
    uk: 'Чаювання',
    ru: 'Чаепитие',
    pl: 'Podwieczorek',
    fr: 'Goûter',
  },
  'slot-duty-kitchen': KITCHEN_DUTY_TRANSLATIONS,
  'slot-day-info': {
    en: 'Daily info',
    tr: 'Günlük bilgi',
    uk: 'Інформація дня',
    ru: 'Информация дня',
    pl: 'Informacja dnia',
    fr: 'Info du jour',
  },
  'slot-wk-morning': {
    en: 'Breakfast',
    tr: 'Kahvaltı',
    uk: 'Сніданок',
    ru: 'Завтрак',
    pl: 'Śniadanie',
    fr: 'Petit-déjeuner',
  },
  'slot-wk-forenoon': {
    en: 'Morning program',
    tr: 'Sabah programı',
    uk: 'Ранкова програма',
    ru: 'Утренняя программа',
    pl: 'Program poranny',
    fr: 'Programme du matin',
  },
  'slot-wk-lunch': {
    en: 'Lunch',
    tr: 'Öğle yemeği',
    uk: 'Обід',
    ru: 'Обед',
    pl: 'Obiad',
    fr: 'Déjeuner',
  },
  'slot-wk-afternoon': {
    en: 'Weekend outing',
    tr: 'Hafta sonu gezisi',
    uk: 'Прогулянка вихідного дня',
    ru: 'Поездка выходного дня',
    pl: 'Wycieczka weekendowa',
    fr: 'Sortie du week-end',
  },
  'slot-wk-teatime': {
    en: 'Coffee & cake',
    tr: 'Kahve ve kek',
    uk: 'Кава та торт',
    ru: 'Кофе и торт',
    pl: 'Kawa i ciasto',
    fr: 'Café et gâteau',
  },
  'slot-wk-duty': KITCHEN_DUTY_TRANSLATIONS,
  'slot-wk-info': {
    en: 'Daily info',
    tr: 'Günlük bilgi',
    uk: 'Інформація дня',
    ru: 'Информация дня',
    pl: 'Informacja dnia',
    fr: 'Info du jour',
  },
};

export const DEFAULT_LUNCH_SUB_STEPS: TemplateSlotSubStep[] = [
  {
    id: 'sub-lunch-wash',
    symbolId: 'sym-wash-hands',
    label: 'Hände waschen',
    labelTranslations: {
      en: 'Wash hands',
      tr: 'Elleri yıkama',
      uk: 'Мити руки',
      ru: 'Мыть руки',
      pl: 'Mycie rąk',
      fr: 'Se laver les mains',
    },
    targetClientIds: [],
  },
  {
    id: 'sub-lunch-table',
    symbolId: 'sym-set-table',
    label: 'Tisch decken',
    labelTranslations: {
      en: 'Set the table',
      tr: 'Masa kurma',
      uk: 'Накрити на стіл',
      ru: 'Накрыть на стол',
      pl: 'Nakryć do stołu',
      fr: 'Mettre la table',
    },
    targetClientIds: [],
  },
  {
    id: 'sub-lunch-pray',
    symbolId: 'sym-pray',
    label: 'Beten',
    labelTranslations: {
      en: 'Say grace',
      tr: 'Dua / şükür',
      uk: 'Молитва',
      ru: 'Молитва',
      pl: 'Modlitwa',
      fr: 'Prière',
    },
    targetClientIds: [],
  },
  {
    id: 'sub-lunch-eat',
    symbolId: 'sym-eat-meal',
    label: 'Essen',
    labelTranslations: {
      en: 'Eat',
      tr: 'Yemek yeme',
      uk: 'Їсти',
      ru: 'Кушать',
      pl: 'Jedzenie',
      fr: 'Manger',
    },
    durationLabel: '10 Min.',
    attachDailyFood: true,
    targetClientIds: [],
  },
];

const DEFAULT_GROUP_VIEW_CONFIG = getDefaultViewConfig('group_overview');
const DEFAULT_CLIENT_VIEW_CONFIG = getDefaultViewConfig('single_client');
const DEFAULT_FOCUS_VIEW_CONFIG = getDefaultViewConfig('current_item_focus');

function getMeta(db: AppDb, key: string): string | null {
  return db.select().from(appMetaTable).where(eq(appMetaTable.key, key)).get()?.value ?? null;
}

function setMeta(db: AppDb, key: string, value: string): void {
  db.insert(appMetaTable)
    .values({ key, value })
    .onConflictDoUpdate({ target: appMetaTable.key, set: { value } })
    .run();
}

export function ensureBootstrapData(db: AppDb): void {
  // 1. Ensure built-in TEACCH starter symbol library
  const existingLib = db
    .select()
    .from(symbolLibrariesTable)
    .where(eq(symbolLibrariesTable.id, BUILTIN_LIBRARY_ID))
    .get();

  if (!existingLib) {
    db.insert(symbolLibrariesTable)
      .values({
        id: BUILTIN_LIBRARY_ID,
        name: 'Plan E Basis-Piktogramme',
        description: 'Mitgelieferte kontrastreiche TEACCH-Starterpiktogramme',
        enabled: true,
        isBuiltin: true,
        priority: 10,
      })
      .run();
  }

  for (const sym of BUILTIN_SYMBOLS) {
    const existingSym = db
      .select()
      .from(symbolsTable)
      .where(eq(symbolsTable.id, sym.id))
      .get();

    if (!existingSym) {
      db.insert(symbolsTable)
        .values({
          id: sym.id,
          libraryId: BUILTIN_LIBRARY_ID,
          label: sym.label,
          imageUrl: `/media/builtin/${sym.slug}.svg`,
          category: sym.category,
          conceptKey: sym.conceptKey,
          validForDate: null,
          tagsJson: JSON.stringify(sym.tags),
          synonymsJson: JSON.stringify(sym.synonyms),
          translationsJson: JSON.stringify(sym.translations),
          customPropsJson: JSON.stringify({ bgHex: sym.bgHex, fgHex: sym.fgHex }),
        })
        .run();
    } else {
      const updates: Partial<typeof symbolsTable.$inferInsert> = {};
      if (!existingSym.conceptKey) {
        updates.conceptKey = sym.conceptKey;
      }
      if (sym.id === 'sym-coffee-break' && existingSym.label === 'Nachmittagspause') {
        updates.label = sym.label;
        updates.synonymsJson = JSON.stringify(sym.synonyms);
      }
      let existingTrans: Record<string, string> = {};
      try {
        existingTrans = JSON.parse(existingSym.translationsJson) as Record<string, string>;
      } catch {
        existingTrans = {};
      }
      let transChanged = false;
      const mergedTrans: Record<string, string> = { ...existingTrans };
      for (const [k, v] of Object.entries(sym.translations)) {
        if (!mergedTrans[k]?.trim()) {
          mergedTrans[k] = v;
          transChanged = true;
        }
      }
      if (transChanged) {
        updates.translationsJson = JSON.stringify(mergedTrans);
      }

      if (Object.keys(updates).length > 0) {
        db.update(symbolsTable)
          .set(updates)
          .where(eq(symbolsTable.id, sym.id))
          .run();
      }
    }
  }

  // 2. Ensure default displays exist (/display/disp-1 Lunch Room TV, /display/disp-2 Client Room Tablet, /display/disp-3 Focus Tablet)
  const existingGroupDisp = db
    .select()
    .from(displaysTable)
    .where(eq(displaysTable.id, DEFAULT_DISPLAY_ID))
    .get();
  if (!existingGroupDisp) {
    db.insert(displaysTable)
      .values({
        id: DEFAULT_DISPLAY_ID,
        name: 'Speisesaal TV',
        language: 'de',
        viewType: 'group_overview',
        viewConfigJson: JSON.stringify(DEFAULT_GROUP_VIEW_CONFIG),
        targetClientId: null,
        showSubStepsOverride: null,
        activeOverrideViewId: null,
      })
      .run();
  } else if (existingGroupDisp.name === 'Gruppen-Display (Wohnbereich)') {
    db.update(displaysTable)
      .set({ name: 'Speisesaal TV' })
      .where(eq(displaysTable.id, DEFAULT_DISPLAY_ID))
      .run();
  }

  const existingClientDisp = db
    .select()
    .from(displaysTable)
    .where(eq(displaysTable.id, DEFAULT_CLIENT_DISPLAY_ID))
    .get();
  if (!existingClientDisp) {
    db.insert(displaysTable)
      .values({
        id: DEFAULT_CLIENT_DISPLAY_ID,
        name: 'Klienten-Tablet',
        language: 'de',
        viewType: 'single_client',
        viewConfigJson: JSON.stringify(DEFAULT_CLIENT_VIEW_CONFIG),
        targetClientId: null,
        showSubStepsOverride: null,
        activeOverrideViewId: null,
      })
      .run();
  }

  if (!getMeta(db, 'seeded_phase4_disp3')) {
    const existingFocusDisp = db
      .select()
      .from(displaysTable)
      .where(eq(displaysTable.id, DEFAULT_FOCUS_DISPLAY_ID))
      .get();
    if (!existingFocusDisp) {
      db.insert(displaysTable)
        .values({
          id: DEFAULT_FOCUS_DISPLAY_ID,
          name: 'Aktivitätsraum-Tablet',
          language: 'de',
          viewType: 'current_item_focus',
          viewConfigJson: JSON.stringify(DEFAULT_FOCUS_VIEW_CONFIG),
          targetClientId: null,
          showSubStepsOverride: null,
          activeOverrideViewId: null,
        })
        .run();
    }
    setMeta(db, 'seeded_phase4_disp3', '1');
  }

  // 3. Ensure default Küchendienst Duty exists
  const existingDefaultDuty = db
    .select()
    .from(dutiesTable)
    .where(eq(dutiesTable.id, DEFAULT_DUTY_ID))
    .get();
  if (!existingDefaultDuty) {
    db.insert(dutiesTable)
      .values({
        id: DEFAULT_DUTY_ID,
        name: 'Küchendienst',
        nameTranslationsJson: JSON.stringify(KITCHEN_DUTY_TRANSLATIONS),
        symbolId: 'sym-kitchen-duty',
        assigneeCount: 1,
        excludedClientIdsJson: '[]',
      })
      .run();
  } else if (
    !existingDefaultDuty.nameTranslationsJson ||
    existingDefaultDuty.nameTranslationsJson === '{}'
  ) {
    db.update(dutiesTable)
      .set({ nameTranslationsJson: JSON.stringify(KITCHEN_DUTY_TRANSLATIONS) })
      .where(eq(dutiesTable.id, DEFAULT_DUTY_ID))
      .run();
  }

  // 4. Starter Tagesablauf (meals, activity groups + alt, duties, simple info, special appointments)
  const anyTemplate = db.select().from(templatesTable).limit(1).get();
  if (!anyTemplate) {
    db.insert(templatesTable)
      .values({
        id: DEFAULT_TEMPLATE_ID,
        name: 'Basis-Tagesplan',
        description:
          'Standard-Tagesablauf mit Mahlzeiten, Angeboten (inkl. Alternative), Diensten und Besonderen Terminen',
        enableSpecialAppointments: true,
      })
      .run();

    const starterSlots = [
      {
        id: 'slot-morning',
        templateId: DEFAULT_TEMPLATE_ID,
        section: 'chronology',
        sortOrder: 1,
        startTime: '08:30',
        endTime: '09:30',
        timeLabel: 'Morgen',
        title: 'Frühstück',
        titleTranslationsJson: JSON.stringify(SLOT_TITLE_TRANSLATIONS['slot-morning']),
        slotType: 'meal',
        fillMode: 'fixed',
        fixedSymbolId: 'sym-breakfast',
        dutyId: null,
        targetClientIdsJson: '[]',
        subStepsJson: '[]',
      },
      {
        id: 'slot-forenoon',
        templateId: DEFAULT_TEMPLATE_ID,
        section: 'chronology',
        sortOrder: 2,
        startTime: '10:00',
        endTime: '12:00',
        timeLabel: 'Vormittag',
        title: 'Vormittags-Angebot',
        titleTranslationsJson: JSON.stringify(SLOT_TITLE_TRANSLATIONS['slot-forenoon']),
        slotType: 'activity_group',
        fillMode: 'prompt_daily',
        fixedSymbolId: null,
        dutyId: null,
        targetClientIdsJson: '[]',
        subStepsJson: '[]',
      },
      {
        id: 'slot-lunch',
        templateId: DEFAULT_TEMPLATE_ID,
        section: 'chronology',
        sortOrder: 3,
        startTime: '12:30',
        endTime: '13:30',
        timeLabel: 'Mittag',
        title: 'Mittagessen',
        titleTranslationsJson: JSON.stringify(SLOT_TITLE_TRANSLATIONS['slot-lunch']),
        slotType: 'meal',
        fillMode: 'prompt_daily',
        fixedSymbolId: 'sym-lunch',
        dutyId: null,
        targetClientIdsJson: '[]',
        subStepsJson: JSON.stringify(DEFAULT_LUNCH_SUB_STEPS),
      },
      {
        id: 'slot-afternoon',
        templateId: DEFAULT_TEMPLATE_ID,
        section: 'chronology',
        sortOrder: 4,
        startTime: '14:00',
        endTime: '16:00',
        timeLabel: 'Nachmittag',
        title: 'Nachmittags-Angebot',
        titleTranslationsJson: JSON.stringify(SLOT_TITLE_TRANSLATIONS['slot-afternoon']),
        slotType: 'activity_group_alt',
        fillMode: 'prompt_daily',
        fixedSymbolId: null,
        dutyId: null,
        targetClientIdsJson: '[]',
        subStepsJson: '[]',
      },
      {
        id: 'slot-teatime',
        templateId: DEFAULT_TEMPLATE_ID,
        section: 'chronology',
        sortOrder: 5,
        startTime: '16:00',
        endTime: '16:30',
        timeLabel: 'Nachmittag',
        title: 'Tee-Zeit',
        titleTranslationsJson: JSON.stringify(SLOT_TITLE_TRANSLATIONS['slot-teatime']),
        slotType: 'meal',
        fillMode: 'fixed',
        fixedSymbolId: 'sym-coffee-break',
        dutyId: null,
        targetClientIdsJson: '[]',
        subStepsJson: '[]',
      },
      {
        id: 'slot-duty-kitchen',
        templateId: DEFAULT_TEMPLATE_ID,
        section: 'plan_info',
        sortOrder: 1,
        startTime: null,
        endTime: null,
        timeLabel: null,
        title: 'Küchendienst',
        titleTranslationsJson: JSON.stringify(SLOT_TITLE_TRANSLATIONS['slot-duty-kitchen']),
        slotType: 'duty',
        fillMode: 'prompt_daily',
        fixedSymbolId: 'sym-kitchen-duty',
        dutyId: DEFAULT_DUTY_ID,
        targetClientIdsJson: '[]',
        subStepsJson: '[]',
      },
      {
        id: 'slot-day-info',
        templateId: DEFAULT_TEMPLATE_ID,
        section: 'plan_info',
        sortOrder: 2,
        startTime: null,
        endTime: null,
        timeLabel: null,
        title: 'Tagesinfo',
        titleTranslationsJson: JSON.stringify(SLOT_TITLE_TRANSLATIONS['slot-day-info']),
        slotType: 'simple_symbol',
        fillMode: 'prompt_daily',
        fixedSymbolId: null,
        dutyId: null,
        targetClientIdsJson: '[]',
        subStepsJson: '[]',
      },
    ];

    for (const s of starterSlots) {
      db.insert(templateSlotsTable).values(s).run();
    }

    db.insert(templateViewsTable)
      .values([
        {
          id: DEFAULT_VIEW_ID,
          templateId: DEFAULT_TEMPLATE_ID,
          name: 'Speisesaal (Gruppenansicht)',
          viewType: 'group_overview',
          targetClientId: null,
          isDefault: true,
          configJson: JSON.stringify(DEFAULT_GROUP_VIEW_CONFIG),
        },
        {
          id: DEFAULT_CLIENT_VIEW_ID,
          templateId: DEFAULT_TEMPLATE_ID,
          name: 'Klienten-Zimmer (Einzelansicht)',
          viewType: 'single_client',
          targetClientId: null,
          isDefault: false,
          configJson: JSON.stringify(DEFAULT_CLIENT_VIEW_CONFIG),
        },
      ])
      .run();

    db.insert(displayViewAssignmentsTable)
      .values([
        {
          id: 'assign-default-1',
          displayId: DEFAULT_DISPLAY_ID,
          templateId: DEFAULT_TEMPLATE_ID,
          viewId: DEFAULT_VIEW_ID,
          targetClientId: null,
          showSubStepsOverride: null,
        },
        {
          id: 'assign-default-2',
          displayId: DEFAULT_CLIENT_DISPLAY_ID,
          templateId: DEFAULT_TEMPLATE_ID,
          viewId: DEFAULT_CLIENT_VIEW_ID,
          targetClientId: null,
          showSubStepsOverride: null,
        },
      ])
      .run();
  } else {
    // Idempotent upgrade for existing tpl-basic databases
    const basicTemplate = db
      .select()
      .from(templatesTable)
      .where(eq(templatesTable.id, DEFAULT_TEMPLATE_ID))
      .get();

    if (basicTemplate) {
      db.update(templatesTable)
        .set({ enableSpecialAppointments: true })
        .where(eq(templatesTable.id, DEFAULT_TEMPLATE_ID))
        .run();

      db.update(templateSlotsTable)
        .set({
          slotType: 'meal',
          title: 'Frühstück',
          fillMode: 'fixed',
          fixedSymbolId: 'sym-breakfast',
        })
        .where(eq(templateSlotsTable.id, 'slot-morning'))
        .run();

      db.update(templateSlotsTable)
        .set({
          slotType: 'activity_group',
        })
        .where(eq(templateSlotsTable.id, 'slot-forenoon'))
        .run();

      const existingLunchSlot = db
        .select()
        .from(templateSlotsTable)
        .where(eq(templateSlotsTable.id, 'slot-lunch'))
        .get();
      db.update(templateSlotsTable)
        .set({
          slotType: 'meal',
          title: 'Mittagessen',
          fixedSymbolId: 'sym-lunch',
          ...(existingLunchSlot &&
          (!existingLunchSlot.subStepsJson || existingLunchSlot.subStepsJson === '[]')
            ? { subStepsJson: JSON.stringify(DEFAULT_LUNCH_SUB_STEPS) }
            : {}),
        })
        .where(eq(templateSlotsTable.id, 'slot-lunch'))
        .run();

      db.update(templateSlotsTable)
        .set({
          startTime: '14:00',
          endTime: '16:00',
          slotType: 'activity_group_alt',
        })
        .where(eq(templateSlotsTable.id, 'slot-afternoon'))
        .run();

      const teatimeSlot = db
        .select()
        .from(templateSlotsTable)
        .where(eq(templateSlotsTable.id, 'slot-teatime'))
        .get();

      if (!teatimeSlot) {
        db.insert(templateSlotsTable)
          .values({
            id: 'slot-teatime',
            templateId: DEFAULT_TEMPLATE_ID,
            section: 'chronology',
            sortOrder: 5,
            startTime: '16:00',
            endTime: '16:30',
            timeLabel: 'Nachmittag',
            title: 'Tee-Zeit',
            titleTranslationsJson: JSON.stringify(SLOT_TITLE_TRANSLATIONS['slot-teatime']),
            slotType: 'meal',
            fillMode: 'fixed',
            fixedSymbolId: 'sym-coffee-break',
            dutyId: null,
            targetClientIdsJson: '[]',
            subStepsJson: '[]',
          })
          .run();
      } else {
        db.update(templateSlotsTable)
          .set({ fillMode: 'fixed' })
          .where(eq(templateSlotsTable.id, 'slot-teatime'))
          .run();
      }

      const dutyKitchenSlot = db
        .select()
        .from(templateSlotsTable)
        .where(eq(templateSlotsTable.id, 'slot-duty-kitchen'))
        .get();

      if (!dutyKitchenSlot) {
        db.insert(templateSlotsTable)
          .values({
            id: 'slot-duty-kitchen',
            templateId: DEFAULT_TEMPLATE_ID,
            section: 'plan_info',
            sortOrder: 1,
            startTime: null,
            endTime: null,
            timeLabel: null,
            title: 'Küchendienst',
            titleTranslationsJson: JSON.stringify(SLOT_TITLE_TRANSLATIONS['slot-duty-kitchen']),
            slotType: 'duty',
            fillMode: 'prompt_daily',
            fixedSymbolId: 'sym-kitchen-duty',
            dutyId: DEFAULT_DUTY_ID,
            targetClientIdsJson: '[]',
            subStepsJson: '[]',
          })
          .run();
      }

      const dayInfoSlot = db
        .select()
        .from(templateSlotsTable)
        .where(eq(templateSlotsTable.id, 'slot-day-info'))
        .get();

      if (!dayInfoSlot) {
        db.insert(templateSlotsTable)
          .values({
            id: 'slot-day-info',
            templateId: DEFAULT_TEMPLATE_ID,
            section: 'plan_info',
            sortOrder: 2,
            startTime: null,
            endTime: null,
            timeLabel: null,
            title: 'Tagesinfo',
            titleTranslationsJson: JSON.stringify(SLOT_TITLE_TRANSLATIONS['slot-day-info']),
            slotType: 'simple_symbol',
            fillMode: 'prompt_daily',
            fixedSymbolId: null,
            dutyId: null,
            targetClientIdsJson: '[]',
            subStepsJson: '[]',
          })
          .run();
      }

      // Backfill missing title translations on seeded tpl-basic slots
      for (const [slotId, trans] of Object.entries(SLOT_TITLE_TRANSLATIONS)) {
        if (slotId.startsWith('slot-wk-')) continue;
        const row = db
          .select()
          .from(templateSlotsTable)
          .where(eq(templateSlotsTable.id, slotId))
          .get();
        if (row && (!row.titleTranslationsJson || row.titleTranslationsJson === '{}')) {
          db.update(templateSlotsTable)
            .set({ titleTranslationsJson: JSON.stringify(trans) })
            .where(eq(templateSlotsTable.id, slotId))
            .run();
        }
      }

      const existingGroupView = db
        .select()
        .from(templateViewsTable)
        .where(eq(templateViewsTable.id, DEFAULT_VIEW_ID))
        .get();
      if (!existingGroupView) {
        db.insert(templateViewsTable)
          .values({
            id: DEFAULT_VIEW_ID,
            templateId: DEFAULT_TEMPLATE_ID,
            name: 'Speisesaal (Gruppenansicht)',
            viewType: 'group_overview',
            targetClientId: null,
            isDefault: true,
            configJson: JSON.stringify(DEFAULT_GROUP_VIEW_CONFIG),
          })
          .run();
      } else {
        try {
          const parsed = JSON.parse(existingGroupView.configJson) as Record<string, unknown>;
          if (!('chronologyWindowMode' in parsed)) {
            db.update(templateViewsTable)
              .set({
                name:
                  existingGroupView.name === 'Gesamt-Gruppenansicht'
                    ? 'Speisesaal (Gruppenansicht)'
                    : existingGroupView.name,
                configJson: JSON.stringify(DEFAULT_GROUP_VIEW_CONFIG),
              })
              .where(eq(templateViewsTable.id, DEFAULT_VIEW_ID))
              .run();
          }
        } catch {
          db.update(templateViewsTable)
            .set({ configJson: JSON.stringify(DEFAULT_GROUP_VIEW_CONFIG) })
            .where(eq(templateViewsTable.id, DEFAULT_VIEW_ID))
            .run();
        }
      }

      const existingClientView = db
        .select()
        .from(templateViewsTable)
        .where(eq(templateViewsTable.id, DEFAULT_CLIENT_VIEW_ID))
        .get();
      if (!existingClientView) {
        db.insert(templateViewsTable)
          .values({
            id: DEFAULT_CLIENT_VIEW_ID,
            templateId: DEFAULT_TEMPLATE_ID,
            name: 'Klienten-Zimmer (Einzelansicht)',
            viewType: 'single_client',
            targetClientId: null,
            isDefault: false,
            configJson: JSON.stringify(DEFAULT_CLIENT_VIEW_CONFIG),
          })
          .run();
      }

      const assign1 = db
        .select()
        .from(displayViewAssignmentsTable)
        .where(eq(displayViewAssignmentsTable.displayId, DEFAULT_DISPLAY_ID))
        .get();
      if (!assign1) {
        db.insert(displayViewAssignmentsTable)
          .values({
            id: 'assign-default-1',
            displayId: DEFAULT_DISPLAY_ID,
            templateId: DEFAULT_TEMPLATE_ID,
            viewId: DEFAULT_VIEW_ID,
            targetClientId: null,
            showSubStepsOverride: null,
          })
          .run();
      }

      const assign2 = db
        .select()
        .from(displayViewAssignmentsTable)
        .where(eq(displayViewAssignmentsTable.displayId, DEFAULT_CLIENT_DISPLAY_ID))
        .get();
      if (!assign2) {
        db.insert(displayViewAssignmentsTable)
          .values({
            id: 'assign-default-2',
            displayId: DEFAULT_CLIENT_DISPLAY_ID,
            templateId: DEFAULT_TEMPLATE_ID,
            viewId: DEFAULT_CLIENT_VIEW_ID,
            targetClientId: null,
            showSubStepsOverride: null,
          })
          .run();
      }
    }
  }

  // 5. Seed second starter template (Wochenende) once via app_meta guard
  if (!getMeta(db, 'seeded_phase4_weekend')) {
    const existingWeekend = db
      .select()
      .from(templatesTable)
      .where(eq(templatesTable.id, WEEKEND_TEMPLATE_ID))
      .get();

    if (!existingWeekend) {
      db.insert(templatesTable)
        .values({
          id: WEEKEND_TEMPLATE_ID,
          name: 'Wochenende',
          description:
            'Entspannter Wochenend-Ablauf mit spätem Frühstück, Ausflug und Kaffee & Kuchen',
          enableSpecialAppointments: true,
        })
        .run();

      const weekendSubSteps = DEFAULT_LUNCH_SUB_STEPS.map((st) => ({
        ...st,
        id: st.id.replace('sub-lunch-', 'sub-wk-lunch-'),
      }));

      const weekendSlots = [
        {
          id: 'slot-wk-morning',
          templateId: WEEKEND_TEMPLATE_ID,
          section: 'chronology',
          sortOrder: 1,
          startTime: '09:00',
          endTime: '10:00',
          timeLabel: 'Morgen',
          title: 'Frühstück',
          titleTranslationsJson: JSON.stringify(SLOT_TITLE_TRANSLATIONS['slot-wk-morning']),
          slotType: 'meal',
          fillMode: 'fixed',
          fixedSymbolId: 'sym-breakfast',
          dutyId: null,
          targetClientIdsJson: '[]',
          subStepsJson: '[]',
        },
        {
          id: 'slot-wk-forenoon',
          templateId: WEEKEND_TEMPLATE_ID,
          section: 'chronology',
          sortOrder: 2,
          startTime: '10:30',
          endTime: '12:00',
          timeLabel: 'Vormittag',
          title: 'Vormittags-Programm',
          titleTranslationsJson: JSON.stringify(SLOT_TITLE_TRANSLATIONS['slot-wk-forenoon']),
          slotType: 'activity_group',
          fillMode: 'prompt_daily',
          fixedSymbolId: null,
          dutyId: null,
          targetClientIdsJson: '[]',
          subStepsJson: '[]',
        },
        {
          id: 'slot-wk-lunch',
          templateId: WEEKEND_TEMPLATE_ID,
          section: 'chronology',
          sortOrder: 3,
          startTime: '12:30',
          endTime: '13:30',
          timeLabel: 'Mittag',
          title: 'Mittagessen',
          titleTranslationsJson: JSON.stringify(SLOT_TITLE_TRANSLATIONS['slot-wk-lunch']),
          slotType: 'meal',
          fillMode: 'prompt_daily',
          fixedSymbolId: 'sym-lunch',
          dutyId: null,
          targetClientIdsJson: '[]',
          subStepsJson: JSON.stringify(weekendSubSteps),
        },
        {
          id: 'slot-wk-afternoon',
          templateId: WEEKEND_TEMPLATE_ID,
          section: 'chronology',
          sortOrder: 4,
          startTime: '14:30',
          endTime: '16:30',
          timeLabel: 'Nachmittag',
          title: 'Wochenend-Ausflug',
          titleTranslationsJson: JSON.stringify(SLOT_TITLE_TRANSLATIONS['slot-wk-afternoon']),
          slotType: 'activity_group_alt',
          fillMode: 'prompt_daily',
          fixedSymbolId: null,
          dutyId: null,
          targetClientIdsJson: '[]',
          subStepsJson: '[]',
        },
        {
          id: 'slot-wk-teatime',
          templateId: WEEKEND_TEMPLATE_ID,
          section: 'chronology',
          sortOrder: 5,
          startTime: '16:30',
          endTime: '17:00',
          timeLabel: 'Nachmittag',
          title: 'Kaffee & Kuchen',
          titleTranslationsJson: JSON.stringify(SLOT_TITLE_TRANSLATIONS['slot-wk-teatime']),
          slotType: 'meal',
          fillMode: 'fixed',
          fixedSymbolId: 'sym-coffee-break',
          dutyId: null,
          targetClientIdsJson: '[]',
          subStepsJson: '[]',
        },
        {
          id: 'slot-wk-duty',
          templateId: WEEKEND_TEMPLATE_ID,
          section: 'plan_info',
          sortOrder: 1,
          startTime: null,
          endTime: null,
          timeLabel: null,
          title: 'Küchendienst',
          titleTranslationsJson: JSON.stringify(SLOT_TITLE_TRANSLATIONS['slot-wk-duty']),
          slotType: 'duty',
          fillMode: 'prompt_daily',
          fixedSymbolId: 'sym-kitchen-duty',
          dutyId: DEFAULT_DUTY_ID,
          targetClientIdsJson: '[]',
          subStepsJson: '[]',
        },
        {
          id: 'slot-wk-info',
          templateId: WEEKEND_TEMPLATE_ID,
          section: 'plan_info',
          sortOrder: 2,
          startTime: null,
          endTime: null,
          timeLabel: null,
          title: 'Tagesinfo',
          titleTranslationsJson: JSON.stringify(SLOT_TITLE_TRANSLATIONS['slot-wk-info']),
          slotType: 'simple_symbol',
          fillMode: 'prompt_daily',
          fixedSymbolId: null,
          dutyId: null,
          targetClientIdsJson: '[]',
          subStepsJson: '[]',
        },
      ];

      for (const s of weekendSlots) {
        db.insert(templateSlotsTable).values(s).run();
      }
    }

    setMeta(db, 'seeded_phase4_weekend', '1');
  }
}
