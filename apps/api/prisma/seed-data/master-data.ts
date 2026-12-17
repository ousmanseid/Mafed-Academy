/**
 * MAFED Academy SMIS — Foundational Master Data
 * Authoritative baseline for Roles, Permissions, Grades 9–12, Streams 11–12, Departments & Subjects.
 */

import { ActorCode, ACTOR_REGISTRY } from '@mafed/shared';

export const SEED_ROLES = Object.values(ACTOR_REGISTRY).map((actor) => ({
  code: actor.code,
  name: actor.title,
  isSystemRole: true,
  authorityBoundary: actor.authorityBoundary,
}));

export const SEED_PERMISSIONS = [
  // MOD-01 Identity & Access
  { code: 'iam.users.manage', moduleCode: 'MOD-01', description: 'Create, suspend and manage user accounts' },
  { code: 'iam.roles.manage', moduleCode: 'MOD-01', description: 'Assign and revoke user roles' },
  { code: 'iam.sessions.revoke', moduleCode: 'MOD-01', description: 'Revoke active user sessions' },
  { code: 'iam.config.manage', moduleCode: 'MOD-01', description: 'Update system configuration and feature flags' },

  // MOD-02 Admissions
  { code: 'admissions.campaign.manage', moduleCode: 'MOD-02', description: 'Create and configure admission campaigns' },
  { code: 'admissions.application.review', moduleCode: 'MOD-02', description: 'Review applications and verify documents' },
  { code: 'admissions.decision.make', moduleCode: 'MOD-02', description: 'Record admission decisions (Accept/Reject/Waitlist)' },
  { code: 'admissions.offer.issue', moduleCode: 'MOD-02', description: 'Issue and expire admission offers' },

  // MOD-03 & 04 & 05 Students & Guardians
  { code: 'students.enrollment.confirm', moduleCode: 'MOD-03', description: 'Confirm official enrollment and mint Student ID' },
  { code: 'students.dossier.view', moduleCode: 'MOD-03', description: 'View student profile and academic dossier' },
  { code: 'parents.link.verify', moduleCode: 'MOD-05', description: 'Verify and grant portal access to guardians' },

  // MOD-06 Academics
  { code: 'academics.structure.manage', moduleCode: 'MOD-06', description: 'Configure academic years, terms, sections and classrooms' },
  { code: 'academics.curriculum.manage', moduleCode: 'MOD-06', description: 'Manage grade curricula and subjects' },
  { code: 'academics.timetable.publish', moduleCode: 'MOD-06', description: 'Build and publish conflict-free timetables' },

  // MOD-07 & 11 HR & Staff
  { code: 'hr.employees.manage', moduleCode: 'MOD-11', description: 'Manage employee profiles and employment contracts' },
  { code: 'hr.recruitment.manage', moduleCode: 'MOD-07', description: 'Manage vacancies, interviews and evaluations' },
  { code: 'hr.hiring.approve', moduleCode: 'MOD-07', description: 'School Director approval for teacher hiring' },
  { code: 'staff.appointments.manage', moduleCode: 'MOD-07', description: 'Appoint and terminate Department Heads and Heads of Grade' },
  { code: 'staff.assignments.manage', moduleCode: 'MOD-07', description: 'Assign teachers to classes and subjects' },

  // MOD-08 Teaching Operations
  { code: 'teaching.attendance.record', moduleCode: 'MOD-08', description: 'Record daily section attendance' },
  { code: 'teaching.attendance.correct', moduleCode: 'MOD-08', description: 'Approve non-destructive attendance corrections' },
  { code: 'teaching.assignments.manage', moduleCode: 'MOD-08', description: 'Publish coursework assignments and grade submissions' },

  // MOD-09 Examinations & Marks
  { code: 'exams.marks.submit', moduleCode: 'MOD-09', description: 'Enter raw marks and submit section marks package' },
  { code: 'exams.marks.approve_subject', moduleCode: 'MOD-09', description: 'Department Head approval of subject marks' },
  { code: 'exams.marks.approve_grade', moduleCode: 'MOD-09', description: 'Head of Grade approval of grade results' },
  { code: 'exams.results.publish', moduleCode: 'MOD-09', description: 'Registrar official publication of term results' },
  { code: 'exams.results.correct', moduleCode: 'MOD-09', description: 'Authorise post-publication correction version' },

  // MOD-10 Finance
  { code: 'finance.fees.propose', moduleCode: 'MOD-10', description: 'Draft and propose fee version schedules' },
  { code: 'finance.fees.approve', moduleCode: 'MOD-10', description: 'Director approval of fee schedules' },
  { code: 'finance.invoices.generate', moduleCode: 'MOD-10', description: 'Generate student invoices and monthly obligations' },
  { code: 'finance.payments.verify', moduleCode: 'MOD-10', description: 'Verify payment transactions and bank slips' },
  { code: 'finance.payments.allocate', moduleCode: 'MOD-10', description: 'Allocate payments to monthly obligations' },
  { code: 'finance.refunds.manage', moduleCode: 'MOD-10', description: 'Process refunds and authorized ledger adjustments' },

  // MOD-12 & 13 Comms & Governance
  { code: 'comms.announcements.publish', moduleCode: 'MOD-13', description: 'Publish targeted school announcements' },
  { code: 'comms.requests.manage', moduleCode: 'MOD-13', description: 'Triage and resolve institutional requests and complaints' },
  { code: 'governance.cases.manage', moduleCode: 'MOD-12', description: 'Manage School Board review packs and governance cases' },

  // MOD-14, 15, 16 AI, Reports & Ops
  { code: 'keleme.knowledge.curate', moduleCode: 'MOD-14', description: 'Upload and approve knowledge documents for Keleme RAG' },
  { code: 'reports.view_scoped', moduleCode: 'MOD-15', description: 'Generate and export role-scoped analytical reports' },
  { code: 'ops.audit.view', moduleCode: 'MOD-16', description: 'Inspect append-only system audit trails' },
  { code: 'ops.backups.manage', moduleCode: 'MOD-16', description: 'Trigger encrypted backups and restore rehearsals' },
];

