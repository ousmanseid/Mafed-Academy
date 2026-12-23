import type { DeptAssignmentOptionsData, DeptFacultyItem } from './use-depthead-store';

export interface AssignmentGradeOption {
  id: string;
  name: string;
  gradeNumber?: number;
  requiresStream?: boolean;
}

export interface CurriculumCourseOption {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  departmentId: string | null;
  departmentName: string | null;
  weeklyPeriods: number;
  semesters: string[];
  gradeId: string;
  streamId: string | null;
  streamName: string | null;
}

const MAJOR_STOP_WORDS = new Set([
  'grade',
  'general',
  'level',
  'course',
  'studies',
  'basic',
  'advanced',
  'senior',
  'teacher',
  'instructor',
  'department',
  'and',
  'for',
  'the',
  'in',
  'of',
]);

function extractMajorKeywords(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !MAJOR_STOP_WORDS.has(t));
}

export function teacherMatchesMajor(
  major: string | null | undefined,
  subjectName: string,
  subjectCode: string,
): boolean {
  if (!major?.trim()) return false;
  const majorTokens = extractMajorKeywords(major);
  if (majorTokens.length === 0) return false;
  const subjectTokens = extractMajorKeywords(`${subjectName} ${subjectCode}`);
  if (subjectTokens.length === 0) return false;
  return majorTokens.some((mt) =>
    subjectTokens.some((st) => st.startsWith(mt.slice(0, 4)) || mt.startsWith(st.slice(0, 4))),
  );
}

/**
 * Only Grades 11 and 12 require academic streams (Natural Science / Social Science).
 * Grades 9 and 10 must NEVER show streams.
 */
export function gradeRequiresStream(grade?: AssignmentGradeOption | null): boolean {
  if (!grade) return false;
  if (typeof grade.requiresStream === 'boolean') return grade.requiresStream;
  return Number(grade.gradeNumber ?? 0) >= 11;
}

/**
 * Active sections for the selected Academic Year + Grade (+ Stream for Grades 11-12).
 */
export function getFilteredSections(
  options: DeptAssignmentOptionsData | null,
  params: {
    academicYearId: string;
    gradeId: string;
    streamId: string;
    requiresStream: boolean;
  },
) {
  if (!options) return [];
  const { academicYearId, gradeId, streamId, requiresStream } = params;
  return (options.sections || []).filter((sec) => {
    if (academicYearId && sec.academicYearId && sec.academicYearId !== academicYearId) return false;
    if (gradeId && sec.gradeId !== gradeId) return false;
    if (requiresStream) {
      if (streamId && sec.streamId && sec.streamId !== streamId) return false;
    } else if (sec.streamId) {
      // Defensive guard: never match a streamed section under Grade 9/10.
      return false;
    }
    return true;
  });
}

/**
 * Active curriculum courses strictly matching Academic Year + Grade + Stream rules + optional Department filter.
 * Zero hardcoded subjects or unfiltered catalog fallback.
 */
export function getFilteredCurriculumCourses(
  options: DeptAssignmentOptionsData | null,
  params: {
    academicYearId: string;
    departmentId: string;
    gradeId: string;
    streamId: string;
    requiresStream: boolean;
  },
): CurriculumCourseOption[] {
  if (!options || !params.gradeId) return [];
  const { academicYearId, departmentId, gradeId, streamId, requiresStream } = params;
  if (requiresStream && !streamId) {
    // Grades 11-12 require a stream selection first before showing stream-specific courses.
    return [];
  }

  const subjectById = new Map((options.subjects || []).map((s) => [s.id, s]));
  const bySubject = new Map<string, CurriculumCourseOption>();
  for (const row of options.curricula || []) {
    if (academicYearId && row.academicYearId !== academicYearId) continue;
    if (row.gradeId !== gradeId) continue;
    if (requiresStream) {
      if (row.streamId !== null && row.streamId !== streamId) continue;
    } else if (row.streamId !== null) {
      continue;
    }
    const subjMeta = subjectById.get(row.subjectId);
    if (departmentId && row.departmentId && row.departmentId !== departmentId) continue;
    if (departmentId && !row.departmentId && subjMeta?.departmentId && subjMeta.departmentId !== departmentId) {
      continue;
    }

    const existing = bySubject.get(row.subjectId);
    const semLabel = row.semester || 'Both';
    if (!existing) {
      bySubject.set(row.subjectId, {
        subjectId: row.subjectId,
        subjectCode: row.subjectCode || subjMeta?.code || '',
        subjectName: row.subjectName || subjMeta?.name || row.subjectId,
        departmentId: row.departmentId ?? subjMeta?.departmentId ?? null,
        departmentName: row.departmentName ?? subjMeta?.departmentName ?? null,
        weeklyPeriods: row.weeklyPeriods,
        semesters: [semLabel],
        gradeId: row.gradeId,
        streamId: requiresStream ? row.streamId : null,
        streamName: requiresStream ? row.streamName ?? null : null,
      });
    } else if (!existing.semesters.includes(semLabel)) {
      existing.semesters.push(semLabel);
    }
  }

  return [...bySubject.values()].sort((a, b) => a.subjectName.localeCompare(b.subjectName));
}

export function evaluateTeacherEligibility(
  teacher: DeptFacultyItem,
  params: {
    subjectId: string;
    subjectName: string;
    subjectCode: string;
    subjectDepartmentId: string | null;
    departmentFilterId?: string;
  },
): { eligible: boolean; reason: string | null } {
  const targetDeptId = params.subjectDepartmentId || params.departmentFilterId || null;
  if (teacher.departmentId && targetDeptId && teacher.departmentId !== targetDeptId) {
    return {
      eligible: false,
      reason: `Assigned to ${teacher.departmentName || 'another department'} (TEACHER_DEPARTMENT_MISMATCH)`,
    };
  }

  const qualIds = teacher.qualifiedSubjectIds || [];
  const hasMajor = Boolean(teacher.teachingMajor?.trim());
  const matchesQual = Boolean(params.subjectId && qualIds.includes(params.subjectId));
  const matchesMajor = teacherMatchesMajor(
    teacher.teachingMajor,
    params.subjectName,
    params.subjectCode,
  );

  if ((qualIds.length > 0 || hasMajor) && !matchesQual && !matchesMajor) {
    return {
      eligible: false,
      reason: `Not qualified for ${params.subjectName} in HR dossier (TEACHER_SUBJECT_QUALIFICATION_MISMATCH)`,
    };
  }

  return { eligible: true, reason: null };
}

export function partitionTeachersForSubject(
  faculty: DeptFacultyItem[],
  params: {
    subjectId: string;
    subjectName: string;
    subjectCode: string;
    subjectDepartmentId: string | null;
    departmentFilterId: string;
  },
): {
  matched: DeptFacultyItem[];
  other: DeptFacultyItem[];
  reasons: Record<string, string>;
} {
  const matched: DeptFacultyItem[] = [];
  const other: DeptFacultyItem[] = [];
  const reasons: Record<string, string> = {};

  for (const teacher of faculty) {
    const check = evaluateTeacherEligibility(teacher, params);
    if (check.eligible) {
      matched.push(teacher);
    } else {
      other.push(teacher);
      if (check.reason) reasons[teacher.employeeId] = check.reason;
    }
  }

  return { matched, other, reasons };
}
