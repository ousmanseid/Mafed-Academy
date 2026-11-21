/**
 * MAFED School Management System — Parent & Guardian Domain Engine & Authoritative Data Store
 * Actor: ACT-12 (Parent / Guardian / Legal Ward Custodian)
 * Primary Documentation References: FR-007, FR-011, FR-016, FR-017, FR-018, UC-15, UC-22, UC-31, UC-35, UC-37, UC-44
 * Key Architectural Constraints:
 * - IC-03: Unique guardian-student relationship pair
 * - IC-04: Strict data isolation — unverified/pending relationships CANNOT view private academic marks or financial records
 * - Multi-child switcher with zero cross-child data leakage
 */

export interface ParentProfile {
  id: string;
  fullName: string;
  firstName: string;
  middleName: string;
  lastName: string;
  relationshipType: 'Father' | 'Mother' | 'LegalGuardian' | 'Sponsor';
  email: string;
  phone: string;
  secondaryPhone?: string;
  nationalIdNumber: string;
  addressSubcity: string;
  addressWoreda: string;
  addressHouseNo: string;
  addressCity: string;
  occupation: string;
  employer: string;
  preferredChannel: 'SMS' | 'EMAIL' | 'BOTH';
  verifiedAt: string;
}

export interface LinkedWard {
  linkId: string;
  studentId: string;
  studentCode: string; // Permanent ID (e.g. STD-2026-0042)
  fullName: string;
  firstName: string;
  lastName: string;
  gender: 'MALE' | 'FEMALE';
  dateOfBirth: string;
  grade: string;
  section: string;
  stream: string;
  campus: string;
  homeroomTeacher: string;
  homeroomTeacherEmail: string;
  homeroomTeacherPhone: string;
  relationshipType: 'Father' | 'Mother' | 'LegalGuardian';
  verificationStatus: 'Verified' | 'Pending' | 'Rejected' | 'Revoked';
  verificationDate?: string;
  academicAccess: boolean;
  financialAccess: boolean;
  notificationAccess: boolean;
  isPrimaryFinancialPayer: boolean;
  photoUrl?: string;

  // Real academic summary
  termGpa: number;
  cohortRank: string;
  attendancePct: number;
  totalSessions: number;
  presentSessions: number;
  lateSessions: number;
  excusedSessions: number;
  unexcusedSessions: number;

  // Real financial summary
  totalInvoicedEtb: number;
  totalPaidEtb: number;
  outstandingBalanceEtb: number;

  // Coursework summary
  pendingAssignmentsCount: number;
  nextAssignmentDeadline?: string;
}

export interface WardAttendanceSession {
  id: string;
  studentCode: string;
  attendanceDate: string;
  dayOfWeek: string;
  sessionType: 'Full Day' | 'Morning' | 'Afternoon';
  periodNo?: number;
  subjectName?: string;
  status: 'Present' | 'AbsentExcused' | 'AbsentUnexcused' | 'Late';
  recordedByTeacher: string;
  explanationSubmitted?: boolean;
  explanationText?: string;
  explanationStatus?: 'Submitted' | 'Under Review' | 'Approved' | 'Rejected';
  explanationDate?: string;
  evidenceFileName?: string;
}

export interface WardSubjectResult {
  id: string;
  studentCode: string;
  subjectName: string;
  subjectCode: string;
  teacherName: string;
  credits: number;
  assignmentScore: number;
  midtermScore: number;
  finalExamScore: number;
  totalScore: number;
  letterGrade: string;
  gpaPoint: number;
  remarks: string;
  isVerifiedByDeptHead: boolean;
  isSealedByRegistrar: boolean;
  status: 'Published' | 'Draft';
}

export interface WardFeeObligation {
  id: string;
  studentCode: string;
  monthNo: number;
  monthName: string;
  dueDate: string;
  amountDueEtb: number;
  amountAllocatedEtb: number;
  status: 'Paid' | 'Upcoming' | 'PendingVerification';
  receiptNumber?: string;
  paidDate?: string;
}

export interface WardPaymentRecord {
  id: string;
  studentCode: string;
  transactionReference: string;
  periodLabel: string;
  amountEtb: number;
  paymentMethod: string;
  status: 'Verified' | 'Pending Verification';
  submittedAt: string;
  receiptNumber?: string;
  verifiedAt?: string;
  slipFileName?: string;
}

