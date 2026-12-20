import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ActorCode, Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';

/**
 * Who may message whom. One rule set, used both to list contacts and to allow a conversation, a group or a
 * free-text notification, so what a user can pick is exactly what the server accepts.
 *
 *   staff    <-> staff     always (every employee role)
 *   student  -> staff      only the teachers assigned to the student's current section, the Head of Grade of the
 *                          student's grade, and the Registrar (STUDENT_OFFICE_ROLES). Staff outside that list may
 *                          still write to a student they can reach, and the student may answer in that thread.
 *   guardian <-> staff     about a VERIFIED, active linked child: that child's teachers and Head of Grade, plus the
 *                          school office (OFFICE_ROLES); the thread records the child
 *   applicant <-> staff    Admission Officer or Finance only
 *   student/guardian/applicant with each other: never
 */
export const STAFF_ROLES: string[] = [
  ActorCode.ACT_01, ActorCode.ACT_02, ActorCode.ACT_03, ActorCode.ACT_04, ActorCode.ACT_05, ActorCode.ACT_06,
  ActorCode.ACT_07, ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10, ActorCode.ACT_14, ActorCode.ACT_15,
];
/** School office roles every student and verified guardian may reach. */
export const OFFICE_ROLES: string[] = [ActorCode.ACT_01, ActorCode.ACT_02, ActorCode.ACT_03, ActorCode.ACT_04, ActorCode.ACT_07];
/** The only office a student may start a conversation with: the Registrar. */
export const STUDENT_OFFICE_ROLES: string[] = [ActorCode.ACT_04];
/** Roles an applicant may reach about their application. */
export const APPLICANT_DESK_ROLES: string[] = [ActorCode.ACT_05, ActorCode.ACT_07];

export type MessagingKind = 'staff' | 'student' | 'guardian' | 'applicant' | 'none';

export interface MessagingProfile {
  userId: string;
  personId: string;
  roles: string[];
  kind: MessagingKind;
}

export interface Contact {
  userId: string;
  name: string;
  label: string;
  kind: MessagingKind;
  /** The child a guardian conversation is about (guardian <-> staff only). */
  studentContextId: string | null;
  studentContextName: string | null;
  /** Identity shown next to the name so people with similar names can be told apart. */
  username?: string | null;
  /** Student ID or Employee ID when the person has one. */
  code?: string | null;
  /** Current grade and section of a student, e.g. "Grade 9 · Section A". */
  detail?: string | null;
}

const MAX_CONTACTS = 100;

function kindOf(roles: string[]): MessagingKind {
  if (roles.some((r) => STAFF_ROLES.includes(r))) return 'staff';
  if (roles.includes(ActorCode.ACT_11)) return 'student';
  if (roles.includes(ActorCode.ACT_12)) return 'guardian';
  if (roles.includes(ActorCode.ACT_13)) return 'applicant';
  return 'none';
}

@Injectable()
export class MessagingPolicyService {
  constructor(private readonly prisma: PrismaService) {}

  /** Active roles of an Active account (role codes), or null when the account cannot message. */
  async profile(userId: string): Promise<MessagingProfile | null> {
    const rows = await this.prisma.$queryRaw<Array<{ person_id: string; code: string | null }>>`
      SELECT ua.person_id::text AS person_id, r.code
      FROM user_account ua
      LEFT JOIN user_role ur ON ur.user_id = ua.id AND ur.revoked_at IS NULL
      LEFT JOIN role r ON r.id = ur.role_id
      WHERE ua.id = ${userId}::uuid AND ua.status = 'Active'`;
    if (rows.length === 0) return null;
    const roles = [...new Set(rows.map((r) => r.code).filter((c): c is string => !!c))];
    return { userId, personId: rows[0]!.person_id, roles, kind: kindOf(roles) };
  }

