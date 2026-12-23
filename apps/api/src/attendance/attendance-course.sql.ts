import { Prisma } from '@prisma/client';

/**
 * Course and instructor of an attendance row (alias `ar` with subject_id, section_id, student_enrollment_id and
 * recorded_by_user_id). The instructor is the active teacher assigned to that subject and section in the
 * enrollment's academic year (Primary first); the recorder is whoever took the register.
 */
export const ATTENDANCE_INSTRUCTOR_JOINS = Prisma.sql`
  LEFT JOIN LATERAL (
    SELECT trim(concat_ws(' ', pe.first_name, pe.middle_name, pe.last_name)) AS full_name
      FROM student_enrollment sen
      JOIN teacher_assignment ta ON ta.academic_year_id = sen.academic_year_id
                                AND ta.section_id = ar.section_id AND ta.subject_id = ar.subject_id AND ta.is_active
      JOIN employee em ON em.id = ta.employee_id
      JOIN person pe ON pe.id = em.person_id
     WHERE sen.id = ar.student_enrollment_id AND ar.subject_id IS NOT NULL
     ORDER BY (ta.assignment_role = 'Primary') DESC, ta.created_at
     LIMIT 1
  ) ins ON true
  LEFT JOIN LATERAL (
    SELECT trim(concat_ws(' ', pr.first_name, pr.middle_name, pr.last_name)) AS full_name
      FROM user_account ru JOIN person pr ON pr.id = ru.person_id
     WHERE ru.id = ar.recorded_by_user_id
  ) rb ON true`;
