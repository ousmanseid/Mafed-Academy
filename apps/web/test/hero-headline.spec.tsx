import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

vi.mock('../src/lib/admissions', () => ({ useAdmissionStatus: () => ({ isOpen: false }) }));
import { HeroSection } from '../src/components/landing/hero-section';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe('the headline of the home page', () => {
  let box: HTMLDivElement;
  let root: Root;
  const h1 = () => box.querySelector('[data-testid=hero-typewriter]') as HTMLElement;
  beforeEach(() => {
    vi.useFakeTimers();
    window.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as any;
    box = document.body.appendChild(document.createElement('div'));
    root = createRoot(box);
  });
  afterEach(() => {
    act(() => root.unmount());
    box.remove();
    vi.useRealTimers();
  });

  it('is complete when the page opens, and every later headline is typed', () => {
    act(() => root.render(<HeroSection />));
    expect(h1().dataset.phase).toBe('holding');
    expect(h1().dataset.shown).toBe(h1().dataset.total);

    for (const button of ['Next slide', 'Previous slide']) {
      act(() => (box.querySelector(`[aria-label="${button}"]`) as HTMLElement).click());
      expect(h1().dataset.phase).toBe('typing');
      expect(h1().dataset.shown).toBe('0');
    }
  });
});
