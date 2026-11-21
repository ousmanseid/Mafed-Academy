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
  id: 'sup-henok-001',
  fullName: 'Dr. Henok Tadesse Wolde',
  staffId: 'STF-SUP-001',
  roleTitle: 'Super Administrator & Chief Information Security Officer (CISO)',
  email: 'superadmin@mafed.edu.et',
  phone: '+251 91 100 0001',
  officeLocation: 'Central Security Operations Center (SOC) & Core Server Vault, Underground Block A, Bole HQ',
  securityClearance: 'LEVEL_5_ROOT_INSTITUTIONAL',
  academicYear: '2025/2026 Academic Year (2017 E.C.)',
  authorityStatement:
    'Super Administrator Mode: Technical control only. Academic, finance and HR records stay with school officers (BR-030). All database operations are cryptographically audited.',
};

export const INITIAL_SUPERADMIN_METRICS: SecurityKpiMetrics = {
  systemUptimePct: 99.98,
  activeSessionsCount: 42,
  failedLogins24h: 3,
  activeLockoutsCount: 1,
  databaseSizeMb: 1420.5,
  lastBackupTimestamp: 'Today, 03:00 AM',
  encryptionStandard: 'AES-256-GCM / TLS 1.3 / Argon2id',
  auditEventsLoggedTotal: 18450,
};

export const INITIAL_RBAC_ROLES: RbacRoleDefinition[] = [
  {
    actorCode: 'ACT-01',
    roleTitle: 'Super Administrator',
    category: 'GOVERNANCE',
    assignedUsersCount: 2,
    permissionScope: 'Root system configuration, encryption keys, backup disaster recovery, audit trail',
    governanceBoundary: 'Technical control only (BR-030); no unilateral grade or finance modification',
    status: 'ACTIVE',
  },
  {
    actorCode: 'ACT-02',
    roleTitle: 'System Administrator',
    category: 'OPERATIONS',
    assignedUsersCount: 4,
    permissionScope: 'Academic master data, timetable matrices, facility booking, announcements',
    governanceBoundary: 'General operations; no ledger entries or report card sign-offs',
    status: 'ACTIVE',
  },
  {
    actorCode: 'ACT-03',
    roleTitle: 'School Director',
    category: 'GOVERNANCE',
    assignedUsersCount: 1,
    permissionScope: 'Executive approvals, policy sign-off, suspension ratifications, staff appointments',
    governanceBoundary: 'High-level executive determinations; expulsions require Board ratification',
    status: 'ACTIVE',
  },
  {
    actorCode: 'ACT-04',
    roleTitle: 'Registrar',
    category: 'OPERATIONS',
    assignedUsersCount: 3,
    permissionScope: 'Official student records, ID issuance, academic history, report card publishing',
    governanceBoundary: 'Record authority; tuition balances require Finance sign-off',
    status: 'ACTIVE',
  },
  {
    actorCode: 'ACT-05',
    roleTitle: 'Admission Officer',
    category: 'OPERATIONS',
    assignedUsersCount: 4,
    permissionScope: 'Intake campaigns, candidate screening, entrance exams, offer issuance',
    governanceBoundary: 'Pre-enrollment only; official enrollment ID assigned by Registrar',
    status: 'ACTIVE',
  },
  {
    actorCode: 'ACT-06',
    roleTitle: 'HR Officer',
    category: 'OPERATIONS',
    assignedUsersCount: 2,
    permissionScope: 'Faculty hiring, employment contracts, leave management, payroll inputs',
    governanceBoundary: 'Staff employment dossiers; student records read-only',
    status: 'ACTIVE',
  },
  {
    actorCode: 'ACT-07',
    roleTitle: 'Accountant / Finance Officer',
    category: 'OPERATIONS',
    assignedUsersCount: 3,
    permissionScope: 'Invoicing, payment verification, CBE/Telebirr reconciliations, refunds',
    governanceBoundary: 'Financial ledger jurisdiction; academic records strictly read-only',
    status: 'ACTIVE',
  },
  {
    actorCode: 'ACT-08',
    roleTitle: 'Teacher / Instructor',
    category: 'INSTRUCTION',
    assignedUsersCount: 64,
    permissionScope: 'Coursework assignments, attendance marking, student gradebook entry',
    governanceBoundary: 'Assigned classroom sections only; cannot publish official report cards',
    status: 'ACTIVE',
  },
  {
    actorCode: 'ACT-09',
    roleTitle: 'Department Head',
    category: 'ACADEMIC_LEADERSHIP',
    assignedUsersCount: 8,
    permissionScope: 'Curriculum syllabus pacing, mark batch moderation (BR-005), peer observations',
    governanceBoundary: 'Departmental subject scope only; report cards finalized by Registrar',
    status: 'ACTIVE',
  },
  {
    actorCode: 'ACT-10',
    roleTitle: 'Head of Grade',
    category: 'ACADEMIC_LEADERSHIP',
    assignedUsersCount: 4,
    permissionScope: 'Cohort pastoral care, disciplinary hearings (WF-08), cross-section consensus',
    governanceBoundary: 'Level 1/2 hearings; Level 3 suspensions escalated to Director',
    status: 'ACTIVE',
  },
  {
    actorCode: 'ACT-11',
    roleTitle: 'Student',
    category: 'PORTAL',
    assignedUsersCount: 1240,
    permissionScope: 'Personal coursework, timetable, published report card, digital ID card',
    governanceBoundary: 'Individual account isolation; private records access only',
    status: 'ACTIVE',
  },
  {
    actorCode: 'ACT-12',
    roleTitle: 'Parent / Guardian',
    category: 'PORTAL',
    assignedUsersCount: 1180,
    permissionScope: 'Verified child switcher, tuition invoice payment, absence explanations',
    governanceBoundary: 'Strictly verified biological/legal child relationships only (BR-014)',
    status: 'ACTIVE',
  },
  {
    actorCode: 'ACT-13',
    roleTitle: 'Public Applicant',
    category: 'PORTAL',
    assignedUsersCount: 156,
    permissionScope: 'Application progress tracking, document checklist, entrance assessment slips',
    governanceBoundary: 'Pre-admission stage only',
    status: 'ACTIVE',
  },
  {
    actorCode: 'ACT-14',
    roleTitle: 'IT Support Officer',
    category: 'OPERATIONS',
    assignedUsersCount: 4,
    permissionScope: 'Helpdesk tickets, workstation diagnostics, assisted password resets (SC-05)',
    governanceBoundary: 'No direct database schema access; supervised privilege',
    status: 'ACTIVE',
  },
  {
    actorCode: 'ACT-15',
    roleTitle: 'School Board Member',
    category: 'GOVERNANCE',
    assignedUsersCount: 7,
    permissionScope: 'Quarterly strategic dashboards, governance packs, expulsion ratifications',
    governanceBoundary: 'Governance inspection only; no operational day-to-day data entry',
    status: 'ACTIVE',
  },
];

