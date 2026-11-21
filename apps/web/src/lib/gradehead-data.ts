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
  id: 'grh-bethlehem-001',
  fullName: 'Bethlehem Assefa Tefera',
  staffId: 'STF-GRH-010',
  roleTitle: 'Head of Grade 11 & Pastoral Care Director',
  email: 'gradehead.bethlehem@mafed.edu.et',
  phone: '+251 91 198 7654',
  officeLocation: 'Grade 11 Pastoral & Academic Leadership Suite, 2nd Floor, Senior Secondary Block, Bole HQ',
  assignedGrade: 'Grade 11',
  cohortSections: ['11-A (STEM)', '11-B (STEM)', '11-C (Social)', '11-D (Social)'],
  totalCohortStudents: 152,
  academicYear: '2025/2026 Academic Year (Semester II)',
  authorityStatement:
    'Head of Grade leads Grade 11 cohort pastoral care, section balancing, at-risk academic triage, and disciplinary hearings (Level 1 & Level 2). Level 3 Suspensions require Director escalation. Expulsions require Director approval and School Board ratification per BR-016.',
};

export const INITIAL_DISCIPLINARY_CASES: DisciplinaryCaseItem[] = [
  {
    id: 'case-001',
    caseNumber: 'DISC-2026-012',
    studentName: 'Dawit Alemu Haile',
    studentId: 'STD-2024-0019',
    section: '11-A',
    incidentType: 'Repeated unexcused lab absences & safety non-compliance',
    severity: 'LEVEL_3_SUSPENSION_REVIEW',
    status: 'ESCALATED_TO_DIRECTOR',
    reportedAt: 'Today, 08:30 AM',
    reportedBy: 'Kassahun Tadesse (Lab Technician)',
    details: 'Student repeatedly entered Advanced Chemistry laboratory without protective equipment and bypassed chemical storage checkouts.',
    hearingNotes: 'Hearing held with Student and Science Dept Head. Severe protocol breach identified. Recommended 3-day suspension to Director.',
  },
  {
    id: 'case-002',
    caseNumber: 'DISC-2026-013',
    studentName: 'Yared Getachew Bekele',
    studentId: 'STD-2024-0088',
    section: '11-C',
    incidentType: 'Classroom disturbance during midterm mock session',
    severity: 'LEVEL_1_WARNING',
    status: 'INVESTIGATING',
    reportedAt: 'Yesterday, 02:00 PM',
    reportedBy: 'Hiwot Kebede (English Faculty)',
    details: 'Refusal to follow exam seating protocol and repeated verbal interruptions during standardized mock examination.',
    hearingNotes: 'Counseling scheduled for Friday morning.',
  },
  {
    id: 'case-003',
    caseNumber: 'DISC-2026-014',
    studentName: 'Blen Tesfaye Girma',
    studentId: 'STD-2024-0045',
    section: '11-B',
    incidentType: 'Cyberbullying and unauthorized group chat defamation',
    severity: 'LEVEL_2_PARENT_CONFERENCE',
    status: 'OPEN',
    reportedAt: 'Nov 18, 2026, 11:15 AM',
    reportedBy: 'Bethlehem Assefa (Head of Grade)',
    details: 'Circulation of defamatory memes targeting Grade 11 class representative.',
    hearingNotes: 'Mandatory restorative meeting summoned with guardians.',
  },
  {
    id: 'case-004',
    caseNumber: 'DISC-2026-011',
    studentName: 'Natnael Kassa Worku',
    studentId: 'STD-2024-0062',
    section: '11-D',
    incidentType: 'Off-campus uniform violation and curfew breach',
    severity: 'LEVEL_1_WARNING',
    status: 'RESOLVED',
    reportedAt: 'Nov 14, 2026, 09:00 AM',
    reportedBy: 'Security Lead Solomon',
    details: 'Found outside school gates during school hours without gate pass.',
    hearingNotes: 'Counseling completed; student signed academic conduct pledge.',
    restorativeOutcome: 'Written reflection submitted and 2 hours of library peer tutoring completed.',
  },
];

