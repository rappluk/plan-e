import {
  BUILT_IN_VIEW_PRESETS,
  resolveEffectiveViewComposition,
  selectBlockContent,
  type BootstrapPayload,
  type ComposableViewSpec,
  type Display,
  type DisplayRenderPayload,
  type ImportTemplatePreviewResponse,
  type PortableTemplateFile,
  type SavedViewPreset,
  type Template,
  type TemplateView,
} from '@plan-e/shared';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import {
  DEFAULT_CLIENT_DISPLAY_ID,
  DEFAULT_DISPLAY_ID,
  DEFAULT_FOCUS_DISPLAY_ID,
  DEFAULT_TEMPLATE_ID,
  WEEKEND_TEMPLATE_ID,
} from './db/bootstrap.js';
import { seedTestSymbolLibrary } from './testHelpers.js';

describe('M2 Composable Views, Saved Presets, Privacy Projection & Template Integration', () => {
  const appsToClose: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      const fn = appsToClose.pop();
      if (fn) await fn();
    }
  });

  async function createTestApp() {
    const res = await buildApp({
      dbPath: ':memory:',
      uploadsDir: path.join(
        os.tmpdir(),
        `plan-e-cv-${Date.now()}-${Math.random()}`
      ),
      logger: false,
    });
    seedTestSymbolLibrary(res.dbCtx.db);
    appsToClose.push(() => res.app.close());
    return res;
  }

  function makeKitchenComposition(
    overrides?: Partial<ComposableViewSpec>
  ): ComposableViewSpec {
    return {
      presetId: 'kitchen_board',
      canvasLayout: 'split_horizontal',
      blocks: [
        {
          id: 'blk-meals',
          zone: 'main',
          kind: 'slot_cards',
          title: 'Mahlzeiten',
          flexWeight: 1,
          filter: {
            sections: ['chronology', 'plan_info'],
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
        {
          id: 'blk-duties',
          zone: 'secondary',
          kind: 'slot_cards',
          title: 'Dienste',
          flexWeight: 1,
          filter: {
            sections: ['plan_info', 'chronology'],
            slotTypes: ['duty'],
            slotIds: [],
            slotTitles: [],
            entryKinds: ['duties'],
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
        orientationHint: 'landscape',
        emptyStateMode: 'calm_message',
        emptyStateMessage: null,
        sidebarWidthPercent: 22,
        gridColumns: 2,
      },
      ...overrides,
    };
  }

  it('supports /api/views/presets CRUD, builtin guards, DSGVO stripping, and /api/bootstrap savedViews', async () => {
    const { app } = await createTestApp();

    // GET /api/views/presets returns all built-in presets and empty saved list initially
    const listInit = await app.inject({ method: 'GET', url: '/api/views/presets' });
    expect(listInit.statusCode).toBe(200);
    const initBody = listInit.json() as {
      builtin: SavedViewPreset[];
      saved: SavedViewPreset[];
    };
    expect(initBody.builtin.map((p) => p.id)).toEqual(
      BUILT_IN_VIEW_PRESETS.map((p) => p.id)
    );
    expect(initBody.builtin.every((p) => p.isBuiltin)).toBe(true);
    expect(initBody.saved).toEqual([]);

    // Guardrail: cannot PUT or DELETE built-in presets
    const putBuiltin = await app.inject({
      method: 'PUT',
      url: '/api/views/presets/group_overview',
      payload: { name: 'Hacked' },
    });
    expect(putBuiltin.statusCode).toBe(400);

    const delBuiltin = await app.inject({
      method: 'DELETE',
      url: '/api/views/presets/hallway_anonymous',
    });
    expect(delBuiltin.statusCode).toBe(400);

    // POST /api/views/presets creates saved preset and strips any stray targetClientId (DSGVO)
    const composition = makeKitchenComposition();
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/views/presets',
      payload: {
        name: 'Küchen-Spezial',
        description: 'Mahlzeiten & Dienste',
        viewType: 'custom_sections',
        targetClientId: 'client-secret-id',
        config: {
          includedSections: ['chronology'],
          includedSlotIds: [],
          focusSlotId: null,
          showNowIndicator: true,
          showCardLabels: true,
          colorMode: 'weekday',
          chronologyWindowMode: 'full',
          layoutMode: 'standard',
          targetClientId: 'client-secret-id',
          composition: {
            ...composition,
            targetClientId: 'client-secret-id',
          },
        },
      },
    });
    expect(createRes.statusCode).toBe(201);
    const created = createRes.json() as SavedViewPreset;
    expect(created.name).toBe('Küchen-Spezial');
    expect(created.isBuiltin).toBe(false);
    expect(created.config.composition?.canvasLayout).toBe('split_horizontal');
    expect(JSON.stringify(created)).not.toContain('client-secret-id');

    // /api/bootstrap includes savedViews
    const boot = (
      await app.inject({ method: 'GET', url: '/api/bootstrap' })
    ).json() as BootstrapPayload;
    expect(boot.savedViews).toHaveLength(1);
    expect(boot.savedViews[0].id).toBe(created.id);

    // PUT /api/views/presets/:id updates preset, 404 on unknown
    const missingPut = await app.inject({
      method: 'PUT',
      url: '/api/views/presets/sv-does-not-exist',
      payload: { name: 'Nope' },
    });
    expect(missingPut.statusCode).toBe(404);

    const updateRes = await app.inject({
      method: 'PUT',
      url: `/api/views/presets/${created.id}`,
      payload: {
        name: 'Küchen-Board V2',
        description: 'Aktualisiert',
      },
    });
    expect(updateRes.statusCode).toBe(200);
    const updated = updateRes.json() as SavedViewPreset;
    expect(updated.name).toBe('Küchen-Board V2');
    expect(updated.description).toBe('Aktualisiert');
    expect(updated.config.composition?.blocks).toHaveLength(2);

    // DELETE /api/views/presets/:id deletes preset, 404 afterwards
    const delRes = await app.inject({
      method: 'DELETE',
      url: `/api/views/presets/${created.id}`,
    });
    expect(delRes.statusCode).toBe(204);

    const missingDel = await app.inject({
      method: 'DELETE',
      url: `/api/views/presets/${created.id}`,
    });
    expect(missingDel.statusCode).toBe(404);

    const bootAfter = (
      await app.inject({ method: 'GET', url: '/api/bootstrap' })
    ).json() as BootstrapPayload;
    expect(bootAfter.savedViews).toEqual([]);
  });

  it('supports stateless POST /api/views/preview even with 0 registered displays in DB', async () => {
    const { app } = await createTestApp();

    // Delete all seeded displays
    await app.inject({ method: 'DELETE', url: `/api/displays/${DEFAULT_DISPLAY_ID}` });
    await app.inject({
      method: 'DELETE',
      url: `/api/displays/${DEFAULT_CLIENT_DISPLAY_ID}`,
    });
    await app.inject({
      method: 'DELETE',
      url: `/api/displays/${DEFAULT_FOCUS_DISPLAY_ID}`,
    });
    const displaysAfter = (
      await app.inject({ method: 'GET', url: '/api/displays' })
    ).json() as Display[];
    expect(displaysAfter).toHaveLength(0);

    const staff = (
      await app.inject({
        method: 'POST',
        url: '/api/people',
        payload: { name: 'Lisa', role: 'staff' },
      })
    ).json();

    const previewRes = await app.inject({
      method: 'POST',
      url: '/api/views/preview',
      payload: {
        date: '2026-12-10',
        viewType: 'custom_sections',
        language: 'en',
        viewConfig: {
          composition: makeKitchenComposition({
            blocks: [
              {
                id: 'blk-meals-only',
                zone: 'main',
                kind: 'slot_cards',
                title: 'Meals',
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
          }),
        },
        plan: {
          templateId: DEFAULT_TEMPLATE_ID,
          presentClientIds: [],
          presentStaffIds: [staff.id],
          slotEntries: {
            'slot-lunch': [
              {
                id: 'c-lunch',
                symbols: [
                  { symbolId: 'sym-lunch', role: 'primary' },
                  { symbolId: 'sym-food-pasta', role: 'food' },
                ],
                staffIds: [],
                clientIds: [],
              },
            ],
          },
        },
      },
    });
    expect(previewRes.statusCode).toBe(200);
    const payload = previewRes.json() as Extract<
      DisplayRenderPayload,
      { mode: 'structured' }
    >;
    expect(payload.mode).toBe('structured');
    expect(payload.slots.every((s) => s.slot.slotType === 'meal')).toBe(true);
    expect(payload.slots.find((s) => s.slot.id === 'slot-lunch')?.slot.title).toBe(
      'Lunch'
    );
    expect(payload.presentStaff).toEqual([]);
  });

  it('reconciles PUT /api/displays/:id legacy patches vs composition, honors /preview overrides, and derives manifest orientation', async () => {
    const { app } = await createTestApp();

    const anna = (
      await app.inject({
        method: 'POST',
        url: '/api/people',
        payload: { name: 'Anna', role: 'client' },
      })
    ).json();
    const staff = (
      await app.inject({
        method: 'POST',
        url: '/api/people',
        payload: { name: 'Tom', role: 'staff' },
      })
    ).json();

    // 1. Save display with composition -> syncLegacyConfigFromComposition populates legacy summary fields
    const composition = makeKitchenComposition();
    const putCompRes = await app.inject({
      method: 'PUT',
      url: `/api/displays/${DEFAULT_DISPLAY_ID}`,
      payload: {
        viewType: 'custom_sections',
        viewConfig: { composition },
      },
    });
    expect(putCompRes.statusCode).toBe(200);
    const withComp = putCompRes.json() as Display;
    expect(withComp.viewConfig.composition?.canvasLayout).toBe('split_horizontal');
    expect(withComp.viewConfig.layoutMode).toBe('tv_landscape');

    // Manifest reflects composition.presentation.orientationHint = 'landscape'
    const manifestLandscape = await app.inject({
      method: 'GET',
      url: `/api/displays/${DEFAULT_DISPLAY_ID}/manifest.webmanifest`,
    });
    expect(manifestLandscape.statusCode).toBe(200);
    expect(JSON.parse(manifestLandscape.body).orientation).toBe('landscape');

    // 2. Partial legacy patch WITHOUT composition keeps composition synchronized via applyLegacyPatchToComposition
    const patchLegacyRes = await app.inject({
      method: 'PUT',
      url: `/api/displays/${DEFAULT_DISPLAY_ID}`,
      payload: {
        viewConfig: {
          showCardLabels: false,
          layoutMode: 'tablet_portrait',
          includedSlotIds: ['slot-lunch'],
        },
      },
    });
    expect(patchLegacyRes.statusCode).toBe(200);
    const patched = patchLegacyRes.json() as Display;
    expect(patched.viewConfig.showCardLabels).toBe(false);
    expect(patched.viewConfig.composition?.presentation.showCardLabels).toBe(false);
    expect(patched.viewConfig.composition?.presentation.orientationHint).toBe(
      'portrait'
    );
    expect(patched.viewConfig.composition?.blocks[0].filter.slotIds).toEqual([
      'slot-lunch',
    ]);

    // Manifest now reflects updated orientationHint = 'portrait'
    const manifestPortrait = await app.inject({
      method: 'GET',
      url: `/api/displays/${DEFAULT_DISPLAY_ID}/manifest.webmanifest`,
    });
    expect(JSON.parse(manifestPortrait.body).orientation).toBe('portrait');

    // 3. Changing viewType WITHOUT viewConfig resets to getDefaultViewConfig (clears old composition)
    const switchTypeRes = await app.inject({
      method: 'PUT',
      url: `/api/displays/${DEFAULT_DISPLAY_ID}`,
      payload: { viewType: 'group_overview' },
    });
    expect(switchTypeRes.statusCode).toBe(200);
    const switched = switchTypeRes.json() as Display;
    expect(switched.viewType).toBe('group_overview');
    expect(switched.viewConfig.composition).toBeUndefined();
    expect(switched.viewConfig.layoutMode).toBe('tv_landscape');

    // 4. POST /api/displays/:id/preview honors unsaved composition, viewType, targetClientId, language overrides
    // Even on DEFAULT_CLIENT_DISPLAY_ID which still has a seeded displayViewAssignments row!
    const unsavedPortraitComp = makeKitchenComposition({
      blocks: [
        {
          id: 'blk-target',
          zone: 'main',
          kind: 'schedule_window',
          title: null,
          flexWeight: 1,
          filter: {
            sections: ['chronology'],
            slotTypes: ['activity'],
            slotIds: [],
            slotTitles: [],
            entryKinds: ['activities'],
            timeWindow: 'all_today',
            pinnedSlotId: null,
            pinnedSlotTitle: null,
            clientScope: 'display_target',
            staffScope: 'show',
            maxItems: null,

            tags: [],
            timeRangeStart: null,
            timeRangeEnd: null,
            rollingMinutesAhead: 120,
          },
          presentation: {
            showTitle: false,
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
        ...makeKitchenComposition().presentation,
        orientationHint: 'portrait',
        showCardLabels: false,
      },
    });

    const previewOverrideRes = await app.inject({
      method: 'POST',
      url: `/api/displays/${DEFAULT_CLIENT_DISPLAY_ID}/preview`,
      payload: {
        date: '2026-12-11',
        viewType: 'single_client',
        language: 'en',
        targetClientId: anna.id,
        viewConfig: {
          composition: unsavedPortraitComp,
        },
        plan: {
          templateId: DEFAULT_TEMPLATE_ID,
          presentClientIds: [anna.id],
          presentStaffIds: [staff.id],
          slotEntries: {
            'slot-forenoon': [
              {
                id: 'c-fore',
                symbols: [{ symbolId: 'sym-walk', role: 'primary' }],
                staffIds: [staff.id],
                clientIds: [anna.id],
              },
            ],
          },
        },
      },
    });
    expect(previewOverrideRes.statusCode).toBe(200);
    const previewPayload = previewOverrideRes.json() as Extract<
      DisplayRenderPayload,
      { mode: 'structured' }
    >;
    expect(previewPayload.display.language).toBe('en');
    expect(previewPayload.targetClient?.id).toBe(anna.id);
    expect(previewPayload.view.config.showCardLabels).toBe(false);
    expect(previewPayload.slots.map((s) => s.slot.id)).toEqual([
      'slot-forenoon',
      'slot-afternoon',
    ]);
    expect(previewPayload.slots[0].slot.title).toBe('Morning activity');
    expect(previewPayload.slots[1].isFreeTime).toBe(true);
  });

  it('enforces Case A (hide_clients DSGVO), Case B (display_target + hide_clients + banner), and Case C (all_clients + staffScope hide)', async () => {
    const { app } = await createTestApp();

    const makePerson = async (name: string, role: 'staff' | 'client') =>
      (
        await app.inject({
          method: 'POST',
          url: '/api/people',
          payload: { name, role },
        })
      ).json();

    const staff1 = await makePerson('Sabine', 'staff');
    const anna = await makePerson('Anna', 'client');
    const ben = await makePerson('Ben', 'client');
    const clara = await makePerson('Clara', 'client');

    await app.inject({
      method: 'PUT',
      url: '/api/plans/2026-12-12',
      payload: {
        templateId: DEFAULT_TEMPLATE_ID,
        presentClientIds: [anna.id, ben.id], // clara is absent
        presentStaffIds: [staff1.id],
        slotEntries: {
          'slot-forenoon': [
            {
              id: 'c-fore',
              symbols: [{ symbolId: 'sym-walk', role: 'primary' }],
              staffIds: [staff1.id],
              clientIds: [anna.id, ben.id],
            },
          ],
          'slot-afternoon': [
            {
              id: 'c-after-ben',
              symbols: [{ symbolId: 'sym-music', role: 'primary' }],
              staffIds: [staff1.id],
              clientIds: [ben.id],
            },
          ],
          'slot-duty-kitchen': [
            {
              id: 'c-duty-ben',
              symbols: [{ symbolId: 'sym-kitchen-duty', role: 'primary' }],
              staffIds: [],
              clientIds: [ben.id],
            },
          ],
        },
        specialAppointments: [
          {
            id: 'appt-anna-partial',
            symbols: [{ symbolId: 'sym-brush-teeth', role: 'primary' }],
            staffIds: [],
            clientIds: [anna.id],
            startTime: '10:30',
            endTime: '10:45',
            label: 'Zähneputzen',
          },
          {
            id: 'appt-anna-ends',
            symbols: [{ symbolId: 'sym-picked-up', role: 'primary' }],
            staffIds: [],
            clientIds: [anna.id],
            startTime: '15:00',
            label: 'Abgeholt',
            endsDay: true,
          },
          {
            id: 'appt-ben-private',
            symbols: [{ symbolId: 'sym-doctor', role: 'primary' }],
            staffIds: [],
            clientIds: [ben.id],
            startTime: '11:00',
            endTime: '11:45',
            label: 'Arzttermin Ben',
          },
        ],
      },
    });

    // --- CASE A: Pure Anonymous (all content blocks hide_clients + text_note_banner) ---
    const caseAComp: ComposableViewSpec = {
      presetId: 'hallway_anonymous',
      canvasLayout: 'sidebar_main',
      blocks: [
        {
          id: 'blk-note',
          zone: 'sidebar',
          kind: 'text_note_banner',
          title: 'Hinweis',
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
            clientScope: 'all_clients', // non-data-bearing block must NOT disable DSGVO stripping!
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
            noteText: 'Willkommen im Haus',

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
          id: 'blk-anon-main',
          zone: 'main',
          kind: 'schedule_window',
          title: null,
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
            clientScope: 'hide_clients',
            staffScope: 'show',
            maxItems: null,

            tags: [],
            timeRangeStart: null,
            timeRangeEnd: null,
            rollingMinutesAhead: 120,
          },
          presentation: {
            showTitle: false,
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
      presentation: makeKitchenComposition().presentation,
    };

    const dispAnon = (
      await app.inject({
        method: 'POST',
        url: '/api/displays',
        payload: {
          name: 'Flur-Display',
          viewType: 'group_overview',
          viewConfig: { composition: caseAComp },
          targetClientId: anna.id, // even if mistakenly set on display, Case A must return targetClient: null
        },
      })
    ).json() as Display;

    const caseARender = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${dispAnon.id}/render?date=2026-12-12`,
      })
    ).json() as Extract<DisplayRenderPayload, { mode: 'structured' }>;

    expect(caseARender.presentClients).toEqual([]);
    expect(caseARender.targetClient).toBeNull();
    expect(caseARender.targetClientMissing).toBe(false);
    expect(caseARender.targetClientAbsent).toBe(false);
    expect(caseARender.presentStaff.map((s) => s.id)).toEqual([staff1.id]);
    for (const s of caseARender.slots) {
      for (const c of s.cards) {
        expect(c.clients).toEqual([]);
      }
    }
    for (const appt of caseARender.specialAppointments) {
      expect(appt.clients).toEqual([]);
    }

    // Case A without 'appointments' in entryKinds strips specialAppointments completely
    const caseANoAppts = makeKitchenComposition({
      blocks: [
        {
          ...caseAComp.blocks[1],
          filter: {
            ...caseAComp.blocks[1].filter,
            entryKinds: ['meals', 'activities', 'duties', 'infos'],

            tags: [],
            timeRangeStart: null,
            timeRangeEnd: null,
            rollingMinutesAhead: 120,
          },
        },
      ],
    });
    await app.inject({
      method: 'PUT',
      url: `/api/displays/${dispAnon.id}`,
      payload: { viewConfig: { composition: caseANoAppts } },
    });
    const caseANoApptsRender = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${dispAnon.id}/render?date=2026-12-12`,
      })
    ).json() as Extract<DisplayRenderPayload, { mode: 'structured' }>;
    expect(caseANoApptsRender.specialAppointments).toEqual([]);

    // --- CASE B: Target-Client Scoped (display_target + hide_clients + text_note_banner) ---
    const caseBComp: ComposableViewSpec = {
      presetId: null,
      canvasLayout: 'sidebar_main',
      blocks: [
        {
          id: 'blk-b-banner',
          zone: 'footer',
          kind: 'text_note_banner',
          title: null,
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
            clientScope: 'all_clients', // text_note_banner must not weaken Case B isolation!
            staffScope: 'show',
            maxItems: null,

            tags: [],
            timeRangeStart: null,
            timeRangeEnd: null,
            rollingMinutesAhead: 120,
          },
          presentation: {
            showTitle: false,
            emptyStateMessage: null,
            noteText: 'Schönen Tag!',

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
          id: 'blk-b-anon-duty',
          zone: 'sidebar',
          kind: 'slot_cards',
          title: 'Dienste (anonym)',
          flexWeight: 1,
          filter: {
            sections: ['plan_info'],
            slotTypes: ['duty'],
            slotIds: [],
            slotTitles: [],
            entryKinds: ['duties'],
            timeWindow: 'all_today',
            pinnedSlotId: null,
            pinnedSlotTitle: null,
            clientScope: 'hide_clients',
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
        {
          id: 'blk-b-client-main',
          zone: 'main',
          kind: 'schedule_window',
          title: null,
          flexWeight: 2,
          filter: {
            sections: ['chronology'],
            slotTypes: [],
            slotIds: [],
            slotTitles: [],
            entryKinds: ['meals', 'activities', 'appointments'],
            timeWindow: 'all_today',
            pinnedSlotId: null,
            pinnedSlotTitle: null,
            clientScope: 'display_target',
            staffScope: 'show',
            maxItems: null,

            tags: [],
            timeRangeStart: null,
            timeRangeEnd: null,
            rollingMinutesAhead: 120,
          },
          presentation: {
            showTitle: false,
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
        ...makeKitchenComposition().presentation,
        orientationHint: 'portrait',
      },
    };

    // B1: Missing targetClient -> targetClientMissing: true, zero residents leaked
    const dispB = (
      await app.inject({
        method: 'POST',
        url: '/api/displays',
        payload: {
          name: 'Zimmer-B',
          viewType: 'single_client',
          viewConfig: { composition: caseBComp },
          targetClientId: null,
        },
      })
    ).json() as Display;

    const bMissing = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${dispB.id}/render?date=2026-12-12`,
      })
    ).json() as Extract<DisplayRenderPayload, { mode: 'structured' }>;
    expect(bMissing.targetClientMissing).toBe(true);
    expect(bMissing.presentClients).toEqual([]);
    expect(bMissing.slots).toEqual([]);
    expect(bMissing.specialAppointments).toEqual([]);

    // B2: Absent targetClient (Clara) -> targetClientAbsent: true, zero other residents leaked
    await app.inject({
      method: 'PUT',
      url: `/api/displays/${dispB.id}`,
      payload: { targetClientId: clara.id },
    });
    const bAbsent = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${dispB.id}/render?date=2026-12-12`,
      })
    ).json() as Extract<DisplayRenderPayload, { mode: 'structured' }>;
    expect(bAbsent.targetClientAbsent).toBe(true);
    expect(bAbsent.targetClient?.id).toBe(clara.id);
    expect(bAbsent.presentClients).toEqual([]);
    expect(bAbsent.slots).toEqual([]);
    expect(bAbsent.specialAppointments).toEqual([]);

    // B3: Present targetClient (Anna)
    await app.inject({
      method: 'PUT',
      url: `/api/displays/${dispB.id}`,
      payload: { targetClientId: anna.id },
    });
    const bAnna = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${dispB.id}/render?date=2026-12-12`,
      })
    ).json() as Extract<DisplayRenderPayload, { mode: 'structured' }>;

    expect(bAnna.targetClientMissing).toBe(false);
    expect(bAnna.targetClientAbsent).toBe(false);
    expect(bAnna.presentClients.map((p) => p.id)).toEqual([anna.id]);

    // Anna's endsDay at 15:00 hides slot-teatime (16:00)
    const bSlotIds = bAnna.slots.map((s) => s.slot.id);
    expect(bSlotIds).toContain('slot-forenoon');
    expect(bSlotIds).toContain('slot-afternoon');
    expect(bSlotIds).not.toContain('slot-teatime');
    // hide_clients plan_info duty slot is present anonymously with clients: [] (Ben's name is NOT leaked!)
    const bDuty = bAnna.slots.find((s) => s.slot.id === 'slot-duty-kitchen')!;
    expect(bDuty).toBeDefined();
    expect(bDuty.cards[0].clients).toEqual([]);
    // Forenoon deduplicates Anna and shows Ben as co-participant
    const bFore = bAnna.slots.find((s) => s.slot.id === 'slot-forenoon')!;
    expect(bFore.cards[0].clients.map((c) => c.person.id)).toEqual([ben.id]);
    // Afternoon is unassigned for Anna -> isFreeTime: true (Ben not shown)
    const bAfter = bAnna.slots.find((s) => s.slot.id === 'slot-afternoon')!;
    expect(bAfter.isFreeTime).toBe(true);
    expect(bAfter.cards).toEqual([]);
    // specialAppointments contains ONLY Anna's appointments (never Ben's private appointment!)
    expect(bAnna.specialAppointments.map((a) => a.id)).toEqual([
      'appt-anna-partial',
      'appt-anna-ends',
    ]);

    // --- CASE C: Group / Mixed (`all_clients` + `staffScope: 'hide'` + `slotTitles` matching) ---
    const caseCComp: ComposableViewSpec = {
      presetId: null,
      canvasLayout: 'split_horizontal',
      blocks: [
        {
          id: 'blk-c-anon-fore',
          zone: 'main',
          kind: 'slot_cards',
          title: 'Vormittag (anonym)',
          flexWeight: 1,
          filter: {
            sections: ['chronology'],
            slotTypes: [],
            slotIds: [],
            slotTitles: ['Vormittags-Angebot'], // portable title match!
            entryKinds: ['activities'],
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
        {
          id: 'blk-c-duty-all',
          zone: 'secondary',
          kind: 'slot_cards',
          title: 'Dienste',
          flexWeight: 1,
          filter: {
            sections: ['plan_info'],
            slotTypes: ['duty'],
            slotIds: [],
            slotTitles: [],
            entryKinds: ['duties'],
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
      presentation: makeKitchenComposition().presentation,
    };

    const dispC = (
      await app.inject({
        method: 'POST',
        url: '/api/displays',
        payload: {
          name: 'Mixed-Board',
          language: 'en',
          viewType: 'custom_sections',
          viewConfig: { composition: caseCComp },
        },
      })
    ).json() as Display;

    const cRender = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${dispC.id}/render?date=2026-12-12`,
      })
    ).json() as Extract<DisplayRenderPayload, { mode: 'structured' }>;

    expect(cRender.presentStaff).toEqual([]);
    expect(cRender.presentClients.map((c) => c.id)).toEqual([anna.id, ben.id]);
    expect(cRender.specialAppointments).toEqual([]); // neither block includes 'appointments'
    expect(cRender.slots.map((s) => s.slot.id)).toEqual([
      'slot-forenoon',
      'slot-duty-kitchen',
    ]);
    // Forenoon matched ONLY by hide_clients block -> clients stripped on server
    expect(cRender.slots[0].cards[0].clients).toEqual([]);
    expect(cRender.slots[0].cards[0].staff).toEqual([]);
    // Duty matched by all_clients block -> Ben is present
    expect(cRender.slots[1].cards[0].clients.map((c) => c.person.id)).toEqual([
      ben.id,
    ]);
  });

  it('remaps & prunes composition slotIds/pinnedSlotId in template create/duplicate/resolve and round-trips portable JSON', async () => {
    const { app } = await createTestApp();

    const comp = makeKitchenComposition({
      blocks: [
        {
          id: 'blk-1',
          zone: 'main',
          kind: 'schedule_window',
          title: null,
          flexWeight: 1,
          filter: {
            sections: ['chronology'],
            slotTypes: [],
            slotIds: ['tmp-a', 'tmp-b'],
            slotTitles: ['Morgenrunde'],
            entryKinds: ['activities', 'meals'],
            timeWindow: 'pinned_slot',
            pinnedSlotId: 'tmp-a',
            pinnedSlotTitle: 'Morgenrunde',
            clientScope: 'all_clients',
            staffScope: 'show',
            maxItems: null,

            tags: [],
            timeRangeStart: null,
            timeRangeEnd: null,
            rollingMinutesAhead: 120,
          },
          presentation: {
            showTitle: false,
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
    });

    // 1. POST /api/templates remaps tmp-* IDs inside composition
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/templates',
      payload: {
        name: 'Composable Plan',
        description: 'Test',
        enableSpecialAppointments: true,
        slots: [
          {
            id: 'tmp-a',
            section: 'chronology',
            sortOrder: 1,
            startTime: '09:00',
            endTime: '10:00',
            title: 'Morgenrunde',
            slotType: 'activity',
            fillMode: 'prompt_daily',
          },
          {
            id: 'tmp-b',
            section: 'chronology',
            sortOrder: 2,
            startTime: '12:00',
            endTime: '13:00',
            title: 'Mittagessen',
            slotType: 'meal',
            fillMode: 'fixed',
            fixedSymbolId: 'sym-lunch',
          },
        ],
        views: [
          {
            name: 'Komponierte Ansicht',
            viewType: 'custom_sections',
            isDefault: true,
            config: {
              includedSections: ['chronology'],
              includedSlotIds: ['tmp-a', 'tmp-b'],
              focusSlotId: 'tmp-a',
              showNowIndicator: true,
              showCardLabels: true,
              colorMode: 'weekday',
              chronologyWindowMode: 'full',
              layoutMode: 'standard',
              composition: comp,
            },
          },
        ],
      },
    });
    expect(createRes.statusCode).toBe(201);
    const created = createRes.json() as { template: Template; views: TemplateView[] };
    const slotAId = created.template.slots[0].id;
    const slotBId = created.template.slots[1].id;
    expect(slotAId).not.toBe('tmp-a');
    expect(slotBId).not.toBe('tmp-b');

    const createdBlock = created.views[0].config.composition?.blocks[0]!;
    expect(createdBlock.filter.slotIds).toEqual([slotAId, slotBId]);
    expect(createdBlock.filter.pinnedSlotId).toBe(slotAId);

    // 2. Duplicate remaps composition slotIds & pinnedSlotId to new slot IDs
    const dupRes = await app.inject({
      method: 'POST',
      url: `/api/templates/${created.template.id}/duplicate`,
      payload: { name: 'Composable Plan Kopie' },
    });
    expect(dupRes.statusCode).toBe(201);
    const duplicated = dupRes.json() as { template: Template; views: TemplateView[] };
    const dupSlotAId = duplicated.template.slots[0].id;
    const dupSlotBId = duplicated.template.slots[1].id;
    expect(dupSlotAId).not.toBe(slotAId);
    const dupBlock = duplicated.views[0].config.composition?.blocks[0]!;
    expect(dupBlock.filter.slotIds).toEqual([dupSlotAId, dupSlotBId]);
    expect(dupBlock.filter.pinnedSlotId).toBe(dupSlotAId);

    // 3. Export & Import roundtrip preserves composition cleanly without DB UUIDs
    const exportRes = await app.inject({
      method: 'GET',
      url: `/api/templates/${created.template.id}/export`,
    });
    expect(exportRes.statusCode).toBe(200);
    const exportedJson = JSON.parse(exportRes.body) as PortableTemplateFile;
    expect(exportedJson.views[0].config.composition?.blocks[0].filter.slotIds).toEqual([
      slotAId,
      slotBId,
    ]);
    expect(exportRes.body).not.toContain('targetClientId');

    const importRes = await app.inject({
      method: 'POST',
      url: '/api/templates/import',
      payload: { fileContent: exportedJson },
    });
    expect(importRes.statusCode).toBe(201);
    const imported = importRes.json() as { template: Template; views: TemplateView[] };
    expect(imported.views[0].config.composition?.blocks[0].filter.slotIds).toEqual([
      slotAId,
      slotBId,
    ]);

    // 4. applyTemplateResolutions (POST /api/templates/:id/resolve) prunes removed slot IDs from composition
    const foreignWithMissingDuty: PortableTemplateFile = {
      format: 'plan-e-template-v2',
      name: 'Resolve Composition',
      description: '',
      enableSpecialAppointments: true,
      chronology: [
        {
          id: 'slot-keep',
          title: 'Frühstück',
          startTime: '08:30',
          endTime: '09:15',
          type: 'meal',
          fillMode: 'fixed',
          symbol: 'Frühstück',
          tags: [],
        },
      ],
      planInfo: [
        {
          id: 'slot-drop',
          title: 'Fremder Dienst',
          type: 'duty',
          fillMode: 'prompt_daily',
          duty: { name: 'Fremder Dienst', assigneeCount: 1 },
          tags: [],
        },
      ],
      views: [
        {
          id: 'v-comp',
          name: 'Mit Komposition',
          viewType: 'custom_sections',
          config: {
            includedSections: ['chronology', 'plan_info'],
            includedSlotIds: ['slot-keep', 'slot-drop'],
            focusSlotId: 'slot-drop',
            showNowIndicator: true,
            showCardLabels: true,
            colorMode: 'weekday',
            chronologyWindowMode: 'full',
            layoutMode: 'standard',
            composition: makeKitchenComposition({
              blocks: [
                {
                  ...comp.blocks[0],
                  filter: {
                    ...comp.blocks[0].filter,
                    slotIds: ['slot-keep', 'slot-drop'],
                    pinnedSlotId: 'slot-drop',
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
    };

    const previewForeign = (
      await app.inject({
        method: 'POST',
        url: '/api/templates/import/preview',
        payload: { fileContent: foreignWithMissingDuty },
      })
    ).json() as ImportTemplatePreviewResponse;
    expect(previewForeign.missingDuties).toHaveLength(1);

    const importedForeign = (
      await app.inject({
        method: 'POST',
        url: '/api/templates/import',
        payload: { fileContent: foreignWithMissingDuty },
      })
    ).json() as { template: Template; views: TemplateView[] };

    const resolveRes = await app.inject({
      method: 'POST',
      url: `/api/templates/${importedForeign.template.id}/resolve`,
      payload: {
        dutyResolutions: [{ slotId: 'slot-drop', action: 'remove' }],
        symbolResolutions: [],
      },
    });
    expect(resolveRes.statusCode).toBe(200);
    const resolved = resolveRes.json() as { template: Template; views: TemplateView[] };
    const resolvedBlock = resolved.views[0].config.composition?.blocks[0]!;
    expect(resolvedBlock.filter.slotIds).toEqual(['slot-keep']);
    expect(resolvedBlock.filter.pinnedSlotId).toBeNull();
  });

  it('feeds real Case B projectionService payload into selectBlockContent and projects duties for standalone client_focus_card', async () => {
    const { app } = await createTestApp();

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
    const ben = (
      await app.inject({
        method: 'POST',
        url: '/api/people',
        payload: { name: 'Ben', role: 'client' },
      })
    ).json();

    // Create a second duty so we can test solo + shared + other-client duties
    const tableDuty = (
      await app.inject({
        method: 'POST',
        url: '/api/duties',
        payload: {
          name: 'Tischdienst',
          symbolId: 'sym-kitchen-duty',
          assigneeCount: 2,
        },
      })
    ).json();

    const tplRes = await app.inject({
      method: 'POST',
      url: '/api/templates',
      payload: {
        name: 'Case B Focus Template',
        description: '',
        enableSpecialAppointments: true,
        slots: [
          {
            id: 'slot-act-1',
            section: 'chronology',
            sortOrder: 1,
            startTime: '10:00',
            endTime: '11:30',
            title: 'Vormittag',
            slotType: 'activity',
            fillMode: 'prompt_daily',
          },
          {
            id: 'slot-duty-solo',
            section: 'plan_info',
            sortOrder: 1,
            startTime: null,
            endTime: null,
            title: 'Küchendienst',
            slotType: 'duty',
            fillMode: 'prompt_daily',
            dutyId: 'duty-kitchen',
          },
          {
            id: 'slot-duty-shared',
            section: 'plan_info',
            sortOrder: 2,
            startTime: null,
            endTime: null,
            title: 'Tischdienst',
            slotType: 'duty',
            fillMode: 'prompt_daily',
            dutyId: tableDuty.id,
          },
        ],
        views: [],
      },
    });
    expect(tplRes.statusCode).toBe(201);
    const tpl = (tplRes.json() as { template: Template }).template;
    const actSlotId = tpl.slots.find((s) => s.slotType === 'activity')!.id;
    const soloDutySlotId = tpl.slots.find((s) => s.title === 'Küchendienst')!.id;
    const sharedDutySlotId = tpl.slots.find((s) => s.title === 'Tischdienst')!.id;

    await app.inject({
      method: 'PUT',
      url: '/api/plans/2026-12-21',
      payload: {
        templateId: tpl.id,
        presentClientIds: [anna.id, ben.id],
        presentStaffIds: [staff.id],
        slotEntries: {
          [actSlotId]: [
            {
              id: 'grp-shared',
              symbols: [{ symbolId: 'sym-walk', role: 'primary' }],
              staffIds: [staff.id],
              clientIds: [anna.id, ben.id],
            },
            {
              id: 'grp-ben-only',
              symbols: [{ symbolId: 'sym-music', role: 'primary' }],
              staffIds: [staff.id],
              clientIds: [ben.id],
            },
          ],
          [soloDutySlotId]: [
            {
              id: 'duty-anna-solo',
              symbols: [{ symbolId: 'sym-kitchen-duty', role: 'primary' }],
              staffIds: [],
              clientIds: [anna.id],
            },
          ],
          [sharedDutySlotId]: [
            {
              id: 'duty-anna-ben',
              symbols: [{ symbolId: 'sym-kitchen-duty', role: 'primary' }],
              staffIds: [],
              clientIds: [anna.id, ben.id],
            },
          ],
        },
        specialAppointments: [
          {
            id: 'appt-anna-solo',
            symbols: [{ symbolId: 'sym-doctor', role: 'primary' }],
            staffIds: [],
            clientIds: [anna.id],
            startTime: '12:00',
            endTime: '12:30',
            label: 'AnnaSolo',
          },
          {
            id: 'appt-shared',
            symbols: [{ symbolId: 'sym-brush-teeth', role: 'primary' }],
            staffIds: [],
            clientIds: [anna.id, ben.id],
            startTime: '13:00',
            endTime: '13:30',
            label: 'SharedAppt',
          },
          {
            id: 'appt-ben-only',
            symbols: [{ symbolId: 'sym-doctor', role: 'primary' }],
            staffIds: [],
            clientIds: [ben.id],
            startTime: '14:00',
            endTime: '14:30',
            label: 'BenOnly',
          },
        ],
      },
    });

    // 1. Full Case B payload -> selectBlockContent preserves solo & shared duties/appts/activities
    const caseBComp = makeKitchenComposition({
      canvasLayout: 'single_column',
      blocks: [
        {
          id: 'blk-info',
          zone: 'main',
          kind: 'schedule_window',
          title: null,
          flexWeight: 1,
          filter: {
            sections: ['plan_info'],
            slotTypes: [],
            slotIds: [],
            slotTitles: [],
            entryKinds: ['duties', 'infos'],
            timeWindow: 'all_today',
            pinnedSlotId: null,
            pinnedSlotTitle: null,
            clientScope: 'display_target',
            staffScope: 'show',
            maxItems: null,

            tags: [],
            timeRangeStart: null,
            timeRangeEnd: null,
            rollingMinutesAhead: 120,
          },
          presentation: {
            showTitle: false,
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
          id: 'blk-chrono',
          zone: 'main',
          kind: 'schedule_window',
          title: null,
          flexWeight: 2,
          filter: {
            sections: ['chronology'],
            slotTypes: [],
            slotIds: [],
            slotTitles: [],
            entryKinds: ['meals', 'activities', 'appointments'],
            timeWindow: 'all_today',
            pinnedSlotId: null,
            pinnedSlotTitle: null,
            clientScope: 'display_target',
            staffScope: 'show',
            maxItems: null,

            tags: [],
            timeRangeStart: null,
            timeRangeEnd: null,
            rollingMinutesAhead: 120,
          },
          presentation: {
            showTitle: false,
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
    });

    const dispB = (
      await app.inject({
        method: 'POST',
        url: '/api/displays',
        payload: {
          name: 'Anna-CaseB',
          viewType: 'single_client',
          targetClientId: anna.id,
          viewConfig: { composition: caseBComp },
        },
      })
    ).json() as Display;

    const payloadB = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${dispB.id}/render?date=2026-12-21`,
      })
    ).json() as Extract<DisplayRenderPayload, { mode: 'structured' }>;

    const effB = resolveEffectiveViewComposition(
      payloadB.view.viewType,
      payloadB.view.config
    );
    const infoSelected = selectBlockContent(effB.blocks[0], payloadB, 9 * 60);
    expect(infoSelected.slots.map((s) => s.slot.id)).toEqual([
      soloDutySlotId,
      sharedDutySlotId,
    ]);
    expect(infoSelected.slots[0].cards[0].clients).toEqual([]);
    expect(
      infoSelected.slots[1].cards[0].clients.map((c) => c.person.id)
    ).toEqual([ben.id]);

    const chronoSelected = selectBlockContent(effB.blocks[1], payloadB, 9 * 60);
    expect(chronoSelected.slots).toHaveLength(1);
    expect(chronoSelected.slots[0].cards.map((c) => c.id)).toEqual(['grp-shared']);
    expect(
      chronoSelected.slots[0].cards[0].clients.map((c) => c.person.id)
    ).toEqual([ben.id]);
    expect(chronoSelected.appointments.map((a) => a.id)).toEqual([
      'appt-anna-solo',
      'appt-shared',
    ]);

    // 2. Standalone client_focus_card (Case B): no schedule_window/slot_cards matches duty slots,
    //    yet projectionService still includes Anna's assigned duties in payload.slots!
    const standaloneFocusB = makeKitchenComposition({
      canvasLayout: 'single_column',
      blocks: [
        {
          id: 'blk-focus-client',
          zone: 'main',
          kind: 'client_focus_card',
          title: 'Mein Status',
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
            clientScope: 'display_target',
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
    });

    const dispFocusB = (
      await app.inject({
        method: 'POST',
        url: '/api/displays',
        payload: {
          name: 'Anna-FocusOnly',
          viewType: 'custom_sections',
          targetClientId: anna.id,
          viewConfig: { composition: standaloneFocusB },
        },
      })
    ).json() as Display;

    const focusBPayload = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${dispFocusB.id}/render?date=2026-12-21`,
      })
    ).json() as Extract<DisplayRenderPayload, { mode: 'structured' }>;

    expect(focusBPayload.slots.map((s) => s.slot.id)).toEqual([
      soloDutySlotId,
      sharedDutySlotId,
    ]);
    expect(focusBPayload.specialAppointments.map((a) => a.id)).toEqual([
      'appt-anna-solo',
      'appt-shared',
    ]);

    // 3. Standalone client_focus_card in Case C (chronology all_clients + client_focus_card):
    //    duty slots are still projected with all_clients intact
    const focusCaseC = makeKitchenComposition({
      canvasLayout: 'split_horizontal',
      blocks: [
        {
          id: 'blk-chrono-all',
          zone: 'main',
          kind: 'schedule_window',
          title: null,
          flexWeight: 2,
          filter: {
            sections: ['chronology'],
            slotTypes: [],
            slotIds: [],
            slotTitles: [],
            entryKinds: ['activities'],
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
            showTitle: false,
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
          id: 'blk-focus-c',
          zone: 'secondary',
          kind: 'client_focus_card',
          title: 'Fokus',
          flexWeight: 1,
          filter: {
            sections: ['chronology', 'plan_info'],
            slotTypes: [],
            slotIds: [],
            slotTitles: [],
            entryKinds: ['duties', 'appointments'],
            timeWindow: 'all_today',
            pinnedSlotId: null,
            pinnedSlotTitle: null,
            clientScope: 'display_target',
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
    });

    const dispFocusC = (
      await app.inject({
        method: 'POST',
        url: '/api/displays',
        payload: {
          name: 'Mixed-FocusC',
          viewType: 'custom_sections',
          targetClientId: anna.id,
          viewConfig: { composition: focusCaseC },
        },
      })
    ).json() as Display;

    const focusCPayload = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${dispFocusC.id}/render?date=2026-12-21`,
      })
    ).json() as Extract<DisplayRenderPayload, { mode: 'structured' }>;

    const cDutyIds = focusCPayload.slots
      .filter((s) => s.slot.slotType === 'duty')
      .map((s) => s.slot.id);
    expect(cDutyIds).toEqual([soloDutySlotId, sharedDutySlotId]);
    const cSharedDuty = focusCPayload.slots.find(
      (s) => s.slot.id === sharedDutySlotId
    )!;
    expect(cSharedDuty.cards[0].clients.map((c) => c.person.id)).toEqual([
      anna.id,
      ben.id,
    ]);
  });

  it('supports linkedViewId live broadcast, detach-on-delete, and manifest orientation from linked preset', async () => {
    const { app, hub } = await createTestApp();

    const presetRes = await app.inject({
      method: 'POST',
      url: '/api/views/presets',
      payload: {
        name: 'Flur-Shared',
        description: 'Shared preset',
        viewType: 'custom_sections',
        config: {
          includedSections: ['chronology'],
          includedSlotIds: [],
          focusSlotId: null,
          showNowIndicator: true,
          showCardLabels: true,
          colorMode: 'weekday',
          chronologyWindowMode: 'full',
          layoutMode: 'standard',
          composition: makeKitchenComposition({
            presentation: {
              ...makeKitchenComposition().presentation,
              orientationHint: 'portrait',
            },
          }),
        },
      },
    });
    expect(presetRes.statusCode).toBe(201);
    const preset = presetRes.json() as SavedViewPreset;

    const dispRes = await app.inject({
      method: 'POST',
      url: '/api/displays',
      payload: {
        name: 'Linked Screen',
        viewType: 'group_overview',
        linkedViewId: preset.id,
      },
    });
    expect(dispRes.statusCode).toBe(201);
    const disp = dispRes.json() as Display;
    expect(disp.linkedViewId).toBe(preset.id);

    // Manifest orientation derives from linked preset (portrait)
    const manifestRes = await app.inject({
      method: 'GET',
      url: `/api/displays/${disp.id}/manifest.webmanifest`,
    });
    expect(manifestRes.statusCode).toBe(200);
    expect(manifestRes.json().orientation).toBe('portrait');

    // Track broadcasts when preset is updated and deleted
    const broadcasted: string[] = [];
    const origBroadcast = hub.broadcastDisplay.bind(hub);
    hub.broadcastDisplay = (id: string, date?: string) => {
      broadcasted.push(id);
      return origBroadcast(id, date);
    };

    const updatedComp = makeKitchenComposition({
      presentation: {
        ...makeKitchenComposition().presentation,
        orientationHint: 'landscape',
      },
    });
    const updRes = await app.inject({
      method: 'PUT',
      url: `/api/views/presets/${preset.id}`,
      payload: {
        name: 'Flur-Shared V2',
        config: {
          ...preset.config,
          composition: updatedComp,
        },
      },
    });
    expect(updRes.statusCode).toBe(200);
    expect(broadcasted).toContain(disp.id);

    const manifestAfterUpd = await app.inject({
      method: 'GET',
      url: `/api/displays/${disp.id}/manifest.webmanifest`,
    });
    expect(manifestAfterUpd.json().orientation).toBe('landscape');

    // Deleting the preset cleanly detaches the display and preserves its last config snapshot
    broadcasted.length = 0;
    const delRes = await app.inject({
      method: 'DELETE',
      url: `/api/views/presets/${preset.id}`,
    });
    expect(delRes.statusCode).toBe(204);
    expect(broadcasted).toContain(disp.id);

    const bootAfterDel = (
      await app.inject({ method: 'GET', url: '/api/bootstrap' })
    ).json() as BootstrapPayload;
    const detachedDisp = bootAfterDel.displays.find((d) => d.id === disp.id)!;
    expect(detachedDisp.linkedViewId).toBeNull();
    expect(detachedDisp.viewConfig.composition?.presentation.orientationHint).toBe(
      'landscape'
    );
  });

  it('returns mode=structured + isUnplanned=true + staticSymbols for unplanned days with always-on blocks', async () => {
    const { app } = await createTestApp();

    const staticComp: ComposableViewSpec = {
      presetId: null,
      canvasLayout: 'single_column',
      blocks: [
        {
          id: 'blk-static',
          zone: 'main',
          kind: 'static_card',
          title: 'Ruhezeit',
          flexWeight: 1,
          filter: {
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
            clientScope: 'hide_clients',
            staffScope: 'hide',
            maxItems: null,
          },
          presentation: {
            showTitle: true,
            emptyStateMessage: null,
            noteText: 'Bitte leise sein',
            symbolId: 'sym-rest',
            imageUrl: null,
            titleTranslations: {},
            noteTranslations: {},
            tone: 'info',
            staticItems: [],
            showCountdown: true,
            showDate: true,
            showWeekday: true,
          },
        },
      ],
      presentation: makeKitchenComposition().presentation,
    };

    const staticDisp = (
      await app.inject({
        method: 'POST',
        url: '/api/displays',
        payload: {
          name: 'Ruhe-Schild',
          viewType: 'custom_sections',
          viewConfig: { composition: staticComp },
        },
      })
    ).json() as Display;

    const unplannedStatic = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${staticDisp.id}/render?date=2026-12-30`,
      })
    ).json() as Extract<DisplayRenderPayload, { mode: 'structured' }>;

    expect(unplannedStatic.mode).toBe('structured');
    expect(unplannedStatic.isUnplanned).toBe(true);
    expect(unplannedStatic.slots).toEqual([]);
    expect(unplannedStatic.presentClients).toEqual([]);
    expect(unplannedStatic.presentStaff).toEqual([]);
    expect(unplannedStatic.staticSymbols['sym-rest']?.symbol?.id).toBe('sym-rest');

    // A normal display without always-on blocks still returns mode=unplanned
    const regularUnplanned = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${DEFAULT_DISPLAY_ID}/render?date=2026-12-30`,
      })
    ).json() as DisplayRenderPayload;
    expect(regularUnplanned.mode).toBe('unplanned');
  });

  it('enforces client_subset server-side privacy stripping and scrubs deleted people from clientSubsetIds', async () => {
    const { app } = await createTestApp();

    const makePerson = async (name: string, role: 'staff' | 'client') =>
      (
        await app.inject({
          method: 'POST',
          url: '/api/people',
          payload: { name, role },
        })
      ).json();

    const staff = await makePerson('Laura', 'staff');
    const anna = await makePerson('Anna', 'client');
    const ben = await makePerson('Ben', 'client');
    const clara = await makePerson('Clara', 'client');

    await app.inject({
      method: 'PUT',
      url: '/api/plans/2026-12-22',
      payload: {
        templateId: DEFAULT_TEMPLATE_ID,
        presentClientIds: [anna.id, ben.id, clara.id],
        presentStaffIds: [staff.id],
        slotEntries: {
          'slot-forenoon': [
            {
              id: 'c-1',
              symbols: [{ symbolId: 'sym-walk', role: 'primary' }],
              staffIds: [staff.id],
              clientIds: [anna.id, ben.id, clara.id],
            },
          ],
        },
        specialAppointments: [
          {
            id: 'appt-anna',
            symbols: [{ symbolId: 'sym-physio', role: 'primary' }],
            staffIds: [],
            clientIds: [anna.id],
            startTime: '11:00',
            endTime: '11:30',
          },
          {
            id: 'appt-clara',
            symbols: [{ symbolId: 'sym-physio', role: 'primary' }],
            staffIds: [],
            clientIds: [clara.id],
            startTime: '11:00',
            endTime: '11:30',
          },
        ],
      },
    });

    const subsetComp: ComposableViewSpec = {
      presetId: null,
      canvasLayout: 'single_column',
      blocks: [
        {
          id: 'blk-sub',
          zone: 'main',
          kind: 'schedule_window',
          title: 'Wohngruppe Nord',
          flexWeight: 1,
          filter: {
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
            clientScope: 'client_subset',
            staffScope: 'show',
            maxItems: null,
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
      presentation: makeKitchenComposition().presentation,
    };

    const disp = (
      await app.inject({
        method: 'POST',
        url: '/api/displays',
        payload: {
          name: 'WG Nord',
          viewType: 'custom_sections',
          clientSubsetIds: [anna.id, ben.id, anna.id],
          viewConfig: { composition: subsetComp },
        },
      })
    ).json() as Display;
    expect(disp.clientSubsetIds).toEqual([anna.id, ben.id]);

    const payload = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${disp.id}/render?date=2026-12-22`,
      })
    ).json() as Extract<DisplayRenderPayload, { mode: 'structured' }>;

    expect(payload.presentClients.map((p) => p.id)).toEqual([anna.id, ben.id]);
    expect(payload.specialAppointments.map((a) => a.id)).toEqual(['appt-anna']);
    expect(JSON.stringify(payload)).not.toContain(clara.id);

    // DSGVO person deletion scrubs Anna from clientSubsetIds
    const delRes = await app.inject({
      method: 'DELETE',
      url: `/api/people/${anna.id}`,
    });
    expect(delRes.statusCode).toBe(204);

    const bootAfter = (
      await app.inject({ method: 'GET', url: '/api/bootstrap' })
    ).json() as BootstrapPayload;
    const dispAfter = bootAfter.displays.find((d) => d.id === disp.id)!;
    expect(dispAfter.clientSubsetIds).toEqual([ben.id]);
  });

  it('does NOT silently wipe display_view_assignments when PUT /api/displays/:id updates viewType or viewConfig', async () => {
    const { app } = await createTestApp();

    const tplRes = await app.inject({
      method: 'POST',
      url: '/api/templates',
      payload: {
        name: 'Override Test Plan',
        description: '',
        enableSpecialAppointments: true,
        slots: [
          {
            id: 'slot-ov-1',
            section: 'chronology',
            sortOrder: 0,
            startTime: '09:00',
            endTime: '10:00',
            title: 'Morgenkreis',
            slotType: 'activity',
            fillMode: 'prompt_daily',
          },
        ],
        views: [
          {
            id: 'view-ov-1',
            name: 'Spezial-Ansicht',
            viewType: 'group_overview',
            isDefault: true,
            config: {
              includedSections: ['chronology'],
              includedSlotIds: ['slot-ov-1'],
              focusSlotId: null,
              showNowIndicator: true,
              showCardLabels: true,
              colorMode: 'weekday',
              chronologyWindowMode: 'full',
              layoutMode: 'standard',
            },
          },
        ],
      },
    });
    expect(tplRes.statusCode).toBe(201);
    const tpl = (tplRes.json() as { template: Template; views: TemplateView[] }).template;

    const assignRes = await app.inject({
      method: 'PUT',
      url: `/api/displays/${DEFAULT_DISPLAY_ID}/assignment`,
      payload: {
        templateId: tpl.id,
        viewId: 'view-ov-1',
      },
    });
    expect(assignRes.statusCode).toBe(200);

    const putDisp = await app.inject({
      method: 'PUT',
      url: `/api/displays/${DEFAULT_DISPLAY_ID}`,
      payload: {
        viewType: 'custom_sections',
        viewConfig: { composition: makeKitchenComposition() },
      },
    });
    expect(putDisp.statusCode).toBe(200);

    const boot = (
      await app.inject({ method: 'GET', url: '/api/bootstrap' })
    ).json() as BootstrapPayload;
    const stillAssigned = boot.displayAssignments.find(
      (a) => a.displayId === DEFAULT_DISPLAY_ID && a.templateId === tpl.id
    );
    expect(stillAssigned?.viewId).toBe('view-ov-1');
  });

  it('uploads view media via POST /api/views/media and rejects unsupported MIME types', async () => {
    const { app } = await createTestApp();

    const buildMultipart = (
      filename: string,
      contentType: string,
      data: Buffer
    ) => {
      const boundary = '----plan-e-test-boundary';
      const head = Buffer.from(
        `--${boundary}\r\n` +
          `Content-Disposition: form-data; name="file"; filename="${filename}"\r\n` +
          `Content-Type: ${contentType}\r\n\r\n`
      );
      const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
      return {
        body: Buffer.concat([head, data, tail]),
        headers: {
          'content-type': `multipart/form-data; boundary=${boundary}`,
        },
      };
    };

    const svgPayload = buildMultipart(
      'poster.svg',
      'image/svg+xml',
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>')
    );
    const svgRes = await app.inject({
      method: 'POST',
      url: '/api/views/media',
      payload: svgPayload.body,
      headers: svgPayload.headers,
    });
    expect(svgRes.statusCode).toBe(201);
    expect(svgRes.json().imageUrl).toMatch(/^\/media\/uploads\/views\/view-[a-f0-9-]+\.svg$/);

    // 1x1 valid PNG
    const pngBytes = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64'
    );
    const pngPayload = buildMultipart('poster.png', 'image/png', pngBytes);
    const pngRes = await app.inject({
      method: 'POST',
      url: '/api/views/media',
      payload: pngPayload.body,
      headers: pngPayload.headers,
    });
    expect(pngRes.statusCode).toBe(201);
    expect(pngRes.json().imageUrl).toMatch(/^\/media\/uploads\/views\/view-[a-f0-9-]+\.webp$/);

    const badPayload = buildMultipart(
      'note.txt',
      'text/plain',
      Buffer.from('not an image')
    );
    const badRes = await app.inject({
      method: 'POST',
      url: '/api/views/media',
      payload: badPayload.body,
      headers: badPayload.headers,
    });
    expect(badRes.statusCode).toBe(400);
  });
});
