import { describe, it, expect, vi, beforeEach } from 'vitest';
import { openEntryWindowsFor } from '../helpers/open-entry-windows.js';

// The Registrar has opened every mark-entry period for these happy-path tests.
vi.mock('../../src/examinations/assessment-entry-windows.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/examinations/assessment-entry-windows.js')>()),
  loadEntryWindows: async (_db: unknown, ids: string[]) => openEntryWindowsFor(ids),
}));
import { Prisma } from '@prisma/client';
import { ActorCode, SmisDomainError } from '@mafed/shared';
import { CurriculumService, STANDARD_COURSE_CATALOG } from '../../src/academics/curriculum.service.js';
import { TeacherSubjectAssignmentService } from '../../src/staff/teacher-subject-assignment.service.js';
import { LeadershipOpsService } from '../../src/academic-ops/leadership-ops.service.js';
import { ExaminationSetupService } from '../../src/examinations/examination-setup.service.js';
import { AssessmentWeightingService } from '../../src/examinations/assessment-weighting.service.js';
import { MarkEntryService } from '../../src/examinations/mark-entry.service.js';
import { MarkVerificationService } from '../../src/examinations/mark-verification.service.js';
import { MarksLockService } from '../../src/examinations/marks-lock.service.js';
import { GradeScaleService } from '../../src/examinations/grade-scale.service.js';
import { StudentAcademicResultsService } from '../../src/portals/student-academic-results.service.js';
import { TeacherOpsService } from '../../src/academic-ops/teacher-ops.service.js';
import { TeacherMaterialsService } from '../../src/academic-ops/teacher-materials.service.js';
import { StudentPortalService } from '../../src/portals/student-portal.service.js';
import { RealtimeService } from '../../src/events/realtime.service.js';
import { bumpSyncEpoch, getSyncEpoch } from '../../src/common/sync-epoch.js';

