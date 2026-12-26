import { normalizeCategoryPaths } from '@plan-e/shared';
import fs from 'node:fs';
import path from 'node:path';
import { processSymbolImage } from '../imageProcessor.js';
import type {
  NormalizedSymbol,
  NormalizedSymbolPack,
  PackBuildOptions,
  PackScope,
  SymbolImageFormat,
  SymbolPackAdapter,
} from '../types.js';

export const ARASAAC_LIBRARY_ID = 'lib-arasaac';
export const ARASAAC_LIBRARY_NAME = 'ARASAAC Piktogramme';
export const ARASAAC_ATTRIBUTION_DESCRIPTION =
  'ARASAAC Piktogramme — Urheber: Sergio Palao, Herkunft: ARASAAC (http://www.arasaac.org), Lizenz: CC BY-NC-SA 4.0';

export const ARASAAC_API_BASE = 'https://api.arasaac.org/v1';
export const ARASAAC_PRIVATE_CATEGORIES_URL =
  'https://privateapi.arasaac.org/api/categories/de';
export const ARASAAC_STATIC_BASE = 'https://static.arasaac.org';

export interface ArasaacCategoryTreeNode {
  text: string;
  tags?: string[];
  keywords?: string[];
  children?: Record<string, ArasaacCategoryTreeNode>;
}

export type ArasaacCategoryTree = Record<string, ArasaacCategoryTreeNode>;

/**
 * Walks ARASAAC's hierarchical category tree (`privateapi.arasaac.org/api/categories/de`)
 * and maps every lowercase category slug to its full localized German path(s).
 */
export function buildArasaacSlugPathIndex(
  tree: ArasaacCategoryTree
): Map<string, string[][]> {
  const index = new Map<string, string[][]>();

  const walk = (nodes: ArasaacCategoryTree, parentPath: string[]) => {
    for (const [slug, node] of Object.entries(nodes)) {
      const label = node?.text?.trim();
      if (!label) continue;
      const currentPath = [...parentPath, label];
      const key = slug.trim().toLowerCase();
      const existing = index.get(key);
      if (existing) {
        existing.push(currentPath);
      } else {
        index.set(key, [currentPath]);
      }
      if (node.children && typeof node.children === 'object') {
        walk(node.children, currentPath);
      }
    }
  };

  walk(tree, []);
  return index;
}

/** Plan E display languages (primary 'de' + 6 translation targets). */
export const ARASAAC_LANGUAGES = ['de', 'en', 'tr', 'uk', 'ru', 'pl', 'fr'] as const;
export type ArasaacLang = (typeof ARASAAC_LANGUAGES)[number];

export interface ArasaacKeyword {
  keyword: string;
  type?: number;
  plural?: string;
  hasLocution?: boolean;
}

export interface ArasaacRawPictogram {
  _id: number;
  categories?: string[];
  tags?: string[];
  keywords?: ArasaacKeyword[];
  sex?: boolean;
  violence?: boolean;
  aac?: boolean;
  aacColor?: boolean;
  skin?: boolean;
  hair?: boolean;
  lastUpdated?: string;
}

/**
 * Curated ARASAAC native category allowlist focused on residential care / daily living.
 * Used when `--scope curated` (default). `--scope full` disables this filter entirely.
 */
export const CURATED_ARASAAC_CATEGORIES = new Set<string>([
  'routine',
  'gastronomy',
  'beverage',
  'feeding',
  'food',
  'cookery',
  'baking',
  'fruit',
  'vegetable',
  'dessert',
  'corporal hygiene',
  'hygiene product',
  'personal care',
  'physical exercise',
  'sport modality',
  'sport',
  'hobby',
  'leisure',
  'game',
  'board game',
  'toy',
  'music',
  'musical instrument',
  'land transport',
  'air transport',
  'water transport',
  'public transport',
  'transport',
  'building room',
  'building facility',
  'residential building',
  'commercial building',
  'educational task',
  'educational material',
  'special education',
  'medical procedure',
  'therapy',
  'health',
  'household chores',
  'cleaning',
  'feeling',
  'day hours',
  'celebration',
  'party',
]);

