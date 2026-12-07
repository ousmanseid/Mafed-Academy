-- Synthetic, school-sized dataset for an ISOLATED local/staging perf database only (never production).
-- Load after `prisma migrate deploy` and `prisma db seed` with BOOTSTRAP_ADMIN_USERNAME=perfadmin.
-- Contains no real people: all names are StudentN/ParentN/StaffN Perf, emails end in @perf.local.
-- All perf accounts reuse the bootstrap admin password hash, so no password is stored here.
BEGIN;
UPDATE user_account SET must_change_password = false WHERE username = 'perfadmin';

CREATE TEMP TABLE ctx AS
SELECT (SELECT password_hash FROM user_account WHERE username='perfadmin') AS pw,
       (SELECT id FROM user_account WHERE username='perfadmin') AS admin_id;

INSERT INTO academic_year (id, code, name, start_date, end_date, is_current, status)
VALUES (gen_random_uuid(), '2025-2026', 'Academic Year 2025-2026', '2025-09-01', '2026-07-31', false, 'Closed'),
       (gen_random_uuid(), '2026-2027', 'Academic Year 2026-2027', '2026-09-01', '2027-07-31', true, 'Active');
CREATE TEMP TABLE yr AS SELECT id FROM academic_year WHERE code='2026-2027';

INSERT INTO term (id, academic_year_id, name, sequence_no, start_date, end_date)
SELECT gen_random_uuid(), yr.id, 'Semester ' || s, s,
       CASE s WHEN 1 THEN date '2026-09-01' ELSE date '2027-02-01' END,
       CASE s WHEN 1 THEN date '2027-01-31' ELSE date '2027-07-31' END
FROM yr, generate_series(1,2) s;

INSERT INTO curriculum (id, academic_year_id, grade_id, subject_id, weekly_periods)
SELECT gen_random_uuid(), yr.id, g.id, sub.id, 4 FROM yr, grade g, subject sub;

INSERT INTO section (id, academic_year_id, grade_id, name, capacity)
SELECT gen_random_uuid(), yr.id, g.id, 'Section ' || chr(64 + n), 50 FROM yr, grade g, generate_series(1,6) n;

-- ---------- staff people/accounts ----------
CREATE TEMP TABLE staff_spec (username text, role_code text, job text, idx int);
INSERT INTO staff_spec SELECT 'perf.teacher' || n, 'ACT-08', 'Teacher', n FROM generate_series(1,44) n;
INSERT INTO staff_spec VALUES ('perf.director','ACT-03','School Director',101),('perf.registrar','ACT-04','Registrar',102),
  ('perf.hr','ACT-06','HR Officer',103),('perf.finance','ACT-07','Accountant',104),('perf.depthead','ACT-09','Department Head',105),
  ('perf.gradehead','ACT-10','Head of Grade',106),('perf.admin','ACT-02','Administrator',107),('perf.admissions','ACT-05','Admission Officer',108),
  ('perf.itsupport','ACT-14','IT Support',109),('perf.board','ACT-15','Board Member',110),('perf.auditor','ACT-16','Auditor',111);
ALTER TABLE staff_spec ADD person_id uuid DEFAULT gen_random_uuid(), ADD user_id uuid DEFAULT gen_random_uuid(), ADD employee_id uuid DEFAULT gen_random_uuid();

INSERT INTO person (id, first_name, middle_name, last_name, gender, primary_phone, primary_email)
SELECT person_id, 'Staff' || idx, 'M', 'Perf', CASE WHEN idx % 2 = 0 THEN 'Female' ELSE 'Male' END, '+2519' || lpad(idx::text, 8, '0'), username || '@perf.local' FROM staff_spec;
INSERT INTO user_account (id, person_id, username, email, password_hash, status, updated_at, activated_at)
SELECT user_id, person_id, username, username || '@perf.local', ctx.pw, 'Active', now(), now() FROM staff_spec, ctx;
INSERT INTO user_role (id, user_id, role_id) SELECT gen_random_uuid(), s.user_id, r.id FROM staff_spec s JOIN role r ON r.code = s.role_code;
-- department/grade heads are also teachers
INSERT INTO user_role (id, user_id, role_id) SELECT gen_random_uuid(), s.user_id, r.id FROM staff_spec s, role r WHERE s.role_code IN ('ACT-09','ACT-10') AND r.code='ACT-08';
INSERT INTO employee (id, person_id, employee_code, job_title, hire_date, updated_at, department_id)
SELECT employee_id, person_id, 'EMP-' || lpad(idx::text, 5, '0'), job, '2020-09-01', now(),
       (SELECT id FROM department ORDER BY code OFFSET (idx % 5) LIMIT 1) FROM staff_spec;
