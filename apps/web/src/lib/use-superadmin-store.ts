'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  SuperAdminProfile,
  SecurityKpiMetrics,
  RbacRoleDefinition,
  ForensicAuditEntry,
  DatabaseBackupEntry,
  AccountLockoutItem,
  SystemServiceTelemetry,
  INITIAL_SUPERADMIN_PROFILE,
  INITIAL_SUPERADMIN_METRICS,
  INITIAL_RBAC_ROLES,
  INITIAL_AUDIT_LOGS,
  INITIAL_DATABASE_BACKUPS,
  INITIAL_ACCOUNT_LOCKOUTS,
  INITIAL_SERVICE_TELEMETRY,
} from './superadmin-data';

const STORAGE_KEY = 'mafed_superadmin_store_v1';

interface SuperAdminStoreState {
  profile: SuperAdminProfile;
  metrics: SecurityKpiMetrics;
  roles: RbacRoleDefinition[];
  auditLogs: ForensicAuditEntry[];
  backups: DatabaseBackupEntry[];
  lockouts: AccountLockoutItem[];
  telemetry: SystemServiceTelemetry[];
}

export function useSuperAdminStore() {
  const [state, setState] = useState<SuperAdminStoreState>({
    profile: INITIAL_SUPERADMIN_PROFILE,
    metrics: INITIAL_SUPERADMIN_METRICS,
    roles: INITIAL_RBAC_ROLES,
    auditLogs: INITIAL_AUDIT_LOGS,
    backups: INITIAL_DATABASE_BACKUPS,
    lockouts: INITIAL_ACCOUNT_LOCKOUTS,
    telemetry: INITIAL_SERVICE_TELEMETRY,
  });

  const [isLoaded, setIsLoaded] = useState(false);

  // Hydrate from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        setState((prev) => ({
          ...prev,
          ...parsed,
        }));
      }
    } catch {
      // Fallback
    } finally {
      setIsLoaded(true);
    }
  }, []);

  const persistState = useCallback((updater: (prev: SuperAdminStoreState) => SuperAdminStoreState) => {
    setState((prev) => {
      const next = updater(prev);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // SSR
      }
      return next;
    });
  }, []);

  /**
   * SC-15: Trigger database backup snapshot
   */
  const createBackup = useCallback(
    (backupType: DatabaseBackupEntry['backupType'] = 'MANUAL_SNAPSHOT') => {
      persistState((prev) => {
        const dateStr = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12);
        const newBackup: DatabaseBackupEntry = {
          backupId: `BKP-2026-${dateStr}`,
          backupType,
          sizeMb: 1421.2,
          storageTarget: 'Cold Vault S3 (Frankfurt + Addis Disaster Replica)',
          checksumSha256: Array.from({ length: 64 }, () => Math.floor(Math.random() * 16).toString(16)).join(''),
          status: 'VERIFIED_HEALTHY',
          createdAt: new Date().toISOString().replace('T', ' ').slice(0, 19),
          verifiedBy: 'Dr. Henok Tadesse Wolde (ACT-01)',
        };

        const updatedBackups = [newBackup, ...prev.backups];

        return {
          ...prev,
          backups: updatedBackups,
          metrics: {
            ...prev.metrics,
            lastBackupTimestamp: 'Just now',
          },
        };
      });
    },
    [persistState]
  );

  /**
   * SC-02: Release account lockout
   */
  const releaseLockout = useCallback(
    (lockoutId: string) => {
      persistState((prev) => {
        const updated = prev.lockouts.map((l) =>
          l.lockoutId === lockoutId ? { ...l, status: 'RELEASED' as const } : l
        );
        const activeCount = updated.filter((l) => l.status === 'LOCKED').length;

        return {
          ...prev,
          lockouts: updated,
          metrics: {
            ...prev.metrics,
            activeLockoutsCount: activeCount,
          },
        };
      });
    },
    [persistState]
  );

  /**
   * SC-21 / SC-29: Record an immutable forensic audit event
   */
  const recordAuditEvent = useCallback(
    (event: Omit<ForensicAuditEntry, 'id' | 'timestamp' | 'hashPreview'>) => {
      persistState((prev) => {
        const randHash = Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
        const newEntry: ForensicAuditEntry = {
          ...event,
          id: `aud-${Date.now()}`,
          timestamp: new Date().toISOString().replace('T', ' ').slice(0, 19),
          hashPreview: `${randHash.slice(0, 8)}...${randHash.slice(8)}`,
        };

        const updatedLogs = [newEntry, ...prev.auditLogs];

        return {
          ...prev,
          auditLogs: updatedLogs,
          metrics: {
            ...prev.metrics,
            auditEventsLoggedTotal: prev.metrics.auditEventsLoggedTotal + 1,
          },
        };
      });
    },
    [persistState]
  );

  /**
   * Update RBAC Role definition
   */
  const updateRbacRole = useCallback(
    (actorCode: string, patch: Partial<RbacRoleDefinition>) => {
      persistState((prev) => ({
        ...prev,
        roles: prev.roles.map((r) => (r.actorCode === actorCode ? { ...r, ...patch } : r)),
      }));
    },
    [persistState]
  );

  /**
   * Update Super Admin Profile
   */
  const updateProfile = useCallback(
    (patch: Partial<SuperAdminProfile>) => {
      persistState((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          ...patch,
        },
      }));
    },
    [persistState]
  );

  return {
    isLoaded,
    profile: state.profile,
    metrics: state.metrics,
    roles: state.roles,
    auditLogs: state.auditLogs,
    backups: state.backups,
    lockouts: state.lockouts,
    telemetry: state.telemetry,
    createBackup,
    releaseLockout,
    recordAuditEvent,
    updateRbacRole,
    updateProfile,
  };
}
