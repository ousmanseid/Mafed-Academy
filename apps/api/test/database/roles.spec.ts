import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rolesSqlPath = resolve(__dirname, '../../prisma/scripts/provision-db-roles.sql');

describe('PostgreSQL Least-Privilege Role Separation (Table 5.21, SC-29, DBR-11)', () => {
  const sql = readFileSync(rolesSqlPath, 'utf8');

  it('provisions all 4 designated isolated roles', () => {
    expect(sql).toContain("rolname = 'smis_migrator'");
    expect(sql).toContain("rolname = 'smis_app'");
    expect(sql).toContain("rolname = 'smis_readonly_ai'");
    expect(sql).toContain("rolname = 'smis_backup'");
  });

  describe('smis_readonly_ai Sandboxing (TC-062, SC-27, TB-5)', () => {
    it('grants SELECT solely on curated knowledge and public metadata', () => {
      expect(sql).toContain('GRANT SELECT ON ai_knowledge_document TO smis_readonly_ai');
      expect(sql).toContain('GRANT SELECT ON knowledge_chunk TO smis_readonly_ai');
      expect(sql).toContain('GRANT SELECT ON announcement TO smis_readonly_ai');
    });

    it('strictly revokes all access to confidential domain tables', () => {
      expect(sql).toContain('REVOKE ALL ON person FROM smis_readonly_ai');
      expect(sql).toContain('REVOKE ALL ON user_account FROM smis_readonly_ai');
      expect(sql).toContain('REVOKE ALL ON payment FROM smis_readonly_ai');
      expect(sql).toContain('REVOKE ALL ON student_mark FROM smis_readonly_ai');
      expect(sql).toContain('REVOKE ALL ON audit_log FROM smis_readonly_ai');
    });
  });

  describe('smis_app Ledger Non-Deletion Protection (TC-077, TC-086, SC-29)', () => {
    it('revokes DELETE privilege on permanent institutional ledgers', () => {
      expect(sql).toContain('REVOKE DELETE ON student FROM smis_app');
      expect(sql).toContain('REVOKE DELETE ON student_enrollment FROM smis_app');
      expect(sql).toContain('REVOKE DELETE ON attendance_record FROM smis_app');
      expect(sql).toContain('REVOKE DELETE ON published_result FROM smis_app');
      expect(sql).toContain('REVOKE DELETE ON payment FROM smis_app');
      expect(sql).toContain('REVOKE DELETE ON receipt FROM smis_app');
      expect(sql).toContain('REVOKE DELETE ON audit_log FROM smis_app');
      expect(sql).toContain('REVOKE UPDATE ON audit_log FROM smis_app');
    });
  });
});
