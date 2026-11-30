import { buildWizardSteps, type BootstrapPayload } from '@plan-e/shared';
import { eq } from 'drizzle-orm';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import {
  DEFAULT_CLIENT_DISPLAY_ID,
  DEFAULT_CLIENT_VIEW_ID,
  DEFAULT_DISPLAY_ID,
  DEFAULT_FOCUS_DISPLAY_ID,
  DEFAULT_TEMPLATE_ID,
  DEFAULT_VIEW_ID,
} from './db/bootstrap.js';
import { templateSlotsTable } from './db/schema.js';
import { seedRandomPeople } from './scripts/seedPeople.js';
import { findSymbolReferences } from './services/symbolService.js';

describe('Phase 3.5 Parameterized Views, Sub-Steps & Display Routing', () => {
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
      uploadsDir: path.join(os.tmpdir(), `plan-e-p35-${Date.now()}-${Math.random()}`),
      logger: false,
    });
    appsToClose.push(() => res.app.close());
    return res;
  }

  it('bootstraps 3 displays, 2 views, fixed breakfast/teatime, lunch sub-steps, and new SVG icons', async () => {
    const { app } = await createTestApp();

    const boot = (await app.inject({ method: 'GET', url: '/api/bootstrap' })).json() as BootstrapPayload;
    expect(boot.displays.map((d) => d.id)).toEqual([
      DEFAULT_DISPLAY_ID,
      DEFAULT_CLIENT_DISPLAY_ID,
      DEFAULT_FOCUS_DISPLAY_ID,
    ]);
    expect(boot.views.map((v) => v.id)).toEqual([
      DEFAULT_VIEW_ID,
      DEFAULT_CLIENT_VIEW_ID,
    ]);

    const groupView = boot.views.find((v) => v.id === DEFAULT_VIEW_ID)!;
    expect(groupView.config.chronologyWindowMode).toBe('current_and_next');
    expect(groupView.config.showSubSteps).toBe(false);
    expect(groupView.config.layoutMode).toBe('tv_landscape');

    const clientView = boot.views.find((v) => v.id === DEFAULT_CLIENT_VIEW_ID)!;
    expect(clientView.viewType).toBe('single_client');
    expect(clientView.config.chronologyWindowMode).toBe('full');
    expect(clientView.config.showSubSteps).toBe(true);
    expect(clientView.config.layoutMode).toBe('tablet_portrait');

    expect(boot.displayAssignments).toHaveLength(2);
    const tpl = boot.templates.find((t) => t.id === DEFAULT_TEMPLATE_ID)!;
    const morning = tpl.slots.find((s) => s.id === 'slot-morning')!;
    const teatime = tpl.slots.find((s) => s.id === 'slot-teatime')!;
    const lunch = tpl.slots.find((s) => s.id === 'slot-lunch')!;

    expect(morning.fillMode).toBe('fixed');
    expect(teatime.fillMode).toBe('fixed');
    expect(lunch.subSteps).toHaveLength(4);
    expect(lunch.subSteps?.map((s) => s.label)).toEqual([
      'Hände waschen',
      'Tisch decken',
      'Beten',
      'Essen',
    ]);
    expect(lunch.subSteps?.[3]?.attachDailyFood).toBe(true);

    // Wizard skips fixed breakfast & teatime
    const wizardSteps = buildWizardSteps(boot.templates, tpl);
    const slotStepIds = wizardSteps
      .filter((s) => s.kind === 'slot')
      .map((s) => (s.kind === 'slot' ? s.slot.id : ''));
    expect(slotStepIds).not.toContain('slot-morning');
    expect(slotStepIds).not.toContain('slot-teatime');
    expect(slotStepIds).toContain('slot-lunch');

    // Built-in SVG icons serve cleanly
    for (const slug of ['wash-hands', 'set-table', 'pray', 'eat-meal']) {
      const svgRes = await app.inject({ method: 'GET', url: `/media/builtin/${slug}.svg` });
      expect(svgRes.statusCode).toBe(200);
      expect(svgRes.headers['content-type']).toContain('image/svg+xml');
    }
  });

  it('assigns target client & showSubStepsOverride on disp-2, enforces validation & DSGVO cleanup, and auto-binds in seedRandomPeople', async () => {
    const { app, dbCtx } = await createTestApp();

    const staff = (
      await app.inject({
        method: 'POST',
        url: '/api/people',
        payload: { name: 'Sabine', role: 'staff' },
      })
    ).json();
    const client = (
      await app.inject({
        method: 'POST',
        url: '/api/people',
        payload: { name: 'Lukas', role: 'client' },
      })
    ).json();

    // Rejects unknown display or assigning staff as targetClientId
    const missingDisp = await app.inject({
      method: 'PUT',
      url: '/api/displays/disp-nope/assignment',
      payload: { targetClientId: client.id },
    });
    expect(missingDisp.statusCode).toBe(404);

    const invalidRole = await app.inject({
      method: 'PUT',
      url: `/api/displays/${DEFAULT_CLIENT_DISPLAY_ID}/assignment`,
      payload: { targetClientId: staff.id },
    });
    expect(invalidRole.statusCode).toBe(400);

    const assigned = await app.inject({
      method: 'PUT',
      url: `/api/displays/${DEFAULT_CLIENT_DISPLAY_ID}/assignment`,
      payload: { targetClientId: client.id, showSubStepsOverride: false },
    });
    expect(assigned.statusCode).toBe(200);
    expect(assigned.json().targetClientId).toBe(client.id);
    expect(assigned.json().showSubStepsOverride).toBe(false);

    // DSGVO delete clears targetClientId back to null
    const delRes = await app.inject({
      method: 'DELETE',
      url: `/api/people/${client.id}`,
    });
    expect(delRes.statusCode).toBe(204);

    const bootAfterDel = (await app.inject({ method: 'GET', url: '/api/bootstrap' })).json() as BootstrapPayload;
    const disp2Assign = bootAfterDel.displayAssignments.find(
      (a) => a.displayId === DEFAULT_CLIENT_DISPLAY_ID
    );
    expect(disp2Assign?.targetClientId).toBeNull();

    // seedRandomPeople auto-binds disp-2 to the first seeded client
    const seeded = await seedRandomPeople(dbCtx, {
      staffCount: 2,
      clientCount: 3,
      reset: true,
    });
    const bootAfterSeed = (await app.inject({ method: 'GET', url: '/api/bootstrap' })).json() as BootstrapPayload;
    const seededAssign = bootAfterSeed.displayAssignments.find(
      (a) => a.displayId === DEFAULT_CLIENT_DISPLAY_ID
    );
    expect(seededAssign?.targetClientId).toBe(seeded.createdClients[0].id);
  });

  it('projects single_client view with missing/absent states, other-clients-only, Dein Dienst, Freie Zeit, endsDay, and daily subStep overrides', async () => {
    const { app } = await createTestApp();

    const makePerson = async (name: string, role: 'staff' | 'client') =>
      (
        await app.inject({
          method: 'POST',
          url: '/api/people',
          payload: { name, role },
        })
      ).json();

    const staff1 = await makePerson('Markus', 'staff');
    const anna = await makePerson('Anna', 'client');
    const ben = await makePerson('Ben', 'client');
    const clara = await makePerson('Clara', 'client');

    // Save a plan first before assigning a client to disp-2 -> targetClientMissing
    await app.inject({
      method: 'PUT',
      url: '/api/plans/2026-11-29',
      payload: {
        templateId: DEFAULT_TEMPLATE_ID,
        presentClientIds: [anna.id, ben.id], // clara is absent
        presentStaffIds: [staff1.id],
        slotEntries: {
          'slot-forenoon': [
            {
              id: 'c-fore-1',
              symbols: [{ symbolId: 'sym-walk', role: 'primary' }],
              staffIds: [staff1.id],
              clientIds: [anna.id, ben.id],
            },
          ],
          'slot-lunch': [
            {
              id: 'c-lunch-1',
              symbols: [
                { symbolId: 'sym-lunch', role: 'primary' },
                { symbolId: 'sym-food-pasta', role: 'food' },
              ],
              staffIds: [],
              clientIds: [],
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
              id: 'c-duty-1',
              symbols: [{ symbolId: 'sym-kitchen-duty', role: 'primary' }],
              staffIds: [],
              clientIds: [ben.id],
            },
          ],
          'slot-day-info': [
            {
              id: 'c-info-1',
              symbols: [{ symbolId: 'sym-rest', role: 'primary' }],
              staffIds: [],
              clientIds: [],
              label: 'Sonniger Tag',
            },
          ],
        },
        specialAppointments: [
          {
            id: 'appt-end',
            symbols: [{ symbolId: 'sym-physio', role: 'primary' }],
            staffIds: [],
            clientIds: [anna.id],
            startTime: '15:00',
            label: 'Abholung',
            endsDay: true,
          },
        ],
        slotSubStepOverrides: {
          'slot-lunch': [
            { id: 'sub-lunch-wash', symbolId: 'sym-wash-hands', label: 'Hände waschen', targetClientIds: [], enabled: false },
            { id: 'sub-lunch-table', symbolId: 'sym-set-table', label: 'Tisch decken', targetClientIds: [ben.id], enabled: true },
            { id: 'sub-lunch-pray', symbolId: 'sym-pray', label: 'Beten', targetClientIds: [], enabled: true },
            { id: 'sub-lunch-eat', symbolId: 'sym-eat-meal', label: 'Ruhig essen', durationLabel: '15 Min.', attachDailyFood: true, targetClientIds: [], enabled: true },
          ],
        },
      },
    });

    // 1. Missing target client
    const missingRender = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${DEFAULT_CLIENT_DISPLAY_ID}/render?date=2026-11-29`,
      })
    ).json();
    expect(missingRender.targetClientMissing).toBe(true);

    // 2. Absent target client (Clara)
    await app.inject({
      method: 'PUT',
      url: `/api/displays/${DEFAULT_CLIENT_DISPLAY_ID}/assignment`,
      payload: { targetClientId: clara.id },
    });
    const absentRender = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${DEFAULT_CLIENT_DISPLAY_ID}/render?date=2026-11-29`,
      })
    ).json();
    expect(absentRender.targetClientAbsent).toBe(true);
    expect(absentRender.targetClient.id).toBe(clara.id);

    // 3. Present target client (Anna)
    await app.inject({
      method: 'PUT',
      url: `/api/displays/${DEFAULT_CLIENT_DISPLAY_ID}/assignment`,
      payload: { targetClientId: anna.id },
    });
    const annaRender = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${DEFAULT_CLIENT_DISPLAY_ID}/render?date=2026-11-29`,
      })
    ).json();

    expect(annaRender.targetClientMissing).toBe(false);
    expect(annaRender.targetClientAbsent).toBe(false);
    expect(annaRender.effectiveShowSubSteps).toBe(true);

    const slotIds = annaRender.slots.map((s: { slot: { id: string } }) => s.slot.id);
    // Breakfast (fixed) & Forenoon & Lunch & Afternoon (Freie Zeit) & Day Info are present;
    // Duty (only Ben) is omitted; Tea-time (16:00) is hidden by Anna's endsDay at 15:00!
    expect(slotIds).toContain('slot-morning');
    expect(slotIds).toContain('slot-forenoon');
    expect(slotIds).toContain('slot-lunch');
    expect(slotIds).toContain('slot-afternoon');
    expect(slotIds).toContain('slot-day-info');
    expect(slotIds).not.toContain('slot-duty-kitchen');
    expect(slotIds).not.toContain('slot-teatime');

    // Forenoon shows only Ben (other client), never Anna herself
    const forenoon = annaRender.slots.find(
      (s: { slot: { id: string } }) => s.slot.id === 'slot-forenoon'
    );
    expect(forenoon.cards[0].clients.map((c: { person: { id: string } }) => c.person.id)).toEqual([
      ben.id,
    ]);

    // Afternoon is unassigned for Anna -> isFreeTime: true
    const afternoon = annaRender.slots.find(
      (s: { slot: { id: string } }) => s.slot.id === 'slot-afternoon'
    );
    expect(afternoon.isFreeTime).toBe(true);
    expect(afternoon.cards).toHaveLength(0);

    // Lunch sub-steps reflect daily override + targetClientIds filter (wash disabled, table Ben-only -> Anna sees pray + eat)
    const lunch = annaRender.slots.find(
      (s: { slot: { id: string } }) => s.slot.id === 'slot-lunch'
    );
    expect(lunch.subSteps.map((st: { label: string }) => st.label)).toEqual([
      'Beten',
      'Ruhig essen',
    ]);
    expect(lunch.subSteps[1].durationLabel).toBe('15 Min.');
    expect(lunch.subSteps[1].attachDailyFood).toBe(true);

    // Lunch Room TV view (disp-1) keeps showSubSteps: false
    const tvRender = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${DEFAULT_DISPLAY_ID}/render?date=2026-11-29`,
      })
    ).json();
    expect(tvRender.effectiveShowSubSteps).toBe(false);
    const tvLunch = tvRender.slots.find(
      (s: { slot: { id: string } }) => s.slot.id === 'slot-lunch'
    );
    expect(tvLunch.subSteps).toEqual([]);

    // Empty simple_symbol cards (unconfigured Tagesinfo) project cards: [] instead of ghost boxes
    await app.inject({
      method: 'PUT',
      url: '/api/plans/2026-11-30',
      payload: {
        templateId: DEFAULT_TEMPLATE_ID,
        presentClientIds: [anna.id],
        presentStaffIds: [staff1.id],
        slotEntries: {
          'slot-day-info': [
            { id: 'c-empty-info', symbols: [], staffIds: [], clientIds: [] },
          ],
        },
      },
    });
    const emptyInfoTv = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${DEFAULT_DISPLAY_ID}/render?date=2026-11-30`,
      })
    ).json();
    const emptyTvInfoSlot = emptyInfoTv.slots.find(
      (s: { slot: { id: string } }) => s.slot.id === 'slot-day-info'
    );
    expect(emptyTvInfoSlot.cards).toEqual([]);
  });

  it('guards sub-step symbol deletion with 409 Conflict when referenced by a template or active plan override', async () => {
    const { app, dbCtx } = await createTestApp();

    // findSymbolReferences detects built-in sub-step reference on template slot
    const builtinRefs = findSymbolReferences(dbCtx, 'sym-wash-hands', '2026-11-29');
    expect(builtinRefs.some((r) => r.kind === 'template_slot')).toBe(true);

    // Create a custom symbol and reference it in today's slotSubStepOverrides
    const libRes = await app.inject({
      method: 'POST',
      url: '/api/libraries',
      payload: { name: 'Custom SubSteps', description: '' },
    });
    const lib = libRes.json();

    const boundary = '----PlanEBoundary35';
    const svgBody = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>');
    const multipartPayload = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="label"\r\n\r\nExtra Schritt\r\n`),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="category"\r\n\r\nhygiene\r\n`),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="libraryId"\r\n\r\n${lib.id}\r\n`),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="step.svg"\r\nContent-Type: image/svg+xml\r\n\r\n`),
      svgBody,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);

    const symRes = await app.inject({
      method: 'POST',
      url: '/api/symbols',
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: multipartPayload,
    });
    expect(symRes.statusCode).toBe(201);
    const customSym = symRes.json();

    await app.inject({
      method: 'PUT',
      url: '/api/plans/2099-12-31',
      payload: {
        templateId: DEFAULT_TEMPLATE_ID,
        presentClientIds: [],
        presentStaffIds: [],
        slotEntries: {},
        slotSubStepOverrides: {
          'slot-lunch': [
            { id: 'sub-custom', symbolId: customSym.id, label: 'Extra', targetClientIds: [], enabled: true },
          ],
        },
      },
    });

    const refPlan = await app.inject({
      method: 'DELETE',
      url: `/api/symbols/${customSym.id}`,
    });
    expect(refPlan.statusCode).toBe(409);
    expect(refPlan.json().code).toBe('SYMBOL_IN_USE');
    expect(refPlan.json().references.some((r: { kind: string }) => r.kind === 'daily_plan')).toBe(
      true
    );

    // Also attach customSym to slot-lunch subStepsJson and verify template_slot 409 guard
    dbCtx.db
      .update(templateSlotsTable)
      .set({
        subStepsJson: JSON.stringify([
          { id: 'sub-tpl-custom', symbolId: customSym.id, label: 'Extra', targetClientIds: [] },
        ]),
      })
      .where(eq(templateSlotsTable.id, 'slot-lunch'))
      .run();

    const refBoth = await app.inject({
      method: 'DELETE',
      url: `/api/symbols/${customSym.id}`,
    });
    expect(refBoth.statusCode).toBe(409);
    expect(refBoth.json().references.some((r: { kind: string }) => r.kind === 'template_slot')).toBe(
      true
    );
  });
});