export const INITIAL_COHORT_SECTIONS: CohortSectionSummary[] = [
  {
    sectionCode: '11-A',
    stream: 'Natural Science (STEM)',
    homeroomTeacher: 'Dr. Getachew Kassa',
    studentCount: 38,
    maleCount: 20,
    femaleCount: 18,
    averageGpa: 3.48,
    attendancePct: 97.6,
    roomNumber: 'Secondary Block B-201',
  },
  {
    sectionCode: '11-B',
    stream: 'Natural Science (STEM)',
    homeroomTeacher: 'Mrs. Sara Hailu',
    studentCount: 38,
    maleCount: 19,
    femaleCount: 19,
    averageGpa: 3.42,
    attendancePct: 96.9,
    roomNumber: 'Secondary Block B-202',
  },
  {
    sectionCode: '11-C',
    stream: 'Social Science',
    homeroomTeacher: 'Mr. Henok Alemayehu',
    studentCount: 38,
    maleCount: 18,
    femaleCount: 20,
    averageGpa: 3.28,
    attendancePct: 97.1,
    roomNumber: 'Senior Wing C-104',
  },
  {
    sectionCode: '11-D',
    stream: 'Social Science',
    homeroomTeacher: 'Ms. Bethlehem Assefa',
    studentCount: 38,
    maleCount: 21,
    femaleCount: 17,
    averageGpa: 3.32,
    attendancePct: 96.8,
    roomNumber: 'Senior Wing C-105',
  },
];

export const INITIAL_ACADEMIC_PROBATION: AcademicProbationItem[] = [
  {
    id: 'prob-001',
    studentId: 'STD-2024-0088',
    studentName: 'Yared Getachew Bekele',
    section: '11-C',
    currentGpa: 1.84,
    failingSubjects: ['Economics & Financial Literacy', 'World History'],
    riskLevel: 'CRITICAL_PROBATION',
    mentorTeacher: 'Mr. Henok Alemayehu',
    actionPlan: 'Compulsory afternoon tutorial sessions Mon/Wed and bi-weekly progress review with Head of Grade.',
    status: 'ACTIVE',
  },
  {
    id: 'prob-002',
    studentId: 'STD-2024-0019',
    studentName: 'Dawit Alemu Haile',
    section: '11-A',
    currentGpa: 1.95,
    failingSubjects: ['Advanced Chemistry', 'Applied Physics'],
    riskLevel: 'CRITICAL_PROBATION',
    mentorTeacher: 'Dr. Getachew Kassa',
    actionPlan: 'Assigned lab peer partner and mandatory homework clinic.',
    status: 'ACTIVE',
  },
  {
    id: 'prob-003',
    studentId: 'STD-2024-0104',
    studentName: 'Ephrem Teshome Desta',
    section: '11-B',
    currentGpa: 2.12,
    failingSubjects: ['Calculus & Analytic Geometry'],
    riskLevel: 'ACADEMIC_WARNING',
    mentorTeacher: 'Mrs. Sara Hailu',
    actionPlan: 'Targeted weekly calculus problem sets and teacher check-ins.',
    status: 'ACTIVE',
  },
  {
    id: 'prob-004',
    studentId: 'STD-2024-0071',
    studentName: 'Rahel Girma Zewde',
    section: '11-D',
    currentGpa: 2.24,
    failingSubjects: ['Geography of the Horn'],
    riskLevel: 'IMPROVING',
    mentorTeacher: 'Ms. Bethlehem Assefa',
    actionPlan: 'Weekly map-work review; student showed 12% improvement on mock exam.',
    status: 'UNDER_REVIEW',
  },
];

export const INITIAL_ATTENDANCE_INTERVENTIONS: AttendanceInterventionItem[] = [
  {
    id: 'att-001',
    studentId: 'STD-2024-0088',
    studentName: 'Yared Getachew Bekele',
    section: '11-C',
    totalAbsences: 11,
    unexcusedAbsences: 7,
    absenceRatePct: 16.4,
    triggerReason: '>15% Absence threshold exceeded (BR-010)',
    guardianName: 'Getachew Bekele (Father)',
    guardianPhone: '+251 91 234 5678',
    interventionStatus: 'PENDING_SUMMONS',
    flaggedDate: '2026-11-19',
  },
  {
    id: 'att-002',
    studentId: 'STD-2024-0019',
    studentName: 'Dawit Alemu Haile',
    section: '11-A',
    totalAbsences: 9,
    unexcusedAbsences: 5,
    absenceRatePct: 13.8,
    triggerReason: '3 consecutive unexcused lab periods',
    guardianName: 'Alemu Haile (Father)',
    guardianPhone: '+251 91 345 6789',
    interventionStatus: 'CONFERENCE_SCHEDULED',
    flaggedDate: '2026-11-20',
  },
  {
    id: 'att-003',
    studentId: 'STD-2024-0112',
    studentName: 'Selamawit Tadesse Ayalew',
    section: '11-B',
    totalAbsences: 6,
    unexcusedAbsences: 4,
    absenceRatePct: 9.1,
    triggerReason: 'Frequent Monday morning absences',
    guardianName: 'Tadesse Ayalew (Father)',
    guardianPhone: '+251 91 456 7890',
    interventionStatus: 'UNDER_OBSERVATION',
    flaggedDate: '2026-11-15',
  },
];

