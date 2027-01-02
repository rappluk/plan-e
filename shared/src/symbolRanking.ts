import type { SlotType, SymbolItem, SymbolUsageStat } from './schemas.js';
import { getTranslationValuesForLanguage } from './displayLanguages.js';
import {
  CANONICAL_NEIGHBORHOOD_CATEGORIES,
  getSymbolCategoryPaths,
  KNOWN_SYMBOL_CATEGORIES,
} from './symbolCategories.js';

export const TEMPLATE_SLOT_WEIGHT_BONUS = 3;

export function buildTemplateSlotContextKey(templateId: string, slotId: string): string {
  return `tpl:${templateId}:slot:${slotId}`;
}

export function normalizeSearchText(input: string): string {
  return input
    .normalize('NFC')
    .trim()
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss');
}

export function inferPreferredCategory(
  slotType?: SlotType,
  explicitCategory?: string
): string | undefined {
  if (explicitCategory && explicitCategory !== 'all') {
    return explicitCategory;
  }
  switch (slotType) {
    case 'meal':
      return 'food';
    case 'duty':
      return 'duties';
    case 'activity':
      return 'activities';
    default:
      return undefined;
  }
}

export interface SymbolUsageScoreMetrics {
  globalUses: number;
  slotUses: number;
  score: number;
  slotLastUsedAt: string;
  globalLastUsedAt: string;
}

function resolveSlotContextKey(templateId?: string, slotId?: string): string | null {
  if (templateId && slotId) {
    return buildTemplateSlotContextKey(templateId, slotId);
  }
  if (slotId) {
    return `slot:${slotId}`;
  }
  return null;
}

