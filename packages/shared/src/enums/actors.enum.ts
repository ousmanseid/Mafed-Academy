/**
 * MAFED Academy SMIS — Official 16-Actor Inventory & Identifiers
 * Source Authority: Section 2.1, Table 3.3, Table 7.5, Appendix Table A3.1
 * Conflict Resolution C-01: Baseline standardises on 16 distinct actors.
 */

export enum ActorCode {
  ACT_01 = 'ACT-01', // Super Admin
  ACT_02 = 'ACT-02', // Admin
  ACT_03 = 'ACT-03', // School Director
  ACT_04 = 'ACT-04', // Registrar
  ACT_05 = 'ACT-05', // Admission Officer
  ACT_06 = 'ACT-06', // HR Officer
  ACT_07 = 'ACT-07', // Accountant
  ACT_08 = 'ACT-08', // Teacher
  ACT_09 = 'ACT-09', // Department Head (Time-bounded appointment on ACT-08)
  ACT_10 = 'ACT-10', // Head of Grade (Time-bounded appointment on ACT-08)
  ACT_11 = 'ACT-11', // Student
  ACT_12 = 'ACT-12', // Parent / Guardian
  ACT_13 = 'ACT-13', // Public Visitor / Applicant
  ACT_14 = 'ACT-14', // IT Support Officer
  ACT_15 = 'ACT-15', // School Board / Management Committee
  ACT_16 = 'ACT-16', // Auditor & Inspector (Read-only institutional audit actor)
}

export interface ActorMetadata {
  code: ActorCode;
  title: string;
  category: 'System' | 'Staff' | 'Leadership' | 'Academic' | 'Family' | 'Public' | 'Governance' | 'Audit';
  authorityBoundary: string;
  requiresAppointment: boolean;
}

export const ACTOR_REGISTRY: Record<ActorCode, ActorMetadata> = {
  [ActorCode.ACT_01]: {
    code: ActorCode.ACT_01,
    title: 'Super Admin',
    category: 'System',
    authorityBoundary: 'Technical control only. Academic, finance and HR records stay with school officers (BR-030).',
    requiresAppointment: false,
  },
  [ActorCode.ACT_02]: {
    code: ActorCode.ACT_02,
    title: 'Admin',
    category: 'Staff',
    authorityBoundary: 'Operational master-data scope. Admissions decisions, result publication, and verified finance belong to designated officers.',
    requiresAppointment: false,
  },
  [ActorCode.ACT_03]: {
    code: ActorCode.ACT_03,
    title: 'School Director',
    category: 'Leadership',
    authorityBoundary: 'Executive approval authority. All policy, fee, hiring, and appointment decisions are versioned and audited; raw ledger entries stay with officers.',
    requiresAppointment: false,
  },
  [ActorCode.ACT_04]: {
    code: ActorCode.ACT_04,
    title: 'Registrar',
    category: 'Staff',
    authorityBoundary: 'Official academic & enrollment custodian. Cannot alter financial transactions or HR employment contracts.',
    requiresAppointment: false,
  },
  [ActorCode.ACT_05]: {
    code: ActorCode.ACT_05,
    title: 'Admission Officer',
    category: 'Staff',
    authorityBoundary: 'Pre-enrollment review only. Automated flags are advisory (BR-031); permanent Student IDs and official enrollment belong to the Registrar.',
    requiresAppointment: false,
  },
  [ActorCode.ACT_06]: {
    code: ActorCode.ACT_06,
    title: 'HR Officer',
    category: 'Staff',
    authorityBoundary: 'HR administration scope. Final teacher hiring and leadership appointments require School Director approval (BR-021).',
    requiresAppointment: false,
  },
  [ActorCode.ACT_07]: {
    code: ActorCode.ACT_07,
    title: 'Accountant',
    category: 'Staff',
    authorityBoundary: 'Evidence-backed ETB ledger only. Fee versions need Director approval (BR-023); payments are never deleted (BR-024).',
    requiresAppointment: false,
  },
  [ActorCode.ACT_08]: {
    code: ActorCode.ACT_08,
    title: 'Teacher',
    category: 'Academic',
    authorityBoundary: 'Scoped to assigned classes and subjects (BR-017). Submitted marks require Dept Head & Head of Grade approval (BR-018).',
    requiresAppointment: false,
  },
  [ActorCode.ACT_09]: {
    code: ActorCode.ACT_09,
    title: 'Department Head',
    category: 'Academic',
    authorityBoundary: 'Active Department Head appointment. Scoped to appointed department; self-submitted marks cannot be self-approved (IC-05).',
    requiresAppointment: true,
  },
  [ActorCode.ACT_10]: {
    code: ActorCode.ACT_10,
    title: 'Head of Grade',
    category: 'Academic',
    authorityBoundary: 'Active Head of Grade appointment. Scoped to appointed grade; self-submitted marks cannot be self-approved (BR-018).',
    requiresAppointment: true,
  },
  [ActorCode.ACT_11]: {
    code: ActorCode.ACT_11,
    title: 'Student',
    category: 'Academic',
    authorityBoundary: 'Personal student view (BR-016). Displays published results and verified fee balances only.',
    requiresAppointment: false,
  },
  [ActorCode.ACT_12]: {
    code: ActorCode.ACT_12,
    title: 'Parent / Guardian',
    category: 'Family',
    authorityBoundary: 'Verified family access (BR-014). Shows only verified linked children and permitted academic/financial categories.',
    requiresAppointment: false,
  },
  [ActorCode.ACT_13]: {
    code: ActorCode.ACT_13,
    title: 'Public Visitor / Applicant',
    category: 'Public',
    authorityBoundary: 'Public & pre-enrollment portal (BR-033). Enrolled student access activates only after Registrar enrollment.',
    requiresAppointment: false,
  },
  [ActorCode.ACT_14]: {
    code: ActorCode.ACT_14,
    title: 'IT Support Officer',
    category: 'Staff',
    authorityBoundary: 'Technical support only (BR-030). Passwords are never viewed or set by staff (SR-09); domain records cannot be edited.',
    requiresAppointment: false,
  },
  [ActorCode.ACT_15]: {
    code: ActorCode.ACT_15,
    title: 'School Board / Management Committee',
    category: 'Governance',
    authorityBoundary: 'Governance review scope (TBD-15). Access is strictly bounded to records inside assigned review packs (SC-07).',
    requiresAppointment: false,
  },
  [ActorCode.ACT_16]: {
    code: ActorCode.ACT_16,
    title: 'Auditor & Inspector',
    category: 'Audit',
    authorityBoundary: 'Read-only institutional audit, telemetry inspection, and compliance oversight across immutable logs, finance receipts, and verified records.',
    requiresAppointment: false,
  },
};

