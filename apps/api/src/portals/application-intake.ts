import {
  ETHIOPIAN_PHONE_FORMAT_MESSAGE,
  Errors,
  isValidEmailFormat,
  normalizeEthiopianPhone,
  parseGradeNumber,
  previousGradeFor,
  previousSchoolLevelFor,
  type SchoolReferenceLevel,
} from '@mafed/shared';

/**
 * Pure validation of the public admission form's contact, guardian and previous-school fields
 * (shared by the submit endpoint and its tests). Every rule here is enforced server-side; the web
 * form runs the same shared validators only to show errors early.
 */

export const GUARDIAN_ID_DOCUMENT_CODE = 'GUARDIAN_ID_DOCUMENT';

export interface ApplicantContact {
  email: string;
  phone: string;
}

/** The student's own email and phone: both required, valid, stored lowercase / as +251XXXXXXXXX. */
export function parseApplicantContact(body: Record<string, any>): ApplicantContact {
  const email = String(body.studentEmail || body.email || body.applicantEmail || '')
    .trim()
    .toLowerCase();
  const rawPhone = String(body.studentPhone || body.phone || body.applicantPhone || '').trim();

  if (!email) {
    throw Errors.validation('Student email address is required.', [{ field: 'studentEmail' }]);
  }
  if (!isValidEmailFormat(email)) {
    throw Errors.validation(`'${email}' is not a valid email address (e.g. name@example.com).`, [{ field: 'studentEmail' }]);
  }
  if (!rawPhone) {
    throw Errors.validation('Student phone number is required.', [{ field: 'studentPhone' }]);
  }
  const phone = normalizeEthiopianPhone(rawPhone);
  if (!phone) {
    throw Errors.validation(`Student phone: ${ETHIOPIAN_PHONE_FORMAT_MESSAGE}`, [{ field: 'studentPhone' }]);
  }
  return { email, phone };
}

export interface GuardianContact {
  fullName: string;
  email: string;
  phone: string;
  relationship: string;
  /** Uploaded ID document reference as sent by the form (file id or inline data). */
  idDocument: Record<string, any> | null;
}

/**
 * Guardian details. Null when the submission names no guardian at all (API clients that only register
 * the student); once any guardian field is given, the full set is required: name, valid email different
 * from the student's, valid Ethiopian phone, and an uploaded ID document (an ID number alone is not accepted).
 */
export function parseGuardianContact(body: Record<string, any>, studentEmail: string): GuardianContact | null {
  const fullName = String(body.guardianFullName || body.parentName || '').trim().replace(/\s+/g, ' ');
  const email = String(body.guardianEmail || body.parentEmail || '').trim().toLowerCase();
  const rawPhone = String(body.guardianPhone || body.parentPhone || '').trim();
  const relationship = String(body.guardianRelationship || body.relationship || '').trim();
  const idDocument = findGuardianIdDocument(body);

  if (!fullName && !email && !rawPhone && !idDocument) return null;

  if (fullName.split(' ').filter(Boolean).length < 2) {
    throw Errors.validation('Guardian full name (first and father/family name) is required.', [{ field: 'guardianFullName' }]);
  }
  if (!email || !isValidEmailFormat(email)) {
    throw Errors.validation('A valid guardian email address is required (the guardian receives their own account).', [{ field: 'guardianEmail' }]);
  }
  if (email === studentEmail.trim().toLowerCase()) {
    throw Errors.validation(
      'Guardian email must be different from the student email: the guardian and the student each get their own account.',
      [{ field: 'guardianEmail' }],
    );
  }
  const phone = normalizeEthiopianPhone(rawPhone);
  if (!phone) {
    throw Errors.validation(`Guardian phone: ${ETHIOPIAN_PHONE_FORMAT_MESSAGE}`, [{ field: 'guardianPhone' }]);
  }
  if (!idDocument) {
    throw Errors.validation('Upload a picture or scan of the guardian ID (Kebele ID, National ID or passport).', [{ field: 'guardianIdDocument' }]);
  }
  return { fullName, email, phone, relationship: relationship || 'Guardian', idDocument };
}

function hasFile(doc: any): boolean {
  return Boolean(doc && (doc.documentFileId || doc.fileDataUrl || doc.base64Content));
}

/** The guardian ID upload: `guardianIdDocument` or a documents[] entry coded GUARDIAN_ID_DOCUMENT. */
export function findGuardianIdDocument(body: Record<string, any>): Record<string, any> | null {
  if (hasFile(body.guardianIdDocument)) {
    return { ...body.guardianIdDocument, docRequirementCode: GUARDIAN_ID_DOCUMENT_CODE };
  }
  const docs: any[] = Array.isArray(body.documents) ? body.documents : [];
  const fromList = docs.find(
    (d) => String(d?.docRequirementCode || d?.documentType || '').toUpperCase() === GUARDIAN_ID_DOCUMENT_CODE && hasFile(d),
  );
  return fromList ? { ...fromList, docRequirementCode: GUARDIAN_ID_DOCUMENT_CODE } : null;
}

export interface PreviousSchoolInput {
  /** SchoolReference id when the applicant picked a listed school. */
  referenceId: string | null;
  name: string;
  /** True when the applicant typed a school that is not on the reference list ("My school is not listed"). */
  unlisted: boolean;
  /** Level the school must have for this applicant: PRIMARY for Grade 9, SECONDARY for Grades 10–12. */
  expectedLevel: SchoolReferenceLevel;
}

export function parsePreviousSchool(body: Record<string, any>, targetGradeNumber: number): PreviousSchoolInput {
  const referenceId = String(body.previousSchoolReferenceId || body.previousSchoolId || '').trim() || null;
  const name = String(body.previousSchool || body.previousSchoolName || '').trim().replace(/\s+/g, ' ').slice(0, 200);
  const unlisted = !referenceId && Boolean(body.previousSchoolUnlisted) && name.length > 0;
  return { referenceId, name, unlisted, expectedLevel: previousSchoolLevelFor(targetGradeNumber) };
}

/**
 * Last grade completed as a number. It must be the grade right below the requested grade
 * (Grade 8 for a Grade 9 applicant, Grade 9 for Grade 10, ...). Missing input defaults to that grade.
 */
export function parseLastGradeCompleted(raw: unknown, targetGradeNumber: number): number {
  const expected = previousGradeFor(targetGradeNumber);
  if (raw === undefined || raw === null || String(raw).trim() === '') return expected;
  const n = parseGradeNumber(String(raw));
  if (n !== expected) {
    throw Errors.validation(
      `Applicants for Grade ${targetGradeNumber} must have completed Grade ${expected} (received '${String(raw)}').`,
      [{ field: 'lastGradeCompleted' }],
    );
  }
  return n;
}
