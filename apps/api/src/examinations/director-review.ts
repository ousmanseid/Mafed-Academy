import type { PrismaService } from '../database/prisma.service.js';
import { addisTodayDateOnly } from '../common/date-only.js';

/** The step the Director takes over: the Department Head's or the Head of Grade's. */
export type DirectorStage = 'DepartmentHead' | 'HeadOfGrade';

/**
 * The mark sheets whose next approver may not decide them, so the Director does (IC-05, SC-06):
 *  - waiting for the department, and the Department Head entered the marks themself;
 *  - waiting for the grade, and the Head of Grade entered the marks, or already approved them as Department Head.
 * A sheet with another active head who may decide it is not listed. Only the current version of a sheet counts, in
 * academic years that are not closed. Without `sheetIds`, every such sheet of the school.
 */
export async function directorReviewStages(prisma: PrismaService, sheetIds?: string[]): Promise<Map<string, DirectorStage>> {
  if (sheetIds?.length === 0 || typeof (prisma as { $queryRaw?: unknown }).$queryRaw !== 'function') return new Map();
  const today = addisTodayDateOnly();
  const rows = await prisma.$queryRaw<Array<{ id: string; stage: DirectorStage }>>`
    SELECT ms.id::text AS id, a.appointment_type AS stage
      FROM mark_submission ms
      JOIN subject sub ON sub.id = ms.subject_id
      JOIN section sec ON sec.id = ms.section_id
      JOIN examination ex ON ex.id = ms.examination_id
      JOIN academic_year ay ON ay.id = ex.academic_year_id AND ay.status <> 'Closed'
      JOIN appointment a ON a.status = 'Active' AND a.start_date <= ${today}::date AND a.end_date >= ${today}::date
       AND ((ms.status IN ('Submitted', 'ReturnedToDeptHead') AND a.appointment_type = 'DepartmentHead' AND a.department_id = sub.department_id)
         OR (ms.status = 'SubjectApproved' AND a.appointment_type = 'HeadOfGrade' AND a.grade_id = sec.grade_id
             AND (a.section_id IS NULL OR a.section_id = ms.section_id)))
      JOIN employee e ON e.id = a.employee_id
      JOIN user_account ua ON ua.person_id = e.person_id
     WHERE ms.status IN ('Submitted', 'ReturnedToDeptHead', 'SubjectApproved')
       AND (${sheetIds === undefined}::boolean OR ms.id = ANY(${sheetIds ?? []}::uuid[]))
       AND NOT EXISTS (
         SELECT 1 FROM mark_submission n
          WHERE n.examination_id = ms.examination_id AND n.section_id = ms.section_id
            AND n.subject_id = ms.subject_id AND n.created_at > ms.created_at)
     GROUP BY ms.id, a.appointment_type
    HAVING bool_and(
             ua.id = ms.submitted_by_user_id
             OR (a.appointment_type = 'HeadOfGrade' AND EXISTS (
                  SELECT 1 FROM mark_approval ma
                   WHERE ma.mark_submission_id = ms.id AND ma.approval_stage = 'DepartmentHead'
                     AND ma.decision = 'Approved' AND ma.approver_user_id = ua.id)))`;
  return new Map((Array.isArray(rows) ? rows : []).map((r) => [r.id, r.stage]));
}
