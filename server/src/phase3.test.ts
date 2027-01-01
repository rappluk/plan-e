import { eq } from 'drizzle-orm';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import {
  DEFAULT_DISPLAY_ID,
  DEFAULT_DUTY_ID,
  DEFAULT_TEMPLATE_ID,
} from './db/bootstrap.js';
import { dutyAssignmentsTable } from './db/schema.js';
import { seedTestSymbolLibrary } from './testHelpers.js';

describe('Phase 3 All Slot Types, Chronology-Integrated Appointments & Group Duties', () => {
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
      uploadsDir: path.join(os.tmpdir(), `plan-e-p3-${Date.now()}-${Math.random()}`),
      logger: false,
    });
    seedTestSymbolLibrary(res.dbCtx.db);
    appsToClose.push(() => res.app.close());
    return res;
  }

  it('bootstraps default duty and upgraded tpl-basic slots, and guards duty deletion with 409', async () => {
    const { app } = await createTestApp();

    const boot = (await app.inject({ method: 'GET', url: '/api/bootstrap' })).json();
    expect(boot.duties).toHaveLength(1);
    expect(boot.duties[0].id).toBe(DEFAULT_DUTY_ID);
    expect(boot.duties[0].name).toBe('Küchendienst');

    const tpl = boot.templates.find((t: { id: string }) => t.id === DEFAULT_TEMPLATE_ID);
    expect(tpl.enableSpecialAppointments).toBe(true);
    const byId = new Map<
      string,
      { slotType: string; dutyId: string | null; allowAlternative: boolean }
    >(
      tpl.slots.map(
        (s: { id: string; slotType: string; dutyId: string | null; allowAlternative: boolean }) => [
          s.id,
          s,
        ]
      )
    );
    expect(byId.get('slot-forenoon')?.slotType).toBe('activity');
    expect(byId.get('slot-forenoon')?.allowAlternative).toBe(false);
    expect(byId.get('slot-afternoon')?.slotType).toBe('activity');
    expect(byId.get('slot-afternoon')?.allowAlternative).toBe(true);
    expect(byId.get('slot-duty-kitchen')?.slotType).toBe('duty');
    expect(byId.get('slot-duty-kitchen')?.dutyId).toBe(DEFAULT_DUTY_ID);
    expect(byId.get('slot-day-info')?.slotType).toBe('info');

    // Deleting referenced default duty returns 409 DUTY_IN_USE
    const delDefault = await app.inject({
      method: 'DELETE',
      url: `/api/duties/${DEFAULT_DUTY_ID}`,
    });
    expect(delDefault.statusCode).toBe(409);
    expect(delDefault.json().code).toBe('DUTY_IN_USE');

    // Create, update, and cleanly delete an unattached custom duty
    const created = await app.inject({
      method: 'POST',
      url: '/api/duties',
      payload: {
        name: 'Blumendienst',
        symbolId: 'sym-walk',
        assigneeCount: 2,
        excludedClientIds: [],
      },
    });
    expect(created.statusCode).toBe(201);
    const customDuty = created.json();
    expect(customDuty.assigneeCount).toBe(2);

    const updated = await app.inject({
      method: 'PUT',
      url: `/api/duties/${customDuty.id}`,
      payload: { assigneeCount: 3 },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().assigneeCount).toBe(3);

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/api/duties/${customDuty.id}`,
    });
    expect(deleted.statusCode).toBe(204);
  });

  it('auto-assigns multi-client duties by longest_since and random while respecting exclusions and shortfall', async () => {
    const { app, dbCtx } = await createTestApp();

    const makeClient = async (name: string) =>
      (
        await app.inject({
          method: 'POST',
          url: '/api/people',
          payload: { name, role: 'client' },
        })
      ).json();

    const anna = await makeClient('Anna');
    const ben = await makeClient('Ben');
    const clara = await makeClient('Clara');
    const dora = await makeClient('Dora');

    // Configure default duty for 2 assignees and exclude Dora
    await app.inject({
      method: 'PUT',
      url: `/api/duties/${DEFAULT_DUTY_ID}`,
      payload: { assigneeCount: 2, excludedClientIds: [dora.id] },
    });

    // Seed history strictly before 2026-11-29:
    // Ben did it on 2026-11-28 (most recent), Anna on 2026-11-25, Clara never did it.
    dbCtx.db
      .insert(dutyAssignmentsTable)
      .values([
        { id: 'h-1', date: '2026-11-25', dutyId: DEFAULT_DUTY_ID, clientId: anna.id },
        { id: 'h-2', date: '2026-11-28', dutyId: DEFAULT_DUTY_ID, clientId: ben.id },
        // Same-day assignment for Clara should be ignored when auto-assigning 2026-11-29
        { id: 'h-today', date: '2026-11-29', dutyId: DEFAULT_DUTY_ID, clientId: clara.id },
      ])
      .run();

    const longestRes = await app.inject({
      method: 'POST',
      url: `/api/duties/${DEFAULT_DUTY_ID}/auto-assign`,
      payload: {
        date: '2026-11-29',
        presentClientIds: [anna.id, ben.id, clara.id, dora.id],
        mode: 'longest_since',
      },
    });
    expect(longestRes.statusCode).toBe(200);
    const longest = longestRes.json();
    // Clara (never < 2026-11-29) and Anna (2026-11-25) beat Ben (2026-11-28); Dora excluded
    expect(longest.assignedClientIds).toEqual([clara.id, anna.id]);
    expect(longest.shortfall).toBe(false);
    expect(longest.lastAssignedByClientId[ben.id]).toBe('2026-11-28');
    expect(longest.lastAssignedByClientId[clara.id]).toBeNull();

    // Random mode also respects exclusions and capacity
    const randomRes = await app.inject({
      method: 'POST',
      url: `/api/duties/${DEFAULT_DUTY_ID}/auto-assign`,
      payload: {
        date: '2026-11-29',
        presentClientIds: [anna.id, ben.id, clara.id, dora.id],
        mode: 'random',
      },
    });
    expect(randomRes.statusCode).toBe(200);
    const randomBody = randomRes.json();
    expect(randomBody.assignedClientIds).toHaveLength(2);
    expect(randomBody.assignedClientIds).not.toContain(dora.id);

    // Shortfall when only 1 eligible client is present for capacity 2
    const shortfallRes = await app.inject({
      method: 'POST',
      url: `/api/duties/${DEFAULT_DUTY_ID}/auto-assign`,
      payload: {
        date: '2026-11-29',
        presentClientIds: [anna.id, dora.id],
        mode: 'longest_since',
      },
    });
    expect(shortfallRes.statusCode).toBe(200);
    const shortfallBody = shortfallRes.json();
    expect(shortfallBody.assignedClientIds).toEqual([anna.id]);
    expect(shortfallBody.shortfall).toBe(true);
  });

  it('syncs duty_assignments idempotently on repeated plan saves and scrubs DSGVO deletions', async () => {
    const { app, dbCtx } = await createTestApp();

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
      url: `/api/duties/${DEFAULT_DUTY_ID}`,
      payload: { excludedClientIds: [ben.id] },
    });

    const saveFor = async (clientIds: string[]) =>
      app.inject({
        method: 'PUT',
        url: '/api/plans/2026-11-29',
        payload: {
          templateId: DEFAULT_TEMPLATE_ID,
          presentClientIds: [anna.id, ben.id],
          presentStaffIds: [],
          slotEntries: {
            'slot-duty-kitchen': [
              {
                id: 'duty-card-1',
                symbols: [{ symbolId: 'sym-kitchen-duty', role: 'primary' }],
                staffIds: [],
                clientIds,
              },
            ],
          },
        },
      });

    expect((await saveFor([anna.id])).statusCode).toBe(200);
    expect((await saveFor([anna.id])).statusCode).toBe(200);

    let rows = dbCtx.db
      .select()
      .from(dutyAssignmentsTable)
      .where(eq(dutyAssignmentsTable.date, '2026-11-29'))
      .all();
    expect(rows.map((r) => r.clientId)).toEqual([anna.id]);

    // Update same day to Ben instead of Anna -> replaces Anna cleanly
    expect((await saveFor([ben.id])).statusCode).toBe(200);
    rows = dbCtx.db
      .select()
      .from(dutyAssignmentsTable)
      .where(eq(dutyAssignmentsTable.date, '2026-11-29'))
      .all();
    expect(rows.map((r) => r.clientId)).toEqual([ben.id]);

    // DSGVO delete Ben -> scrubs both duty_assignments and excludedClientIds
    const delBen = await app.inject({ method: 'DELETE', url: `/api/people/${ben.id}` });
    expect(delBen.statusCode).toBe(204);

    rows = dbCtx.db
      .select()
      .from(dutyAssignmentsTable)
      .where(eq(dutyAssignmentsTable.date, '2026-11-29'))
      .all();
    expect(rows).toEqual([]);

    const duties = (await app.inject({ method: 'GET', url: '/api/duties' })).json();
    expect(duties[0].excludedClientIds).toEqual([]);
  });

  it('projects activity with allowAlternative, partial/full/between-slot appointments, duties, and info slots', async () => {
    const { app } = await createTestApp();

    const makePerson = async (name: string, role: 'client' | 'staff') =>
      (
        await app.inject({
          method: 'POST',
          url: '/api/people',
          payload: { name, role },
        })
      ).json();

    const markus = await makePerson('Markus', 'staff');
    const anna = await makePerson('Anna', 'client');
    const ben = await makePerson('Ben', 'client');
    const clara = await makePerson('Clara', 'client');

    const saveRes = await app.inject({
      method: 'PUT',
      url: '/api/plans/2026-11-29',
      payload: {
        templateId: DEFAULT_TEMPLATE_ID,
        presentClientIds: [anna.id, ben.id, clara.id],
        presentStaffIds: [markus.id],
        slotEntries: {
          'slot-forenoon': [
            {
              id: 'g-forenoon',
              symbols: [{ symbolId: 'sym-crafts', role: 'primary' }],
              staffIds: [markus.id],
              clientIds: [anna.id],
            },
          ],
          'slot-afternoon': [
            {
              id: 'g-afternoon',
              symbols: [
                { symbolId: 'sym-walk', role: 'primary' },
                { symbolId: 'sym-games', role: 'alternative' },
              ],
              staffIds: [markus.id],
              clientIds: [anna.id, ben.id],
            },
          ],
          'slot-duty-kitchen': [
            {
              id: 'duty-1',
              symbols: [{ symbolId: 'sym-kitchen-duty', role: 'primary' }],
              staffIds: [],
              clientIds: [clara.id],
            },
          ],
          'slot-day-info': [
            {
              id: 'info-1',
              symbols: [{ symbolId: 'sym-music', role: 'primary' }],
              staffIds: [],
              clientIds: [],
              label: 'Heute Chorprobe im Saal',
            },
          ],
        },
        specialAppointments: [
          {
            id: 'appt-partial',
            symbols: [{ symbolId: 'sym-brush-teeth', role: 'primary' }],
            staffIds: [],
            clientIds: [anna.id],
            startTime: '14:45',
            endTime: '14:55',
            label: 'Zähneputzen',
          },
          {
            id: 'appt-full',
            symbols: [{ symbolId: 'sym-physio', role: 'primary' }],
            staffIds: [],
            clientIds: [clara.id],
            startTime: '10:00',
            endTime: '12:00',
            label: 'Physiotherapie',
          },
          {
            id: 'appt-between',
            symbols: [{ symbolId: 'sym-rest', role: 'primary' }],
            staffIds: [],
            clientIds: [ben.id],
            startTime: '13:35',
            endTime: '13:55',
            label: 'Abholung',
          },
          {
            id: 'appt-unassigned-partial',
            symbols: [{ symbolId: 'sym-physio', role: 'primary' }],
            staffIds: [],
            clientIds: [clara.id],
            startTime: '15:00',
            endTime: '15:30',
            label: 'Arztbesuch',
          },
        ],
      },
    });
    expect(saveRes.statusCode).toBe(200);

    const payload = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${DEFAULT_DISPLAY_ID}/render?date=2026-11-29`,
      })
    ).json();

    // 1. Forenoon has regular card + full-slot appointment as staff-less special card
    const forenoon = payload.slots.find(
      (s: { slot: { id: string } }) => s.slot.id === 'slot-forenoon'
    );
    expect(forenoon.cards).toHaveLength(2);
    expect(forenoon.cards[1].isSpecialAppointment).toBe(true);
    expect(forenoon.cards[1].staff).toEqual([]);
    expect(forenoon.cards[1].clients[0].person.id).toBe(clara.id);

    // 2. Afternoon has primary + alternative side-by-side, embedded partial for Anna, and unembedded partial for Clara
    const afternoon = payload.slots.find(
      (s: { slot: { id: string } }) => s.slot.id === 'slot-afternoon'
    );
    expect(afternoon.cards[0].symbols.map((s: { role: string }) => s.role)).toEqual([
      'primary',
      'alternative',
    ]);
    const annaMember = afternoon.cards[0].clients.find(
      (c: { person: { id: string } }) => c.person.id === anna.id
    );
    expect(annaMember.embeddedAppointments).toHaveLength(1);
    expect(annaMember.embeddedAppointments[0].id).toBe('appt-partial');

    expect(afternoon.cards).toHaveLength(2);
    expect(afternoon.cards[1].isSpecialAppointment).toBe(true);
    expect(afternoon.cards[1].clients[0].person.id).toBe(clara.id);

    // 3. Duty & Simple Symbol in plan_info
    const dutySlot = payload.slots.find(
      (s: { slot: { id: string } }) => s.slot.id === 'slot-duty-kitchen'
    );
    expect(dutySlot.cards[0].staff).toEqual([]);
    expect(dutySlot.cards[0].clients[0].person.id).toBe(clara.id);

    const infoSlot = payload.slots.find(
      (s: { slot: { id: string } }) => s.slot.id === 'slot-day-info'
    );
    expect(infoSlot.cards[0].label).toBe('Heute Chorprobe im Saal');
    expect(infoSlot.cards[0].staff).toEqual([]);
    expect(infoSlot.cards[0].clients).toEqual([]);

    // 4. Special appointments sorted chronologically
    expect(payload.specialAppointments.map((a: { id: string }) => a.id)).toEqual([
      'appt-full',
      'appt-between',
      'appt-partial',
      'appt-unassigned-partial',
    ]);
  });

  it('excludes clients with endsDay appointments from projected timed slots at or after startTime', async () => {
    const { app } = await createTestApp();

    const makeClient = async (name: string) =>
      (
        await app.inject({
          method: 'POST',
          url: '/api/people',
          payload: { name, role: 'client' },
        })
      ).json();

    const anna = await makeClient('Anna');
    const ben = await makeClient('Ben');

    // Simulate a plan where Anna was already placed in both 10:00 and 14:00,
    // and also has an endsDay appointment at 13:30.
    await app.inject({
      method: 'PUT',
      url: '/api/plans/2026-11-29',
      payload: {
        templateId: DEFAULT_TEMPLATE_ID,
        presentClientIds: [anna.id, ben.id],
        presentStaffIds: [],
        slotEntries: {
          'slot-forenoon': [
            {
              id: 'g-1',
              symbols: [{ symbolId: 'sym-walk', role: 'primary' }],
              staffIds: [],
              clientIds: [anna.id, ben.id],
            },
          ],
          'slot-afternoon': [
            {
              id: 'g-2',
              symbols: [{ symbolId: 'sym-games', role: 'primary' }],
              staffIds: [],
              clientIds: [anna.id, ben.id],
            },
          ],
        },
        specialAppointments: [
          {
            id: 'appt-early-leave',
            symbols: [{ symbolId: 'sym-rest', role: 'primary' }],
            staffIds: [],
            clientIds: [anna.id],
            startTime: '13:30',
            endsDay: true,
          },
        ],
      },
    });

    const payload = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${DEFAULT_DISPLAY_ID}/render?date=2026-11-29`,
      })
    ).json();

    const forenoon = payload.slots.find(
      (s: { slot: { id: string } }) => s.slot.id === 'slot-forenoon'
    );
    expect(
      forenoon.cards[0].clients.map((c: { person: { id: string } }) => c.person.id)
    ).toEqual([anna.id, ben.id]);

    const afternoon = payload.slots.find(
      (s: { slot: { id: string } }) => s.slot.id === 'slot-afternoon'
    );
    expect(
      afternoon.cards[0].clients.map((c: { person: { id: string } }) => c.person.id)
    ).toEqual([ben.id]);
  });

  it('always substitutes the duty title for the duty card symbol label', async () => {
    const { app } = await createTestApp();

    const anna = (
      await app.inject({
        method: 'POST',
        url: '/api/people',
        payload: { name: 'Anna', role: 'client' },
      })
    ).json();

    const duties = (await app.inject({ method: 'GET', url: '/api/duties' })).json();
    const kitchenDuty = duties[0];
    // Assign a symbol whose label ("Spaziergang") differs from the duty title ("Tischdienst")
    const updatedDuty = await app.inject({
      method: 'PUT',
      url: `/api/duties/${kitchenDuty.id}`,
      payload: {
        name: 'Tischdienst',
        symbolId: 'sym-walk',
      },
    });
    expect(updatedDuty.statusCode).toBe(200);

    await app.inject({
      method: 'PUT',
      url: '/api/plans/2026-11-29',
      payload: {
        templateId: DEFAULT_TEMPLATE_ID,
        presentClientIds: [anna.id],
        presentStaffIds: [],
        slotEntries: {
          'slot-duty-kitchen': [
            {
              id: 'duty-c1',
              symbols: [{ symbolId: 'sym-walk', role: 'primary' }],
              staffIds: [],
              clientIds: [anna.id],
            },
          ],
        },
        specialAppointments: [],
      },
    });

    // Standard / TV display projection
    const tvPayload = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${DEFAULT_DISPLAY_ID}/render?date=2026-11-29`,
      })
    ).json();
    const dutySlot = tvPayload.slots.find(
      (s: { slot: { id: string } }) => s.slot.id === 'slot-duty-kitchen'
    );
    expect(dutySlot.slot.title).toBe('Tischdienst');
    expect(dutySlot.cards[0].symbols[0].customLabel).toBe('Tischdienst');
    expect(dutySlot.cards[0].symbols[0].symbol.label).not.toBe('Tischdienst');

    // Target-client single_client display projection
    const clientDisplay = (
      await app.inject({
        method: 'POST',
        url: '/api/displays',
        payload: {
          name: 'Anna Tablet',
          viewType: 'single_client',
          targetClientId: anna.id,
        },
      })
    ).json();
    const singlePayload = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${clientDisplay.id}/render?date=2026-11-29`,
      })
    ).json();
    const singleDutySlot = singlePayload.slots.find(
      (s: { slot: { id: string } }) => s.slot.id === 'slot-duty-kitchen'
    );
    expect(singleDutySlot.slot.title).toBe('Tischdienst');
    expect(singleDutySlot.cards[0].symbols[0].customLabel).toBe('Tischdienst');
  });
});
