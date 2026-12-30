'use client';

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export interface TypewriterLine {
  text: string;
  className?: string;
}

export interface TypewriterHeadlineProps {
  /** Lines of the headline, shown one under the other (each keeps its own style). */
  lines: TypewriterLine[];
  className?: string;
  /** Delay between two letters (ms). */
  letterDelay?: number;
  /** How long the complete headline stays visible (ms). */
  holdDuration?: number;
  /** Fade-out duration when the text clears (ms). */
  clearDuration?: number;
  /** Pause on the empty headline before typing starts again (ms). */
  restartDelay?: number;
  /** Show the first headline complete at once and keep it this long (ms), instead of starting with an empty one. */
  firstHold?: number;
  /** Called each time a full cycle (type, hold, clear, pause) ends, e.g. to move to the next slide. */
  onCycleComplete?: () => void;
}

/** Splits text into user-perceived characters, so Amharic and accented letters reveal whole. */
function splitCharacters(text: string): string[] {
  const Segmenter = (Intl as unknown as { Segmenter?: new (l?: string, o?: { granularity: 'grapheme' }) => { segment(t: string): Iterable<{ segment: string }> } }).Segmenter;
  if (Segmenter) return Array.from(new Segmenter(undefined, { granularity: 'grapheme' }).segment(text), (s) => s.segment);
  return Array.from(text);
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);
  return reduced;
}

type Phase = 'typing' | 'holding' | 'clearing' | 'waiting';

/**
 * Continuous letter-by-letter headline: types the text one letter at a time, holds it, fades it out,
 * pauses and starts again. Every letter is laid out from the first frame and only its opacity changes,
 * so the headline never shifts the layout or causes horizontal scrolling. Screen readers get the full
 * text once (aria-label); users who prefer reduced motion see the complete, static headline.
 *
 * The letters are written straight to the page, without rendering the component again, and nothing runs
 * while the headline is scrolled out of view: typing must not keep a phone's processor busy.
 */
export function TypewriterHeadline({
  lines,
  className,
  letterDelay = 65,
  holdDuration = 2200,
  clearDuration = 450,
  restartDelay = 500,
  firstHold,
  onCycleComplete,
}: TypewriterHeadlineProps) {
  const reducedMotion = usePrefersReducedMotion();
  const split = useMemo(() => lines.map((line) => splitCharacters(line.text)), [lines]);
  const total = useMemo(() => split.reduce((sum, chars) => sum + chars.length, 0), [split]);
  const fullText = useMemo(() => lines.map((l) => l.text).join(' '), [lines]);
  const heading = useRef<HTMLHeadingElement>(null);
  const body = useRef<HTMLSpanElement>(null);
  const onCycleRef = useRef(onCycleComplete);
  onCycleRef.current = onCycleComplete;
  // Only the very first headline is there complete from the start; every later one is typed.
  const [firstText] = useState(fullText);
  const startsComplete = firstHold !== undefined && fullText === firstText;
  const opened = useRef(false);

  useBeforePaint(() => {
    const h1 = heading.current;
    const text = body.current;
    if (!h1 || !text) return;
    const letters = Array.from(text.querySelectorAll<HTMLElement>('[data-letter]'));
    let timer: ReturnType<typeof setTimeout> | undefined;
    let shown = 0;
    let next: (() => void) | null = null;
    let inView = true;

    const show = (count: number) => {
      letters.forEach((el, i) => {
        el.style.opacity = i < count ? '1' : '0';
        delete el.dataset.heroCaret;
      });
      shown = count;
      h1.dataset.shown = String(count);
    };
    const phase = (name: Phase | 'static') => {
      h1.dataset.phase = name;
      text.style.opacity = name === 'clearing' || name === 'waiting' ? '0' : '1';
    };
    const later = (run: () => void, ms: number) => {
      next = run;
      if (inView) timer = setTimeout(run, ms);
    };

    const typeLetter = () => {
      if (shown > 0) delete letters[shown - 1]!.dataset.heroCaret;
      const el = letters[shown];
      if (el) {
        el.style.opacity = '1';
        el.dataset.heroCaret = '';
        shown += 1;
        h1.dataset.shown = String(shown);
      }
      if (shown < letters.length) later(typeLetter, letterDelay);
      else later(() => hold(holdDuration), 0);
    };
    const type = () => {
      show(0);
      phase('typing');
      later(typeLetter, restartDelay / 2);
    };
    const hold = (ms: number) => {
      phase('holding');
      later(() => {
        phase('clearing');
        later(() => {
          show(0);
          phase('waiting');
          later(() => {
            opened.current = true;
            type();
            onCycleRef.current?.();
          }, restartDelay);
        }, clearDuration);
      }, ms);
    };

    if (reducedMotion) {
      show(letters.length);
      phase('static');
      return;
    }
    if (firstHold !== undefined && fullText === firstText && !opened.current) {
      show(letters.length);
      hold(firstHold);
    } else type();

    const watcher =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver(([entry]) => {
            const visible = Boolean(entry?.isIntersecting);
            if (visible === inView) return;
            inView = visible;
            clearTimeout(timer);
            if (visible && next) timer = setTimeout(next, letterDelay);
          });
    watcher?.observe(h1);
    return () => {
      clearTimeout(timer);
      watcher?.disconnect();
    };
  }, [fullText, firstText, firstHold, reducedMotion, letterDelay, holdDuration, clearDuration, restartDelay]);

  return (
    <h1
      ref={heading}
      className={className}
      aria-label={fullText}
      data-testid="hero-typewriter"
      data-phase={startsComplete ? 'holding' : 'typing'}
      data-total={total}
    >
      <span
        ref={body}
        key={fullText}
        aria-hidden="true"
        className="block transition-opacity ease-out motion-reduce:transition-none"
        style={{ transitionDuration: `${clearDuration}ms` }}
      >
        {split.map((chars, lineIndex) => (
          <React.Fragment key={lineIndex}>
            {lineIndex > 0 && <br />}
            <span className={lines[lineIndex]?.className}>
              {chars.map((char, i) => (
                <span key={i} data-letter="" className="relative" style={startsComplete ? undefined : { opacity: 0 }}>
                  {char}
                </span>
              ))}
            </span>
          </React.Fragment>
        ))}
      </span>
    </h1>
  );
}
