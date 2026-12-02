import { en, type TranslationKey } from './en';
import { hi } from './hi';
import { kn } from './kn';
import type { Language } from '../types';

export type { TranslationKey };

export const dictionaries: Record<Language, Partial<Record<TranslationKey, string>>> = {
  en,
  hi,
  kn,
};

export const LANGUAGE_LABELS: Record<Language, string> = {
  en: 'English',
  hi: 'हिन्दी',
  kn: 'ಕನ್ನಡ',
};

export function interpolate(template: string, values?: Record<string, string | number>): string {
  if (!values) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = values[key];
    return value === undefined || value === null ? match : String(value);
  });
}

/**
 * Translate a key for the selected language, falling back to English and then
 * to the key itself. This keeps partially translated dictionaries usable.
 */
export function translate(
  language: Language,
  key: TranslationKey,
  values?: Record<string, string | number>,
): string {
  const dictionary = dictionaries[language] ?? en;
  const template = dictionary[key] ?? en[key] ?? key;
  return interpolate(template, values);
}

export function localeFor(language: Language): string {
  return language === 'hi' ? 'hi-IN' : language === 'kn' ? 'kn-IN' : 'en-IN';
}
