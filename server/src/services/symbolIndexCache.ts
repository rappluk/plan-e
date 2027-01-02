import {
  buildTemplateSlotContextKey,
  categoryPathKey,
  getSymbolCategoryPaths,
  inferPreferredCategory,
  KNOWN_SYMBOL_CATEGORIES,
  normalizeLanguageCode,
  normalizeSearchText,
  SPECIAL_APPOINTMENTS_SLOT_KEY,
  TEMPLATE_SLOT_WEIGHT_BONUS,
  type PickerBranchChildNode,
  type PickerBranchResponse,
  type PickerCategorySectionSummary,
  type PickerOverviewResponse,
  type PickerSearchResponse,
  type SlotType,
  type SymbolCategorySummary,
  type SymbolItem,
  type SymbolUsageStat,
} from '@plan-e/shared';
import { asc, desc } from 'drizzle-orm';
import type { AppDb } from '../db/index.js';
import { symbolLibrariesTable, symbolsTable } from '../db/schema.js';
import { getLocalTodayDate, mapSymbolRow } from './repository.js';

interface PreNormalizedTerm {
  raw: string;
  folded: string;
}

interface SearchableSymbolEntry {
  symbol: SymbolItem;
  labelRank: number;
  rawLabel: string;
  foldedLabel: string;
  secondaryTerms: PreNormalizedTerm[];
  translationTermsByLang: Map<string, PreNormalizedTerm[]>;
  subcategoryTerms: PreNormalizedTerm[];
  roots: string[];
  rootTerms: PreNormalizedTerm[];
  paths: string[][];
}

export interface CachedCategoryInfo {
  category: string;
  count: number;
  representativeSymbol: SymbolItem | null;
}

export interface SymbolIndex {
  forDate: string;
  dataVersion: number;
  enabledSymbols: SymbolItem[];
  byId: Map<string, SymbolItem>;
  byLabelLower: Map<string, SymbolItem>;
  bySynonymOrDeLower: Map<string, SymbolItem>;
  categories: CachedCategoryInfo[];
  symbolsByRoot: Map<string, SymbolItem[]>;
  rootsBySymbolId: Map<string, string[]>;
  pathsBySymbolId: Map<string, string[][]>;
  labelRankById: Map<string, number>;
  searchableEntries: SearchableSymbolEntry[];
  resolveRef: (symbolRef: string) => SymbolItem | null;
}

const cacheByDb = new WeakMap<AppDb, Map<string, SymbolIndex>>();

function readDataVersion(db: AppDb): number {
  try {
    const client = (db as { $client?: { pragma?: (sql: string, opts?: { simple?: boolean }) => unknown } }).$client;
    if (client && typeof client.pragma === 'function') {
      const value = client.pragma('data_version', { simple: true });
      if (typeof value === 'number' && Number.isFinite(value)) {
        return value;
      }
    }
  } catch {
    // Fallback below if underlying handle does not expose pragma()
  }
  return -1;
}

export function invalidateSymbolIndex(db: AppDb): void {
  cacheByDb.delete(db);
}

function toTerm(rawInput: string): PreNormalizedTerm | null {
  const trimmed = rawInput.normalize('NFC').trim();
  if (!trimmed) return null;
  return {
    raw: trimmed.toLowerCase(),
    folded: normalizeSearchText(trimmed),
  };
}

