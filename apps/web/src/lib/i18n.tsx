'use client';

import React, { createContext, useContext, useEffect, useMemo } from 'react';
import { LANGUAGE_COOKIE } from './language-cookie';

/**
 * Mafed in another language. Every text stays written in English where it is used, `tr('Pay now')`, and the English
 * words are the key of the dictionary (src/lib/languages). A text without a translation is shown in English.
 *
 *   const tr = useT();
 *   tr('Pay now')
 *   tr('{0} results', [grade])
 *   tr(status)                       // a value from the server: translated when the dictionary knows it
 */
export type Language = 'en' | 'am';
export type Words = Readonly<Record<string, string>>;
type Value = string | number | boolean | null | undefined;
export type Translate = <T>(text: T, values?: readonly Value[]) => T extends string ? string : T;

export const LANGUAGES: ReadonlyArray<{ code: Language; name: string }> = [
  { code: 'en', name: 'English' },
  { code: 'am', name: 'አማርኛ' },
];

export const asLanguage = (value: string | null | undefined): Language => (value === 'am' ? 'am' : 'en');

export function readLanguage(): Language {
  return typeof document === 'undefined' ? 'en' : asLanguage(new RegExp(`(?:^|; )${LANGUAGE_COOKIE}=([a-z]+)`).exec(document.cookie)?.[1]);
}

export function rememberLanguage(language: Language): void {
  document.cookie = `${LANGUAGE_COOKIE}=${language}; path=/; max-age=31536000; samesite=lax`;
}

const MONTH_OR_DAY = /\b(?:Mon|Tues?|Wed(?:nes)?|Thu(?:rs)?|Fri|Sat(?:ur)?|Sun)(?:day)?\b|\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\b/g;
/** A date as the pages write it: "12 Jan 2027", "Saturday, 2 January", "Jan 2, 2027, 3:15 PM". */
const DATE = /^(?:[A-Z][a-z]+,? )?(?:\d{1,2} [A-Z][a-z]{2,8}|[A-Z][a-z]{2,8} \d{1,2})\b[\d\s,:APM]*$/;
/**
 * Texts put together before they reach the page: "3 days late", "Grade 10". Their keys start with "~" and stand for
 * every text of that shape; {0#} is a number only. What is filled in is looked up too ("Next: Physics").
 */
const patternsOf = new WeakMap<Words, Array<{ shape: RegExp; order: number[]; to: string }>>();
function patterns(words: Words) {
  let list = patternsOf.get(words);
  if (!list) {
    list = Object.keys(words)
      .filter((key) => key.startsWith('~'))
      .map((key) => {
        const order: number[] = [];
        const shape = key.slice(1).split(/(\{\d#?\})/).map((part) => {
          const hole = /^\{(\d)(#?)\}$/.exec(part);
          if (!hole) return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          order.push(Number(hole[1]));
          return hole[2] ? '([\\d.,]+)' : '(.+?)';
        });
        return { shape: new RegExp(`^${shape.join('')}$`), order, to: words[key]! };
      });
    patternsOf.set(words, list);
  }
  return list;
}

function look(words: Words, text: string): string {
  const own = (key: string) => (Object.prototype.hasOwnProperty.call(words, key) ? words[key] : undefined);
  const found = own(text);
  if (found) return found;
  if (text.length > 400 || !/[A-Za-z]{2}/.test(text)) return text;
  if (text.length <= 48 && DATE.test(text)) {
    const date = text.replace(MONTH_OR_DAY, (word) => own(word) ?? word);
    if (date !== text) return date; // "Grade 10" has the shape of "June 10"
  }
  for (const { shape, order, to } of patterns(words)) {
    const match = shape.exec(text);
    if (match) return to.replace(/\{(\d)#?\}/g, (_, i) => look(words, match[order.indexOf(Number(i)) + 1] ?? ''));
  }
  return text;
}

const shown = (value: Value) => (value === null || value === undefined || typeof value === 'boolean' ? '' : String(value));

export function translator(words: Words | null): Translate {
  return ((text: unknown, values?: readonly Value[]) => {
    if (typeof text !== 'string') return text;
    const found = words ? look(words, text) : text;
    return values ? found.replace(/\{(\d+)\}/g, (_, i) => {
          const value = shown(values[Number(i)]);
          return words ? look(words, value) : value;
        }) : found;
  }) as Translate;
}

interface LanguageValue {
  language: Language;
  tr: Translate;
  /** Absent where the pages have no other language yet: no button is shown there. */
  choose?: (language: Language) => void;
}
const english = translator(null);
const LanguageContext = createContext<LanguageValue>({ language: 'en', tr: english });

export function LanguageProvider({ language, words, choose, children }: { language: Language; words: Words | null; choose?: (language: Language) => void; children: React.ReactNode }) {
  const value = useMemo<LanguageValue>(
    () => (language === 'en' || !words ? { language: 'en', tr: english, choose } : { language, tr: translator(words), choose }),
    [language, words, choose],
  );
  useEffect(() => {
    document.documentElement.lang = value.language;
    return () => {
      document.documentElement.lang = 'en';
    };
  }, [value.language]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export const useT = (): Translate => useContext(LanguageContext).tr;
export const useLanguage = () => useContext(LanguageContext);
