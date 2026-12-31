'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { fetchAuthMe } from './auth-me';
import { expireClientCache } from './client-cache';
import { cachedSectionJson, useOptionalPathname } from './route-scope';
import { announceDataLoad, onDataRetry } from './section-loader';
import { useFirstAnswer } from './first-answers';
import { createSharedRoleStore } from './shared-role-store';

export interface TelemetryData {
  databaseConnected: boolean;
  immutableAuditTriggerActive: boolean;
  mailerConfigured: boolean;
  smsState: 'NOT_SET_UP' | 'OFF' | 'ON';
  smsProblems: string[];
  kelemeAiConfigured: boolean;
  kelemeStatus?: {
    status: string;
    provider: string;
    model: string;
    detail: string;
    latencyMs: number;
    missingEnvVars: string[];
  } | null;
  counts: {
    users: number;
    activeSessions: number;
    students: number;
    applications: number;
    payments: number;
    auditLogs: number;
    pendingOutboxEvents: number;
  };
  latestBackup: {
    id: string;
    status: string;
    byteSize: number;
    createdAt: string;
    restoreVerifiedAt?: string | null;
  } | null;
}

export interface BackupEntry {
  id: string;
  backupType: string;
  status: 'Running' | 'Completed' | 'Failed';
  createdAt: string;
  completedAt: string | null;
  failureReason: string | null;
  /** Percent done while running. */
  progress: number | null;
  byteSize: number;
  sha256Checksum: string | null;
  keyId: string | null;
  tableCount: number | null;
  rowCount: number | null;
  /** Database areas that are not part of the snapshot. */
  notIncluded: string[];
  integrityVerifiedAt: string | null;
  restoreVerifiedAt: string | null;
  startedBy: string | null;
  fileFound: boolean | null;
  keyAvailable: boolean | null;
  check: {
    kind: 'Integrity' | 'Rehearsal';
    status: 'Running' | 'Passed' | 'Failed';
    startedAt: string | null;
    finishedAt: string | null;
    message: string | null;
  } | null;
}

/** Why a function is not available yet; null when it is ready. */
export interface BackupSetup {
  snapshotProblem: string | null;
  rehearsalProblem: string | null;
}

export interface RoleDefinitionEntry {
  id: string;
  code: string;
  name: string;
  isSystemRole: boolean;
  authorityBoundary: string | null;
  assignedUsers: number;
  permissions: string[];
}

export interface LockoutEntry {
  userId: string;
  username: string;
  fullName: string;
  email: string;
  roleCode: string | null;
  status: string;
  failedLoginCount: number;
  lockedUntil: string | null;
}

export interface ActiveSessionEntry {
  id: string;
  userId: string;
  actorCode: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  createdAt: string;
  lastActivityAt: string;
  expiresAt: string;
  user?: { username: string; email: string | null };
  username?: string;
  fullName?: string | null;
}

export interface SuperAdminProfileEntry {
  id: string;
  username: string;
  fullName: string;
  email: string;
  phone: string;
  department: string;
  roleTitle: string;
  actorCode: string;
  isProtected?: boolean;
  lastLoginAt?: string | null;
}

function getSuperAdminSlices(pathname: string | null): string[] {
  if (!pathname) return ['telemetry', 'backups', 'audit', 'roles', 'lockouts', 'sessions', 'profile'];
  if (pathname.startsWith('/admin/super/backups')) return ['backups', 'telemetry'];
  if (pathname.startsWith('/admin/super/audit')) return ['audit'];
  if (pathname.startsWith('/admin/super/roles')) return ['roles'];
  if (pathname.startsWith('/admin/super/sessions')) return ['lockouts', 'sessions'];
  if (pathname.startsWith('/admin/super/profile')) return ['profile'];
  if (pathname.startsWith('/admin/super/telemetry') || pathname.startsWith('/admin/super/integrations')) {
    return ['telemetry'];
  }
  if (pathname === '/admin/super') return ['telemetry', 'lockouts'];
  return [];
}

