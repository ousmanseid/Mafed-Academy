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
  id: 'hr-selam-006',
  fullName: 'Selamawit Desta Legesse',
  staffId: 'STF-HR-0061',
  roleTitle: 'Human Resources Officer & Faculty Lifecycle Lead',
  email: 'hr@mafed.edu.et',
  phone: '+251 11 663 2106',
  officeLocation: 'Human Resources Directorate, 1st Floor, Admin Wing, Bole HQ',
  tenureStartYear: '2019',
  department: 'Human Resources & Talent Management Directorate',
  authorityStatement:
    'Responsible for talent acquisition administration, faculty contracts, statutory leave processing, and credential compliance. Final faculty appointments are chartered by the School Director.',
};

export const INITIAL_EMPLOYEES: EmployeeRecord[] = [
  {
    id: 'emp-01',
    employeeCode: 'EMP-2026-0001',
    fullName: 'Samuel Mengistu Wolde',
    gender: 'MALE',
    email: 'dept.science@mafed.edu.et',
    phone: '+251 91 123 4567',
    nationalIdOrKebele: 'ETH-AA-B7-849201',
    department: 'Natural Sciences Directorate',
    roleTitle: 'Department Head & Senior Physics Lecturer',
    employmentType: 'FULL_TIME',
    hireDate: '2019-09-01',
    tenureYears: 7,
    salaryMonthlyEtb: 38500,
    contractStatus: 'Active',
    credentialStatus: 'Verified',
    campusAllocation: 'Bole Campus (HQ)',
  },
  {
    id: 'emp-02',
    employeeCode: 'EMP-2026-0002',
    fullName: 'Bethlehem Assefa Tefera',
    gender: 'FEMALE',
    email: 'grade.head@mafed.edu.et',
    phone: '+251 91 234 5678',
    nationalIdOrKebele: 'ETH-AA-B3-109482',
    department: 'Secondary Directorate',
    roleTitle: 'Head of Grade & Senior English Faculty',
    employmentType: 'FULL_TIME',
    hireDate: '2021-09-01',
    tenureYears: 5,
    salaryMonthlyEtb: 34000,
    contractStatus: 'Active',
    credentialStatus: 'Verified',
    campusAllocation: 'Bole Campus (HQ)',
  },
  {
    id: 'emp-03',
    employeeCode: 'EMP-2026-0003',
    fullName: 'Mulugeta Bekele',
    gender: 'MALE',
    email: 'mulugeta.bekele@mafed.edu.et',
    phone: '+251 91 345 6789',
    nationalIdOrKebele: 'ETH-AA-K2-449102',
    department: 'Mathematics & Computer Studies',
    roleTitle: 'Department Head & Advanced Calculus Lead',
    employmentType: 'FULL_TIME',
    hireDate: '2020-09-01',
    tenureYears: 6,
    salaryMonthlyEtb: 36000,
    contractStatus: 'Active',
    credentialStatus: 'Verified',
    campusAllocation: 'Bole Campus (HQ)',
  },
  {
    id: 'emp-04',
    employeeCode: 'EMP-2026-0004',
    fullName: 'Aster Desta',
    gender: 'FEMALE',
    email: 'aster.desta@mafed.edu.et',
    phone: '+251 91 456 7890',
    nationalIdOrKebele: 'ETH-AA-B4-592810',
    department: 'Languages & Social Humanities',
    roleTitle: 'Department Head & Amharic Literature Lead',
    employmentType: 'FULL_TIME',
    hireDate: '2018-09-01',
    tenureYears: 8,
    salaryMonthlyEtb: 39000,
    contractStatus: 'Active',
    credentialStatus: 'Verified',
    campusAllocation: 'Bole Campus (HQ)',
  },
  {
    id: 'emp-05',
    employeeCode: 'EMP-2026-0005',
    fullName: 'Kidanemariam Tesfaye',
    gender: 'MALE',
    email: 'kidanemariam.tesfaye@mafed.edu.et',
    phone: '+251 91 567 8901',
    nationalIdOrKebele: 'ETH-AA-S1-994821',
    department: 'Natural Sciences Directorate',
    roleTitle: 'Senior Chemistry Lecturer',
    employmentType: 'FULL_TIME',
    hireDate: '2017-09-01',
    tenureYears: 9,
    salaryMonthlyEtb: 41000,
    contractStatus: 'Active',
    credentialStatus: 'Verified',
    campusAllocation: 'Bole Campus (HQ)',
  },
  {
    id: 'emp-06',
    employeeCode: 'EMP-2026-0006',
    fullName: 'Rahel Desta',
    gender: 'FEMALE',
    email: 'rahel.desta@mafed.edu.et',
    phone: '+251 91 678 9012',
    nationalIdOrKebele: 'ETH-AA-B5-339104',
    department: 'Natural Sciences Directorate',
    roleTitle: 'Assistant Physics Teacher',
    employmentType: 'FULL_TIME',
    hireDate: '2023-09-01',
    tenureYears: 3,
    salaryMonthlyEtb: 24500,
    contractStatus: 'Active',
    credentialStatus: 'Verified',
    campusAllocation: 'Bole Campus (HQ)',
  },
  {
    id: 'emp-07',
    employeeCode: 'EMP-2026-0007',
    fullName: 'Kassahun Wolde',
    gender: 'MALE',
    email: 'kassahun.wolde@mafed.edu.et',
    phone: '+251 91 789 0123',
    nationalIdOrKebele: 'ETH-AA-K4-782019',
    department: 'Languages & Social Humanities',
    roleTitle: 'English Language Teacher',
    employmentType: 'CONTRACT',
    hireDate: '2024-09-01',
    tenureYears: 2,
    salaryMonthlyEtb: 22000,
    contractStatus: 'Active',
    credentialStatus: 'Pending Document',
    campusAllocation: 'Saris Campus',
  },
  {
    id: 'emp-08',
    employeeCode: 'EMP-2026-0008',
    fullName: 'Tigist Hailu',
    gender: 'FEMALE',
    email: 'tigist.hailu@mafed.edu.et',
    phone: '+251 91 890 1234',
    nationalIdOrKebele: 'ETH-AA-S2-661902',
    department: 'Primary & Foundation Learning',
    roleTitle: 'Primary Academic Lead Teacher',
    employmentType: 'FULL_TIME',
    hireDate: '2022-09-01',
    tenureYears: 4,
    salaryMonthlyEtb: 28000,
    contractStatus: 'Active',
    credentialStatus: 'Verified',
    campusAllocation: 'Saris Campus',
  },
];

