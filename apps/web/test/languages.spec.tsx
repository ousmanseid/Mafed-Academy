import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider, readLanguage, translator, useT } from '@/lib/i18n';
import am from '@/lib/languages/am.json';
import om from '@/lib/languages/om.json';
import { LANGUAGES, loadWords, withCorrections, type Words } from '@/lib/languages';
import TranslationsPage from '@/app/(authenticated)/admin/super/translations/page';
import { LanguageSwitch, PublicLanguage } from '@/components/layout/language-switch';

const SRC = join(__dirname, '../src');
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) ? [path] : [];
  });
const holes = (text: string) => [...new Set(text.match(/\{\d\}/g) ?? [])].sort().join();
// Only staff see these on the pages they share with families; they stay in English.
const STAFF_FILES = /profile-sections|document-register|fee-clearance|issued-documents|graduation-panel|student-history/;
// The same in both languages.
const SAME = ['MAFED SMIS', 'EAT', '{0} ({1} KB)'];

const FILES: Array<[string, Words]> = [['Amharic', am], ['Afaan Oromo', om]];

it('has a file of words for every language that can be chosen', async () => {
  for (const { code } of LANGUAGES) if (code !== 'en') expect(Object.keys((await loadWords(code))!)).toEqual(Object.keys(am));
});

