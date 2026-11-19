import { describe, it, expect, beforeEach, vi } from 'vitest';
import { DisciplinaryCaseService } from '../../src/governance/disciplinary-case.service.js';

describe('DisciplinaryCaseService (MOD-11, WF-17, ACT-03, ACT-10)', () => {
  let service: DisciplinaryCaseService;
  let mockPrisma: any;
  let mockAudit: any;

  beforeEach(() => {
    mockPrisma = {
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
      disciplinaryCase: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      student: {
        findUnique: vi.fn(),
      },
      academicYear: {
        findUnique: vi.fn(),
      },
    };

    mockAudit = {
      log: vi.fn().mockResolvedValue({ id: 'aud-1' }),
    };

    service = new DisciplinaryCaseService(mockPrisma, mockAudit);
  });

  it('records disciplinary incident case in Open status with audit log (WF-17)', async () => {
    mockPrisma.student.findUnique.mockResolvedValue({
      id: 'stud-1',
      person: { firstName: 'Yared', fatherName: 'Mulugeta' },
    });
    mockPrisma.academicYear.findUnique.mockResolvedValue({ id: 'ay-2026' });

    mockPrisma.disciplinaryCase.create.mockImplementation(async ({ data }: any) => ({
      id: 'case-101',
      ...data,
      createdAt: new Date(),
    }));

    const result = await service.recordCase(
      {
        studentId: 'stud-1',
        academicYearId: 'ay-2026',
        summary: 'Repeated unauthorized absence from laboratory sessions',
        severity: 'Moderate',
      },
      'teacher-1',
    );

    expect(result.id).toBe('case-101');
    expect(result.status).toBe('Open');
    expect(result.severity).toBe('Moderate');
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'DISCIPLINARY_CASE_RECORDED',
        entityId: 'case-101',
      }),
      expect.anything(),
    );
  });

  it('rejects recording case with invalid severity level', async () => {
    await expect(
      service.recordCase(
        {
          studentId: 'stud-1',
          academicYearId: 'ay-2026',
          summary: 'Valid summary with enough characters',
          severity: 'Critical' as any, // Not in Minor, Moderate, Major, Severe
        },
        'teacher-1',
      ),
    ).rejects.toThrow(/Invalid disciplinary severity/);
  });

  it('transitions case status through formal investigation lifecycle', async () => {
    mockPrisma.disciplinaryCase.findUnique.mockResolvedValue({
      id: 'case-101',
      status: 'Open',
      studentId: 'stud-1',
      student: { person: { firstName: 'Yared' } },
    });

    mockPrisma.disciplinaryCase.update.mockResolvedValue({
      id: 'case-101',
      status: 'Investigating',
    });

    const result = await service.transitionStatus(
      {
        caseId: 'case-101',
        newStatus: 'Investigating',
        notes: 'Assigned to Grade 10 disciplinary committee',
      },
      'head-of-grade-1',
    );

    expect(result.status).toBe('Investigating');
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'DISCIPLINARY_CASE_STATUS_TRANSITIONED',
        details: expect.objectContaining({
          previousStatus: 'Open',
          newStatus: 'Investigating',
        }),
      }),
      expect.anything(),
    );
  });

  it('prevents transitioning closed cases unless appeal is lodged', async () => {
    mockPrisma.disciplinaryCase.findUnique.mockResolvedValue({
      id: 'case-101',
      status: 'Closed',
      studentId: 'stud-1',
    });

    await expect(
      service.transitionStatus(
        { caseId: 'case-101', newStatus: 'Investigating' },
        'teacher-1',
      ),
    ).rejects.toThrow(/Cannot transition a Closed disciplinary case/);
  });
});