function buildUsageMetricsMap(
  usageStats: SymbolUsageStat[],
  templateId?: string,
  slotId?: string
): Map<string, SymbolUsageScoreMetrics> {
  const map = new Map<string, SymbolUsageScoreMetrics>();
  const slotCtx = resolveSlotContextKey(templateId, slotId);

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

function compareSymbolsByUsage(
  a: SymbolItem,
  b: SymbolItem,
  metricsMap: Map<string, SymbolUsageScoreMetrics>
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

  return a.label.localeCompare(b.label, 'de');
}

export interface OptimisticSymbolUsageInput {
  symbolId: string;
  templateId?: string;
  slotId?: string;
  nowIso?: string;
}

export function applyOptimisticSymbolUsage(
  stats: SymbolUsageStat[],
  input: OptimisticSymbolUsageInput
): SymbolUsageStat[] {
  const symbolId = input.symbolId.trim();
  if (!symbolId) {
    return [...stats];
  }

  const timestamp = input.nowIso ?? new Date().toISOString();
  const targetKeys = new Set<string>(['global']);
  if (input.templateId && input.slotId) {
    targetKeys.add(buildTemplateSlotContextKey(input.templateId, input.slotId));
  }
  if (input.slotId) {
    targetKeys.add(`slot:${input.slotId}`);
  }

  const updatedKeys = new Set<string>();
  const nextStats = stats.map((stat) => {
    if (stat.symbolId !== symbolId || !targetKeys.has(stat.contextKey)) {
      return stat;
    }
    if (updatedKeys.has(stat.contextKey)) {
      return stat;
    }
    updatedKeys.add(stat.contextKey);
    return {
      ...stat,
      useCount: stat.useCount + 1,
      lastUsedAt: timestamp > stat.lastUsedAt ? timestamp : stat.lastUsedAt,
    };
  });

  for (const key of targetKeys) {
    if (!updatedKeys.has(key)) {
      nextStats.push({
        symbolId,
        contextKey: key,
        useCount: 1,
        lastUsedAt: timestamp,
      });
    }
  }

  return nextStats;
}

export interface PickerNeighborhoodZone {
  category: string;
  totalCount: number;
  coreCards: SymbolItem[];
  peekCards: SymbolItem[];
}

export interface PickerDockCategory {
  category: string;
  totalCount: number;
}

export interface PickerNeighborhoodModel {
  zones: PickerNeighborhoodZone[];
  dockCategories: PickerDockCategory[];
}

export interface BuildPickerNeighborhoodParams {
  symbols: SymbolItem[];
  usageStats: SymbolUsageStat[];
  templateId?: string;
  slotId?: string;
  includeAppointmentsZone?: boolean;
  coreCount?: number;
  peekCount?: number;
}

export function buildPickerNeighborhoodModel({
  symbols,
  usageStats,
  templateId,
  slotId,
  includeAppointmentsZone = false,
  coreCount = 4,
  peekCount = 3,
}: BuildPickerNeighborhoodParams): PickerNeighborhoodModel {
  const safeCoreCount = Math.max(0, Math.floor(coreCount));
  const safePeekCount = Math.max(0, Math.floor(peekCount));
  const metricsMap = buildUsageMetricsMap(usageStats, templateId, slotId);

  const byCategory = new Map<string, SymbolItem[]>();
  const seenPerCategory = new Map<string, Set<string>>();
  for (const sym of symbols) {
    for (const path of getSymbolCategoryPaths(sym)) {
      const root = path[0];
      if (!root) continue;
      let seen = seenPerCategory.get(root);
      if (!seen) {
        seen = new Set<string>();
        seenPerCategory.set(root, seen);
      }
      if (seen.has(sym.id)) continue;
      seen.add(sym.id);
      const bucket = byCategory.get(root);
      if (bucket) {
        bucket.push(sym);
      } else {
        byCategory.set(root, [sym]);
      }
    }
  }

  for (const bucket of byCategory.values()) {
    bucket.sort((a, b) => compareSymbolsByUsage(a, b, metricsMap));
  }

  const canonicalSlots: string[] = includeAppointmentsZone
    ? [...CANONICAL_NEIGHBORHOOD_CATEGORIES, 'appointments']
    : [...CANONICAL_NEIGHBORHOOD_CATEGORIES];
  const canonicalSet = new Set<string>(canonicalSlots);
  const knownSet = new Set<string>(KNOWN_SYMBOL_CATEGORIES);

  const remainingNonEmpty: string[] = [];
  for (const knownCat of KNOWN_SYMBOL_CATEGORIES) {
    if (canonicalSet.has(knownCat)) continue;
    if ((byCategory.get(knownCat)?.length ?? 0) > 0) {
      remainingNonEmpty.push(knownCat);
    }
  }

  const customNonEmpty: string[] = [];
  for (const [cat, bucket] of byCategory.entries()) {
    if (canonicalSet.has(cat) || knownSet.has(cat)) continue;
    if (bucket.length > 0) {
      customNonEmpty.push(cat);
    }
  }
  customNonEmpty.sort((a, b) => a.localeCompare(b, 'de'));
  remainingNonEmpty.push(...customNonEmpty);

  const zones: PickerNeighborhoodZone[] = [];
  let backfillIndex = 0;

  for (const canonicalCat of canonicalSlots) {
    const cards = byCategory.get(canonicalCat);
    if (cards && cards.length > 0) {
      zones.push({
        category: canonicalCat,
        totalCount: cards.length,
        coreCards: cards.slice(0, safeCoreCount),
        peekCards: cards.slice(safeCoreCount, safeCoreCount + safePeekCount),
      });
    } else if (backfillIndex < remainingNonEmpty.length) {
      const replacementCat = remainingNonEmpty[backfillIndex++];
      const replacementCards = byCategory.get(replacementCat)!;
      zones.push({
        category: replacementCat,
        totalCount: replacementCards.length,
        coreCards: replacementCards.slice(0, safeCoreCount),
        peekCards: replacementCards.slice(safeCoreCount, safeCoreCount + safePeekCount),
      });
    }
  }

  const dockCategories: PickerDockCategory[] = [];
  for (let i = backfillIndex; i < remainingNonEmpty.length; i++) {
    const cat = remainingNonEmpty[i];
    dockCategories.push({
      category: cat,
      totalCount: byCategory.get(cat)!.length,
    });
  }

  return { zones, dockCategories };
}

export interface ExpandedSubcategoryGroup {
  name: string;
  totalCount: number;
  previewCards: SymbolItem[];
  allCards: SymbolItem[];
}

export interface ExpandedCategoryModel {
  category: string;
  totalCount: number;
  subcategories: ExpandedSubcategoryGroup[];
  directCards: SymbolItem[];
  allCards: SymbolItem[];
}

export interface BuildExpandedCategoryParams {
  symbols: SymbolItem[];
  category: string;
  usageStats: SymbolUsageStat[];
  templateId?: string;
  slotId?: string;
  subIslandPreviewCount?: number;
}

export function buildExpandedCategoryModel({
  symbols,
  category,
  usageStats,
  templateId,
  slotId,
  subIslandPreviewCount = 4,
}: BuildExpandedCategoryParams): ExpandedCategoryModel {
  const safePreviewCount = Math.max(0, Math.floor(subIslandPreviewCount));
  const metricsMap = buildUsageMetricsMap(usageStats, templateId, slotId);

  const allCards = symbols
    .filter((s) => getSymbolCategoryPaths(s).some((p) => p[0] === category))
    .sort((a, b) => compareSymbolsByUsage(a, b, metricsMap));

  const subBuckets = new Map<string, SymbolItem[]>();
  const seenPerSub = new Map<string, Set<string>>();
  const directCards: SymbolItem[] = [];

  for (const sym of allCards) {
    const matchingPaths = getSymbolCategoryPaths(sym).filter((p) => p[0] === category);
    let placedInSub = false;
    for (const p of matchingPaths) {
      const subName = p[1]?.trim();
      if (!subName) continue;
      placedInSub = true;
      let seen = seenPerSub.get(subName);
      if (!seen) {
        seen = new Set<string>();
        seenPerSub.set(subName, seen);
      }
      if (seen.has(sym.id)) continue;
      seen.add(sym.id);
      const bucket = subBuckets.get(subName);
      if (bucket) {
        bucket.push(sym);
      } else {
        subBuckets.set(subName, [sym]);
      }
    }
    if (!placedInSub) {
      directCards.push(sym);
    }
  }

  const subcategories: ExpandedSubcategoryGroup[] = Array.from(subBuckets.entries())
    .map(([name, cards]) => ({
      name,
      totalCount: cards.length,
      previewCards: cards.slice(0, safePreviewCount),
      allCards: cards,
    }))
    .sort((a, b) => {
      const topA = a.allCards[0];
      const topB = b.allCards[0];
      const ma = topA ? metricsMap.get(topA.id) : undefined;
      const mb = topB ? metricsMap.get(topB.id) : undefined;

      const scoreA = ma?.score ?? 0;
      const scoreB = mb?.score ?? 0;
      if (scoreB !== scoreA) return scoreB - scoreA;

      const slotLastA = ma?.slotLastUsedAt ?? '';
      const slotLastB = mb?.slotLastUsedAt ?? '';
      if (slotLastB !== slotLastA) return slotLastB.localeCompare(slotLastA);

      const globalLastA = ma?.globalLastUsedAt ?? '';
      const globalLastB = mb?.globalLastUsedAt ?? '';
      if (globalLastB !== globalLastA) return globalLastB.localeCompare(globalLastA);

      return a.name.localeCompare(b.name, 'de');
    });

  return {
    category,
    totalCount: allCards.length,
    subcategories,
    directCards,
    allCards,
  };
}

function matchesText(haystack: string, rawQuery: string, foldedQuery: string): boolean {
  const lower = haystack.normalize('NFC').toLowerCase();
  if (rawQuery && lower.includes(rawQuery)) return true;
  if (foldedQuery && normalizeSearchText(haystack).includes(foldedQuery)) return true;
  return false;
}

function isExactText(haystack: string, rawQuery: string, foldedQuery: string): boolean {
  const lower = haystack.normalize('NFC').trim().toLowerCase();
  if (rawQuery && lower === rawQuery) return true;
  if (foldedQuery && normalizeSearchText(haystack) === foldedQuery) return true;
  return false;
}

function isPrefixText(haystack: string, rawQuery: string, foldedQuery: string): boolean {
  const lower = haystack.normalize('NFC').trim().toLowerCase();
  if (rawQuery && lower.startsWith(rawQuery)) return true;
  if (foldedQuery && normalizeSearchText(haystack).startsWith(foldedQuery)) return true;
  return false;
}

interface SearchToken {
  raw: string;
  folded: string;
}

function scoreGlobalSearchMatch(
  sym: SymbolItem,
  rawQuery: string,
  foldedQuery: string,
  tokens: SearchToken[],
  categoryLabels?: Record<string, string>,
  lang?: string
): number {
  if (!rawQuery && !foldedQuery) return 0;

  if (isExactText(sym.label, rawQuery, foldedQuery)) return 100;
  if (isPrefixText(sym.label, rawQuery, foldedQuery)) return 85;

  const secondaryTerms = [
    ...sym.synonyms,
    ...sym.tags,
    ...getTranslationValuesForLanguage(sym.translations, lang),
  ];
  const paths = getSymbolCategoryPaths(sym);
  const subcategoryTerms = Array.from(
    new Set(
      paths.flatMap((p) => p.slice(1)).filter(Boolean)
    )
  );
  const rootCategories = Array.from(
    new Set(paths.map((p) => p[0]).filter(Boolean))
  );
  const categoryTerms = Array.from(
    new Set(
      rootCategories.flatMap((root) => {
        const localized = categoryLabels?.[root]?.trim();
        return localized && localized !== root ? [localized, root] : [root];
      })
    )
  );

  let best = 0;

  for (const term of secondaryTerms) {
    if (isExactText(term, rawQuery, foldedQuery)) {
      best = Math.max(best, 70);
      break;
    }
    if (isPrefixText(term, rawQuery, foldedQuery)) {
      best = Math.max(best, 60);
    }
  }

  if (best < 50 && matchesText(sym.label, rawQuery, foldedQuery)) {
    best = 50;
  }

  for (const subTerm of subcategoryTerms) {
    if (best < 48 && isExactText(subTerm, rawQuery, foldedQuery)) {
      best = 48;
      break;
    } else if (best < 42 && isPrefixText(subTerm, rawQuery, foldedQuery)) {
      best = 42;
    }
  }

  for (const catTerm of categoryTerms) {
    if (best < 40 && isExactText(catTerm, rawQuery, foldedQuery)) {
      best = 40;
    } else if (best < 32 && isPrefixText(catTerm, rawQuery, foldedQuery)) {
      best = 32;
    }
  }

  if (best < 30 && secondaryTerms.some((t) => matchesText(t, rawQuery, foldedQuery))) {
    best = 30;
  }

  if (best < 25 && subcategoryTerms.some((s) => matchesText(s, rawQuery, foldedQuery))) {
    best = 25;
  }

  if (best < 18 && categoryTerms.some((c) => matchesText(c, rawQuery, foldedQuery))) {
    best = 18;
  }

  if (best === 0 && tokens.length > 1) {
    const allFields = [
      sym.label,
      ...secondaryTerms,
      ...subcategoryTerms,
      ...categoryTerms,
    ];
    const everyTokenMatches = tokens.every((tok) =>
      allFields.some((field) => matchesText(field, tok.raw, tok.folded))
    );
    if (everyTokenMatches) {
      const hitsLabel = tokens.some((tok) =>
        matchesText(sym.label, tok.raw, tok.folded)
      );
      best = hitsLabel ? 45 : 22;
    }
  }

  return best;
}

export interface SearchAllSymbolsGlobalParams {
  symbols: SymbolItem[];
  usageStats: SymbolUsageStat[];
  templateId?: string;
  slotId?: string;
  query: string;
  categoryLabels?: Record<string, string>;
  lang?: string;
}

export function searchAllSymbolsGlobal({
  symbols,
  usageStats,
  templateId,
  slotId,
  query,
  categoryLabels,
  lang,
}: SearchAllSymbolsGlobalParams): SymbolItem[] {
  const trimmed = query.normalize('NFC').trim();
  if (!trimmed) {
    return [];
  }

  const rawQuery = trimmed.toLowerCase();
  const foldedQuery = normalizeSearchText(trimmed);
  const tokens: SearchToken[] = trimmed
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => ({
      raw: part.toLowerCase(),
      folded: normalizeSearchText(part),
    }));

  const metricsMap = buildUsageMetricsMap(usageStats, templateId, slotId);

  return symbols
    .map((sym) => ({
      sym,
      matchScore: scoreGlobalSearchMatch(
        sym,
        rawQuery,
        foldedQuery,
        tokens,
        categoryLabels,
        lang
      ),
    }))
    .filter((entry) => entry.matchScore > 0)
    .sort((a, b) => {
      if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
      return compareSymbolsByUsage(a.sym, b.sym, metricsMap);
    })
    .map((entry) => entry.sym);
}

