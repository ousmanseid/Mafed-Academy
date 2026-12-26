import { Injectable, Logger, Optional } from '@nestjs/common';
import { deferredWrite } from '../database/deferred-write.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { OutboxService } from '../events/outbox.service.js';
import { TeacherSubjectAssignmentService } from '../staff/teacher-subject-assignment.service.js';
import { AssessmentWeightingService } from './assessment-weighting.service.js';
import { MarksWorkflowNotifierService } from './marks-workflow-notifier.service.js';
import { Errors, OutboxEventType } from '@mafed/shared';
import { Prisma } from '@prisma/client';
import { bumpSyncEpoch } from '../common/sync-epoch.js';
import { semesterForTerm, type AcademicSemester } from '../academics/course-enrollment.js';
import { weightedCourseTotal } from './academic-calculation.js';
import { componentCategory, examAssessments, presetComponents } from './assessment-structure.js';
import { eager } from '../academic-ops/eager.js';
import { assertComponentOpen, closedReason, entryCategory, loadEntryWindows } from './assessment-entry-windows.js';

export interface StudentScoreEntry {
  studentEnrollmentId: string;
  rawScore: number;
}

export interface SaveDraftMarksDto {
  examinationId: string;
  sectionId: string;
  subjectId: string;
  assessmentComponentId: string;
  employeeId: string;
  scores: StudentScoreEntry[];
}

/** One cell of the gradebook: a student's mark for one component; null clears a mark not entered yet. */
export interface GradebookCellEntry {
  studentEnrollmentId: string;
  assessmentComponentId: string;
  rawScore: number | null;
}

export interface SaveAllDraftMarksDto {
  examinationId: string;
  sectionId: string;
  subjectId: string;
  employeeId: string;
  entries: GradebookCellEntry[];
}

export interface SubmitMarksForReviewDto {
  examinationId: string;
  sectionId: string;
  subjectId: string;
  employeeId: string;
}

type CourseSection = {
  id: string;
  academicYearId: string;
  gradeId: string;
  academicYear?: { terms: CourseTerm[] } | null;
};
type CourseTerm = { id: string; name: string; sequenceNo: number; academicYearId: string };

/** The examination and section of a mark sheet, already being loaded (see `prefetchSheet`). */
export type PrefetchedSheet = ReturnType<MarkEntryService['prefetchSheet']>;

/**
 * Enterprise Teacher Mark Entry & Draft Management Service
 * Source Authority: MOD-08, WF-07, IC-06, TC-032, TC-034, P-8, BR-017
 *
 * Rules:
 * - BR-017: Teachers can only enter marks for their assigned classes/subjects
 * - rawScore must be within [0, maxScore] (TC-034)
 * - P-8: Draft marks are never visible on student/parent portals
 * - Submitting marks locks student marks and transitions MarkSubmission to Submitted (EV-05)
 */
@Injectable()
export class MarkEntryService {
  private readonly logger = new Logger(MarkEntryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly outbox: OutboxService,
    private readonly teacherAssignment: TeacherSubjectAssignmentService,
    private readonly assessmentWeighting: AssessmentWeightingService,
    @Optional() private readonly notifier?: MarksWorkflowNotifierService,
  ) {}

  /**
   * Marks are entered only while the Registrar has the examination open (Active): not before it is opened
   * (Draft) and not after it is completed or closed.
   */
  private assertMarksOpen(exam: { status: string; name?: string | null }, action: 'enter' | 'submit') {
    if (exam.status === 'Active') return;
    if (exam.status === 'Draft') {
      throw Errors.conflict(
        `${exam.name ?? 'This examination'} is not open for marks yet. The Registrar opens it before marks can be ${action === 'enter' ? 'entered' : 'submitted'}.`,
        'EXAM_NOT_OPEN',
      );
    }
    throw Errors.conflict(`Cannot ${action} marks for ${exam.status} examination.`, 'EXAM_NOT_OPEN');
  }

  /** "Abebe Kebede (MAF-0012)" for enrollment ids, in one query, for error messages that name students. */
  private async studentLabels(enrollmentIds: string[]): Promise<Map<string, string>> {
    if (enrollmentIds.length === 0) return new Map();
    const rows = await this.prisma.studentEnrollment.findMany({
      where: { id: { in: enrollmentIds } },
      select: { id: true, student: { select: { studentCode: true, person: { select: { firstName: true, lastName: true } } } } },
    });
    return new Map(
      rows.map((r) => [
        r.id,
        `${[r.student?.person?.firstName, r.student?.person?.lastName].filter(Boolean).join(' ') || 'Student'}${r.student?.studentCode ? ` (${r.student.studentCode})` : ''}`,
      ]),
    );
  }

