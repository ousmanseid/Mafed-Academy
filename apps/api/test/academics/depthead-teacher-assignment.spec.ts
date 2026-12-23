import { describe, expect, it, vi, beforeEach } from 'vitest';
import { openEntryWindowsFor } from '../helpers/open-entry-windows.js';

// Unit workflow tests without PostgreSQL assume the Registrar opened Test / Assignment / Final mark-entry periods.
vi.mock('../../src/examinations/assessment-entry-windows.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/examinations/assessment-entry-windows.js')>()),
  loadEntryWindows: async (_db: unknown, ids: string[]) => openEntryWindowsFor(ids),
}));

import { Prisma } from '@prisma/client';
import { ActorCode } from '@mafed/shared';
import { LeadershipOpsService } from '../../src/academic-ops/leadership-ops.service.js';
import { TeacherSubjectAssignmentService } from '../../src/staff/teacher-subject-assignment.service.js';
import { TeacherOpsService } from '../../src/academic-ops/teacher-ops.service.js';
import { MarkEntryService } from '../../src/examinations/mark-entry.service.js';
import { MarkVerificationService } from '../../src/examinations/mark-verification.service.js';
import { ConsolidatedResultsService } from '../../src/examinations/consolidated-results.service.js';
import { MarksLockService } from '../../src/examinations/marks-lock.service.js';
import { GradeScaleService } from '../../src/examinations/grade-scale.service.js';
import { StudentAcademicResultsService } from '../../src/portals/student-academic-results.service.js';
import { StaffProfileService } from '../../src/staff/staff-profile.service.js';
import { RealtimeService } from '../../src/events/realtime.service.js';

