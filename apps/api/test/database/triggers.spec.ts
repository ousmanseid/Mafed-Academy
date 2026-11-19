import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const migrationsDir = resolve(__dirname, '../../prisma/migrations');

function loadMigrationSql(dirName: string): string {
  return readFileSync(resolve(migrationsDir, dirName, 'migration.sql'), 'utf8');
}

describe('PostgreSQL Native Trigger Invariants (IC-01 to IC-14)', () => {
  describe('IC-01: Permanent Student Code Immutability (BR-002, TC-020, TC-086)', () => {
    it('defines trg_ic_01_student_code_protection trigger', () => {
      const sql = loadMigrationSql('20261118000002_ic_01_student_code_protection');
      expect(sql).toContain('CREATE OR REPLACE FUNCTION trg_ic_01_student_code_protection');
      expect(sql).toContain("RAISE EXCEPTION 'IC-01: Permanent student_code cannot be mutated once assigned.'");
      expect(sql).toContain("RAISE EXCEPTION 'IC-01 / SC-29: Student records cannot be deleted");
      expect(sql).toContain('BEFORE UPDATE OR DELETE ON student');
    });
  });

  describe('IC-04: Guardian Link Verification Gate (BR-014, TC-021, TC-023)', () => {
    it('enforces verified status before access flags can be true', () => {
      const sql = loadMigrationSql('20261118000003_ic_02_04_enrollment_guardian_link');
      expect(sql).toContain('chk_ic_04_verified_access_flags');
      expect(sql).toContain("verification_status = 'Verified'");
      expect(sql).toContain('academic_access = FALSE AND financial_access = FALSE AND notification_access = FALSE');
      expect(sql).toContain('trg_ic_04_guardian_link_verification');
    });
  });

  describe('IC-05: Mark Self-Approval Forbidden (BR-018, SC-06, TC-037)', () => {
    it('queries submitter and blocks self-approval', () => {
      const sql = loadMigrationSql('20261118000004_ic_05_no_mark_self_approval');
      expect(sql).toContain('v_submitter_user_id = NEW.approver_user_id');
      expect(sql).toContain("RAISE EXCEPTION 'IC-05: Separation of duties violation");
      expect(sql).toContain('BEFORE INSERT OR UPDATE ON mark_approval');
    });
  });

  describe('IC-06: Immutable Published Results (BR-019, BR-020, TC-038)', () => {
    it('unconditionally raises exception on UPDATE or DELETE', () => {
      const sql = loadMigrationSql('20261118000005_ic_06_published_results_immutable');
      expect(sql).toContain("RAISE EXCEPTION 'IC-06: Published academic results are immutable.");
      expect(sql).toContain("RAISE EXCEPTION 'IC-06: Published academic results can never be deleted.'");
      expect(sql).toContain('BEFORE UPDATE OR DELETE ON published_result');
    });
  });

  describe('IC-10: Seat Capacity Row-Lock Ceiling (BR-009, T-23)', () => {
    it('uses pessimistic row locking on seat_capacity', () => {
      const sql = loadMigrationSql('20261118000006_ic_07_10_payment_and_seat_capacity');
      expect(sql).toContain('FOR UPDATE');
      expect(sql).toContain('(v_active_reservations + v_enrolled_seats + 1) > v_approved_seats');
      expect(sql).toContain("RAISE EXCEPTION 'IC-10: Seat capacity ceiling exceeded");
    });
  });

  describe('IC-08 & IC-09: Row-Locked Allocation Caps (BR-007, TC-049)', () => {
    it('enforces payment and obligation ceiling bounds with row locks', () => {
      const sql = loadMigrationSql('20261118000007_ic_08_09_payment_allocation_caps');
      expect(sql).toContain('FOR UPDATE');
      expect(sql).toContain('(v_allocated_payment_total + NEW.amount) > v_payment_amount');
      expect(sql).toContain('(v_allocated_obligation_total + NEW.amount) > v_obligation_due');
      expect(sql).toContain("RAISE EXCEPTION 'IC-08: Allocation amount exceeds available verified payment balance");
      expect(sql).toContain("RAISE EXCEPTION 'IC-09: Allocation amount exceeds monthly obligation due balance");
    });
  });

  describe('IC-11 & IC-12: Appointment and Obligation Invariants (BR-021, BR-026)', () => {
    it('enforces appointment date order and positive period numbers', () => {
      const sql = loadMigrationSql('20261118000008_ic_11_12_appointments_and_obligations');
      expect(sql).toContain('CHECK (end_date >= start_date)');
      expect(sql).toContain('CHECK (period_no > 0)');
    });
  });

  describe('IC-13: Verified Payment Receipt Gate (BR-007, TC-045)', () => {
    it('blocks receipts for unverified or pending payments', () => {
      const sql = loadMigrationSql('20261118000009_ic_13_receipt_verification_gate');
      expect(sql).toContain("NOT IN ('Verified', 'Allocated', 'Receipted')");
      expect(sql).toContain("RAISE EXCEPTION 'IC-13: Official receipts can only be issued for Verified or Allocated payments");
    });
  });

  describe('IC-14: Append-Only Attendance & Tamper-Evident Audit (BR-029, SC-21, TC-029, TC-077)', () => {
    it('blocks DELETE on attendance_record and UPDATE/DELETE on audit_log', () => {
      const sql = loadMigrationSql('20261118000010_ic_14_append_only_protection');
      expect(sql).toContain("RAISE EXCEPTION 'IC-14: Official attendance records cannot be deleted.");
      expect(sql).toContain("RAISE EXCEPTION 'IC-14 / SC-21: Audit log records are strictly append-only and cannot be modified.'");
      expect(sql).toContain("RAISE EXCEPTION 'IC-14 / SC-21: Audit log records cannot be deleted under any circumstance.'");
    });
  });
});