/**
 * User-facing role names. Internal actor codes (ACT-01..ACT-16) stay in code, URLs,
 * APIs and audit storage; anything a person reads on screen uses these names instead.
 */
export const ACTOR_DISPLAY_NAMES: Record<ActorCode, string> = {
  [ActorCode.ACT_01]: 'Super Admin',
  [ActorCode.ACT_02]: 'Administrator',
  [ActorCode.ACT_03]: 'Director',
  [ActorCode.ACT_04]: 'Registrar',
  [ActorCode.ACT_05]: 'Admission Officer',
  [ActorCode.ACT_06]: 'Human Resource Officer',
  [ActorCode.ACT_07]: 'Finance Officer',
  [ActorCode.ACT_08]: 'Teacher',
  [ActorCode.ACT_09]: 'Department Head',
  [ActorCode.ACT_10]: 'Head of Grade',
  [ActorCode.ACT_11]: 'Student',
  [ActorCode.ACT_12]: 'Parent / Guardian',
  [ActorCode.ACT_13]: 'Applicant',
  [ActorCode.ACT_14]: 'IT Support Officer',
  [ActorCode.ACT_15]: 'Board Member',
  [ActorCode.ACT_16]: 'Auditor',
};

const ACTOR_CODE_TOKEN = /\bACT[-_ ]?(0[1-9]|1[0-6])\b/gi;

/**
 * Returns the readable role name for an actor code. Accepts 'ACT-07', 'ACT_07' or the enum value.
 * Unknown values fall back to `fallback` (or the input itself when it is not an actor code).
 */
export function getActorDisplayName(code: ActorCode | string | null | undefined, fallback = 'User'): string {
  if (!code) return fallback;
  const normalized = String(code).trim().toUpperCase().replace(/[_ ]/, '-');
  const match = /^ACT-(0[1-9]|1[0-6])$/.exec(normalized);
  if (match) return ACTOR_DISPLAY_NAMES[`ACT-${match[1]}` as ActorCode];
  return /^ACT[-_ ]?\d+$/i.test(String(code).trim()) ? fallback : String(code);
}

/** Replaces any actor code tokens inside free text (e.g. an API message) with readable role names. */
export function replaceActorCodesInText(text: string): string {
  return text.replace(ACTOR_CODE_TOKEN, (_m, num: string) => ACTOR_DISPLAY_NAMES[`ACT-${num}` as ActorCode]);
}