export interface ParentRequestTicket {
  id: string;
  ticketNumber: string;
  studentCode: string;
  studentName: string;
  category: 'Teacher Conference' | 'Academic Inquiry' | 'Attendance Notice' | 'Fee Clarification' | 'Administrative General';
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  subject: string;
  description: string;
  status: 'Submitted' | 'In Progress' | 'Resolved';
  assignedStaff: string;
  submittedAt: string;
  updatedAt: string;
  comments: {
    id: string;
    authorName: string;
    authorRole: string;
    body: string;
    createdAt: string;
  }[];
}

export interface ParentAnnouncement {
  id: string;
  title: string;
  summary: string;
  content: string;
  category: 'Academic' | 'Administrative' | 'Financial' | 'Parent-Teacher Meeting';
  publishedDate: string;
  authorName: string;
  authorRole: string;
  isPinned?: boolean;
}

export interface ParentNotification {
  id: string;
  title: string;
  message: string;
  category: 'ACADEMIC' | 'ATTENDANCE' | 'FINANCE' | 'MEETING' | 'LINK';
  studentCode?: string;
  timestamp: string;
  isRead: boolean;
  actionUrl?: string;
}

export const INITIAL_PARENT_PROFILE: ParentProfile = {
  id: 'par-fikru-019',
  fullName: 'Ato Fikru Alemu Haile',
  firstName: 'Fikru',
  middleName: 'Alemu',
  lastName: 'Haile',
  relationshipType: 'Father',
  email: 'parent.fikru@parent.mafed.edu.et',
  phone: '+251911998877',
  secondaryPhone: '+251922334455',
  nationalIdNumber: 'ET-AA-BOL-2019-94812',
  addressSubcity: 'Bole Sub-City',
  addressWoreda: 'Woreda 03',
  addressHouseNo: 'House #412',
  addressCity: 'Addis Ababa',
  occupation: 'Senior Infrastructure & Civil Engineer',
  employer: 'Ethiopian Roads & Transport Authority',
  preferredChannel: 'BOTH',
  verifiedAt: '2026-08-25T10:00:00Z',
};

