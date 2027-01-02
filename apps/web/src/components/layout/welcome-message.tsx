'use client';

import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useT } from '@/lib/i18n';
import { getWelcomeMessage, useAuthenticatedUser } from './authenticated-user-context';

/**
 * "Welcome back, Hana!" typed letter by letter, again and again, for the top of a dashboard:
 *
 *   <WelcomeMessage className="text-2xl font-extrabold" />   // renders an <h1>
 *
 * (`DashboardWelcome` already contains it, together with the role badge and page actions.)
 *
 * The name is the signed-in account's own (AuthenticatedUserContext). After the last letter the sentence stands for a
 * moment, then typing starts over for as long as the dashboard is open. Every letter keeps its place from the first
 * frame and only its opacity changes, written straight to the element: nothing moves, and neither this component nor
 * the page is rendered again. One timer runs at a time. Screen readers get the whole sentence once, and people who
 * prefer reduced motion see it complete and still.
 */
const LETTER_MS = 70;
const PAUSE_MS = 1500;

const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;

function splitCharacters(text: string): string[] {
  const Segmenter = (Intl as any).Segmenter;
  if (!Segmenter) return Array.from(text);
  return Array.from(new Segmenter(undefined, { granularity: 'grapheme' }).segment(text), (s: any) => s.segment as string);
}

export function WelcomeMessage({ className, as: Tag = 'h1' }: { className?: string; as?: 'h1' | 'h2' | 'p' }) {
  const text = getWelcomeMessage(useAuthenticatedUser(), useT());
  const words = useMemo(() => text.split(' ').map(splitCharacters), [text]);
  const root = useRef<HTMLSpanElement>(null);

  useBeforePaint(() => {
    const letters = Array.from(root.current?.querySelectorAll<HTMLElement>('[data-letter]') ?? []);
    if (letters.length === 0) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let shown = 0;

    const showAll = (visible: boolean) => {
      for (const el of letters) {
        el.style.opacity = visible ? '1' : '0';
        delete el.dataset.caret;
      }
    };
    const step = () => {
      if (shown === letters.length) {
        // The pause is over: start again from the first letter.
        showAll(false);
        shown = 0;
      }
      if (shown > 0) delete letters[shown - 1]!.dataset.caret;
      const el = letters[shown]!;
      el.style.opacity = '1';
      el.dataset.caret = '';
      shown += 1;
      timer = setTimeout(step, shown === letters.length ? PAUSE_MS : LETTER_MS);
    };
    const start = (still: boolean) => {
      clearTimeout(timer);
      shown = 0;
      showAll(still);
      if (!still) timer = setTimeout(step, LETTER_MS);
    };

    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const onChange = () => start(Boolean(motion?.matches));
    onChange();
    motion?.addEventListener?.('change', onChange);
    return () => {
      clearTimeout(timer);
      motion?.removeEventListener?.('change', onChange);
    };
  }, [words]);

  return (
    <Tag className={className} data-testid="welcome-message">
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" ref={root} key={text}>
        {words.map((letters, w) => (
          <React.Fragment key={w}>
            {w > 0 && ' '}
            <span className="whitespace-nowrap">
              {letters.map((char, i) => (
                <span key={i} data-letter="" className="relative">{char}</span>
              ))}
            </span>
          </React.Fragment>
        ))}
      </span>
    </Tag>
  );
}