export const INITIAL_HOUSE_POINTS: HousePointsItem[] = [
  {
    houseId: 'hse-abay',
    houseName: 'Abay',
    colorHex: '#1E40AF', // Blue
    motto: 'Strength, Perseverance & Wisdom',
    totalPoints: 1420,
    prefectLead: 'Nahom Daniel (Grade 12)',
    grade11Points: 480,
    recentMerit: '+50 points for Inter-Grade Science Olympiad Victory',
  },
  {
    houseId: 'hse-awash',
    houseName: 'Awash',
    colorHex: '#047857', // Emerald
    motto: 'Vigor, Vitality & Community Service',
    totalPoints: 1385,
    prefectLead: 'Helen Tesfaye (Grade 12)',
    grade11Points: 450,
    recentMerit: '+30 points for Campus Recycling & Eco-Drive Initiative',
  },
  {
    houseId: 'hse-wabi',
    houseName: 'Wabi Shebelle',
    colorHex: '#D97706', // Gold / Amber
    motto: 'Honor, Integrity & Excellence',
    totalPoints: 1450,
    prefectLead: 'Blen Solomon (Grade 12)',
    grade11Points: 510,
    recentMerit: '+40 points for Model United Nations Debate Championship',
  },
  {
    houseId: 'hse-baro',
    houseName: 'Baro',
    colorHex: '#B91C1C', // Red
    motto: 'Courage, Resilience & Brotherhood',
    totalPoints: 1360,
    prefectLead: 'Kaleb Getachew (Grade 12)',
    grade11Points: 430,
    recentMerit: '+25 points for Inter-House Track & Field Relay 1st Place',
  },
];

export const INITIAL_PARENT_CONFERENCES: ParentConferenceItem[] = [
  {
    id: 'conf-001',
    conferenceId: 'CONF-2026-088',
    studentName: 'Dawit Alemu Haile',
    studentId: 'STD-2024-0019',
    section: '11-A',
    guardianName: 'Alemu Haile',
    scheduledDate: '2026-11-24',
    scheduledTime: '10:00 AM',
    agenda: 'Level 3 Laboratory Safety Violation & Academic Probation Recovery',
    status: 'SCHEDULED',
  },
  {
    id: 'conf-002',
    conferenceId: 'CONF-2026-089',
    studentName: 'Blen Tesfaye Girma',
    studentId: 'STD-2024-0045',
    section: '11-B',
    guardianName: 'Tesfaye Girma',
    scheduledDate: '2026-11-25',
    scheduledTime: '02:30 PM',
    agenda: 'Level 2 Social Media Defamation Inquiry & Restorative Compact',
    status: 'SCHEDULED',
  },
  {
    id: 'conf-003',
    conferenceId: 'CONF-2026-085',
    studentName: 'Natnael Kassa Worku',
    studentId: 'STD-2024-0062',
    section: '11-D',
    guardianName: 'Kassa Worku',
    scheduledDate: '2026-11-16',
    scheduledTime: '11:00 AM',
    agenda: 'Off-Campus Uniform & Gate Pass Disciplinary Follow-up',
    status: 'COMPLETED',
    outcomeAgreement: 'Guardian agreed to verify morning arrival times; student completed reflective essay.',
  },
];

export const INITIAL_GRADE_HEAD_METRICS: GradeHeadMetrics = {
  totalStudents: 152,
  totalSections: 4,
  averageCohortAttendance: 97.1,
  activeProbationCount: 4,
  openDisciplinaryCases: 3,
  scheduledConferences: 2,
  cohortGpa: 3.37,
};
