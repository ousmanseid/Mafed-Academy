-- ==============================================================================
-- MAFED Academy SMIS — Least-Privilege Database Role Provisioning
-- Source Authority: Table 5.21, SC-29, DBR-11, TC-062, TC-077, TC-086
-- ==============================================================================

-- 1. Create Roles if they do not exist
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'smis_migrator') THEN
    CREATE ROLE smis_migrator WITH LOGIN PASSWORD 'change_me_migrator_password';
  END IF;

  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'smis_app') THEN
    CREATE ROLE smis_app WITH LOGIN PASSWORD 'change_me_app_password';
  END IF;

  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'smis_readonly_ai') THEN
    CREATE ROLE smis_readonly_ai WITH LOGIN PASSWORD 'change_me_ai_password';
  END IF;

  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'smis_backup') THEN
    CREATE ROLE smis_backup WITH LOGIN PASSWORD 'change_me_backup_password';
  END IF;
END $$;

-- 2. Schema Permissions
GRANT ALL ON SCHEMA public TO smis_migrator;
GRANT USAGE ON SCHEMA public TO smis_app;
GRANT USAGE ON SCHEMA public TO smis_readonly_ai;
GRANT USAGE ON SCHEMA public TO smis_backup;

-- 3. smis_app Privileges (Least-privilege runtime application)
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO smis_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO smis_app;

-- REVOKE DELETE on core official institutional ledgers (TC-077, TC-086)
REVOKE DELETE ON student FROM smis_app;
REVOKE DELETE ON student_enrollment FROM smis_app;
REVOKE DELETE ON attendance_record FROM smis_app;
REVOKE DELETE ON published_result FROM smis_app;
REVOKE DELETE ON payment FROM smis_app;
REVOKE DELETE ON receipt FROM smis_app;
REVOKE DELETE ON audit_log FROM smis_app;
REVOKE UPDATE ON audit_log FROM smis_app;

-- 4. smis_readonly_ai Privileges (Keleme Grounded RAG only - SC-27, TC-062)
GRANT SELECT ON ai_knowledge_document TO smis_readonly_ai;
GRANT SELECT ON knowledge_chunk TO smis_readonly_ai;
GRANT SELECT ON academic_year TO smis_readonly_ai;
GRANT SELECT ON grade TO smis_readonly_ai;
GRANT SELECT ON stream TO smis_readonly_ai;
GRANT SELECT ON department TO smis_readonly_ai;
GRANT SELECT ON subject TO smis_readonly_ai;
GRANT SELECT ON announcement TO smis_readonly_ai;
GRANT SELECT ON school_event TO smis_readonly_ai;
GRANT SELECT, INSERT ON ai_interaction_log TO smis_readonly_ai;

-- Revoke all mutating and private table privileges for smis_readonly_ai
REVOKE ALL ON person FROM smis_readonly_ai;
REVOKE ALL ON user_account FROM smis_readonly_ai;
REVOKE ALL ON session FROM smis_readonly_ai;
REVOKE ALL ON payment FROM smis_readonly_ai;
REVOKE ALL ON student_mark FROM smis_readonly_ai;
REVOKE ALL ON audit_log FROM smis_readonly_ai;

-- 5. smis_backup Privileges (Read-only consistency)
GRANT SELECT ON ALL TABLES IN SCHEMA public TO smis_backup;