  /**
   * Everyone this user may start a conversation with (optionally filtered by name search or by user ids).
   * Guardian rows carry the child they concern; a guardian with two children at a teacher appears twice.
   */
  async contacts(me: MessagingProfile, opts: { q?: string | null; userIds?: string[] } = {}): Promise<Contact[]> {
    const q = (opts.q ?? '').trim();
    const like = q ? `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
    const ids = opts.userIds && opts.userIds.length > 0 ? opts.userIds : null;
    const limit = ids ? Math.max(ids.length * 4, MAX_CONTACTS) : MAX_CONTACTS;
    // Matches the full name (with or without the middle name), the login User ID, the Student/Employee ID,
    // or the account id itself. Codes use the unique person_id indexes on student and employee.
    const exactId = q && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(q) ? q.toLowerCase() : null;
    const nameFilter = (alias: string, extraChildExpr?: Prisma.Sql) => {
      if (!like) return Prisma.empty;
      const a = Prisma.raw(alias);
      return Prisma.sql`AND (${a}.first_name || ' ' || ${a}.last_name ILIKE ${like}
        OR ${a}.first_name || ' ' || ${a}.middle_name || ' ' || ${a}.last_name ILIKE ${like}
        OR ua.username ILIKE ${like}
        OR COALESCE(ua.email, '') ILIKE ${like}
        OR COALESCE(${a}.primary_email, '') ILIKE ${like}
        OR COALESCE(${a}.primary_phone, '') ILIKE ${like}
        OR EXISTS (SELECT 1 FROM student sx WHERE sx.person_id = ${a}.id AND sx.student_code ILIKE ${like})
        OR EXISTS (SELECT 1 FROM employee ex WHERE ex.person_id = ${a}.id AND ex.employee_code ILIKE ${like})
        ${extraChildExpr ?? Prisma.empty}
        ${exactId ? Prisma.sql`OR ua.id = ${exactId}::uuid` : Prisma.empty})`;
    };
    const idFilter = ids ? Prisma.sql`AND ua.id = ANY(${ids}::uuid[])` : Prisma.empty;

    // Users holding any of the given roles (Active accounts), with their best role name as the label.
    const usersWithRoles = (roles: string[], extra: Prisma.Sql = Prisma.empty) => Prisma.sql`
      SELECT ua.id::text AS user_id, trim(concat_ws(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name)) AS name,
             (SELECT r2.name FROM user_role ur2 JOIN role r2 ON r2.id = ur2.role_id
               WHERE ur2.user_id = ua.id AND ur2.revoked_at IS NULL ORDER BY r2.code LIMIT 1) AS label,
             'staff' AS kind, NULL::text AS student_context_id, NULL::text AS student_context_name
      FROM user_account ua JOIN person p ON p.id = ua.person_id
      WHERE ua.status = 'Active' AND ua.id <> ${me.userId}::uuid
        AND EXISTS (SELECT 1 FROM user_role ur JOIN role r ON r.id = ur.role_id
                    WHERE ur.user_id = ua.id AND ur.revoked_at IS NULL AND r.code = ANY(${roles}::text[]))
        ${extra} ${nameFilter('p')} ${idFilter}`;

    let sql: Prisma.Sql;
    if (me.kind === 'staff') {
      const office = me.roles.some((r) => OFFICE_ROLES.includes(r));
      const desk = me.roles.some((r) => APPLICANT_DESK_ROLES.includes(r));
      // Students this staff member may reach: office -> any current student; otherwise the sections they teach
      // this year and the grades they head.
      const reach = Prisma.sql`
        WITH me_emp AS (SELECT e.id FROM employee e JOIN user_account u ON u.person_id = e.person_id WHERE u.id = ${me.userId}::uuid),
        cur AS (SELECT id FROM academic_year WHERE is_current LIMIT 1),
        my_sections AS (
          SELECT ta.section_id FROM teacher_assignment ta
          WHERE ta.is_active AND ta.employee_id IN (SELECT id FROM me_emp) AND ta.academic_year_id IN (SELECT id FROM cur)),
        my_grades AS (
          SELECT a.grade_id FROM appointment a
          WHERE a.employee_id IN (SELECT id FROM me_emp) AND a.appointment_type = 'HeadOfGrade' AND a.status = 'Active'
            AND a.start_date <= (NOW() AT TIME ZONE 'Africa/Addis_Ababa')::date AND a.end_date >= (NOW() AT TIME ZONE 'Africa/Addis_Ababa')::date AND a.grade_id IS NOT NULL),
        reach_students AS (
          SELECT DISTINCT st.id, st.person_id, st.student_code, trim(concat_ws(' ', sp.first_name, NULLIF(sp.middle_name, ''), sp.last_name)) AS name
          FROM student st JOIN person sp ON sp.id = st.person_id
          JOIN student_enrollment se ON se.student_id = st.id AND se.academic_year_id IN (SELECT id FROM cur)
               AND se.status IN ('Active', 'Repeating')
          WHERE ${office ? Prisma.sql`TRUE` : Prisma.sql`(se.section_id IN (SELECT section_id FROM my_sections) OR se.grade_id IN (SELECT grade_id FROM my_grades))`})`;
      const parts: Prisma.Sql[] = [
        usersWithRoles(STAFF_ROLES),
        Prisma.sql`
          SELECT ua.id::text, rs.name, 'Student', 'student', NULL::text, NULL::text
          FROM reach_students rs JOIN user_account ua ON ua.person_id = rs.person_id JOIN person p ON p.id = rs.person_id
          WHERE ua.status = 'Active' ${nameFilter('p')} ${idFilter}`,
        Prisma.sql`
          SELECT ua.id::text, trim(concat_ws(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name)), 'Guardian of ' || rs.name, 'guardian', rs.id::text, rs.name
          FROM reach_students rs
          JOIN parent_student_link l ON l.student_id = rs.id AND l.verification_status = 'Verified' AND l.is_active
          JOIN guardian g ON g.id = l.guardian_id
          JOIN user_account ua ON ua.person_id = g.person_id JOIN person p ON p.id = g.person_id
          WHERE ua.status = 'Active' ${nameFilter('p', like ? Prisma.sql`OR rs.name ILIKE ${like} OR rs.student_code ILIKE ${like}` : undefined)} ${idFilter}`,
      ];
      if (desk) {
        parts.push(Prisma.sql`
          SELECT DISTINCT ua.id::text, p.first_name || ' ' || p.last_name, 'Applicant', 'applicant', NULL::text, NULL::text
          FROM application a JOIN user_account ua ON ua.person_id = a.applicant_person_id JOIN person p ON p.id = ua.person_id
          WHERE ua.status = 'Active'
            AND NOT EXISTS (SELECT 1 FROM user_role ur JOIN role r ON r.id = ur.role_id
                            WHERE ur.user_id = ua.id AND ur.revoked_at IS NULL AND r.code = ANY(${STAFF_ROLES}::text[]))
            ${nameFilter('p')} ${idFilter}`);
      }
      sql = Prisma.sql`${reach} SELECT * FROM (${Prisma.join(parts, ' UNION ALL ')}) x ORDER BY 2 LIMIT ${limit}`;
    } else if (me.kind === 'student' || me.kind === 'guardian') {
      // The children in question: the student themself, or a guardian's verified active children.
      const children =
        me.kind === 'student'
          ? Prisma.sql`SELECT st.id, NULL::text AS name FROM student st WHERE st.person_id = ${me.personId}::uuid`
          : Prisma.sql`
              SELECT st.id, sp.first_name || ' ' || sp.last_name AS name
              FROM guardian g JOIN parent_student_link l ON l.guardian_id = g.id AND l.verification_status = 'Verified' AND l.is_active
              JOIN student st ON st.id = l.student_id JOIN person sp ON sp.id = st.person_id
              WHERE g.person_id = ${me.personId}::uuid`;
      // Named columns: unnamed ones would come back as "id"/"name" and overwrite the contact's own name.
      const ctx =
        me.kind === 'guardian'
          ? Prisma.sql`c.id::text AS student_context_id, c.name AS student_context_name`
          : Prisma.sql`NULL::text AS student_context_id, NULL::text AS student_context_name`;
      sql = Prisma.sql`
        WITH cur AS (SELECT id FROM academic_year WHERE is_current LIMIT 1),
        kids AS (${children}),
        enr AS (
          SELECT k.id, k.name, se.section_id, se.grade_id FROM kids k
          JOIN student_enrollment se ON se.student_id = k.id AND se.academic_year_id IN (SELECT id FROM cur)
               AND se.status IN ('Active', 'Repeating')),
        staff AS (
          SELECT DISTINCT c.id AS kid, ua.id AS user_id, 'Teacher' AS why
          FROM enr c JOIN teacher_assignment ta ON ta.section_id = c.section_id AND ta.is_active
               AND ta.academic_year_id IN (SELECT id FROM cur)
          JOIN employee e ON e.id = ta.employee_id JOIN user_account ua ON ua.person_id = e.person_id
          UNION
          SELECT c.id, ua.id, 'Head of Grade'
          FROM enr c JOIN appointment a ON a.grade_id = c.grade_id AND a.appointment_type = 'HeadOfGrade' AND a.status = 'Active'
               AND a.start_date <= CURRENT_DATE AND a.end_date >= CURRENT_DATE
          JOIN employee e ON e.id = a.employee_id JOIN user_account ua ON ua.person_id = e.person_id
          UNION
          SELECT c.id, ua.id, NULL
          FROM enr c CROSS JOIN user_account ua
          WHERE EXISTS (SELECT 1 FROM user_role ur JOIN role r ON r.id = ur.role_id
                        WHERE ur.user_id = ua.id AND ur.revoked_at IS NULL
                          AND r.code = ANY(${me.kind === 'student' ? STUDENT_OFFICE_ROLES : OFFICE_ROLES}::text[])))
        SELECT ua.id::text AS user_id, trim(concat_ws(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name)) AS name,
               COALESCE(MIN(s.why), (SELECT r2.name FROM user_role ur2 JOIN role r2 ON r2.id = ur2.role_id
                 WHERE ur2.user_id = ua.id AND ur2.revoked_at IS NULL ORDER BY r2.code LIMIT 1)) AS label,
               'staff' AS kind, ${ctx}
        FROM staff s JOIN enr c ON c.id = s.kid
        JOIN user_account ua ON ua.id = s.user_id JOIN person p ON p.id = ua.person_id
        WHERE ua.status = 'Active' AND ua.id <> ${me.userId}::uuid ${nameFilter('p')} ${idFilter}
        GROUP BY ua.id, p.first_name, p.last_name, c.id, c.name
        ORDER BY 2 LIMIT ${limit}`;
    } else if (me.kind === 'applicant') {
      const hasApplication = await this.prisma.application.count({ where: { applicantPersonId: me.personId } });
      if (hasApplication === 0) return [];
      sql = Prisma.sql`${usersWithRoles(APPLICANT_DESK_ROLES)} ORDER BY 2 LIMIT ${limit}`;
    } else {
      return [];
    }
    const rows = await this.prisma.$queryRaw<
      Array<{ user_id: string; name: string; label: string | null; kind: string; student_context_id: string | null; student_context_name: string | null }>
    >(sql);
    const contacts = rows.map((r) => ({
      userId: r.user_id,
      name: r.name,
      label: r.label ?? 'Staff',
      kind: r.kind as MessagingKind,
      studentContextId: r.student_context_id,
      studentContextName: r.student_context_name,
    }));
    // Policy checks (userIds) only need the rule; searches also get the identity details, in one query.
    if (ids || contacts.length === 0) return contacts;
    const identity = await this.identities(contacts.map((c) => c.userId));
    return contacts.map((c) => ({ ...c, ...(identity.get(c.userId) ?? {}) }));
  }

  /** Login User ID, Student/Employee ID and a student's current grade/section for the given accounts. */
  async identities(userIds: string[]): Promise<Map<string, { username: string; code: string | null; detail: string | null }>> {
    const unique = [...new Set(userIds)];
    if (unique.length === 0) return new Map();
    const rows = await this.prisma.$queryRaw<Array<{ user_id: string; username: string; code: string | null; detail: string | null }>>`
      SELECT ua.id::text AS user_id, ua.username,
             COALESCE(st.student_code, e.employee_code) AS code,
             COALESCE(
               (SELECT g.name || COALESCE(' · ' || sec.name, '')
                  FROM student_enrollment se JOIN academic_year y ON y.id = se.academic_year_id AND y.is_current
                  JOIN grade g ON g.id = se.grade_id LEFT JOIN section sec ON sec.id = se.section_id
                 WHERE se.student_id = st.id AND se.status IN ('Active', 'Repeating') LIMIT 1),
               NULLIF(trim(concat_ws(' · ', NULLIF(e.job_title, ''), d.name)), '')
             ) AS detail
      FROM user_account ua
      LEFT JOIN student st ON st.person_id = ua.person_id
      LEFT JOIN employee e ON e.person_id = ua.person_id
      LEFT JOIN department d ON d.id = e.department_id
      WHERE ua.id = ANY(${unique}::uuid[])`;
    return new Map(rows.map((r) => [r.user_id, { username: r.username, code: r.code, detail: r.detail }]));
  }

  /**
   * Allows `me` to contact `recipientUserId`, optionally about a given child. Returns the child the thread is about
   * (guardian conversations always have one). Refuses with 403 otherwise.
   */
  async assertCanContact(
    me: MessagingProfile,
    recipientUserId: string,
    studentContextId?: string | null,
  ): Promise<{ contact: Contact; studentContextId: string | null }> {
    if (recipientUserId === me.userId) throw Errors.validation('You cannot send a message to yourself.');
    const rows = await this.contacts(me, { userIds: [recipientUserId] });
    const matching = studentContextId ? rows.filter((r) => r.studentContextId === studentContextId) : rows;
    if (matching.length === 0) {
      throw Errors.forbidden('You are not allowed to contact this person.', 'MESSAGING_NOT_ALLOWED');
    }
    const children = [...new Set(matching.map((r) => r.studentContextId).filter((c): c is string => !!c))];
    const involvesGuardian = me.kind === 'guardian' || matching.some((r) => r.kind === 'guardian');
    if (involvesGuardian && children.length > 1) {
      throw Errors.validation('Choose which child this conversation is about.', undefined, 'MESSAGING_CHILD_REQUIRED');
    }
    return { contact: matching[0]!, studentContextId: involvesGuardian ? (children[0] ?? null) : null };
  }
}
