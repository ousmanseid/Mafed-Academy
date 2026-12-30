import { SoonAfter, WhenReady } from '@/components/dashboards/parts';
import { describe, it, expect, vi, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { useRealtimeSync } from '../src/hooks/use-realtime-sync';
import { AcademicBackground } from '../src/components/layout/academic-background';
import { unexplainedAbsences } from '../src/lib/absences';
import { dateInputValue, nextSchoolYearEnd } from '../src/lib/local-date';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
const show = async (ui: React.ReactNode) => {
  const host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () => root!.render(ui));
  return host;
};
const setVisibility = async (state: string) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
};
afterEach(async () => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  Reflect.deleteProperty(document, 'visibilityState');
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('live updates in a background tab', () => {
  it('gives its connection back and reloads once when it is shown again', async () => {
    const streams: any[] = [];
    vi.stubGlobal('EventSource', class {
      closed = false;
      listeners: Record<string, (e: any) => void> = {};
      constructor() { streams.push(this); }
      addEventListener(type: string, fn: (e: any) => void) { this.listeners[type] = fn; }
      close() { this.closed = true; }
    });
    vi.useFakeTimers();
    let reloads = 0;
    function Sub() { useRealtimeSync(['hr'], () => { reloads++; }); return null; }
    await show(<Sub />);
    expect(streams).toHaveLength(1);
    await setVisibility('hidden');
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(streams[0].closed).toBe(false); // a quick look at another tab changes nothing
    await act(async () => { vi.advanceTimersByTime(3000); });
    expect(streams[0].closed).toBe(true);
    await setVisibility('visible');
    expect(streams).toHaveLength(2);
    await act(async () => {
      (streams[1].onopen ?? streams[1].listeners.open ?? streams[1].listeners.connected)?.({ data: '{}' });
      vi.advanceTimersByTime(3000);
    });
    expect(reloads).toBe(1);
  });
});

describe('academic background', () => {
  it('is decoration only: hidden from readers and print, with nothing to click', async () => {
    const layer = (await show(<AcademicBackground />)).querySelector('[data-testid="academic-background"]')!;
    expect(layer.getAttribute('aria-hidden')).toBe('true');
    expect(layer.hasAttribute('data-print-hide')).toBe(true);
    // The drawings come after the page itself, when the browser is idle.
    await act(async () => void (await new Promise((r) => setTimeout(r, 700))));
    expect(layer.querySelectorAll('svg').length).toBeGreaterThan(15);
    expect(layer.querySelector('a,button,input,[tabindex]')).toBeNull();
    const css = readFileSync('src/app/globals.css', 'utf8');
    expect(css).toMatch(/\.academic-background \{[^}]*z-index: -1;[^}]*pointer-events: none;/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{\s*\.academic-float \{\s*animation: none/);
  });
});

describe('small helpers', () => {
  it('groups the absences that still need an explanation by day', () => {
    const row = (id: string, status: string, explanationStatus?: string) => ({ id, status, attendanceDate: '2026-12-20', explanationSubmitted: Boolean(explanationStatus), explanationStatus });
    expect([...unexplainedAbsences([row('1', 'AbsentUnexcused'), row('2', 'Present'), row('3', 'AbsentUnexcused', 'Submitted'), row('4', 'AbsentUnexcused', 'Rejected')])]).toEqual([['2026-12-20', ['1', '4']]]);
  });
  it('fills date boxes with the local day', () => {
    expect(dateInputValue(new Date(2026, 0, 5, 0, 30))).toBe('2026-01-05');
    expect(nextSchoolYearEnd(new Date(2026, 11, 29))).toBe('2027-07-15');
  });
});

describe('dashboard placeholder', () => {
  it('shows the page at once when its answer arrives, and after four seconds when none does', async () => {
    vi.useFakeTimers();
    const el = await show(<WhenReady ready={false}><p>The cards</p></WhenReady>);
    expect(el.textContent).not.toContain('The cards');
    expect(el.querySelector('[role="status"]')).not.toBeNull();
    await act(async () => void vi.advanceTimersByTime(4000));
    expect(el.textContent).toContain('The cards');
    const second = await show(<WhenReady ready><p>The cards</p></WhenReady>);
    expect(second.textContent).toContain('The cards');
    expect(second.querySelector('[role="status"]')).toBeNull();
  });
});

describe('the lower part of a dashboard', () => {
  it('follows by itself after the top, and at once when a link points into the page', async () => {
    const el = await show(<SoonAfter><p>The table</p></SoonAfter>);
    expect(el.textContent).toBe('');
    await act(async () => { await new Promise((done) => setTimeout(done, 1000)); });
    expect(el.textContent).toBe('The table');
    act(() => root?.unmount());
    window.location.hash = '#admission-fees';
    const second = await show(<SoonAfter><p>The table</p></SoonAfter>);
    expect(second.textContent).toBe('The table');
    window.location.hash = '';
  });
});