function useSuperAdminStoreState(enabled = true) {
  const pathname = useOptionalPathname();
  const firstTelemetry = useFirstAnswer<TelemetryData>('/api/v1/superadmin/telemetry');
  const firstLockouts = useFirstAnswer<any>('/api/v1/superadmin/lockouts');
  const [telemetry, setTelemetry] = useState<TelemetryData | null>(firstTelemetry ?? null);
  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [backupSetup, setBackupSetup] = useState<BackupSetup | null>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [roles, setRoles] = useState<RoleDefinitionEntry[]>([]);
  const [lockouts, setLockouts] = useState<LockoutEntry[]>(firstLockouts?.lockedAccounts ?? []);
  const [recentFailures, setRecentFailures] = useState<any[]>(firstLockouts?.recentFailures ?? []);
  const [sessions, setSessions] = useState<ActiveSessionEntry[]>([]);
  const [profile, setProfile] = useState<SuperAdminProfileEntry | null>(null);
  // Pages whose first load has finished. Tracked per page, so a page that is still loading never says it is empty.
  const [settledPages, setSettledPages] = useState<ReadonlySet<string>>(() => new Set(pathname && firstTelemetry && firstLockouts ? [pathname] : []));
  const isLoaded = settledPages.has(pathname ?? '');
  const loadedSlicesRef = useRef<Set<string>>(new Set());

  const refresh = useCallback(
    async (force = false, _quiet = false, prefetchPath: string | null = null) => {
      if (!enabled) return false;
      if (force) {
        loadedSlicesRef.current.clear();
        expireClientCache('/api/v1/superadmin/');
      }
      const needed = getSuperAdminSlices(prefetchPath ?? pathname).filter(
        (slice) => force || !loadedSlicesRef.current.has(slice),
      );
      if (needed.length === 0) {
        if (!prefetchPath) setSettledPages((prev) => (prev.has(pathname ?? '') ? prev : new Set(prev).add(pathname ?? '')));
        return true;
      }

      const failedSections: string[] = [];
      try {
        const jobs: Array<Promise<void>> = [];
        for (const slice of needed) {
          if (slice === 'telemetry') {
            jobs.push(
              cachedSectionJson<TelemetryData>('/api/v1/superadmin/telemetry', { force }).then(
                ({ ok, data }) => {
                  if (ok && data) {
                    setTelemetry(data);
                    loadedSlicesRef.current.add('telemetry');
                  } else failedSections.push('System status');
                },
              ),
            );
          } else if (slice === 'backups') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/superadmin/backups', { force }).then(({ ok, data }) => {
                if (ok && data) {
                  setBackups(data.backups || []);
                  setBackupSetup(data.setup ?? null);
                  loadedSlicesRef.current.add('backups');
                } else failedSections.push('Database backups');
              }),
            );
          } else if (slice === 'audit') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/superadmin/audit?limit=50', { force }).then(
                ({ ok, data }) => {
                  if (ok && data) {
                    setAuditLogs(data.logs || data.data || []);
                    loadedSlicesRef.current.add('audit');
                  } else failedSections.push('Activity log');
                },
              ),
            );
          } else if (slice === 'roles') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/superadmin/roles', { force }).then(({ ok, data }) => {
                if (ok && data) {
                  setRoles(data.roles || []);
                  loadedSlicesRef.current.add('roles');
                } else failedSections.push('Roles');
              }),
            );
          } else if (slice === 'lockouts') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/superadmin/lockouts', { force }).then(
                ({ ok, data }) => {
                  if (ok && data) {
                    setLockouts(data.lockedAccounts || []);
                    setRecentFailures(data.recentFailures || []);
                    loadedSlicesRef.current.add('lockouts');
                  } else failedSections.push('Locked accounts');
                },
              ),
            );
          } else if (slice === 'sessions') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/superadmin/sessions', { force }).then(
                ({ ok, data }) => {
                  if (ok && data) {
                    setSessions(data.sessions || []);
                    loadedSlicesRef.current.add('sessions');
                  } else failedSections.push('Signed-in users');
                },
              ),
            );
          } else if (slice === 'profile') {
            jobs.push(
              fetchAuthMe().then((meRes) => {
                if (!meRes.ok || !meRes.data) failedSections.push('Your profile');
                else {
                  const u = meRes.data.user || meRes.data;
                  if (u?.id) {
                    setProfile({
                      id: u.id,
                      username: u.username || '',
                      fullName: u.name || u.fullName || '',
                      email: u.email || '',
                      phone: u.phone || '',
                      department: u.department || 'Executive Administration',
                      roleTitle: u.roleTitle || 'Super Administrator',
                      actorCode: u.actorCode || 'ACT-01',
                      isProtected: Boolean(u.isProtected),
                      lastLoginAt: u.lastLoginAt || null,
                    });
                    loadedSlicesRef.current.add('profile');
                  }
                }
              }),
            );
          }
        }
        await Promise.all(jobs);
      } finally {
        if (!prefetchPath) announceDataLoad({ source: 'superadmin', failedSections });
        if (!prefetchPath) setSettledPages((prev) => (prev.has(pathname ?? '') ? prev : new Set(prev).add(pathname ?? '')));
      }
      return failedSections.length === 0;
    },
    [enabled, pathname],
  );

  useEffect(() => {
    if (!enabled) return;
    void refresh(false);
    return onDataRetry('superadmin', () => void refresh(true));
  }, [refresh, enabled]);

  const reloadBackups = useCallback(async () => {
    const res = await fetch('/api/v1/superadmin/backups', { credentials: 'include', cache: 'no-store' }).catch(() => null);
    const data = res?.ok ? await res.json().catch(() => null) : null;
    if (!data) return false;
    setBackups(data.backups || []);
    setBackupSetup(data.setup ?? null);
    return true;
  }, []);

  /** The server records the job and answers at once; the work goes on there and the list shows how it ends. */
  const startBackupJob = async (path: string) => {
    const res = await fetch(`/api/v1/superadmin/backups${path}`, { method: 'POST', credentials: 'include' });
    const data = await res.json().catch(() => ({}));
    expireClientCache('/api/v1/superadmin/backups');
    await reloadBackups();
    return { ok: res.ok && data?.success === true, data };
  };
  const triggerManualBackup = () => startBackupJob('');
  const checkBackup = (id: string) => startBackupJob(`/${encodeURIComponent(id)}/verify`);
  const rehearseBackup = (id: string) => startBackupJob(`/${encodeURIComponent(id)}/rehearsal`);

  const releaseLockout = async (userId: string) => {
    const res = await fetch(`/api/v1/superadmin/lockouts/${encodeURIComponent(userId)}/unlock`, {
      method: 'POST',
      credentials: 'include',
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.success) {
      // Confirmed by the server: drop the row now; the live 'admin' event refreshes the rest.
      setLockouts((prev) => prev.filter((l) => l.userId !== userId));
    }
    return data;
  };

  const revokeSession = async (sessionId: string) => {
    const res = await fetch(`/api/v1/superadmin/sessions/${encodeURIComponent(sessionId)}/revoke`, {
      method: 'POST',
      credentials: 'include',
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.success) {
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    }
    return data;
  };

  const updateProfile = async (payload: { email?: string; phone?: string; department?: string }) => {
    if (!profile?.id) return { success: false, message: 'No authenticated profile loaded.' };
    const res = await fetch(`/api/v1/superadmin/actors/${encodeURIComponent(profile.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.success !== false) {
      void refresh(true, true); // confirmed by the server: reload in the background
    }
    return data;
  };

  return {
    isLoaded,
    telemetry,
    backups,
    auditLogs,
    roles,
    lockouts,
    /** False until the list was really read, so an empty list is never taken for "none locked". */
    lockoutsKnown: loadedSlicesRef.current.has('lockouts') || Boolean(firstLockouts),
    recentFailures,
    sessions,
    profile,
    refresh,
    backupSetup,
    reloadBackups,
    triggerManualBackup,
    checkBackup,
    rehearseBackup,
    releaseLockout,
    revokeSession,
    updateProfile,
  };
}

const sharedSuperAdminStore = createSharedRoleStore(
  useSuperAdminStoreState,
  (store) => void store.refresh(true, true),
  { domains: ['admin', 'hr', 'notifications'], refresh: (store) => void store.refresh(true, true) },
  '/admin/super',
);

export const SuperAdminStoreProvider = sharedSuperAdminStore.Provider;
export const useSuperAdminStore = sharedSuperAdminStore.useStore;
