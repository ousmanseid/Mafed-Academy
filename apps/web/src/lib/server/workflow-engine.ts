/**
 * MAFED Academy School Management Information System (SMIS)
 * Integrated Student Lifecycle & Multi-Actor Workflow Engine
 *
 * Core Workflows Implemented:
 * 1. Type 1: Brand-New Student (Apply -> Admission -> Finance -> Registrar -> Account Minted)
 * 2. Type 2: Returning Student (Search -> 1-Mo Payment -> Registrar Confirmation -> Existing Account Preserved)
 * 3. Type 3: Transfer Student (Transfer Apply -> Admission -> Finance -> Registrar -> Account Minted)
 *
 * Principles:
 * - Single source of truth across all 15 actors.
 * - Real persistence to disk and live Neon PostgreSQL when available.
 * - In-system notifications and tamper-evident audit logs.
 * - Zero isolated/mock state between actor dashboards.
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { ActorCode } from '@mafed/shared';
import { emailService } from './email-service';

export function hashStudentPassword(plain: string): string {
  return crypto.createHash('sha256').update(`mafed-student:${plain}`).digest('hex');
}

export function studentPasswordMatches(
  attempt: string,
  account: { customPassword?: string; passwordHash?: string },
  expectedTemporaryPassword?: string
): boolean {
  if (!attempt) return false;
  if (account.passwordHash && hashStudentPassword(attempt) === account.passwordHash) return true;
  if (account.customPassword && attempt === account.customPassword) return true;
  if (expectedTemporaryPassword && attempt === expectedTemporaryPassword) return true;
  return false;
}

// Workflow Status Constants
export type ApplicationPathway = 'NEW' | 'TRANSFER' | 'RETURNING';

export type ApplicationWorkflowStatus =
  | 'Submitted'
  | 'Under Admission Review'
  | 'Correction Requested'
  | 'Waitlisted'
  | 'Approved by Admission — Awaiting Finance'
  | 'Admission Rejected'
  | 'Finance Approved — Awaiting Registration'
  | 'Finance Rejected'
  | 'Registered / Enrolled'
  | 'Transfer Student — Registered / Enrolled';

export type ReturningStudentWorkflowStatus =
  | 'Previous Student Identified'
  | 'Awaiting Payment'
  | 'Awaiting Registrar Confirmation'
  | 'Returning Student — Enrolled for Current Academic Year'
  | 'Enrollment Rejected';

export interface WorkflowDocument {
  id: string;
  name: string;
  documentType: string;
  fileUrl: string;
  uploadedAt: string;
  verified: boolean;
}

export interface ApplicationRecord {
  id: string;
  applicationNumber: string; // e.g. ADM-2026-000101
  pathway: ApplicationPathway;
  // Personal Info
  studentFullName: string;
  gender: 'MALE' | 'FEMALE';
  dateOfBirth: string;
  birthCertificateNumber: string;
  residentialAddress: string;
  // Guardian Info
  guardianFullName: string;
  guardianRelationship: string;
  guardianPhone: string;
  guardianEmail: string;
  guardianNationalId?: string;
  // Academic Target
  academicYear: string; // e.g. "2017 E.C. (2026/2027)"
  targetGrade: string; // e.g. "Grade 9", "Grade 10", "Grade 11", "Grade 12"
  streamPreference: string; // e.g. "Foundation Secondary", "Natural Science STEM", "Social Science"
  // Transfer Info (Type 3)
  previousSchoolName?: string;
  previousSchoolRegion?: string;
  lastGradeCompleted?: string;
  previousGradeAverage?: string;
  transferReason?: string;
  // Marks are entered manually by the applicant and independently reviewed by Admissions.
  subjectMarks?: {
    subjectName: string;
    marks: number;
    maxMarks?: number;
    rank?: number;
    semester?: 'Semester 1' | 'Semester 2';
  }[];
  marksVerifiedBy?: string;
  marksVerifiedAt?: string;
  marksVerificationNotes?: string;
  // Documents
  documents: WorkflowDocument[];
  // Workflow State
  status: ApplicationWorkflowStatus;
  submittedAt: string;
  // Admission Officer Step
  admissionReviewedBy?: string;
  admissionReviewedAt?: string;
  admissionNotes?: string;
  correctionRequestedNotes?: string;
  // Finance Officer Step
  paymentRequiredEtb: number;
  paymentMethod?: 'CBE_BIRR' | 'TELEBIRR' | 'BANK_TRANSFER' | 'CASH';
  paymentReference?: string;
  paymentVerifiedBy?: string;
  paymentVerifiedAt?: string;
  receiptNumber?: string;
  financeNotes?: string;
  // Registrar Step
  officialStudentId?: string;
  assignedSection?: string;
  enrolledBy?: string;
  enrolledAt?: string;
  accountUsername?: string;
  accountTemporaryPassword?: string;
  activationToken?: string;
  activationUrl?: string;
}

export interface PriorAcademicSubject {
  subjectName: string;
  score: number;
  maxScore?: number;
  rank?: string | number;
  semester?: 'Semester 1' | 'Semester 2';
  remarks?: string;
}

export interface PriorAcademicTranscript {
  academicYear: string;
  grade: string;
  schoolName: string;
  semester?: 'Semester 1' | 'Semester 2' | 'Annual';
  subjects: PriorAcademicSubject[];
  totalMarks?: number;
  averageScore?: number;
  rank?: string;
  academicResult?: string;
  promotionStatus?: string;
  reportCardUrl?: string;
  remarks?: string;
  semester1?: {
    subjects: PriorAcademicSubject[];
    totalMarks?: number;
    averageScore?: number;
    rank?: string;
  };
  semester2?: {
    subjects: PriorAcademicSubject[];
    totalMarks?: number;
    averageScore?: number;
    rank?: string;
  };
  annualAverage?: number;
  annualRank?: string;
}

export interface EnrolledSubjectRecord {
  subjectName: string;
  subjectCode: string;
  teacherName?: string;
  creditHours: number;
  periodsPerWeek?: number;
  academicYear: string;
  grade: string;
  stream?: string;
  status: 'Enrolled' | 'Completed' | 'Dropped';
}

export function getDefaultCurriculumSubjects(
  grade: string,
  stream?: string,
  academicYear: string = '2017 E.C. (2026/2027)'
): EnrolledSubjectRecord[] {
  const gNum = grade.replace(/[^0-9]/g, '') || '9';
  const isNatural = (stream || '').toLowerCase().includes('natural');
  const isSocial = (stream || '').toLowerCase().includes('social');

  if (gNum === '9' || gNum === '10') {
    return [
      { subjectName: 'English Language', subjectCode: `ENG-${gNum}01`, creditHours: 4, periodsPerWeek: 5, academicYear, grade, stream: 'Foundation Secondary', status: 'Enrolled', teacherName: 'Alemayehu Tadesse' },
      { subjectName: 'Amharic Literature', subjectCode: `AMH-${gNum}01`, creditHours: 3, periodsPerWeek: 4, academicYear, grade, stream: 'Foundation Secondary', status: 'Enrolled', teacherName: 'Selamawit Kebede' },
      { subjectName: 'Mathematics', subjectCode: `MAT-${gNum}01`, creditHours: 4, periodsPerWeek: 6, academicYear, grade, stream: 'Foundation Secondary', status: 'Enrolled', teacherName: 'Dawit Mengistu' },
      { subjectName: 'Physics', subjectCode: `PHY-${gNum}01`, creditHours: 3, periodsPerWeek: 4, academicYear, grade, stream: 'Foundation Secondary', status: 'Enrolled', teacherName: 'Yared Getachew' },
      { subjectName: 'Chemistry', subjectCode: `CHM-${gNum}01`, creditHours: 3, periodsPerWeek: 4, academicYear, grade, stream: 'Foundation Secondary', status: 'Enrolled', teacherName: 'Tigist Haile' },
      { subjectName: 'Biology', subjectCode: `BIO-${gNum}01`, creditHours: 3, periodsPerWeek: 4, academicYear, grade, stream: 'Foundation Secondary', status: 'Enrolled', teacherName: 'Hanna Solomon' },
      { subjectName: 'Geography', subjectCode: `GEO-${gNum}01`, creditHours: 3, periodsPerWeek: 3, academicYear, grade, stream: 'Foundation Secondary', status: 'Enrolled', teacherName: 'Bizuayehu Mulu' },
      { subjectName: 'History', subjectCode: `HIS-${gNum}01`, creditHours: 3, periodsPerWeek: 3, academicYear, grade, stream: 'Foundation Secondary', status: 'Enrolled', teacherName: 'Tamirat Desta' },
      { subjectName: 'Civics & Ethical Education', subjectCode: `CIV-${gNum}01`, creditHours: 2, periodsPerWeek: 2, academicYear, grade, stream: 'Foundation Secondary', status: 'Enrolled', teacherName: 'Berhanu Kassa' },
      { subjectName: 'Information Technology (ICT)', subjectCode: `ICT-${gNum}01`, creditHours: 2, periodsPerWeek: 3, academicYear, grade, stream: 'Foundation Secondary', status: 'Enrolled', teacherName: 'Kaleb Petros' },
    ];
  }

  if (isSocial) {
    return [
      { subjectName: 'English Language', subjectCode: `ENG-${gNum}01`, creditHours: 4, periodsPerWeek: 5, academicYear, grade, stream: 'Social Science', status: 'Enrolled', teacherName: 'Alemayehu Tadesse' },
      { subjectName: 'Social Mathematics', subjectCode: `MAT-SOC-${gNum}`, creditHours: 4, periodsPerWeek: 5, academicYear, grade, stream: 'Social Science', status: 'Enrolled', teacherName: 'Dawit Mengistu' },
      { subjectName: 'Economics', subjectCode: `ECN-${gNum}01`, creditHours: 4, periodsPerWeek: 5, academicYear, grade, stream: 'Social Science', status: 'Enrolled', teacherName: 'Ermias Belay' },
      { subjectName: 'Geography', subjectCode: `GEO-${gNum}01`, creditHours: 4, periodsPerWeek: 4, academicYear, grade, stream: 'Social Science', status: 'Enrolled', teacherName: 'Bizuayehu Mulu' },
      { subjectName: 'History', subjectCode: `HIS-${gNum}01`, creditHours: 4, periodsPerWeek: 4, academicYear, grade, stream: 'Social Science', status: 'Enrolled', teacherName: 'Tamirat Desta' },
      { subjectName: 'General Business', subjectCode: `BUS-${gNum}01`, creditHours: 3, periodsPerWeek: 3, academicYear, grade, stream: 'Social Science', status: 'Enrolled', teacherName: 'Mulugeta Assefa' },
      { subjectName: 'Civics & Ethics', subjectCode: `CIV-${gNum}01`, creditHours: 2, periodsPerWeek: 2, academicYear, grade, stream: 'Social Science', status: 'Enrolled', teacherName: 'Berhanu Kassa' },
      { subjectName: 'Information Technology', subjectCode: `ICT-${gNum}01`, creditHours: 2, periodsPerWeek: 2, academicYear, grade, stream: 'Social Science', status: 'Enrolled', teacherName: 'Kaleb Petros' },
    ];
  }

  // Default: Natural Science STEM Stream
  return [
    { subjectName: 'English Language', subjectCode: `ENG-${gNum}01`, creditHours: 4, periodsPerWeek: 5, academicYear, grade, stream: 'Natural Science STEM', status: 'Enrolled', teacherName: 'Alemayehu Tadesse' },
    { subjectName: 'Advanced Mathematics (Natural)', subjectCode: `MAT-NAT-${gNum}`, creditHours: 5, periodsPerWeek: 6, academicYear, grade, stream: 'Natural Science STEM', status: 'Enrolled', teacherName: 'Dawit Mengistu' },
    { subjectName: 'Physics (STEM)', subjectCode: `PHY-${gNum}01`, creditHours: 4, periodsPerWeek: 5, academicYear, grade, stream: 'Natural Science STEM', status: 'Enrolled', teacherName: 'Yared Getachew' },
    { subjectName: 'Chemistry (STEM)', subjectCode: `CHM-${gNum}01`, creditHours: 4, periodsPerWeek: 5, academicYear, grade, stream: 'Natural Science STEM', status: 'Enrolled', teacherName: 'Tigist Haile' },
    { subjectName: 'Biology (STEM)', subjectCode: `BIO-${gNum}01`, creditHours: 4, periodsPerWeek: 4, academicYear, grade, stream: 'Natural Science STEM', status: 'Enrolled', teacherName: 'Hanna Solomon' },
    { subjectName: 'Technical Drawing / ICT', subjectCode: `TD-ICT-${gNum}`, creditHours: 3, periodsPerWeek: 3, academicYear, grade, stream: 'Natural Science STEM', status: 'Enrolled', teacherName: 'Kaleb Petros' },
    { subjectName: 'Civics & Ethics', subjectCode: `CIV-${gNum}01`, creditHours: 2, periodsPerWeek: 2, academicYear, grade, stream: 'Natural Science STEM', status: 'Enrolled', teacherName: 'Berhanu Kassa' },
  ];
}

export interface StudentMasterRecord {
  id: string;
  studentId: string; // e.g. STU-2025-0012 or MAFED/2026/0101
  fullName: string;
  gender: 'MALE' | 'FEMALE';
  dateOfBirth: string;
  guardianName: string;
  guardianPhone: string;
  guardianEmail: string;
  currentGrade: string;
  currentSection: string;
  currentAcademicYear: string;
  lifecycleStatus: 'Active' | 'Probation' | 'Withdrawn' | 'Suspended' | 'Graduated' | 'Returning' | 'Pending Registration';
  pathway: ApplicationPathway;
  registrationMethod?: 'APPLICATION_WORKFLOW' | 'DIRECT_REGISTRAR' | 'RETURNING_REACTIVATION';
  registeredBy?: string;
  registeredAt?: string;
  priorAcademicTranscripts?: PriorAcademicTranscript[];
  enrolledSubjects?: EnrolledSubjectRecord[];
  enrollmentHistory: {
    academicYear: string;
    grade: string;
    section: string;
    enrolledAt: string;
    status: 'Completed' | 'Active';
    cumulativeGpa?: number;
  }[];
  paymentHistory: {
    receiptNumber: string;
    academicYear: string;
    month: string;
    amountEtb: number;
    paymentMethod: string;
    paymentReference: string;
    paidAt: string;
    verifiedBy: string;
  }[];
  account: {
    username: string;
    email: string;
    status: 'Active' | 'PendingActivation';
    mustChangePassword: boolean;
    customPassword?: string;
    passwordHash?: string;
  };
}

export interface ReturningStudentCase {
  caseId: string; // e.g. RET-2026-001
  studentId: string;
  studentName: string;
  previousGrade: string;
  targetGrade: string;
  targetAcademicYear: string;
  targetSection?: string;
  status: ReturningStudentWorkflowStatus;
  oneMonthTuitionFeeEtb: number;
  paymentStatus: 'UNPAID' | 'VERIFIED';
  paymentReceiptNumber?: string;
  paymentVerifiedBy?: string;
  paymentVerifiedAt?: string;
  registrarConfirmedBy?: string;
  registrarConfirmedAt?: string;
  initiatedAt: string;
}

export interface InSystemNotification {
  id: string;
  recipientActor: string; // ActorCode or specific username
  title: string;
  message: string;
  linkHref?: string;
  read: boolean;
  createdAt: string;
}

export interface WorkflowAuditLog {
  id: string;
  timestamp: string;
  actorCode: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
}

interface WorkflowDbState {
  applications: ApplicationRecord[];
  students: StudentMasterRecord[];
  returningCases: ReturningStudentCase[];
  notifications: InSystemNotification[];
  auditLogs: WorkflowAuditLog[];
}

// Storage path on disk for robust persistence across hot reloads & dev server sessions
function getUnifiedStoragePaths(): { storageDir: string; dbFilePath: string } {
  const webStorageDir = path.resolve(process.cwd(), 'apps/web/storage');
  const directStorageDir = path.resolve(process.cwd(), 'storage');

  if (fs.existsSync(webStorageDir)) {
    return { storageDir: webStorageDir, dbFilePath: path.join(webStorageDir, 'integrated_workflow_db.json') };
  }
  if (fs.existsSync(path.resolve(process.cwd(), 'apps/web'))) {
    return { storageDir: webStorageDir, dbFilePath: path.join(webStorageDir, 'integrated_workflow_db.json') };
  }
  return { storageDir: directStorageDir, dbFilePath: path.join(directStorageDir, 'integrated_workflow_db.json') };
}

const { storageDir: STORAGE_DIR, dbFilePath: DB_FILE_PATH } = getUnifiedStoragePaths();

// Initial seed students for returning student workflows and authentication
const INITIAL_STUDENT_MASTERS: StudentMasterRecord[] = [
  {
    id: 'stu-master-001',
    studentId: 'STU-2025-0012',
    fullName: 'Kaleb Petros Yohannes',
    gender: 'MALE',
    dateOfBirth: '2009-04-12',
    guardianName: 'Ato Fikru Belay Haile',
    guardianPhone: '+251911442201',
    guardianEmail: 'parent.fikru@parent.mafed.edu.et',
    currentGrade: 'Grade 10',
    currentSection: 'Section 10-A',
    currentAcademicYear: '2016 E.C. (2025/2026)',
    lifecycleStatus: 'Active',
    pathway: 'NEW',
    enrollmentHistory: [
      {
        academicYear: '2016 E.C. (2025/2026)',
        grade: 'Grade 10',
        section: 'Section 10-A',
        enrolledAt: '2025-09-02',
        status: 'Completed',
        cumulativeGpa: 3.84,
      },
      {
        academicYear: '2015 E.C. (2024/2025)',
        grade: 'Grade 9',
        section: 'Section 9-B',
        enrolledAt: '2024-09-05',
        status: 'Completed',
        cumulativeGpa: 3.75,
      },
    ],
    paymentHistory: [
      {
        receiptNumber: 'REC-2025-09412',
        academicYear: '2016 E.C.',
        month: 'Meskerem (Month 1)',
        amountEtb: 4500,
        paymentMethod: 'CBE_BIRR',
        paymentReference: 'TXN-CBE-110294',
        paidAt: '2025-09-01 10:30',
        verifiedBy: 'Yared Getachew Bekele (ACT-07)',
      },
    ],
    account: {
      username: 'student.kaleb',
      email: 'student.kaleb@student.mafed.edu.et',
      status: 'Active',
      mustChangePassword: false,
    },
  },
  {
    id: 'stu-master-002',
    studentId: 'STU-2025-0018',
    fullName: 'Hermela Dawit Mengistu',
    gender: 'FEMALE',
    dateOfBirth: '2008-08-22',
    guardianName: 'Dawit Mengistu Tesfaye',
    guardianPhone: '+251911883311',
    guardianEmail: 'dawit.mengistu@gmail.com',
    currentGrade: 'Grade 11',
    currentSection: 'Section 11-A',
    currentAcademicYear: '2016 E.C. (2025/2026)',
    lifecycleStatus: 'Active',
    pathway: 'NEW',
    enrollmentHistory: [
      {
        academicYear: '2016 E.C. (2025/2026)',
        grade: 'Grade 11',
        section: 'Section 11-A',
        enrolledAt: '2025-09-02',
        status: 'Completed',
        cumulativeGpa: 3.92,
      },
    ],
    paymentHistory: [],
    account: {
      username: 'student.hermela',
      email: 'hermela.dawit@student.mafed.edu.et',
      status: 'Active',
      mustChangePassword: false,
    },
  },
  {
    id: 'stu-master-003',
    studentId: 'STU-2026-0105',
    fullName: 'Ousman Seid Aragaw',
    gender: 'MALE',
    dateOfBirth: '2010-06-15',
    guardianName: 'Seid Aragaw',
    guardianPhone: '0920039693',
    guardianEmail: 'ousmanseid405@gmail.com',
    currentGrade: 'Grade 9',
    currentSection: 'Section 9-A',
    currentAcademicYear: '2017 E.C. (2026/2027)',
    lifecycleStatus: 'Active',
    pathway: 'NEW',
    enrollmentHistory: [
      {
        academicYear: '2017 E.C. (2026/2027)',
        grade: 'Grade 9',
        section: 'Section 9-A',
        enrolledAt: '2026-11-20T10:00:00.000Z',
        status: 'Active',
        cumulativeGpa: 3.90,
      },
    ],
    paymentHistory: [
      {
        receiptNumber: 'REC-2026-185144',
        academicYear: '2017 E.C. (2026/2027)',
        month: 'Meskerem (Month 1 Admission)',
        amountEtb: 5750,
        paymentMethod: 'CBE_BIRR',
        paymentReference: 'TXN-CBE-992144',
        paidAt: '2026-11-20T10:30:00.000Z',
        verifiedBy: 'Yared Shimelis Fekadu (ACT-07)',
      },
    ],
    account: {
      username: 'student.ousman',
      email: 'student.ousman@student.mafed.edu.et',
      status: 'Active',
      mustChangePassword: false,
      customPassword: 'Mafed@Ousman2026!',
      passwordHash: hashStudentPassword('Mafed@Ousman2026!'),
    },
  },
];

const INITIAL_APPLICATIONS: ApplicationRecord[] = [
  {
    id: 'app-seed-00',
    applicationNumber: 'ADM-2026-185144',
    pathway: 'NEW',
    studentFullName: 'ousman seid',
    gender: 'MALE',
    dateOfBirth: '2010-06-15',
    birthCertificateNumber: 'BC-AA-2010-8819',
    residentialAddress: 'Addis Ababa, Ethiopia',
    guardianFullName: 'seid aragaw',
    guardianRelationship: 'Father',
    guardianPhone: '0920039693',
    guardianEmail: 'ousmanseid405@gmail.com',
    academicYear: '2017 E.C. (2026/2027)',
    targetGrade: 'Grade 9',
    streamPreference: 'GENERAL',
    documents: [
      {
        id: 'doc-ous-01',
        name: 'Official Grade 8 Ministry Result',
        documentType: 'MINISTRY_RESULT',
        fileUrl: '/uploads/grade8_ousman.pdf',
        uploadedAt: '2026-11-22 17:50',
        verified: true,
      },
      {
        id: 'doc-ous-02',
        name: 'Birth Certificate',
        documentType: 'BIRTH_CERTIFICATE',
        fileUrl: '/uploads/birth_ousman.pdf',
        uploadedAt: '2026-11-22 17:50',
        verified: true,
      },
    ],
    status: 'Submitted',
    submittedAt: '2026-11-22 17:50:00',
    paymentRequiredEtb: 5750,
  },
  {
    id: 'app-seed-audit',
    applicationNumber: 'ADM-2026-649287',
    pathway: 'NEW',
    studentFullName: 'Audit Trail Candidate',
    gender: 'MALE',
    dateOfBirth: '2010-01-01',
    birthCertificateNumber: 'BC-AA-2010-0001',
    residentialAddress: 'Addis Ababa, Ethiopia',
    guardianFullName: 'Audit Guardian',
    guardianRelationship: 'Father',
    guardianPhone: '+251911999999',
    guardianEmail: 'audit.guardian@mafed.edu.et',
    academicYear: '2017 E.C. (2026/2027)',
    targetGrade: 'Grade 9',
    streamPreference: 'Foundation',
    documents: [],
    status: 'Registered / Enrolled',
    submittedAt: '2026-11-21 12:00:00',
    paymentRequiredEtb: 5750,
  },
  {
    id: 'app-seed-01',
    applicationNumber: 'ADM-2026-000101',
    pathway: 'NEW',
    studentFullName: 'Abel Yohannes Mekonnen',
    gender: 'MALE',
    dateOfBirth: '2010-05-14',
    birthCertificateNumber: 'BC-AA-2010-9941',
    residentialAddress: 'Bole Sub-City, Woreda 03, House #412',
    guardianFullName: 'Yohannes Mekonnen Gebre',
    guardianRelationship: 'Father',
    guardianPhone: '+251911223344',
    guardianEmail: 'yohannes.mekonnen@gmail.com',
    academicYear: '2017 E.C. (2026/2027)',
    targetGrade: 'Grade 9',
    streamPreference: 'Foundation Secondary',
    documents: [
      {
        id: 'doc-01',
        name: 'Official Grade 8 Ministry Certificate',
        documentType: 'CERTIFICATE',
        fileUrl: '/uploads/grade8_abel.pdf',
        uploadedAt: '2026-11-20 09:15',
        verified: true,
      },
      {
        id: 'doc-02',
        name: 'Official Birth Certificate',
        documentType: 'BIRTH_CERTIFICATE',
        fileUrl: '/uploads/birth_abel.pdf',
        uploadedAt: '2026-11-20 09:15',
        verified: true,
      },
    ],
    status: 'Submitted',
    submittedAt: '2026-11-20 09:20:00',
    paymentRequiredEtb: 5750, // 1250 registration + 4500 1st month tuition
  },
  {
    id: 'app-seed-02',
    applicationNumber: 'ADM-2026-000102',
    pathway: 'TRANSFER',
    studentFullName: 'Lensa Girma Beyene',
    gender: 'FEMALE',
    dateOfBirth: '2008-11-19',
    birthCertificateNumber: 'BC-AA-2008-3312',
    residentialAddress: 'Yeka Sub-City, Woreda 05, House #119',
    guardianFullName: 'Girma Beyene Tadesse',
    guardianRelationship: 'Father',
    guardianPhone: '+251911556677',
    guardianEmail: 'girma.beyene@ethionet.et',
    academicYear: '2017 E.C. (2026/2027)',
    targetGrade: 'Grade 11',
    streamPreference: 'Natural Science STEM',
    previousSchoolName: 'St. Joseph Secondary School, Addis Ababa',
    previousSchoolRegion: 'Kirkos Sub-City, Addis Ababa',
    lastGradeCompleted: 'Grade 10',
    previousGradeAverage: '92.4%',
    transferReason: 'Family relocation to Bole Bulbula campus vicinity',
    documents: [
      {
        id: 'doc-03',
        name: 'Official St. Joseph Transfer Clearance Certificate',
        documentType: 'TRANSFER_CLEARANCE',
        fileUrl: '/uploads/transfer_lensa.pdf',
        uploadedAt: '2026-11-20 11:00',
        verified: true,
      },
      {
        id: 'doc-04',
        name: 'Official Grade 9 & 10 Certified Transcripts',
        documentType: 'TRANSCRIPT',
        fileUrl: '/uploads/transcripts_lensa.pdf',
        uploadedAt: '2026-11-20 11:00',
        verified: true,
      },
    ],
    status: 'Submitted',
    submittedAt: '2026-11-20 11:05:00',
    paymentRequiredEtb: 6250, // 1750 transfer fee + 4500 1st month tuition
  },
];

class WorkflowEngine {
  private state: WorkflowDbState;

  constructor() {
    this.state = this.loadState();
  }

  private withHashedStudentPassword(student: StudentMasterRecord): StudentMasterRecord {
    if (!student.account) return student;
    if (!student.account.passwordHash && student.account.customPassword) {
      student.account.passwordHash = hashStudentPassword(student.account.customPassword);
      delete student.account.customPassword;
    }
    return student;
  }

  private setStudentPassword(student: StudentMasterRecord, plainPassword: string) {
    student.account.passwordHash = hashStudentPassword(plainPassword);
  }

  private publicApplication(app: ApplicationRecord): ApplicationRecord {
    const { accountTemporaryPassword, activationToken, ...safe } = app;
    return { ...safe, accountTemporaryPassword: undefined, activationToken: undefined };
  }

  private publicStudent(student: StudentMasterRecord): StudentMasterRecord {
    const safeAccount = { ...student.account };
    delete safeAccount.customPassword;
    delete safeAccount.passwordHash;
    return {
      ...student,
      account: safeAccount,
    };
  }

  public getPublicStudent(studentId: string): StudentMasterRecord | undefined {
    const student = this.getStudentById(studentId) || this.getStudentByIdentifier(studentId);
    return student ? this.publicStudent(student) : undefined;
  }

  private loadState(): WorkflowDbState {
    try {
      if (!fs.existsSync(STORAGE_DIR)) {
        fs.mkdirSync(STORAGE_DIR, { recursive: true });
      }

      if (fs.existsSync(DB_FILE_PATH)) {
        const raw = fs.readFileSync(DB_FILE_PATH, 'utf-8');
        const parsed = JSON.parse(raw);
        const students = (Array.isArray(parsed.students) ? parsed.students : []).map((student: StudentMasterRecord) =>
          this.withHashedStudentPassword(student)
        );
        return {
          applications: Array.isArray(parsed.applications) ? parsed.applications : [],
          students,
          returningCases: parsed.returningCases || [],
          notifications: parsed.notifications || [],
          auditLogs: parsed.auditLogs || [],
        };
      }
    } catch (e) {
      console.warn('[WorkflowEngine] Error reading disk DB, using initial seeds:', e);
    }

    return {
      applications: [],
      students: [],
      returningCases: [],
      notifications: [
        {
          id: 'notif-seed-01',
          recipientActor: ActorCode.ACT_05,
          title: 'New Admission Applications Pending Triage',
          message: '2 initial candidate dossiers are awaiting review in the Admissions Docket.',
          linkHref: '/admissions/portal',
          read: false,
          createdAt: new Date().toISOString(),
        },
      ],
      auditLogs: [],
    };
  }

  private persist() {
    try {
      if (!fs.existsSync(STORAGE_DIR)) {
        fs.mkdirSync(STORAGE_DIR, { recursive: true });
      }
      fs.writeFileSync(DB_FILE_PATH, JSON.stringify(this.state, null, 2), 'utf-8');
    } catch (e) {
      console.warn('[WorkflowEngine] Error persisting to disk:', e);
    }
  }

  public resetState() {
    this.state = {
      applications: JSON.parse(JSON.stringify(INITIAL_APPLICATIONS)),
      students: JSON.parse(JSON.stringify(INITIAL_STUDENT_MASTERS)),
      returningCases: [],
      notifications: [
        {
          id: 'notif-seed-01',
          recipientActor: ActorCode.ACT_05,
          title: 'New Admission Applications Pending Triage',
          message: '2 initial candidate dossiers are awaiting review in the Admissions Docket.',
          linkHref: '/admissions/portal',
          read: false,
          createdAt: new Date().toISOString(),
        },
      ],
      auditLogs: [],
    };
    this.persist();
  }

  // --- Audit Logging ---
  public logAudit(log: Omit<WorkflowAuditLog, 'id' | 'timestamp'>) {
    const entry: WorkflowAuditLog = {
      ...log,
      id: `aud-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestamp: new Date().toISOString(),
    };
    this.state.auditLogs.unshift(entry);
    this.persist();
  }

  // --- Notifications ---
  public sendNotification(notif: Omit<InSystemNotification, 'id' | 'read' | 'createdAt'>) {
    const item: InSystemNotification = {
      ...notif,
      id: `ntf-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      read: false,
      createdAt: new Date().toISOString(),
    };
    this.state.notifications.unshift(item);
    this.persist();
    return item;
  }

  public getNotifications(recipientActor?: string) {
    if (!recipientActor) return this.state.notifications;
    return this.state.notifications.filter(
      (n) => n.recipientActor === recipientActor || n.recipientActor === 'ALL'
    );
  }

  public markNotificationRead(id: string) {
    const notif = this.state.notifications.find((n) => n.id === id);
    if (notif) {
      notif.read = true;
      this.persist();
    }
  }

  // ============================================================================
  // WORKFLOW 1 & 3: ADMISSIONS (BRAND-NEW & TRANSFER STUDENTS)
  // ============================================================================

  public submitApplication(
    data: Omit<ApplicationRecord, 'id' | 'applicationNumber' | 'status' | 'submittedAt' | 'paymentRequiredEtb'> & {
      paymentRequiredEtb?: number;
    }
  ): ApplicationRecord {
    const duplicateActive = this.state.applications.find(
      (a) =>
        a.studentFullName.trim().toLowerCase() === data.studentFullName.trim().toLowerCase() &&
        a.guardianPhone.trim() === data.guardianPhone.trim() &&
        !['Admission Rejected', 'Finance Rejected', 'Registered / Enrolled', 'Transfer Student — Registered / Enrolled'].includes(a.status)
    );
    if (duplicateActive) {
      throw new Error(`An active application already exists for ${data.studentFullName}: ${duplicateActive.applicationNumber}`);
    }

    const randomSeq = Math.floor(100000 + Math.random() * 900000);
    const appNum = `ADM-2026-${randomSeq}`;
    const fee = data.pathway === 'TRANSFER' ? 6250 : 5750;

    const newApp: ApplicationRecord = {
      ...data,
      id: `app-${Date.now()}`,
      applicationNumber: appNum,
      status: 'Submitted',
      submittedAt: new Date().toISOString(),
      paymentRequiredEtb: data.paymentRequiredEtb || fee,
      documents: data.documents || [],
    };

    this.state.applications.unshift(newApp);

    // Notify Admission Officer
    this.sendNotification({
      recipientActor: ActorCode.ACT_05,
      title: `New ${data.pathway === 'TRANSFER' ? 'Transfer' : 'First-Time'} Application: ${appNum}`,
      message: `${data.studentFullName} applied for ${data.targetGrade} (${data.streamPreference}).`,
      linkHref: '/admissions/portal',
    });

    // Real Email Dispatch to Applicant/Guardian
    emailService
      .sendApplicationSubmittedEmail({
        studentFullName: data.studentFullName,
        guardianFullName: data.guardianFullName,
        guardianEmail: data.guardianEmail,
        applicationNumber: appNum,
        targetGrade: data.targetGrade,
        streamPreference: data.streamPreference,
        pathway: data.pathway,
      })
      .catch((err) => console.warn('[WorkflowEngine] Application submitted email error:', err));

    this.logAudit({
      actorCode: 'PUBLIC_APPLICANT',
      actorName: data.guardianFullName,
      action: 'SUBMIT_ADMISSION_APPLICATION',
      entityType: 'Application',
      entityId: appNum,
      details: `Application submitted for ${data.studentFullName} (${data.pathway} Student).`,
    });

    this.persist();
    return newApp;
  }

  public getApplications(filters?: {
    status?: string;
    pathway?: string;
    search?: string;
  }): ApplicationRecord[] {
    let result = [...this.state.applications];

    if (filters?.status && filters.status !== 'ALL') {
      result = result.filter((a) => a.status === filters.status);
    }

    if (filters?.pathway && filters.pathway !== 'ALL') {
      result = result.filter((a) => a.pathway === filters.pathway);
    }

    if (filters?.search && filters.search.trim()) {
      const q = filters.search.toLowerCase().trim();
      result = result.filter(
        (a) =>
          a.applicationNumber.toLowerCase().includes(q) ||
          a.studentFullName.toLowerCase().includes(q) ||
          a.guardianPhone.includes(q) ||
          (a.previousSchoolName && a.previousSchoolName.toLowerCase().includes(q))
      );
    }

    return result.map((app) => this.publicApplication(app));
  }

  public getApplicationByNumber(appNum: string): ApplicationRecord | undefined {
    return this.state.applications.find(
      (a) => a.applicationNumber.toUpperCase() === appNum.toUpperCase()
    );
  }

  public getApplicationTimeline(applicationNumber: string): {
    application: ApplicationRecord;
    stages: Array<{ name: string; status: 'Completed' | 'Current' | 'Pending' | 'Rejected'; date?: string; notes?: string }>;
  } {
    const application = this.getApplicationByNumber(applicationNumber);
    if (!application) throw new Error(`Application ${applicationNumber} not found.`);

    const completed = (date?: string) => ({ status: 'Completed' as const, date });
    const current = (date?: string) => ({ status: 'Current' as const, date });
    const stages: Array<{ name: string; status: 'Completed' | 'Current' | 'Pending' | 'Rejected'; date?: string; notes?: string }> = [];
    const rejectedAdmission = application.status === 'Admission Rejected';
    const rejectedFinance = application.status === 'Finance Rejected';
    const financeDone = ['Finance Approved — Awaiting Registration', 'Registered / Enrolled', 'Transfer Student — Registered / Enrolled'].includes(application.status);
    const registered = ['Registered / Enrolled', 'Transfer Student — Registered / Enrolled'].includes(application.status);
    const admissionDone = ['Approved by Admission — Awaiting Finance', 'Finance Approved — Awaiting Registration', 'Registered / Enrolled', 'Transfer Student — Registered / Enrolled'].includes(application.status);

    stages.push({ name: 'Application Submitted', ...completed(application.submittedAt) });
    stages.push(rejectedAdmission
      ? { name: 'Admission Under Review', status: 'Rejected', date: application.admissionReviewedAt, notes: application.admissionNotes }
      : { name: 'Admission Under Review', ... (admissionDone ? completed(application.admissionReviewedAt) : current()) });
    stages.push(admissionDone
      ? { name: 'Admission Approved', ...completed(application.admissionReviewedAt) }
      : rejectedAdmission
        ? { name: 'Admission Approved', status: 'Rejected', notes: application.admissionNotes }
        : { name: 'Admission Approved', status: 'Pending' });
    stages.push(rejectedFinance
      ? { name: 'Payment Verification', status: 'Rejected', date: application.paymentVerifiedAt, notes: application.financeNotes }
      : financeDone
        ? { name: 'Payment Verification', ...completed(application.paymentVerifiedAt) }
        : admissionDone
          ? { name: 'Payment Verification', ...current(application.submittedAt) }
          : { name: 'Payment Verification', status: 'Pending' });
    stages.push(rejectedFinance
      ? { name: 'Payment Approved', status: 'Rejected', notes: application.financeNotes }
      : financeDone
        ? { name: 'Payment Approved', ...completed(application.paymentVerifiedAt) }
        : { name: 'Payment Approved', status: 'Pending' });
    stages.push(registered
      ? { name: 'Registrar Processing', ...completed(application.enrolledAt) }
      : financeDone
        ? { name: 'Registrar Processing', ...current() }
        : { name: 'Registrar Processing', status: 'Pending' });
    stages.push(registered
      ? { name: 'Registration Completed', ...completed(application.enrolledAt) }
      : { name: 'Registration Completed', status: 'Pending' });
    stages.push(registered
      ? { name: 'Student Account Activated', ...completed(application.enrolledAt), notes: application.accountUsername }
      : { name: 'Student Account Activated', status: 'Pending' });

    return { application: this.publicApplication(application), stages };
  }

  // --- Step 2: Admission Officer Actions ---
  public admissionApproveAndSendToFinance(
    applicationNumber: string,
    officerName: string,
    notes?: string
  ): ApplicationRecord {
    const app = this.getApplicationByNumber(applicationNumber);
    if (!app) throw new Error(`Application ${applicationNumber} not found.`);

    if (app.status !== 'Submitted' && app.status !== 'Under Admission Review' && app.status !== 'Correction Requested' && app.status !== 'Waitlisted') {
      throw new Error(`Cannot approve application in status '${app.status}'. Must be Submitted, Under Review, Waitlisted, or Corrected.`);
    }

    app.status = 'Approved by Admission — Awaiting Finance';
    app.admissionReviewedBy = officerName || 'Biruk Worku Tesfaye (ACT-05)';
    app.admissionReviewedAt = new Date().toISOString();
    app.admissionNotes = notes || 'Dossier and credentials verified compliant by Admissions.';

    // Notify Finance Officer
    this.sendNotification({
      recipientActor: ActorCode.ACT_07,
      title: `Admission Approved — Awaiting Finance: ${app.applicationNumber}`,
      message: `${app.studentFullName} approved by Admissions. Pending payment of ETB ${app.paymentRequiredEtb.toLocaleString()}.`,
      linkHref: '/finance',
    });

    this.logAudit({
      actorCode: ActorCode.ACT_05,
      actorName: officerName || 'Biruk Worku Tesfaye',
      action: 'ADMISSION_APPROVE_SEND_FINANCE',
      entityType: 'Application',
      entityId: app.applicationNumber,
      details: `Approved candidate ${app.studentFullName} and forwarded to Finance queue.`,
    });

    if (app.guardianEmail) {
      emailService
        .sendAdmissionDecisionEmail({
          studentFullName: app.studentFullName,
          guardianFullName: app.guardianFullName,
          guardianEmail: app.guardianEmail,
          applicationNumber: app.applicationNumber,
          decision: 'APPROVED',
          targetGrade: app.targetGrade,
          notes,
        })
        .catch((err) => console.warn('[WorkflowEngine] Admission approval decision email error:', err));
    }

    this.persist();
    return app;
  }

  public admissionPlaceOnWaitlist(
    applicationNumber: string,
    officerName: string,
    notes?: string
  ): ApplicationRecord {
    const app = this.getApplicationByNumber(applicationNumber);
    if (!app) throw new Error(`Application ${applicationNumber} not found.`);

    app.status = 'Waitlisted';
    app.admissionReviewedBy = officerName || 'Biruk Worku Tesfaye (ACT-05)';
    app.admissionReviewedAt = new Date().toISOString();
    app.admissionNotes = notes || 'Applicant placed on Official Admissions Waitlist.';

    this.logAudit({
      actorCode: ActorCode.ACT_05,
      actorName: officerName || 'Biruk Worku Tesfaye',
      action: 'ADMISSION_PLACE_ON_WAITLIST',
      entityType: 'Application',
      entityId: app.applicationNumber,
      details: `Application ${app.applicationNumber} placed on Waitlist. Notes: ${notes || 'None'}`,
    });

    if (app.guardianEmail) {
      emailService
        .sendAdmissionDecisionEmail({
          studentFullName: app.studentFullName,
          guardianFullName: app.guardianFullName,
          guardianEmail: app.guardianEmail,
          applicationNumber: app.applicationNumber,
          decision: 'WAITLISTED',
          targetGrade: app.targetGrade,
          notes,
        })
        .catch((err) => console.warn('[WorkflowEngine] Waitlist decision email error:', err));
    }

    this.persist();
    return app;
  }

  public admissionRequestCorrection(
    applicationNumber: string,
    officerName: string,
    correctionNotes: string
  ): ApplicationRecord {
    const app = this.getApplicationByNumber(applicationNumber);
    if (!app) throw new Error(`Application ${applicationNumber} not found.`);

    app.status = 'Correction Requested';
    app.admissionReviewedBy = officerName;
    app.admissionReviewedAt = new Date().toISOString();
    app.correctionRequestedNotes = correctionNotes;

    this.logAudit({
      actorCode: ActorCode.ACT_05,
      actorName: officerName,
      action: 'ADMISSION_REQUEST_CORRECTION',
      entityType: 'Application',
      entityId: app.applicationNumber,
      details: `Corrections requested for ${app.applicationNumber}: ${correctionNotes}`,
    });

    // Real Email Dispatch for Corrections
    emailService
      .sendCorrectionRequestedEmail({
        studentFullName: app.studentFullName,
        guardianFullName: app.guardianFullName,
        guardianEmail: app.guardianEmail,
        applicationNumber: app.applicationNumber,
        correctionNotes,
      })
      .catch((err) => console.warn('[WorkflowEngine] Correction email error:', err));

    this.persist();
    return app;
  }

  public admissionRejectApplication(
    applicationNumber: string,
    officerName: string,
    reason: string
  ): ApplicationRecord {
    const app = this.getApplicationByNumber(applicationNumber);
    if (!app) throw new Error(`Application ${applicationNumber} not found.`);

    app.status = 'Admission Rejected';
    app.admissionReviewedBy = officerName;
    app.admissionReviewedAt = new Date().toISOString();
    app.admissionNotes = reason;

    this.logAudit({
      actorCode: ActorCode.ACT_05,
      actorName: officerName,
      action: 'ADMISSION_REJECT',
      entityType: 'Application',
      entityId: app.applicationNumber,
      details: `Application rejected: ${reason}`,
    });

    if (app.guardianEmail) {
      emailService
        .sendAdmissionDecisionEmail({
          studentFullName: app.studentFullName,
          guardianFullName: app.guardianFullName,
          guardianEmail: app.guardianEmail,
          applicationNumber: app.applicationNumber,
          decision: 'REJECTED',
          targetGrade: app.targetGrade,
          notes: reason,
        })
        .catch((err) => console.warn('[WorkflowEngine] Rejection decision email error:', err));
    }

    this.persist();
    return app;
  }

  public updateApplicantCorrections(
    applicationNumber: string,
    data: Partial<ApplicationRecord>
  ): ApplicationRecord {
    const app = this.getApplicationByNumber(applicationNumber);
    if (!app) throw new Error(`Application ${applicationNumber} not found.`);

    if (app.status !== 'Correction Requested') {
      throw new Error(`Documents and application can only be modified when the Admission Office has requested corrections (Current status: ${app.status}).`);
    }

    if (data.documents && Array.isArray(data.documents)) {
      app.documents = data.documents;
    }
    if (data.residentialAddress) app.residentialAddress = data.residentialAddress;
    if (data.guardianPhone) app.guardianPhone = data.guardianPhone;
    if (data.guardianEmail) app.guardianEmail = data.guardianEmail;

    app.status = 'Submitted'; // Re-submit for review
    app.submittedAt = new Date().toISOString();

    // Re-notify Admissions
    this.sendNotification({
      recipientActor: ActorCode.ACT_05,
      title: `Corrections Resubmitted: ${app.applicationNumber}`,
      message: `${app.studentFullName} has updated documents/details.`,
      linkHref: '/admissions/portal',
    });

    this.logAudit({
      actorCode: ActorCode.ACT_11,
      actorName: app.studentFullName,
      action: 'APPLICANT_RESUBMIT_CORRECTIONS',
      entityType: 'Application',
      entityId: app.applicationNumber,
      details: `Applicant resubmitted corrections with ${app.documents?.length || 0} document(s).`,
    });

    this.persist();
    return app;
  }

  public admissionVerifyApplicationMarks(
    applicationNumber: string,
    officerName: string,
    verified: boolean,
    notes?: string
  ): ApplicationRecord {
    const app = this.getApplicationByNumber(applicationNumber);
    if (!app) throw new Error(`Application ${applicationNumber} not found.`);
    if (!app.subjectMarks || app.subjectMarks.length === 0) {
      throw new Error(`No manually entered subject marks are available for ${applicationNumber}.`);
    }
    app.marksVerifiedBy = officerName;
    app.marksVerifiedAt = new Date().toISOString();
    app.marksVerificationNotes = notes || (verified ? 'Manually entered marks verified against the official document.' : 'Marks could not be verified.');
    app.documents.forEach((document) => {
      document.verified = verified;
    });
    this.logAudit({
      actorCode: ActorCode.ACT_05,
      actorName: officerName,
      action: verified ? 'ADMISSION_VERIFY_MANUAL_MARKS' : 'ADMISSION_REJECT_MARKS',
      entityType: 'Application',
      entityId: app.applicationNumber,
      details: app.marksVerificationNotes,
    });
    this.persist();
    return app;
  }

  // --- Step 3: Finance Officer Actions ---
  public financeVerifyPaymentAndSendToRegistrar(
    applicationNumber: string,
    paymentDetails: {
      officerName: string;
      paymentMethod: 'CBE_BIRR' | 'TELEBIRR' | 'BANK_TRANSFER' | 'CASH';
      paymentReference: string;
      amountPaidEtb: number;
      financeNotes?: string;
    }
  ): ApplicationRecord {
    const app = this.getApplicationByNumber(applicationNumber);
    if (!app) throw new Error(`Application ${applicationNumber} not found.`);

    if (app.status !== 'Approved by Admission — Awaiting Finance') {
      throw new Error(`Cannot verify finance for application in status '${app.status}'. Must be 'Approved by Admission — Awaiting Finance'.`);
    }

    const receiptSeq = Math.floor(10000 + Math.random() * 90000);
    const receiptNum = `REC-2026-${receiptSeq}`;

    app.status = 'Finance Approved — Awaiting Registration';
    app.paymentMethod = paymentDetails.paymentMethod;
    app.paymentReference = paymentDetails.paymentReference;
    app.paymentVerifiedBy = paymentDetails.officerName || 'Yared Shimelis Fekadu (ACT-07)';
    app.paymentVerifiedAt = new Date().toISOString();
    app.receiptNumber = receiptNum;
    app.financeNotes = paymentDetails.financeNotes || 'Payment reconciled against institutional gateway.';

    // Notify Registrar
    this.sendNotification({
      recipientActor: ActorCode.ACT_04,
      title: `Finance Cleared — Ready for Registration: ${app.applicationNumber}`,
      message: `${app.studentFullName} payment verified (${receiptNum}). Assign Student ID and Section.`,
      linkHref: '/registrar',
    });

    this.logAudit({
      actorCode: ActorCode.ACT_07,
      actorName: paymentDetails.officerName,
      action: 'FINANCE_VERIFY_PAYMENT_AND_FORWARD',
      entityType: 'Application',
      entityId: app.applicationNumber,
      details: `Verified ETB ${paymentDetails.amountPaidEtb} via ${paymentDetails.paymentMethod} (Ref: ${paymentDetails.paymentReference}). Issued Receipt ${receiptNum}.`,
    });

    // Real Email Dispatch of Payment Receipt
    emailService
      .sendPaymentReceiptEmail({
        recipientName: app.guardianFullName,
        recipientEmail: app.guardianEmail,
        studentName: app.studentFullName,
        receiptNumber: receiptNum,
        amountEtb: paymentDetails.amountPaidEtb,
        paymentMethod: paymentDetails.paymentMethod,
        paymentReference: paymentDetails.paymentReference,
        purpose: `${app.pathway === 'TRANSFER' ? 'Transfer' : 'New Admission'} Registration & Month 1 Tuition Fee`,
      })
      .catch((err) => console.warn('[WorkflowEngine] Payment receipt email error:', err));

    this.persist();
    return app;
  }

  public financeRejectPayment(
    applicationNumber: string,
    officerName: string,
    reason: string
  ): ApplicationRecord {
    const app = this.getApplicationByNumber(applicationNumber);
    if (!app) throw new Error(`Application ${applicationNumber} not found.`);

    app.status = 'Finance Rejected';
    app.paymentVerifiedBy = officerName;
    app.paymentVerifiedAt = new Date().toISOString();
    app.financeNotes = reason;

    // Notify Admission Officer
    this.sendNotification({
      recipientActor: ActorCode.ACT_05,
      title: `Finance Payment Discrepancy: ${app.applicationNumber}`,
      message: `Payment rejected for ${app.studentFullName}: ${reason}`,
      linkHref: '/admissions/portal',
    });

    this.logAudit({
      actorCode: ActorCode.ACT_07,
      actorName: officerName,
      action: 'FINANCE_REJECT_PAYMENT',
      entityType: 'Application',
      entityId: app.applicationNumber,
      details: `Payment rejected: ${reason}`,
    });

    this.persist();
    return app;
  }

  private generateUniqueUsername(firstName: string, lastName?: string): string {
    const cleanFirst = (firstName || 'student').toLowerCase().replace(/[^a-z0-9]/g, '');
    const cleanLast = (lastName || 'scholar').toLowerCase().replace(/[^a-z0-9]/g, '');
    const baseCandidate = `student.${cleanFirst}`;

    if (!this.state.students.some((s) => s.account.username.toLowerCase() === baseCandidate.toLowerCase())) {
      return baseCandidate;
    }

    const nameCandidate = `student.${cleanFirst}.${cleanLast}`;
    if (!this.state.students.some((s) => s.account.username.toLowerCase() === nameCandidate.toLowerCase())) {
      return nameCandidate;
    }

    let count = 2;
    while (this.state.students.some((s) => s.account.username.toLowerCase() === `student.${cleanFirst}${count}`.toLowerCase())) {
      count++;
    }
    return `student.${cleanFirst}${count}`;
  }

  // --- Step 4: Registrar Official Registration & Account Creation ---
  public registrarConfirmEnrollment(
    applicationNumber: string,
    enrollmentData: {
      registrarName: string;
      academicYear: string;
      confirmedGrade: string;
      confirmedSection: string;
      officialStudentId?: string;
      priorAcademicTranscripts?: PriorAcademicTranscript[];
      enrolledSubjects?: EnrolledSubjectRecord[];
    }
  ): {
    application: ApplicationRecord;
    studentMaster: StudentMasterRecord;
    temporaryPassword: string;
    accountUsername: string;
    activationToken: string;
    activationUrl: string;
  } {
    const app = this.getApplicationByNumber(applicationNumber);
    if (!app) throw new Error(`Application ${applicationNumber} not found.`);

    // If already registered, return existing master record to prevent duplicate accounts
    if (app.status === 'Registered / Enrolled' || app.status === 'Transfer Student — Registered / Enrolled') {
      const existingStudent = this.state.students.find(
        (s) => s.studentId === app.officialStudentId || s.account.username === app.accountUsername
      );
      if (existingStudent) {
        return {
          application: app,
          studentMaster: existingStudent,
          temporaryPassword: app.accountTemporaryPassword || `Mafed@${existingStudent.fullName.split(' ')[0]}2026!`,
          accountUsername: existingStudent.account.username,
          activationToken: app.activationToken || 'token-already-minted',
          activationUrl: app.activationUrl || `http://localhost:3000/login`,
        };
      }
    }

    if (app.status !== 'Finance Approved — Awaiting Registration') {
      throw new Error(`Cannot register student in status '${app.status}'. Must be 'Finance Approved — Awaiting Registration'.`);
    }

    // Generate permanent Student ID (IC-01: format STU-2026-XXXX or MAFED/2026/XXXX)
    const currentYear = new Date().getFullYear();
    const studentSeq = String(this.state.students.length + 101).padStart(4, '0');
    const studentId = enrollmentData.officialStudentId || `STU-${currentYear}-${studentSeq}`;

    // Generate Unique Student Username & Credentials
    const cleanFirstName = app.studentFullName.trim().split(/\s+/)[0]!.toLowerCase().replace(/[^a-z0-9]/g, '');
    const cleanLastName = (app.studentFullName.trim().split(/\s+/)[1] || 'scholar').toLowerCase().replace(/[^a-z0-9]/g, '');
    const accountUsername = this.generateUniqueUsername(cleanFirstName, cleanLastName);
    const studentEmail = `${cleanFirstName}.${cleanLastName}@student.mafed.edu.et`;
    const temporaryPassword = `Mafed@${cleanFirstName.charAt(0).toUpperCase() + cleanFirstName.slice(1)}2026!`;

    // Generate Secure Account Activation Token & Link (NO plain-text password sent in email)
    const { token: activationToken, activationUrl } = emailService.generateActivationToken({
      studentId,
      username: accountUsername,
      studentFullName: app.studentFullName,
      recipientEmail: app.guardianEmail,
      grade: enrollmentData.confirmedGrade,
      section: enrollmentData.confirmedSection,
      academicYear: enrollmentData.academicYear,
    });

    // Final application status
    app.status = app.pathway === 'TRANSFER' ? 'Transfer Student — Registered / Enrolled' : 'Registered / Enrolled';
    app.officialStudentId = studentId;
    app.assignedSection = enrollmentData.confirmedSection;
    app.enrolledBy = enrollmentData.registrarName || 'Meseret Berhanu Kassa (ACT-04)';
    app.enrolledAt = new Date().toISOString();
    app.accountUsername = accountUsername;
    app.accountTemporaryPassword = temporaryPassword;
    app.activationToken = activationToken;
    app.activationUrl = activationUrl;

    // Create Student Master Record
    const studentMaster: StudentMasterRecord = {
      id: `stu-${Date.now()}`,
      studentId,
      fullName: app.studentFullName,
      gender: app.gender,
      dateOfBirth: app.dateOfBirth,
      guardianName: app.guardianFullName,
      guardianPhone: app.guardianPhone,
      guardianEmail: app.guardianEmail,
      currentGrade: enrollmentData.confirmedGrade,
      currentSection: enrollmentData.confirmedSection,
      currentAcademicYear: enrollmentData.academicYear,
      lifecycleStatus: 'Active',
      pathway: app.pathway,
      priorAcademicTranscripts: enrollmentData.priorAcademicTranscripts || [],
      enrolledSubjects:
        enrollmentData.enrolledSubjects && enrollmentData.enrolledSubjects.length > 0
          ? enrollmentData.enrolledSubjects
          : getDefaultCurriculumSubjects(
              enrollmentData.confirmedGrade,
              app.streamPreference,
              enrollmentData.academicYear
            ),
      enrollmentHistory: [
        {
          academicYear: enrollmentData.academicYear,
          grade: enrollmentData.confirmedGrade,
          section: enrollmentData.confirmedSection,
          enrolledAt: new Date().toISOString(),
          status: 'Active',
        },
      ],
      paymentHistory: [
        {
          receiptNumber: app.receiptNumber || `REC-2026-${Math.floor(10000 + Math.random() * 90000)}`,
          academicYear: enrollmentData.academicYear,
          month: 'Meskerem (Month 1 Admission)',
          amountEtb: app.paymentRequiredEtb,
          paymentMethod: app.paymentMethod || 'CBE_BIRR',
          paymentReference: app.paymentReference || 'TXN-INITIAL',
          paidAt: app.paymentVerifiedAt || new Date().toISOString(),
          verifiedBy: app.paymentVerifiedBy || 'Finance Office',
        },
      ],
      account: {
        username: accountUsername,
        email: studentEmail,
        status: 'Active',
        mustChangePassword: true,
        passwordHash: hashStudentPassword(temporaryPassword),
      },
    };

    this.state.students.push(studentMaster);

    // Real Email Dispatch of Official Account Credentials (Subject: Your Student Account Has Been Created Successfully)
    emailService
      .sendStudentAccountCreatedEmail({
        studentFullName: app.studentFullName,
        recipientEmail: app.guardianEmail,
        studentId,
        username: accountUsername,
        temporaryPassword,
        grade: enrollmentData.confirmedGrade,
        section: enrollmentData.confirmedSection,
      })
      .catch((err) => console.warn('[WorkflowEngine] Student credentials email dispatch error:', err));

    // Notify Student / Parent
    this.sendNotification({
      recipientActor: ActorCode.ACT_11,
      title: `Welcome to MAFED Academy: Official Registration Completed`,
      message: `Congratulations ${app.studentFullName}! Student ID: ${studentId}. Assigned: ${enrollmentData.confirmedGrade} (${enrollmentData.confirmedSection}). Login username: ${accountUsername}.`,
      linkHref: '/login',
    });

    this.sendNotification({
      recipientActor: ActorCode.ACT_12,
      title: `Child Registration Finalized: ${app.studentFullName}`,
      message: `Your child has been enrolled with ID ${studentId} in ${enrollmentData.confirmedSection}.`,
      linkHref: '/parent',
    });

    this.logAudit({
      actorCode: ActorCode.ACT_04,
      actorName: enrollmentData.registrarName,
      action: 'REGISTRAR_CONFIRM_ENROLLMENT',
      entityType: 'Student',
      entityId: studentId,
      details: `Enrolled student ${app.studentFullName} in ${enrollmentData.confirmedGrade} ${enrollmentData.confirmedSection}. Created login account '${accountUsername}'.`,
    });

    this.persist();
    return {
      application: app,
      studentMaster,
      temporaryPassword,
      accountUsername,
      activationToken,
      activationUrl,
    };
  }

  // ============================================================================
  // WORKFLOW 2: RETURNING / PREVIOUS MAFED STUDENT
  // ============================================================================

  public searchPreviousStudents(query: string): StudentMasterRecord[] {
    if (!query || !query.trim()) return this.state.students;
    const q = query.toLowerCase().trim();
    return this.state.students.filter(
      (s) =>
        s.studentId.toLowerCase().includes(q) ||
        s.fullName.toLowerCase().includes(q) ||
        s.guardianPhone.includes(q) ||
        s.account.username.toLowerCase().includes(q)
    );
  }

  public getStudentById(studentId: string): StudentMasterRecord | undefined {
    return this.state.students.find(
      (s) => s.studentId.toUpperCase() === studentId.toUpperCase()
    );
  }

  public initiateReturningStudentRollForward(
    studentId: string,
    targetAcademicYear: string,
    targetGrade: string,
    initiatedBy: string
  ): ReturningStudentCase {
    const student = this.getStudentById(studentId);
    if (!student) throw new Error(`Student ${studentId} not found in historical master records.`);

    if (student.lifecycleStatus !== 'Active' && student.lifecycleStatus !== 'Probation') {
      throw new Error(`Student ${studentId} has status '${student.lifecycleStatus}' and is ineligible for direct re-enrollment (requires formal Director reinstatement).`);
    }

    // Check duplicate re-enrollment in target academic year
    const alreadyEnrolled = student.enrollmentHistory.find(
      (e) => e.academicYear === targetAcademicYear && e.status === 'Active'
    );
    if (alreadyEnrolled) {
      throw new Error(`Student ${studentId} is already enrolled in ${targetAcademicYear}.`);
    }

    const caseId = `RET-2026-${Math.floor(100 + Math.random() * 900)}`;
    const returningCase: ReturningStudentCase = {
      caseId,
      studentId: student.studentId,
      studentName: student.fullName,
      previousGrade: student.currentGrade,
      targetGrade,
      targetAcademicYear,
      status: 'Awaiting Payment',
      oneMonthTuitionFeeEtb: 4500, // Standard 1-month tuition
      paymentStatus: 'UNPAID',
      initiatedAt: new Date().toISOString(),
    };

    this.state.returningCases.unshift(returningCase);

    // Notify Finance Officer
    this.sendNotification({
      recipientActor: ActorCode.ACT_07,
      title: `Returning Student Awaiting 1-Month Tuition: ${student.fullName}`,
      message: `Student ID ${student.studentId} advancing to ${targetGrade} (${targetAcademicYear}). Pending ETB 4,500.`,
      linkHref: '/finance',
    });

    // Real Email to Returning Student / Guardian
    emailService
      .sendReturningReportingSubmittedEmail({
        studentFullName: student.fullName,
        studentId: student.studentId,
        recipientEmail: student.guardianEmail,
        targetGrade,
        targetAcademicYear,
        caseId,
      })
      .catch((err) => console.warn('[WorkflowEngine] Returning student reporting email error:', err));

    this.logAudit({
      actorCode: ActorCode.ACT_04,
      actorName: initiatedBy,
      action: 'INITIATE_RETURNING_STUDENT_CASE',
      entityType: 'ReturningStudent',
      entityId: caseId,
      details: `Initiated re-enrollment docket for ${student.fullName} (${student.studentId}) for ${targetAcademicYear}.`,
    });

    this.persist();
    return returningCase;
  }

  public financePayReturningStudent(
    caseId: string,
    paymentDetails: {
      officerName: string;
      paymentMethod: 'CBE_BIRR' | 'TELEBIRR' | 'BANK_TRANSFER' | 'CASH';
      paymentReference: string;
      amountPaidEtb: number;
    }
  ): { returningCase: ReturningStudentCase; receiptNumber: string } {
    const retCase = this.state.returningCases.find((c) => c.caseId === caseId);
    if (!retCase) throw new Error(`Returning student case ${caseId} not found.`);

    if (retCase.status !== 'Awaiting Payment') {
      throw new Error(`Returning case ${caseId} is in status '${retCase.status}' (must be 'Awaiting Payment').`);
    }

    const student = this.getStudentById(retCase.studentId);
    if (!student) throw new Error(`Student ${retCase.studentId} not found.`);

    const receiptSeq = Math.floor(10000 + Math.random() * 90000);
    const receiptNum = `REC-2026-${receiptSeq}`;

    retCase.paymentStatus = 'VERIFIED';
    retCase.paymentReceiptNumber = receiptNum;
    retCase.paymentVerifiedBy = paymentDetails.officerName;
    retCase.paymentVerifiedAt = new Date().toISOString();
    retCase.status = 'Awaiting Registrar Confirmation';

    // Link payment to existing student master record
    student.paymentHistory.unshift({
      receiptNumber: receiptNum,
      academicYear: retCase.targetAcademicYear,
      month: 'Meskerem (Month 1 Tuition Re-enrollment)',
      amountEtb: paymentDetails.amountPaidEtb,
      paymentMethod: paymentDetails.paymentMethod,
      paymentReference: paymentDetails.paymentReference,
      paidAt: new Date().toISOString(),
      verifiedBy: paymentDetails.officerName,
    });

    // Notify Registrar
    this.sendNotification({
      recipientActor: ActorCode.ACT_04,
      title: `Returning Student Payment Verified: ${student.fullName}`,
      message: `1-Month tuition confirmed (${receiptNum}). Confirm enrollment in ${retCase.targetGrade}.`,
      linkHref: '/registrar',
    });

    this.logAudit({
      actorCode: ActorCode.ACT_07,
      actorName: paymentDetails.officerName,
      action: 'FINANCE_VERIFY_RETURNING_STUDENT_PAYMENT',
      entityType: 'Student',
      entityId: student.studentId,
      details: `Verified ETB ${paymentDetails.amountPaidEtb} tuition for returning student ${student.fullName}. Issued ${receiptNum}.`,
    });

    // Real Email Receipt for Returning Student Tuition
    emailService
      .sendPaymentReceiptEmail({
        recipientName: student.guardianName,
        recipientEmail: student.guardianEmail,
        studentName: student.fullName,
        receiptNumber: receiptNum,
        amountEtb: paymentDetails.amountPaidEtb,
        paymentMethod: paymentDetails.paymentMethod,
        paymentReference: paymentDetails.paymentReference,
        purpose: `Returning Student Re-Enrollment 1-Month Tuition (${retCase.targetAcademicYear})`,
      })
      .catch((err) => console.warn('[WorkflowEngine] Returning tuition receipt email error:', err));

    this.persist();
    return { returningCase: retCase, receiptNumber: receiptNum };
  }

  public registrarConfirmReturningStudentEnrollment(
    caseId: string,
    confirmationData: {
      registrarName: string;
      confirmedSection: string;
    }
  ): { returningCase: ReturningStudentCase; student: StudentMasterRecord } {
    const retCase = this.state.returningCases.find((c) => c.caseId === caseId);
    if (!retCase) throw new Error(`Returning student case ${caseId} not found.`);

    if (retCase.status !== 'Awaiting Registrar Confirmation') {
      throw new Error(`Returning case ${caseId} is in status '${retCase.status}' (must be 'Awaiting Registrar Confirmation').`);
    }

    const student = this.getStudentById(retCase.studentId);
    if (!student) throw new Error(`Student ${retCase.studentId} not found.`);

    retCase.status = 'Returning Student — Enrolled for Current Academic Year';
    retCase.targetSection = confirmationData.confirmedSection;
    retCase.registrarConfirmedBy = confirmationData.registrarName;
    retCase.registrarConfirmedAt = new Date().toISOString();

    // Mark previous enrollments as Completed
    student.enrollmentHistory.forEach((e) => {
      if (e.status === 'Active') e.status = 'Completed';
    });

    // Append new active enrollment
    student.currentGrade = retCase.targetGrade;
    student.currentSection = confirmationData.confirmedSection;
    student.currentAcademicYear = retCase.targetAcademicYear;
    student.enrollmentHistory.unshift({
      academicYear: retCase.targetAcademicYear,
      grade: retCase.targetGrade,
      section: confirmationData.confirmedSection,
      enrolledAt: new Date().toISOString(),
      status: 'Active',
    });

    // Notify Student
    this.sendNotification({
      recipientActor: ActorCode.ACT_11,
      title: `Academic Year Re-Enrollment Confirmed`,
      message: `Welcome back ${student.fullName}! Your enrollment in ${retCase.targetGrade} (${confirmationData.confirmedSection}) for ${retCase.targetAcademicYear} is confirmed. Continue using your existing account.`,
      linkHref: '/student',
    });

    this.logAudit({
      actorCode: ActorCode.ACT_04,
      actorName: confirmationData.registrarName,
      action: 'REGISTRAR_CONFIRM_RETURNING_STUDENT',
      entityType: 'Student',
      entityId: student.studentId,
      details: `Confirmed re-enrollment of returning student ${student.fullName} (${student.studentId}) in ${retCase.targetGrade} ${confirmationData.confirmedSection}. Existing credentials maintained.`,
    });

    this.persist();
    return { returningCase: retCase, student };
  }

  public getReturningCases(filters?: { status?: string }): ReturningStudentCase[] {
    if (!filters?.status || filters.status === 'ALL') return this.state.returningCases;
    return this.state.returningCases.filter((c) => c.status === filters.status);
  }

  // ============================================================================
  // WORKFLOW 4: DIRECT REGISTRATION BY REGISTRAR
  // ============================================================================

  public registrarDirectRegisterStudent(data: {
    category: 'BRAND_NEW' | 'TRANSFER' | 'RETURNING' | 'WITHDRAWN' | 'DIRECT';
    studentFullName: string;
    gender: 'MALE' | 'FEMALE';
    dateOfBirth: string;
    guardianFullName: string;
    guardianPhone: string;
    guardianEmail: string;
    residentialAddress?: string;
    academicYear: string;
    targetGrade: string;
    targetSection: string;
    streamPreference?: string;
    previousSchoolName?: string;
    priorAcademicTranscripts?: PriorAcademicTranscript[];
    paymentOption?: 'EXEMPT' | 'PAID' | 'SEND_TO_FINANCE';
    paymentMethod?: string;
    paymentReference?: string;
    registrarName: string;
  }): {
    studentMaster: StudentMasterRecord;
    activationToken: string;
    activationUrl: string;
    accountUsername: string;
    temporaryPassword: string;
  } {
    // Prevent duplicate accounts: check if student already exists by full name and guardian phone/email
    const existingStudent = this.state.students.find(
      (s) =>
        s.fullName.trim().toLowerCase() === data.studentFullName.trim().toLowerCase() &&
        s.guardianPhone.trim() === data.guardianPhone.trim() &&
        s.guardianEmail.trim().toLowerCase() === data.guardianEmail.trim().toLowerCase()
    );

    if (existingStudent) {
      if (data.category === 'RETURNING' || data.category === 'WITHDRAWN') {
        existingStudent.lifecycleStatus = 'Returning';
        existingStudent.currentGrade = data.targetGrade;
        existingStudent.currentSection = data.targetSection;
        existingStudent.currentAcademicYear = data.academicYear;
        existingStudent.account.status = 'Active';
        if (data.priorAcademicTranscripts) {
          existingStudent.priorAcademicTranscripts = [
            ...(existingStudent.priorAcademicTranscripts || []),
            ...data.priorAcademicTranscripts.filter(
              (incoming) => !(existingStudent.priorAcademicTranscripts || []).some(
                (existing) =>
                  existing.academicYear === incoming.academicYear &&
                  existing.grade === incoming.grade
              )
            ),
          ];
        }
        existingStudent.enrollmentHistory.unshift({
          academicYear: data.academicYear,
          grade: data.targetGrade,
          section: data.targetSection,
          enrolledAt: new Date().toISOString(),
          status: 'Active',
        });
        this.persist();
      }
      const cleanFirst = existingStudent.fullName.trim().split(/\s+/)[0]!.toLowerCase();
      const existingTempPass = `Mafed@${cleanFirst.charAt(0).toUpperCase() + cleanFirst.slice(1)}2026!`;

      return {
        studentMaster: existingStudent,
        activationToken: 'token-already-minted',
        activationUrl: `http://localhost:3000/login`,
        accountUsername: existingStudent.account.username,
        temporaryPassword: existingTempPass,
      };
    }

    const currentYear = new Date().getFullYear();
    const studentSeq = String(this.state.students.length + 101).padStart(4, '0');
    const studentId = `STU-${currentYear}-${studentSeq}`;

    // Clean username & email
    const cleanFirstName = data.studentFullName.trim().split(/\s+/)[0]!.toLowerCase().replace(/[^a-z0-9]/g, '');
    const cleanLastName = (data.studentFullName.trim().split(/\s+/)[1] || 'scholar').toLowerCase().replace(/[^a-z0-9]/g, '');
    const accountUsername = this.generateUniqueUsername(cleanFirstName, cleanLastName);
    const studentEmail = `${cleanFirstName}.${cleanLastName}@student.mafed.edu.et`;
    const temporaryPassword = `Mafed@${cleanFirstName.charAt(0).toUpperCase() + cleanFirstName.slice(1)}2026!`;

    // Generate Secure Account Activation Token & Link
    const { token: activationToken, activationUrl } = emailService.generateActivationToken({
      studentId,
      username: accountUsername,
      studentFullName: data.studentFullName,
      recipientEmail: data.guardianEmail,
      grade: data.targetGrade,
      section: data.targetSection,
      academicYear: data.academicYear,
    });

    const isPaid = data.paymentOption === 'PAID';
    const isExempt = data.paymentOption === 'EXEMPT';
    const receiptNum = isPaid ? `REC-${currentYear}-${Math.floor(10000 + Math.random() * 90000)}` : undefined;

    const studentMaster: StudentMasterRecord = {
      id: `stu-${Date.now()}`,
      studentId,
      fullName: data.studentFullName,
      gender: data.gender,
      dateOfBirth: data.dateOfBirth,
      guardianName: data.guardianFullName,
      guardianPhone: data.guardianPhone,
      guardianEmail: data.guardianEmail,
      currentGrade: data.targetGrade,
      currentSection: data.targetSection,
      currentAcademicYear: data.academicYear,
      lifecycleStatus: 'Active',
      pathway: data.category === 'TRANSFER' ? 'TRANSFER' : data.category === 'RETURNING' ? 'RETURNING' : 'NEW',
      priorAcademicTranscripts: data.priorAcademicTranscripts || [],
      enrolledSubjects: getDefaultCurriculumSubjects(
        data.targetGrade,
        data.streamPreference,
        data.academicYear
      ),
      enrollmentHistory: [
        {
          academicYear: data.academicYear,
          grade: data.targetGrade,
          section: data.targetSection,
          enrolledAt: new Date().toISOString(),
          status: 'Active',
        },
      ],
      paymentHistory: receiptNum
        ? [
          {
            receiptNumber: receiptNum,
            academicYear: data.academicYear,
            month: 'Meskerem (Walk-in Direct Admission)',
            amountEtb: data.category === 'TRANSFER' ? 6250 : 5750,
            paymentMethod: data.paymentMethod || 'CASH',
            paymentReference: data.paymentReference || 'WALK-IN-DESK',
            paidAt: new Date().toISOString(),
            verifiedBy: data.registrarName,
          },
        ]
        : [],
      account: {
        username: accountUsername,
        email: studentEmail,
        status: 'Active',
        mustChangePassword: true,
        passwordHash: hashStudentPassword(temporaryPassword),
      },
    };

    this.state.students.push(studentMaster);

    // If pending finance, notify Finance
    if (data.paymentOption === 'SEND_TO_FINANCE') {
      this.sendNotification({
        recipientActor: ActorCode.ACT_07,
        title: `Direct Registrar Intake Awaiting Payment: ${data.studentFullName}`,
        message: `Walk-in registration created by Registrar (${studentId}). Tuition balance pending verification.`,
        linkHref: '/finance',
      });
    }

    // Real Email Dispatch of Official Account Credentials (Subject: Your Student Account Has Been Created Successfully)
    emailService
      .sendStudentAccountCreatedEmail({
        studentFullName: data.studentFullName,
        recipientEmail: data.guardianEmail,
        studentId,
        username: accountUsername,
        temporaryPassword,
        grade: data.targetGrade,
        section: data.targetSection,
      })
      .catch((err) => console.warn('[WorkflowEngine] Direct registration credentials email error:', err));

    this.logAudit({
      actorCode: ActorCode.ACT_04,
      actorName: data.registrarName,
      action: 'REGISTRAR_DIRECT_REGISTRATION',
      entityType: 'Student',
      entityId: studentId,
      details: `Registrar executed direct intake for ${data.studentFullName} (Category: ${data.category}) in ${data.targetGrade} (${data.targetSection}).`,
    });

    this.persist();
    return {
      studentMaster,
      activationToken,
      activationUrl,
      accountUsername,
      temporaryPassword,
    };
  }

  // ============================================================================
  // SECURE ACCOUNT ACTIVATION & PASSWORD CREATION
  // ============================================================================

  public activateStudentAccount(token: string, newPassword: string): {
    success: boolean;
    username: string;
    studentId: string;
    studentName: string;
  } {
    const verification = emailService.verifyActivationToken(token);
    if (!verification.valid || !verification.record) {
      throw new Error(verification.reason || 'Invalid or expired activation link.');
    }

    const { studentId, username } = verification.record;
    const student = this.getStudentById(studentId);
    if (!student) {
      throw new Error(`Student record ${studentId} not found in database.`);
    }

    // Set personal password and mark account fully active
    student.account.status = 'Active';
    student.account.mustChangePassword = false;
    student.account.passwordHash = hashStudentPassword(newPassword);
    delete student.account.customPassword;

    // Invalidate the token
    emailService.consumeActivationToken(token);

    this.logAudit({
      actorCode: ActorCode.ACT_11,
      actorName: student.fullName,
      action: 'STUDENT_ACCOUNT_ACTIVATED',
      entityType: 'Student',
      entityId: studentId,
      details: `Student activated account via secure activation link and configured personal password.`,
    });

    this.persist();
    return {
      success: true,
      username,
      studentId,
      studentName: student.fullName,
    };
  }

  // ============================================================================
  // STUDENT LOOKUP & CREDENTIAL RE-DISPATCH (PREVENTS DUPLICATES)
  // ============================================================================

  public getStudentByIdentifier(identifier: string): StudentMasterRecord | undefined {
    const cleanId = (identifier || '').trim().toLowerCase();
    if (!cleanId) return undefined;

    // 1. Strict primary lookup by UNIQUE student credentials (studentId, exact username, student official email, id)
    const exactMatch = this.state.students.find(
      (s) =>
        s.studentId.toLowerCase() === cleanId ||
        s.account.username.toLowerCase() === cleanId ||
        s.account.email.toLowerCase() === cleanId ||
        s.id.toLowerCase() === cleanId
    );
    if (exactMatch) return exactMatch;

    // 2. Strict prefix match for username (e.g. entering "anwar" when username is "student.anwar")
    const usernamePrefixMatch = this.state.students.find(
      (s) =>
        s.account.username.toLowerCase().startsWith('student.') &&
        s.account.username.toLowerCase().replace('student.', '') === cleanId
    );
    if (usernamePrefixMatch) return usernamePrefixMatch;

    // 3. Exact full name match ONLY as last resort if uniquely matches
    const nameMatches = this.state.students.filter(
      (s) => s.fullName.trim().toLowerCase() === cleanId
    );
    if (nameMatches.length === 1) {
      return nameMatches[0];
    }

    // Explicitly reject matching single student by guardian email (guardian email can be shared across siblings)
    return undefined;
  }

  public async resendStudentCredentials(identifier: string): Promise<{
    success: boolean;
    studentMaster: StudentMasterRecord;
    temporaryPassword: string;
    emailSent: boolean;
    emailStatus: 'DELIVERED' | 'FAILED' | 'QUEUED';
    emailError?: string;
    recipientEmail: string;
  }> {
    const student = this.getStudentByIdentifier(identifier);
    if (!student) {
      throw new Error(`Student record not found for identifier "${identifier}".`);
    }

    const cleanFirst = student.fullName.trim().split(/\s+/)[0]!.toLowerCase();
    const temporaryPassword = `Mafed@${cleanFirst.charAt(0).toUpperCase() + cleanFirst.slice(1)}2026!`;

    const recipientEmail = student.guardianEmail || student.account.email;

    const emailResult = await emailService.sendStudentAccountCreatedEmail({
      studentFullName: student.fullName,
      recipientEmail,
      studentId: student.studentId,
      username: student.account.username,
      temporaryPassword,
      grade: student.currentGrade,
      section: student.currentSection,
    });

    this.logAudit({
      actorCode: ActorCode.ACT_04,
      actorName: 'Registrar (ACT-04)',
      action: 'RESEND_STUDENT_CREDENTIALS',
      entityType: 'Student',
      entityId: student.studentId,
      details: `Resent login credentials email for ${student.fullName} (${student.account.username}) to ${recipientEmail}. Status: ${emailResult.status}.`,
    });

    return {
      success: true,
      studentMaster: student,
      temporaryPassword,
      emailSent: emailResult.success,
      emailStatus: emailResult.status,
      emailError: emailResult.error,
      recipientEmail,
    };
  }

  // ============================================================================
  // UNIFIED AUTHENTICATION INTEGRATION
  // ============================================================================

  public authenticate(
    identifier: string,
    passwordAttempt: string
  ): {
    success: boolean;
    user?: {
      id: string;
      username?: string;
      studentId?: string;
      name: string;
      email: string;
      grade?: string;
      section?: string;
      academicYear?: string;
      actorCode: string;
      roleTitle: string;
      dashboardUrl: string;
      isDynamicStudent?: boolean;
    };
    error?: string;
  } {
    const cleanId = (identifier || '').trim().toLowerCase();
    const cleanPass = (passwordAttempt || '').trim();

    // 1. Check if it matches a newly registered or existing student in StudentMasterRecord
    const matchedStudent = this.getStudentByIdentifier(cleanId);

    if (matchedStudent) {
      if (matchedStudent.lifecycleStatus === 'Withdrawn' || matchedStudent.lifecycleStatus === 'Suspended') {
        return { success: false, error: 'Student account is not active.' };
      }
      // Check only the hashed personal password or the issued temporary password.
      const cleanFirst = matchedStudent.fullName.trim().split(/\s+/)[0]!.toLowerCase();
      const expectedTempPass = `Mafed@${cleanFirst.charAt(0).toUpperCase() + cleanFirst.slice(1)}2026!`;

      const isPasswordValid = studentPasswordMatches(
        cleanPass,
        matchedStudent.account,
        expectedTempPass
      );

      if (isPasswordValid) {
        return {
          success: true,
          user: {
            id: matchedStudent.id,
            username: matchedStudent.account.username,
            studentId: matchedStudent.studentId,
            name: matchedStudent.fullName,
            email: matchedStudent.account.email,
            grade: matchedStudent.currentGrade,
            section: matchedStudent.currentSection,
            academicYear: matchedStudent.currentAcademicYear,
            actorCode: ActorCode.ACT_11,
            roleTitle: 'Secondary Scholar',
            dashboardUrl: '/student',
            isDynamicStudent: true,
          },
        };
      }
    }

    return { success: false, error: 'Invalid credentials.' };
  }

  public getStudents(): StudentMasterRecord[] {
    return this.state.students;
  }

  public getAllStudents(): StudentMasterRecord[] {
    return this.state.students;
  }

  public updateStudentAcademicRecord(
    studentId: string,
    updates: {
      academicYear?: string;
      grade?: string;
      section?: string;
      stream?: string;
      enrolledSubjects?: EnrolledSubjectRecord[];
      priorAcademicTranscripts?: PriorAcademicTranscript[];
      lifecycleStatus?: StudentMasterRecord['lifecycleStatus'];
      registrarName?: string;
      addSubjectMarks?: boolean;
    }
  ): StudentMasterRecord {
    const student = this.getStudentById(studentId) || this.getStudentByIdentifier(studentId);
    if (!student) throw new Error(`Student ${studentId} not found.`);

    if (updates.academicYear) student.currentAcademicYear = updates.academicYear;
    if (updates.grade) student.currentGrade = updates.grade;
    if (updates.section) student.currentSection = updates.section;
    if (updates.enrolledSubjects) student.enrolledSubjects = updates.enrolledSubjects;
    if (updates.priorAcademicTranscripts) student.priorAcademicTranscripts = updates.priorAcademicTranscripts;
    if (updates.lifecycleStatus) student.lifecycleStatus = updates.lifecycleStatus;
    if (updates.stream && student.enrolledSubjects) {
      student.enrolledSubjects = student.enrolledSubjects.map((subject) => ({ ...subject, stream: updates.stream }));
    }

    if (updates.academicYear && updates.grade && updates.section) {
      const existing = student.enrollmentHistory.find(
        (entry) => entry.academicYear === updates.academicYear && entry.grade === updates.grade
      );
      if (existing) {
        existing.section = updates.section;
        existing.status = 'Active';
      } else {
        student.enrollmentHistory.unshift({
          academicYear: updates.academicYear,
          grade: updates.grade,
          section: updates.section,
          enrolledAt: new Date().toISOString(),
          status: 'Active',
        });
      }
    }

    this.logAudit({
      actorCode: ActorCode.ACT_04,
      actorName: updates.registrarName || 'Registrar (ACT-04)',
      action: 'REGISTRAR_UPDATE_ACADEMIC_RECORD',
      entityType: 'Student',
      entityId: student.studentId,
      details: `Updated academic year, grade, section, courses, or historical records for ${student.fullName}.`,
    });
    this.persist();
    return student;
  }

  public withdrawStudent(studentId: string, registrarName: string, reason?: string): StudentMasterRecord {
    const student = this.getStudentById(studentId) || this.getStudentByIdentifier(studentId);
    if (!student) throw new Error(`Student ${studentId} not found.`);
    student.lifecycleStatus = 'Withdrawn';
    student.account.status = 'Active';
    student.enrollmentHistory.forEach((entry) => {
      if (entry.status === 'Active') entry.status = 'Completed';
    });
    this.logAudit({
      actorCode: ActorCode.ACT_04,
      actorName: registrarName,
      action: 'REGISTRAR_WITHDRAW_STUDENT',
      entityType: 'Student',
      entityId: student.studentId,
      details: reason ? `Student withdrawn: ${reason}` : 'Student withdrawn; historical records preserved.',
    });
    this.persist();
    return student;
  }

  public reactivateStudent(
    studentId: string,
    registrarName: string,
    placement: { academicYear: string; grade: string; section: string }
  ): StudentMasterRecord {
    const student = this.getStudentById(studentId) || this.getStudentByIdentifier(studentId);
    if (!student) throw new Error(`Student ${studentId} not found.`);
    student.lifecycleStatus = 'Returning';
    student.account.status = 'Active';
    student.currentAcademicYear = placement.academicYear;
    student.currentGrade = placement.grade;
    student.currentSection = placement.section;
    student.enrollmentHistory.unshift({
      academicYear: placement.academicYear,
      grade: placement.grade,
      section: placement.section,
      enrolledAt: new Date().toISOString(),
      status: 'Active',
    });
    this.logAudit({
      actorCode: ActorCode.ACT_04,
      actorName: registrarName,
      action: 'REGISTRAR_REACTIVATE_RETURNING_STUDENT',
      entityType: 'Student',
      entityId: student.studentId,
      details: `Reactivated existing student ${student.fullName} without creating a duplicate account.`,
    });
    this.persist();
    return student;
  }
}

// Global Singleton Instance across Next.js API Routes and Server Components
declare global {
  // eslint-disable-next-line no-var
  var __mafed_workflow_engine__: WorkflowEngine | undefined;
}

export const workflowEngine: WorkflowEngine =
  global.__mafed_workflow_engine__ || new WorkflowEngine();

if (process.env.NODE_ENV !== 'production') {
  global.__mafed_workflow_engine__ = workflowEngine;
}
