/**
 * MAFED School Management System — Super Administrator Domain Engine & Authoritative Data Store
 * Actor: ACT-01 (Super Administrator / Chief Information Security Officer)
 * Primary Documentation References:
 * - SC-01 through SC-30 (Security Architecture, Cryptographic Controls & Immutable Audit Logging)
 * - BR-030 (Technical Control Safeguard: Separation of Administrative & Academic Powers)
 * - SC-02 (Brute Force Account Lockouts & Argon2id Password Hardening)
 * - SC-21 / SC-29 (SHA-256 Merkle Hash Chain Forensic Audit Trails)
 * - SC-15 (Automated Daily Database Snapshots & Cold Storage Recovery)
 * - Boundary of Authority: Super Administrator maintains technical control, system configuration, RBAC roles, encryption keys, and forensic audit oversight. Direct modification of student grades, teacher remarks, and financial accounts is strictly prohibited without explicit assigned officer delegation under BR-030.
 */

export interface SuperAdminProfile {
  id: string;
  fullName: string;
  staffId: string;
  roleTitle: string;
  email: string;
  phone: string;
  officeLocation: string;
  securityClearance: string;
  academicYear: string;
  authorityStatement: string;
}

export interface SecurityKpiMetrics {
  systemUptimePct: number;
  activeSessionsCount: number;
  failedLogins24h: number;
  activeLockoutsCount: number;
  databaseSizeMb: number;
  lastBackupTimestamp: string;
  encryptionStandard: string;
  auditEventsLoggedTotal: number;
}

export interface RbacRoleDefinition {
  actorCode: string;
  roleTitle: string;
  category: 'GOVERNANCE' | 'ACADEMIC_LEADERSHIP' | 'OPERATIONS' | 'INSTRUCTION' | 'PORTAL';
  assignedUsersCount: number;
  permissionScope: string;
  governanceBoundary: string;
  status: 'ACTIVE' | 'RESTRICTED';
}

export interface ForensicAuditEntry {
  id: string;
  timestamp: string;
  actorCode: string;
  actorName: string;
  actionCode: string;
  entityType: string;
  entityId: string;
  status: 'SUCCESS' | 'FAILURE';
  ipAddress: string;
  hashPreview: string;
  details: string;
}

export interface DatabaseBackupEntry {
  backupId: string;
  backupType: 'AUTOMATED_DAILY' | 'MANUAL_SNAPSHOT' | 'PRE_DEPLOYMENT';
  sizeMb: number;
  storageTarget: string;
  checksumSha256: string;
  status: 'VERIFIED_HEALTHY' | 'ARCHIVED' | 'CORRUPTED';
  createdAt: string;
  verifiedBy: string;
}

export interface AccountLockoutItem {
  lockoutId: string;
  username: string;
  actorCode: string;
  ipAddress: string;
  failedAttempts: number;
  lockedAt: string;
  reason: string;
  status: 'LOCKED' | 'RELEASED';
}

export interface SystemServiceTelemetry {
  serviceId: string;
  serviceName: string;
  tier: 'CORE_DATABASE' | 'APP_RUNTIME' | 'SECURITY_VAULT' | 'AI_ENGINE' | 'PAYMENT_GATEWAY';
  endpointStatus: 'HEALTHY' | 'DEGRADED' | 'MAINTENANCE';
  latencyMs: number;
  uptimePct: number;
  lastHealthCheck: string;
}

export const INITIAL_SUPERADMIN_PROFILE: SuperAdminProfile = {
  id: '',
  fullName: '',
  staffId: '',
  roleTitle: '',
  email: '',
  phone: '',
  officeLocation: '',
  securityClearance: '',
  academicYear: '',
  authorityStatement: '',
}; // ZERO-MOCK: fabricated records removed

export const INITIAL_SUPERADMIN_METRICS: SecurityKpiMetrics = {
  systemUptimePct: 0,
  activeSessionsCount: 0,
  failedLogins24h: 0,
  activeLockoutsCount: 0,
  databaseSizeMb: 0,
  lastBackupTimestamp: '',
  encryptionStandard: '',
  auditEventsLoggedTotal: 0,
}; // ZERO-MOCK: fabricated records removed

export const INITIAL_RBAC_ROLES: RbacRoleDefinition[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_AUDIT_LOGS: ForensicAuditEntry[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_DATABASE_BACKUPS: DatabaseBackupEntry[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_ACCOUNT_LOCKOUTS: AccountLockoutItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_SERVICE_TELEMETRY: SystemServiceTelemetry[] = []; // ZERO-MOCK: fabricated records removed
