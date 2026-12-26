import {
  buildTemplateSlotContextKey,
  ROLE_COLORS,
  SPECIAL_APPOINTMENTS_SLOT_KEY,
  type DutyAssignmentRecord,
  type Person,
} from '@plan-e/shared';
import { and, eq } from 'drizzle-orm';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  DEFAULT_CLIENT_DISPLAY_ID,
  DEFAULT_TEMPLATE_ID,
  ensureBootstrapData,
  WEEKEND_TEMPLATE_ID,
} from '../db/bootstrap.js';
import { createDatabase, type DatabaseContext } from '../db/index.js';
import {
  displaysTable,
  displayViewAssignmentsTable,
  dutiesTable,
  dutyAssignmentsTable,
  peopleTable,
  symbolsTable,
  symbolUsageHistoryTable,
  symbolUsageStatsTable,
} from '../db/schema.js';
import { unlinkUploadIfOwned } from '../lib/multipart.js';
import { listDuties } from '../services/dutyService.js';
import { getLocalTodayDate } from '../services/repository.js';
import { upsertSymbolUsageStat } from '../services/symbolService.js';
import { TemplateFileStore } from '../services/templateFileStore.js';

type Gender = 'female' | 'male';

interface FirstNameEntry {
  name: string;
  gender: Gender;
}

const FIRST_NAMES: readonly FirstNameEntry[] = [
  { name: 'Anna', gender: 'female' },
  { name: 'Ben', gender: 'male' },
  { name: 'Clara', gender: 'female' },
  { name: 'David', gender: 'male' },
  { name: 'Elena', gender: 'female' },
  { name: 'Felix', gender: 'male' },
  { name: 'Greta', gender: 'female' },
  { name: 'Hannah', gender: 'female' },
  { name: 'Jonas', gender: 'male' },
  { name: 'Julia', gender: 'female' },
  { name: 'Klara', gender: 'female' },
  { name: 'Lukas', gender: 'male' },
  { name: 'Lea', gender: 'female' },
  { name: 'Leon', gender: 'male' },
  { name: 'Marie', gender: 'female' },
  { name: 'Markus', gender: 'male' },
  { name: 'Max', gender: 'male' },
  { name: 'Mia', gender: 'female' },
  { name: 'Moritz', gender: 'male' },
  { name: 'Nele', gender: 'female' },
  { name: 'Noah', gender: 'male' },
  { name: 'Paul', gender: 'male' },
  { name: 'Paula', gender: 'female' },
  { name: 'Sarah', gender: 'female' },
  { name: 'Simon', gender: 'male' },
  { name: 'Sofia', gender: 'female' },
  { name: 'Tim', gender: 'male' },
  { name: 'Tobias', gender: 'male' },
  { name: 'Tom', gender: 'male' },
  { name: 'Zoe', gender: 'female' },
];

const LAST_NAMES = [
  'Albrecht',
  'Bauer',
  'Becker',
  'Berger',
  'Braun',
  'Fischer',
  'Frank',
  'Fuchs',
  'Hartmann',
  'Hoffmann',
  'Huber',
  'Jung',
  'Keller',
  'Klein',
  'Koch',
  'Krause',
  'Krüger',
  'Lange',
  'Lehmann',
  'Maier',
  'Meyer',
  'Müller',
  'Neumann',
  'Richter',
  'Schäfer',
  'Schmidt',
  'Schneider',
  'Schulz',
  'Wagner',
  'Weber',
];

const STAFF_TITLES = [
  'Betreuung',
  'Pflegefachkraft',
  'Praxisbegleitung',
  'Gruppenleitung',
];

const PORTRAIT_INDEX_LIMIT = 100;
const PORTRAIT_FETCH_TIMEOUT_MS = 5000;

export type PortraitFetcher = (gender: Gender, index: number) => Promise<Buffer | null>;

export interface SeedRandomPeopleOptions {
  staffCount?: number;
  clientCount?: number;
  reset?: boolean;
  uploadsDir?: string;
  fetchPortrait?: PortraitFetcher;
  seedDutyHistory?: boolean;
  seedSymbolUsage?: boolean;
  referenceDate?: string;
}

export interface SeedSymbolUsageOptions {
  reset?: boolean;
  referenceDate?: string;
}

export interface SeedSymbolUsageResult {
  seededStatsCount: number;
  seededHistoryCount: number;
}

export interface SeedRandomPeopleResult {
  createdStaff: Person[];
  createdClients: Person[];
  createdDutyAssignments: DutyAssignmentRecord[];
  symbolUsage: SeedSymbolUsageResult;
}

function pickRandom<T>(items: readonly T[]): T {
  return items[crypto.randomInt(items.length)];
}