export const INITIAL_LINKED_WARDS: LinkedWard[] = [
  // Child 1: Kaleb Fikru Alemu (Grade 11 STEM) - Fully Verified with all permissions
  {
    linkId: 'link-01',
    studentId: 'stu-kaleb-0042',
    studentCode: 'STD-2026-0042',
    fullName: 'Kaleb Fikru Alemu',
    firstName: 'Kaleb',
    lastName: 'Alemu',
    gender: 'MALE',
    dateOfBirth: '2009-07-22',
    grade: 'Grade 11',
    section: 'Section 11-A',
    stream: 'Natural Science STEM Stream',
    campus: 'Bole Bulbula Campus (HQ)',
    homeroomTeacher: 'Rahel Desta',
    homeroomTeacherEmail: 'rahel.desta@mafed.edu.et',
    homeroomTeacherPhone: '+251911223344',
    relationshipType: 'Father',
    verificationStatus: 'Verified',
    verificationDate: '2026-08-25',
    academicAccess: true,
    financialAccess: true,
    notificationAccess: true,
    isPrimaryFinancialPayer: true,
    photoUrl: '/images/gallery-step-1.jpg',
    termGpa: 3.82,
    cohortRank: 'Rank #2 in Section 11-A (Top 5%)',
    attendancePct: 92.9,
    totalSessions: 14,
    presentSessions: 12,
    lateSessions: 1,
    excusedSessions: 1,
    unexcusedSessions: 0,
    totalInvoicedEtb: 40000,
    totalPaidEtb: 24000,
    outstandingBalanceEtb: 16000,
    pendingAssignmentsCount: 3,
    nextAssignmentDeadline: '2026-11-23',
  },
  // Child 2: Bethlehem Fikru Alemu (Grade 8 Middle School) - Fully Verified with all permissions
  {
    linkId: 'link-02',
    studentId: 'stu-bethlehem-0104',
    studentCode: 'STD-2026-0104',
    fullName: 'Bethlehem Fikru Alemu',
    firstName: 'Bethlehem',
    lastName: 'Alemu',
    gender: 'FEMALE',
    dateOfBirth: '2012-04-14',
    grade: 'Grade 8',
    section: 'Section 8-B',
    stream: 'Middle School Core Curriculum',
    campus: 'Saris Adey Ababa Campus',
    homeroomTeacher: 'Tadesse Assefa',
    homeroomTeacherEmail: 'tadesse.assefa@mafed.edu.et',
    homeroomTeacherPhone: '+251922445566',
    relationshipType: 'Father',
    verificationStatus: 'Verified',
    verificationDate: '2026-08-26',
    academicAccess: true,
    financialAccess: true,
    notificationAccess: true,
    isPrimaryFinancialPayer: true,
    termGpa: 3.90,
    cohortRank: 'Rank #1 in Section 8-B (Top 1%)',
    attendancePct: 100.0,
    totalSessions: 14,
    presentSessions: 14,
    lateSessions: 0,
    excusedSessions: 0,
    unexcusedSessions: 0,
    totalInvoicedEtb: 35000,
    totalPaidEtb: 35000,
    outstandingBalanceEtb: 0,
    pendingAssignmentsCount: 1,
    nextAssignmentDeadline: '2026-11-25',
  },
  // Child 3: Yonatan Fikru Alemu (Grade 4 Primary) - Pending Verification (IC-04: Academic and Financial locked)
  {
    linkId: 'link-03',
    studentId: 'stu-yonatan-0319',
    studentCode: 'STD-2026-0319',
    fullName: 'Yonatan Fikru Alemu',
    firstName: 'Yonatan',
    lastName: 'Alemu',
    gender: 'MALE',
    dateOfBirth: '2016-11-03',
    grade: 'Grade 4',
    section: 'Section 4-C',
    stream: 'Primary Foundation Curriculum',
    campus: 'Bole Bulbula Campus (HQ)',
    homeroomTeacher: 'Tigist Haile',
    homeroomTeacherEmail: 'tigist.haile@mafed.edu.et',
    homeroomTeacherPhone: '+251933556677',
    relationshipType: 'Father',
    verificationStatus: 'Pending',
    academicAccess: false,
    financialAccess: false,
    notificationAccess: false,
    isPrimaryFinancialPayer: false,
    termGpa: 0,
    cohortRank: 'Verification Pending',
    attendancePct: 0,
    totalSessions: 0,
    presentSessions: 0,
    lateSessions: 0,
    excusedSessions: 0,
    unexcusedSessions: 0,
    totalInvoicedEtb: 30000,
    totalPaidEtb: 0,
    outstandingBalanceEtb: 30000,
    pendingAssignmentsCount: 0,
  },
];

