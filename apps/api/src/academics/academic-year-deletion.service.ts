import { Injectable, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ActorCode, Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { bumpSyncEpoch } from '../common/sync-epoch.js';

type Link = 'year' | 'enrollment' | 'section' | 'term' | 'assignment';

/** Real school work. One such record is enough to keep the year. [table, column, link, what the Registrar reads] */
export const KEEPS_THE_YEAR: ReadonlyArray<readonly [string, string, Link, string]> = [
  ['student_mark', 'student_enrollment_id', 'enrollment', 'marks'],
  ['mark_submission_line', 'student_enrollment_id', 'enrollment', 'submitted marks'],
  ['mark_submission', 'section_id', 'section', 'mark submissions'],
  ['published_result', 'student_enrollment_id', 'enrollment', 'published results'],
  ['result_publication', 'section_id', 'section', 'result publications'],
  ['result_complaint', 'student_enrollment_id', 'enrollment', 'result complaints'],
  ['result_complaint', 'section_id', 'section', 'result complaints'],
  ['correction_request', 'student_enrollment_id', 'enrollment', 'mark corrections'],
  ['examination', 'academic_year_id', 'year', 'examinations'],
  ['examination', 'term_id', 'term', 'examinations'],
  ['annual_academic_decision', 'academic_year_id', 'year', 'annual results'],
  ['annual_academic_decision', 'student_enrollment_id', 'enrollment', 'annual results'],
  ['annual_academic_decision', 'section_id', 'section', 'annual results'],
  ['supplementary_exam_record', 'academic_year_id', 'year', 'supplementary exams'],
  ['supplementary_exam_record', 'student_enrollment_id', 'enrollment', 'supplementary exams'],
  ['attendance_record', 'student_enrollment_id', 'enrollment', 'attendance records'],
  ['attendance_record', 'section_id', 'section', 'attendance records'],
  ['invoice', 'student_enrollment_id', 'enrollment', 'invoices'],
  ['fee_version', 'academic_year_id', 'year', 'fee plans'],
  ['digital_id_card', 'student_enrollment_id', 'enrollment', 'student ID cards'],
  ['admission_campaign', 'academic_year_id', 'year', 'admission campaigns'],
  ['returning_reenrollment_case', 'academic_year_id', 'year', 're-enrollment cases'],
  ['student_status_case', 'enrollment_id', 'enrollment', 'leaving or graduation cases'],
  ['student_transfer_request', 'enrollment_id', 'enrollment', 'transfer requests'],
  ['student_withdrawal', 'academic_year_id', 'year', 'withdrawals'],
  ['student_withdrawal', 'enrollment_id', 'enrollment', 'withdrawals'],
  ['student_academic_record', 'academic_year_id', 'year', 'academic records'],
  ['student_academic_record', 'section_id', 'section', 'academic records'],
  ['academic_probation_case', 'academic_year_id', 'year', 'probation cases'],
  ['academic_probation_case', 'student_enrollment_id', 'enrollment', 'probation cases'],
  ['disciplinary_case', 'academic_year_id', 'year', 'disciplinary cases'],
  ['assignment', 'term_id', 'term', 'student assignments'],
  ['assignment', 'teacher_assignment_id', 'assignment', 'student assignments'],
  ['assignment_submission', 'student_enrollment_id', 'enrollment', 'assignment submissions'],
  ['lesson_plan', 'term_id', 'term', 'lesson plans'],
  ['lesson_plan', 'teacher_assignment_id', 'assignment', 'lesson plans'],
  ['teaching_material', 'teacher_assignment_id', 'assignment', 'teaching materials'],
  ['teacher_pastoral_note', 'student_enrollment_id', 'enrollment', 'teacher notes'],
  ['transport_information', 'student_enrollment_id', 'enrollment', 'transport records'],
  ['house_record', 'section_id', 'section', 'house records'],
  ['appointment', 'section_id', 'section', 'staff appointments'],
];

/** Preparation of the year, deleted with it. */
export const GOES_WITH_THE_YEAR: ReadonlyArray<readonly [string, string]> = [
  ['academic_result_register', 'academic_year_id'],
  ['calendar_event', 'academic_year_id'],
  ['course_registration', 'academic_year_id'],
  ['course_registration', 'section_id'],
  ['course_registration', 'student_enrollment_id'],
  ['curriculum', 'academic_year_id'],
  ['curriculum', 'section_id'],
  ['section', 'academic_year_id'],
  ['stream_preference', 'target_academic_year_id'],
  ['student_enrollment', 'academic_year_id'],
  ['student_enrollment', 'section_id'],
  ['teacher_assignment', 'academic_year_id'],
  ['teacher_assignment', 'section_id'],
  ['term', 'academic_year_id'],
  ['timetable', 'academic_year_id'],
  ['timetable', 'term_id'],
  ['timetable_slot', 'section_id'],
];

interface ReturningStudent {
  enrollmentId: string;
  status: string;
  studentCode: string;
  studentName: string;
  gradeName: string;
  decisionId: string | null;
  repeated: boolean;
  previousEnrollmentId: string | null;
  previousStatus: string | null;
  previousGrade: string | null;
  previousYear: string | null;
  previousWasRepeating: boolean;
}

/**
 * Deletes an academic year that has not begun. Students promoted into it go back to the grade they came from, as if
 * the promotion had never been confirmed; no student, mark, result or payment is ever deleted.
 */
@Injectable()
export class AcademicYearDeletionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  /** What a deletion would do, or why it is refused. */
  preview(id: string) {
    return this.prisma.$transaction((tx) => this.inspect(tx, id), { timeout: 20_000 });
  }

  async delete(id: string, expectedStudents: unknown, actorUserId: string) {
    const done = await this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET LOCAL lock_timeout = '8s'`;
        // These tables have no database link to the year or the enrollment, so nothing else stops a record being
        // added while the year goes away.
        await tx.$executeRaw`LOCK TABLE invoice, fee_version, examination IN SHARE MODE`;
        await tx.$queryRaw`SELECT id::text FROM academic_year WHERE id = ${id}::uuid FOR UPDATE`;
        // Every enrollment holds on to its register, so no student can enter the year from here on.
        await tx.$queryRaw`SELECT id::text FROM academic_result_register WHERE academic_year_id = ${id}::uuid FOR UPDATE`;
        await tx.$queryRaw`SELECT id::text FROM student_enrollment WHERE academic_year_id = ${id}::uuid FOR UPDATE`;

        const plan = await this.inspect(tx, id);
        if (plan.reasons.length) throw Errors.conflict(plan.reasons.join(' '), 'ACADEMIC_YEAR_NOT_DELETABLE');
        if (Number(expectedStudents) !== plan.students.length) {
          throw Errors.conflict('The students of this year have just changed. Open Delete again and check the list.', 'ACADEMIC_YEAR_CHANGED');
        }

        for (const repeated of [false, true]) {
          const ids = plan.moves.filter((m) => m.repeated === repeated).map((m) => m.decisionId!);
          if (!ids.length) continue;
          await tx.annualAcademicDecision.updateMany({
            where: { id: { in: ids } },
            data: {
              status: repeated ? 'Failed' : 'Passed',
              progressionStatus: repeated ? 'EligibleForRepeating' : 'EligibleForPromotion',
              progressionEnrollmentId: null,
              targetAcademicYearId: null,
              targetGradeId: null,
              targetSectionId: null,
              progressedByUserId: null,
              progressedAt: null,
              progressionNotes: null,
            },
          });
        }
        for (const wasRepeating of [false, true]) {
          const ids = plan.moves.filter((m) => m.previousWasRepeating === wasRepeating).map((m) => m.previousEnrollmentId!);
          if (ids.length) await tx.studentEnrollment.updateMany({ where: { id: { in: ids } }, data: { status: wasRepeating ? 'Repeating' : 'Active' } });
        }

        await tx.studentEnrollment.deleteMany({ where: { academicYearId: id } });
        await tx.streamPreference.deleteMany({ where: { targetAcademicYearId: id } });
        await tx.timetable.deleteMany({ where: { academicYearId: id } });
        await tx.teacherAssignment.deleteMany({ where: { academicYearId: id } });
        await tx.calendarEvent.deleteMany({ where: { academicYearId: id } });
        await tx.academicResultRegister.deleteMany({ where: { academicYearId: id } });
        await tx.curriculum.deleteMany({ where: { academicYearId: id } });
        await tx.section.deleteMany({ where: { academicYearId: id } });
        await tx.term.deleteMany({ where: { academicYearId: id } });
        await tx.academicYear.delete({ where: { id } });

        const { moves, ...summary } = plan;
        await this.audit.log(
          {
            entityType: 'AcademicYear',
            entityId: id,
            action: 'DELETE',
            actorCode: ActorCode.ACT_04,
            actorUserId,
            beforeState: { ...summary.year, sections: summary.sections, courses: summary.courses },
            afterState: {
              studentsReturned: moves.map((m) => ({ studentCode: m.studentCode, decisionId: m.decisionId, enrollmentId: m.previousEnrollmentId })),
            },
          },
          tx,
        );
        return summary;
      },
      { timeout: 60_000 },
    );

    for (const domain of ['academics', 'registrar', 'students', 'parents', 'results'] as const) {
      bumpSyncEpoch(domain);
      this.realtime?.publish({ domain, action: 'ACADEMIC_YEAR_DELETED' });
    }
    return { deleted: done.year.name, students: done.students };
  }

  private async inspect(tx: Prisma.TransactionClient, id: string) {
    const year = await tx.academicYear.findUnique({
      where: { id },
      select: { id: true, code: true, name: true, startDate: true, endDate: true, status: true, isCurrent: true },
    });
    if (!year) throw Errors.notFound('This academic year no longer exists.');

    const moves = await tx.$queryRaw<ReturningStudent[]>`
      SELECT e.id::text AS "enrollmentId", e.status, s.student_code AS "studentCode",
             concat_ws(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name) AS "studentName", g.name AS "gradeName",
             d.id::text AS "decisionId", COALESCE(d.status = 'Repeating', false) AS repeated,
             pe.id::text AS "previousEnrollmentId", pe.status AS "previousStatus", pg.name AS "previousGrade", py.name AS "previousYear",
             EXISTS (SELECT 1 FROM annual_academic_decision o WHERE o.progression_enrollment_id = pe.id AND o.status = 'Repeating') AS "previousWasRepeating"
      FROM student_enrollment e
      JOIN student s ON s.id = e.student_id
      JOIN person p ON p.id = s.person_id
      JOIN grade g ON g.id = e.grade_id
      LEFT JOIN annual_academic_decision d ON d.progression_enrollment_id = e.id
      LEFT JOIN student_enrollment pe ON pe.id = d.student_enrollment_id
      LEFT JOIN grade pg ON pg.id = pe.grade_id
      LEFT JOIN academic_year py ON py.id = pe.academic_year_id
      WHERE e.academic_year_id = ${id}::uuid
      ORDER BY s.student_code`;

    const scope: Record<Link, Prisma.Sql> = {
      year: Prisma.sql`SELECT ${id}::uuid`,
      enrollment: Prisma.sql`SELECT id FROM student_enrollment WHERE academic_year_id = ${id}::uuid`,
      section: Prisma.sql`SELECT id FROM section WHERE academic_year_id = ${id}::uuid`,
      term: Prisma.sql`SELECT id FROM term WHERE academic_year_id = ${id}::uuid`,
      assignment: Prisma.sql`SELECT id FROM teacher_assignment WHERE academic_year_id = ${id}::uuid`,
    };
    const found = await tx.$queryRaw<Array<{ what: string; n: number }>>(
      Prisma.join(
        KEEPS_THE_YEAR.map(([table, column, link, what]) =>
          Prisma.sql`SELECT ${what}::text AS what, count(*)::int AS n FROM ${Prisma.raw(`"${table}"`)} WHERE ${Prisma.raw(`"${column}"`)} IN (${scope[link]})`),
        ' UNION ALL ',
      ),
    );
    // The same record can be found by two routes: the larger count is the real one.
    const used = new Map<string, number>();
    for (const f of found) if (f.n > 0) used.set(f.what, Math.max(used.get(f.what) ?? 0, f.n));

    const reasons: string[] = [];
    // The school's day, not the server's.
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Addis_Ababa' }).format(new Date());
    if (year.startDate.toISOString().slice(0, 10) <= today) {
      reasons.push(`${year.name} has already begun. Only a future academic year can be deleted.`);
    }
    if (year.isCurrent) reasons.push(`${year.name} is the current year. Set another year as current first.`);
    if (used.size) {
      reasons.push(`${year.name} already holds real school work: ${[...used].map(([what, n]) => `${n} ${what}`).join(', ')}.`);
    }
    const names = (list: ReturningStudent[]) => list.slice(0, 5).map((m) => m.studentCode).join(', ') + (list.length > 5 ? ` and ${list.length - 5} more` : '');
    const noWayBack = moves.filter((m) => !m.decisionId);
    if (noWayBack.length) reasons.push(`These students were registered directly into ${year.name} and have no earlier year here to go back to: ${names(noWayBack)}.`);
    const changed = moves.filter((m) => m.decisionId && (!['Active', 'Repeating'].includes(m.status) || m.previousStatus !== 'Completed'));
    if (changed.length) reasons.push(`The registration of these students changed after their promotion: ${names(changed)}.`);

    const [sections, courses] = await Promise.all([
      tx.section.count({ where: { academicYearId: id } }),
      tx.curriculum.count({ where: { academicYearId: id } }),
    ]);
    return {
      year: { id: year.id, code: year.code, name: year.name, startDate: year.startDate, endDate: year.endDate, status: year.status },
      canDelete: reasons.length === 0,
      reasons,
      sections,
      courses,
      students: moves.map((m) => ({ studentCode: m.studentCode, studentName: m.studentName, from: m.gradeName, backTo: m.previousGrade, backToYear: m.previousYear })),
      moves,
    };
  }
}
