export interface BuiltinSymbolSeed {
  id: string;
  slug: string;
  label: string;
  category: 'meals' | 'activities' | 'duties' | 'therapy' | 'hygiene';
  tags: string[];
  synonyms: string[];
  bgHex: string;
  fgHex: string;
  svgInner: string;
}

export const BUILTIN_LIBRARY_ID = 'lib-builtin';

export const BUILTIN_SYMBOLS: BuiltinSymbolSeed[] = [
  {
    id: 'sym-breakfast',
    slug: 'breakfast',
    label: 'Frühstück',
    category: 'meals',
    tags: ['mahlzeit', 'morgen'],
    synonyms: ['brot', 'kaffee', 'morgenrunde'],
    bgHex: '#FEF3C7',
    fgHex: '#92400E',
    svgInner: `<path d="M24 52h44v8a18 18 0 0 1-18 18H42a18 18 0 0 1-18-18v-8z" fill="currentColor"/><path d="M68 54h8a8 8 0 0 1 0 16h-8" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"/><path d="M36 38c0-6 4-6 4-12M48 38c0-6 4-6 4-12M60 38c0-6 4-6 4-12" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><line x1="20" y1="84" x2="76" y2="84" stroke="currentColor" stroke-width="6" stroke-linecap="round"/>`,
  },
  {
    id: 'sym-lunch',
    slug: 'lunch',
    label: 'Mittagessen',
    category: 'meals',
    tags: ['mahlzeit', 'mittag', 'warm'],
    synonyms: ['essen', 'teller', 'kochen'],
    bgHex: '#FFEDD5',
    fgHex: '#9A3412',
    svgInner: `<circle cx="50" cy="52" r="22" fill="none" stroke="currentColor" stroke-width="6"/><circle cx="50" cy="52" r="10" fill="currentColor" opacity="0.3"/><line x1="18" y1="28" x2="18" y2="76" stroke="currentColor" stroke-width="6" stroke-linecap="round"/><path d="M12 28v14a6 6 0 0 0 12 0V28" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><line x1="82" y1="28" x2="82" y2="76" stroke="currentColor" stroke-width="6" stroke-linecap="round"/><path d="M82 28c-7 0-9 12-9 20h9" fill="currentColor"/>`,
  },
  {
    id: 'sym-coffee-break',
    slug: 'coffee-break',
    label: 'Nachmittagspause',
    category: 'meals',
    tags: ['pause', 'trinken', 'nachmittag'],
    synonyms: ['kuchen', 'tee', 'kaffee'],
    bgHex: '#FCE7F3',
    fgHex: '#9D174D',
    svgInner: `<polygon points="24,68 76,68 68,42 32,42" fill="currentColor"/><circle cx="50" cy="30" r="7" fill="currentColor"/><line x1="18" y1="78" x2="82" y2="78" stroke="currentColor" stroke-width="6" stroke-linecap="round"/>`,
  },
  {
    id: 'sym-dinner',
    slug: 'dinner',
    label: 'Abendessen',
    category: 'meals',
    tags: ['mahlzeit', 'abend'],
    synonyms: ['abendbrot', 'brotzeit'],
    bgHex: '#E0E7FF',
    fgHex: '#3730A3',
    svgInner: `<path d="M26 56c0-14 10-24 24-24s24 10 24 24H26z" fill="currentColor"/><rect x="22" y="56" width="56" height="18" rx="6" fill="none" stroke="currentColor" stroke-width="6"/>`,
  },
  {
    id: 'sym-walk',
    slug: 'walk',
    label: 'Spaziergang',
    category: 'activities',
    tags: ['draußen', 'bewegung', 'natur'],
    synonyms: ['park', 'gehen', 'ausflug'],
    bgHex: '#DCFCE7',
    fgHex: '#166534',
    svgInner: `<polygon points="34,24 16,58 52,58" fill="currentColor"/><rect x="30" y="58" width="8" height="20" fill="currentColor"/><circle cx="68" cy="30" r="10" fill="currentColor"/><path d="M56 78c6-10 18-10 28 0" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"/>`,
  },
  {
    id: 'sym-games',
    slug: 'games',
    label: 'Gesellschaftsspiele',
    category: 'activities',
    tags: ['drinnen', 'spielen', 'regen'],
    synonyms: ['brettspiel', 'karten', 'würfeln'],
    bgHex: '#EDE9FE',
    fgHex: '#5B21B6',
    svgInner: `<rect x="22" y="22" width="56" height="56" rx="12" fill="none" stroke="currentColor" stroke-width="6"/><circle cx="36" cy="36" r="5" fill="currentColor"/><circle cx="64" cy="36" r="5" fill="currentColor"/><circle cx="50" cy="50" r="5" fill="currentColor"/><circle cx="36" cy="64" r="5" fill="currentColor"/><circle cx="64" cy="64" r="5" fill="currentColor"/>`,
  },
  {
    id: 'sym-music',
    slug: 'music',
    label: 'Musik & Singen',
    category: 'activities',
    tags: ['drinnen', 'kultur', 'klang'],
    synonyms: ['hören', 'tanzen', 'instrumente'],
    bgHex: '#FAE8FF',
    fgHex: '#86198F',
    svgInner: `<path d="M38 68V30l34-8v40" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="30" cy="68" r="10" fill="currentColor"/><circle cx="64" cy="62" r="10" fill="currentColor"/>`,
  },
  {
    id: 'sym-crafts',
    slug: 'crafts',
    label: 'Basteln & Malen',
    category: 'activities',
    tags: ['drinnen', 'kreativ', 'kunst'],
    synonyms: ['zeichnen', 'werkstatt', 'farben'],
    bgHex: '#FEF9C3',
    fgHex: '#854D0E',
    svgInner: `<path d="M50 20a30 30 0 1 0 0 60c6 0 10-4 10-9 0-4-3-7-3-10 0-4 4-7 9-7h4a10 10 0 0 0 10-10A28 28 0 0 0 50 20z" fill="none" stroke="currentColor" stroke-width="6"/><circle cx="36" cy="40" r="5" fill="currentColor"/><circle cx="50" cy="33" r="5" fill="currentColor"/><circle cx="64" cy="40" r="5" fill="currentColor"/><circle cx="36" cy="56" r="5" fill="currentColor"/>`,
  },
  {
    id: 'sym-sports',
    slug: 'sports',
    label: 'Bewegung & Sport',
    category: 'activities',
    tags: ['bewegung', 'ball', 'aktiv'],
    synonyms: ['turnen', 'gymnastik', 'fußball'],
    bgHex: '#DBEAFE',
    fgHex: '#1E40AF',
    svgInner: `<circle cx="50" cy="50" r="28" fill="none" stroke="currentColor" stroke-width="6"/><path d="M24 40c16 6 36 6 52 0M24 60c16-6 36-6 52 0M50 22v56" fill="none" stroke="currentColor" stroke-width="5"/>`,
  },
  {
    id: 'sym-shopping',
    slug: 'shopping',
    label: 'Einkaufen',
    category: 'activities',
    tags: ['unterwegs', 'alltag'],
    synonyms: ['supermarkt', 'laden', 'besorgung'],
    bgHex: '#CCFBF1',
    fgHex: '#115E59',
    svgInner: `<path d="M18 26h10l8 34h34l8-24H30" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="40" cy="74" r="6" fill="currentColor"/><circle cx="66" cy="74" r="6" fill="currentColor"/>`,
  },
  {
    id: 'sym-kitchen-duty',
    slug: 'kitchen-duty',
    label: 'Küchendienst',
    category: 'duties',
    tags: ['dienst', 'haushalt', 'küche'],
    synonyms: ['abwasch', 'spülmaschine', 'tischdienst'],
    bgHex: '#E0F2FE',
    fgHex: '#075985',
    svgInner: `<rect x="24" y="24" width="52" height="54" rx="6" fill="none" stroke="currentColor" stroke-width="6"/><line x1="24" y1="40" x2="76" y2="40" stroke="currentColor" stroke-width="5"/><circle cx="36" cy="32" r="3" fill="currentColor"/><circle cx="46" cy="32" r="3" fill="currentColor"/><circle cx="50" cy="60" r="10" fill="none" stroke="currentColor" stroke-width="5"/>`,
  },
  {
    id: 'sym-physio',
    slug: 'physio',
    label: 'Physiotherapie',
    category: 'therapy',
    tags: ['therapie', 'termin', 'gesundheit'],
    synonyms: ['krankengymnastik', 'arzt', 'behandlung'],
    bgHex: '#FEE2E2',
    fgHex: '#991B1B',
    svgInner: `<rect x="42" y="22" width="16" height="56" rx="4" fill="currentColor"/><rect x="22" y="42" width="56" height="16" rx="4" fill="currentColor"/>`,
  },
  {
    id: 'sym-brush-teeth',
    slug: 'brush-teeth',
    label: 'Zähneputzen',
    category: 'hygiene',
    tags: ['pflege', 'bad', 'termin'],
    synonyms: ['hygiene', 'zahnbürste', 'waschen'],
    bgHex: '#CFFAFE',
    fgHex: '#155E75',
    svgInner: `<line x1="20" y1="66" x2="80" y2="34" stroke="currentColor" stroke-width="8" stroke-linecap="round"/><path d="M58 45l-8-14 18-10 8 14" fill="currentColor"/>`,
  },
  {
    id: 'sym-rest',
    slug: 'rest',
    label: 'Ruhezeit',
    category: 'activities',
    tags: ['pause', 'entspannen', 'zimmer'],
    synonyms: ['schlafen', 'ausruhen', 'rückzug'],
    bgHex: '#F1F5F9',
    fgHex: '#334155',
    svgInner: `<path d="M62 24a26 26 0 1 0 14 46A22 22 0 0 1 62 24z" fill="currentColor"/>`,
  },
];

export function renderBuiltinSvg(slug: string): string | null {
  const item = BUILTIN_SYMBOLS.find((s) => s.slug === slug);
  if (!item) return null;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">
  <rect x="4" y="4" width="92" height="92" rx="20" fill="${item.bgHex}" stroke="${item.fgHex}" stroke-width="4"/>
  <g color="${item.fgHex}">
    ${item.svgInner}
  </g>
</svg>`;
}