export const SEED_GRADES = [
  { gradeNumber: 9, name: 'Grade 9', requiresStream: false },
  { gradeNumber: 10, name: 'Grade 10', requiresStream: false },
  { gradeNumber: 11, name: 'Grade 11', requiresStream: true },
  { gradeNumber: 12, name: 'Grade 12', requiresStream: true },
];

export const SEED_STREAMS = [
  { code: 'NATURAL_SCIENCE', name: 'Natural Science' },
  { code: 'SOCIAL_SCIENCE', name: 'Social Science' },
];

export const SEED_DEPARTMENTS = [
  { code: 'MATH', name: 'Mathematics Department' },
  { code: 'NAT_SCI', name: 'Natural Sciences Department' },
  { code: 'SOC_SCI', name: 'Social Sciences & Humanities' },
  { code: 'LANG', name: 'Languages Department' },
  { code: 'TECH', name: 'Information Technology & Vocational' },
  { code: 'HPE', name: 'Health & Physical Education' },
];

export const SEED_SUBJECTS = [
  { deptCode: 'LANG', code: 'ENG', name: 'English' },
  { deptCode: 'LANG', code: 'MTL', name: 'Amharic (or regional mother tongue)' },
  { deptCode: 'MATH', code: 'MATH', name: 'Mathematics' },
  { deptCode: 'NAT_SCI', code: 'BIO', name: 'Biology' },
  { deptCode: 'NAT_SCI', code: 'CHEM', name: 'Chemistry' },
  { deptCode: 'NAT_SCI', code: 'PHYS', name: 'Physics' },
  { deptCode: 'NAT_SCI', code: 'AGRI', name: 'Agriculture' },
  { deptCode: 'SOC_SCI', code: 'GEOG', name: 'Geography' },
  { deptCode: 'SOC_SCI', code: 'HIST', name: 'History' },
  { deptCode: 'SOC_SCI', code: 'ECON', name: 'Economics' },
  { deptCode: 'SOC_SCI', code: 'CITZ', name: 'Citizenship Education' },
  { deptCode: 'TECH', code: 'IT', name: 'Information Technology (IT)' },
  { deptCode: 'HPE', code: 'HPE', name: 'Health and Physical Education (HPE)' },
];

