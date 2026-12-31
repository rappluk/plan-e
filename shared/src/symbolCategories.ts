import type { SlotType, SymbolCategoryMeta, SymbolItem, SymbolLibrary } from './schemas.js';

export const KNOWN_SYMBOL_CATEGORIES = [
  'activities',
  'places',
  'vehicles',
  'therapy',
  'school',
  'appointments',
  'food',
  'meals',
  'duties',
  'hygiene',
] as const;

export type KnownSymbolCategory = (typeof KNOWN_SYMBOL_CATEGORIES)[number];

export const CANONICAL_NEIGHBORHOOD_CATEGORIES = [
  'activities',
  'places',
  'vehicles',
  'therapy',
  'school',
] as const;

export type CanonicalNeighborhoodCategory =
  (typeof CANONICAL_NEIGHBORHOOD_CATEGORIES)[number];

export interface CategoryTheme {
  key: string;
  zoneBg: string;
  zoneBorder: string;
  subIslandBg: string;
  subIslandBorder: string;
  pillBg: string;
  pillBorder: string;
  pillText: string;
  accentText: string;
}

export const DEFAULT_DUTY_PICKER_CATEGORY = 'duties';
export const DEFAULT_SPECIAL_APPOINTMENTS_PICKER_CATEGORY: string | null = null;

export function getDefaultSlotPickerCategory(slotType: SlotType): string | null {
  switch (slotType) {
    case 'meal':
      return 'food';
    case 'duty':
      return 'duties';
    case 'activity':
    case 'info':
      return null;
  }
}

const BUILTIN_CATEGORY_THEMES: Record<KnownSymbolCategory, Omit<CategoryTheme, 'key'>> = {
  // Coral-Pink (Sketch 1: Aktivitäten)
  activities: {
    zoneBg: '#ffd6df',
    zoneBorder: '#f9a8bc',
    subIslandBg: '#ffc2d1',
    subIslandBorder: '#f47299',
    pillBg: '#fbcfe8',
    pillBorder: '#ec4899',
    pillText: '#831843',
    accentText: '#be185d',
  },
  // Mint Green (Sketch 1: Orte)
  places: {
    zoneBg: '#c4f5d3',
    zoneBorder: '#86e2a5',
    subIslandBg: '#a7f0be',
    subIslandBorder: '#4ade80',
    pillBg: '#bbf7d0',
    pillBorder: '#22c55e',
    pillText: '#064e3b',
    accentText: '#047857',
  },
  // Sky-Blue (Sketch 1: Fahrzeuge)
  vehicles: {
    zoneBg: '#c2e6ff',
    zoneBorder: '#7cc6fa',
    subIslandBg: '#a5dafc',
    subIslandBorder: '#38bdf8',
    pillBg: '#bae6fd',
    pillBorder: '#0ea5e9',
    pillText: '#0c4a6e',
    accentText: '#0369a1',
  },
  // Lavender / Purple (Sketch 1: Therapien)
  therapy: {
    zoneBg: '#e6d4ff',
    zoneBorder: '#c4a5fa',
    subIslandBg: '#d8bfff',
    subIslandBorder: '#a78bfa',
    pillBg: '#ddd6fe',
    pillBorder: '#8b5cf6',
    pillText: '#4c1d95',
    accentText: '#6d28d9',
  },
  // Warm Sunny Yellow (Sketch 1: Schulisch)
  school: {
    zoneBg: '#fff0a8',
    zoneBorder: '#f5d55c',
    subIslandBg: '#ffe885',
    subIslandBorder: '#eab308',
    pillBg: '#fef08a',
    pillBorder: '#eab308',
    pillText: '#713f12',
    accentText: '#a16207',
  },
  // Peach / Apricot (Termine)
  appointments: {
    zoneBg: '#ffddb8',
    zoneBorder: '#f7b474',
    subIslandBg: '#ffce99',
    subIslandBorder: '#fb923c',
    pillBg: '#fed7aa',
    pillBorder: '#f97316',
    pillText: '#7c2d12',
    accentText: '#c2410c',
  },
  // Fresh Lime (Speisen & Getränke)
  food: {
    zoneBg: '#dcf8b4',
    zoneBorder: '#a8e163',
    subIslandBg: '#cdf299',
    subIslandBorder: '#84cc16',
    pillBg: '#d9f99d',
    pillBorder: '#65a30d',
    pillText: '#365314',
    accentText: '#4d7c0f',
  },
  // Warm Amber (Mahlzeiten)
  meals: {
    zoneBg: '#ffe8b3',
    zoneBorder: '#f5c45e',
    subIslandBg: '#ffdc91',
    subIslandBorder: '#f59e0b',
    pillBg: '#fde68a',
    pillBorder: '#d97706',
    pillText: '#78350f',
    accentText: '#b45309',
  },
  // Soft Teal (Dienste)
  duties: {
    zoneBg: '#bef5ec',
    zoneBorder: '#6edfd0',
    subIslandBg: '#9eece0',
    subIslandBorder: '#2dd4bf',
    pillBg: '#99f6e4',
    pillBorder: '#14b8a6',
    pillText: '#134e4a',
    accentText: '#0f766e',
  },
  // Soft Cyan (Pflege)
  hygiene: {
    zoneBg: '#c2f3fa',
    zoneBorder: '#72dceb',
    subIslandBg: '#a3ebf6',
    subIslandBorder: '#22d3ee',
    pillBg: '#a5f3fc',
    pillBorder: '#06b6d4',
    pillText: '#164e63',
    accentText: '#0e7490',
  },
};

