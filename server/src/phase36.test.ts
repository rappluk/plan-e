import type {
  BootstrapPayload,
  DisplayRenderPayload,
  DutyAutoAssignResult,
  Person,
  RecurringAppointment,
} from '@plan-e/shared';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { DEFAULT_DISPLAY_ID, DEFAULT_TEMPLATE_ID } from './db/bootstrap.js';
import { getLocalTodayDate, purgeExpiredOneDayPeople } from './services/repository.js';

describe('Phase 3.6 People Redux', () => {
  const appsToClose: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      const fn = appsToClose.pop();
      if (fn) await fn();
    }
  });

  async function createTestApp() {
    const uploadsDir = path.join(
      os.tmpdir(),
      `plan-e-p36-${Date.now()}-${Math.random()}`
    );
    const res = await buildApp({
      dbPath: ':memory:',
      uploadsDir,
      logger: false,
    });
    appsToClose.push(() => res.app.close());
    return { ...res, uploadsDir };
  }

  it('validates and persists presenceMode, regularWeekdays, and plannedAbsences for staff and clients', async () => {
    const { app } = await createTestApp();

    // Adjacent staff is allowed; irregular client fails cleanly
    const adjStaff = await app.inject({
      method: 'POST',
      url: '/api/people',
      payload: { name: 'Externer Erik', role: 'staff', presenceMode: 'adjacent' },
    });
    expect(adjStaff.statusCode).toBe(201);
    expect((adjStaff.json() as Person).presenceMode).toBe('adjacent');

    const badClient = await app.inject({
      method: 'POST',
      url: '/api/people',
      payload: { name: 'Bad', role: 'client', presenceMode: 'irregular' },
    });
    expect(badClient.statusCode).toBe(400);

    // Valid irregular staff & scheduled regular staff
    const springerRes = await app.inject({
      method: 'POST',
      url: '/api/people',
      payload: { name: 'Springer Sam', role: 'staff', presenceMode: 'irregular' },
    });
    expect(springerRes.statusCode).toBe(201);
    const springer = springerRes.json() as Person;
    expect(springer.presenceMode).toBe('irregular');

    const partTimeRes = await app.inject({
      method: 'POST',
      url: '/api/people',
      payload: {
        name: 'MoDi Mia',
        role: 'staff',
        presenceMode: 'regular',
        regularWeekdays: [2, 1],
        plannedAbsences: [
          { id: 'abs-1', startDate: '2026-12-24', endDate: '2026-12-26', reason: 'Urlaub' },
        ],
      },
    });
    expect(partTimeRes.statusCode).toBe(201);
    const partTime = partTimeRes.json() as Person;
    expect(partTime.regularWeekdays).toEqual([1, 2]);
    expect(partTime.plannedAbsences).toHaveLength(1);

    // Update client to adjacent & back
    const adjRes = await app.inject({
      method: 'POST',
      url: '/api/people',
      payload: { name: 'Nachbar Nils', role: 'client', presenceMode: 'adjacent' },
    });
    expect(adjRes.statusCode).toBe(201);
    const adj = adjRes.json() as Person;
    expect(adj.presenceMode).toBe('adjacent');

    const updRes = await app.inject({
      method: 'PUT',
      url: `/api/people/${adj.id}`,
      payload: {
        name: 'Nachbar Nils',
        presenceMode: 'regular',
        regularWeekdays: [1, 3, 5],
      },
    });
    expect(updRes.statusCode).toBe(200);
    const updated = updRes.json() as Person;
    expect(updated.presenceMode).toBe('regular');
    expect(updated.regularWeekdays).toEqual([1, 3, 5]);
  });

  it('scopes one-day people to validForDate, renders them on displays, and purges expired records with photos', async () => {
    const { app, dbCtx, uploadsDir } = await createTestApp();
    const today = getLocalTodayDate();

    // Create a one-day guest client for today and a one-day staff for a future date
    const guestRes = await app.inject({
      method: 'POST',
      url: '/api/people',
      payload: { name: 'Tagesgast Tom', role: 'client', validForDate: today },
    });
    expect(guestRes.statusCode).toBe(201);
    const guest = guestRes.json() as Person;

    const futureStaffRes = await app.inject({
      method: 'POST',
      url: '/api/people',
      payload: { name: 'Zukunft Zoey', role: 'staff', validForDate: '2099-01-01' },
    });
    expect(futureStaffRes.statusCode).toBe(201);
    const futureStaff = futureStaffRes.json() as Person;

    // Upload a dummy photo for an already-expired one-day person
    const expiredRes = await app.inject({
      method: 'POST',
      url: '/api/people',
      payload: { name: 'Gestern Gerd', role: 'client', validForDate: '2020-01-01' },
    });
    expect(expiredRes.statusCode).toBe(201);
    const expired = expiredRes.json() as Person;
    const peopleDir = path.join(uploadsDir, 'people');
    fs.mkdirSync(peopleDir, { recursive: true });
    const fakePhoto = path.join(peopleDir, 'expired.png');
    fs.writeFileSync(fakePhoto, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    dbCtx.sqlite
      .prepare('UPDATE people SET photo_url = ? WHERE id = ?')
      .run('/media/uploads/people/expired.png', expired.id);

    // Bootstrap for today purges expired, shows today's guest, hides future one-day staff
    const bootToday = (
      await app.inject({ method: 'GET', url: `/api/bootstrap?date=${today}` })
    ).json() as BootstrapPayload;
    expect(bootToday.people.some((p) => p.id === guest.id)).toBe(true);
    expect(bootToday.people.some((p) => p.id === futureStaff.id)).toBe(false);
    expect(bootToday.people.some((p) => p.id === expired.id)).toBe(false);
    expect(fs.existsSync(fakePhoto)).toBe(false);

    // Bootstrap for 2099-01-01 shows futureStaff and hides today's guest
    const bootFuture = (
      await app.inject({ method: 'GET', url: '/api/bootstrap?date=2099-01-01' })
    ).json() as BootstrapPayload;
    expect(bootFuture.people.some((p) => p.id === futureStaff.id)).toBe(true);
    expect(bootFuture.people.some((p) => p.id === guest.id)).toBe(false);

    // Publish today's plan with the one-day guest and verify display renders their name
    const tpl = bootToday.templates.find((t) => t.id === DEFAULT_TEMPLATE_ID)!;
    const activitySlot = tpl.slots.find((s) => s.slotType === 'activity_group')!;
    const planRes = await app.inject({
      method: 'PUT',
      url: `/api/plans/${today}`,
      payload: {
        status: 'published',
        templateId: tpl.id,
        presentClientIds: [guest.id],
        presentStaffIds: [],
        slotEntries: {
          [activitySlot.id]: [
            {
              id: 'c-1',
              symbols: [{ symbolId: 'sym-walk', role: 'primary' }],
              staffIds: [],
              clientIds: [guest.id],
            },
          ],
        },
        specialAppointments: [],
      },
    });
    expect(planRes.statusCode).toBe(200);

    const renderRes = await app.inject({
      method: 'GET',
      url: `/api/displays/${DEFAULT_DISPLAY_ID}/render?date=${today}`,
    });
    expect(renderRes.statusCode).toBe(200);
    const payload = renderRes.json() as Extract<
      DisplayRenderPayload,
      { mode: 'structured' }
    >;
    expect(payload.presentClients.map((c) => c.name)).toContain('Tagesgast Tom');

    // Direct purge check for future date cleans up today's guest
    const purged = purgeExpiredOneDayPeople(dbCtx.db, uploadsDir, '2027-01-01');
    expect(purged).toBe(1);
  });

  it('supports recurring appointments CRUD, DSGVO cascade delete, and 409 symbol reference guard', async () => {
    const { app } = await createTestApp();

    const client = (
      await app.inject({
        method: 'POST',
        url: '/api/people',
        payload: { name: 'Klientin Karla', role: 'client' },
      })
    ).json() as Person;

    // Upload a custom symbol to test 409 guard
    const boundary = '----PlanETestBoundary';
    const pngBytes = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const multipartBody = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="label"\r\n\r\nReiten\r\n` +
          `--${boundary}\r\nContent-Disposition: form-data; name="category"\r\n\r\nappointments\r\n` +
          `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="reiten.png"\r\nContent-Type: image/png\r\n\r\n`
      ),
      pngBytes,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const symRes = await app.inject({
      method: 'POST',
      url: '/api/symbols',
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: multipartBody,
    });
    expect(symRes.statusCode).toBe(201);
    const customSym = symRes.json() as { id: string };

    // Create weekly recurring appointment
    const recRes = await app.inject({
      method: 'POST',
      url: '/api/recurring-appointments',
      payload: {
        clientId: client.id,
        symbolId: customSym.id,
        label: 'Reittherapie',
        startTime: '14:30',
        endTime: '15:30',
        endsDay: false,
        recurrenceType: 'weekly',
        weekdays: [1, 4],
      },
    });
    expect(recRes.statusCode).toBe(201);
    const rec = recRes.json() as RecurringAppointment;
    expect(rec.weekdays).toEqual([1, 4]);

    // Deleting the symbol is blocked by 409 SYMBOL_IN_USE referencing recurring_appointment
    const delSymBlocked = await app.inject({
      method: 'DELETE',
      url: `/api/symbols/${customSym.id}`,
    });
    expect(delSymBlocked.statusCode).toBe(409);
    expect(delSymBlocked.json().references).toEqual([
      { kind: 'recurring_appointment', label: 'Reittherapie' },
    ]);

    // Update to daily + endsDay
    const updRes = await app.inject({
      method: 'PUT',
      url: `/api/recurring-appointments/${rec.id}`,
      payload: { recurrenceType: 'daily', endsDay: true },
    });
    expect(updRes.statusCode).toBe(200);
    const updated = updRes.json() as RecurringAppointment;
    expect(updated.recurrenceType).toBe('daily');
    expect(updated.endsDay).toBe(true);
    expect(updated.weekdays).toEqual([]);

    // DSGVO delete client cascades to recurring appointment, unblocking symbol deletion
    const delClientRes = await app.inject({
      method: 'DELETE',
      url: `/api/people/${client.id}`,
    });
    expect(delClientRes.statusCode).toBe(204);

    const listAfter = (
      await app.inject({ method: 'GET', url: '/api/recurring-appointments' })
    ).json() as RecurringAppointment[];
    expect(listAfter).toEqual([]);

    const delSymOk = await app.inject({
      method: 'DELETE',
      url: `/api/symbols/${customSym.id}`,
    });
    expect(delSymOk.statusCode).toBe(204);
  });

  it('automatically skips adjacent and one-day clients in duty auto-assignment', async () => {
    const { app } = await createTestApp();
    const today = getLocalTodayDate();

    const regularClient = (
      await app.inject({
        method: 'POST',
        url: '/api/people',
        payload: { name: 'Stamm Klient', role: 'client', presenceMode: 'regular' },
      })
    ).json() as Person;

    const adjacentClient = (
      await app.inject({
        method: 'POST',
        url: '/api/people',
        payload: { name: 'Nachbar Klient', role: 'client', presenceMode: 'adjacent' },
      })
    ).json() as Person;

    const guestClient = (
      await app.inject({
        method: 'POST',
        url: '/api/people',
        payload: { name: 'Gast Klient', role: 'client', validForDate: today },
      })
    ).json() as Person;

    const res = await app.inject({
      method: 'POST',
      url: '/api/duties/duty-kitchen/auto-assign',
      payload: {
        date: today,
        presentClientIds: [regularClient.id, adjacentClient.id, guestClient.id],
        mode: 'longest_since',
      },
    });
    expect(res.statusCode).toBe(200);
    const result = res.json() as DutyAutoAssignResult;
    expect(result.assignedClientIds).toEqual([regularClient.id]);
    expect(result.shortfall).toBe(false);
  });

  it('supports optional validUntilDate on guests, filters by date range, validates bounds, and purges after expiry', async () => {
    const { app, dbCtx, uploadsDir } = await createTestApp();

    // Validation: validUntilDate without validForDate is rejected
    const noStartRes = await app.inject({
      method: 'POST',
      url: '/api/people',
      payload: { name: 'Ohne Start', role: 'client', validUntilDate: '2026-12-10' },
    });
    expect(noStartRes.statusCode).toBe(400);

    // Validation: validUntilDate < validForDate is rejected
    const badRangeRes = await app.inject({
      method: 'POST',
      url: '/api/people',
      payload: {
        name: 'Ungueltig',
        role: 'client',
        validForDate: '2026-12-08',
        validUntilDate: '2026-12-07',
      },
    });
    expect(badRangeRes.statusCode).toBe(400);

    // Create 1-day guest and multi-day guest
    const oneDayRes = await app.inject({
      method: 'POST',
      url: '/api/people',
      payload: {
        name: 'Eintages Gast',
        role: 'client',
        validForDate: '2026-12-08',
      },
    });
    expect(oneDayRes.statusCode).toBe(201);
    const oneDay = oneDayRes.json() as Person;
    expect(oneDay.validUntilDate).toBeNull();

    const multiRes = await app.inject({
      method: 'POST',
      url: '/api/people',
      payload: {
        name: 'Mehrtages Gast',
        role: 'client',
        validForDate: '2026-12-08',
        validUntilDate: '2026-12-10',
      },
    });
    expect(multiRes.statusCode).toBe(201);
    const multi = multiRes.json() as Person;
    expect(multi.validUntilDate).toBe('2026-12-10');

    // Attach dummy photo to multi-day guest to verify cleanup on purge
    const peopleDir = path.join(uploadsDir, 'people');
    fs.mkdirSync(peopleDir, { recursive: true });
    const multiPhoto = path.join(peopleDir, 'multi-guest.png');
    fs.writeFileSync(multiPhoto, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    dbCtx.sqlite
      .prepare('UPDATE people SET photo_url = ? WHERE id = ?')
      .run('/media/uploads/people/multi-guest.png', multi.id);

    // PUT validation rejects validUntilDate < validForDate
    const badPutRes = await app.inject({
      method: 'PUT',
      url: `/api/people/${multi.id}`,
      payload: { name: 'Mehrtages Gast', validUntilDate: '2026-12-07' },
    });
    expect(badPutRes.statusCode).toBe(400);

    // Filtering via GET /api/people?date=...
    const getNames = async (date: string): Promise<string[]> => {
      const res = await app.inject({ method: 'GET', url: `/api/people?date=${date}` });
      expect(res.statusCode).toBe(200);
      return (res.json() as Person[]).map((p) => p.name);
    };

    expect(await getNames('2026-12-07')).not.toContain('Mehrtages Gast');
    expect(await getNames('2026-12-08')).toEqual(
      expect.arrayContaining(['Eintages Gast', 'Mehrtages Gast'])
    );
    const dec09 = await getNames('2026-12-09');
    expect(dec09).toContain('Mehrtages Gast');
    expect(dec09).not.toContain('Eintages Gast');
    expect(await getNames('2026-12-10')).toContain('Mehrtages Gast');
    expect(await getNames('2026-12-11')).not.toContain('Mehrtages Gast');

    // Purge on 2026-12-09 removes 1-day guest but keeps multi-day guest
    expect(purgeExpiredOneDayPeople(dbCtx.db, uploadsDir, '2026-12-09')).toBe(1);
    expect(fs.existsSync(multiPhoto)).toBe(true);

    // Purge on 2026-12-10 still keeps multi-day guest
    expect(purgeExpiredOneDayPeople(dbCtx.db, uploadsDir, '2026-12-10')).toBe(0);
    expect(fs.existsSync(multiPhoto)).toBe(true);

    // Purge on 2026-12-11 removes multi-day guest and its photo
    expect(purgeExpiredOneDayPeople(dbCtx.db, uploadsDir, '2026-12-11')).toBe(1);
    expect(fs.existsSync(multiPhoto)).toBe(false);
  });
});