export const INITIAL_VACANCIES: JobVacancyItem[] = [
  {
    id: 'vac-01',
    vacancyCode: 'VAC-2026-001',
    title: 'Senior Cambridge IGCSE Physics & Robotics Lecturer',
    department: 'Natural Sciences Directorate',
    openPositions: 2,
    qualificationRequired: 'M.Sc. in Physics or Applied Sciences with Cambridge CIE accreditation',
    deadlineDate: '2026-12-15',
    status: 'Open',
    applicantsCount: 14,
    postedDate: '2026-11-01',
  },
  {
    id: 'vac-02',
    vacancyCode: 'VAC-2026-002',
    title: 'Advanced Mathematics & Computer Algorithms Faculty',
    department: 'Mathematics & Computer Studies',
    openPositions: 1,
    qualificationRequired: 'M.Sc. in Computer Science or Mathematics with Python/Java pedagogy',
    deadlineDate: '2026-12-10',
    status: 'Shortlisting',
    applicantsCount: 9,
    postedDate: '2026-11-05',
  },
  {
    id: 'vac-03',
    vacancyCode: 'VAC-2026-003',
    title: 'Primary School Foundation Literacy Specialist',
    department: 'Primary & Foundation Learning',
    openPositions: 2,
    qualificationRequired: 'B.Ed. in Primary Education with Jolly Phonics and Amharic literacy certification',
    deadlineDate: '2026-11-30',
    status: 'Open',
    applicantsCount: 18,
    postedDate: '2026-10-25',
  },
];