export const INITIAL_WARD_ATTENDANCE: Record<string, WardAttendanceSession[]> = {
  'STD-2026-0042': [
    { id: 'att-k1', studentCode: 'STD-2026-0042', attendanceDate: '2026-11-20', dayOfWeek: 'Friday', sessionType: 'Full Day', status: 'Present', recordedByTeacher: 'Rahel Desta' },
    { id: 'att-k2', studentCode: 'STD-2026-0042', attendanceDate: '2026-11-19', dayOfWeek: 'Thursday', sessionType: 'Full Day', status: 'Present', recordedByTeacher: 'Rahel Desta' },
    { id: 'att-k3', studentCode: 'STD-2026-0042', attendanceDate: '2026-11-18', dayOfWeek: 'Wednesday', sessionType: 'Full Day', status: 'Present', recordedByTeacher: 'Rahel Desta' },
    { id: 'att-k4', studentCode: 'STD-2026-0042', attendanceDate: '2026-11-17', dayOfWeek: 'Tuesday', sessionType: 'Morning', status: 'Late', recordedByTeacher: 'Rahel Desta', explanationSubmitted: true, explanationText: 'Heavy rain traffic along Bole corridor.', explanationStatus: 'Approved' },
    { id: 'att-k5', studentCode: 'STD-2026-0042', attendanceDate: '2026-11-14', dayOfWeek: 'Friday', sessionType: 'Full Day', status: 'Present', recordedByTeacher: 'Rahel Desta' },
    { id: 'att-k6', studentCode: 'STD-2026-0042', attendanceDate: '2026-11-13', dayOfWeek: 'Thursday', sessionType: 'Full Day', status: 'Present', recordedByTeacher: 'Rahel Desta' },
    { id: 'att-k7', studentCode: 'STD-2026-0042', attendanceDate: '2026-11-12', dayOfWeek: 'Wednesday', sessionType: 'Full Day', status: 'AbsentExcused', recordedByTeacher: 'Rahel Desta', explanationSubmitted: true, explanationText: 'Official medical appointment at Hayat Clinic.', explanationStatus: 'Approved', evidenceFileName: 'Hayat_Clinic_Certificate.pdf' },
    { id: 'att-k8', studentCode: 'STD-2026-0042', attendanceDate: '2026-11-11', dayOfWeek: 'Tuesday', sessionType: 'Full Day', status: 'Present', recordedByTeacher: 'Rahel Desta' },
    { id: 'att-k9', studentCode: 'STD-2026-0042', attendanceDate: '2026-11-10', dayOfWeek: 'Monday', sessionType: 'Full Day', status: 'Present', recordedByTeacher: 'Rahel Desta' },
    { id: 'att-k10', studentCode: 'STD-2026-0042', attendanceDate: '2026-11-07', dayOfWeek: 'Friday', sessionType: 'Full Day', status: 'Present', recordedByTeacher: 'Rahel Desta' },
  ],
  'STD-2026-0104': [
    { id: 'att-b1', studentCode: 'STD-2026-0104', attendanceDate: '2026-11-20', dayOfWeek: 'Friday', sessionType: 'Full Day', status: 'Present', recordedByTeacher: 'Tadesse Assefa' },
    { id: 'att-b2', studentCode: 'STD-2026-0104', attendanceDate: '2026-11-19', dayOfWeek: 'Thursday', sessionType: 'Full Day', status: 'Present', recordedByTeacher: 'Tadesse Assefa' },
    { id: 'att-b3', studentCode: 'STD-2026-0104', attendanceDate: '2026-11-18', dayOfWeek: 'Wednesday', sessionType: 'Full Day', status: 'Present', recordedByTeacher: 'Tadesse Assefa' },
    { id: 'att-b4', studentCode: 'STD-2026-0104', attendanceDate: '2026-11-17', dayOfWeek: 'Tuesday', sessionType: 'Full Day', status: 'Present', recordedByTeacher: 'Tadesse Assefa' },
    { id: 'att-b5', studentCode: 'STD-2026-0104', attendanceDate: '2026-11-14', dayOfWeek: 'Friday', sessionType: 'Full Day', status: 'Present', recordedByTeacher: 'Tadesse Assefa' },
    { id: 'att-b6', studentCode: 'STD-2026-0104', attendanceDate: '2026-11-13', dayOfWeek: 'Thursday', sessionType: 'Full Day', status: 'Present', recordedByTeacher: 'Tadesse Assefa' },
  ],
  'STD-2026-0319': [], // Locked: unverified
};