function buildSymbolIndex(db: AppDb, forDate: string, dataVersion: number): SymbolIndex {
  const enabledLibs = db
    .select()
    .from(symbolLibrariesTable)
    .orderBy(desc(symbolLibrariesTable.priority), asc(symbolLibrariesTable.name))
    .all()
    .filter((l) => l.enabled);

  const libPriority = new Map<string, number>(enabledLibs.map((l) => [l.id, l.priority]));

  const rawRows = db
    .select()
    .from(symbolsTable)
    .orderBy(asc(symbolsTable.label))
    .all();

  const enabledSymbols = rawRows
    .filter(
      (s) =>
        libPriority.has(s.libraryId) &&
        (!s.validForDate || s.validForDate === forDate)
    )
    .map(mapSymbolRow)
    .sort((a, b) => {
      const pa = libPriority.get(a.libraryId) ?? 0;
      const pb = libPriority.get(b.libraryId) ?? 0;
      if (pb !== pa) return pb - pa;
      return a.label.localeCompare(b.label, 'de');
    });

  const byId = new Map<string, SymbolItem>();
  const byLabelLower = new Map<string, SymbolItem>();
  const bySynonymOrDeLower = new Map<string, SymbolItem>();
  const symbolsByRoot = new Map<string, SymbolItem[]>();
  const seenIdsByRoot = new Map<string, Set<string>>();
  const representativeByRoot = new Map<string, SymbolItem>();
  const rootsBySymbolId = new Map<string, string[]>();
  const pathsBySymbolId = new Map<string, string[][]>();

  // Pre-compute pure German label rank for fast O(1) tie-breaking
  const labelSorted = [...enabledSymbols].sort((a, b) =>
    a.label.localeCompare(b.label, 'de')
  );
  const labelRankById = new Map<string, number>();
  labelSorted.forEach((s, idx) => {
    labelRankById.set(s.id, idx);
  });

  const searchableEntries: SearchableSymbolEntry[] = [];

  for (const sym of enabledSymbols) {
    byId.set(sym.id, sym);

    const lowerLabel = sym.label.trim().toLowerCase();
    if (lowerLabel && !byLabelLower.has(lowerLabel)) {
      byLabelLower.set(lowerLabel, sym);
    }

    for (const syn of sym.synonyms) {
      const lowerSyn = syn.trim().toLowerCase();
      if (lowerSyn && !bySynonymOrDeLower.has(lowerSyn)) {
        bySynonymOrDeLower.set(lowerSyn, sym);
      }
    }
    const lowerDe = sym.translations.de?.trim().toLowerCase();
    if (lowerDe && !bySynonymOrDeLower.has(lowerDe)) {
      bySynonymOrDeLower.set(lowerDe, sym);
    }

    const paths = getSymbolCategoryPaths(sym);
    pathsBySymbolId.set(sym.id, paths);

    const rootSet = new Set<string>();
    const subSet = new Set<string>();
    for (const p of paths) {
      const root = p[0]?.trim();
      if (root) {
        rootSet.add(root);
        let seen = seenIdsByRoot.get(root);
        if (!seen) {
          seen = new Set<string>();
          seenIdsByRoot.set(root, seen);
        }
        if (!seen.has(sym.id)) {
          seen.add(sym.id);
          const bucket = symbolsByRoot.get(root);
          if (bucket) {
            bucket.push(sym);
          } else {
            symbolsByRoot.set(root, [sym]);
            representativeByRoot.set(root, sym);
          }
        }
      }
      for (let i = 1; i < p.length; i += 1) {
        const seg = p[i]?.trim();
        if (seg) subSet.add(seg);
      }
    }

    const roots = Array.from(rootSet);
    rootsBySymbolId.set(sym.id, roots);

    const secondaryRaw = [
      ...sym.synonyms,
      ...sym.tags,
    ];
    const secondaryTerms: PreNormalizedTerm[] = [];
    for (const term of secondaryRaw) {
      const norm = toTerm(term);
      if (norm) secondaryTerms.push(norm);
    }

    const translationTermsByLang = new Map<string, PreNormalizedTerm[]>();
    for (const [rawLangKey, rawVal] of Object.entries(sym.translations ?? {})) {
      const norm = toTerm(rawVal);
      if (!norm) continue;
      const normKey = normalizeLanguageCode(rawLangKey);
      const baseKey = normKey.split('-')[0];
      const keys = baseKey !== normKey ? [normKey, baseKey] : [normKey];
      for (const k of keys) {
        const list = translationTermsByLang.get(k);
        if (list) {
          list.push(norm);
        } else {
          translationTermsByLang.set(k, [norm]);
        }
      }
    }

    const subcategoryTerms: PreNormalizedTerm[] = [];
    for (const sub of subSet) {
      const norm = toTerm(sub);
      if (norm) subcategoryTerms.push(norm);
    }

    const rootTerms: PreNormalizedTerm[] = [];
    for (const root of roots) {
      const norm = toTerm(root);
      if (norm) rootTerms.push(norm);
    }

    const normLabel = toTerm(sym.label);
    searchableEntries.push({
      symbol: sym,
      labelRank: labelRankById.get(sym.id) ?? Number.MAX_SAFE_INTEGER,
      rawLabel: normLabel?.raw ?? '',
      foldedLabel: normLabel?.folded ?? '',
      secondaryTerms,
      translationTermsByLang,
      subcategoryTerms,
      roots,
      rootTerms,
      paths,
    });
  }

  // Sort symbolsByRoot by German label rank so unscored branch lists are ready in O(1)
  for (const bucket of symbolsByRoot.values()) {
    bucket.sort(
      (a, b) =>
        (labelRankById.get(a.id) ?? 0) - (labelRankById.get(b.id) ?? 0)
    );
  }

  const knownSet = new Set<string>(KNOWN_SYMBOL_CATEGORIES);
  const categories: CachedCategoryInfo[] = [];

  for (const knownCat of KNOWN_SYMBOL_CATEGORIES) {
    const count = seenIdsByRoot.get(knownCat)?.size ?? 0;
    if (count > 0) {
      categories.push({
        category: knownCat,
        count,
        representativeSymbol: representativeByRoot.get(knownCat) ?? null,
      });
    }
  }

  const customCats = Array.from(seenIdsByRoot.keys())
    .filter((cat) => !knownSet.has(cat))
    .sort((a, b) => a.localeCompare(b, 'de'));

  for (const customCat of customCats) {
    categories.push({
      category: customCat,
      count: seenIdsByRoot.get(customCat)!.size,
      representativeSymbol: representativeByRoot.get(customCat) ?? null,
    });
  }

  const resolveRef = (symbolRef: string): SymbolItem | null => {
    const trimmed = symbolRef.trim();
    if (!trimmed) return null;

    const byExactId = byId.get(trimmed);
    if (byExactId) return byExactId;

    const lower = trimmed.toLowerCase();
    const byLabel = byLabelLower.get(lower);
    if (byLabel) return byLabel;

    return bySynonymOrDeLower.get(lower) ?? null;
  };

  return {
    forDate,
    dataVersion,
    enabledSymbols,
    byId,
    byLabelLower,
    bySynonymOrDeLower,
    categories,
    symbolsByRoot,
    rootsBySymbolId,
    pathsBySymbolId,
    labelRankById,
    searchableEntries,
    resolveRef,
  };
}

