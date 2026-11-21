/**
 * MAFED School Management System — Registrar Domain Engine & Authoritative Data Store
 * Actor: ACT-04 (Registrar / Chief of Academic Records)
 * Primary Documentation References:
 * - FR-001, FR-002, FR-003, FR-004, FR-006, FR-010, FR-011, FR-023
 * - UC-13 (Activate Student Enrollment - BR-002)
 * - UC-27 (Publish Official Results Package - IC-06 Immutable Snapshot)
 * - WF-02 (Section Allocation & Capacity Balancing)
 * - WF-03 (Returning Student Registration)
 * - WF-18 (Transfer Student Processing)
 * - MOD-04 (Student Information Registry)
 * - MOD-14 (Digital ID Card Issuance & Cryptographic QR Verification)
 * - IC-01 (Permanent Student Code never reused)
 * - IC-03 & IC-04 (Guardian Linking Verification Gate)
 * - IC-05 & IC-06 (Dual Certification & Immutable Academic Record)
 */

export interface RegistrarProfile {
  id: string;
  fullName: string;
  staffId: string;
  roleTitle: string;
  email: string;
  phone: string;
  officeRoom: string;
  campus: string;
  officialSealNumber: string;
  accreditationAuthority: string;
  joinedYear: string;
}

export interface RegistrarStudent {
  id: string;
  studentCode: string; // Permanent IC-01 Student ID (e.g. STD-2026-0042)
  fullName: string;
  firstName: string;
  lastName: string;
  gender: 'MALE' | 'FEMALE';
  dateOfBirth: string;
  nationalKebeleId?: string;
  grade: string;
  section: string;
  sectionId: string;
  stream: string;
  campus: string;
  homeroomTeacher: string;
  enrollmentPathway: 'New' | 'Transfer' | 'Returning';
  enrollmentStatus: 'Active' | 'Pending' | 'Repeating' | 'TransferredOut' | 'Withdrawn';
  enrollmentDate: string;
  attendanceRatePct: number;
  cumulativeGpa: number;
  digitalIdIssued: boolean;
  digitalIdCardSerial?: string;
  digitalIdQrHash?: string;
  guardianName: string;
  guardianPhone: string;
  guardianRelationship: string;
  guardianLinkStatus: 'Verified' | 'Pending' | 'None';
  documentsVerified: boolean;
}

export interface RegistrarSection {
  id: string;
  grade: string;
  sectionName: string;
  stream: string;
  campus: string;
  roomNumber: string;
  homeroomTeacher: string;
  teacherEmail: string;
  capacityMax: number;
  enrolledCount: number;
  academicYear: string;
  status: 'Open' | 'Full' | 'Overallocated';
}

export interface MarksPackage {
  id: string;
  packageCode: string; // e.g. MP-2026-G11-STEM-S1
  academicYear: string;
  term: string;
  grade: string;
  section: string;
  stream: string;
  totalStudents: number;
  submittedByTeacher: string;
  departmentHeadApprover: string;
  gradeHeadApprover: string;
  status: 'GradeApproved' | 'Published' | 'UnderRevision';
  approvalDate?: string;
  publishedDate?: string;
  publishedByRegistrar?: string;
  cryptographicSealHash?: string;
  averageGpa: number;
  topSubject: string;
}

export interface DigitalIdRecord {
  id: string;
  studentCode: string;
  studentName: string;
  cardSerial: string; // e.g. MAF-2026-0042
  grade: string;
  section: string;
  campus: string;
  bloodGroup?: string;
  issueDate: string;
  expiryDate: string;
  qrHashToken: string;
  status: 'Active' | 'Suspended' | 'Revoked' | 'Reissued';
  printedBatchNo?: string;
}

export interface GuardianLinkVerificationItem {
  id: string;
  parentName: string;
  parentNationalId: string;
  parentPhone: string;
  parentEmail: string;
  studentCode: string;
  studentName: string;
  grade: string;
  relationshipType: 'Father' | 'Mother' | 'LegalGuardian' | 'Sponsor';
  supportingDocumentName: string;
  submissionDate: string;
  status: 'Pending' | 'Verified' | 'Rejected';
  decisionDate?: string;
  decisionNotes?: string;
  verifiedBy?: string;
}