export interface PickerCategoryEntry {
  category: string;
  count: number;
}

export function buildPickerCategoryList(symbols: SymbolItem[]): PickerCategoryEntry[] {
  const uniqueIdsByRoot = new Map<string, Set<string>>();
  for (const sym of symbols) {
    for (const path of getSymbolCategoryPaths(sym)) {
      const cat = path[0]?.trim();
      if (!cat) continue;
      let set = uniqueIdsByRoot.get(cat);
      if (!set) {
        set = new Set<string>();
        uniqueIdsByRoot.set(cat, set);
      }
      set.add(sym.id);
    }
  }

  const knownSet = new Set<string>(KNOWN_SYMBOL_CATEGORIES);
  const result: PickerCategoryEntry[] = [];

  for (const knownCat of KNOWN_SYMBOL_CATEGORIES) {
    const count = uniqueIdsByRoot.get(knownCat)?.size ?? 0;
    if (count > 0) {
      result.push({ category: knownCat, count });
    }
  }

  const customCats = Array.from(uniqueIdsByRoot.keys())
    .filter((cat) => !knownSet.has(cat))
    .sort((a, b) => a.localeCompare(b, 'de'));

  for (const customCat of customCats) {
    result.push({ category: customCat, count: uniqueIdsByRoot.get(customCat)!.size });
  }

  return result;
}

