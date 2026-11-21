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
  id: 'dir-girma-003',
  fullName: 'Dr. Girma Haile Mekonnen',
  title: 'School Director & Executive Head',
  academicTitle: 'Dr.',
  highestDegree: 'Ph.D. in Educational Leadership & Policy Studies (Addis Ababa University / Univ of Sussex)',
  email: 'director@mafed.edu.et',
  phone: '+251 11 663 2100',
  officeLocation: 'Executive Suite, Office of the Director, Bole Bulbula HQ',
  tenureStartYear: '2018',
  executiveStatement:
    'Fostering academic rigor, moral integrity, and technological innovation across all MAFED educational pathways.',
  appointedByBoardDate: '2018-07-01',
};

export const INITIAL_INSTITUTIONAL_METRICS: InstitutionalMetrics = {
  totalEnrollment: 1240,
  boleCampusEnrollment: 840,
  sarisCampusEnrollment: 400,
  enrolledMale: 642,
  enrolledFemale: 598,
  totalFacultyCount: 78,
  facultyAttendanceRate: 98.4,
  studentAverageGpa: 3.48,
  studentAttendanceRate: 94.2,
  totalBudgetEtb: 16000000,
  collectedFeesEtb: 14840000,
  collectionProgressPct: 92.8,
  activeSectionsCount: 32,
  stemScholarsPct: 62.5,
};

export const INITIAL_EXECUTIVE_APPEALS: ExecutiveAppealItem[] = [
  {
    id: 'apl-01',
    ticketNumber: 'APL-2026-001',
    type: 'DISCIPLINARY',
    title: 'Level-3 Suspension Appeal: Scholar Dawit Alemu (Grade 11-A)',
    applicantOrSubject: 'Dawit Alemu (STD-2026-0019)',
    subjectCodeOrId: 'STD-2026-0019',
    submittedBy: 'Bethlehem Assefa Tefera',
    submittedByRole: 'Head of Grade (ACT-10)',
    submittedAt: 'Today, 09:30 AM',
    status: 'PENDING_DIRECTOR_REVIEW',
    priority: 'HIGH',
    description:
      'Appeal submitted by parents regarding 10-day practical physics laboratory suspension. Student demonstrated full behavioral restitution.',
    justificationAttachment: 'Hayat_Clinic_Psychological_Assessment_Dawit.pdf',
  },
  {
    id: 'apl-02',
    ticketNumber: 'APL-2026-002',
    type: 'MARK_CHANGE',
    title: 'Post-Publication Grade Amendment: Grade 10-B Chemistry Midterm (Mark: 68 -> 84)',
    applicantOrSubject: 'Section 10-B Chemistry Coursework',
    subjectCodeOrId: 'CHEM-10B-MID',
    submittedBy: 'Samuel Mengistu Wolde',
    submittedByRole: 'Department Head Science (ACT-09)',
    submittedAt: 'Yesterday, 04:15 PM',
    status: 'PENDING_DIRECTOR_REVIEW',
    priority: 'MEDIUM',
    description:
      'Optical grading machine tabulation anomaly detected during Section 10-B Chemistry Midterm exam script remarking. Department Head verified script #41.',
    justificationAttachment: 'Verified_Exam_Script_Remark_Signed.pdf',
  },
  {
    id: 'apl-03',
    ticketNumber: 'APL-2026-003',
    type: 'STAFF_LEAVE',
    title: 'Senior Faculty Sabbatical / Extended Research Leave Request (30 Days)',
    applicantOrSubject: 'Kidanemariam Tesfaye (Senior Chemistry Lecturer)',
    subjectCodeOrId: 'STF-FAC-0014',
    submittedBy: 'Selamawit Desta Legesse',
    submittedByRole: 'HR Officer (ACT-06)',
    submittedAt: 'Nov 17, 02:00 PM',
    status: 'PENDING_DIRECTOR_REVIEW',
    priority: 'MEDIUM',
    description:
      'Request for 30-day doctoral research sabbatical in African Union STEM curriculum symposium. Substitute faculty allocated.',
    justificationAttachment: 'AU_Conference_Invitation_Letter.pdf',
  },
  {
    id: 'apl-04',
    ticketNumber: 'APL-2026-004',
    type: 'TUITION_WAIVER',
    title: 'Merit Scholarship & Financial Hardship Exemption (Grade 8 Scholar)',
    applicantOrSubject: 'Bethlehem Fikru Alemu (STD-2026-0104)',
    subjectCodeOrId: 'STD-2026-0104',
    submittedBy: 'Yared Shimelis Fekadu',
    submittedByRole: 'Accountant & Bursar (ACT-07)',
    submittedAt: 'Nov 14, 11:30 AM',
    status: 'APPROVED',
    priority: 'HIGH',
    description:
      'Academic Excellence Scholarship recommendation for Grade 8 Primary scholar with 3.90 GPA and National Science Olympiad honors.',
    decisionDate: '2026-11-15',
    decisionRationale:
      'Approved 25% institutional merit reduction based on outstanding academic ranking (MOD-08).',
    decidedByDirector: 'Dr. Girma Haile Mekonnen',
  },
];