export interface MatriculationApplicant {
  id: string;
  applicationNumber: string; // e.g. APP-2026-0412
  applicantName: string;
  gender: 'MALE' | 'FEMALE';
  dateOfBirth: string;
  appliedGrade: string;
  stream: string;
  campusPreference: string;
  entranceExamScore: number;
  admissionsOfficerApproved: boolean;
  registrationFeeSettled: boolean;
  matriculationStatus: 'EligibleForMatriculation' | 'Matriculated' | 'Declined';
  permanentStudentCodeAssigned?: string;
  assignedSection?: string;
}

export interface AcademicRequestItem {
  id: string;
  ticketNumber: string; // e.g. REQ-DOC-2026-011
  studentCode: string;
  studentName: string;
  grade: string;
  requestType: 'Leaving Certificate' | 'Sealed Transcript' | 'Enrollment Verification' | 'Absence Excuse Clearance';
  urgency: 'STANDARD' | 'URGENT';
  submittedDate: string;
  status: 'Under Review' | 'Approved' | 'Completed' | 'Rejected';
  notes?: string;
  actionTakenDate?: string;
}

export const INITIAL_REGISTRAR_PROFILE: RegistrarProfile = {
  id: 'reg-meseret-004',
  fullName: 'Meseret Berhanu Kassa',
  staffId: 'STF-REG-0042',
  roleTitle: 'Registrar & Chief of Academic Records',
  email: 'registrar@mafed.edu.et',
  phone: '+251 11 663 2125',
  officeRoom: 'Administration Block B, Room 104',
  campus: 'Bole Bulbula Campus (HQ)',
  officialSealNumber: 'MAF-REG-SEAL-2026-004',
  accreditationAuthority: 'Addis Ababa Education Bureau (AAEB) & MoE Ethiopia',
  joinedYear: '2019',
};