export const INITIAL_CANDIDATES: CandidateApplication[] = [
  {
    id: 'can-01',
    applicationCode: 'CAN-2026-0011',
    candidateName: 'Yared Tadesse Asfaw',
    vacancyCode: 'VAC-2026-001',
    vacancyTitle: 'Senior Cambridge IGCSE Physics & Robotics Lecturer',
    email: 'yared.tadesse@gmail.com',
    phone: '+251 91 101 2233',
    degree: 'M.Sc. in Applied Physics (AAU)',
    yearsExperience: 8,
    interviewScore: 92,
    status: 'SelectedForDirector',
    directorApprovalStatus: 'PENDING', // Awaiting Director approval (BR-021)
    submittedAt: '2026-11-12',
  },
  {
    id: 'can-02',
    applicationCode: 'CAN-2026-0012',
    candidateName: 'Helina Kebede Worku',
    vacancyCode: 'VAC-2026-002',
    vacancyTitle: 'Advanced Mathematics & Computer Algorithms Faculty',
    email: 'helina.kebede@yahoo.com',
    phone: '+251 91 202 3344',
    degree: 'M.Sc. in Computer Science (Univ. of Gondar)',
    yearsExperience: 6,
    interviewScore: 88,
    status: 'Interviewed',
    directorApprovalStatus: 'PENDING',
    submittedAt: '2026-11-14',
  },
  {
    id: 'can-03',
    applicationCode: 'CAN-2026-0013',
    candidateName: 'Dagmawi Girma Belay',
    vacancyCode: 'VAC-2026-001',
    vacancyTitle: 'Senior Cambridge IGCSE Physics & Robotics Lecturer',
    email: 'dagmawi.girma@outlook.com',
    phone: '+251 91 303 4455',
    degree: 'B.Sc. in Physics Education (Hawassa Univ.)',
    yearsExperience: 4,
    interviewScore: 68,
    status: 'Rejected',
    directorApprovalStatus: 'REJECTED',
    rejectionReason: 'Pedagogical panel evaluated interview below Cambridge CIE accreditation threshold.',
    submittedAt: '2026-11-08',
  },
];

export const INITIAL_LEAVE_REQUESTS: LeaveRequestItem[] = [
  {
    id: 'lv-01',
    leaveRef: 'LV-2026-001',
    employeeName: 'Rahel Desta',
    employeeCode: 'EMP-2026-0006',
    department: 'Natural Sciences Directorate',
    leaveType: 'ANNUAL',
    startDate: '2026-11-25',
    endDate: '2026-11-27',
    daysCount: 3,
    status: 'PENDING',
    reason: 'Family obligations and annual leave entitlement.',
    substituteTeacher: 'Samuel Mengistu Wolde',
  },
  {
    id: 'lv-02',
    leaveRef: 'LV-2026-002',
    employeeName: 'Kassahun Wolde',
    employeeCode: 'EMP-2026-0007',
    department: 'Languages & Social Humanities',
    leaveType: 'EMERGENCY',
    startDate: '2026-11-21',
    endDate: '2026-11-22',
    daysCount: 2,
    status: 'PENDING',
    reason: 'Urgent family medical emergency.',
    substituteTeacher: 'Aster Desta',
  },
  {
    id: 'lv-03',
    leaveRef: 'LV-2026-003',
    employeeName: 'Kidanemariam Tesfaye',
    employeeCode: 'EMP-2026-0005',
    department: 'Natural Sciences Directorate',
    leaveType: 'RESEARCH',
    startDate: '2026-12-01',
    endDate: '2026-12-30',
    daysCount: 30,
    status: 'APPROVED',
    reason: 'Doctoral research sabbatical at African Union STEM Symposium (Director cleared via APL-2026-003).',
    substituteTeacher: 'Samuel Mengistu Wolde',
    decisionDate: '2026-11-19',
    decidedBy: 'Dr. Girma Haile Mekonnen',
  },
];

export const INITIAL_CREDENTIAL_AUDITS: CredentialAuditItem[] = [
  {
    id: 'crd-01',
    employeeCode: 'EMP-2026-0001',
    employeeName: 'Samuel Mengistu Wolde',
    qualificationName: 'M.Sc. in Applied Physics',
    institutionName: 'Addis Ababa University',
    graduationYear: 2017,
    moeEquivalenceCertified: true,
    status: 'Verified',
    verifiedDate: '2026-09-02',
  },
  {
    id: 'crd-02',
    employeeCode: 'EMP-2026-0007',
    employeeName: 'Kassahun Wolde',
    qualificationName: 'B.A. in English Pedagogy',
    institutionName: 'Kotebe Metropolitan University',
    graduationYear: 2022,
    moeEquivalenceCertified: false,
    status: 'Pending Verification',
  },
];

export const INITIAL_HR_METRICS: HrMetrics = {
  totalStaffCount: 78,
  fullTimeCount: 66,
  contractCount: 12,
  activeVacanciesCount: 3,
  pendingLeavesCount: 2,
  pendingDirectorHiringCount: 1,
  facultyRetentionPct: 94.2,
  monthlyPayrollEtb: 2450000,
};
