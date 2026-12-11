import {
  getDefaultViewConfig,
  type PortableDutySpec,
  type PortableSlot,
  type PortableTemplateFile,
  type PortableTemplateView,
  type SlotSection,
  type SlotType,
  type TemplateViewConfig,
} from '@plan-e/shared';
import { asc, eq } from 'drizzle-orm';
import { BUILTIN_LIBRARY_ID, BUILTIN_SYMBOLS } from '../assets/builtinSymbols.js';
import { mapDutyRow } from '../services/dutyService.js';
import { mapSymbolRow, safeJsonParse } from '../services/repository.js';
import {
  slugifyTemplateId,
  symbolIdToPortableRef,
  TEMPLATE_SCHEMA_REF,
  type TemplateFileStore,
} from '../services/templateFileStore.js';
import type { AppDb } from './index.js';
import {
  appMetaTable,
  dailyPlansTable,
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
export const DEFAULT_TEMPLATE_ID = 'basis-tagesplan';
export const WEEKEND_TEMPLATE_ID = 'wochenende';
export const DEFAULT_VIEW_ID = 'view-basic-group';
export const DEFAULT_CLIENT_VIEW_ID = 'view-basic-client';
export const DEFAULT_FOCUS_VIEW_ID = 'view-basic-focus';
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

function buildStarterViews(prefix: string): PortableTemplateView[] {
  return [
    {
      id: prefix === 'basic' ? DEFAULT_VIEW_ID : `view-${prefix}-group`,
      name: 'Speisesaal-TV',
      viewType: 'group_overview',
      isDefault: true,
      config: DEFAULT_GROUP_VIEW_CONFIG,
    },
    {
      id: prefix === 'basic' ? DEFAULT_CLIENT_VIEW_ID : `view-${prefix}-client`,
      name: 'Klienten-Tablet',
      viewType: 'single_client',
      config: DEFAULT_CLIENT_VIEW_CONFIG,
    },
    {
      id: prefix === 'basic' ? DEFAULT_FOCUS_VIEW_ID : `view-${prefix}-focus`,
      name: 'Aktivitätsraum-Fokus',
      viewType: 'current_item_focus',
      config: DEFAULT_FOCUS_VIEW_CONFIG,
    },
  ];
}

function buildStarterBasicTemplateFile(): PortableTemplateFile {
  return {
    $schema: TEMPLATE_SCHEMA_REF,
    format: 'plan-e-template-v2',
    name: 'Basis-Tagesplan',
    description:
      'Standard-Tagesablauf mit Mahlzeiten, Angeboten (inkl. Alternative), Diensten und Besonderen Terminen',
    enableSpecialAppointments: true,
    chronology: [
      {
        id: 'slot-morning',
        title: 'Frühstück',
        titleTranslations: SLOT_TITLE_TRANSLATIONS['slot-morning'],
        startTime: '08:30',
        endTime: '09:30',
        timeLabel: 'Morgen',
        type: 'meal',
        fillMode: 'fixed',
        symbol: 'meal:breakfast',
      },
      {
        id: 'slot-forenoon',
        title: 'Vormittags-Angebot',
        titleTranslations: SLOT_TITLE_TRANSLATIONS['slot-forenoon'],
        startTime: '10:00',
        endTime: '12:00',
        timeLabel: 'Vormittag',
        type: 'activity',
        fillMode: 'prompt_daily',
        allowAlternative: false,
      },
      {
        id: 'slot-lunch',
        title: 'Mittagessen',
        titleTranslations: SLOT_TITLE_TRANSLATIONS['slot-lunch'],
        startTime: '12:30',
        endTime: '13:30',
        timeLabel: 'Mittag',
        type: 'meal',
        fillMode: 'prompt_daily',
        symbol: 'meal:lunch',
      },
      {
        id: 'slot-afternoon',
        title: 'Nachmittags-Angebot',
        titleTranslations: SLOT_TITLE_TRANSLATIONS['slot-afternoon'],
        startTime: '14:00',
        endTime: '16:00',
        timeLabel: 'Nachmittag',
        type: 'activity',
        fillMode: 'prompt_daily',
        allowAlternative: true,
      },
      {
        id: 'slot-teatime',
        title: 'Tee-Zeit',
        titleTranslations: SLOT_TITLE_TRANSLATIONS['slot-teatime'],
        startTime: '16:00',
        endTime: '16:30',
        timeLabel: 'Nachmittag',
        type: 'meal',
        fillMode: 'fixed',
        symbol: 'meal:teatime',
      },
    ],
    planInfo: [
      {
        id: 'slot-duty-kitchen',
        title: 'Küchendienst',
        titleTranslations: SLOT_TITLE_TRANSLATIONS['slot-duty-kitchen'],
        type: 'duty',
        fillMode: 'prompt_daily',
        duty: {
          name: 'Küchendienst',
          symbol: 'duty:kitchen',
          assigneeCount: 1,
          nameTranslations: KITCHEN_DUTY_TRANSLATIONS,
        },
      },
      {
        id: 'slot-day-info',
        title: 'Tagesinfo',
        titleTranslations: SLOT_TITLE_TRANSLATIONS['slot-day-info'],
        type: 'info',
        fillMode: 'prompt_daily',
      },
    ],
    views: buildStarterViews('basic'),
  };
}

function buildStarterWeekendTemplateFile(): PortableTemplateFile {
  return {
    $schema: TEMPLATE_SCHEMA_REF,
    format: 'plan-e-template-v2',
    name: 'Wochenende',
    description:
      'Entspannter Wochenend-Ablauf mit spätem Frühstück, Ausflug und Kaffee & Kuchen',
    enableSpecialAppointments: true,
    chronology: [
      {
        id: 'slot-wk-morning',
        title: 'Frühstück',
        titleTranslations: SLOT_TITLE_TRANSLATIONS['slot-wk-morning'],
        startTime: '09:00',
        endTime: '10:00',
        timeLabel: 'Morgen',
        type: 'meal',
        fillMode: 'fixed',
        symbol: 'meal:breakfast',
      },
      {
        id: 'slot-wk-forenoon',
        title: 'Vormittags-Programm',
        titleTranslations: SLOT_TITLE_TRANSLATIONS['slot-wk-forenoon'],
        startTime: '10:30',
        endTime: '12:00',
        timeLabel: 'Vormittag',
        type: 'activity',
        fillMode: 'prompt_daily',
        allowAlternative: false,
      },
      {
        id: 'slot-wk-lunch',
        title: 'Mittagessen',
        titleTranslations: SLOT_TITLE_TRANSLATIONS['slot-wk-lunch'],
        startTime: '12:30',
        endTime: '13:30',
        timeLabel: 'Mittag',
        type: 'meal',
        fillMode: 'prompt_daily',
        symbol: 'meal:lunch',
      },
      {
        id: 'slot-wk-afternoon',
        title: 'Wochenend-Ausflug',
        titleTranslations: SLOT_TITLE_TRANSLATIONS['slot-wk-afternoon'],
        startTime: '14:30',
        endTime: '16:30',
        timeLabel: 'Nachmittag',
        type: 'activity',
        fillMode: 'prompt_daily',
        allowAlternative: true,
      },
      {
        id: 'slot-wk-teatime',
        title: 'Kaffee & Kuchen',
        titleTranslations: SLOT_TITLE_TRANSLATIONS['slot-wk-teatime'],
        startTime: '16:30',
        endTime: '17:00',
        timeLabel: 'Nachmittag',
        type: 'meal',
        fillMode: 'fixed',
        symbol: 'meal:teatime',
      },
    ],
    planInfo: [
      {
        id: 'slot-wk-duty',
        title: 'Küchendienst',
        titleTranslations: SLOT_TITLE_TRANSLATIONS['slot-wk-duty'],
        type: 'duty',
        fillMode: 'prompt_daily',
        duty: {
          name: 'Küchendienst',
          symbol: 'duty:kitchen',
          assigneeCount: 1,
          nameTranslations: KITCHEN_DUTY_TRANSLATIONS,
        },
      },
      {
        id: 'slot-wk-info',
        title: 'Tagesinfo',
        titleTranslations: SLOT_TITLE_TRANSLATIONS['slot-wk-info'],
        type: 'info',
        fillMode: 'prompt_daily',
      },
    ],
    views: buildStarterViews('wk'),
  };
}

function mapLegacySlotType(legacyType: string): {
  type: SlotType;
  allowAlternative: boolean;
} {
  switch (legacyType) {
    case 'activity_group_alt':
      return { type: 'activity', allowAlternative: true };
    case 'symbol_person_assoc':
    case 'activity_group':
    case 'activity':
      return { type: 'activity', allowAlternative: false };
    case 'simple_symbol':
    case 'info':
      return { type: 'info', allowAlternative: false };
    case 'meal':
      return { type: 'meal', allowAlternative: false };
    case 'duty':
      return { type: 'duty', allowAlternative: false };
    default:
      return { type: 'info', allowAlternative: false };
  }
}

function migrateLegacySqliteTemplates(db: AppDb, templateFileStore: TemplateFileStore): void {
  const legacyTemplates = db.select().from(templatesTable).all();
  if (legacyTemplates.length === 0) return;

  const allSlots = db
    .select()
    .from(templateSlotsTable)
    .orderBy(asc(templateSlotsTable.sortOrder))
    .all();
  const allViews = db.select().from(templateViewsTable).all();
  const symbolsById = new Map(
    db.select().from(symbolsTable).all().map(mapSymbolRow).map((s) => [s.id, s])
  );
  const dutiesById = new Map(
    db.select().from(dutiesTable).all().map(mapDutyRow).map((d) => [d.id, d])
  );

  const usedSlugs = new Set<string>();
  const idMap = new Map<string, string>();

  for (const tpl of legacyTemplates) {
    let slug: string;
    if (tpl.id === 'tpl-basic' && !usedSlugs.has(DEFAULT_TEMPLATE_ID)) {
      slug = DEFAULT_TEMPLATE_ID;
    } else if (tpl.id === 'tpl-weekend' && !usedSlugs.has(WEEKEND_TEMPLATE_ID)) {
      slug = WEEKEND_TEMPLATE_ID;
    } else {
      slug = slugifyTemplateId(tpl.name, usedSlugs);
    }
    usedSlugs.add(slug);
    idMap.set(tpl.id, slug);

    const tplSlots = allSlots.filter(
      (s) => s.templateId === tpl.id && s.section !== 'sub_chronology'
    );

    const toPortableSlot = (s: typeof templateSlotsTable.$inferSelect): PortableSlot => {
      const { type, allowAlternative } = mapLegacySlotType(s.slotType);
      const titleTranslations = safeJsonParse<Record<string, string>>(
        s.titleTranslationsJson,
        {}
      );
      const symbolRef = symbolIdToPortableRef(s.fixedSymbolId, symbolsById);

      let dutySpec: PortableDutySpec | undefined;
      if (type === 'duty' && s.dutyId) {
        const duty = dutiesById.get(s.dutyId);
        if (duty) {
          const dutySymRef = symbolIdToPortableRef(duty.symbolId, symbolsById);
          dutySpec = {
            name: duty.name,
            ...(dutySymRef ? { symbol: dutySymRef } : {}),
            assigneeCount: duty.assigneeCount,
            ...(Object.keys(duty.nameTranslations).length > 0
              ? { nameTranslations: duty.nameTranslations }
              : {}),
            ...(duty.description ? { description: duty.description } : {}),
          };
        }
      }

      return {
        id: s.id,
        title: s.title,
        ...(Object.keys(titleTranslations).length > 0 ? { titleTranslations } : {}),
        ...(s.section === 'chronology' && s.startTime ? { startTime: s.startTime } : {}),
        ...(s.section === 'chronology' && s.endTime ? { endTime: s.endTime } : {}),
        ...(s.section === 'chronology' && s.timeLabel ? { timeLabel: s.timeLabel } : {}),
        type,
        fillMode: s.fillMode === 'fixed' ? 'fixed' : 'prompt_daily',
        ...(type === 'activity' && allowAlternative ? { allowAlternative: true } : {}),
        ...(symbolRef && !(type === 'duty' && dutySpec) ? { symbol: symbolRef } : {}),
        ...(dutySpec ? { duty: dutySpec } : {}),
        ...(s.wizardHint?.trim() ? { wizardHint: s.wizardHint.trim() } : {}),
      };
    };

    const chronology = tplSlots
      .filter((s) => s.section === 'chronology')
      .map(toPortableSlot);
    const planInfo = tplSlots
      .filter((s) => s.section === 'plan_info')
      .map(toPortableSlot);

    const tplViews: PortableTemplateView[] = allViews
      .filter((v) => v.templateId === tpl.id)
      .map((v) => {
        const vt = (
          ['group_overview', 'single_client', 'current_item_focus', 'custom_sections'].includes(
            v.viewType
          )
            ? v.viewType
            : 'group_overview'
        ) as PortableTemplateView['viewType'];
        const defaults = getDefaultViewConfig(vt);
        const rawCfg = safeJsonParse<Partial<TemplateViewConfig>>(v.configJson, {});
        const filteredSections = (rawCfg.includedSections ?? defaults.includedSections).filter(
          (sec): sec is SlotSection => sec === 'chronology' || sec === 'plan_info'
        );
        return {
          id: v.id,
          name: v.name,
          viewType: vt,
          ...(v.isDefault ? { isDefault: true } : {}),
          config: {
            includedSections:
              filteredSections.length > 0 ? filteredSections : defaults.includedSections,
            includedSlotIds: rawCfg.includedSlotIds ?? defaults.includedSlotIds,
            focusSlotId: rawCfg.focusSlotId ?? defaults.focusSlotId,
            showNowIndicator: rawCfg.showNowIndicator ?? defaults.showNowIndicator,
            colorMode: rawCfg.colorMode ?? defaults.colorMode,
            chronologyWindowMode:
              rawCfg.chronologyWindowMode ?? defaults.chronologyWindowMode,
            layoutMode: rawCfg.layoutMode ?? defaults.layoutMode,
          },
        };
      });

    templateFileStore.writeRawTemplateFile(slug, {
      $schema: TEMPLATE_SCHEMA_REF,
      format: 'plan-e-template-v2',
      name: tpl.name,
      description: tpl.description,
      enableSpecialAppointments: tpl.enableSpecialAppointments,
      chronology,
      planInfo,
      views: tplViews,
    });
  }

  for (const [oldId, newSlug] of idMap.entries()) {
    if (oldId === newSlug) continue;
    db.update(dailyPlansTable)
      .set({ templateId: newSlug })
      .where(eq(dailyPlansTable.templateId, oldId))
      .run();
    db.update(displayViewAssignmentsTable)
      .set({ templateId: newSlug })
      .where(eq(displayViewAssignmentsTable.templateId, oldId))
      .run();
  }
}

export function ensureBootstrapData(
  db: AppDb,
  templateFileStore: TemplateFileStore
): void {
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

  // 2. Ensure default displays exist (/display/disp-1 Speisesaal TV, /display/disp-2 Klienten-Tablet, /display/disp-3 Aktivitätsraum-Tablet)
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

  // 4. Ensure portable JSON templates exist in templatesDir
  if (templateFileStore.listTemplateIds().length === 0) {
    const legacyRows = db.select().from(templatesTable).limit(1).all();
    if (legacyRows.length > 0) {
      migrateLegacySqliteTemplates(db, templateFileStore);
    } else {
      templateFileStore.writeRawTemplateFile(
        DEFAULT_TEMPLATE_ID,
        buildStarterBasicTemplateFile()
      );
      templateFileStore.writeRawTemplateFile(
        WEEKEND_TEMPLATE_ID,
        buildStarterWeekendTemplateFile()
      );
    }
  }

  // 5. Ensure display 1/2/3 have valid assignments matching basis-tagesplan.json once
  if (
    !getMeta(db, 'seeded_v2_display_assignments') &&
    templateFileStore.hasTemplate(DEFAULT_TEMPLATE_ID)
  ) {
    const availableViewIds = new Set(
      templateFileStore.getViewsForTemplate(DEFAULT_TEMPLATE_ID).map((v) => v.id)
    );
    const seedAssignments = [
      { id: 'assign-default-1', displayId: DEFAULT_DISPLAY_ID, viewId: DEFAULT_VIEW_ID },
      {
        id: 'assign-default-2',
        displayId: DEFAULT_CLIENT_DISPLAY_ID,
        viewId: DEFAULT_CLIENT_VIEW_ID,
      },
      {
        id: 'assign-default-3',
        displayId: DEFAULT_FOCUS_DISPLAY_ID,
        viewId: DEFAULT_FOCUS_VIEW_ID,
      },
    ];

    for (const item of seedAssignments) {
      if (!availableViewIds.has(item.viewId)) continue;
      const dispExists = db
        .select({ id: displaysTable.id })
        .from(displaysTable)
        .where(eq(displaysTable.id, item.displayId))
        .get();
      if (!dispExists) continue;

      const existingAssign = db
        .select()
        .from(displayViewAssignmentsTable)
        .where(eq(displayViewAssignmentsTable.displayId, item.displayId))
        .get();
      if (!existingAssign) {
        db.insert(displayViewAssignmentsTable)
          .values({
            id: item.id,
            displayId: item.displayId,
            templateId: DEFAULT_TEMPLATE_ID,
            viewId: item.viewId,
            targetClientId: null,
          })
          .run();
      }
    }
    setMeta(db, 'seeded_v2_display_assignments', '1');
  }
}