export const INITIAL_REGISTRAR_STUDENTS: RegistrarStudent[] = [
  {
    id: 's-01',
    studentCode: 'STD-2026-0042',
    fullName: 'Kaleb Fikru Alemu',
    firstName: 'Kaleb',
    lastName: 'Alemu',
    gender: 'MALE',
    dateOfBirth: '2008-04-12',
    nationalKebeleId: 'ET-AA-BOL-09412',
    grade: 'Grade 11',
    section: 'Section 11-A',
    sectionId: 'sec-11a',
    stream: 'Natural Science STEM Stream',
    campus: 'Bole Bulbula Campus (HQ)',
    homeroomTeacher: 'Rahel Desta',
    enrollmentPathway: 'Returning',
    enrollmentStatus: 'Active',
    enrollmentDate: '2026-09-01',
    attendanceRatePct: 93.3,
    cumulativeGpa: 3.82,
    digitalIdIssued: true,
    digitalIdCardSerial: 'MAF-2026-0042',
    digitalIdQrHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    guardianName: 'Ato Fikru Alemu Haile',
    guardianPhone: '+251911998877',
    guardianRelationship: 'Father',
    guardianLinkStatus: 'Verified',
    documentsVerified: true,
  },
  {
    id: 's-02',
    studentCode: 'STD-2026-0104',
    fullName: 'Bethlehem Fikru Alemu',
    firstName: 'Bethlehem',
    lastName: 'Alemu',
    gender: 'FEMALE',
    dateOfBirth: '2011-09-22',
    nationalKebeleId: 'ET-AA-SAR-11489',
    grade: 'Grade 8',
    section: 'Section 8-B',
    sectionId: 'sec-8b',
    stream: 'Primary Foundation',
    campus: 'Saris Adey Abeba Campus',
    homeroomTeacher: 'Tadesse Assefa',
    enrollmentPathway: 'Returning',
    enrollmentStatus: 'Active',
    enrollmentDate: '2026-09-01',
    attendanceRatePct: 95.0,
    cumulativeGpa: 3.90,
    digitalIdIssued: true,
    digitalIdCardSerial: 'MAF-2026-0104',
    digitalIdQrHash: '8f434346648f6b96df89dda901c5176b10a6d83961dd3c1ac88b59b2dc327aa4',
    guardianName: 'Ato Fikru Alemu Haile',
    guardianPhone: '+251911998877',
    guardianRelationship: 'Father',
    guardianLinkStatus: 'Verified',
    documentsVerified: true,
  },
  {
    id: 's-03',
    studentCode: 'STD-2026-0319',
    fullName: 'Yonatan Fikru Alemu',
    firstName: 'Yonatan',
    lastName: 'Alemu',
    gender: 'MALE',
    dateOfBirth: '2010-06-18',
    grade: 'Grade 9',
    section: 'Section 9-B',
    sectionId: 'sec-9b',
    stream: 'Foundation Secondary',
    campus: 'Bole Bulbula Campus (HQ)',
    homeroomTeacher: 'Aster Desta',
    enrollmentPathway: 'New',
    enrollmentStatus: 'Active',
    enrollmentDate: '2026-09-05',
    attendanceRatePct: 89.0,
    cumulativeGpa: 3.45,
    digitalIdIssued: true,
    digitalIdCardSerial: 'MAF-2026-0319',
    digitalIdQrHash: '7d793037a0760186574b0282f2f435e709c6c04d66fa4b1c550Add6e504d5606',
    guardianName: 'Ato Fikru Alemu Haile',
    guardianPhone: '+251911998877',
    guardianRelationship: 'Father',
    guardianLinkStatus: 'Pending', // Pending Registrar Verification (IC-04)
    documentsVerified: true,
  },
  {
    id: 's-04',
    studentCode: 'STD-2026-0019',
    fullName: 'Dawit Alemu Haile',
    firstName: 'Dawit',
    lastName: 'Haile',
    gender: 'MALE',
    dateOfBirth: '2008-02-14',
    grade: 'Grade 11',
    section: 'Section 11-A',
    sectionId: 'sec-11a',
    stream: 'Natural Science STEM Stream',
    campus: 'Bole Bulbula Campus (HQ)',
    homeroomTeacher: 'Rahel Desta',
    enrollmentPathway: 'Returning',
    enrollmentStatus: 'Active',
    enrollmentDate: '2026-09-01',
    attendanceRatePct: 91.5,
    cumulativeGpa: 3.75,
    digitalIdIssued: true,
    digitalIdCardSerial: 'MAF-2026-0019',
    digitalIdQrHash: '5e884898da28047151d0e56f8dc6292773603d0d6aabbdd62a11ef721d1542d8',
    guardianName: 'Ato Alemu Haile',
    guardianPhone: '+251911223344',
    guardianRelationship: 'Father',
    guardianLinkStatus: 'Verified',
    documentsVerified: true,
  },
  {
    id: 's-05',
    studentCode: 'STD-2026-0055',
    fullName: 'Selamawit Tadesse Mengistu',
    firstName: 'Selamawit',
    lastName: 'Mengistu',
    gender: 'FEMALE',
    dateOfBirth: '2009-11-05',
    grade: 'Grade 10',
    section: 'Section 10-B',
    sectionId: 'sec-10b',
    stream: 'Foundation Secondary',
    campus: 'Bole Bulbula Campus (HQ)',
    homeroomTeacher: 'Bethlehem Assefa',
    enrollmentPathway: 'Returning',
    enrollmentStatus: 'Active',
    enrollmentDate: '2026-09-01',
    attendanceRatePct: 96.2,
    cumulativeGpa: 3.60,
    digitalIdIssued: true,
    digitalIdCardSerial: 'MAF-2026-0055',
    digitalIdQrHash: '4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a',
    guardianName: 'W/ro Roman Bekele',
    guardianPhone: '+251912445566',
    guardianRelationship: 'Mother',
    guardianLinkStatus: 'Verified',
    documentsVerified: true,
  },
  {
    id: 's-06',
    studentCode: 'STD-2026-0210',
    fullName: 'Robel Ermias Desta',
    firstName: 'Robel',
    lastName: 'Desta',
    gender: 'MALE',
    dateOfBirth: '2009-08-30',
    grade: 'Grade 10',
    section: 'Section 10-A',
    sectionId: 'sec-10a',
    stream: 'Foundation Secondary',
    campus: 'Bole Bulbula Campus (HQ)',
    homeroomTeacher: 'Alemayehu Hailemariam',
    enrollmentPathway: 'Transfer',
    enrollmentStatus: 'Pending', // Awaiting Registrar UC-13 Activation
    enrollmentDate: '2026-11-18',
    attendanceRatePct: 0,
    cumulativeGpa: 3.50,
    digitalIdIssued: false,
    guardianName: 'Ato Ermias Desta',
    guardianPhone: '+251911889900',
    guardianRelationship: 'Father',
    guardianLinkStatus: 'Pending',
    documentsVerified: true,
  },
  {
    id: 's-07',
    studentCode: 'STD-2026-0088',
    fullName: 'Yared Getachew Bekele',
    firstName: 'Yared',
    lastName: 'Bekele',
    gender: 'MALE',
    dateOfBirth: '2007-07-19',
    grade: 'Grade 12',
    section: 'Section 12-C',
    sectionId: 'sec-12c',
    stream: 'Social Science Stream',
    campus: 'Bole Bulbula Campus (HQ)',
    homeroomTeacher: 'Kassahun Wolde',
    enrollmentPathway: 'Returning',
    enrollmentStatus: 'Active',
    enrollmentDate: '2026-09-01',
    attendanceRatePct: 86.4,
    cumulativeGpa: 3.20,
    digitalIdIssued: false, // ID card not yet issued
    guardianName: 'Ato Getachew Bekele',
    guardianPhone: '+251911776655',
    guardianRelationship: 'Father',
    guardianLinkStatus: 'Verified',
    documentsVerified: true,
  },
  {
    id: 's-08',
    studentCode: 'STD-2026-0340',
    fullName: 'Meron Tilahun Worku',
    firstName: 'Meron',
    lastName: 'Worku',
    gender: 'FEMALE',
    dateOfBirth: '2008-12-10',
    grade: 'Grade 11',
    section: 'Section 11-B',
    sectionId: 'sec-11b',
    stream: 'Social Science Stream',
    campus: 'Bole Bulbula Campus (HQ)',
    homeroomTeacher: 'Kassahun Wolde',
    enrollmentPathway: 'Returning',
    enrollmentStatus: 'Repeating',
    enrollmentDate: '2026-09-01',
    attendanceRatePct: 88.5,
    cumulativeGpa: 2.45,
    digitalIdIssued: true,
    digitalIdCardSerial: 'MAF-2026-0340',
    digitalIdQrHash: 'ef2d127de37b942baad06145e54b0c619a1f22327b2ebbcfbec78f5564afe39d',
    guardianName: 'W/ro Aster Mengesha',
    guardianPhone: '+251913334455',
    guardianRelationship: 'Mother',
    guardianLinkStatus: 'Verified',
    documentsVerified: true,
  },
];

