import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { ActorCode } from '@mafed/shared';
import { clearAuthMeCache } from '../src/lib/auth-me';
import { subscribeToasts, __resetToasts, type ToastItem } from '../src/lib/toast';
import {
  PROFILE_TABS,
  profileTabsFor,
  preferencesEqual,
  preferencesPayload,
  profileAudienceFor,
  profileRoleName,
  profileRoleNames,
  profileTabHref,
  resolveProfileTab,
  togglePreference,
  validatePasswordChange,
  type NotificationPreferenceItem,
} from '../src/components/profile/profile-model';
import { UnifiedProfile } from '../src/components/profile/unified-profile';
import UserProfilePage from '../src/app/(authenticated)/profile/page';
import AdminProfilePage from '../src/app/(authenticated)/admin/profile/page';
import AdmissionsProfilePage from '../src/app/(authenticated)/admissions/profile/page';
import BoardProfilePage from '../src/app/(authenticated)/board/profile/page';
import DepartmentHeadProfilePage from '../src/app/(authenticated)/department-head/profile/page';
import DirectorProfilePage from '../src/app/(authenticated)/director/profile/page';
import FinanceProfilePage from '../src/app/(authenticated)/finance/profile/page';
import GradeHeadProfilePage from '../src/app/(authenticated)/grade-head/profile/page';
import HrProfilePage from '../src/app/(authenticated)/hr/profile/page';
import ItSupportProfilePage from '../src/app/(authenticated)/it-support/profile/page';
import ParentProfilePage from '../src/app/(authenticated)/parent/profile/page';
import RegistrarProfilePage from '../src/app/(authenticated)/registrar/profile/page';
import StudentProfilePage from '../src/app/(authenticated)/student/profile/page';
import TeacherProfilePage from '../src/app/(authenticated)/teacher/profile/page';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

// Action results are shown as toasts (bottom-right), not inside the page.
let toasts: ToastItem[] = [];
subscribeToasts((items) => {
  toasts = items;
});
const toastText = () => toasts.map((t) => `${t.kind}: ${t.title}`).join('\n');

const PREFS: NotificationPreferenceItem[] = [
  { category: 'Academic', label: 'Academic', description: '', mandatory: false, channels: ['inApp', 'email'], inApp: true, email: true },
  { category: 'Finance', label: 'Finance', description: '', mandatory: false, channels: ['inApp', 'email'], inApp: true, email: true },
  { category: 'Security', label: 'Security', description: '', mandatory: true, channels: ['inApp', 'email'], inApp: true, email: true },
];

describe('profile model', () => {
  it('resolves ?tab= values and falls back to personal', () => {
    expect(PROFILE_TABS).toEqual(['personal', 'password', 'security', 'notifications', 'signature']);
    expect(profileTabsFor(['ACT-08', 'ACT-10'])).toContain('signature');
    expect(profileTabsFor(['ACT-08'])).not.toContain('signature');
    expect(resolveProfileTab('notifications')).toBe('notifications');
    expect(resolveProfileTab('PASSWORD')).toBe('password');
    expect(resolveProfileTab('security')).toBe('security');
    expect(resolveProfileTab('nope')).toBe('personal');
    expect(resolveProfileTab(null)).toBe('personal');
    expect(profileTabHref('/parent/profile', '?x=1&tab=personal', 'notifications')).toBe('/parent/profile?x=1&tab=notifications');
    expect(profileTabHref('', '', 'security')).toBe('/profile?tab=security');
  });

  it('maps actors to role-aware sections and shows role names, never actor codes', () => {
    expect(profileAudienceFor(ActorCode.ACT_11)).toBe('student');
    expect(profileAudienceFor(ActorCode.ACT_12)).toBe('guardian');
    expect(profileAudienceFor(ActorCode.ACT_09)).toBe('teacher');
    expect(profileAudienceFor(ActorCode.ACT_07)).toBe('staff');
    expect(profileRoleName(ActorCode.ACT_07, 'ACT-07')).toBe('Finance Officer');
    expect(profileRoleName(undefined, 'ACT-07')).toBe('User');
    expect(profileRoleNames(ActorCode.ACT_08, ['ACT-08', 'ACT-09'])).toEqual(['Teacher', 'Department Head']);
  });

  it('validates a password change with the shared policy before calling the server', () => {
    const base = { currentPassword: 'Old#Password123', newPassword: 'New#Password456', confirmPassword: 'New#Password456' };
    expect(validatePasswordChange(base)).toBeNull();
    expect(validatePasswordChange({ ...base, currentPassword: '' })).toMatch(/current password/i);
    expect(validatePasswordChange({ ...base, newPassword: 'short', confirmPassword: 'short' })).toMatch(/12 characters/);
    expect(validatePasswordChange({ ...base, newPassword: 'nospecialchar123A', confirmPassword: 'nospecialchar123A' })).toMatch(
      /special/,
    );
    expect(validatePasswordChange({ ...base, newPassword: base.currentPassword, confirmPassword: base.currentPassword })).toMatch(
      /different/,
    );
    expect(validatePasswordChange({ ...base, confirmPassword: 'Mismatch#1234' })).toMatch(/does not match/);
  });

  it('toggles optional preferences only and sends only optional categories', () => {
    const next = togglePreference(togglePreference(PREFS, 'Finance', 'email', false), 'Security', 'email', false);
    expect(next.find((p) => p.category === 'Finance')?.email).toBe(false);
    expect(next.find((p) => p.category === 'Security')?.email).toBe(true);
    expect(preferencesEqual(PREFS, next)).toBe(false);
    expect(preferencesPayload(next)).toEqual({
      preferences: [
        { category: 'Academic', inApp: true, email: true },
        { category: 'Finance', inApp: true, email: false },
      ],
    });
  });
});

