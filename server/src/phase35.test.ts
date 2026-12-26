import { buildWizardSteps, type BootstrapPayload } from '@plan-e/shared';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import {
  DEFAULT_CLIENT_DISPLAY_ID,
  DEFAULT_CLIENT_VIEW_ID,
  DEFAULT_DISPLAY_ID,
  DEFAULT_FOCUS_DISPLAY_ID,
  DEFAULT_FOCUS_VIEW_ID,
  DEFAULT_TEMPLATE_ID,
  DEFAULT_VIEW_ID,
} from './db/bootstrap.js';
import { seedRandomPeople } from './scripts/seedPeople.js';
import { findSymbolReferences } from './services/symbolService.js';
import { seedTestSymbolLibrary } from './testHelpers.js';

describe('Phase 3.5 Parameterized Views & Display Routing', () => {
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
    seedTestSymbolLibrary(res.dbCtx.db);
    appsToClose.push(() => res.app.close());
    return res;
  }

  it('bootstraps 3 displays, 3 client-agnostic views, and fixed breakfast/teatime', async () => {
    const { app } = await createTestApp();

    const boot = (await app.inject({ method: 'GET', url: '/api/bootstrap' })).json() as BootstrapPayload;
    expect(boot.displays.map((d) => d.id)).toEqual([
      DEFAULT_DISPLAY_ID,
      DEFAULT_CLIENT_DISPLAY_ID,
      DEFAULT_FOCUS_DISPLAY_ID,
    ]);
    const tplViews = boot.views.filter((v) => v.templateId === DEFAULT_TEMPLATE_ID);
    expect(tplViews.map((v) => v.id)).toEqual([
      DEFAULT_VIEW_ID,
      DEFAULT_CLIENT_VIEW_ID,
      DEFAULT_FOCUS_VIEW_ID,
    ]);

    const groupView = tplViews.find((v) => v.id === DEFAULT_VIEW_ID)!;
    expect(groupView.config.chronologyWindowMode).toBe('current_and_next');
    expect(groupView.config.layoutMode).toBe('tv_landscape');

    const clientView = tplViews.find((v) => v.id === DEFAULT_CLIENT_VIEW_ID)!;
    expect(clientView.viewType).toBe('single_client');
    expect(clientView.config.chronologyWindowMode).toBe('full');
    expect(clientView.config.layoutMode).toBe('tablet_portrait');

    expect(boot.displayAssignments).toHaveLength(3);
    const tpl = boot.templates.find((t) => t.id === DEFAULT_TEMPLATE_ID)!;
    const morning = tpl.slots.find((s) => s.id === 'slot-morning')!;
    const teatime = tpl.slots.find((s) => s.id === 'slot-teatime')!;

    expect(morning.fillMode).toBe('fixed');
    expect(teatime.fillMode).toBe('fixed');

    // Wizard skips fixed breakfast & teatime
    const wizardSteps = buildWizardSteps(boot.templates, tpl);
    const slotStepIds = wizardSteps
      .filter((s) => s.kind === 'slot')
      .map((s) => (s.kind === 'slot' ? s.slot.id : ''));
    expect(slotStepIds).not.toContain('slot-morning');
    expect(slotStepIds).not.toContain('slot-teatime');
    expect(slotStepIds).toContain('slot-lunch');
  });

  it('assigns target client on disp-2, enforces validation & DSGVO cleanup, and auto-binds in seedRandomPeople', async () => {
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
      payload: { targetClientId: client.id },
    });
    expect(assigned.statusCode).toBe(200);
    expect(assigned.json().targetClientId).toBe(client.id);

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

  it('projects single_client view with missing/absent states, other-clients-only, Dein Dienst, Freie Zeit, and endsDay', async () => {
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

    // Empty info cards (unconfigured Tagesinfo) project cards: [] instead of ghost boxes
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

  it('guards symbol deletion with 409 Conflict when referenced by a template slot or active plan', async () => {
    const { app, dbCtx, templateFileStore } = await createTestApp();

    const builtinRefs = findSymbolReferences(
      dbCtx,
      templateFileStore,
      'sym-breakfast',
      '2026-11-29'
    );
    expect(builtinRefs.some((r) => r.kind === 'template_slot')).toBe(true);

    const libRes = await app.inject({
      method: 'POST',
      url: '/api/libraries',
      payload: { name: 'Custom Slots', description: '' },
    });
    const lib = libRes.json();

    const boundary = '----PlanEBoundary35';
    const svgBody = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>'
    );
    const multipartPayload = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="label"\r\n\r\nExtra Info\r\n`
      ),
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="category"\r\n\r\nactivities\r\n`
      ),
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="libraryId"\r\n\r\n${lib.id}\r\n`
      ),
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="step.svg"\r\nContent-Type: image/svg+xml\r\n\r\n`
      ),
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
        slotEntries: {
          'slot-day-info': [
            {
              id: 'c-custom',
              symbols: [{ symbolId: customSym.id, role: 'primary' }],
              staffIds: [],
              clientIds: [],
            },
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

    // Attach customSym directly to a template slot -> template_slot 409 guard triggers too
    const boot = (await app.inject({ method: 'GET', url: '/api/bootstrap' })).json() as BootstrapPayload;
    const basicTpl = boot.templates.find((t) => t.id === DEFAULT_TEMPLATE_ID)!;
    await app.inject({
      method: 'PUT',
      url: `/api/templates/${DEFAULT_TEMPLATE_ID}`,
      payload: {
        name: basicTpl.name,
        description: basicTpl.description,
        enableSpecialAppointments: basicTpl.enableSpecialAppointments,
        slots: basicTpl.slots.map((s) =>
          s.id === 'slot-day-info' ? { ...s, fixedSymbolId: customSym.id } : s
        ),
      },
    });

    const refBoth = await app.inject({
      method: 'DELETE',
      url: `/api/symbols/${customSym.id}`,
    });
    expect(refBoth.statusCode).toBe(409);
    expect(
      refBoth.json().references.some((r: { kind: string }) => r.kind === 'template_slot')
    ).toBe(true);
  });
});
