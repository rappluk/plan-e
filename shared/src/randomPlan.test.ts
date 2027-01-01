import { describe, expect, it } from 'vitest';
import {
  getClientSlotAppointmentState,
  hasClientEndedDayBeforeSlot,
} from './appointmentOverlap.js';
import { buildRandomizedDailyPlan } from './randomPlan.js';
import {
  SaveDailyPlanInputSchema,
  type Duty,
  type Person,
  type SymbolItem,
  type Template,
} from './schemas.js';

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function makePerson(id: string, name: string, role: 'staff' | 'client'): Person {
  return {
    id,
    name,
    role,
    photoUrl: null,
    colorHex: role === 'staff' ? '#059669' : '#2563eb',
    presenceMode: 'regular',
    regularWeekdays: null,
    plannedAbsences: [],
    validForDate: null,
    createdAt: '2026-11-01T00:00:00.000Z',
  };
}

function makeSymbol(
  id: string,
  label: string,
  category: string
): SymbolItem {
  return {
    id,
    libraryId: 'lib-test',
    label,
    imageUrl: `/media/uploads/test/${id}.webp`,
    category,
    subcategory: null,
    categoryPaths: [],
    validForDate: null,
    tags: [],
    synonyms: [],
    translations: {},
    customProps: {},
  };
}

const SAMPLE_SYMBOLS: SymbolItem[] = [
  makeSymbol('sym-breakfast', 'Frühstück', 'meals'),
  makeSymbol('sym-lunch', 'Mittagessen', 'meals'),
  makeSymbol('sym-coffee-break', 'Tee-Zeit', 'meals'),
  makeSymbol('sym-walk', 'Spaziergang', 'activities'),
  makeSymbol('sym-games', 'Gesellschaftsspiele', 'activities'),
  makeSymbol('sym-music', 'Musik & Singen', 'activities'),
  makeSymbol('sym-crafts', 'Basteln & Malen', 'activities'),
  makeSymbol('sym-food-pasta', 'Nudeln', 'food'),
  makeSymbol('sym-food-soup', 'Suppe', 'food'),
  makeSymbol('sym-food-salad', 'Salat', 'food'),
  makeSymbol('sym-kitchen-duty', 'Küchendienst', 'duties'),
  makeSymbol('sym-physio', 'Physiotherapie', 'therapy'),
  makeSymbol('sym-brush-teeth', 'Zähneputzen', 'hygiene'),
];

const SAMPLE_STAFF: Person[] = [
  makePerson('staff-1', 'Anna', 'staff'),
  makePerson('staff-2', 'Ben', 'staff'),
  makePerson('staff-3', 'Clara', 'staff'),
  makePerson('staff-4', 'David', 'staff'),
];

const SAMPLE_CLIENTS: Person[] = [
  makePerson('client-1', 'Eva', 'client'),
  makePerson('client-2', 'Felix', 'client'),
  makePerson('client-3', 'Greta', 'client'),
  makePerson('client-4', 'Hannes', 'client'),
  makePerson('client-5', 'Ida', 'client'),
  makePerson('client-6', 'Jonas', 'client'),
];

const SAMPLE_DUTIES: Duty[] = [
  {
    id: 'duty-kitchen',
    name: 'Küchendienst',
    nameTranslations: {},
    description: null,
    symbolId: 'sym-kitchen-duty',
    pickerCategory: 'duties',
    assigneeCount: 2,
    excludedClientIds: ['client-2', 'client-3'],
  },
];