const CUSTOM_PASTEL_PALETTES: ReadonlyArray<Omit<CategoryTheme, 'key'>> = [
  // Indigo
  {
    zoneBg: '#d4dcff',
    zoneBorder: '#98aafb',
    subIslandBg: '#c2ceff',
    subIslandBorder: '#818cf8',
    pillBg: '#c7d2fe',
    pillBorder: '#6366f1',
    pillText: '#312e81',
    accentText: '#4338ca',
  },
  // Fuchsia
  {
    zoneBg: '#f6d1ff',
    zoneBorder: '#e29cf9',
    subIslandBg: '#efbaff',
    subIslandBorder: '#d946ef',
    pillBg: '#f5d0fe',
    pillBorder: '#c026d3',
    pillText: '#701a75',
    accentText: '#a21caf',
  },
  // Rose-Coral
  {
    zoneBg: '#ffd4da',
    zoneBorder: '#fa98a7',
    subIslandBg: '#ffbfc8',
    subIslandBorder: '#fb7185',
    pillBg: '#fecdd3',
    pillBorder: '#f43f5e',
    pillText: '#881337',
    accentText: '#be123c',
  },
  // Blue
  {
    zoneBg: '#cce0ff',
    zoneBorder: '#8bb8fa',
    subIslandBg: '#b5d2ff',
    subIslandBorder: '#60a5fa',
    pillBg: '#bfdbfe',
    pillBorder: '#3b82f6',
    pillText: '#1e3a8a',
    accentText: '#1d4ed8',
  },
  // Green
  {
    zoneBg: '#c8f5d6',
    zoneBorder: '#84e0a0',
    subIslandBg: '#b0eeb4',
    subIslandBorder: '#4ade80',
    pillBg: '#bbf7d0',
    pillBorder: '#22c55e',
    pillText: '#14532d',
    accentText: '#15803d',
  },
  // Purple
  {
    zoneBg: '#e4d1ff',
    zoneBorder: '#be9cf9',
    subIslandBg: '#d6baff',
    subIslandBorder: '#a855f7',
    pillBg: '#e9d5ff',
    pillBorder: '#9333ea',
    pillText: '#581c87',
    accentText: '#7e22ce',
  },
  // Warm Sand
  {
    zoneBg: '#ede6d8',
    zoneBorder: '#cfc2ab',
    subIslandBg: '#e3d8c5',
    subIslandBorder: '#b8a688',
    pillBg: '#e7e5e4',
    pillBorder: '#a8a29e',
    pillText: '#44403c',
    accentText: '#57534e',
  },
  // Slate-Blue
  {
    zoneBg: '#d8e3ef',
    zoneBorder: '#9fb6cf',
    subIslandBg: '#c5d6e8',
    subIslandBorder: '#64748b',
    pillBg: '#cbd5e1',
    pillBorder: '#475569',
    pillText: '#1e293b',
    accentText: '#334155',
  },
];

