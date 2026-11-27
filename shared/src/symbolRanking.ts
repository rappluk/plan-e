import type { SlotType, SymbolItem, SymbolUsageStat } from './schemas.js';

export function normalizeSearchText(input: string): string {
  return input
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
    case 'symbol_person_assoc':
    case 'activity_group':
    case 'activity_group_alt':
      return 'activities';
    default:
      return undefined;
  }
}

interface UsageMetrics {
  score: number;
  lastUsedAt: string;
}

function buildUsageMap(
  usageStats: SymbolUsageStat[],
  slotId?: string
): Map<string, UsageMetrics> {
  const map = new Map<string, UsageMetrics>();
  const slotCtx = slotId ? `slot:${slotId}` : null;

  for (const stat of usageStats) {
    if (stat.contextKey !== 'global' && stat.contextKey !== slotCtx) continue;
    const prev = map.get(stat.symbolId) ?? { score: 0, lastUsedAt: '' };
    const weight = stat.contextKey === slotCtx ? 3 : 1;
    map.set(stat.symbolId, {
      score: prev.score + stat.useCount * weight,
      lastUsedAt:
        stat.lastUsedAt > prev.lastUsedAt ? stat.lastUsedAt : prev.lastUsedAt,
    });
  }
  return map;
}

function matchesText(haystack: string, rawQuery: string, foldedQuery: string): boolean {
  const lower = haystack.toLowerCase();
  if (lower.includes(rawQuery)) return true;
  return normalizeSearchText(haystack).includes(foldedQuery);
}

function scoreSearchMatch(
  sym: SymbolItem,
  rawQuery: string,
  foldedQuery: string
): number {
  const labelLower = sym.label.toLowerCase();
  const labelFolded = normalizeSearchText(sym.label);

  if (labelLower === rawQuery || labelFolded === foldedQuery) return 100;
  if (labelLower.startsWith(rawQuery) || labelFolded.startsWith(foldedQuery)) return 80;

  const secondaryTerms = [
    ...sym.synonyms,
    ...sym.tags,
    ...Object.values(sym.translations ?? {}),
  ];
  for (const term of secondaryTerms) {
    const tLower = term.toLowerCase();
    const tFolded = normalizeSearchText(term);
    if (tLower === rawQuery || tFolded === foldedQuery) return 65;
    if (tLower.startsWith(rawQuery) || tFolded.startsWith(foldedQuery)) return 55;
  }

  if (matchesText(sym.label, rawQuery, foldedQuery)) return 40;
  if (secondaryTerms.some((t) => matchesText(t, rawQuery, foldedQuery))) return 30;
  if (matchesText(sym.category, rawQuery, foldedQuery)) return 15;
  return 0;
}

export interface RankSymbolsParams {
  symbols: SymbolItem[];
  usageStats: SymbolUsageStat[];
  slotId?: string;
  slotType?: SlotType;
  activeCategory?: string;
  preferredCategory?: string;
  query?: string;
}

export interface RankedSymbolsResult {
  topFrequent: SymbolItem[];
  results: SymbolItem[];
  suggestedCategory?: string;
}

export function rankSymbolsForPicker({
  symbols,
  usageStats,
  slotId,
  slotType,
  activeCategory = 'all',
  preferredCategory,
  query = '',
}: RankSymbolsParams): RankedSymbolsResult {
  const suggestedCategory = inferPreferredCategory(slotType, preferredCategory);
  const usageMap = buildUsageMap(usageStats, slotId);

  const categoryPool =
    activeCategory && activeCategory !== 'all'
      ? symbols.filter((s) => s.category === activeCategory)
      : symbols;

  const trimmed = query.trim();
  const rawQuery = trimmed.toLowerCase();
  const foldedQuery = normalizeSearchText(trimmed);

  // Top frequent strip (up to 6 items) shown when query is empty
  const topFrequent = trimmed
    ? []
    : [...categoryPool]
        .filter((s) => (usageMap.get(s.id)?.score ?? 0) > 0)
        .sort((a, b) => {
          const ua = usageMap.get(a.id)!;
          const ub = usageMap.get(b.id)!;
          if (ub.score !== ua.score) return ub.score - ua.score;
          if (ub.lastUsedAt !== ua.lastUsedAt) {
            return ub.lastUsedAt.localeCompare(ua.lastUsedAt);
          }
          return a.label.localeCompare(b.label, 'de');
        })
        .slice(0, 6);

  if (!trimmed) {
    const results = [...categoryPool].sort((a, b) => {
      if (activeCategory === 'all' && suggestedCategory) {
        const aBoost = a.category === suggestedCategory ? 1 : 0;
        const bBoost = b.category === suggestedCategory ? 1 : 0;
        if (bBoost !== aBoost) return bBoost - aBoost;
      }
      const sa = usageMap.get(a.id)?.score ?? 0;
      const sb = usageMap.get(b.id)?.score ?? 0;
      if (sb !== sa) return sb - sa;
      return a.label.localeCompare(b.label, 'de');
    });

    return { topFrequent, results, suggestedCategory };
  }

  const scored = categoryPool
    .map((sym) => ({
      sym,
      matchScore: scoreSearchMatch(sym, rawQuery, foldedQuery),
      usageScore: usageMap.get(sym.id)?.score ?? 0,
    }))
    .filter((item) => item.matchScore > 0)
    .sort((a, b) => {
      if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
      if (b.usageScore !== a.usageScore) return b.usageScore - a.usageScore;
      return a.sym.label.localeCompare(b.sym.label, 'de');
    });

  return {
    topFrequent: [],
    results: scored.map((s) => s.sym),
    suggestedCategory,
  };
}
