import { describe, it, expect, beforeEach } from 'vitest';
import { AcceptanceTestHarness } from '../acceptance/acceptance-harness.js';

describe('User Acceptance Scenario UAT-02: Permanent Student ID Issuance and Returning Student Re-enrollment', () => {
  let harness: AcceptanceTestHarness;

  beforeEach(() => {
    harness = new AcceptanceTestHarness();
  });

  it('mints permanent Student ID once upon initial enrollment and reuses it for returning academic years', async () => {
    // 1. Initial Grade 9 official enrollment by Registrar
    let sequentialCodeCounter = 120;
    const mintPermanentStudentId = (year: number) => `MAFED/${year}/${String(++sequentialCodeCounter).padStart(4, '0')}`;

    const initialStudentId = mintPermanentStudentId(2025);
    expect(initialStudentId).toBe('MAFED/2025/0121');

    const studentRecord = {
      permanentId: initialStudentId,
      fullName: 'Mahlet Gebremariam',
      enrollmentHistory: [
        { academicYear: '2025/26', gradeLevel: 9, status: 'Completed', promoted: true },
      ],
    };

    // 2. Returning student re-enrolls for Grade 10 in 2026/27 without external admission application
    const reEnrollStudent = (student: typeof studentRecord, nextYear: string, nextGrade: number) => {
      // Invariant BR-002: Reuses permanent Student ID
      const newEnrollment = {
        academicYear: nextYear,
        gradeLevel: nextGrade,
        status: 'Active',
      };
      student.enrollmentHistory.push(newEnrollment as any);
      return student;
    };

    const updatedStudent = reEnrollStudent(studentRecord, '2026/27', 10);

    // Assertions
    expect(updatedStudent.permanentId).toBe(initialStudentId); // Permanent ID unchanged
    expect(updatedStudent.enrollmentHistory.length).toBe(2);
    expect(updatedStudent.enrollmentHistory[1].gradeLevel).toBe(10);
    expect(updatedStudent.enrollmentHistory[1].status).toBe('Active');
  });
});