export const INITIAL_WARD_RESULTS: Record<string, WardSubjectResult[]> = {
  'STD-2026-0042': [
    { id: 'res-k1', studentCode: 'STD-2026-0042', subjectName: 'Chemistry (STEM)', subjectCode: 'CHEM-11', teacherName: 'Kidanemariam Tesfaye', credits: 4, assignmentScore: 18, midtermScore: 26, finalExamScore: 44, totalScore: 88, letterGrade: 'A', gpaPoint: 4.0, remarks: 'Very Good · Strong Laboratory Skills', isVerifiedByDeptHead: true, isSealedByRegistrar: true, status: 'Published' },
    { id: 'res-k2', studentCode: 'STD-2026-0042', subjectName: 'Physics (STEM)', subjectCode: 'PHYS-11', teacherName: 'Rahel Desta', credits: 4, assignmentScore: 19, midtermScore: 28, finalExamScore: 45, totalScore: 92, letterGrade: 'A+', gpaPoint: 4.0, remarks: 'Excellent · Analytical Precision', isVerifiedByDeptHead: true, isSealedByRegistrar: true, status: 'Published' },
    { id: 'res-k3', studentCode: 'STD-2026-0042', subjectName: 'Advanced Mathematics', subjectCode: 'MATH-11', teacherName: 'Alemayehu Hailemariam', credits: 5, assignmentScore: 17, midtermScore: 24, finalExamScore: 41, totalScore: 82, letterGrade: 'B+', gpaPoint: 3.5, remarks: 'Good Mastery of Calculus', isVerifiedByDeptHead: true, isSealedByRegistrar: true, status: 'Published' },
    { id: 'res-k4', studentCode: 'STD-2026-0042', subjectName: 'Biology (Cellular)', subjectCode: 'BIOL-11', teacherName: 'Dr. Worku Tsegaye', credits: 4, assignmentScore: 18, midtermScore: 27, finalExamScore: 43, totalScore: 88, letterGrade: 'A', gpaPoint: 4.0, remarks: 'Very Good Comprehension', isVerifiedByDeptHead: true, isSealedByRegistrar: true, status: 'Published' },
    { id: 'res-k5', studentCode: 'STD-2026-0042', subjectName: 'English Language', subjectCode: 'ENG-11', teacherName: 'Kassahun Wolde', credits: 3, assignmentScore: 18, midtermScore: 27, finalExamScore: 45, totalScore: 90, letterGrade: 'A', gpaPoint: 4.0, remarks: 'Excellent Academic Writing', isVerifiedByDeptHead: true, isSealedByRegistrar: true, status: 'Published' },
    { id: 'res-k6', studentCode: 'STD-2026-0042', subjectName: 'Information Technology', subjectCode: 'IT-11', teacherName: 'Henok Mulugeta', credits: 3, assignmentScore: 20, midtermScore: 29, finalExamScore: 46, totalScore: 95, letterGrade: 'A+', gpaPoint: 4.0, remarks: 'Exceptional Python Programming', isVerifiedByDeptHead: true, isSealedByRegistrar: true, status: 'Published' },
    { id: 'res-k7', studentCode: 'STD-2026-0042', subjectName: 'Civics & Ethics', subjectCode: 'CIV-11', teacherName: 'Selamawit Bekele', credits: 2, assignmentScore: 17, midtermScore: 25, finalExamScore: 42, totalScore: 84, letterGrade: 'B+', gpaPoint: 3.5, remarks: 'Active Class Participation', isVerifiedByDeptHead: true, isSealedByRegistrar: true, status: 'Published' },
  ],
  'STD-2026-0104': [
    { id: 'res-b1', studentCode: 'STD-2026-0104', subjectName: 'General Science', subjectCode: 'SCI-08', teacherName: 'Tadesse Assefa', credits: 4, assignmentScore: 20, midtermScore: 29, finalExamScore: 47, totalScore: 96, letterGrade: 'A+', gpaPoint: 4.0, remarks: 'Outstanding Science Excellence', isVerifiedByDeptHead: true, isSealedByRegistrar: true, status: 'Published' },
    { id: 'res-b2', studentCode: 'STD-2026-0104', subjectName: 'Mathematics', subjectCode: 'MATH-08', teacherName: 'Mulugeta Bekele', credits: 4, assignmentScore: 19, midtermScore: 28, finalExamScore: 46, totalScore: 93, letterGrade: 'A+', gpaPoint: 4.0, remarks: 'Top Problem Solving in Grade 8', isVerifiedByDeptHead: true, isSealedByRegistrar: true, status: 'Published' },
    { id: 'res-b3', studentCode: 'STD-2026-0104', subjectName: 'English Language', subjectCode: 'ENG-08', teacherName: 'Almaz Tadesse', credits: 3, assignmentScore: 18, midtermScore: 26, finalExamScore: 44, totalScore: 88, letterGrade: 'A', gpaPoint: 4.0, remarks: 'Fluency & Reading Comprehension', isVerifiedByDeptHead: true, isSealedByRegistrar: true, status: 'Published' },
    { id: 'res-b4', studentCode: 'STD-2026-0104', subjectName: 'Amharic Language', subjectCode: 'AMH-08', teacherName: 'Aster Desta', credits: 3, assignmentScore: 18, midtermScore: 27, finalExamScore: 44, totalScore: 89, letterGrade: 'A', gpaPoint: 4.0, remarks: 'Grammar & Essay Composition', isVerifiedByDeptHead: true, isSealedByRegistrar: true, status: 'Published' },
  ],
  'STD-2026-0319': [], // Locked: unverified
};

