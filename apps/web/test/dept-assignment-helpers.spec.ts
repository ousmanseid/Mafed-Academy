import { describe, expect, it } from 'vitest';
import {
  getFilteredCurriculumCourses,
  getFilteredSections,
  gradeRequiresStream,
  partitionTeachersForSubject,
  teacherMatchesMajor,
} from '../src/lib/dept-assignment-helpers';
import type { DeptAssignmentOptionsData } from '../src/lib/use-depthead-store';

describe('Department Head Dependent Assignment Helpers', () => {
  const sampleOptions: DeptAssignmentOptionsData = {
    departmentId: 'dept-math',
    departmentName: 'Mathematics Department',
    departments: [
      { id: 'dept-math', code: 'MATH', name: 'Mathematics Department', isAppointed: true },
      { id: 'dept-sci', code: 'NAT_SCI', name: 'Natural Sciences Department', isAppointed: false },
      { id: 'dept-soc', code: 'SOC_SCI', name: 'Social Sciences Department', isAppointed: false },
    ],
    academicYearId: 'ay-2026',
    academicYears: [{ id: 'ay-2026', name: '2026/2027', status: 'Active', isActive: true }],
    grades: [
      { id: 'g9', name: 'Grade 9', gradeNumber: 9, requiresStream: false },
      { id: 'g10', name: 'Grade 10', gradeNumber: 10, requiresStream: false },
      { id: 'g11', name: 'Grade 11', gradeNumber: 11, requiresStream: true },
      { id: 'g12', name: 'Grade 12', gradeNumber: 12, requiresStream: true },
    ],
    streams: [
      { id: 'st-nat', code: 'NATURAL_SCIENCE', name: 'Natural Science' },
      { id: 'st-soc', code: 'SOCIAL_SCIENCE', name: 'Social Science' },
    ],
    sections: [
      { id: 'sec-9a', name: 'Section A', gradeId: 'g9', gradeName: 'Grade 9', gradeNumber: 9, requiresStream: false, streamId: null, streamName: null, academicYearId: 'ay-2026', label: 'Grade 9 - Section A' },
      { id: 'sec-11n', name: 'Section A', gradeId: 'g11', gradeName: 'Grade 11', gradeNumber: 11, requiresStream: true, streamId: 'st-nat', streamName: 'Natural Science', academicYearId: 'ay-2026', label: 'Grade 11 - Section A (Natural Science)' },
      { id: 'sec-11s', name: 'Section A', gradeId: 'g11', gradeName: 'Grade 11', gradeNumber: 11, requiresStream: true, streamId: 'st-soc', streamName: 'Social Science', academicYearId: 'ay-2026', label: 'Grade 11 - Section A (Social Science)' },
    ],
    subjects: [
      { id: 'sub-math', code: 'MATH', name: 'Mathematics', departmentId: 'dept-math', departmentName: 'Mathematics Department' },
      { id: 'sub-bio', code: 'BIO', name: 'Biology', departmentId: 'dept-sci', departmentName: 'Natural Sciences Department' },
      { id: 'sub-phys', code: 'PHYS', name: 'Physics', departmentId: 'dept-sci', departmentName: 'Natural Sciences Department' },
      { id: 'sub-hist', code: 'HIST', name: 'History', departmentId: 'dept-soc', departmentName: 'Social Sciences Department' },
    ],
    curricula: [
      { id: 'c1', academicYearId: 'ay-2026', gradeId: 'g9', streamId: null, subjectId: 'sub-math', subjectCode: 'MATH', subjectName: 'Mathematics', departmentId: 'dept-math', departmentName: 'Mathematics Department', semester: 'Both', weeklyPeriods: 5, passingMark: 50, maxMarks: 100 },
      { id: 'c2', academicYearId: 'ay-2026', gradeId: 'g9', streamId: null, subjectId: 'sub-bio', subjectCode: 'BIO', subjectName: 'Biology', departmentId: 'dept-sci', departmentName: 'Natural Sciences Department', semester: 'Both', weeklyPeriods: 3, passingMark: 50, maxMarks: 100 },
      { id: 'c3', academicYearId: 'ay-2026', gradeId: 'g10', streamId: null, subjectId: 'sub-bio', subjectCode: 'BIO', subjectName: 'Biology', departmentId: 'dept-sci', departmentName: 'Natural Sciences Department', semester: 'Both', weeklyPeriods: 3, passingMark: 50, maxMarks: 100 },
      { id: 'c4', academicYearId: 'ay-2026', gradeId: 'g11', streamId: 'st-nat', subjectId: 'sub-phys', subjectCode: 'PHYS', subjectName: 'Physics', departmentId: 'dept-sci', departmentName: 'Natural Sciences Department', semester: 'Both', weeklyPeriods: 4, passingMark: 50, maxMarks: 100 },
      { id: 'c5', academicYearId: 'ay-2026', gradeId: 'g11', streamId: 'st-soc', subjectId: 'sub-hist', subjectCode: 'HIST', subjectName: 'History', departmentId: 'dept-soc', departmentName: 'Social Sciences Department', semester: 'Both', weeklyPeriods: 4, passingMark: 50, maxMarks: 100 },
    ],
    faculty: [
      {
        employeeId: 'emp-1',
        employeeCode: 'EMP-2026-0012',
        fullName: 'Solomon Abera',
        email: 'solomon@mafed.et',
        departmentId: 'dept-math',
        departmentName: 'Mathematics Department',
        teachingMajor: 'Senior Physics Teacher',
        qualifiedSubjectIds: ['sub-math'],
        subjects: [],
        sections: [],
      },
      {
        employeeId: 'emp-2',
        employeeCode: 'EMP-2026-0020',
        fullName: 'Selamawit Tesfaye',
        email: 'selam@mafed.et',
        departmentId: 'dept-sci',
        departmentName: 'Natural Sciences Department',
        teachingMajor: 'Biology',
        qualifiedSubjectIds: ['sub-bio'],
        subjects: [],
        sections: [],
      },
    ],
  };

  it('never requires streams on Grades 9 and 10 and requires streams on Grades 11 and 12', () => {
    expect(gradeRequiresStream(sampleOptions.grades![0])).toBe(false);
    expect(gradeRequiresStream(sampleOptions.grades![1])).toBe(false);
    expect(gradeRequiresStream(sampleOptions.grades![2])).toBe(true);
    expect(gradeRequiresStream(sampleOptions.grades![3])).toBe(true);
  });

  it('filters sections cleanly per academic year, grade, and stream, and returns empty array when grade has no sections yet', () => {
    const g9Sections = getFilteredSections(sampleOptions, {
      academicYearId: 'ay-2026',
      gradeId: 'g9',
      streamId: '',
      requiresStream: false,
    });
    expect(g9Sections.map((s) => s.id)).toEqual(['sec-9a']);

    const g10Sections = getFilteredSections(sampleOptions, {
      academicYearId: 'ay-2026',
      gradeId: 'g10',
      streamId: '',
      requiresStream: false,
    });
    expect(g10Sections).toEqual([]);

    const g11NatSections = getFilteredSections(sampleOptions, {
      academicYearId: 'ay-2026',
      gradeId: 'g11',
      streamId: 'st-nat',
      requiresStream: true,
    });
    expect(g11NatSections.map((s) => s.id)).toEqual(['sec-11n']);
  });

  it('returns active courses across departments for Grades 9-10 and requires stream filtering on Grades 11-12', () => {
    const g9Courses = getFilteredCurriculumCourses(sampleOptions, {
      academicYearId: 'ay-2026',
      departmentId: '',
      gradeId: 'g9',
      streamId: '',
      requiresStream: false,
    });
    expect(g9Courses.map((c) => c.subjectCode)).toEqual(['BIO', 'MATH']);

    const g11BeforeStream = getFilteredCurriculumCourses(sampleOptions, {
      academicYearId: 'ay-2026',
      departmentId: '',
      gradeId: 'g11',
      streamId: '',
      requiresStream: true,
    });
    expect(g11BeforeStream).toEqual([]);

    const g11NatCourses = getFilteredCurriculumCourses(sampleOptions, {
      academicYearId: 'ay-2026',
      departmentId: '',
      gradeId: 'g11',
      streamId: 'st-nat',
      requiresStream: true,
    });
    expect(g11NatCourses.map((c) => c.subjectCode)).toEqual(['PHYS']);

    const g11SocCourses = getFilteredCurriculumCourses(sampleOptions, {
      academicYearId: 'ay-2026',
      departmentId: '',
      gradeId: 'g11',
      streamId: 'st-soc',
      requiresStream: true,
    });
    expect(g11SocCourses.map((c) => c.subjectCode)).toEqual(['HIST']);
  });

  it('enforces department and qualification rules cleanly while matching qualified specialists', () => {
    expect(teacherMatchesMajor('Senior Physics Teacher', 'Physics', 'PHYS')).toBe(true);
    // emp-1 belongs to dept-math so is ineligible for dept-sci Physics under TEACHER_DEPARTMENT_MISMATCH;
    // emp-2 belongs to dept-sci but is qualified only for BIO under TEACHER_SUBJECT_QUALIFICATION_MISMATCH.
    const checkPhys = partitionTeachersForSubject(sampleOptions.faculty, {
      subjectId: 'sub-phys',
      subjectName: 'Physics',
      subjectCode: 'PHYS',
      subjectDepartmentId: 'dept-sci',
      departmentFilterId: '',
    });
    expect(checkPhys.matched).toEqual([]);
    expect(checkPhys.other.map((o) => o.employeeId)).toEqual(['emp-1', 'emp-2']);
    expect(checkPhys.reasons['emp-1']).toContain('TEACHER_DEPARTMENT_MISMATCH');
    expect(checkPhys.reasons['emp-2']).toContain('TEACHER_SUBJECT_QUALIFICATION_MISMATCH');

    // Within same department when Biology is in qualifiedSubjectIds, emp-2 IS eligible.
    const checkBio = partitionTeachersForSubject(sampleOptions.faculty, {
      subjectId: 'sub-bio',
      subjectName: 'Biology',
      subjectCode: 'BIO',
      subjectDepartmentId: 'dept-sci',
      departmentFilterId: '',
    });
    expect(checkBio.matched.map((m) => m.employeeId)).toEqual(['emp-2']);
    expect(checkBio.other.map((o) => o.employeeId)).toEqual(['emp-1']);
  });
});
