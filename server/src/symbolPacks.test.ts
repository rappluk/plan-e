import {
  buildPickerCategoryList,
  searchAllSymbolsGlobal,
  type SymbolItem,
} from '@plan-e/shared';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { createDatabase } from './db/index.js';
import {
  ARASAAC_ATTRIBUTION_DESCRIPTION,
  transformArasaacCatalog,
} from './scripts/symbolPacks/adapters/arasaac.js';
import { localFolderAdapter } from './scripts/symbolPacks/adapters/localFolder.js';
import {
  importPackDirect,
  writePlanELibZip,
} from './scripts/symbolPacks/packEngine.js';
import { importLibraryZip } from './services/symbolService.js';

describe('Modular Symbol Pack Importer & B-Scale Performance', () => {
  const dirsToRemove: string[] = [];
  const appsToClose: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      const fn = appsToClose.pop();
      if (fn) await fn();
    }
    while (dirsToRemove.length > 0) {
      const dir = dirsToRemove.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  function makeTempDir(prefix: string): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    dirsToRemove.push(dir);
    return dir;
  }

  async function makeSamplePng(width = 800, height = 800): Promise<Buffer> {
    return sharp({
      create: {
        width,
        height,
        channels: 4,
        background: { r: 30, g: 136, b: 229, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
  }

  it('transforms ARASAAC catalogs across 7 languages, keeps native categories, and excludes neither sex nor violence', () => {
    const rawDe = [
      {
        _id: 1,
        categories: ['routine', 'day hours'],
        tags: ['morning', 'meal'],
        keywords: [
          { keyword: 'frühstück' },
          { keyword: 'morgenmahlzeit' },
        ],
        sex: false,
        violence: false,
        aac: true,
      },
      {
        _id: 2,
        categories: ['feeling', 'qualifying adjective'],
        tags: ['emotion'],
        keywords: [{ keyword: 'wut' }],
        sex: false,
        violence: true,
      },
      {
        _id: 3,
        categories: ['routine'],
        tags: ['intimacy'],
        keywords: [{ keyword: 'küssen' }],
        sex: true,
        violence: false,
      },
      {
        _id: 4,
        categories: ['flag', 'country'],
        tags: ['geography'],
        keywords: [{ keyword: 'flagge xyz' }],
        sex: false,
        violence: false,
      },
    ];

    const curated = transformArasaacCatalog({
      catalogsByLang: {
        de: rawDe,
        en: [
          { _id: 1, keywords: [{ keyword: 'breakfast' }] },
          { _id: 2, keywords: [{ keyword: 'anger' }] },
          { _id: 3, keywords: [{ keyword: 'kissing' }] },
        ],
        tr: [{ _id: 1, keywords: [{ keyword: 'kahvaltı' }] }],
        uk: [{ _id: 1, keywords: [{ keyword: 'сніданок' }] }],
        ru: [{ _id: 1, keywords: [{ keyword: 'завтрак' }] }],
        pl: [{ _id: 1, keywords: [{ keyword: 'śniadanie' }] }],
        fr: [{ _id: 1, keywords: [{ keyword: 'petit-déjeuner' }] }],
      },
      categoryTree: {
        feeding: {
          text: 'Ernährung',
          children: {
            routine: { text: 'Alltagsroutinen' },
          },
        },
        time: {
          text: 'Zeit',
          children: {
            'day hours': { text: 'Tageszeiten' },
          },
        },
      },
      scope: 'curated',
    });

    // Flag/country excluded in curated mode; sex & violence ALWAYS included!
    expect(curated.map((x) => x.arasaacId).sort()).toEqual([1, 2, 3]);

    const breakfast = curated.find((x) => x.arasaacId === 1)!;
    expect(breakfast.label).toBe('Frühstück');
    expect(breakfast.category).toBe('Ernährung');
    expect(breakfast.subcategory).toBe('Alltagsroutinen');
    expect(breakfast.categoryPaths).toEqual([
      ['Ernährung', 'Alltagsroutinen'],
      ['Zeit', 'Tageszeiten'],
    ]);
    expect(breakfast.synonyms).toEqual(['morgenmahlzeit']);
    expect(breakfast.tags).toEqual(['morning', 'meal']);
    expect(breakfast.translations).toEqual({
      en: 'Breakfast',
      tr: 'Kahvaltı',
      uk: 'Сніданок',
      ru: 'Завтрак',
      pl: 'Śniadanie',
      fr: 'Petit-déjeuner',
    });

    const full = transformArasaacCatalog({
      catalogsByLang: { de: rawDe },
      scope: 'full',
    });
    expect(full).toHaveLength(4);
    expect(ARASAAC_ATTRIBUTION_DESCRIPTION).toContain('Sergio Palao');
    expect(ARASAAC_ATTRIBUTION_DESCRIPTION).toContain('CC BY-NC-SA 4.0');
  });

  it('imports a local folder pack as 500px WebP, exports .plan-e-lib.zip, and supports idempotent direct upsert', async () => {
    const srcDir = makeTempDir('plan-e-local-pack-');
    const uploadsDir = makeTempDir('plan-e-pack-upl-');
    const zipPath = path.join(makeTempDir('plan-e-pack-zip-'), 'metacom.plan-e-lib.zip');

    fs.mkdirSync(path.join(srcDir, 'Aktivitäten', 'Draußen'), { recursive: true });
    const png800 = await makeSamplePng(800, 800);
    fs.writeFileSync(path.join(srcDir, 'Aktivitäten', 'Draußen', 'Fussball_spielen.png'), png800);
    fs.writeFileSync(
      path.join(srcDir, 'metadata.json'),
      JSON.stringify({
        libraryId: 'lib-local-test',
        name: 'Lokales Testset',
        description: 'Attribution Text',
        symbols: {
          'Aktivitäten/Draußen/Fussball_spielen.png': {
            label: 'Fußball spielen',
            tags: ['sport', 'ball'],
            translations: { en: 'Play football' },
          },
        },
      })
    );

    const pack = await localFolderAdapter.buildPack({
      inputDir: srcDir,
      format: 'webp',
    });
    expect(pack.symbols).toHaveLength(1);
    expect(pack.symbols[0].label).toBe('Fußball spielen');
    expect(pack.symbols[0].category).toBe('Aktivitäten');
    expect(pack.symbols[0].subcategory).toBe('Draußen');
    expect(pack.symbols[0].imageExt).toBe('webp');

    const meta = await sharp(pack.symbols[0].imageBuffer).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(500);

    // 1. ZIP export + importLibraryZip round-trip
    const zipRes = writePlanELibZip(pack, zipPath);
    expect(zipRes.symbolCount).toBe(1);
    const dbCtx = createDatabase(':memory:');
    try {
      const zipImported = importLibraryZip(dbCtx, fs.readFileSync(zipPath), uploadsDir);
      expect(zipImported.symbolCount).toBe(1);

      // 2. Direct import twice -> idempotent upsert preserves symbol ID
      const first = importPackDirect(dbCtx, uploadsDir, pack);
      expect(first.inserted).toBe(1);
      expect(first.updated).toBe(0);

      pack.symbols[0].tags.push('team');
      const second = importPackDirect(dbCtx, uploadsDir, pack);
      expect(second.inserted).toBe(0);
      expect(second.updated).toBe(1);
    } finally {
      dbCtx.sqlite.close();
    }
  });

  it('serves paginated GET /api/symbols/search and handles 10,000 synthetic symbols cleanly', async () => {
    const uploadsDir = makeTempDir('plan-e-search-upl-');
    const templatesDir = makeTempDir('plan-e-search-tpl-');
    const { app, dbCtx } = await buildApp({
      dbPath: ':memory:',
      uploadsDir,
      templatesDir,
      watchTemplates: false,
      logger: false,
    });
    appsToClose.push(() => app.close());

    const dummyWebp = await sharp({
      create: { width: 10, height: 10, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 1 } },
    })
      .webp()
      .toBuffer();

    const syntheticPack = {
      libraryId: 'lib-bench',
      name: 'Benchmark Set',
      description: 'B-Scale test',
      symbols: Array.from({ length: 120 }, (_, i) => ({
        externalId: `ext-${i}`,
        label: i % 2 === 0 ? `Fußball Variante ${i}` : `Spaziergang ${i}`,
        category: i % 3 === 0 ? 'Sport' : 'Freizeit',
        subcategory: i % 2 === 0 ? 'Ballspiele' : 'Draußen',
        tags: ['test'],
        synonyms: [],
        translations: { en: `Symbol ${i}` },
        imageBuffer: dummyWebp,
        imageExt: 'webp' as const,
      })),
    };
    importPackDirect(dbCtx, uploadsDir, syntheticPack);

    const libsRes = (
      await app.inject({
        method: 'GET',
        url: '/api/libraries',
      })
    ).json() as Array<{
      id: string;
      categories?: Array<{
        name: string;
        count: number;
        representativeImageUrl?: string | null;
      }>;
    }>;
    const benchLib = libsRes.find((l) => l.id === 'lib-bench');
    expect(benchLib?.categories).toEqual([
      {
        name: 'Freizeit',
        count: 80,
        representativeImageUrl: expect.stringMatching(/^\/media\//),
      },
      {
        name: 'Sport',
        count: 40,
        representativeImageUrl: expect.stringMatching(/^\/media\//),
      },
    ]);

    const page1 = (
      await app.inject({
        method: 'GET',
        url: '/api/symbols/search?q=fußball&category=Sport&limit=10&offset=0',
      })
    ).json();
    expect(page1.total).toBe(20);
    expect(page1.items).toHaveLength(10);
    expect(page1.hasMore).toBe(true);

    const page2 = (
      await app.inject({
        method: 'GET',
        url: '/api/symbols/search?q=fußball&category=Sport&limit=10&offset=10',
      })
    ).json();
    expect(page2.items).toHaveLength(10);
    expect(page2.hasMore).toBe(false);

    // Pure client ranking/search benchmark on 10,000 symbols
    const tenK: SymbolItem[] = Array.from({ length: 10_000 }, (_, i) => ({
      id: `s-${i}`,
      libraryId: 'lib-10k',
      label: i % 50 === 0 ? `Fußballplatz ${i}` : `Alltagssymbol ${i}`,
      imageUrl: `/media/uploads/10k/${i}.webp`,
      category: `Kategorie ${i % 20}`,
      subcategory: `Unter ${i % 5}`,
      categoryPaths: [[`Kategorie ${i % 20}`, `Unter ${i % 5}`]],
      validForDate: null,
      tags: ['tag'],
      synonyms: [],
      translations: {},
      customProps: {},
    }));

    const start = performance.now();
    const cats = buildPickerCategoryList(tenK);
    const hits = searchAllSymbolsGlobal({
      symbols: tenK,
      usageStats: [],
      query: 'fussballplatz',
    });
    const elapsedMs = performance.now() - start;

    expect(cats).toHaveLength(20);
    expect(hits).toHaveLength(200);
    expect(elapsedMs).toBeLessThan(1500);
  });

  it('serves referenced-only bootstrap, cached picker endpoints, and invalidates cache on symbol mutation', async () => {
    const tmpDir = makeTempDir('picker-cache-');
    const dbPath = path.join(tmpDir, 'picker-cache.db');
    const uploadsDir = path.join(tmpDir, 'uploads');
    const templatesDir = path.join(tmpDir, 'templates');

    const { app, dbCtx } = await buildApp({
      dbPath,
      uploadsDir,
      templatesDir,
      watchTemplates: false,
      logger: false,
    });
    appsToClose.push(() => app.close());

    const dummyWebp = await sharp({
      create: { width: 10, height: 10, channels: 4, background: { r: 20, g: 120, b: 200, alpha: 1 } },
    })
      .webp()
      .toBuffer();

    const pack = {
      libraryId: 'lib-picker-test',
      name: 'Picker Cache Set',
      description: 'Test cache',
      symbols: Array.from({ length: 100 }, (_, i) => ({
        externalId: `pk-${i}`,
        label: i === 0 ? 'Fußballplatz' : i === 1 ? 'Apfelsaft' : `Übung ${i}`,
        category: i < 40 ? 'Sport' : 'Essen',
        subcategory: i < 20 ? 'Draußen' : 'Drinnen',
        categoryPaths: [
          i < 40
            ? ['Sport', i < 20 ? 'Draußen' : 'Drinnen']
            : ['Essen', i < 70 ? 'Getränke' : 'Obst'],
        ],
        tags: ['cachetest'],
        synonyms: i === 0 ? ['Bolzplatz'] : [],
        translations: { en: i === 0 ? 'Soccer field' : `Item ${i}` },
        imageBuffer: dummyWebp,
        imageExt: 'webp' as const,
      })),
    };
    importPackDirect(dbCtx, uploadsDir, pack);

    // Referenced bootstrap returns far fewer than 100 symbols and includes symbolCategories
    const refBoot = (
      await app.inject({
        method: 'GET',
        url: '/api/bootstrap?symbols=referenced',
      })
    ).json();
    expect(refBoot.symbols.length).toBeLessThan(10);
    expect(refBoot.symbolCategories).toEqual(
      expect.arrayContaining([
        { category: 'Sport', count: 40 },
        { category: 'Essen', count: 60 },
      ])
    );

    // Picker overview returns category counts, empty topFrequent without usage history, and sections without full symbol arrays
    for (const qs of [
      'limit=12',
      'slotType=activity&limit=12',
      'slotType=meal&limit=12',
      'slotType=duty&limit=12',
      'preferredCategory=Sport&limit=12',
    ]) {
      const ov = (
        await app.inject({
          method: 'GET',
          url: `/api/symbols/picker/overview?${qs}`,
        })
      ).json();
      expect(ov.totalSymbols).toBe(100);
      expect(ov.hasUsageHistory).toBe(false);
      expect(ov.topFrequent).toHaveLength(0);
    }

    const overview = (
      await app.inject({
        method: 'GET',
        url: '/api/symbols/picker/overview?limit=12',
      })
    ).json();
    expect(overview.frequentCategorySections).toHaveLength(2);
    expect(overview.frequentCategorySections[0]).toHaveProperty('representativeSymbol');

    // Recording 1 symbol never pads topFrequent with unused/alphabetical symbols, even for slotType or preferredCategory
    const appleSearch = (
      await app.inject({
        method: 'GET',
        url: '/api/symbols/picker/search?q=apfelsaft&limit=5&offset=0',
      })
    ).json();
    const appleId = appleSearch.items[0].id as string;
    const soccerSearch = (
      await app.inject({
        method: 'GET',
        url: '/api/symbols/picker/search?q=fussballplatz&limit=5&offset=0',
      })
    ).json();
    const soccerId = soccerSearch.items[0].id as string;

    const usage1Res = await app.inject({
      method: 'POST',
      url: '/api/symbols/usage',
      payload: {
        symbolId: appleId,
        templateId: 'tpl-test',
        slotId: 'slot-1',
      },
    });
    expect(usage1Res.statusCode).toBe(200);

    for (const qs of [
      'limit=12',
      'slotType=activity&limit=12',
      'slotType=duty&limit=12',
      'preferredCategory=Sport&limit=12',
    ]) {
      const ov = (
        await app.inject({
          method: 'GET',
          url: `/api/symbols/picker/overview?${qs}`,
        })
      ).json();
      expect(ov.hasUsageHistory).toBe(true);
      expect(ov.topFrequent.map((s: { id: string }) => s.id)).toEqual([appleId]);
    }

    // Meal slots and Special Appointments ignore global usage from other slots
    for (const qs of [
      'slotType=meal&templateId=tpl-test&slotId=slot-lunch&limit=12',
      'slotId=__special_appointments__&templateId=tpl-test&limit=12',
    ]) {
      const ov = (
        await app.inject({
          method: 'GET',
          url: `/api/symbols/picker/overview?${qs}`,
        })
      ).json();
      expect(ov.hasUsageHistory).toBe(false);
      expect(ov.topFrequent).toHaveLength(0);
    }

    // Once used in the meal slot itself, it appears there (without leaking other slots)
    const mealSymSearch = (
      await app.inject({
        method: 'GET',
        url: '/api/symbols/picker/search?q=uebung%2050&limit=5&offset=0',
      })
    ).json();
    const mealSymId = mealSymSearch.items[0].id as string;

    const mealUsageRes = await app.inject({
      method: 'POST',
      url: '/api/symbols/usage',
      payload: {
        symbolId: mealSymId,
        templateId: 'tpl-test',
        slotId: 'slot-lunch',
      },
    });
    expect(mealUsageRes.statusCode).toBe(200);

    const mealOv = (
      await app.inject({
        method: 'GET',
        url: '/api/symbols/picker/overview?slotType=meal&templateId=tpl-test&slotId=slot-lunch&limit=12',
      })
    ).json();
    expect(mealOv.hasUsageHistory).toBe(true);
    expect(mealOv.topFrequent.map((s: { id: string }) => s.id)).toEqual([mealSymId]);

    // Recording a second symbol in preferredCategory boosts it ahead of other used symbols without padding
    const usage2Res = await app.inject({
      method: 'POST',
      url: '/api/symbols/usage',
      payload: {
        symbolId: soccerId,
        templateId: 'tpl-test',
        slotId: 'slot-2',
      },
    });
    expect(usage2Res.statusCode).toBe(200);

    const boostedOverview = (
      await app.inject({
        method: 'GET',
        url: '/api/symbols/picker/overview?preferredCategory=Sport&limit=12',
      })
    ).json();
    expect(boostedOverview.hasUsageHistory).toBe(true);
    expect(boostedOverview.topFrequent.map((s: { id: string }) => s.id)).toEqual([
      soccerId,
      appleId,
      mealSymId,
    ]);

    // Picker branch returns child nodes and paginates properly
    const branchPage1 = (
      await app.inject({
        method: 'GET',
        url: `/api/symbols/picker/branch?path=${encodeURIComponent(JSON.stringify(['Sport']))}&limit=15&offset=0`,
      })
    ).json();
    expect(branchPage1.totalCount).toBe(40);
    expect(branchPage1.items).toHaveLength(15);
    expect(branchPage1.hasMore).toBe(true);
    expect(branchPage1.childNodes.map((c: { name: string }) => c.name)).toEqual([
      'Draußen',
      'Drinnen',
    ]);
    expect(branchPage1.childNodes[0].totalUsage).toBeGreaterThanOrEqual(
      branchPage1.childNodes[1].totalUsage
    );

    // Boosting usages in 'Drinnen' moves it ahead of 'Draußen'
    const drinnenBranch = (
      await app.inject({
        method: 'GET',
        url: `/api/symbols/picker/branch?path=${encodeURIComponent(JSON.stringify(['Sport', 'Drinnen']))}&limit=5&offset=0`,
      })
    ).json();
    const drinnenSymId = drinnenBranch.items[0].id as string;
    for (let i = 0; i < 3; i += 1) {
      await app.inject({
        method: 'POST',
        url: '/api/symbols/usage',
        payload: { symbolId: drinnenSymId, templateId: 'tpl-test', slotId: 'slot-indoor' },
      });
    }
    const branchAfterBoost = (
      await app.inject({
        method: 'GET',
        url: `/api/symbols/picker/branch?path=${encodeURIComponent(JSON.stringify(['Sport']))}&limit=15&offset=0`,
      })
    ).json();
    expect(branchAfterBoost.childNodes.map((c: { name: string }) => c.name)).toEqual([
      'Drinnen',
      'Draußen',
    ]);
    expect(branchAfterBoost.childNodes[0].totalUsage).toBe(3);

    const branchSub = (
      await app.inject({
        method: 'GET',
        url: `/api/symbols/picker/branch?path=${encodeURIComponent(JSON.stringify(['Sport', 'Draußen']))}&limit=50&offset=0`,
      })
    ).json();
    expect(branchSub.totalCount).toBe(20);
    expect(branchSub.breadcrumbs).toEqual([['Sport'], ['Sport', 'Draußen']]);
    expect(branchSub.hasMore).toBe(false);

    // Picker search supports umlaut folding (fussball -> Fußballplatz)
    const searchRes = (
      await app.inject({
        method: 'GET',
        url: '/api/symbols/picker/search?q=fussball&limit=10&offset=0',
      })
    ).json();
    expect(searchRes.total).toBe(1);
    expect(searchRes.items[0].label).toBe('Fußballplatz');

    // Synonym match
    const synRes = (
      await app.inject({
        method: 'GET',
        url: '/api/symbols/picker/search?q=bolzplatz&limit=10&offset=0',
      })
    ).json();
    expect(synRes.total).toBe(1);
    expect(synRes.items[0].label).toBe('Fußballplatz');

    // Adding a custom symbol invalidates the cache immediately
    const boundary = '----planETestBoundary';
    const bodyParts = [
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="label"\r\n\r\nKänguru\r\n` +
          `--${boundary}\r\nContent-Disposition: form-data; name="category"\r\n\r\nTiere\r\n` +
          `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="k.webp"\r\nContent-Type: image/webp\r\n\r\n`
      ),
      dummyWebp,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ];
    const uploadRes = await app.inject({
      method: 'POST',
      url: '/api/symbols',
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: Buffer.concat(bodyParts),
    });
    expect(uploadRes.statusCode).toBe(201);

    const afterSearch = (
      await app.inject({
        method: 'GET',
        url: '/api/symbols/picker/search?q=kaenguru&limit=10&offset=0',
      })
    ).json();
    expect(afterSearch.total).toBe(1);
    expect(afterSearch.items[0].label).toBe('Känguru');

    const afterOverview = (
      await app.inject({
        method: 'GET',
        url: '/api/symbols/picker/overview?limit=12',
      })
    ).json();
    expect(afterOverview.totalSymbols).toBe(101);
  });

  it('scopes picker and library symbol searches to the active interface language translations', async () => {
    const uploadsDir = makeTempDir('plan-e-lang-upl-');
    const templatesDir = makeTempDir('plan-e-lang-tpl-');
    const { app, dbCtx } = await buildApp({
      dbPath: ':memory:',
      uploadsDir,
      templatesDir,
      watchTemplates: false,
      logger: false,
    });
    appsToClose.push(() => app.close());

    const dummyWebp = await sharp({
      create: { width: 10, height: 10, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 1 } },
    })
      .webp()
      .toBuffer();

    await importPackDirect(dbCtx, uploadsDir, {
      libraryId: 'lib-lang-test',
      name: 'Lang Test',
      description: '',
      symbols: [
        {
          externalId: 'breite',
          label: 'Breite',
          category: 'Konzepte',
          categoryPaths: [['Konzepte']],
          tags: [],
          synonyms: [],
          translations: {
            en: 'Width',
            pl: 'Szerokość',
          },
          imageBuffer: dummyWebp,
          imageExt: 'webp',
        },
      ],
    });

    // German (default and explicit): Polish "Szerokość" must not match "zero", English "Width" must not match "width"
    for (const langParam of ['', '&lang=de']) {
      const pickerZero = (
        await app.inject({
          method: 'GET',
          url: `/api/symbols/picker/search?q=zero&limit=10&offset=0${langParam}`,
        })
      ).json();
      expect(pickerZero.total).toBe(0);

      const libZero = (
        await app.inject({
          method: 'GET',
          url: `/api/symbols/search?q=zero&libraryId=lib-lang-test&limit=10&offset=0${langParam}`,
        })
      ).json();
      expect(libZero.total).toBe(0);

      const pickerWidth = (
        await app.inject({
          method: 'GET',
          url: `/api/symbols/picker/search?q=width&limit=10&offset=0${langParam}`,
        })
      ).json();
      expect(pickerWidth.total).toBe(0);

      const libWidth = (
        await app.inject({
          method: 'GET',
          url: `/api/symbols/search?q=width&libraryId=lib-lang-test&limit=10&offset=0${langParam}`,
        })
      ).json();
      expect(libWidth.total).toBe(0);
    }

    // Active Polish locale matches "Szerokość"
    const pickerPl = (
      await app.inject({
        method: 'GET',
        url: '/api/symbols/picker/search?q=zero&lang=pl&limit=10&offset=0',
      })
    ).json();
    expect(pickerPl.total).toBe(1);
    expect(pickerPl.items[0].label).toBe('Breite');

    const libPl = (
      await app.inject({
        method: 'GET',
        url: '/api/symbols/search?q=zero&lang=pl&libraryId=lib-lang-test&limit=10&offset=0',
      })
    ).json();
    expect(libPl.total).toBe(1);
    expect(libPl.items[0].label).toBe('Breite');

    // Active English locale matches "Width" (and NOT Polish "zero")
    const pickerEn = (
      await app.inject({
        method: 'GET',
        url: '/api/symbols/picker/search?q=width&lang=en&limit=10&offset=0',
      })
    ).json();
    expect(pickerEn.total).toBe(1);
    expect(pickerEn.items[0].label).toBe('Breite');

    const libEnZero = (
      await app.inject({
        method: 'GET',
        url: '/api/symbols/search?q=zero&lang=en&libraryId=lib-lang-test&limit=10&offset=0',
      })
    ).json();
    expect(libEnZero.total).toBe(0);
  });
});
