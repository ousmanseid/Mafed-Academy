import { describe, expect, it } from 'vitest';
import { conclude, contentChecks, datesIn, ethiopianDate, gradesIn, nameParts, type CheckSubject, type ReadDocument } from '../../src/document-authentication/document-checks.js';

const read = (text: string, over: Partial<ReadDocument> = {}): ReadDocument => ({ text, confidence: 92, source: 'ocr', pageCount: 1, shortSide: 1200, ...over });
const subject = (over: Partial<CheckSubject> = {}): CheckSubject => ({ requirementCode: 'BIRTH_CERTIFICATE', studentName: 'Abebe Kebede Tadesse', guardianName: 'Kebede Tadesse Alemu', dateOfBirth: '2011-05-12', marks: [], ...over });
const BIRTH = 'CERTIFICATE OF BIRTH\nFull Name: Abebe Kebede Tadesse\nDate of Birth: 12/05/2011\nPlace of Birth: Addis Ababa\nRegistration No: 0045512';
const result = (text: string, s = subject(), over?: Partial<ReadDocument>) => conclude(contentChecks(read(text, over), s).checks);

describe('document checks', () => {
  it('passes a certificate that matches, and says it is not a confirmation by the issuer', () => {
    const r = result(BIRTH);
    expect(r.status).toBe('Verified');
    expect(r.summary).toContain('Not confirmed with the office');
  });
  it('accepts the date in the Ethiopian calendar', () => {
    expect(ethiopianDate('2011-05-12')).toBe('2003-09-04');
    expect(result(BIRTH.replace('12/05/2011', '04/09/2003')).status).toBe('Verified');
  });
  it('fails another person, another birth date and another kind of document', () => {
    expect(result(BIRTH.replace('Abebe Kebede Tadesse', 'Sara Mulugeta Bekele')).status).toBe('VerificationFailed');
    expect(result(BIRTH.replace('12/05/2011', '03/01/2009')).status).toBe('VerificationFailed');
    expect(result('GRADE 9 TRANSCRIPT semester average\nName Abebe Kebede Tadesse\nMathematics 80 English 75 Physics 66 Biology 71').status).toBe('VerificationFailed');
  });
  it('never blames the applicant for a scan it cannot read', () => {
    expect(result('a b').status).toBe('NeedsManualReview');
    expect(result(BIRTH, subject(), { confidence: 30 }).status).toBe('NeedsManualReview');
    expect(result('የልደት ምስክር ወረቀት አበበ ከበደ ታደሰ አዲስ አበባ ኢትዮጵያ ቀን ወር ዓመት').status).toBe('NeedsManualReview');
  });
  it('sends a transcript of the wrong grade to the officer', () => {
    const s = subject({ requirementCode: 'GRADE_9_TRANSCRIPT', marks: [80, 75, 66] });
    const text = 'STUDENT TRANSCRIPT Semester\nName: Abebe Kebede Tadesse\nGrade 9\nMathematics 80\nEnglish 75\nPhysics 66\nAverage: 73.7';
    expect(result(text, s).status).toBe('Verified');
    expect(result(text.replace('Grade 9', 'Grade 7'), s).status).toBe('NeedsManualReview');
    expect(result(text.replace('80', '40').replace('75', '45'), s).status).toBe('NeedsManualReview');
  });
  it('compares the guardian ID with the guardian, not the student', () => {
    const id = 'FEDERAL DEMOCRATIC REPUBLIC OF ETHIOPIA\nNATIONAL ID identity card\nName: Kebede Tadesse Alemu\nKebele 04 Woreda 07 Resident';
    expect(result(id, subject({ requirementCode: 'GUARDIAN_ID_DOCUMENT' })).status).toBe('Verified');
  });
  it('reads names with a misread letter, dates and grades', () => {
    expect(nameParts('Abebe Kebede', 'ABEBE KEBEDF').found).toHaveLength(2);
    expect(datesIn('born 12 May 2011')[0]!.readings).toEqual(['2011-05-12']);
    expect(gradesIn('10th grade and Grade IX')).toEqual([9, 10]);
  });
});
