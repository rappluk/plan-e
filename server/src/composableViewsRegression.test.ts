import {
  BUILT_IN_VIEW_PRESETS,
  ComposableViewSpecSchema,
  TEMPLATE_V2_JSON_SCHEMA,
  buildSamplePreviewPlan,
  buildSingleClientTimeline,
  createBlankViewPreset,
  resolveEffectiveViewComposition,
  selectBlockContent,
  type ComposableViewSpec,
  type Display,
  type DisplayRenderPayload,
  type ProjectedSlot,
  type Template,
  type TemplateSlot,
} from '@plan-e/shared';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import {
  DEFAULT_CLIENT_DISPLAY_ID,
  DEFAULT_DISPLAY_ID,
  DEFAULT_DUTY_ID,
  DEFAULT_FOCUS_DISPLAY_ID,
  DEFAULT_TEMPLATE_ID,
} from './db/bootstrap.js';
import { seedTestSymbolLibrary } from './testHelpers.js';

function makeSlot(
  id: string,
  title: string,
  slotType: TemplateSlot['slotType'],
  section: TemplateSlot['section'],
  startTime: string | null,
  endTime: string | null,
  sortOrder = 1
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
    tags: [],
  };
}

describe('Gate 2 Empirical Probes & Regression Tests (Composable Views)', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) await fn();
    }
  });

  async function createApp(withSymbols = true) {
    const rootTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'plan-e-g2-reg-'));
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
    if (withSymbols) {
      seedTestSymbolLibrary(ctx.dbCtx.db);
    }
    cleanups.push(async () => {
      await ctx.app.close();
      fs.rmSync(rootTmp, { recursive: true, force: true });
    });
    return ctx;
  }

  it('matches TEMPLATE_V2_JSON_SCHEMA with data/templates/plan-e-template-v2.schema.json identically', () => {
    const diskRaw = fs.readFileSync(
      path.resolve(process.cwd(), 'data/templates/plan-e-template-v2.schema.json'),
      'utf8'
    );
    expect(JSON.parse(diskRaw)).toEqual(TEMPLATE_V2_JSON_SCHEMA);
    expect(diskRaw).toBe(JSON.stringify(TEMPLATE_V2_JSON_SCHEMA, null, 2) + '\n');
  });

  it('handles 0 displays, 0 symbols, 0 people, and 0 duties in POST /api/views/preview', async () => {
    const { app } = await createApp(false);
    for (const id of [
      DEFAULT_DISPLAY_ID,
      DEFAULT_CLIENT_DISPLAY_ID,
      DEFAULT_FOCUS_DISPLAY_ID,
    ]) {
      await app.inject({ method: 'DELETE', url: `/api/displays/${id}` });
    }
    await app.inject({ method: 'DELETE', url: `/api/duties/${DEFAULT_DUTY_ID}` });

    const emptyTplRes = await app.inject({
      method: 'POST',
      url: '/api/templates',
      payload: {
        name: 'Ohne Dienste',
        description: '',
        enableSpecialAppointments: true,
        slots: [
          {
            id: 'tmp-m1',
            section: 'chronology',
            sortOrder: 1,
            startTime: '12:00',
            endTime: '13:00',
            title: 'Mittagessen',
            slotType: 'meal',
            fillMode: 'prompt_daily',
          },
        ],
        views: [],
      },
    });
    expect(emptyTplRes.statusCode).toBe(201);
    const tpl = emptyTplRes.json().template as Template;
    const samplePlan = buildSamplePreviewPlan(tpl, [], [], []);

    for (const preset of [...BUILT_IN_VIEW_PRESETS, createBlankViewPreset()]) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/views/preview',
        payload: {
          date: '2026-12-20',
          viewType: preset.viewType,
          viewConfig: preset.config,
          language: 'de',
          targetClientId: null,
          plan: samplePlan,
        },
      });
      expect(res.statusCode).toBe(200);
      const payload = res.json() as Extract<
        DisplayRenderPayload,
        { mode: 'structured' }
      >;
      expect(payload.mode).toBe('structured');
    }
  });

  it('handles midnight (00:00 / 23:59) and untimed chronology boundaries in selectBlockContent', () => {
    const slots: ProjectedSlot[] = [
      {
        slot: makeSlot('s-00', 'Mitternacht', 'info', 'chronology', '00:00', '00:30', 1),
        cards: [],
      },
      {
        slot: makeSlot('s-2359', 'Spätabend', 'info', 'chronology', '23:00', '23:59', 2),
        cards: [],
      },
      {
        slot: makeSlot('s-2359-open', 'Nachtwache', 'info', 'chronology', '23:30', null, 3),
        cards: [],
      },
      {
        slot: makeSlot('s-untimed', 'Ohne Zeit', 'activity', 'chronology', null, null, 4),
        cards: [],
      },
    ];
    const payload = { slots, specialAppointments: [], targetClient: null };

    const mkBlock = (
      timeWindow: 'current' | 'next' | 'remaining_today' | 'all_today' | 'pinned_slot',
      extra: Record<string, unknown> = {},
      completedItems?: 'hide' | 'dimmed_with_check'
    ) =>
      ComposableViewSpecSchema.parse({
        blocks: [
          {
            id: 'b',
            zone: 'main',
            kind: 'schedule_window',
            filter: { sections: ['chronology'], timeWindow, ...extra },
            presentation: completedItems ? { completedItems } : {},
          },
        ],
      }).blocks[0];

    expect(
      selectBlockContent(mkBlock('current'), payload, 0).slots.map((s) => s.slot.id)
    ).toEqual(['s-00']);
    expect(
      selectBlockContent(mkBlock('current'), payload, 23 * 60 + 59).slots.map(
        (s) => s.slot.id
      )
    ).toEqual(['s-2359-open']);
    expect(
      selectBlockContent(mkBlock('remaining_today'), payload, 23 * 60 + 59).slots.map(
        (s) => s.slot.id
      )
    ).toEqual(['s-2359-open', 's-untimed']);
    expect(
      selectBlockContent(mkBlock('all_today', {}, 'hide'), payload, 23 * 60 + 59).slots.map(
        (s) => s.slot.id
      )
    ).toEqual(['s-2359-open', 's-untimed']);

    const pinnedUntimed = selectBlockContent(
      mkBlock('pinned_slot', { pinnedSlotId: 's-untimed' }),
      payload,
      12 * 60
    );
    expect(pinnedUntimed.windowState).toBe('pinned');
    expect(pinnedUntimed.slots.map((s) => s.slot.id)).toEqual(['s-untimed']);
  });

  it('REGRESSION: preserves slotTitles and pinnedSlotTitle matching on non-German (localized) displays', async () => {
    const { app } = await createApp(true);
    const staff = (
      await app.inject({
        method: 'POST',
        url: '/api/people',
        payload: { name: 'Max', role: 'staff' },
      })
    ).json();

    await app.inject({
      method: 'PUT',
      url: '/api/plans/2026-12-20',
      payload: {
        templateId: DEFAULT_TEMPLATE_ID,
        presentClientIds: [],
        presentStaffIds: [staff.id],
        slotEntries: {
          'slot-lunch': [
            {
              id: 'c-lunch',
              symbols: [{ symbolId: 'sym-lunch', role: 'primary' }],
              staffIds: [],
              clientIds: [],
            },
          ],
          'slot-duty-kitchen': [
            {
              id: 'c-duty',
              symbols: [{ symbolId: 'sym-kitchen-duty', role: 'primary' }],
              staffIds: [],
              clientIds: [],
            },
          ],
        },
      },
    });

    const comp: ComposableViewSpec = ComposableViewSpecSchema.parse({
      canvasLayout: 'split_horizontal',
      blocks: [
        {
          id: 'b-titles',
          zone: 'main',
          kind: 'slot_cards',
          filter: {
            sections: ['chronology', 'plan_info'],
            slotIds: [],
            slotTitles: ['Mittagessen', 'Küchendienst'],
            timeWindow: 'all_today',
          },
        },
        {
          id: 'b-pinned',
          zone: 'secondary',
          kind: 'schedule_window',
          filter: {
            sections: ['chronology'],
            slotIds: [],
            slotTitles: [],
            timeWindow: 'pinned_slot',
            pinnedSlotId: null,
            pinnedSlotTitle: 'Mittagessen',
          },
        },
      ],
    });

    const dispEn = (
      await app.inject({
        method: 'POST',
        url: '/api/displays',
        payload: {
          name: 'EnglishDisplay',
          language: 'en',
          viewType: 'custom_sections',
          viewConfig: { composition: comp },
        },
      })
    ).json() as Display;

    const payload = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${dispEn.id}/render?date=2026-12-20`,
      })
    ).json() as Extract<DisplayRenderPayload, { mode: 'structured' }>;

    const eff = resolveEffectiveViewComposition(
      payload.view.viewType,
      payload.view.config
    );
    const titlesRes = selectBlockContent(eff.blocks[0], payload, 10 * 60);
    expect(titlesRes.slots.map((s) => s.slot.id)).toEqual([
      'slot-lunch',
      'slot-duty-kitchen',
    ]);

    const pinnedRes = selectBlockContent(eff.blocks[1], payload, 10 * 60);
    expect(pinnedRes.windowState).toBe('pinned');
    expect(pinnedRes.slots.map((s) => s.slot.id)).toEqual(['slot-lunch']);
  });

  it('REGRESSION: Case C display_target block preserves target client full-slot appointment and isolates other residents appointments', async () => {
    const { app } = await createApp(true);
    const staff = (
      await app.inject({
        method: 'POST',
        url: '/api/people',
        payload: { name: 'Max', role: 'staff' },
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

    await app.inject({
      method: 'PUT',
      url: '/api/plans/2026-12-20',
      payload: {
        templateId: DEFAULT_TEMPLATE_ID,
        presentClientIds: [anna.id, ben.id],
        presentStaffIds: [staff.id],
        slotEntries: {
          'slot-lunch': [
            {
              id: 'c-lunch',
              symbols: [{ symbolId: 'sym-lunch', role: 'primary' }],
              staffIds: [],
              clientIds: [],
            },
          ],
          'slot-afternoon': [
            {
              id: 'c-after-ben',
              symbols: [{ symbolId: 'sym-games', role: 'primary' }],
              staffIds: [staff.id],
              clientIds: [ben.id],
            },
          ],
        },
        specialAppointments: [
          {
            id: 'appt-anna-full',
            symbols: [{ symbolId: 'sym-doctor', role: 'primary' }],
            staffIds: [],
            clientIds: [anna.id],
            startTime: '14:00',
            endTime: '16:00',
            label: 'AnnaFull',
          },
          {
            id: 'appt-ben-full',
            symbols: [{ symbolId: 'sym-doctor', role: 'primary' }],
            staffIds: [],
            clientIds: [ben.id],
            startTime: '12:30',
            endTime: '13:30',
            label: 'BenFullLunch',
          },
        ],
      },
    });

    const mixedComp: ComposableViewSpec = ComposableViewSpecSchema.parse({
      canvasLayout: 'split_horizontal',
      blocks: [
        {
          id: 'b-all',
          zone: 'main',
          kind: 'slot_cards',
          filter: {
            sections: ['chronology'],
            slotTypes: ['meal'],
            entryKinds: ['meals'],
            clientScope: 'all_clients',
          },
        },
        {
          id: 'b-target',
          zone: 'secondary',
          kind: 'schedule_window',
          filter: {
            sections: ['chronology'],
            clientScope: 'display_target',
            entryKinds: ['meals', 'activities', 'appointments'],
          },
        },
      ],
    });

    const dispMixed = (
      await app.inject({
        method: 'POST',
        url: '/api/displays',
        payload: {
          name: 'MixedTarget',
          language: 'de',
          viewType: 'custom_sections',
          targetClientId: anna.id,
          viewConfig: { composition: mixedComp },
        },
      })
    ).json() as Display;

    const payload = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${dispMixed.id}/render?date=2026-12-20`,
      })
    ).json() as Extract<DisplayRenderPayload, { mode: 'structured' }>;

    const eff = resolveEffectiveViewComposition(
      payload.view.viewType,
      payload.view.config
    );
    const targetSel = selectBlockContent(eff.blocks[1], payload, 10 * 60);

    // 1. Anna's full-slot appointment in slot-afternoon must NOT be dropped when Ben has a regular group card
    const afternoon = targetSel.slots.find((s) => s.slot.id === 'slot-afternoon')!;
    expect(
      afternoon.cards.some(
        (c) => c.isSpecialAppointment && c.label === 'AnnaFull'
      )
    ).toBe(true);

    // 2. Ben's full-slot appointment during lunch must NOT leak into Anna's display_target block
    const lunch = targetSel.slots.find((s) => s.slot.id === 'slot-lunch')!;
    expect(
      lunch.cards.some(
        (c) => c.isSpecialAppointment && c.label === 'BenFullLunch'
      )
    ).toBe(false);
  });
});