export interface CategoryTreeNode {
  name: string;
  path: string[];
  pathKey: string;
  totalCount: number;
  directCount: number;
  imageUrl: string | null;
  children: CategoryTreeNode[];
}

export function categoryPathKey(path: readonly string[]): string {
  return path.map((s) => s.trim()).join('\0');
}

export function buildCategoryTree(symbols: SymbolItem[]): CategoryTreeNode[] {
  interface MutableNode {
    name: string;
    path: string[];
    uniqueIds: Set<string>;
    directIds: Set<string>;
    imageUrl: string | null;
    children: Map<string, MutableNode>;
  }

  const roots = new Map<string, MutableNode>();

  for (const sym of symbols) {
    const paths = getSymbolCategoryPaths(sym);
    for (const p of paths) {
      if (p.length === 0) continue;
      let levelMap = roots;
      const walked: string[] = [];
      for (let i = 0; i < p.length; i += 1) {
        const seg = p[i];
        walked.push(seg);
        let node = levelMap.get(seg);
        if (!node) {
          node = {
            name: seg,
            path: [...walked],
            uniqueIds: new Set<string>(),
            directIds: new Set<string>(),
            imageUrl: sym.imageUrl,
            children: new Map<string, MutableNode>(),
          };
          levelMap.set(seg, node);
        }
        node.uniqueIds.add(sym.id);
        if (i === p.length - 1) {
          node.directIds.add(sym.id);
        }
        levelMap = node.children;
      }
    }
  }

  const knownOrder = new Map<string, number>();
  KNOWN_SYMBOL_CATEGORIES.forEach((cat, idx) => knownOrder.set(cat, idx));

  const finalize = (nodeMap: Map<string, MutableNode>, isRoot: boolean): CategoryTreeNode[] => {
    const arr = Array.from(nodeMap.values()).map((n) => ({
      name: n.name,
      path: n.path,
      pathKey: categoryPathKey(n.path),
      totalCount: n.uniqueIds.size,
      directCount: n.directIds.size,
      imageUrl: n.imageUrl,
      children: finalize(n.children, false),
    }));

    arr.sort((a, b) => {
      if (isRoot) {
        const ia = knownOrder.get(a.name) ?? Number.MAX_SAFE_INTEGER;
        const ib = knownOrder.get(b.name) ?? Number.MAX_SAFE_INTEGER;
        if (ia !== ib) return ia - ib;
      }
      return a.name.localeCompare(b.name, 'de');
    });

    return arr;
  };

  return finalize(roots, true);
}

