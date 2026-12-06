import { describe, expect, it } from 'vitest';
import {
  formatLocalizedDate,
  formatLocalizedShortDate,
  resolveDateLocale,
} from './dateFormat.js';

describe('dateFormat utilities', () => {
  it('resolves language tags to Intl locales with de-DE default', () => {
    expect(resolveDateLocale()).toBe('de-DE');
    expect(resolveDateLocale('')).toBe('de-DE');
    expect(resolveDateLocale('   ')).toBe('de-DE');
    expect(resolveDateLocale('de')).toBe('de-DE');
    expect(resolveDateLocale('en')).toBe('en-US');
    expect(resolveDateLocale('de-AT')).toBe('de-AT');
    expect(resolveDateLocale('fr')).toBe('fr');
  });

  it('formats full ISO YYYY-MM-DD dates according to locale', () => {
    expect(formatLocalizedDate('2026-11-29', 'de')).toBe('29.11.2026');
    expect(formatLocalizedDate('2026-01-05', 'de')).toBe('05.01.2026');
    expect(formatLocalizedDate('2026-11-29', 'en')).toBe('11/29/2026');
    expect(formatLocalizedDate('2026-01-05', 'en')).toBe('01/05/2026');
    expect(formatLocalizedDate('2026-11-29')).toBe('29.11.2026');
  });

  it('formats short ISO YYYY-MM-DD dates according to locale', () => {
    expect(formatLocalizedShortDate('2026-11-29', 'de')).toBe('29. Nov.');
    expect(formatLocalizedShortDate('2026-11-11', 'de')).toBe('11. Nov.');
    expect(formatLocalizedShortDate('2026-01-05', 'de')).toBe('5. Jan.');
    expect(formatLocalizedShortDate('2026-11-29', 'en')).toBe('Nov 29');
    expect(formatLocalizedShortDate('2026-01-05', 'en')).toBe('Jan 5');
    expect(formatLocalizedShortDate('2026-11-29')).toBe('29. Nov.');
  });

  it('returns invalid or non-ISO strings unchanged', () => {
    expect(formatLocalizedDate('')).toBe('');
    expect(formatLocalizedDate('not-a-date', 'de')).toBe('not-a-date');
    expect(formatLocalizedDate('2026-02-31', 'de')).toBe('2026-02-31');
    expect(formatLocalizedShortDate('', 'en')).toBe('');
    expect(formatLocalizedShortDate('29.11.2026', 'de')).toBe('29.11.2026');
    expect(formatLocalizedShortDate('2026-13-01', 'de')).toBe('2026-13-01');
  });
});
