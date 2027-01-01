import { z } from 'zod';
import {
  getClientSlotAppointmentState,
  hasClientEndedDayBeforeSlot,
  timeToMinutes,
} from './appointmentOverlap.js';
import {
  selectFocusSlot,
  selectLunchRoomWindow,
  type FocusSlotState,
  type LunchRoomWindowState,
} from './displayTimeline.js';
import type {
  AssociationCard,
  DisplayRenderPayload,
  Duty,
  Person,
  ProjectedCard,
  ProjectedSlot,
  ResolvedPerson,
  SaveDailyPlanInput,
  SlotSection,
  SlotType,
  SymbolItem,
  Template,
  TemplateSlot,
  TemplateViewConfig,
  ViewType,
} from './schemas.js';
import { getSymbolCategoryPaths } from './symbolCategories.js';

export const ViewCanvasLayoutSchema = z.enum([
  'single_column',
  'sidebar_main',
  'split_horizontal',
  'split_vertical',
  'grid',
]);
export type ViewCanvasLayout = z.infer<typeof ViewCanvasLayoutSchema>;

export const ViewBlockZoneSchema = z.enum([
  'sidebar',
  'main',
  'secondary',
  'footer',
]);
export type ViewBlockZone = z.infer<typeof ViewBlockZoneSchema>;

export const ViewBlockKindSchema = z.enum([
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
]);
export type ViewBlockKind = z.infer<typeof ViewBlockKindSchema>;

export const ALWAYS_ON_BLOCK_KINDS = [
  'text_note_banner',
  'static_card',
  'static_board',
  'clock_widget',
  'image_poster',
] as const;
export type AlwaysOnBlockKind = (typeof ALWAYS_ON_BLOCK_KINDS)[number];

export const DATA_BEARING_BLOCK_KINDS = [
  'schedule_window',
  'slot_cards',
  'appointments_list',
  'client_focus_card',
  'staff_roster',
] as const;
export type DataBearingBlockKind = (typeof DATA_BEARING_BLOCK_KINDS)[number];

