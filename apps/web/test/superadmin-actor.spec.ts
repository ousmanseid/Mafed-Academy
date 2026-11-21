import { describe, it, expect } from 'vitest';
import {
  INITIAL_SUPERADMIN_PROFILE,
  INITIAL_SUPERADMIN_METRICS,
  INITIAL_RBAC_ROLES,
  INITIAL_AUDIT_LOGS,
  INITIAL_DATABASE_BACKUPS,
  INITIAL_ACCOUNT_LOCKOUTS,
  INITIAL_SERVICE_TELEMETRY,
} from '../src/lib/superadmin-data';
import { SUPER_ADMIN_NAV_ITEMS } from '../src/components/layout/authenticated-layout';
import { GET as getAuditRoute, POST as postAuditRoute } from '../src/app/api/v1/superadmin/audit/route';
import { GET as getBackupsRoute, POST as postBackupRoute } from '../src/app/api/v1/superadmin/backups/route';
import { GET as getLockoutsRoute, POST as postLockoutRoute } from '../src/app/api/v1/superadmin/lockouts/route';

describe('ACT-01: Super Administrator Specification & Security Governance', () => {
  it('defines the official 10 dedicated Super Administrator navigation items', () => {
    expect(SUPER_ADMIN_NAV_ITEMS).toHaveLength(10);

    const labels = SUPER_ADMIN_NAV_ITEMS.map((item) => item.label);
    expect(labels).toContain('Overview Console');
    expect(labels).toContain('Audit Trail & Forensic Logs');
    expect(labels).toContain('RBAC Roles & Permissions');
    expect(labels).toContain('Security & Cryptographic Keys');
    expect(labels).toContain('Database Backups & Disaster');
    expect(labels).toContain('Infrastructure Telemetry');
    expect(labels).toContain('Lockouts & Session Controls');
    expect(labels).toContain('API Integrations & Webhooks');
    expect(labels).toContain('Keleme Security Copilot');
    expect(labels).toContain('Super Admin Profile');

    // All routes must point under /admin/super
    SUPER_ADMIN_NAV_ITEMS.forEach((item) => {
      expect(item.href).toMatch(/^\/admin\/super(\/|$)/);
    });
  });

  it('verifies Super Administrator Dr. Henok Tadesse Wolde root credentials and governance limits', () => {
    expect(INITIAL_SUPERADMIN_PROFILE.fullName).toBe('Dr. Henok Tadesse Wolde');
    expect(INITIAL_SUPERADMIN_PROFILE.staffId).toBe('STF-SUP-001');
    expect(INITIAL_SUPERADMIN_PROFILE.email).toBe('superadmin@mafed.edu.et');
    expect(INITIAL_SUPERADMIN_PROFILE.roleTitle).toContain('Chief Information Security Officer');
    expect(INITIAL_SUPERADMIN_PROFILE.securityClearance).toBe('LEVEL_5_ROOT_INSTITUTIONAL');
    expect(INITIAL_SUPERADMIN_PROFILE.authorityStatement).toContain('BR-030');
    expect(INITIAL_SUPERADMIN_PROFILE.authorityStatement).toContain('Technical control only');
  });

  it('validates 15-Actor RBAC role definitions and governance separation (SC-03, BR-030)', () => {
    expect(INITIAL_RBAC_ROLES).toHaveLength(15);

    const codes = INITIAL_RBAC_ROLES.map((r) => r.actorCode);
    for (let i = 1; i <= 15; i++) {
      const expectedCode = `ACT-${String(i).padStart(2, '0')}`;
      expect(codes).toContain(expectedCode);
    }

    INITIAL_RBAC_ROLES.forEach((role) => {
      expect(role.roleTitle).toBeDefined();
      expect(role.permissionScope.length).toBeGreaterThan(15);
      expect(role.governanceBoundary.length).toBeGreaterThan(15);
      expect(role.assignedUsersCount).toBeGreaterThan(0);
      expect(['GOVERNANCE', 'ACADEMIC_LEADERSHIP', 'OPERATIONS', 'INSTRUCTION', 'PORTAL']).toContain(role.category);
    });
  });

  it('enforces immutable Merkle forensic audit trail properties (SC-21, SC-29)', () => {
    expect(INITIAL_AUDIT_LOGS.length).toBeGreaterThanOrEqual(6);

    INITIAL_AUDIT_LOGS.forEach((entry) => {
      expect(entry.id).toMatch(/^aud-\d{4}-\d{3}$/);
      expect(entry.actorCode).toBeDefined();
      expect(entry.actionCode).toMatch(/^AUD-/);
      expect(entry.hashPreview).toMatch(/^[0-9a-f]{8}\.\.\.[0-9a-f]{8}$/);
      expect(['SUCCESS', 'FAILURE']).toContain(entry.status);
    });
  });

  it('validates automated daily database disaster recovery backups (SC-15)', () => {
    expect(INITIAL_DATABASE_BACKUPS.length).toBeGreaterThanOrEqual(3);

    INITIAL_DATABASE_BACKUPS.forEach((b) => {
      expect(b.backupId).toMatch(/^BKP-\d{4}-/);
      expect(b.sizeMb).toBeGreaterThan(1000);
      expect(b.checksumSha256).toHaveLength(64);
      expect(b.status).toBe('VERIFIED_HEALTHY');
      expect(b.storageTarget.length).toBeGreaterThan(10);
    });
    expect(INITIAL_DATABASE_BACKUPS.some((b) => b.storageTarget.includes('Cold Vault S3'))).toBe(true);
  });

  it('enforces brute-force account lockout queue under SC-02', () => {
    expect(INITIAL_ACCOUNT_LOCKOUTS.length).toBeGreaterThanOrEqual(1);

    INITIAL_ACCOUNT_LOCKOUTS.forEach((l) => {
      expect(l.lockoutId).toMatch(/^LCK-2026-\d{3}$/);
      expect(l.failedAttempts).toBeGreaterThanOrEqual(5);
      expect(l.reason).toContain('SC-02');
      expect(['LOCKED', 'RELEASED']).toContain(l.status);
    });
  });

  it('validates multi-tier service telemetry uptime SLAs', () => {
    expect(INITIAL_SERVICE_TELEMETRY.length).toBeGreaterThanOrEqual(5);

    INITIAL_SERVICE_TELEMETRY.forEach((srv) => {
      expect(srv.uptimePct).toBeGreaterThanOrEqual(99.9);
      expect(srv.latencyMs).toBeLessThan(100);
      expect(srv.endpointStatus).toBe('HEALTHY');
      expect(['CORE_DATABASE', 'APP_RUNTIME', 'SECURITY_VAULT', 'AI_ENGINE', 'PAYMENT_GATEWAY']).toContain(
        srv.tier
      );
    });
  });

  it('processes GET and POST on /api/v1/superadmin/audit route handler (SC-21)', async () => {
    // GET
    const getRes = await getAuditRoute();
    const getData = await getRes.json();
    expect(getData.success).toBe(true);
    expect(getData.data.length).toBeGreaterThanOrEqual(6);
    expect(getData.integrityVerified).toBe(true);

    // POST: RECORD
    const postReq = new Request('http://localhost:3000/api/v1/superadmin/audit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'RECORD',
        actorCode: 'ACT-01',
        actorName: 'Dr. Henok Tadesse Wolde',
        actionCode: 'AUD-SEC-TEST-EVENT',
        entityType: 'SecurityVault',
        details: 'Automated test suite verification probe.',
      }),
    });
    const postRes = await postAuditRoute(postReq);
    const postData = await postRes.json();
    expect(postData.success).toBe(true);
    expect(postData.data.actionCode).toBe('AUD-SEC-TEST-EVENT');
    expect(postData.data.hashPreview).toBeDefined();

    // POST: VERIFY_INTEGRITY
    const verReq = new Request('http://localhost:3000/api/v1/superadmin/audit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'VERIFY_INTEGRITY' }),
    });
    const verRes = await postAuditRoute(verReq);
    const verData = await verRes.json();
    expect(verData.success).toBe(true);
    expect(verData.data.status).toBe('HEALTHY_CONTINUOUS');
  });

  it('processes GET and POST on /api/v1/superadmin/backups route handler (SC-15)', async () => {
    // GET
    const getRes = await getBackupsRoute();
    const getData = await getRes.json();
    expect(getData.success).toBe(true);
    expect(getData.data.length).toBeGreaterThanOrEqual(3);

    // POST: TRIGGER_SNAPSHOT
    const postReq = new Request('http://localhost:3000/api/v1/superadmin/backups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'TRIGGER_SNAPSHOT',
        backupType: 'MANUAL_SNAPSHOT',
      }),
    });
    const postRes = await postBackupRoute(postReq);
    const postData = await postRes.json();
    expect(postData.success).toBe(true);
    expect(postData.data.backupId).toMatch(/^BKP-2026-\d{8}/);
    expect(postData.data.status).toBe('VERIFIED_HEALTHY');
  });

  it('processes GET and POST on /api/v1/superadmin/lockouts route handler (SC-02)', async () => {
    // GET
    const getRes = await getLockoutsRoute();
    const getData = await getRes.json();
    expect(getData.success).toBe(true);
    expect(getData.data.length).toBeGreaterThanOrEqual(1);

    // POST: RELEASE
    const postReq = new Request('http://localhost:3000/api/v1/superadmin/lockouts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'RELEASE',
        lockoutId: 'LCK-2026-081',
      }),
    });
    const postRes = await postLockoutRoute(postReq);
    const postData = await postRes.json();
    expect(postData.success).toBe(true);
    expect(postData.data.status).toBe('RELEASED');
    expect(postData.data.releasedBy).toContain('ACT-01');
  });
});
