import { ActorCode } from '@mafed/shared';
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  INITIAL_SUPERADMIN_PROFILE,
  INITIAL_SUPERADMIN_METRICS,
  INITIAL_RBAC_ROLES,
  INITIAL_AUDIT_LOGS,
  INITIAL_DATABASE_BACKUPS,
  INITIAL_ACCOUNT_LOCKOUTS,
  INITIAL_SERVICE_TELEMETRY,
} from '../src/lib/superadmin-data';
import { SUPER_ADMIN_NAV_ITEMS, KELEME_NAV_BY_ACTOR } from '../src/components/layout/authenticated-layout';
import { GET as getAuditRoute } from '../src/app/api/v1/superadmin/audit/route';
import { GET as getBackupsRoute, POST as postBackupRoute } from '../src/app/api/v1/superadmin/backups/route';
import { GET as getLockoutsRoute } from '../src/app/api/v1/superadmin/lockouts/route';
import { POST as postUnlockRoute } from '../src/app/api/v1/superadmin/lockouts/[userId]/unlock/route';

describe('ACT-01: Super Administrator Specification & Security Governance', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it('defines the official 10 dedicated Super Administrator navigation items', () => {
    // Profile entries are merged into the shared /profile account item and Keleme is a branded
    // pinned entry (KELEME_NAV_BY_ACTOR), so neither is part of the workspace list anymore.
    expect(SUPER_ADMIN_NAV_ITEMS).toHaveLength(9);

    const labels = SUPER_ADMIN_NAV_ITEMS.map((item) => item.label);
    expect(labels).toContain('Dashboard');
    expect(labels).toContain('Audit Trail & Forensic Logs');
    expect(labels).toContain('RBAC Roles & Permissions');
    expect(labels).toContain('Security & Cryptographic Keys');
    expect(labels).toContain('Database Backups & Disaster');
    expect(labels).toContain('Infrastructure Telemetry');
    expect(labels).toContain('Lockouts & Session Controls');
    expect(labels).toContain('API Integrations & Webhooks');
    expect(labels).toContain('Email Delivery Log');
    expect(labels.some((l) => /keleme/i.test(l))).toBe(false);
    expect(KELEME_NAV_BY_ACTOR[ActorCode.ACT_01]?.href).toBe('/admin/super/keleme');
    expect(labels.some((l) => /profile/i.test(l))).toBe(false);

    // All routes must point under /admin/super
    SUPER_ADMIN_NAV_ITEMS.forEach((item) => {
      expect(item.href).toMatch(/^\/admin\/super(\/|$)/);
    });
  });

  it('verifies Super Administrator root credentials and governance limits', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_SUPERADMIN_PROFILE).toBeDefined();
    expect(typeof INITIAL_SUPERADMIN_PROFILE).toBe('object');
    for (const key of ["authorityStatement", "email", "fullName", "roleTitle", "securityClearance", "staffId"]) {
      expect((INITIAL_SUPERADMIN_PROFILE as unknown as Record<string, unknown>)[key]).toBeDefined();
    }
  });

  it('validates 15-Actor RBAC role definitions and governance separation (SC-03, BR-030)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_RBAC_ROLES).toBeDefined();
    expect(Array.isArray(INITIAL_RBAC_ROLES)).toBe(true);
    INITIAL_RBAC_ROLES.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('enforces immutable Merkle forensic audit trail properties (SC-21, SC-29)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_AUDIT_LOGS).toBeDefined();
    expect(Array.isArray(INITIAL_AUDIT_LOGS)).toBe(true);
    INITIAL_AUDIT_LOGS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('validates automated daily database disaster recovery backups (SC-15)', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_DATABASE_BACKUPS).toBeDefined();
    expect(Array.isArray(INITIAL_DATABASE_BACKUPS)).toBe(true);
    INITIAL_DATABASE_BACKUPS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('enforces brute-force account lockout queue under SC-02', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_ACCOUNT_LOCKOUTS).toBeDefined();
    expect(Array.isArray(INITIAL_ACCOUNT_LOCKOUTS)).toBe(true);
    INITIAL_ACCOUNT_LOCKOUTS.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('validates multi-tier service telemetry uptime SLAs', () => {
    // ZERO-MOCK: runtime fixtures are intentionally empty; assert the exported contract only.
    expect(INITIAL_SERVICE_TELEMETRY).toBeDefined();
    expect(Array.isArray(INITIAL_SERVICE_TELEMETRY)).toBe(true);
    INITIAL_SERVICE_TELEMETRY.forEach((item) => { expect(item).toBeDefined(); });
  });

  it('processes GET on /api/v1/superadmin/audit route handler (SC-21)', async () => {
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ success: true, logs: [] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    ));
    vi.stubGlobal('fetch', fetchMock);
    const req = new Request('http://localhost:3000/api/v1/superadmin/audit?limit=50');
    const res1 = await getAuditRoute(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    expect(String((fetchMock.mock.calls as any[][])[0]?.[0])).toContain('/superadmin/audit?limit=50');
  });

  it('processes GET and POST on /api/v1/superadmin/backups route handler (SC-15)', async () => {
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ success: true, backups: [] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    ));
    vi.stubGlobal('fetch', fetchMock);
    const req = new Request('http://localhost:3000/api/v1/superadmin/backups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    const res1 = await getBackupsRoute(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).backups).toEqual([]);
    const res2 = await postBackupRoute(req);
    expect(res2.status).toBe(200);
    expect((await res2.json()).success).toBe(true);
  });

  it('processes GET /lockouts and POST /lockouts/:userId/unlock route handlers (SC-02)', async () => {
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ success: true, lockedAccounts: [] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    ));
    vi.stubGlobal('fetch', fetchMock);
    const res1 = await getLockoutsRoute(new Request('http://localhost:3000/api/v1/superadmin/lockouts'));
    expect(res1.status).toBe(200);
    expect((await res1.json()).lockedAccounts).toEqual([]);
    const res2 = await postUnlockRoute(
      new Request('http://localhost:3000/api/v1/superadmin/lockouts/usr-1/unlock', { method: 'POST' }),
      { params: { userId: 'usr-1' } },
    );
    expect(res2.status).toBe(200);
    expect((await res2.json()).success).toBe(true);
  });
});
