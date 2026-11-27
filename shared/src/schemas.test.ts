import { describe, expect, it } from 'vitest';
import {
  AssociationCardSchema,
  CreatePersonInputSchema,
  LibraryZipManifestSchema,
  ROLE_COLORS,
  SaveDailyPlanInputSchema,
  TimeStringSchema,
  type SymbolItem,
} from './schemas.js';
import { rankSymbolsForPicker } from './symbolRanking.js';

describe('@plan-e/shared schemas', () => {
  it('validates HH:MM time strings strictly', () => {
    expect(TimeStringSchema.safeParse('08:30').success).toBe(true);
    expect(TimeStringSchema.safeParse('23:59').success).toBe(true);
    expect(TimeStringSchema.safeParse('24:00').success).toBe(false);
    expect(TimeStringSchema.safeParse('8:30').success).toBe(false);
  });

  it('validates unified AssociationCard structures', () => {
    const parsed = AssociationCardSchema.safeParse({
      id: 'card-1',
      symbols: [{ symbolId: 'sym-lunch', role: 'primary' }],
      staffIds: ['staff-1'],
      clientIds: ['client-1', 'client-2'],
      startTime: '12:00',
      endTime: '13:00',
      label: 'Gemeinsam kochen',
    });
    expect(parsed.success).toBe(true);
  });

  it('validates SaveDailyPlanInput defaults', () => {
    const parsed = SaveDailyPlanInputSchema.parse({
      templateId: 'tpl-basic',
      presentClientIds: ['c1'],
      presentStaffIds: ['s1'],
      slotEntries: {
        'slot-1': [
          {
            id: 'card-1',
            symbols: [{ symbolId: 'sym-1', role: 'primary' }],
            staffIds: ['s1'],
            clientIds: ['c1'],
          },
        ],
      },
    });
    expect(parsed.status).toBe('published');
    expect(parsed.specialAppointments).toEqual([]);
  });

  it('rejects empty person names', () => {
    expect(CreatePersonInputSchema.safeParse({ name: '   ', role: 'client' }).success).toBe(false);
  });

  it('defines reserved role colors and accepts role-specific person fields', () => {
    expect(ROLE_COLORS.staff).toBe('#059669');
    expect(ROLE_COLORS.client).toBe('#2563eb');
    const staffInput = CreatePersonInputSchema.safeParse({
      name: 'Markus',
      role: 'staff',
      staffRoleTitle: 'Betreuung',
    });
    const clientInput = CreatePersonInputSchema.safeParse({
      name: 'Anna',
      role: 'client',
      clientRoom: 'Zimmer 4',
    });
    expect(staffInput.success).toBe(true);
    expect(clientInput.success).toBe(true);
  });

  it('validates meal AssociationCard with primary symbol and optional food items', () => {
    const parsed = AssociationCardSchema.safeParse({
      id: 'meal-1',
      symbols: [
        { symbolId: 'sym-lunch', role: 'primary' },
        { symbolId: 'sym-food-pasta', role: 'food', customLabel: 'Spaghetti' },
        { symbolId: 'sym-food-salad', role: 'food' },
      ],
      staffIds: [],
      clientIds: [],
    });
    expect(parsed.success).toBe(true);
  });

  it('validates LibraryZipManifestSchema', () => {
    const parsed = LibraryZipManifestSchema.safeParse({
      format: 'plan-e-symbol-library-v1',
      name: 'Ausflüge',
      description: 'Bilder für Ausflüge',
      exportedAt: '2026-11-27T08:00:00.000Z',
      symbols: [
        {
          file: 'images/0-zoo.png',
          label: 'Zoo-Besuch',
          category: 'activities',
          conceptKey: 'activity:zoo',
          tags: ['tiere', 'draußen'],
          synonyms: ['tierpark'],
          translations: { en: 'Zoo Trip' },
          customProps: { indoor: false },
        },
      ],
    });
    expect(parsed.success).toBe(true);
    expect(parsed.data?.symbols[0].conceptKey).toBe('activity:zoo');
  });

  it('ranks symbols by context category, slot/global frequency, and umlaut-folded synonyms', () => {
    const symbols: SymbolItem[] = [
      {
        id: 'sym-lunch',
        libraryId: 'lib-1',
        label: 'Mittagessen',
        imageUrl: '/lunch.svg',
        category: 'meals',
        conceptKey: 'meal:lunch',
        validForDate: null,
        tags: [],
        synonyms: [],
        translations: {},
        customProps: {},
      },
      {
        id: 'sym-walk',
        libraryId: 'lib-1',
        label: 'Spaziergang',
        imageUrl: '/walk.svg',
        category: 'activities',
        conceptKey: 'activity:walk',
        validForDate: null,
        tags: ['draußen'],
        synonyms: ['park'],
        translations: { en: 'Walk' },
        customProps: {},
      },
      {
        id: 'sym-games',
        libraryId: 'lib-1',
        label: 'Gesellschaftsspiele',
        imageUrl: '/games.svg',
        category: 'activities',
        conceptKey: 'activity:games',
        validForDate: null,
        tags: ['drinnen'],
        synonyms: ['brettspiel'],
        translations: { en: 'Board Games' },
        customProps: {},
      },
    ];

    const ranked = rankSymbolsForPicker({
      symbols,
      usageStats: [
        {
          symbolId: 'sym-lunch',
          contextKey: 'global',
          useCount: 5,
          lastUsedAt: '2026-11-26T10:00:00Z',
        },
        {
          symbolId: 'sym-games',
          contextKey: 'slot:slot-afternoon',
          useCount: 2,
          lastUsedAt: '2026-11-26T12:00:00Z',
        },
      ],
      slotId: 'slot-afternoon',
      slotType: 'symbol_person_assoc',
      activeCategory: 'all',
    });

    // Context boosts 'activities' over 'meals'
    expect(ranked.suggestedCategory).toBe('activities');
    expect(ranked.results[0].id).toBe('sym-games');
    expect(ranked.results[2].id).toBe('sym-lunch');
    // slot:slot-afternoon weight (2 * 3 = 6) beats global (5 * 1 = 5)
    expect(ranked.topFrequent[0].id).toBe('sym-games');

    // Umlaut-folded query "draussen" matches "draußen"
    const search = rankSymbolsForPicker({
      symbols,
      usageStats: [],
      query: 'draussen',
    });
    expect(search.results.map((s) => s.id)).toEqual(['sym-walk']);
  });
});
