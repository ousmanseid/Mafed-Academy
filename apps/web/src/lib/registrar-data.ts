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
  examinationId?: string;
  gradeId?: string;
  sectionId?: string;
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
  id: '',
  fullName: '',
  staffId: '',
  roleTitle: '',
  email: '',
  phone: '',
  officeRoom: '',
  campus: '',
  officialSealNumber: '',
  accreditationAuthority: '',
  joinedYear: '',
}; // ZERO-MOCK: fabricated records removed

export const INITIAL_REGISTRAR_STUDENTS: RegistrarStudent[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_REGISTRAR_SECTIONS: RegistrarSection[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_MARKS_PACKAGES: MarksPackage[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_GUARDIAN_LINK_REQUESTS: GuardianLinkVerificationItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_MATRICULATION_APPLICANTS: MatriculationApplicant[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_ACADEMIC_REQUESTS: AcademicRequestItem[] = []; // ZERO-MOCK: fabricated records removed
