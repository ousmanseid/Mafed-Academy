'use client';

import { useState, useEffect, useCallback } from 'react';
import { fetchAuthMe } from './auth-me';
import { createSharedRoleStore } from './shared-role-store';

export interface TelemetryData {
  databaseConnected: boolean;
  immutableAuditTriggerActive: boolean;
  mailerConfigured: boolean;
  smsConfigured: boolean;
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
  encryptedArchivePath: string;
  sha256Checksum: string;
  byteSize: number;
  status: string;
  restoreVerifiedAt?: string | null;
  createdAt: string;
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

function useSuperAdminStoreState() {
  const [telemetry, setTelemetry] = useState<TelemetryData | null>(null);
  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [roles, setRoles] = useState<RoleDefinitionEntry[]>([]);
  const [lockouts, setLockouts] = useState<LockoutEntry[]>([]);
  const [recentFailures, setRecentFailures] = useState<any[]>([]);
  const [sessions, setSessions] = useState<ActiveSessionEntry[]>([]);
  const [profile, setProfile] = useState<SuperAdminProfileEntry | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [telRes, bakRes, audRes, roleRes, lockRes, sessRes, meRes] = await Promise.all([
        fetch('/api/v1/superadmin/telemetry', { cache: 'no-store' }),
        fetch('/api/v1/superadmin/backups', { cache: 'no-store' }),
        fetch('/api/v1/superadmin/audit?limit=50', { cache: 'no-store' }),
        fetch('/api/v1/superadmin/roles', { cache: 'no-store' }),
        fetch('/api/v1/superadmin/lockouts', { cache: 'no-store' }),
        fetch('/api/v1/superadmin/sessions', { cache: 'no-store' }),
        fetchAuthMe(),
      ]);
      if (telRes.ok) setTelemetry(await telRes.json());
      if (bakRes.ok) {
        const b = await bakRes.json();
        setBackups(b.backups || []);
      }
      if (audRes.ok) {
        const a = await audRes.json();
        setAuditLogs(a.logs || []);
      }
      if (roleRes.ok) {
        const r = await roleRes.json();
        setRoles(r.roles || []);
      }
      if (lockRes.ok) {
        const l = await lockRes.json();
        setLockouts(l.lockedAccounts || []);
        setRecentFailures(l.recentFailures || []);
      }
      if (sessRes.ok) {
        const s = await sessRes.json();
        setSessions(s.sessions || []);
      }
      if (meRes.ok && meRes.data) {
        const me = meRes.data;
        const u = me.user || me;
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
        }
      }
    } finally {
      setIsLoaded(true);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const triggerManualBackup = async () => {
    const res = await fetch('/api/v1/superadmin/backups', { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.success) {
      await refresh();
    }
    return data;
  };

  const releaseLockout = async (userId: string) => {
    const res = await fetch(`/api/v1/superadmin/lockouts/${encodeURIComponent(userId)}/unlock`, {
      method: 'POST',
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.success) {
      await refresh();
    }
    return data;
  };

  const revokeSession = async (sessionId: string) => {
    const res = await fetch(`/api/v1/superadmin/sessions/${encodeURIComponent(sessionId)}/revoke`, {
      method: 'POST',
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.success) {
      await refresh();
    }
    return data;
  };

  const updateProfile = async (payload: { email?: string; phone?: string; department?: string }) => {
    if (!profile?.id) return { success: false, message: 'No authenticated profile loaded.' };
    const res = await fetch(`/api/v1/superadmin/actors/${encodeURIComponent(profile.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.success !== false) {
      await refresh();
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
    recentFailures,
    sessions,
    profile,
    refresh,
    triggerManualBackup,
    releaseLockout,
    revokeSession,
    updateProfile,
  };
}

const sharedSuperAdminStore = createSharedRoleStore(
  useSuperAdminStoreState,
  () => undefined,
);

export const SuperAdminStoreProvider = sharedSuperAdminStore.Provider;
export const useSuperAdminStore = sharedSuperAdminStore.useStore;