  private static listNames(names: string[], max = 5, sep = ', ') {
    return names.length <= max ? names.join(sep) : `${names.slice(0, max).join(sep)} and ${names.length - max} more`;
  }

  /**
   * Serialises every write to one mark sheet (examination × section × subject): saves and the submit wait for
   * each other, so a save can never slip in between the submit's lock check and the marks being locked.
   */
  private async lockSheet(tx: any, examinationId: string, sectionId: string, subjectId: string) {
    if (typeof tx?.$executeRaw !== 'function') return;
    const key = `marksheet:${examinationId}:${sectionId}:${subjectId}`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
  }

  /** The newest version of the sheet decides whether marks may change (Draft / ReturnedToTeacher = editable). */
  private async assertSheetEditable(tx: any, examinationId: string, sectionId: string, subjectId: string) {
    const latest = await tx.markSubmission.findFirst({
      where: { examinationId, sectionId, subjectId },
      orderBy: { createdAt: 'desc' },
      select: { status: true },
    });
    if (latest && !['Draft', 'ReturnedToTeacher'].includes(latest.status)) {
      throw Errors.conflict(
        `These marks are ${latest.status === 'Submitted' ? 'with the Department Head' : `already ${latest.status}`} and cannot be changed now.`,
        'MARKS_LOCKED',
      );
    }
  }

  /**
   * Starts loading the examination and the section (with its year's terms) of a mark sheet, so a caller can run
   * them in the same round trip as its own lookups. Results are only used after the caller's checks passed.
   */
  prefetchSheet(dto: { examinationId: string; sectionId: string }) {
    return {
      exam: eager(() => this.prisma.examination.findUnique({ where: { id: dto.examinationId } })),
      section: eager<CourseSection | null>(() =>
        this.prisma.section.findUnique({
          where: { id: dto.sectionId },
          select: {
            id: true,
            academicYearId: true,
            gradeId: true,
            academicYear: { select: { terms: { select: { id: true, name: true, sequenceNo: true, academicYearId: true } } } },
          },
        }),
      ),
    };
  }

  /**
   * Validates that the section belongs to the examination's academic year and grade, and resolves
   * the course semester assessed by the examination's term (null when the term is unmappable).
   */
  private async resolveExamCourseContext(
    exam: { id: string; academicYearId: string; gradeId?: string | null; termId?: string | null },
    sectionId: string,
    loaded: { section: CourseSection | null | Promise<CourseSection | null>; term?: Omit<CourseTerm, 'id'> | null },
  ): Promise<{ semester: AcademicSemester | null }> {
    const section = await loaded.section;
    let term = loaded.term;
    if (term === undefined) {
      term =
        section?.academicYear?.terms?.find((t) => t.id === exam.termId) ??
        (section && exam.termId
          ? await this.prisma.term.findUnique({
              where: { id: exam.termId },
              select: { name: true, sequenceNo: true, academicYearId: true },
            })
          : null);
    }
    if (!section) {
      throw Errors.notFound(`Section ${sectionId} not found.`);
    }
    if (section.academicYearId !== exam.academicYearId) {
      throw Errors.validation('The section does not belong to the examination academic year.');
    }
    if (exam.gradeId && section.gradeId !== exam.gradeId) {
      throw Errors.validation('The section does not belong to the examination grade.');
    }
    if (term && term.academicYearId !== exam.academicYearId) {
      throw Errors.validation('The examination term does not belong to the examination academic year.');
    }
    return { semester: semesterForTerm(term) };
  }

  /** Enrollments eligible for marks: active in the exam year/section and registered in the course (+semester). */
  private courseEligibilityWhere(
    exam: { academicYearId: string },
    sectionId: string,
    subjectId: string,
    semester: AcademicSemester | null,
  ) {
    return {
      academicYearId: exam.academicYearId,
      sectionId,
      status: { in: ['Active', 'Repeating'] },
      // Students admitted in Semester 2 complete Semester 1 at their previous school and never sit MAFED S1 exams.
      ...(semester === 'Semester 1' ? { OR: [{ admissionSemester: null }, { admissionSemester: { lt: 2 } }] } : {}),
      courseRegistrations: {
        some: { subjectId, status: 'Registered', ...(semester ? { semester } : {}) },
      },
    };
  }