INSERT INTO appointment (id, employee_id, appointment_type, department_id, status, start_date, end_date, updated_at)
SELECT gen_random_uuid(), employee_id, 'DepartmentHead', (SELECT department_id FROM subject WHERE code='MATH'), 'Active', '2026-09-01', '2027-07-31', now() FROM staff_spec WHERE username='perf.depthead';
INSERT INTO appointment (id, employee_id, appointment_type, grade_id, status, start_date, end_date, updated_at)
SELECT gen_random_uuid(), employee_id, 'HeadOfGrade', (SELECT id FROM grade WHERE grade_number=9), 'Active', '2026-09-01', '2027-07-31', now() FROM staff_spec WHERE username='perf.gradehead';

-- teacher assignments: every section x subject, spread over the 44 teachers + dept head + grade head
CREATE TEMP TABLE teachers AS SELECT employee_id, user_id, row_number() OVER (ORDER BY idx) - 1 AS rn FROM staff_spec WHERE role_code IN ('ACT-08','ACT-09','ACT-10');
INSERT INTO teacher_assignment (id, academic_year_id, section_id, subject_id, employee_id)
SELECT gen_random_uuid(), sec.academic_year_id, sec.id, sub.id,
       (SELECT employee_id FROM teachers WHERE rn = (abs(hashtext(sec.id::text || sub.id::text)) % (SELECT count(*) FROM teachers)))
FROM section sec, subject sub;

-- ---------- students, guardians, enrollments ----------
CREATE TEMP TABLE stu AS
SELECT n, gen_random_uuid() AS person_id, gen_random_uuid() AS student_id, gen_random_uuid() AS user_id,
       gen_random_uuid() AS enrollment_id, gen_random_uuid() AS g_person_id, gen_random_uuid() AS guardian_id, gen_random_uuid() AS g_user_id,
       (SELECT id FROM section ORDER BY id OFFSET ((n - 1) % 24) LIMIT 1) AS section_id
FROM generate_series(1,1200) n;
INSERT INTO person (id, first_name, middle_name, last_name, gender, primary_phone, primary_email, date_of_birth)
SELECT person_id, 'Student' || n, 'K', 'Perf', CASE WHEN n % 2 = 0 THEN 'Female' ELSE 'Male' END, '+2517' || lpad(n::text, 8, '0'), 'perf.student' || n || '@perf.local', date '2010-01-01' + (n % 1400) FROM stu;
INSERT INTO person (id, first_name, middle_name, last_name, gender, primary_phone, primary_email)
SELECT g_person_id, 'Parent' || n, 'A', 'Perf', 'Female', '+2518' || lpad(n::text, 8, '0'), 'perf.parent' || n || '@perf.local' FROM stu;
INSERT INTO user_account (id, person_id, username, email, password_hash, status, updated_at, activated_at)
SELECT user_id, person_id, 'perf.student' || n, 'perf.student' || n || '@perf.local', ctx.pw, 'Active', now(), now() FROM stu, ctx;
INSERT INTO user_account (id, person_id, username, email, password_hash, status, updated_at, activated_at)
SELECT g_user_id, g_person_id, 'perf.parent' || n, 'perf.parent' || n || '@perf.local', ctx.pw, 'Active', now(), now() FROM stu, ctx;
INSERT INTO user_role (id, user_id, role_id) SELECT gen_random_uuid(), user_id, (SELECT id FROM role WHERE code='ACT-11') FROM stu;
INSERT INTO user_role (id, user_id, role_id) SELECT gen_random_uuid(), g_user_id, (SELECT id FROM role WHERE code='ACT-12') FROM stu;
INSERT INTO student (id, person_id, student_code, enrolled_by_user_id, updated_at)
SELECT student_id, person_id, 'MAF-2026-' || lpad(n::text, 5, '0'), ctx.admin_id, now() FROM stu, ctx;
INSERT INTO guardian (id, person_id, default_relationship) SELECT guardian_id, g_person_id, 'Mother' FROM stu;
INSERT INTO parent_student_link (id, guardian_id, student_id, relationship_type, verification_status, academic_access, financial_access, notification_access, is_primary, verified_at)
SELECT gen_random_uuid(), guardian_id, student_id, 'Mother', 'Verified', true, true, true, true, now() FROM stu;
INSERT INTO student_enrollment (id, student_id, academic_year_id, grade_id, section_id, status, pathway)
SELECT s.enrollment_id, s.student_id, sec.academic_year_id, sec.grade_id, sec.id, 'Active', 'New' FROM stu s JOIN section sec ON sec.id = s.section_id;