export const ViewTimeWindowSchema = z.enum([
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
export type ViewTimeWindow = z.infer<typeof ViewTimeWindowSchema>;

export const ViewEntryKindSchema = z.enum([
  'meals',
  'activities',
  'duties',
  'infos',
  'appointments',
]);
export type ViewEntryKind = z.infer<typeof ViewEntryKindSchema>;

export const ViewClientScopeSchema = z.enum([
  'all_clients',
  'display_target',
  'client_subset',
  'hide_clients',
]);
export type ViewClientScope = z.infer<typeof ViewClientScopeSchema>;

export const ViewStaffScopeSchema = z.enum(['show', 'hide']);
export type ViewStaffScope = z.infer<typeof ViewStaffScopeSchema>;

export const ViewCompletedModeSchema = z.enum([
  'dimmed_with_check',
  'hide',
  'normal',
]);
export type ViewCompletedMode = z.infer<typeof ViewCompletedModeSchema>;

export const ViewDensitySchema = z.enum(['spacious', 'balanced', 'compact']);
export type ViewDensity = z.infer<typeof ViewDensitySchema>;

export const ViewOrientationHintSchema = z.enum(['auto', 'landscape', 'portrait']);
export type ViewOrientationHint = z.infer<typeof ViewOrientationHintSchema>;

export const ViewEmptyStateModeSchema = z.enum([
  'calm_message',
  'free_time',
  'hide_block',
]);
export type ViewEmptyStateMode = z.infer<typeof ViewEmptyStateModeSchema>;

const ViewSlotSectionSchema = z.enum(['chronology', 'plan_info']);
const ViewSlotTypeSchema = z.enum(['meal', 'activity', 'duty', 'info']);

export const StaticBoardItemSchema = z.object({
  id: z.string().min(1),
  symbolId: z.string().nullable().default(null),
  imageUrl: z.string().nullable().default(null),
  label: z.string().trim().max(120).default(''),
  labelTranslations: z.record(z.string(), z.string()).default({}),
});
export type StaticBoardItem = z.infer<typeof StaticBoardItemSchema>;

export const ViewBlockToneSchema = z.enum(['neutral', 'info', 'amber', 'emerald']);
export type ViewBlockTone = z.infer<typeof ViewBlockToneSchema>;

export const ViewBlockFilterSchema = z.object({
  sections: z.array(ViewSlotSectionSchema).default(['chronology', 'plan_info']),
  slotTypes: z.array(ViewSlotTypeSchema).default([]),
  slotIds: z.array(z.string()).default([]),
  slotTitles: z.array(z.string()).default([]),
  tags: z.array(z.string()).default([]),
  entryKinds: z
    .array(ViewEntryKindSchema)
    .default(['meals', 'activities', 'duties', 'infos', 'appointments']),
  timeWindow: ViewTimeWindowSchema.default('all_today'),
  timeRangeStart: z.string().nullable().default(null),
  timeRangeEnd: z.string().nullable().default(null),
  rollingMinutesAhead: z.number().int().min(15).max(720).default(120),
  pinnedSlotId: z.string().nullable().default(null),
  pinnedSlotTitle: z.string().nullable().default(null),
  clientScope: ViewClientScopeSchema.default('all_clients'),
  staffScope: ViewStaffScopeSchema.default('show'),
  maxItems: z.number().int().min(1).max(20).nullable().default(null),
});
export type ViewBlockFilter = z.infer<typeof ViewBlockFilterSchema>;

export const ViewBlockPresentationSchema = z.object({
  showTitle: z.boolean().default(true),
  showTimeBadges: z.boolean().optional(),
  showNowIndicator: z.boolean().optional(),
  showCardLabels: z.boolean().optional(),
  showRainAlternatives: z.boolean().optional(),
  completedItems: ViewCompletedModeSchema.optional(),
  density: ViewDensitySchema.optional(),
  emptyStateMode: ViewEmptyStateModeSchema.optional(),
  emptyStateMessage: z.string().trim().max(160).nullable().default(null),
  noteText: z.string().trim().max(240).nullable().default(null),
  symbolId: z.string().nullable().default(null),
  imageUrl: z.string().nullable().default(null),
  titleTranslations: z.record(z.string(), z.string()).default({}),
  noteTranslations: z.record(z.string(), z.string()).default({}),
  tone: ViewBlockToneSchema.default('amber'),
  staticItems: z.array(StaticBoardItemSchema).default([]),
  showCountdown: z.boolean().default(true),
  showDate: z.boolean().default(true),
  showWeekday: z.boolean().default(true),
});
export type ViewBlockPresentation = z.infer<typeof ViewBlockPresentationSchema>;

export const ViewLayoutBlockSchema = z.object({
  id: z.string().min(1),
  zone: ViewBlockZoneSchema,
  kind: ViewBlockKindSchema,
  title: z.string().trim().max(80).nullable().default(null),
  flexWeight: z.number().int().min(1).max(4).default(1),
  filter: ViewBlockFilterSchema.default({}),
  presentation: ViewBlockPresentationSchema.default({}),
});
export type ViewLayoutBlock = z.infer<typeof ViewLayoutBlockSchema>;

export const ViewPresentationRulesSchema = z.object({
  showWeekdayHeader: z.boolean().default(true),
  showClock: z.boolean().default(true),
  colorMode: z.enum(['weekday', 'client', 'none']).default('weekday'),
  showCardLabels: z.boolean().default(true),
  showTimeBadges: z.boolean().default(true),
  showNowIndicator: z.boolean().default(true),
  showRainAlternatives: z.boolean().default(true),
  completedItems: ViewCompletedModeSchema.default('dimmed_with_check'),
  density: ViewDensitySchema.default('balanced'),
  orientationHint: ViewOrientationHintSchema.default('auto'),
  emptyStateMode: ViewEmptyStateModeSchema.default('calm_message'),
  emptyStateMessage: z.string().trim().max(160).nullable().default(null),
  sidebarWidthPercent: z.number().int().min(15).max(40).default(22),
  gridColumns: z.number().int().min(1).max(4).default(2),
});
export type ViewPresentationRules = z.infer<typeof ViewPresentationRulesSchema>;

export const ComposableViewSpecSchema = z.object({
  presetId: z.string().min(1).nullable().default(null),
  canvasLayout: ViewCanvasLayoutSchema.default('single_column'),
  blocks: z.array(ViewLayoutBlockSchema).min(1),
  presentation: ViewPresentationRulesSchema.default({}),
});
export type ComposableViewSpec = z.infer<typeof ComposableViewSpecSchema>;

export interface BuiltInViewPreset {
  id: string;
  name: string;
  description: string;
  viewType: ViewType;
  config: TemplateViewConfig;
}

function cloneBlockFilter(filter: ViewBlockFilter): ViewBlockFilter {
  return {
    ...filter,
    sections: [...filter.sections],
    slotTypes: [...filter.slotTypes],
    slotIds: [...filter.slotIds],
    slotTitles: [...filter.slotTitles],
    tags: [...filter.tags],
    entryKinds: [...filter.entryKinds],
  };
}

function cloneBlockPresentation(
  presentation: ViewBlockPresentation
): ViewBlockPresentation {
  return {
    ...presentation,
    titleTranslations: { ...presentation.titleTranslations },
    noteTranslations: { ...presentation.noteTranslations },
    staticItems: presentation.staticItems.map((item) => ({
      ...item,
      labelTranslations: { ...item.labelTranslations },
    })),
  };
}

function cloneComposition(spec: ComposableViewSpec): ComposableViewSpec {
  return {
    presetId: spec.presetId,
    canvasLayout: spec.canvasLayout,
    blocks: spec.blocks.map((block) => ({
      ...block,
      filter: cloneBlockFilter(block.filter),
      presentation: cloneBlockPresentation(block.presentation),
    })),
    presentation: { ...spec.presentation },
  };
}

function makeDefaultFilter(overrides: Partial<ViewBlockFilter> = {}): ViewBlockFilter {
  return ViewBlockFilterSchema.parse(overrides);
}

function makeDefaultBlockPresentation(
  overrides: Partial<ViewBlockPresentation> = {}
): ViewBlockPresentation {
  return ViewBlockPresentationSchema.parse(overrides);
}

function makeDefaultPresentationRules(
  overrides: Partial<ViewPresentationRules> = {}
): ViewPresentationRules {
  return ViewPresentationRulesSchema.parse(overrides);
}

export function isAlwaysOnBlockKind(
  kind: ViewBlockKind
): kind is AlwaysOnBlockKind {
  return (ALWAYS_ON_BLOCK_KINDS as readonly string[]).includes(kind);
}

export function isDataBearingBlockKind(
  kind: ViewBlockKind
): kind is DataBearingBlockKind {
  return (DATA_BEARING_BLOCK_KINDS as readonly string[]).includes(kind);
}

export interface CompositionCapabilities {
  isPortrait: boolean;
  usesTargetClient: boolean;
  usesClientSubset: boolean;
  isPureAnonymous: boolean;
  hidesAllStaff: boolean;
  hasAlwaysOnBlocks: boolean;
}

/**
 * Derives layout, privacy, and data capabilities strictly from a `ComposableViewSpec`
 * (never from legacy `viewType`).
 *
 * - `isPureAnonymous`: inspects only client-bearing blocks (`staff_roster` does not carry
 *   clients, so a view with `staff_roster` + `hide_clients` schedule is still anonymous).
 * - `hidesAllStaff`: inspects all data-bearing blocks including `staff_roster`.
 */
export function deriveCompositionCapabilities(
  spec: ComposableViewSpec
): CompositionCapabilities {
  const dataBlocks = spec.blocks.filter((b) => isDataBearingBlockKind(b.kind));
  const clientBearingBlocks = dataBlocks.filter((b) => b.kind !== 'staff_roster');

  return {
    isPortrait: spec.presentation.orientationHint === 'portrait',
    usesTargetClient: clientBearingBlocks.some(
      (b) => b.filter.clientScope === 'display_target'
    ),
    usesClientSubset: clientBearingBlocks.some(
      (b) => b.filter.clientScope === 'client_subset'
    ),
    isPureAnonymous:
      clientBearingBlocks.length > 0 &&
      clientBearingBlocks.every((b) => b.filter.clientScope === 'hide_clients'),
    hidesAllStaff:
      dataBlocks.length > 0 &&
      dataBlocks.every((b) => b.filter.staffScope === 'hide'),
    hasAlwaysOnBlocks: spec.blocks.some((b) => isAlwaysOnBlockKind(b.kind)),
  };
}

/**
 * Normalizes a `ViewBlockFilter` to the unified filter model by clearing legacy
 * `slotTypes` and resetting `sections` to both sections so `entryKinds` drives
 * filtering without contradictions.
 */
export function normalizeUnifiedBlockFilter(
  filter: ViewBlockFilter
): ViewBlockFilter {
  return {
    ...cloneBlockFilter(filter),
    slotTypes: [],
    sections: ['chronology', 'plan_info'],
  };
}

/**
 * Derives legacy TemplateViewConfig summary fields from a ComposableViewSpec
 * while attaching the normalized composition itself.
 */
export function syncLegacyConfigFromComposition(
  baseViewType: ViewType,
  composition: ComposableViewSpec
): TemplateViewConfig {
  const normalized = ComposableViewSpecSchema.parse(cloneComposition(composition));
  const dataBlocks = normalized.blocks.filter((b) => isDataBearingBlockKind(b.kind));
  const inspectBlocks = dataBlocks.length > 0 ? dataBlocks : normalized.blocks;

  const sectionSet = new Set<SlotSection>();
  for (const block of inspectBlocks) {
    for (const sec of block.filter.sections) {
      sectionSet.add(sec);
    }
  }
  const includedSections: SlotSection[] =
    sectionSet.size > 0 ? Array.from(sectionSet) : ['chronology', 'plan_info'];

  const hasWildcardSlotFilter = inspectBlocks.some(
    (b) => b.filter.slotIds.length === 0 && b.filter.slotTitles.length === 0
  );
  const slotIdSet = new Set<string>();
  if (!hasWildcardSlotFilter) {
    for (const block of inspectBlocks) {
      for (const id of block.filter.slotIds) {
        slotIdSet.add(id);
      }
    }
  }

  const focusSlotId =
    inspectBlocks.find((b) => b.filter.pinnedSlotId !== null)?.filter.pinnedSlotId ??
    null;

  const hasCurrentAndNext = inspectBlocks.some(
    (b) => b.filter.timeWindow === 'current_and_next'
  );
  const chronologyWindowMode = hasCurrentAndNext ? 'current_and_next' : 'full';

  let layoutMode: TemplateViewConfig['layoutMode'] = 'standard';
  if (normalized.presentation.orientationHint === 'landscape') {
    layoutMode = 'tv_landscape';
  } else if (normalized.presentation.orientationHint === 'portrait') {
    layoutMode = 'tablet_portrait';
  } else if (baseViewType === 'group_overview' && normalized.canvasLayout === 'sidebar_main') {
    layoutMode = 'tv_landscape';
  } else if (baseViewType === 'single_client') {
    layoutMode = 'tablet_portrait';
  }

  return {
    includedSections,
    includedSlotIds: Array.from(slotIdSet),
    focusSlotId,
    showNowIndicator: normalized.presentation.showNowIndicator,
    showCardLabels: normalized.presentation.showCardLabels,
    colorMode: normalized.presentation.colorMode,
    chronologyWindowMode,
    layoutMode,
    composition: normalized,
  };
}

/**
 * Applies a partial legacy TemplateViewConfig patch onto an existing ComposableViewSpec
 * so legacy display toggles and composition stay synchronized.
 */
export function applyLegacyPatchToComposition(
  composition: ComposableViewSpec,
  patch: Partial<TemplateViewConfig>
): ComposableViewSpec {
  const next = cloneComposition(ComposableViewSpecSchema.parse(composition));

  if (patch.showCardLabels !== undefined) {
    next.presentation.showCardLabels = patch.showCardLabels;
  }
  if (patch.showNowIndicator !== undefined) {
    next.presentation.showNowIndicator = patch.showNowIndicator;
  }
  if (patch.colorMode !== undefined) {
    next.presentation.colorMode = patch.colorMode;
  }
  if (patch.layoutMode !== undefined) {
    next.presentation.orientationHint =
      patch.layoutMode === 'tv_landscape'
        ? 'landscape'
        : patch.layoutMode === 'tablet_portrait'
          ? 'portrait'
          : 'auto';
  }

  const dataBlocks = next.blocks.filter((b) => isDataBearingBlockKind(b.kind));

  if (patch.chronologyWindowMode !== undefined) {
    const targetBlocks = dataBlocks.filter((b) =>
      b.filter.sections.includes('chronology')
    );
    const blocksToUpdate = targetBlocks.length > 0 ? targetBlocks : dataBlocks;
    for (const block of blocksToUpdate) {
      if (patch.chronologyWindowMode === 'current_and_next') {
        block.filter.timeWindow = 'current_and_next';
      } else if (block.filter.timeWindow === 'current_and_next') {
        block.filter.timeWindow = 'all_today';
      }
    }
  }

  if (patch.includedSections !== undefined) {
    const allowed = new Set(patch.includedSections);
    if (dataBlocks.length === 1) {
      dataBlocks[0].filter.sections = [...patch.includedSections];
    } else if (dataBlocks.length > 1) {
      for (const block of dataBlocks) {
        const intersected = block.filter.sections.filter((s) => allowed.has(s));
        block.filter.sections = intersected;
      }
      if (dataBlocks.every((b) => b.filter.sections.length === 0)) {
        const primary =
          dataBlocks.find((b) => b.zone === 'main') ?? dataBlocks[0];
        primary.filter.sections = [...patch.includedSections];
      }
    }
  }

  if (patch.includedSlotIds !== undefined) {
    for (const block of dataBlocks) {
      block.filter.slotIds = [...patch.includedSlotIds];
    }
  }

  if (patch.focusSlotId !== undefined) {
    const pinnedBlocks = dataBlocks.filter(
      (b) => b.filter.timeWindow === 'pinned_slot'
    );
    const targets = pinnedBlocks.length > 0 ? pinnedBlocks : dataBlocks.slice(0, 1);
    for (const block of targets) {
      block.filter.pinnedSlotId = patch.focusSlotId;
    }
  }

  return next;
}

/**
 * Returns the normalized config.composition if present, or deterministically
 * synthesizes the exact equivalent ComposableViewSpec from legacy (viewType, config).
 */
export function resolveEffectiveViewComposition(
  viewType: ViewType,
  config: Partial<TemplateViewConfig> | null | undefined
): ComposableViewSpec {
  const safeConfig = config ?? {};
  if (safeConfig.composition) {
    return cloneComposition(ComposableViewSpecSchema.parse(safeConfig.composition));
  }

  const includedSections: SlotSection[] =
    safeConfig.includedSections && safeConfig.includedSections.length > 0
      ? [...safeConfig.includedSections]
      : ['chronology', 'plan_info'];
  const includedSlotIds = [...(safeConfig.includedSlotIds ?? [])];
  const colorMode = safeConfig.colorMode ?? 'weekday';
  const showCardLabels = safeConfig.showCardLabels ?? true;
  const showNowIndicator = safeConfig.showNowIndicator ?? true;
  const layoutMode = safeConfig.layoutMode ?? 'standard';
  const chronologyWindowMode = safeConfig.chronologyWindowMode ?? 'full';

  const orientationHint: ViewOrientationHint =
    layoutMode === 'tv_landscape'
      ? 'landscape'
      : layoutMode === 'tablet_portrait'
        ? 'portrait'
        : 'auto';

  const presentation = makeDefaultPresentationRules({
    colorMode,
    showCardLabels,
    showNowIndicator,
    orientationHint,
    density: viewType === 'current_item_focus' ? 'spacious' : 'balanced',
  });

  if (viewType === 'group_overview') {
    const mainTimeWindow: ViewTimeWindow =
      chronologyWindowMode === 'current_and_next'
        ? 'current_and_next'
        : 'all_today';
    const hasChronology = includedSections.includes('chronology');
    const hasPlanInfo = includedSections.includes('plan_info');

    if (
      (layoutMode === 'tv_landscape' || chronologyWindowMode === 'current_and_next') &&
      hasChronology &&
      hasPlanInfo
    ) {
      return {
        presetId: 'group_overview',
        canvasLayout: 'sidebar_main',
        blocks: [
          {
            id: 'block-sidebar-plan-info',
            zone: 'sidebar',
            kind: 'schedule_window',
            title: null,
            flexWeight: 1,
            filter: makeDefaultFilter({
              sections: ['plan_info'],
              slotIds: includedSlotIds,
              entryKinds: ['duties', 'infos', 'meals', 'activities'],
              timeWindow: 'all_today',
              clientScope: 'all_clients',
              staffScope: 'show',
            }),
            presentation: makeDefaultBlockPresentation({ showTitle: false }),
          },
          {
            id: 'block-main-chronology',
            zone: 'main',
            kind: 'schedule_window',
            title: null,
            flexWeight: 1,
            filter: makeDefaultFilter({
              sections: ['chronology'],
              slotIds: includedSlotIds,
              entryKinds: ['meals', 'activities', 'duties', 'infos', 'appointments'],
              timeWindow: mainTimeWindow,
              clientScope: 'all_clients',
              staffScope: 'show',
            }),
            presentation: makeDefaultBlockPresentation({ showTitle: false }),
          },
        ],
        presentation,
      };
    }

    return {
      presetId: 'group_overview',
      canvasLayout: 'single_column',
      blocks: [
        {
          id: 'block-group-main',
          zone: 'main',
          kind: 'schedule_window',
          title: null,
          flexWeight: 1,
          filter: makeDefaultFilter({
            sections: includedSections,
            slotIds: includedSlotIds,
            timeWindow: hasChronology ? mainTimeWindow : 'all_today',
            clientScope: 'all_clients',
            staffScope: 'show',
          }),
          presentation: makeDefaultBlockPresentation({ showTitle: false }),
        },
      ],
      presentation,
    };
  }

  if (viewType === 'single_client') {
    const blocks: ViewLayoutBlock[] = [];
    if (includedSections.includes('plan_info')) {
      blocks.push({
        id: 'block-client-info',
        zone: 'main',
        kind: 'schedule_window',
        title: null,
        flexWeight: 1,
        filter: makeDefaultFilter({
          sections: ['plan_info'],
          slotIds: includedSlotIds,
          entryKinds: ['duties', 'infos', 'meals', 'activities'],
          timeWindow: 'all_today',
          clientScope: 'display_target',
          staffScope: 'show',
        }),
        presentation: makeDefaultBlockPresentation({ showTitle: false }),
      });
    }
    if (includedSections.includes('chronology') || blocks.length === 0) {
      blocks.push({
        id: 'block-client-chronology',
        zone: 'main',
        kind: 'schedule_window',
        title: null,
        flexWeight: 3,
        filter: makeDefaultFilter({
          sections: includedSections.includes('chronology')
            ? ['chronology']
            : includedSections,
          slotIds: includedSlotIds,
          entryKinds: ['meals', 'activities', 'duties', 'infos', 'appointments'],
          timeWindow:
            chronologyWindowMode === 'current_and_next'
              ? 'current_and_next'
              : 'all_today',
          clientScope: 'display_target',
          staffScope: 'show',
        }),
        presentation: makeDefaultBlockPresentation({ showTitle: false }),
      });
    }
    return {
      presetId: 'single_client',
      canvasLayout: 'single_column',
      blocks,
      presentation,
    };
  }

  if (viewType === 'current_item_focus') {
    return {
      presetId: 'current_item_focus',
      canvasLayout: 'single_column',
      blocks: [
        {
          id: 'block-focus-stage',
          zone: 'main',
          kind: 'schedule_window',
          title: null,
          flexWeight: 3,
          filter: makeDefaultFilter({
            sections:
              safeConfig.includedSections && safeConfig.includedSections.length > 0
                ? [...safeConfig.includedSections]
                : ['chronology'],
            slotIds: includedSlotIds,
            entryKinds: ['meals', 'activities', 'duties', 'infos', 'appointments'],
            timeWindow: 'pinned_slot',
            pinnedSlotId: safeConfig.focusSlotId ?? null,
            pinnedSlotTitle: null,
            clientScope: 'all_clients',
            staffScope: 'show',
          }),
          presentation: makeDefaultBlockPresentation({ showTitle: false }),
        },
      ],
      presentation,
    };
  }

  // custom_sections
  return {
    presetId: 'custom_sections',
    canvasLayout: 'single_column',
    blocks: [
      {
        id: 'block-custom-main',
        zone: 'main',
        kind: 'schedule_window',
        title: null,
        flexWeight: 1,
        filter: makeDefaultFilter({
          sections: includedSections,
          slotIds: includedSlotIds,
          timeWindow:
            chronologyWindowMode === 'current_and_next'
              ? 'current_and_next'
              : 'all_today',
          clientScope: 'all_clients',
          staffScope: 'show',
        }),
        presentation: makeDefaultBlockPresentation({ showTitle: false }),
      },
    ],
    presentation,
  };
}

function buildPreset(
  id: string,
  name: string,
  description: string,
  viewType: ViewType,
  composition: ComposableViewSpec
): BuiltInViewPreset {
  return {
    id,
    name,
    description,
    viewType,
    config: syncLegacyConfigFromComposition(viewType, composition),
  };
}

/**
 * Editable starting presets covering all 4 built-in Plan E display views plus
 * two curated composable examples (`kitchen_board` and `hallway_anonymous`).
 */
export const BUILT_IN_VIEW_PRESETS: readonly BuiltInViewPreset[] = [
  buildPreset(
    'group_overview',
    'Speisesaal-TV — Gruppenübersicht',
    'Linke Seitenleiste für Ganztags-Infos & Dienste plus „Jetzt & Als Nächstes“ im Querformat.',
    'group_overview',
    {
      presetId: 'group_overview',
      canvasLayout: 'sidebar_main',
      blocks: [
        {
          id: 'block-sidebar-plan-info',
          zone: 'sidebar',
          kind: 'schedule_window',
          title: null,
          flexWeight: 1,
          filter: makeDefaultFilter({
            sections: ['plan_info'],
            entryKinds: ['duties', 'infos', 'meals', 'activities'],
            timeWindow: 'all_today',
            clientScope: 'all_clients',
            staffScope: 'show',
          }),
          presentation: makeDefaultBlockPresentation({ showTitle: false }),
        },
        {
          id: 'block-main-now-next',
          zone: 'main',
          kind: 'schedule_window',
          title: null,
          flexWeight: 1,
          filter: makeDefaultFilter({
            sections: ['chronology'],
            entryKinds: ['meals', 'activities', 'duties', 'infos', 'appointments'],
            timeWindow: 'current_and_next',
            clientScope: 'all_clients',
            staffScope: 'show',
          }),
          presentation: makeDefaultBlockPresentation({ showTitle: false }),
        },
      ],
      presentation: makeDefaultPresentationRules({
        orientationHint: 'landscape',
        sidebarWidthPercent: 22,
      }),
    }
  ),
  buildPreset(
    'single_client',
    'Klienten-Zimmer — Einzelansicht',
    'Persönlicher Hochformat-Tagesplan für einen Bewohner inklusive eigener Dienste und Termine.',
    'single_client',
    {
      presetId: 'single_client',
      canvasLayout: 'single_column',
      blocks: [
        {
          id: 'block-client-info',
          zone: 'main',
          kind: 'schedule_window',
          title: null,
          flexWeight: 1,
          filter: makeDefaultFilter({
            sections: ['plan_info'],
            entryKinds: ['duties', 'infos', 'meals', 'activities'],
            timeWindow: 'all_today',
            clientScope: 'display_target',
            staffScope: 'show',
          }),
          presentation: makeDefaultBlockPresentation({ showTitle: false }),
        },
        {
          id: 'block-client-chronology',
          zone: 'main',
          kind: 'schedule_window',
          title: null,
          flexWeight: 3,
          filter: makeDefaultFilter({
            sections: ['chronology'],
            entryKinds: ['meals', 'activities', 'duties', 'infos', 'appointments'],
            timeWindow: 'all_today',
            clientScope: 'display_target',
            staffScope: 'show',
          }),
          presentation: makeDefaultBlockPresentation({ showTitle: false }),
        },
      ],
      presentation: makeDefaultPresentationRules({
        orientationHint: 'portrait',
        completedItems: 'dimmed_with_check',
      }),
    }
  ),
  buildPreset(
    'current_item_focus',
    'Aktivitätsraum — Fokus-Detailansicht',
    'Große Detailansicht für den aktuellen oder nächsten (bzw. fest angepinnten) Programmpunkt.',
    'current_item_focus',
    {
      presetId: 'current_item_focus',
      canvasLayout: 'single_column',
      blocks: [
        {
          id: 'block-focus-stage',
          zone: 'main',
          kind: 'schedule_window',
          title: null,
          flexWeight: 3,
          filter: makeDefaultFilter({
            sections: ['chronology'],
            entryKinds: ['meals', 'activities', 'duties', 'infos', 'appointments'],
            timeWindow: 'pinned_slot',
            pinnedSlotId: null,
            pinnedSlotTitle: null,
            clientScope: 'all_clients',
            staffScope: 'show',
          }),
          presentation: makeDefaultBlockPresentation({ showTitle: false }),
        },
      ],
      presentation: makeDefaultPresentationRules({
        orientationHint: 'auto',
        density: 'spacious',
      }),
    }
  ),
  buildPreset(
    'custom_sections',
    'Bereichs-Tafel — Ausgewählte Punkte',
    'Flexible Tafel für frei gewählte Programmpunkte und Bereiche des Tages.',
    'custom_sections',
    {
      presetId: 'custom_sections',
      canvasLayout: 'single_column',
      blocks: [
        {
          id: 'block-custom-main',
          zone: 'main',
          kind: 'schedule_window',
          title: null,
          flexWeight: 1,
          filter: makeDefaultFilter({
            sections: ['chronology', 'plan_info'],
            entryKinds: ['meals', 'activities', 'duties', 'infos', 'appointments'],
            timeWindow: 'all_today',
            clientScope: 'all_clients',
            staffScope: 'show',
          }),
          presentation: makeDefaultBlockPresentation({ showTitle: false }),
        },
      ],
      presentation: makeDefaultPresentationRules({
        orientationHint: 'auto',
      }),
    }
  ),
  buildPreset(
    'kitchen_board',
    'Küchen- & Essens-Board',
    'Geteilte Ansicht: links alle Mahlzeiten des Tages, rechts die eingeteilten Dienste.',
    'custom_sections',
    {
      presetId: 'kitchen_board',
      canvasLayout: 'split_horizontal',
      blocks: [
        {
          id: 'block-kitchen-meals',
          zone: 'main',
          kind: 'slot_cards',
          title: 'Mahlzeiten',
          flexWeight: 1,
          filter: makeDefaultFilter({
            sections: ['chronology', 'plan_info'],
            slotTypes: ['meal'],
            entryKinds: ['meals'],
            timeWindow: 'all_today',
            clientScope: 'hide_clients',
            staffScope: 'hide',
          }),
          presentation: makeDefaultBlockPresentation({ showTitle: true }),
        },
        {
          id: 'block-kitchen-duties',
          zone: 'secondary',
          kind: 'slot_cards',
          title: 'Dienste',
          flexWeight: 1,
          filter: makeDefaultFilter({
            sections: ['plan_info', 'chronology'],
            slotTypes: ['duty'],
            entryKinds: ['duties'],
            timeWindow: 'all_today',
            clientScope: 'all_clients',
            staffScope: 'show',
          }),
          presentation: makeDefaultBlockPresentation({ showTitle: true }),
        },
      ],
      presentation: makeDefaultPresentationRules({
        orientationHint: 'landscape',
      }),
    }
  ),
  buildPreset(
    'hallway_anonymous',
    'Flur-Übersicht (ohne Namen)',
    'Datenschutzfreundliche Übersicht für Flur oder Eingangsbereich ohne Klientennamen.',
    'group_overview',
    {
      presetId: 'hallway_anonymous',
      canvasLayout: 'sidebar_main',
      blocks: [
        {
          id: 'block-hallway-info',
          zone: 'sidebar',
          kind: 'schedule_window',
          title: null,
          flexWeight: 1,
          filter: makeDefaultFilter({
            sections: ['plan_info'],
            entryKinds: ['infos'],
            timeWindow: 'all_today',
            clientScope: 'hide_clients',
            staffScope: 'show',
          }),
          presentation: makeDefaultBlockPresentation({ showTitle: false }),
        },
        {
          id: 'block-hallway-now-next',
          zone: 'main',
          kind: 'schedule_window',
          title: null,
          flexWeight: 1,
          filter: makeDefaultFilter({
            sections: ['chronology'],
            entryKinds: ['meals', 'activities', 'infos'],
            timeWindow: 'current_and_next',
            clientScope: 'hide_clients',
            staffScope: 'show',
          }),
          presentation: makeDefaultBlockPresentation({ showTitle: false }),
        },
      ],
      presentation: makeDefaultPresentationRules({
        orientationHint: 'landscape',
        sidebarWidthPercent: 22,
      }),
    }
  ),
];

export function createBlankViewPreset(): BuiltInViewPreset {
  return buildPreset(
    'blank',
    'Leere Ansicht',
    'Startet mit einem freien Hauptbereich zum eigenen Zusammenstellen.',
    'custom_sections',
    {
      presetId: 'blank',
      canvasLayout: 'single_column',
      blocks: [
        {
          id: 'block-main-1',
          zone: 'main',
          kind: 'slot_cards',
          title: null,
          flexWeight: 1,
          filter: makeDefaultFilter({
            sections: ['chronology', 'plan_info'],
            entryKinds: ['meals', 'activities', 'duties', 'infos', 'appointments'],
            timeWindow: 'all_today',
            clientScope: 'all_clients',
            staffScope: 'show',
          }),
          presentation: makeDefaultBlockPresentation({ showTitle: true }),
        },
      ],
      presentation: makeDefaultPresentationRules({
        orientationHint: 'auto',
      }),
    }
  );
}

export function getBuiltInViewPreset(presetId: string): BuiltInViewPreset | undefined {
  return BUILT_IN_VIEW_PRESETS.find((preset) => preset.id === presetId);
}

/**
 * Remaps slot IDs inside `blocks[*].filter.slotIds` and `blocks[*].filter.pinnedSlotId`
 * when slots are cloned or assigned persistent IDs.
 */
export function remapCompositionSlotIds(
  composition: ComposableViewSpec,
  slotIdMap: ReadonlyMap<string, string> | Readonly<Record<string, string>>
): ComposableViewSpec {
  const lookup = (id: string): string => {
    if (slotIdMap instanceof Map) {
      return slotIdMap.get(id) ?? id;
    }
    const record = slotIdMap as Readonly<Record<string, string>>;
    return Object.prototype.hasOwnProperty.call(record, id) ? record[id] : id;
  };

  const next = cloneComposition(composition);
  for (const block of next.blocks) {
    if (block.filter.slotIds.length > 0) {
      const seen = new Set<string>();
      const remapped: string[] = [];
      for (const id of block.filter.slotIds) {
        const mapped = lookup(id);
        if (!seen.has(mapped)) {
          seen.add(mapped);
          remapped.push(mapped);
        }
      }
      block.filter.slotIds = remapped;
    }
    if (block.filter.pinnedSlotId) {
      block.filter.pinnedSlotId = lookup(block.filter.pinnedSlotId);
    }
  }
  return next;
}

/**
 * Removes deleted or invalid slot IDs from `blocks[*].filter.slotIds` and
 * `blocks[*].filter.pinnedSlotId`.
 */
export function pruneCompositionSlotIds(
  composition: ComposableViewSpec,
  validSlotIds: ReadonlySet<string> | readonly string[]
): ComposableViewSpec {
  const validSet =
    validSlotIds instanceof Set ? validSlotIds : new Set<string>(validSlotIds);

  const next = cloneComposition(composition);
  for (const block of next.blocks) {
    if (block.filter.slotIds.length > 0) {
      block.filter.slotIds = block.filter.slotIds.filter((id) => validSet.has(id));
    }
    if (block.filter.pinnedSlotId && !validSet.has(block.filter.pinnedSlotId)) {
      block.filter.pinnedSlotId = null;
    }
  }
  return next;
}

const VALID_ZONES_BY_LAYOUT: Record<ViewCanvasLayout, ReadonlySet<ViewBlockZone>> = {
  single_column: new Set(['main', 'footer']),
  sidebar_main: new Set(['sidebar', 'main', 'footer']),
  split_horizontal: new Set(['main', 'secondary', 'footer']),
  split_vertical: new Set(['main', 'secondary', 'footer']),
  grid: new Set(['main', 'secondary', 'footer']),
};

/**
 * Maps blocks assigned to zones unsupported by `canvasLayout` (e.g. `sidebar`
 * or `secondary` when switching to `single_column`) cleanly into `main` so
 * blocks never silently vanish.
 */
export function normalizeBlocksForLayout(
  blocks: readonly ViewLayoutBlock[],
  canvasLayout: ViewCanvasLayout
): ViewLayoutBlock[] {
  const allowedZones = VALID_ZONES_BY_LAYOUT[canvasLayout];
  return blocks.map((block) => ({
    ...block,
    zone: allowedZones.has(block.zone) ? block.zone : 'main',
    filter: cloneBlockFilter(block.filter),
    presentation: cloneBlockPresentation(block.presentation),
  }));
}

const SLOT_TYPE_TO_ENTRY_KIND: Record<SlotType, ViewEntryKind> = {
  meal: 'meals',
  activity: 'activities',
  duty: 'duties',
  info: 'infos',
};

export interface SelectBlockContentPayload {
  slots: ProjectedSlot[];
  specialAppointments: ProjectedCard[];
  targetClient?: ResolvedPerson | null;
  clientSubsetIds?: string[];
  presentStaff?: ResolvedPerson[];
  view?: { config?: Partial<TemplateViewConfig> | null };
}
export type SelectBlockContentContext = SelectBlockContentPayload;

export interface SelectBlockContentResult {
  slots: ProjectedSlot[];
  calloutAppointments: ProjectedCard[];
  appointments: ProjectedCard[];
  windowState: LunchRoomWindowState | FocusSlotState | null;
  isEmpty: boolean;
}

function parseOptionalTimeMinutes(
  value: string | null | undefined
): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(trimmed)) return null;
  return timeToMinutes(trimmed);
}