/**
 * Native ARASAAC category slugs -> concise readable German names (keeps ARASAAC's native taxonomy).
 */
export const ARASAAC_CATEGORY_LABELS_DE: Record<string, string> = {
  routine: 'Alltagsroutinen',
  gastronomy: 'Gastronomie & Speisen',
  beverage: 'Getränke',
  feeding: 'Ernährung',
  food: 'Lebensmittel',
  cookery: 'Kochen & Küche',
  baking: 'Backen',
  fruit: 'Obst',
  vegetable: 'Gemüse',
  dessert: 'Desserts',
  'corporal hygiene': 'Körperpflege',
  'hygiene product': 'Hygieneartikel',
  'personal care': 'Pflege',
  'physical exercise': 'Bewegung & Sport',
  'sport modality': 'Sportarten',
  'sport material': 'Sportgeräte',
  sport: 'Sport',
  hobby: 'Hobbys',
  leisure: 'Freizeit',
  game: 'Spiele',
  'board game': 'Gesellschaftsspiele',
  toy: 'Spielzeug',
  music: 'Musik',
  'musical instrument': 'Musikinstrumente',
  'land transport': 'Landverkehr',
  'air transport': 'Luftverkehr',
  'water transport': 'Wasserverkehr',
  'public transport': 'Öffentlicher Verkehr',
  transport: 'Verkehrsmittel',
  'building room': 'Räume',
  'building facility': 'Einrichtungen',
  'residential building': 'Wohngebäude',
  'commercial building': 'Geschäfte & Orte',
  'educational task': 'Lernaufgaben',
  'educational material': 'Lernmaterial',
  'special education': 'Förderpädagogik',
  'medical procedure': 'Medizin & Therapie',
  'medical test': 'Untersuchungen',
  therapy: 'Therapie',
  health: 'Gesundheit',
  'health personnel': 'Gesundheitspersonal',
  'sanitary professional': 'Fachpersonal',
  'nursing equipment': 'Pflegehilfsmittel',
  'household chores': 'Hausarbeit',
  cleaning: 'Reinigung',
  feeling: 'Gefühle',
  'day hours': 'Tageszeiten',
  celebration: 'Feste & Feiern',
  party: 'Feiern',
  verb: 'Verben',
  'usual verbs': 'Alltagsverben',
  'core vocabulary-communication': 'Kernwortschatz Kommunikation',
  'core vocabulary-living being': 'Kernwortschatz Lebewesen',
  'core vocabulary-knowledge': 'Kernwortschatz Wissen',
  'core vocabulary-object': 'Kernwortschatz Objekte',
  'qualifying adjective': 'Eigenschaften',
  professional: 'Berufe',
  clothes: 'Kleidung',
  accessories: 'Accessoires',
  family: 'Familie',
  furniture: 'Möbel',
  utensil: 'Utensilien',
  'electrical appliance': 'Elektrogeräte',
  'work tool': 'Werkzeuge',
  'mass media': 'Medien',
  number: 'Zahlen',
  'numeral adjective': 'Zahlwörter',
  country: 'Länder',
  flag: 'Flaggen',
  animal: 'Tiere',
  'domestic animal': 'Haustiere',
  'wild animal': 'Wildtiere',
  'terrestrial animal': 'Landtiere',
  insect: 'Insekten',
  mammal: 'Säugetiere',
  symptom: 'Symptome',
  'human anatomy': 'Körper',
  'human response': 'Reaktionen',
  expression: 'Ausdrücke',
  'signaling system': 'Zeichen & Symbole',
  'disruptive behavior': 'Verhalten',
  christianity: 'Religion',
  construction: 'Bauwerke',
  'covid-19': 'COVID-19',
};

