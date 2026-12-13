import type { SlotType } from './schemas.js';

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
  // Pink / Rose
  activities: {
    zoneBg: '#fdf2f8',
    zoneBorder: '#fbcfe8',
    subIslandBg: '#fce7f3',
    subIslandBorder: '#f9a8d4',
    pillBg: '#fce7f3',
    pillBorder: '#f472b6',
    pillText: '#9d174d',
    accentText: '#be185d',
  },
  // Mint / Green
  places: {
    zoneBg: '#ecfdf5',
    zoneBorder: '#a7f3d0',
    subIslandBg: '#d1fae5',
    subIslandBorder: '#6ee7b7',
    pillBg: '#d1fae5',
    pillBorder: '#34d399',
    pillText: '#065f46',
    accentText: '#047857',
  },
  // Sky-Blue
  vehicles: {
    zoneBg: '#f0f9ff',
    zoneBorder: '#bae6fd',
    subIslandBg: '#e0f2fe',
    subIslandBorder: '#7dd3fc',
    pillBg: '#e0f2fe',
    pillBorder: '#38bdf8',
    pillText: '#075985',
    accentText: '#0369a1',
  },
  // Lavender / Purple
  therapy: {
    zoneBg: '#f5f3ff',
    zoneBorder: '#ddd6fe',
    subIslandBg: '#ede9fe',
    subIslandBorder: '#c4b5fd',
    pillBg: '#ede9fe',
    pillBorder: '#a78bfa',
    pillText: '#5b21b6',
    accentText: '#6d28d9',
  },
  // Warm-Yellow
  school: {
    zoneBg: '#fefce8',
    zoneBorder: '#fef08a',
    subIslandBg: '#fef9c3',
    subIslandBorder: '#fde047',
    pillBg: '#fef9c3',
    pillBorder: '#facc15',
    pillText: '#854d0e',
    accentText: '#a16207',
  },
  // Peach / Orange
  appointments: {
    zoneBg: '#fff7ed',
    zoneBorder: '#fed7aa',
    subIslandBg: '#ffedd5',
    subIslandBorder: '#fdba74',
    pillBg: '#ffedd5',
    pillBorder: '#fb923c',
    pillText: '#9a3412',
    accentText: '#c2410c',
  },
  // Lime
  food: {
    zoneBg: '#f7fee7',
    zoneBorder: '#d9f99d',
    subIslandBg: '#ecfccb',
    subIslandBorder: '#bef264',
    pillBg: '#ecfccb',
    pillBorder: '#a3e635',
    pillText: '#3f6212',
    accentText: '#4d7c0f',
  },
  // Amber
  meals: {
    zoneBg: '#fffbeb',
    zoneBorder: '#fde68a',
    subIslandBg: '#fef3c7',
    subIslandBorder: '#fcd34d',
    pillBg: '#fef3c7',
    pillBorder: '#fbbf24',
    pillText: '#92400e',
    accentText: '#b45309',
  },
  // Teal
  duties: {
    zoneBg: '#f0fdfa',
    zoneBorder: '#99f6e4',
    subIslandBg: '#ccfbf1',
    subIslandBorder: '#5eead4',
    pillBg: '#ccfbf1',
    pillBorder: '#2dd4bf',
    pillText: '#115e59',
    accentText: '#0f766e',
  },
  // Cyan
  hygiene: {
    zoneBg: '#ecfeff',
    zoneBorder: '#a5f3fc',
    subIslandBg: '#cffafe',
    subIslandBorder: '#67e8f9',
    pillBg: '#cffafe',
    pillBorder: '#22d3ee',
    pillText: '#155e75',
    accentText: '#0e7490',
  },
};

const CUSTOM_PASTEL_PALETTES: ReadonlyArray<Omit<CategoryTheme, 'key'>> = [
  // Indigo
  {
    zoneBg: '#eef2ff',
    zoneBorder: '#c7d2fe',
    subIslandBg: '#e0e7ff',
    subIslandBorder: '#a5b4fc',
    pillBg: '#e0e7ff',
    pillBorder: '#818cf8',
    pillText: '#3730a3',
    accentText: '#4338ca',
  },
  // Fuchsia
  {
    zoneBg: '#fdf4ff',
    zoneBorder: '#f5d0fe',
    subIslandBg: '#fae8ff',
    subIslandBorder: '#f0abfc',
    pillBg: '#fae8ff',
    pillBorder: '#e879f9',
    pillText: '#86198f',
    accentText: '#a21caf',
  },
  // Rose-Coral
  {
    zoneBg: '#fff1f2',
    zoneBorder: '#fecdd3',
    subIslandBg: '#ffe4e6',
    subIslandBorder: '#fda4af',
    pillBg: '#ffe4e6',
    pillBorder: '#fb7185',
    pillText: '#9f1239',
    accentText: '#be123c',
  },
  // Blue
  {
    zoneBg: '#eff6ff',
    zoneBorder: '#bfdbfe',
    subIslandBg: '#dbeafe',
    subIslandBorder: '#93c5fd',
    pillBg: '#dbeafe',
    pillBorder: '#60a5fa',
    pillText: '#1e40af',
    accentText: '#1d4ed8',
  },
  // Green
  {
    zoneBg: '#f0fdf4',
    zoneBorder: '#bbf7d0',
    subIslandBg: '#dcfce7',
    subIslandBorder: '#86efac',
    pillBg: '#dcfce7',
    pillBorder: '#4ade80',
    pillText: '#166534',
    accentText: '#15803d',
  },
  // Purple
  {
    zoneBg: '#faf5ff',
    zoneBorder: '#e9d5ff',
    subIslandBg: '#f3e8ff',
    subIslandBorder: '#d8b4fe',
    pillBg: '#f3e8ff',
    pillBorder: '#c084fc',
    pillText: '#6b21a8',
    accentText: '#7e22ce',
  },
  // Warm Stone-Sand
  {
    zoneBg: '#fafaf9',
    zoneBorder: '#e7e5e4',
    subIslandBg: '#f5f5f4',
    subIslandBorder: '#d6d3d1',
    pillBg: '#f5f5f4',
    pillBorder: '#a8a29e',
    pillText: '#44403c',
    accentText: '#57534e',
  },
  // Slate-Blue
  {
    zoneBg: '#f8fafc',
    zoneBorder: '#cbd5e1',
    subIslandBg: '#f1f5f9',
    subIslandBorder: '#94a3b8',
    pillBg: '#f1f5f9',
    pillBorder: '#64748b',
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
