'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { getWelcomeMessage, useAuthenticatedUser } from './authenticated-user-context';

/**
 * "Welcome back, Hana!" typed letter by letter, for the top of a dashboard:
 *
 *   <WelcomeMessage className="text-2xl font-extrabold" />   // renders an <h1>
 *
 * (`DashboardWelcome` already contains it, together with the role badge and page actions.)
 *
 * The name is the signed-in account's own (AuthenticatedUserContext). It is typed once per sign-in; later
 * visits show the finished sentence. All letters are laid out from the first frame and only become visible,
 * so nothing on the page moves, and it waits for no data. Screen readers get the whole sentence once, and
 * people who prefer reduced motion see it complete.
 */
const LETTER_MS = 45;
/** Removed at sign-out with the other `mafed_` keys, so the next sign-in types it again. */
const PLAYED_KEY = 'mafed_welcome_played';

function shouldType(userId: string | undefined): boolean {
  if (!userId || typeof window === 'undefined') return false;
  try {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
    return window.localStorage.getItem(PLAYED_KEY) !== userId;
  } catch {
    return false;
  }
}

function splitCharacters(text: string): string[] {
  const Segmenter = (Intl as any).Segmenter;
  if (!Segmenter) return Array.from(text);
  return Array.from(new Segmenter(undefined, { granularity: 'grapheme' }).segment(text), (s: any) => s.segment as string);
}

export function WelcomeMessage({ className, as: Tag = 'h1' }: { className?: string; as?: 'h1' | 'h2' | 'p' }) {
  const user = useAuthenticatedUser();
  const text = getWelcomeMessage(user);
  const words = useMemo(() => {
    let index = 0;
    return text.split(' ').map((word) => splitCharacters(word).map((char) => ({ char, index: index++ })));
  }, [text]);
  const total = words.reduce((n, w) => n + w.length, 0);
  // The console is only rendered in the browser after the session check, so this first value is final.
  const [shown, setShown] = useState(() => (shouldType(user?.id) ? 0 : Infinity));
  const typing = shown < total;

  useEffect(() => {
    if (!user?.id) return;
    try {
      window.localStorage.setItem(PLAYED_KEY, user.id);
    } catch {
      // Private mode: it is simply typed again next time.
    }
  }, [user?.id]);

  useEffect(() => {
    if (!typing) return;
    const timer = setInterval(() => setShown((n) => n + 1), LETTER_MS);
    return () => clearInterval(timer);
  }, [typing]);

  if (!typing) {
    return (
      <Tag className={className} data-testid="welcome-message">
        {text}
      </Tag>
    );
  }
  return (
    <Tag className={className} data-testid="welcome-message" data-typing="true">
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {words.map((letters, w) => (
          <React.Fragment key={w}>
            {w > 0 && ' '}
            <span className="whitespace-nowrap">
              {letters.map(({ char, index }) => (
                <span key={index} className="relative" style={{ opacity: index < shown ? 1 : 0 }}>
                  {char}
                  {index === shown - 1 && (
                    <span className="absolute left-full top-[0.15em] ml-0.5 h-[0.9em] w-0.5 bg-stitch-gold" />
                  )}
                </span>
              ))}
            </span>
          </React.Fragment>
        ))}
      </span>
    </Tag>
  );
}
