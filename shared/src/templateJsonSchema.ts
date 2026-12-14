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
          description: 'Symbol ID or canonical conceptKey for the duty.',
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
          description: 'Fixed symbol ID or canonical conceptKey.',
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