export const INITIAL_WARD_FEE_OBLIGATIONS: Record<string, WardFeeObligation[]> = {
  'STD-2026-0042': [
    { id: 'fee-k1', studentCode: 'STD-2026-0042', monthNo: 1, monthName: 'Meskerem 2017', dueDate: '2026-09-10', amountDueEtb: 4000, amountAllocatedEtb: 4000, status: 'Paid', receiptNumber: 'RCT-2026-0042', paidDate: '2026-09-08' },
    { id: 'fee-k2', studentCode: 'STD-2026-0042', monthNo: 2, monthName: 'Tikimt 2017', dueDate: '2026-10-10', amountDueEtb: 4000, amountAllocatedEtb: 4000, status: 'Paid', receiptNumber: 'RCT-2026-0189', paidDate: '2026-10-09' },
    { id: 'fee-k3', studentCode: 'STD-2026-0042', monthNo: 3, monthName: 'Hidar 2017', dueDate: '2026-11-10', amountDueEtb: 4000, amountAllocatedEtb: 4000, status: 'Paid', receiptNumber: 'RCT-2026-0312', paidDate: '2026-11-05' },
    { id: 'fee-k4', studentCode: 'STD-2026-0042', monthNo: 4, monthName: 'Tahsas 2017', dueDate: '2026-12-10', amountDueEtb: 4000, amountAllocatedEtb: 4000, status: 'Paid', receiptNumber: 'RCT-2026-0455', paidDate: '2026-11-20' },
    { id: 'fee-k5', studentCode: 'STD-2026-0042', monthNo: 5, monthName: 'Tir 2017', dueDate: '2027-01-10', amountDueEtb: 4000, amountAllocatedEtb: 4000, status: 'Paid', receiptNumber: 'RCT-2026-0456', paidDate: '2026-11-20' },
    { id: 'fee-k6', studentCode: 'STD-2026-0042', monthNo: 6, monthName: 'Yakatit 2017', dueDate: '2027-02-10', amountDueEtb: 4000, amountAllocatedEtb: 4000, status: 'Paid', receiptNumber: 'RCT-2026-0457', paidDate: '2026-11-20' },
    { id: 'fee-k7', studentCode: 'STD-2026-0042', monthNo: 7, monthName: 'Megabit 2017', dueDate: '2027-03-10', amountDueEtb: 4000, amountAllocatedEtb: 0, status: 'Upcoming' },
    { id: 'fee-k8', studentCode: 'STD-2026-0042', monthNo: 8, monthName: 'Miazia 2017', dueDate: '2027-04-10', amountDueEtb: 4000, amountAllocatedEtb: 0, status: 'Upcoming' },
    { id: 'fee-k9', studentCode: 'STD-2026-0042', monthNo: 9, monthName: 'Ginbot 2017', dueDate: '2027-05-10', amountDueEtb: 4000, amountAllocatedEtb: 0, status: 'Upcoming' },
    { id: 'fee-k10', studentCode: 'STD-2026-0042', monthNo: 10, monthName: 'Sene 2017', dueDate: '2027-06-10', amountDueEtb: 4000, amountAllocatedEtb: 0, status: 'Upcoming' },
  ],
  'STD-2026-0104': [
    { id: 'fee-b1', studentCode: 'STD-2026-0104', monthNo: 1, monthName: 'Annual Advance (10 Months)', dueDate: '2026-09-05', amountDueEtb: 35000, amountAllocatedEtb: 35000, status: 'Paid', receiptNumber: 'RCT-2026-0012', paidDate: '2026-09-02' },
  ],
  'STD-2026-0319': [], // Locked: unverified
};