export const INITIAL_REGISTRAR_SECTIONS: RegistrarSection[] = [
  {
    id: 'sec-11a',
    grade: 'Grade 11',
    sectionName: 'Section 11-A',
    stream: 'Natural Science STEM Stream',
    campus: 'Bole Bulbula Campus (HQ)',
    roomNumber: 'Room 204 (Science Wing)',
    homeroomTeacher: 'Rahel Desta',
    teacherEmail: 'rahel.desta@faculty.mafed.edu.et',
    capacityMax: 40,
    enrolledCount: 38,
    academicYear: '2026/2027 (2017 E.C.)',
    status: 'Open',
  },
  {
    id: 'sec-11b',
    grade: 'Grade 11',
    sectionName: 'Section 11-B',
    stream: 'Social Science Stream',
    campus: 'Bole Bulbula Campus (HQ)',
    roomNumber: 'Room 206 (Humanities Wing)',
    homeroomTeacher: 'Kassahun Wolde',
    teacherEmail: 'kassahun.wolde@faculty.mafed.edu.et',
    capacityMax: 40,
    enrolledCount: 35,
    academicYear: '2026/2027 (2017 E.C.)',
    status: 'Open',
  },
  {
    id: 'sec-10a',
    grade: 'Grade 10',
    sectionName: 'Section 10-A',
    stream: 'Foundation Secondary',
    campus: 'Bole Bulbula Campus (HQ)',
    roomNumber: 'Room 102',
    homeroomTeacher: 'Alemayehu Hailemariam',
    teacherEmail: 'alemayehu.hailemariam@faculty.mafed.edu.et',
    capacityMax: 40,
    enrolledCount: 39,
    academicYear: '2026/2027 (2017 E.C.)',
    status: 'Open',
  },
  {
    id: 'sec-10b',
    grade: 'Grade 10',
    sectionName: 'Section 10-B',
    stream: 'Foundation Secondary',
    campus: 'Bole Bulbula Campus (HQ)',
    roomNumber: 'Room 104',
    homeroomTeacher: 'Bethlehem Assefa',
    teacherEmail: 'bethlehem.assefa@faculty.mafed.edu.et',
    capacityMax: 40,
    enrolledCount: 36,
    academicYear: '2026/2027 (2017 E.C.)',
    status: 'Open',
  },
  {
    id: 'sec-9a',
    grade: 'Grade 9',
    sectionName: 'Section 9-A',
    stream: 'Foundation Secondary',
    campus: 'Bole Bulbula Campus (HQ)',
    roomNumber: 'Room 01',
    homeroomTeacher: 'Mulugeta Bekele',
    teacherEmail: 'mulugeta.bekele@faculty.mafed.edu.et',
    capacityMax: 40,
    enrolledCount: 37,
    academicYear: '2026/2027 (2017 E.C.)',
    status: 'Open',
  },
  {
    id: 'sec-9b',
    grade: 'Grade 9',
    sectionName: 'Section 9-B',
    stream: 'Foundation Secondary',
    campus: 'Bole Bulbula Campus (HQ)',
    roomNumber: 'Room 03',
    homeroomTeacher: 'Aster Desta',
    teacherEmail: 'aster.desta@faculty.mafed.edu.et',
    capacityMax: 40,
    enrolledCount: 38,
    academicYear: '2026/2027 (2017 E.C.)',
    status: 'Open',
  },
  {
    id: 'sec-8b',
    grade: 'Grade 8',
    sectionName: 'Section 8-B',
    stream: 'Primary Foundation',
    campus: 'Saris Adey Abeba Campus',
    roomNumber: 'Room 12 (Junior Wing)',
    homeroomTeacher: 'Tadesse Assefa',
    teacherEmail: 'tadesse.assefa@faculty.mafed.edu.et',
    capacityMax: 35,
    enrolledCount: 32,
    academicYear: '2026/2027 (2017 E.C.)',
    status: 'Open',
  },
  {
    id: 'sec-12c',
    grade: 'Grade 12',
    sectionName: 'Section 12-C',
    stream: 'Social Science Stream',
    campus: 'Bole Bulbula Campus (HQ)',
    roomNumber: 'Room 302',
    homeroomTeacher: 'Kassahun Wolde',
    teacherEmail: 'kassahun.wolde@faculty.mafed.edu.et',
    capacityMax: 40,
    enrolledCount: 40,
    academicYear: '2026/2027 (2017 E.C.)',
    status: 'Full',
  },
];