export function getSymbolIndex(
  db: AppDb,
  forDate = getLocalTodayDate()
): SymbolIndex {
  const dataVersion = readDataVersion(db);
  let byDate = cacheByDb.get(db);
  if (!byDate) {
    byDate = new Map<string, SymbolIndex>();
    cacheByDb.set(db, byDate);
  }

  const existing = byDate.get(forDate);
  if (existing && existing.dataVersion === dataVersion) {
    return existing;
  }

  const rebuilt = buildSymbolIndex(db, forDate, dataVersion);
  byDate.set(forDate, rebuilt);
  return rebuilt;
}

export function toCategorySummaries(index: SymbolIndex): SymbolCategorySummary[] {
  return index.categories.map(({ category, count }) => ({ category, count }));
}

interface UsageMetrics {
  globalUses: number;
  slotUses: number;
  score: number;
  slotLastUsedAt: string;
  globalLastUsedAt: string;
}

function buildUsageMetricsMap(
  usageStats: SymbolUsageStat[],
  templateId?: string,
  slotId?: string
): Map<string, UsageMetrics> {
  const map = new Map<string, UsageMetrics>();
  const slotCtx =
    templateId && slotId
      ? buildTemplateSlotContextKey(templateId, slotId)
      : slotId
        ? `slot:${slotId}`
        : null;

  for (const stat of usageStats) {
    if (stat.useCount <= 0) continue;
    if (stat.contextKey !== 'global' && (slotCtx === null || stat.contextKey !== slotCtx)) {
      continue;
    }

    const prev = map.get(stat.symbolId) ?? {
      globalUses: 0,
      slotUses: 0,
      score: 0,
      slotLastUsedAt: '',
      globalLastUsedAt: '',
    };

    if (stat.contextKey === 'global') {
      const globalUses = prev.globalUses + stat.useCount;
      const globalLastUsedAt =
        stat.lastUsedAt > prev.globalLastUsedAt ? stat.lastUsedAt : prev.globalLastUsedAt;
      map.set(stat.symbolId, {
        ...prev,
        globalUses,
        globalLastUsedAt,
        score: globalUses + prev.slotUses * TEMPLATE_SLOT_WEIGHT_BONUS,
      });
    } else if (slotCtx !== null && stat.contextKey === slotCtx) {
      const slotUses = prev.slotUses + stat.useCount;
      const slotLastUsedAt =
        stat.lastUsedAt > prev.slotLastUsedAt ? stat.lastUsedAt : prev.slotLastUsedAt;
      map.set(stat.symbolId, {
        ...prev,
        slotUses,
        slotLastUsedAt,
        score: prev.globalUses + slotUses * TEMPLATE_SLOT_WEIGHT_BONUS,
      });
    }
  }

  return map;
}

