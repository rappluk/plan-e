import {
  buildTemplateSlotContextKey,
  BUILT_IN_VIEW_PRESETS,
  DEFAULT_DUTY_PICKER_CATEGORY,
  getDefaultSlotPickerCategory,
  getDefaultViewConfig,
  SPECIAL_APPOINTMENTS_SLOT_KEY,
  type AssociationCard,
  type PortableDutySpec,
  type PortableSlot,
  type PortableTemplateFile,
  type PortableTemplateView,
  type SlotSection,
  type SlotType,
  type TemplateViewConfig,
} from '@plan-e/shared';
import { and, asc, eq } from 'drizzle-orm';
import crypto from 'node:crypto';
import { mapDutyRow } from '../services/dutyService.js';
import { mapSymbolRow, safeJsonParse } from '../services/repository.js';
import { upsertSymbolUsageStat } from '../services/symbolService.js';
import {
  resolveSymbolRef,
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
  savedViewsTable,
  symbolLibrariesTable,
  symbolsTable,
  symbolUsageHistoryTable,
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
        type: 'meal',
        fillMode: 'fixed',
        symbol: 'Frühstück',
        pickerCategory: null,
        tags: ['morning', 'meal'],
      },
      {
        id: 'slot-forenoon',
        title: 'Vormittags-Angebot',
        titleTranslations: SLOT_TITLE_TRANSLATIONS['slot-forenoon'],
        startTime: '10:00',
        endTime: '12:00',
        type: 'activity',
        fillMode: 'prompt_daily',
        allowAlternative: false,
        tags: ['morning', 'activity'],
      },
      {
        id: 'slot-lunch',
        title: 'Mittagessen',
        titleTranslations: SLOT_TITLE_TRANSLATIONS['slot-lunch'],
        startTime: '12:30',
        endTime: '13:30',
        type: 'meal',
        fillMode: 'prompt_daily',
        symbol: 'Mittagessen',
        pickerCategory: null,
        tags: ['midday', 'meal'],
      },
      {
        id: 'slot-afternoon',
        title: 'Nachmittags-Angebot',
        titleTranslations: SLOT_TITLE_TRANSLATIONS['slot-afternoon'],
        startTime: '14:00',
        endTime: '16:00',
        type: 'activity',
        fillMode: 'prompt_daily',
        allowAlternative: true,
        tags: ['afternoon', 'activity'],
      },
      {
        id: 'slot-teatime',
        title: 'Tee-Zeit',
        titleTranslations: SLOT_TITLE_TRANSLATIONS['slot-teatime'],
        startTime: '16:00',
        endTime: '16:30',
        type: 'meal',
        fillMode: 'fixed',
        symbol: 'Tee-Zeit',
        pickerCategory: null,
        tags: ['afternoon', 'meal'],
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
          symbol: 'Küchendienst',
          assigneeCount: 1,
          nameTranslations: KITCHEN_DUTY_TRANSLATIONS,
        },
        tags: ['duty'],
      },
      {
        id: 'slot-day-info',
        title: 'Tagesinfo',
        titleTranslations: SLOT_TITLE_TRANSLATIONS['slot-day-info'],
        type: 'info',
        fillMode: 'prompt_daily',
        tags: ['info'],
      },
    ],
    views: [],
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
        type: 'meal',
        fillMode: 'fixed',
        symbol: 'Frühstück',
        pickerCategory: null,
        tags: ['morning', 'meal'],
      },
      {
        id: 'slot-wk-forenoon',
        title: 'Vormittags-Programm',
        titleTranslations: SLOT_TITLE_TRANSLATIONS['slot-wk-forenoon'],
        startTime: '10:30',
        endTime: '12:00',
        type: 'activity',
        fillMode: 'prompt_daily',
        allowAlternative: false,
        tags: ['morning', 'activity'],
      },
      {
        id: 'slot-wk-lunch',
        title: 'Mittagessen',
        titleTranslations: SLOT_TITLE_TRANSLATIONS['slot-wk-lunch'],
        startTime: '12:30',
        endTime: '13:30',
        type: 'meal',
        fillMode: 'prompt_daily',
        symbol: 'Mittagessen',
        pickerCategory: null,
        tags: ['midday', 'meal'],
      },
      {
        id: 'slot-wk-afternoon',
        title: 'Wochenend-Ausflug',
        titleTranslations: SLOT_TITLE_TRANSLATIONS['slot-wk-afternoon'],
        startTime: '14:30',
        endTime: '16:30',
        type: 'activity',
        fillMode: 'prompt_daily',
        allowAlternative: true,
        tags: ['afternoon', 'activity'],
      },
      {
        id: 'slot-wk-teatime',
        title: 'Kaffee & Kuchen',
        titleTranslations: SLOT_TITLE_TRANSLATIONS['slot-wk-teatime'],
        startTime: '16:30',
        endTime: '17:00',
        type: 'meal',
        fillMode: 'fixed',
        symbol: 'Tee-Zeit',
        pickerCategory: null,
        tags: ['afternoon', 'meal'],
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
          symbol: 'Küchendienst',
          assigneeCount: 1,
          nameTranslations: KITCHEN_DUTY_TRANSLATIONS,
        },
        tags: ['duty'],
      },
      {
        id: 'slot-wk-info',
        title: 'Tagesinfo',
        titleTranslations: SLOT_TITLE_TRANSLATIONS['slot-wk-info'],
        type: 'info',
        fillMode: 'prompt_daily',
        tags: ['info'],
      },
    ],
    views: [],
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
            ...(duty.pickerCategory !== DEFAULT_DUTY_PICKER_CATEGORY
              ? { pickerCategory: duty.pickerCategory }
              : {}),
            assigneeCount: duty.assigneeCount,
            ...(Object.keys(duty.nameTranslations).length > 0
              ? { nameTranslations: duty.nameTranslations }
              : {}),
            ...(duty.description ? { description: duty.description } : {}),
          };
        }
      }

      const defaultPickerCategory = getDefaultSlotPickerCategory(type);
      const slotPickerCategory =
        s.pickerCategory !== null && s.pickerCategory !== undefined
          ? s.pickerCategory
          : defaultPickerCategory;

      return {
        id: s.id,
        title: s.title,
        ...(Object.keys(titleTranslations).length > 0 ? { titleTranslations } : {}),
        ...(s.section === 'chronology' && s.startTime ? { startTime: s.startTime } : {}),
        ...(s.section === 'chronology' && s.endTime ? { endTime: s.endTime } : {}),
        type,
        fillMode: s.fillMode === 'fixed' ? 'fixed' : 'prompt_daily',
        ...(type === 'activity' && allowAlternative ? { allowAlternative: true } : {}),
        ...(symbolRef && !(type === 'duty' && dutySpec) ? { symbol: symbolRef } : {}),
        ...(dutySpec ? { duty: dutySpec } : {}),
        ...(s.wizardHint?.trim() ? { wizardHint: s.wizardHint.trim() } : {}),
        ...(slotPickerCategory !== defaultPickerCategory
          ? { pickerCategory: slotPickerCategory }
          : {}),
        ...(type === 'activity' && s.alternativePickerCategory
          ? { alternativePickerCategory: s.alternativePickerCategory }
          : {}),
        tags: [],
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
            showCardLabels: rawCfg.showCardLabels ?? defaults.showCardLabels,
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
      ...(tpl.specialAppointmentsPickerCategory
        ? { specialAppointmentsPickerCategory: tpl.specialAppointmentsPickerCategory }
        : {}),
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

export interface EnsureBootstrapOptions {
  seedStarterSavedViews?: boolean;
}

export function ensureBootstrapData(
  db: AppDb,
  templateFileStore: TemplateFileStore,
  options?: EnsureBootstrapOptions
): void {
  // 1. One-time removal of legacy built-in placeholder library (`lib-builtin`)
  if (!getMeta(db, 'remove_builtin_lib_v1')) {
    db.delete(symbolsTable).where(eq(symbolsTable.libraryId, 'lib-builtin')).run();
    db.delete(symbolLibrariesTable).where(eq(symbolLibrariesTable.id, 'lib-builtin')).run();
    setMeta(db, 'remove_builtin_lib_v1', '1');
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
        symbolId: resolveSymbolRef('Küchendienst', db)?.id ?? null,
        pickerCategory: DEFAULT_DUTY_PICKER_CATEGORY,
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

  // 6. One-time backfill of symbol_usage_history and template->slot stats from existing published daily_plans
  if (!getMeta(db, 'symbol_usage_history_backfill_v1')) {
    const existingPlans = db
      .select()
      .from(dailyPlansTable)
      .where(eq(dailyPlansTable.status, 'published'))
      .all();

    if (existingPlans.length > 0) {
      const existingSymbolIds = new Set(
        db
          .select({ id: symbolsTable.id })
          .from(symbolsTable)
          .all()
          .map((s) => s.id)
      );
      const globalCounts = new Map<string, { count: number; lastUsedAt: string }>();
      const slotCounts = new Map<string, { count: number; lastUsedAt: string }>();

      for (const plan of existingPlans) {
        const slotEntries = safeJsonParse<Record<string, AssociationCard[]>>(
          plan.slotEntriesJson,
          {}
        );
        const specialAppointments = safeJsonParse<AssociationCard[]>(
          plan.specialAppointmentsJson,
          []
        );
        const usedAt = plan.updatedAt || `${plan.date}T12:00:00.000Z`;
        const pairs = new Map<string, { slotId: string; symbolId: string }>();

        const collect = (slotId: string, cards: AssociationCard[]) => {
          for (const card of cards) {
            for (const symRef of card.symbols) {
              if (!symRef.symbolId || !existingSymbolIds.has(symRef.symbolId)) continue;
              const key = `${slotId}\0${symRef.symbolId}`;
              if (!pairs.has(key)) {
                pairs.set(key, { slotId, symbolId: symRef.symbolId });
              }
            }
          }
        };

        for (const [slotId, cards] of Object.entries(slotEntries)) {
          collect(slotId, cards);
        }
        collect(SPECIAL_APPOINTMENTS_SLOT_KEY, specialAppointments);

        for (const { slotId, symbolId } of pairs.values()) {
          const existingHist = db
            .select({ id: symbolUsageHistoryTable.id })
            .from(symbolUsageHistoryTable)
            .where(
              and(
                eq(symbolUsageHistoryTable.planDate, plan.date),
                eq(symbolUsageHistoryTable.templateId, plan.templateId),
                eq(symbolUsageHistoryTable.slotId, slotId),
                eq(symbolUsageHistoryTable.symbolId, symbolId)
              )
            )
            .get();

          if (!existingHist) {
            db.insert(symbolUsageHistoryTable)
              .values({
                id: `uh-${crypto.randomUUID().slice(0, 10)}`,
                symbolId,
                templateId: plan.templateId,
                slotId,
                planDate: plan.date,
                usedAt,
              })
              .run();

            upsertSymbolUsageStat(
              db,
              symbolId,
              buildTemplateSlotContextKey(plan.templateId, slotId),
              usedAt
            );
          }

          const gPrev = globalCounts.get(symbolId);
          globalCounts.set(symbolId, {
            count: (gPrev?.count ?? 0) + 1,
            lastUsedAt: gPrev && gPrev.lastUsedAt > usedAt ? gPrev.lastUsedAt : usedAt,
          });

          const slotKey = `${symbolId}\0slot:${slotId}`;
          const sPrev = slotCounts.get(slotKey);
          slotCounts.set(slotKey, {
            count: (sPrev?.count ?? 0) + 1,
            lastUsedAt: sPrev && sPrev.lastUsedAt > usedAt ? sPrev.lastUsedAt : usedAt,
          });
        }
      }

      for (const [symbolId, info] of globalCounts.entries()) {
        upsertSymbolUsageStat(db, symbolId, 'global', info.lastUsedAt, info.count, 'min');
      }
      for (const [key, info] of slotCounts.entries()) {
        const [symbolId, contextKey] = key.split('\0');
        upsertSymbolUsageStat(db, symbolId, contextKey, info.lastUsedAt, info.count, 'min');
      }
    }

    setMeta(db, 'symbol_usage_history_backfill_v1', '1');
  }

  // 7. Seed 3 editable starter facility views in saved_views on fresh bootstrap when explicitly enabled
  if (options?.seedStarterSavedViews && !getMeta(db, 'seeded_starter_saved_views_v1')) {
    const existingSavedViews = db.select({ id: savedViewsTable.id }).from(savedViewsTable).limit(1).all();
    if (existingSavedViews.length === 0) {
      const nowIso = new Date().toISOString();
      const starterIds = ['group_overview', 'single_client', 'current_item_focus'];
      for (const presetId of starterIds) {
        const preset = BUILT_IN_VIEW_PRESETS.find((p) => p.id === presetId);
        if (!preset) continue;
        db.insert(savedViewsTable)
          .values({
            id: `sv-starter-${presetId}`,
            name: preset.name,
            description: preset.description,
            viewType: preset.viewType,
            configJson: JSON.stringify(preset.config),
            createdAt: nowIso,
            updatedAt: nowIso,
          })
          .run();
      }
    }
    setMeta(db, 'seeded_starter_saved_views_v1', '1');
  }

  // 8. One-time migration ensuring every physical display links to an Ansicht in saved_views
  // (eliminating display-bound "Individuelle Display-Ansicht" states on live instances)
  if (options?.seedStarterSavedViews && !getMeta(db, 'link_displays_to_saved_views_v1')) {
    const allSaved = db.select().from(savedViewsTable).all();
    const unlinkedDisplays = db.select().from(displaysTable).all().filter((d) => !d.linkedViewId);
    const nowIso = new Date().toISOString();

    for (const disp of unlinkedDisplays) {
      let parsedConfig: Record<string, unknown> = {};
      try {
        parsedConfig = JSON.parse(disp.viewConfigJson || '{}') as Record<string, unknown>;
      } catch {
        parsedConfig = {};
      }
      const hasCustomComposition = Boolean(parsedConfig.composition);
      const matchingStarter = allSaved.find((sv) => sv.id === `sv-starter-${disp.viewType}`);
      const matchingByType = matchingStarter ?? allSaved.find((sv) => sv.viewType === disp.viewType);

      if (matchingByType && !hasCustomComposition) {
        db.update(displaysTable)
          .set({ linkedViewId: matchingByType.id })
          .where(eq(displaysTable.id, disp.id))
          .run();
      } else {
        const promotedId = `sv-from-${disp.id}`;
        const existingPromoted = allSaved.find((sv) => sv.id === promotedId);
        if (!existingPromoted) {
          const newRow = {
            id: promotedId,
            name: disp.name,
            description: '',
            viewType: disp.viewType,
            configJson: disp.viewConfigJson || '{}',
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          db.insert(savedViewsTable).values(newRow).run();
          allSaved.push(newRow);
        }
        db.update(displaysTable)
          .set({ linkedViewId: promotedId })
          .where(eq(displaysTable.id, disp.id))
          .run();
      }
    }
    setMeta(db, 'link_displays_to_saved_views_v1', '1');
  }
}
