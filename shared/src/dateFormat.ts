const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Resolves a UI/display language code (e.g. `'de'`, `'en'`, or a BCP-47 tag)
 * to a locale string suitable for `Intl.DateTimeFormat`.
 */
export function resolveDateLocale(language?: string): string {
  const normalized = language?.trim();
  if (!normalized) return 'de-DE';
  if (normalized === 'de') return 'de-DE';
  if (normalized === 'en') return 'en-US';
  return normalized;
}

function parseIsoDateUtc(isoDate: string): Date | null {
  const match = ISO_DATE_RE.exec(isoDate);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return date;
}

function formatWithOptions(
  isoDate: string,
  language: string | undefined,
  options: Intl.DateTimeFormatOptions
): string {
  const date = parseIsoDateUtc(isoDate);
  if (!date) return isoDate;

  const locale = resolveDateLocale(language);
  try {
    return new Intl.DateTimeFormat(locale, {
      ...options,
      timeZone: 'UTC',
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat('de-DE', {
      ...options,
      timeZone: 'UTC',
    }).format(date);
  }
}

/**
 * Formats an ISO `YYYY-MM-DD` date string into a localized full numeric date
 * (e.g. `'2026-11-29'` -> `'29.11.2026'` for `'de'`, `'11/29/2026'` for `'en'`).
 */
export function formatLocalizedDate(isoDate: string, language?: string): string {
  return formatWithOptions(isoDate, language, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

/**
 * Formats an ISO `YYYY-MM-DD` date string into a localized short day/month date
 * with month abbreviation (e.g. `'2026-11-11'` -> `'11. Nov.'` for `'de'`, `'Nov 11'` for `'en'`).
 */
export function formatLocalizedShortDate(isoDate: string, language?: string): string {
  return formatWithOptions(isoDate, language, {
    day: 'numeric',
    month: 'short',
  });
}