function getTimedSlotBounds(
  slot: ProjectedSlot
): { startMins: number; endMins: number } | null {
  if (!slot.slot.startTime) return null;
  const startMins = timeToMinutes(slot.slot.startTime);
  const endMins = slot.slot.endTime
    ? timeToMinutes(slot.slot.endTime)
    : startMins + 60;
  return { startMins, endMins };
}

function getSlotRangeOverlapBounds(
  slot: ProjectedSlot
): { startMins: number; endMins: number } | null {
  if (!slot.slot.startTime) return null;
  const startMins = timeToMinutes(slot.slot.startTime);
  const endMins = slot.slot.endTime
    ? Math.max(timeToMinutes(slot.slot.endTime), startMins + 1)
    : startMins + 1;
  return { startMins, endMins };
}

function isTimedSlotPast(slot: ProjectedSlot, nowMins: number): boolean {
  const bounds = getTimedSlotBounds(slot);
  return bounds !== null && bounds.endMins <= nowMins;
}

function isTimedSlotActive(slot: ProjectedSlot, nowMins: number): boolean {
  const bounds = getTimedSlotBounds(slot);
  return bounds !== null && nowMins >= bounds.startMins && nowMins < bounds.endMins;
}

function isTimedSlotUpcoming(slot: ProjectedSlot, nowMins: number): boolean {
  const bounds = getTimedSlotBounds(slot);
  return bounds !== null && nowMins < bounds.startMins;
}