export interface CategoryBranchModel {
  path: string[];
  breadcrumbs: string[][];
  totalCount: number;
  childNodes: CategoryTreeNode[];
  directCards: SymbolItem[];
  allCards: SymbolItem[];
}

export interface BuildCategoryBranchParams {
  symbols: SymbolItem[];
  path: string[];
  usageStats: SymbolUsageStat[];
  templateId?: string;
  slotId?: string;
}

/**
 * Computes the navigation model for any arbitrary-depth category tree branch,
 * counting unique symbol IDs across multi-category paths and sorting cards by usage.
 */
export function buildCategoryBranchModel({
  symbols,
  path,
  usageStats,
  templateId,
  slotId,
}: BuildCategoryBranchParams): CategoryBranchModel {
  const cleanPath = path.map((s) => s.trim()).filter(Boolean);
  const breadcrumbs = cleanPath.map((_, idx) => cleanPath.slice(0, idx + 1));
  const metricsMap = buildUsageMetricsMap(usageStats, templateId, slotId);

  const subtreeIds = new Set<string>();
  const directIds = new Set<string>();
  const allCardsRaw: SymbolItem[] = [];
  const directCardsRaw: SymbolItem[] = [];

  interface MutableChild {
    name: string;
    path: string[];
    uniqueIds: Set<string>;
    directIds: Set<string>;
    imageUrl: string | null;
    subChildren: Set<string>;
  }
  const childMap = new Map<string, MutableChild>();

  const matchesPrefix = (symPath: string[]): boolean => {
    if (symPath.length < cleanPath.length) return false;
    return cleanPath.every((seg, i) => symPath[i] === seg);
  };

  for (const sym of symbols) {
    const symPaths = getSymbolCategoryPaths(sym);
    let inSubtree = false;
    let hasDeeper = false;

    for (const sp of symPaths) {
      if (!matchesPrefix(sp)) continue;
      inSubtree = true;

      if (sp.length > cleanPath.length) {
        hasDeeper = true;
        const childName = sp[cleanPath.length];
        let child = childMap.get(childName);
        if (!child) {
          child = {
            name: childName,
            path: [...cleanPath, childName],
            uniqueIds: new Set<string>(),
            directIds: new Set<string>(),
            imageUrl: sym.imageUrl,
            subChildren: new Set<string>(),
          };
          childMap.set(childName, child);
        }
        child.uniqueIds.add(sym.id);
        if (sp.length === cleanPath.length + 1) {
          child.directIds.add(sym.id);
        } else {
          child.subChildren.add(sp[cleanPath.length + 1]);
        }
      }
    }

    if (inSubtree && !subtreeIds.has(sym.id)) {
      subtreeIds.add(sym.id);
      allCardsRaw.push(sym);
      if (!hasDeeper && !directIds.has(sym.id)) {
        directIds.add(sym.id);
        directCardsRaw.push(sym);
      }
    }
  }

  allCardsRaw.sort((a, b) => compareSymbolsByUsage(a, b, metricsMap));
  directCardsRaw.sort((a, b) => compareSymbolsByUsage(a, b, metricsMap));

  const childNodes: CategoryTreeNode[] = Array.from(childMap.values())
    .map((c) => ({
      name: c.name,
      path: c.path,
      pathKey: categoryPathKey(c.path),
      totalCount: c.uniqueIds.size,
      directCount: c.directIds.size,
      imageUrl: c.imageUrl,
      children: Array.from(c.subChildren)
        .sort((a, b) => a.localeCompare(b, 'de'))
        .map((subName) => ({
          name: subName,
          path: [...c.path, subName],
          pathKey: categoryPathKey([...c.path, subName]),
          totalCount: 0,
          directCount: 0,
          imageUrl: null,
          children: [],
        })),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));

  return {
    path: cleanPath,
    breadcrumbs,
    totalCount: allCardsRaw.length,
    childNodes,
    directCards: directCardsRaw,
    allCards: allCardsRaw,
  };
}

export interface FrequentCategorySection {
  category: string;
  totalCount: number;
  symbols: SymbolItem[];
}

export interface BuildFrequentCategorySectionsParams {
  symbols: SymbolItem[];
  usageStats: SymbolUsageStat[];
  templateId?: string;
  slotId?: string;
}

export function buildFrequentCategorySections({
  symbols,
  usageStats,
  templateId,
  slotId,
}: BuildFrequentCategorySectionsParams): FrequentCategorySection[] {
  const metricsMap = buildUsageMetricsMap(usageStats, templateId, slotId);
  const byCategory = new Map<string, SymbolItem[]>();
  const seenPerCategory = new Map<string, Set<string>>();

  for (const sym of symbols) {
    for (const path of getSymbolCategoryPaths(sym)) {
      const cat = path[0]?.trim();
      if (!cat) continue;
      let seen = seenPerCategory.get(cat);
      if (!seen) {
        seen = new Set<string>();
        seenPerCategory.set(cat, seen);
      }
      if (seen.has(sym.id)) continue;
      seen.add(sym.id);
      const bucket = byCategory.get(cat);
      if (bucket) {
        bucket.push(sym);
      } else {
        byCategory.set(cat, [sym]);
      }
    }
  }

  const knownOrder = new Map<string, number>();
  KNOWN_SYMBOL_CATEGORIES.forEach((cat, idx) => {
    knownOrder.set(cat, idx);
  });

  const sections = Array.from(byCategory.entries()).map(([category, bucket]) => {
    const sortedSymbols = [...bucket].sort((a, b) =>
      compareSymbolsByUsage(a, b, metricsMap)
    );
    let totalSlotUses = 0;
    let totalScore = 0;
    let latestSlotUsedAt = '';
    let latestGlobalUsedAt = '';

    for (const sym of sortedSymbols) {
      const m = metricsMap.get(sym.id);
      if (!m) continue;
      totalSlotUses += m.slotUses;
      totalScore += m.score;
      if (m.slotLastUsedAt > latestSlotUsedAt) {
        latestSlotUsedAt = m.slotLastUsedAt;
      }
      if (m.globalLastUsedAt > latestGlobalUsedAt) {
        latestGlobalUsedAt = m.globalLastUsedAt;
      }
    }

    return {
      category,
      totalCount: sortedSymbols.length,
      symbols: sortedSymbols,
      totalSlotUses,
      totalScore,
      latestSlotUsedAt,
      latestGlobalUsedAt,
      knownIdx: knownOrder.get(category) ?? Number.MAX_SAFE_INTEGER,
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

  return sections.map(({ category, totalCount, symbols: sectionSymbols }) => ({
    category,
    totalCount,
    symbols: sectionSymbols,
  }));
}

export interface RankSymbolsParams {
  symbols: SymbolItem[];
  usageStats: SymbolUsageStat[];
  templateId?: string;
  slotId?: string;
  slotType?: SlotType;
  activeCategory?: string;
  preferredCategory?: string;
  query?: string;
  lang?: string;
}

export interface RankedSymbolsResult {
  topFrequent: SymbolItem[];
  results: SymbolItem[];
  suggestedCategory?: string;
}

export function rankSymbolsForPicker({
  symbols,
  usageStats,
  templateId,
  slotId,
  slotType,
  activeCategory = 'all',
  preferredCategory,
  query = '',
  lang,
}: RankSymbolsParams): RankedSymbolsResult {
  const suggestedCategory = inferPreferredCategory(slotType, preferredCategory);
  const metricsMap = buildUsageMetricsMap(usageStats, templateId, slotId);

  const categoryPool =
    activeCategory && activeCategory !== 'all'
      ? symbols.filter((s) => s.category === activeCategory)
      : symbols;

  const trimmed = query.normalize('NFC').trim();
  const rawQuery = trimmed.toLowerCase();
  const foldedQuery = normalizeSearchText(trimmed);

  // Top frequent strip (up to 6 items) shown when query is empty
  const topFrequent = trimmed
    ? []
    : [...categoryPool]
        .filter((s) => (metricsMap.get(s.id)?.score ?? 0) > 0)
        .sort((a, b) => compareSymbolsByUsage(a, b, metricsMap))
        .slice(0, 6);

  if (!trimmed) {
    const results = [...categoryPool].sort((a, b) => {
      if (activeCategory === 'all' && suggestedCategory) {
        const aBoost = a.category === suggestedCategory ? 1 : 0;
        const bBoost = b.category === suggestedCategory ? 1 : 0;
        if (bBoost !== aBoost) return bBoost - aBoost;
      }
      return compareSymbolsByUsage(a, b, metricsMap);
    });

    return { topFrequent, results, suggestedCategory };
  }

  const tokens: SearchToken[] = trimmed
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => ({
      raw: part.toLowerCase(),
      folded: normalizeSearchText(part),
    }));

  const scored = categoryPool
    .map((sym) => ({
      sym,
      matchScore: scoreGlobalSearchMatch(sym, rawQuery, foldedQuery, tokens, undefined, lang),
    }))
    .filter((item) => item.matchScore > 0)
    .sort((a, b) => {
      if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
      return compareSymbolsByUsage(a.sym, b.sym, metricsMap);
    });

  return {
    topFrequent: [],
    results: scored.map((s) => s.sym),
    suggestedCategory,
  };
}