export const INITIAL_WARD_PAYMENTS: Record<string, WardPaymentRecord[]> = {
  'STD-2026-0042': [
    { id: 'pay-k1', studentCode: 'STD-2026-0042', transactionReference: 'CBE-FT2632009841', periodLabel: 'Months 4, 5 & 6 (Tahsas, Tir, Yakatit)', amountEtb: 12000, paymentMethod: 'Bank Transfer (Deposit Slip)', status: 'Verified', submittedAt: '2026-11-19T14:30:00', receiptNumber: 'RCT-2026-0455', verifiedAt: '2026-11-20', slipFileName: 'CBE_Deposit_FT2632009841.pdf' },
    { id: 'pay-k2', studentCode: 'STD-2026-0042', transactionReference: 'TB-9821447812', periodLabel: 'Month 3 (Hidar)', amountEtb: 4000, paymentMethod: 'Telebirr', status: 'Verified', submittedAt: '2026-11-05T09:12:00', receiptNumber: 'RCT-2026-0312', verifiedAt: '2026-11-05' },
    { id: 'pay-k3', studentCode: 'STD-2026-0042', transactionReference: 'TB-8910023412', periodLabel: 'Month 2 (Tikimt)', amountEtb: 4000, paymentMethod: 'Telebirr', status: 'Verified', submittedAt: '2026-10-09T11:45:00', receiptNumber: 'RCT-2026-0189', verifiedAt: '2026-10-09' },
  ],
  'STD-2026-0104': [
    { id: 'pay-b1', studentCode: 'STD-2026-0104', transactionReference: 'CBE-FT2609001429', periodLabel: 'Grade 8 Annual Lump Sum', amountEtb: 35000, paymentMethod: 'Bank Transfer (CBE)', status: 'Verified', submittedAt: '2026-09-02T10:15:00', receiptNumber: 'RCT-2026-0012', verifiedAt: '2026-09-02', slipFileName: 'CBE_Annual_Payment_Slip.pdf' },
  ],
  'STD-2026-0319': [],
};

export const INITIAL_PARENT_REQUESTS: ParentRequestTicket[] = [
  {
    id: 'pr-01',
    ticketNumber: 'PR-2026-0082',
    studentCode: 'STD-2026-0042',
    studentName: 'Kaleb Fikru Alemu',
    category: 'Teacher Conference',
    priority: 'MEDIUM',
    subject: 'Parent-Teacher Academic Consultation with Rahel Desta (Physics STEM)',
    description: 'Requesting a brief 15-minute consultation to review Kaleb national science olympiad preparation and university STEM pathway.',
    status: 'In Progress',
    assignedStaff: 'Rahel Desta · Homeroom Supervisor',
    submittedAt: '2026-11-18T10:30:00Z',
    updatedAt: '2026-11-19T14:10:00Z',
    comments: [
      {
        id: 'c-01',
        authorName: 'Ato Fikru Alemu Haile',
        authorRole: 'Parent',
        body: 'Requesting a brief 15-minute consultation to review Kaleb national science olympiad preparation.',
        createdAt: '2026-11-18T10:30:00Z',
      },
      {
        id: 'c-02',
        authorName: 'Rahel Desta',
        authorRole: 'Teacher',
        body: 'Good day Ato Fikru. I would be pleased to meet you on Thursday, November 27 at 15:30 in Science Lab 1 or via phone consultation.',
        createdAt: '2026-11-19T14:10:00Z',
      },
    ],
  },
  {
    id: 'pr-02',
    ticketNumber: 'PR-2026-0041',
    studentCode: 'STD-2026-0042',
    studentName: 'Kaleb Fikru Alemu',
    category: 'Attendance Notice',
    priority: 'LOW',
    subject: 'Submission of Medical Excuse for Wednesday 12 Nov',
    description: 'Attached clinic certificate from Hayat Hospital confirming medical checkup.',
    status: 'Resolved',
    assignedStaff: 'Meseret Berhanu · Registrar Office',
    submittedAt: '2026-11-12T08:15:00Z',
    updatedAt: '2026-11-13T11:00:00Z',
    comments: [
      {
        id: 'c-03',
        authorName: 'Ato Fikru Alemu Haile',
        authorRole: 'Parent',
        body: 'Medical certificate uploaded for absence on Wednesday Nov 12.',
        createdAt: '2026-11-12T08:15:00Z',
      },
      {
        id: 'c-04',
        authorName: 'Meseret Berhanu',
        authorRole: 'Registrar',
        body: 'Verified against Hayat Clinic doctor seal. Official attendance adjusted to Absent-Excused.',
        createdAt: '2026-11-13T11:00:00Z',
      },
    ],
  },
];