function getAppointmentBounds(
  appt: ProjectedCard
): { startMins: number; endMins: number } | null {
  if (!appt.startTime) return null;
  const startMins = timeToMinutes(appt.startTime);
  const endMins = appt.endTime
    ? Math.max(timeToMinutes(appt.endTime), startMins + 1)
    : startMins + 15;
  return { startMins, endMins };
}

function isAppointmentPast(appt: ProjectedCard, nowMins: number): boolean {
  const bounds = getAppointmentBounds(appt);
  return bounds !== null && bounds.endMins <= nowMins;
}

function resolvePayloadClientSubsetIds(
  payload: SelectBlockContentPayload | Extract<DisplayRenderPayload, { mode: 'structured' }>
): string[] {
  if ('clientSubsetIds' in payload && Array.isArray(payload.clientSubsetIds)) {
    return payload.clientSubsetIds;
  }
  if (
    'display' in payload &&
    payload.display &&
    Array.isArray(payload.display.clientSubsetIds)
  ) {
    return payload.display.clientSubsetIds;
  }
  return [];
}

/**
 * Pure, deterministic content & time-window selector for any ViewLayoutBlock:
 * - Returns `isEmpty: false` for all always-on blocks (`text_note_banner`, `static_card`,
 *   `static_board`, `clock_widget`, `image_poster`)
 * - Computes accurate `isEmpty` for `staff_roster` and `client_focus_card`
 * - Supports union matching of `slotIds` OR case-insensitive `slotTitles`
 * - Supports case-insensitive `tags` intersection matching
 * - Strips `isSpecialAppointment` cards & `embeddedAppointments` when `'appointments'`
 *   is excluded from `entryKinds`
 * - Enforces block-level `clientScope` (`hide_clients`, `display_target` incl. `endsDay`
 *   pruning, self-dedup & `Freie Zeit`, and `client_subset`) and `staffScope`
 * - Applies all 9 `ViewTimeWindow` modes including `time_range`, `rolling_window`,
 *   and untimed chronology slots
 */