export const INITIAL_LEADERSHIP_APPOINTMENTS: LeadershipAppointmentItem[] = [
  {
    id: 'apt-01',
    appointmentRef: 'APT-2026-001',
    leaderName: 'Samuel Mengistu Wolde',
    staffId: 'STF-DEP-0021',
    roleTitle: 'Department Head',
    departmentOrGrade: 'Natural Sciences Directorate',
    startDate: '2026-09-01',
    endDate: '2028-08-31', // Mandated IC-11 2-year term
    status: 'Active',
    appointedBy: 'Dr. Girma Haile Mekonnen',
    appointedAt: '2026-08-25',
  },
  {
    id: 'apt-02',
    appointmentRef: 'APT-2026-002',
    leaderName: 'Bethlehem Assefa Tefera',
    staffId: 'STF-GRD-0034',
    roleTitle: 'Head of Grade',
    departmentOrGrade: 'Secondary Cohorts (Grades 10 & 11)',
    startDate: '2026-09-01',
    endDate: '2027-08-31',
    status: 'Active',
    appointedBy: 'Dr. Girma Haile Mekonnen',
    appointedAt: '2026-08-26',
  },
  {
    id: 'apt-03',
    appointmentRef: 'APT-2026-003',
    leaderName: 'Mulugeta Bekele',
    staffId: 'STF-DEP-0045',
    roleTitle: 'Department Head',
    departmentOrGrade: 'Mathematics & Computer Studies',
    startDate: '2026-09-01',
    endDate: '2028-08-31',
    status: 'Active',
    appointedBy: 'Dr. Girma Haile Mekonnen',
    appointedAt: '2026-08-25',
  },
  {
    id: 'apt-04',
    appointmentRef: 'APT-2026-004',
    leaderName: 'Aster Desta',
    staffId: 'STF-DEP-0056',
    roleTitle: 'Department Head',
    departmentOrGrade: 'Languages & Social Humanities',
    startDate: '2026-12-01',
    endDate: '2028-11-30',
    status: 'Draft', // Draft awaiting Director approval (WF-13, BR-021)
    appointedBy: 'Dr. Girma Haile Mekonnen',
    appointedAt: '2026-11-18',
  },
];

export const INITIAL_DIRECTOR_CIRCULARS: DirectorCircular[] = [
  {
    id: 'dc-01',
    circularNumber: 'DIR-CIR-2026-009',
    title: 'Midterm Examination Decorum, Academic Integrity & Examination Hall Security',
    summary:
      'Authoritative guidelines on examination hall conduct, invigilator presence, and zero tolerance for academic malpractice.',
    content:
      'To all scholars, faculty supervisors, and invigilators:\n\nAs Semester I Mid-Term Examinations approach, all examination centers across Bole Bulbula and Saris campuses are subject to strict MoE standardized protocol. Candidates must present physical digital ID cards. Electronic communication devices are strictly banned from examination halls.\n\nDr. Girma Haile Mekonnen\nSchool Director',
    targetAudience: 'All School Community',
    publishedDate: '2026-11-20',
    isUrgent: true,
    signedBy: 'Dr. Girma Haile Mekonnen',
  },
  {
    id: 'dc-02',
    circularNumber: 'DIR-CIR-2026-008',
    title: 'Institutional STEM Laboratory Expansion & Cambridge Accreditation Milestones',
    summary:
      'Commissioning of New Advanced Robotics & Biotechnology Laboratories at Bole Campus.',
    content:
      'We are pleased to announce the formal commissioning of Science Laboratory Wing 2 at Bole Bulbula Campus. This facility advances our Cambridge International and National STEM pathways.\n\nOffice of the Director',
    targetAudience: 'All School Community',
    publishedDate: '2026-11-10',
    signedBy: 'Dr. Girma Haile Mekonnen',
  },
];
