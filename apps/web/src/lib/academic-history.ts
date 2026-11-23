export type AcademicSemester = 'Semester 1' | 'Semester 2';

export interface AcademicSubjectRecord {
  subjectName: string;
  score: number;
  maxScore?: number;
  rank?: string | number;
  semester?: AcademicSemester;
  remarks?: string;
}

export interface AcademicYearRecord {
  academicYear: string;
  grade: string;
  schoolName?: string;
  semester?: AcademicSemester | 'Annual';
  subjects?: AcademicSubjectRecord[];
  totalMarks?: number;
  averageScore?: number;
  rank?: string;
  academicResult?: string;
  promotionStatus?: string;
}

export interface SemesterView {
  semester: AcademicSemester;
  subjects: AcademicSubjectRecord[];
  totalMarks: number | null;
  average: number | null;
  rank: string | null;
}

export interface AcademicYearView {
  key: string;
  academicYear: string;
  grade: string;
  schoolName?: string;
  semester1: SemesterView;
  semester2: SemesterView;
  annualAverage: number | null;
  overallRank: string | null;
  academicResult?: string;
  promotionStatus?: string;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function computeTotals(subjects: AcademicSubjectRecord[]): { totalMarks: number | null; average: number | null } {
  if (!subjects.length) return { totalMarks: null, average: null };
  const totalMarks = subjects.reduce((sum, subject) => sum + Number(subject.score || 0), 0);
  return { totalMarks, average: round1(totalMarks / subjects.length) };
}

function toSemesterView(
  semester: AcademicSemester,
  subjects: AcademicSubjectRecord[],
  fallbackTotal?: number,
  fallbackAverage?: number,
  fallbackRank?: string
): SemesterView {
  const computed = computeTotals(subjects);
  return {
    semester,
    subjects,
    totalMarks: computed.totalMarks ?? fallbackTotal ?? null,
    average: computed.average ?? fallbackAverage ?? null,
    rank: fallbackRank || null,
  };
}

export function buildAcademicYearViews(records: AcademicYearRecord[] = []): AcademicYearView[] {
  const grouped = new Map<string, AcademicYearRecord[]>();
  for (const record of records) {
    const key = `${record.academicYear}::${record.grade}`;
    const list = grouped.get(key) || [];
    list.push(record);
    grouped.set(key, list);
  }

  return Array.from(grouped.entries()).map(([key, items]) => {
    const first = items[0]!;
    const allSubjects = items.flatMap((item) => item.subjects || []);
    const semester1Subjects = allSubjects.filter((subject) => !subject.semester || subject.semester === 'Semester 1');
    const semester2Subjects = allSubjects.filter((subject) => subject.semester === 'Semester 2');
    const s1Record = items.find((item) => item.semester === 'Semester 1') || items.find((item) => !item.semester);
    const s2Record = items.find((item) => item.semester === 'Semester 2');
    const semester1 = toSemesterView(
      'Semester 1',
      semester1Subjects,
      s1Record?.totalMarks,
      s1Record?.averageScore,
      s1Record?.rank
    );
    const semester2 = toSemesterView(
      'Semester 2',
      semester2Subjects,
      s2Record?.totalMarks,
      s2Record?.averageScore,
      s2Record?.rank
    );
    const averages = [semester1.average, semester2.average].filter((value): value is number => value !== null);
    const annualAverage = averages.length ? round1(averages.reduce((sum, value) => sum + value, 0) / averages.length) : null;
    return {
      key,
      academicYear: first.academicYear,
      grade: first.grade,
      schoolName: first.schoolName,
      semester1,
      semester2,
      annualAverage,
      overallRank: s2Record?.rank || s1Record?.rank || first.rank || null,
      academicResult: first.academicResult,
      promotionStatus: first.promotionStatus,
    };
  });
}