/**
 * Everyday German labels always prioritized in curated mode so starter templates
 * and common residential-care routines always resolve to crisp ARASAAC cards.
 */
const PRIORITY_GERMAN_TERMS = new Set<string>([
  'frühstück',
  'mittagessen',
  'abendessen',
  'tee',
  'tee-zeit',
  'kaffee',
  'kuchen',
  'wasser',
  'saft',
  'milch',
  'kakao',
  'brot',
  'nudeln',
  'pasta',
  'suppe',
  'salat',
  'kartoffeln',
  'reis',
  'pizza',
  'eis',
  'obst',
  'apfel',
  'küchendienst',
  'küche',
  'tisch decken',
  'spülen',
  'geschirr',
  'kochen',
  'backen',
  'putzen',
  'spaziergang',
  'spazieren',
  'spiele',
  'gesellschaftsspiel',
  'puzzle',
  'basteln',
  'malen',
  'zeichnen',
  'musik',
  'singen',
  'tanzen',
  'garten',
  'sport',
  'fußball',
  'schwimmen',
  'turnen',
  'fahrrad',
  'bus',
  'zug',
  'auto',
  'taxi',
  'rollstuhl',
  'physiotherapie',
  'ergotherapie',
  'logopädie',
  'arzt',
  'zahnarzt',
  'krankenhaus',
  'apotheke',
  'friseur',
  'besuch',
  'einkaufen',
  'supermarkt',
  'bäckerei',
  'park',
  'spielplatz',
  'café',
  'kino',
  'zoo',
  'picknick',
  'bibliothek',
  'ausruhen',
  'pause',
  'schlafen',
  'lesen',
  'vorlesen',
  'zähne putzen',
  'hände waschen',
  'duschen',
  'baden',
  'toilette',
  'kämmen',
  'schule',
  'werkstatt',
  'geburtstag',
]);

