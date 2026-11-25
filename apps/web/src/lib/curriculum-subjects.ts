/**
 * MAFED Academy Curriculum Subject type definitions.
 *
 * ZERO-MOCK: the previous registry generated ~24 subjects with fabricated
 * teacher assignments and a hard-coded academic year. Subject enrollment must
 * come from the authoritative academic service, never from client-side data.
 */

export interface CurriculumSubjectItem {
  subjectName: string;
  subjectCode: string;
  teacherName: string;
  creditHours: number;
  periodsPerWeek: number;
  academicYear: string;
  grade: string;
  stream: string;
  category?: 'CORE' | 'STREAM' | 'ELECTIVE';
  status: 'Enrolled' | 'Completed' | 'Dropped';
}

export function getCurriculumSubjectsForGrade(
  _grade: string,
  _stream: string = 'Foundation Secondary',
  _academicYear: string = ''
): CurriculumSubjectItem[] {
  // ZERO-MOCK: no fabricated curriculum or teacher assignments.
  return [];
}
