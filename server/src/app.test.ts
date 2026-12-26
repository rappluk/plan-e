import { eq } from 'drizzle-orm';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ROLE_COLORS } from '@plan-e/shared';
import { buildApp } from './app.js';
import { DEFAULT_DISPLAY_ID, DEFAULT_DUTY_ID, DEFAULT_TEMPLATE_ID } from './db/bootstrap.js';
import { dutiesTable, dutyAssignmentsTable } from './db/schema.js';
import { seedRandomPeople, type PortraitFetcher } from './scripts/seedPeople.js';
import { classifyAppointmentOverlap } from './services/projectionService.js';
import { seedTestSymbolLibrary } from './testHelpers.js';

describe('Phase 1 Backend Slice', () => {
  const appsToClose: Array<() => Promise<void>> = [];
  const tempDirs: string[] = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      const closeFn = appsToClose.pop();
      if (closeFn) await closeFn();
    }
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('bootstraps starter template, unplanned display state, and removes legacy built-in library', async () => {
    const { app, dbCtx } = await buildApp({
      dbPath: ':memory:',
      uploadsDir: path.join(os.tmpdir(), `plan-e-test-${Date.now()}`),
      logger: false,
    });
    appsToClose.push(() => app.close());
    seedTestSymbolLibrary(dbCtx.db);

    const bootRes = await app.inject({ method: 'GET', url: '/api/bootstrap' });
    expect(bootRes.statusCode).toBe(200);
    const boot = bootRes.json();
    expect(boot.symbols.length).toBeGreaterThanOrEqual(12);
    expect(boot.templates[0].id).toBe(DEFAULT_TEMPLATE_ID);
    expect(boot.displays[0].id).toBe(DEFAULT_DISPLAY_ID);

    // Built-in placeholder route is completely removed
    const svgRes = await app.inject({ method: 'GET', url: '/media/builtin/breakfast.svg' });
    expect(svgRes.statusCode).toBe(404);

    const dispRes = await app.inject({
      method: 'GET',
      url: `/api/displays/${DEFAULT_DISPLAY_ID}/render?date=2026-11-26`,
    });
    expect(dispRes.statusCode).toBe(200);
    expect(dispRes.json().mode).toBe('unplanned');
  });

  it('saves a daily plan with Symbol-Person Associations and substitutes deleted people (DSGVO)', async () => {
    const { app, dbCtx } = await buildApp({
      dbPath: ':memory:',
      uploadsDir: path.join(os.tmpdir(), `plan-e-test-${Date.now()}`),
      logger: false,
    });
    appsToClose.push(() => app.close());
    seedTestSymbolLibrary(dbCtx.db);

    const clientRes = await app.inject({
      method: 'POST',
      url: '/api/people',
      payload: {
        name: 'Anna',
        role: 'client',
        clientRoom: 'Zimmer 4',
        colorHex: '#ff00ff', // Should be ignored in favor of reserved client color
      },
    });
    const anna = clientRes.json();
    expect(anna.colorHex).toBe(ROLE_COLORS.client);
    expect(anna.clientRoom).toBe('Zimmer 4');
    expect(anna.staffRoleTitle).toBeNull();

    const staffRes = await app.inject({
      method: 'POST',
      url: '/api/people',
      payload: {
        name: 'Markus',
        role: 'staff',
        staffRoleTitle: 'Betreuung',
        colorHex: '#ff00ff', // Should be ignored in favor of reserved staff color
      },
    });
    const markus = staffRes.json();
    expect(markus.colorHex).toBe(ROLE_COLORS.staff);
    expect(markus.staffRoleTitle).toBe('Betreuung');
    expect(markus.clientRoom).toBeNull();

    const saveRes = await app.inject({
      method: 'PUT',
      url: '/api/plans/2026-11-26',
      payload: {
        templateId: DEFAULT_TEMPLATE_ID,
        presentClientIds: [anna.id],
        presentStaffIds: [markus.id],
        slotEntries: {
          'slot-forenoon': [
            {
              id: 'card-1',
              symbols: [{ symbolId: 'sym-walk', role: 'primary' }],
              staffIds: [markus.id],
              clientIds: [anna.id],
              label: 'Parkrunde',
            },
          ],
        },
      },
    });
    expect(saveRes.statusCode).toBe(200);

    const render1 = await app.inject({
      method: 'GET',
      url: `/api/displays/${DEFAULT_DISPLAY_ID}/render?date=2026-11-26`,
    });
    const payload1 = render1.json();
    expect(payload1.mode).toBe('structured');
    const forenoon = payload1.slots.find((s: { slot: { id: string } }) => s.slot.id === 'slot-forenoon');
    expect(forenoon.cards[0].symbols[0].symbol.id).toBe('sym-walk');
    expect(forenoon.cards[0].clients[0].person.name).toBe('Anna');
    expect(forenoon.cards[0].staff[0].name).toBe('Markus');

    // DSGVO delete Anna -> active plan still renders cleanly with "Unbekannte Person"
    const delRes = await app.inject({
      method: 'DELETE',
      url: `/api/people/${anna.id}`,
    });
    expect(delRes.statusCode).toBe(204);

    const render2 = await app.inject({
      method: 'GET',
      url: `/api/displays/${DEFAULT_DISPLAY_ID}/render?date=2026-11-26`,
    });
    const payload2 = render2.json();
    const forenoonAfter = payload2.slots.find((s: { slot: { id: string } }) => s.slot.id === 'slot-forenoon');
    expect(forenoonAfter.cards[0].clients[0].person.name).toBe('Unbekannte Person');
    expect(forenoonAfter.cards[0].clients[0].person.isPlaceholder).toBe(true);
  });

  it('classifies partial vs full appointment overlaps accurately', () => {
    expect(classifyAppointmentOverlap('14:00', '16:00', '14:45', '14:55')).toBe('partial');
    expect(classifyAppointmentOverlap('14:00', '16:00', '13:30', '16:30')).toBe('full');
    expect(classifyAppointmentOverlap('14:00', '16:00', '12:00', '13:00')).toBe('none');
  });

  it('projects meal slots with locked anchor symbol, optional food entries, and zero people', async () => {
    const { app, dbCtx } = await buildApp({
      dbPath: ':memory:',
      uploadsDir: path.join(os.tmpdir(), `plan-e-test-${Date.now()}`),
      logger: false,
    });
    appsToClose.push(() => app.close());
    seedTestSymbolLibrary(dbCtx.db);

    const anna = (
      await app.inject({
        method: 'POST',
        url: '/api/people',
        payload: { name: 'Anna', role: 'client' },
      })
    ).json();

    // Save meal slot with 0 food items (and verify stray person IDs are stripped)
    await app.inject({
      method: 'PUT',
      url: '/api/plans/2026-11-26',
      payload: {
        templateId: DEFAULT_TEMPLATE_ID,
        presentClientIds: [anna.id],
        presentStaffIds: [],
        slotEntries: {
          'slot-lunch': [
            {
              id: 'meal-lunch-1',
              symbols: [{ symbolId: 'sym-lunch', role: 'primary' }],
              staffIds: [],
              clientIds: [anna.id],
            },
          ],
        },
      },
    });

    const resEmpty = await app.inject({
      method: 'GET',
      url: `/api/displays/${DEFAULT_DISPLAY_ID}/render?date=2026-11-26`,
    });
    const lunchEmpty = resEmpty
      .json()
      .slots.find((s: { slot: { id: string } }) => s.slot.id === 'slot-lunch');
    expect(lunchEmpty.slot.slotType).toBe('meal');
    expect(lunchEmpty.cards[0].symbols).toHaveLength(1);
    expect(lunchEmpty.cards[0].symbols[0].symbol.id).toBe('sym-lunch');
    expect(lunchEmpty.cards[0].clients).toEqual([]);
    expect(lunchEmpty.cards[0].staff).toEqual([]);

    // Update meal slot with 2 food items
    await app.inject({
      method: 'PUT',
      url: '/api/plans/2026-11-26',
      payload: {
        templateId: DEFAULT_TEMPLATE_ID,
        presentClientIds: [anna.id],
        presentStaffIds: [],
        slotEntries: {
          'slot-lunch': [
            {
              id: 'meal-lunch-1',
              symbols: [
                { symbolId: 'sym-lunch', role: 'primary' },
                { symbolId: 'sym-food-pasta', role: 'food', customLabel: 'Spaghetti Bolognese' },
                { symbolId: 'sym-food-salad', role: 'food' },
              ],
              staffIds: [],
              clientIds: [],
            },
          ],
        },
      },
    });

    const resFull = await app.inject({
      method: 'GET',
      url: `/api/displays/${DEFAULT_DISPLAY_ID}/render?date=2026-11-26`,
    });
    const lunchFull = resFull
      .json()
      .slots.find((s: { slot: { id: string } }) => s.slot.id === 'slot-lunch');
    expect(lunchFull.cards[0].symbols).toHaveLength(3);
    expect(lunchFull.cards[0].symbols[0].role).toBe('primary');
    expect(lunchFull.cards[0].symbols[1].role).toBe('food');
    expect(lunchFull.cards[0].symbols[1].customLabel).toBe('Spaghetti Bolognese');
    expect(lunchFull.cards[0].symbols[2].symbol.id).toBe('sym-food-salad');
  });

  it('DELETE /api/plans/:date deletes plan and reverts display to unplanned', async () => {
    const { app } = await buildApp({
      dbPath: ':memory:',
      uploadsDir: path.join(os.tmpdir(), `plan-e-test-${Date.now()}-reset`),
      logger: false,
    });
    appsToClose.push(() => app.close());

    const saveRes = await app.inject({
      method: 'PUT',
      url: '/api/plans/2026-11-27',
      payload: {
        templateId: DEFAULT_TEMPLATE_ID,
        presentClientIds: [],
        presentStaffIds: [],
        slotEntries: {},
      },
    });
    expect(saveRes.statusCode).toBe(200);

    const beforeRes = await app.inject({
      method: 'GET',
      url: `/api/displays/${DEFAULT_DISPLAY_ID}/render?date=2026-11-27`,
    });
    expect(beforeRes.json().mode).toBe('structured');

    const delRes = await app.inject({
      method: 'DELETE',
      url: '/api/plans/2026-11-27',
    });
    expect(delRes.statusCode).toBe(204);

    const afterRes = await app.inject({
      method: 'GET',
      url: `/api/displays/${DEFAULT_DISPLAY_ID}/render?date=2026-11-27`,
    });
    expect(afterRes.statusCode).toBe(200);
    expect(afterRes.json().mode).toBe('unplanned');
  });

  it('seedRandomPeople inserts 4 distinct random staff and 10 distinct random clients and supports --reset', async () => {
    const { app, dbCtx } = await buildApp({
      dbPath: ':memory:',
      uploadsDir: path.join(os.tmpdir(), `plan-e-test-${Date.now()}-seed`),
      logger: false,
    });
    appsToClose.push(() => app.close());

    const first = await seedRandomPeople(dbCtx);
    expect(first.createdStaff).toHaveLength(4);
    expect(first.createdClients).toHaveLength(10);

    const list1Res = await app.inject({ method: 'GET', url: '/api/people' });
    expect(list1Res.statusCode).toBe(200);
    const people1 = list1Res.json() as Array<{ name: string; role: string; colorHex: string }>;
    expect(people1).toHaveLength(14);
    expect(people1.filter((p) => p.role === 'staff')).toHaveLength(4);
    expect(people1.filter((p) => p.role === 'client')).toHaveLength(10);
    expect(new Set(people1.map((p) => p.name)).size).toBe(14);
    for (const p of people1) {
      expect(p.colorHex).toBe(p.role === 'staff' ? ROLE_COLORS.staff : ROLE_COLORS.client);
    }

    const resetRes = await seedRandomPeople(dbCtx, { reset: true });
    expect(resetRes.createdStaff).toHaveLength(4);
    expect(resetRes.createdClients).toHaveLength(10);

    const list2Res = await app.inject({ method: 'GET', url: '/api/people' });
    const people2 = list2Res.json() as Array<{ name: string; role: string }>;
    expect(people2).toHaveLength(14);
    expect(people2.filter((p) => p.role === 'staff')).toHaveLength(4);
    expect(people2.filter((p) => p.role === 'client')).toHaveLength(10);
  });

  it('seedRandomPeople saves gender-matched portrait photos, cleans up on reset, and falls back to initials on error', async () => {
    const uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'plan-e-seed-img-'));
    tempDirs.push(uploadsDir);

    const { app, dbCtx } = await buildApp({
      dbPath: ':memory:',
      uploadsDir,
      logger: false,
    });
    appsToClose.push(() => app.close());

    const calls: Array<{ gender: 'female' | 'male'; index: number }> = [];
    const fakeJpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const mockFetch: PortraitFetcher = async (gender, index) => {
      calls.push({ gender, index });
      return fakeJpg;
    };

    const first = await seedRandomPeople(dbCtx, { uploadsDir, fetchPortrait: mockFetch });
    const allFirst = [...first.createdStaff, ...first.createdClients];
    expect(allFirst).toHaveLength(14);
    expect(calls).toHaveLength(14);

    // Unique portrait indices per gender
    const femaleIndices = calls.filter((c) => c.gender === 'female').map((c) => c.index);
    const maleIndices = calls.filter((c) => c.gender === 'male').map((c) => c.index);
    expect(new Set(femaleIndices).size).toBe(femaleIndices.length);
    expect(new Set(maleIndices).size).toBe(maleIndices.length);

    const firstDiskPaths: string[] = [];
    for (const p of allFirst) {
      expect(p.photoUrl).toMatch(/^\/media\/uploads\/people\/person-.*\.jpg$/);
      const diskPath = path.join(uploadsDir, p.photoUrl!.replace('/media/uploads/', ''));
      expect(fs.existsSync(diskPath)).toBe(true);
      firstDiskPaths.push(diskPath);
    }

    // Verify Fastify static serves the seeded portrait
    const mediaRes = await app.inject({ method: 'GET', url: allFirst[0].photoUrl! });
    expect(mediaRes.statusCode).toBe(200);
    expect(mediaRes.rawPayload).toEqual(fakeJpg);

    // Reset removes old photos and writes 14 fresh ones
    const second = await seedRandomPeople(dbCtx, {
      reset: true,
      uploadsDir,
      fetchPortrait: mockFetch,
    });
    const allSecond = [...second.createdStaff, ...second.createdClients];
    expect(allSecond).toHaveLength(14);

    for (const oldPath of firstDiskPaths) {
      expect(fs.existsSync(oldPath)).toBe(false);
    }
    for (const p of allSecond) {
      expect(p.photoUrl).toMatch(/^\/media\/uploads\/people\/person-.*\.jpg$/);
      const diskPath = path.join(uploadsDir, p.photoUrl!.replace('/media/uploads/', ''));
      expect(fs.existsSync(diskPath)).toBe(true);
    }

    // Offline / throwing fetcher falls back to photoUrl: null without crashing
    const failingFetch: PortraitFetcher = async () => {
      throw new Error('offline');
    };
    const fallback = await seedRandomPeople(dbCtx, {
      reset: true,
      uploadsDir,
      fetchPortrait: failingFetch,
    });
    const allFallback = [...fallback.createdStaff, ...fallback.createdClients];
    expect(allFallback).toHaveLength(14);
    for (const p of allFallback) {
      expect(p.photoUrl).toBeNull();
    }
  });

  it('seedRandomPeople seeds plausible past duty assignment dates for default and custom duties', async () => {
    const { app, dbCtx } = await buildApp({
      dbPath: ':memory:',
      uploadsDir: path.join(os.tmpdir(), `plan-e-test-${Date.now()}-duty-seed`),
      logger: false,
    });
    appsToClose.push(() => app.close());

    // Create a second duty with assigneeCount = 2
    const createDutyRes = await app.inject({
      method: 'POST',
      url: '/api/duties',
      payload: {
        name: 'Blumendienst',
        symbolId: null,
        assigneeCount: 2,
        excludedClientIds: [],
      },
    });
    expect(createDutyRes.statusCode).toBe(201);
    const customDuty = createDutyRes.json() as { id: string };

    const seeded = await seedRandomPeople(dbCtx, { referenceDate: '2026-11-29' });
    const clientIds = new Set(seeded.createdClients.map((c) => c.id));
    expect(seeded.createdDutyAssignments).toHaveLength(20);

    const kitchenAssignments = seeded.createdDutyAssignments.filter(
      (a) => a.dutyId === DEFAULT_DUTY_ID
    );
    const customAssignments = seeded.createdDutyAssignments.filter(
      (a) => a.dutyId === customDuty.id
    );
    expect(kitchenAssignments).toHaveLength(10);
    expect(customAssignments).toHaveLength(10);

    for (const rec of seeded.createdDutyAssignments) {
      expect(rec.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(rec.date < '2026-11-29').toBe(true);
      expect(rec.date >= '2026-11-01').toBe(true);
      expect(clientIds.has(rec.clientId)).toBe(true);
    }

    // assigneeCount = 1 => 10 distinct dates for 10 clients
    expect(new Set(kitchenAssignments.map((a) => a.date)).size).toBe(10);

    // assigneeCount = 2 => 5 distinct dates, each with 2 clients
    const customCountsByDate = new Map<string, number>();
    for (const rec of customAssignments) {
      customCountsByDate.set(rec.date, (customCountsByDate.get(rec.date) ?? 0) + 1);
    }
    expect(customCountsByDate.size).toBe(5);
    for (const count of customCountsByDate.values()) {
      expect(count).toBe(2);
    }

    // History and longest_since auto-assign endpoints reflect the seeded dates
    const historyRes = await app.inject({
      method: 'GET',
      url: `/api/duties/${DEFAULT_DUTY_ID}/history?beforeDate=2026-11-29`,
    });
    expect(historyRes.statusCode).toBe(200);
    const historyBody = historyRes.json() as {
      lastAssignedByClientId: Record<string, string | null>;
    };
    let oldestClientId = '';
    let oldestDate = '9999-12-31';
    for (const client of seeded.createdClients) {
      const lastDate = historyBody.lastAssignedByClientId[client.id];
      expect(lastDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      if (lastDate && lastDate < oldestDate) {
        oldestDate = lastDate;
        oldestClientId = client.id;
      }
    }

    const autoRes = await app.inject({
      method: 'POST',
      url: `/api/duties/${DEFAULT_DUTY_ID}/auto-assign`,
      payload: {
        date: '2026-11-29',
        presentClientIds: seeded.createdClients.map((c) => c.id),
        mode: 'longest_since',
      },
    });
    expect(autoRes.statusCode).toBe(200);
    const autoBody = autoRes.json() as { assignedClientIds: string[] };
    expect(autoBody.assignedClientIds).toEqual([oldestClientId]);
  });

  it('seedRandomPeople clears exclusions on reset, avoids double-booking when additive, and supports seedDutyHistory: false', async () => {
    const { app, dbCtx } = await buildApp({
      dbPath: ':memory:',
      uploadsDir: path.join(os.tmpdir(), `plan-e-test-${Date.now()}-duty-reset`),
      logger: false,
    });
    appsToClose.push(() => app.close());

    const first = await seedRandomPeople(dbCtx, { referenceDate: '2026-11-29' });
    const oldExcludedId = first.createdClients[0].id;
    dbCtx.db
      .update(dutiesTable)
      .set({ excludedClientIdsJson: JSON.stringify([oldExcludedId]) })
      .where(eq(dutiesTable.id, DEFAULT_DUTY_ID))
      .run();

    const resetRes = await seedRandomPeople(dbCtx, {
      reset: true,
      referenceDate: '2026-11-29',
    });
    expect(resetRes.createdDutyAssignments).toHaveLength(10);
    const dutyRow = dbCtx.db
      .select()
      .from(dutiesTable)
      .where(eq(dutiesTable.id, DEFAULT_DUTY_ID))
      .get();
    expect(JSON.parse(dutyRow!.excludedClientIdsJson)).toEqual([]);

    const allAfterReset = dbCtx.db
      .select()
      .from(dutyAssignmentsTable)
      .where(eq(dutyAssignmentsTable.dutyId, DEFAULT_DUTY_ID))
      .all();
    expect(allAfterReset).toHaveLength(10);
    expect(allAfterReset.some((r) => r.clientId === oldExcludedId)).toBe(false);

    // Additive seed skips already-occupied dates for assigneeCount = 1
    const additive = await seedRandomPeople(dbCtx, {
      reset: false,
      staffCount: 1,
      clientCount: 3,
      referenceDate: '2026-11-29',
    });
    expect(additive.createdDutyAssignments).toHaveLength(3);

    const allAfterAdditive = dbCtx.db
      .select()
      .from(dutyAssignmentsTable)
      .where(eq(dutyAssignmentsTable.dutyId, DEFAULT_DUTY_ID))
      .all();
    expect(allAfterAdditive).toHaveLength(13);
    expect(new Set(allAfterAdditive.map((r) => r.date)).size).toBe(13);

    // Opt-out via seedDutyHistory: false
    const optOut = await seedRandomPeople(dbCtx, {
      reset: true,
      seedDutyHistory: false,
    });
    expect(optOut.createdDutyAssignments).toHaveLength(0);
    expect(dbCtx.db.select().from(dutyAssignmentsTable).all()).toHaveLength(0);
  });
});