export function formatArasaacCategoryDe(slug: string): string {
  const normalized = slug.trim().toLowerCase();
  if (!normalized) return 'Allgemein';
  const mapped = ARASAAC_CATEGORY_LABELS_DE[normalized];
  if (mapped) return mapped;
  return normalized
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function capitalizeLabel(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export interface TransformedArasaacEntry {
  arasaacId: number;
  externalId: string;
  label: string;
  category: string;
  subcategory: string | null;
  categoryPaths: string[][];
  tags: string[];
  synonyms: string[];
  translations: Record<string, string>;
  customProps: Record<string, unknown>;
}

/**
 * Pure transformation joining multi-language ARASAAC catalogs by `_id`.
 * Uses ARASAAC's official German category tree when provided so every symbol keeps
 * ALL of its full hierarchical category paths (multi-category, arbitrary depth),
 * and NEVER excludes `sex` or `violence` flagged pictograms per product decision.
 */
export function transformArasaacCatalog(params: {
  catalogsByLang: Partial<Record<ArasaacLang, ArasaacRawPictogram[]>>;
  categoryTree?: ArasaacCategoryTree;
  scope: PackScope;
  curatedMaxCount?: number;
  limit?: number;
}): TransformedArasaacEntry[] {
  const deCatalog = params.catalogsByLang.de ?? [];
  if (deCatalog.length === 0) {
    return [];
  }

  const slugPathIndex = params.categoryTree
    ? buildArasaacSlugPathIndex(params.categoryTree)
    : null;

  // Build O(1) lookup maps for translation languages
  const transMaps = new Map<string, Map<number, string>>();
  for (const lang of ARASAAC_LANGUAGES) {
    if (lang === 'de') continue;
    const list = params.catalogsByLang[lang];
    if (!list) continue;
    const m = new Map<number, string>();
    for (const item of list) {
      const kw = item.keywords?.[0]?.keyword?.trim();
      if (kw) {
        m.set(item._id, capitalizeLabel(kw));
      }
    }
    transMaps.set(lang, m);
  }

  const curatedMax = params.curatedMaxCount ?? 1200;
  const scored: Array<{ entry: TransformedArasaacEntry; score: number }> = [];

  for (const item of deCatalog) {
    const keywords = (item.keywords ?? [])
      .map((k) => k.keyword?.trim())
      .filter((k): k is string => Boolean(k));
    if (keywords.length === 0) continue;

    const primaryRaw = keywords[0];
    const label = capitalizeLabel(primaryRaw);
    const lowerKeywords = keywords.map((k) => k.toLowerCase());

    const rawCats = (item.categories ?? [])
      .map((c) => c.trim().toLowerCase())
      .filter(Boolean);

    const hasCuratedCat = rawCats.some((c) => CURATED_ARASAAC_CATEGORIES.has(c));
    const isPriorityTerm = lowerKeywords.some((k) => PRIORITY_GERMAN_TERMS.has(k));

    if (params.scope === 'curated' && !hasCuratedCat && !isPriorityTerm) {
      continue;
    }

    // Resolve ALL native category slugs into full hierarchical German paths
    const resolvedPaths: string[][] = [];
    for (const slug of rawCats) {
      const treePaths = slugPathIndex?.get(slug);
      if (treePaths && treePaths.length > 0) {
        for (const tp of treePaths) {
          resolvedPaths.push(tp);
        }
      } else {
        resolvedPaths.push([formatArasaacCategoryDe(slug)]);
      }
    }
    const categoryPaths =
      resolvedPaths.length > 0
        ? normalizeCategoryPaths(resolvedPaths)
        : [['Allgemein']];

    const primaryCategory = categoryPaths[0][0];
    const primarySubcategory = categoryPaths[0][1] ?? null;

    // Choose best primary slug solely for relevance scoring in curated mode
    const primaryCatSlug =
      rawCats.find((c) => CURATED_ARASAAC_CATEGORIES.has(c)) ??
      rawCats[0] ??
      'general';

    const synonyms = Array.from(
      new Set(
        keywords
          .slice(1)
          .map((k) => k.trim())
          .filter((k) => k && k.toLowerCase() !== primaryRaw.toLowerCase())
      )
    );

    const tags = Array.from(
      new Set(
        (item.tags ?? [])
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, 12)
      )
    );

    const translations: Record<string, string> = {};
    for (const [lang, map] of transMaps.entries()) {
      const translated = map.get(item._id);
      if (translated) translations[lang] = translated;
    }

    // Priority scoring for curated subset ordering (never filters sex or violence!)
    let score = 0;
    if (lowerKeywords.some((k) => k === primaryRaw.toLowerCase() && PRIORITY_GERMAN_TERMS.has(k))) {
      score += 100;
    } else if (isPriorityTerm) {
      score += 60;
    }
    if (item.aac) score += 25;
    if (primaryCatSlug === 'routine') score += 20;
    if (
      primaryCatSlug === 'gastronomy' ||
      primaryCatSlug === 'beverage' ||
      primaryCatSlug === 'feeding' ||
      primaryCatSlug === 'cookery'
    ) {
      score += 18;
    }
    if (
      primaryCatSlug === 'corporal hygiene' ||
      primaryCatSlug === 'physical exercise' ||
      primaryCatSlug === 'sport modality' ||
      primaryCatSlug === 'land transport'
    ) {
      score += 15;
    }
    // Prefer single concise nouns/labels over long phrases when capping curated set
    if (primaryRaw.split(/\s+/).length <= 2) score += 5;

    scored.push({
      score,
      entry: {
        arasaacId: item._id,
        externalId: `arasaac-${item._id}`,
        label,
        category: primaryCategory,
        subcategory: primarySubcategory,
        categoryPaths,
        tags,
        synonyms,
        translations,
        customProps: {
          source: 'ARASAAC',
          arasaacId: item._id,
          license: 'CC BY-NC-SA 4.0',
          author: 'Sergio Palao',
          ...(item.sex ? { flagSex: true } : {}),
          ...(item.violence ? { flagViolence: true } : {}),
        },
      },
    });
  }

  let selected = scored;
  if (params.scope === 'curated') {
    selected = [...scored]
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return a.entry.label.localeCompare(b.entry.label, 'de');
      })
      .slice(0, curatedMax);
  } else {
    selected.sort((a, b) => a.entry.label.localeCompare(b.entry.label, 'de'));
  }

  const finalEntries = selected.map((s) => s.entry);
  return params.limit ? finalEntries.slice(0, params.limit) : finalEntries;
}

