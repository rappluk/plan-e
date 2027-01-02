import { describe, expect, it } from 'vitest';
import {
  SPECIAL_APPOINTMENTS_SLOT_KEY,
  type SymbolItem,
  type SymbolLibrary,
  type SymbolUsageStat,
} from './schemas.js';
import {
  buildCategoryThemeFromColor,
  resolveCategoryAppearance,
} from './symbolCategories.js';
import {
  TEMPLATE_SLOT_WEIGHT_BONUS,
  applyOptimisticSymbolUsage,
  buildCategoryBranchModel,
  buildCategoryTree,
  buildExpandedCategoryModel,
  buildFrequentCategorySections,
  buildPickerCategoryList,
  buildPickerNeighborhoodModel,
  buildTemplateSlotContextKey,
  inferPreferredCategory,
  normalizeSearchText,
  rankSymbolsForPicker,
  searchAllSymbolsGlobal,
} from './symbolRanking.js';

function makeSym(
  id: string,
  label: string,
  category: string,
  overrides: Partial<SymbolItem> = {}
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
    ...overrides,
  };
}

describe('@plan-e/shared symbolRanking (Phase 4.5)', () => {
  it('exposes TEMPLATE_SLOT_WEIGHT_BONUS = 3 and buildTemplateSlotContextKey', () => {
    expect(TEMPLATE_SLOT_WEIGHT_BONUS).toBe(3);
    expect(buildTemplateSlotContextKey('basis-tagesplan', 'slot-forenoon')).toBe(
      'tpl:basis-tagesplan:slot:slot-forenoon'
    );
    expect(
      buildTemplateSlotContextKey('basis-tagesplan', SPECIAL_APPOINTMENTS_SLOT_KEY)
    ).toBe('tpl:basis-tagesplan:slot:__special_appointments__');
  });

  it('scores symbols with global * 1 + templateSlot * 3 without leaking across templates or double-counting legacy slot keys', () => {
    const symbols: SymbolItem[] = [
      makeSym('sym-global-heavy', 'Allgemein', 'activities'),
      makeSym('sym-morning-fav', 'Spaziergang', 'activities'),
      makeSym('sym-weekend-fav', 'Kino', 'activities'),
    ];

    const usageStats: SymbolUsageStat[] = [
      // sym-global-heavy: 7 global uses -> score 7 in basis-tagesplan/slot-forenoon
      {
        symbolId: 'sym-global-heavy',
        contextKey: 'global',
        useCount: 7,
        lastUsedAt: '2026-12-10T10:00:00Z',
      },
      // sym-morning-fav: 2 global + 2 in basis-tagesplan/slot-forenoon -> 2 + 2*3 = 8
      // Also has legacy slot:slot-forenoon (useCount 5) which MUST NOT be double-counted when templateId is provided!
      {
        symbolId: 'sym-morning-fav',
        contextKey: 'global',
        useCount: 2,
        lastUsedAt: '2026-12-09T10:00:00Z',
      },
      {
        symbolId: 'sym-morning-fav',
        contextKey: 'tpl:basis-tagesplan:slot:slot-forenoon',
        useCount: 2,
        lastUsedAt: '2026-12-09T10:00:00Z',
      },
      {
        symbolId: 'sym-morning-fav',
        contextKey: 'slot:slot-forenoon',
        useCount: 5,
        lastUsedAt: '2026-12-09T10:00:00Z',
      },
      // sym-weekend-fav: 1 global + 4 in wochenende/slot-forenoon -> score 1 in basis-tagesplan, score 13 in wochenende
      {
        symbolId: 'sym-weekend-fav',
        contextKey: 'global',
        useCount: 1,
        lastUsedAt: '2026-12-11T10:00:00Z',
      },
      {
        symbolId: 'sym-weekend-fav',
        contextKey: 'tpl:wochenende:slot:slot-forenoon',
        useCount: 4,
        lastUsedAt: '2026-12-11T10:00:00Z',
      },
      {
        symbolId: 'sym-weekend-fav',
        contextKey: 'slot:slot-forenoon',
        useCount: 4,
        lastUsedAt: '2026-12-11T10:00:00Z',
      },
    ];

    const weekdayExpanded = buildExpandedCategoryModel({
      symbols,
      category: 'activities',
      usageStats,
      templateId: 'basis-tagesplan',
      slotId: 'slot-forenoon',
    });
    expect(weekdayExpanded.allCards.map((s) => s.id)).toEqual([
      'sym-morning-fav', // 2 + 2*3 = 8
      'sym-global-heavy', // 7
      'sym-weekend-fav', // 1
    ]);

    const weekendExpanded = buildExpandedCategoryModel({
      symbols,
      category: 'activities',
      usageStats,
      templateId: 'wochenende',
      slotId: 'slot-forenoon',
    });
    expect(weekendExpanded.allCards.map((s) => s.id)).toEqual([
      'sym-weekend-fav', // 1 + 4*3 = 13
      'sym-global-heavy', // 7
      'sym-morning-fav', // 2
    ]);

    // When templateId is omitted, falls back to legacy slot:<slotId>
    const legacySlotExpanded = buildExpandedCategoryModel({
      symbols,
      category: 'activities',
      usageStats,
      slotId: 'slot-forenoon',
    });
    expect(legacySlotExpanded.allCards.map((s) => s.id)).toEqual([
      'sym-morning-fav', // 2 + 5*3 = 17
      'sym-weekend-fav', // 1 + 4*3 = 13
      'sym-global-heavy', // 7
    ]);
  });

  it('breaks score ties by slot lastUsedAt desc -> global lastUsedAt desc -> German label asc', () => {
    const symbols: SymbolItem[] = [
      makeSym('sym-z', 'Zirkus', 'activities'),
      makeSym('sym-a', 'Ausflug', 'activities'),
      makeSym('sym-slot-old', 'Basteln', 'activities'),
      makeSym('sym-slot-new', 'Malen', 'activities'),
      makeSym('sym-global-newer', 'Kochen', 'activities'),
    ];

    // Give sym-slot-old, sym-slot-new, and sym-global-newer equal score = 4:
    // - sym-slot-new: global 1 + slot 1 (score 4, slotLastUsedAt 2026-12-05)
    // - sym-slot-old: global 1 + slot 1 (score 4, slotLastUsedAt 2026-12-02)
    // - sym-global-newer: global 4 + slot 0 (score 4, slotLastUsedAt '', globalLastUsedAt 2026-12-10)
    // Give sym-z and sym-a equal score = 2, no slot uses, equal globalLastUsedAt -> German localeCompare ('Ausflug' before 'Zirkus')
    const usageStats: SymbolUsageStat[] = [
      {
        symbolId: 'sym-slot-old',
        contextKey: 'global',
        useCount: 1,
        lastUsedAt: '2026-12-02T09:00:00Z',
      },
      {
        symbolId: 'sym-slot-old',
        contextKey: 'tpl:t1:slot:s1',
        useCount: 1,
        lastUsedAt: '2026-12-02T09:00:00Z',
      },
      {
        symbolId: 'sym-slot-new',
        contextKey: 'global',
        useCount: 1,
        lastUsedAt: '2026-12-05T09:00:00Z',
      },
      {
        symbolId: 'sym-slot-new',
        contextKey: 'tpl:t1:slot:s1',
        useCount: 1,
        lastUsedAt: '2026-12-05T09:00:00Z',
      },
      {
        symbolId: 'sym-global-newer',
        contextKey: 'global',
        useCount: 4,
        lastUsedAt: '2026-12-10T09:00:00Z',
      },
      {
        symbolId: 'sym-z',
        contextKey: 'global',
        useCount: 2,
        lastUsedAt: '2026-12-01T08:00:00Z',
      },
      {
        symbolId: 'sym-a',
        contextKey: 'global',
        useCount: 2,
        lastUsedAt: '2026-12-01T08:00:00Z',
      },
    ];

    const model = buildExpandedCategoryModel({
      symbols,
      category: 'activities',
      usageStats,
      templateId: 't1',
      slotId: 's1',
    });

    expect(model.allCards.map((s) => s.id)).toEqual([
      'sym-slot-new',
      'sym-slot-old',
      'sym-global-newer',
      'sym-a',
      'sym-z',
    ]);
  });

  it('applies optimistic symbol usage immutably across global, template-slot, and legacy slot contexts', () => {
    const initial: SymbolUsageStat[] = [
      {
        symbolId: 'sym-walk',
        contextKey: 'global',
        useCount: 3,
        lastUsedAt: '2026-12-01T10:00:00.000Z',
      },
      {
        symbolId: 'sym-other',
        contextKey: 'global',
        useCount: 1,
        lastUsedAt: '2026-12-01T09:00:00.000Z',
      },
    ];

    const updated = applyOptimisticSymbolUsage(initial, {
      symbolId: 'sym-walk',
      templateId: 'basis-tagesplan',
      slotId: 'slot-forenoon',
      nowIso: '2026-12-12T08:30:00.000Z',
    });

    // Does not mutate input
    expect(initial).toHaveLength(2);
    expect(initial[0].useCount).toBe(3);

    expect(updated).toEqual([
      {
        symbolId: 'sym-walk',
        contextKey: 'global',
        useCount: 4,
        lastUsedAt: '2026-12-12T08:30:00.000Z',
      },
      {
        symbolId: 'sym-other',
        contextKey: 'global',
        useCount: 1,
        lastUsedAt: '2026-12-01T09:00:00.000Z',
      },
      {
        symbolId: 'sym-walk',
        contextKey: 'tpl:basis-tagesplan:slot:slot-forenoon',
        useCount: 1,
        lastUsedAt: '2026-12-12T08:30:00.000Z',
      },
      {
        symbolId: 'sym-walk',
        contextKey: 'slot:slot-forenoon',
        useCount: 1,
        lastUsedAt: '2026-12-12T08:30:00.000Z',
      },
    ]);

    // Second pick increments existing template-slot and legacy slot rows instead of duplicating
    const twice = applyOptimisticSymbolUsage(updated, {
      symbolId: 'sym-walk',
      templateId: 'basis-tagesplan',
      slotId: 'slot-forenoon',
      nowIso: '2026-12-12T09:00:00.000Z',
    });
    expect(twice).toHaveLength(4);
    expect(
      twice.find((s) => s.contextKey === 'tpl:basis-tagesplan:slot:slot-forenoon')
        ?.useCount
    ).toBe(2);
    expect(twice.find((s) => s.contextKey === 'slot:slot-forenoon')?.useCount).toBe(2);

    // Global-only pick when templateId/slotId are omitted
    const globalOnly = applyOptimisticSymbolUsage([], {
      symbolId: 'sym-cake',
      nowIso: '2026-12-12T15:00:00.000Z',
    });
    expect(globalOnly).toEqual([
      {
        symbolId: 'sym-cake',
        contextKey: 'global',
        useCount: 1,
        lastUsedAt: '2026-12-12T15:00:00.000Z',
      },
    ]);
  });

  it('builds Neighborhood Overview model with fixed canonical zones, core/peek split, appointments zone option, and dock categories', () => {
    const symbols: SymbolItem[] = [
      // 6 activities
      ...Array.from({ length: 6 }, (_, i) =>
        makeSym(`act-${i + 1}`, `Aktivität ${i + 1}`, 'activities')
      ),
      makeSym('plc-1', 'Garten', 'places'),
      makeSym('plc-2', 'Park', 'places'),
      makeSym('veh-1', 'Bus', 'vehicles'),
      makeSym('thr-1', 'Physiotherapie', 'therapy'),
      makeSym('sch-1', 'Rechnen', 'school'),
      makeSym('app-1', 'Arzttermin', 'appointments'),
      makeSym('fod-1', 'Nudeln', 'food'),
      makeSym('mls-1', 'Mittagessen', 'meals'),
      makeSym('dut-1', 'Küchendienst', 'duties'),
      makeSym('hyg-1', 'Zähneputzen', 'hygiene'),
      makeSym('cus-1', 'Haustiere', 'pets'),
    ];

    const usageStats: SymbolUsageStat[] = [
      {
        symbolId: 'act-5',
        contextKey: 'tpl:basis-tagesplan:slot:slot-afternoon',
        useCount: 3,
        lastUsedAt: '2026-12-12T10:00:00Z',
      },
    ];

    const standard = buildPickerNeighborhoodModel({
      symbols,
      usageStats,
      templateId: 'basis-tagesplan',
      slotId: 'slot-afternoon',
      coreCount: 3,
      peekCount: 2,
    });

    expect(standard.zones.map((z) => z.category)).toEqual([
      'activities',
      'places',
      'vehicles',
      'therapy',
      'school',
    ]);
    expect(standard.zones[0].totalCount).toBe(6);
    expect(standard.zones[0].coreCards.map((c) => c.id)).toEqual([
      'act-5',
      'act-1',
      'act-2',
    ]);
    expect(standard.zones[0].peekCards.map((c) => c.id)).toEqual(['act-3', 'act-4']);
    expect(standard.dockCategories).toEqual([
      { category: 'appointments', totalCount: 1 },
      { category: 'food', totalCount: 1 },
      { category: 'meals', totalCount: 1 },
      { category: 'duties', totalCount: 1 },
      { category: 'hygiene', totalCount: 1 },
      { category: 'pets', totalCount: 1 },
    ]);

    // With includeAppointmentsZone: true -> 6 canonical zones, appointments omitted from dock
    const withAppointments = buildPickerNeighborhoodModel({
      symbols,
      usageStats,
      includeAppointmentsZone: true,
    });
    expect(withAppointments.zones.map((z) => z.category)).toEqual([
      'activities',
      'places',
      'vehicles',
      'therapy',
      'school',
      'appointments',
    ]);
    expect(
      withAppointments.dockCategories.some((d) => d.category === 'appointments')
    ).toBe(false);
  });

  it('backfills empty canonical Neighborhood zones with remaining non-empty categories and never emits blank zones', () => {
    // Only activities, therapy, food, and duties exist (places, vehicles, school are empty)
    const sparseSymbols: SymbolItem[] = [
      makeSym('act-1', 'Spaziergang', 'activities'),
      makeSym('thr-1', 'Ergotherapie', 'therapy'),
      makeSym('fod-1', 'Brot', 'food'),
      makeSym('dut-1', 'Küchendienst', 'duties'),
    ];

    const sparseModel = buildPickerNeighborhoodModel({
      symbols: sparseSymbols,
      usageStats: [],
    });

    // activities stays at index 0, food & duties backfill places & vehicles, therapy stays after them, school omitted because no more categories remain
    expect(sparseModel.zones.map((z) => z.category)).toEqual([
      'activities',
      'food',
      'duties',
      'therapy',
    ]);
    expect(sparseModel.zones.every((z) => z.totalCount > 0)).toBe(true);
    expect(sparseModel.dockCategories).toEqual([]);

    // Empty library -> 0 zones, 0 dock categories
    expect(
      buildPickerNeighborhoodModel({ symbols: [], usageStats: [] })
    ).toEqual({ zones: [], dockCategories: [] });
  });

  it('builds Expanded Category model with nested subcategory sub-islands and direct cards', () => {
    const symbols: SymbolItem[] = [
      makeSym('act-walk', 'Spaziergang', 'activities', {
        subcategory: 'Draußen & Bewegung',
      }),
      makeSym('act-ball', 'Ballspiele', 'activities', {
        subcategory: 'Draußen & Bewegung',
      }),
      makeSym('act-garden', 'Garten', 'activities', {
        subcategory: 'Draußen & Bewegung',
      }),
      makeSym('act-music', 'Musik & Singen', 'activities', {
        subcategory: 'Kreativ & Musik',
      }),
      makeSym('act-crafts', 'Basteln & Malen', 'activities', {
        subcategory: 'Kreativ & Musik',
      }),
      makeSym('act-games', 'Gesellschaftsspiele', 'activities', {
        subcategory: null,
      }),
      makeSym('act-party', 'Geburtstag feiern', 'activities', {
        subcategory: '   ',
      }),
      makeSym('food-pasta', 'Nudeln', 'food', { subcategory: 'Speisen' }),
    ];

    const usageStats: SymbolUsageStat[] = [
      {
        symbolId: 'act-crafts',
        contextKey: 'tpl:basis-tagesplan:slot:slot-afternoon',
        useCount: 3,
        lastUsedAt: '2026-12-12T14:00:00Z',
      },
      {
        symbolId: 'act-walk',
        contextKey: 'global',
        useCount: 2,
        lastUsedAt: '2026-12-11T10:00:00Z',
      },
    ];

    const expanded = buildExpandedCategoryModel({
      symbols,
      category: 'activities',
      usageStats,
      templateId: 'basis-tagesplan',
      slotId: 'slot-afternoon',
      subIslandPreviewCount: 2,
    });

    expect(expanded.category).toBe('activities');
    expect(expanded.totalCount).toBe(7);
    // Kreativ & Musik rises first because act-crafts has score 9 vs Draußen & Bewegung top score 2
    expect(expanded.subcategories.map((sub) => sub.name)).toEqual([
      'Kreativ & Musik',
      'Draußen & Bewegung',
    ]);
    expect(expanded.subcategories[0].previewCards.map((c) => c.id)).toEqual([
      'act-crafts',
      'act-music',
    ]);
    expect(expanded.subcategories[1].totalCount).toBe(3);
    expect(expanded.subcategories[1].previewCards).toHaveLength(2);
    expect(expanded.subcategories[1].allCards).toHaveLength(3);
    expect(expanded.directCards.map((c) => c.id)).toEqual([
      'act-party',
      'act-games',
    ]);
  });

  it('searches globally across labels, subcategories, tags, synonyms, active-language translations, and localized category labels with German umlaut folding', () => {
    const symbols: SymbolItem[] = [
      makeSym('sym-bakery', 'Bäckerei', 'places', {
        subcategory: 'Ausflüge & Umgebung',
        tags: ['brötchen', 'einkaufen'],
        synonyms: ['konditorei'],
        translations: { en: 'Bakery', tr: 'Fırın' },
      }),
      makeSym('sym-kitchen', 'Küche', 'places', {
        subcategory: 'In der Einrichtung',
        tags: ['kochen'],
        translations: { en: 'Kitchen', fr: 'Cuisine' },
      }),
      makeSym('sym-bus', 'Linienbus', 'vehicles', {
        tags: ['öpnv', 'fahren'],
        synonyms: ['stadtbus'],
        translations: { en: 'Public Bus' },
      }),
      makeSym('sym-minibus', 'Kleinbus', 'vehicles', {
        tags: ['ausflug', 'fahren'],
        translations: { en: 'Minibus' },
      }),
      makeSym('sym-walk', 'Spaziergang', 'activities', {
        subcategory: 'Draußen & Bewegung',
        tags: ['frische luft'],
      }),
      makeSym('sym-width', 'Breite', 'activities', {
        translations: { en: 'Width', pl: 'Szerokość' },
      }),
    ];

    const categoryLabels: Record<string, string> = {
      places: 'Orte',
      vehicles: 'Fahrzeuge',
      activities: 'Aktivitäten',
    };

    const usageStats: SymbolUsageStat[] = [
      {
        symbolId: 'sym-minibus',
        contextKey: 'tpl:wochenende:slot:slot-wk-afternoon',
        useCount: 4,
        lastUsedAt: '2026-12-12T10:00:00Z',
      },
    ];

    // Blank query returns empty array
    expect(
      searchAllSymbolsGlobal({ symbols, usageStats, query: '   ', categoryLabels })
    ).toEqual([]);

    // Umlaut-folded label match: "baeckerei" -> "Bäckerei"
    expect(
      searchAllSymbolsGlobal({
        symbols,
        usageStats,
        query: 'baeckerei',
        categoryLabels,
      }).map((s) => s.id)
    ).toEqual(['sym-bakery']);

    // Umlaut-folded subcategory match: "ausfluege" -> "Ausflüge & Umgebung" (plus tag "ausflug" not matching plural "ausfluege")
    expect(
      searchAllSymbolsGlobal({
        symbols,
        usageStats,
        query: 'ausfluege',
        categoryLabels,
      }).map((s) => s.id)
    ).toEqual(['sym-bakery']);

    // Multi-token across subcategory with ampersand: "draussen bewegung" -> "Draußen & Bewegung"
    expect(
      searchAllSymbolsGlobal({
        symbols,
        usageStats,
        query: 'draussen bewegung',
        categoryLabels,
      }).map((s) => s.id)
    ).toEqual(['sym-walk']);

    // Multi-token across localized category label + umlaut-folded label: "orte kueche" -> "Küche"
    expect(
      searchAllSymbolsGlobal({
        symbols,
        usageStats,
        query: 'orte kueche',
        categoryLabels,
      }).map((s) => s.id)
    ).toEqual(['sym-kitchen']);

    // Foreign-language translation must NOT match when active locale is German (default or explicit)
    expect(
      searchAllSymbolsGlobal({
        symbols,
        usageStats,
        query: 'cuisine',
        categoryLabels,
      }).map((s) => s.id)
    ).toEqual([]);
    expect(
      searchAllSymbolsGlobal({
        symbols,
        usageStats,
        query: 'cuisine',
        categoryLabels,
        lang: 'de',
      }).map((s) => s.id)
    ).toEqual([]);
    // Foreign-language translation DOES match when its language is active
    expect(
      searchAllSymbolsGlobal({
        symbols,
        usageStats,
        query: 'cuisine',
        categoryLabels,
        lang: 'fr',
      }).map((s) => s.id)
    ).toEqual(['sym-kitchen']);

    // Polish "Szerokość" must NOT match "zero" when locale is German
    expect(
      searchAllSymbolsGlobal({
        symbols,
        usageStats,
        query: 'zero',
        categoryLabels,
        lang: 'de',
      }).map((s) => s.id)
    ).toEqual([]);
    // Polish "Szerokość" DOES match "zero" when locale is Polish
    expect(
      searchAllSymbolsGlobal({
        symbols,
        usageStats,
        query: 'zero',
        categoryLabels,
        lang: 'pl',
      }).map((s) => s.id)
    ).toEqual(['sym-width']);
    // English "Width" matches when locale is English (including regional tags like en-GB)
    expect(
      searchAllSymbolsGlobal({
        symbols,
        usageStats,
        query: 'width',
        categoryLabels,
        lang: 'en-GB',
      }).map((s) => s.id)
    ).toEqual(['sym-width']);

    // Localized category label search ("Fahrzeuge") returns all vehicles ordered by template->slot usage score
    expect(
      searchAllSymbolsGlobal({
        symbols,
        usageStats,
        templateId: 'wochenende',
        slotId: 'slot-wk-afternoon',
        query: 'Fahrzeuge',
        categoryLabels,
      }).map((s) => s.id)
    ).toEqual(['sym-minibus', 'sym-bus']);
  });

  it('preserves backward-compatible exports normalizeSearchText, inferPreferredCategory, and rankSymbolsForPicker', () => {
    expect(normalizeSearchText('  Äpfel & Öl für Übung / Straße  ')).toBe(
      'aepfel & oel fuer uebung / strasse'
    );
    expect(inferPreferredCategory('meal')).toBe('food');
    expect(inferPreferredCategory('duty')).toBe('duties');
    expect(inferPreferredCategory('activity')).toBe('activities');
    expect(inferPreferredCategory('info')).toBeUndefined();
    expect(inferPreferredCategory('meal', 'meals')).toBe('meals');

    const symbols = [
      makeSym('s1', 'Wasser', 'food', { subcategory: 'Getränke' }),
      makeSym('s2', 'Nudeln', 'food', { subcategory: 'Speisen' }),
    ];
    const res = rankSymbolsForPicker({
      symbols,
      usageStats: [],
      slotType: 'meal',
      query: 'getraenke',
    });
    expect(res.suggestedCategory).toBe('food');
    expect(res.results.map((s) => s.id)).toEqual(['s1']);
  });

  it('orders non-empty categories with KNOWN_SYMBOL_CATEGORIES first followed by sorted custom categories', () => {
    const symbols = [
      makeSym('c1', 'Zoo', 'zoologie'),
      makeSym('c2', 'Acker', 'ausflug_custom'),
      makeSym('p1', 'Park', 'places'),
      makeSym('a1', 'Malen', 'activities'),
      makeSym('a2', 'Basteln', 'activities'),
      makeSym('h1', 'Zähne', 'hygiene'),
    ];

    expect(buildPickerCategoryList(symbols)).toEqual([
      { category: 'activities', count: 2 },
      { category: 'places', count: 1 },
      { category: 'hygiene', count: 1 },
      { category: 'ausflug_custom', count: 1 },
      { category: 'zoologie', count: 1 },
    ]);
  });

  it('orders frequent category sections by slot usage, total score, recency, and canonical fallback', () => {
    const symbols = [
      makeSym('f1', 'Brot', 'food'),
      makeSym('f2', 'Apfel', 'food'),
      makeSym('p1', 'Park', 'places'),
      makeSym('p2', 'Café', 'places'),
      makeSym('a1', 'Malen', 'activities'),
      makeSym('z1', 'Zirkus', 'zoologie'),
      makeSym('c1', 'Basteln', 'ausflug_custom'),
    ];

    const usageStats: SymbolUsageStat[] = [
      // food has heavy global usage (score 10), 0 slot uses
      {
        symbolId: 'f1',
        contextKey: 'global',
        useCount: 10,
        lastUsedAt: '2026-12-10T10:00:00Z',
      },
      // places has slot usage (slotUses 2 -> totalSlotUses 2) -> should rank #1
      {
        symbolId: 'p2',
        contextKey: 'tpl:basis-tagesplan:slot:slot-afternoon',
        useCount: 2,
        lastUsedAt: '2026-12-11T10:00:00Z',
      },
      {
        symbolId: 'p2',
        contextKey: 'global',
        useCount: 2,
        lastUsedAt: '2026-12-11T10:00:00Z',
      },
    ];

    const sections = buildFrequentCategorySections({
      symbols,
      usageStats,
      templateId: 'basis-tagesplan',
      slotId: 'slot-afternoon',
    });

    expect(sections.map((s) => s.category)).toEqual([
      'places', // slot uses > 0
      'food', // global score 10
      'activities', // known category before custom
      'ausflug_custom', // custom alphabetical
      'zoologie',
    ]);
    // Inside places, p2 (used) comes before p1 (unused)
    expect(sections[0].symbols.map((s) => s.id)).toEqual(['p2', 'p1']);
    // Inside food, f1 (used) comes before f2 (unused)
    expect(sections[1].symbols.map((s) => s.id)).toEqual(['f1', 'f2']);
  });

  it('builds category theme from hex color and resolves category appearance by enabled library priority', () => {
    const theme = buildCategoryThemeFromColor('activities', '#e11d48');
    expect(theme.pillBorder).toBe('#e11d48');
    expect(theme.zoneBg).toMatch(/^#[0-9a-f]{6}$/);
    expect(theme.pillText).toMatch(/^#[0-9a-f]{6}$/);

    const symbols = [
      makeSym('a1', 'Spielen', 'activities'),
      makeSym('p1', 'Park', 'places'),
    ];
    const libraries: SymbolLibrary[] = [
      {
        id: 'lib-low',
        name: 'Low',
        description: '',
        enabled: true,
        isBuiltin: false,
        priority: 10,
        categoryMeta: {
          activities: { colorHex: '#111111', imageUrl: '/media/low-act.svg' },
          places: { colorHex: '#222222', imageUrl: null },
        },
      },
      {
        id: 'lib-disabled',
        name: 'Disabled',
        description: '',
        enabled: false,
        isBuiltin: false,
        priority: 999,
        categoryMeta: {
          activities: { colorHex: '#ffffff', imageUrl: '/media/disabled.svg' },
        },
      },
      {
        id: 'lib-high',
        name: 'High',
        description: '',
        enabled: true,
        isBuiltin: false,
        priority: 100,
        categoryMeta: {
          activities: { colorHex: '#0ea5e9', imageUrl: null },
        },
      },
    ];

    const actAppearance = resolveCategoryAppearance('activities', libraries, symbols);
    expect(actAppearance.customColorHex).toBe('#0ea5e9');
    expect(actAppearance.theme.pillBorder).toBe('#0ea5e9');
    expect(actAppearance.customImageUrl).toBe('/media/low-act.svg');
    expect(actAppearance.imageUrl).toBe('/media/low-act.svg');

    const placesAppearance = resolveCategoryAppearance('places', libraries, symbols);
    expect(placesAppearance.customColorHex).toBe('#222222');
    expect(placesAppearance.customImageUrl).toBeNull();
    expect(placesAppearance.imageUrl).toBe('/media/uploads/test/p1.webp');

    const multiCatSym = makeSym('sym-multi', 'Bus', 'Bewegung', {
      categoryPaths: [
        ['Bewegung', 'Verkehr'],
        ['Ort', 'Haltestelle'],
      ],
    });
    const secondaryRootAppearance = resolveCategoryAppearance('Ort', libraries, [multiCatSym]);
    expect(secondaryRootAppearance.imageUrl).toBe('/media/uploads/test/sym-multi.webp');
  });

  it('builds a multi-category arbitrary-depth tree with unique parent counts and deep search', () => {
    const bus = makeSym('sym-bus', 'Bus', 'Bewegung', {
      categoryPaths: [
        ['Bewegung', 'Verkehr'],
        ['Bewegung', 'Verkehr', 'Transportweg', 'Landverkehr'],
        ['Ort', 'Haltestelle'],
      ],
    });
    const train = makeSym('sym-train', 'Zug', 'Bewegung', {
      categoryPaths: [['Bewegung', 'Verkehr', 'Transportweg', 'Schienenverkehr']],
    });
    const apple = makeSym('sym-apple', 'Apfel', 'Ernährung', {
      categoryPaths: [['Ernährung', 'Obst']],
    });

    const tree = buildCategoryTree([bus, train, apple]);
    expect(tree.map((n) => n.name)).toEqual(['Bewegung', 'Ernährung', 'Ort']);

    const bewegung = tree.find((n) => n.name === 'Bewegung')!;
    expect(bewegung.totalCount).toBe(2); // bus counted ONCE despite 2 paths under Bewegung!
    const verkehr = bewegung.children.find((n) => n.name === 'Verkehr')!;
    expect(verkehr.totalCount).toBe(2);
    const transportweg = verkehr.children.find((n) => n.name === 'Transportweg')!;
    expect(transportweg.children.map((c) => c.name)).toEqual([
      'Landverkehr',
      'Schienenverkehr',
    ]);

    const branch = buildCategoryBranchModel({
      symbols: [bus, train, apple],
      path: ['Bewegung', 'Verkehr', 'Transportweg'],
      usageStats: [],
    });
    expect(branch.breadcrumbs).toEqual([
      ['Bewegung'],
      ['Bewegung', 'Verkehr'],
      ['Bewegung', 'Verkehr', 'Transportweg'],
    ]);
    expect(branch.totalCount).toBe(2);
    expect(branch.childNodes.map((c) => c.name)).toEqual([
      'Landverkehr',
      'Schienenverkehr',
    ]);

    const hits = searchAllSymbolsGlobal({
      symbols: [bus, train, apple],
      usageStats: [],
      query: 'haltestelle',
    });
    expect(hits.map((s) => s.id)).toEqual(['sym-bus']);

    const pickerList = buildPickerCategoryList([bus, train, apple]);
    expect(pickerList).toEqual([
      { category: 'Bewegung', count: 2 },
      { category: 'Ernährung', count: 1 },
      { category: 'Ort', count: 1 },
    ]);
  });
});