export const SEED_ROLE_PERMISSIONS: Record<string, string[]> = {
  [ActorCode.ACT_01]: [
    'iam.users.manage',
    'iam.roles.manage',
    'iam.sessions.revoke',
    'iam.config.manage',
    'ops.audit.view',
    'ops.backups.manage',
    'reports.view_scoped',
  ],
  [ActorCode.ACT_02]: [
    'academics.structure.manage',
    'academics.curriculum.manage',
    'academics.timetable.publish',
    'staff.assignments.manage',
    'comms.announcements.publish',
    'comms.requests.manage',
    'students.dossier.view',
    'reports.view_scoped',
  ],
  [ActorCode.ACT_03]: [
    'admissions.campaign.manage',
    'admissions.decision.make',
    'students.dossier.view',
    'hr.hiring.approve',
    'staff.appointments.manage',
    'finance.fees.approve',
    'exams.results.correct',
    'comms.announcements.publish',
    'comms.requests.manage',
    'governance.cases.manage',
    'keleme.knowledge.curate',
    'reports.view_scoped',
  ],
  [ActorCode.ACT_04]: [
    'students.enrollment.confirm',
    'students.dossier.view',
    'parents.link.verify',
    'exams.results.publish',
    'reports.view_scoped',
  ],
  [ActorCode.ACT_05]: [
    'admissions.campaign.manage',
    'admissions.application.review',
    'admissions.decision.make',
    'admissions.offer.issue',
    'reports.view_scoped',
  ],
  [ActorCode.ACT_06]: [
    'hr.employees.manage',
    'hr.recruitment.manage',
    'staff.appointments.manage',
    'reports.view_scoped',
  ],
  [ActorCode.ACT_07]: [
    'finance.fees.propose',
    'finance.invoices.generate',
    'finance.payments.verify',
    'finance.payments.allocate',
    'finance.refunds.manage',
    'reports.view_scoped',
  ],
  [ActorCode.ACT_08]: [
    'teaching.attendance.record',
    'teaching.assignments.manage',
    'exams.marks.submit',
  ],
  [ActorCode.ACT_09]: [
    'academics.curriculum.manage',
    'teaching.assignments.manage',
    'exams.marks.approve_subject',
    'reports.view_scoped',
  ],
  [ActorCode.ACT_10]: [
    'teaching.attendance.correct',
    'exams.marks.approve_grade',
    'governance.cases.manage',
    'reports.view_scoped',
  ],
  [ActorCode.ACT_11]: [],
  [ActorCode.ACT_12]: [],
  [ActorCode.ACT_13]: [],
  [ActorCode.ACT_14]: [
    'iam.sessions.revoke',
    'ops.backups.manage',
    'keleme.knowledge.curate',
    'comms.requests.manage',
  ],
  [ActorCode.ACT_15]: [
    'governance.cases.manage',
    'reports.view_scoped',
  ],
  [ActorCode.ACT_16]: [
    'ops.audit.view',
    'reports.view_scoped',
  ],
};

export const SEED_CLASSROOMS = [
  { roomCode: 'R-101', building: 'Academic Block A', capacity: 45, roomType: 'Standard' },
  { roomCode: 'R-102', building: 'Academic Block A', capacity: 45, roomType: 'Standard' },
  { roomCode: 'R-103', building: 'Academic Block A', capacity: 45, roomType: 'Standard' },
  { roomCode: 'R-201', building: 'Academic Block B', capacity: 45, roomType: 'Standard' },
  { roomCode: 'R-202', building: 'Academic Block B', capacity: 45, roomType: 'Standard' },
  { roomCode: 'LAB-PHYS', building: 'Science Complex', capacity: 40, roomType: 'ScienceLab' },
  { roomCode: 'LAB-CHEM', building: 'Science Complex', capacity: 40, roomType: 'ScienceLab' },
  { roomCode: 'LAB-COMP', building: 'Technology Hub', capacity: 50, roomType: 'ComputerLab' },
];