  /**
   * The students whose marks belong on this gradebook: active in the examination's year and section and
   * registered in the course for the examination's semester. The same rule the save and submit checks use.
   */
  async gradebookRosterWhere(
    exam: { id: string; academicYearId: string; gradeId?: string | null; termId?: string | null },
    sectionId: string,
    subjectId: string,
    loaded: { section: CourseSection | null; term: Omit<CourseTerm, 'id'> | null },
  ) {
    const { semester } = await this.resolveExamCourseContext(exam, sectionId, loaded);
    return { semester, where: this.courseEligibilityWhere(exam, sectionId, subjectId, semester) };
  }

  /**
   * An open examination whose subject has no assessments yet gets the school's standard set: Test 20 +
   * Assignment 20 + Final Examination 60 = 100, so a teacher can start entering marks without waiting for a
   * set-up step. Only for subjects in the grade's active curriculum; never touches a subject that already has
   * components (custom Test/Assignment splits are kept). Idempotent and safe under concurrent calls.
   */
  async ensurePolicyComponents(
    exam: { id: string; status: string; academicYearId: string; gradeId: string; requiredAssessments?: string | null },
    subjectId: string,
    userId: string,
  ): Promise<boolean> {
    if (exam.status !== 'Active' || typeof (this.prisma as any).$transaction !== 'function') return false;
    const inCurriculum = await this.prisma.curriculum.findFirst({
      where: { academicYearId: exam.academicYearId, gradeId: exam.gradeId, subjectId, isActive: true, subject: { isActive: true } },
      select: { id: true },
    });
    if (!inCurriculum) return false;
    return await this.prisma.$transaction(async (tx) => {
      const key = `components:${exam.id}:${subjectId}`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
      const existing = await tx.assessmentComponent.count({ where: { examinationId: exam.id, subjectId } });
      if (existing > 0) return false;
      // The examination's assessments (established default: Test 20 + Assignment 20 + Final Examination 60).
      const preset = presetComponents(examAssessments(exam.requiredAssessments));
      await tx.assessmentComponent.createMany({
        data: preset.map((c) => ({ examinationId: exam.id, subjectId, name: c.name, maxScore: c.maxScore, weightPercent: c.maxScore })),
      });
      await this.audit.log(
        {
          actorUserId: userId,
          action: 'ASSESSMENT_PRESET_APPLIED',
          entityType: 'Examination',
          entityId: exam.id,
          details: { subjectId, components: preset.map((c) => `${c.name} ${c.maxScore}`), reason: 'Standard set created when the gradebook was opened' },
        },
        tx,
      );
      return true;
    });
  }

