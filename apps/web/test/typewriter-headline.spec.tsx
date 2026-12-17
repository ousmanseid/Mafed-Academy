import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { TypewriterHeadline } from '../src/components/landing/typewriter-headline';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

function mockReducedMotion(reduced: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: reduced && query.includes('reduce'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as any;
}

const LINES = [{ text: 'Mafed' }, { text: 'Academy', className: 'accent' }];

describe('TypewriterHeadline', () => {
  let container: HTMLDivElement;
  let root: Root;
  const h1 = () => container.querySelector('[data-testid=hero-typewriter]') as HTMLElement;
  const visibleText = () =>
    Array.from(h1().querySelectorAll('span[style]'))
      .filter((s) => (s as HTMLElement).style.opacity === '1' && !(s as HTMLElement).querySelector('span'))
      .map((s) => s.textContent)
      .join('');

  beforeEach(() => {
    vi.useFakeTimers();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  it('types letter by letter, holds, clears and restarts continuously', () => {
    mockReducedMotion(false);
    const onCycle = vi.fn();
    act(() => root.render(<TypewriterHeadline lines={LINES} letterDelay={50} holdDuration={1000} clearDuration={300} restartDelay={400} onCycleComplete={onCycle} />));
    expect(h1().getAttribute('aria-label')).toBe('Mafed Academy');
    expect(h1().dataset.total).toBe('12');
    expect(h1().dataset.shown).toBe('0');
    // Every letter is laid out from the start (no layout jump); only opacity changes.
    expect(h1().textContent).toBe('MafedAcademy');

    act(() => vi.advanceTimersByTime(200)); // first letter after restartDelay / 2
    expect(visibleText()).toBe('M');
    act(() => vi.advanceTimersByTime(50));
    expect(visibleText()).toBe('Ma');
    act(() => vi.advanceTimersByTime(50));
    expect(visibleText()).toBe('Maf');
    for (let i = 0; i < 9; i++) act(() => vi.advanceTimersByTime(50));
    expect(visibleText()).toBe('MafedAcademy');
    act(() => vi.advanceTimersByTime(1));
    expect(h1().dataset.phase).toBe('holding');
    act(() => vi.advanceTimersByTime(1000));
    expect(h1().dataset.phase).toBe('clearing');
    act(() => vi.advanceTimersByTime(300));
    expect(h1().dataset.phase).toBe('waiting');
    expect(h1().dataset.shown).toBe('0');
    expect(onCycle).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(400));
    expect(onCycle).toHaveBeenCalledTimes(1);
    expect(h1().dataset.phase).toBe('typing');
    act(() => vi.advanceTimersByTime(200));
    expect(visibleText()).toBe('M'); // second cycle starts from the first letter again
  });

  it('shows the complete static headline when reduced motion is preferred', () => {
    mockReducedMotion(true);
    const onCycle = vi.fn();
    act(() => root.render(<TypewriterHeadline lines={LINES} onCycleComplete={onCycle} />));
    expect(h1().dataset.phase).toBe('static');
    expect(visibleText()).toBe('MafedAcademy');
    act(() => vi.advanceTimersByTime(20000));
    expect(visibleText()).toBe('MafedAcademy');
    expect(onCycle).not.toHaveBeenCalled();
  });
});
