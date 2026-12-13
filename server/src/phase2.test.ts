import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { DEFAULT_DISPLAY_ID, DEFAULT_TEMPLATE_ID } from './db/bootstrap.js';

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

function buildMultipart(
  fields: Record<string, string>,
  file?: { fieldName: string; filename: string; contentType: string; data: Buffer }
): { body: Buffer; contentType: string } {
  const boundary = `----planEBoundary${Math.random().toString(16).slice(2)}`;
  const chunks: Buffer[] = [];

  for (const [key, val] of Object.entries(fields)) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${val}\r\n`
      )
    );
  }

  if (file) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${file.fieldName}"; filename="${file.filename}"\r\nContent-Type: ${file.contentType}\r\n\r\n`
      )
    );
    chunks.push(file.data);
    chunks.push(Buffer.from('\r\n'));
  }

  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return {
    body: Buffer.concat(chunks),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

describe('Phase 2 People Photos & Extensible .zip Symbol Libraries', () => {
  const tempDirs: string[] = [];
  const appsToClose: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      const fn = appsToClose.pop();
      if (fn) await fn();
    }
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  function makeUploadsDir(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plan-e-p2-'));
    tempDirs.push(dir);
    return dir;
  }

  it('uploads, replaces, and DSGVO-erases person photos while substituting Unknown Person', async () => {
    const uploadsDir = makeUploadsDir();
    const { app } = await buildApp({
      dbPath: ':memory:',
      uploadsDir,
      logger: false,
    });
    appsToClose.push(() => app.close());

    const anna = (
      await app.inject({
        method: 'POST',
        url: '/api/people',
        payload: { name: 'Anna', role: 'client' },
      })
    ).json();

    // 1. Upload initial photo
    const mp1 = buildMultipart(
      {},
      { fieldName: 'file', filename: 'anna1.png', contentType: 'image/png', data: TINY_PNG }
    );
    const up1 = await app.inject({
      method: 'POST',
      url: `/api/people/${anna.id}/photo`,
      headers: { 'content-type': mp1.contentType },
      payload: mp1.body,
    });
    expect(up1.statusCode).toBe(200);
    const photoUrl1 = up1.json().photoUrl as string;
    expect(photoUrl1).toMatch(/^\/media\/uploads\/people\//);
    const file1Path = path.join(uploadsDir, photoUrl1.replace('/media/uploads/', ''));
    expect(fs.existsSync(file1Path)).toBe(true);

    // 2. Replace photo -> old file removed from disk
    const mp2 = buildMultipart(
      {},
      { fieldName: 'file', filename: 'anna2.png', contentType: 'image/png', data: TINY_PNG }
    );
    const up2 = await app.inject({
      method: 'POST',
      url: `/api/people/${anna.id}/photo`,
      headers: { 'content-type': mp2.contentType },
      payload: mp2.body,
    });
    expect(up2.statusCode).toBe(200);
    const photoUrl2 = up2.json().photoUrl as string;
    const file2Path = path.join(uploadsDir, photoUrl2.replace('/media/uploads/', ''));
    expect(fs.existsSync(file1Path)).toBe(false);
    expect(fs.existsSync(file2Path)).toBe(true);

    // 3. Assign Anna to today's plan, then DSGVO delete -> photo unlinked + Unknown Person rendered
    const today = (await app.inject({ method: 'GET', url: '/api/bootstrap' })).json().todayDate;
    await app.inject({
      method: 'PUT',
      url: `/api/plans/${today}`,
      payload: {
        templateId: DEFAULT_TEMPLATE_ID,
        presentClientIds: [anna.id],
        presentStaffIds: [],
        slotEntries: {
          'slot-forenoon': [
            {
              id: 'c1',
              symbols: [{ symbolId: 'sym-walk', role: 'primary' }],
              staffIds: [],
              clientIds: [anna.id],
            },
          ],
        },
      },
    });

    const delRes = await app.inject({
      method: 'DELETE',
      url: `/api/people/${anna.id}`,
    });
    expect(delRes.statusCode).toBe(204);
    expect(fs.existsSync(file2Path)).toBe(false);

    const rendered = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${DEFAULT_DISPLAY_ID}/render?date=${today}`,
      })
    ).json();
    const forenoon = rendered.slots.find((s: { slot: { id: string } }) => s.slot.id === 'slot-forenoon');
    expect(forenoon.cards[0].clients[0].person.name).toBe('Unbekannte Person');
    expect(forenoon.cards[0].clients[0].person.isPlaceholder).toBe(true);
  });

  it('guards referenced symbols with 409 Conflict and allows deletion once unreferenced', async () => {
    const uploadsDir = makeUploadsDir();
    const { app } = await buildApp({
      dbPath: ':memory:',
      uploadsDir,
      logger: false,
    });
    appsToClose.push(() => app.close());

    const mp = buildMultipart(
      {
        label: 'Kino',
        category: 'activities',
        tags: 'ausflug,film',
        synonyms: 'movie',
      },
      { fieldName: 'file', filename: 'kino.png', contentType: 'image/png', data: TINY_PNG }
    );
    const symRes = await app.inject({
      method: 'POST',
      url: '/api/symbols',
      headers: { 'content-type': mp.contentType },
      payload: mp.body,
    });
    expect(symRes.statusCode).toBe(201);
    const customSym = symRes.json();
    const symFilePath = path.join(
      uploadsDir,
      (customSym.imageUrl as string).replace('/media/uploads/', '')
    );
    expect(fs.existsSync(symFilePath)).toBe(true);

    const today = (await app.inject({ method: 'GET', url: '/api/bootstrap' })).json().todayDate;
    await app.inject({
      method: 'PUT',
      url: `/api/plans/${today}`,
      payload: {
        templateId: DEFAULT_TEMPLATE_ID,
        presentClientIds: [],
        presentStaffIds: [],
        slotEntries: {
          'slot-forenoon': [
            {
              id: 'c1',
              symbols: [{ symbolId: customSym.id, role: 'primary' }],
              staffIds: [],
              clientIds: [],
            },
          ],
        },
      },
    });

    // Referenced -> 409 Conflict
    const delBlocked = await app.inject({
      method: 'DELETE',
      url: `/api/symbols/${customSym.id}`,
    });
    expect(delBlocked.statusCode).toBe(409);
    expect(delBlocked.json().code).toBe('SYMBOL_IN_USE');
    expect(delBlocked.json().references[0].kind).toBe('daily_plan');
    expect(fs.existsSync(symFilePath)).toBe(true);

    // Replace symbol in today's plan -> deletion succeeds & unlinks disk file
    await app.inject({
      method: 'PUT',
      url: `/api/plans/${today}`,
      payload: {
        templateId: DEFAULT_TEMPLATE_ID,
        presentClientIds: [],
        presentStaffIds: [],
        slotEntries: {
          'slot-forenoon': [
            {
              id: 'c1',
              symbols: [{ symbolId: 'sym-walk', role: 'primary' }],
              staffIds: [],
              clientIds: [],
            },
          ],
        },
      },
    });

    const delOk = await app.inject({
      method: 'DELETE',
      url: `/api/symbols/${customSym.id}`,
    });
    expect(delOk.statusCode).toBe(204);
    expect(fs.existsSync(symFilePath)).toBe(false);
  });

  it('round-trips a custom symbol library via .zip export and import preserving all metadata', async () => {
    const uploadsDir = makeUploadsDir();
    const { app } = await buildApp({
      dbPath: ':memory:',
      uploadsDir,
      logger: false,
    });
    appsToClose.push(() => app.close());

    const libRes = await app.inject({
      method: 'POST',
      url: '/api/libraries',
      payload: { name: 'Ausflüge Nord', description: 'Regionale Ziele' },
    });
    expect(libRes.statusCode).toBe(201);
    const lib = libRes.json();

    const symMp = buildMultipart(
      {
        libraryId: lib.id,
        label: 'Zoo-Besuch',
        category: 'activities',
        tags: JSON.stringify(['tiere', 'draußen']),
        synonyms: JSON.stringify(['tierpark']),
        translations: JSON.stringify({ en: 'Zoo Trip' }),
        customProps: JSON.stringify({ indoor: false }),
      },
      { fieldName: 'file', filename: 'zoo.png', contentType: 'image/png', data: TINY_PNG }
    );
    const createSym = await app.inject({
      method: 'POST',
      url: '/api/symbols',
      headers: { 'content-type': symMp.contentType },
      payload: symMp.body,
    });
    expect(createSym.statusCode).toBe(201);

    // Export .zip
    const exportRes = await app.inject({
      method: 'GET',
      url: `/api/libraries/${lib.id}/export`,
    });
    expect(exportRes.statusCode).toBe(200);
    expect(exportRes.headers['content-type']).toContain('application/zip');
    const zipBuf = exportRes.rawPayload;

    const unzipped = unzipSync(new Uint8Array(zipBuf));
    const manifest = JSON.parse(strFromU8(unzipped['manifest.json']));
    expect(manifest.format).toBe('plan-e-symbol-library-v1');
    expect(manifest.symbols).toHaveLength(1);

    // Import that exact .zip as a new library
    const importMp = buildMultipart(
      {},
      {
        fieldName: 'file',
        filename: 'ausfluege.plan-e-lib.zip',
        contentType: 'application/zip',
        data: zipBuf,
      }
    );
    const importRes = await app.inject({
      method: 'POST',
      url: '/api/libraries/import',
      headers: { 'content-type': importMp.contentType },
      payload: importMp.body,
    });
    expect(importRes.statusCode).toBe(201);
    const imported = importRes.json();
    expect(imported.symbolCount).toBe(1);
    expect(imported.library.id).not.toBe(lib.id);
    expect(imported.library.name).toBe('Ausflüge Nord');

    const importedSymbols = (
      await app.inject({
        method: 'GET',
        url: `/api/symbols?libraryId=${imported.library.id}`,
      })
    ).json();
    expect(importedSymbols).toHaveLength(1);
    expect(importedSymbols[0].label).toBe('Zoo-Besuch');
    expect(importedSymbols[0].tags).toEqual(['tiere', 'draußen']);
    expect(importedSymbols[0].synonyms).toEqual(['tierpark']);
    expect(importedSymbols[0].translations).toEqual({ en: 'Zoo Trip' });
    expect(importedSymbols[0].customProps).toEqual({ indoor: false });
    const extractedPath = path.join(
      uploadsDir,
      (importedSymbols[0].imageUrl as string).replace('/media/uploads/', '')
    );
    expect(fs.existsSync(extractedPath)).toBe(true);
  });

  it('tracks symbol usage counts per slot and globally in bootstrap', async () => {
    const uploadsDir = makeUploadsDir();
    const { app } = await buildApp({
      dbPath: ':memory:',
      uploadsDir,
      logger: false,
    });
    appsToClose.push(() => app.close());

    const u1 = await app.inject({
      method: 'POST',
      url: '/api/symbols/usage',
      payload: { symbolId: 'sym-food-pasta', slotId: 'slot-lunch' },
    });
    expect(u1.statusCode).toBe(200);
    expect(u1.json()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          symbolId: 'sym-food-pasta',
          contextKey: 'global',
          useCount: 1,
        }),
        expect.objectContaining({
          symbolId: 'sym-food-pasta',
          contextKey: 'slot:slot-lunch',
          useCount: 1,
        }),
      ])
    );

    const u2 = await app.inject({
      method: 'POST',
      url: '/api/symbols/usage',
      payload: { symbolId: 'sym-food-pasta', slotId: 'slot-lunch' },
    });
    expect(u2.statusCode).toBe(200);
    expect(u2.json()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          symbolId: 'sym-food-pasta',
          contextKey: 'global',
          useCount: 2,
        }),
        expect.objectContaining({
          symbolId: 'sym-food-pasta',
          contextKey: 'slot:slot-lunch',
          useCount: 2,
        }),
      ])
    );

    const boot = (await app.inject({ method: 'GET', url: '/api/bootstrap' })).json();
    const globalStat = boot.symbolUsage.find(
      (s: { symbolId: string; contextKey: string }) =>
        s.symbolId === 'sym-food-pasta' && s.contextKey === 'global'
    );
    const slotStat = boot.symbolUsage.find(
      (s: { symbolId: string; contextKey: string }) =>
        s.symbolId === 'sym-food-pasta' && s.contextKey === 'slot:slot-lunch'
    );
    expect(globalStat.useCount).toBe(2);
    expect(slotStat.useCount).toBe(2);
  });

  it('auto-swaps template and picker icons by conceptKey according to library priority order', async () => {
    const uploadsDir = makeUploadsDir();
    const { app } = await buildApp({
      dbPath: ':memory:',
      uploadsDir,
      logger: false,
    });
    appsToClose.push(() => app.close());

    // Build a .zip library overriding conceptKey 'meal:lunch'
    const zipBytes = zipSync({
      'manifest.json': strToU8(
        JSON.stringify({
          format: 'plan-e-symbol-library-v1',
          name: 'METACOM Pack',
          description: 'Custom pictograms',
          exportedAt: '2026-11-27T08:00:00Z',
          symbols: [
            {
              file: 'images/lunch.png',
              label: 'METACOM Mittagessen',
              category: 'meals',
              conceptKey: 'meal:lunch',
            },
          ],
        })
      ),
      'images/lunch.png': new Uint8Array(TINY_PNG),
    });

    const importMp = buildMultipart(
      {},
      {
        fieldName: 'file',
        filename: 'metacom.plan-e-lib.zip',
        contentType: 'application/zip',
        data: Buffer.from(zipBytes),
      }
    );
    const importRes = await app.inject({
      method: 'POST',
      url: '/api/libraries/import',
      headers: { 'content-type': importMp.contentType },
      payload: importMp.body,
    });
    expect(importRes.statusCode).toBe(201);
    const metacomLibId = importRes.json().library.id as string;

    // Publish today's plan -> slot-lunch uses fixedSymbolId 'sym-lunch' (conceptKey: 'meal:lunch')
    const boot1 = (await app.inject({ method: 'GET', url: '/api/bootstrap' })).json();
    const lunchSymbols = boot1.symbols.filter(
      (s: { conceptKey: string | null }) => s.conceptKey === 'meal:lunch'
    );
    expect(lunchSymbols).toHaveLength(1);
    expect(lunchSymbols[0].label).toBe('METACOM Mittagessen');

    await app.inject({
      method: 'PUT',
      url: `/api/plans/${boot1.todayDate}`,
      payload: {
        templateId: DEFAULT_TEMPLATE_ID,
        presentClientIds: [],
        presentStaffIds: [],
        slotEntries: {},
      },
    });

    const render1 = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${DEFAULT_DISPLAY_ID}/render?date=${boot1.todayDate}`,
      })
    ).json();
    const slotLunch1 = render1.slots.find(
      (s: { slot: { id: string } }) => s.slot.id === 'slot-lunch'
    );
    expect(slotLunch1.cards[0].symbols[0].symbol.label).toBe('METACOM Mittagessen');

    // Reorder lib-builtin above METACOM Pack -> display & picker immediately revert to 'Mittagessen'
    const reorderRes = await app.inject({
      method: 'POST',
      url: '/api/libraries/reorder',
      payload: { orderedLibraryIds: ['lib-builtin', metacomLibId] },
    });
    expect(reorderRes.statusCode).toBe(200);

    const boot2 = (await app.inject({ method: 'GET', url: '/api/bootstrap' })).json();
    const lunchAfter = boot2.symbols.find(
      (s: { conceptKey: string | null }) => s.conceptKey === 'meal:lunch'
    );
    expect(lunchAfter.label).toBe('Mittagessen');

    const render2 = (
      await app.inject({
        method: 'GET',
        url: `/api/displays/${DEFAULT_DISPLAY_ID}/render?date=${boot1.todayDate}`,
      })
    ).json();
    const slotLunch2 = render2.slots.find(
      (s: { slot: { id: string } }) => s.slot.id === 'slot-lunch'
    );
    expect(slotLunch2.cards[0].symbols[0].symbol.label).toBe('Mittagessen');
  });

  it('scopes one-off daily symbols to validForDate and hides them from other days and setup', async () => {
    const uploadsDir = makeUploadsDir();
    const { app } = await buildApp({
      dbPath: ':memory:',
      uploadsDir,
      logger: false,
    });
    appsToClose.push(() => app.close());

    const mp = buildMultipart(
      {
        label: 'Zirkus Heute',
        category: 'activities',
        validForDate: '2026-11-27',
      },
      { fieldName: 'file', filename: 'zirkus.png', contentType: 'image/png', data: TINY_PNG }
    );
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/symbols',
      headers: { 'content-type': mp.contentType },
      payload: mp.body,
    });
    expect(createRes.statusCode).toBe(201);
    expect(createRes.json().validForDate).toBe('2026-11-27');

    const bootSameDay = (
      await app.inject({ method: 'GET', url: '/api/bootstrap?date=2026-11-27' })
    ).json();
    expect(
      bootSameDay.symbols.some((s: { label: string }) => s.label === 'Zirkus Heute')
    ).toBe(true);

    const bootNextDay = (
      await app.inject({ method: 'GET', url: '/api/bootstrap?date=2026-11-28' })
    ).json();
    expect(
      bootNextDay.symbols.some((s: { label: string }) => s.label === 'Zirkus Heute')
    ).toBe(false);

    const setupList = (
      await app.inject({ method: 'GET', url: '/api/symbols?libraryId=lib-custom-default' })
    ).json();
    expect(setupList).toHaveLength(0);
  });
});
