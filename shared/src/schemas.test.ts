import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AssociationCardSchema,
  BUILT_IN_VIEW_PRESETS,
  BootstrapPayloadSchema,
  CardSymbolRefSchema,
  CreateDutyInputSchema,
  CreateDisplayInputSchema,
  CreatePersonInputSchema,
  CreateSavedViewInputSchema,
  CreateTemplateInputSchema,
  DisplayRenderPayloadSchema,
  DisplaySchema,
  DutyResolutionActionSchema,
  DutySchema,
  ImportTemplateCommitInputSchema,
  ImportTemplatePreviewInputSchema,
  ImportTemplatePreviewResponseSchema,
  LibraryZipManifestSchema,
  MissingDutyIssueSchema,
  MissingSymbolIssueSchema,
  PortableDutySpecSchema,
  PortableSlotSchema,
  PortableTemplateFileSchema,
  PortableTemplateViewSchema,
  PreviewDisplayPlanInputSchema,
  ROLE_COLORS,
  RecordSymbolUsageInputSchema,
  ResolveTemplateIssuesInputSchema,
  SPECIAL_APPOINTMENTS_SLOT_KEY,
  SaveDailyPlanInputSchema,
  SavedViewPresetSchema,
  SlotSectionSchema,
  SlotTypeSchema,
  StatelessViewPreviewInputSchema,
  SymbolItemSchema,
  SymbolResolutionActionSchema,
  SymbolUsageHistoryEntrySchema,
  TemplateResolutionIssuesSchema,
  TemplateSchema,
  TemplateSlotInputSchema,
  TemplateSlotSchema,
  TemplateViewConfigSchema,
  TemplateViewInputSchema,
  TemplateViewSchema,
  TimeStringSchema,
  UpdateDutyInputSchema,
  UpdateDisplayInputSchema,
  UpdateSavedViewInputSchema,
  UpdateSymbolInputSchema,
  UpdateTemplateInputSchema,
  getDefaultViewConfig,
  isNoteSymbolRef,
  isProjectedNoteSymbol,
  type SymbolItem,
} from './schemas.js';
import {
  CANONICAL_NEIGHBORHOOD_CATEGORIES,
  DEFAULT_DUTY_PICKER_CATEGORY,
  DEFAULT_SPECIAL_APPOINTMENTS_PICKER_CATEGORY,
  KNOWN_SYMBOL_CATEGORIES,
  getCategoryTheme,
  getDefaultSlotPickerCategory,
} from './symbolCategories.js';
import { TEMPLATE_V2_JSON_SCHEMA } from './templateJsonSchema.js';
import { rankSymbolsForPicker } from './symbolRanking.js';
import {
  buildChronologyTimeline,
  classifyAppointmentOverlap,
  getClientDayEndingAppointment,
  getClientSlotAppointmentState,
  hasClientEndedDayBeforeSlot,
} from './appointmentOverlap.js';
import {
  assignClientToCardInSlot,
  assignPersonToNewCardInSlot,
  assignStaffToCardInSlot,
  buildWizardSteps,
  cleanSlotEntriesForPublish,
  cleanSpecialAppointmentsForPublish,
  ensureSlotEntriesForTemplate,
  getInitialWizardStepIndex,
  hasNonDefaultSymbols,
  isActivityPlanningSlot,
  isCardConfiguredForSlot,
  isSlotConfigured,
  pruneEndedClientsFromSlotEntries,
  removePersonFromCardInSlot,
  resolveSlotWizardHint,
  setCardNoteByRole,
  setCardSymbolByRole,
  slotAcceptsPeople,
  sortClientsForDutyPool,
  splitDutyPoolClients,
  syncSlotEntriesForStaffToggle,
} from './wizardSteps.js';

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
          tags: ['tiere', 'draußen'],
          synonyms: ['tierpark'],
          translations: { en: 'Zoo Trip' },
          customProps: { indoor: false },
        },
      ],
    });
    expect(parsed.success).toBe(true);
    expect(parsed.data?.symbols[0].label).toBe('Zoo-Besuch');
  });

  it('ranks symbols by context category, slot/global frequency, and umlaut-folded synonyms', () => {
    const symbols: SymbolItem[] = [
      {
        id: 'sym-lunch',
        libraryId: 'lib-1',
        label: 'Mittagessen',
        imageUrl: '/lunch.svg',
        category: 'meals',
        subcategory: null,
        categoryPaths: [],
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
        subcategory: null,
        categoryPaths: [],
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
        subcategory: null,
        categoryPaths: [],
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
      slotType: 'activity',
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

describe('buildWizardSteps & slotAcceptsPeople', () => {
  const baseSlot = {
    templateId: 'tpl-1',
    startTime: '10:00',
    endTime: '11:00',
    allowAlternative: false,
    fixedSymbolId: null,
    dutyId: null,
    pickerCategory: null,
    alternativePickerCategory: null,
    tags: [],
  };

  it('orders daily-prompted chronology and plan-info slots step by step and skips fixed slots', () => {
    const template = {
      id: 'tpl-1',
      name: 'Standard',
      description: '',
      enableSpecialAppointments: false,
      specialAppointmentsPickerCategory: null,
      slots: [
        {
          ...baseSlot,
          id: 'slot-info-2',
          section: 'plan_info' as const,
          sortOrder: 10,
          startTime: null,
          endTime: null,
          title: 'Küchendienst',
          slotType: 'duty' as const,
          fillMode: 'prompt_daily' as const,
        },
        {
          ...baseSlot,
          id: 'slot-fixed',
          section: 'chronology' as const,
          sortOrder: 1,
          title: 'Morgenkreis (fest)',
          slotType: 'info' as const,
          fillMode: 'fixed' as const,
          fixedSymbolId: 'sym-walk',
        },
        {
          ...baseSlot,
          id: 'slot-chron-2',
          section: 'chronology' as const,
          sortOrder: 3,
          startTime: '12:30',
          endTime: '13:30',
          title: 'Mittagessen',
          slotType: 'meal' as const,
          fillMode: 'prompt_daily' as const,
          fixedSymbolId: 'sym-lunch',
        },
        {
          ...baseSlot,
          id: 'slot-chron-1',
          section: 'chronology' as const,
          sortOrder: 2,
          startTime: '08:30',
          endTime: '09:30',
          title: 'Frühstück',
          slotType: 'meal' as const,
          fillMode: 'prompt_daily' as const,
          fixedSymbolId: 'sym-breakfast',
        },
      ],
    };

    const steps = buildWizardSteps([template], template);
    expect(steps.map((s) => s.id)).toEqual([
      'attendance_staff',
      'attendance_clients',
      'slot:slot-chron-1',
      'slot:slot-chron-2',
      'slot:slot-info-2',
      'review',
    ]);

    const slotSteps = steps.filter((s) => s.kind === 'slot');
    expect(slotSteps.map((s) => `${s.slotStepNumber}/${s.totalSlotSteps}`)).toEqual([
      '1/3',
      '2/3',
      '3/3',
    ]);
  });

  it('places template selection first when multiple templates exist and includes special_appointments when configured', () => {
    const tplA = {
      id: 'tpl-a',
      name: 'Woche',
      description: '',
      enableSpecialAppointments: true,
      specialAppointmentsPickerCategory: null,
      slots: [
        {
          ...baseSlot,
          templateId: 'tpl-a',
          id: 's1',
          section: 'chronology' as const,
          sortOrder: 1,
          title: 'Angebot',
          slotType: 'activity' as const,
          fillMode: 'prompt_daily' as const,
        },
      ],
    };
    const tplB = { ...tplA, id: 'tpl-b', name: 'Wochenende' };

    const steps = buildWizardSteps([tplA, tplB], tplA);
    expect(steps.map((s) => s.id)).toEqual([
      'template',
      'attendance_staff',
      'attendance_clients',
      'special_appointments',
      'slot:s1',
      'review',
    ]);
    expect(steps[getInitialWizardStepIndex(steps, false)].kind).toBe('template');
    expect(steps[getInitialWizardStepIndex(steps, true)].kind).toBe('review');
  });

  it('distinguishes symbol-only slots from person-assigning slots', () => {
    expect(slotAcceptsPeople('meal')).toBe(false);
    expect(slotAcceptsPeople('info')).toBe(false);
    expect(slotAcceptsPeople('activity')).toBe(true);
    expect(slotAcceptsPeople('duty')).toBe(true);
  });

  it('identifies activity slots that prefill staff groups', () => {
    expect(isActivityPlanningSlot('activity')).toBe(true);
    expect(isActivityPlanningSlot('meal')).toBe(false);
    expect(isActivityPlanningSlot('info')).toBe(false);
    expect(isActivityPlanningSlot('duty')).toBe(false);
  });

  it('prefills n groups for present staff on daily activity slots while keeping non-activity slots single', () => {
    let seq = 0;
    const nextId = () => `c-${++seq}`;
    const template = {
      id: 'tpl-1',
      name: 'Basis',
      description: '',
      enableSpecialAppointments: false,
      specialAppointmentsPickerCategory: null,
      slots: [
        {
          ...baseSlot,
          id: 'slot-meal',
          section: 'chronology' as const,
          sortOrder: 1,
          title: 'Frühstück',
          slotType: 'meal' as const,
          fillMode: 'prompt_daily' as const,
          fixedSymbolId: 'sym-breakfast',
        },
        {
          ...baseSlot,
          id: 'slot-assoc',
          section: 'chronology' as const,
          sortOrder: 2,
          title: 'Vormittags-Angebot',
          slotType: 'activity' as const,
          fillMode: 'prompt_daily' as const,
        },
        {
          ...baseSlot,
          id: 'slot-group',
          section: 'chronology' as const,
          sortOrder: 3,
          title: 'Nachmittags-Angebot',
          slotType: 'activity' as const,
          fillMode: 'prompt_daily' as const,
        },
        {
          ...baseSlot,
          id: 'slot-group-alt',
          section: 'chronology' as const,
          sortOrder: 4,
          title: 'Ausflug',
          slotType: 'activity' as const,
          fillMode: 'prompt_daily' as const,
          allowAlternative: true,
        },
        {
          ...baseSlot,
          id: 'slot-duty',
          section: 'plan_info' as const,
          sortOrder: 5,
          title: 'Küchendienst',
          slotType: 'duty' as const,
          fillMode: 'prompt_daily' as const,
        },
        {
          ...baseSlot,
          id: 'slot-fixed-assoc',
          section: 'chronology' as const,
          sortOrder: 6,
          title: 'Fest',
          slotType: 'activity' as const,
          fillMode: 'fixed' as const,
          fixedSymbolId: 'sym-walk',
        },
      ],
    };

    const entries = ensureSlotEntriesForTemplate(
      template,
      {},
      ['s1', 's2', 's3'],
      nextId
    );
    expect(entries['slot-meal']).toHaveLength(1);
    expect(entries['slot-meal'][0].staffIds).toEqual([]);
    expect(entries['slot-duty']).toHaveLength(1);
    expect(entries['slot-fixed-assoc']).toHaveLength(1);
    expect(entries['slot-assoc'].map((c) => c.staffIds)).toEqual([['s1'], ['s2'], ['s3']]);
    expect(entries['slot-group'].map((c) => c.staffIds)).toEqual([['s1'], ['s2'], ['s3']]);
    expect(entries['slot-group-alt'].map((c) => c.staffIds)).toEqual([['s1'], ['s2'], ['s3']]);

    // Falls back to 1 empty card when 0 staff are present
    const zeroStaffEntries = ensureSlotEntriesForTemplate(template, {}, [], nextId);
    expect(zeroStaffEntries['slot-assoc']).toHaveLength(1);
    expect(zeroStaffEntries['slot-assoc'][0].staffIds).toEqual([]);

    // Preserves already existing entries
    const preserved = ensureSlotEntriesForTemplate(
      template,
      {
        'slot-assoc': [
          {
            id: 'saved-1',
            symbols: [{ symbolId: 'sym-walk', role: 'primary' }],
            staffIds: ['s1'],
            clientIds: ['c1'],
          },
        ],
      },
      ['s1', 's2'],
      nextId
    );
    expect(preserved['slot-assoc']).toHaveLength(1);
    expect(preserved['slot-assoc'][0].id).toBe('saved-1');
  });

  it('syncs prefilled activity groups when staff attendance is toggled', () => {
    let seq = 0;
    const nextId = () => `c-${++seq}`;
    const slot = {
      ...baseSlot,
      id: 'slot-assoc',
      section: 'chronology' as const,
      sortOrder: 1,
      title: 'Angebot',
      slotType: 'activity' as const,
      fillMode: 'prompt_daily' as const,
    };
    const template = {
      id: 'tpl-1',
      name: 'Basis',
      description: '',
      enableSpecialAppointments: false,
      specialAppointmentsPickerCategory: null,
      slots: [slot],
    };

    let entries = ensureSlotEntriesForTemplate(template, {}, ['s1', 's2'], nextId);
    // Give s2 a symbol so their card is non-pristine
    entries = {
      ...entries,
      'slot-assoc': entries['slot-assoc'].map((c) =>
        c.staffIds[0] === 's2'
          ? { ...c, symbols: [{ symbolId: 'sym-walk', role: 'primary' }] }
          : c
      ),
    };

    // Marking s1 absent removes their untouched solo card
    entries = syncSlotEntriesForStaffToggle(template, entries, 's1', false, ['s2'], nextId);
    expect(entries['slot-assoc']).toHaveLength(1);
    expect(entries['slot-assoc'][0].staffIds).toEqual(['s2']);
    expect(entries['slot-assoc'][0].symbols).toHaveLength(1);

    // Re-adding s1 while s2 is present inserts s1 before s2 in orderedPresentStaffIds order
    entries = syncSlotEntriesForStaffToggle(
      template,
      entries,
      's1',
      true,
      ['s1', 's2'],
      nextId
    );
    expect(entries['slot-assoc'].map((c) => c.staffIds)).toEqual([['s1'], ['s2']]);

    // Marking s1 and s2 absent strips s2 from its configured card and drops s1's pristine card
    entries = syncSlotEntriesForStaffToggle(template, entries, 's1', false, ['s2'], nextId);
    entries = syncSlotEntriesForStaffToggle(template, entries, 's2', false, [], nextId);
    expect(entries['slot-assoc']).toHaveLength(1);
    expect(entries['slot-assoc'][0].staffIds).toEqual([]);
    expect(entries['slot-assoc'][0].symbols).toHaveLength(1);

    // Re-adding s1 when only a staff-less configured card exists appends s1's card
    entries = syncSlotEntriesForStaffToggle(
      template,
      entries,
      's1',
      true,
      ['s1'],
      nextId
    );
    expect(entries['slot-assoc'].map((c) => c.staffIds)).toEqual([[], ['s1']]);

    // When all cards are pristine empty (0 staff -> 1 staff), replaces the placeholder
    const zeroInit = ensureSlotEntriesForTemplate(template, {}, [], nextId);
    const replacedPlaceholder = syncSlotEntriesForStaffToggle(
      template,
      zeroInit,
      's1',
      true,
      ['s1'],
      nextId
    );
    expect(replacedPlaceholder['slot-assoc']).toHaveLength(1);
    expect(replacedPlaceholder['slot-assoc'][0].staffIds).toEqual(['s1']);
  });

  it('allows an employee to belong to multiple groups while omitting untouched solo-staff cards on configured/publish checks', () => {
    let seq = 0;
    const nextId = () => `c-${++seq}`;
    const slot = {
      ...baseSlot,
      id: 'slot-assoc',
      section: 'chronology' as const,
      sortOrder: 1,
      title: 'Angebot',
      slotType: 'activity' as const,
      fillMode: 'prompt_daily' as const,
    };
    const template = {
      id: 'tpl-1',
      name: 'Basis',
      description: '',
      enableSpecialAppointments: false,
      specialAppointmentsPickerCategory: null,
      slots: [slot],
    };

    const entries = ensureSlotEntriesForTemplate(template, {}, ['s1', 's2', 's3'], nextId);
    // Untouched prefilled staff-only cards are NOT marked configured
    expect(isSlotConfigured(slot, entries['slot-assoc'])).toBe(false);

    // Assign s2 onto card1 -> s2 is added to card1 AND stays on card2 (multi-group allowed)
    const [card1, card2] = entries['slot-assoc'];
    let updatedCards = assignStaffToCardInSlot(slot, entries['slot-assoc'], card1.id, 's2');
    expect(updatedCards).toHaveLength(3);
    expect(updatedCards[0].staffIds).toEqual(['s1', 's2']);
    expect(updatedCards[1].staffIds).toEqual(['s2']);

    // Assigning an already-present employee (s1) onto card1 does not duplicate
    updatedCards = assignStaffToCardInSlot(slot, updatedCards, card1.id, 's1');
    expect(updatedCards[0].staffIds).toEqual(['s1', 's2']);

    // Assign s1 onto card2 as well so s1 and s2 both appear in multiple configured groups
    updatedCards = assignStaffToCardInSlot(slot, updatedCards, card2.id, 's1');
    expect(updatedCards[1].staffIds).toEqual(['s2', 's1']);

    // Configure card1 and card2 (with an absent client), keep card3 (s3) and s4 untouched
    const withSymbols = [
      {
        ...updatedCards[0],
        symbols: [{ symbolId: 'sym-walk', role: 'primary' as const }],
        clientIds: ['c1', 'c-absent'],
      },
      {
        ...updatedCards[1],
        symbols: [{ symbolId: 'sym-games', role: 'primary' as const }],
        clientIds: ['c1'],
      },
      updatedCards[2],
      {
        id: 'c-untouched',
        symbols: [],
        staffIds: ['s4'],
        clientIds: [],
      },
    ];
    expect(isSlotConfigured(slot, withSymbols)).toBe(true);

    const published = cleanSlotEntriesForPublish(
      template,
      { 'slot-assoc': withSymbols },
      ['s1', 's2', 's3', 's4'],
      ['c1']
    );
    expect(published['slot-assoc']).toHaveLength(2);
    expect(published['slot-assoc'][0].staffIds).toEqual(['s1', 's2']);
    expect(published['slot-assoc'][0].clientIds).toEqual(['c1']);
    expect(published['slot-assoc'][1].staffIds).toEqual(['s2', 's1']);
    expect(published['slot-assoc'][1].clientIds).toEqual(['c1']);
  });

  it('moves employee on drag (destroying empty source card, keeping non-empty source card) while keeping quick-assign additive', () => {
    let seq = 0;
    const nextId = () => `c-${++seq}`;
    const slot = {
      ...baseSlot,
      id: 'slot-assoc',
      section: 'chronology' as const,
      sortOrder: 1,
      title: 'Angebot',
      slotType: 'activity' as const,
      fillMode: 'prompt_daily' as const,
    };
    const template = {
      id: 'tpl-1',
      name: 'Basis',
      description: '',
      enableSpecialAppointments: false,
      specialAppointmentsPickerCategory: null,
      slots: [slot],
    };

    const entries = ensureSlotEntriesForTemplate(template, {}, ['s1', 's2'], nextId);
    const [leftCard, rightCard] = entries['slot-assoc'];

    // 1. Dragging s2 from an untouched empty solo-staff card moves s2 and destroys the empty source card
    const afterEmptyDrag = assignStaffToCardInSlot(
      slot,
      entries['slot-assoc'],
      leftCard.id,
      's2',
      rightCard.id
    );
    expect(afterEmptyDrag).toHaveLength(1);
    expect(afterEmptyDrag[0].id).toBe(leftCard.id);
    expect(afterEmptyDrag[0].staffIds).toEqual(['s1', 's2']);

    // 2. Dragging onto the same card is a no-op and keeps the card
    const afterSelfDrag = assignStaffToCardInSlot(
      slot,
      entries['slot-assoc'],
      rightCard.id,
      's2',
      rightCard.id
    );
    expect(afterSelfDrag).toHaveLength(2);
    expect(afterSelfDrag[1].staffIds).toEqual(['s2']);

    // 3. Dragging from a source card with a symbol moves s2 out and keeps the source card
    const withSymbol = entries['slot-assoc'].map((c) =>
      c.id === rightCard.id
        ? { ...c, symbols: [{ symbolId: 'sym-games', role: 'primary' as const }] }
        : c
    );
    const afterSymbolDrag = assignStaffToCardInSlot(
      slot,
      withSymbol,
      leftCard.id,
      's2',
      rightCard.id
    );
    expect(afterSymbolDrag).toHaveLength(2);
    expect(afterSymbolDrag[0].staffIds).toEqual(['s1', 's2']);
    expect(afterSymbolDrag[1].staffIds).toEqual([]);

    // 4. Dragging from a source card with clients moves s2 out and keeps the source card
    const withClient = entries['slot-assoc'].map((c) =>
      c.id === rightCard.id ? { ...c, clientIds: ['c1'] } : c
    );
    const afterClientDrag = assignStaffToCardInSlot(
      slot,
      withClient,
      leftCard.id,
      's2',
      rightCard.id
    );
    expect(afterClientDrag).toHaveLength(2);
    expect(afterClientDrag[0].staffIds).toEqual(['s1', 's2']);
    expect(afterClientDrag[1].staffIds).toEqual([]);

    // 5. Dragging from a source card with another employee moves s2 out and keeps the source card
    const withCoLead = entries['slot-assoc'].map((c) =>
      c.id === rightCard.id ? { ...c, staffIds: ['s2', 's3'] } : c
    );
    const afterCoLeadDrag = assignStaffToCardInSlot(
      slot,
      withCoLead,
      leftCard.id,
      's2',
      rightCard.id
    );
    expect(afterCoLeadDrag).toHaveLength(2);
    expect(afterCoLeadDrag[0].staffIds).toEqual(['s1', 's2']);
    expect(afterCoLeadDrag[1].staffIds).toEqual(['s3']);

    // 6. Quick-assign without sourceCardId keeps the empty solo-staff card intact (additive)
    const afterQuickAssign = assignStaffToCardInSlot(
      slot,
      entries['slot-assoc'],
      leftCard.id,
      's2'
    );
    expect(afterQuickAssign).toHaveLength(2);
    expect(afterQuickAssign[0].staffIds).toEqual(['s1', 's2']);
    expect(afterQuickAssign[1].staffIds).toEqual(['s2']);
  });

  it('starts on the review summary step when today already has a plan', () => {
    const template = {
      id: 'tpl-1',
      name: 'Basis',
      description: '',
      enableSpecialAppointments: false,
      specialAppointmentsPickerCategory: null,
      slots: [
        {
          ...baseSlot,
          id: 'slot-1',
          section: 'chronology' as const,
          sortOrder: 1,
          title: 'Angebot',
          slotType: 'activity' as const,
          fillMode: 'prompt_daily' as const,
        },
      ],
    };

    const steps = buildWizardSteps([template], template);
    expect(getInitialWizardStepIndex(steps, false)).toBe(0);
    expect(getInitialWizardStepIndex(steps, true)).toBe(steps.length - 1);
    expect(steps[getInitialWizardStepIndex(steps, true)].kind).toBe('review');
    expect(getInitialWizardStepIndex([], false)).toBe(0);
    expect(getInitialWizardStepIndex([], true)).toBe(0);
  });

  it('assigns and moves clients between cards while cleaning empty source cards', () => {
    const slot = {
      ...baseSlot,
      id: 'slot-assoc',
      section: 'chronology' as const,
      sortOrder: 1,
      title: 'Angebot',
      slotType: 'activity' as const,
      fillMode: 'prompt_daily' as const,
    };

    const initialCards = [
      { id: 'c1', symbols: [], staffIds: ['s1'], clientIds: ['cl1'] },
      { id: 'c2', symbols: [], staffIds: [], clientIds: ['cl2'] },
    ];

    // 1. Additive assignment without sourceCardId (from top pool or + quick-assign)
    let cards = assignClientToCardInSlot(slot, initialCards, 'c1', 'cl2');
    expect(cards[0].clientIds).toEqual(['cl1', 'cl2']);
    expect(cards[1].clientIds).toEqual(['cl2']);

    // No duplicate when already assigned
    cards = assignClientToCardInSlot(slot, cards, 'c1', 'cl2');
    expect(cards[0].clientIds).toEqual(['cl1', 'cl2']);

    // 2. Self-drag no-op
    const selfDrag = assignClientToCardInSlot(slot, initialCards, 'c2', 'cl2', 'c2');
    expect(selfDrag).toEqual(initialCards);

    // 3. Moving cl2 from empty client-only source card c2 destroys c2
    const afterEmptyMove = assignClientToCardInSlot(
      slot,
      initialCards,
      'c1',
      'cl2',
      'c2'
    );
    expect(afterEmptyMove).toHaveLength(1);
    expect(afterEmptyMove[0].id).toBe('c1');
    expect(afterEmptyMove[0].clientIds).toEqual(['cl1', 'cl2']);

    // 4. Preserves source card if it still has a symbol, staff, label, or another client
    const richSourceCards = [
      { id: 'c1', symbols: [], staffIds: ['s1'], clientIds: [] },
      {
        id: 'c2',
        symbols: [{ symbolId: 'sym-walk', role: 'primary' as const }],
        staffIds: [],
        clientIds: ['cl2'],
      },
      { id: 'c3', symbols: [], staffIds: ['s2'], clientIds: ['cl3'] },
      { id: 'c4', symbols: [], staffIds: [], clientIds: ['cl4'], label: 'Notiz' },
      { id: 'c5', symbols: [], staffIds: [], clientIds: ['cl5', 'cl6'] },
    ];
    let afterRichMove = assignClientToCardInSlot(
      slot,
      richSourceCards,
      'c1',
      'cl2',
      'c2'
    );
    expect(afterRichMove.find((c) => c.id === 'c2')?.clientIds).toEqual([]);
    afterRichMove = assignClientToCardInSlot(slot, afterRichMove, 'c1', 'cl3', 'c3');
    expect(afterRichMove.find((c) => c.id === 'c3')?.clientIds).toEqual([]);
    afterRichMove = assignClientToCardInSlot(slot, afterRichMove, 'c1', 'cl4', 'c4');
    expect(afterRichMove.find((c) => c.id === 'c4')?.clientIds).toEqual([]);
    afterRichMove = assignClientToCardInSlot(slot, afterRichMove, 'c1', 'cl5', 'c5');
    expect(afterRichMove.find((c) => c.id === 'c5')?.clientIds).toEqual(['cl6']);
  });

  it('removes assigned people from cards and auto-removes completely empty cards while keeping at least one', () => {
    const slot = {
      ...baseSlot,
      id: 'slot-assoc',
      section: 'chronology' as const,
      sortOrder: 1,
      title: 'Angebot',
      slotType: 'activity' as const,
      fillMode: 'prompt_daily' as const,
    };

    const cards = [
      { id: 'c1', symbols: [], staffIds: ['s1'], clientIds: [] },
      {
        id: 'c2',
        symbols: [{ symbolId: 'sym-walk', role: 'primary' as const }],
        staffIds: ['s2'],
        clientIds: ['cl1', 'cl2'],
      },
      { id: 'c3', symbols: [], staffIds: [], clientIds: ['cl3'], label: 'Garten' },
    ];

    // Removing s1 from c1 makes c1 completely empty -> c1 is auto-removed
    let next = removePersonFromCardInSlot(slot, cards, 'c1', 's1', 'staff');
    expect(next.map((c) => c.id)).toEqual(['c2', 'c3']);

    // Removing s2 and cl1 from c2 keeps c2 because it still has symbol + cl2
    next = removePersonFromCardInSlot(slot, next, 'c2', 's2', 'staff');
    next = removePersonFromCardInSlot(slot, next, 'c2', 'cl1', 'client');
    expect(next.find((c) => c.id === 'c2')?.clientIds).toEqual(['cl2']);

    // Removing cl3 from c3 keeps c3 because it has a label
    next = removePersonFromCardInSlot(slot, next, 'c3', 'cl3', 'client');
    expect(next.find((c) => c.id === 'c3')?.clientIds).toEqual([]);

    // Removing the last person from the only remaining card keeps 1 empty card
    const singleCard = [{ id: 'only', symbols: [], staffIds: ['s1'], clientIds: [] }];
    const afterLastRemove = removePersonFromCardInSlot(
      slot,
      singleCard,
      'only',
      's1',
      'staff'
    );
    expect(afterLastRemove).toHaveLength(1);
    expect(afterLastRemove[0].id).toBe('only');
    expect(afterLastRemove[0].staffIds).toEqual([]);
  });

  it('creates a new group card when dropping onto the add-group target from pool or existing cards', () => {
    let seq = 0;
    const nextId = () => `new-${++seq}`;
    const slotWithFixed = {
      ...baseSlot,
      id: 'slot-assoc',
      section: 'chronology' as const,
      sortOrder: 1,
      title: 'Angebot',
      slotType: 'activity' as const,
      fillMode: 'prompt_daily' as const,
      fixedSymbolId: 'sym-walk',
    };

    const initialCards = [
      {
        id: 'c1',
        symbols: [{ symbolId: 'sym-walk', role: 'primary' as const }],
        staffIds: ['s1', 's2'],
        clientIds: [],
      },
      {
        id: 'c2',
        symbols: [{ symbolId: 'sym-games', role: 'primary' as const }],
        staffIds: ['s3'],
        clientIds: ['cl1'],
      },
      {
        id: 'c3',
        symbols: [{ symbolId: 'sym-walk', role: 'primary' as const }],
        staffIds: ['s4'],
        clientIds: [],
      },
    ];

    // 1. Dropping a client from the top pool (no sourceCardId) appends a new card with fixedSymbolId
    let cards = assignPersonToNewCardInSlot(
      slotWithFixed,
      initialCards,
      'cl2',
      'client',
      nextId
    );
    expect(cards).toHaveLength(4);
    expect(cards[3]).toEqual({
      id: 'new-1',
      symbols: [{ symbolId: 'sym-walk', role: 'primary' }],
      staffIds: [],
      clientIds: ['cl2'],
    });

    // 2. Moving a person from a non-empty source card keeps the source card and creates a new card
    cards = assignPersonToNewCardInSlot(
      slotWithFixed,
      cards,
      's2',
      'staff',
      nextId,
      'c1'
    );
    expect(cards).toHaveLength(5);
    expect(cards.find((c) => c.id === 'c1')?.staffIds).toEqual(['s1']);
    expect(cards[4]).toEqual({
      id: 'new-2',
      symbols: [{ symbolId: 'sym-walk', role: 'primary' }],
      staffIds: ['s2'],
      clientIds: [],
    });

    cards = assignPersonToNewCardInSlot(
      slotWithFixed,
      cards,
      'cl1',
      'client',
      nextId,
      'c2'
    );
    expect(cards).toHaveLength(6);
    expect(cards.find((c) => c.id === 'c2')?.clientIds).toEqual([]);
    expect(cards[5].clientIds).toEqual(['cl1']);

    // 3. Moving the sole person out of an otherwise empty source card destroys the empty source card
    cards = assignPersonToNewCardInSlot(
      slotWithFixed,
      cards,
      's4',
      'staff',
      nextId,
      'c3'
    );
    expect(cards.find((c) => c.id === 'c3')).toBeUndefined();
    expect(cards[cards.length - 1]).toEqual({
      id: 'new-4',
      symbols: [{ symbolId: 'sym-walk', role: 'primary' }],
      staffIds: ['s4'],
      clientIds: [],
    });

    // 4. Moving the sole person from the only remaining card leaves just the newly created card (no ghost empty card)
    const soloSlot = { ...slotWithFixed, fixedSymbolId: null };
    const onlyCard = [{ id: 'only', symbols: [], staffIds: ['s1'], clientIds: [] }];
    const afterSoloMove = assignPersonToNewCardInSlot(
      soloSlot,
      onlyCard,
      's1',
      'staff',
      nextId,
      'only'
    );
    expect(afterSoloMove).toEqual([
      {
        id: 'new-5',
        symbols: [],
        staffIds: ['s1'],
        clientIds: [],
      },
    ]);
  });
});

describe('Phase 3 appointment overlap, timeline, and slot helpers', () => {
  it('classifies none, partial, and full overlaps including missing endTime defaults and boundaries', () => {
    expect(classifyAppointmentOverlap('14:00', '16:00', '12:00', '14:00')).toBe('none');
    expect(classifyAppointmentOverlap('14:00', '16:00', '16:00', '16:30')).toBe('none');
    expect(classifyAppointmentOverlap('14:00', '16:00', '14:45')).toBe('partial'); // 14:45–15:00
    expect(classifyAppointmentOverlap('14:00', '16:00', '14:00', '16:00')).toBe('full');
    expect(classifyAppointmentOverlap('14:00', '16:00', '13:00', '17:00')).toBe('full');
    expect(classifyAppointmentOverlap('14:00', null, '14:00', '15:00')).toBe('full'); // default 60m slot
    expect(classifyAppointmentOverlap(null, null, '14:00', '15:00')).toBe('none');
  });

  it('computes full and partial slot appointment state per client', () => {
    const slot = { startTime: '14:00', endTime: '16:00' };
    const appts = [
      {
        id: 'a-partial',
        symbols: [{ symbolId: 'sym-brush-teeth', role: 'primary' as const }],
        staffIds: [],
        clientIds: ['c1'],
        startTime: '14:45',
        endTime: '14:55',
      },
      {
        id: 'a-full',
        symbols: [{ symbolId: 'sym-physio', role: 'primary' as const }],
        staffIds: [],
        clientIds: ['c2'],
        startTime: '13:30',
        endTime: '16:30',
      },
    ];

    const c1State = getClientSlotAppointmentState(slot, 'c1', appts);
    expect(c1State.isFullOverlap).toBe(false);
    expect(c1State.partialAppointments.map((a) => a.id)).toEqual(['a-partial']);

    const c2State = getClientSlotAppointmentState(slot, 'c2', appts);
    expect(c2State.isFullOverlap).toBe(true);
    expect(c2State.fullAppointments.map((a) => a.id)).toEqual(['a-full']);
  });

  it('builds chronology timeline interleaving between-slot appointments chronologically', () => {
    const makeSlot = (id: string, startTime: string, endTime: string) => ({
      slot: {
        id,
        templateId: 'tpl-1',
        section: 'chronology' as const,
        sortOrder: 1,
        startTime,
        endTime,
        title: id,
        slotType: 'activity' as const,
        fillMode: 'prompt_daily' as const,
        allowAlternative: false,
        fixedSymbolId: null,
        dutyId: null,
        pickerCategory: null,
        alternativePickerCategory: null,
        tags: [],
      },
      cards: [],
    });

    const slots = [
      makeSlot('s-morning', '08:30', '09:30'),
      makeSlot('s-lunch', '12:30', '13:30'),
      makeSlot('s-afternoon', '14:00', '16:00'),
    ];

    const appts = [
      {
        id: 'a-after',
        symbols: [],
        staff: [],
        clients: [],
        startTime: '16:30',
        endTime: '17:00',
      },
      {
        id: 'a-between',
        symbols: [],
        staff: [],
        clients: [],
        startTime: '13:35',
        endTime: '13:50',
      },
      {
        id: 'a-overlapping',
        symbols: [],
        staff: [],
        clients: [],
        startTime: '14:30',
        endTime: '14:45',
      },
      {
        id: 'a-before',
        symbols: [],
        staff: [],
        clients: [],
        startTime: '08:00',
        endTime: '08:15',
      },
    ];

    const timeline = buildChronologyTimeline(slots, appts);
    expect(
      timeline.map((item) =>
        item.kind === 'slot' ? `slot:${item.slot.slot.id}` : `appt:${item.appointment.id}`
      )
    ).toEqual([
      'appt:a-before',
      'slot:s-morning',
      'slot:s-lunch',
      'appt:a-between',
      'slot:s-afternoon',
      'appt:a-after',
    ]);
  });

  it('sets and clears primary and alternative card symbols independently', () => {
    const base = {
      id: 'c1',
      symbols: [],
      staffIds: [],
      clientIds: [],
    };

    const withPrimary = setCardSymbolByRole(base, 'primary', 'sym-walk');
    expect(withPrimary.symbols).toEqual([{ symbolId: 'sym-walk', role: 'primary' }]);

    const withBoth = setCardSymbolByRole(withPrimary, 'alternative', 'sym-games');
    expect(withBoth.symbols).toEqual([
      { symbolId: 'sym-walk', role: 'primary' },
      { symbolId: 'sym-games', role: 'alternative' },
    ]);

    const updatedPrimary = setCardSymbolByRole(withBoth, 'primary', 'sym-sports');
    expect(updatedPrimary.symbols).toEqual([
      { symbolId: 'sym-sports', role: 'primary' },
      { symbolId: 'sym-games', role: 'alternative' },
    ]);

    const clearedAlt = setCardSymbolByRole(updatedPrimary, 'alternative', null);
    expect(clearedAlt.symbols).toEqual([{ symbolId: 'sym-sports', role: 'primary' }]);
  });

  it('validates ad-hoc text-only note cards, sets note refs by role, and preserves them in slot configuration and publish cleanup', () => {
    expect(
      CardSymbolRefSchema.safeParse({ symbolId: 'sym-walk', role: 'primary' }).success
    ).toBe(true);
    expect(
      CardSymbolRefSchema.safeParse({
        kind: 'note',
        noteText: '  Gartenarbeit mit Musik  ',
        role: 'primary',
      }).success
    ).toBe(true);
    expect(
      CardSymbolRefSchema.safeParse({
        kind: 'note',
        noteText: '   ',
        role: 'primary',
      }).success
    ).toBe(false);
    expect(CardSymbolRefSchema.safeParse({ role: 'primary' }).success).toBe(false);

    expect(
      isNoteSymbolRef({ kind: 'note', noteText: 'Ausflug' })
    ).toBe(true);
    expect(
      isNoteSymbolRef({ symbolId: 'sym-walk' })
    ).toBe(false);
    expect(
      isProjectedNoteSymbol({ kind: 'note', role: 'primary', noteText: 'Ausflug' })
    ).toBe(true);

    const baseCard = {
      id: 'c-note',
      symbols: [],
      staffIds: ['st-1'],
      clientIds: [],
    };
    const withNote = setCardNoteByRole(baseCard, 'primary', '  Pause im Hof  ');
    expect(withNote.symbols).toEqual([
      { kind: 'note', noteText: 'Pause im Hof', role: 'primary' },
    ]);

    const withAltNote = setCardNoteByRole(withNote, 'alternative', 'Lesen im Raum');
    expect(withAltNote.symbols).toEqual([
      { kind: 'note', noteText: 'Pause im Hof', role: 'primary' },
      { kind: 'note', noteText: 'Lesen im Raum', role: 'alternative' },
    ]);

    const replacedWithSym = setCardSymbolByRole(withAltNote, 'primary', 'sym-walk');
    expect(replacedWithSym.symbols).toEqual([
      { symbolId: 'sym-walk', role: 'primary' },
      { kind: 'note', noteText: 'Lesen im Raum', role: 'alternative' },
    ]);

    const activitySlot = {
      id: 'slot-act',
      templateId: 'tpl-1',
      section: 'chronology' as const,
      sortOrder: 1,
      startTime: '14:00',
      endTime: '15:30',
      title: 'Nachmittag',
      slotType: 'activity' as const,
      fillMode: 'prompt_daily' as const,
      allowAlternative: true,
      fixedSymbolId: null,
      dutyId: null,
      pickerCategory: null,
      alternativePickerCategory: null,
      tags: [],
    };
    const infoSlot = {
      ...activitySlot,
      id: 'slot-info',
      slotType: 'info' as const,
      allowAlternative: false,
      fixedSymbolId: 'sym-info',
    };
    const mealSlot = {
      ...activitySlot,
      id: 'slot-meal',
      slotType: 'meal' as const,
      allowAlternative: false,
      fixedSymbolId: 'sym-lunch',
    };

    expect(hasNonDefaultSymbols(infoSlot, withNote)).toBe(true);
    expect(isCardConfiguredForSlot(activitySlot, withNote)).toBe(true);
    expect(isCardConfiguredForSlot(infoSlot, withNote)).toBe(true);

    const mealCard = {
      id: 'c-meal',
      symbols: [
        { symbolId: 'sym-lunch', role: 'primary' as const },
        { kind: 'note' as const, noteText: 'Apfelmus extra', role: 'food' as const },
      ],
      staffIds: [],
      clientIds: [],
    };
    expect(isCardConfiguredForSlot(mealSlot, mealCard)).toBe(true);

    const template = {
      id: 'tpl-1',
      name: 'Standard',
      description: '',
      enableSpecialAppointments: true,
      specialAppointmentsPickerCategory: null,
      slots: [activitySlot, infoSlot, mealSlot],
    };
    const cleanedSlots = cleanSlotEntriesForPublish(
      template,
      {
        'slot-act': [withAltNote],
        'slot-info': [withNote],
        'slot-meal': [mealCard],
      },
      ['st-1'],
      ['cl-1']
    );
    expect(cleanedSlots['slot-act']).toHaveLength(1);
    expect(cleanedSlots['slot-act'][0].symbols).toEqual(withAltNote.symbols);
    expect(cleanedSlots['slot-info'][0].symbols).toEqual(withNote.symbols);
    expect(cleanedSlots['slot-meal'][0].symbols).toEqual(mealCard.symbols);

    const cleanedAppts = cleanSpecialAppointmentsForPublish(
      [
        {
          id: 'appt-note',
          symbols: [{ kind: 'note', noteText: 'Abholung durch Tante', role: 'primary' }],
          staffIds: [],
          clientIds: ['cl-1'],
          startTime: '15:00',
        },
      ],
      ['cl-1']
    );
    expect(cleanedAppts).toHaveLength(1);
    expect(cleanedAppts[0].symbols[0].noteText).toBe('Abholung durch Tante');
  });

  it('evaluates duty and info configuration and cleans publish payloads including allowAlternative stripping', () => {
    const dutySlot = {
      id: 'slot-duty',
      templateId: 'tpl-1',
      section: 'plan_info' as const,
      sortOrder: 1,
      startTime: null,
      endTime: null,
      title: 'Küchendienst',
      slotType: 'duty' as const,
      fillMode: 'prompt_daily' as const,
      allowAlternative: false,
      fixedSymbolId: 'sym-kitchen-duty',
      dutyId: 'duty-kitchen',
      pickerCategory: null,
      alternativePickerCategory: null,
      tags: [],
    };
    const infoSlot = {
      ...dutySlot,
      id: 'slot-info',
      title: 'Tagesinfo',
      slotType: 'info' as const,
      fixedSymbolId: null,
      dutyId: null,
    };
    const activityNoAltSlot = {
      ...dutySlot,
      id: 'slot-act-no-alt',
      section: 'chronology' as const,
      title: 'Vormittag',
      slotType: 'activity' as const,
      allowAlternative: false,
      fixedSymbolId: null,
      dutyId: null,
    };
    const activityWithAltSlot = {
      ...activityNoAltSlot,
      id: 'slot-act-alt',
      title: 'Nachmittag',
      allowAlternative: true,
    };
    const tpl = {
      id: 'tpl-1',
      name: 'Basis',
      description: '',
      enableSpecialAppointments: true,
      specialAppointmentsPickerCategory: null,
      slots: [dutySlot, infoSlot, activityNoAltSlot, activityWithAltSlot],
    };

    expect(
      isCardConfiguredForSlot(dutySlot, {
        id: 'd1',
        symbols: [{ symbolId: 'sym-kitchen-duty', role: 'primary' }],
        staffIds: [],
        clientIds: [],
      })
    ).toBe(false);
    expect(
      isCardConfiguredForSlot(dutySlot, {
        id: 'd1',
        symbols: [{ symbolId: 'sym-kitchen-duty', role: 'primary' }],
        staffIds: [],
        clientIds: ['c1'],
      })
    ).toBe(true);

    expect(
      isCardConfiguredForSlot(infoSlot, {
        id: 'i1',
        symbols: [],
        staffIds: [],
        clientIds: [],
      })
    ).toBe(false);
    expect(
      isCardConfiguredForSlot(infoSlot, {
        id: 'i1',
        symbols: [],
        staffIds: [],
        clientIds: [],
        label: 'Heute Besuch',
      })
    ).toBe(true);

    const cleanedSlots = cleanSlotEntriesForPublish(
      tpl,
      {
        'slot-duty': [
          {
            id: 'd1',
            symbols: [],
            staffIds: ['s1'],
            clientIds: ['c1', 'c-absent'],
          },
        ],
        'slot-info': [
          {
            id: 'i1',
            symbols: [{ symbolId: 'sym-walk', role: 'primary' }],
            staffIds: ['s1'],
            clientIds: ['c1'],
          },
        ],
        'slot-act-no-alt': [
          {
            id: 'a1',
            symbols: [
              { symbolId: 'sym-walk', role: 'primary' },
              { symbolId: 'sym-games', role: 'alternative' },
            ],
            staffIds: ['s1'],
            clientIds: ['c1'],
          },
        ],
        'slot-act-alt': [
          {
            id: 'a2',
            symbols: [
              { symbolId: 'sym-walk', role: 'primary' },
              { symbolId: 'sym-games', role: 'alternative' },
            ],
            staffIds: ['s1'],
            clientIds: ['c1'],
          },
        ],
      },
      ['s1'],
      ['c1']
    );
    expect(cleanedSlots['slot-duty'][0].staffIds).toEqual([]);
    expect(cleanedSlots['slot-duty'][0].clientIds).toEqual(['c1']);
    expect(cleanedSlots['slot-info'][0].staffIds).toEqual([]);
    expect(cleanedSlots['slot-info'][0].clientIds).toEqual([]);
    expect(cleanedSlots['slot-act-no-alt'][0].symbols).toEqual([
      { symbolId: 'sym-walk', role: 'primary' },
    ]);
    expect(cleanedSlots['slot-act-alt'][0].symbols).toEqual([
      { symbolId: 'sym-walk', role: 'primary' },
      { symbolId: 'sym-games', role: 'alternative' },
    ]);

    const cleanedAppts = cleanSpecialAppointmentsForPublish(
      [
        {
          id: 'a2',
          symbols: [{ symbolId: 'sym-physio', role: 'primary' }],
          staffIds: ['s1'],
          clientIds: ['c1', 'c-absent'],
          startTime: '15:00',
        },
        {
          id: 'a-invalid-no-client',
          symbols: [{ symbolId: 'sym-physio', role: 'primary' }],
          staffIds: [],
          clientIds: ['c-absent'],
          startTime: '12:00',
        },
        {
          id: 'a1',
          symbols: [{ symbolId: 'sym-brush-teeth', role: 'primary' }],
          staffIds: [],
          clientIds: ['c1'],
          startTime: '09:30',
        },
      ],
      ['c1']
    );
    expect(cleanedAppts.map((a) => a.id)).toEqual(['a1', 'a2']);
    expect(cleanedAppts[1].staffIds).toEqual([]);
    expect(cleanedAppts[1].clientIds).toEqual(['c1']);
  });

  it('detects endsDay appointments and strips ended clients from subsequent timed slots on publish', () => {
    const appts = [
      {
        id: 'appt-early-leave',
        symbols: [{ symbolId: 'sym-rest', role: 'primary' as const }],
        staffIds: [],
        clientIds: ['c1'],
        startTime: '13:30',
        endsDay: true,
      },
      {
        id: 'appt-normal',
        symbols: [{ symbolId: 'sym-physio', role: 'primary' as const }],
        staffIds: [],
        clientIds: ['c2'],
        startTime: '10:00',
        endTime: '11:00',
        endsDay: false,
      },
    ];

    expect(hasClientEndedDayBeforeSlot({ startTime: '10:00' }, 'c1', appts)).toBe(false);
    expect(hasClientEndedDayBeforeSlot({ startTime: '13:30' }, 'c1', appts)).toBe(true);
    expect(hasClientEndedDayBeforeSlot({ startTime: '14:00' }, 'c1', appts)).toBe(true);
    expect(hasClientEndedDayBeforeSlot({ startTime: '14:00' }, 'c2', appts)).toBe(false);
    expect(getClientDayEndingAppointment({ startTime: '10:00' }, 'c1', appts)).toBeNull();
    expect(getClientDayEndingAppointment({ startTime: '14:00' }, 'c1', appts)?.id).toBe(
      'appt-early-leave'
    );

    const tpl = {
      id: 'tpl-1',
      name: 'Basis',
      description: '',
      enableSpecialAppointments: true,
      specialAppointmentsPickerCategory: null,
      slots: [
        {
          id: 'slot-forenoon',
          templateId: 'tpl-1',
          section: 'chronology' as const,
          sortOrder: 1,
          startTime: '10:00',
          endTime: '12:00',
          title: 'Vormittag',
          slotType: 'activity' as const,
          fillMode: 'prompt_daily' as const,
          allowAlternative: false,
          fixedSymbolId: null,
          dutyId: null,
          pickerCategory: null,
          alternativePickerCategory: null,
          tags: [],
        },
        {
          id: 'slot-afternoon',
          templateId: 'tpl-1',
          section: 'chronology' as const,
          sortOrder: 2,
          startTime: '14:00',
          endTime: '16:00',
          title: 'Nachmittag',
          slotType: 'activity' as const,
          fillMode: 'prompt_daily' as const,
          allowAlternative: true,
          fixedSymbolId: null,
          dutyId: null,
          pickerCategory: null,
          alternativePickerCategory: null,
          tags: [],
        },
      ],
    };

    const cleaned = cleanSlotEntriesForPublish(
      tpl,
      {
        'slot-forenoon': [
          {
            id: 'g1',
            symbols: [{ symbolId: 'sym-walk', role: 'primary' }],
            staffIds: ['s1'],
            clientIds: ['c1', 'c2'],
          },
        ],
        'slot-afternoon': [
          {
            id: 'g2',
            symbols: [{ symbolId: 'sym-games', role: 'primary' }],
            staffIds: ['s1'],
            clientIds: ['c1', 'c2'],
          },
        ],
      },
      ['s1'],
      ['c1', 'c2'],
      appts
    );

    expect(cleaned['slot-forenoon'][0].clientIds).toEqual(['c1', 'c2']);
    expect(cleaned['slot-afternoon'][0].clientIds).toEqual(['c2']);

    // Retroactive pruning helper removes c1 immediately from slot-afternoon while keeping slot-forenoon
    const pruned = pruneEndedClientsFromSlotEntries(
      tpl,
      {
        'slot-forenoon': [
          {
            id: 'g1',
            symbols: [{ symbolId: 'sym-walk', role: 'primary' }],
            staffIds: ['s1'],
            clientIds: ['c1', 'c2'],
          },
        ],
        'slot-afternoon': [
          {
            id: 'g2',
            symbols: [{ symbolId: 'sym-games', role: 'primary' }],
            staffIds: ['s1'],
            clientIds: ['c1', 'c2'],
          },
        ],
      },
      appts
    );
    expect(pruned['slot-forenoon'][0].clientIds).toEqual(['c1', 'c2']);
    expect(pruned['slot-afternoon'][0].clientIds).toEqual(['c2']);
  });
});

describe('sortClientsForDutyPool', () => {
  it('places never-assigned first, then oldest-to-newest dates, with excluded clients at the end', () => {
    const clients = [
      { id: 'c-recent', name: 'Recent' },
      { id: 'c-excluded-never', name: 'Excluded Never' },
      { id: 'c-older', name: 'Older' },
      { id: 'c-never-1', name: 'Never 1' },
      { id: 'c-excluded-old', name: 'Excluded Old' },
      { id: 'c-tie-a', name: 'Tie A' },
      { id: 'c-never-2', name: 'Never 2' },
      { id: 'c-tie-b', name: 'Tie B' },
      { id: 'c-excluded-new', name: 'Excluded New' },
    ];
    const originalOrder = clients.map((c) => c.id);

    const sorted = sortClientsForDutyPool(
      clients,
      ['c-excluded-never', 'c-excluded-old', 'c-excluded-new'],
      {
        'c-recent': '2026-12-04',
        'c-excluded-never': null,
        'c-older': '2026-11-10',
        'c-never-1': null,
        'c-excluded-old': '2026-10-01',
        'c-tie-a': '2026-11-20',
        // 'c-never-2' intentionally omitted (undefined -> treated as never assigned)
        'c-tie-b': '2026-11-20',
        'c-excluded-new': '2026-12-01',
      }
    );

    expect(sorted.map((c) => c.id)).toEqual([
      'c-never-1',
      'c-never-2',
      'c-older',
      'c-tie-a',
      'c-tie-b',
      'c-recent',
      'c-excluded-never',
      'c-excluded-old',
      'c-excluded-new',
    ]);
    // Must not mutate input array
    expect(clients.map((c) => c.id)).toEqual(originalOrder);
  });
});

describe('splitDutyPoolClients', () => {
  const sampleClients = [
    { id: 'c-1', name: 'One' },
    { id: 'c-2', name: 'Two' },
    { id: 'c-3', name: 'Three' },
    { id: 'c-4', name: 'Excluded' },
  ];

  it('keeps all clients in remainingClients until duty history has loaded', () => {
    const result = splitDutyPoolClients(sampleClients, ['c-4'], 2, false);
    expect(result.longestSinceClients).toEqual([]);
    expect(result.remainingClients).toEqual(sampleClients);
  });

  it('extracts exactly assigneeCount top eligible clients into longestSinceClients', () => {
    const single = splitDutyPoolClients(sampleClients, ['c-4'], 1, true);
    expect(single.longestSinceClients.map((c) => c.id)).toEqual(['c-1']);
    expect(single.remainingClients.map((c) => c.id)).toEqual(['c-2', 'c-3', 'c-4']);

    const double = splitDutyPoolClients(sampleClients, ['c-4'], 2, true);
    expect(double.longestSinceClients.map((c) => c.id)).toEqual(['c-1', 'c-2']);
    expect(double.remainingClients.map((c) => c.id)).toEqual(['c-3', 'c-4']);
  });

  it('never puts excluded clients into longestSinceClients on shortfall', () => {
    const result = splitDutyPoolClients(sampleClients, ['c-2', 'c-4'], 3, true);
    expect(result.longestSinceClients.map((c) => c.id)).toEqual(['c-1', 'c-3']);
    expect(result.remainingClients.map((c) => c.id)).toEqual(['c-2', 'c-4']);
  });

  it('returns empty longestSinceClients when all clients are excluded', () => {
    const result = splitDutyPoolClients(
      sampleClients,
      ['c-1', 'c-2', 'c-3', 'c-4'],
      2,
      true
    );
    expect(result.longestSinceClients).toEqual([]);
    expect(result.remainingClients).toEqual(sampleClients);
  });
});

describe('wizardHint & Duty.description schemas and resolveSlotWizardHint', () => {
  it('accepts optional Duty.description and TemplateSlot.wizardHint', () => {
    const duty = DutySchema.parse({
      id: 'duty-1',
      name: 'Küchendienst',
      symbolId: 'sym-kitchen-duty',
      assigneeCount: 1,
      excludedClientIds: [],
    });
    expect(duty.description).toBeNull();

    const created = CreateDutyInputSchema.parse({
      name: 'Wäsche',
      description: '  Handtücher einsammeln  ',
    });
    expect(created.description).toBe('Handtücher einsammeln');

    const cleared = UpdateDutyInputSchema.parse({ description: null });
    expect(cleared.description).toBeNull();

    const slot = TemplateSlotSchema.parse({
      id: 'slot-1',
      templateId: 'tpl-1',
      section: 'chronology',
      sortOrder: 1,
      startTime: '10:00',
      endTime: '11:00',
      title: 'Angebot',
      slotType: 'activity',
      fillMode: 'prompt_daily',
      fixedSymbolId: null,
      dutyId: null,
      wizardHint: 'Bitte heute Wetter prüfen',
    });
    expect(slot.wizardHint).toBe('Bitte heute Wetter prüfen');
    expect(slot.allowAlternative).toBe(false);

    const slotInput = TemplateSlotInputSchema.parse({
      section: 'plan_info',
      sortOrder: 1,
      title: 'Tagesinfo',
      slotType: 'info',
      wizardHint: '  Wetter oder Ausflug eintragen  ',
    });
    expect(slotInput.wizardHint).toBe('Wetter oder Ausflug eintragen');
    expect(slotInput.allowAlternative).toBe(false);
  });

  it('resolves slot wizardHint > duty description > null precedence', () => {
    expect(
      resolveSlotWizardHint(
        { slotType: 'duty', wizardHint: '  Heute inkl. Spülmaschine  ' },
        { description: 'Tisch abräumen' }
      )
    ).toBe('Heute inkl. Spülmaschine');

    expect(
      resolveSlotWizardHint(
        { slotType: 'duty', wizardHint: '   ' },
        { description: '  Tisch abräumen  ' }
      )
    ).toBe('Tisch abräumen');

    expect(
      resolveSlotWizardHint(
        { slotType: 'activity', wizardHint: null },
        { description: 'Sollte ignoriert werden' }
      )
    ).toBeNull();

    expect(
      resolveSlotWizardHint(
        { slotType: 'duty', wizardHint: null },
        { description: '   ' }
      )
    ).toBeNull();
  });
});

describe('Portable Template File v2 & Resolution schemas', () => {
  it('enforces v2 SlotSection and SlotType enums and allowAlternative defaults', () => {
    expect(SlotSectionSchema.safeParse('chronology').success).toBe(true);
    expect(SlotSectionSchema.safeParse('plan_info').success).toBe(true);
    expect(SlotSectionSchema.safeParse('sub_chronology').success).toBe(false);

    for (const valid of ['meal', 'activity', 'duty', 'info']) {
      expect(SlotTypeSchema.safeParse(valid).success).toBe(true);
    }
    for (const legacy of [
      'symbol_person_assoc',
      'simple_symbol',
      'activity_group',
      'activity_group_alt',
    ]) {
      expect(SlotTypeSchema.safeParse(legacy).success).toBe(false);
    }

    const withAlt = TemplateSlotInputSchema.parse({
      section: 'chronology',
      sortOrder: 1,
      title: 'Nachmittag',
      slotType: 'activity',
      allowAlternative: true,
    });
    expect(withAlt.allowAlternative).toBe(true);

    const viewConfig = TemplateViewConfigSchema.parse({});
    expect('showSubSteps' in viewConfig).toBe(false);

    const templateView = TemplateViewSchema.parse({
      id: 'v1',
      templateId: 'tpl-1',
      name: 'Speisesaal',
      viewType: 'group_overview',
      isDefault: true,
      config: viewConfig,
    });
    expect('targetClientId' in templateView).toBe(false);

    const viewInput = TemplateViewInputSchema.parse({
      name: 'Einzelansicht',
      viewType: 'single_client',
      config: viewConfig,
    });
    expect(viewInput.isDefault).toBe(false);
  });

  it('validates PortableTemplateFileSchema and sub-schemas', () => {
    const dutySpec = PortableDutySpecSchema.parse({
      name: 'Küchendienst',
      symbol: 'duty:kitchen',
      assigneeCount: 2,
      nameTranslations: { en: 'Kitchen Duty' },
      description: 'Tisch decken und abräumen',
    });
    expect(dutySpec.assigneeCount).toBe(2);

    const slot = PortableSlotSchema.parse({
      id: 'slot-afternoon',
      title: 'Nachmittags-Angebot',
      startTime: '14:00',
      endTime: '16:00',
      type: 'activity',
      allowAlternative: true,
    });
    expect(slot.fillMode).toBe('prompt_daily');
    expect(slot.allowAlternative).toBe(true);

    const view = PortableTemplateViewSchema.parse({
      id: 'view-tv',
      name: 'Speisesaal TV',
      viewType: 'group_overview',
      isDefault: true,
      config: {
        chronologyWindowMode: 'current_and_next',
        layoutMode: 'tv_landscape',
      },
    });
    expect(view.config.includedSections).toEqual(['chronology', 'plan_info']);

    const file = PortableTemplateFileSchema.parse({
      $schema: './plan-e-template-v2.schema.json',
      format: 'plan-e-template-v2',
      name: 'Basis-Tagesplan',
      chronology: [slot],
      planInfo: [
        {
          id: 'slot-kitchen',
          title: 'Küchendienst',
          type: 'duty',
          duty: dutySpec,
        },
      ],
      views: [view],
    });
    expect(file.description).toBe('');
    expect(file.enableSpecialAppointments).toBe(true);
    expect(file.chronology).toHaveLength(1);
    expect(file.planInfo).toHaveLength(1);
    expect(file.views).toHaveLength(1);

    expect(
      PortableTemplateFileSchema.safeParse({
        format: 'plan-e-template-v1',
        name: 'Alt',
      }).success
    ).toBe(false);
  });

  it('validates resolution issues, import preview/commit, and TEMPLATE_V2_JSON_SCHEMA', () => {
    const missingDuty = MissingDutyIssueSchema.parse({
      slotId: 'slot-duty-1',
      slotTitle: 'Gartendienst',
      dutySpec: { name: 'Gartendienst', assigneeCount: 1 },
    });
    const missingSymbol = MissingSymbolIssueSchema.parse({
      slotId: 'slot-info-1',
      slotTitle: 'Tagesinfo',
      symbolRef: 'custom:unknown',
    });
    const issues = TemplateResolutionIssuesSchema.parse({
      missingDuties: [missingDuty],
      missingSymbols: [missingSymbol],
    });

    const template = TemplateSchema.parse({
      id: 'tpl-imported',
      name: 'Importiert',
      description: '',
      enableSpecialAppointments: true,
      slots: [],
      unresolvedIssues: issues,
      filePath: 'data/templates/imported.json',
    });
    expect(template.unresolvedIssues?.missingDuties).toHaveLength(1);
    expect(template.filePath).toBe('data/templates/imported.json');

    expect(
      DutyResolutionActionSchema.parse({ slotId: 's1', action: 'create' })
    ).toEqual({ slotId: 's1', action: 'create' });
    expect(
      DutyResolutionActionSchema.parse({ slotId: 's1', action: 'map', dutyId: 'd1' })
    ).toEqual({ slotId: 's1', action: 'map', dutyId: 'd1' });
    expect(
      DutyResolutionActionSchema.parse({ slotId: 's1', action: 'remove' })
    ).toEqual({ slotId: 's1', action: 'remove' });
    expect(
      DutyResolutionActionSchema.safeParse({ slotId: 's1', action: 'map' }).success
    ).toBe(false);

    expect(
      SymbolResolutionActionSchema.parse({ slotId: 's2', symbolId: 'sym-1' })
    ).toEqual({ slotId: 's2', symbolId: 'sym-1' });

    const previewInput = ImportTemplatePreviewInputSchema.parse({
      fileContent: { format: 'plan-e-template-v2', name: 'Test' },
      suggestedId: 'tpl-test',
    });
    expect(previewInput.suggestedId).toBe('tpl-test');

    const previewResponse = ImportTemplatePreviewResponseSchema.parse({
      valid: true,
      suggestedId: 'tpl-test',
      name: 'Test',
      description: '',
      slotCount: 0,
      viewCount: 0,
      missingDuties: [],
      missingSymbols: [],
    });
    expect(previewResponse.errors).toEqual([]);

    const commitInput = ImportTemplateCommitInputSchema.parse({
      fileContent: {},
    });
    expect(commitInput.overwrite).toBe(false);
    expect(commitInput.dutyResolutions).toEqual([]);
    expect(commitInput.symbolResolutions).toEqual([]);

    const resolveInput = ResolveTemplateIssuesInputSchema.parse({});
    expect(resolveInput.dutyResolutions).toEqual([]);
    expect(resolveInput.symbolResolutions).toEqual([]);

    expect(TEMPLATE_V2_JSON_SCHEMA.$schema).toBe(
      'http://json-schema.org/draft-07/schema#'
    );
    expect(TEMPLATE_V2_JSON_SCHEMA.properties.format.const).toBe(
      'plan-e-template-v2'
    );
    expect(TEMPLATE_V2_JSON_SCHEMA.definitions.SlotType.enum).toEqual([
      'meal',
      'activity',
      'duty',
      'info',
    ]);
  });
});

describe('Phase 4.5 Symbol subcategories, usage history, picker categories & pastel themes', () => {
  it('validates subcategory on SymbolItemSchema, UpdateSymbolInputSchema, and LibraryZipManifestSchema', () => {
    const defaultSym = SymbolItemSchema.parse({
      id: 'sym-1',
      libraryId: 'lib-1',
      label: 'Spaziergang',
      imageUrl: '/walk.svg',
      category: 'activities',
      tags: [],
      synonyms: [],
      customProps: {},
    });
    expect(defaultSym.subcategory).toBeNull();

    const subSym = SymbolItemSchema.parse({
      id: 'sym-2',
      libraryId: 'lib-1',
      label: 'Fußball',
      imageUrl: '/soccer.svg',
      category: 'activities',
      subcategory: 'Draußen & Bewegung',
      tags: [],
      synonyms: [],
      customProps: {},
    });
    expect(subSym.subcategory).toBe('Draußen & Bewegung');

    expect(
      UpdateSymbolInputSchema.parse({ subcategory: '  Getränke  ' }).subcategory
    ).toBe('Getränke');
    expect(UpdateSymbolInputSchema.parse({ subcategory: null }).subcategory).toBeNull();
    expect(
      UpdateSymbolInputSchema.safeParse({ subcategory: 'x'.repeat(41) }).success
    ).toBe(false);

    const zipParsed = LibraryZipManifestSchema.parse({
      format: 'plan-e-symbol-library-v1',
      name: 'Set',
      exportedAt: '2026-12-12T10:00:00Z',
      symbols: [
        {
          file: 'images/0-tea.svg',
          label: 'Tee',
          category: 'food',
          subcategory: '  Getränke  ',
        },
      ],
    });
    expect(zipParsed.symbols[0].subcategory).toBe('Getränke');
    expect(
      LibraryZipManifestSchema.safeParse({
        format: 'plan-e-symbol-library-v1',
        name: 'Set',
        exportedAt: '2026-12-12T10:00:00Z',
        symbols: [{ file: 'a.svg', label: 'A', category: 'food', subcategory: '   ' }],
      }).success
    ).toBe(false);
  });

  it('validates SPECIAL_APPOINTMENTS_SLOT_KEY, RecordSymbolUsageInputSchema, and SymbolUsageHistoryEntrySchema', () => {
    expect(SPECIAL_APPOINTMENTS_SLOT_KEY).toBe('__special_appointments__');

    const usageInput = RecordSymbolUsageInputSchema.parse({
      symbolId: 'sym-walk',
      templateId: 'basis-tagesplan',
      slotId: 'slot-forenoon',
      planDate: '2026-12-12',
    });
    expect(usageInput).toEqual({
      symbolId: 'sym-walk',
      templateId: 'basis-tagesplan',
      slotId: 'slot-forenoon',
      planDate: '2026-12-12',
    });
    expect(
      RecordSymbolUsageInputSchema.safeParse({
        symbolId: 'sym-walk',
        planDate: '12.12.2026',
      }).success
    ).toBe(false);

    const historyEntry = SymbolUsageHistoryEntrySchema.parse({
      id: 'hist-1',
      symbolId: 'sym-walk',
      templateId: 'basis-tagesplan',
      slotId: SPECIAL_APPOINTMENTS_SLOT_KEY,
      planDate: '2026-12-12',
      usedAt: '2026-12-12T09:15:00.000Z',
    });
    expect(historyEntry.slotId).toBe('__special_appointments__');

    const nullableHistory = SymbolUsageHistoryEntrySchema.parse({
      id: 'hist-2',
      symbolId: 'sym-walk',
      templateId: null,
      slotId: null,
      planDate: null,
      usedAt: '2026-12-12T09:15:00.000Z',
    });
    expect(nullableHistory.templateId).toBeNull();
  });

  it('validates manual admin pickerCategory fields across Duty, Slot, Template, Portable, and JSON schemas', () => {
    const defaultDuty = DutySchema.parse({
      id: 'duty-1',
      name: 'Küchendienst',
      symbolId: null,
      assigneeCount: 1,
      excludedClientIds: [],
    });
    expect(defaultDuty.pickerCategory).toBe('duties');

    const overviewDuty = DutySchema.parse({
      id: 'duty-2',
      name: 'Freier Dienst',
      symbolId: null,
      pickerCategory: null,
      assigneeCount: 1,
      excludedClientIds: [],
    });
    expect(overviewDuty.pickerCategory).toBeNull();

    expect(
      CreateDutyInputSchema.parse({ name: 'Garten', pickerCategory: '  places  ' })
        .pickerCategory
    ).toBe('places');
    expect(
      UpdateDutyInputSchema.parse({ pickerCategory: null }).pickerCategory
    ).toBeNull();
    expect(
      PortableDutySpecSchema.parse({ name: 'Garten', pickerCategory: '  duties ' })
        .pickerCategory
    ).toBe('duties');

    const defaultSlot = TemplateSlotSchema.parse({
      id: 's1',
      templateId: 'tpl-1',
      section: 'chronology',
      sortOrder: 1,
      startTime: '10:00',
      endTime: '11:00',
      title: 'Angebot',
      slotType: 'activity',
      fillMode: 'prompt_daily',
      fixedSymbolId: null,
      dutyId: null,
    });
    expect(defaultSlot.pickerCategory).toBeNull();
    expect(defaultSlot.alternativePickerCategory).toBeNull();

    const slotInput = TemplateSlotInputSchema.parse({
      section: 'chronology',
      sortOrder: 1,
      title: 'Nachmittag',
      slotType: 'activity',
      allowAlternative: true,
      pickerCategory: '  activities  ',
      alternativePickerCategory: '  places  ',
    });
    expect(slotInput.pickerCategory).toBe('activities');
    expect(slotInput.alternativePickerCategory).toBe('places');

    const portableFile = PortableTemplateFileSchema.parse({
      format: 'plan-e-template-v2',
      name: 'Test',
      specialAppointmentsPickerCategory: '  appointments  ',
      chronology: [
        {
          id: 's1',
          title: 'Essen',
          type: 'meal',
          pickerCategory: '  food  ',
          alternativePickerCategory: null,
        },
      ],
    });
    expect(portableFile.specialAppointmentsPickerCategory).toBe('appointments');
    expect(portableFile.chronology[0].pickerCategory).toBe('food');
    expect(portableFile.chronology[0].alternativePickerCategory).toBeNull();

    const tpl = TemplateSchema.parse({
      id: 'tpl-1',
      name: 'Basis',
      description: '',
      enableSpecialAppointments: true,
      slots: [],
    });
    expect(tpl.specialAppointmentsPickerCategory).toBeNull();

    expect(
      CreateTemplateInputSchema.parse({
        name: 'Neu',
        specialAppointmentsPickerCategory: '  appointments ',
      }).specialAppointmentsPickerCategory
    ).toBe('appointments');
    expect(
      UpdateTemplateInputSchema.parse({
        name: 'Edit',
        enableSpecialAppointments: true,
        specialAppointmentsPickerCategory: null,
        slots: [],
      }).specialAppointmentsPickerCategory
    ).toBeNull();

    // JSON Schema Draft-07 alignment
    expect(
      TEMPLATE_V2_JSON_SCHEMA.properties.specialAppointmentsPickerCategory
    ).toMatchObject({
      type: ['string', 'null'],
      maxLength: 40,
    });
    expect(
      TEMPLATE_V2_JSON_SCHEMA.definitions.PortableDutySpec.properties.pickerCategory
    ).toMatchObject({
      type: ['string', 'null'],
      maxLength: 40,
    });
    expect(
      TEMPLATE_V2_JSON_SCHEMA.definitions.PortableSlot.properties.pickerCategory
    ).toMatchObject({
      type: ['string', 'null'],
      maxLength: 40,
    });
    expect(
      TEMPLATE_V2_JSON_SCHEMA.definitions.PortableSlot.properties
        .alternativePickerCategory
    ).toMatchObject({
      type: ['string', 'null'],
      maxLength: 40,
    });
  });

  it('provides Sketch-1 pastel category themes, canonical category lists, and slot defaults', () => {
    expect(KNOWN_SYMBOL_CATEGORIES).toEqual([
      'activities',
      'places',
      'vehicles',
      'therapy',
      'school',
      'appointments',
      'food',
      'meals',
      'duties',
      'hygiene',
    ]);
    expect(CANONICAL_NEIGHBORHOOD_CATEGORIES).toEqual([
      'activities',
      'places',
      'vehicles',
      'therapy',
      'school',
    ]);
    expect(DEFAULT_DUTY_PICKER_CATEGORY).toBe('duties');
    expect(DEFAULT_SPECIAL_APPOINTMENTS_PICKER_CATEGORY).toBeNull();

    expect(getDefaultSlotPickerCategory('meal')).toBe('food');
    expect(getDefaultSlotPickerCategory('duty')).toBe('duties');
    expect(getDefaultSlotPickerCategory('activity')).toBeNull();
    expect(getDefaultSlotPickerCategory('info')).toBeNull();

    const hexRegex = /^#[0-9a-fA-F]{6}$/;
    const zoneBgs = new Set<string>();
    for (const key of KNOWN_SYMBOL_CATEGORIES) {
      const theme = getCategoryTheme(key);
      expect(theme.key).toBe(key);
      expect(theme.zoneBg).toMatch(hexRegex);
      expect(theme.zoneBorder).toMatch(hexRegex);
      expect(theme.subIslandBg).toMatch(hexRegex);
      expect(theme.subIslandBorder).toMatch(hexRegex);
      expect(theme.pillBg).toMatch(hexRegex);
      expect(theme.pillBorder).toMatch(hexRegex);
      expect(theme.pillText).toMatch(hexRegex);
      expect(theme.accentText).toMatch(hexRegex);
      zoneBgs.add(theme.zoneBg);
    }
    // All 10 built-in categories have distinct zone backgrounds
    expect(zoneBgs.size).toBe(10);

    // Custom categories get deterministic valid hex pastel palettes
    const customA1 = getCategoryTheme('custom_animals');
    const customA2 = getCategoryTheme('custom_animals');
    expect(customA1).toEqual(customA2);
    expect(customA1.key).toBe('custom_animals');
    expect(customA1.zoneBg).toMatch(hexRegex);
    expect(customA1.pillText).toMatch(hexRegex);
  });

  it('defaults showCardLabels to true in TemplateViewConfig and supports toggling it off', () => {
    const defaulted = TemplateViewConfigSchema.parse({});
    expect(defaulted.showCardLabels).toBe(true);

    const hidden = TemplateViewConfigSchema.parse({ showCardLabels: false });
    expect(hidden.showCardLabels).toBe(false);

    for (const vt of [
      'group_overview',
      'single_client',
      'current_item_focus',
      'custom_sections',
    ] as const) {
      expect(getDefaultViewConfig(vt).showCardLabels).toBe(true);
    }

    expect(
      TEMPLATE_V2_JSON_SCHEMA.definitions.TemplateViewConfig.properties.showCardLabels
    ).toMatchObject({
      type: 'boolean',
      default: true,
    });
  });

  it('validates SavedViewPreset, BootstrapPayload.savedViews, PreviewDisplayPlanInput, StatelessViewPreviewInput, and plan-e-template-v2.schema.json with composition', () => {
    const kitchenPreset = BUILT_IN_VIEW_PRESETS.find((p) => p.id === 'kitchen_board')!;
    const saved = SavedViewPresetSchema.parse({
      id: 'sv-1',
      name: 'Mein Küchen-Board',
      viewType: kitchenPreset.viewType,
      config: kitchenPreset.config,
      createdAt: '2026-12-26T10:00:00.000Z',
      updatedAt: '2026-12-26T10:00:00.000Z',
    });
    expect(saved.description).toBe('');
    expect(saved.isBuiltin).toBe(false);
    expect(saved.config.composition?.canvasLayout).toBe('split_horizontal');

    const createSaved = CreateSavedViewInputSchema.parse({
      name: 'Flur',
      viewType: 'group_overview',
      config: kitchenPreset.config,
    });
    expect(createSaved.description).toBe('');

    const updateSaved = UpdateSavedViewInputSchema.parse({
      name: 'Flur Neu',
    });
    expect(updateSaved.name).toBe('Flur Neu');

    const bootstrap = BootstrapPayloadSchema.parse({
      people: [],
      libraries: [],
      symbols: [],
      templates: [],
      views: [],
      displays: [],
      todayDate: '2026-12-26',
      todayPlan: null,
    });
    expect(bootstrap.savedViews).toEqual([]);

    const plan = {
      templateId: 'tpl-1',
      presentClientIds: [],
      presentStaffIds: [],
      slotEntries: {},
    };
    const previewDisplay = PreviewDisplayPlanInputSchema.parse({
      date: '2026-12-26',
      plan,
      viewType: 'custom_sections',
      viewConfig: { composition: kitchenPreset.config.composition },
      targetClientId: null,
      language: 'en',
    });
    expect(previewDisplay.viewConfig?.composition?.presetId).toBe('kitchen_board');

    const statelessPreview = StatelessViewPreviewInputSchema.parse({
      date: '2026-12-26',
      plan,
      viewType: 'custom_sections',
      viewConfig: { composition: kitchenPreset.config.composition },
    });
    expect(statelessPreview.language).toBe('de');

    // Verify data/templates/plan-e-template-v2.schema.json matches TEMPLATE_V2_JSON_SCHEMA exactly
    const schemaPath = path.resolve(
      process.cwd(),
      'data/templates/plan-e-template-v2.schema.json'
    );
    const diskSchema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
    expect(diskSchema).toEqual(TEMPLATE_V2_JSON_SCHEMA);

    // Lightweight Draft-07 validator covering types, enums, required, additionalProperties, min/max, $ref
    function validateDraft07(
      value: unknown,
      schemaNode: Record<string, unknown>,
      root: Record<string, unknown>,
      at = '$'
    ): string[] {
      const errors: string[] = [];
      if (typeof schemaNode.$ref === 'string') {
        const defName = schemaNode.$ref.replace('#/definitions/', '');
        const defs = root.definitions as Record<string, Record<string, unknown>>;
        const target = defs[defName];
        if (!target) return [`Missing $ref ${schemaNode.$ref} at ${at}`];
        return validateDraft07(value, target, root, at);
      }
      if (Array.isArray(schemaNode.anyOf)) {
        const branches = schemaNode.anyOf as Record<string, unknown>[];
        if (!branches.some((b) => validateDraft07(value, b, root, at).length === 0)) {
          errors.push(`Failed anyOf at ${at}`);
        }
        return errors;
      }
      if (schemaNode.const !== undefined && value !== schemaNode.const) {
        errors.push(`Expected const ${String(schemaNode.const)} at ${at}`);
      }
      if (Array.isArray(schemaNode.enum) && !schemaNode.enum.includes(value)) {
        errors.push(`Expected enum ${JSON.stringify(schemaNode.enum)} at ${at}, got ${String(value)}`);
      }
      if (schemaNode.type !== undefined) {
        const types = Array.isArray(schemaNode.type)
          ? (schemaNode.type as string[])
          : [schemaNode.type as string];
        const actualType =
          value === null
            ? 'null'
            : Array.isArray(value)
              ? 'array'
              : typeof value === 'number' && Number.isInteger(value)
                ? 'integer'
                : typeof value;
        const typeOk =
          types.includes(actualType) ||
          (actualType === 'integer' && types.includes('number'));
        if (!typeOk) {
          errors.push(`Expected type ${types.join('|')} at ${at}, got ${actualType}`);
          return errors;
        }
      }
      if (typeof value === 'string') {
        if (typeof schemaNode.minLength === 'number' && value.length < schemaNode.minLength) {
          errors.push(`minLength at ${at}`);
        }
        if (typeof schemaNode.maxLength === 'number' && value.length > schemaNode.maxLength) {
          errors.push(`maxLength at ${at}`);
        }
      }
      if (typeof value === 'number') {
        if (typeof schemaNode.minimum === 'number' && value < schemaNode.minimum) {
          errors.push(`minimum at ${at}`);
        }
        if (typeof schemaNode.maximum === 'number' && value > schemaNode.maximum) {
          errors.push(`maximum at ${at}`);
        }
      }
      if (Array.isArray(value)) {
        if (typeof schemaNode.minItems === 'number' && value.length < schemaNode.minItems) {
          errors.push(`minItems at ${at}`);
        }
        if (schemaNode.items && typeof schemaNode.items === 'object') {
          value.forEach((item, i) => {
            errors.push(
              ...validateDraft07(
                item,
                schemaNode.items as Record<string, unknown>,
                root,
                `${at}[${i}]`
              )
            );
          });
        }
      }
      if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
        const obj = value as Record<string, unknown>;
        const props = (schemaNode.properties ?? {}) as Record<
          string,
          Record<string, unknown>
        >;
        if (Array.isArray(schemaNode.required)) {
          for (const req of schemaNode.required as string[]) {
            if (!(req in obj)) errors.push(`Missing required ${req} at ${at}`);
          }
        }
        for (const [k, v] of Object.entries(obj)) {
          if (k in props) {
            errors.push(...validateDraft07(v, props[k], root, `${at}.${k}`));
          } else if (schemaNode.additionalProperties === false) {
            errors.push(`Unexpected additionalProperty ${k} at ${at}`);
          } else if (
            schemaNode.additionalProperties &&
            typeof schemaNode.additionalProperties === 'object'
          ) {
            errors.push(
              ...validateDraft07(
                v,
                schemaNode.additionalProperties as Record<string, unknown>,
                root,
                `${at}.${k}`
              )
            );
          }
        }
      }
      return errors;
    }

    const templateWithComposition = PortableTemplateFileSchema.parse({
      $schema: './plan-e-template-v2.schema.json',
      format: 'plan-e-template-v2',
      name: 'Wohnbereich mit Composable View',
      chronology: [
        {
          id: 'slot-lunch',
          title: 'Mittagessen',
          startTime: '12:00',
          endTime: '13:00',
          type: 'meal',
        },
      ],
      planInfo: [
        {
          id: 'slot-kitchen',
          title: 'Küchendienst',
          type: 'duty',
        },
      ],
      views: [
        {
          id: 'view-kitchen',
          name: 'Küchen- & Essens-Board',
          viewType: 'custom_sections',
          config: kitchenPreset.config,
        },
      ],
    });

    expect(validateDraft07(templateWithComposition, diskSchema, diskSchema)).toEqual([]);

    const basisTemplate = JSON.parse(
      fs.readFileSync(
        path.resolve(process.cwd(), 'data/templates/basis-tagesplan.json'),
        'utf8'
      )
    );
    expect(validateDraft07(basisTemplate, diskSchema, diskSchema)).toEqual([]);

    const wochenendeTemplate = JSON.parse(
      fs.readFileSync(
        path.resolve(process.cwd(), 'data/templates/wochenende.json'),
        'utf8'
      )
    );
    expect(validateDraft07(wochenendeTemplate, diskSchema, diskSchema)).toEqual([]);
    expect(basisTemplate.views).toEqual([]);
    expect(wochenendeTemplate.views).toEqual([]);
    expect(
      basisTemplate.chronology.every(
        (s: { tags?: string[] }) => Array.isArray(s.tags) && s.tags.length > 0
      )
    ).toBe(true);
    expect(
      wochenendeTemplate.chronology.every(
        (s: { tags?: string[] }) => Array.isArray(s.tags) && s.tags.length > 0
      )
    ).toBe(true);
  });

  it('validates Stage 1 TemplateSlot.tags, omitted views, linkedViewId/clientSubsetIds, and DisplayRenderPayload extensions', () => {
    const slotDefaultTags = TemplateSlotSchema.parse({
      id: 's1',
      templateId: 'tpl-1',
      section: 'chronology',
      sortOrder: 1,
      startTime: '08:00',
      endTime: '09:00',
      title: 'Frühstück',
      slotType: 'meal',
      fillMode: 'fixed',
      fixedSymbolId: null,
      dutyId: null,
    });
    expect(slotDefaultTags.tags).toEqual([]);

    const slotWithTags = TemplateSlotInputSchema.parse({
      section: 'chronology',
      sortOrder: 1,
      title: 'Morgenrunde',
      slotType: 'activity',
      tags: ['  morning  ', 'activity'],
    });
    expect(slotWithTags.tags).toEqual(['morning', 'activity']);
    expect(
      PortableSlotSchema.safeParse({
        id: 's-bad',
        title: 'Bad',
        type: 'info',
        tags: [''],
      }).success
    ).toBe(false);

    const legacyFileWithoutViews = PortableTemplateFileSchema.parse({
      format: 'plan-e-template-v2',
      name: 'Ohne Views',
      chronology: [
        {
          id: 's-1',
          title: 'Abend',
          type: 'meal',
          tags: ['evening', 'meal'],
        },
      ],
    });
    expect(legacyFileWithoutViews.views).toEqual([]);
    expect(legacyFileWithoutViews.chronology[0].tags).toEqual(['evening', 'meal']);

    const display = DisplaySchema.parse({
      id: 'disp-1',
      name: 'Flur',
      activeOverrideViewId: null,
    });
    expect(display.linkedViewId).toBeNull();
    expect(display.clientSubsetIds).toEqual([]);

    const createDisplay = CreateDisplayInputSchema.parse({
      name: 'Wohnbereich A',
      linkedViewId: 'sv-1',
      clientSubsetIds: ['c1', 'c2'],
    });
    expect(createDisplay.linkedViewId).toBe('sv-1');
    expect(createDisplay.clientSubsetIds).toEqual(['c1', 'c2']);

    const partialUpdate = UpdateDisplayInputSchema.parse({ name: 'Neu' });
    expect(partialUpdate.linkedViewId).toBeUndefined();
    expect(partialUpdate.clientSubsetIds).toBeUndefined();

    const preview = PreviewDisplayPlanInputSchema.parse({
      date: '2026-12-31',
      plan: {
        templateId: 'tpl-1',
        presentClientIds: [],
        presentStaffIds: [],
        slotEntries: {},
      },
    });
    expect(preview.linkedViewId).toBeNull();
    expect(preview.clientSubsetIds).toEqual([]);

    const stateless = StatelessViewPreviewInputSchema.parse({
      date: '2026-12-31',
      plan: {
        templateId: 'tpl-1',
        presentClientIds: [],
        presentStaffIds: [],
        slotEntries: {},
      },
      viewType: 'custom_sections',
      linkedViewId: 'sv-2',
      clientSubsetIds: ['c3'],
    });
    expect(stateless.linkedViewId).toBe('sv-2');
    expect(stateless.clientSubsetIds).toEqual(['c3']);

    const structuredPayload = DisplayRenderPayloadSchema.parse({
      mode: 'structured',
      display,
      view: {
        id: 'v-1',
        templateId: 'tpl-1',
        name: 'View',
        viewType: 'custom_sections',
        isDefault: false,
        config: {},
      },
      date: '2026-12-31',
      templateName: 'Basis',
      presentClients: [],
      presentStaff: [],
      slots: [],
      specialAppointments: [],
      updatedAt: '2026-12-31T10:00:00.000Z',
      serverTimeIso: '2026-12-31T10:00:00.000Z',
    });
    expect(structuredPayload.mode).toBe('structured');
    if (structuredPayload.mode === 'structured') {
      expect(structuredPayload.isUnplanned).toBe(false);
      expect(structuredPayload.staticSymbols).toEqual({});
    }
  });
});