describe('Department Head Teacher Assignment, Multi-Subject Rules & Full 9-Step Approval Workflow', () => {
  const AY_ACTIVE = '10000000-0000-4000-8000-000000000001';
  const TERM_S1 = '11000000-0000-4000-8000-000000000001';
  const EXAM_G9_S1 = '12000000-0000-4000-8000-000000000001';

  const GRADE_9 = '20000000-0000-4000-8000-000000000009';
  const GRADE_10 = '20000000-0000-4000-8000-000000000010';
  const GRADE_11 = '20000000-0000-4000-8000-000000000011';
  const GRADE_12 = '20000000-0000-4000-8000-000000000012';
  const STREAM_NAT = '30000000-0000-4000-8000-000000000001';
  const STREAM_SOC = '30000000-0000-4000-8000-000000000002';

  const SEC_9A = '40000000-0000-4000-8000-000000000901';
  const SEC_9B = '40000000-0000-4000-8000-000000000902';
  const SEC_10A = '40000000-0000-4000-8000-000000001001';
  const SEC_11N_A = '40000000-0000-4000-8000-000000001101';
  const SEC_11S_A = '40000000-0000-4000-8000-000000001102';
  const SEC_12N_A = '40000000-0000-4000-8000-000000001201';

  const DEPT_MATH = '50000000-0000-4000-8000-000000000001';
  const DEPT_NAT = '50000000-0000-4000-8000-000000000002';
  const DEPT_SOC = '50000000-0000-4000-8000-000000000003';
  const DEPT_LANG = '50000000-0000-4000-8000-000000000004';

  const SUB_MATH = '60000000-0000-4000-8000-000000000001';
  const SUB_BIO = '60000000-0000-4000-8000-000000000002';
  const SUB_PHYS = '60000000-0000-4000-8000-000000000003';
  const SUB_CHEM = '60000000-0000-4000-8000-000000000004';
  const SUB_HIST = '60000000-0000-4000-8000-000000000005';
  const SUB_ENG = '60000000-0000-4000-8000-000000000006';

  const COMP_BIO_TEST = '61000000-0000-4000-8000-000000000001';
  const COMP_BIO_ASSIGN = '61000000-0000-4000-8000-000000000002';
  const COMP_BIO_FINAL = '61000000-0000-4000-8000-000000000003';
  const COMP_PHYS_TEST = '61000000-0000-4000-8000-000000000004';
  const COMP_PHYS_ASSIGN = '61000000-0000-4000-8000-000000000005';
  const COMP_PHYS_FINAL = '61000000-0000-4000-8000-000000000006';

  const PERSON_DH = '70000000-0000-4000-8000-000000000001';
  const USER_DH = '80000000-0000-4000-8000-000000000001';
  const EMP_DH = '90000000-0000-4000-8000-000000000001';

  const PERSON_GH = '70000000-0000-4000-8000-000000000002';
  const USER_GH = '80000000-0000-4000-8000-000000000002';
  const EMP_GH = '90000000-0000-4000-8000-000000000002';

  const PERSON_T_SCI = '70000000-0000-4000-8000-000000000003';
  const USER_T_SCI = '80000000-0000-4000-8000-000000000003';
  const EMP_T_SCI = '90000000-0000-4000-8000-000000000003';

  const PERSON_T_MATH = '70000000-0000-4000-8000-000000000004';
  const USER_T_MATH = '80000000-0000-4000-8000-000000000004';
  const EMP_T_MATH = '90000000-0000-4000-8000-000000000004';

  const PERSON_CLERK = '70000000-0000-4000-8000-000000000005';
  const EMP_CLERK = '90000000-0000-4000-8000-000000000005';

  const USER_HR = '80000000-0000-4000-8000-000000000006';
  const USER_REG = '80000000-0000-4000-8000-000000000007';

  const PERSON_STU1 = '70000000-0000-4000-8000-000000000011';
  const USER_STU1 = '80000000-0000-4000-8000-000000000011';
  const STU_1 = '95000000-0000-4000-8000-000000000011';
  const ENR_1 = '96000000-0000-4000-8000-000000000011';

  let seq = 1;
  const nextUuid = () => `a0000000-0000-4000-8000-${String(seq++).padStart(12, '0')}`;

  let db: Record<string, any[]>;
  let prisma: any;
  let leadershipOps: LeadershipOpsService;
  let assignmentService: TeacherSubjectAssignmentService;
  let teacherOps: TeacherOpsService;
  let markEntryService: MarkEntryService;
  let markVerificationService: MarkVerificationService;
  let marksLockService: MarksLockService;
  let studentResultsService: StudentAcademicResultsService;
  let staffProfileService: StaffProfileService;
  let realtime: RealtimeService;

  const dhSession: any = { userId: USER_DH, personId: PERSON_DH, actorCode: ActorCode.ACT_09, roles: [ActorCode.ACT_09] };
  const ghSession: any = { userId: USER_GH, personId: PERSON_GH, actorCode: ActorCode.ACT_10, roles: [ActorCode.ACT_10] };
  const sciSession: any = { userId: USER_T_SCI, personId: PERSON_T_SCI, actorCode: ActorCode.ACT_08, roles: [ActorCode.ACT_08] };
  const stuSession: any = { userId: USER_STU1, personId: PERSON_STU1, actorCode: ActorCode.ACT_11, roles: [ActorCode.ACT_11] };

  beforeEach(() => {
    seq = 1;
    db = {
      academicYear: [
        { id: AY_ACTIVE, code: '2026-2027', name: '2026/2027', status: 'Active', isCurrent: true, startDate: new Date('2026-09-01') },
      ],
      term: [
        { id: TERM_S1, academicYearId: AY_ACTIVE, sequenceNo: 1, name: 'Semester 1', startDate: new Date('2026-09-01'), endDate: new Date('2027-01-31') },
      ],
      examination: [
        { id: EXAM_G9_S1, academicYearId: AY_ACTIVE, termId: TERM_S1, gradeId: GRADE_9, name: 'Sem 1 Final', status: 'Active', examWindowStart: new Date('2026-12-01'), examWindowEnd: new Date('2026-12-20') },
      ],
      assessmentComponent: [
        { id: COMP_BIO_TEST, examinationId: EXAM_G9_S1, subjectId: SUB_BIO, name: 'Test', maxScore: 20, weightPercent: 20 },
        { id: COMP_BIO_ASSIGN, examinationId: EXAM_G9_S1, subjectId: SUB_BIO, name: 'Assignment', maxScore: 20, weightPercent: 20 },
        { id: COMP_BIO_FINAL, examinationId: EXAM_G9_S1, subjectId: SUB_BIO, name: 'Final Examination', maxScore: 60, weightPercent: 60 },
        { id: COMP_PHYS_TEST, examinationId: EXAM_G9_S1, subjectId: SUB_PHYS, name: 'Test', maxScore: 20, weightPercent: 20 },
        { id: COMP_PHYS_ASSIGN, examinationId: EXAM_G9_S1, subjectId: SUB_PHYS, name: 'Assignment', maxScore: 20, weightPercent: 20 },
        { id: COMP_PHYS_FINAL, examinationId: EXAM_G9_S1, subjectId: SUB_PHYS, name: 'Final Examination', maxScore: 60, weightPercent: 60 },
      ],
      assessmentEntryWindow: [],
      grade: [
        { id: GRADE_9, gradeNumber: 9, name: 'Grade 9', requiresStream: false, isActive: true },
        { id: GRADE_10, gradeNumber: 10, name: 'Grade 10', requiresStream: false, isActive: true },
        { id: GRADE_11, gradeNumber: 11, name: 'Grade 11', requiresStream: true, isActive: true },
        { id: GRADE_12, gradeNumber: 12, name: 'Grade 12', requiresStream: true, isActive: true },
      ],
      stream: [
        { id: STREAM_NAT, code: 'NATURAL_SCIENCE', name: 'Natural Science' },
        { id: STREAM_SOC, code: 'SOCIAL_SCIENCE', name: 'Social Science' },
      ],
      section: [
        { id: SEC_9A, academicYearId: AY_ACTIVE, gradeId: GRADE_9, streamId: null, name: 'Section A', capacity: 40, isActive: true },
        { id: SEC_9B, academicYearId: AY_ACTIVE, gradeId: GRADE_9, streamId: null, name: 'Section B', capacity: 40, isActive: true },
        { id: SEC_10A, academicYearId: AY_ACTIVE, gradeId: GRADE_10, streamId: null, name: 'Section A', capacity: 40, isActive: true },
        { id: SEC_11N_A, academicYearId: AY_ACTIVE, gradeId: GRADE_11, streamId: STREAM_NAT, name: 'Section A', capacity: 40, isActive: true },
        { id: SEC_11S_A, academicYearId: AY_ACTIVE, gradeId: GRADE_11, streamId: STREAM_SOC, name: 'Section A', capacity: 40, isActive: true },
        { id: SEC_12N_A, academicYearId: AY_ACTIVE, gradeId: GRADE_12, streamId: STREAM_NAT, name: 'Section A', capacity: 40, isActive: true },
      ],
      department: [
        { id: DEPT_MATH, code: 'MATH', name: 'Mathematics Department' },
        { id: DEPT_NAT, code: 'NAT_SCI', name: 'Natural Sciences Department' },
        { id: DEPT_SOC, code: 'SOC_SCI', name: 'Social Sciences & Humanities' },
        { id: DEPT_LANG, code: 'LANG', name: 'Languages Department' },
      ],
      subject: [
        { id: SUB_MATH, departmentId: DEPT_MATH, code: 'MATH', name: 'Mathematics', isActive: true },
        { id: SUB_BIO, departmentId: DEPT_NAT, code: 'BIO', name: 'Biology', isActive: true },
        { id: SUB_PHYS, departmentId: DEPT_NAT, code: 'PHYS', name: 'Physics', isActive: true },
        { id: SUB_CHEM, departmentId: DEPT_NAT, code: 'CHEM', name: 'Chemistry', isActive: true },
        { id: SUB_HIST, departmentId: DEPT_SOC, code: 'HIST', name: 'History', isActive: true },
        { id: SUB_ENG, departmentId: DEPT_LANG, code: 'ENG', name: 'English', isActive: true },
      ],
      curriculum: [
        { id: nextUuid(), academicYearId: AY_ACTIVE, gradeId: GRADE_9, streamId: null, sectionId: null, subjectId: SUB_MATH, semester: 'Both', weeklyPeriods: 5, passingMark: 50, maxMarks: 100, isActive: true, displayOrder: 1 },
        { id: nextUuid(), academicYearId: AY_ACTIVE, gradeId: GRADE_9, streamId: null, sectionId: null, subjectId: SUB_BIO, semester: 'Both', weeklyPeriods: 3, passingMark: 50, maxMarks: 100, isActive: true, displayOrder: 2 },
        { id: nextUuid(), academicYearId: AY_ACTIVE, gradeId: GRADE_9, streamId: null, sectionId: null, subjectId: SUB_PHYS, semester: 'Both', weeklyPeriods: 3, passingMark: 50, maxMarks: 100, isActive: true, displayOrder: 3 },
        { id: nextUuid(), academicYearId: AY_ACTIVE, gradeId: GRADE_10, streamId: null, sectionId: null, subjectId: SUB_BIO, semester: 'Both', weeklyPeriods: 3, passingMark: 50, maxMarks: 100, isActive: true, displayOrder: 1 },
        { id: nextUuid(), academicYearId: AY_ACTIVE, gradeId: GRADE_11, streamId: STREAM_NAT, sectionId: null, subjectId: SUB_PHYS, semester: 'Both', weeklyPeriods: 4, passingMark: 50, maxMarks: 100, isActive: true, displayOrder: 1 },
        { id: nextUuid(), academicYearId: AY_ACTIVE, gradeId: GRADE_11, streamId: STREAM_NAT, sectionId: null, subjectId: SUB_CHEM, semester: 'Both', weeklyPeriods: 4, passingMark: 50, maxMarks: 100, isActive: true, displayOrder: 2 },
        { id: nextUuid(), academicYearId: AY_ACTIVE, gradeId: GRADE_11, streamId: STREAM_SOC, sectionId: null, subjectId: SUB_HIST, semester: 'Both', weeklyPeriods: 4, passingMark: 50, maxMarks: 100, isActive: true, displayOrder: 1 },
        { id: nextUuid(), academicYearId: AY_ACTIVE, gradeId: GRADE_12, streamId: STREAM_NAT, sectionId: null, subjectId: SUB_CHEM, semester: 'Both', weeklyPeriods: 4, passingMark: 50, maxMarks: 100, isActive: true, displayOrder: 1 },
      ],
      person: [
        { id: PERSON_DH, firstName: 'Abel', lastName: 'Staff', primaryEmail: 'dh@mafed.test' },
        { id: PERSON_GH, firstName: 'Mikiyas', lastName: 'Staff', primaryEmail: 'gh@mafed.test' },
        { id: PERSON_T_SCI, firstName: 'Solomon', lastName: 'Abera', primaryEmail: 'solomon@mafed.test' },
        { id: PERSON_T_MATH, firstName: 'Yordanos', lastName: 'Akele', primaryEmail: 'yordanos@mafed.test' },
        { id: PERSON_CLERK, firstName: 'Hayat', lastName: 'HR', primaryEmail: 'hr@mafed.test' },
        { id: PERSON_STU1, firstName: 'Hanna', middleName: '', lastName: 'Tadesse', primaryEmail: 'hanna@mafed.test' },
      ],
      userAccount: [
        { id: USER_DH, personId: PERSON_DH, username: 'abel.dh', status: 'Active' },
        { id: USER_GH, personId: PERSON_GH, username: 'mikiyas.gh', status: 'Active' },
        { id: USER_T_SCI, personId: PERSON_T_SCI, username: 'solomon.sci', status: 'Active' },
        { id: USER_T_MATH, personId: PERSON_T_MATH, username: 'yordanos.math', status: 'Active' },
        { id: USER_STU1, personId: PERSON_STU1, username: 'hanna.stu', status: 'Active' },
      ],
      userRole: [
        { id: nextUuid(), userId: USER_T_SCI, roleCode: ActorCode.ACT_08, revokedAt: null },
        { id: nextUuid(), userId: USER_T_MATH, roleCode: ActorCode.ACT_08, revokedAt: null },
      ],
      employee: [
        { id: EMP_DH, personId: PERSON_DH, employeeCode: 'EMP-2026-0009', departmentId: null, teachingMajor: null, qualifiedSubjectIdsJson: null, employmentStatus: 'Active', hireDate: new Date('2026-01-01'), jobTitle: 'Department Head' },
        { id: EMP_GH, personId: PERSON_GH, employeeCode: 'EMP-2026-0010', departmentId: null, teachingMajor: null, qualifiedSubjectIdsJson: null, employmentStatus: 'Active', hireDate: new Date('2026-01-01'), jobTitle: 'Grade Head' },
        // Legitimate Natural Sciences teacher initially qualified in Biology & Physics (later HR adds Chemistry!)
        { id: EMP_T_SCI, personId: PERSON_T_SCI, employeeCode: 'EMP-2026-0012', departmentId: DEPT_NAT, teachingMajor: 'Physics', qualifiedSubjectIdsJson: [SUB_BIO, SUB_PHYS], employmentStatus: 'Active', hireDate: new Date('2026-01-01'), jobTitle: 'Senior Science Teacher' },
        { id: EMP_T_MATH, personId: PERSON_T_MATH, employeeCode: 'EMP-2026-0008', departmentId: DEPT_MATH, teachingMajor: 'Mathematics', qualifiedSubjectIdsJson: [SUB_MATH], employmentStatus: 'Active', hireDate: new Date('2026-01-01'), jobTitle: 'Mathematics Teacher' },
        { id: EMP_CLERK, personId: PERSON_CLERK, employeeCode: 'EMP-2026-0006', departmentId: null, teachingMajor: null, qualifiedSubjectIdsJson: null, employmentStatus: 'Active', hireDate: new Date('2026-01-01'), jobTitle: 'HR Manager' },
      ],
      appointment: [
        // DH holds active Director-issued appointments on BOTH MATH and NAT_SCI (not SOC_SCI)
        { id: nextUuid(), employeeId: EMP_DH, appointmentType: 'DepartmentHead', departmentId: DEPT_MATH, gradeId: null, status: 'Active', startDate: new Date('2026-01-01'), endDate: new Date('2028-01-01') },
        { id: nextUuid(), employeeId: EMP_DH, appointmentType: 'DepartmentHead', departmentId: DEPT_NAT, gradeId: null, status: 'Active', startDate: new Date('2026-01-01'), endDate: new Date('2028-01-01') },
        { id: nextUuid(), employeeId: EMP_GH, appointmentType: 'HeadOfGrade', departmentId: null, gradeId: GRADE_9, status: 'Active', startDate: new Date('2026-01-01'), endDate: new Date('2028-01-01') },
      ],
      student: [
        { id: STU_1, personId: PERSON_STU1, studentCode: 'MAF-2026-0001', currentLifecycleStatus: 'Enrolled' },
      ],
      studentEnrollment: [
        { id: ENR_1, studentId: STU_1, academicYearId: AY_ACTIVE, gradeId: GRADE_9, sectionId: SEC_9A, streamId: null, status: 'Active', enrolledAt: new Date('2026-09-05') },
      ],
      studentCourseRegistration: [
        { id: nextUuid(), studentEnrollmentId: ENR_1, academicYearId: AY_ACTIVE, gradeId: GRADE_9, sectionId: SEC_9A, subjectId: SUB_BIO, semester: 'Semester 1', status: 'Registered', maxMarks: 100 },
        { id: nextUuid(), studentEnrollmentId: ENR_1, academicYearId: AY_ACTIVE, gradeId: GRADE_9, sectionId: SEC_9A, subjectId: SUB_PHYS, semester: 'Semester 1', status: 'Registered', maxMarks: 100 },
      ],
      teacherAssignment: [],
      studentMark: [],
      markSubmission: [],
      markSubmissionLine: [],
      markApproval: [],
      resultPublication: [],
      publishedResult: [],
      attendanceRecord: [],
      disciplinaryCase: [],
      academicProbationCase: [],
      meetingRequest: [],
      timetable: [],
      timetableSlot: [],
      assignmentSubmission: [],
      lessonPlan: [],
      employmentContract: [],
      notification: [],
      notificationPreference: [],
      systemConfig: [
        { id: nextUuid(), key: 'academics.ranking_scope', valueJson: 'Grade' },
        { id: nextUuid(), key: 'academics.pass_mark', valueJson: 50 },
      ],
    };

    const matches = (row: any, where?: any): boolean => {
      if (!where) return true;
      for (const [k, v] of Object.entries(where)) {
        if (k === 'AND' && Array.isArray(v)) {
          if (!v.every((sub) => matches(row, sub))) return false;
          continue;
        }
        if (k === 'OR' && Array.isArray(v)) {
          if (!v.some((sub) => matches(row, sub))) return false;
          continue;
        }
        if (v === undefined) continue;
        if (k === 'role' && row.roleCode !== undefined) {
          if (!matches({ code: row.roleCode }, v)) return false;
          continue;
        }
        if (k === 'employee' && row.employeeId !== undefined) {
          const emp = db.employee.find((e) => e.id === row.employeeId);
          if (!emp || !matches(emp, v)) return false;
          continue;
        }
        if (k === 'enrollment' && row.studentEnrollmentId !== undefined) {
          const enr = db.studentEnrollment.find((e) => e.id === row.studentEnrollmentId);
          if (!enr || !matches(enr, v)) return false;
          continue;
        }
        if (k === 'studentEnrollment' && row.studentEnrollmentId !== undefined) {
          const enr = db.studentEnrollment.find((e) => e.id === row.studentEnrollmentId);
          if (!enr || !matches(enr, v)) return false;
          continue;
        }
        if (k === 'resultPublication' && row.resultPublicationId !== undefined) {
          const rp = db.resultPublication.find((p) => p.id === row.resultPublicationId);
          if (!rp || !matches(rp, v)) return false;
          continue;
        }
        if (k === 'person' && row.personId !== undefined) {
          const p = hydrate('person', db.person.find((x) => x.id === row.personId));
          if (!p || !matches(p, v)) return false;
          continue;
        }
        if (k === 'userAccount' && row.id !== undefined) {
          const ua = db.userAccount.find((u) => u.personId === row.id);
          if (!ua || !matches(ua, v)) return false;
          continue;
        }
        if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) {
          const f = v as Record<string, any>;
          if ('in' in f && !f.in.includes(row[k])) return false;
          if ('not' in f && row[k] === f.not) return false;
          if ('lte' in f && !(row[k] <= f.lte)) return false;
          if ('gte' in f && !(row[k] >= f.gte)) return false;
          continue;
        }
        if ((row[k] ?? null) !== (v ?? null)) return false;
      }
      return true;
    };

    const hydrate = (table: string, row: any, depth = 0): any => {
      if (!row || depth > 3) return null;
      const out = { ...row };
      if (table === 'person') {
        out.userAccount = db.userAccount.find((u) => u.personId === row.id) || null;
      }
      if (table === 'userAccount') {
        out.person = db.person.find((p) => p.id === row.personId) || null;
      }
      if (table === 'section') {
        out.grade = db.grade.find((g) => g.id === row.gradeId) || null;
        out.stream = row.streamId ? db.stream.find((s) => s.id === row.streamId) || null : null;
      }
      if (table === 'curriculum') {
        out.grade = db.grade.find((g) => g.id === row.gradeId) || null;
        out.stream = row.streamId ? db.stream.find((s) => s.id === row.streamId) || null : null;
        out.subject = db.subject.find((s) => s.id === row.subjectId) || null;
      }
      if (table === 'employee') {
        out.person = hydrate('person', db.person.find((x) => x.id === row.personId), depth + 1);
      }
      if (table === 'student') {
        out.person = hydrate('person', db.person.find((x) => x.id === row.personId), depth + 1);
        out.enrollments = db.studentEnrollment.filter((e) => e.studentId === row.id);
      }
      if (table === 'resultPublication') {
        out.examination = db.examination.find((e) => e.id === row.examinationId) || null;
      }
      if (table === 'studentEnrollment') {
        out.student = hydrate('student', db.student.find((s) => s.id === row.studentId), depth + 1);
        out.section = hydrate('section', db.section.find((s) => s.id === row.sectionId), depth + 1);
      }
      if (table === 'teacherAssignment') {
        out.employee = hydrate('employee', db.employee.find((e) => e.id === row.employeeId), depth + 1);
      }
      if (table === 'markSubmission') {
        out.examination = db.examination.find((e) => e.id === row.examinationId) || null;
        out.markSubmissionLines = db.markSubmissionLine
          .filter((l) => l.markSubmissionId === row.id)
          .map((l) => hydrate('markSubmissionLine', l, depth + 1));
        out.markApprovals = db.markApproval.filter((a) => a.markSubmissionId === row.id);
      }
      if (table === 'markSubmissionLine') {
        out.studentEnrollment = hydrate('studentEnrollment', db.studentEnrollment.find((e) => e.id === row.studentEnrollmentId), depth + 1);
      }
      if (table === 'studentCourseRegistration') {
        out.subject = db.subject.find((s) => s.id === row.subjectId) || null;
      }
      if (table === 'publishedResult') {
        out.resultPublication = db.resultPublication.find((rp) => rp.id === row.resultPublicationId) || null;
        out.subject = db.subject.find((s) => s.id === row.subjectId) || null;
      }
      if (table === 'userRole') {
        out.user = db.userAccount.find((u) => u.id === row.userId) || null;
      }
      return out;
    };

    const delegate = (table: string) => ({
      findMany: vi.fn(async (args?: any) =>
        db[table]
          .filter((r) => matches(r, args?.where))
          .slice(0, args?.take ?? 1000)
          .map((r) => hydrate(table, r)),
      ),
      findFirst: vi.fn(async (args?: any) => {
        const hit = db[table].find((r) => matches(r, args?.where));
        return hit ? hydrate(table, hit) : null;
      }),
      findUnique: vi.fn(async (args?: any) => {
        const w = args?.where || {};
        const hit = db[table].find((r) =>
          w.id ? r.id === w.id : w.personId ? r.personId === w.personId : w.key ? r.key === w.key : matches(r, w),
        );
        return hit ? hydrate(table, hit) : null;
      }),
      count: vi.fn(async (args?: any) => db[table].filter((r) => matches(r, args?.where)).length),
      groupBy: vi.fn(async () => []),
      create: vi.fn(async ({ data }: any) => {
        const row = { id: nextUuid(), createdAt: new Date(), updatedAt: new Date(), publishedAt: new Date(), ...data };
        db[table].push(row);
        return hydrate(table, row);
      }),
      createMany: vi.fn(async ({ data }: any) => {
        for (const item of Array.isArray(data) ? data : [data]) {
          db[table].push({ id: nextUuid(), createdAt: new Date(), updatedAt: new Date(), publishedAt: new Date(), ...item });
        }
        return { count: Array.isArray(data) ? data.length : 1 };
      }),
      upsert: vi.fn(async ({ where, create, update }: any) => {
        const w = where?.assessmentComponentId_studentEnrollmentId ?? where?.studentEnrollmentId_assessmentComponentId;
        let hit = w
          ? db[table].find((r) => r.studentEnrollmentId === w.studentEnrollmentId && r.assessmentComponentId === w.assessmentComponentId)
          : db[table].find((r) => matches(r, where));
        if (hit) {
          Object.assign(hit, update, { updatedAt: new Date() });
          return hydrate(table, hit);
        }
        const row = { id: nextUuid(), createdAt: new Date(), updatedAt: new Date(), ...create };
        db[table].push(row);
        return hydrate(table, row);
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const hit = db[table].find((r) => r.id === where.id);
        if (!hit) throw new Error(`Not found in ${table}`);
        Object.assign(hit, data, { updatedAt: new Date() });
        return hydrate(table, hit);
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const r of db[table]) {
          if (matches(r, where)) {
            Object.assign(r, data, { updatedAt: new Date() });
            count++;
          }
        }
        return { count };
      }),
      deleteMany: vi.fn(async ({ where }: any) => {
        const before = db[table].length;
        db[table] = db[table].filter((r) => !matches(r, where));
        return { count: before - db[table].length };
      }),
    });

    prisma = {
      academicYear: delegate('academicYear'),
      term: delegate('term'),
      examination: delegate('examination'),
      assessmentComponent: delegate('assessmentComponent'),
      assessmentEntryWindow: delegate('assessmentEntryWindow'),
      grade: delegate('grade'),
      stream: delegate('stream'),
      section: delegate('section'),
      department: delegate('department'),
      subject: delegate('subject'),
      curriculum: delegate('curriculum'),
      person: delegate('person'),
      userAccount: delegate('userAccount'),
      userRole: delegate('userRole'),
      employee: delegate('employee'),
      appointment: delegate('appointment'),
      student: delegate('student'),
      studentEnrollment: delegate('studentEnrollment'),
      studentCourseRegistration: delegate('studentCourseRegistration'),
      teacherAssignment: delegate('teacherAssignment'),
      studentMark: delegate('studentMark'),
      markSubmission: delegate('markSubmission'),
      markSubmissionLine: delegate('markSubmissionLine'),
      markApproval: delegate('markApproval'),
      resultPublication: delegate('resultPublication'),
      publishedResult: delegate('publishedResult'),
      attendanceRecord: delegate('attendanceRecord'),
      disciplinaryCase: delegate('disciplinaryCase'),
      academicProbationCase: delegate('academicProbationCase'),
      meetingRequest: delegate('meetingRequest'),
      timetable: delegate('timetable'),
      timetableSlot: delegate('timetableSlot'),
      assignmentSubmission: delegate('assignmentSubmission'),
      lessonPlan: delegate('lessonPlan'),
      employmentContract: delegate('employmentContract'),
      notification: delegate('notification'),
      notificationPreference: delegate('notificationPreference'),
      systemConfig: delegate('systemConfig'),
      $executeRaw: vi.fn(async () => 1),
      $transaction: vi.fn(async (cb: any) => cb(prisma)),
    };

    realtime = new RealtimeService(prisma);
    const audit: any = { log: vi.fn().mockResolvedValue(undefined) };
    const outbox: any = { emit: vi.fn().mockResolvedValue(undefined) };
    assignmentService = new TeacherSubjectAssignmentService(prisma, audit, undefined, realtime);
    markEntryService = new MarkEntryService(prisma, audit, outbox, assignmentService, {
      validateSubjectWeighting: vi.fn().mockResolvedValue({ isValid: true }),
    } as any);
    markVerificationService = new MarkVerificationService(
      prisma,
      audit,
      { hasActiveAppointment: vi.fn().mockResolvedValue({ active: true }) } as any,
    );
    const consolidated: any = {
      build: vi.fn(async (_examId: string, opts: { sectionId?: string | null }) => {
        const sheets = db.markSubmission.filter((s) => !opts.sectionId || s.sectionId === opts.sectionId);
        const regs = db.studentCourseRegistration;
        const complete = regs.every((r) => {
          const sheet = sheets.find((s) => s.sectionId === r.sectionId && s.subjectId === r.subjectId);
          return sheet && ['SubjectApproved', 'GradeApproved', 'Published'].includes(sheet.status);
        });
        return {
          examination: { id: EXAM_G9_S1 },
          students: [
            {
              studentEnrollmentId: ENR_1,
              studentName: 'Hanna Tadesse',
              coursesRegistered: regs.length,
              complete,
              missingCourses: regs
                .filter((r) => {
                  const sheet = sheets.find((s) => s.sectionId === r.sectionId && s.subjectId === r.subjectId);
                  return !sheet || !['SubjectApproved', 'GradeApproved', 'Published'].includes(sheet.status);
                })
                .map((r) => ({ subjectId: r.subjectId, subjectName: db.subject.find((s) => s.id === r.subjectId)?.name || r.subjectId })),
              issues: [],
            },
          ],
          courseSheets: sheets.map((s) => ({
            markSubmissionId: s.id,
            sheetStatus: s.status,
            subjectId: s.subjectId,
            subjectName: db.subject.find((sub) => sub.id === s.subjectId)?.name || s.subjectId,
          })),
          sectionReadiness: [{ sectionId: opts.sectionId || SEC_9A, students: 1 }],
        };
      }),
    };
    marksLockService = new MarksLockService(prisma, audit, outbox, new GradeScaleService());
    studentResultsService = new StudentAcademicResultsService(prisma);
    staffProfileService = new StaffProfileService(prisma, audit, undefined, undefined, undefined, undefined, realtime);
    leadershipOps = new LeadershipOpsService(
      prisma,
      audit,
      markVerificationService,
      { getGradeCases: vi.fn().mockResolvedValue([]) } as any,
      { evaluateGradeAttendance: vi.fn().mockResolvedValue([]) } as any,
      assignmentService,
      realtime,
      consolidated as ConsolidatedResultsService,
      undefined,
      undefined,
    );
    teacherOps = new TeacherOpsService(prisma, audit, markEntryService, realtime);
  });

  it('loads all active departments, all active Grade 9-12 grades (even with 0 sections), and all active courses', async () => {
    db.section = db.section.filter((s) => s.id === SEC_9A);

    const opts = await leadershipOps.getDeptAssignmentOptions(dhSession, undefined, AY_ACTIVE);
    expect(opts.grades.map((g: any) => g.gradeNumber)).toEqual([9, 10, 11, 12]);
    expect(opts.appointedDepartmentIds).toEqual(expect.arrayContaining([DEPT_MATH, DEPT_NAT]));
    expect(opts.departments.find((d: any) => d.id === DEPT_NAT)!.isAppointed).toBe(true);
    expect(opts.departments.find((d: any) => d.id === DEPT_SOC)!.isAppointed).toBe(false);
    expect(opts.faculty.map((f: any) => f.employeeId)).not.toContain(EMP_CLERK);
  });

  it('preserves strict qualification & department rules without bypasses and enforces Grade 9-10 stream prohibition', async () => {
    // 1. Cross-department assignment MUST fail (DEPT_MATH teacher cannot take Biology in DEPT_NAT)
    await expect(
      leadershipOps.assignDeptTeacher(
        { academicYearId: AY_ACTIVE, gradeId: GRADE_9, sectionId: SEC_9A, subjectId: SUB_BIO, employeeId: EMP_T_MATH },
        dhSession,
      ),
    ).rejects.toMatchObject({ subCode: 'TEACHER_DEPARTMENT_MISMATCH' });

    // 2. Unqualified subject within same department MUST fail (EMP_T_SCI has [BIO, PHYS], NOT CHEM yet)
    await expect(
      leadershipOps.assignDeptTeacher(
        { academicYearId: AY_ACTIVE, gradeId: GRADE_11, streamId: STREAM_NAT, sectionId: SEC_11N_A, subjectId: SUB_CHEM, employeeId: EMP_T_SCI },
        dhSession,
      ),
    ).rejects.toMatchObject({ subCode: 'TEACHER_SUBJECT_QUALIFICATION_MISMATCH' });

    // 3. Department Head cannot assign outside appointed departments (dhSession does not head SOC_SCI)
    await expect(
      leadershipOps.assignDeptTeacher(
        { academicYearId: AY_ACTIVE, gradeId: GRADE_11, streamId: STREAM_SOC, sectionId: SEC_11S_A, subjectId: SUB_HIST, employeeId: EMP_T_SCI },
        dhSession,
      ),
    ).rejects.toMatchObject({ subCode: 'SUBJECT_DEPARTMENT_MISMATCH' });

    // 4. Reject passing stream on Grade 9 or Grade 10
    await expect(
      leadershipOps.assignDeptTeacher(
        { academicYearId: AY_ACTIVE, gradeId: GRADE_9, streamId: STREAM_NAT, sectionId: SEC_9A, subjectId: SUB_BIO, employeeId: EMP_T_SCI },
        dhSession,
      ),
    ).rejects.toMatchObject({ subCode: 'STREAM_NOT_ALLOWED_FOR_GRADE' });
  });

  it('supports one HR-authorized multi-subject teacher across grades/sections through Teacher -> DeptHead -> GradeHead -> Registrar -> Student publication', async () => {
    // 1. HR legitimately updates EMP_T_SCI to authorize Biology, Physics, AND Chemistry (all in NAT_SCI)
    await staffProfileService.updateEmployee(
      EMP_T_SCI,
      { qualifiedSubjectIds: [SUB_BIO, SUB_PHYS, SUB_CHEM] },
      USER_HR,
    );

    // 2. Assign the ONE teacher across multiple subjects, sections, and Grades 9, 10, 11 (NatSci), 12 (NatSci)
    const aBio9A = await leadershipOps.assignDeptTeacher(
      { academicYearId: AY_ACTIVE, gradeId: GRADE_9, sectionId: SEC_9A, subjectId: SUB_BIO, employeeId: EMP_T_SCI },
      dhSession,
    );
    const aBio9B = await leadershipOps.assignDeptTeacher(
      { academicYearId: AY_ACTIVE, gradeId: GRADE_9, sectionId: SEC_9B, subjectId: SUB_BIO, employeeId: EMP_T_SCI },
      dhSession,
    );
    const aPhys9A = await leadershipOps.assignDeptTeacher(
      { academicYearId: AY_ACTIVE, gradeId: GRADE_9, sectionId: SEC_9A, subjectId: SUB_PHYS, employeeId: EMP_T_SCI },
      dhSession,
    );
    const aBio10A = await leadershipOps.assignDeptTeacher(
      { academicYearId: AY_ACTIVE, gradeId: GRADE_10, sectionId: SEC_10A, subjectId: SUB_BIO, employeeId: EMP_T_SCI },
      dhSession,
    );
    const aPhys11N = await leadershipOps.assignDeptTeacher(
      { academicYearId: AY_ACTIVE, gradeId: GRADE_11, streamId: STREAM_NAT, sectionId: SEC_11N_A, subjectId: SUB_PHYS, employeeId: EMP_T_SCI },
      dhSession,
    );
    const aChem12N = await leadershipOps.assignDeptTeacher(
      { academicYearId: AY_ACTIVE, gradeId: GRADE_12, streamId: STREAM_NAT, sectionId: SEC_12N_A, subjectId: SUB_CHEM, employeeId: EMP_T_SCI },
      dhSession,
    );
    expect([aBio9A, aBio9B, aPhys9A, aBio10A, aPhys11N, aChem12N].every((x) => x.isActive)).toBe(true);

    // Teacher Dashboard immediately reflects all 6 assigned classrooms/subjects across Grades 9-12
    const overview = await teacherOps.getOverview(sciSession);
    expect(overview.assignmentStatus).toBe('ASSIGNED');
    expect(overview.metrics.assignedSectionsCount).toBe(5);
    expect(overview.metrics.assignedSubjectsCount).toBe(3); // Biology, Physics, Chemistry
    expect(overview.assignments).toHaveLength(6);

    // 3. Enter and submit marks independently for Biology and Physics in Grade 9 Section A
    for (const [compId, score] of [
      [COMP_BIO_TEST, 18],
      [COMP_BIO_ASSIGN, 17],
      [COMP_BIO_FINAL, 55],
    ] as Array<[string, number]>) {
      await markEntryService.saveDraftMarks(
        {
          examinationId: EXAM_G9_S1,
          sectionId: SEC_9A,
          subjectId: SUB_BIO,
          assessmentComponentId: compId,
          employeeId: EMP_T_SCI,
          scores: [{ studentEnrollmentId: ENR_1, rawScore: score }],
        },
        USER_T_SCI,
      );
    }
    const subBio = await markEntryService.submitMarksForReview(
      { examinationId: EXAM_G9_S1, sectionId: SEC_9A, subjectId: SUB_BIO, employeeId: EMP_T_SCI },
      USER_T_SCI,
    );
    expect(subBio.submission.status).toBe('Submitted');

    // Physics not submitted yet -> Department Head approves Biology -> Grade Head CANNOT forward yet because Physics is incomplete!
    await leadershipOps.reviewDeptModeration(
      { markSubmissionId: subBio.submission.id, decision: 'Approved' },
      dhSession,
    );
    await expect(
      leadershipOps.forwardGradeSectionResults(ghSession, { examinationId: EXAM_G9_S1, sectionId: SEC_9A }),
    ).rejects.toMatchObject({ subCode: 'RESULTS_INCOMPLETE' });

    // Teacher independently enters & submits Physics -> Department Head reviews all submitted subjects -> approves Physics
    for (const [compId, score] of [
      [COMP_PHYS_TEST, 19],
      [COMP_PHYS_ASSIGN, 18],
      [COMP_PHYS_FINAL, 50],
    ] as Array<[string, number]>) {
      await markEntryService.saveDraftMarks(
        {
          examinationId: EXAM_G9_S1,
          sectionId: SEC_9A,
          subjectId: SUB_PHYS,
          assessmentComponentId: compId,
          employeeId: EMP_T_SCI,
          scores: [{ studentEnrollmentId: ENR_1, rawScore: score }],
        },
        USER_T_SCI,
      );
    }
    const subPhys = await markEntryService.submitMarksForReview(
      { examinationId: EXAM_G9_S1, sectionId: SEC_9A, subjectId: SUB_PHYS, employeeId: EMP_T_SCI },
      USER_T_SCI,
    );
    await leadershipOps.reviewDeptModeration(
      { markSubmissionId: subPhys.submission.id, decision: 'Approved' },
      dhSession,
    );

    // Registrar cannot publish before Head of Grade approval
    await expect(
      marksLockService.publishExaminationResults({ examinationId: EXAM_G9_S1, gradeId: GRADE_9, sectionId: SEC_9A }, USER_REG),
    ).rejects.toThrow('APPROVALS_INCOMPLETE');

    // 4. Head of Grade verifies all required courses complete & forwards section -> Registrar publishes -> Student sees marks
    const forwarded = await leadershipOps.forwardGradeSectionResults(ghSession, {
      examinationId: EXAM_G9_S1,
      sectionId: SEC_9A,
    });
    expect(forwarded.forwarded).toBe(2);

    const published = await marksLockService.publishExaminationResults(
      { examinationId: EXAM_G9_S1, gradeId: GRADE_9, sectionId: SEC_9A },
      USER_REG,
    );
    expect(published.publishedCount).toBe(2);

    const resolvedStudentId = await studentResultsService.resolveStudentForSession(stuSession);
    const semRes = await studentResultsService.getSemesterResults(resolvedStudentId, { semester: '1' });
    const bioRow = semRes.courses.find((c: any) => c.subjectId === SUB_BIO);
    const physRow = semRes.courses.find((c: any) => c.subjectId === SUB_PHYS);
    expect(bioRow).toMatchObject({ test: 18, assignment: 17, finalExam: 55, total: 90, published: true });
    expect(physRow).toMatchObject({ test: 19, assignment: 18, finalExam: 50, total: 87, published: true });
  });
});