function uuid(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

function matchSimple(row: Record<string, any>, where?: Record<string, any>): boolean {
  if (!where) return true;
  for (const [k, cond] of Object.entries(where)) {
    if (cond === undefined) continue;
    const val = row[k];
    if (cond && typeof cond === 'object' && !Array.isArray(cond) && !(cond instanceof Date)) {
      if ('in' in cond && Array.isArray(cond.in)) {
        if (!cond.in.includes(val)) return false;
      } else if ('notIn' in cond && Array.isArray(cond.notIn)) {
        if (cond.notIn.includes(val)) return false;
      } else if ('not' in cond) {
        if (val === cond.not) return false;
      } else if ('gte' in cond || 'lte' in cond) {
        const num = Number(val);
        if ('gte' in cond && num < Number(cond.gte)) return false;
        if ('lte' in cond && num > Number(cond.lte)) return false;
      }
    } else if (cond === null) {
      if (val !== null && val !== undefined) return false;
    } else {
      if (val !== cond) return false;
    }
  }
  return true;
}

describe('Complete Connected Academic Management Workflow E2E', () => {
  const AY_ACTIVE = uuid(1);
  const AY_CLOSED = uuid(2);
  const TERM_S1 = uuid(3);
  const TERM_S2 = uuid(4);
  const GRADE_9 = uuid(10);
  const GRADE_11 = uuid(11);
  const STREAM_NAT = uuid(12);
  const STREAM_SOC = uuid(13);
  const SEC_9A = uuid(20);
  const SEC_9B = uuid(21);
  const DEPT_MATH = uuid(30);
  const DEPT_SCI = uuid(31);
  const SUB_MATH = uuid(40);
  const SUB_PHYS = uuid(41);
  const USER_REG = uuid(100);
  const USER_DH = uuid(101);
  const USER_GH = uuid(102);
  const USER_TEACHER_A = uuid(103);
  const USER_TEACHER_B = uuid(104);
  const USER_STU_1 = uuid(105);
  const USER_STU_2 = uuid(106);
  const USER_PARENT_VERIFIED = uuid(107);
  const USER_PARENT_UNVERIFIED = uuid(108);

  const PERSON_DH = uuid(201);
  const PERSON_GH = uuid(202);
  const PERSON_TEACHER_A = uuid(203);
  const PERSON_TEACHER_B = uuid(204);
  const PERSON_STU_1 = uuid(205);
  const PERSON_STU_2 = uuid(206);
  const PERSON_PAR_1 = uuid(207);
  const PERSON_PAR_2 = uuid(208);

  const EMP_DH = uuid(301);
  const EMP_GH = uuid(302);
  const EMP_TEACHER_A = uuid(303);
  const EMP_TEACHER_B = uuid(304);

  const STU_1 = uuid(401);
  const STU_2 = uuid(402);
  const ENR_1 = uuid(501);
  const ENR_2 = uuid(502);
  const GUARD_1 = uuid(601);
  const GUARD_2 = uuid(602);
  const DOC_FILE_1 = uuid(701);
  const DOC_FILE_2 = uuid(702);

  let db: Record<string, any[]>;
  let prisma: any;
  let realtime: RealtimeService;
  let audit: any;
  let outbox: any;

  let curriculumService: CurriculumService;
  let assignmentService: TeacherSubjectAssignmentService;
  let leadershipService: LeadershipOpsService;
  let examSetupService: ExaminationSetupService;
  let weightingService: AssessmentWeightingService;
  let markEntryService: MarkEntryService;
  let markVerificationService: MarkVerificationService;
  let marksLockService: MarksLockService;
  let studentResultsService: StudentAcademicResultsService;
  let teacherOpsService: TeacherOpsService;
  let teacherMaterialsService: TeacherMaterialsService;
  let studentPortalService: StudentPortalService;

  let seq = 1000;
  const nextId = () => uuid(++seq);

  beforeEach(() => {
    seq = 1000;
    db = {
      academicYear: [
        { id: AY_ACTIVE, code: '2026-27', name: '2026/2027', status: 'Active', isCurrent: true, startDate: new Date('2026-09-01'), endDate: new Date('2027-06-30') },
        { id: AY_CLOSED, code: '2025-26', name: '2025/2026', status: 'Closed', isCurrent: false, startDate: new Date('2025-09-01'), endDate: new Date('2026-06-30') },
      ],
      term: [
        { id: TERM_S1, academicYearId: AY_ACTIVE, code: 'S1', name: 'Semester 1', sequenceNo: 1, isCurrent: true },
        { id: TERM_S2, academicYearId: AY_ACTIVE, code: 'S2', name: 'Semester 2', sequenceNo: 2, isCurrent: false },
      ],
      grade: [
        { id: GRADE_9, gradeNumber: 9, name: 'Grade 9', requiresStream: false, isActive: true },
        { id: GRADE_11, gradeNumber: 11, name: 'Grade 11', requiresStream: true, isActive: true },
      ],
      stream: [
        { id: STREAM_NAT, code: 'NAT_SCI', name: 'Natural Science' },
        { id: STREAM_SOC, code: 'SOC_SCI', name: 'Social Science' },
      ],
      streamGrade: [
        { streamId: STREAM_NAT, gradeId: GRADE_11 },
        { streamId: STREAM_SOC, gradeId: GRADE_11 },
      ],
      section: [
        { id: SEC_9A, academicYearId: AY_ACTIVE, gradeId: GRADE_9, streamId: null, name: 'Section 9A', capacity: 40, isActive: true },
        { id: SEC_9B, academicYearId: AY_ACTIVE, gradeId: GRADE_9, streamId: null, name: 'Section 9B', capacity: 40, isActive: true },
      ],
      department: [
        { id: DEPT_MATH, code: 'MATH', name: 'Mathematics' },
        { id: DEPT_SCI, code: 'SCI', name: 'Natural Sciences' },
      ],
      subject: [
        { id: SUB_MATH, code: 'MATH', name: 'Mathematics', departmentId: DEPT_MATH, isActive: true },
        { id: SUB_PHYS, code: 'PHYS', name: 'Physics', departmentId: DEPT_SCI, isActive: true },
      ],
      curriculum: [],
      person: [
        { id: PERSON_DH, firstName: 'Dawit', middleName: null, lastName: 'H', primaryEmail: 'dh@mafed.et' },
        { id: PERSON_GH, firstName: 'Girma', middleName: null, lastName: 'H', primaryEmail: 'gh@mafed.et' },
        { id: PERSON_TEACHER_A, firstName: 'Abebe', middleName: null, lastName: 'T', primaryEmail: 'abebe@mafed.et' },
        { id: PERSON_TEACHER_B, firstName: 'Biniyam', middleName: null, lastName: 'S', primaryEmail: 'biniyam@mafed.et' },
        { id: PERSON_STU_1, firstName: 'Selam', middleName: null, lastName: 'A', primaryEmail: 'selam@mafed.et', gender: 'Female' },
        { id: PERSON_STU_2, firstName: 'Kaleb', middleName: null, lastName: 'B', primaryEmail: 'kaleb@mafed.et', gender: 'Male' },
        { id: PERSON_PAR_1, firstName: 'Almaz', middleName: null, lastName: 'A', primaryEmail: 'almaz@mafed.et' },
        { id: PERSON_PAR_2, firstName: 'Tadesse', middleName: null, lastName: 'B', primaryEmail: 'tadesse@mafed.et' },
      ],
      userAccount: [
        { id: USER_REG, personId: uuid(299), status: 'Active' },
        { id: USER_DH, personId: PERSON_DH, status: 'Active' },
        { id: USER_GH, personId: PERSON_GH, status: 'Active' },
        { id: USER_TEACHER_A, personId: PERSON_TEACHER_A, status: 'Active' },
        { id: USER_TEACHER_B, personId: PERSON_TEACHER_B, status: 'Active' },
        { id: USER_STU_1, personId: PERSON_STU_1, status: 'Active' },
        { id: USER_STU_2, personId: PERSON_STU_2, status: 'Active' },
        { id: USER_PARENT_VERIFIED, personId: PERSON_PAR_1, status: 'Active' },
        { id: USER_PARENT_UNVERIFIED, personId: PERSON_PAR_2, status: 'Active' },
      ],
      employee: [
        { id: EMP_DH, personId: PERSON_DH, employeeCode: 'EMP-DH', departmentId: DEPT_MATH, teachingMajor: 'Mathematics', employmentStatus: 'Active', primaryUserId: USER_DH },
        { id: EMP_GH, personId: PERSON_GH, employeeCode: 'EMP-GH', departmentId: DEPT_SCI, teachingMajor: 'Physics', employmentStatus: 'Active', primaryUserId: USER_GH },
        { id: EMP_TEACHER_A, personId: PERSON_TEACHER_A, employeeCode: 'EMP-TA', departmentId: DEPT_MATH, teachingMajor: 'Mathematics', employmentStatus: 'Active', primaryUserId: USER_TEACHER_A },
        { id: EMP_TEACHER_B, personId: PERSON_TEACHER_B, employeeCode: 'EMP-TB', departmentId: DEPT_SCI, teachingMajor: 'Physics', employmentStatus: 'Active', primaryUserId: USER_TEACHER_B },
      ],
      appointment: [
        { id: nextId(), employeeId: EMP_DH, appointmentType: 'DepartmentHead', role: 'DepartmentHead', departmentId: DEPT_MATH, gradeId: null, status: 'Active', startDate: new Date('2026-09-01'), endDate: new Date('2027-07-01') },
        { id: nextId(), employeeId: EMP_GH, appointmentType: 'HeadOfGrade', role: 'HeadOfGrade', departmentId: null, gradeId: GRADE_9, status: 'Active', startDate: new Date('2026-09-01'), endDate: new Date('2027-07-01') },
      ],
      student: [
        { id: STU_1, personId: PERSON_STU_1, studentCode: 'MAF-09-001', currentLifecycleStatus: 'Enrolled' },
        { id: STU_2, personId: PERSON_STU_2, studentCode: 'MAF-09-002', currentLifecycleStatus: 'Enrolled' },
      ],
      studentEnrollment: [
        { id: ENR_1, studentId: STU_1, academicYearId: AY_ACTIVE, gradeId: GRADE_9, sectionId: SEC_9A, streamId: null, status: 'Active', enrolledAt: new Date('2026-09-05') },
        { id: ENR_2, studentId: STU_2, academicYearId: AY_ACTIVE, gradeId: GRADE_9, sectionId: SEC_9B, streamId: null, status: 'Active', enrolledAt: new Date('2026-09-05') },
      ],
      guardian: [
        { id: GUARD_1, personId: PERSON_PAR_1 },
        { id: GUARD_2, personId: PERSON_PAR_2 },
      ],
      parentStudentLink: [
        { id: nextId(), guardianId: GUARD_1, studentId: STU_1, verificationStatus: 'Verified', isActive: true, academicAccess: true, notificationAccess: true, financialAccess: true },
        { id: nextId(), guardianId: GUARD_2, studentId: STU_1, verificationStatus: 'Pending', isActive: true, academicAccess: true, notificationAccess: true, financialAccess: true },
      ],
      studentCourseRegistration: [],
      teacherAssignment: [],
      examination: [],
      assessmentComponent: [],
      studentMark: [],
      markSubmission: [],
      markSubmissionLine: [],
      markApproval: [],
      resultPublication: [],
      publishedResult: [],
      assignment: [],
      assignmentSubmission: [],
      submissionFile: [],
      feedback: [],
      documentFile: [
        { id: DOC_FILE_1, originalFilename: 'hw1-part1.pdf', mimeType: 'application/pdf', byteSize: 1024, sha256Hash: 'abc', storageKey: 'k1', uploadedByUserId: USER_STU_1, scanStatus: 'Clean' },
        { id: DOC_FILE_2, originalFilename: 'hw1-part2.pdf', mimeType: 'application/pdf', byteSize: 2048, sha256Hash: 'def', storageKey: 'k2', uploadedByUserId: USER_STU_1, scanStatus: 'Clean' },
      ],
      teachingMaterial: [],
      notification: [],
      timetableSlot: [],
      timetable: [],
      attendanceRecord: [],
      pastoralNote: [],
      academicPolicySetting: [
        { id: nextId(), policyKey: 'grading_system_mode', policyValue: 'Numerical', isActive: true },
        { id: nextId(), policyKey: 'ranking_scope', policyValue: 'Grade', isActive: true },
        { id: nextId(), policyKey: 'pass_mark', policyValue: '50', isActive: true },
      ],
      systemConfig: [
        { id: nextId(), key: 'hr.max_assignments_per_teacher', valueJson: 10 },
      ],
      notificationPreference: [],
      teacherPastoralNote: [],
    };

    const hydrate = (table: string, row: any, depth = 0): any => {
      if (!row || depth > 3) return row ?? null;
      const copy = { ...row };
      if (table === 'curriculum') {
        copy.subject = hydrate('subject', db.subject.find((s) => s.id === row.subjectId), depth + 1);
        const curGrade = db.grade.find((g) => g.id === row.gradeId);
        copy.grade = curGrade ? { ...curGrade, sections: db.section.filter((s) => s.gradeId === curGrade.id) } : null;
        copy.academicYear = db.academicYear.find((y) => y.id === row.academicYearId) || null;
        const curStream = row.streamId ? db.stream.find((st) => st.id === row.streamId) : null;
        copy.stream = curStream ? { ...curStream, sections: db.section.filter((s) => s.streamId === curStream.id) } : null;
      } else if (table === 'subject') {
        copy.department = db.department.find((d) => d.id === row.departmentId) || null;
      } else if (table === 'section') {
        copy.grade = db.grade.find((g) => g.id === row.gradeId) || null;
        copy.stream = row.streamId ? db.stream.find((st) => st.id === row.streamId) || null : null;
        copy.academicYear = db.academicYear.find((y) => y.id === row.academicYearId) || null;
      } else if (table === 'employee') {
        const p = db.person.find((x) => x.id === row.personId);
        const ua = db.userAccount.find((u) => u.personId === row.personId);
        copy.person = p ? { ...p, userAccount: ua || null } : null;
        copy.department = db.department.find((d) => d.id === row.departmentId) || null;
        copy.teacherAssignments = db.teacherAssignment.filter((ta) => ta.employeeId === row.id);
      } else if (table === 'appointment') {
        copy.employee = hydrate('employee', db.employee.find((e) => e.id === row.employeeId), depth + 1);
        copy.department = row.departmentId ? db.department.find((d) => d.id === row.departmentId) || null : null;
        copy.grade = row.gradeId ? db.grade.find((g) => g.id === row.gradeId) || null : null;
      } else if (table === 'person') {
        copy.userAccount = db.userAccount.find((u) => u.personId === row.id) || null;
        copy.student = db.student.find((s) => s.personId === row.id) || null;
      } else if (table === 'guardian') {
        copy.person = hydrate('person', db.person.find((p) => p.id === row.personId), depth + 1);
        copy.parentStudentLinks = db.parentStudentLink.filter((l) => l.guardianId === row.id);
      } else if (table === 'parentStudentLink') {
        copy.guardian = hydrate('guardian', db.guardian.find((g) => g.id === row.guardianId), depth + 1);
        copy.student = db.student.find((s) => s.id === row.studentId) || null;
      } else if (table === 'student') {
        const p = db.person.find((x) => x.id === row.personId);
        const ua = db.userAccount.find((u) => u.personId === row.personId);
        copy.person = p ? { ...p, userAccount: ua || null } : null;
        copy.enrollments = db.studentEnrollment
          .filter((e) => e.studentId === row.id)
          .map((e) => ({
            ...e,
            section: e.sectionId ? db.section.find((s) => s.id === e.sectionId) || null : null,
            grade: db.grade.find((g) => g.id === e.gradeId) || null,
            academicYear: db.academicYear.find((y) => y.id === e.academicYearId) || null,
            assignmentSubmissions: db.assignmentSubmission.filter((s) => s.studentEnrollmentId === e.id),
          }));
        copy.parentStudentLinks = db.parentStudentLink
          .filter((l) => l.studentId === row.id)
          .map((l) => hydrate('parentStudentLink', l, depth + 1));
      } else if (table === 'studentEnrollment') {
        const stu = db.student.find((s) => s.id === row.studentId);
        const sp = stu ? db.person.find((p) => p.id === stu.personId) : null;
        const sua = stu ? db.userAccount.find((u) => u.personId === stu.personId) : null;
        copy.student = stu
          ? {
              ...stu,
              person: sp ? { ...sp, userAccount: sua || null } : null,
              parentStudentLinks: db.parentStudentLink
                .filter((l) => l.studentId === stu.id)
                .map((l) => hydrate('parentStudentLink', l, depth + 1)),
            }
          : null;
        copy.section = row.sectionId ? db.section.find((s) => s.id === row.sectionId) || null : null;
        copy.grade = db.grade.find((g) => g.id === row.gradeId) || null;
        copy.academicYear = db.academicYear.find((y) => y.id === row.academicYearId) || null;
        copy.stream = row.streamId ? db.stream.find((st) => st.id === row.streamId) || null : null;
        copy.courseRegistrations = db.studentCourseRegistration.filter((cr) => cr.studentEnrollmentId === row.id);
        copy.studentMarks = db.studentMark
          .filter((m) => m.studentEnrollmentId === row.id)
          .map((m) => hydrate('studentMark', m, depth + 1));
        copy.publishedResults = db.publishedResult
          .filter((pr) => pr.studentEnrollmentId === row.id)
          .map((pr) => hydrate('publishedResult', pr, depth + 1));
        copy.markSubmissionLines = db.markSubmissionLine
          .filter((l) => l.studentEnrollmentId === row.id)
          .map((l) => ({
            ...l,
            markSubmission: db.markSubmission.find((ms) => ms.id === l.markSubmissionId) || null,
          }));
        copy.assignmentSubmissions = db.assignmentSubmission
          .filter((s) => s.studentEnrollmentId === row.id)
          .map((s) => hydrate('assignmentSubmission', s, depth + 1));
      } else if (table === 'studentCourseRegistration') {
        copy.subject = hydrate('subject', db.subject.find((s) => s.id === row.subjectId), depth + 1);
        copy.enrollment = hydrate('studentEnrollment', db.studentEnrollment.find((e) => e.id === row.studentEnrollmentId), depth + 1);
      } else if (table === 'teacherAssignment') {
        copy.employee = hydrate('employee', db.employee.find((e) => e.id === row.employeeId), depth + 1);
      } else if (table === 'examination') {
        copy.term = db.term.find((t) => t.id === row.termId) || null;
        copy.grade = db.grade.find((g) => g.id === row.gradeId) || null;
        copy.assessmentComponents = db.assessmentComponent.filter((c) => c.examinationId === row.id);
      } else if (table === 'studentMark') {
        copy.assessmentComponent = db.assessmentComponent.find((c) => c.id === row.assessmentComponentId) || null;
      } else if (table === 'markSubmission') {
        copy.examination = hydrate('examination', db.examination.find((e) => e.id === row.examinationId), depth + 1);
        copy.subject = hydrate('subject', db.subject.find((s) => s.id === row.subjectId), depth + 1);
        copy.markSubmissionLines = db.markSubmissionLine
          .filter((l) => l.markSubmissionId === row.id)
          .map((l) => hydrate('markSubmissionLine', l, depth + 1));
        copy.markApprovals = db.markApproval
          .filter((a) => a.markSubmissionId === row.id)
          .map((a) => hydrate('markApproval', a, depth + 1));
      } else if (table === 'markSubmissionLine') {
        copy.studentEnrollment = hydrate(
          'studentEnrollment',
          db.studentEnrollment.find((e) => e.id === row.studentEnrollmentId),
          depth + 1,
        );
      } else if (table === 'markApproval') {
        const ua = db.userAccount.find((u) => u.id === row.approverUserId);
        const p = ua ? db.person.find((x) => x.id === ua.personId) : null;
        copy.approverUser = ua ? { ...ua, person: p || null } : null;
      } else if (table === 'resultPublication') {
        copy.examination = hydrate('examination', db.examination.find((e) => e.id === row.examinationId), depth + 1);
      } else if (table === 'publishedResult') {
        copy.resultPublication = hydrate(
          'resultPublication',
          db.resultPublication.find((rp) => rp.id === row.resultPublicationId),
          depth + 1,
        );
      } else if (table === 'assignment') {
        copy.teacherAssignment = hydrate(
          'teacherAssignment',
          db.teacherAssignment.find((ta) => ta.id === row.teacherAssignmentId),
          depth + 1,
        );
        copy.assignmentSubmissions = db.assignmentSubmission
          .filter((s) => s.assignmentId === row.id)
          .map((s) => hydrate('assignmentSubmission', s, depth + 1));
      } else if (table === 'assignmentSubmission') {
        copy.assignment = hydrate('assignment', db.assignment.find((a) => a.id === row.assignmentId), depth + 1);
        copy.studentEnrollment = hydrate(
          'studentEnrollment',
          db.studentEnrollment.find((e) => e.id === row.studentEnrollmentId),
          depth + 1,
        );
        copy.submissionFiles = db.submissionFile
          .filter((sf) => sf.assignmentSubmissionId === row.id)
          .map((sf) => ({
            ...sf,
            documentFile: db.documentFile.find((df) => df.id === sf.documentFileId) || null,
          }));
        copy.feedbacks = db.feedback.filter((f) => f.assignmentSubmissionId === row.id);
      }
      return copy;
    };

    const matchesNestedWhere = (table: string, row: any, where?: Record<string, any>): boolean => {
      if (!where) return true;
      for (const [k, cond] of Object.entries(where)) {
        if (cond === undefined) continue;
        if (k === 'OR' && Array.isArray(cond)) {
          if (!cond.some((sub) => matchesNestedWhere(table, row, sub))) return false;
          continue;
        }
        const h = hydrate(table, row);
        const val = h[k];
        const isOperatorObj =
          cond !== null &&
          typeof cond === 'object' &&
          !(cond instanceof Date) &&
          ('in' in cond || 'notIn' in cond || 'not' in cond || 'gte' in cond || 'lte' in cond || 'gt' in cond || 'lt' in cond || 'contains' in cond);
        if (cond !== null && typeof cond === 'object' && !(cond instanceof Date) && !Array.isArray(cond) && !isOperatorObj) {
          if (Array.isArray(val)) {
            if ('some' in cond && !val.some((item) => matchesNestedWhere(k, item, cond.some))) return false;
            if ('none' in cond && val.some((item) => matchesNestedWhere(k, item, cond.none))) return false;
            if ('every' in cond && !val.every((item) => matchesNestedWhere(k, item, cond.every))) return false;
            continue;
          }
          if (!val || typeof val !== 'object') return false;
          const nestedTable =
            k === 'studentEnrollment' || k === 'enrollment'
              ? 'studentEnrollment'
              : k === 'teacherAssignment'
                ? 'teacherAssignment'
                : k === 'resultPublication'
                  ? 'resultPublication'
                  : k === 'assignmentSubmission' || k === 'assignmentSubmissions'
                    ? 'assignmentSubmission'
                    : k === 'studentMarks'
                      ? 'studentMark'
                      : k === 'publishedResults'
                        ? 'publishedResult'
                        : k === 'markSubmissionLines'
                          ? 'markSubmissionLine'
                          : k;
          if (!matchesNestedWhere(nestedTable, val, cond)) return false;
          continue;
        }
        if (!matchSimple({ [k]: val }, { [k]: cond })) return false;
      }
      return true;
    };

    const applyOrder = (rows: any[], orderBy: any): any[] => {
      if (!orderBy) return rows;
      const list = Array.isArray(orderBy) ? orderBy : [orderBy];
      return [...rows].sort((a, b) => {
        for (const clause of list) {
          for (const [k, dir] of Object.entries(clause)) {
            if (typeof dir !== 'string') continue;
            const av = a[k] instanceof Date ? a[k].getTime() : a[k];
            const bv = b[k] instanceof Date ? b[k].getTime() : b[k];
            if (av === bv) continue;
            if (av == null) return dir === 'asc' ? 1 : -1;
            if (bv == null) return dir === 'asc' ? -1 : 1;
            const cmp = av < bv ? -1 : 1;
            return dir === 'desc' ? -cmp : cmp;
          }
        }
        return 0;
      });
    };

    const makeDelegate = (table: string) => ({
      findMany: vi.fn(async (args?: any) => {
        let rows = db[table].filter((r) => matchesNestedWhere(table, r, args?.where));
        rows = applyOrder(rows, args?.orderBy);
        if (args?.take) rows = rows.slice(0, args.take);
        return rows.map((r) => hydrate(table, r));
      }),
      findFirst: vi.fn(async (args?: any) => {
        let rows = db[table].filter((r) => matchesNestedWhere(table, r, args?.where));
        rows = applyOrder(rows, args?.orderBy);
        return rows[0] ? hydrate(table, rows[0]) : null;
      }),
      findUnique: vi.fn(async (args?: any) => {
        const where = args?.where ?? {};
        let hit: any = null;
        if (where.id) hit = db[table].find((r) => r.id === where.id);
        else if (where.code) hit = db[table].find((r) => r.code === where.code);
        else if (where.key) hit = db[table].find((r) => r.key === where.key);
        else if (where.personId) hit = db[table].find((r) => r.personId === where.personId);
        else if (where.ic_01_unique_academic_year_grade_stream_subject) {
          const u = where.ic_01_unique_academic_year_grade_stream_subject;
          hit = db[table].find(
            (r) =>
              r.academicYearId === u.academicYearId &&
              r.gradeId === u.gradeId &&
              (r.streamId ?? null) === (u.streamId ?? null) &&
              r.subjectId === u.subjectId,
          );
        } else {
          hit = db[table].find((r) => matchesNestedWhere(table, r, where));
        }
        return hit ? hydrate(table, hit) : null;
      }),
      count: vi.fn(async (args?: any) => {
        return db[table].filter((r) => matchesNestedWhere(table, r, args?.where)).length;
      }),
      create: vi.fn(async ({ data }: any) => {
        const defaultsByTable: Record<string, Record<string, any>> = {
          curriculum: { isActive: true, sectionId: null, streamId: null, semester: 'Both', passingMark: 50, maxMarks: 100 },
          teacherAssignment: { isActive: true, assignmentRole: 'Primary' },
          studentCourseRegistration: { status: 'Registered', maxMarks: 100 },
          examination: { status: 'Draft' },
          markSubmission: { status: 'Draft', versionNo: 1 },
          studentMark: { status: 'Draft' },
          assignment: { status: 'Published', allowLate: false },
          assignmentSubmission: { submittedAt: new Date(), isLate: false },
          feedback: { gradedAt: new Date() },
          publishedResult: { publishedAt: new Date() },
          resultPublication: { isCurrent: true, publishedAt: new Date() },
          markSubmissionLine: { totalWeightedScore: new Prisma.Decimal(0) },
        };
        const row = {
          id: data.id || nextId(),
          createdAt: new Date(),
          updatedAt: new Date(),
          ...(defaultsByTable[table] ?? {}),
          ...data,
        };
        db[table].push(row);
        return hydrate(table, row);
      }),
      createMany: vi.fn(async ({ data }: any) => {
        const defaultsByTable: Record<string, Record<string, any>> = {
          curriculum: { isActive: true, sectionId: null, streamId: null, semester: 'Both', passingMark: 50, maxMarks: 100 },
          teacherAssignment: { isActive: true, assignmentRole: 'Primary' },
          studentCourseRegistration: { status: 'Registered', maxMarks: 100 },
          examination: { status: 'Draft' },
          markSubmission: { status: 'Draft', versionNo: 1 },
          studentMark: { status: 'Draft' },
          assignment: { status: 'Published', allowLate: false },
          assignmentSubmission: { submittedAt: new Date(), isLate: false },
          feedback: { gradedAt: new Date() },
          publishedResult: { publishedAt: new Date() },
          resultPublication: { isCurrent: true, publishedAt: new Date() },
          markSubmissionLine: { totalWeightedScore: new Prisma.Decimal(0) },
        };
        const arr = Array.isArray(data) ? data : [data];
        for (const item of arr) {
          db[table].push({
            id: item.id || nextId(),
            createdAt: new Date(),
            updatedAt: new Date(),
            ...(defaultsByTable[table] ?? {}),
            ...item,
          });
        }
        return { count: arr.length };
      }),
      upsert: vi.fn(async ({ where, create, update }: any) => {
        let existing: any = null;
        if (where?.studentEnrollmentId_assessmentComponentId) {
          const w = where.studentEnrollmentId_assessmentComponentId;
          existing = db[table].find(
            (r) => r.studentEnrollmentId === w.studentEnrollmentId && r.assessmentComponentId === w.assessmentComponentId,
          );
        } else if (where?.course_registration_enrollment_subject_semester_key) {
          const w = where.course_registration_enrollment_subject_semester_key;
          existing = db[table].find(
            (r) => r.studentEnrollmentId === w.studentEnrollmentId && r.subjectId === w.subjectId && r.semester === w.semester,
          );
        } else if (where?.id) {
          existing = db[table].find((r) => r.id === where.id);
        }
        if (existing) {
          Object.assign(existing, update, { updatedAt: new Date() });
          return hydrate(table, existing);
        }
        const row = { id: create.id || nextId(), createdAt: new Date(), updatedAt: new Date(), ...create };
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
          if (matchesNestedWhere(table, r, where)) {
            Object.assign(r, data, { updatedAt: new Date() });
            count++;
          }
        }
        return { count };
      }),
      delete: vi.fn(async ({ where }: any) => {
        const idx = db[table].findIndex((r) => r.id === where.id);
        if (idx === -1) throw new Error(`Not found in ${table}`);
        const [removed] = db[table].splice(idx, 1);
        return hydrate(table, removed);
      }),
      deleteMany: vi.fn(async ({ where }: any) => {
        const before = db[table].length;
        db[table] = db[table].filter((r) => !matchesNestedWhere(table, r, where));
        return { count: before - db[table].length };
      }),
      groupBy: vi.fn(async (args?: any) => {
        const rows = db[table].filter((r) => matchesNestedWhere(table, r, args?.where));
        const keys: string[] = Array.isArray(args?.by) ? args.by : [];
        const groups = new Map<string, any>();
        for (const r of rows) {
          const gKey = keys.map((k) => String(r[k] ?? '')).join('|');
          let g = groups.get(gKey);
          if (!g) {
            g = {};
            for (const k of keys) g[k] = r[k] ?? null;
            g._count = { _all: 0 };
            for (const k of keys) g._count[k] = 0;
            groups.set(gKey, g);
          }
          g._count._all += 1;
          for (const k of keys) {
            if (r[k] !== null && r[k] !== undefined) g._count[k] += 1;
          }
        }
        return [...groups.values()];
      }),
    });

    prisma = {
      academicYear: makeDelegate('academicYear'),
      term: makeDelegate('term'),
      grade: makeDelegate('grade'),
      stream: makeDelegate('stream'),
      streamGrade: makeDelegate('streamGrade'),
      section: makeDelegate('section'),
      department: makeDelegate('department'),
      subject: makeDelegate('subject'),
      curriculum: makeDelegate('curriculum'),
      person: makeDelegate('person'),
      userAccount: makeDelegate('userAccount'),
      employee: makeDelegate('employee'),
      appointment: makeDelegate('appointment'),
      student: makeDelegate('student'),
      studentEnrollment: makeDelegate('studentEnrollment'),
      guardian: makeDelegate('guardian'),
      parentStudentLink: makeDelegate('parentStudentLink'),
      studentCourseRegistration: makeDelegate('studentCourseRegistration'),
      teacherAssignment: makeDelegate('teacherAssignment'),
      examination: makeDelegate('examination'),
      assessmentComponent: makeDelegate('assessmentComponent'),
      studentMark: makeDelegate('studentMark'),
      markSubmission: makeDelegate('markSubmission'),
      markSubmissionLine: makeDelegate('markSubmissionLine'),
      markApproval: makeDelegate('markApproval'),
      resultPublication: makeDelegate('resultPublication'),
      publishedResult: makeDelegate('publishedResult'),
      assignment: makeDelegate('assignment'),
      assignmentSubmission: makeDelegate('assignmentSubmission'),
      submissionFile: makeDelegate('submissionFile'),
      feedback: makeDelegate('feedback'),
      documentFile: makeDelegate('documentFile'),
      teachingMaterial: makeDelegate('teachingMaterial'),
      notification: makeDelegate('notification'),
      timetableSlot: makeDelegate('timetableSlot'),
      timetable: makeDelegate('timetable'),
      attendanceRecord: makeDelegate('attendanceRecord'),
      pastoralNote: makeDelegate('pastoralNote'),
      teacherPastoralNote: makeDelegate('teacherPastoralNote'),
      academicPolicySetting: makeDelegate('academicPolicySetting'),
      systemConfig: makeDelegate('systemConfig'),
      notificationPreference: makeDelegate('notificationPreference'),
      $transaction: vi.fn(async (cb: any) => cb(prisma)),
    };

    realtime = new RealtimeService(prisma);
    audit = { log: vi.fn().mockResolvedValue(undefined) };
    outbox = { emit: vi.fn().mockResolvedValue(undefined) };
    const mailer: any = {
      sendMail: vi.fn().mockResolvedValue({ sent: true }),
      sendTeacherAssignmentNotification: vi.fn().mockResolvedValue({ sent: true }),
      sendMarksWorkflowNotification: vi.fn().mockResolvedValue({ sent: true }),
      sendExamResultsPublishedEmail: vi.fn().mockResolvedValue({ sent: true }),
    };
    const gradeScale = new GradeScaleService();
    const notifier: any = {
      notifySubmissionEvent: vi.fn().mockResolvedValue(undefined),
      notifyStep: vi.fn().mockResolvedValue(undefined),
      notifyPublished: vi.fn().mockResolvedValue(undefined),
      notifyTeachersPublished: vi.fn().mockResolvedValue(undefined),
    };
    const fileValidation: any = { assertValidUpload: vi.fn() };
    const clamav: any = { scanBuffer: vi.fn().mockResolvedValue({ clean: true }) };
    const storage: any = { saveBuffer: vi.fn().mockResolvedValue({ storageKey: 'k' }), readBuffer: vi.fn() };
    const fileDownload: any = { generateSignedToken: vi.fn().mockReturnValue({ token: 'tok', expiresAt: 9999999999 }) };

    curriculumService = new CurriculumService(prisma, audit, realtime);
    assignmentService = new TeacherSubjectAssignmentService(prisma, audit, mailer, realtime);
    const disciplinary: any = { getGradeCases: vi.fn().mockResolvedValue([]) };
    const absenceThreshold: any = { evaluateGradeAttendance: vi.fn().mockResolvedValue([]) };
    examSetupService = new ExaminationSetupService(prisma, audit, realtime);
    weightingService = new AssessmentWeightingService(prisma, audit, realtime);
    markEntryService = new MarkEntryService(prisma, audit, outbox, assignmentService, weightingService, notifier);
    markVerificationService = new MarkVerificationService(
      prisma,
      audit,
      { hasActiveAppointment: vi.fn().mockResolvedValue({ active: true }) } as any,
      notifier,
    );
    leadershipService = new LeadershipOpsService(
      prisma,
      audit,
      markVerificationService,
      disciplinary,
      absenceThreshold,
      assignmentService,
      realtime,
    );
    marksLockService = new MarksLockService(prisma, audit, outbox, gradeScale, mailer, notifier);
    studentResultsService = new StudentAcademicResultsService(prisma);
    teacherOpsService = new TeacherOpsService(prisma, audit, markEntryService, realtime);
    teacherMaterialsService = new TeacherMaterialsService(
      prisma,
      audit,
      fileValidation,
      clamav,
      storage,
      fileDownload,
      teacherOpsService,
      undefined,
      undefined,
      realtime,
    );
    studentPortalService = new StudentPortalService(prisma, audit, fileDownload, realtime);
  });

  const sess = (userId: string, personId: string, actorCode: string) =>
    ({ userId, personId, actorCode, sessionId: nextId() }) as any;

  it('Scenario 1: includes official Grade 9-10 (12 courses) and Grade 11-12 Natural & Social Science streams including AGRI', () => {
    const grade9 = STANDARD_COURSE_CATALOG.find((c) => c.gradeNumber === 9 && c.streamCode === null)!;
    expect(grade9.subjects.length).toBe(12);
    const grade10 = STANDARD_COURSE_CATALOG.find((c) => c.gradeNumber === 10 && c.streamCode === null)!;
    expect(grade10.subjects.length).toBe(12);
    const nat11 = STANDARD_COURSE_CATALOG.find((c) => c.gradeNumber === 11 && c.streamCode === 'NATURAL_SCIENCE')!;
    expect(nat11.subjects.map(([code]) => code)).toEqual(
      expect.arrayContaining(['ENG', 'MATH', 'BIO', 'CHEM', 'PHYS', 'IT', 'AGRI']),
    );
    const soc11 = STANDARD_COURSE_CATALOG.find((c) => c.gradeNumber === 11 && c.streamCode === 'SOCIAL_SCIENCE')!;
    expect(soc11.subjects.map(([code]) => code)).toEqual(
      expect.arrayContaining(['ENG', 'MATH', 'GEOG', 'HIST', 'ECON', 'IT', 'AGRI']),
    );
  });

  it('Scenarios 2-23: Full cross-module Registrar -> Dept Head -> Teacher -> Student -> Marks -> Grade Head -> Publication -> Course Sync & Security lifecycle', async () => {
    const startEpoch = getSyncEpoch('academics');

    // 1. Registrar maps Grade 9 Mathematics -> automatically creates StudentCourseRegistration for active Grade 9 students
    const mappedMath = await curriculumService.mapCurriculumSubject(
      { academicYearId: AY_ACTIVE, gradeId: GRADE_9, subjectId: SUB_MATH, weeklyPeriods: 5, passingMark: 50, maxMarks: 100 },
      USER_REG,
    );
    expect(mappedMath.subjectId).toBe(SUB_MATH);
    expect(getSyncEpoch('academics')).not.toBe(startEpoch);
    expect(db.studentCourseRegistration.filter((r) => r.subjectId === SUB_MATH && r.status === 'Registered').length).toBe(4); // 2 students x 2 semesters

    // Reject duplicate curriculum mapping & closed-year mutation
    await expect(
      curriculumService.mapCurriculumSubject(
        { academicYearId: AY_ACTIVE, gradeId: GRADE_9, subjectId: SUB_MATH, weeklyPeriods: 5 },
        USER_REG,
      ),
    ).rejects.toThrow(SmisDomainError);
    await expect(
      curriculumService.mapCurriculumSubject(
        { academicYearId: AY_CLOSED, gradeId: GRADE_9, subjectId: SUB_MATH, weeklyPeriods: 5 },
        USER_REG,
      ),
    ).rejects.toThrow(SmisDomainError);

    // 2. Department Head sees Grade 9 Math in curriculum & assignment options, assigns Teacher A to Section 9A
    const dhSession = sess(USER_DH, PERSON_DH, ActorCode.ACT_09);
    const dhCurr = await leadershipService.listDeptCurriculum(dhSession, undefined, { academicYearId: AY_ACTIVE, gradeId: GRADE_9 });
    expect(dhCurr.curricula.some((c: any) => c.subjectId === SUB_MATH)).toBe(true);

    const dhOpts = await leadershipService.getDeptAssignmentOptions(dhSession, undefined, AY_ACTIVE);
    expect(dhOpts.curricula.some((c: any) => c.subjectId === SUB_MATH)).toBe(true);

    // Assigning unmapped subject (Physics not yet mapped to Grade 9 curriculum) must be rejected
    await expect(
      assignmentService.assignTeacher(
        { academicYearId: AY_ACTIVE, gradeId: GRADE_9, sectionId: SEC_9B, subjectId: SUB_PHYS, employeeId: EMP_TEACHER_B },
        USER_DH,
      ),
    ).rejects.toThrow(SmisDomainError);

    // Assign Teacher A to Grade 9 Math Section 9A
    const taMath9A = await assignmentService.assignTeacher(
      { academicYearId: AY_ACTIVE, gradeId: GRADE_9, sectionId: SEC_9A, subjectId: SUB_MATH, employeeId: EMP_TEACHER_A, assignmentRole: 'Primary' },
      USER_DH,
    );
    expect(taMath9A.isActive).toBe(true);

    // Reassign role Primary -> CoTeacher then back to Primary
    const toggledRole = await assignmentService.reassignAssignment(taMath9A.id, { assignmentRole: 'CoTeacher' }, USER_DH);
    expect(toggledRole.assignmentRole).toBe('CoTeacher');
    await assignmentService.reassignAssignment(taMath9A.id, { assignmentRole: 'Primary' }, USER_DH);

    // 3. Student sees assigned teacher & registered courses; Teacher sees enrolled & course-registered Student 1 (not Section 9B Student 2)
    const stu1Sess = sess(USER_STU_1, PERSON_STU_1, ActorCode.ACT_11);
    const stu2Sess = sess(USER_STU_2, PERSON_STU_2, ActorCode.ACT_11);
    const teacherASess = sess(USER_TEACHER_A, PERSON_TEACHER_A, ActorCode.ACT_08);

    const roster9A = await teacherOpsService.listStudentsWithPastoral(teacherASess);
    expect(roster9A.students.map((s: any) => s.studentId)).toEqual([STU_1]);

    // 4. Coursework Two-Way Flow: Create assignment -> Student 1 submits 2 files -> Missing tracking -> Return for Revision -> Resubmit -> Grade + Sync to Assignment Mark!
    // Always ahead of today: a fixed date made this test fail once that day had passed.
    const nextWeek = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
    const createdHw = await teacherOpsService.createAssignment(
      { teacherAssignmentId: taMath9A.id, termId: TERM_S1, title: 'Algebra Problem Set 1', instructions: 'Solve all 10 equations.', maxScore: 20, dueAt: nextWeek, status: 'Published' },
      teacherASess,
    );
    expect(createdHw.status).toBe('Published');
    // The class is notified in the background after the assignment is saved.
    await vi.waitFor(() =>
      expect(db.notification.some((n) => n.recipientUserId === USER_STU_1 && n.category === 'Academic')).toBe(true),
    );

    // Student 1 sees assignment, Student 2 (Section 9B) does NOT
    const stu1Assignments = await studentPortalService.getMyAssignments(stu1Sess);
    const stu2Assignments = await studentPortalService.getMyAssignments(stu2Sess);
    expect(stu1Assignments.some((a: any) => a.id === createdHw.id)).toBe(true);
    expect(stu2Assignments.some((a: any) => a.id === createdHw.id)).toBe(false);

    // Registrar creates Semester 1 Exam and applies Standard Mafed Preset (Test 20 + Assignment 20 + Final Examination 60 = 100)
    const exam = await examSetupService.create(
      { academicYearId: AY_ACTIVE, termId: TERM_S1, gradeId: GRADE_9, name: 'Sem 1 Final Exam', examWindowStart: '2026-12-01', examWindowEnd: '2026-12-20' },
      USER_REG,
    );
    const preset = await examSetupService.applyStandardComponentPreset(
      { examinationId: exam.id, testMax: 20, assignmentMax: 20 },
      USER_REG,
    );
    expect(preset.subjectsConfigured).toBeGreaterThanOrEqual(1);
    await examSetupService.updateStatus(exam.id, 'Active', USER_REG);

    // Reject Midterm or >60 Final Examination
    await expect(
      weightingService.createComponent(
        { examinationId: exam.id, subjectId: SUB_MATH, name: 'Midterm Exam', maxScore: 30, weightPercent: 30 },
        USER_REG,
      ),
    ).rejects.toThrow();

    // Student 1 uploads 2 deliverable files
    const subV1 = await studentPortalService.submitMyAssignment(stu1Sess, createdHw.id, {
      documentFileIds: [DOC_FILE_1, DOC_FILE_2],
      notes: 'Attached both worksheets',
    });
    expect(subV1.versionNo).toBe(1);

    // Teacher lists submissions and sees v1 (with 2 files)
    const subsList = await teacherMaterialsService.listEnrichedSubmissions(teacherASess, createdHw.id, false);
    expect(subsList.length).toBe(1);
    expect(subsList[0]!.files.length).toBe(2);

    // Teacher requests revision -> Student 1 resubmits v2 -> Teacher grades 18/20 -> syncs automatically into draft Assignment component!
    await teacherOpsService.gradeSubmission(
      subV1.id,
      { action: 'ReturnForResubmission', score: null, comment: 'Show intermediate factoring steps.' },
      teacherASess,
    );
    const stuAfterRev = await studentPortalService.getMyAssignments(stu1Sess);
    expect(stuAfterRev[0]!.submission?.status).toBe('ResubmissionRequested');

    const subV2 = await studentPortalService.submitMyAssignment(stu1Sess, createdHw.id, {
      documentFileIds: [DOC_FILE_1],
      notes: 'Added step-by-step derivation',
    });
    expect(subV2.versionNo).toBe(2);

    const gradedRes = await teacherOpsService.gradeSubmission(
      subV2.id,
      { action: 'Graded', score: 18, comment: 'Well structured!' },
      teacherASess,
    );
    expect(gradedRes.gradebookSync?.synced).toBe(true);
    expect(db.notification.some((n) => n.recipientUserId === USER_PARENT_VERIFIED)).toBe(true);
    expect(db.notification.some((n) => n.recipientUserId === USER_PARENT_UNVERIFIED)).toBe(false);

    // Unverified Guardian CANNOT view Student 1's assignments
    const unverifiedParentSess = sess(USER_PARENT_UNVERIFIED, PERSON_PAR_2, ActorCode.ACT_12);
    await expect(studentPortalService.getMyAssignments(unverifiedParentSess, STU_1)).rejects.toThrow();

    // 5. Marks Entry + Complete Sequential Approval Chain: Teacher -> Dept Head -> Return -> Resubmit -> IC-05 Guard -> Head of Grade -> Registrar Publish -> Student Report!
    const comps = db.assessmentComponent.filter((c) => c.examinationId === exam.id && c.subjectId === SUB_MATH);
    const compTest = comps.find((c) => c.name === 'Test')!;
    const compAssign = comps.find((c) => c.name === 'Assignment')!;
    const compFinal = comps.find((c) => c.name === 'Final Examination')!;

    // Verify synced Assignment mark is already 18 in draft gradebook!
    const syncedAssignMark = db.studentMark.find((m) => m.studentEnrollmentId === ENR_1 && m.assessmentComponentId === compAssign.id);
    expect(Number(syncedAssignMark?.rawScore)).toBe(18);

    // Enter Test=17 and Final=55 (Total = 17 + 18 + 55 = 90)
    await markEntryService.saveDraftMarks(
      { examinationId: exam.id, sectionId: SEC_9A, subjectId: SUB_MATH, assessmentComponentId: compTest.id, employeeId: EMP_TEACHER_A, scores: [{ studentEnrollmentId: ENR_1, rawScore: 17 }] },
      USER_TEACHER_A,
    );
    await markEntryService.saveDraftMarks(
      { examinationId: exam.id, sectionId: SEC_9A, subjectId: SUB_MATH, assessmentComponentId: compFinal.id, employeeId: EMP_TEACHER_A, scores: [{ studentEnrollmentId: ENR_1, rawScore: 55 }] },
      USER_TEACHER_A,
    );

    const submittedBatch = await markEntryService.submitMarksForReview(
      { examinationId: exam.id, sectionId: SEC_9A, subjectId: SUB_MATH, employeeId: EMP_TEACHER_A },
      USER_TEACHER_A,
    );
    expect(submittedBatch.submission.status).toBe('Submitted');

    // Dept Head returns to Teacher -> Teacher edits Test=19 (Total=92) and resubmits -> Dept Head approves Tier 1
    await markVerificationService.reviewDepartmentSubjectMarks(
      { markSubmissionId: submittedBatch.submission.id, decision: 'Returned', comments: 'Recheck quiz #2 score.' },
      USER_DH,
    );
    expect(db.markSubmission.find((m) => m.id === submittedBatch.submission.id)?.status).toBe('ReturnedToTeacher');

    await markEntryService.saveDraftMarks(
      { examinationId: exam.id, sectionId: SEC_9A, subjectId: SUB_MATH, assessmentComponentId: compTest.id, employeeId: EMP_TEACHER_A, scores: [{ studentEnrollmentId: ENR_1, rawScore: 19 }] },
      USER_TEACHER_A,
    );
    const resubmittedBatch = await markEntryService.submitMarksForReview(
      { examinationId: exam.id, sectionId: SEC_9A, subjectId: SUB_MATH, employeeId: EMP_TEACHER_A },
      USER_TEACHER_A,
    );
    expect(resubmittedBatch.submission.status).toBe('Submitted');

    await markVerificationService.reviewDepartmentSubjectMarks(
      { markSubmissionId: resubmittedBatch.submission.id, decision: 'Approved', comments: 'Verified after revision' },
      USER_DH,
    );
    expect(db.markSubmission.find((m) => m.id === resubmittedBatch.submission.id)?.status).toBe('SubjectApproved');

    // IC-05 Stage 1 vs Stage 2 same-approver guard: Dept Head cannot also act as Head of Grade on the same submission!
    await expect(
      markVerificationService.reviewHeadOfGradeMarks(
        { markSubmissionId: resubmittedBatch.submission.id, decision: 'Approved', comments: 'Self-step check' },
        USER_DH,
      ),
    ).rejects.toThrow();

    // Head of Grade returns to Dept Head -> Teacher still locked (`isLocked: true`), Dept Head re-approves -> Head of Grade approves Tier 2!
    await markVerificationService.reviewHeadOfGradeMarks(
      { markSubmissionId: resubmittedBatch.submission.id, decision: 'Returned', comments: 'Confirm component weights with Dept.' },
      USER_GH,
    );
    expect(db.markSubmission.find((m) => m.id === resubmittedBatch.submission.id)?.status).toBe('ReturnedToDeptHead');

    const gbWhileReturnedToDh = await teacherOpsService.getGradebookWorkbench(teacherASess, {
      examinationId: exam.id,
      sectionId: SEC_9A,
      subjectId: SUB_MATH,
    });
    expect(gbWhileReturnedToDh.isLocked).toBe(true);

    await markVerificationService.reviewDepartmentSubjectMarks(
      { markSubmissionId: resubmittedBatch.submission.id, decision: 'Approved', comments: 'Weights confirmed' },
      USER_DH,
    );
    await markVerificationService.reviewHeadOfGradeMarks(
      { markSubmissionId: resubmittedBatch.submission.id, decision: 'Approved', comments: 'Approved for publication' },
      USER_GH,
    );
    expect(db.markSubmission.find((m) => m.id === resubmittedBatch.submission.id)?.status).toBe('GradeApproved');

    // Registrar publishes Section 9A
    const pub = await marksLockService.publishExaminationResults(
      { examinationId: exam.id, gradeId: GRADE_9, sectionId: SEC_9A },
      USER_REG,
    );
    expect(pub.publishedCount).toBe(1);
    expect(Number(db.publishedResult[0]?.finalScore)).toBe(92);

    // Student 1 sees live published Test (19), Assignment (18), Final Exam (55/60), Total (92), Rank #1, and NO letterGrade or course rank!
    const semRes = await studentResultsService.getSemesterResults(STU_1, { semester: '1' });
    const mathRes = semRes.courses.find((c) => c.subjectId === SUB_MATH)!;
    expect(mathRes).toMatchObject({ test: 19, assignment: 18, finalExam: 55, total: 92, published: true });
    expect(mathRes).not.toHaveProperty('rank');
    expect(mathRes).not.toHaveProperty('letterGrade');
    expect(semRes.summary?.overallRank).toBe(1);
    expect(semRes.summary?.semesterAverage).toBe(92);

    // 6. Historical Data Protection: Deactivating Math preserves Student 1's assessed/published registration while blocking new coursework creation and dropping untouched registrations!
    await curriculumService.updateSubject(SUB_MATH, { isActive: false }, USER_REG);
    await expect(
      teacherOpsService.createAssignment(
        { teacherAssignmentId: taMath9A.id, termId: TERM_S1, title: 'Blocked HW', instructions: 'Should fail', maxScore: 10, dueAt: nextWeek },
        teacherASess,
      ),
    ).rejects.toThrow();

    // Deleting subject with history must be refused cleanly
    await expect(curriculumService.deleteSubject(SUB_MATH, USER_REG)).rejects.toThrow();

    // Deleting/removing curriculum preserves assessed S1 Student 1 row while dropping untouched S2/Section 9B rows
    const curRow = db.curriculum.find((c) => c.subjectId === SUB_MATH)!;
    await curriculumService.removeCurriculumItem(curRow.id, USER_REG);
    const stu1S1Reg = db.studentCourseRegistration.find(
      (r) => r.studentEnrollmentId === ENR_1 && r.subjectId === SUB_MATH && r.semester === 'Semester 1',
    );
    const stu2S1Reg = db.studentCourseRegistration.find(
      (r) => r.studentEnrollmentId === ENR_2 && r.subjectId === SUB_MATH && r.semester === 'Semester 1',
    );
    expect(stu1S1Reg?.status).toBe('Registered'); // Preserved!
    expect(stu2S1Reg?.status).toBe('Dropped'); // Unassessed row safely dropped!
  });
});