function hashCategoryKey(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function getCategoryTheme(categoryKey: string): CategoryTheme {
  const normalized = categoryKey.trim().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(BUILTIN_CATEGORY_THEMES, normalized)) {
    const builtin = BUILTIN_CATEGORY_THEMES[normalized as KnownSymbolCategory];
    return {
      key: categoryKey,
      ...builtin,
    };
  }

  const idx = hashCategoryKey(normalized) % CUSTOM_PASTEL_PALETTES.length;
  return {
    key: categoryKey,
    ...CUSTOM_PASTEL_PALETTES[idx],
  };
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = Number.parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHexRgb(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

function mixHex(baseHex: string, targetHex: string, amount: number): string {
  const [r1, g1, b1] = parseHexRgb(baseHex);
  const [r2, g2, b2] = parseHexRgb(targetHex);
  return toHexRgb(r1 + (r2 - r1) * amount, g1 + (g2 - g1) * amount, b1 + (b2 - b1) * amount);
}

export function buildCategoryThemeFromColor(
  categoryKey: string,
  colorHex: string
): CategoryTheme {
  return {
    key: categoryKey,
    zoneBg: mixHex(colorHex, '#ffffff', 0.78),
    zoneBorder: mixHex(colorHex, '#ffffff', 0.45),
    subIslandBg: mixHex(colorHex, '#ffffff', 0.68),
    subIslandBorder: mixHex(colorHex, '#ffffff', 0.25),
    pillBg: mixHex(colorHex, '#ffffff', 0.72),
    pillBorder: colorHex,
    pillText: mixHex(colorHex, '#0f172a', 0.55),
    accentText: mixHex(colorHex, '#0f172a', 0.38),
  };
}

export interface ResolvedCategoryAppearance {
  theme: CategoryTheme;
  imageUrl: string | null;
  customColorHex: string | null;
  customImageUrl: string | null;
}

function findCategoryMetaEntry(
  metaMap: Record<string, SymbolCategoryMeta> | undefined,
  categoryKey: string,
  normalizedKey: string
): SymbolCategoryMeta | undefined {
  if (!metaMap) return undefined;
  if (Object.prototype.hasOwnProperty.call(metaMap, categoryKey)) {
    return metaMap[categoryKey];
  }
  for (const [k, v] of Object.entries(metaMap)) {
    if (k.trim().toLowerCase() === normalizedKey) {
      return v;
    }
  }
  return undefined;
}

export function resolveCategoryAppearance(
  categoryKey: string,
  libraries?: SymbolLibrary[],
  fallbackSymbols?: SymbolItem[]
): ResolvedCategoryAppearance {
  const normalized = categoryKey.trim().toLowerCase();
  const orderedLibs = [...(libraries ?? [])]
    .filter((lib) => lib.enabled)
    .sort((a, b) => b.priority - a.priority);

  let customColorHex: string | null = null;
  let customImageUrl: string | null = null;

  for (const lib of orderedLibs) {
    const entry = findCategoryMetaEntry(lib.categoryMeta, categoryKey, normalized);
    if (!entry) continue;
    if (customColorHex === null && entry.colorHex) {
      customColorHex = entry.colorHex;
    }
    if (customImageUrl === null && entry.imageUrl) {
      customImageUrl = entry.imageUrl;
    }
    if (customColorHex !== null && customImageUrl !== null) {
      break;
    }
  }

  const theme = customColorHex
    ? buildCategoryThemeFromColor(categoryKey, customColorHex)
    : getCategoryTheme(categoryKey);

  const fallbackImage =
    fallbackSymbols?.find((s) => {
      if (s.category === categoryKey || s.category.trim().toLowerCase() === normalized) {
        return true;
      }
      return getSymbolCategoryPaths(s).some(
        (path) => path[0]?.trim().toLowerCase() === normalized
      );
    })?.imageUrl ?? null;

  return {
    theme,
    imageUrl: customImageUrl ?? fallbackImage,
    customColorHex,
    customImageUrl,
  };
}

/**
 * Produces visibly distinct, harmonious pastel shades for Level 1 subcategory
 * Voronoi regions while staying clearly within the parent category's color family.
 */
export function getSubcategoryShade(categoryKey: string, subIndex: number): string {
  const theme = getCategoryTheme(categoryKey);
  const variants = [
    theme.zoneBg,
    mixHex(theme.zoneBg, '#ffffff', 0.28),
    mixHex(theme.zoneBg, theme.zoneBorder, 0.34),
    mixHex(theme.zoneBg, '#fffbeb', 0.32),
    mixHex(theme.zoneBg, theme.pillBorder, 0.2),
  ];
  return variants[((subIndex % variants.length) + variants.length) % variants.length];
}

export const CATEGORY_PATH_SEPARATOR = ' › ';

export function formatCategoryPath(path: readonly string[]): string {
  return path.join(CATEGORY_PATH_SEPARATOR);
}

/**
 * Cleans, deduplicates (case-insensitively), and prunes redundant strict ancestor
 * paths when a more specific descendant path is already present on the same symbol.
 * Example: [["Bewegung", "Verkehr"], ["Bewegung", "Verkehr", "Landverkehr"]]
 *          -> [["Bewegung", "Verkehr", "Landverkehr"]].
 */
export function normalizeCategoryPaths(paths: readonly (readonly string[])[]): string[][] {
  const cleaned: string[][] = [];
  const seenExact = new Set<string>();

  for (const rawPath of paths) {
    const segs = rawPath.map((s) => s.trim()).filter(Boolean);
    if (segs.length === 0) continue;
    const key = segs.map((s) => s.toLowerCase()).join('\0');
    if (seenExact.has(key)) continue;
    seenExact.add(key);
    cleaned.push(segs);
  }

  // Prune any path that is a strict prefix of another path
  const lowered = cleaned.map((segs) => segs.map((s) => s.toLowerCase()));
  return cleaned.filter((_segs, i) => {
    const pi = lowered[i];
    return !lowered.some(
      (pj, j) =>
        j !== i &&
        pj.length > pi.length &&
        pi.every((seg, idx) => pj[idx] === seg)
    );
  });
}

/**
 * Returns all normalized hierarchical category paths for a symbol.
 * Falls back cleanly to `[[category, subcategory?]]` for legacy symbols without `categoryPaths`.
 */
export function getSymbolCategoryPaths(
  sym: Pick<SymbolItem, 'category' | 'subcategory' | 'categoryPaths'>
): string[][] {
  const rawPaths = sym.categoryPaths;
  if (Array.isArray(rawPaths) && rawPaths.length > 0) {
    const normalized = normalizeCategoryPaths(rawPaths);
    if (normalized.length > 0) return normalized;
  }
  const root = sym.category.trim();
  if (!root) return [];
  const sub = sym.subcategory?.trim();
  return sub ? [[root, sub]] : [[root]];
}
