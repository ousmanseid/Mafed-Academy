import { describe, expect, it, vi, beforeEach } from 'vitest';
import { AcademicYearService } from '../../src/academics/academic-year.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('AcademicYearService (MOD-04, BR-015, TC-020)', () => {
  let service: AcademicYearService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;

  beforeEach(() => {
    mockPrisma = {
      academicYear: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
      },
      term: {
        findUnique: vi.fn(),
        create: vi.fn(),
      },
      $transaction: vi.fn(async (cb) => {
        const fakeTx = {
          academicYear: {
            updateMany: vi.fn().mockResolvedValue({ count: 1 }),
            update: vi.fn().mockResolvedValue({ id: 'ay_1', isCurrent: true }),
            create: vi.fn().mockResolvedValue({
              id: 'ay_1',
              code: '2026-2027',
              name: '2026/2027 Academic Year',
              isCurrent: true,
            }),
          },
        };
        return await cb(fakeTx);
      }),
    } as unknown as PrismaService;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    service = new AcademicYearService(mockPrisma, mockAudit);
  });

  it('rejects academic year creation if start date >= end date', async () => {
    await expect(
      service.createAcademicYear(
        {
          code: '2026-2027',
          name: 'Academic Year 2026/2027',
          startDate: '2027-06-30',
          endDate: '2026-09-01',
        },
        'user_1',
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('rejects a year whose dates overlap another one', async () => {
    vi.spyOn(mockPrisma.academicYear, 'findFirst').mockResolvedValue({ name: '2027/2028', startDate: new Date('2027-09-01'), endDate: new Date('2028-06-30') } as never);
    await expect(
      service.createAcademicYear({ code: '2028-2029', name: '2028/2029', startDate: '2027-09-01', endDate: '2028-06-30' }, 'user_1'),
    ).rejects.toThrow(/overlap 2027\/2028/);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects duplicate academic year code', async () => {
    vi.spyOn(mockPrisma.academicYear, 'findUnique').mockResolvedValue({ id: 'ay_exist' } as never);

    await expect(
      service.createAcademicYear(
        {
          code: '2026-2027',
          name: 'Academic Year 2026/2027',
          startDate: '2026-09-01',
          endDate: '2027-06-30',
        },
        'user_1',
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('creates academic year with mutual exclusivity on isCurrent (BR-015, TC-020)', async () => {
    vi.spyOn(mockPrisma.academicYear, 'findUnique').mockResolvedValue(null);

    const result = await service.createAcademicYear(
      {
        code: '2026-2027',
        name: 'Academic Year 2026/2027',
        startDate: '2026-09-01',
        endDate: '2027-06-30',
        isCurrent: true,
      },
      'user_1',
    );

    expect(result.code).toBe('2026-2027');
    expect(result.isCurrent).toBe(true);
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'AcademicYear',
        action: 'CREATE',
      }),
      expect.anything(),
    );
  });

  it('rejects term creation if term dates are outside academic year boundaries', async () => {
    vi.spyOn(mockPrisma.academicYear, 'findUnique').mockResolvedValue({
      id: 'ay_1',
      code: '2026-2027',
      startDate: new Date('2026-09-01'),
      endDate: new Date('2027-06-30'),
    } as never);

    await expect(
      service.createTerm(
        {
          academicYearId: 'ay_1',
          name: 'Semester 1',
          sequenceNo: 1,
          startDate: '2026-08-01', // Before academic year starts!
          endDate: '2027-01-30',
        },
        'user_1',
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('creates term successfully within academic year date range', async () => {
    vi.spyOn(mockPrisma.academicYear, 'findUnique').mockResolvedValue({
      id: 'ay_1',
      code: '2026-2027',
      startDate: new Date('2026-09-01'),
      endDate: new Date('2027-06-30'),
    } as never);

    vi.spyOn(mockPrisma.term, 'findUnique').mockResolvedValue(null);
    vi.spyOn(mockPrisma.term, 'create').mockResolvedValue({
      id: 'term_1',
      academicYearId: 'ay_1',
      name: 'Semester 1',
      sequenceNo: 1,
    } as never);

    const term = await service.createTerm(
      {
        academicYearId: 'ay_1',
        name: 'Semester 1',
        sequenceNo: 1,
        startDate: '2026-09-15',
        endDate: '2027-01-30',
      },
      'user_1',
    );

    expect(term.name).toBe('Semester 1');
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'Term',
        action: 'CREATE',
      }),
    );
  });

  it('ensureStandardSemesters creates missing Semester 1 and Semester 2 idempotently on existing year', async () => {
    const createdTerms: any[] = [];
    (mockPrisma.academicYear.findUnique as any).mockResolvedValue({
      id: 'ay_1',
      code: '2026-2027',
      status: 'Active',
      startDate: new Date('2026-08-31'),
      endDate: new Date('2027-07-29'),
      terms: [],
    });
    (mockPrisma as any).term = {
      findMany: vi.fn().mockImplementation(async () => createdTerms),
      createMany: vi.fn().mockImplementation(async ({ data }: any) => {
        createdTerms.push(...data);
        return { count: data.length };
      }),
    };
    (mockPrisma.$transaction as any).mockImplementation(async (cb: any) =>
      cb({ term: (mockPrisma as any).term }),
    );

    const res = await service.ensureStandardSemesters('ay_1', 'reg_1');
    expect(res.added).toBe(2);
    expect(res.terms.map((t: any) => `${t.sequenceNo}:${t.name}`)).toEqual(['1:Semester 1', '2:Semester 2']);
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'AcademicYear',
        action: 'STANDARD_SEMESTERS_CREATED',
      }),
      expect.anything(),
    );
  });
});