async function fetchJsonWithRetry(url: string, retries = 3): Promise<unknown> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} for ${url}`);
      }
      return await res.json();
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 400 * attempt));
      }
    }
  }
  throw lastErr;
}

async function fetchBufferWithRetry(url: string, retries = 3): Promise<Buffer> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} for ${url}`);
      }
      const arr = await res.arrayBuffer();
      return Buffer.from(arr);
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 400 * attempt));
      }
    }
  }
  throw lastErr;
}

async function loadOrFetchCatalog(
  lang: ArasaacLang,
  cacheDir: string,
  onProgress?: (msg: string) => void
): Promise<ArasaacRawPictogram[]> {
  const catalogPath = path.join(cacheDir, `catalog-${lang}.json`);
  if (fs.existsSync(catalogPath)) {
    return JSON.parse(fs.readFileSync(catalogPath, 'utf-8')) as ArasaacRawPictogram[];
  }
  onProgress?.(`Fetching ARASAAC catalog (${lang})...`);
  const data = (await fetchJsonWithRetry(
    `${ARASAAC_API_BASE}/pictograms/all/${lang}`
  )) as ArasaacRawPictogram[];
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.writeFileSync(catalogPath, JSON.stringify(data));
  return data;
}

async function loadOrFetchAsset(
  arasaacId: number,
  targetFormat: 'webp' | 'png' | 'svg',
  cacheDir: string
): Promise<{ buffer: Buffer; ext: SymbolImageFormat }> {
  if (targetFormat === 'svg') {
    const svgCache = path.join(cacheDir, 'svg', `${arasaacId}.svg`);
    if (fs.existsSync(svgCache)) {
      return { buffer: fs.readFileSync(svgCache), ext: 'svg' };
    }
    const buf = await fetchBufferWithRetry(
      `${ARASAAC_API_BASE}/pictograms/${arasaacId}?download=false&plural=false&color=true`
    );
    fs.mkdirSync(path.dirname(svgCache), { recursive: true });
    fs.writeFileSync(svgCache, buf);
    return { buffer: buf, ext: 'svg' };
  }

  const pngCache = path.join(cacheDir, 'png500', `${arasaacId}.png`);
  let pngBuf: Buffer;
  if (fs.existsSync(pngCache)) {
    pngBuf = fs.readFileSync(pngCache);
  } else {
    pngBuf = await fetchBufferWithRetry(
      `${ARASAAC_STATIC_BASE}/pictograms/${arasaacId}/${arasaacId}_500.png`
    );
    fs.mkdirSync(path.dirname(pngCache), { recursive: true });
    fs.writeFileSync(pngCache, pngBuf);
  }

  return processSymbolImage(pngBuf, {
    targetFormat,
    sourceExt: 'png',
    maxDimension: 500,
  });
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T, idx: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const idx = cursor;
      cursor += 1;
      if (idx >= items.length) break;
      results[idx] = await fn(items[idx], idx);
    }
  });

  await Promise.all(workers);
  return results;
}

