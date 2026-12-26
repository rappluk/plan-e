import { eq } from 'drizzle-orm';
import type { AppDb } from './db/index.js';
import { dutiesTable, symbolLibrariesTable, symbolsTable } from './db/schema.js';
import { invalidateSymbolIndex } from './services/symbolIndexCache.js';

export const TEST_SYMBOL_LIBRARY_ID = 'lib-test';

interface TestSymbolSpec {
  id: string;
  label: string;
  category: string;
  subcategory?: string;
  tags?: string[];
  synonyms?: string[];
  translations?: Record<string, string>;
}

const TEST_SYMBOLS: TestSymbolSpec[] = [
  {
    id: 'sym-breakfast',
    label: 'Frühstück',
    category: 'meals',
    tags: ['mahlzeit', 'morgen'],
    translations: { en: 'Breakfast', tr: 'Kahvaltı', uk: 'Сніданок', ru: 'Завтрак', pl: 'Śniadanie', fr: 'Petit-déjeuner' },
  },
  {
    id: 'sym-lunch',
    label: 'Mittagessen',
    category: 'meals',
    tags: ['mahlzeit', 'mittag'],
    translations: { en: 'Lunch', tr: 'Öğle yemeği', uk: 'Обід', ru: 'Обед', pl: 'Obiad', fr: 'Déjeuner' },
  },
  {
    id: 'sym-coffee-break',
    label: 'Tee-Zeit',
    category: 'meals',
    tags: ['pause', 'nachmittag'],
    synonyms: ['nachmittagspause', 'kuchen'],
    translations: { en: 'Tea time', tr: 'Çay saati', uk: 'Чаювання', ru: 'Чаепитие', pl: 'Podwieczorek', fr: 'Goûter' },
  },
  {
    id: 'sym-dinner',
    label: 'Abendessen',
    category: 'meals',
    tags: ['mahlzeit', 'abend'],
    translations: { en: 'Dinner', tr: 'Akşam yemeği', uk: 'Вечеря', ru: 'Ужин', pl: 'Kolacja', fr: 'Dîner' },
  },
  {
    id: 'sym-walk',
    label: 'Spaziergang',
    category: 'activities',
    subcategory: 'Draußen',
    tags: ['bewegung', 'draußen'],
    synonyms: ['rausgehen', 'spazieren'],
    translations: { en: 'Walk', tr: 'Yürüyüş', uk: 'Прогулянка', ru: 'Прогулка', pl: 'Spacer', fr: 'Promenade' },
  },
  {
    id: 'sym-games',
    label: 'Gesellschaftsspiele',
    category: 'activities',
    subcategory: 'Drinnen',
    tags: ['spielen', 'gruppe'],
    translations: { en: 'Board games', tr: 'Kutu oyunları', uk: 'Настільні ігри', ru: 'Настольные игры', pl: 'Gry planszowe', fr: 'Jeux de société' },
  },
  {
    id: 'sym-crafts',
    label: 'Basteln & Malen',
    category: 'activities',
    subcategory: 'Kreativ',
    tags: ['kreativ', 'kunst'],
    translations: { en: 'Crafts & painting', tr: 'El işi ve resim', uk: 'Творчість', ru: 'Творчество', pl: 'Rękodzieło', fr: 'Bricolage' },
  },
  {
    id: 'sym-music',
    label: 'Musik & Singen',
    category: 'activities',
    subcategory: 'Kreativ',
    tags: ['musik', 'singen'],
    translations: { en: 'Music & singing', tr: 'Müzik ve şarkı', uk: 'Музика', ru: 'Музыка', pl: 'Muzyka', fr: 'Musique' },
  },
  {
    id: 'sym-garden',
    label: 'Garten',
    category: 'activities',
    subcategory: 'Draußen',
    tags: ['draußen', 'pflanzen'],
    translations: { en: 'Garden' },
  },
  {
    id: 'sym-group-round',
    label: 'Gruppenrunde',
    category: 'activities',
    tags: ['gruppe'],
    translations: { en: 'Group circle' },
  },
  {
    id: 'sym-rest',
    label: 'Ausruhen',
    category: 'activities',
    tags: ['ruhe', 'pause'],
    translations: { en: 'Rest' },
  },
  {
    id: 'sym-sports',
    label: 'Sport',
    category: 'activities',
    tags: ['bewegung'],
    translations: { en: 'Sports' },
  },
  {
    id: 'sym-puzzle',
    label: 'Puzzle',
    category: 'activities',
    tags: ['spiel'],
    translations: { en: 'Puzzle' },
  },
  {
    id: 'sym-reading-aloud',
    label: 'Vorlesen',
    category: 'activities',
    tags: ['buch'],
    translations: { en: 'Reading aloud' },
  },
  {
    id: 'sym-baking-cooking',
    label: 'Backen & Kochen',
    category: 'activities',
    tags: ['küche'],
    translations: { en: 'Baking & cooking' },
  },
  {
    id: 'sym-zoo',
    label: 'Zoo',
    category: 'activities',
    tags: ['ausflug'],
    translations: { en: 'Zoo' },
  },
  {
    id: 'sym-picnic',
    label: 'Picknick',
    category: 'activities',
    tags: ['ausflug'],
    translations: { en: 'Picnic' },
  },
  {
    id: 'sym-kitchen-duty',
    label: 'Küchendienst',
    category: 'duties',
    tags: ['dienst', 'küche'],
    translations: { en: 'Kitchen duty' },
  },
  {
    id: 'sym-food-pasta',
    label: 'Nudeln',
    category: 'food',
    tags: ['essen'],
    translations: { en: 'Pasta', tr: 'Makarna' },
  },
  {
    id: 'sym-food-soup',
    label: 'Suppe',
    category: 'food',
    tags: ['essen'],
    translations: { en: 'Soup' },
  },
  {
    id: 'sym-food-salad',
    label: 'Salat',
    category: 'food',
    tags: ['essen'],
    translations: { en: 'Salad' },
  },
  {
    id: 'sym-food-pizza',
    label: 'Pizza',
    category: 'food',
    tags: ['essen'],
    translations: { en: 'Pizza' },
  },
  {
    id: 'sym-water',
    label: 'Wasser',
    category: 'food',
    tags: ['getränk'],
    translations: { en: 'Water' },
  },
  {
    id: 'sym-coffee',
    label: 'Kaffee',
    category: 'food',
    tags: ['getränk'],
    translations: { en: 'Coffee' },
  },
  {
    id: 'sym-physio',
    label: 'Physiotherapie',
    category: 'therapy',
    tags: ['therapie'],
    translations: { en: 'Physiotherapy' },
  },
  {
    id: 'sym-therapy-ergo',
    label: 'Ergotherapie',
    category: 'therapy',
    tags: ['therapie'],
    translations: { en: 'Occupational therapy' },
  },
  {
    id: 'sym-speech-therapy',
    label: 'Logopädie',
    category: 'appointments',
    tags: ['therapie', 'termin'],
    translations: { en: 'Speech therapy' },
  },
  {
    id: 'sym-doctor',
    label: 'Arzttermin',
    category: 'appointments',
    tags: ['termin', 'arzt'],
    translations: { en: 'Doctor appointment' },
  },
  {
    id: 'sym-picked-up',
    label: 'Abgeholt',
    category: 'appointments',
    tags: ['termin'],
    translations: { en: 'Picked up' },
  },
  {
    id: 'sym-visit',
    label: 'Besuch',
    category: 'appointments',
    tags: ['termin'],
    translations: { en: 'Visit' },
  },
  {
    id: 'sym-hairdresser',
    label: 'Friseur',
    category: 'appointments',
    tags: ['termin'],
    translations: { en: 'Hairdresser' },
  },
  {
    id: 'sym-brush-teeth',
    label: 'Zähneputzen',
    category: 'hygiene',
    tags: ['hygiene'],
    translations: { en: 'Brush teeth' },
  },
  {
    id: 'sym-wash-hands',
    label: 'Hände waschen',
    category: 'hygiene',
    tags: ['hygiene'],
    translations: { en: 'Wash hands' },
  },
  {
    id: 'sym-place-park',
    label: 'Park',
    category: 'places',
    tags: ['ort'],
    translations: { en: 'Park' },
  },
  {
    id: 'sym-place-cafe',
    label: 'Café',
    category: 'places',
    tags: ['ort'],
    translations: { en: 'Café' },
  },
  {
    id: 'sym-place-playground',
    label: 'Spielplatz',
    category: 'places',
    tags: ['ort'],
    translations: { en: 'Playground' },
  },
  {
    id: 'sym-place-supermarket',
    label: 'Supermarkt',
    category: 'places',
    tags: ['ort'],
    translations: { en: 'Supermarket' },
  },
  {
    id: 'sym-place-workshop',
    label: 'Werkstatt',
    category: 'places',
    tags: ['ort'],
    translations: { en: 'Workshop' },
  },
  {
    id: 'sym-vehicle-bus',
    label: 'Bus',
    category: 'vehicles',
    tags: ['fahrzeug'],
    translations: { en: 'Bus' },
  },
  {
    id: 'sym-vehicle-minibus',
    label: 'Kleinbus',
    category: 'vehicles',
    tags: ['fahrzeug'],
    translations: { en: 'Minibus' },
  },
  {
    id: 'sym-vehicle-bicycle',
    label: 'Fahrrad',
    category: 'vehicles',
    tags: ['fahrzeug'],
    translations: { en: 'Bicycle' },
  },
  {
    id: 'sym-school-math',
    label: 'Mathe',
    category: 'school',
    tags: ['schule'],
    translations: { en: 'Math' },
  },
  {
    id: 'sym-school-read-write',
    label: 'Lesen & Schreiben',
    category: 'school',
    tags: ['schule'],
    translations: { en: 'Reading & writing' },
  },
];

