import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AuthenticatedLayout, AuthenticatedUser, CONSOLE_NAV_ITEMS, KELEME_NAV_BY_ACTOR } from '../src/components/layout/authenticated-layout';
import { DashboardWelcome } from '../src/components/layout/dashboard-welcome';
import { AuthenticatedUserProvider } from '../src/components/layout/authenticated-user-context';
import { BoundaryOfAuthorityCard, PrivilegeBanner, ACTOR_AUTHORITY_BOUNDARIES } from '../src/components/layout/boundary-of-authority-card';
import { ConsoleHeader } from '../src/components/layout/console-header';
import { NotificationDrawer } from '../src/components/layout/notification-drawer';
import { ActorCode } from '@mafed/shared';

// Mock next/navigation
vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/super',
  useRouter: () => ({
    push: vi.fn(),
  }),
}));

const TEST_USER: AuthenticatedUser = {
  id: 'usr-001',
  name: 'Ousman Seid',
  email: 'ousman.seid@mafed.edu.et',
  actorCode: ActorCode.ACT_01,
  roleTitle: 'Super Administrator',
  scope: 'Bole Campus All Systems',
  avatarInitials: 'OS',
};

describe('C265 - Authenticated Console Shell Components (UP-1, UP-2)', () => {
  it('instantiates AuthenticatedLayout with user props and allowed nav items', () => {
    const el = React.createElement(AuthenticatedLayout, { user: TEST_USER }, React.createElement('div', null, 'Content'));
    expect(el.props.user.name).toBe('Ousman Seid');
    expect(el.props.user.actorCode).toBe(ActorCode.ACT_01);
    expect(CONSOLE_NAV_ITEMS.length).toBeGreaterThanOrEqual(15);
  });

  it('renders AuthenticatedLayout markup containing brand header and workspace navigation', () => {
    const html = renderToStaticMarkup(
      React.createElement(AuthenticatedLayout, { user: TEST_USER }, React.createElement('div', null, 'Main Workspace Content'))
    );
    expect(html).toContain('MAFED ACADEMY');
    expect(html).toContain('SMIS Enterprise');
    // Role names come from the shared actor mapping; raw actor codes are never shown.
    expect(html).toContain('Super Admin Workspace');
    expect(html).not.toMatch(/ACT-\d{2}/);
    expect(html).toContain('Ousman Seid');
    expect(html).toContain('Super Admin');
    expect(html).toContain('Main Workspace Content');
  });

  it('has no Quick Command launcher and a single Profile entry pointing to /profile', () => {
    const html = renderToStaticMarkup(
      React.createElement(AuthenticatedLayout, { user: TEST_USER }, React.createElement('div', null, 'x'))
    );
    expect(html).not.toContain('Quick Command');
    expect(html).not.toContain('Ctrl K');
    expect(html).not.toContain('/change-password');
    expect(html).not.toContain('/admin/super/profile');
    expect(html.match(/href="\/profile"/g)?.length).toBe(1);
    expect(html).toContain('>Profile<');
  });

  it('pins a branded Keleme entry that opens the actor Keleme chat only for actors with access', () => {
    const html = renderToStaticMarkup(
      React.createElement(AuthenticatedLayout, { user: TEST_USER }, React.createElement('div', null, 'x'))
    );
    expect(html).toContain('data-testid="keleme-nav-entry"');
    expect(html).toContain('href="/admin/super/keleme"');
    expect(html).toContain('Keleme AI Assistant');

    const auditorHtml = renderToStaticMarkup(
      React.createElement(
        AuthenticatedLayout,
        { user: { ...TEST_USER, actorCode: ActorCode.ACT_16 } },
        React.createElement('div', null, 'x'),
      )
    );
    expect(KELEME_NAV_BY_ACTOR[ActorCode.ACT_16]).toBeUndefined();
    expect(auditorHtml).not.toContain('keleme-nav-entry');
  });

  it('greets the signed-in user by first name from the session account', () => {
    const html = renderToStaticMarkup(
      React.createElement(AuthenticatedUserProvider, { user: TEST_USER }, React.createElement(DashboardWelcome))
    );
    expect(html).toContain('Welcome back, Ousman');
    expect(html).toContain('Super Admin');
    expect(html).not.toContain('ACT-01');
  });

  it('renders BoundaryOfAuthorityCard with actor-specific boundary limits (UP-2)', () => {
    const html = renderToStaticMarkup(
      React.createElement(BoundaryOfAuthorityCard, {
        actorCode: ActorCode.ACT_01,
        roleTitle: 'Super Administrator',
        scope: 'Technical Infrastructure',
      })
    );
    expect(html).toContain('Boundary of Authority');
    expect(html).toContain('Technical control only. Academic, finance and HR records stay with school officers.');
    expect(html).toContain('Permitted:');
    expect(html).toContain('Boundary:');
  });

  it('supports all 16 institutional actor codes in ACTOR_AUTHORITY_BOUNDARIES', () => {
    const actors = [
      ActorCode.ACT_01, ActorCode.ACT_02, ActorCode.ACT_03, ActorCode.ACT_04,
      ActorCode.ACT_05, ActorCode.ACT_06, ActorCode.ACT_07, ActorCode.ACT_08,
      ActorCode.ACT_09, ActorCode.ACT_10, ActorCode.ACT_11, ActorCode.ACT_12,
      ActorCode.ACT_13, ActorCode.ACT_14, ActorCode.ACT_15, ActorCode.ACT_16,
    ];

    actors.forEach((act) => {
      expect(ACTOR_AUTHORITY_BOUNDARIES[act]).toBeDefined();
      expect(ACTOR_AUTHORITY_BOUNDARIES[act].boundarySummary.length).toBeGreaterThan(10);
      expect(ACTOR_AUTHORITY_BOUNDARIES[act].allowedScope.length).toBeGreaterThan(5);
      expect(ACTOR_AUTHORITY_BOUNDARIES[act].restrictedScope.length).toBeGreaterThan(5);
    });
  });

  it('renders PrivilegeBanner with contextual cream alert on privileged views', () => {
    const html = renderToStaticMarkup(
      React.createElement(PrivilegeBanner, {
        actorCode: ActorCode.ACT_01,
        customNotice: 'Super Administrator Mode: Technical control only.',
      })
    );
    expect(html).toContain('Super Administrator Mode: Technical control only.');
    expect(html).toContain('bg-[#FDF5E6]');
  });

  it('renders ConsoleHeader with dual calendar widget and notification pill', () => {
    const html = renderToStaticMarkup(
      React.createElement(ConsoleHeader, {
        user: TEST_USER,
        unreadNotificationsCount: 3,
      })
    );
    expect(html).toContain('Bole Campus All Systems');
    expect(html).toContain('Active Academic Year');
    expect(html).toContain('3');
  });

  it('instantiates the NotificationDrawer modal', () => {
    const drawer = React.createElement(NotificationDrawer, { isOpen: true, onClose: () => {} });
    expect(drawer.props.isOpen).toBe(true);
  });
});