function compareByMetricsAndRank(
  a: SymbolItem,
  b: SymbolItem,
  metricsMap: Map<string, UsageMetrics>,
  labelRankById: Map<string, number>
): number {
  const ma = metricsMap.get(a.id);
  const mb = metricsMap.get(b.id);

  const scoreA = ma?.score ?? 0;
  const scoreB = mb?.score ?? 0;
  if (scoreB !== scoreA) return scoreB - scoreA;

  const slotLastA = ma?.slotLastUsedAt ?? '';
  const slotLastB = mb?.slotLastUsedAt ?? '';
  if (slotLastB !== slotLastA) return slotLastB.localeCompare(slotLastA);

  const globalLastA = ma?.globalLastUsedAt ?? '';
  const globalLastB = mb?.globalLastUsedAt ?? '';
  if (globalLastB !== globalLastA) return globalLastB.localeCompare(globalLastA);

  return (labelRankById.get(a.id) ?? 0) - (labelRankById.get(b.id) ?? 0);
}

export function buildPickerOverview(
  index: SymbolIndex,
  usageStats: SymbolUsageStat[],
  options?: {
    templateId?: string;
    slotId?: string;
    slotType?: SlotType;
    preferredCategory?: string;
    limit?: number;
  }
): PickerOverviewResponse {
  const limit = Math.max(1, Math.min(options?.limit ?? 16, 48));
  const metricsMap = buildUsageMetricsMap(usageStats, options?.templateId, options?.slotId);
  const suggestedCategory = inferPreferredCategory(
    options?.slotType,
    options?.preferredCategory
  );

  const slotScopedOnly =
    options?.slotType === 'meal' || options?.slotId === SPECIAL_APPOINTMENTS_SLOT_KEY;

  // Rank only symbols with recorded usage (O(used) instead of O(13,892)).
  // Meal slots and Special Appointments only consider their own slot usage history.
  const usedSymbols: SymbolItem[] = [];
  for (const [symId, metric] of metricsMap.entries()) {
    if (slotScopedOnly ? metric.slotUses <= 0 : metric.score <= 0) continue;
    const sym = index.byId.get(symId);
    if (sym) usedSymbols.push(sym);
  }
  usedSymbols.sort((a, b) => {
    if (slotScopedOnly) {
      const ma = metricsMap.get(a.id);
      const mb = metricsMap.get(b.id);
      const slotDiff = (mb?.slotUses ?? 0) - (ma?.slotUses ?? 0);
      if (slotDiff !== 0) return slotDiff;
      const lastA = ma?.slotLastUsedAt ?? '';
      const lastB = mb?.slotLastUsedAt ?? '';
      if (lastB !== lastA) return lastB.localeCompare(lastA);
      return (index.labelRankById.get(a.id) ?? 0) - (index.labelRankById.get(b.id) ?? 0);
    }
    return compareByMetricsAndRank(a, b, metricsMap, index.labelRankById);
  });

  const hasUsageHistory = usedSymbols.length > 0;
  const topFrequent: SymbolItem[] = [];

  if (suggestedCategory) {
    // Boost actually-used symbols in the suggested/preferred category ahead of other used symbols,
    // without ever padding with unused symbols from catPool or index.enabledSymbols.
    const matchesSuggested = (s: SymbolItem): boolean =>
      s.category === suggestedCategory ||
      (index.rootsBySymbolId.get(s.id)?.includes(suggestedCategory) ?? false);
    const usedPreferred = usedSymbols.filter(matchesSuggested);
    const usedOther = usedSymbols.filter((s) => !matchesSuggested(s));
    for (const sym of usedPreferred) {
      if (topFrequent.length >= limit) break;
      topFrequent.push(sym);
    }
    for (const sym of usedOther) {
      if (topFrequent.length >= limit) break;
      topFrequent.push(sym);
    }
  } else {
    for (const sym of usedSymbols) {
      if (topFrequent.length >= limit) break;
      topFrequent.push(sym);
    }
  }

  // Score categories using only used symbols (O(used))
  const catStats = new Map<
    string,
    {
      totalSlotUses: number;
      totalScore: number;
      latestSlotUsedAt: string;
      latestGlobalUsedAt: string;
      topSymbol: SymbolItem | null;
      topScore: number;
    }
  >();

  for (const sym of usedSymbols) {
    const m = metricsMap.get(sym.id);
    if (!m) continue;
    const roots = index.rootsBySymbolId.get(sym.id) ?? [];
    for (const root of roots) {
      const prev = catStats.get(root) ?? {
        totalSlotUses: 0,
        totalScore: 0,
        latestSlotUsedAt: '',
        latestGlobalUsedAt: '',
        topSymbol: null,
        topScore: -1,
      };
      prev.totalSlotUses += m.slotUses;
      prev.totalScore += m.score;
      if (m.slotLastUsedAt > prev.latestSlotUsedAt) {
        prev.latestSlotUsedAt = m.slotLastUsedAt;
      }
      if (m.globalLastUsedAt > prev.latestGlobalUsedAt) {
        prev.latestGlobalUsedAt = m.globalLastUsedAt;
      }
      if (m.score > prev.topScore) {
        prev.topScore = m.score;
        prev.topSymbol = sym;
      }
      catStats.set(root, prev);
    }
  }

  const knownOrder = new Map<string, number>();
  KNOWN_SYMBOL_CATEGORIES.forEach((cat, idx) => knownOrder.set(cat, idx));

  const sections = index.categories.map((catInfo) => {
    const st = catStats.get(catInfo.category);
    return {
      category: catInfo.category,
      totalCount: catInfo.count,
      representativeSymbol: st?.topSymbol ?? catInfo.representativeSymbol,
      totalSlotUses: st?.totalSlotUses ?? 0,
      totalScore: st?.totalScore ?? 0,
      latestSlotUsedAt: st?.latestSlotUsedAt ?? '',
      latestGlobalUsedAt: st?.latestGlobalUsedAt ?? '',
      knownIdx: knownOrder.get(catInfo.category) ?? Number.MAX_SAFE_INTEGER,
    };
  });

  sections.sort((a, b) => {
    if (b.totalSlotUses !== a.totalSlotUses) return b.totalSlotUses - a.totalSlotUses;
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (b.latestSlotUsedAt !== a.latestSlotUsedAt) {
      return b.latestSlotUsedAt.localeCompare(a.latestSlotUsedAt);
    }
    if (b.latestGlobalUsedAt !== a.latestGlobalUsedAt) {
      return b.latestGlobalUsedAt.localeCompare(a.latestGlobalUsedAt);
    }
    if (a.knownIdx !== b.knownIdx) return a.knownIdx - b.knownIdx;
    return a.category.localeCompare(b.category, 'de');
  });

  const frequentCategorySections: PickerCategorySectionSummary[] = sections.map(
    ({ category, totalCount, representativeSymbol }) => ({
      category,
      totalCount,
      representativeSymbol,
    })
  );

  return {
    categories: toCategorySummaries(index),
    topFrequent,
    hasUsageHistory,
    frequentCategorySections,
    totalSymbols: index.enabledSymbols.length,
  };
}