/**
 * Seeds a minimal fixture symbol library for unit/integration tests now that
 * the placeholder built-in library (`lib-builtin`) has been removed from runtime bootstrap.
 */
export function seedTestSymbolLibrary(db: AppDb): void {
  const existing = db
    .select()
    .from(symbolLibrariesTable)
    .where(eq(symbolLibrariesTable.id, TEST_SYMBOL_LIBRARY_ID))
    .get();
  if (!existing) {
    db.insert(symbolLibrariesTable)
      .values({
        id: TEST_SYMBOL_LIBRARY_ID,
        name: 'Test Piktogramme',
        description: 'Fixture library for automated tests',
        enabled: true,
        isBuiltin: false,
        priority: 10,
      })
      .run();
  }

  for (const sym of TEST_SYMBOLS) {
    const exists = db
      .select({ id: symbolsTable.id })
      .from(symbolsTable)
      .where(eq(symbolsTable.id, sym.id))
      .get();
    if (!exists) {
      db.insert(symbolsTable)
        .values({
          id: sym.id,
          libraryId: TEST_SYMBOL_LIBRARY_ID,
          label: sym.label,
          imageUrl: `/media/uploads/test/${sym.id}.webp`,
          category: sym.category,
          subcategory: sym.subcategory ?? null,
          validForDate: null,
          tagsJson: JSON.stringify(sym.tags ?? []),
          synonymsJson: JSON.stringify(sym.synonyms ?? []),
          translationsJson: JSON.stringify(sym.translations ?? {}),
          customPropsJson: '{}',
        })
        .run();
    }
  }

  // Ensure default Küchendienst duty points to sym-kitchen-duty if unset
  const defaultDuty = db
    .select()
    .from(dutiesTable)
    .where(eq(dutiesTable.id, 'duty-kitchen'))
    .get();
  if (defaultDuty && !defaultDuty.symbolId) {
    db.update(dutiesTable)
      .set({ symbolId: 'sym-kitchen-duty' })
      .where(eq(dutiesTable.id, 'duty-kitchen'))
      .run();
  }

  invalidateSymbolIndex(db);
}
