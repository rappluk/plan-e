import { describe, expect, it } from 'vitest';
import {
  ALWAYS_ON_BLOCK_KINDS,
  ComposableViewSpecSchema,
  DATA_BEARING_BLOCK_KINDS,
  StaticBoardItemSchema,
  ViewBlockFilterSchema,
  ViewBlockKindSchema,
  ViewBlockPresentationSchema,
  ViewBlockZoneSchema,
  ViewCanvasLayoutSchema,
  ViewClientScopeSchema,
  ViewCompletedModeSchema,
  ViewDensitySchema,
  ViewEmptyStateModeSchema,
  ViewEntryKindSchema,
  ViewLayoutBlockSchema,
  ViewOrientationHintSchema,
  ViewPresentationRulesSchema,
  ViewStaffScopeSchema,
  ViewTimeWindowSchema,
  BUILT_IN_VIEW_PRESETS,
  applyLegacyPatchToComposition,
  buildSamplePreviewPlan,
  createBlankViewPreset,
  deriveCompositionCapabilities,
  getBuiltInViewPreset,
  isAlwaysOnBlockKind,
  isDataBearingBlockKind,
  normalizeBlocksForLayout,
  normalizeUnifiedBlockFilter,
  pruneCompositionSlotIds,
  remapCompositionSlotIds,
  resolveEffectiveViewComposition,
  selectBlockContent,
  syncLegacyConfigFromComposition,
} from './viewComposition.js';
import {
  SaveDailyPlanInputSchema,
  TemplateViewConfigSchema,
  type Duty,
  type Person,
  type ProjectedCard,
  type ProjectedSlot,
  type ResolvedPerson,
  type SymbolItem,
  type Template,
  type TemplateSlot,
} from './schemas.js';