function shuffleArray<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function subtractDaysFromIsoDate(isoDate: string, days: number): string {
  const [yearStr, monthStr, dayStr] = isoDate.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const utc = new Date(Date.UTC(year, month - 1, day - days));
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const d = String(utc.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Content-driven baseline global popularity counts across the 137 built-in symbols.
 * Everyday staples receive high counts (18-40), weekly items medium counts (5-14),
 * occasional/niche items low counts (1-3), and rare/seasonal cards stay at 0.
 */
const GLOBAL_BASE_USAGE_COUNTS: Record<string, number> = {
  // Meals
  'sym-breakfast': 28,
  'sym-lunch': 32,
  'sym-coffee-break': 24,
  'sym-dinner': 22,
  'sym-pray': 8,
  'sym-eat-meal': 12,
  // Activities (36)
  'sym-walk': 38,
  'sym-games': 32,
  'sym-crafts': 28,
  'sym-music': 26,
  'sym-garden': 24,
  'sym-sports': 18,
  'sym-group-round': 18,
  'sym-rest': 14,
  'sym-shopping': 12,
  'sym-baking-cooking': 11,
  'sym-puzzle': 11,
  'sym-reading-aloud': 11,
  'sym-ball-games': 10,
  'sym-dance': 9,
  'sym-table-tennis': 8,
  'sym-trampoline': 8,
  'sym-pottery': 7,
  'sym-woodwork': 7,
  'sym-choir': 7,
  'sym-paper-cutting': 8,
  'sym-snoezelen': 9,
  'sym-audio-play': 8,
  'sym-computer-tablet': 7,
  'sym-wheelchair-trip': 6,
  'sym-bowling': 3,
  'sym-cinema': 3,
  'sym-photography': 2,
  'sym-shopping-stroll': 2,
  'sym-zoo': 4,
  'sym-picnic': 2,
  'sym-birthday': 0,
  'sym-sex': 0,
  'sym-cuddling': 0,
  'sym-kissing': 0,
  'sym-masturbation': 0,
  'sym-private-time': 0,
  // Places (16)
  'sym-place-playground': 24,
  'sym-place-supermarket': 22,
  'sym-place-park': 18,
  'sym-place-group-room': 16,
  'sym-place-living-room': 12,
  'sym-place-kitchen': 12,
  'sym-place-dining-hall': 12,
  'sym-place-terrace': 11,
  'sym-place-leisure-area': 10,
  'sym-place-workshop': 9,
  'sym-place-quiet-room': 9,
  'sym-place-cafe': 9,
  'sym-place-bakery': 8,
  'sym-place-pool': 7,
  'sym-place-library': 3,
  'sym-place-farm': 2,
  // Vehicles (10)
  'sym-vehicle-minibus': 26,
  'sym-vehicle-bicycle': 22,
  'sym-vehicle-bus': 24,
  'sym-vehicle-car': 12,
  'sym-vehicle-train': 8,
  'sym-vehicle-tram': 7,
  'sym-vehicle-wheelchair': 10,
  'sym-vehicle-taxi': 3,
  'sym-vehicle-trike': 2,
  'sym-vehicle-ferry': 0,
  // Therapy (11)
  'sym-physio': 28,
  'sym-therapy-ergo': 24,
  'sym-therapy-music': 12,
  'sym-therapy-swim': 9,
  'sym-therapy-movement': 10,
  'sym-therapy-psychology': 8,
  'sym-therapy-relaxation': 8,
  'sym-therapy-riding': 3,
  'sym-therapy-animal': 3,
  'sym-therapy-breathing': 2,
  'sym-therapy-light': 0,
  // School (10)
  'sym-school-math': 22,
  'sym-school-read-write': 24,
  'sym-school-art': 11,
  'sym-school-homework': 10,
  'sym-school-computer': 9,
  'sym-school-time': 8,
  'sym-school-money': 9,
  'sym-school-nature': 7,
  'sym-school-craft': 4,
  'sym-school-cooking': 4,
  // Food (20)
  'sym-water': 36,
  'sym-coffee': 30,
  'sym-food-bread': 28,
  'sym-food-fruit': 26,
  'sym-food-pasta': 26,
  'sym-food-potatoes': 14,
  'sym-food-soup': 12,
  'sym-food-meat-fish': 12,
  'sym-food-salad': 12,
  'sym-food-cheese-sausage': 12,
  'sym-food-muesli': 10,
  'sym-food-rice': 9,
  'sym-food-pizza': 10,
  'sym-food-cake-tea': 10,
  'sym-food-yogurt': 9,
  'sym-food-cookies': 8,
  'sym-tea-juice': 11,
  'sym-food-fish': 4,
  'sym-food-icecream': 3,
  'sym-cocoa': 3,
  // Duties (10)
  'sym-kitchen-duty': 30,
  'sym-set-table': 28,
  'sym-wipe-table': 14,
  'sym-dishwasher': 13,
  'sym-trash': 11,
  'sym-water-plants': 9,
  'sym-make-bed': 10,
  'sym-get-mail': 4,
  'sym-fold-laundry': 4,
  'sym-sweep-vacuum': 4,
  // Appointments (12)
  'sym-doctor': 24,
  'sym-picked-up': 26,
  'sym-speech-therapy': 22,
  'sym-visit': 12,
  'sym-afternoon-school': 11,
  'sym-appt-workshop': 9,
  'sym-hairdresser': 4,
  'sym-appt-dentist': 3,
  'sym-appt-eye-doctor': 2,
  'sym-appt-pharmacy': 3,
  'sym-appt-office': 0,
  'sym-appt-family-party': 0,
  // Hygiene (6)
  'sym-brush-teeth': 26,
  'sym-wash-hands': 30,
  'sym-shower': 12,
  'sym-comb-hair': 10,
  'sym-toilet': 11,
  'sym-bath': 3,
};

interface TemplateSlotSeedSpec {
  templateId: string;
  slotId: string;
  timeOfDay: string;
  entries: Array<{ symbolId: string; count: number }>;
}

const TEMPLATE_SLOT_USAGE_SPECS: readonly TemplateSlotSeedSpec[] = [
  {
    templateId: DEFAULT_TEMPLATE_ID,
    slotId: 'slot-forenoon',
    timeOfDay: '10:00:00.000Z',
    entries: [
      { symbolId: 'sym-group-round', count: 7 },
      { symbolId: 'sym-crafts', count: 6 },
      { symbolId: 'sym-school-math', count: 5 },
      { symbolId: 'sym-school-read-write', count: 5 },
      { symbolId: 'sym-music', count: 4 },
      { symbolId: 'sym-place-workshop', count: 3 },
      { symbolId: 'sym-sports', count: 3 },
    ],
  },
  {
    templateId: DEFAULT_TEMPLATE_ID,
    slotId: 'slot-lunch',
    timeOfDay: '12:30:00.000Z',
    entries: [
      { symbolId: 'sym-food-pasta', count: 8 },
      { symbolId: 'sym-water', count: 7 },
      { symbolId: 'sym-food-potatoes', count: 6 },
      { symbolId: 'sym-food-soup', count: 5 },
      { symbolId: 'sym-food-salad', count: 4 },
      { symbolId: 'sym-food-meat-fish', count: 4 },
      { symbolId: 'sym-food-fruit', count: 4 },
    ],
  },
  {
    templateId: DEFAULT_TEMPLATE_ID,
    slotId: 'slot-afternoon',
    timeOfDay: '14:00:00.000Z',
    entries: [
      { symbolId: 'sym-walk', count: 8 },
      { symbolId: 'sym-games', count: 7 },
      { symbolId: 'sym-garden', count: 6 },
      { symbolId: 'sym-place-playground', count: 5 },
      { symbolId: 'sym-place-supermarket', count: 4 },
      { symbolId: 'sym-vehicle-minibus', count: 4 },
      { symbolId: 'sym-coffee', count: 4 },
      { symbolId: 'sym-rest', count: 3 },
    ],
  },
  {
    templateId: DEFAULT_TEMPLATE_ID,
    slotId: SPECIAL_APPOINTMENTS_SLOT_KEY,
    timeOfDay: '15:00:00.000Z',
    entries: [
      { symbolId: 'sym-doctor', count: 6 },
      { symbolId: 'sym-picked-up', count: 6 },
      { symbolId: 'sym-speech-therapy', count: 5 },
      { symbolId: 'sym-physio', count: 5 },
      { symbolId: 'sym-therapy-ergo', count: 4 },
      { symbolId: 'sym-visit', count: 3 },
      { symbolId: 'sym-hairdresser', count: 2 },
    ],
  },
  {
    templateId: WEEKEND_TEMPLATE_ID,
    slotId: 'slot-wk-forenoon',
    timeOfDay: '10:30:00.000Z',
    entries: [
      { symbolId: 'sym-puzzle', count: 5 },
      { symbolId: 'sym-reading-aloud', count: 5 },
      { symbolId: 'sym-baking-cooking', count: 4 },
      { symbolId: 'sym-music', count: 3 },
      { symbolId: 'sym-audio-play', count: 3 },
      { symbolId: 'sym-food-muesli', count: 2 },
    ],
  },
  {
    templateId: WEEKEND_TEMPLATE_ID,
    slotId: 'slot-wk-lunch',
    timeOfDay: '12:30:00.000Z',
    entries: [
      { symbolId: 'sym-food-pizza', count: 6 },
      { symbolId: 'sym-food-cake-tea', count: 5 },
      { symbolId: 'sym-coffee', count: 5 },
      { symbolId: 'sym-food-icecream', count: 3 },
      { symbolId: 'sym-food-bread', count: 3 },
      { symbolId: 'sym-tea-juice', count: 3 },
    ],
  },
  {
    templateId: WEEKEND_TEMPLATE_ID,
    slotId: 'slot-wk-afternoon',
    timeOfDay: '14:30:00.000Z',
    entries: [
      { symbolId: 'sym-place-park', count: 6 },
      { symbolId: 'sym-place-cafe', count: 5 },
      { symbolId: 'sym-vehicle-bus', count: 5 },
      { symbolId: 'sym-vehicle-bicycle', count: 4 },
      { symbolId: 'sym-zoo', count: 4 },
      { symbolId: 'sym-vehicle-train', count: 3 },
      { symbolId: 'sym-place-bakery', count: 3 },
      { symbolId: 'sym-picnic', count: 2 },
    ],
  },
];

function applySymbolUsageSeedInTx(
  dbCtx: DatabaseContext,
  options: SeedSymbolUsageOptions
): SeedSymbolUsageResult {
  const reset = options.reset ?? false;
  const referenceDate = options.referenceDate ?? getLocalTodayDate();

  if (reset) {
    dbCtx.db.delete(symbolUsageHistoryTable).run();
    dbCtx.db.delete(symbolUsageStatsTable).run();
  }

  const allSymbols = dbCtx.db
    .select({
      id: symbolsTable.id,
      label: symbolsTable.label,
      category: symbolsTable.category,
    })
    .from(symbolsTable)
    .all();

  if (allSymbols.length === 0) {
    return { seededStatsCount: 0, seededHistoryCount: 0 };
  }

  const byId = new Map(allSymbols.map((s) => [s.id, s]));
  const byLabel = new Map<string, string>();
  for (const s of allSymbols) {
    const key = s.label.trim().toLowerCase();
    if (!byLabel.has(key)) byLabel.set(key, s.id);
  }

  // Library-agnostic heuristic resolver: prefer exact ID, then label, then deterministic fallback
  const LABEL_FALLBACKS: Record<string, string[]> = {
    'sym-breakfast': ['frühstück'],
    'sym-lunch': ['mittagessen'],
    'sym-coffee-break': ['tee-zeit', 'tee', 'kaffee'],
    'sym-dinner': ['abendessen'],
    'sym-walk': ['spaziergang', 'spazieren'],
    'sym-games': ['gesellschaftsspiele', 'spiel', 'spiele'],
    'sym-crafts': ['basteln & malen', 'basteln', 'malen'],
    'sym-music': ['musik & singen', 'musik', 'singen'],
    'sym-garden': ['garten'],
    'sym-sports': ['sport'],
    'sym-group-round': ['gruppenrunde', 'kreis'],
    'sym-rest': ['pause', 'ausruhen'],
    'sym-shopping': ['einkaufen'],
    'sym-baking-cooking': ['backen', 'kochen'],
    'sym-puzzle': ['puzzle'],
    'sym-reading-aloud': ['vorlesen', 'lesen'],
    'sym-water': ['wasser'],
    'sym-coffee': ['kaffee'],
    'sym-food-pasta': ['nudeln', 'pasta'],
    'sym-food-potatoes': ['kartoffeln'],
    'sym-food-soup': ['suppe'],
    'sym-food-salad': ['salat'],
    'sym-food-fruit': ['obst', 'apfel'],
    'sym-food-bread': ['brot'],
    'sym-food-pizza': ['pizza'],
    'sym-food-icecream': ['eis'],
    'sym-kitchen-duty': ['küchendienst', 'küche'],
    'sym-doctor': ['arzt', 'arzttermin'],
    'sym-picked-up': ['abgeholt', 'abholen'],
    'sym-speech-therapy': ['logopädie'],
    'sym-physio': ['physiotherapie'],
    'sym-therapy-ergo': ['ergotherapie'],
    'sym-visit': ['besuch'],
    'sym-hairdresser': ['friseur'],
    'sym-place-park': ['park'],
    'sym-place-cafe': ['café', 'cafe'],
    'sym-place-playground': ['spielplatz'],
    'sym-place-supermarket': ['supermarkt'],
    'sym-place-bakery': ['bäckerei'],
    'sym-vehicle-bus': ['bus'],
    'sym-vehicle-minibus': ['kleinbus', 'bus'],
    'sym-vehicle-bicycle': ['fahrrad'],
    'sym-vehicle-train': ['zug'],
    'sym-zoo': ['zoo'],
    'sym-picnic': ['picknick'],
  };

  const resolveSeedSymbolId = (legacyId: string): string | null => {
    if (byId.has(legacyId)) return legacyId;
    const candidates = LABEL_FALLBACKS[legacyId] ?? [];
    for (const label of candidates) {
      const match = byLabel.get(label);
      if (match) return match;
    }
    return null;
  };

  let seededStatsCount = 0;
  let seededHistoryCount = 0;
  const slotTotalsBySymbol = new Map<string, number>();

  for (const spec of TEMPLATE_SLOT_USAGE_SPECS) {
    for (let entryIdx = 0; entryIdx < spec.entries.length; entryIdx += 1) {
      const { symbolId: legacyId, count } = spec.entries[entryIdx];
      const symbolId = resolveSeedSymbolId(legacyId);
      if (!symbolId) continue;

      let insertedForSlot = 0;
      let latestUsedAt = '';

      for (let k = 0; k < count; k += 1) {
        const daysAgo = k * 2 + (entryIdx % 3) + 1;
        const planDate = subtractDaysFromIsoDate(referenceDate, daysAgo);
        const usedAt = `${planDate}T${spec.timeOfDay}`;
        if (!latestUsedAt || usedAt > latestUsedAt) {
          latestUsedAt = usedAt;
        }

        const alreadyExists = reset
          ? false
          : Boolean(
              dbCtx.db
                .select({ id: symbolUsageHistoryTable.id })
                .from(symbolUsageHistoryTable)
                .where(
                  and(
                    eq(symbolUsageHistoryTable.planDate, planDate),
                    eq(symbolUsageHistoryTable.templateId, spec.templateId),
                    eq(symbolUsageHistoryTable.slotId, spec.slotId),
                    eq(symbolUsageHistoryTable.symbolId, symbolId)
                  )
                )
                .get()
            );

        if (!alreadyExists) {
          dbCtx.db
            .insert(symbolUsageHistoryTable)
            .values({
              id: `uh-seed-${crypto.randomUUID().slice(0, 8)}`,
              symbolId,
              templateId: spec.templateId,
              slotId: spec.slotId,
              planDate,
              usedAt,
            })
            .run();
          seededHistoryCount += 1;
          insertedForSlot += 1;
        }
      }

      if (insertedForSlot > 0) {
        upsertSymbolUsageStat(
          dbCtx.db,
          symbolId,
          buildTemplateSlotContextKey(spec.templateId, spec.slotId),
          latestUsedAt,
          count,
          'min'
        );
        seededStatsCount += 1;

        upsertSymbolUsageStat(
          dbCtx.db,
          symbolId,
          `slot:${spec.slotId}`,
          latestUsedAt,
          count,
          'min'
        );
        seededStatsCount += 1;
      }

      slotTotalsBySymbol.set(symbolId, (slotTotalsBySymbol.get(symbolId) ?? 0) + count);
    }
  }

  // Apply base global counts for resolved known symbols
  const resolvedBaseCounts = new Map<string, number>();
  for (const [legacyId, baseCount] of Object.entries(GLOBAL_BASE_USAGE_COUNTS)) {
    const resolvedId = resolveSeedSymbolId(legacyId);
    if (!resolvedId) continue;
    resolvedBaseCounts.set(
      resolvedId,
      Math.max(resolvedBaseCounts.get(resolvedId) ?? 0, baseCount)
    );
  }

  // If few heuristics matched (e.g. a brand-new external pack), give deterministic spread
  // across a sample of active symbols so the picker starts with populated rankings.
  if (resolvedBaseCounts.size < Math.min(12, allSymbols.length)) {
    const sampleCount = Math.min(40, allSymbols.length);
    for (let i = 0; i < sampleCount; i += 1) {
      const sym = allSymbols[i];
      const syntheticCount = Math.max(2, 32 - (i % 15) * 2);
      resolvedBaseCounts.set(
        sym.id,
        Math.max(resolvedBaseCounts.get(sym.id) ?? 0, syntheticCount)
      );
    }
  }

  const allSeededGlobalIds = new Set([
    ...resolvedBaseCounts.keys(),
    ...slotTotalsBySymbol.keys(),
  ]);

  let idxOffset = 0;
  for (const symbolId of allSeededGlobalIds) {
    const baseCount = resolvedBaseCounts.get(symbolId) ?? 0;
    const slotSum = slotTotalsBySymbol.get(symbolId) ?? 0;
    const targetGlobal = Math.max(baseCount, slotSum);
    if (targetGlobal <= 0) continue;

    const daysAgo = (idxOffset % 14) + 1;
    idxOffset += 1;
    const lastUsedAt = `${subtractDaysFromIsoDate(referenceDate, daysAgo)}T11:00:00.000Z`;
    upsertSymbolUsageStat(dbCtx.db, symbolId, 'global', lastUsedAt, targetGlobal, 'min');
    seededStatsCount += 1;
  }

  return { seededStatsCount, seededHistoryCount };
}

/**
 * Seeds content-weighted global symbol usage stats and realistic `template -> slot`
 * history entries across `basis-tagesplan` and `wochenende` so Morning vs. Afternoon
 * and Weekday vs. Weekend naturally surface different top cards.
 */
export function seedSymbolUsageFrequencies(
  dbCtx: DatabaseContext,
  options: SeedSymbolUsageOptions = {}
): SeedSymbolUsageResult {
  const tx = dbCtx.sqlite.transaction(() => applySymbolUsageSeedInTx(dbCtx, options));
  return tx();
}

function generateUniqueName(usedNames: Set<string>): { name: string; gender: Gender } {
  for (let attempt = 0; attempt < 200; attempt++) {
    const first = pickRandom(FIRST_NAMES);
    const candidate = `${first.name} ${pickRandom(LAST_NAMES)}`;
    if (!usedNames.has(candidate)) {
      usedNames.add(candidate);
      return { name: candidate, gender: first.gender };
    }
  }
  const first = pickRandom(FIRST_NAMES);
  const base = `${first.name} ${pickRandom(LAST_NAMES)}`;
  let suffix = 2;
  while (usedNames.has(`${base} ${suffix}`)) {
    suffix += 1;
  }
  const unique = `${base} ${suffix}`;
  usedNames.add(unique);
  return { name: unique, gender: first.gender };
}

function pickUniquePortraitIndex(usedIndices: Set<number>): number {
  if (usedIndices.size >= PORTRAIT_INDEX_LIMIT) {
    return crypto.randomInt(PORTRAIT_INDEX_LIMIT);
  }
  let idx = crypto.randomInt(PORTRAIT_INDEX_LIMIT);
  while (usedIndices.has(idx)) {
    idx = crypto.randomInt(PORTRAIT_INDEX_LIMIT);
  }
  usedIndices.add(idx);
  return idx;
}

/**
 * Fetches a gender-matched portrait JPEG from randomuser.me, returning null on error/timeout.
 */
async function defaultFetchPortrait(gender: Gender, index: number): Promise<Buffer | null> {
  const folder = gender === 'female' ? 'women' : 'men';
  const url = `https://randomuser.me/api/portraits/${folder}/${index}.jpg`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(PORTRAIT_FETCH_TIMEOUT_MS) });
    if (!res.ok) {
      console.warn(`Warning: portrait download failed (${res.status}) for ${url}; falling back to initials.`);
      return null;
    }
    const contentType = res.headers.get('content-type');
    if (contentType && !contentType.toLowerCase().startsWith('image/')) {
      console.warn(`Warning: unexpected content-type "${contentType}" for ${url}; falling back to initials.`);
      return null;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0) {
      console.warn(`Warning: empty portrait response for ${url}; falling back to initials.`);
      return null;
    }
    return buf;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`Warning: could not fetch portrait ${url} (${message}); falling back to initials.`);
    return null;
  }
}

