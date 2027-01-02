'use client';

import React, { useEffect, useLayoutEffect, useSyncExternalStore } from 'react';
import { Moon, Smartphone, Sun } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type ScreenColours = 'day' | 'night' | 'system';

/** Remembered on this device. Day is what everybody has until they choose. */
const COOKIE = 'mafed_screen';
const DARK_DEVICE = '(prefers-color-scheme: dark)';
const CHOICES = [
  { value: 'day', label: 'Day', icon: Sun },
  { value: 'night', label: 'Night', icon: Moon },
  { value: 'system', label: 'Same as my phone', icon: Smartphone },
] as const;

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function readScreenColours(): ScreenColours {
  const chosen = new RegExp(`(?:^|; )${COOKIE}=(night|system)`).exec(document.cookie)?.[1];
  return (chosen as ScreenColours | undefined) ?? 'day';
}

export function chooseScreenColours(choice: ScreenColours): void {
  document.cookie = `${COOKIE}=${choice}; path=/; max-age=31536000; samesite=lax`;
  listeners.forEach((listener) => listener());
}

const isNight = (choice: ScreenColours) => choice === 'night' || (choice === 'system' && window.matchMedia?.(DARK_DEVICE).matches === true);

// Before the first paint, so a page opened at night does not flash white.
const firstPaint = (and: string) => `try{var m=/(?:^|; )${COOKIE}=(night|system)/.exec(document.cookie);if(m${and}&&(m[1]==='night'||matchMedia('${DARK_DEVICE}').matches))document.documentElement.classList.add('dark')}catch(e){}`;
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Present on the pages that have night colours (student and parent). Leaving them brings the day colours back. */
export function NightMode() {
  const choice = useSyncExternalStore(subscribe, readScreenColours, () => null);
  useBeforePaint(() => {
    if (choice === null) return;
    const show = () => document.documentElement.classList.toggle('dark', isNight(choice));
    show();
    const device = choice === 'system' ? window.matchMedia?.(DARK_DEVICE) : undefined;
    device?.addEventListener('change', show);
    return () => device?.removeEventListener('change', show);
  }, [choice]);
  useBeforePaint(() => () => document.documentElement.classList.remove('dark'), []);
  return <script dangerouslySetInnerHTML={{ __html: firstPaint('') }} />;
}

/** The waiting screen before the session is checked: dark at once when this browser was last used by one of `actors`. */
export function NightWhileWaiting({ actors }: { actors: string[] }) {
  const known = `&&${JSON.stringify(actors)}.indexOf(JSON.parse(localStorage.getItem('mafed_user_session')||'{}').actorCode)>=0`;
  return <script dangerouslySetInnerHTML={{ __html: firstPaint(known) }} />;
}

export function NightChoice() {
  const tr = useT();
  const choice = useSyncExternalStore(subscribe, readScreenColours, () => 'day' as ScreenColours);
  return (
    <div role="group" aria-label={tr('Screen colours')} data-testid="night-choice" className="border-b border-slate-100 py-1">
      {CHOICES.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          role="menuitemradio"
          aria-checked={choice === value}
          onClick={() => chooseScreenColours(value)}
          className={cn(
            'flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-[13px] hover:bg-slate-50',
            choice === value ? 'font-bold text-stitch-primary' : 'font-medium text-slate-700',
          )}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
          <span className="flex-1 text-left">{tr(label)}</span>
          {choice === value && <span aria-hidden="true">✓</span>}
        </button>
      ))}
    </div>
  );
}
