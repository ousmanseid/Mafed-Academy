import { describe, it, expect, vi } from 'vitest';
import { countByStatus, summarizeAttendance } from '../../src/attendance/attendance-summary.js';
import { AttendanceCorrectionService } from '../../src/attendance/attendance-correction.service.js';

describe('attendance summary', () => {
  it('counts a late student as attended and both kinds of absence as absent', () => {
    const totals = countByStatus(['Present', 'Present', 'Late', 'AbsentExcused', 'AbsentUnexcused'].map((status) => ({ status })));
    expect(summarizeAttendance(totals)).toEqual({ total: 5, present: 2, late: 1, absent: 1, excused: 1, rate: 60 });
  });
  it('is all zero without records', () => {
    expect(summarizeAttendance(null)).toMatchObject({ total: 0, rate: 0 });
  });
});

describe('explaining an absence', () => {
  const service = (status: string, existing: { status: string } | null, file: object | null = null) => {
    const create = vi.fn().mockResolvedValue({ id: 'e' });
    const prisma: any = {
      attendanceRecord: { findUnique: vi.fn().mockResolvedValue({ id: 'r', status }) },
      absenceExplanation: { findFirst: vi.fn().mockResolvedValue(existing), create },
      documentFile: { findFirst: vi.fn().mockResolvedValue(file) },
    };
    return { create, s: new AttendanceCorrectionService(prisma, { log: vi.fn() } as any) };
  };
  const dto = { attendanceRecordId: 'r', explanationText: 'Clinic' };

  it('stores one explanation for an absence', async () => {
    const { s, create } = service('AbsentUnexcused', null);
    await s.submitAbsenceExplanation(dto, 'u');
    expect(create).toHaveBeenCalledOnce();
  });
  it('refuses a second one, one for a present student, and a file somebody else uploaded', async () => {
    await expect(service('AbsentUnexcused', { status: 'Submitted' }).s.submitAbsenceExplanation(dto, 'u')).rejects.toThrow(/already with the school/);
    await expect(service('Present', null).s.submitAbsenceExplanation(dto, 'u')).rejects.toThrow(/Only an absence/);
    await expect(service('AbsentUnexcused', null).s.submitAbsenceExplanation({ ...dto, evidenceFileId: 'f' }, 'u')).rejects.toThrow(/upload it again/);
  });
});