export function selectBlockContent(
  block: ViewLayoutBlock,
  payload: SelectBlockContentPayload | Extract<DisplayRenderPayload, { mode: 'structured' }>,
  nowMins: number
): SelectBlockContentResult {
  if (isAlwaysOnBlockKind(block.kind)) {
    return {
      slots: [],
      calloutAppointments: [],
      appointments: [],
      windowState: null,
      isEmpty: false,
    };
  }

  if (block.kind === 'staff_roster') {
    const staffList =
      block.filter.staffScope === 'hide' ? [] : (payload.presentStaff ?? []);
    return {
      slots: [],
      calloutAppointments: [],
      appointments: [],
      windowState: null,
      isEmpty: staffList.length === 0,
    };
  }

  const compositionDataBlocks = (
    payload.view?.config?.composition?.blocks ?? []
  ).filter((b) => isDataBearingBlockKind(b.kind) && b.kind !== 'staff_roster');
  const isServerTargetScopedPayload =
    compositionDataBlocks.some(
      (b) => b.filter.clientScope === 'display_target'
    ) &&
    !compositionDataBlocks.some(
      (b) =>
        b.filter.clientScope === 'all_clients' ||
        b.filter.clientScope === 'client_subset'
    );

  const entryKinds = block.filter.entryKinds;
  const includesAppointments = entryKinds.includes('appointments');
  const hideClients = block.filter.clientScope === 'hide_clients';
  const hideStaff = block.filter.staffScope === 'hide';
  const isTargetScoped = block.filter.clientScope === 'display_target';
  const isSubsetScoped = block.filter.clientScope === 'client_subset';
  const subsetSet = new Set(resolvePayloadClientSubsetIds(payload));

  if (isTargetScoped && !payload.targetClient?.id) {
    return {
      slots: [],
      calloutAppointments: [],
      appointments: [],
      windowState:
        block.filter.timeWindow === 'current_and_next' ? 'day_complete' : null,
      isEmpty: true,
    };
  }

  const targetClientId = isTargetScoped ? payload.targetClient?.id ?? null : null;
  const shouldClientFilterOnClient = Boolean(
    targetClientId && !isServerTargetScopedPayload
  );

  // Compute earliest `endsDay` cutoff for mixed-scope `display_target` pruning
  let targetEndsDayMins: number | null = null;
  if (shouldClientFilterOnClient && targetClientId) {
    const candidateEndsDayTimes: number[] = [];
    for (const appt of payload.specialAppointments) {
      if (
        appt.endsDay === true &&
        appt.startTime &&
        appt.clients.some((m) => m.person.id === targetClientId)
      ) {
        candidateEndsDayTimes.push(timeToMinutes(appt.startTime));
      }
    }
    for (const projSlot of payload.slots) {
      for (const card of projSlot.cards) {
        if (
          card.isSpecialAppointment &&
          card.endsDay === true &&
          card.startTime &&
          card.clients.some((m) => m.person.id === targetClientId)
        ) {
          candidateEndsDayTimes.push(timeToMinutes(card.startTime));
        }
      }
    }
    if (candidateEndsDayTimes.length > 0) {
      targetEndsDayMins = Math.min(...candidateEndsDayTimes);
    }
  }

  const sanitizeCard = (card: ProjectedCard): ProjectedCard => {
    let clients = card.clients;
    if (hideClients) {
      clients = [];
    } else if (shouldClientFilterOnClient && targetClientId) {
      clients = clients
        .filter((member) => member.person.id !== targetClientId)
        .map((member) =>
          includesAppointments
            ? member
            : { ...member, embeddedAppointments: [] }
        );
    } else if (isSubsetScoped) {
      clients = clients
        .filter((member) => subsetSet.has(member.person.id))
        .map((member) =>
          includesAppointments
            ? member
            : { ...member, embeddedAppointments: [] }
        );
    } else if (!includesAppointments) {
      clients = clients.map((member) => ({
        ...member,
        embeddedAppointments: [],
      }));
    }

    return {
      ...card,
      staff: hideStaff ? [] : card.staff,
      clients,
    };
  };

  const sanitizeAppointment = (appt: ProjectedCard): ProjectedCard | null => {
    if (!includesAppointments) return null;
    if (shouldClientFilterOnClient && targetClientId) {
      if (!appt.clients.some((member) => member.person.id === targetClientId)) {
        return null;
      }
      return {
        ...appt,
        staff: hideStaff ? [] : appt.staff,
        clients: appt.clients.filter(
          (member) => member.person.id !== targetClientId
        ),
      };
    }
    if (isSubsetScoped) {
      const matchingClients = appt.clients.filter((member) =>
        subsetSet.has(member.person.id)
      );
      if (matchingClients.length === 0) {
        return null;
      }
      return {
        ...appt,
        staff: hideStaff ? [] : appt.staff,
        clients: matchingClients,
      };
    }
    return {
      ...appt,
      staff: hideStaff ? [] : appt.staff,
      clients: hideClients ? [] : appt.clients,
    };
  };

  const filteredAppointments = payload.specialAppointments
    .map(sanitizeAppointment)
    .filter((appt): appt is ProjectedCard => appt !== null);

  const completedItems =
    block.presentation.completedItems ??
    payload.view?.config?.composition?.presentation.completedItems ??
    'dimmed_with_check';

  if (block.kind === 'appointments_list') {
    let appointments =
      completedItems === 'hide'
        ? filteredAppointments.filter((appt) => !isAppointmentPast(appt, nowMins))
        : filteredAppointments;
    if (block.filter.maxItems !== null) {
      appointments = appointments.slice(0, block.filter.maxItems);
    }
    return {
      slots: [],
      calloutAppointments: [],
      appointments,
      windowState: null,
      isEmpty: appointments.length === 0,
    };
  }

  if (block.kind === 'client_focus_card') {
    if (hideClients || !payload.targetClient?.id) {
      return {
        slots: [],
        calloutAppointments: [],
        appointments: [],
        windowState: null,
        isEmpty: true,
      };
    }

    const focusTargetId = payload.targetClient.id;
    const focusAppointments = payload.specialAppointments
      .filter((appt) => {
        if (!includesAppointments) return false;
        if (isServerTargetScopedPayload) return true;
        return appt.clients.some((m) => m.person.id === focusTargetId);
      })
      .map((appt) => ({
        ...appt,
        staff: hideStaff ? [] : appt.staff,
        clients: isServerTargetScopedPayload
          ? appt.clients
          : appt.clients.filter((m) => m.person.id !== focusTargetId),
      }));

    let appointments =
      completedItems === 'hide'
        ? focusAppointments.filter((appt) => !isAppointmentPast(appt, nowMins))
        : focusAppointments;
    if (block.filter.maxItems !== null) {
      appointments = appointments.slice(0, block.filter.maxItems);
    }

    const hasTargetDuties =
      entryKinds.includes('duties') &&
      payload.slots.some(
        (s) =>
          s.slot.slotType === 'duty' &&
          s.cards.some(
            (c) =>
              isServerTargetScopedPayload ||
              c.clients.some((m) => m.person.id === focusTargetId)
          )
      );

    const hasPersonalSlotItems = payload.slots.some(
      (s) =>
        s.slot.slotType !== 'meal' &&
        s.slot.slotType !== 'info' &&
        s.slot.slotType !== 'duty' &&
        !s.isFreeTime &&
        s.cards.some(
          (c) =>
            (isServerTargetScopedPayload &&
              (!c.isSpecialAppointment || includesAppointments)) ||
            (c.isSpecialAppointment &&
              includesAppointments &&
              c.clients.some((m) => m.person.id === focusTargetId)) ||
            (!c.isSpecialAppointment &&
              c.clients.some((m) => m.person.id === focusTargetId))
        )
    );

    return {
      slots: [],
      calloutAppointments: [],
      appointments,
      windowState: null,
      isEmpty: !hasTargetDuties && !hasPersonalSlotItems && appointments.length === 0,
    };
  }

  // schedule_window / slot_cards
  const allowedSections = new Set<SlotSection>(block.filter.sections);
  const allowedSlotTypes = new Set<SlotType>(block.filter.slotTypes);
  const allowedEntryKinds = new Set<ViewEntryKind>(entryKinds);
  const slotIdSet = new Set(block.filter.slotIds);
  const slotTitlesLower = new Set(
    block.filter.slotTitles.map((t) => t.trim().toLowerCase()).filter(Boolean)
  );
  const hasSlotTargetFilter = slotIdSet.size > 0 || slotTitlesLower.size > 0;
  const filterTagsLower = new Set(
    (block.filter.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean)
  );

  const sanitizeProjectedSlot = (projSlot: ProjectedSlot): ProjectedSlot | null => {
    let cards = includesAppointments
      ? projSlot.cards
      : projSlot.cards.filter((card) => !card.isSpecialAppointment);

    let markFreeTime = Boolean(projSlot.isFreeTime);

    if (shouldClientFilterOnClient && targetClientId) {
      cards = cards.filter(
        (c) =>
          !c.isSpecialAppointment ||
          c.clients.some((m) => m.person.id === targetClientId)
      );

      if (projSlot.slot.slotType === 'activity') {
        const nonSpecialCards = cards.filter((c) => !c.isSpecialAppointment);
        const allNonSpecialClientless =
          nonSpecialCards.length > 0 &&
          nonSpecialCards.every((c) => c.clients.length === 0);
        if (!allNonSpecialClientless) {
          cards = cards.filter(
            (c) =>
              c.isSpecialAppointment ||
              c.clients.some((m) => m.person.id === targetClientId)
          );
          if (cards.length === 0) {
            markFreeTime = true;
          }
        }
      } else if (projSlot.slot.slotType === 'duty') {
        cards = cards.filter(
          (c) =>
            c.isSpecialAppointment ||
            c.clients.some((m) => m.person.id === targetClientId)
        );
        if (cards.length === 0) {
          return null;
        }
      }
    } else if (isSubsetScoped) {
      cards = cards.filter(
        (c) =>
          !c.isSpecialAppointment ||
          c.clients.some((m) => subsetSet.has(m.person.id))
      );

      if (projSlot.slot.slotType === 'activity') {
        const nonSpecialCards = cards.filter((c) => !c.isSpecialAppointment);
        const allNonSpecialClientless =
          nonSpecialCards.length > 0 &&
          nonSpecialCards.every((c) => c.clients.length === 0);
        if (!allNonSpecialClientless) {
          cards = cards.filter(
            (c) =>
              c.isSpecialAppointment ||
              c.clients.some((m) => subsetSet.has(m.person.id))
          );
        }
      } else if (projSlot.slot.slotType === 'duty') {
        cards = cards.filter(
          (c) =>
            c.isSpecialAppointment ||
            c.clients.some((m) => subsetSet.has(m.person.id))
        );
      }
    }

    return {
      ...projSlot,
      cards: cards.map(sanitizeCard),
      ...(markFreeTime ? { isFreeTime: true } : {}),
    };
  };

  const matchedSlots = payload.slots
    .filter((projSlot) => {
      if (!allowedSections.has(projSlot.slot.section)) return false;
      if (
        allowedSlotTypes.size > 0 &&
        !allowedSlotTypes.has(projSlot.slot.slotType)
      ) {
        return false;
      }
      if (!allowedEntryKinds.has(SLOT_TYPE_TO_ENTRY_KIND[projSlot.slot.slotType])) {
        return false;
      }
      if (hasSlotTargetFilter) {
        const candidateTitles = [
          projSlot.slot.title,
          ...Object.values(projSlot.slot.titleTranslations ?? {}),
        ]
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean);
        const matchesTitle = candidateTitles.some((t) =>
          slotTitlesLower.has(t)
        );
        if (!slotIdSet.has(projSlot.slot.id) && !matchesTitle) {
          return false;
        }
      }
      if (filterTagsLower.size > 0) {
        const slotTagsLower = (projSlot.slot.tags ?? [])
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean);
        if (!slotTagsLower.some((t) => filterTagsLower.has(t))) {
          return false;
        }
      }
      if (
        shouldClientFilterOnClient &&
        targetEndsDayMins !== null &&
        projSlot.slot.section !== 'plan_info' &&
        projSlot.slot.startTime &&
        timeToMinutes(projSlot.slot.startTime) >= targetEndsDayMins
      ) {
        return false;
      }
      return true;
    })
    .map(sanitizeProjectedSlot)
    .filter((slot): slot is ProjectedSlot => slot !== null);

  const timedSorted = matchedSlots
    .filter((s) => Boolean(s.slot.startTime))
    .slice()
    .sort(
      (a, b) =>
        timeToMinutes(a.slot.startTime!) - timeToMinutes(b.slot.startTime!)
    );

  let selectedSlots: ProjectedSlot[] = [];
  let calloutAppointments: ProjectedCard[] = [];
  let appointments: ProjectedCard[] = [];
  let windowState: LunchRoomWindowState | FocusSlotState | null = null;

  switch (block.filter.timeWindow) {
    case 'current': {
      const active = timedSorted.find((s) => isTimedSlotActive(s, nowMins));
      selectedSlots = active ? [active] : [];
      appointments = filteredAppointments.filter((appt) => {
        const bounds = getAppointmentBounds(appt);
        return (
          bounds !== null &&
          nowMins >= bounds.startMins &&
          nowMins < bounds.endMins
        );
      });
      windowState = active ? 'active' : null;
      break;
    }
    case 'next': {
      const next = timedSorted.find((s) => isTimedSlotUpcoming(s, nowMins));
      selectedSlots = next ? [next] : [];
      appointments = filteredAppointments.filter((appt) => {
        const bounds = getAppointmentBounds(appt);
        return bounds !== null && nowMins < bounds.startMins;
      });
      windowState = next ? 'upcoming' : null;
      break;
    }
    case 'current_and_next': {
      const win = selectLunchRoomWindow(matchedSlots, filteredAppointments, nowMins);
      selectedSlots = [win.primarySlot, win.secondarySlot].filter(
        (s): s is ProjectedSlot => s !== null
      );
      calloutAppointments = win.calloutAppointments;
      appointments = filteredAppointments.filter(
        (appt) => !isAppointmentPast(appt, nowMins)
      );
      windowState = win.state;
      break;
    }
    case 'upcoming_pair': {
      selectedSlots = timedSorted
        .filter((s) => isTimedSlotUpcoming(s, nowMins))
        .slice(0, 2);
      appointments = filteredAppointments.filter((appt) => {
        const bounds = getAppointmentBounds(appt);
        return bounds !== null && nowMins < bounds.startMins;
      });
      windowState = selectedSlots.length > 0 ? 'upcoming_pair' : 'day_complete';
      break;
    }
    case 'remaining_today': {
      selectedSlots = matchedSlots.filter((s) => {
        if (!s.slot.startTime) {
          return true; // untimed chronology & plan_info slots remain visible
        }
        return !isTimedSlotPast(s, nowMins);
      });
      appointments = filteredAppointments.filter(
        (appt) => !isAppointmentPast(appt, nowMins)
      );
      break;
    }
    case 'time_range': {
      const rangeStart = parseOptionalTimeMinutes(block.filter.timeRangeStart);
      const rangeEnd = parseOptionalTimeMinutes(block.filter.timeRangeEnd);

      if (rangeStart === null && rangeEnd === null) {
        selectedSlots = timedSorted;
        appointments = filteredAppointments.filter((appt) =>
          Boolean(appt.startTime)
        );
      } else {
        const effectiveStart = rangeStart ?? 0;
        const effectiveEnd = rangeEnd ?? 24 * 60;
        if (effectiveEnd <= effectiveStart) {
          selectedSlots = [];
          appointments = [];
        } else {
          selectedSlots = timedSorted.filter((s) => {
            const bounds = getSlotRangeOverlapBounds(s);
            return (
              bounds !== null &&
              bounds.startMins < effectiveEnd &&
              bounds.endMins > effectiveStart
            );
          });
          appointments = filteredAppointments.filter((appt) => {
            const bounds = getAppointmentBounds(appt);
            return (
              bounds !== null &&
              bounds.startMins < effectiveEnd &&
              bounds.endMins > effectiveStart
            );
          });
        }
      }

      if (completedItems === 'hide') {
        selectedSlots = selectedSlots.filter((s) => !isTimedSlotPast(s, nowMins));
        appointments = appointments.filter(
          (appt) => !isAppointmentPast(appt, nowMins)
        );
      }
      break;
    }
    case 'rolling_window': {
      const windowEnd = nowMins + block.filter.rollingMinutesAhead;
      selectedSlots = timedSorted.filter((s) => {
        const bounds = getSlotRangeOverlapBounds(s);
        return (
          bounds !== null &&
          bounds.startMins <= windowEnd &&
          bounds.endMins > nowMins
        );
      });
      appointments = filteredAppointments.filter((appt) => {
        const bounds = getAppointmentBounds(appt);
        return (
          bounds !== null &&
          bounds.startMins <= windowEnd &&
          bounds.endMins > nowMins
        );
      });
      break;
    }
    case 'pinned_slot': {
      let resolvedPinnedId: string | null = null;
      if (block.filter.pinnedSlotId) {
        const byId = matchedSlots.find(
          (s) => s.slot.id === block.filter.pinnedSlotId
        );
        if (byId) {
          resolvedPinnedId = byId.slot.id;
        }
      }
      if (!resolvedPinnedId && block.filter.pinnedSlotTitle?.trim()) {
        const targetTitle = block.filter.pinnedSlotTitle.trim().toLowerCase();
        const byTitle = matchedSlots.find((s) => {
          const candidateTitles = [
            s.slot.title,
            ...Object.values(s.slot.titleTranslations ?? {}),
          ]
            .map((t) => t.trim().toLowerCase())
            .filter(Boolean);
          return candidateTitles.includes(targetTitle);
        });
        if (byTitle) {
          resolvedPinnedId = byTitle.slot.id;
        }
      }
      const focusRes = selectFocusSlot(
        matchedSlots,
        filteredAppointments,
        nowMins,
        resolvedPinnedId ?? block.filter.pinnedSlotId ?? null
      );
      selectedSlots = focusRes.slot ? [focusRes.slot] : [];
      calloutAppointments = focusRes.calloutAppointments;
      appointments = filteredAppointments.filter(
        (appt) => !isAppointmentPast(appt, nowMins)
      );
      windowState = focusRes.state;
      break;
    }
    case 'all_today':
    default: {
      selectedSlots =
        completedItems === 'hide'
          ? matchedSlots.filter((s) => !isTimedSlotPast(s, nowMins))
          : matchedSlots;
      appointments =
        completedItems === 'hide'
          ? filteredAppointments.filter((appt) => !isAppointmentPast(appt, nowMins))
          : filteredAppointments;
      break;
    }
  }

  if (block.filter.maxItems !== null) {
    selectedSlots = selectedSlots.slice(0, block.filter.maxItems);
    appointments = appointments.slice(0, block.filter.maxItems);
  }

  return {
    slots: selectedSlots,
    calloutAppointments,
    appointments,
    windowState,
    isEmpty: selectedSlots.length === 0 && calloutAppointments.length === 0,
  };
}