export const INITIAL_AUDIT_LOGS: ForensicAuditEntry[] = [
  {
    id: 'aud-2026-001',
    timestamp: '2026-11-21 16:45:10',
    actorCode: 'ACT-01',
    actorName: 'Dr. Henok Tadesse Wolde',
    actionCode: 'AUD-SEC-KEY-ROTATION',
    entityType: 'CryptographicVault',
    entityId: 'key-argon2id-master',
    status: 'SUCCESS',
    ipAddress: '10.0.1.5 (SOC Terminal A)',
    hashPreview: '8f7a9b0c...1e2d3c4b',
    details: 'Master session signing salt rotated successfully per quarterly security policy.',
  },
  {
    id: 'aud-2026-002',
    timestamp: '2026-11-21 14:30:22',
    actorCode: 'ACT-07',
    actorName: 'Yared Getachew Bekele',
    actionCode: 'AUD-FIN-PAYMENT-VERIFY',
    entityType: 'StudentInvoice',
    entityId: 'INV-2026-0019',
    status: 'SUCCESS',
    ipAddress: '197.156.104.22',
    hashPreview: '3c4b5a6d...7e8f9a0b',
    details: 'Verified CBE Birr payment slip TXN-CBE-99124 (ETB 14,500.00).',
  },
  {
    id: 'aud-2026-003',
    timestamp: '2026-11-21 12:15:04',
    actorCode: 'ACT-10',
    actorName: 'Bethlehem Assefa Tefera',
    actionCode: 'AUD-DISC-CASE-ESCALATE',
    entityType: 'DisciplinaryCase',
    entityId: 'DISC-2026-012',
    status: 'SUCCESS',
    ipAddress: '197.156.104.18',
    hashPreview: '1a2b3c4d...5e6f7a8b',
    details: 'Level 3 lab safety breach escalated to Director ACT-03 for formal suspension review.',
  },
  {
    id: 'aud-2026-004',
    timestamp: '2026-11-21 08:30:12',
    actorCode: 'ACT-04',
    actorName: 'Meseret Wolde Tadesse',
    actionCode: 'AUD-ACAD-RESULTS-PUBLISH',
    entityType: 'SemesterReportCards',
    entityId: 'BATCH-2017-SEM1',
    status: 'SUCCESS',
    ipAddress: '197.156.104.14',
    hashPreview: '9f8e7d6c...5b4a3e2f',
    details: 'Published verified official midterm reports after dual Director & Dept Head sign-off.',
  },
  {
    id: 'aud-2026-005',
    timestamp: '2026-11-20 23:58:40',
    actorCode: 'ACT-01',
    actorName: 'Dr. Henok Tadesse Wolde',
    actionCode: 'AUD-SYS-BACKUP-VERIFY',
    entityType: 'DatabaseSnapshot',
    entityId: 'BKP-2026-1120-0300',
    status: 'SUCCESS',
    ipAddress: '10.0.1.5 (SOC Terminal A)',
    hashPreview: '4a5b6c7d...8e9f0a1b',
    details: 'Automated encrypted PostgreSQL database backup verified with 100% SHA-256 match.',
  },
  {
    id: 'aud-2026-006',
    timestamp: '2026-11-20 18:22:15',
    actorCode: 'UNKNOWN',
    actorName: 'Unauthorized External IP',
    actionCode: 'AUD-AUTH-LOGIN-FAIL',
    entityType: 'AuthSession',
    entityId: 'usr-target-director',
    status: 'FAILURE',
    ipAddress: '196.188.24.112',
    hashPreview: '6f7e8d9c...0a1b2c3d',
    details: 'Brute-force password attempt throttled. IP added to automatic 15-minute rate-limit.',
  },
];

