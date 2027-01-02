'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Languages } from 'lucide-react';
import { LANGUAGES, LanguageProvider, readLanguage, rememberLanguage, useLanguage, type Language, type Words } from '@/lib/i18n';
import { loadWords, withCorrections } from '@/lib/languages';
import { cn } from '@/lib/utils';

/** Shown only where the pages exist in other languages. `dark`: on a navy background. `compact`: a phone shows two letters. */
export function LanguageSwitch({ dark, compact, className }: { dark?: boolean; compact?: boolean; className?: string }) {
  const { language, tr, choose } = useLanguage();
  if (!choose) return null;
  const chosen = LANGUAGES.find(({ code }) => code === language)!;
  return (
    <label className={cn('relative inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border px-2 text-xs font-semibold focus-within:ring-2 focus-within:ring-stitch-gold', dark ? 'border-white/25 text-white' : 'border-slate-200 bg-white text-slate-700', className)}>
      <Languages className="h-4 w-4 shrink-0" aria-hidden />
      <span aria-hidden className={compact ? 'sm:hidden' : 'hidden'}>{chosen.short}</span>
      <span aria-hidden className={compact ? 'hidden sm:inline' : undefined}>{chosen.name}</span>
      {/* The list of the device itself lies over the words, so the button is only as wide as they are. */}
      <select
        aria-label={tr('Language')}
        data-testid="language-switch"
        value={language}
        onChange={(e) => choose(e.target.value as Language)}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      >
        {LANGUAGES.map(({ code, name }) => <option key={code} value={code} lang={code} className="bg-white text-slate-900">{name}</option>)}
      </select>
    </label>
  );
}

/** The sign-in pages. They are ready-made for everybody, so the chosen language is read in the browser. */
export function PublicLanguage({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{ language: Language; words: Words | null }>({ language: 'en', words: null });
  const latest = useRef<Language>('en');
  const show = useCallback(async (language: Language) => {
    latest.current = language;
    const put = (words: Words | null) => { if (latest.current === language) setState({ language: words ? language : 'en', words }); };
    try {
      const words = await loadWords(language);
      put(words);
      if (!words) return;
      const res = await fetch(`/api/v1/translations/${language}`);
      if (res.ok) put(withCorrections(words, (await res.json())?.corrections));
    } catch {
      // The words of the file stay, or English.
    }
  }, []);
  useEffect(() => {
    const language = readLanguage();
    if (language !== 'en') void show(language);
  }, [show]);
  const choose = useCallback((language: Language) => {
    rememberLanguage(language);
    void show(language);
  }, [show]);
  return <LanguageProvider language={state.language} words={state.words} choose={choose}>{children}</LanguageProvider>;
}