const BASIC_TEMPLATE: Template = {
  id: 'tpl-basic',
  name: 'Basis-Tagesplan',
  description: 'Standard',
  enableSpecialAppointments: true,
  specialAppointmentsPickerCategory: null,
  slots: [
    {
      id: 'slot-morning',
      templateId: 'tpl-basic',
      section: 'chronology',
      sortOrder: 1,
      startTime: '08:30',
      endTime: '09:30',
      title: 'Frühstück',
      slotType: 'meal',
      fillMode: 'fixed',
      allowAlternative: false,
      fixedSymbolId: 'sym-breakfast',
      dutyId: null,
      pickerCategory: null,
      alternativePickerCategory: null,
      tags: [],
    },
    {
      id: 'slot-forenoon',
      templateId: 'tpl-basic',
      section: 'chronology',
      sortOrder: 2,
      startTime: '10:00',
      endTime: '12:00',
      title: 'Vormittags-Angebot',
      slotType: 'activity',
      fillMode: 'prompt_daily',
      allowAlternative: false,
      fixedSymbolId: null,
      dutyId: null,
      pickerCategory: null,
      alternativePickerCategory: null,
      tags: [],
    },
    {
      id: 'slot-lunch',
      templateId: 'tpl-basic',
      section: 'chronology',
      sortOrder: 3,
      startTime: '12:30',
      endTime: '13:30',
      title: 'Mittagessen',
      slotType: 'meal',
      fillMode: 'prompt_daily',
      allowAlternative: false,
      fixedSymbolId: 'sym-lunch',
      dutyId: null,
      pickerCategory: null,
      alternativePickerCategory: null,
      tags: [],
    },
    {
      id: 'slot-afternoon',
      templateId: 'tpl-basic',
      section: 'chronology',
      sortOrder: 4,
      startTime: '14:00',
      endTime: '16:00',
      title: 'Nachmittags-Angebot',
      slotType: 'activity',
      fillMode: 'prompt_daily',
      allowAlternative: true,
      fixedSymbolId: null,
      dutyId: null,
      pickerCategory: null,
      alternativePickerCategory: null,
      tags: [],
    },
    {
      id: 'slot-teatime',
      templateId: 'tpl-basic',
      section: 'chronology',
      sortOrder: 5,
      startTime: '16:00',
      endTime: '16:30',
      title: 'Tee-Zeit',
      slotType: 'meal',
      fillMode: 'fixed',
      allowAlternative: false,
      fixedSymbolId: 'sym-coffee-break',
      dutyId: null,
      pickerCategory: null,
      alternativePickerCategory: null,
      tags: [],
    },
    {
      id: 'slot-duty-kitchen',
      templateId: 'tpl-basic',
      section: 'plan_info',
      sortOrder: 1,
      startTime: null,
      endTime: null,
      title: 'Küchendienst',
      slotType: 'duty',
      fillMode: 'prompt_daily',
      allowAlternative: false,
      fixedSymbolId: 'sym-kitchen-duty',
      dutyId: 'duty-kitchen',
      pickerCategory: null,
      alternativePickerCategory: null,
      tags: [],
    },
    {
      id: 'slot-day-info',
      templateId: 'tpl-basic',
      section: 'plan_info',
      sortOrder: 2,
      startTime: null,
      endTime: null,
      title: 'Tagesinfo',
      slotType: 'info',
      fillMode: 'prompt_daily',
      allowAlternative: false,
      fixedSymbolId: null,
      dutyId: null,
      pickerCategory: null,
      alternativePickerCategory: null,
      tags: [],
    },
  ],
};

