import {
  BUILT_IN_VIEW_PRESETS,
  PortableTemplateFileSchema,
  resolveEffectiveViewComposition,
  selectBlockContent,
  type BootstrapPayload,
  type ComposableViewSpec,
  type Display,
  type DisplayRenderPayload,
  type PortableTemplateFile,
  type SavedViewPreset,
  type Template,
  type TemplateView,
  type WsDisplayMessage,
} from '@plan-e/shared';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import {
  DEFAULT_CLIENT_DISPLAY_ID,
  DEFAULT_DISPLAY_ID,
  DEFAULT_TEMPLATE_ID,
  WEEKEND_TEMPLATE_ID,
} from './db/bootstrap.js';
import { seedTestSymbolLibrary } from './testHelpers.js';

function makeCustomComposition(
  overrides?: Partial<ComposableViewSpec>
): ComposableViewSpec {
  return {
    presetId: null,
    canvasLayout: 'single_column',
    blocks: [
      {
        id: 'blk-main',
        zone: 'main',
        kind: 'schedule_window',
        title: 'Tagesprogramm',
        flexWeight: 1,
        filter: {
          sections: ['chronology', 'plan_info'],
          slotTypes: [],
          slotIds: [],
          slotTitles: [],
          entryKinds: ['meals', 'activities', 'duties', 'infos', 'appointments'],
          timeWindow: 'all_today',
          pinnedSlotId: null,
          pinnedSlotTitle: null,
          clientScope: 'all_clients',
          staffScope: 'show',
          maxItems: null,

          tags: [],
          timeRangeStart: null,
          timeRangeEnd: null,
          rollingMinutesAhead: 120,
        },
        presentation: {
          showTitle: true,
          emptyStateMessage: null,
          noteText: null,

          symbolId: null,
          imageUrl: null,
          titleTranslations: {},
          noteTranslations: {},
          tone: 'amber',
          staticItems: [],
          showCountdown: true,
          showDate: true,
          showWeekday: true,
        },
      },
    ],
    presentation: {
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
    },
    ...overrides,
  };
}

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
    errors.push(
      `Expected enum ${JSON.stringify(schemaNode.enum)} at ${at}, got ${String(value)}`
    );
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
    if (
      typeof schemaNode.minLength === 'number' &&
      value.length < schemaNode.minLength
    ) {
      errors.push(`minLength at ${at}`);
    }
    if (
      typeof schemaNode.maxLength === 'number' &&
      value.length > schemaNode.maxLength
    ) {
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
    if (
      typeof schemaNode.minItems === 'number' &&
      value.length < schemaNode.minItems
    ) {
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

describe('Acceptance: Composable Views & Tagesablauf Management', () => {
  const cleanupFns: Array<() => Promise<void> | void> = [];

  afterEach(async () => {
    while (cleanupFns.length > 0) {
      const fn = cleanupFns.pop();
      if (fn) await fn();
    }
  });

  async function createIsolatedApp() {
    const rootTmp = fs.mkdtempSync(
      path.join(os.tmpdir(), 'plan-e-acceptance-cv-')
    );
    const uploadsDir = path.join(rootTmp, 'uploads');
    const templatesDir = path.join(rootTmp, 'templates');
    fs.mkdirSync(uploadsDir, { recursive: true });
    fs.mkdirSync(templatesDir, { recursive: true });

    const ctx = await buildApp({
      dbPath: ':memory:',
      uploadsDir,
      templatesDir,
      watchTemplates: false,
      logger: false,
    });
    seedTestSymbolLibrary(ctx.dbCtx.db);

    cleanupFns.push(async () => {
      await ctx.app.close();
      if (fs.existsSync(rootTmp)) {
        fs.rmSync(rootTmp, { recursive: true, force: true });
      }
    });

    return { ...ctx, templatesDir, uploadsDir };
  }

  it('R3: editable starting presets for Tagesabläufe and all 6 built-in view presets stay isolated from edits', async () => {
    const { app } = await createIsolatedApp();

    // Capture original starter templates & built-in presets before cloning/editing
    const initialTemplates = (
      await app.inject({ method: 'GET', url: '/api/templates' })
    ).json() as Template[];
    const origBasis = initialTemplates.find((t) => t.id === DEFAULT_TEMPLATE_ID)!;
    const origWeekend = initialTemplates.find((t) => t.id === WEEKEND_TEMPLATE_ID)!;
    expect(origBasis).toBeDefined();
    expect(origWeekend).toBeDefined();

    const initialPresetsBody = (
      await app.inject({ method: 'GET', url: '/api/views/presets' })
    ).json() as { builtin: SavedViewPreset[]; saved: SavedViewPreset[] };
    expect(initialPresetsBody.builtin.map((p) => p.id)).toEqual([
      'group_overview',
      'single_client',
      'current_item_focus',
      'custom_sections',
      'kitchen_board',
      'hallway_anonymous',
    ]);

    // 1a. Clone basis-tagesplan via duplicate and mutate the clone
    const dupRes = await app.inject({
      method: 'POST',
      url: `/api/templates/${DEFAULT_TEMPLATE_ID}/duplicate`,
      payload: { name: 'Ferien-Basisplan' },
    });
    expect(dupRes.statusCode).toBe(201);
    const dupBody = dupRes.json() as { template: Template; views: TemplateView[] };
    expect(dupBody.template.id).not.toBe(DEFAULT_TEMPLATE_ID);
    expect(dupBody.template.slots.length).toBe(origBasis.slots.length);

    const editedSlots = dupBody.template.slots.slice(0, -1).map((slot, idx) => ({
      ...slot,
      title: idx === 0 ? 'Spätes Frühstück' : slot.title,
    }));
    const updateDupRes = await app.inject({
      method: 'PUT',
      url: `/api/templates/${dupBody.template.id}`,
      payload: {
        name: 'Ferien-Basisplan (Angepasst)',
        description: 'Unabhängige Kopie',
        enableSpecialAppointments: false,
        slots: editedSlots,
      },
    });
    expect(updateDupRes.statusCode).toBe(200);

    // 1b. Clone wochenende via POST /api/templates using tmp-* IDs for slots & views
    const tmpSlots = origWeekend.slots.map((slot, i) => ({
      id: `tmp-wk-${i}`,
      section: slot.section,
      sortOrder: slot.sortOrder,
      startTime: slot.startTime,
      endTime: slot.endTime,
      title: slot.title,
      slotType: slot.slotType,
      fillMode: slot.fillMode,
      allowAlternative: slot.allowAlternative,
      fixedSymbolId: slot.fixedSymbolId,
      dutyId: slot.dutyId,
    }));
    const customFromWeekendRes = await app.inject({
      method: 'POST',
      url: '/api/templates',
      payload: {
        name: 'Feiertags-Ablauf',
        description: 'Gestartet von Wochenende',
        enableSpecialAppointments: true,
        slots: tmpSlots,
        views: [
          {
            id: 'tmp-view-1',
            name: 'Fokus Ausflug',
            viewType: 'custom_sections',
            isDefault: true,
            config: {
              includedSections: ['chronology'],
              includedSlotIds: ['tmp-wk-1'],
              focusSlotId: 'tmp-wk-1',
              composition: makeCustomComposition({
                blocks: [
                  {
                    ...makeCustomComposition().blocks[0],
                    filter: {
                      ...makeCustomComposition().blocks[0].filter,
                      slotIds: ['tmp-wk-1'],
                      timeWindow: 'pinned_slot',
                      pinnedSlotId: 'tmp-wk-1',
                      tags: [],
                      timeRangeStart: null,
                      timeRangeEnd: null,
                      rollingMinutesAhead: 120,
                    },
                  },
                ],
              }),
            },
          },
        ],
      },
    });
    expect(customFromWeekendRes.statusCode).toBe(201);
    const customFromWeekend = customFromWeekendRes.json() as {
      template: Template;
      views: TemplateView[];
    };
    const remappedSlot1Id = customFromWeekend.template.slots[1].id;
    expect(remappedSlot1Id).not.toMatch(/^tmp-/);
    expect(customFromWeekend.views[0].id).not.toMatch(/^tmp-/);
    expect(customFromWeekend.views[0].config.includedSlotIds).toEqual([remappedSlot1Id]);
    expect(
      customFromWeekend.views[0].config.composition?.blocks[0].filter.slotIds
    ).toEqual([remappedSlot1Id]);
    expect(
      customFromWeekend.views[0].config.composition?.blocks[0].filter.pinnedSlotId
    ).toBe(remappedSlot1Id);

    // Original starter templates remain untouched
    const templatesAfter = (
      await app.inject({ method: 'GET', url: '/api/templates' })
    ).json() as Template[];
    expect(templatesAfter.find((t) => t.id === DEFAULT_TEMPLATE_ID)).toEqual(origBasis);
    expect(templatesAfter.find((t) => t.id === WEEKEND_TEMPLATE_ID)).toEqual(origWeekend);

    // 2. Assign each of the 6 BUILT_IN_VIEW_PRESETS to displays, customize one, verify zero mutation to presets or siblings
    const createdDisplays: Display[] = [];
    for (const preset of BUILT_IN_VIEW_PRESETS) {
      const dispRes = await app.inject({
        method: 'POST',
        url: '/api/displays',
        payload: {
          name: `Display-${preset.id}`,
          language: 'de',
          viewType: preset.viewType,
          viewConfig: preset.config,
        },
      });
      expect(dispRes.statusCode).toBe(201);
      createdDisplays.push(dispRes.json() as Display);
    }

    const customizedTarget = createdDisplays.find(
      (d) => d.name === 'Display-kitchen_board'
    )!;
    const siblingTarget = createdDisplays.find(
      (d) => d.name === 'Display-hallway_anonymous'
    )!;

    const customizedSpec = makeCustomComposition({
      presetId: 'kitchen_board',
      canvasLayout: 'grid',
      blocks: [
        {
          id: 'blk-custom-grid',
          zone: 'main',
          kind: 'slot_cards',
          title: 'Geänderte Küchen-Tafel',
          flexWeight: 2,
          filter: {
            sections: ['chronology'],
            slotTypes: ['meal'],
            slotIds: [],
            slotTitles: ['Mittagessen'],
            entryKinds: ['meals'],
            timeWindow: 'current',
            pinnedSlotId: null,
            pinnedSlotTitle: null,
            clientScope: 'hide_clients',
            staffScope: 'hide',
            maxItems: 2,

            tags: [],
            timeRangeStart: null,
            timeRangeEnd: null,
            rollingMinutesAhead: 120,
          },
          presentation: {
            showTitle: true,
            emptyStateMessage: 'Pause',
            noteText: null,

            symbolId: null,
            imageUrl: null,
            titleTranslations: {},
            noteTranslations: {},
            tone: 'amber',
            staticItems: [],
            showCountdown: true,
            showDate: true,
            showWeekday: true,
          },
        },
      ],
      presentation: {
        ...makeCustomComposition().presentation,
        showCardLabels: false,
        gridColumns: 3,
      },
    });

    const customizeRes = await app.inject({
      method: 'PUT',
      url: `/api/displays/${customizedTarget.id}`,
      payload: {
        viewType: 'custom_sections',
        viewConfig: { composition: customizedSpec },
      },
    });
    expect(customizeRes.statusCode).toBe(200);
    const updatedDisp = customizeRes.json() as Display;
    expect(updatedDisp.viewConfig.composition?.canvasLayout).toBe('grid');
    expect(updatedDisp.viewConfig.showCardLabels).toBe(false);

    // Built-in presets and sibling displays are completely unmutated
    const presetsAfter = (
      await app.inject({ method: 'GET', url: '/api/views/presets' })
    ).json() as { builtin: SavedViewPreset[]; saved: SavedViewPreset[] };
    expect(presetsAfter.builtin).toEqual(initialPresetsBody.builtin);

    const allDisplaysAfter = (
      await app.inject({ method: 'GET', url: '/api/displays' })
    ).json() as Display[];
    const siblingAfter = allDisplaysAfter.find((d) => d.id === siblingTarget.id)!;
    expect(siblingAfter.viewConfig.composition?.presetId).toBe('hallway_anonymous');
    expect(siblingAfter.viewConfig.composition?.canvasLayout).toBe('sidebar_main');
    expect(siblingAfter.viewConfig.showCardLabels).toBe(true);
  });

  it('R2: cross-template composable preset via slotTitles + full rules works across basis-tagesplan and wochenende, strips targetClientId, and guards preset deletion', async () => {
    const { app } = await createIsolatedApp();

    const staff = (
      await app.inject({
        method: 'POST',
        url: '/api/people',
        payload: { name: 'Sabine', role: 'staff' },
      })
    ).json();
    const anna = (
      await app.inject({
        method: 'POST',
        url: '/api/people',
        payload: { name: 'Anna', role: 'client' },
      })
    ).json();

    const crossTemplateComp = makeCustomComposition({
      canvasLayout: 'split_horizontal',
      blocks: [
        {
          id: 'blk-cross-slots',
          zone: 'main',
          kind: 'slot_cards',
          title: 'Essen & Dienst',
          flexWeight: 1,
          filter: {
            sections: ['chronology', 'plan_info'],
            slotTypes: [],
            slotIds: [],
            slotTitles: ['Mittagessen', 'Küchendienst'],
            entryKinds: ['meals', 'duties'],
            timeWindow: 'all_today',
            pinnedSlotId: null,
            pinnedSlotTitle: null,
            clientScope: 'all_clients',
            staffScope: 'hide',
            maxItems: null,

            tags: [],
            timeRangeStart: null,
            timeRangeEnd: null,
            rollingMinutesAhead: 120,
          },
          presentation: {
            showTitle: true,
            completedItems: 'hide',
            emptyStateMode: 'free_time',
            emptyStateMessage: null,
            noteText: null,

            symbolId: null,
            imageUrl: null,
            titleTranslations: {},
            noteTranslations: {},
            tone: 'amber',
            staticItems: [],
            showCountdown: true,
            showDate: true,
            showWeekday: true,
          },
        },
        {
          id: 'blk-note',
          zone: 'secondary',
          kind: 'text_note_banner',
          title: 'Hinweis',
          flexWeight: 1,
          filter: {
            sections: ['chronology'],
            slotTypes: [],
            slotIds: [],
            slotTitles: [],
            entryKinds: ['meals'],
            timeWindow: 'all_today',
            pinnedSlotId: null,
            pinnedSlotTitle: null,
            clientScope: 'all_clients',
            staffScope: 'hide',
            maxItems: null,

            tags: [],
            timeRangeStart: null,
            timeRangeEnd: null,
            rollingMinutesAhead: 120,
          },
          presentation: {
            showTitle: true,
            emptyStateMessage: null,
            noteText: 'Guten Appetit!',

            symbolId: null,
            imageUrl: null,
            titleTranslations: {},
            noteTranslations: {},
            tone: 'amber',
            staticItems: [],
            showCountdown: true,
            showDate: true,
            showWeekday: true,
          },
        },
      ],
      presentation: {
        ...makeCustomComposition().presentation,
        completedItems: 'hide',
        emptyStateMode: 'free_time',
        orientationHint: 'landscape',
      },
    });

    // Save reusable preset with accidental targetClientId fields -> must be stripped
    const createPresetRes = await app.inject({
      method: 'POST',
      url: '/api/views/presets',
      payload: {
        name: 'Mittag & Küche (Cross-Template)',
        description: 'Gilt für Alltag und Wochenende',
        viewType: 'custom_sections',
        targetClientId: anna.id,
        config: {
          targetClientId: anna.id,
          composition: {
            ...crossTemplateComp,
            targetClientId: anna.id,
          },
        },
      },
    });
    expect(createPresetRes.statusCode).toBe(201);
    const savedPreset = createPresetRes.json() as SavedViewPreset;
    expect(JSON.stringify(savedPreset)).not.toContain('targetClientId');
    expect(JSON.stringify(savedPreset)).not.toContain(anna.id);

    // Assign saved preset to a new display
    const dispRes = await app.inject({
      method: 'POST',
      url: '/api/displays',
      payload: {
        name: 'Küchen-Monitor',
        language: 'de',
        viewType: savedPreset.viewType,
        viewConfig: savedPreset.config,
      },
    });
    expect(dispRes.statusCode).toBe(201);
    const kitchenDisplay = dispRes.json() as Display;

    // Day 1: basis-tagesplan (slot-lunch + slot-duty-kitchen)
    const dayBasic = '2026-12-15';
    await app.inject({
      method: 'PUT',
      url: `/api/plans/${dayBasic}`,
      payload: {
        templateId: DEFAULT_TEMPLATE_ID,
        presentClientIds: [anna.id],
        presentStaffIds: [staff.id],
        slotEntries: {
          'slot-forenoon': [
            {
              id: 'c-basic-fore',
              symbols: [{ symbolId: 'sym-walk', role: 'primary' }],
              staffIds: [staff.id],
              clientIds: [anna.id],
            },
          ],
          'slot-lunch': [
            {
              id: 'c-basic-lunch',
              symbols: [
                { symbolId: 'sym-lunch', role: 'primary' },
                { symbolId: 'sym-food-pasta', role: 'food' },
              ],
              staffIds: [],
              clientIds: [],
            },
          ],
          'slot-duty-kitchen': [
            {
              id: 'c-basic-duty',
              symbols: [{ symbolId: 'sym-kitchen-duty', role: 'primary' }],
              staffIds: [],
              clientIds: [anna.id],
            },
          ],
        },
      },
    });

    const renderBasic = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${kitchenDisplay.id}/render?date=${dayBasic}`,
      })
    ).json() as Extract<DisplayRenderPayload, { mode: 'structured' }>;
    expect(renderBasic.mode).toBe('structured');
    expect(renderBasic.slots.map((s) => s.slot.id)).toEqual([
      'slot-lunch',
      'slot-duty-kitchen',
    ]);
    expect(renderBasic.slots[0].cards[0].symbols.map((s) => s.symbol?.id)).toEqual([
      'sym-lunch',
      'sym-food-pasta',
    ]);
    expect(renderBasic.slots[1].cards[0].clients.map((c) => c.person.id)).toEqual([
      anna.id,
    ]);

    // Verify selectBlockContent honors completedItems: 'hide' after 13:30 and emptyStateMode: 'free_time'
    const effComp = resolveEffectiveViewComposition(
      renderBasic.view.viewType,
      renderBasic.view.config
    );
    const block0 = effComp.blocks[0];
    const morningSelection = selectBlockContent(block0, renderBasic, 11 * 60);
    expect(morningSelection.slots.map((s) => s.slot.id)).toEqual([
      'slot-lunch',
      'slot-duty-kitchen',
    ]);
    const afternoonSelection = selectBlockContent(block0, renderBasic, 14 * 60);
    // Past timed slot-lunch (12:30-13:30) is hidden while untimed plan_info slot-duty-kitchen stays visible
    expect(afternoonSelection.slots.map((s) => s.slot.id)).toEqual([
      'slot-duty-kitchen',
    ]);
    const emptySelection = selectBlockContent(
      {
        ...block0,
        filter: { ...block0.filter, slotTitles: ['Nicht Vorhanden'] },
      },
      renderBasic,
      14 * 60
    );
    expect(emptySelection.isEmpty).toBe(true);
    expect(block0.presentation.emptyStateMode).toBe('free_time');

    // Day 2: switch plan to wochenende (slot-wk-lunch + slot-wk-duty -> different slot IDs, matching titles!)
    const dayWeekend = '2026-12-16';
    await app.inject({
      method: 'PUT',
      url: `/api/plans/${dayWeekend}`,
      payload: {
        templateId: WEEKEND_TEMPLATE_ID,
        presentClientIds: [anna.id],
        presentStaffIds: [staff.id],
        slotEntries: {
          'slot-wk-forenoon': [
            {
              id: 'c-wk-fore',
              symbols: [{ symbolId: 'sym-games', role: 'primary' }],
              staffIds: [staff.id],
              clientIds: [anna.id],
            },
          ],
          'slot-wk-lunch': [
            {
              id: 'c-wk-lunch',
              symbols: [
                { symbolId: 'sym-lunch', role: 'primary' },
                { symbolId: 'sym-food-pizza', role: 'food' },
              ],
              staffIds: [],
              clientIds: [],
            },
          ],
          'slot-wk-duty': [
            {
              id: 'c-wk-duty',
              symbols: [{ symbolId: 'sym-kitchen-duty', role: 'primary' }],
              staffIds: [],
              clientIds: [anna.id],
            },
          ],
        },
      },
    });

    const renderWeekend = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${kitchenDisplay.id}/render?date=${dayWeekend}`,
      })
    ).json() as Extract<DisplayRenderPayload, { mode: 'structured' }>;
    expect(renderWeekend.mode).toBe('structured');
    expect(renderWeekend.slots.map((s) => s.slot.id)).toEqual([
      'slot-wk-lunch',
      'slot-wk-duty',
    ]);
    expect(renderWeekend.slots[0].cards[0].symbols.map((s) => s.symbol?.id)).toEqual([
      'sym-lunch',
      'sym-food-pizza',
    ]);

    // Preset deletion rules: built-in presets return 400, custom preset returns 204 and disappears
    for (const builtin of BUILT_IN_VIEW_PRESETS) {
      const delBuiltin = await app.inject({
        method: 'DELETE',
        url: `/api/views/presets/${builtin.id}`,
      });
      expect(delBuiltin.statusCode).toBe(400);
    }

    const delCustom = await app.inject({
      method: 'DELETE',
      url: `/api/views/presets/${savedPreset.id}`,
    });
    expect(delCustom.statusCode).toBe(204);

    const presetsFinal = (
      await app.inject({ method: 'GET', url: '/api/views/presets' })
    ).json() as { builtin: SavedViewPreset[]; saved: SavedViewPreset[] };
    expect(presetsFinal.saved).toEqual([]);

    const bootFinal = (
      await app.inject({ method: 'GET', url: '/api/bootstrap' })
    ).json() as BootstrapPayload;
    expect(bootFinal.savedViews).toEqual([]);
  });

  it('R2 & R1: live WebSocket broadcast on display customization, isolated /preview, and manifest orientation updates', async () => {
    const { app } = await createIsolatedApp();

    const staff = (
      await app.inject({
        method: 'POST',
        url: '/api/people',
        payload: { name: 'Tom', role: 'staff' },
      })
    ).json();
    const client = (
      await app.inject({
        method: 'POST',
        url: '/api/people',
        payload: { name: 'Mia', role: 'client' },
      })
    ).json();

    const boot = (
      await app.inject({ method: 'GET', url: '/api/bootstrap' })
    ).json() as BootstrapPayload;
    const planDate = boot.todayDate;
    await app.inject({
      method: 'PUT',
      url: `/api/plans/${planDate}`,
      payload: {
        templateId: DEFAULT_TEMPLATE_ID,
        presentClientIds: [client.id],
        presentStaffIds: [staff.id],
        slotEntries: {
          'slot-forenoon': [
            {
              id: 'c-fore',
              symbols: [{ symbolId: 'sym-walk', role: 'primary' }],
              staffIds: [staff.id],
              clientIds: [client.id],
            },
          ],
          'slot-lunch': [
            {
              id: 'c-lunch',
              symbols: [{ symbolId: 'sym-lunch', role: 'primary' }],
              staffIds: [],
              clientIds: [],
            },
          ],
        },
      },
    });

    const address = await app.listen({ port: 0, host: '127.0.0.1' });
    const wsUrl =
      address.replace('http://', 'ws://') +
      `/ws/displays?displayId=${DEFAULT_DISPLAY_ID}&date=${planDate}`;

    const messages: WsDisplayMessage[] = [];
    const ws = new WebSocket(wsUrl);
    cleanupFns.push(
      () =>
        new Promise<void>((resolve) => {
          if (ws.readyState === WebSocket.CLOSED) return resolve();
          ws.addEventListener('close', () => resolve(), { once: true });
          ws.close();
        })
    );

    const waitForMessageCount = (targetCount: number) =>
      new Promise<WsDisplayMessage>((resolve, reject) => {
        if (messages.length >= targetCount) {
          resolve(messages[targetCount - 1]);
          return;
        }
        const timer = setTimeout(
          () => reject(new Error(`Timed out waiting for WS message #${targetCount}`)),
          3000
        );
        const onMsg = () => {
          if (messages.length >= targetCount) {
            clearTimeout(timer);
            ws.removeEventListener('message', onMsg);
            resolve(messages[targetCount - 1]);
          }
        };
        ws.addEventListener('message', onMsg);
      });

    ws.addEventListener('message', (ev) => {
      messages.push(JSON.parse(String(ev.data)) as WsDisplayMessage);
    });

    // Initial snapshot upon WebSocket connect
    const initialSnap = await waitForMessageCount(1);
    expect(initialSnap.type).toBe('display_snapshot');
    if (initialSnap.type !== 'display_snapshot') throw new Error('Unexpected WS msg');
    expect(initialSnap.payload.mode).toBe('structured');
    if (initialSnap.payload.mode !== 'structured') throw new Error('Expected structured');
    expect(initialSnap.payload.view.config.composition).toBeUndefined();

    // POST /api/displays/:id/preview does NOT mutate stored display and does NOT broadcast on WebSocket
    const previewOnlySpec = makeCustomComposition({
      canvasLayout: 'grid',
      blocks: [
        {
          ...makeCustomComposition().blocks[0],
          filter: {
            ...makeCustomComposition().blocks[0].filter,
            slotTypes: ['meal'],
            entryKinds: ['meals'],

            tags: [],
            timeRangeStart: null,
            timeRangeEnd: null,
            rollingMinutesAhead: 120,
          },
        },
      ],
      presentation: {
        ...makeCustomComposition().presentation,
        orientationHint: 'portrait',
        showCardLabels: false,
      },
    });

    const previewRes = await app.inject({
      method: 'POST',
      url: `/api/displays/${DEFAULT_DISPLAY_ID}/preview`,
      payload: {
        date: planDate,
        viewType: 'custom_sections',
        language: 'en',
        viewConfig: { composition: previewOnlySpec },
        plan: {
          templateId: DEFAULT_TEMPLATE_ID,
          presentClientIds: [client.id],
          presentStaffIds: [staff.id],
          slotEntries: {
            'slot-lunch': [
              {
                id: 'c-preview-lunch',
                symbols: [{ symbolId: 'sym-lunch', role: 'primary' }],
                staffIds: [],
                clientIds: [],
              },
            ],
          },
        },
      },
    });
    expect(previewRes.statusCode).toBe(200);
    const previewPayload = previewRes.json() as Extract<
      DisplayRenderPayload,
      { mode: 'structured' }
    >;
    expect(previewPayload.display.language).toBe('en');
    expect(previewPayload.view.config.composition?.canvasLayout).toBe('grid');
    expect(previewPayload.slots.every((s) => s.slot.slotType === 'meal')).toBe(true);

    // Give event loop a beat to ensure preview did NOT trigger any WS message
    await new Promise((r) => setTimeout(r, 50));
    expect(messages).toHaveLength(1);

    // Stored display remains unchanged
    const storedBeforePut = (
      await app.inject({ method: 'GET', url: '/api/displays' })
    )
      .json()
      .find((d: Display) => d.id === DEFAULT_DISPLAY_ID) as Display;
    expect(storedBeforePut.language).toBe('de');
    expect(storedBeforePut.viewConfig.composition).toBeUndefined();

    // Customize display via PUT /api/displays/:id -> triggers live WS broadcast + updates manifest
    const liveCustomSpec = makeCustomComposition({
      canvasLayout: 'sidebar_main',
      blocks: [
        {
          id: 'blk-live-meals',
          zone: 'main',
          kind: 'slot_cards',
          title: 'Live Mahlzeiten',
          flexWeight: 1,
          filter: {
            sections: ['chronology'],
            slotTypes: ['meal'],
            slotIds: [],
            slotTitles: [],
            entryKinds: ['meals'],
            timeWindow: 'all_today',
            pinnedSlotId: null,
            pinnedSlotTitle: null,
            clientScope: 'hide_clients',
            staffScope: 'hide',
            maxItems: null,

            tags: [],
            timeRangeStart: null,
            timeRangeEnd: null,
            rollingMinutesAhead: 120,
          },
          presentation: {
            showTitle: true,
            emptyStateMessage: null,
            noteText: null,

            symbolId: null,
            imageUrl: null,
            titleTranslations: {},
            noteTranslations: {},
            tone: 'amber',
            staticItems: [],
            showCountdown: true,
            showDate: true,
            showWeekday: true,
          },
        },
      ],
      presentation: {
        ...makeCustomComposition().presentation,
        orientationHint: 'portrait',
      },
    });

    const putPortraitRes = await app.inject({
      method: 'PUT',
      url: `/api/displays/${DEFAULT_DISPLAY_ID}`,
      payload: {
        viewType: 'custom_sections',
        viewConfig: { composition: liveCustomSpec },
      },
    });
    expect(putPortraitRes.statusCode).toBe(200);

    const liveBroadcast = await waitForMessageCount(2);
    expect(liveBroadcast.type).toBe('display_snapshot');
    if (liveBroadcast.type !== 'display_snapshot') throw new Error('Unexpected WS msg');
    expect(liveBroadcast.payload.mode).toBe('structured');
    if (liveBroadcast.payload.mode !== 'structured') throw new Error('Expected structured');
    expect(liveBroadcast.payload.view.config.composition?.canvasLayout).toBe(
      'sidebar_main'
    );
    expect(liveBroadcast.payload.slots.every((s) => s.slot.slotType === 'meal')).toBe(
      true
    );

    const manifestPortrait = await app.inject({
      method: 'GET',
      url: `/api/displays/${DEFAULT_DISPLAY_ID}/manifest.webmanifest`,
    });
    expect(manifestPortrait.statusCode).toBe(200);
    expect(JSON.parse(manifestPortrait.body).orientation).toBe('portrait');

    // Switch orientationHint to 'landscape' -> manifest + WS update accordingly
    const putLandscapeRes = await app.inject({
      method: 'PUT',
      url: `/api/displays/${DEFAULT_DISPLAY_ID}`,
      payload: {
        viewType: 'custom_sections',
        viewConfig: {
          composition: {
            ...liveCustomSpec,
            presentation: {
              ...liveCustomSpec.presentation,
              orientationHint: 'landscape',
            },
          },
        },
      },
    });
    expect(putLandscapeRes.statusCode).toBe(200);

    const landscapeBroadcast = await waitForMessageCount(3);
    expect(landscapeBroadcast.type).toBe('display_snapshot');

    const manifestLandscape = await app.inject({
      method: 'GET',
      url: `/api/displays/${DEFAULT_DISPLAY_ID}/manifest.webmanifest`,
    });
    expect(manifestLandscape.statusCode).toBe(200);
    expect(JSON.parse(manifestLandscape.body).orientation).toBe('landscape');
  });

  it('R1/R2/R3: validates plan-e-template-v2.schema.json with composable views and enforces DSGVO client-erasure & export invariants', async () => {
    const { app } = await createIsolatedApp();

    // 1. Validate disk schema data/templates/plan-e-template-v2.schema.json
    const schemaPath = path.resolve(
      process.cwd(),
      'data/templates/plan-e-template-v2.schema.json'
    );
    const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8')) as Record<
      string,
      unknown
    >;
    expect(schema.format ?? (schema.properties as Record<string, unknown>)).toBeDefined();

    const validComposableTemplate: PortableTemplateFile = PortableTemplateFileSchema.parse({
      $schema: './plan-e-template-v2.schema.json',
      format: 'plan-e-template-v2',
      name: 'Akzeptanz-Vorlage',
      description: 'Mit Composable View',
      enableSpecialAppointments: true,
      chronology: [
        {
          id: 'slot-lunch',
          title: 'Mittagessen',
          startTime: '12:00',
          endTime: '13:00',
          type: 'meal',
          fillMode: 'prompt_daily',
          symbol: 'Mittagessen',
        },
      ],
      planInfo: [
        {
          id: 'slot-kitchen',
          title: 'Küchendienst',
          type: 'duty',
          fillMode: 'prompt_daily',
          duty: { name: 'Küchendienst', symbol: 'Küchendienst', assigneeCount: 1 },
        },
      ],
      views: [
        {
          id: 'view-composable',
          name: 'Individuell',
          viewType: 'custom_sections',
          isDefault: true,
          config: {
            includedSections: ['chronology', 'plan_info'],
            includedSlotIds: [],
            focusSlotId: null,
            showNowIndicator: true,
            showCardLabels: true,
            colorMode: 'weekday',
            chronologyWindowMode: 'full',
            layoutMode: 'standard',
            composition: makeCustomComposition(),
          },
        },
      ],
    });
    expect(validateDraft07(validComposableTemplate, schema, schema)).toEqual([]);

    // Reject invalid composition (invalid zone + unknown property)
    const invalidTemplate = {
      ...validComposableTemplate,
      views: [
        {
          ...validComposableTemplate.views[0],
          config: {
            ...validComposableTemplate.views[0].config,
            composition: {
              ...makeCustomComposition(),
              blocks: [
                {
                  ...makeCustomComposition().blocks[0],
                  zone: 'header', // removed invalid zone
                },
              ],
            },
          },
        },
      ],
    };
    expect(validateDraft07(invalidTemplate, schema, schema).length).toBeGreaterThan(0);

    // 2. Create people, bind target client to single_client/display_target display, publish plan
    const staff = (
      await app.inject({
        method: 'POST',
        url: '/api/people',
        payload: { name: 'Elena', role: 'staff' },
      })
    ).json();
    const targetClient = (
      await app.inject({
        method: 'POST',
        url: '/api/people',
        payload: { name: 'Lukas', role: 'client' },
      })
    ).json();
    const otherClient = (
      await app.inject({
        method: 'POST',
        url: '/api/people',
        payload: { name: 'Nina', role: 'client' },
      })
    ).json();

    // Save a reusable preset too
    await app.inject({
      method: 'POST',
      url: '/api/views/presets',
      payload: {
        name: 'Zimmer-Preset',
        viewType: 'single_client',
        config: {
          composition: BUILT_IN_VIEW_PRESETS.find((p) => p.id === 'single_client')!
            .config.composition,
        },
      },
    });

    // DSGVO check on template export & saved view presets: zero person IDs, zero targetClientId
    const exportRes = await app.inject({
      method: 'GET',
      url: `/api/templates/${DEFAULT_TEMPLATE_ID}/export`,
    });
    expect(exportRes.statusCode).toBe(200);
    expect(exportRes.body).not.toContain('targetClientId');
    expect(exportRes.body).not.toContain(targetClient.id);
    expect(exportRes.body).not.toContain(otherClient.id);
    expect(exportRes.body).not.toContain(staff.id);

    const presetsRes = await app.inject({
      method: 'GET',
      url: '/api/views/presets',
    });
    expect(presetsRes.statusCode).toBe(200);
    expect(presetsRes.body).not.toContain('targetClientId');
    expect(presetsRes.body).not.toContain(targetClient.id);
    expect(presetsRes.body).not.toContain(otherClient.id);

    // Configure DEFAULT_CLIENT_DISPLAY_ID with composable display_target view bound to targetClient
    const singleClientComp = BUILT_IN_VIEW_PRESETS.find(
      (p) => p.id === 'single_client'
    )!.config.composition!;
    await app.inject({
      method: 'PUT',
      url: `/api/displays/${DEFAULT_CLIENT_DISPLAY_ID}`,
      payload: {
        viewType: 'single_client',
        targetClientId: targetClient.id,
        viewConfig: { composition: singleClientComp },
      },
    });

    const date = '2026-12-22';
    await app.inject({
      method: 'PUT',
      url: `/api/plans/${date}`,
      payload: {
        templateId: DEFAULT_TEMPLATE_ID,
        presentClientIds: [targetClient.id, otherClient.id],
        presentStaffIds: [staff.id],
        slotEntries: {
          'slot-forenoon': [
            {
              id: 'c-1',
              symbols: [{ symbolId: 'sym-walk', role: 'primary' }],
              staffIds: [staff.id],
              clientIds: [targetClient.id],
            },
            {
              id: 'c-2',
              symbols: [{ symbolId: 'sym-games', role: 'primary' }],
              staffIds: [staff.id],
              clientIds: [otherClient.id],
            },
          ],
        },
        specialAppointments: [
          {
            id: 'appt-other',
            symbols: [{ symbolId: 'sym-doctor', role: 'primary' }],
            staffIds: [],
            clientIds: [otherClient.id],
            startTime: '11:00',
            endTime: '11:30',
            label: 'Privat',
          },
        ],
      },
    });

    // Before delete: targetClient sees their slot cleanly
    const renderBeforeDelete = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${DEFAULT_CLIENT_DISPLAY_ID}/render?date=${date}`,
      })
    ).json() as Extract<DisplayRenderPayload, { mode: 'structured' }>;
    expect(renderBeforeDelete.targetClientMissing).toBe(false);
    expect(renderBeforeDelete.targetClient?.id).toBe(targetClient.id);

    // Delete targetClient -> clears displays.targetClientId & falls back to targetClientMissing: true without crashing or leaking otherClient
    const delClientRes = await app.inject({
      method: 'DELETE',
      url: `/api/people/${targetClient.id}`,
    });
    expect(delClientRes.statusCode).toBe(204);

    const displaysAfterDelete = (
      await app.inject({ method: 'GET', url: '/api/displays' })
    ).json() as Display[];
    const clientDispAfter = displaysAfterDelete.find(
      (d) => d.id === DEFAULT_CLIENT_DISPLAY_ID
    )!;
    expect(clientDispAfter.targetClientId).toBeNull();

    const renderAfterDelete = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${DEFAULT_CLIENT_DISPLAY_ID}/render?date=${date}`,
      })
    ).json() as Extract<DisplayRenderPayload, { mode: 'structured' }>;
    expect(renderAfterDelete.mode).toBe('structured');
    expect(renderAfterDelete.targetClientMissing).toBe(true);
    expect(renderAfterDelete.targetClient).toBeNull();
    expect(renderAfterDelete.presentClients).toEqual([]);
    expect(renderAfterDelete.slots).toEqual([]);
    expect(renderAfterDelete.specialAppointments).toEqual([]);
  });
});
