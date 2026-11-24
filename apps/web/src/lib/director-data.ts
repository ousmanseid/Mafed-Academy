/**
 * MAFED School Management System — School Director Domain Engine & Authoritative Data Store
 * Actor: ACT-03 (School Director / Executive Head of School)
 * Primary Documentation References:
 * - FR-001, FR-005, FR-007, FR-009, FR-020, FR-021
 * - WF-13 (Leadership Appointments Lifecycle: BR-021, BR-022, IC-11)
 * - WF-14 (Executive Disciplinary Appeals Governance)
 * - MOD-09 & IC-06 (Post-Publication Grade Amendment Sign-Off)
 * - COM-01 (Authoritative Institutional Circulars & Decrees)
 */

export interface DirectorProfile {
  id: string;
  fullName: string;
  title: string;
  academicTitle: string;
  highestDegree: string;
  email: string;
  phone: string;
  officeLocation: string;
  tenureStartYear: string;
  executiveStatement: string;
  appointedByBoardDate: string;
}

export interface ExecutiveAppealItem {
  id: string;
  ticketNumber: string; // e.g. APL-2026-001
  type: 'DISCIPLINARY' | 'MARK_CHANGE' | 'STAFF_LEAVE' | 'TUITION_WAIVER';
  title: string;
  applicantOrSubject: string;
  subjectCodeOrId?: string;
  submittedBy: string;
  submittedByRole: string;
  submittedAt: string;
  status: 'PENDING_DIRECTOR_REVIEW' | 'APPROVED' | 'REJECTED';
  priority: 'HIGH' | 'MEDIUM';
  description: string;
  justificationAttachment?: string;
  decisionDate?: string;
  decisionRationale?: string;
  decidedByDirector?: string;
}

export interface LeadershipAppointmentItem {
  id: string;
  appointmentRef: string; // e.g. APT-2026-012
  leaderName: string;
  staffId: string;
  roleTitle: 'Department Head' | 'Head of Grade' | 'Academic Supervisor' | 'Curriculum Coordinator';
  departmentOrGrade: string;
  startDate: string;
  endDate: string; // Mandated IC-11 date constraint
  status: 'Draft' | 'Active' | 'Ended' | 'Revoked';
  appointedBy: string;
  appointedAt: string;
  revocationReason?: string;
  revokedAt?: string;
}

export interface InstitutionalMetrics {
  totalEnrollment: number;
  boleCampusEnrollment: number;
  sarisCampusEnrollment: number;
  enrolledMale: number;
  enrolledFemale: number;
  totalFacultyCount: number;
  facultyAttendanceRate: number;
  studentAverageGpa: number;
  studentAttendanceRate: number;
  totalBudgetEtb: number;
  collectedFeesEtb: number;
  collectionProgressPct: number;
  activeSectionsCount: number;
  stemScholarsPct: number;
}

export interface DirectorCircular {
  id: string;
  circularNumber: string; // e.g. DIR-CIR-2026-008
  title: string;
  summary: string;
  content: string;
  targetAudience: 'All School Community' | 'Faculty & Staff' | 'Parents & Guardians' | 'Secondary Scholars';
  publishedDate: string;
  isUrgent?: boolean;
  signedBy: string;
}

export const INITIAL_DIRECTOR_PROFILE: DirectorProfile = {
  id: '',
  fullName: '',
  title: '',
  academicTitle: '',
  highestDegree: '',
  email: '',
  phone: '',
  officeLocation: '',
  tenureStartYear: '',
  executiveStatement: '',
  appointedByBoardDate: '',
}; // ZERO-MOCK: fabricated records removed

export const INITIAL_INSTITUTIONAL_METRICS: InstitutionalMetrics = {
  totalEnrollment: 0,
  boleCampusEnrollment: 0,
  sarisCampusEnrollment: 0,
  enrolledMale: 0,
  enrolledFemale: 0,
  totalFacultyCount: 0,
  facultyAttendanceRate: 0,
  studentAverageGpa: 0,
  studentAttendanceRate: 0,
  totalBudgetEtb: 0,
  collectedFeesEtb: 0,
  collectionProgressPct: 0,
  activeSectionsCount: 0,
  stemScholarsPct: 0,
}; // ZERO-MOCK: fabricated records removed

export const INITIAL_EXECUTIVE_APPEALS: ExecutiveAppealItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_LEADERSHIP_APPOINTMENTS: LeadershipAppointmentItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_DIRECTOR_CIRCULARS: DirectorCircular[] = []; // ZERO-MOCK: fabricated records removed