export const INITIAL_PARENT_ANNOUNCEMENTS: ParentAnnouncement[] = [
  {
    id: 'pa-01',
    title: 'Semester I Mid-Term Examination Timetable & Candidate Guidelines',
    summary: 'Midterm examinations commence on Tahsas 1, 2017 E.C. (December 8, 2026). Hall admission slips and stationery guidelines released.',
    content: 'Dear Parents and Guardians,\n\nThe Semester I Mid-Term Examination schedule has been formally published. Please review your child\'s timetable and examination rules in the portal.\nCandidates must have their physical MAFED Student ID card on their assigned desk.\n\nDr. Girma Haile Mekonnen\nSchool Director',
    category: 'Academic',
    publishedDate: '2026-11-19',
    authorName: 'Dr. Girma Haile Mekonnen',
    authorRole: 'School Director',
    isPinned: true,
  },
  {
    id: 'pa-02',
    title: 'Secondary Parent-Teacher Consultation Assembly (Quarter II)',
    summary: 'Bi-annual parent-teacher consultations for Grades 9 through 12 scheduled for Saturday, Hidar 20 at Bole Campus.',
    content: 'Parents of secondary scholars are cordially invited to meet subject teachers and review continuous assessment portfolios.\nTime: 08:30 – 13:00.\nVenue: Bole Bulbula Campus Main Auditorium.\n\nAcademic Directorate',
    category: 'Parent-Teacher Meeting',
    publishedDate: '2026-11-15',
    authorName: 'Alemayehu Hailemariam',
    authorRole: 'Academic Vice Principal',
  },
  {
    id: 'pa-03',
    title: 'Tuition Fee Payment Reminder: Month 4 (Tahsas Installment)',
    summary: 'Monthly tuition installment for Tahsas is due by December 10, 2026. Electronic settlement via CBE Birr and Telebirr supported.',
    content: 'Please ensure timely settlement of monthly tuition obligations to facilitate uninterrupted student laboratory and resource access.\nReceipts are automatically delivered upon bursar bank reconciliation.\n\nFinance & Bursar Office',
    category: 'Financial',
    publishedDate: '2026-11-10',
    authorName: 'Yared Shimelis Fekadu',
    authorRole: 'Chief Accountant',
  },
];

export const INITIAL_PARENT_NOTIFICATIONS: ParentNotification[] = [
  {
    id: 'pn-01',
    title: 'Consultation Reply Received',
    message: 'Teacher Rahel Desta replied to your consultation request for Kaleb (PR-2026-0082). Proposed meeting: Thursday 15:30.',
    category: 'MEETING',
    studentCode: 'STD-2026-0042',
    timestamp: '2 hours ago',
    isRead: false,
    actionUrl: '/parent/requests',
  },
  {
    id: 'pn-02',
    title: 'Deposit Slip Verified by Bursar',
    message: 'Deposit slip CBE-FT2632009841 (12,000 ETB for Months 4, 5, 6) has been verified. Official Receipt RCT-2026-0455 generated.',
    category: 'FINANCE',
    studentCode: 'STD-2026-0042',
    timestamp: 'Yesterday',
    isRead: false,
    actionUrl: '/parent/finance',
  },
  {
    id: 'pn-03',
    title: 'Midterm Examination Schedule Published',
    message: 'Official timetable for Semester I midterms has been released for Grade 11-A (Kaleb Fikru Alemu).',
    category: 'ACADEMIC',
    studentCode: 'STD-2026-0042',
    timestamp: '2 days ago',
    isRead: true,
    actionUrl: '/parent/results',
  },
  {
    id: 'pn-04',
    title: 'Link Verification Update: Yonatan Fikru Alemu',
    message: 'Your guardianship linking request for Yonatan Fikru Alemu (Grade 4-C) is currently under review by the Registrar Office.',
    category: 'LINK',
    studentCode: 'STD-2026-0319',
    timestamp: '3 days ago',
    isRead: true,
    actionUrl: '/parent/children',
  },
];
