import { Prisma } from '@prisma/client';
import { ActorCode, Errors } from '@mafed/shared';
import type { PrismaService } from '../database/prisma.service.js';

/** "Staff & faculty": everyone who works at the school. Department Heads and Heads of Grade are also teachers. */
export const STAFF_ROLE_CODES: string[] = [
  ActorCode.ACT_01, ActorCode.ACT_02, ActorCode.ACT_03, ActorCode.ACT_04, ActorCode.ACT_05, ActorCode.ACT_06,
  ActorCode.ACT_07, ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10, ActorCode.ACT_14,
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KNOWN_ROLES = new Set<string>(Object.values(ActorCode));

/** An audience of one role, grade or section must say which one. Without it the notice would have no readers. */
export function assertAudienceNamed(scope: string, filter: unknown): void {
  const f = (filter && typeof filter === 'object' ? filter : {}) as Record<string, unknown>;
  if (scope === 'Role') {
    const codes = Array.isArray(f.roleCodes) ? f.roleCodes : [];
    if (codes.length === 0 || !codes.every((c) => KNOWN_ROLES.has(String(c)))) throw Errors.validation('Choose which roles the announcement is for.');
  } else if (scope === 'Grade') {
    if (!UUID.test(String(f.gradeId ?? ''))) throw Errors.validation('Choose the grade the announcement is for.');
  } else if (scope === 'Section') {
    if (!UUID.test(String(f.sectionId ?? ''))) throw Errors.validation('Choose the section the announcement is for.');
  }
}

/** Checks that the grade or section exists and adds its name for the lists. */
export async function nameAudience(
  prisma: Pick<PrismaService, 'grade' | 'section'>,
  scope: string,
  filter: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  assertAudienceNamed(scope, filter);
  if (scope === 'Grade') {
    const grade = await prisma.grade.findUnique({ where: { id: String(filter.gradeId) }, select: { name: true } });
    if (!grade) throw Errors.validation('That grade does not exist.');
    return { ...filter, gradeName: grade.name };
  }
  if (scope === 'Section') {
    const section = await prisma.section.findUnique({ where: { id: String(filter.sectionId) }, select: { name: true, grade: { select: { name: true } } } });
    if (!section) throw Errors.validation('That section does not exist.');
    return { ...filter, sectionName: section.name, gradeName: section.grade.name };
  }
  return filter;
}

/**
 * SQL condition on `announcement a`: may this person read it? A grade or section notice is for its students and their
 * verified guardians. The worker sends to the same people (announcement-news.ts).
 */
export function readableBySql(personId: string, roleCodes: string[]): Prisma.Sql {
  return Prisma.sql`(
    a.audience_scope IN ('Public', 'AllAuthenticated')
    OR (a.audience_scope = 'Role' AND EXISTS (
      SELECT 1 FROM unnest(${roleCodes}::text[]) AS held(code)
       WHERE a.audience_filter_json @> jsonb_build_object('roleCodes', jsonb_build_array(held.code))))
    OR (a.audience_scope IN ('Grade', 'Section') AND EXISTS (
      SELECT 1 FROM student_enrollment ase JOIN student ast ON ast.id = ase.student_id
       WHERE ase.status IN ('Active', 'Repeating')
         AND CASE a.audience_scope WHEN 'Grade' THEN ase.grade_id::text = a.audience_filter_json->>'gradeId'
                                   ELSE ase.section_id::text = a.audience_filter_json->>'sectionId' END
         AND (ast.person_id = ${personId}::uuid OR EXISTS (
           SELECT 1 FROM parent_student_link apl JOIN guardian agu ON agu.id = apl.guardian_id
            WHERE apl.student_id = ast.id AND agu.person_id = ${personId}::uuid
              AND apl.verification_status = 'Verified' AND apl.is_active)))))`;
}
