/**
 * MAFED School Management System — Human Resources Domain Engine & Authoritative Data Store
 * Actor: ACT-06 (Human Resources Officer / Faculty Lifecycle Lead)
 * Primary Documentation References:
 * - MOD-07 (Teacher Recruitment, Assignment & Leadership Appointments: Sec 7.1–7.3, 9.4, 16.2)
 * - MOD-11 (Human Resources & Employee Management: Ch 9, FR-019)
 * - WF-05 (Recruitment to Teaching Assignment: UC-17, UC-40, BR-021)
 * - WF-07 & UC-39 (Employee Record & Leave Administration: TC-055, TC-056)
 * - Boundary of Authority: HR administration scope. Final teacher hiring and leadership appointments require School Director approval (BR-021, TC-025). Cannot grant privileged system roles or edit academic marks.
 */

export interface HrOfficerProfile {
  id: string;
  fullName: string;
  staffId: string;
  roleTitle: string;
  email: string;
  phone: string;
  officeLocation: string;
  tenureStartYear: string;
  department: string;
  authorityStatement: string;
}

export interface EmployeeRecord {
  id: string;
  employeeCode: string; // e.g. EMP-2026-0012
  fullName: string;
  gender: 'MALE' | 'FEMALE';
  email: string;
  phone: string; // Ethiopian format: +251 9...
  nationalIdOrKebele: string; // Mandatory National ID / Kebele
  department: string;
  roleTitle: string;
  employmentType: 'FULL_TIME' | 'CONTRACT' | 'PART_TIME';
  hireDate: string;
  tenureYears: number;
  salaryMonthlyEtb: number;
  contractStatus: 'Active' | 'Under Review' | 'Terminated';
  credentialStatus: 'Verified' | 'Pending Document';
  campusAllocation: 'Bole Campus (HQ)' | 'Saris Campus' | 'Consolidated';
}

export interface JobVacancyItem {
  id: string;
  vacancyCode: string; // e.g. VAC-2026-001
  title: string;
  department: string;
  openPositions: number;
  qualificationRequired: string;
  deadlineDate: string;
  status: 'Open' | 'Shortlisting' | 'Closed';
  applicantsCount: number;
  postedDate: string;
}

export interface CandidateApplication {
  id: string;
  applicationCode: string; // e.g. CAN-2026-0042
  candidateName: string;
  vacancyCode: string;
  vacancyTitle: string;
  email: string;
  phone: string;
  degree: string;
  yearsExperience: number;
  interviewScore?: number; // 0 - 100
  status: 'Submitted' | 'Shortlisted' | 'Interviewed' | 'SelectedForDirector' | 'Hired' | 'Rejected';
  directorApprovalStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
  rejectionReason?: string;
  submittedAt: string;
}

export interface LeaveRequestItem {
  id: string;
  leaveRef: string; // e.g. LV-2026-001
  employeeName: string;
  employeeCode: string;
  department: string;
  leaveType: 'ANNUAL' | 'SICK' | 'MATERNITY' | 'EMERGENCY' | 'RESEARCH';
  startDate: string;
  endDate: string;
  daysCount: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reason: string;
  substituteTeacher?: string;
  decisionDate?: string;
  decidedBy?: string;
}

export interface CredentialAuditItem {
  id: string;
  employeeCode: string;
  employeeName: string;
  qualificationName: string;
  institutionName: string;
  graduationYear: number;
  moeEquivalenceCertified: boolean;
  status: 'Verified' | 'Pending Verification';
  verifiedDate?: string;
}

export interface HrMetrics {
  totalStaffCount: number;
  fullTimeCount: number;
  contractCount: number;
  activeVacanciesCount: number;
  pendingLeavesCount: number;
  pendingDirectorHiringCount: number;
  facultyRetentionPct: number;
  monthlyPayrollEtb: number;
}

export const INITIAL_HR_OFFICER_PROFILE: HrOfficerProfile = {
  id: '',
  fullName: '',
  staffId: '',
  roleTitle: '',
  email: '',
  phone: '',
  officeLocation: '',
  tenureStartYear: '',
  department: '',
  authorityStatement: '',
}; // ZERO-MOCK: fabricated records removed

export const INITIAL_EMPLOYEES: EmployeeRecord[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_VACANCIES: JobVacancyItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_CANDIDATES: CandidateApplication[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_LEAVE_REQUESTS: LeaveRequestItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_CREDENTIAL_AUDITS: CredentialAuditItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_HR_METRICS: HrMetrics = {
  totalStaffCount: 0,
  fullTimeCount: 0,
  contractCount: 0,
  activeVacanciesCount: 0,
  pendingLeavesCount: 0,
  pendingDirectorHiringCount: 0,
  facultyRetentionPct: 0,
  monthlyPayrollEtb: 0,
}; // ZERO-MOCK: fabricated records removed