function findMatchingSymbols(
  symbols: readonly SymbolItem[],
  exactKeys: readonly string[],
  substrings: readonly string[]
): SymbolItem[] {
  const exactSet = new Set(exactKeys.map((k) => k.toLowerCase()));
  const subs = substrings.map((s) => s.toLowerCase());
  return symbols.filter((s) => {
    const segments = getSymbolCategoryPaths(s)
      .flat()
      .map((seg) => seg.trim().toLowerCase());
    if (segments.some((seg) => exactSet.has(seg))) return true;
    return segments.some((seg) => subs.some((tok) => seg.includes(tok)));
  });
}

/**
 * Builds a deterministic, realistic in-memory sample `SaveDailyPlanInput`
 * for live previewing in the View Customizer even before today's plan is published.
 * Gracefully handles 0 symbols, 0 people, or 0 duties using note cards and placeholders.
 */
export function buildSamplePreviewPlan(
  template: Template,
  symbols: readonly SymbolItem[],
  people: readonly Person[],
  duties: readonly Duty[]
): SaveDailyPlanInput {
  let cardSeq = 0;
  const nextCardId = () => `sample-card-${++cardSeq}`;

  const symbolsById = new Map(symbols.map((s) => [s.id, s]));
  const allStaff = people.filter((p) => p.role === 'staff');
  const regularStaff = allStaff.filter((p) => p.presenceMode !== 'adjacent');
  const presentStaffIds = (regularStaff.length > 0 ? regularStaff : allStaff)
    .slice(0, 4)
    .map((p) => p.id);

  const allClients = people.filter((p) => p.role === 'client');
  const regularClients = allClients.filter((p) => p.presenceMode !== 'adjacent');
  const presentClientIds = (regularClients.length > 0 ? regularClients : allClients)
    .slice(0, 8)
    .map((p) => p.id);

  const mealSymbols = findMatchingSymbols(symbols, ['meals', 'mahlzeiten'], ['mahlzeit']);
  const foodSymbols = findMatchingSymbols(
    symbols,
    ['food'],
    ['speisen', 'getränke', 'essen', 'trinken', 'obst', 'gemüse', 'gastronomie']
  );
  const activitySymbols = findMatchingSymbols(
    symbols,
    ['activities'],
    ['aktivität', 'bewegung', 'sport', 'spiel', 'freizeit', 'musik', 'ausflug']
  );
  const dutySymbols = findMatchingSymbols(
    symbols,
    ['duties'],
    ['dienst', 'hausarbeit', 'küche', 'reinigung']
  );

  // For demo appointments (e.g. Physiotherapy), only match safe therapy/health
  // keywords — never fall back to an arbitrary unrelated symbol from the catalog.
  const safeApptSymbols = symbols.filter((sym) => {
    const hay = [
      sym.label,
      ...(sym.synonyms ?? []),
      ...Object.values(sym.translations ?? {}),
    ]
      .join(' ')
      .toLowerCase();
    return [
      'physiotherapie',
      'therapie',
      'arzt',
      'gesundheit',
      'krankenhaus',
      'termin',
      'sport',
      'gymnastik',
    ].some((kw) => hay.includes(kw));
  });

  const pickSymbolFrom = (
    pool: readonly SymbolItem[],
    index: number,
    fallbackNote: string
  ): AssociationCard['symbols'][number] => {
    const resolvedPool = pool.length > 0 ? pool : symbols;
    if (resolvedPool.length > 0) {
      const sym = resolvedPool[index % resolvedPool.length];
      return { kind: 'symbol', symbolId: sym.id, role: 'primary' };
    }
    return { kind: 'note', role: 'primary', noteText: fallbackNote };
  };

  // Sample special appointments (partial overlap in an activity slot if available)
  const rawAppointments: AssociationCard[] = [];
  if (template.enableSpecialAppointments && presentClientIds.length > 0) {
    const timedChronology = template.slots
      .filter(
        (s): s is TemplateSlot & { startTime: string; endTime: string } =>
          s.section === 'chronology' && Boolean(s.startTime) && Boolean(s.endTime)
      )
      .slice()
      .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));

    const longActivity = timedChronology.find(
      (s) =>
        s.slotType === 'activity' &&
        timeToMinutes(s.endTime) - timeToMinutes(s.startTime) >= 45
    );

    const apptRef: AssociationCard['symbols'][number] =
      safeApptSymbols.length > 0
        ? { kind: 'symbol', symbolId: safeApptSymbols[0].id, role: 'primary' }
        : { kind: 'note', role: 'primary', noteText: 'Physiotherapie' };
    const rawAStart = longActivity
      ? timeToMinutes(longActivity.startTime) + 30
      : 10 * 60 + 30;
    const aStart = Math.min(rawAStart, 23 * 60 + 44);
    const rawAEnd = longActivity
      ? Math.min(aStart + 20, timeToMinutes(longActivity.endTime) - 10)
      : 11 * 60;
    const aEnd = Math.min(Math.max(rawAEnd, aStart + 15), 23 * 60 + 59);

    rawAppointments.push({
      id: nextCardId(),
      symbols: [apptRef],
      staffIds: [],
      clientIds: [presentClientIds[0]],
      startTime: `${String(Math.floor(aStart / 60)).padStart(2, '0')}:${String(aStart % 60).padStart(2, '0')}`,
      endTime: `${String(Math.floor(aEnd / 60)).padStart(2, '0')}:${String(aEnd % 60).padStart(2, '0')}`,
      label: apptRef.kind === 'note' ? undefined : 'Physiotherapie',
    });
  }

  const specialAppointments = rawAppointments
    .filter((appt) => Boolean(appt.startTime) && appt.clientIds.length > 0 && appt.symbols.length > 0)
    .sort((a, b) => (a.startTime ?? '').localeCompare(b.startTime ?? ''));

  const slotEntries: Record<string, AssociationCard[]> = {};
  let slotCursor = 0;

  for (const slot of template.slots) {
    const idx = slotCursor++;
    if (slot.fillMode === 'fixed') {
      const fixedSym =
        slot.fixedSymbolId && symbolsById.has(slot.fixedSymbolId)
          ? ({
              kind: 'symbol',
              symbolId: slot.fixedSymbolId,
              role: 'primary',
            } as const)
          : pickSymbolFrom(
              slot.slotType === 'meal' ? mealSymbols : activitySymbols,
              idx,
              slot.title
            );
      slotEntries[slot.id] = [
        {
          id: nextCardId(),
          symbols: [fixedSym],
          staffIds: [],
          clientIds: [],
        },
      ];
      continue;
    }

    if (slot.slotType === 'meal') {
      const primaryRef: AssociationCard['symbols'][number] =
        slot.fixedSymbolId && symbolsById.has(slot.fixedSymbolId)
          ? { kind: 'symbol', symbolId: slot.fixedSymbolId, role: 'primary' }
          : pickSymbolFrom(
              mealSymbols.length > 0 ? mealSymbols : foodSymbols,
              idx,
              slot.title
            );
      const cardSymbols: AssociationCard['symbols'] = [primaryRef];
      const foodCandidates = (foodSymbols.length > 0 ? foodSymbols : symbols).filter(
        (s) => s.id !== primaryRef.symbolId
      );
      if (foodCandidates.length > 0) {
        cardSymbols.push({
          kind: 'symbol',
          symbolId: foodCandidates[idx % foodCandidates.length].id,
          role: 'food',
        });
      } else {
        cardSymbols.push({
          kind: 'note',
          role: 'food',
          noteText: 'Tagesgericht',
        });
      }
      slotEntries[slot.id] = [
        {
          id: nextCardId(),
          symbols: cardSymbols,
          staffIds: [],
          clientIds: [],
        },
      ];
      continue;
    }

    if (slot.slotType === 'info') {
      const infoRef: AssociationCard['symbols'][number] =
        slot.fixedSymbolId && symbolsById.has(slot.fixedSymbolId)
          ? { kind: 'symbol', symbolId: slot.fixedSymbolId, role: 'primary' }
          : pickSymbolFrom(symbols, idx, slot.title);
      slotEntries[slot.id] = [
        {
          id: nextCardId(),
          symbols: [infoRef],
          staffIds: [],
          clientIds: [],
          label: infoRef.kind === 'note' ? undefined : slot.title,
        },
      ];
      continue;
    }

    if (slot.slotType === 'duty') {
      const duty = slot.dutyId
        ? duties.find((d) => d.id === slot.dutyId)
        : undefined;
      const excluded = new Set(duty?.excludedClientIds ?? []);
      const eligibleClients = presentClientIds.filter((cid) => !excluded.has(cid));
      const count = Math.min(duty?.assigneeCount ?? 1, eligibleClients.length);
      const chosenClients = eligibleClients.slice(0, count);
      const dutySymbolId =
        duty?.symbolId && symbolsById.has(duty.symbolId)
          ? duty.symbolId
          : slot.fixedSymbolId && symbolsById.has(slot.fixedSymbolId)
            ? slot.fixedSymbolId
            : null;
      const dutyRef: AssociationCard['symbols'][number] = dutySymbolId
        ? { kind: 'symbol', symbolId: dutySymbolId, role: 'primary' }
        : pickSymbolFrom(dutySymbols, idx, duty?.name ?? slot.title);
      slotEntries[slot.id] = [
        {
          id: nextCardId(),
          symbols: [dutyRef],
          staffIds: [],
          clientIds: chosenClients,
        },
      ];
      continue;
    }

    // Activity slot
    const eligibleActivityClients = presentClientIds.filter((cid) => {
      if (
        slot.startTime &&
        slot.section !== 'plan_info' &&
        hasClientEndedDayBeforeSlot(slot, cid, specialAppointments)
      ) {
        return false;
      }
      if (getClientSlotAppointmentState(slot, cid, specialAppointments).isFullOverlap) {
        return false;
      }
      return true;
    });
    const groupCount =
      presentStaffIds.length >= 2 && eligibleActivityClients.length >= 2 ? 2 : 1;
    const groups: AssociationCard[] = Array.from(
      { length: groupCount },
      (_, groupIdx) => {
        const primaryRef = pickSymbolFrom(
          activitySymbols,
          idx + groupIdx,
          `${slot.title} ${groupCount > 1 ? groupIdx + 1 : ''}`.trim()
        );
        const cardSymbols: AssociationCard['symbols'] = [primaryRef];
        if (slot.allowAlternative) {
          const altPool = (
            activitySymbols.length > 0 ? activitySymbols : symbols
          ).filter((s) => s.id !== primaryRef.symbolId);
          if (altPool.length > 0) {
            cardSymbols.push({
              kind: 'symbol',
              symbolId: altPool[(idx + groupIdx + 1) % altPool.length].id,
              role: 'alternative',
            });
          } else {
            cardSymbols.push({
              kind: 'note',
              role: 'alternative',
              noteText: 'Drinnen-Alternative',
            });
          }
        }
        return {
          id: nextCardId(),
          symbols: cardSymbols,
          staffIds: [],
          clientIds: [],
        };
      }
    );

    presentStaffIds.forEach((staffId, i) => {
      groups[i % groupCount].staffIds.push(staffId);
    });
    eligibleActivityClients.forEach((clientId, i) => {
      groups[i % groupCount].clientIds.push(clientId);
    });

    slotEntries[slot.id] = groups;
  }

  return {
    status: 'published',
    templateId: template.id,
    presentClientIds,
    presentStaffIds,
    slotEntries,
    specialAppointments,
    confirmResetOverrides: true,
  };
}