describe.each(FILES)('%s words', (_name, words) => {
  it('has a text for everything the student, parent and sign-in pages write', () => {
    const missing = files(SRC)
      .filter((file) => !STAFF_FILES.test(file))
      .flatMap((file) => [...readFileSync(file, 'utf8').matchAll(/\btr\(\s*'((?:[^'\\]|\\.)+)'/g)].map((m) => m[1]!.replace(/\\(.)/g, '$1')))
      .filter((key) => /[A-Za-z]{2}/.test(key) && !words[key] && !SAME.includes(key));
    expect([...new Set(missing)]).toEqual([]);
  });

  it('keeps every filled-in value, and adds none the page does not fill in', () => {
    for (const [key, text] of Object.entries(words)) {
      const known = holes(key.replace(/#/g, ''));
      for (const hole of holes(text).split(',').filter(Boolean)) expect(known, key).toContain(hole);
      // An English plural "s" has no counterpart; nothing else may be dropped.
      if (!/\w\{\d\}/.test(key)) expect(holes(text), key).toBe(known);
    }
  });
});

describe('translator', () => {
  const tr = translator(am);
  it('translates texts put together from numbers, grades and dates', () => {
    expect(tr('Grade 10')).toBe('10ኛ ክፍል');
    expect(tr('{0} results', ['Grade 10'])).toContain('10ኛ ክፍል');
    expect(tr('Semester 1 rank 3 / 40')).toContain('3 / 40');
    expect(tr('3 days late')).toBe('3 ቀን ዘግይቷል');
    expect(tr('12 Jan 2027')).not.toMatch(/[A-Za-z]/);
    expect(tr('Saturday, 2 January')).not.toMatch(/[A-Za-z]/);
    expect(tr('1,500.00 ETB')).toBe('1,500.00 ብር');
  });
  it('does the same in Afaan Oromo', () => {
    const oromo = translator(om);
    expect(oromo('{0} results', ['Grade 10'])).toBe("Bu'aa Kutaa 10");
    expect(oromo('3 days late')).toBe('Guyyaa 3 tureera');
    expect(oromo('12 Jan 2027')).toBe('12 Ama 2027');
    expect(oromo('1,500.00 ETB')).toBe('Birrii 1,500.00');
    expect(oromo('Bethel Tadesse')).toBe('Bethel Tadesse');
  });
  it('lets a correction of the school win, and ignores an empty or broken one', () => {
    const corrected = translator(withCorrections(om, { Results: 'Qabxii', Home: '', Fees: 5 }));
    expect(corrected('Results')).toBe('Qabxii');
    expect(corrected('Home')).toBe(om.Home);
    expect(corrected('Fees')).toBe(om.Fees);
    expect(withCorrections(om, null)).toBe(om);
  });
  it('shows English where there is no translation, and leaves names and numbers alone', () => {
    expect(tr('A text nobody translated')).toBe('A text nobody translated');
    expect(tr('Bethel Tadesse')).toBe('Bethel Tadesse');
    expect(tr('TEST/0014/26')).toBe('TEST/0014/26');
    expect(tr('constructor')).toBe('constructor');
    expect(tr(null)).toBeNull();
  });
  it('writes English exactly as before when no other language is chosen', () => {
    expect(translator(null)('Paid {0} of {1}', ['5', '10'])).toBe('Paid 5 of 10');
  });
});

describe('choosing the language', () => {
  const Word = () => <p data-testid="word">{useT()('Results')}</p>;
  const forget = () => { document.cookie = 'mafed_lang=; path=/; max-age=0'; };
  let root: Root;
  let box: HTMLDivElement;
  const show = (page: React.ReactNode) => act(async () => root.render(page));
  const word = (text: string) => vi.waitFor(async () => { await act(async () => {}); expect(box.querySelector('[data-testid=word]')?.textContent).toBe(text); });
  const press = (name: string) => act(async () => [...box.querySelectorAll('button')].find((b) => b.textContent === name)!.click());
  const set = (field: HTMLSelectElement | HTMLTextAreaElement | HTMLInputElement, value: string) => act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, value);
    field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  });
  const pick = (code: string) => set(box.querySelector<HTMLSelectElement>('[data-testid=language-switch]')!, code);
  const answer = (body: unknown, ok = true) => vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status: ok ? 200 : 400 }));
  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    forget();
    vi.stubGlobal('fetch', answer({ corrections: {} }));
    box = document.body.appendChild(document.createElement('div'));
    root = createRoot(box);
  });
  afterEach(async () => { await act(async () => root.unmount()); box.remove(); forget(); vi.unstubAllGlobals(); });

  it('changes the sign-in page at once and is remembered', async () => {
    await show(<PublicLanguage><LanguageSwitch /><Word /></PublicLanguage>);
    await word('Results');
    await pick('am');
    await word(am.Results);
    expect(readLanguage()).toBe('am');
    expect(document.documentElement.lang).toBe('am');
    await pick('om');
    await word(om.Results);
    expect(readLanguage()).toBe('om');
    await pick('en');
    await word('Results');
    expect(readLanguage()).toBe('en');
  });

  it('opens in the remembered language', async () => {
    document.cookie = 'mafed_lang=am; path=/';
    await show(<PublicLanguage><Word /></PublicLanguage>);
    await word(am.Results);
  });

  it('shows the corrections of the school, and the file when they cannot be read', async () => {
    document.cookie = 'mafed_lang=om; path=/';
    vi.stubGlobal('fetch', answer({ corrections: { Results: 'Qabxii' } }));
    await show(<PublicLanguage><Word /></PublicLanguage>);
    await word('Qabxii');
    await act(async () => root.unmount());
    root = createRoot(box);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    await show(<PublicLanguage><Word /></PublicLanguage>);
    await word(om.Results);
  });

  it('lets the school correct a text and take the correction back', async () => {
    const api = answer({ corrections: {} });
    vi.stubGlobal('fetch', api);
    await show(<TranslationsPage />);
    await vi.waitFor(async () => { await act(async () => {}); expect(box.querySelectorAll('[data-testid=translation]')).toHaveLength(20); });
    await set(box.querySelector<HTMLInputElement>('input[type=search]')!, 'Graduation certificate');
    const text = () => box.querySelector<HTMLTextAreaElement>('[data-testid=translation] textarea')!;
    expect(text().value).toBe(am['Graduation certificate']);
    await set(text(), 'አዲስ ቃል');
    await press('Save');
    const sent = () => JSON.parse(String(api.mock.calls.at(-1)![1]!.body));
    expect(api.mock.calls.at(-1)![0]).toBe('/api/v1/translations/am');
    expect(sent()).toEqual({ english: 'Graduation certificate', text: 'አዲስ ቃል' });
    expect(box.textContent).toContain('Corrected only (1)');
    await press('Use the original');
    expect(sent()).toEqual({ english: 'Graduation certificate', text: '' });
    expect(text().value).toBe(am['Graduation certificate']);
  });

  it('offers no choice on staff pages', async () => {
    await show(<LanguageProvider language="en" words={null}><LanguageSwitch /><Word /></LanguageProvider>);
    await word('Results');
    expect(box.querySelector('[data-testid=language-switch]')).toBeNull();
  });
});