describe('buildRandomizedDailyPlan', () => {
  it('produces a valid SaveDailyPlanInput with sensible defaults across all slot types', () => {
    const plan = buildRandomizedDailyPlan({
      templates: [BASIC_TEMPLATE],
      people: [...SAMPLE_STAFF, ...SAMPLE_CLIENTS],
      symbols: SAMPLE_SYMBOLS,
      duties: SAMPLE_DUTIES,
      todayDate: '2026-11-30',
      rng: createSeededRng(42),
    });

    const parsed = SaveDailyPlanInputSchema.parse(plan);
    expect(parsed.status).toBe('published');
    expect(parsed.templateId).toBe('tpl-basic');
    expect(parsed.confirmResetOverrides).toBe(true);
    expect(parsed.presentStaffIds.length).toBeGreaterThanOrEqual(2);
    expect(parsed.presentClientIds.length).toBeGreaterThanOrEqual(4);

    // Fixed meal slot preserves locked primary symbol and has no people
    const breakfastCards = parsed.slotEntries['slot-morning'];
    expect(breakfastCards).toHaveLength(1);
    expect(breakfastCards[0].symbols).toEqual([{ symbolId: 'sym-breakfast', role: 'primary' }]);
    expect(breakfastCards[0].staffIds).toEqual([]);
    expect(breakfastCards[0].clientIds).toEqual([]);

    // Prompt-daily meal slot has locked primary + 1..2 food symbols and no people
    const lunchCards = parsed.slotEntries['slot-lunch'];
    expect(lunchCards).toHaveLength(1);
    expect(lunchCards[0].symbols[0]).toEqual({ symbolId: 'sym-lunch', role: 'primary' });
    const foodRefs = lunchCards[0].symbols.filter((s) => s.role === 'food');
    expect(foodRefs.length).toBeGreaterThanOrEqual(1);
    expect(foodRefs.length).toBeLessThanOrEqual(2);
    expect(lunchCards[0].staffIds).toEqual([]);
    expect(lunchCards[0].clientIds).toEqual([]);

    // activity cards with allowAlternative: false have primary only; allowAlternative: true has both primary and distinct alternative symbols
    const forenoonCards = parsed.slotEntries['slot-forenoon'];
    expect(forenoonCards.length).toBeGreaterThanOrEqual(1);
    for (const card of forenoonCards) {
      expect(card.symbols.find((s) => s.role === 'primary')).toBeDefined();
      expect(card.symbols.find((s) => s.role === 'alternative')).toBeUndefined();
    }

    const afternoonCards = parsed.slotEntries['slot-afternoon'];
    expect(afternoonCards.length).toBeGreaterThanOrEqual(1);
    for (const card of afternoonCards) {
      const primary = card.symbols.find((s) => s.role === 'primary');
      const alt = card.symbols.find((s) => s.role === 'alternative');
      expect(primary).toBeDefined();
      expect(alt).toBeDefined();
      expect(alt?.symbolId).not.toBe(primary?.symbolId);
    }

    // info slot has 1 primary symbol and no people
    const dayInfoCards = parsed.slotEntries['slot-day-info'];
    expect(dayInfoCards).toHaveLength(1);
    expect(dayInfoCards[0].symbols).toHaveLength(1);
    expect(dayInfoCards[0].staffIds).toEqual([]);
    expect(dayInfoCards[0].clientIds).toEqual([]);
  });

  it('keeps the first client present when >= 4 clients exist and maintains sensible attendance counts', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const plan = buildRandomizedDailyPlan({
        templates: [BASIC_TEMPLATE],
        people: [...SAMPLE_STAFF, ...SAMPLE_CLIENTS],
        symbols: SAMPLE_SYMBOLS,
        duties: SAMPLE_DUTIES,
        rng: createSeededRng(seed),
      });
      expect(plan.presentClientIds).toContain('client-1');
      expect(plan.presentStaffIds.length).toBeGreaterThanOrEqual(3);
      expect(plan.presentClientIds.length).toBeGreaterThanOrEqual(
        SAMPLE_CLIENTS.length - 1
      );
    }
  });

  it('respects duty excludedClientIds and assigneeCount', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const plan = buildRandomizedDailyPlan({
        templates: [BASIC_TEMPLATE],
        people: [...SAMPLE_STAFF, ...SAMPLE_CLIENTS],
        symbols: SAMPLE_SYMBOLS,
        duties: SAMPLE_DUTIES,
        rng: createSeededRng(seed),
      });
      const dutyCards = plan.slotEntries['slot-duty-kitchen'];
      expect(dutyCards).toHaveLength(1);
      expect(dutyCards[0].staffIds).toEqual([]);
      expect(dutyCards[0].clientIds).toHaveLength(2);
      expect(dutyCards[0].clientIds).not.toContain('client-2');
      expect(dutyCards[0].clientIds).not.toContain('client-3');
      expect(new Set(dutyCards[0].clientIds).size).toBe(2);
    }
  });

  it('never assigns clients with endsDay or full-slot overlap to affected activity slots', () => {
    const activitySlots = BASIC_TEMPLATE.slots.filter(
      (s) => s.slotType === 'activity'
    );

    for (let seed = 1; seed <= 40; seed++) {
      const plan = buildRandomizedDailyPlan({
        templates: [BASIC_TEMPLATE],
        people: [...SAMPLE_STAFF, ...SAMPLE_CLIENTS],
        symbols: SAMPLE_SYMBOLS,
        duties: SAMPLE_DUTIES,
        rng: createSeededRng(seed),
      });

      for (const slot of activitySlots) {
        const cards = plan.slotEntries[slot.id] ?? [];
        for (const card of cards) {
          for (const cid of card.clientIds) {
            expect(
              hasClientEndedDayBeforeSlot(slot, cid, plan.specialAppointments)
            ).toBe(false);
            expect(
              getClientSlotAppointmentState(slot, cid, plan.specialAppointments)
                .isFullOverlap
            ).toBe(false);
          }
        }
      }
    }
  });

  it('handles edge cases: 0 people, 1 staff / 1 client, custom templateId, and empty templates', () => {
    // 0 people (unseeded DB)
    const emptyPeoplePlan = buildRandomizedDailyPlan({
      templates: [BASIC_TEMPLATE],
      people: [],
      symbols: SAMPLE_SYMBOLS,
      duties: SAMPLE_DUTIES,
      rng: createSeededRng(7),
    });
    expect(SaveDailyPlanInputSchema.parse(emptyPeoplePlan)).toBeDefined();
    expect(emptyPeoplePlan.presentStaffIds).toEqual([]);
    expect(emptyPeoplePlan.presentClientIds).toEqual([]);
    expect(emptyPeoplePlan.specialAppointments).toEqual([]);

    // 1 staff / 1 client
    const tinyPlan = buildRandomizedDailyPlan({
      templates: [BASIC_TEMPLATE],
      people: [SAMPLE_STAFF[0], SAMPLE_CLIENTS[0]],
      symbols: SAMPLE_SYMBOLS,
      duties: SAMPLE_DUTIES,
      rng: createSeededRng(9),
    });
    expect(SaveDailyPlanInputSchema.parse(tinyPlan)).toBeDefined();
    expect(tinyPlan.presentStaffIds).toEqual(['staff-1']);
    expect(tinyPlan.presentClientIds).toEqual(['client-1']);

    // Custom templateId selection
    const weekendTemplate: Template = {
      ...BASIC_TEMPLATE,
      id: 'tpl-weekend',
      name: 'Wochenende',
      enableSpecialAppointments: false,
    };
    const customTplPlan = buildRandomizedDailyPlan({
      templates: [BASIC_TEMPLATE, weekendTemplate],
      people: [...SAMPLE_STAFF, ...SAMPLE_CLIENTS],
      symbols: SAMPLE_SYMBOLS,
      duties: SAMPLE_DUTIES,
      templateId: 'tpl-weekend',
      rng: createSeededRng(11),
    });
    expect(customTplPlan.templateId).toBe('tpl-weekend');
    expect(customTplPlan.specialAppointments).toEqual([]);

    // Empty templates throws
    expect(() =>
      buildRandomizedDailyPlan({
        templates: [],
        people: [...SAMPLE_STAFF, ...SAMPLE_CLIENTS],
        symbols: SAMPLE_SYMBOLS,
        duties: SAMPLE_DUTIES,
      })
    ).toThrow('No templates available to generate a plan');
  });

  it('matches native German ARASAAC categories for meals, food, activities, duties, and appointments', () => {
    const arasaacSymbols: SymbolItem[] = [
      makeSymbol('ar-food-1', 'Nudeln', 'Gastronomie & Speisen'),
      makeSymbol('ar-drink-1', 'Apfelsaft', 'Getränke'),
      makeSymbol('ar-act-1', 'Fußball', 'Bewegung & Sport'),
      makeSymbol('ar-act-2', 'Puzzle', 'Freizeit'),
      makeSymbol('ar-duty-1', 'Abwaschen', 'Kochen & Küche'),
      makeSymbol('ar-appt-1', 'Zahnarzt', 'Medizin & Therapie'),
      makeSymbol('ar-appt-2', 'Zähne putzen', 'Körperpflege'),
      makeSymbol('ar-meal-1', 'Mittagessen', 'Alltagsroutinen'),
    ];
    const dutyNoSym: Duty = {
      id: 'duty-kitchen',
      name: 'Küchendienst',
      nameTranslations: {},
      description: null,
      symbolId: null,
      pickerCategory: null,
      assigneeCount: 1,
      excludedClientIds: [],
    };
    const tplNoFixed: Template = {
      ...BASIC_TEMPLATE,
      slots: BASIC_TEMPLATE.slots.map((s) => ({
        ...s,
        fixedSymbolId: null,
        pickerCategory: null,
      })),
    };

    const plan = buildRandomizedDailyPlan({
      templates: [tplNoFixed],
      people: [...SAMPLE_STAFF, ...SAMPLE_CLIENTS],
      symbols: arasaacSymbols,
      duties: [dutyNoSym],
      rng: createSeededRng(42),
    });

    const symById = new Map(arasaacSymbols.map((s) => [s.id, s]));

    const lunchCards = plan.slotEntries['slot-lunch'] ?? [];
    expect(lunchCards).toHaveLength(1);
    const primaryLunch = symById.get(lunchCards[0].symbols[0].symbolId!);
    expect(primaryLunch?.label).toBe('Mittagessen');
    const foodEntries = lunchCards[0].symbols.filter((s) => s.role === 'food');
    expect(foodEntries.length).toBeGreaterThanOrEqual(1);
    for (const f of foodEntries) {
      expect(['Gastronomie & Speisen', 'Getränke']).toContain(
        symById.get(f.symbolId!)?.category
      );
    }

    const afternoonCards = plan.slotEntries['slot-afternoon'] ?? [];
    expect(afternoonCards.length).toBeGreaterThanOrEqual(1);
    for (const g of afternoonCards) {
      for (const sr of g.symbols) {
        expect(['Bewegung & Sport', 'Freizeit', 'Alltagsroutinen']).toContain(
          symById.get(sr.symbolId!)?.category
        );
      }
    }

    const dutyCards = plan.slotEntries['slot-duty-kitchen'] ?? [];
    expect(dutyCards).toHaveLength(1);
    expect(symById.get(dutyCards[0].symbols[0].symbolId!)?.category).toBe(
      'Kochen & Küche'
    );

    expect(plan.specialAppointments.length).toBeGreaterThanOrEqual(1);
    for (const a of plan.specialAppointments) {
      expect(['Medizin & Therapie', 'Körperpflege']).toContain(
        symById.get(a.symbols[0].symbolId!)?.category
      );
    }
  });
});
