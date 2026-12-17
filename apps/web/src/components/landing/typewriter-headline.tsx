'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';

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
 */
export function TypewriterHeadline({
  lines,
  className,
  letterDelay = 65,
  holdDuration = 2200,
  clearDuration = 450,
  restartDelay = 500,
  onCycleComplete,
}: TypewriterHeadlineProps) {
  const reducedMotion = usePrefersReducedMotion();
  const split = useMemo(() => lines.map((line) => splitCharacters(line.text)), [lines]);
  const total = useMemo(() => split.reduce((sum, chars) => sum + chars.length, 0), [split]);
  const fullText = useMemo(() => lines.map((l) => l.text).join(' '), [lines]);

  const [shown, setShown] = useState(0);
  const [phase, setPhase] = useState<Phase>('typing');
  const onCycleRef = useRef(onCycleComplete);
  onCycleRef.current = onCycleComplete;

  // Restart from the first letter whenever the text changes (next slide, language switch).
  useEffect(() => {
    setShown(0);
    setPhase('typing');
  }, [fullText]);

  useEffect(() => {
    if (reducedMotion) return;
    let timer: ReturnType<typeof setTimeout>;
    if (phase === 'typing') {
      if (shown < total) timer = setTimeout(() => setShown((n) => n + 1), shown === 0 ? restartDelay / 2 : letterDelay);
      else timer = setTimeout(() => setPhase('holding'), 0);
    } else if (phase === 'holding') {
      timer = setTimeout(() => setPhase('clearing'), holdDuration);
    } else if (phase === 'clearing') {
      timer = setTimeout(() => setPhase('waiting'), clearDuration);
    } else {
      timer = setTimeout(() => {
        setShown(0);
        setPhase('typing');
        onCycleRef.current?.();
      }, restartDelay);
    }
    return () => clearTimeout(timer);
  }, [phase, shown, total, reducedMotion, letterDelay, holdDuration, clearDuration, restartDelay]);

  const visibleCount = reducedMotion ? total : phase === 'waiting' ? 0 : shown;
  const fading = !reducedMotion && (phase === 'clearing' || phase === 'waiting');
  const showCaret = !reducedMotion && phase !== 'clearing' && phase !== 'waiting';

  let index = 0;
  return (
    <h1 className={className} aria-label={fullText} data-testid="hero-typewriter" data-phase={reducedMotion ? 'static' : phase} data-shown={visibleCount} data-total={total}>
      <span
        aria-hidden="true"
        className="block transition-opacity ease-out motion-reduce:transition-none"
        style={{ opacity: fading ? 0 : 1, transitionDuration: `${clearDuration}ms` }}
      >
        {split.map((chars, lineIndex) => (
          <React.Fragment key={lineIndex}>
            {lineIndex > 0 && <br />}
            <span className={lines[lineIndex]?.className}>
              {chars.map((char) => {
                const position = index++;
                const visible = position < visibleCount;
                const caretHere = showCaret && position === visibleCount - 1;
                return (
                  <span key={position} className="relative">
                    <span className="transition-opacity duration-150 ease-out" style={{ opacity: visible ? 1 : 0 }}>
                      {char}
                    </span>
                    {caretHere && <Caret />}
                  </span>
                );
              })}
            </span>
          </React.Fragment>
        ))}
      </span>
    </h1>
  );
}

/** Blinking caret drawn after the last typed letter; absolutely placed so it never moves or wraps the text. */
function Caret() {
  return <span className="absolute left-full top-[0.12em] ml-[2px] w-[3px] h-[0.95em] bg-[#DFB478] animate-pulse" aria-hidden="true" />;
}