/**
 * Inserts random staff and client records (plus gender-matched portrait photos when `uploadsDir`
 * is provided) and plausible past duty assignment dates into SQLite inside a single transaction.
 * Optionally clears existing people (and owned uploaded photos) when `reset` is true.
 */
export async function seedRandomPeople(
  dbCtx: DatabaseContext,
  options: SeedRandomPeopleOptions = {}
): Promise<SeedRandomPeopleResult> {
  const staffCount = options.staffCount ?? 4;
  const clientCount = options.clientCount ?? 10;
  const reset = options.reset ?? false;
  const seedDutyHistory = options.seedDutyHistory ?? true;
  const seedSymbolUsage = options.seedSymbolUsage ?? true;
  const fetchPortrait = options.fetchPortrait ?? defaultFetchPortrait;

  const usedNames = reset
    ? new Set<string>()
    : new Set(
        dbCtx.db
          .select({ name: peopleTable.name })
          .from(peopleTable)
          .all()
          .map((r) => r.name)
      );

  const nowIso = new Date().toISOString();
  const planned: Array<{ person: Person; gender: Gender }> = [];

  for (let i = 0; i < staffCount; i++) {
    const { name, gender } = generateUniqueName(usedNames);
    planned.push({
      gender,
      person: {
        id: `person-${crypto.randomUUID().slice(0, 8)}`,
        name,
        role: 'staff',
        photoUrl: null,
        colorHex: ROLE_COLORS.staff,
        staffRoleTitle: STAFF_TITLES[i % STAFF_TITLES.length],
        clientRoom: null,
        presenceMode: 'regular',
        regularWeekdays: null,
        plannedAbsences: [],
        validForDate: null,
        createdAt: nowIso,
      },
    });
  }

  for (let i = 0; i < clientCount; i++) {
    const { name, gender } = generateUniqueName(usedNames);
    planned.push({
      gender,
      person: {
        id: `person-${crypto.randomUUID().slice(0, 8)}`,
        name,
        role: 'client',
        photoUrl: null,
        colorHex: ROLE_COLORS.client,
        staffRoleTitle: null,
        clientRoom: `Zimmer ${i + 1}`,
        presenceMode: 'regular',
        regularWeekdays: null,
        plannedAbsences: [],
        validForDate: null,
        createdAt: nowIso,
      },
    });
  }

  const writtenFiles: string[] = [];

  if (options.uploadsDir && planned.length > 0) {
    const usedIndices: Record<Gender, Set<number>> = {
      female: new Set<number>(),
      male: new Set<number>(),
    };

    const buffers = await Promise.all(
      planned.map(async ({ gender, person }) => {
        const idx = pickUniquePortraitIndex(usedIndices[gender]);
        try {
          return await fetchPortrait(gender, idx);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          console.warn(`Warning: portrait fetch failed for ${person.name} (${message}); falling back to initials.`);
          return null;
        }
      })
    );

    const peopleDir = path.join(options.uploadsDir, 'people');
    let dirEnsured = false;

    for (let i = 0; i < planned.length; i++) {
      const buf = buffers[i];
      if (!buf || buf.length === 0) continue;

      if (!dirEnsured) {
        fs.mkdirSync(peopleDir, { recursive: true });
        dirEnsured = true;
      }

      const person = planned[i].person;
      const filename = `${person.id}-${crypto.randomUUID().slice(0, 8)}.jpg`;
      const fullPath = path.join(peopleDir, filename);
      fs.writeFileSync(fullPath, buf);
      writtenFiles.push(fullPath);
      person.photoUrl = `/media/uploads/people/${filename}`;
    }
  }

  const createdStaff: Person[] = [];
  const createdClients: Person[] = [];
  const createdDutyAssignments: DutyAssignmentRecord[] = [];
  let symbolUsage: SeedSymbolUsageResult = { seededStatsCount: 0, seededHistoryCount: 0 };
  const referenceDate = options.referenceDate ?? getLocalTodayDate();

  const runSeedTx = dbCtx.sqlite.transaction(() => {
    if (reset) {
      if (options.uploadsDir) {
        const existing = dbCtx.db.select().from(peopleTable).all();
        for (const row of existing) {
          unlinkUploadIfOwned(options.uploadsDir, row.photoUrl);
        }
      }
      dbCtx.db.delete(dutyAssignmentsTable).run();
      dbCtx.db.delete(peopleTable).run();
      // Clear stale client exclusions and display target-client bindings referencing deleted clients
      dbCtx.db.update(dutiesTable).set({ excludedClientIdsJson: '[]' }).run();
      dbCtx.db.update(displaysTable).set({ targetClientId: null }).run();
      dbCtx.db.update(displayViewAssignmentsTable).set({ targetClientId: null }).run();
    }

    for (const { person } of planned) {
      dbCtx.db.insert(peopleTable).values(person).run();
      if (person.role === 'staff') {
        createdStaff.push(person);
      } else {
        createdClients.push(person);
      }
    }

    if (createdClients.length > 0) {
      const clientDisp = dbCtx.db
        .select()
        .from(displaysTable)
        .where(eq(displaysTable.id, DEFAULT_CLIENT_DISPLAY_ID))
        .get();
      if (clientDisp && !clientDisp.targetClientId) {
        dbCtx.db
          .update(displaysTable)
          .set({ targetClientId: createdClients[0].id })
          .where(eq(displaysTable.id, DEFAULT_CLIENT_DISPLAY_ID))
          .run();
      }

      const clientDispAssign = dbCtx.db
        .select()
        .from(displayViewAssignmentsTable)
        .where(
          and(
            eq(displayViewAssignmentsTable.displayId, DEFAULT_CLIENT_DISPLAY_ID),
            eq(displayViewAssignmentsTable.templateId, DEFAULT_TEMPLATE_ID)
          )
        )
        .get();
      if (clientDispAssign && !clientDispAssign.targetClientId) {
        dbCtx.db
          .update(displayViewAssignmentsTable)
          .set({ targetClientId: createdClients[0].id })
          .where(eq(displayViewAssignmentsTable.id, clientDispAssign.id))
          .run();
      }
    }

    if (seedDutyHistory && createdClients.length > 0) {
      const duties = listDuties(dbCtx.db);
      for (const duty of duties) {
        const excludedSet = new Set(duty.excludedClientIds);
        const eligibleClients = createdClients.filter((c) => !excludedSet.has(c.id));
        if (eligibleClients.length === 0) continue;

        const existingRows = dbCtx.db
          .select({ date: dutyAssignmentsTable.date })
          .from(dutyAssignmentsTable)
          .where(eq(dutyAssignmentsTable.dutyId, duty.id))
          .all();

        const countByDate = new Map<string, number>();
        for (const row of existingRows) {
          countByDate.set(row.date, (countByDate.get(row.date) ?? 0) + 1);
        }

        const shuffled = shuffleArray(eligibleClients);
        const batchSize = Math.max(1, duty.assigneeCount);
        let dayOffset = 1;

        for (let idx = 0; idx < shuffled.length; idx += batchSize) {
          const chunk = shuffled.slice(idx, idx + batchSize);
          let candidateDate = subtractDaysFromIsoDate(referenceDate, dayOffset);
          while ((countByDate.get(candidateDate) ?? 0) >= batchSize) {
            dayOffset += 1;
            candidateDate = subtractDaysFromIsoDate(referenceDate, dayOffset);
          }

          for (const client of chunk) {
            const record: DutyAssignmentRecord = {
              id: `da-${crypto.randomUUID().slice(0, 10)}`,
              date: candidateDate,
              dutyId: duty.id,
              clientId: client.id,
            };
            dbCtx.db
              .insert(dutyAssignmentsTable)
              .values(record)
              .onConflictDoNothing()
              .run();
            countByDate.set(candidateDate, (countByDate.get(candidateDate) ?? 0) + 1);
            createdDutyAssignments.push(record);
          }

          // Occasionally skip a day (25% chance) to mirror weekends/outings
          dayOffset += crypto.randomInt(4) === 0 ? 2 : 1;
        }
      }
    }

    if (seedSymbolUsage) {
      symbolUsage = applySymbolUsageSeedInTx(dbCtx, { reset, referenceDate });
    }
  });

  try {
    runSeedTx();
  } catch (err) {
    for (const filePath of writtenFiles) {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }
    throw err;
  }

  return { createdStaff, createdClients, createdDutyAssignments, symbolUsage };
}

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  if (args.has('--help') || args.has('-h')) {
    console.log('Usage: npm run seed [-- --reset]');
    console.log(
      'Seeds 4 random employees (staff) and 10 random clients with portrait photos, plus plausible past duty assignment dates for existing duties.'
    );
    console.log('Options:');
    console.log('  --reset, -r   Delete existing people (and their photos) before seeding');
    return;
  }

  const reset = args.has('--reset') || args.has('-r');
  const repoRoot = path.resolve(import.meta.dirname, '../../..');
  const dbPath = process.env.DB_PATH ?? path.join(repoRoot, 'data/plan_e.db');
  const uploadsDir = process.env.UPLOADS_DIR ?? path.join(repoRoot, 'data/uploads');
  const templatesDir = process.env.TEMPLATES_DIR ?? path.join(repoRoot, 'data/templates');

  const dbCtx = createDatabase(dbPath);
  const templateFileStore = new TemplateFileStore({ templatesDir, db: dbCtx.db });
  try {
    ensureBootstrapData(dbCtx.db, templateFileStore);
    const { createdStaff, createdClients, createdDutyAssignments, symbolUsage } =
      await seedRandomPeople(dbCtx, {
        staffCount: 4,
        clientCount: 10,
        reset,
        uploadsDir,
      });

    const total = createdStaff.length + createdClients.length;
    const withPhotos = [...createdStaff, ...createdClients].filter((p) => p.photoUrl !== null).length;

    console.log(
      `${reset ? 'Reset existing people and seeded' : 'Seeded'} ${createdStaff.length} employees and ${createdClients.length} clients (${withPhotos}/${total} with portrait photos) into ${dbPath}:`
    );
    console.log(
      `  Staff (${createdStaff.length}): ${createdStaff.map((p) => p.name).join(', ')}`
    );
    console.log(
      `  Clients (${createdClients.length}): ${createdClients.map((p) => p.name).join(', ')}`
    );

    if (createdDutyAssignments.length > 0) {
      const dutyNames = new Map(listDuties(dbCtx.db).map((d) => [d.id, d.name]));
      const byDuty = new Map<string, string[]>();
      for (const rec of createdDutyAssignments) {
        const list = byDuty.get(rec.dutyId) ?? [];
        list.push(rec.date);
        byDuty.set(rec.dutyId, list);
      }
      const dutySummaries = Array.from(byDuty.entries()).map(([dutyId, dates]) => {
        dates.sort();
        const name = dutyNames.get(dutyId) ?? dutyId;
        return `${name}: ${dates.length} (${dates[0]} .. ${dates[dates.length - 1]})`;
      });
      console.log(
        `  Duty history (${createdDutyAssignments.length} past assignments): ${dutySummaries.join('; ')}`
      );
    }

    console.log(
      `  Symbol usage: ${symbolUsage.seededStatsCount} stat rollups, ${symbolUsage.seededHistoryCount} template->slot history entries`
    );
  } finally {
    templateFileStore.close();
    dbCtx.sqlite.close();
  }
}

const isMain =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
