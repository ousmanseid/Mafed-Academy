-- Growth step for the ISOLATED perf database (never production): adds :count more synthetic students
-- (numbered from :start), each with a guardian + parent account, enrollment, marks, 80 days of
-- attendance, an invoice with 10 monthly obligations and a pending payment, plus extra audit rows.
--   psql -v start=1201 -v count=1200 -f growth.sql
-- Re-run with a higher :start to keep growing (1200 -> 2400 -> 4800 students ...).
BEGIN;
CREATE TEMP TABLE ctx AS
SELECT (SELECT password_hash FROM user_account WHERE username='perfadmin') AS pw,
       (SELECT id FROM user_account WHERE username='perfadmin') AS admin_id;

CREATE TEMP TABLE stu AS
SELECT n, gen_random_uuid() AS person_id, gen_random_uuid() AS student_id, gen_random_uuid() AS user_id,
       gen_random_uuid() AS enrollment_id, gen_random_uuid() AS g_person_id, gen_random_uuid() AS guardian_id, gen_random_uuid() AS g_user_id,
       (SELECT id FROM section ORDER BY id OFFSET ((n - 1) % (SELECT count(*) FROM section)) LIMIT 1) AS section_id
FROM generate_series(:start, :start + :count - 1) n;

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

INSERT INTO student_mark (id, assessment_component_id, student_enrollment_id, raw_score, entered_by_user_id, status, updated_at)
SELECT gen_random_uuid(), ac.id, s.enrollment_id, round((random() * ac.max_score)::numeric, 2), ctx.admin_id, 'Draft', now()
FROM stu s JOIN section sec ON sec.id = s.section_id
JOIN examination e ON e.grade_id = sec.grade_id AND e.academic_year_id = sec.academic_year_id
JOIN assessment_component ac ON ac.examination_id = e.id, ctx;

INSERT INTO attendance_record (id, student_enrollment_id, section_id, attendance_date, status, recorded_by_user_id)
SELECT gen_random_uuid(), s.enrollment_id, s.section_id, d::date,
       CASE WHEN random() < 0.05 THEN 'AbsentUnexcused' WHEN random() < 0.03 THEN 'AbsentExcused' WHEN random() < 0.05 THEN 'Late' ELSE 'Present' END, ctx.admin_id
FROM stu s, ctx, generate_series(date '2026-09-07', date '2026-12-25', interval '1 day') d
WHERE extract(isodow FROM d) < 6;

INSERT INTO invoice (id, invoice_number, fee_version_id, student_enrollment_id, total_amount_etb, status)
SELECT gen_random_uuid(), 'INV-G' || :start || '-' || lpad(n::text, 6, '0'), (SELECT id FROM fee_version LIMIT 1), enrollment_id, 30000, 'Issued' FROM stu;
INSERT INTO monthly_obligation (id, invoice_id, period_no, period_label, due_date, amount_due, status)
SELECT gen_random_uuid(), i.id, p, 'Month ' || p, date '2026-09-10' + (p - 1) * 30, 3000, CASE WHEN p <= 3 THEN 'Paid' ELSE 'Pending' END
FROM invoice i JOIN stu s ON s.enrollment_id = i.student_enrollment_id, generate_series(1,10) p;
INSERT INTO payment (id, payer_user_id, student_id, provider, amount, currency, status, updated_at)
SELECT gen_random_uuid(), g_user_id, student_id, 'bank_transfer', 3000, 'ETB', 'Initiated', now() FROM stu;

INSERT INTO audit_log (id, actor_user_id, actor_role, event_category, action, target_entity, target_id, created_at)
SELECT gen_random_uuid(), ctx.admin_id, 'ACT-08', 'Academic', 'UPDATE', 'student_mark', gen_random_uuid()::text, now() - (n || ' minutes')::interval
FROM ctx, generate_series(1, :count * 50) n;
COMMIT;
ANALYZE;
