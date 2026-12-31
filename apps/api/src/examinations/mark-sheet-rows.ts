import { Prisma } from '@prisma/client';
import type { PrismaService } from '../database/prisma.service.js';

/**
 * Mark sheets with their lines, components and approvals in one round trip, for the page of whoever reviews them:
 * the sheets of some departments' subjects, or some sheets by id.
 * Of each line's breakdown only what the review page shows is read: name, raw score and maximum.
 */
export function loadMarkSheetRows(prisma: PrismaService, of: { departmentIds: string[] } | { sheetIds: string[] }) {
  const only =
    'departmentIds' in of
      ? Prisma.sql`sub.department_id = ANY(${of.departmentIds}::uuid[])`
      : Prisma.sql`ms.id = ANY(${of.sheetIds}::uuid[])`;
  return prisma.$queryRaw<
    Array<{
      id: string; examinationId: string; sectionId: string; subjectId: string; submittedByUserId: string; status: string;
      submittedAt: Date | null; createdAt: Date; examinationName: string; subjectName: string; sectionName: string | null;
      submittedByName: string | null;
      components: Array<{ id: string; name: string; maxScore: number; weightPercent: number }>;
      lines: Array<{
        id: string; studentCode: string; studentName: string; totalWeightedScore: number;
        componentBreakdown: Record<string, { name: string | null; rawScore: number | null; maxScore: number | null }> | null;
      }>;
      approvals: Array<{
        id: string; approvalStage: string; decision: string; comments: string | null; approverName: string; createdAt: string;
      }>;
    }>
  >`
    SELECT
      ms.id, ms.examination_id AS "examinationId", ms.section_id AS "sectionId",
      ms.subject_id AS "subjectId", ms.submitted_by_user_id AS "submittedByUserId",
      ms.status, ms.submitted_at AS "submittedAt", ms.created_at AS "createdAt",
      ex.name AS "examinationName", sub.name AS "subjectName", g.name || '-' || sec.name AS "sectionName",
      COALESCE(NULLIF(TRIM(CONCAT(sp.first_name, ' ', sp.last_name)), ''), su.username, 'Faculty Member') AS "submittedByName",
      COALESCE(
        (
          SELECT json_agg(json_build_object('id', ac.id, 'name', ac.name, 'maxScore', ac.max_score::float8, 'weightPercent', ac.weight_percent::float8) ORDER BY ac.name)
            FROM assessment_component ac WHERE ac.examination_id = ms.examination_id AND ac.subject_id = ms.subject_id
        ),
        '[]'::json
      ) AS components,
      COALESCE(
        (
          SELECT json_agg(
            json_build_object(
              'id', msl.id,
              'studentCode', COALESCE(st.student_code, msl.student_enrollment_id::text),
              'studentName', COALESCE(NULLIF(TRIM(CONCAT(stp.first_name, ' ', stp.last_name)), ''), 'Student'),
              'totalWeightedScore', msl.total_weighted_score::double precision,
              'componentBreakdown', CASE WHEN jsonb_typeof(msl.component_breakdown_json) = 'object' THEN (
                SELECT json_object_agg(b.key, json_build_object('name', b.value -> 'name', 'rawScore', b.value -> 'rawScore', 'maxScore', b.value -> 'maxScore'))
                  FROM jsonb_each(msl.component_breakdown_json) b) END
            )
          )
          FROM mark_submission_line msl
          LEFT JOIN student_enrollment se ON se.id = msl.student_enrollment_id
          LEFT JOIN student st ON st.id = se.student_id
          LEFT JOIN person stp ON stp.id = st.person_id
          WHERE msl.mark_submission_id = ms.id
        ),
        '[]'::json
      ) AS lines,
      COALESCE(
        (
          SELECT json_agg(
            json_build_object(
              'id', ma.id,
              'approvalStage', ma.approval_stage,
              'decision', ma.decision,
              'comments', ma.comments,
              'approverName', COALESCE(NULLIF(TRIM(CONCAT(ap.first_name, ' ', ap.last_name)), ''), au.username, 'Reviewer'),
              'createdAt', ma.created_at
            )
            ORDER BY ma.created_at DESC
          )
          FROM mark_approval ma
          LEFT JOIN user_account au ON au.id = ma.approver_user_id
          LEFT JOIN person ap ON ap.id = au.person_id
          WHERE ma.mark_submission_id = ms.id
        ),
        '[]'::json
      ) AS approvals
    FROM mark_submission ms
    JOIN subject sub ON sub.id = ms.subject_id
    JOIN examination ex ON ex.id = ms.examination_id
    LEFT JOIN section sec ON sec.id = ms.section_id
    LEFT JOIN grade g ON g.id = sec.grade_id
    LEFT JOIN user_account su ON su.id = ms.submitted_by_user_id
    LEFT JOIN person sp ON sp.id = su.person_id
    -- The current version of each mark sheet only (older returned versions are history of the newer one),
    -- for examinations of academic years that are not closed.
    WHERE ${only}
      AND NOT EXISTS (
        SELECT 1 FROM mark_submission n
        WHERE n.examination_id = ms.examination_id AND n.section_id = ms.section_id
          AND n.subject_id = ms.subject_id AND n.created_at > ms.created_at
      )
      AND EXISTS (SELECT 1 FROM academic_year ay WHERE ay.id = ex.academic_year_id AND ay.status <> 'Closed')
    ORDER BY ms.created_at DESC`;
}