export function buildPickerBranch(
  index: SymbolIndex,
  usageStats: SymbolUsageStat[],
  options: {
    path: string[];
    templateId?: string;
    slotId?: string;
    limit?: number;
    offset?: number;
    topFrequentLimit?: number;
  }
): PickerBranchResponse {
  const cleanPath = options.path.map((s) => s.trim()).filter(Boolean);
  const limit = Math.max(1, Math.min(options.limit ?? 72, 200));
  const offset = Math.max(0, options.offset ?? 0);
  const topFrequentLimit = Math.max(1, Math.min(options.topFrequentLimit ?? 8, 24));

  if (cleanPath.length === 0) {
    return {
      path: [],
      breadcrumbs: [],
      totalCount: 0,
      childNodes: [],
      topFrequent: [],
      items: [],
      hasMore: false,
    };
  }

  const rootPool = index.symbolsByRoot.get(cleanPath[0]) ?? [];
  const breadcrumbs = cleanPath.map((_, idx) => cleanPath.slice(0, idx + 1));
  const metricsMap = buildUsageMetricsMap(usageStats, options.templateId, options.slotId);

  const subtreeIds = new Set<string>();
  const scoredCards: SymbolItem[] = [];
  const unscoredCards: SymbolItem[] = [];

  interface MutableChild {
    name: string;
    path: string[];
    uniqueIds: Set<string>;
    directIds: Set<string>;
    imageUrl: string | null;
    bestImageScore: number;
    totalUsage: number;
    totalScore: number;
  }
  const childMap = new Map<string, MutableChild>();

  const matchesPrefix = (symPath: string[]): boolean => {
    if (symPath.length < cleanPath.length) return false;
    for (let i = 0; i < cleanPath.length; i += 1) {
      if (symPath[i] !== cleanPath[i]) return false;
    }
    return true;
  };

  for (const sym of rootPool) {
    const symPaths = index.pathsBySymbolId.get(sym.id) ?? [];
    const symMetrics = metricsMap.get(sym.id);
    const symUsage = symMetrics?.globalUses ?? 0;
    const symScore = symMetrics?.score ?? 0;
    let inSubtree = false;

    for (const sp of symPaths) {
      if (!matchesPrefix(sp)) continue;
      inSubtree = true;

      if (sp.length > cleanPath.length) {
        const childName = sp[cleanPath.length];
        let child = childMap.get(childName);
        if (!child) {
          child = {
            name: childName,
            path: [...cleanPath, childName],
            uniqueIds: new Set<string>(),
            directIds: new Set<string>(),
            imageUrl: sym.imageUrl,
            bestImageScore: symScore,
            totalUsage: 0,
            totalScore: 0,
          };
          childMap.set(childName, child);
        }
        if (!child.uniqueIds.has(sym.id)) {
          child.uniqueIds.add(sym.id);
          child.totalUsage += symUsage;
          child.totalScore += symScore;
          if (symScore > child.bestImageScore) {
            child.bestImageScore = symScore;
            child.imageUrl = sym.imageUrl;
          }
        }
        if (sp.length === cleanPath.length + 1) {
          child.directIds.add(sym.id);
        }
      }
    }

    if (inSubtree && !subtreeIds.has(sym.id)) {
      subtreeIds.add(sym.id);
      if ((metricsMap.get(sym.id)?.score ?? 0) > 0) {
        scoredCards.push(sym);
      } else {
        unscoredCards.push(sym);
      }
    }
  }

  // `rootPool` is already sorted by German label rank, so `unscoredCards` stays sorted
  if (scoredCards.length > 1) {
    scoredCards.sort((a, b) =>
      compareByMetricsAndRank(a, b, metricsMap, index.labelRankById)
    );
  }

  const totalCount = scoredCards.length + unscoredCards.length;
  const topFrequent =
    cleanPath.length === 1 && offset === 0 && totalCount > 8
      ? scoredCards.slice(0, topFrequentLimit)
      : [];

  // Slice paginated items without concatenating huge arrays unnecessarily
  const items: SymbolItem[] = [];
  const end = Math.min(offset + limit, totalCount);
  for (let i = offset; i < end; i += 1) {
    if (i < scoredCards.length) {
      items.push(scoredCards[i]);
    } else {
      items.push(unscoredCards[i - scoredCards.length]);
    }
  }

  const childNodes: PickerBranchChildNode[] = Array.from(childMap.values())
    .map((c) => ({
      name: c.name,
      path: c.path,
      pathKey: categoryPathKey(c.path),
      totalCount: c.uniqueIds.size,
      directCount: c.directIds.size,
      imageUrl: c.imageUrl,
      totalUsage: c.totalUsage,
      totalScore: c.totalScore,
    }))
    .sort((a, b) => {
      if ((b.totalScore ?? 0) !== (a.totalScore ?? 0)) {
        return (b.totalScore ?? 0) - (a.totalScore ?? 0);
      }
      if ((b.totalUsage ?? 0) !== (a.totalUsage ?? 0)) {
        return (b.totalUsage ?? 0) - (a.totalUsage ?? 0);
      }
      return a.name.localeCompare(b.name, 'de');
    });

  return {
    path: cleanPath,
    breadcrumbs,
    totalCount,
    childNodes,
    topFrequent,
    items,
    hasMore: offset + items.length < totalCount,
  };
}