describe('every profile route renders the unified profile', () => {
  it('renders the same profile shell for /profile and each role route', () => {
    const pages = [
      UserProfilePage,
      AdminProfilePage,
      AdmissionsProfilePage,
      BoardProfilePage,
      DepartmentHeadProfilePage,
      DirectorProfilePage,
      FinanceProfilePage,
      GradeHeadProfilePage,
      HrProfilePage,
      ItSupportProfilePage,
      ParentProfilePage,
      RegistrarProfilePage,
      StudentProfilePage,
      TeacherProfilePage,
    ];
    for (const Page of pages) {
      const html = renderToStaticMarkup(React.createElement(Page));
      expect(html).toContain('Personal information');
      expect(html).toContain('Change password');
      expect(html).toContain('Account &amp; security');
      expect(html).toContain('Notification preferences');
    }
  });
});

describe('UnifiedProfile (client)', () => {
  let root: Root | null = null;
  let host: HTMLElement | null = null;
  let calls: Array<{ url: string; method: string; body?: any }> = [];
  let prefs: NotificationPreferenceItem[];

  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  async function render(el: React.ReactElement) {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root!.render(el);
    });
  }
  async function flush() {
    for (let i = 0; i < 10; i++) await act(async () => { await Promise.resolve(); });
  }

  function installFetch(actorCode: string) {
    prefs = PREFS.map((p) => ({ ...p }));
    calls = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method || 'GET').toUpperCase();
        const body = init?.body ? JSON.parse(String(init.body)) : undefined;
        calls.push({ url, method, body });
        if (url.includes('/api/v1/auth/me')) {
          return json(200, {
            authenticated: true,
            user: {
              id: 'u1',
              username: 'guardian.one',
              name: 'Almaz Bekele',
              email: 'almaz@example.org',
              status: 'Active',
              actorCode,
              roleTitle: actorCode,
              roles: [actorCode],
              lastLoginAt: '2026-12-01T08:00:00.000Z',
              mustChangePassword: false,
            },
          });
        }
        if (url === '/api/v1/profile' && method === 'GET') {
          return json(200, { fullName: 'Almaz Bekele', email: 'almaz@example.org', phone: '+251911223344', employeeId: null });
        }
        if (url === '/api/v1/parents/profile' && method === 'GET') return json(200, { occupation: 'Engineer', preferredChannel: 'EMAIL' });
        if (url === '/api/v1/parents/children') {
          return json(200, [
            {
              id: 'link-1',
              relationshipType: 'Mother',
              verificationStatus: 'Verified',
              isPrimary: true,
              student: { studentCode: 'MAFED/2026/0001', person: { firstName: 'Liya', lastName: 'Bekele' } },
            },
          ]);
        }
        if (url === '/api/v1/profile/notification-preferences' && method === 'GET') {
          return json(200, { preferences: prefs, updatedAt: null });
        }
        if (url === '/api/v1/profile/notification-preferences' && method === 'PUT') {
          for (const p of body.preferences) Object.assign(prefs.find((x) => x.category === p.category)!, p);
          return json(200, { preferences: prefs, updatedAt: '2026-12-09T10:00:00.000Z' });
        }
        if (url === '/api/v1/auth/change-password') {
          return body.currentPassword === 'Old#Password123'
            ? json(200, { success: true })
            : json(401, { error: { message: 'Current password is incorrect.' } });
        }
        return json(404, { message: 'not found' });
      }),
    );
  }

  beforeEach(() => {
    __resetToasts();
    clearAuthMeCache();
    window.history.replaceState(null, '', '/profile');
  });

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
    vi.unstubAllGlobals();
  });

  it('shows real account data with the role name and the guardian-only linked students section', async () => {
    installFetch(ActorCode.ACT_12);
    await render(<UnifiedProfile />);
    await flush();
    const text = host!.textContent || '';
    expect(text).toContain('Almaz Bekele');
    expect(text).toContain('Parent / Guardian');
    expect(text).not.toContain('ACT-12');
    expect(text).toContain('Linked students (1)');
    expect(text).toContain('MAFED/2026/0001');
    expect(calls.some((c) => c.url === '/api/v1/parents/children')).toBe(true);
    expect(calls.some((c) => c.url === '/api/v1/students/me')).toBe(false);
  });

  it('opens the tab named in ?tab= and saves notification preferences to the API', async () => {
    window.history.replaceState(null, '', '/parent/profile?tab=notifications');
    installFetch(ActorCode.ACT_12);
    await render(<UnifiedProfile />);
    await flush();
    expect(host!.textContent).toContain('Account and security notifications are always delivered.');

    const financeEmail = host!.querySelector('button[aria-label="Finance: Email"]') as HTMLButtonElement;
    const securityEmail = host!.querySelector('button[aria-label="Security: Email"]') as HTMLButtonElement;
    expect(securityEmail.disabled).toBe(true);
    await act(async () => financeEmail.click());
    const save = Array.from(host!.querySelectorAll('button')).find((b) => b.textContent?.includes('Save preferences'))!;
    await act(async () => save.click());
    await flush();

    const put = calls.find((c) => c.url === '/api/v1/profile/notification-preferences' && c.method === 'PUT');
    expect(put?.body).toEqual({
      preferences: [
        { category: 'Academic', inApp: true, email: true },
        { category: 'Finance', inApp: true, email: false },
      ],
    });
    expect(put?.body).not.toHaveProperty('userId');
    expect(toastText()).toContain('success: Notification preferences saved.');
  });

  it('switching tabs updates the URL query', async () => {
    installFetch(ActorCode.ACT_07);
    await render(<UnifiedProfile />);
    await flush();
    const securityTab = Array.from(host!.querySelectorAll('button[role="tab"]')).find((b) =>
      b.textContent?.includes('Account & security'),
    ) as HTMLButtonElement;
    await act(async () => securityTab.click());
    expect(window.location.search).toBe('?tab=security');
    expect(host!.textContent).toContain('Finance Officer');
  });

  it('requires the current password and reports a wrong current password from the server', async () => {
    window.history.replaceState(null, '', '/profile?tab=password');
    installFetch(ActorCode.ACT_11);
    await render(<UnifiedProfile />);
    await flush();

    const setValue = (id: string, value: string) => {
      const input = host!.querySelector(`#${id}`) as HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    const submit = async () => {
      const form = host!.querySelector('#profile-current-password')!.closest('form')!;
      await act(async () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
      await flush();
    };

    await act(async () => {
      setValue('profile-new-password', 'New#Password456');
      setValue('profile-confirm-password', 'New#Password456');
    });
    await submit();
    expect(toastText()).toContain('error: Enter your current password.');
    expect(calls.some((c) => c.url === '/api/v1/auth/change-password')).toBe(false);

    await act(async () => setValue('profile-current-password', 'Wrong#Password1'));
    await submit();
    expect(toastText()).toContain('error: Current password is incorrect.');

    await act(async () => setValue('profile-current-password', 'Old#Password123'));
    await submit();
    expect(toastText()).toContain('success: Your password has been changed.');
  });
});
