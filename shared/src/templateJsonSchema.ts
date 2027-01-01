/**
 * Standard JSON Schema (Draft-07) documenting the portable `plan-e-template-v2`
 * file format (`data/templates/plan-e-template-v2.schema.json`).
 */
export const TEMPLATE_V2_JSON_SCHEMA = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  $id: 'https://plan-e.local/schemas/plan-e-template-v2.schema.json',
  title: 'Plan E Tagesablauf Template v2',
  description: 'Portable file-backed Tagesablauf template schema (plan-e-template-v2).',
  type: 'object',
  required: ['format', 'name'],
  additionalProperties: false,
  properties: {
    $schema: {
      type: 'string',
      description: 'Optional JSON Schema URI for editor validation.',
    },
    format: {
      type: 'string',
      const: 'plan-e-template-v2',
      description: 'Must be "plan-e-template-v2".',
    },
    name: {
      type: 'string',
      minLength: 1,
      maxLength: 80,
      description: 'Display name of the Tagesablauf template.',
    },
    description: {
      type: 'string',
      maxLength: 240,
      default: '',
      description: 'Optional short description of the template.',
    },
    enableSpecialAppointments: {
      type: 'boolean',
      default: true,
      description: 'Whether the special appointments step is shown in the daily planning wizard.',
    },
    specialAppointmentsPickerCategory: {
      type: ['string', 'null'],
      maxLength: 40,
      description:
        'Optional initial symbol picker category for special appointments (null = Neighborhood Overview).',
    },
    chronology: {
      type: 'array',
      default: [],
      items: { $ref: '#/definitions/PortableSlot' },
      description: 'Ordered time-based slots in the daily chronology.',
    },
    planInfo: {
      type: 'array',
      default: [],
      items: { $ref: '#/definitions/PortableSlot' },
      description: 'All-day plan-info and duty slots.',
    },
    views: {
      type: 'array',
      default: [],
      items: { $ref: '#/definitions/PortableTemplateView' },
      description: 'Optional client-agnostic display view presets bundled with the template.',
    },
  },
  definitions: {
    SlotSection: {
      type: 'string',
      enum: ['chronology', 'plan_info'],
    },
    SlotType: {
      type: 'string',
      enum: ['meal', 'activity', 'duty', 'info'],
    },
    SlotFillMode: {
      type: 'string',
      enum: ['fixed', 'prompt_daily'],
    },
    TimeString: {
      type: 'string',
      pattern: '^([01]\\d|2[0-3]):[0-5]\\d$',
      description: '24-hour HH:MM time string.',
    },
    ViewType: {
      type: 'string',
      enum: ['group_overview', 'single_client', 'current_item_focus', 'custom_sections'],
    },
    ChronologyWindowMode: {
      type: 'string',
      enum: ['full', 'current_and_next'],
    },
    ViewLayoutMode: {
      type: 'string',
      enum: ['standard', 'tv_landscape', 'tablet_portrait'],
    },
    ViewCanvasLayout: {
      type: 'string',
      enum: ['single_column', 'sidebar_main', 'split_horizontal', 'split_vertical', 'grid'],
    },
    ViewBlockZone: {
      type: 'string',
      enum: ['sidebar', 'main', 'secondary', 'footer'],
    },
    ViewBlockKind: {
      type: 'string',
      enum: [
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
      ],
    },
    ViewTimeWindow: {
      type: 'string',
      enum: [
        'all_today',
        'current',
        'next',
        'current_and_next',
        'upcoming_pair',
        'remaining_today',
        'pinned_slot',
        'time_range',
        'rolling_window',
      ],
    },
    ViewEntryKind: {
      type: 'string',
      enum: ['meals', 'activities', 'duties', 'infos', 'appointments'],
    },
    ViewClientScope: {
      type: 'string',
      enum: ['all_clients', 'display_target', 'client_subset', 'hide_clients'],
    },
    ViewBlockTone: {
      type: 'string',
      enum: ['neutral', 'info', 'amber', 'emerald'],
    },
    StaticBoardItem: {
      type: 'object',
      required: ['id'],
      additionalProperties: false,
      properties: {
        id: {
          type: 'string',
          minLength: 1,
        },
        symbolId: {
          type: ['string', 'null'],
          default: null,
        },
        imageUrl: {
          type: ['string', 'null'],
          default: null,
        },
        label: {
          type: 'string',
          maxLength: 120,
          default: '',
        },
        labelTranslations: {
          type: 'object',
          additionalProperties: { type: 'string' },
          default: {},
        },
      },
    },
    ViewStaffScope: {
      type: 'string',
      enum: ['show', 'hide'],
    },
    ViewCompletedMode: {
      type: 'string',
      enum: ['dimmed_with_check', 'hide', 'normal'],
    },
    ViewDensity: {
      type: 'string',
      enum: ['spacious', 'balanced', 'compact'],
    },
    ViewOrientationHint: {
      type: 'string',
      enum: ['auto', 'landscape', 'portrait'],
    },
    ViewEmptyStateMode: {
      type: 'string',
      enum: ['calm_message', 'free_time', 'hide_block'],
    },
    ViewBlockFilter: {
      type: 'object',
      additionalProperties: false,
      properties: {
        sections: {
          type: 'array',
          items: { $ref: '#/definitions/SlotSection' },
          default: ['chronology', 'plan_info'],
        },
        slotTypes: {
          type: 'array',
          items: { $ref: '#/definitions/SlotType' },
          default: [],
        },
        slotIds: {
          type: 'array',
          items: { type: 'string' },
          default: [],
        },
        slotTitles: {
          type: 'array',
          items: { type: 'string' },
          default: [],
        },
        tags: {
          type: 'array',
          items: { type: 'string' },
          default: [],
        },
        entryKinds: {
          type: 'array',
          items: { $ref: '#/definitions/ViewEntryKind' },
          default: ['meals', 'activities', 'duties', 'infos', 'appointments'],
        },
        timeWindow: {
          $ref: '#/definitions/ViewTimeWindow',
          default: 'all_today',
        },
        timeRangeStart: {
          type: ['string', 'null'],
          default: null,
        },
        timeRangeEnd: {
          type: ['string', 'null'],
          default: null,
        },
        rollingMinutesAhead: {
          type: 'integer',
          minimum: 15,
          maximum: 720,
          default: 120,
        },
        pinnedSlotId: {
          type: ['string', 'null'],
          default: null,
        },
        pinnedSlotTitle: {
          type: ['string', 'null'],
          default: null,
        },
        clientScope: {
          $ref: '#/definitions/ViewClientScope',
          default: 'all_clients',
        },
        staffScope: {
          $ref: '#/definitions/ViewStaffScope',
          default: 'show',
        },
        maxItems: {
          type: ['integer', 'null'],
          minimum: 1,
          maximum: 20,
          default: null,
        },
      },
    },
    ViewBlockPresentation: {
      type: 'object',
      additionalProperties: false,
      properties: {
        showTitle: {
          type: 'boolean',
          default: true,
        },
        showTimeBadges: {
          type: 'boolean',
        },
        showNowIndicator: {
          type: 'boolean',
        },
        showCardLabels: {
          type: 'boolean',
        },
        showRainAlternatives: {
          type: 'boolean',
        },
        completedItems: {
          $ref: '#/definitions/ViewCompletedMode',
        },
        density: {
          $ref: '#/definitions/ViewDensity',
        },
        emptyStateMode: {
          $ref: '#/definitions/ViewEmptyStateMode',
        },
        emptyStateMessage: {
          type: ['string', 'null'],
          maxLength: 160,
          default: null,
        },
        noteText: {
          type: ['string', 'null'],
          maxLength: 240,
          default: null,
        },
        symbolId: {
          type: ['string', 'null'],
          default: null,
        },
        imageUrl: {
          type: ['string', 'null'],
          default: null,
        },
        titleTranslations: {
          type: 'object',
          additionalProperties: { type: 'string' },
          default: {},
        },
        noteTranslations: {
          type: 'object',
          additionalProperties: { type: 'string' },
          default: {},
        },
        tone: {
          $ref: '#/definitions/ViewBlockTone',
          default: 'amber',
        },
        staticItems: {
          type: 'array',
          items: { $ref: '#/definitions/StaticBoardItem' },
          default: [],
        },
        showCountdown: {
          type: 'boolean',
          default: true,
        },
        showDate: {
          type: 'boolean',
          default: true,
        },
        showWeekday: {
          type: 'boolean',
          default: true,
        },
      },
    },
    ViewLayoutBlock: {
      type: 'object',
      required: ['id', 'zone', 'kind'],
      additionalProperties: false,
      properties: {
        id: {
          type: 'string',
          minLength: 1,
        },
        zone: {
          $ref: '#/definitions/ViewBlockZone',
        },
        kind: {
          $ref: '#/definitions/ViewBlockKind',
        },
        title: {
          type: ['string', 'null'],
          maxLength: 80,
          default: null,
        },
        flexWeight: {
          type: 'integer',
          minimum: 1,
          maximum: 4,
          default: 1,
        },
        filter: {
          $ref: '#/definitions/ViewBlockFilter',
        },
        presentation: {
          $ref: '#/definitions/ViewBlockPresentation',
        },
      },
    },
    ViewPresentationRules: {
      type: 'object',
      additionalProperties: false,
      properties: {
        showWeekdayHeader: {
          type: 'boolean',
          default: true,
        },
        showClock: {
          type: 'boolean',
          default: true,
        },
        colorMode: {
          type: 'string',
          enum: ['weekday', 'client', 'none'],
          default: 'weekday',
        },
        showCardLabels: {
          type: 'boolean',
          default: true,
        },
        showTimeBadges: {
          type: 'boolean',
          default: true,
        },
        showNowIndicator: {
          type: 'boolean',
          default: true,
        },
        showRainAlternatives: {
          type: 'boolean',
          default: true,
        },
        completedItems: {
          $ref: '#/definitions/ViewCompletedMode',
          default: 'dimmed_with_check',
        },
        density: {
          $ref: '#/definitions/ViewDensity',
          default: 'balanced',
        },
        orientationHint: {
          $ref: '#/definitions/ViewOrientationHint',
          default: 'auto',
        },
        emptyStateMode: {
          $ref: '#/definitions/ViewEmptyStateMode',
          default: 'calm_message',
        },
        emptyStateMessage: {
          type: ['string', 'null'],
          maxLength: 160,
          default: null,
        },
        sidebarWidthPercent: {
          type: 'integer',
          minimum: 15,
          maximum: 40,
          default: 22,
        },
        gridColumns: {
          type: 'integer',
          minimum: 1,
          maximum: 4,
          default: 2,
        },
      },
    },
    ComposableViewSpec: {
      type: 'object',
      required: ['blocks'],
      additionalProperties: false,
      properties: {
        presetId: {
          type: ['string', 'null'],
          minLength: 1,
          default: null,
        },
        canvasLayout: {
          $ref: '#/definitions/ViewCanvasLayout',
          default: 'single_column',
        },
        blocks: {
          type: 'array',
          minItems: 1,
          items: { $ref: '#/definitions/ViewLayoutBlock' },
        },
        presentation: {
          $ref: '#/definitions/ViewPresentationRules',
        },
      },
    },
    PortableDutySpec: {
      type: 'object',
      required: ['name'],
      additionalProperties: false,
      properties: {
        name: {
          type: 'string',
          minLength: 1,
          maxLength: 80,
        },
        symbol: {
          type: ['string', 'null'],
          minLength: 1,
          description: 'Symbol ID or German symbol label for the duty.',
        },
        pickerCategory: {
          type: ['string', 'null'],
          maxLength: 40,
          description:
            'Optional initial symbol picker category for this duty (null = Neighborhood Overview).',
        },
        assigneeCount: {
          type: 'integer',
          minimum: 1,
          maximum: 20,
        },
        nameTranslations: {
          type: 'object',
          additionalProperties: { type: 'string' },
        },
        description: {
          type: ['string', 'null'],
          maxLength: 240,
        },
      },
    },
    PortableSlot: {
      type: 'object',
      required: ['id', 'title', 'type'],
      additionalProperties: false,
      properties: {
        id: {
          type: 'string',
          minLength: 1,
          maxLength: 80,
        },
        title: {
          type: 'string',
          minLength: 1,
          maxLength: 80,
        },
        titleTranslations: {
          type: 'object',
          additionalProperties: { type: 'string' },
        },
        startTime: {
          anyOf: [{ $ref: '#/definitions/TimeString' }, { type: 'null' }],
        },
        endTime: {
          anyOf: [{ $ref: '#/definitions/TimeString' }, { type: 'null' }],
        },
        type: {
          $ref: '#/definitions/SlotType',
        },
        fillMode: {
          $ref: '#/definitions/SlotFillMode',
          default: 'prompt_daily',
        },
        allowAlternative: {
          type: 'boolean',
          description: 'When true on activity slots, allows choosing a secondary/rain alternative symbol.',
        },
        symbol: {
          type: ['string', 'null'],
          minLength: 1,
          description: 'Fixed symbol ID or German symbol label.',
        },
        duty: {
          anyOf: [{ $ref: '#/definitions/PortableDutySpec' }, { type: 'null' }],
          description: 'Portable duty specification for duty slots.',
        },
        wizardHint: {
          type: ['string', 'null'],
          maxLength: 240,
        },
        pickerCategory: {
          type: ['string', 'null'],
          maxLength: 40,
          description:
            'Optional initial symbol picker category for primary symbols (null = Neighborhood Overview).',
        },
        alternativePickerCategory: {
          type: ['string', 'null'],
          maxLength: 40,
          description:
            'Optional initial symbol picker category for alternative symbols (null = Neighborhood Overview).',
        },
        tags: {
          type: 'array',
          items: {
            type: 'string',
            minLength: 1,
            maxLength: 32,
          },
          default: [],
          description: 'Optional semantic tags for filtering slots in composable views.',
        },
      },
    },
    TemplateViewConfig: {
      type: 'object',
      additionalProperties: false,
      properties: {
        includedSections: {
          type: 'array',
          items: { $ref: '#/definitions/SlotSection' },
          default: ['chronology', 'plan_info'],
        },
        includedSlotIds: {
          type: 'array',
          items: { type: 'string' },
          default: [],
        },
        focusSlotId: {
          type: ['string', 'null'],
          default: null,
        },
        showNowIndicator: {
          type: 'boolean',
          default: true,
        },
        showCardLabels: {
          type: 'boolean',
          default: true,
          description:
            'When false, hides text labels on symbol and person cards on read-only displays so images and portraits fill the cards.',
        },
        colorMode: {
          type: 'string',
          enum: ['weekday', 'client', 'none'],
          default: 'weekday',
        },
        chronologyWindowMode: {
          $ref: '#/definitions/ChronologyWindowMode',
          default: 'full',
        },
        layoutMode: {
          $ref: '#/definitions/ViewLayoutMode',
          default: 'standard',
        },
        composition: {
          $ref: '#/definitions/ComposableViewSpec',
        },
      },
    },
    PortableTemplateView: {
      type: 'object',
      required: ['id', 'name', 'viewType', 'config'],
      additionalProperties: false,
      properties: {
        id: {
          type: 'string',
          minLength: 1,
          maxLength: 80,
        },
        name: {
          type: 'string',
          minLength: 1,
          maxLength: 80,
        },
        viewType: {
          $ref: '#/definitions/ViewType',
        },
        isDefault: {
          type: 'boolean',
        },
        config: {
          $ref: '#/definitions/TemplateViewConfig',
        },
      },
    },
  },
} as const;
