export interface BundledDisplayLanguage {
  code: 'de' | 'en' | 'tr' | 'uk' | 'ru' | 'pl' | 'fr';
  nativeName: string;
  intlLocale: string;
}

export const BUNDLED_DISPLAY_LANGUAGES: readonly BundledDisplayLanguage[] = [
  { code: 'de', nativeName: 'Deutsch', intlLocale: 'de-DE' },
  { code: 'en', nativeName: 'English', intlLocale: 'en-GB' },
  { code: 'tr', nativeName: 'Türkçe', intlLocale: 'tr-TR' },
  { code: 'uk', nativeName: 'Українська', intlLocale: 'uk-UA' },
  { code: 'ru', nativeName: 'Русский', intlLocale: 'ru-RU' },
  { code: 'pl', nativeName: 'Polski', intlLocale: 'pl-PL' },
  { code: 'fr', nativeName: 'Français', intlLocale: 'fr-FR' },
] as const;

export type BundledDisplayLanguageCode = BundledDisplayLanguage['code'];

const BUNDLED_BY_CODE = new Map<string, BundledDisplayLanguage>(
  BUNDLED_DISPLAY_LANGUAGES.map((l) => [l.code, l])
);

export function normalizeLanguageCode(raw?: string | null): string {
  const trimmed = (raw ?? '').trim().toLowerCase().replace(/_/g, '-');
  return trimmed || 'de';
}

export function resolveDisplayIntlLocale(lang?: string | null): string {
  const normalized = normalizeLanguageCode(lang);
  const exact = BUNDLED_BY_CODE.get(normalized);
  if (exact) return exact.intlLocale;
  const base = normalized.split('-')[0];
  const baseMatch = BUNDLED_BY_CODE.get(base);
  if (baseMatch) return baseMatch.intlLocale;
  return 'de-DE';
}

export function getTranslationValuesForLanguage(
  translations: Record<string, string> | undefined,
  lang?: string | null
): string[] {
  if (!translations) return [];
  const normalized = normalizeLanguageCode(lang);
  const base = normalized.split('-')[0];
  const values: string[] = [];

  for (const [key, val] of Object.entries(translations)) {
    const trimmed = val?.trim();
    if (!trimmed) continue;
    const normKey = key.trim().toLowerCase().replace(/_/g, '-');
    if (normKey === normalized || normKey === base) {
      values.push(trimmed);
    }
  }

  return values;
}

export function resolveLocalizedText(
  defaultText: string,
  translations: Record<string, string> | undefined,
  lang?: string | null
): string {
  const normalized = normalizeLanguageCode(lang);
  if (normalized === 'de' || !translations) {
    return defaultText;
  }

  // Build lowercase-key lookup for case-insensitive matching
  let exactMatch: string | undefined;
  let baseMatch: string | undefined;
  const base = normalized.split('-')[0];

  for (const [key, val] of Object.entries(translations)) {
    const trimmed = val?.trim();
    if (!trimmed) continue;
    const normKey = key.trim().toLowerCase().replace(/_/g, '-');
    if (normKey === normalized) {
      exactMatch = trimmed;
      break;
    }
    if (normKey === base && !baseMatch) {
      baseMatch = trimmed;
    }
  }

  return exactMatch ?? baseMatch ?? defaultText;
}

export function resolveLocalizedSymbolLabel(
  symbol: { label: string; translations?: Record<string, string> },
  lang?: string | null,
  customLabel?: string
): string {
  const custom = customLabel?.trim();
  if (custom) return custom;
  return resolveLocalizedText(symbol.label, symbol.translations, lang);
}