async function loadOrFetchCategoryTree(
  cacheDir: string,
  onProgress?: (msg: string) => void
): Promise<ArasaacCategoryTree | undefined> {
  const treePath = path.join(cacheDir, 'categories-de.json');
  if (fs.existsSync(treePath)) {
    const parsed = JSON.parse(fs.readFileSync(treePath, 'utf-8')) as {
      data?: ArasaacCategoryTree;
    };
    return parsed.data ?? (parsed as unknown as ArasaacCategoryTree);
  }
  onProgress?.('Fetching ARASAAC German category tree...');
  try {
    const json = (await fetchJsonWithRetry(ARASAAC_PRIVATE_CATEGORIES_URL)) as {
      data?: ArasaacCategoryTree;
    };
    if (json && json.data && typeof json.data === 'object') {
      fs.mkdirSync(cacheDir, { recursive: true });
      fs.writeFileSync(treePath, JSON.stringify(json));
      return json.data;
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    onProgress?.(`Category tree fetch failed (${message}); falling back to flat labels.`);
  }
  return undefined;
}

export const arasaacAdapter: SymbolPackAdapter = {
  id: 'arasaac',
  description:
    'Lädt farbige ARASAAC-Piktogramme (7 Sprachen, vollständiger Kategoriebaum, 500px WebP, keine Inhaltsfilter).',

  async buildPack(options: PackBuildOptions): Promise<NormalizedSymbolPack> {
    const scope = options.scope ?? 'curated';
    const targetFormat = options.format ?? 'webp';
    const concurrency = Math.max(1, Math.min(options.concurrency ?? 10, 24));
    const cacheDir =
      options.cacheDir ??
      path.resolve(import.meta.dirname, '../../../../../data/cache/arasaac');

    const categoryTree = await loadOrFetchCategoryTree(cacheDir, options.onProgress);

    const catalogsByLang: Partial<Record<ArasaacLang, ArasaacRawPictogram[]>> = {};
    for (const lang of ARASAAC_LANGUAGES) {
      catalogsByLang[lang] = await loadOrFetchCatalog(lang, cacheDir, options.onProgress);
    }

    const entries = transformArasaacCatalog({
      catalogsByLang,
      categoryTree,
      scope,
      limit: options.limit,
    });

    options.onProgress?.(
      `Selected ${entries.length} ARASAAC pictograms (scope=${scope}, format=${targetFormat}). Downloading & converting...`
    );

    let done = 0;
    let skipped = 0;
    const maybeSymbols = await mapWithConcurrency(entries, concurrency, async (entry) => {
      try {
        const asset = await loadOrFetchAsset(entry.arasaacId, targetFormat, cacheDir);
        done += 1;
        if (done % 100 === 0 || done === entries.length) {
          options.onProgress?.(`Processed ${done}/${entries.length} pictograms...`);
        }
        const normalized: NormalizedSymbol = {
          externalId: entry.externalId,
          label: entry.label,
          category: entry.category,
          subcategory: entry.subcategory,
          categoryPaths: entry.categoryPaths,
          tags: entry.tags,
          synonyms: entry.synonyms,
          translations: entry.translations,
          customProps: entry.customProps,
          imageBuffer: asset.buffer,
          imageExt: asset.ext,
        };
        return normalized;
      } catch (err) {
        skipped += 1;
        const message = err instanceof Error ? err.message : String(err);
        options.onProgress?.(
          `Skipped ARASAAC #${entry.arasaacId} (${entry.label}): ${message}`
        );
        return null;
      }
    });

    const symbols = maybeSymbols.filter((s): s is NormalizedSymbol => s !== null);
    if (skipped > 0) {
      options.onProgress?.(`Completed with ${symbols.length} symbols (${skipped} skipped).`);
    }

    return {
      libraryId: options.libraryId ?? ARASAAC_LIBRARY_ID,
      name: options.name ?? ARASAAC_LIBRARY_NAME,
      description: options.description ?? ARASAAC_ATTRIBUTION_DESCRIPTION,
      symbols,
    };
  },
};
