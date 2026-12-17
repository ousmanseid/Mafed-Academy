import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ActorCode } from '@mafed/shared';

// Dashboard shell: expanded-by-default grouped sidebar, remembered collapse preference,
// single active item, and the floating Keleme assistant on every dashboard.

const push = vi.fn();
let currentPath = '/finance/invoices';
const stableRouter = { replace: vi.fn(), push, refresh: vi.fn(), prefetch: vi.fn(), back: vi.fn() };
vi.mock('next/navigation', () => ({
  usePathname: () => currentPath,
  useRouter: () => stableRouter,
}));

import {
  AuthenticatedLayout,
  SIDEBAR_COLLAPSED_STORAGE_KEY,
  groupNavItems,
  FINANCE_NAV_ITEMS,
  STUDENT_NAV_ITEMS,
  SUPER_ADMIN_NAV_ITEMS,
  ADMIN_NAV_ITEMS,
  ADMISSIONS_NAV_ITEMS,
  BOARD_NAV_ITEMS,
  DIRECTOR_NAV_ITEMS,
  HR_NAV_ITEMS,
  IT_SUPPORT_NAV_ITEMS,
  PARENT_NAV_ITEMS,
  REGISTRAR_NAV_ITEMS,
  TEACHER_NAV_ITEMS,
  DEPT_HEAD_NAV_ITEMS,
  GRADE_HEAD_NAV_ITEMS,
  AUDITOR_NAV_ITEMS,
  APPLICANT_NAV_ITEMS,
} from '../src/components/layout/authenticated-layout';
import { extractNavigablePaths } from '../src/components/keleme/keleme-dashboard-assistant';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const FINANCE_USER = {
  id: 'u-fin',
  name: 'Finance Officer',
  email: '',
  actorCode: ActorCode.ACT_07,
  roleTitle: 'Finance Officer',
  scope: 'MAFED Academy Campus',
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  localStorage.clear();
  currentPath = '/finance/invoices';
  // Notifications fetch and Keleme history fetch: answer with empty, successful payloads.
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({ success: true, data: [], notifications: [], unreadCount: 0 }), { status: 200 })),
  );
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function renderShell(user = FINANCE_USER) {
  await act(async () => {
    root.render(React.createElement(AuthenticatedLayout, { user: user as any }, React.createElement('div', null, 'content')));
  });
}

describe('dashboard sidebar', () => {
  it('every dedicated nav item belongs to a named section', () => {
    const lists = [
      FINANCE_NAV_ITEMS, STUDENT_NAV_ITEMS, SUPER_ADMIN_NAV_ITEMS, ADMIN_NAV_ITEMS, ADMISSIONS_NAV_ITEMS,
      BOARD_NAV_ITEMS, DIRECTOR_NAV_ITEMS, HR_NAV_ITEMS, IT_SUPPORT_NAV_ITEMS, PARENT_NAV_ITEMS,
      REGISTRAR_NAV_ITEMS, TEACHER_NAV_ITEMS, DEPT_HEAD_NAV_ITEMS, GRADE_HEAD_NAV_ITEMS, AUDITOR_NAV_ITEMS,
      APPLICANT_NAV_ITEMS,
    ];
    for (const list of lists) for (const item of list) expect(item.section, item.href).toBeTruthy();
    expect(groupNavItems(FINANCE_NAV_ITEMS).map((s) => s.title)).toEqual(['Overview', 'Billing', 'Payments', 'Reporting']);
  });

  it('is expanded by default and uses a real width class', async () => {
    await renderShell();
    const aside = container.querySelector('aside')!;
    expect(aside.getAttribute('data-collapsed')).toBe('false');
    expect(aside.className).toContain('lg:w-72');
    expect(aside.className).not.toContain('w-68');
    expect(container.textContent).toContain('Fee Tariffs & Schedules');
    expect(container.textContent).toContain('Billing');
  });

  it('marks only the best-matching item active', async () => {
    await renderShell();
    const active = Array.from(container.querySelectorAll('aside a[aria-current="page"]')).map((a) => a.getAttribute('href'));
    expect(active).toEqual(['/finance/invoices']);
  });

  it('collapses on request and remembers the preference', async () => {
    await renderShell();
    const toggle = container.querySelector('button[aria-label="Collapse sidebar"]') as HTMLButtonElement;
    expect(toggle).toBeTruthy();
    await act(async () => toggle.click());
    expect(container.querySelector('aside')!.getAttribute('data-collapsed')).toBe('true');
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY)).toBe('1');

    // A fresh mount restores the remembered choice.
    act(() => root.unmount());
    root = createRoot(container);
    await renderShell();
    expect(container.querySelector('aside')!.getAttribute('data-collapsed')).toBe('true');
    expect(container.querySelector('button[aria-label="Expand sidebar"]')).toBeTruthy();
  });
});

describe('floating Keleme assistant', () => {
  it('shows a bottom-right launcher that opens a chat panel', async () => {
    await renderShell();
    const launcher = container.querySelector('[data-testid="keleme-floating-launcher"]') as HTMLButtonElement;
    expect(launcher).toBeTruthy();
    expect(launcher.parentElement!.className).toContain('fixed');
    expect(launcher.parentElement!.className).toContain('right-5');
    expect(container.querySelector('[data-testid="keleme-floating-panel"]')).toBeNull();
    await act(async () => launcher.click());
    const panel = container.querySelector('[data-testid="keleme-floating-panel"]')!;
    expect(panel).toBeTruthy();
    expect(panel.getAttribute('aria-hidden')).toBe('false');
    expect(panel.textContent).toContain('Which fee tariffs are waiting for Director approval?');
  });

  it('keeps the sidebar Keleme card for the Super Admin only', async () => {
    await renderShell();
    expect(container.querySelector('[data-testid="keleme-nav-entry"]')).toBeNull();
    expect(container.querySelector('[data-testid="keleme-floating-launcher"]')).toBeTruthy();

    act(() => root.unmount());
    root = createRoot(container);
    currentPath = '/admin/super';
    await renderShell({ ...FINANCE_USER, actorCode: ActorCode.ACT_01, roleTitle: 'Super Administrator' } as any);
    expect(container.querySelector('[data-testid="keleme-nav-entry"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="keleme-floating-launcher"]')).toBeTruthy();
  });

  it('is available to actors without a Keleme page (auditor) and hidden on the full Keleme page', async () => {
    await renderShell({ ...FINANCE_USER, actorCode: ActorCode.ACT_16, roleTitle: 'Auditor' } as any);
    expect(container.querySelector('[data-testid="keleme-floating-launcher"]')).toBeTruthy();

    act(() => root.unmount());
    root = createRoot(container);
    currentPath = '/finance/keleme';
    await renderShell();
    expect(container.querySelector('[data-testid="keleme-floating-launcher"]')).toBeNull();
  });

  it('only links to pages in the user\'s own navigation', () => {
    const allowed = new Set(['/finance/tariffs', '/profile']);
    expect(
      extractNavigablePaths('Open /finance/tariffs to create one. HR uses /hr/contracts; see also /profile.', allowed),
    ).toEqual(['/finance/tariffs', '/profile']);
  });
});
