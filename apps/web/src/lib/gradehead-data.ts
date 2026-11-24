/**
 * MAFED School Management System — Head of Grade Domain Engine & Authoritative Data Store
 * Actor: ACT-10 (Head of Grade / Pastoral & Academic Cohort Leadership)
 * Primary Documentation References:
 * - MOD-09 / WF-08 / BR-016 (Disciplinary Hearings, Pastoral Counseling & Sanctions)
 * - MOD-08 / WF-06 / BR-005 (Grade Cohort Academic Consensus & Mark Moderation)
 * - MOD-05 / BR-010 (Cross-Section Attendance Monitoring & Chronic Absenteeism Triage)
 * - MOD-03 (Section Balancing, Class Roster Distribution & Stream Quotas)
 * - MOD-13 (Student Leadership, Prefect Council & House System Governance)
 * - MOD-11 (Parent Intervention Conferences & Summons Register)
 * - MOD-14 (Keleme AI Pastoral Care, Behavioral Advisor & Intervention Scripts)
 * - Boundary of Authority: Head of Grade conducts Level 1 Warnings and Level 2 Parent Conferences. Level 3 Suspensions are reviewed and escalated to School Director (ACT-03). Expulsions require Director approval and School Board (ACT-15) ratification per BR-016.
 */

export interface GradeHeadProfile {
  id: string;
  fullName: string;
  staffId: string;
  roleTitle: string;
  email: string;
  phone: string;
  officeLocation: string;
  assignedGrade: string;
  cohortSections: string[];
  totalCohortStudents: number;
  academicYear: string;
  authorityStatement: string;
}

export interface DisciplinaryCaseItem {
  id: string;
  caseNumber: string;
  studentName: string;
  studentId: string;
  section: string;
  incidentType: string;
  severity: 'LEVEL_1_WARNING' | 'LEVEL_2_PARENT_CONFERENCE' | 'LEVEL_3_SUSPENSION_REVIEW';
  status: 'OPEN' | 'INVESTIGATING' | 'ESCALATED_TO_DIRECTOR' | 'RESOLVED';
  reportedAt: string;
  reportedBy: string;
  details: string;
  hearingNotes?: string;
  restorativeOutcome?: string;
}

export interface CohortSectionSummary {
  sectionCode: string;
  stream: 'Natural Science (STEM)' | 'Social Science';
  homeroomTeacher: string;
  studentCount: number;
  maleCount: number;
  femaleCount: number;
  averageGpa: number;
  attendancePct: number;
  roomNumber: string;
}

export interface AcademicProbationItem {
  id: string;
  studentId: string;
  studentName: string;
  section: string;
  currentGpa: number;
  failingSubjects: string[];
  riskLevel: 'CRITICAL_PROBATION' | 'ACADEMIC_WARNING' | 'IMPROVING';
  mentorTeacher: string;
  actionPlan: string;
  status: 'ACTIVE' | 'RESOLVED' | 'UNDER_REVIEW';
}

export interface AttendanceInterventionItem {
  id: string;
  studentId: string;
  studentName: string;
  section: string;
  totalAbsences: number;
  unexcusedAbsences: number;
  absenceRatePct: number;
  triggerReason: string;
  guardianName: string;
  guardianPhone: string;
  interventionStatus: 'PENDING_SUMMONS' | 'CONFERENCE_SCHEDULED' | 'UNDER_OBSERVATION' | 'RESOLVED';
  flaggedDate: string;
}

export interface HousePointsItem {
  houseId: string;
  houseName: 'Abay' | 'Awash' | 'Wabi Shebelle' | 'Baro';
  colorHex: string;
  motto: string;
  totalPoints: number;
  prefectLead: string;
  grade11Points: number;
  recentMerit: string;
}

export interface ParentConferenceItem {
  id: string;
  conferenceId: string;
  studentName: string;
  studentId: string;
  section: string;
  guardianName: string;
  scheduledDate: string;
  scheduledTime: string;
  agenda: string;
  status: 'SCHEDULED' | 'COMPLETED' | 'RESCHEDULED' | 'NO_SHOW';
  outcomeAgreement?: string;
}

export interface GradeHeadMetrics {
  totalStudents: number;
  totalSections: number;
  averageCohortAttendance: number;
  activeProbationCount: number;
  openDisciplinaryCases: number;
  scheduledConferences: number;
  cohortGpa: number;
}

export const INITIAL_GRADE_HEAD_PROFILE: GradeHeadProfile = {
  id: '',
  fullName: '',
  staffId: '',
  roleTitle: '',
  email: '',
  phone: '',
  officeLocation: '',
  assignedGrade: '',
  cohortSections: [],
  totalCohortStudents: 0,
  academicYear: '',
  authorityStatement: '',
}; // ZERO-MOCK: fabricated records removed

export const INITIAL_DISCIPLINARY_CASES: DisciplinaryCaseItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_COHORT_SECTIONS: CohortSectionSummary[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_ACADEMIC_PROBATION: AcademicProbationItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_ATTENDANCE_INTERVENTIONS: AttendanceInterventionItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_HOUSE_POINTS: HousePointsItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_PARENT_CONFERENCES: ParentConferenceItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_GRADE_HEAD_METRICS: GradeHeadMetrics = {
  totalStudents: 0,
  totalSections: 0,
  averageCohortAttendance: 0,
  activeProbationCount: 0,
  openDisciplinaryCases: 0,
  scheduledConferences: 0,
  cohortGpa: 0,
}; // ZERO-MOCK: fabricated records removed
