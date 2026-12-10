import { describe, expect, it } from 'vitest';
import {
  GUARDIAN_ID_DOCUMENT_CODE,
  parseApplicantContact,
  parseGuardianContact,
  parseLastGradeCompleted,
  parsePreviousSchool,
} from '../../src/portals/application-intake.js';
import { assertEnrollmentGrade, EnrollmentWorkflowService } from '../../src/portals/enrollment-workflow.service.js';

const guardianBody = {
  guardianFullName: 'Dawit Mengistu Tesfaye',
  guardianEmail: 'Dawit@Example.com',
  guardianPhone: '0911 234 567',
  guardianRelationship: 'FATHER',
  guardianIdDocument: { documentFileId: 'file-1', fileName: 'kebele-id.jpg' },
};

describe('student contact (Part 13)', () => {
  it('requires the student email and phone and normalizes them', () => {
    expect(parseApplicantContact({ studentEmail: ' Hermela@Example.COM ', studentPhone: '0711 22 33 44' })).toEqual({
      email: 'hermela@example.com',
      phone: '+251711223344',
    });
    // Existing API clients send email / phone.
    expect(parseApplicantContact({ email: 'a@b.co', phone: '+251911000111' })).toEqual({
      email: 'a@b.co',
      phone: '+251911000111',
    });
  });

  it('rejects missing or malformed values with clear messages', () => {
    expect(() => parseApplicantContact({ studentPhone: '0911234567' })).toThrow(/email address is required/);
    expect(() => parseApplicantContact({ studentEmail: 'bad@', studentPhone: '0911234567' })).toThrow(/not a valid email/);
    expect(() => parseApplicantContact({ studentEmail: 'a@b.co' })).toThrow(/phone number is required/);
    expect(() => parseApplicantContact({ studentEmail: 'a@b.co', studentPhone: '0111234567' })).toThrow(/Ethiopian mobile/);
  });

  it('never falls back to the guardian email for the student', () => {
    expect(() => parseApplicantContact({ guardianEmail: 'g@x.com', studentPhone: '0911234567' })).toThrow(/email address is required/);
  });
});

describe('guardian contact (Part 14)', () => {
  it('returns null when no guardian is given (student-only API clients)', () => {
    expect(parseGuardianContact({}, 'student@x.com')).toBeNull();
  });

  it('normalizes a complete guardian with an ID document', () => {
    const g = parseGuardianContact(guardianBody, 'student@x.com');
    expect(g).toMatchObject({
      fullName: 'Dawit Mengistu Tesfaye',
      email: 'dawit@example.com',
      phone: '+251911234567',
      relationship: 'FATHER',
    });
    expect(g?.idDocument).toMatchObject({ documentFileId: 'file-1', docRequirementCode: GUARDIAN_ID_DOCUMENT_CODE });
  });

  it('accepts the ID document from the documents list', () => {
    const { guardianIdDocument: _omit, ...rest } = guardianBody;
    const g = parseGuardianContact(
      { ...rest, documents: [{ docRequirementCode: 'GUARDIAN_ID_DOCUMENT', fileDataUrl: 'data:image/png;base64,AAAA' }] },
      'student@x.com',
    );
    expect(g?.idDocument?.fileDataUrl).toContain('data:image/png');
  });

  it('requires the ID document: an ID number alone is not accepted', () => {
    const { guardianIdDocument: _omit, ...rest } = guardianBody;
    expect(() => parseGuardianContact({ ...rest, guardianNationalId: 'ETH-AA-123' }, 'student@x.com')).toThrow(
      /guardian ID/,
    );
  });

  it('requires a guardian email different from the student email and a valid phone', () => {
    expect(() => parseGuardianContact(guardianBody, 'dawit@example.com')).toThrow(/different from the student email/);
    expect(() => parseGuardianContact({ ...guardianBody, guardianPhone: '12345' }, 's@x.com')).toThrow(/Guardian phone/);
    expect(() => parseGuardianContact({ ...guardianBody, guardianFullName: 'Dawit' }, 's@x.com')).toThrow(/full name/);
  });
});

describe('grades and previous school (Parts 12, 16, 18)', () => {
  it('requires the grade right below the requested grade, defaulting to it', () => {
    expect(parseLastGradeCompleted(undefined, 9)).toBe(8);
    expect(parseLastGradeCompleted('Grade 8', 9)).toBe(8);
    expect(parseLastGradeCompleted('10', 11)).toBe(10);
    expect(() => parseLastGradeCompleted('Grade 7', 9)).toThrow(/completed Grade 8/);
  });

  it('expects a primary school for Grade 9 and a high school for Grades 10–12', () => {
    expect(parsePreviousSchool({ previousSchoolReferenceId: 'ref-1' }, 9)).toMatchObject({
      referenceId: 'ref-1',
      unlisted: false,
      expectedLevel: 'PRIMARY',
    });
    expect(parsePreviousSchool({ previousSchoolName: '  Some   School ', previousSchoolUnlisted: true }, 11)).toEqual({
      referenceId: null,
      name: 'Some School',
      unlisted: true,
      expectedLevel: 'SECONDARY',
    });
  });

  it('rejects grades outside 9–12 for enrollment', () => {
    expect(() => assertEnrollmentGrade({ gradeNumber: 8, name: 'Grade 8' })).toThrow(/Grades 9, 10, 11 and 12 only/);
    expect(() => assertEnrollmentGrade({ gradeNumber: 7, name: 'Grade 7' })).toThrow();
    expect(() => assertEnrollmentGrade({ gradeNumber: 12, name: 'Grade 12' })).not.toThrow();
  });
});

describe('guardian taken from the application at registration', () => {
  const service = new EnrollmentWorkflowService({} as never, {} as never, {} as never, {} as never);

  it('reads the stored contact and ID document (and legacy key spellings)', () => {
    expect(
      service.guardianFromApplication({
        name: 'Almaz Tadesse Bekele',
        email: 'almaz@example.com',
        phone: '0911000222',
        relationship: 'MOTHER',
        idDocumentFileId: 'id-doc',
      }),
    ).toEqual({
      fullName: 'Almaz Tadesse Bekele',
      email: 'almaz@example.com',
      phone: '+251911000222',
      relationshipType: 'MOTHER',
      legalDocumentFileId: 'id-doc',
      isPrimary: true,
    });
    expect(
      service.guardianFromApplication({ guardianFullName: 'A B', guardianEmail: 'a@b.co', guardianPhone: '+251711000222' }),
    ).toMatchObject({ phone: '+251711000222' });
  });

  it('returns null when the application has no usable guardian', () => {
    expect(service.guardianFromApplication(null)).toBeNull();
    expect(service.guardianFromApplication({ name: 'A B', email: '', phone: '' })).toBeNull();
  });
});