  /**
   * Save draft marks for a component (TC-032, TC-034)
   */
  async saveDraftMarks(dto: SaveDraftMarksDto, userId: string, sheet: PrefetchedSheet = this.prefetchSheet(dto)) {
    const component$ = eager(() =>
      this.prisma.assessmentComponent.findUnique({
        where: { id: dto.assessmentComponentId },
      }),
    );
    const windows$ = eager(() => loadEntryWindows(this.prisma, [dto.examinationId]));
    const exam = await sheet.exam;

    if (!exam) {
      throw Errors.notFound(`Examination ${dto.examinationId} not found.`);
    }

    this.assertMarksOpen(exam, 'enter');

    // The remaining reads run together; each one is judged below in the order the checks are made.
    const context$ = eager(() => this.resolveExamCourseContext(exam, dto.sectionId, sheet));
    const eligible$ = eager(async () =>
      this.prisma.studentEnrollment.findMany({
        where: {
          id: { in: Array.from(new Set(dto.scores.map((s) => s.studentEnrollmentId))) },
          ...this.courseEligibilityWhere(exam, dto.sectionId, dto.subjectId, (await context$).semester),
        },
        select: { id: true },
      }),
    );

    // Verify teacher assignment (BR-017)
    const isAssigned = await this.teacherAssignment.isTeacherAssigned(
      dto.employeeId,
      dto.sectionId,
      dto.subjectId,
      exam.academicYearId,
    );

    if (!isAssigned) {
      throw Errors.forbidden('You are not assigned to teach this subject in this section.');
    }

    const component = await component$;

    if (!component) {
      throw Errors.notFound(`Assessment component ${dto.assessmentComponentId} not found.`);
    }

    if (
      component.examinationId !== dto.examinationId ||
      component.subjectId !== dto.subjectId
    ) {
      throw Errors.validation('Assessment component does not match specified examination or subject.');
    }

    const maxScore = Number(component.maxScore);

    // Validate raw scores against maxScore (TC-034)
    if (!Array.isArray(dto.scores)) throw Errors.validation('scores must be a list of student marks.');
    for (const scoreEntry of dto.scores) {
      const v = Number(scoreEntry?.rawScore);
      if (scoreEntry?.rawScore === null || scoreEntry?.rawScore === undefined || String(scoreEntry.rawScore).trim() === '' || !Number.isFinite(v) || v < 0 || v > maxScore) {
        throw Errors.validation(
          `Raw score ${scoreEntry.rawScore} for enrollment ${scoreEntry.studentEnrollmentId} is out of range. Must be between 0 and ${maxScore}.`,
        );
      }
    }

    // Integrity: the section must belong to the exam's year/grade, and marks may only be recorded
    // for students actively enrolled in this section for that year AND registered in this course
    // for the semester the examination term assesses (BR-017 / course enrollment).
    const { semester } = await context$;
    const enrollmentIds = Array.from(new Set(dto.scores.map((s) => s.studentEnrollmentId)));
    if (enrollmentIds.length !== dto.scores.length) {
      throw Errors.validation('Each student may appear only once per mark entry submission.');
    }
    if (enrollmentIds.length > 0) {
      const eligible = await eligible$;
      const eligibleSet = new Set(eligible.map((e) => e.id));
      const rejected = enrollmentIds.filter((id) => !eligibleSet.has(id));
      if (rejected.length > 0) {
        throw Errors.forbidden(
          `${rejected.length} student enrollment(s) are not registered in this course${semester ? ` for ${semester}` : ''} for the assigned section and academic year.`,
          'STUDENT_NOT_ENROLLED_IN_COURSE',
        );
      }
    }

    // The Registrar's mark-entry period for this assessment type (Test / Assignment / Final) must be open now.
    assertComponentOpen(component.name, (await windows$).get(exam.id));

    return await this.prisma.$transaction(async (tx) => {
      await this.lockSheet(tx, dto.examinationId, dto.sectionId, dto.subjectId);
      await this.assertSheetEditable(tx, dto.examinationId, dto.sectionId, dto.subjectId);
      let savedMarks: any[] = [];

      if (dto.scores.length > 0 && typeof (tx as any).$queryRaw === 'function') {
        const enrIds = dto.scores.map((s) => s.studentEnrollmentId);
        const rawScores = dto.scores.map((s) => Number(s.rawScore));
        savedMarks = await (tx as any).$queryRaw`
          INSERT INTO student_mark (id, assessment_component_id, student_enrollment_id, raw_score, entered_by_user_id, status, updated_at)
          SELECT
            gen_random_uuid(),
            ${dto.assessmentComponentId}::uuid,
            u.enr_id::uuid,
            u.raw_score::numeric(6,2),
            ${userId}::uuid,
            'Draft',
            NOW()
          FROM UNNEST(${enrIds}::text[], ${rawScores}::double precision[]) AS u(enr_id, raw_score)
          ON CONFLICT (assessment_component_id, student_enrollment_id)
          DO UPDATE SET
            raw_score = EXCLUDED.raw_score,
            entered_by_user_id = EXCLUDED.entered_by_user_id,
            status = 'Draft',
            updated_at = NOW()
          WHERE student_mark.status = 'Draft'
          RETURNING
            id,
            assessment_component_id AS "assessmentComponentId",
            student_enrollment_id AS "studentEnrollmentId",
            raw_score AS "rawScore",
            entered_by_user_id AS "enteredByUserId",
            status,
            updated_at AS "updatedAt"`;
      } else {
        savedMarks = await Promise.all(
          dto.scores.map((entry) =>
            tx.studentMark.upsert({
              where: {
                assessmentComponentId_studentEnrollmentId: {
                  assessmentComponentId: dto.assessmentComponentId,
                  studentEnrollmentId: entry.studentEnrollmentId,
                },
              },
              update: {
                rawScore: new Prisma.Decimal(entry.rawScore),
                enteredByUserId: userId,
                status: 'Draft',
              },
              create: {
                assessmentComponentId: dto.assessmentComponentId,
                studentEnrollmentId: entry.studentEnrollmentId,
                rawScore: new Prisma.Decimal(entry.rawScore),
                enteredByUserId: userId,
                status: 'Draft',
              },
            }),
          ),
        );
      }

      await this.audit.log(
        {
          actorUserId: userId,
          action: 'DRAFT_MARKS_SAVED',
          entityType: 'AssessmentComponent',
          entityId: dto.assessmentComponentId,
          details: {
            examinationId: dto.examinationId,
            sectionId: dto.sectionId,
            subjectId: dto.subjectId,
            studentCount: savedMarks.length,
          },
        },
        tx,
      );

      return {
        count: savedMarks.length,
        componentId: dto.assessmentComponentId,
        marks: savedMarks,
      };
    });
  }