function termIncludes(term: PreNormalizedTerm, rawQ: string, foldedQ: string): boolean {
  if (rawQ && term.raw.includes(rawQ)) return true;
  if (foldedQ && term.folded.includes(foldedQ)) return true;
  return false;
}

function termEquals(term: PreNormalizedTerm, rawQ: string, foldedQ: string): boolean {
  if (rawQ && term.raw === rawQ) return true;
  if (foldedQ && term.folded === foldedQ) return true;
  return false;
}

function termStartsWith(term: PreNormalizedTerm, rawQ: string, foldedQ: string): boolean {
  if (rawQ && term.raw.startsWith(rawQ)) return true;
  if (foldedQ && term.folded.startsWith(foldedQ)) return true;
  return false;
}

function getEntryTranslationTerms(
  entry: SearchableSymbolEntry,
  normalizedLang: string
): PreNormalizedTerm[] {
  const exact = entry.translationTermsByLang.get(normalizedLang);
  const base = normalizedLang.split('-')[0];
  if (base === normalizedLang) {
    return exact ?? [];
  }
  const baseTerms = entry.translationTermsByLang.get(base);
  if (!exact) return baseTerms ?? [];
  if (!baseTerms) return exact;
  return [...exact, ...baseTerms];
}

function scoreEntry(
  entry: SearchableSymbolEntry,
  rawQuery: string,
  foldedQuery: string,
  tokens: PreNormalizedTerm[],
  normalizedLang: string,
  extraCategoryTermsByRoot?: Map<string, PreNormalizedTerm[]>
): number {
  if (
    (rawQuery && entry.rawLabel === rawQuery) ||
    (foldedQuery && entry.foldedLabel === foldedQuery)
  ) {
    return 100;
  }
  if (
    (rawQuery && entry.rawLabel.startsWith(rawQuery)) ||
    (foldedQuery && entry.foldedLabel.startsWith(foldedQuery))
  ) {
    return 85;
  }

  let best = 0;

  const langTranslationTerms = getEntryTranslationTerms(entry, normalizedLang);
  const allSecondaryTerms =
    langTranslationTerms.length > 0
      ? [...entry.secondaryTerms, ...langTranslationTerms]
      : entry.secondaryTerms;

  for (const term of allSecondaryTerms) {
    if (termEquals(term, rawQuery, foldedQuery)) {
      best = 70;
      break;
    }
    if (best < 60 && termStartsWith(term, rawQuery, foldedQuery)) {
      best = 60;
    }
  }

  if (
    best < 50 &&
    ((rawQuery && entry.rawLabel.includes(rawQuery)) ||
      (foldedQuery && entry.foldedLabel.includes(foldedQuery)))
  ) {
    best = 50;
  }

  if (best < 48) {
    for (const subTerm of entry.subcategoryTerms) {
      if (termEquals(subTerm, rawQuery, foldedQuery)) {
        best = 48;
        break;
      }
      if (best < 42 && termStartsWith(subTerm, rawQuery, foldedQuery)) {
        best = 42;
      }
    }
  }

  const getCategoryTerms = (root: string, base: PreNormalizedTerm): PreNormalizedTerm[] => {
    const extras = extraCategoryTermsByRoot?.get(root);
    return extras ? [base, ...extras] : [base];
  };

  if (best < 40) {
    for (let i = 0; i < entry.rootTerms.length; i += 1) {
      const catTerms = getCategoryTerms(entry.roots[i], entry.rootTerms[i]);
      for (const ct of catTerms) {
        if (termEquals(ct, rawQuery, foldedQuery)) {
          best = 40;
          break;
        }
        if (best < 32 && termStartsWith(ct, rawQuery, foldedQuery)) {
          best = 32;
        }
      }
      if (best >= 40) break;
    }
  }

  if (
    best < 30 &&
    allSecondaryTerms.some((t) => termIncludes(t, rawQuery, foldedQuery))
  ) {
    best = 30;
  }

  if (
    best < 25 &&
    entry.subcategoryTerms.some((s) => termIncludes(s, rawQuery, foldedQuery))
  ) {
    best = 25;
  }

  if (best < 18) {
    for (let i = 0; i < entry.rootTerms.length; i += 1) {
      const catTerms = getCategoryTerms(entry.roots[i], entry.rootTerms[i]);
      if (catTerms.some((ct) => termIncludes(ct, rawQuery, foldedQuery))) {
        best = 18;
        break;
      }
    }
  }

  if (best === 0 && tokens.length > 1) {
    const everyTokenMatches = tokens.every((tok) => {
      if (
        (tok.raw && entry.rawLabel.includes(tok.raw)) ||
        (tok.folded && entry.foldedLabel.includes(tok.folded))
      ) {
        return true;
      }
      if (allSecondaryTerms.some((t) => termIncludes(t, tok.raw, tok.folded))) {
        return true;
      }
      if (entry.subcategoryTerms.some((s) => termIncludes(s, tok.raw, tok.folded))) {
        return true;
      }
      for (let i = 0; i < entry.rootTerms.length; i += 1) {
        const catTerms = getCategoryTerms(entry.roots[i], entry.rootTerms[i]);
        if (catTerms.some((ct) => termIncludes(ct, tok.raw, tok.folded))) {
          return true;
        }
      }
      return false;
    });
    if (everyTokenMatches) {
      const hitsLabel = tokens.some(
        (tok) =>
          (tok.raw && entry.rawLabel.includes(tok.raw)) ||
          (tok.folded && entry.foldedLabel.includes(tok.folded))
      );
      best = hitsLabel ? 45 : 22;
    }
  }

  return best;
}

