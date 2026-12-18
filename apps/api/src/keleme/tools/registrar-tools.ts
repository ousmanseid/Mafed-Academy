import { ActorCode } from '@mafed/shared';
import { z } from 'zod';
import type { PrismaService } from '../../database/prisma.service.js';
import { computePreviousHistoryPlan } from '../../portals/previous-history-slots.js';
import type { KelemeRegisteredTool } from '../keleme-tools.types.js';

export interface RegistrarToolDeps {
  prisma: PrismaService;
}

/** Actors with institution-wide authority over student registration records. */
const REGISTRAR_SCOPE_ACTORS = [ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01];
const MAX_HISTORY_CHECKS = 80;

/**
 * Registrar questions: who is waiting to be registered, how many students each grade has (and who they are),
 * and whose previous academic history is still missing. Everything is read from the live tables; the
 * incomplete-history check uses the same plan rules as the Registrar's records screen.
 */
export function buildRegistrarTools(deps: RegistrarToolDeps): KelemeRegisteredTool<any>[] {
  const { prisma } = deps;
  return [
    {
      name: 'get_registrar_records_overview',
      description:
        'Registrar overview from live records: applications awaiting registration (payment verified, ready for enrollment), active students per grade in the current academic year (optionally the list of students in one grade), and students whose required previous academic history (previous-school report cards) is still missing.',
      category: 'administration',
      mode: 'read',
      allowedActors: REGISTRAR_SCOPE_ACTORS,
      inputSchema: z.object({
        gradeNumber: z.number().int().min(9).max(12).optional(),
        includeIncompleteRecords: z.boolean().optional(),
      }),
      jsonSchema: {
        type: 'object',
        properties: {
          gradeNumber: { type: 'number', description: 'List the students registered in this grade (9-12) this academic year.' },
          includeIncompleteRecords: {
            type: 'boolean',
            description: 'Check which students still miss required previous academic history (slower).',
          },
        },
      },
      triggerKeywords: [
        'awaiting registration',
        'waiting for registration',
        'ready for enrollment',
        'registered in grade',
        'students in grade',
        'incomplete academic records',
        'missing academic history',
        'missing records',
        'registrar overview',
      ],
      execute: async (args) => {
        const observedAt = new Date().toISOString();
        const year = await prisma.academicYear.findFirst({
          where: { isCurrent: true },
          select: { id: true, code: true, name: true },
        });
        const yearLabel = year ? String(year.code || year.name) : null;

        const [awaitingCount, awaiting, byGrade] = await Promise.all([
          prisma.application.count({ where: { registrarStatus: 'ReadyForEnrollment', status: { notIn: ['Enrolled', 'Withdrawn', 'Rejected'] } } }),
          prisma.application.findMany({
            where: { registrarStatus: 'ReadyForEnrollment', status: { notIn: ['Enrolled', 'Withdrawn', 'Rejected'] } },
            select: { applicationNumber: true, gradeLevel: true, submittedAt: true, personalInfoJson: true },
            orderBy: { submittedAt: 'asc' },
            take: 20,
          }),
          year
            ? prisma.$queryRaw<Array<{ grade: string; grade_number: number; students: bigint }>>`
                SELECT g.name AS grade, g.grade_number, count(*)::bigint AS students
                FROM student_enrollment e JOIN grade g ON g.id = e.grade_id
                WHERE e.academic_year_id = ${year.id}::uuid AND e.status IN ('Active', 'Repeating')
                GROUP BY g.name, g.grade_number ORDER BY g.grade_number`
            : Promise.resolve([]),
        ]);

        let gradeStudents: Array<{ studentCode: string; name: string; section: string | null }> | undefined;
        if (args.gradeNumber && year) {
          const rows = await prisma.$queryRaw<Array<{ student_code: string; first_name: string; middle_name: string | null; last_name: string; section: string | null }>>`
            SELECT s.student_code, p.first_name, p.middle_name, p.last_name, sec.name AS section
            FROM student_enrollment e
            JOIN grade g ON g.id = e.grade_id
            JOIN student s ON s.id = e.student_id
            JOIN person p ON p.id = s.person_id
            LEFT JOIN section sec ON sec.id = e.section_id
            WHERE e.academic_year_id = ${year.id}::uuid AND e.status IN ('Active', 'Repeating') AND g.grade_number = ${args.gradeNumber}
            ORDER BY sec.name NULLS LAST, p.first_name, p.last_name
            LIMIT 60`;
          gradeStudents = rows.map((r) => ({
            studentCode: r.student_code,
            name: [r.first_name, r.middle_name, r.last_name].filter(Boolean).join(' '),
            section: r.section,
          }));
        }

        let incomplete: { checked: number; candidates: number; students: Array<{ studentCode: string; name: string; missing: string[] }> } | undefined;
        if (args.includeIncompleteRecords) {
          // Only students who joined above Grade 9 or in a second semester can owe previous-school report cards.
          const candidates = await prisma.$queryRaw<Array<{ id: string; student_code: string; name: string }>>`
            SELECT s.id::text AS id, s.student_code, concat_ws(' ', p.first_name, p.middle_name, p.last_name) AS name
            FROM student s JOIN person p ON p.id = s.person_id
            JOIN LATERAL (
              SELECT e.grade_id, e.admission_semester FROM student_enrollment e WHERE e.student_id = s.id ORDER BY e.enrolled_at ASC LIMIT 1
            ) first_e ON true
            JOIN grade g ON g.id = first_e.grade_id
            WHERE EXISTS (SELECT 1 FROM student_enrollment a WHERE a.student_id = s.id AND a.status IN ('Active', 'Repeating', 'Pending'))
              AND (g.grade_number > 9 OR first_e.admission_semester = 2)
            ORDER BY s.student_code
            LIMIT ${MAX_HISTORY_CHECKS + 1}`;
          const students: Array<{ studentCode: string; name: string; missing: string[] }> = [];
          for (const c of candidates.slice(0, MAX_HISTORY_CHECKS)) {
            const plan = await computePreviousHistoryPlan(prisma as any, c.id);
            const missing = plan.slots.filter((s) => s.kind === 'ReportCard' && !s.saved).map((s) => `${s.gradeName} ${s.semester}`);
            if (missing.length) students.push({ studentCode: c.student_code, name: c.name, missing });
          }
          incomplete = { checked: Math.min(candidates.length, MAX_HISTORY_CHECKS), candidates: candidates.length, students };
        }

        const grades = byGrade.map((g) => ({ grade: g.grade, students: Number(g.students) }));
        const total = grades.reduce((a, g) => a + g.students, 0);
        const parts = [
          `${awaitingCount} application(s) are awaiting registration (payment verified, ready for enrollment).`,
          yearLabel
            ? `${total} active student(s) in ${yearLabel}: ${grades.map((g) => `${g.grade} ${g.students}`).join(', ') || 'none'}.`
            : 'No current academic year is set.',
        ];
        if (gradeStudents) parts.push(`Grade ${args.gradeNumber}: ${gradeStudents.length} student(s) listed${gradeStudents.length === 60 ? ' (first 60)' : ''}.`);
        if (incomplete) {
          parts.push(
            `${incomplete.students.length} of ${incomplete.checked} checked student(s) still miss required previous-school report cards${incomplete.candidates > incomplete.checked ? ` (only the first ${incomplete.checked} candidates were checked)` : ''}.`,
          );
        }
        return {
          ok: true,
          sourceLabel: 'Registrar records (applications, enrollments, previous academic history)',
          office: 'Registrar',
          observedAt,
          scope: yearLabel ? `Institution-wide, academic year ${yearLabel}` : 'Institution-wide',
          summary: parts.join(' '),
          data: {
            academicYear: yearLabel,
            awaitingRegistration: {
              count: awaitingCount,
              applications: awaiting.map((a) => ({
                applicationNumber: a.applicationNumber,
                applicant: (a.personalInfoJson as any)?.fullName ?? null,
                gradeLevel: a.gradeLevel,
                submittedAt: a.submittedAt?.toISOString() ?? null,
              })),
            },
            studentsByGrade: grades,
            gradeStudents,
            incompleteHistory: incomplete,
          },
        };
      },
    },
  ];
}