-- ---------- examinations & marks ----------
INSERT INTO examination (id, academic_year_id, term_id, grade_id, name, exam_window_start, exam_window_end, status)
SELECT gen_random_uuid(), t.academic_year_id, t.id, g.id, t.name || ' Exam G' || g.grade_number, t.start_date + 90, t.start_date + 100, 'Open'
FROM term t, grade g;
INSERT INTO assessment_component (id, examination_id, subject_id, name, max_score, weight_percent)
SELECT gen_random_uuid(), e.id, sub.id, c.name, c.maxs, c.w FROM examination e, subject sub,
  (VALUES ('Midterm', 40, 40), ('FinalExam', 60, 60)) c(name, maxs, w);
INSERT INTO student_mark (id, assessment_component_id, student_enrollment_id, raw_score, entered_by_user_id, status, updated_at)
SELECT gen_random_uuid(), ac.id, se.id, round((random() * ac.max_score)::numeric, 2), ctx.admin_id, 'Draft', now()
FROM student_enrollment se JOIN examination e ON e.grade_id = se.grade_id AND e.academic_year_id = se.academic_year_id
JOIN assessment_component ac ON ac.examination_id = e.id, ctx;

-- ---------- attendance: 80 school days ----------
INSERT INTO attendance_record (id, student_enrollment_id, section_id, attendance_date, status, recorded_by_user_id)
SELECT gen_random_uuid(), se.id, se.section_id, d::date, CASE WHEN random() < 0.08 THEN 'Absent' WHEN random() < 0.05 THEN 'Late' ELSE 'Present' END, ctx.admin_id
FROM student_enrollment se, ctx, generate_series(date '2026-09-07', date '2026-12-25', interval '1 day') d
WHERE extract(isodow FROM d) < 6;

-- ---------- finance ----------
INSERT INTO fee_version (id, academic_year_id, version_no, name, status, effective_from, proposed_by_user_id)
SELECT gen_random_uuid(), yr.id, 1, 'Tuition 2026-2027', 'Active', '2026-09-01', ctx.admin_id FROM yr, ctx;
INSERT INTO invoice (id, invoice_number, fee_version_id, student_enrollment_id, total_amount_etb, status)
SELECT gen_random_uuid(), 'INV-2026-' || lpad(row_number() OVER ()::text, 6, '0'), (SELECT id FROM fee_version LIMIT 1), se.id, 30000, 'Issued' FROM student_enrollment se;
INSERT INTO monthly_obligation (id, invoice_id, period_no, period_label, due_date, amount_due, status)
SELECT gen_random_uuid(), i.id, p, 'Month ' || p, date '2026-09-10' + (p - 1) * 30, 3000, CASE WHEN p <= 3 THEN 'Paid' ELSE 'Pending' END FROM invoice i, generate_series(1,10) p;

-- ---------- communications & logs ----------
INSERT INTO announcement (id, title, body_sanitized, audience_scope, status, published_at, updated_at)
SELECT gen_random_uuid(), 'Announcement ' || n, repeat('School notice text. ', 30), CASE WHEN n % 3 = 0 THEN 'Public' ELSE 'AllAuthenticated' END, 'Published', now() - (n || ' hours')::interval, now() FROM generate_series(1,300) n;
INSERT INTO notification (id, recipient_user_id, category, title, body, read_at, created_at)
SELECT gen_random_uuid(), ua.id, 'Academic', 'Notice ' || n, 'Notification body ' || n, CASE WHEN n % 2 = 0 THEN now() END, now() - (n || ' hours')::interval
FROM user_account ua, generate_series(1,25) n;
INSERT INTO audit_log (id, actor_user_id, actor_role, event_category, action, target_entity, target_id, created_at)
SELECT gen_random_uuid(), (SELECT id FROM user_account ORDER BY id OFFSET (n % 2000) LIMIT 1), 'ACT-08', CASE WHEN n % 4 = 0 THEN 'Auth' ELSE 'Academic' END, 'UPDATE', 'student_mark', gen_random_uuid()::text, now() - (n || ' minutes')::interval
FROM generate_series(1,150000) n;
INSERT INTO login_history (id, user_id, identifier_hash, outcome, created_at)
SELECT gen_random_uuid(), ua.id, md5(ua.username), 'Success', now() - (n || ' hours')::interval FROM user_account ua, generate_series(1,20) n;
COMMIT;
ANALYZE;