  /**
   * Saves the whole gradebook of one class and subject at once: every component, every student. A blank cell
   * (null) is "not entered": it clears a draft mark instead of recording 0. All cells are validated first and
   * the errors name the students; nothing is saved unless every cell is valid. One transaction.
   */
  async saveDraftMarksBulk(dto: SaveAllDraftMarksDto, userId: string, prefetched?: PrefetchedSheet) {
    const entries = Array.isArray(dto.entries) ? dto.entries : [];
    if (entries.length === 0) throw Errors.validation('There are no marks to save.');
    if (entries.length > 5000) throw Errors.validation('Too many marks in one save.');

    const sheet = prefetched ?? this.prefetchSheet(dto);
    const components$ = eager(() =>
      this.prisma.assessmentComponent.findMany({
        where: { examinationId: dto.examinationId, subjectId: dto.subjectId },
        select: { id: true, name: true, maxScore: true },
      }),
    );
    const windows$ = eager(() => loadEntryWindows(this.prisma, [dto.examinationId]));
    const editable$ = eager(() => this.assertSheetEditable(this.prisma, dto.examinationId, dto.sectionId, dto.subjectId));
    const exam = await sheet.exam;
    if (!exam) throw Errors.notFound('Examination not found.');
    this.assertMarksOpen(exam, 'enter');

    // The remaining reads run together; each one is judged below in the order the checks are made.
    const context$ = eager(() => this.resolveExamCourseContext(exam, dto.sectionId, sheet));
    const enrollmentIds = [...new Set(entries.map((e) => e?.studentEnrollmentId))];
    const eligible$ = eager(async () =>
      this.prisma.studentEnrollment.findMany({
        where: {
          id: { in: enrollmentIds },
          ...this.courseEligibilityWhere(exam, dto.sectionId, dto.subjectId, (await context$).semester),
        },
        select: { id: true },
      }),
    );
    const sentComponentIds = [...new Set(entries.map((e) => e?.assessmentComponentId))];
    const stored$ = eager(() =>
      this.prisma.studentMark.findMany({
        where: { assessmentComponentId: { in: sentComponentIds }, studentEnrollmentId: { in: enrollmentIds } },
        select: { assessmentComponentId: true, studentEnrollmentId: true, rawScore: true },
        take: sentComponentIds.length * enrollmentIds.length,
      }),
    );
    const [isAssigned, components, { semester }] = await Promise.all([
      this.teacherAssignment.isTeacherAssigned(dto.employeeId, dto.sectionId, dto.subjectId, exam.academicYearId),
      components$,
      context$,
    ]);
    if (!isAssigned) throw Errors.forbidden('You are not assigned to teach this subject in this section.');
    // Fails fast before validation; re-checked under the sheet lock inside the transaction.
    await editable$;
    const componentById = new Map(components.map((c) => [c.id, { name: c.name, max: Number(c.maxScore) }]));

    // Every cell once, for a component of this examination and subject, within 0..max (half marks allowed).
    const seen = new Set<string>();
    const outOfRange: Array<{ enrollmentId: string; component: string; max: number; value: number }> = [];
    for (const e of entries) {
      const comp = componentById.get(e.assessmentComponentId);
      if (!comp) throw Errors.validation('A mark was sent for an assessment that is not set up for this subject and examination.');
      const key = `${e.studentEnrollmentId}:${e.assessmentComponentId}`;
      if (seen.has(key)) throw Errors.validation('Each student may have only one mark per assessment.');
      seen.add(key);
      if (e.rawScore === null || e.rawScore === undefined) continue;
      const v = Number(e.rawScore);
      if (!Number.isFinite(v) || v < 0 || v > comp.max) {
        outOfRange.push({ enrollmentId: e.studentEnrollmentId, component: comp.name, max: comp.max, value: v });
      }
    }

    const eligible = await eligible$;
    const eligibleSet = new Set(eligible.map((e) => e.id));
    const notRegistered = enrollmentIds.filter((id) => !eligibleSet.has(id));

    if (outOfRange.length > 0 || notRegistered.length > 0) {
      const labels = await this.studentLabels([...new Set([...outOfRange.map((o) => o.enrollmentId), ...notRegistered])]);
      if (notRegistered.length > 0) {
        throw Errors.forbidden(
          `Not registered in this course${semester ? ` for ${semester}` : ''} in this section: ${MarkEntryService.listNames(notRegistered.map((id) => labels.get(id) ?? 'a student'))}. Nothing was saved.`,
          'STUDENT_NOT_ENROLLED_IN_COURSE',
        );
      }
      throw Errors.validation(
        `Marks out of range: ${MarkEntryService.listNames(outOfRange.map((o) => `${labels.get(o.enrollmentId) ?? 'a student'} — ${o.component} ${o.value} (max ${o.max})`), 5, '; ')}. Nothing was saved.`,
        undefined,
        'MARK_OUT_OF_RANGE',
      );
    }

    // Mark-entry periods: cells of an assessment type whose period is not open may be sent back unchanged (the
    // grid always sends every column) but never changed. A changed cell there rejects the whole save.
    const windows = (await windows$).get(exam.id);
    const now = new Date();
    const closedComponents = new Map<string, string>();
    for (const c of components) {
      const category = entryCategory(c.name);
      const reason = category ? closedReason(category, windows?.get(category), now) : `"${c.name}" has no mark-entry period.`;
      if (reason) closedComponents.set(c.id, reason);
    }
    let writable = entries;
    if (closedComponents.size > 0) {
      const closedEntries = entries.filter((e) => closedComponents.has(e.assessmentComponentId));
      if (closedEntries.length > 0) {
        const stored = await stored$;
        const storedValue = new Map(stored.map((m) => [`${m.studentEnrollmentId}:${m.assessmentComponentId}`, Number(m.rawScore)]));
        const changed = closedEntries.find((e) => {
          const before = storedValue.get(`${e.studentEnrollmentId}:${e.assessmentComponentId}`);
          const after = e.rawScore === null || e.rawScore === undefined ? undefined : Number(e.rawScore);
          return before !== after;
        });
        if (changed) {
          throw Errors.conflict(`${closedComponents.get(changed.assessmentComponentId)} Nothing was saved.`, 'MARK_ENTRY_CLOSED');
        }
      }
      writable = entries.filter((e) => !closedComponents.has(e.assessmentComponentId));
      if (writable.length === 0) {
        throw Errors.conflict([...new Set(closedComponents.values())].join(' '), 'MARK_ENTRY_CLOSED');
      }
    }

    const toSave = writable.filter((e) => e.rawScore !== null && e.rawScore !== undefined);
    const toClear = writable.filter((e) => e.rawScore === null || e.rawScore === undefined);
    return await this.prisma.$transaction(async (tx) => {
      await this.lockSheet(tx, dto.examinationId, dto.sectionId, dto.subjectId);
      await this.assertSheetEditable(tx, dto.examinationId, dto.sectionId, dto.subjectId);
      let saved = 0;
      let cleared = 0;
      if (toSave.length > 0) {
        saved = await tx.$executeRaw`
          INSERT INTO student_mark (id, assessment_component_id, student_enrollment_id, raw_score, entered_by_user_id, status, updated_at)
          SELECT gen_random_uuid(), u.comp_id::uuid, u.enr_id::uuid, u.raw_score::numeric(6,2), ${userId}::uuid, 'Draft', NOW()
          FROM UNNEST(
            ${toSave.map((e) => e.assessmentComponentId)}::text[],
            ${toSave.map((e) => e.studentEnrollmentId)}::text[],
            ${toSave.map((e) => Number(e.rawScore))}::double precision[]
          ) AS u(comp_id, enr_id, raw_score)
          ON CONFLICT (assessment_component_id, student_enrollment_id)
          DO UPDATE SET raw_score = EXCLUDED.raw_score, entered_by_user_id = EXCLUDED.entered_by_user_id, status = 'Draft', updated_at = NOW()
          WHERE student_mark.status = 'Draft'`;
      }
      if (toClear.length > 0) {
        // Only draft marks are cleared; a mark locked in a submission is never touched here.
        cleared = await tx.$executeRaw`
          DELETE FROM student_mark m
          USING UNNEST(${toClear.map((e) => e.assessmentComponentId)}::text[], ${toClear.map((e) => e.studentEnrollmentId)}::text[]) AS u(comp_id, enr_id)
          WHERE m.assessment_component_id = u.comp_id::uuid AND m.student_enrollment_id = u.enr_id::uuid AND m.status = 'Draft'`;
      }
      await this.audit.log(
        {
          actorUserId: userId,
          action: 'DRAFT_MARKS_SAVED',
          entityType: 'MarkSheet',
          entityId: dto.examinationId,
          details: { examinationId: dto.examinationId, sectionId: dto.sectionId, subjectId: dto.subjectId, saved, cleared, components: components.length },
        },
        tx,
      );
      return { saved, cleared, students: enrollmentIds.length };
    });
  }

