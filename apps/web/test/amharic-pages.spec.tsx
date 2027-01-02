import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider, readLanguage, translator, useT } from '@/lib/i18n';
import { am } from '@/lib/languages/am';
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

describe('Amharic words', () => {
  it('has an Amharic text for everything the student, parent and sign-in pages write', () => {
    const missing = files(SRC)
      .filter((file) => !STAFF_FILES.test(file))
      .flatMap((file) => [...readFileSync(file, 'utf8').matchAll(/\btr\(\s*'((?:[^'\\]|\\.)+)'/g)].map((m) => m[1]!.replace(/\\(.)/g, '$1')))
      .filter((key) => /[A-Za-z]{2}/.test(key) && !am[key] && !SAME.includes(key));
    expect([...new Set(missing)]).toEqual([]);
  });

  it('keeps every filled-in value, and adds none the page does not fill in', () => {
    for (const [key, text] of Object.entries(am)) {
      const known = holes(key.replace(/#/g, ''));
      for (const hole of holes(text).split(',').filter(Boolean)) expect(known, key).toContain(hole);
      // An English plural "s" has no Amharic counterpart; nothing else may be dropped.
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
  it('shows English where there is no Amharic, and leaves names and numbers alone', () => {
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
  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    forget();
    box = document.body.appendChild(document.createElement('div'));
    root = createRoot(box);
  });
  afterEach(async () => { await act(async () => root.unmount()); box.remove(); forget(); });

  it('changes the sign-in page at once and is remembered', async () => {
    await show(<PublicLanguage><LanguageSwitch /><Word /></PublicLanguage>);
    await word('Results');
    await press('አማርኛ');
    await word(am.Results!);
    expect(readLanguage()).toBe('am');
    expect(document.documentElement.lang).toBe('am');
    await press('English');
    await word('Results');
    expect(readLanguage()).toBe('en');
  });

  it('opens in the remembered language', async () => {
    document.cookie = 'mafed_lang=am; path=/';
    await show(<PublicLanguage><Word /></PublicLanguage>);
    await word(am.Results!);
  });

  it('offers no choice on staff pages', async () => {
    await show(<LanguageProvider language="en" words={null}><LanguageSwitch /><Word /></LanguageProvider>);
    await word('Results');
    expect(box.querySelector('[data-testid=language-switch]')).toBeNull();
  });
});