function makePerson(id: string, name: string, role: 'staff' | 'client'): ResolvedPerson {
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
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

function makeSymbol(id: string, label: string, category: string): SymbolItem {
  return {
    id,
    libraryId: 'lib-1',
    label,
    imageUrl: `/${id}.webp`,
    category,
    subcategory: null,
    categoryPaths: [[category]],
    validForDate: null,
    tags: [],
    synonyms: [],
    translations: {},
    customProps: {},
  };
}

function makeSlot(
  id: string,
  title: string,
  slotType: TemplateSlot['slotType'],
  section: TemplateSlot['section'],
  startTime: string | null,
  endTime: string | null,
  sortOrder = 1,
  tags: string[] = []
): TemplateSlot {
  return {
    id,
    templateId: 'tpl-1',
    section,
    sortOrder,
    startTime,
    endTime,
    title,
    slotType,
    fillMode: 'prompt_daily',
    allowAlternative: slotType === 'activity',
    fixedSymbolId: null,
    dutyId: null,
    pickerCategory: null,
    alternativePickerCategory: null,
    tags,
  };
}

function makeProjectedSlot(
  slot: TemplateSlot,
  cards: ProjectedCard[] = []
): ProjectedSlot {
  return { slot, cards };
}

describe('viewComposition schemas & presets', () => {
  it('validates enum schemas and excludes legacy header/header_banner values', () => {
    for (const layout of [
      'single_column',
      'sidebar_main',
      'split_horizontal',
      'split_vertical',
      'grid',
    ]) {
      expect(ViewCanvasLayoutSchema.safeParse(layout).success).toBe(true);
    }

    for (const zone of ['sidebar', 'main', 'secondary', 'footer']) {
      expect(ViewBlockZoneSchema.safeParse(zone).success).toBe(true);
    }
    expect(ViewBlockZoneSchema.safeParse('header').success).toBe(false);

    for (const kind of [
      'schedule_window',
      'slot_cards',
      'appointments_list',
      'client_focus_card',
      'text_note_banner',
      'static_card',
      'static_board',
      'staff_roster',
      'clock_widget',
      'image_poster',
    ]) {
      expect(ViewBlockKindSchema.safeParse(kind).success).toBe(true);
    }
    expect(ViewBlockKindSchema.safeParse('header_banner').success).toBe(false);

    expect(ALWAYS_ON_BLOCK_KINDS).toEqual([
      'text_note_banner',
      'static_card',
      'static_board',
      'clock_widget',
      'image_poster',
    ]);
    expect(DATA_BEARING_BLOCK_KINDS).toEqual([
      'schedule_window',
      'slot_cards',
      'appointments_list',
      'client_focus_card',
      'staff_roster',
    ]);
    expect(isAlwaysOnBlockKind('static_board')).toBe(true);
    expect(isAlwaysOnBlockKind('staff_roster')).toBe(false);
    expect(isDataBearingBlockKind('staff_roster')).toBe(true);
    expect(isDataBearingBlockKind('clock_widget')).toBe(false);

    expect(ViewTimeWindowSchema.options).toEqual([
      'all_today',
      'current',
      'next',
      'current_and_next',
      'upcoming_pair',
      'remaining_today',
      'pinned_slot',
      'time_range',
      'rolling_window',
    ]);
    expect(ViewEntryKindSchema.options).toEqual([
      'meals',
      'activities',
      'duties',
      'infos',
      'appointments',
    ]);
    expect(ViewClientScopeSchema.options).toEqual([
      'all_clients',
      'display_target',
      'client_subset',
      'hide_clients',
    ]);
    expect(ViewStaffScopeSchema.options).toEqual(['show', 'hide']);
    expect(ViewCompletedModeSchema.options).toEqual([
      'dimmed_with_check',
      'hide',
      'normal',
    ]);
    expect(ViewDensitySchema.options).toEqual(['spacious', 'balanced', 'compact']);
    expect(ViewOrientationHintSchema.options).toEqual([
      'auto',
      'landscape',
      'portrait',
    ]);
    expect(ViewEmptyStateModeSchema.options).toEqual([
      'calm_message',
      'free_time',
      'hide_block',
    ]);
  });

  it('applies schema defaults and enforces validation bounds', () => {
    const filter = ViewBlockFilterSchema.parse({});
    expect(filter).toEqual({
      sections: ['chronology', 'plan_info'],
      slotTypes: [],
      slotIds: [],
      slotTitles: [],
      tags: [],
      entryKinds: ['meals', 'activities', 'duties', 'infos', 'appointments'],
      timeWindow: 'all_today',
      timeRangeStart: null,
      timeRangeEnd: null,
      rollingMinutesAhead: 120,
      pinnedSlotId: null,
      pinnedSlotTitle: null,
      clientScope: 'all_clients',
      staffScope: 'show',
      maxItems: null,
    });
    expect(ViewBlockFilterSchema.safeParse({ maxItems: 0 }).success).toBe(false);
    expect(ViewBlockFilterSchema.safeParse({ maxItems: 21 }).success).toBe(false);
    expect(
      ViewBlockFilterSchema.safeParse({ rollingMinutesAhead: 14 }).success
    ).toBe(false);
    expect(
      ViewBlockFilterSchema.safeParse({ rollingMinutesAhead: 721 }).success
    ).toBe(false);

    const blockPres = ViewBlockPresentationSchema.parse({});
    expect(blockPres.showTitle).toBe(true);
    expect(blockPres.emptyStateMessage).toBeNull();
    expect(blockPres.noteText).toBeNull();
    expect(blockPres.symbolId).toBeNull();
    expect(blockPres.imageUrl).toBeNull();
    expect(blockPres.titleTranslations).toEqual({});
    expect(blockPres.noteTranslations).toEqual({});
    expect(blockPres.tone).toBe('amber');
    expect(blockPres.staticItems).toEqual([]);
    expect(blockPres.showCountdown).toBe(true);
    expect(blockPres.showDate).toBe(true);
    expect(blockPres.showWeekday).toBe(true);

    const boardItem = StaticBoardItemSchema.parse({ id: 'item-1' });
    expect(boardItem).toEqual({
      id: 'item-1',
      symbolId: null,
      imageUrl: null,
      label: '',
      labelTranslations: {},
    });

    const pres = ViewPresentationRulesSchema.parse({});
    expect(pres).toMatchObject({
      showWeekdayHeader: true,
      showClock: true,
      colorMode: 'weekday',
      showCardLabels: true,
      showTimeBadges: true,
      showNowIndicator: true,
      showRainAlternatives: true,
      completedItems: 'dimmed_with_check',
      density: 'balanced',
      orientationHint: 'auto',
      emptyStateMode: 'calm_message',
      emptyStateMessage: null,
      sidebarWidthPercent: 22,
      gridColumns: 2,
    });
    expect(
      ViewPresentationRulesSchema.safeParse({ sidebarWidthPercent: 14 }).success
    ).toBe(false);
    expect(
      ViewPresentationRulesSchema.safeParse({ sidebarWidthPercent: 41 }).success
    ).toBe(false);
    expect(ViewPresentationRulesSchema.safeParse({ gridColumns: 5 }).success).toBe(false);

    const block = ViewLayoutBlockSchema.parse({
      id: 'b1',
      zone: 'main',
      kind: 'slot_cards',
    });
    expect(block.flexWeight).toBe(1);
    expect(block.title).toBeNull();

    expect(
      ComposableViewSpecSchema.safeParse({ blocks: [] }).success
    ).toBe(false);

    const spec = ComposableViewSpecSchema.parse({
      blocks: [{ id: 'b1', zone: 'main', kind: 'schedule_window' }],
    });
    expect(spec.canvasLayout).toBe('single_column');
    expect(spec.presetId).toBeNull();
  });

  it('exposes all 6 built-in starting presets plus blank preset helper', () => {
    expect(BUILT_IN_VIEW_PRESETS.map((p) => p.id)).toEqual([
      'group_overview',
      'single_client',
      'current_item_focus',
      'custom_sections',
      'kitchen_board',
      'hallway_anonymous',
    ]);

    for (const preset of BUILT_IN_VIEW_PRESETS) {
      const parsedConfig = TemplateViewConfigSchema.parse(preset.config);
      expect(parsedConfig.composition).toBeDefined();
      expect(parsedConfig.composition?.presetId).toBe(preset.id);
    }

    const kitchen = getBuiltInViewPreset('kitchen_board')!;
    expect(kitchen.config.composition?.canvasLayout).toBe('split_horizontal');
    expect(kitchen.config.composition?.blocks).toHaveLength(2);
    expect(kitchen.config.composition?.blocks[0].filter.slotTypes).toEqual(['meal']);
    expect(kitchen.config.composition?.blocks[1].filter.slotTypes).toEqual(['duty']);

    const hallway = getBuiltInViewPreset('hallway_anonymous')!;
    expect(hallway.config.composition?.canvasLayout).toBe('sidebar_main');
    expect(
      hallway.config.composition?.blocks.every(
        (b) => b.filter.clientScope === 'hide_clients'
      )
    ).toBe(true);

    const blank = createBlankViewPreset();
    expect(blank.id).toBe('blank');
    expect(blank.config.composition?.blocks).toHaveLength(1);
  });
});

describe('composition resolution, syncing, remapping & layout normalization', () => {
  it('synthesizes equivalent ComposableViewSpec for all legacy viewTypes and preserves explicit composition', () => {
    const groupTv = resolveEffectiveViewComposition('group_overview', {
      layoutMode: 'tv_landscape',
      chronologyWindowMode: 'current_and_next',
      includedSections: ['chronology', 'plan_info'],
      showCardLabels: false,
    });
    expect(groupTv.canvasLayout).toBe('sidebar_main');
    expect(groupTv.blocks).toHaveLength(2);
    expect(groupTv.blocks[0].zone).toBe('sidebar');
    expect(groupTv.blocks[0].filter.sections).toEqual(['plan_info']);
    expect(groupTv.blocks[1].zone).toBe('main');
    expect(groupTv.blocks[1].filter.timeWindow).toBe('current_and_next');
    expect(groupTv.presentation.showCardLabels).toBe(false);
    expect(groupTv.presentation.orientationHint).toBe('landscape');

    const singleClient = resolveEffectiveViewComposition('single_client', {
      layoutMode: 'tablet_portrait',
      includedSections: ['chronology', 'plan_info'],
    });
    expect(singleClient.canvasLayout).toBe('single_column');
    expect(singleClient.blocks.every((b) => b.filter.clientScope === 'display_target')).toBe(
      true
    );
    expect(singleClient.presentation.orientationHint).toBe('portrait');

    const focus = resolveEffectiveViewComposition('current_item_focus', {
      focusSlotId: 'slot-lunch',
      showNowIndicator: false,
    });
    expect(focus.blocks[0].filter.timeWindow).toBe('pinned_slot');
    expect(focus.blocks[0].filter.pinnedSlotId).toBe('slot-lunch');
    expect(focus.presentation.showNowIndicator).toBe(false);
    expect(focus.presentation.density).toBe('spacious');

    const custom = resolveEffectiveViewComposition('custom_sections', {
      includedSections: ['plan_info'],
      includedSlotIds: ['slot-duty'],
      colorMode: 'none',
    });
    expect(custom.blocks[0].filter.sections).toEqual(['plan_info']);
    expect(custom.blocks[0].filter.slotIds).toEqual(['slot-duty']);
    expect(custom.presentation.colorMode).toBe('none');

    // Explicit composition takes precedence and returns cloned copy
    const explicit = resolveEffectiveViewComposition('custom_sections', {
      composition: kitchenBoardSpec(),
      showCardLabels: false,
    });
    expect(explicit.canvasLayout).toBe('split_horizontal');
    expect(explicit.presentation.showCardLabels).toBe(true);
  });

  function kitchenBoardSpec() {
    return getBuiltInViewPreset('kitchen_board')!.config.composition!;
  }

  it('syncs legacy config fields from composition and applies legacy patches back to composition', () => {
    const spec = ComposableViewSpecSchema.parse({
      canvasLayout: 'split_horizontal',
      blocks: [
        {
          id: 'b1',
          zone: 'main',
          kind: 'schedule_window',
          filter: {
            sections: ['chronology'],
            slotIds: ['slot-1'],
            timeWindow: 'current_and_next',
          },
        },
        {
          id: 'b2',
          zone: 'secondary',
          kind: 'schedule_window',
          filter: {
            sections: ['plan_info'],
            slotIds: ['slot-2'],
            timeWindow: 'pinned_slot',
            pinnedSlotId: 'slot-2',
          },
        },
      ],
      presentation: {
        orientationHint: 'landscape',
        showCardLabels: false,
        showNowIndicator: false,
        colorMode: 'client',
      },
    });

    const synced = syncLegacyConfigFromComposition('custom_sections', spec);
    expect(synced.includedSections).toEqual(['chronology', 'plan_info']);
    expect(synced.includedSlotIds).toEqual(['slot-1', 'slot-2']);
    expect(synced.focusSlotId).toBe('slot-2');
    expect(synced.chronologyWindowMode).toBe('current_and_next');
    expect(synced.layoutMode).toBe('tv_landscape');
    expect(synced.showCardLabels).toBe(false);
    expect(synced.showNowIndicator).toBe(false);
    expect(synced.colorMode).toBe('client');

    const patched = applyLegacyPatchToComposition(spec, {
      showCardLabels: true,
      layoutMode: 'tablet_portrait',
      chronologyWindowMode: 'full',
      focusSlotId: 'slot-99',
      includedSlotIds: ['slot-99'],
    });
    expect(patched.presentation.showCardLabels).toBe(true);
    expect(patched.presentation.orientationHint).toBe('portrait');
    expect(patched.blocks[0].filter.timeWindow).toBe('all_today');
    expect(patched.blocks[1].filter.pinnedSlotId).toBe('slot-99');
    expect(patched.blocks[0].filter.slotIds).toEqual(['slot-99']);
  });

  it('remaps and prunes composition slotIds and pinnedSlotId', () => {
    const base = ComposableViewSpecSchema.parse({
      blocks: [
        {
          id: 'b1',
          zone: 'main',
          kind: 'slot_cards',
          filter: {
            slotIds: ['tmp-1', 'tmp-2', 'keep-1'],
            pinnedSlotId: 'tmp-2',
          },
        },
      ],
    });

    const remapped = remapCompositionSlotIds(
      base,
      new Map([
        ['tmp-1', 'slot-a'],
        ['tmp-2', 'slot-b'],
      ])
    );
    expect(remapped.blocks[0].filter.slotIds).toEqual(['slot-a', 'slot-b', 'keep-1']);
    expect(remapped.blocks[0].filter.pinnedSlotId).toBe('slot-b');

    const pruned = pruneCompositionSlotIds(remapped, ['slot-a']);
    expect(pruned.blocks[0].filter.slotIds).toEqual(['slot-a']);
    expect(pruned.blocks[0].filter.pinnedSlotId).toBeNull();
  });

  it('normalizes unmapped sidebar and secondary zones cleanly into main without losing blocks', () => {
    const blocks = [
      { id: 'b-side', zone: 'sidebar' as const, kind: 'slot_cards' as const },
      { id: 'b-sec', zone: 'secondary' as const, kind: 'slot_cards' as const },
      { id: 'b-foot', zone: 'footer' as const, kind: 'text_note_banner' as const },
    ].map((b) => ComposableViewSpecSchema.parse({ blocks: [b] }).blocks[0]);

    const singleCol = normalizeBlocksForLayout(blocks, 'single_column');
    expect(singleCol.map((b) => b.zone)).toEqual(['main', 'main', 'footer']);

    const sidebarMain = normalizeBlocksForLayout(blocks, 'sidebar_main');
    expect(sidebarMain.map((b) => b.zone)).toEqual(['sidebar', 'main', 'footer']);

    const splitHoriz = normalizeBlocksForLayout(blocks, 'split_horizontal');
    expect(splitHoriz.map((b) => b.zone)).toEqual(['main', 'secondary', 'footer']);

    const grid = normalizeBlocksForLayout(blocks, 'grid');
    expect(grid.map((b) => b.zone)).toEqual(['main', 'secondary', 'footer']);
  });
});

describe('selectBlockContent', () => {
  const staff1 = makePerson('s1', 'Markus', 'staff');
  const client1 = makePerson('c1', 'Anna', 'client');
  const client2 = makePerson('c2', 'Ben', 'client');
  const symMeal = makeSymbol('sym-meal', 'Mittagessen', 'meals');
  const symWalk = makeSymbol('sym-walk', 'Spaziergang', 'activities');
  const symDuty = makeSymbol('sym-duty', 'Küchendienst', 'duties');
  const symInfo = makeSymbol('sym-info', 'Tagesinfo', 'info');
  const symAppt = makeSymbol('sym-appt', 'Physiotherapie', 'therapy');

  const sLunch = makeSlot('slot-lunch', 'Mittagessen', 'meal', 'chronology', '12:00', '13:00', 1);
  const sAfternoon = makeSlot(
    'slot-afternoon',
    'Nachmittags-Angebot',
    'activity',
    'chronology',
    '14:00',
    '16:00',
    2
  );
  const sUntimedChron = makeSlot(
    'slot-untimed',
    'Abendrunde',
    'info',
    'chronology',
    null,
    null,
    3
  );
  const sDuty = makeSlot('slot-duty', 'Küchendienst', 'duty', 'plan_info', null, null, 1);

  const apptInline: ProjectedCard = {
    id: 'appt-inline',
    symbols: [{ kind: 'symbol', role: 'primary', symbol: symAppt }],
    staff: [],
    clients: [{ person: client1, embeddedAppointments: [] }],
    startTime: '14:30',
    endTime: '15:00',
    label: 'Physiotherapie',
    isSpecialAppointment: true,
  };
  const apptBetween: ProjectedCard = {
    id: 'appt-between',
    symbols: [{ kind: 'symbol', role: 'primary', symbol: symAppt }],
    staff: [],
    clients: [{ person: client2, embeddedAppointments: [] }],
    startTime: '13:15',
    endTime: '13:45',
    label: 'Arzt',
    isSpecialAppointment: true,
  };

  const payloadSlots: ProjectedSlot[] = [
    makeProjectedSlot(sLunch, [
      {
        id: 'card-lunch',
        symbols: [{ kind: 'symbol', role: 'primary', symbol: symMeal }],
        staff: [],
        clients: [],
      },
    ]),
    makeProjectedSlot(sAfternoon, [
      {
        id: 'card-act',
        symbols: [{ kind: 'symbol', role: 'primary', symbol: symWalk }],
        staff: [staff1],
        clients: [
          {
            person: client1,
            embeddedAppointments: [
              {
                id: 'appt-inline',
                startTime: '14:30',
                endTime: '15:00',
                label: 'Physiotherapie',
                symbols: [{ kind: 'symbol', role: 'primary', symbol: symAppt }],
              },
            ],
          },
          { person: client2, embeddedAppointments: [] },
        ],
      },
      apptInline,
    ]),
    makeProjectedSlot(sUntimedChron, [
      {
        id: 'card-untimed',
        symbols: [{ kind: 'symbol', role: 'primary', symbol: symInfo }],
        staff: [],
        clients: [],
      },
    ]),
    makeProjectedSlot(sDuty, [
      {
        id: 'card-duty',
        symbols: [{ kind: 'symbol', role: 'primary', symbol: symDuty }],
        staff: [],
        clients: [{ person: client1, embeddedAppointments: [] }],
      },
    ]),
  ];

  const payload = {
    slots: payloadSlots,
    specialAppointments: [apptInline, apptBetween],
    targetClient: client1,
  };

  it('matches union of slotIds OR case-insensitive slotTitles', () => {
    const block = ComposableViewSpecSchema.parse({
      blocks: [
        {
          id: 'b1',
          zone: 'main',
          kind: 'slot_cards',
          filter: {
            slotIds: ['slot-lunch'],
            slotTitles: ['  küchendienst  '],
            timeWindow: 'all_today',
          },
        },
      ],
    }).blocks[0];

    const res = selectBlockContent(block, payload, 12 * 60 + 15);
    expect(res.slots.map((s) => s.slot.id)).toEqual(['slot-lunch', 'slot-duty']);
  });

  it('strips isSpecialAppointment cards and embeddedAppointments when appointments are excluded', () => {
    const block = ComposableViewSpecSchema.parse({
      blocks: [
        {
          id: 'b1',
          zone: 'main',
          kind: 'schedule_window',
          filter: {
            sections: ['chronology'],
            entryKinds: ['meals', 'activities', 'infos'],
            timeWindow: 'all_today',
          },
        },
      ],
    }).blocks[0];

    const res = selectBlockContent(block, payload, 14 * 60);
    expect(res.appointments).toEqual([]);
    expect(res.calloutAppointments).toEqual([]);
    const afternoon = res.slots.find((s) => s.slot.id === 'slot-afternoon')!;
    expect(afternoon.cards).toHaveLength(1);
    expect(afternoon.cards[0].id).toBe('card-act');
    expect(afternoon.cards[0].clients[0].embeddedAppointments).toEqual([]);
  });

  it('enforces clientScope hide_clients and staffScope hide', () => {
    const block = ComposableViewSpecSchema.parse({
      blocks: [
        {
          id: 'b1',
          zone: 'main',
          kind: 'schedule_window',
          filter: {
            clientScope: 'hide_clients',
            staffScope: 'hide',
            timeWindow: 'all_today',
          },
        },
      ],
    }).blocks[0];

    const res = selectBlockContent(block, payload, 12 * 60);
    const afternoon = res.slots.find((s) => s.slot.id === 'slot-afternoon')!;
    expect(afternoon.cards[0].staff).toEqual([]);
    expect(afternoon.cards[0].clients).toEqual([]);
    expect(res.appointments.every((a) => a.clients.length === 0)).toBe(true);
  });

  it('implements all 7 ViewTimeWindow values including untimed chronology slots', () => {
    const baseBlock = (
      timeWindow: Parameters<typeof ViewTimeWindowSchema.parse>[0],
      extra: Partial<Parameters<typeof ViewBlockFilterSchema.parse>[0]> = {},
      completedItems?: 'dimmed_with_check' | 'hide' | 'normal'
    ) =>
      ComposableViewSpecSchema.parse({
        blocks: [
          {
            id: 'b1',
            zone: 'main',
            kind: 'schedule_window',
            filter: {
              sections: ['chronology', 'plan_info'],
              timeWindow,
              ...extra,
            },
            presentation: completedItems ? { completedItems } : {},
          },
        ],
      }).blocks[0];

    // 1. current
    expect(
      selectBlockContent(baseBlock('current'), payload, 12 * 60 + 30).slots.map(
        (s) => s.slot.id
      )
    ).toEqual(['slot-lunch']);
    const gapCurrent = selectBlockContent(baseBlock('current'), payload, 13 * 60 + 20);
    expect(gapCurrent.slots).toEqual([]);
    expect(gapCurrent.isEmpty).toBe(true);

    // 2. next
    expect(
      selectBlockContent(baseBlock('next'), payload, 13 * 60 + 20).slots.map(
        (s) => s.slot.id
      )
    ).toEqual(['slot-afternoon']);
    const afterLastNext = selectBlockContent(baseBlock('next'), payload, 17 * 60);
    expect(afterLastNext.slots).toEqual([]);
    expect(afterLastNext.isEmpty).toBe(true);

    // 3. current_and_next (with between-slot callout)
    const currNext = selectBlockContent(
      baseBlock('current_and_next'),
      payload,
      12 * 60 + 30
    );
    expect(currNext.slots.map((s) => s.slot.id)).toEqual([
      'slot-lunch',
      'slot-afternoon',
    ]);
    expect(currNext.calloutAppointments.map((a) => a.id)).toEqual(['appt-between']);
    expect(currNext.windowState).toBe('active_with_next');

    const dayDone = selectBlockContent(
      baseBlock('current_and_next'),
      payload,
      17 * 60
    );
    expect(dayDone.windowState).toBe('day_complete');
    expect(dayDone.isEmpty).toBe(true);

    // 4. upcoming_pair
    const pair = selectBlockContent(
      baseBlock('upcoming_pair'),
      payload,
      11 * 60
    );
    expect(pair.slots.map((s) => s.slot.id)).toEqual([
      'slot-lunch',
      'slot-afternoon',
    ]);

    // 5. remaining_today (omits past timed lunch at 13:30, keeps untimed chronology + plan_info)
    const remaining = selectBlockContent(
      baseBlock('remaining_today'),
      payload,
      13 * 60 + 30
    );
    expect(remaining.slots.map((s) => s.slot.id)).toEqual([
      'slot-afternoon',
      'slot-untimed',
      'slot-duty',
    ]);

    // 6. all_today (completedItems === 'hide' omits past timed lunch, keeps untimed chronology + plan_info)
    const allDimmed = selectBlockContent(
      baseBlock('all_today', {}, 'dimmed_with_check'),
      payload,
      13 * 60 + 30
    );
    expect(allDimmed.slots.map((s) => s.slot.id)).toEqual([
      'slot-lunch',
      'slot-afternoon',
      'slot-untimed',
      'slot-duty',
    ]);
    const allHidden = selectBlockContent(
      baseBlock('all_today', {}, 'hide'),
      payload,
      13 * 60 + 30
    );
    expect(allHidden.slots.map((s) => s.slot.id)).toEqual([
      'slot-afternoon',
      'slot-untimed',
      'slot-duty',
    ]);

    // 7. pinned_slot (by pinnedSlotTitle case-insensitively)
    const pinnedByTitle = selectBlockContent(
      baseBlock('pinned_slot', { pinnedSlotTitle: 'NACHMITTAGS-ANGEBOT' }),
      payload,
      12 * 60 + 30
    );
    expect(pinnedByTitle.windowState).toBe('pinned');
    expect(pinnedByTitle.slots.map((s) => s.slot.id)).toEqual(['slot-afternoon']);
  });

  it('matches slotTitles and pinnedSlotTitle against titleTranslations values when slot.title is localized', () => {
    const localizedLunch: ProjectedSlot = {
      slot: {
        ...sLunch,
        title: 'Lunch',
        titleTranslations: { de: 'Mittagessen', en: 'Lunch', _orig: 'Mittagessen' },
      },
      cards: [],
    };
    const localizedPayload = {
      slots: [localizedLunch],
      specialAppointments: [],
      targetClient: null,
    };

    const byDeTitle = ComposableViewSpecSchema.parse({
      blocks: [
        {
          id: 'b-loc-1',
          zone: 'main',
          kind: 'slot_cards',
          filter: { slotTitles: ['  mittagessen  '], timeWindow: 'all_today' },
        },
      ],
    }).blocks[0];
    expect(
      selectBlockContent(byDeTitle, localizedPayload, 10 * 60).slots.map(
        (s) => s.slot.id
      )
    ).toEqual(['slot-lunch']);

    const pinnedByDeTitle = ComposableViewSpecSchema.parse({
      blocks: [
        {
          id: 'b-loc-2',
          zone: 'main',
          kind: 'schedule_window',
          filter: {
            timeWindow: 'pinned_slot',
            pinnedSlotTitle: 'Mittagessen',
          },
        },
      ],
    }).blocks[0];
    const pinnedRes = selectBlockContent(pinnedByDeTitle, localizedPayload, 10 * 60);
    expect(pinnedRes.windowState).toBe('pinned');
    expect(pinnedRes.slots.map((s) => s.slot.id)).toEqual(['slot-lunch']);
  });

  it('preserves Case B pre-projected slots & appointments when server already stripped targetClient.id', () => {
    const caseBSpec = ComposableViewSpecSchema.parse({
      canvasLayout: 'sidebar_main',
      blocks: [
        {
          id: 'b-note',
          zone: 'footer',
          kind: 'text_note_banner',
          filter: { clientScope: 'all_clients' },
          presentation: { noteText: 'Hinweis' },
        },
        {
          id: 'b-target-plan-info',
          zone: 'sidebar',
          kind: 'schedule_window',
          filter: {
            sections: ['plan_info'],
            clientScope: 'display_target',
            timeWindow: 'all_today',
          },
        },
        {
          id: 'b-target-chrono',
          zone: 'main',
          kind: 'schedule_window',
          filter: {
            sections: ['chronology'],
            clientScope: 'display_target',
            timeWindow: 'all_today',
          },
        },
      ],
    });

    // Server Case B payload has already scoped to Anna (client1) and stripped client1.id from clients:
    const soloDutyCard: ProjectedCard = {
      id: 'duty-solo',
      symbols: [{ kind: 'symbol', role: 'primary', symbol: symDuty }],
      staff: [],
      clients: [], // targetClient stripped!
    };
    const sharedDutyCard: ProjectedCard = {
      id: 'duty-shared',
      symbols: [{ kind: 'symbol', role: 'primary', symbol: symDuty }],
      staff: [],
      clients: [{ person: client2, embeddedAppointments: [] }], // only co-client Ben remains
    };
    const soloActivityCard: ProjectedCard = {
      id: 'act-solo',
      symbols: [{ kind: 'symbol', role: 'primary', symbol: symWalk }],
      staff: [staff1],
      clients: [], // targetClient stripped!
    };
    const soloApptCard: ProjectedCard = {
      id: 'appt-solo',
      symbols: [{ kind: 'symbol', role: 'primary', symbol: symAppt }],
      staff: [],
      clients: [], // targetClient stripped!
      startTime: '14:30',
      endTime: '15:00',
      label: 'SoloAppt',
      isSpecialAppointment: true,
    };

    const caseBPayload = {
      slots: [
        makeProjectedSlot(sDuty, [soloDutyCard, sharedDutyCard]),
        makeProjectedSlot(sAfternoon, [soloActivityCard, soloApptCard]),
      ],
      specialAppointments: [soloApptCard],
      targetClient: client1,
      view: { config: { composition: caseBSpec } },
    };

    const planInfoRes = selectBlockContent(caseBSpec.blocks[1], caseBPayload, 10 * 60);
    expect(planInfoRes.slots).toHaveLength(1);
    expect(planInfoRes.slots[0].cards.map((c) => c.id)).toEqual([
      'duty-solo',
      'duty-shared',
    ]);

    const chronoRes = selectBlockContent(caseBSpec.blocks[2], caseBPayload, 10 * 60);
    expect(chronoRes.slots).toHaveLength(1);
    expect(chronoRes.slots[0].cards.map((c) => c.id)).toEqual([
      'act-solo',
      'appt-solo',
    ]);
    expect(chronoRes.appointments.map((a) => a.id)).toEqual(['appt-solo']);
  });

  it('returns empty for display_target blocks when targetClient is null in Case C mixed view and filters Case C target cards cleanly', () => {
    const caseCSpec = ComposableViewSpecSchema.parse({
      canvasLayout: 'split_horizontal',
      blocks: [
        {
          id: 'b-all',
          zone: 'main',
          kind: 'slot_cards',
          filter: { sections: ['chronology'], clientScope: 'all_clients' },
        },
        {
          id: 'b-target',
          zone: 'secondary',
          kind: 'schedule_window',
          filter: {
            sections: ['chronology', 'plan_info'],
            clientScope: 'display_target',
            timeWindow: 'all_today',
          },
        },
        {
          id: 'b-target-now-next',
          zone: 'footer',
          kind: 'schedule_window',
          filter: {
            sections: ['chronology'],
            clientScope: 'display_target',
            timeWindow: 'current_and_next',
          },
        },
      ],
    });

    const fixedInfoSlot = makeSlot('s-fixed-act', 'Morgenkreis', 'activity', 'chronology', '09:00', '09:30', 0);
    const benOnlyActivity: ProjectedCard = {
      id: 'act-ben',
      symbols: [{ kind: 'symbol', role: 'primary', symbol: symWalk }],
      staff: [staff1],
      clients: [{ person: client2, embeddedAppointments: [] }],
    };
    const benLunchAppt: ProjectedCard = {
      id: 'appt-ben-lunch',
      symbols: [{ kind: 'symbol', role: 'primary', symbol: symAppt }],
      staff: [],
      clients: [{ person: client2, embeddedAppointments: [] }],
      startTime: '12:00',
      endTime: '13:00',
      isSpecialAppointment: true,
    };
    const annaLunchAppt: ProjectedCard = {
      id: 'appt-anna-lunch',
      symbols: [{ kind: 'symbol', role: 'primary', symbol: symAppt }],
      staff: [],
      clients: [{ person: client1, embeddedAppointments: [] }],
      startTime: '12:15',
      endTime: '12:45',
      isSpecialAppointment: true,
    };
    const sharedDuty: ProjectedCard = {
      id: 'duty-shared',
      symbols: [{ kind: 'symbol', role: 'primary', symbol: symDuty }],
      staff: [],
      clients: [
        { person: client1, embeddedAppointments: [] },
        { person: client2, embeddedAppointments: [] },
      ],
    };

    const mixedSlots: ProjectedSlot[] = [
      makeProjectedSlot(fixedInfoSlot, [
        {
          id: 'fixed-clientless',
          symbols: [{ kind: 'symbol', role: 'primary', symbol: symInfo }],
          staff: [],
          clients: [],
        },
      ]),
      makeProjectedSlot(sLunch, [
        {
          id: 'card-lunch',
          symbols: [{ kind: 'symbol', role: 'primary', symbol: symMeal }],
          staff: [],
          clients: [],
        },
        benLunchAppt,
        annaLunchAppt,
      ]),
      makeProjectedSlot(sAfternoon, [benOnlyActivity]),
      makeProjectedSlot(sDuty, [sharedDuty]),
    ];

    // 1. targetClient: null -> never falls back to all_clients
    const nullTargetPayload = {
      slots: mixedSlots,
      specialAppointments: [benLunchAppt, annaLunchAppt],
      targetClient: null,
      view: { config: { composition: caseCSpec } },
    };
    expect(selectBlockContent(caseCSpec.blocks[1], nullTargetPayload, 10 * 60)).toEqual({
      slots: [],
      calloutAppointments: [],
      appointments: [],
      windowState: null,
      isEmpty: true,
    });
    expect(selectBlockContent(caseCSpec.blocks[2], nullTargetPayload, 10 * 60)).toEqual({
      slots: [],
      calloutAppointments: [],
      appointments: [],
      windowState: 'day_complete',
      isEmpty: true,
    });

    // 2. targetClient: Anna (client1) -> Case C filters cards for Anna
    const annaTargetPayload = {
      ...nullTargetPayload,
      targetClient: client1,
    };
    const targetRes = selectBlockContent(caseCSpec.blocks[1], annaTargetPayload, 10 * 60);
    // Clientless fixed activity card is kept
    expect(targetRes.slots.find((s) => s.slot.id === 's-fixed-act')?.cards.map((c) => c.id)).toEqual([
      'fixed-clientless',
    ]);
    // Meal keeps only Anna's special appointment, drops Ben's
    expect(targetRes.slots.find((s) => s.slot.id === 'slot-lunch')?.cards.map((c) => c.id)).toEqual([
      'card-lunch',
      'appt-anna-lunch',
    ]);
    // Ben-only single activity card is filtered out for Anna -> marks Freie Zeit
    const afternoonRes = targetRes.slots.find((s) => s.slot.id === 'slot-afternoon')!;
    expect(afternoonRes.cards).toEqual([]);
    expect(afternoonRes.isFreeTime).toBe(true);
    // Shared duty strips targetClient (Anna) and preserves co-assigned Ben
    const dutySlot = targetRes.slots.find((s) => s.slot.id === 'slot-duty')!;
    expect(dutySlot.cards).toHaveLength(1);
    expect(dutySlot.cards[0].clients.map((c) => c.person.id)).toEqual(['c2']);
    expect(targetRes.appointments.map((a) => a.id)).toEqual(['appt-anna-lunch']);
    expect(targetRes.appointments[0].clients).toEqual([]);
  });

  it('supports tags, time_range, rolling_window, client_subset, endsDay pruning, and accurate isEmpty', () => {
    const sMorningMeal = makeSlot(
      's-morn-meal',
      'Frühstück',
      'meal',
      'chronology',
      '08:00',
      '09:00',
      1,
      ['Morning', 'Meal']
    );
    const sMorningAct = makeSlot(
      's-morn-act',
      'Spaziergang',
      'activity',
      'chronology',
      '09:30',
      '11:00',
      2,
      ['morning', 'activity']
    );
    const sEveningMeal = makeSlot(
      's-eve-meal',
      'Abendessen',
      'meal',
      'chronology',
      '18:00',
      '19:00',
      3,
      ['evening', 'meal']
    );
    const sUntimedDuty = makeSlot(
      's-duty-all',
      'Tischdienst',
      'duty',
      'plan_info',
      null,
      null,
      1,
      ['duty']
    );
    const client3 = makePerson('c3', 'Clara', 'client');

    const apptMorning: ProjectedCard = {
      id: 'appt-morn',
      symbols: [{ kind: 'symbol', role: 'primary', symbol: symAppt }],
      staff: [],
      clients: [{ person: client1, embeddedAppointments: [] }],
      startTime: '11:15',
      endTime: '11:45',
      label: 'Logopädie',
      isSpecialAppointment: true,
    };
    const apptEndsDay: ProjectedCard = {
      id: 'appt-ends',
      symbols: [{ kind: 'symbol', role: 'primary', symbol: symAppt }],
      staff: [],
      clients: [{ person: client1, embeddedAppointments: [] }],
      startTime: '15:00',
      label: 'Abgeholt',
      endsDay: true,
      isSpecialAppointment: true,
    };

    const richPayload = {
      slots: [
        makeProjectedSlot(sMorningMeal, [
          {
            id: 'card-bfast',
            symbols: [{ kind: 'symbol', role: 'primary', symbol: symMeal }],
            staff: [],
            clients: [],
          },
        ]),
        makeProjectedSlot(sMorningAct, [
          {
            id: 'card-morn-act',
            symbols: [{ kind: 'symbol', role: 'primary', symbol: symWalk }],
            staff: [staff1],
            clients: [
              { person: client1, embeddedAppointments: [] },
              { person: client2, embeddedAppointments: [] },
              { person: client3, embeddedAppointments: [] },
            ],
          },
        ]),
        makeProjectedSlot(sEveningMeal, [
          {
            id: 'card-dinner',
            symbols: [{ kind: 'symbol', role: 'primary', symbol: symMeal }],
            staff: [],
            clients: [],
          },
        ]),
        makeProjectedSlot(sUntimedDuty, [
          {
            id: 'card-duty-all',
            symbols: [{ kind: 'symbol', role: 'primary', symbol: symDuty }],
            staff: [],
            clients: [
              { person: client2, embeddedAppointments: [] },
              { person: client3, embeddedAppointments: [] },
            ],
          },
        ]),
      ],
      specialAppointments: [apptMorning, apptEndsDay],
      presentStaff: [staff1],
      clientSubsetIds: ['c1', 'c3'],
      targetClient: client1,
    };

    // 1. tags filtering (case-insensitive intersection across differently-named slots)
    const tagsBlock = ComposableViewSpecSchema.parse({
      blocks: [
        {
          id: 'b-tags',
          zone: 'main',
          kind: 'slot_cards',
          filter: { tags: ['MORNING'], timeWindow: 'all_today' },
        },
      ],
    }).blocks[0];
    expect(
      selectBlockContent(tagsBlock, richPayload, 7 * 60).slots.map((s) => s.slot.id)
    ).toEqual(['s-morn-meal', 's-morn-act']);

    // 2. time_range filtering
    const rangeBlock = ComposableViewSpecSchema.parse({
      blocks: [
        {
          id: 'b-range',
          zone: 'main',
          kind: 'schedule_window',
          filter: {
            timeWindow: 'time_range',
            timeRangeStart: '09:00',
            timeRangeEnd: '12:00',
          },
        },
      ],
    }).blocks[0];
    const rangeRes = selectBlockContent(rangeBlock, richPayload, 7 * 60);
    expect(rangeRes.slots.map((s) => s.slot.id)).toEqual(['s-morn-act']);
    expect(rangeRes.appointments.map((a) => a.id)).toEqual(['appt-morn']);

    // time_range with empty bounds includes all timed slots
    const openRangeBlock = ComposableViewSpecSchema.parse({
      blocks: [
        {
          id: 'b-range-open',
          zone: 'main',
          kind: 'schedule_window',
          filter: { timeWindow: 'time_range' },
        },
      ],
    }).blocks[0];
    expect(
      selectBlockContent(openRangeBlock, richPayload, 7 * 60).slots.map((s) => s.slot.id)
    ).toEqual(['s-morn-meal', 's-morn-act', 's-eve-meal']);

    // time_range with end <= start returns empty safely
    const invertedRangeBlock = ComposableViewSpecSchema.parse({
      blocks: [
        {
          id: 'b-range-inv',
          zone: 'main',
          kind: 'schedule_window',
          filter: {
            timeWindow: 'time_range',
            timeRangeStart: '12:00',
            timeRangeEnd: '09:00',
          },
        },
      ],
    }).blocks[0];
    expect(selectBlockContent(invertedRangeBlock, richPayload, 7 * 60).isEmpty).toBe(
      true
    );

    // 3. rolling_window filtering [nowMins, nowMins + rollingMinutesAhead]
    const rollingBlock = ComposableViewSpecSchema.parse({
      blocks: [
        {
          id: 'b-rolling',
          zone: 'main',
          kind: 'schedule_window',
          filter: { timeWindow: 'rolling_window', rollingMinutesAhead: 120 },
        },
      ],
    }).blocks[0];
    const rollingRes = selectBlockContent(rollingBlock, richPayload, 9 * 60 + 45);
    expect(rollingRes.slots.map((s) => s.slot.id)).toEqual(['s-morn-act']);
    expect(rollingRes.appointments.map((a) => a.id)).toEqual(['appt-morn']);

    // 4. client_subset filtering
    const subsetBlock = ComposableViewSpecSchema.parse({
      blocks: [
        {
          id: 'b-subset',
          zone: 'main',
          kind: 'schedule_window',
          filter: { clientScope: 'client_subset', timeWindow: 'all_today' },
        },
      ],
    }).blocks[0];
    const subsetRes = selectBlockContent(subsetBlock, richPayload, 7 * 60);
    expect(
      subsetRes.slots
        .find((s) => s.slot.id === 's-morn-act')!
        .cards[0].clients.map((m) => m.person.id)
    ).toEqual(['c1', 'c3']);
    expect(
      subsetRes.slots
        .find((s) => s.slot.id === 's-duty-all')!
        .cards[0].clients.map((m) => m.person.id)
    ).toEqual(['c3']);
    expect(subsetRes.appointments.map((a) => a.id)).toEqual(['appt-morn', 'appt-ends']);

    // 5. mixed-scope display_target endsDay pruning & empty duty drop
    const targetBlock = ComposableViewSpecSchema.parse({
      blocks: [
        {
          id: 'b-target-ends',
          zone: 'main',
          kind: 'schedule_window',
          filter: { clientScope: 'display_target', timeWindow: 'all_today' },
        },
      ],
    }).blocks[0];
    const targetRes = selectBlockContent(targetBlock, richPayload, 7 * 60);
    // Evening meal (18:00) pruned because Anna has endsDay at 15:00
    // Duty (only Ben & Clara) dropped because Anna is not assigned
    expect(targetRes.slots.map((s) => s.slot.id)).toEqual(['s-morn-meal', 's-morn-act']);
    // Anna self-deduplicated from morning activity
    expect(
      targetRes.slots
        .find((s) => s.slot.id === 's-morn-act')!
        .cards[0].clients.map((m) => m.person.id)
    ).toEqual(['c2', 'c3']);

    // 6. Always-on blocks never report isEmpty: true
    for (const kind of ALWAYS_ON_BLOCK_KINDS) {
      const alwaysOnBlock = ComposableViewSpecSchema.parse({
        blocks: [{ id: `b-${kind}`, zone: 'footer', kind }],
      }).blocks[0];
      expect(selectBlockContent(alwaysOnBlock, richPayload, 10 * 60).isEmpty).toBe(
        false
      );
    }

    // 7. staff_roster accurate isEmpty
    const rosterBlock = ComposableViewSpecSchema.parse({
      blocks: [
        {
          id: 'b-roster',
          zone: 'sidebar',
          kind: 'staff_roster',
          filter: { staffScope: 'show' },
        },
      ],
    }).blocks[0];
    expect(selectBlockContent(rosterBlock, richPayload, 10 * 60).isEmpty).toBe(false);
    expect(
      selectBlockContent(rosterBlock, { ...richPayload, presentStaff: [] }, 10 * 60)
        .isEmpty
    ).toBe(true);
    const hiddenRosterBlock = ComposableViewSpecSchema.parse({
      blocks: [
        {
          id: 'b-roster-hidden',
          zone: 'sidebar',
          kind: 'staff_roster',
          filter: { staffScope: 'hide' },
        },
      ],
    }).blocks[0];
    expect(selectBlockContent(hiddenRosterBlock, richPayload, 10 * 60).isEmpty).toBe(
      true
    );

    // 8. client_focus_card accurate isEmpty
    const focusBlock = ComposableViewSpecSchema.parse({
      blocks: [
        {
          id: 'b-focus',
          zone: 'main',
          kind: 'client_focus_card',
          filter: { clientScope: 'display_target' },
        },
      ],
    }).blocks[0];
    expect(selectBlockContent(focusBlock, richPayload, 10 * 60).isEmpty).toBe(false);
    expect(
      selectBlockContent(
        focusBlock,
        { ...richPayload, targetClient: null },
        10 * 60
      ).isEmpty
    ).toBe(true);
    expect(
      selectBlockContent(
        focusBlock,
        {
          slots: [makeProjectedSlot(sMorningMeal, [])],
          specialAppointments: [],
          targetClient: client1,
        },
        10 * 60
      ).isEmpty
    ).toBe(true);
  });
});

describe('deriveCompositionCapabilities & normalizeUnifiedBlockFilter', () => {
  it('derives capabilities strictly from ComposableViewSpec (including staff_roster anonymity rules)', () => {
    const anonWithStaffSpec = ComposableViewSpecSchema.parse({
      canvasLayout: 'sidebar_main',
      blocks: [
        {
          id: 'b-roster',
          zone: 'sidebar',
          kind: 'staff_roster',
          filter: { staffScope: 'show' },
        },
        {
          id: 'b-sched',
          zone: 'main',
          kind: 'schedule_window',
          filter: { clientScope: 'hide_clients', staffScope: 'hide' },
        },
        {
          id: 'b-clock',
          zone: 'footer',
          kind: 'clock_widget',
        },
      ],
      presentation: { orientationHint: 'portrait' },
    });

    expect(deriveCompositionCapabilities(anonWithStaffSpec)).toEqual({
      isPortrait: true,
      usesTargetClient: false,
      usesClientSubset: false,
      isPureAnonymous: true,
      hidesAllStaff: false,
      hasAlwaysOnBlocks: true,
    });

    const subsetAndHiddenStaffSpec = ComposableViewSpecSchema.parse({
      blocks: [
        {
          id: 'b-subset',
          zone: 'main',
          kind: 'slot_cards',
          filter: {
            clientScope: 'client_subset',
            staffScope: 'hide',
            timeWindow: 'rolling_window',
            rollingMinutesAhead: 90,
          },
        },
        {
          id: 'b-roster',
          zone: 'secondary',
          kind: 'staff_roster',
          filter: { staffScope: 'hide' },
        },
      ],
    });
    expect(deriveCompositionCapabilities(subsetAndHiddenStaffSpec)).toEqual({
      isPortrait: false,
      usesTargetClient: false,
      usesClientSubset: true,
      isPureAnonymous: false,
      hidesAllStaff: true,
      hasAlwaysOnBlocks: false,
    });

    const synced = syncLegacyConfigFromComposition(
      'custom_sections',
      subsetAndHiddenStaffSpec
    );
    expect(synced.chronologyWindowMode).toBe('full');
    expect(synced.composition?.blocks[0].filter.timeWindow).toBe('rolling_window');
  });

  it('normalizes legacy filter fields via normalizeUnifiedBlockFilter', () => {
    const raw = ViewBlockFilterSchema.parse({
      sections: ['plan_info'],
      slotTypes: ['meal'],
      entryKinds: ['meals'],
      tags: ['morning'],
    });
    const normalized = normalizeUnifiedBlockFilter(raw);
    expect(normalized.slotTypes).toEqual([]);
    expect(normalized.sections).toEqual(['chronology', 'plan_info']);
    expect(normalized.entryKinds).toEqual(['meals']);
    expect(normalized.tags).toEqual(['morning']);
  });
});

describe('buildSamplePreviewPlan', () => {
  const template: Template = {
    id: 'tpl-sample',
    name: 'Standard',
    description: '',
    enableSpecialAppointments: true,
    specialAppointmentsPickerCategory: null,
    slots: [
      makeSlot('s-meal', 'Mittagessen', 'meal', 'chronology', '12:00', '13:00', 1),
      makeSlot('s-act', 'Nachmittags-Angebot', 'activity', 'chronology', '14:00', '16:00', 2),
      makeSlot('s-info', 'Tagesinfo', 'info', 'plan_info', null, null, 1),
      {
        ...makeSlot('s-duty', 'Küchendienst', 'duty', 'plan_info', null, null, 2),
        dutyId: 'd-kitchen',
      },
    ],
  };

  it('builds a valid sample plan when symbols, people, and duties exist', () => {
    const people: Person[] = [
      makePerson('s1', 'Markus', 'staff'),
      makePerson('s2', 'Lisa', 'staff'),
      makePerson('c1', 'Anna', 'client'),
      makePerson('c2', 'Ben', 'client'),
    ];
    const symbols: SymbolItem[] = [
      makeSymbol('sym-meal', 'Mittagessen', 'meals'),
      makeSymbol('sym-food', 'Nudeln', 'food'),
      makeSymbol('sym-act1', 'Spaziergang', 'activities'),
      makeSymbol('sym-act2', 'Spielen', 'activities'),
      makeSymbol('sym-duty', 'Küchendienst', 'duties'),
      makeSymbol('sym-appt', 'Physio', 'appointments'),
    ];
    const duties: Duty[] = [
      {
        id: 'd-kitchen',
        name: 'Küchendienst',
        nameTranslations: {},
        description: null,
        symbolId: 'sym-duty',
        pickerCategory: 'duties',
        assigneeCount: 1,
        excludedClientIds: [],
      },
    ];

    const sample = buildSamplePreviewPlan(template, symbols, people, duties);
    expect(SaveDailyPlanInputSchema.safeParse(sample).success).toBe(true);
    expect(sample.presentStaffIds).toEqual(['s1', 's2']);
    expect(sample.presentClientIds).toEqual(['c1', 'c2']);
    expect(sample.specialAppointments).toHaveLength(1);
    expect(sample.slotEntries['s-act']).toHaveLength(2);
    expect(sample.slotEntries['s-duty'][0].clientIds).toEqual(['c1']);
  });

  it('gracefully handles 0 symbols, 0 people, and 0 duties with note cards/placeholders', () => {
    const sample = buildSamplePreviewPlan(template, [], [], []);
    expect(SaveDailyPlanInputSchema.safeParse(sample).success).toBe(true);
    expect(sample.presentStaffIds).toEqual([]);
    expect(sample.presentClientIds).toEqual([]);
    expect(sample.specialAppointments).toEqual([]);
    expect(sample.slotEntries['s-meal'][0].symbols[0]).toMatchObject({
      kind: 'note',
      role: 'primary',
      noteText: 'Mittagessen',
    });
    expect(sample.slotEntries['s-act'][0].symbols[0]).toMatchObject({
      kind: 'note',
      role: 'primary',
    });
    expect(sample.slotEntries['s-act'][0].symbols[1]).toMatchObject({
      kind: 'note',
      role: 'alternative',
      noteText: 'Drinnen-Alternative',
    });
    expect(sample.slotEntries['s-duty'][0].symbols[0]).toMatchObject({
      kind: 'note',
      role: 'primary',
      noteText: 'Küchendienst',
    });
  });

  it('clamps late-night activity slots (>= 23:15) so sample special appointments never emit invalid 24:xx times', () => {
    const lateTemplate: Template = {
      id: 'tpl-late',
      name: 'Spätplan',
      description: '',
      enableSpecialAppointments: true,
      specialAppointmentsPickerCategory: null,
      slots: [
        makeSlot('s-late-1', 'Abendruhe', 'activity', 'chronology', '23:14', '23:59', 1),
        makeSlot('s-late-2', 'Nachtruhe', 'activity', 'chronology', '23:15', '23:59', 2),
      ],
    };
    const people: Person[] = [
      makePerson('s1', 'Markus', 'staff'),
      makePerson('c1', 'Anna', 'client'),
    ];
    const sample = buildSamplePreviewPlan(lateTemplate, [], people, []);
    expect(SaveDailyPlanInputSchema.safeParse(sample).success).toBe(true);
    expect(sample.specialAppointments).toHaveLength(1);
    expect(sample.specialAppointments![0].startTime).toBe('23:44');
    expect(sample.specialAppointments![0].endTime).toBe('23:59');
  });

  it('never picks an unrelated symbol for demo Physiotherapie appointment in buildSamplePreviewPlan', () => {
    const tpl: Template = {
      id: 'tpl-safe-appt',
      name: 'Safe Appt Test',
      description: '',
      enableSpecialAppointments: true,
      specialAppointmentsPickerCategory: null,
      slots: [
        makeSlot('s-act', 'Nachmittags-Angebot', 'activity', 'chronology', '14:00', '16:00', 1),
      ],
    };
    const unrelatedSymbols: SymbolItem[] = [
      {
        id: 'sym-unrelated',
        libraryId: 'lib-1',
        label: 'Tampon herausnehmen',
        category: 'Hygiene',
        subcategory: null,
        categoryPaths: [['Hygiene']],
        tags: [],
        synonyms: [],
        translations: {},
        customProps: {},
        imageUrl: '/media/uploads/symbols/unrelated.webp',
        validForDate: null,
      },
    ];
    const sample = buildSamplePreviewPlan(
      tpl,
      unrelatedSymbols,
      [makePerson('c1', 'Anna', 'client')],
      []
    );
    expect(sample.specialAppointments).toHaveLength(1);
    expect(sample.specialAppointments![0].symbols[0]).toEqual({
      kind: 'note',
      role: 'primary',
      noteText: 'Physiotherapie',
    });
  });
});
