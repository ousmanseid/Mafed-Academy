/**
 * Mafed Academy is a high school: students are enrolled in Grades 9, 10, 11 and 12 only.
 * Grade 8 (and earlier) exists only as PREVIOUS schooling: a Grade 9 applicant presents the
 * Grade 8 Ministry examination result, and previous-history records may name earlier grades.
 */

export const ENROLLMENT_GRADE_NUMBERS = [9, 10, 11, 12] as const;
export type EnrollmentGradeNumber = (typeof ENROLLMENT_GRADE_NUMBERS)[number];

export const MIN_ENROLLMENT_GRADE = 9;
export const MAX_ENROLLMENT_GRADE = 12;

export const ENROLLMENT_GRADE_POLICY_MESSAGE =
  'Mafed Academy enrolls Grades 9, 10, 11 and 12 only.';

export function isEnrollmentGradeNumber(n: number | null | undefined): n is EnrollmentGradeNumber {
  return typeof n === 'number' && Number.isInteger(n) && n >= MIN_ENROLLMENT_GRADE && n <= MAX_ENROLLMENT_GRADE;
}

/**
 * Grade number named by a label such as 'Grade 9', 'GRADE_10', '11' or 12. Null when the label names no grade.
 */
export function parseGradeNumber(label: string | number | null | undefined): number | null {
  if (typeof label === 'number') return Number.isInteger(label) ? label : null;
  const m = String(label ?? '').match(/\d+/);
  return m ? Number(m[0]) : null;
}

/** True when the label names Grade 9–12. */
export function isEnrollmentGradeLabel(label: string | number | null | undefined): boolean {
  return isEnrollmentGradeNumber(parseGradeNumber(label));
}

/**
 * The previous grade an applicant for `targetGrade` has completed: always the grade below.
 * Grade 9 applicants have completed Grade 8 (the Ministry examination grade).
 */
export function previousGradeFor(targetGrade: number): number {
  return targetGrade - 1;
}

/** Previous-school level an applicant chooses from: Grade 9 entrants come from primary (junior) schools. */
export type SchoolReferenceLevel = 'PRIMARY' | 'SECONDARY';

export function previousSchoolLevelFor(targetGrade: number | null | undefined): SchoolReferenceLevel {
  return targetGrade === 9 ? 'PRIMARY' : 'SECONDARY';
}
