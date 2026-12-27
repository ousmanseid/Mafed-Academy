import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { plainMessage } from '../src/lib/display-text';
import { confirmDialog, promptDialog } from '../src/components/ui/confirm-dialog';
import { FilterBar, inDateRange, matchesSearch, optionsFrom, useFilters } from '../src/components/ui/filter-bar';
import { WelcomeMessage } from '../src/components/layout/welcome-message';
import { AuthenticatedUserProvider } from '../src/components/layout/authenticated-user-context';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
const render = (el: React.ReactElement) => act(async () => root.render(el));
beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  localStorage.clear();
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
});
async function type(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  });
}

describe('plainMessage', () => {
  it.each([
    ['You are not assigned to this section (BR-017).', 'You are not assigned to this section.'],
    ['Teacher clash on Day 2, Period 3 (IC-05, TC-021).', 'Teacher clash on Day 2, Period 3.'],
    ['IC-13 Violation: Receipt already exists for payment 5.', 'Receipt already exists for payment 5.'],
    ['Governance Gate TC-058 Violation: decision needed.', 'Decision needed.'],
    ['Statutory rule BR-021: Only the School Director may approve.', 'Only the School Director may approve.'],
    ['Not allowed (BR-011: only Grade 11 and 12).', 'Not allowed (only Grade 11 and 12).'],
    ['BR-030 prohibits this role.', 'School policy prohibits this role.'],
    ['System role ACT-08 (Teacher) is not configured.', 'System role Teacher is not configured.'],
  ])('%s', (from, to) => expect(plainMessage(from)).toBe(to));

  it('keeps reference numbers people use', () => {
    for (const text of ['Invoice INV-2026-000002 is paid.', 'Receipt RCT-2026-000014', 'Case TC-2026-001', 'Student MAF-0012 (Grade 9)'])
      expect(plainMessage(text)).toBe(text);
  });
});

describe('confirm and prompt dialogs', () => {
  const dialog = () => document.querySelector('[data-testid="app-dialog"]') as HTMLElement;
  const button = (label: string) => [...dialog().querySelectorAll('button')].find((b) => b.textContent === label)!;

  it('answers true on confirm and false on cancel', async () => {
    let answer: Promise<boolean>;
    await act(async () => { answer = confirmDialog({ title: 'Remove?', confirmLabel: 'Remove', tone: 'danger' }); });
    await act(async () => button('Remove').click());
    expect(await answer!).toBe(true);
    expect(dialog()).toBeNull();
    await act(async () => { answer = confirmDialog({ title: 'Remove?' }); });
    await act(async () => button('Cancel').click());
    expect(await answer!).toBe(false);
  });

  it('refuses an empty required reason, then returns the text', async () => {
    let answer: Promise<string | null>;
    await act(async () => { answer = promptDialog({ title: 'Reject', label: 'Reason', required: true, confirmLabel: 'Reject' }); });
    await act(async () => button('Reject').click());
    expect(dialog().textContent).toContain('Reason is required.');
    await type(dialog().querySelector('textarea')!, '  Wrong slip ');
    await act(async () => button('Reject').click());
    expect(await answer!).toBe('Wrong slip');
  });
});

describe('filter bar', () => {
  const pageReset = vi.fn();
  function List() {
    const filters = useFilters({ search: '', status: '' }, pageReset);
    return (
      <>
        <FilterBar filters={filters} resultCount={1} fields={[{ id: 'search', type: 'search', label: 'Search' }, { id: 'status', type: 'select', label: 'Status', options: [{ value: 'Paid', label: 'Paid' }] }]} />
        <output>{filters.query}</output>
      </>
    );
  }

  it('debounces typing, combines filters, resets the page and clears', async () => {
    vi.useFakeTimers();
    pageReset.mockClear();
    await render(<List />);
    const out = () => host.querySelector('output')!.textContent;
    await type(host.querySelector('input')!, 'abebe');
    expect(out()).toBe('');
    await act(async () => { vi.advanceTimersByTime(300); });
    await type(host.querySelector('select')!, 'Paid');
    expect(out()).toBe('search=abebe&status=Paid');
    expect(pageReset).toHaveBeenCalledTimes(2);
    await act(async () => [...host.querySelectorAll('button')].find((b) => b.textContent === 'Clear filters')!.click());
    expect(out()).toBe('');
    expect(pageReset).toHaveBeenCalledTimes(3);
  });

  it('helpers use the real rows', () => {
    expect(optionsFrom([{ g: 'Grade 10' }, { g: 'Grade 9' }, { g: 'Grade 10' }, { g: null }], (r) => r.g).map((o) => o.value)).toEqual(['Grade 9', 'Grade 10']);
    expect(matchesSearch('bekele hana', 'Hana Bekele', null)).toBe(true);
    expect(inDateRange('2026-12-10T08:00:00', '2026-12-10', '2026-12-10')).toBe(true);
    expect(inDateRange(null, '2026-12-10')).toBe(false);
  });
});

describe('welcome message', () => {
  const user = { id: 'u1', name: 'Hana Tesfaye', actorCode: 'ACT-08' } as any;
  const view = <AuthenticatedUserProvider user={user}><WelcomeMessage /></AuthenticatedUserProvider>;

  const visible = () => [...host.querySelectorAll<HTMLElement>('[data-letter]')].filter((e) => e.style.opacity === '1').length;

  it('types letter by letter, pauses, and starts again for as long as it is shown', async () => {
    vi.useFakeTimers();
    await render(view);
    expect(host.querySelector('h1 .sr-only')!.textContent).toBe('Welcome back, Hana!');
    const total = host.querySelectorAll('[data-letter]').length;
    expect(visible()).toBe(0);
    for (let cycle = 0; cycle < 3; cycle++) {
      vi.advanceTimersByTime(70);
      expect(visible()).toBe(1);
      vi.advanceTimersByTime(70 * (total - 1));
      expect(visible()).toBe(total);
      vi.advanceTimersByTime(1400);
      expect(visible()).toBe(total);
      vi.advanceTimersByTime(30);
    }
    expect(vi.getTimerCount()).toBe(1);
    await render(<i />);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stands still for people who prefer reduced motion', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined }));
    await render(view);
    expect(visible()).toBe(host.querySelectorAll('[data-letter]').length);
    expect(vi.getTimerCount()).toBe(0);
    vi.unstubAllGlobals();
  });
});
