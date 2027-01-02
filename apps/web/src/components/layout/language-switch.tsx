'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { LANGUAGES, LanguageProvider, readLanguage, rememberLanguage, useLanguage, type Language, type Words } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/** English | አማርኛ. Shown only where the pages exist in both. `dark`: on a navy background. `compact`: a phone shows only the other language. */
export function LanguageSwitch({ dark, compact, className }: { dark?: boolean; compact?: boolean; className?: string }) {
  const { language, tr, choose } = useLanguage();
  if (!choose) return null;
  return (
    <div role="group" aria-label={tr('Language')} data-testid="language-switch" className={cn('inline-flex shrink-0 rounded-lg border p-0.5 text-xs', dark ? 'border-white/25' : 'border-slate-200 bg-slate-50', className)}>
      {LANGUAGES.map(({ code, name }) => (
        <button
          key={code}
          type="button"
          lang={code}
          aria-pressed={language === code}
          onClick={() => choose(code)}
          className={cn(
            'min-h-8 whitespace-nowrap rounded-md px-2 font-semibold cursor-pointer',
            compact && language === code && 'max-sm:hidden',
            language === code ? 'bg-white text-stitch-primary shadow-xs' : dark ? 'text-white/85 hover:text-white' : 'text-slate-600 hover:text-slate-900',
          )}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

/** The sign-in pages. They are ready-made for everybody, so the chosen language is read in the browser. */
export function PublicLanguage({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{ language: Language; words: Words | null }>({ language: 'en', words: null });
  const show = useCallback(async (language: Language) => {
    try {
      setState({ language, words: language === 'am' ? (await import('@/lib/languages/am')).am : null });
    } catch {
      setState({ language: 'en', words: null });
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
