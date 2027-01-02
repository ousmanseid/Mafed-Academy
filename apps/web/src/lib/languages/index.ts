/**
 * The languages of Mafed. The words are data, not code: one JSON file per language beside this one, English on the
 * left exactly as the pages write it. What the school corrects on the Translations page is kept in the database and
 * wins over the file (api: config/translations.controller.ts).
 *
 * A new language: its JSON file, one line in LANGUAGES, one in FILES, and its code in the API's list.
 */
export type Language = 'en' | 'am' | 'om';
export type Words = Readonly<Record<string, string>>;

export const LANGUAGES: ReadonlyArray<{ code: Language; name: string; short: string; english: string }> = [
  { code: 'en', name: 'English', short: 'EN', english: 'English' },
  { code: 'am', name: 'አማርኛ', short: 'አማ', english: 'Amharic' },
  { code: 'om', name: 'Afaan Oromoo', short: 'OM', english: 'Afaan Oromo' },
];

const FILES: Record<Exclude<Language, 'en'>, () => Promise<{ default: Words }>> = {
  am: () => import('./am.json'),
  om: () => import('./om.json'),
};

export const asLanguage = (value: string | null | undefined): Language => LANGUAGES.find(({ code }) => code === value)?.code ?? 'en';

export const loadWords = async (language: Language): Promise<Words | null> => (language === 'en' ? null : (await FILES[language]()).default);

/** The file with the school's own corrections on top. */
export function withCorrections(words: Words, corrections: unknown): Words {
  if (!corrections || typeof corrections !== 'object') return words;
  const good = Object.entries(corrections).filter(([, text]) => typeof text === 'string' && text.trim());
  return good.length ? { ...words, ...Object.fromEntries(good) } : words;
}