export const INITIAL_MARKS_PACKAGES: MarksPackage[] = [
  {
    id: 'mp-01',
    packageCode: 'MP-2026-G11-STEM-S1',
    academicYear: '2026/2027 (2017 E.C.)',
    term: 'Semester I Midterm',
    grade: 'Grade 11',
    section: 'Section 11-A',
    stream: 'Natural Science STEM Stream',
    totalStudents: 38,
    submittedByTeacher: 'Rahel Desta',
    departmentHeadApprover: 'Samuel Mengistu Wolde',
    gradeHeadApprover: 'Bethlehem Assefa Tefera',
    status: 'GradeApproved', // Ready for Registrar Meseret to PUBLISH (UC-27)
    approvalDate: '2026-11-19',
    averageGpa: 3.68,
    topSubject: 'Physics (STEM) - Mean: 91.2%',
  },
  {
    id: 'mp-02',
    packageCode: 'MP-2026-G10-SEC-S1',
    academicYear: '2026/2027 (2017 E.C.)',
    term: 'Semester I Midterm',
    grade: 'Grade 10',
    section: 'Section 10-B',
    stream: 'Foundation Secondary',
    totalStudents: 36,
    submittedByTeacher: 'Bethlehem Assefa',
    departmentHeadApprover: 'Samuel Mengistu Wolde',
    gradeHeadApprover: 'Bethlehem Assefa Tefera',
    status: 'Published', // Already certified & sealed by Registrar
    approvalDate: '2026-11-14',
    publishedDate: '2026-11-15',
    publishedByRegistrar: 'Meseret Berhanu Kassa',
    cryptographicSealHash: 'a7c93e4302ffbc49872199ae124f5b088b209e51c890a2',
    averageGpa: 3.52,
    topSubject: 'Mathematics - Mean: 87.4%',
  },
  {
    id: 'mp-03',
    packageCode: 'MP-2026-G08-PRI-S1',
    academicYear: '2026/2027 (2017 E.C.)',
    term: 'Semester I Continuous Assessment',
    grade: 'Grade 8',
    section: 'Section 8-B',
    stream: 'Primary Foundation',
    totalStudents: 32,
    submittedByTeacher: 'Tadesse Assefa',
    departmentHeadApprover: 'Mulugeta Bekele',
    gradeHeadApprover: 'Bethlehem Assefa Tefera',
    status: 'Published',
    approvalDate: '2026-11-12',
    publishedDate: '2026-11-13',
    publishedByRegistrar: 'Meseret Berhanu Kassa',
    cryptographicSealHash: 'f4b11394a08ecda5920038411b932204ef89a01cd45901',
    averageGpa: 3.74,
    topSubject: 'General Science - Mean: 93.0%',
  },
];

