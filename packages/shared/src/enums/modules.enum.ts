/**
 * MAFED Academy SMIS — Official 16-Module Inventory & Identifiers
 * Source Authority: Section 3.1..16.8, Appendix Table A4.1
 */

export enum ModuleCode {
  MOD_01 = 'MOD-01', // Identity, authentication and access control
  MOD_02 = 'MOD-02', // Admission and enrollment
  MOD_03 = 'MOD-03', // Student identity and lifecycle
  MOD_04 = 'MOD-04', // Student portal
  MOD_05 = 'MOD-05', // Parent / guardian portal and linking
  MOD_06 = 'MOD-06', // Academic structure and calendar
  MOD_07 = 'MOD-07', // Teacher recruitment, assignment and leadership appointments
  MOD_08 = 'MOD-08', // Teaching operations: attendance, assignments, materials
  MOD_09 = 'MOD-09', // Examinations, marks, approvals and publication
  MOD_10 = 'MOD-10', // Finance and accounting (TBR Configurable C-06)
  MOD_11 = 'MOD-11', // Human resources and employee management
  MOD_12 = 'MOD-12', // Governance, administration and technical support
  MOD_13 = 'MOD-13', // Communication, announcements and requests
  MOD_14 = 'MOD-14', // Keleme AI assistant (Read-Only)
  MOD_15 = 'MOD-15', // Reporting and dashboards
  MOD_16 = 'MOD-16', // Audit, backup, monitoring and operations; student services
}

export interface ModuleMetadata {
  code: ModuleCode;
  name: string;
  isCoreMust: boolean;
  isPhased: boolean;
  authoritySection: string;
  description: string;
}

export const MODULE_REGISTRY: Record<ModuleCode, ModuleMetadata> = {
  [ModuleCode.MOD_01]: {
    code: ModuleCode.MOD_01,
    name: 'Identity, authentication and access control',
    isCoreMust: true,
    isPhased: false,
    authoritySection: 'Sec 3.1, 4.1, 7.1–7.4',
    description: 'Human identity, login accounts, 5-layer RBAC, sessions, and system config.',
  },
  [ModuleCode.MOD_02]: {
    code: ModuleCode.MOD_02,
    name: 'Admission and enrollment',
    isCoreMust: true,
    isPhased: false,
    authoritySection: 'Ch 4, Sec 10.5, 16.1',
    description: 'Campaigns, applicant triage, document verification, decisions, and offers.',
  },
  [ModuleCode.MOD_03]: {
    code: ModuleCode.MOD_03,
    name: 'Student identity and lifecycle',
    isCoreMust: true,
    isPhased: false,
    authoritySection: 'Sec 4.5, 5.1–5.3, Ch 13',
    description: 'Permanent Student ID (IC-01), per-year enrollments (IC-02), dossiers, and discipline.',
  },
  [ModuleCode.MOD_04]: {
    code: ModuleCode.MOD_04,
    name: 'Student portal',
    isCoreMust: true,
    isPhased: false,
    authoritySection: 'Ch 5',
    description: 'Authorized personal workspace facade for enrolled students.',
  },
  [ModuleCode.MOD_05]: {
    code: ModuleCode.MOD_05,
    name: 'Parent / guardian portal and linking',
    isCoreMust: true,
    isPhased: false,
    authoritySection: 'Ch 6, Sec 16.5',
    description: 'Verified guardian links (IC-03, IC-04), child switcher, and authorized views.',
  },
  [ModuleCode.MOD_06]: {
    code: ModuleCode.MOD_06,
    name: 'Academic structure and calendar',
    isCoreMust: true,
    isPhased: false,
    authoritySection: 'Sec 7.3, 9.2, 12.4',
    description: 'Academic years, terms, Grades 9–12, Streams 11–12, sections, and timetables.',
  },
  [ModuleCode.MOD_07]: {
    code: ModuleCode.MOD_07,
    name: 'Teacher recruitment, assignment and leadership appointments',
    isCoreMust: true,
    isPhased: false,
    authoritySection: 'Sec 7.1–7.3, 9.4, 16.2',
    description: 'Teacher vacancies, hiring, dated appointments (IC-11), and section assignments.',
  },
  [ModuleCode.MOD_08]: {
    code: ModuleCode.MOD_08,
    name: 'Teaching operations: attendance, assignments, materials',
    isCoreMust: true,
    isPhased: false,
    authoritySection: 'Sec 5.7, 5.8, 7.4, 16.6',
    description: 'Attendance records (IC-14), corrections, assignments, and submissions.',
  },
  [ModuleCode.MOD_09]: {
    code: ModuleCode.MOD_09,
    name: 'Examinations, marks, approvals and publication',
    isCoreMust: true,
    isPhased: false,
    authoritySection: 'Sec 7.5, 16.3',
    description: 'Assessment components, sequential approvals (IC-05), and immutable results (IC-06).',
  },
  [ModuleCode.MOD_10]: {
    code: ModuleCode.MOD_10,
    name: 'Finance and accounting',
    isCoreMust: true,
    isPhased: false,
    authoritySection: 'Ch 8, Sec 10.3, 16.4',
    description: 'Fee versions, 10 periods (IC-12), payments (IC-07), allocations (IC-08, IC-09), receipts (IC-13).',
  },
  [ModuleCode.MOD_11]: {
    code: ModuleCode.MOD_11,
    name: 'Human resources and employee management',
    isCoreMust: true,
    isPhased: false,
    authoritySection: 'Ch 9',
    description: 'Employee directory, confidential employment contracts, and leave requests.',
  },
  [ModuleCode.MOD_12]: {
    code: ModuleCode.MOD_12,
    name: 'Governance, administration and technical support',
    isCoreMust: true,
    isPhased: false,
    authoritySection: 'Ch 10, Ch 13, Sec 14.2, 16.7',
    description: 'Governance meetings, account restrictions (WF-10), and IT support tickets.',
  },
  [ModuleCode.MOD_13]: {
    code: ModuleCode.MOD_13,
    name: 'Communication, announcements and requests',
    isCoreMust: true,
    isPhased: false,
    authoritySection: 'Ch 12',
    description: 'Targeted announcements (WF-15), requests (WF-17), and child-isolated notifications.',
  },
  [ModuleCode.MOD_14]: {
    code: ModuleCode.MOD_14,
    name: 'Keleme AI assistant',
    isCoreMust: false,
    isPhased: true,
    authoritySection: 'Ch 11, Sec 16.8',
    description: 'Grounded read-only AI assistance using approved institutional knowledge only (SC-25..SC-28).',
  },
  [ModuleCode.MOD_15]: {
    code: ModuleCode.MOD_15,
    name: 'Reporting and dashboards',
    isCoreMust: true,
    isPhased: false,
    authoritySection: 'Ch 15, Sec 6.4',
    description: 'Role-scoped analytical dashboards, audit exports, and authoritatively stamped reports.',
  },
  [ModuleCode.MOD_16]: {
    code: ModuleCode.MOD_16,
    name: 'Audit, backup, monitoring and operations; student services',
    isCoreMust: true,
    isPhased: true,
    authoritySection: 'Sec 5.9, Ch 14',
    description: 'Append-only audit trail (IC-14), encrypted backups (SC-32), and phased student services.',
  },
};