export const INITIAL_DATABASE_BACKUPS: DatabaseBackupEntry[] = [
  {
    backupId: 'BKP-2026-1121-0300',
    backupType: 'AUTOMATED_DAILY',
    sizeMb: 1420.5,
    storageTarget: 'Cold Vault S3 (Frankfurt Primary + Addis Disaster Replica)',
    checksumSha256: '9f8e7d6c5b4a3e2f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f',
    status: 'VERIFIED_HEALTHY',
    createdAt: '2026-11-21 03:00:15',
    verifiedBy: 'Automated Integrity Daemon (SC-15)',
  },
  {
    backupId: 'BKP-2026-1120-0300',
    backupType: 'AUTOMATED_DAILY',
    sizeMb: 1412.8,
    storageTarget: 'Cold Vault S3 (Frankfurt Primary + Addis Disaster Replica)',
    checksumSha256: '4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b',
    status: 'VERIFIED_HEALTHY',
    createdAt: '2026-11-20 03:00:12',
    verifiedBy: 'Automated Integrity Daemon (SC-15)',
  },
  {
    backupId: 'BKP-2026-1119-1400',
    backupType: 'PRE_DEPLOYMENT',
    sizeMb: 1405.2,
    storageTarget: 'Local Encrypted NVMe Storage Node',
    checksumSha256: '1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b',
    status: 'VERIFIED_HEALTHY',
    createdAt: '2026-11-19 14:00:00',
    verifiedBy: 'Dr. Henok Tadesse Wolde (ACT-01)',
  },
];

export const INITIAL_ACCOUNT_LOCKOUTS: AccountLockoutItem[] = [
  {
    lockoutId: 'LCK-2026-081',
    username: 'staff.temp04',
    actorCode: 'ACT-08',
    ipAddress: '197.156.104.99',
    failedAttempts: 5,
    lockedAt: '2026-11-21 11:20:00',
    reason: '5 consecutive failed Argon2id authentication attempts (SC-02)',
    status: 'LOCKED',
  },
];

export const INITIAL_SERVICE_TELEMETRY: SystemServiceTelemetry[] = [
  {
    serviceId: 'srv-neon-pg',
    serviceName: 'Neon PostgreSQL Serverless Cluster',
    tier: 'CORE_DATABASE',
    endpointStatus: 'HEALTHY',
    latencyMs: 14,
    uptimePct: 99.99,
    lastHealthCheck: 'Just now (Heartbeat OK)',
  },
  {
    serviceId: 'srv-app-nextjs',
    serviceName: 'Next.js 14 Edge Application Runtime',
    tier: 'APP_RUNTIME',
    endpointStatus: 'HEALTHY',
    latencyMs: 6,
    uptimePct: 99.98,
    lastHealthCheck: 'Just now (Heartbeat OK)',
  },
  {
    serviceId: 'srv-crypto-vault',
    serviceName: 'AES-256 Vault & Key Manager',
    tier: 'SECURITY_VAULT',
    endpointStatus: 'HEALTHY',
    latencyMs: 3,
    uptimePct: 100.0,
    lastHealthCheck: 'Just now (Heartbeat OK)',
  },
  {
    serviceId: 'srv-keleme-ai',
    serviceName: 'Keleme AI Neural Microservice Mesh',
    tier: 'AI_ENGINE',
    endpointStatus: 'HEALTHY',
    latencyMs: 42,
    uptimePct: 99.95,
    lastHealthCheck: 'Just now (Heartbeat OK)',
  },
  {
    serviceId: 'srv-pay-gate',
    serviceName: 'Telebirr & CBE Birr Payment Connector',
    tier: 'PAYMENT_GATEWAY',
    endpointStatus: 'HEALTHY',
    latencyMs: 58,
    uptimePct: 99.92,
    lastHealthCheck: 'Just now (Heartbeat OK)',
  },
];
