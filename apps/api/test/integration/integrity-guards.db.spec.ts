/**
 * The database itself holds the integrity guards the migrations define, not only the migration history.
 * Opt-in like the other *.db.spec.ts files: needs MAFED_TEST_DATABASE_URL (localhost, all migrations applied).
 */
import { PrismaClient } from '@prisma/client';
import { afterAll, describe, expect, it } from 'vitest';

const TEST_URL = process.env.MAFED_TEST_DATABASE_URL || '';
const isIsolatedLocalDb = /^postgres(ql)?:\/\/[^@]+@(localhost|127\.0\.0\.1)(:\d+)?\//.test(TEST_URL);

describe.skipIf(!isIsolatedLocalDb)('integrity guards present (isolated test DB)', () => {
  const prisma = isIsolatedLocalDb ? new PrismaClient({ datasources: { db: { url: TEST_URL } } }) : (null as unknown as PrismaClient);
  afterAll(() => prisma?.$disconnect());

  it('has every IC trigger, enabled, on its table', async () => {
    const rows = await prisma.$queryRaw<Array<{ guard: string }>>`
      SELECT tgrelid::regclass::text || '.' || tgname AS guard FROM pg_trigger
       WHERE NOT tgisinternal AND tgenabled = 'O' AND tgname LIKE 'trg_ic_%' ORDER BY tgname`;
    expect(rows.map((r) => r.guard)).toEqual([
      'student.trg_ic_01_student_protect',
      'parent_student_link.trg_ic_04_link_check',
      'mark_approval.trg_ic_05_approval_check',
      'published_result.trg_ic_06_immutable_results',
      'payment_allocation.trg_ic_08_09_alloc_check',
      'seat_reservation.trg_ic_10_seat_lock',
      'receipt.trg_ic_13_receipt_check',
      'attendance_record.trg_ic_14_attendance_nodelete',
      'audit_log.trg_ic_14_audit_immutable',
    ]);
  });

  it('has every IC check constraint, validated', async () => {
    const rows = await prisma.$queryRaw<Array<{ guard: string }>>`
      SELECT conrelid::regclass::text || '.' || conname AS guard FROM pg_constraint
       WHERE contype = 'c' AND convalidated AND conname LIKE 'chk_ic_%' ORDER BY conname`;
    expect(rows.map((r) => r.guard)).toEqual([
      'parent_student_link.chk_ic_04_verified_access_flags',
      'appointment.chk_ic_11_appointment_dates',
      'monthly_obligation.chk_ic_12_positive_period',
    ]);
  });
});
