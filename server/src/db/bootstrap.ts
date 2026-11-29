import type { TemplateSlotSubStep } from '@plan-e/shared';
import { eq } from 'drizzle-orm';
import { BUILTIN_LIBRARY_ID, BUILTIN_SYMBOLS } from '../assets/builtinSymbols.js';
import type { AppDb } from './index.js';
import {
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
export const DEFAULT_TEMPLATE_ID = 'tpl-basic';
export const DEFAULT_VIEW_ID = 'view-basic-group';
export const DEFAULT_CLIENT_VIEW_ID = 'view-basic-client';
export const DEFAULT_DUTY_ID = 'duty-kitchen';

export const DEFAULT_LUNCH_SUB_STEPS: TemplateSlotSubStep[] = [
  {
    id: 'sub-lunch-wash',
    symbolId: 'sym-wash-hands',
    label: 'Hände waschen',
    targetClientIds: [],
  },
  {
    id: 'sub-lunch-table',
    symbolId: 'sym-set-table',
    label: 'Tisch decken',
    targetClientIds: [],
  },
  {
    id: 'sub-lunch-pray',
    symbolId: 'sym-pray',
    label: 'Beten',
    targetClientIds: [],
  },
  {
    id: 'sub-lunch-eat',
    symbolId: 'sym-eat-meal',
    label: 'Essen',
    durationLabel: '10 Min.',
    attachDailyFood: true,
    targetClientIds: [],
  },
];

const DEFAULT_GROUP_VIEW_CONFIG = {
  includedSections: ['chronology', 'plan_info'],
  showNowIndicator: true,
  colorMode: 'weekday',
  chronologyWindowMode: 'current_and_next',
  showSubSteps: false,
  layoutMode: 'tv_landscape',
};

const DEFAULT_CLIENT_VIEW_CONFIG = {
  includedSections: ['chronology', 'plan_info'],
  showNowIndicator: true,
  colorMode: 'weekday',
  chronologyWindowMode: 'full',
  showSubSteps: true,
  layoutMode: 'tablet_portrait',
};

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
      if (Object.keys(updates).length > 0) {
        db.update(symbolsTable)
          .set(updates)
          .where(eq(symbolsTable.id, sym.id))
          .run();
      }
    }
  }

  // 2. Ensure default displays exist (/display/disp-1 Lunch Room TV & /display/disp-2 Client Room Tablet)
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
        activeOverrideViewId: null,
      })
      .run();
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
        symbolId: 'sym-kitchen-duty',
        assigneeCount: 1,
        excludedClientIdsJson: '[]',
      })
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
            slotType: 'simple_symbol',
            fillMode: 'prompt_daily',
            fixedSymbolId: null,
            dutyId: null,
            targetClientIdsJson: '[]',
            subStepsJson: '[]',
          })
          .run();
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
}