export const INITIAL_GUARDIAN_LINK_REQUESTS: GuardianLinkVerificationItem[] = [
  {
    id: 'gl-01',
    parentName: 'Ato Fikru Alemu Haile',
    parentNationalId: 'ET-AA-BOL-2019-94812',
    parentPhone: '+251911998877',
    parentEmail: 'parent.fikru@parent.mafed.edu.et',
    studentCode: 'STD-2026-0319',
    studentName: 'Yonatan Fikru Alemu',
    grade: 'Grade 9',
    relationshipType: 'Father',
    supportingDocumentName: 'Hayat_Kebele_Custody_Affidavit.pdf',
    submissionDate: '2026-11-20',
    status: 'Pending', // Pending Registrar Meseret review (IC-04 Gate)
  },
  {
    id: 'gl-02',
    parentName: 'W/ro Roman Bekele',
    parentNationalId: 'ET-AA-BOL-2018-88319',
    parentPhone: '+251912445566',
    parentEmail: 'roman.bekele@gmail.com',
    studentCode: 'STD-2026-0055',
    studentName: 'Selamawit Tadesse Mengistu',
    grade: 'Grade 10',
    relationshipType: 'Mother',
    supportingDocumentName: 'Bole_Woreda03_Birth_Certificate.pdf',
    submissionDate: '2026-11-10',
    status: 'Verified',
    decisionDate: '2026-11-11',
    decisionNotes: 'Original birth certificate matched against municipal civil registry.',
    verifiedBy: 'Meseret Berhanu Kassa',
  },
];

export const INITIAL_MATRICULATION_APPLICANTS: MatriculationApplicant[] = [
  {
    id: 'app-01',
    applicationNumber: 'APP-2026-0412',
    applicantName: 'Ermias Robel Girma',
    gender: 'MALE',
    dateOfBirth: '2010-03-15',
    appliedGrade: 'Grade 9',
    stream: 'Foundation Secondary',
    campusPreference: 'Bole Bulbula Campus (HQ)',
    entranceExamScore: 88.5,
    admissionsOfficerApproved: true,
    registrationFeeSettled: true,
    matriculationStatus: 'EligibleForMatriculation',
  },
  {
    id: 'app-02',
    applicationNumber: 'APP-2026-0419',
    applicantName: 'Hanna Daniel Kebede',
    gender: 'FEMALE',
    dateOfBirth: '2008-07-20',
    appliedGrade: 'Grade 11',
    stream: 'Natural Science STEM Stream',
    campusPreference: 'Bole Bulbula Campus (HQ)',
    entranceExamScore: 91.0,
    admissionsOfficerApproved: true,
    registrationFeeSettled: true,
    matriculationStatus: 'EligibleForMatriculation',
  },
];

export const INITIAL_ACADEMIC_REQUESTS: AcademicRequestItem[] = [
  {
    id: 'ar-01',
    ticketNumber: 'REQ-DOC-2026-011',
    studentCode: 'STD-2026-0042',
    studentName: 'Kaleb Fikru Alemu',
    grade: 'Grade 11',
    requestType: 'Enrollment Verification',
    urgency: 'STANDARD',
    submittedDate: '2026-11-18',
    status: 'Completed',
    notes: 'Official embassy verification letter with registrar holographic seal issued for academic travel.',
    actionTakenDate: '2026-11-19',
  },
  {
    id: 'ar-02',
    ticketNumber: 'REQ-DOC-2026-015',
    studentCode: 'STD-2026-0088',
    studentName: 'Yared Getachew Bekele',
    grade: 'Grade 12',
    requestType: 'Sealed Transcript',
    urgency: 'URGENT',
    submittedDate: '2026-11-20',
    status: 'Under Review',
    notes: 'Requested official 4-year secondary transcript for university scholarship application.',
  },
];