export function searchPickerSymbols(
  index: SymbolIndex,
  usageStats: SymbolUsageStat[],
  options: {
    query: string;
    templateId?: string;
    slotId?: string;
    limit?: number;
    offset?: number;
    categoryLabels?: Record<string, string>;
    lang?: string;
  }
): PickerSearchResponse {
  const trimmed = options.query.normalize('NFC').trim();
  const limit = Math.max(1, Math.min(options.limit ?? 72, 200));
  const offset = Math.max(0, options.offset ?? 0);

  if (!trimmed) {
    return { items: [], total: 0, hasMore: false };
  }

  const normalizedLang = normalizeLanguageCode(options.lang);
  const rawQuery = trimmed.toLowerCase();
  const foldedQuery = normalizeSearchText(trimmed);
  const tokens: PreNormalizedTerm[] = [];
  for (const part of trimmed.split(/\s+/)) {
    const norm = toTerm(part);
    if (norm) tokens.push(norm);
  }

  let extraCategoryTermsByRoot: Map<string, PreNormalizedTerm[]> | undefined;
  if (options.categoryLabels) {
    extraCategoryTermsByRoot = new Map();
    for (const [root, localized] of Object.entries(options.categoryLabels)) {
      const norm = toTerm(localized);
      if (norm) {
        extraCategoryTermsByRoot.set(root, [norm]);
      }
    }
  }

  const metricsMap = buildUsageMetricsMap(usageStats, options.templateId, options.slotId);
  const matches: Array<{ entry: SearchableSymbolEntry; matchScore: number }> = [];

  for (const entry of index.searchableEntries) {
    const matchScore = scoreEntry(
      entry,
      rawQuery,
      foldedQuery,
      tokens,
      normalizedLang,
      extraCategoryTermsByRoot
    );
    if (matchScore > 0) {
      matches.push({ entry, matchScore });
    }
  }

  matches.sort((a, b) => {
    if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
    const ma = metricsMap.get(a.entry.symbol.id);
    const mb = metricsMap.get(b.entry.symbol.id);
    const scoreA = ma?.score ?? 0;
    const scoreB = mb?.score ?? 0;
    if (scoreB !== scoreA) return scoreB - scoreA;
    const slotLastA = ma?.slotLastUsedAt ?? '';
    const slotLastB = mb?.slotLastUsedAt ?? '';
    if (slotLastB !== slotLastA) return slotLastB.localeCompare(slotLastA);
    const globalLastA = ma?.globalLastUsedAt ?? '';
    const globalLastB = mb?.globalLastUsedAt ?? '';
    if (globalLastB !== globalLastA) return globalLastB.localeCompare(globalLastA);
    return a.entry.labelRank - b.entry.labelRank;
  });

  const total = matches.length;
  const items = matches.slice(offset, offset + limit).map((m) => m.entry.symbol);
  return {
    items,
    total,
    hasMore: offset + items.length < total,
  };
}
