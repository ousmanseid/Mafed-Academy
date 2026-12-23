import { describe, expect, it, vi } from 'vitest';
import {
  SchoolReferenceService,
  buildSchoolSearchWhere,
  parseSchoolLevel,
  schoolNameKey,
} from '../../src/admissions/school-reference.service.js';
import { CurriculumService } from '../../src/academics/curriculum.service.js';

describe('previous-school search filtering (Parts 16 + 18)', () => {
  it('filters active schools of one level by every typed word', () => {
    expect(buildSchoolSearchWhere('PRIMARY', '  bole   junior ')).toEqual({
      level: 'PRIMARY',
      isActive: true,
      AND: [
        { name: { contains: 'bole', mode: 'insensitive' } },
        { name: { contains: 'junior', mode: 'insensitive' } },
      ],
    });
    expect(buildSchoolSearchWhere('SECONDARY', '')).toEqual({ level: 'SECONDARY', isActive: true });
  });

  it('parses levels and builds duplicate keys', () => {
    expect(parseSchoolLevel('primary')).toBe('PRIMARY');
    expect(parseSchoolLevel('High_School')).toBe('SECONDARY');
    expect(parseSchoolLevel('college')).toBeNull();
    expect(schoolNameKey('  Bole   Primary School ')).toBe('bole primary school');
  });

  it('public search requires a level and passes the level filter to the database', async () => {
    const prisma = { schoolReference: { findMany: vi.fn().mockResolvedValue([{ id: 's1', name: 'X' }]) } };
    const service = new SchoolReferenceService(prisma as never);
    await expect(service.searchPublic({ q: 'x' })).rejects.toThrow(/level/);
    const res = await service.searchPublic({ level: 'PRIMARY', q: 'bole', limit: '500' });
    expect(res.data).toHaveLength(1);
    const args = prisma.schoolReference.findMany.mock.calls[0]![0];
    expect(args.where).toMatchObject({ level: 'PRIMARY', isActive: true });
    expect(args.take).toBe(50);
  });

  it('imports only valid, non-duplicate rows and reports the rest', async () => {
    const createMany = vi.fn().mockResolvedValue({ count: 1 });
    const service = new SchoolReferenceService({ schoolReference: { createMany } } as never, { log: vi.fn() } as never);
    const res = await service.importMany(
      {
        source: 'Education Bureau list',
        schools: [
          { name: 'Alpha School', level: 'PRIMARY' },
          { name: ' alpha   school ', level: 'PRIMARY' },
          { name: 'Beta School', level: 'SECONDARY' },
          { name: 'X', level: 'PRIMARY' },
          { name: 'Gamma School', level: 'university' },
        ],
      },
      { userId: 'registrar' },
    );
    const data = createMany.mock.calls[0]![0].data;
    expect(data.map((d: any) => d.nameKey)).toEqual(['alpha school', 'beta school']);
    expect(data[0].source).toBe('Education Bureau list');
    expect(createMany.mock.calls[0]![0].skipDuplicates).toBe(true);
    expect(res.data).toMatchObject({ received: 5, created: 1, skippedExisting: 1 });
    expect(res.data.invalid.map((i: any) => i.row)).toEqual([4, 5]);
  });

  it('refuses a duplicate school on the same level', async () => {
    const prisma = {
      schoolReference: { findFirst: vi.fn().mockResolvedValue({ id: 'dup', name: 'Alpha School' }), create: vi.fn() },
    };
    const service = new SchoolReferenceService(prisma as never);
    await expect(service.create({ name: 'ALPHA school', level: 'PRIMARY' }, { userId: 'u' })).rejects.toThrow(/already on/);
    expect(prisma.schoolReference.create).not.toHaveBeenCalled();
  });
});

describe('high-school grade structure (Part 12)', () => {
  const service = (grade?: any) =>
    new CurriculumService(
      {
        grade: {
          findFirst: vi.fn().mockResolvedValue(null),
          findUnique: vi.fn().mockResolvedValue(grade ?? null),
          create: vi.fn(),
          update: vi.fn(),
        },
        section: { findFirst: vi.fn().mockResolvedValue(null) },
      } as never,
      { log: vi.fn() } as never,
    );

  it('creates only Grades 9–12', async () => {
    await expect(service().createGrade({ gradeNumber: 8 } as never, 'u')).rejects.toThrow(/Grades 9, 10, 11 and 12 only/);
    await expect(service().createGrade({ gradeNumber: 7 } as never, 'u')).rejects.toThrow();
  });

  it('never re-activates an older grade kept for history', async () => {
    await expect(
      service({ id: 'g8', gradeNumber: 8, name: 'Grade 8', isActive: false }).updateGrade('g8', { isActive: true }, 'u'),
    ).rejects.toThrow(/cannot be activated/);
  });

  it('creates sections only for active Grades 9–12', async () => {
    await expect(
      service({ id: 'g8', gradeNumber: 8, name: 'Grade 8', isActive: false }).createSection(
        { academicYearId: 'y', gradeId: 'g8', name: '8A' },
        'u',
      ),
    ).rejects.toThrow(/Grades 9–12/);
  });
});