  /**
   * Submit marks for Department Head review (WF-07, EV-05)
   */
  async submitMarksForReview(dto: SubmitMarksForReviewDto, userId: string, sheet: PrefetchedSheet = this.prefetchSheet(dto)) {
    // Fetch all components for this exam/subject
    const components$ = eager(() =>
      this.prisma.assessmentComponent.findMany({
        where: { examinationId: dto.examinationId, subjectId: dto.subjectId },
      }),
    );
    const exam = await sheet.exam;

    if (!exam) {
      throw Errors.notFound(`Examination ${dto.examinationId} not found.`);
    }

    this.assertMarksOpen(exam, 'submit');

    // The remaining reads run together; each one is judged below in the order the checks are made.
    const isAssigned$ = eager(() =>
      this.teacherAssignment.isTeacherAssigned(dto.employeeId, dto.sectionId, dto.subjectId, exam.academicYearId),
    );
    // Students registered in this course (and semester) for the exam year in this section
    const enrollments$ = eager(async () => {
      const { semester } = await this.resolveExamCourseContext(exam, dto.sectionId, sheet);
      return this.prisma.studentEnrollment.findMany({
        where: this.courseEligibilityWhere(exam, dto.sectionId, dto.subjectId, semester),
        select: { id: true },
      });
    });

    // The course must be set up as Test + Assignment + Final Examination = 100 marks (BR-004).
    const weightingCheck = await this.assessmentWeighting.validateSubjectWeighting(
      dto.examinationId,
      dto.subjectId,
    );

    if (!weightingCheck.isValid) {
      throw Errors.validation(weightingCheck.problem ?? 'The assessment components of this subject do not total 100 marks.', undefined, 'ASSESSMENT_STRUCTURE_INCOMPLETE');
    }

    // Verify teacher assignment (BR-017)
    const isAssigned = await isAssigned$;

    if (!isAssigned) {
      throw Errors.forbidden('Only the assigned subject teacher can submit marks for review.');
    }

    const enrollments = await enrollments$;

    if (enrollments.length === 0) {
      throw Errors.validation('No active students are registered in this course for the section.');
    }

    const components = await components$;

    if (components.length === 0) {
      throw Errors.validation('No assessment components are configured for this subject and examination.');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      await this.lockSheet(tx, dto.examinationId, dto.sectionId, dto.subjectId);
      // Find latest MarkSubmission (ordered newest first to preserve version history across returns)
      const latestSubmission = await tx.markSubmission.findFirst({
        where: {
          examinationId: dto.examinationId,
          sectionId: dto.sectionId,
          subjectId: dto.subjectId,
        },
        orderBy: { createdAt: 'desc' },
      });

      if (latestSubmission && !['Draft', 'ReturnedToTeacher'].includes(latestSubmission.status)) {
        throw Errors.conflict(`Marks already submitted with status: ${latestSubmission.status}`);
      }

      let submission: any;
      if (!latestSubmission || latestSubmission.status === 'ReturnedToTeacher') {
        // Preserve returned submission snapshot & approvals immutably by creating a new version
        submission = await tx.markSubmission.create({
          data: {
            examinationId: dto.examinationId,
            sectionId: dto.sectionId,
            subjectId: dto.subjectId,
            submittedByUserId: userId,
            status: 'Submitted',
            submittedAt: new Date(),
          },
        });
      } else {
        if (typeof (tx as any).markSubmissionLine?.deleteMany === 'function') {
          await (tx as any).markSubmissionLine.deleteMany({
            where: { markSubmissionId: latestSubmission.id },
          });
        }
        submission = await tx.markSubmission.update({
          where: { id: latestSubmission.id },
          data: {
            status: 'Submitted',
            submittedByUserId: userId,
            submittedAt: new Date(),
          },
        });
      }

      // One query for every mark of this exam/subject/section (was one query per student × component)
      const allMarks = await tx.studentMark.findMany({
        where: {
          assessmentComponentId: { in: components.map((c) => c.id) },
          studentEnrollmentId: { in: enrollments.map((e) => e.id) },
        },
      });
      const markByKey = new Map(
        allMarks.map((m) => [`${m.studentEnrollmentId}:${m.assessmentComponentId}`, m]),
      );

      // Calculate weighted score per student and generate lines
      const lineInputs: Array<{
        markSubmissionId: string;
        studentEnrollmentId: string;
        totalWeightedScore: Prisma.Decimal;
        componentBreakdown: Record<string, any>;
      }> = [];
      const lockedMarkIds: string[] = [];
      const missingByEnrollment = new Map<string, string[]>();
      for (const enrollment of enrollments) {
        const { total, missing, breakdown } = weightedCourseTotal(components, (componentId) => {
          const mark = markByKey.get(`${enrollment.id}:${componentId}`);
          if (mark) lockedMarkIds.push(mark.id);
          return mark ? Number(mark.rawScore) : null;
        });
        if (missing.length > 0 || total === null) {
          missingByEnrollment.set(enrollment.id, missing);
          continue;
        }
        lineInputs.push({
          markSubmissionId: submission.id,
          studentEnrollmentId: enrollment.id,
          totalWeightedScore: new Prisma.Decimal(total),
          componentBreakdown: breakdown,
        });
      }

      if (missingByEnrollment.size > 0) {
        // Every student and every missing component at once, by name, so the teacher can fix them in one pass.
        const labels = await this.studentLabels([...missingByEnrollment.keys()]);
        const items = [...missingByEnrollment.entries()].map(([id, comps]) => `${labels.get(id) ?? 'A student'}: ${comps.join(', ')}`);
        throw Errors.validation(
          `Marks are missing for ${missingByEnrollment.size} student${missingByEnrollment.size === 1 ? '' : 's'}: ${MarkEntryService.listNames(items, 8, '; ')}.`,
          undefined,
          'MARKS_MISSING',
        );
      }

      let submissionLines: any[] = [];
      if (lineInputs.length > 0) {
        if (typeof tx.$executeRaw === 'function') {
          await deferredWrite(tx, Prisma.sql`
            INSERT INTO mark_submission_line (id, mark_submission_id, student_enrollment_id, total_weighted_score, component_breakdown_json)
            SELECT gen_random_uuid(), ${submission.id}::uuid, u.enrollment_id::uuid, u.total::numeric(6,2), u.breakdown::jsonb
            FROM UNNEST(
              ${lineInputs.map((l) => l.studentEnrollmentId)}::text[],
              ${lineInputs.map((l) => l.totalWeightedScore.toString())}::text[],
              ${lineInputs.map((l) => JSON.stringify(l.componentBreakdown))}::text[]
            ) AS u(enrollment_id, total, breakdown)`);
          submissionLines = lineInputs;
        } else if (typeof (tx.markSubmissionLine as any).createMany === 'function') {
          await (tx.markSubmissionLine as any).createMany({ data: lineInputs });
          submissionLines = lineInputs;
        } else {
          submissionLines = await Promise.all(
            lineInputs.map((data) => tx.markSubmissionLine.create({ data })),
          );
        }
      }

      // Lock all submitted student marks in one statement
      if (lockedMarkIds.length > 0 && typeof tx.$executeRaw === 'function') {
        await deferredWrite(tx, Prisma.sql`
          UPDATE student_mark SET status = 'LockedInSubmission', updated_at = NOW()
          WHERE id = ANY(${lockedMarkIds}::uuid[])`);
      } else if (lockedMarkIds.length > 0) {
        await tx.studentMark.updateMany({
          where: { id: { in: lockedMarkIds } },
          data: { status: 'LockedInSubmission' },
        });
      }

      // Emit Outbox Event EV-05: marks.submitted
      await this.outbox.emit(
        {
          eventType: OutboxEventType.EV_05A_MARKS_SUBMITTED,
          aggregateType: 'mark_submission',
          aggregateId: submission.id,
          payload: {
            markSubmissionId: submission.id,
            examinationId: dto.examinationId,
            sectionId: dto.sectionId,
            subjectId: dto.subjectId,
            studentCount: submissionLines.length,
            submittedByUserId: userId,
          },
        },
        tx,
      );

      await this.audit.log(
        {
          actorUserId: userId,
          action: 'MARKS_SUBMITTED_FOR_REVIEW',
          entityType: 'MarkSubmission',
          entityId: submission.id,
          details: {
            studentCount: submissionLines.length,
          },
        },
        tx,
      );

      this.logger.log(`Marks submitted for review: submission ${submission.id} (${submissionLines.length} students)`);

      return {
        submission,
        totalLines: submissionLines.length,
      };
    });
    // Best effort by design (the notifier never fails the decision): the teacher does not wait for it.
    void eager(() => this.notifier?.notifyStep(result.submission.id, 'Submitted'));
    bumpSyncEpoch('academics');
    bumpSyncEpoch('results');
    return result;
  }
}
