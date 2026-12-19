-- 2026-12-19: Mark Submission periods; permanent removal of final-exam seating, the Auditor role and
-- entrance-examination scores. Rollback for the structural parts: down.sql in this folder.

-- 1. Mark-entry periods per assessment type (Test / Assignment / Final) of an examination.
CREATE TABLE "assessment_entry_window" (
  "id"                 UUID         NOT NULL DEFAULT gen_random_uuid(),
  "examination_id"     UUID         NOT NULL,
  "category"           VARCHAR(20)  NOT NULL,
  "opens_at"           TIMESTAMPTZ  NOT NULL,
  "closes_at"          TIMESTAMPTZ  NOT NULL,
  "is_active"          BOOLEAN      NOT NULL DEFAULT true,
  "updated_by_user_id" UUID,
  "created_at"         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  "updated_at"         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT "assessment_entry_window_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "assessment_entry_window_category_check" CHECK ("category" IN ('test', 'assignment', 'final')),
  CONSTRAINT "assessment_entry_window_range_check" CHECK ("closes_at" > "opens_at"),
  CONSTRAINT "assessment_entry_window_examination_id_fkey" FOREIGN KEY ("examination_id")
    REFERENCES "examination"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "assessment_entry_window_examination_id_category_key"
  ON "assessment_entry_window" ("examination_id", "category");

-- Examinations that are open for marks today keep working: each assessment they use gets a period from the
-- examination's creation until the later of the day after its window ends and 14 days from now. The Registrar
-- adjusts these on the Mark Submission page.
INSERT INTO "assessment_entry_window" ("examination_id", "category", "opens_at", "closes_at", "is_active")
SELECT e.id, c.category, LEAST(e.created_at, now()),
       GREATEST(((e.exam_window_end + 1)::timestamp AT TIME ZONE 'Africa/Addis_Ababa'), now() + interval '14 days'),
       true
FROM "examination" e
CROSS JOIN LATERAL unnest(string_to_array(lower(COALESCE(NULLIF(e.assessment_components, ''), 'test,assignment,final')), ',')) AS c(category)
WHERE e.status = 'Active' AND c.category IN ('test', 'assignment', 'final')
ON CONFLICT DO NOTHING;

-- 2. Final-examination hall seating (removed feature).
DROP TABLE IF EXISTS "exam_seat_allocation";

-- 3. Auditor role (ACT-16, removed). Accounts whose only role was Auditor are archived and signed out; the
--    role assignments and the role itself are deleted (role_permission cascades). Audit rows are immutable
--    and keep their historical actor_role.
UPDATE "session" s SET revoked_at = now(), revoke_reason = 'ROLE_REMOVED'
WHERE s.revoked_at IS NULL AND s.user_id IN (
  SELECT ur.user_id FROM "user_role" ur JOIN "role" r ON r.id = ur.role_id WHERE r.code = 'ACT-16');
UPDATE "user_account" ua SET status = 'Archived', updated_at = now()
WHERE EXISTS (SELECT 1 FROM "user_role" ur JOIN "role" r ON r.id = ur.role_id WHERE ur.user_id = ua.id AND r.code = 'ACT-16')
  AND NOT EXISTS (SELECT 1 FROM "user_role" ur JOIN "role" r ON r.id = ur.role_id
                  WHERE ur.user_id = ua.id AND r.code <> 'ACT-16' AND ur.revoked_at IS NULL);
DELETE FROM "user_role" WHERE role_id IN (SELECT id FROM "role" WHERE code = 'ACT-16');
DELETE FROM "role" WHERE code = 'ACT-16';

-- 4. Entrance examination (removed feature): its score lived only in the application JSON.
UPDATE "application" SET personal_info_json = personal_info_json - 'entranceAssessment'
WHERE personal_info_json ? 'entranceAssessment';
