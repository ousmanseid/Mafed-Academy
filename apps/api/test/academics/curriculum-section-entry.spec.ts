import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CurriculumService } from '../../src/academics/curriculum.service.js';

/** A stopped course of one section, next to (or without) the same course of the whole grade. */
describe('Course entries of one section', () => {
  const entry = {
    id: 'c-section',
    academicYearId: 'y1',
    gradeId: 'g10',
    streamId: null,
    sectionId: 'sec-a',
    subjectId: 'math',
    semester: 'Both',
    weeklyPeriods: 3,
    maxMarks: 100,
    isActive: false,
    academicYear: { status: 'Active' },
    subject: { name: 'Mathematics', isActive: true },
  };
  let prisma: any;
  let service: CurriculumService;

  beforeEach(() => {
    prisma = {
      curriculum: {
        findUnique: vi.fn().mockResolvedValue(entry),
        findFirst: vi.fn().mockResolvedValue(null),
        findMany: vi.fn().mockResolvedValue([]),
        update: vi.fn().mockImplementation(async ({ data }: any) => ({ ...entry, ...data })),
      },
      section: { findMany: vi.fn().mockResolvedValue([{ id: 'sec-a', name: 'Section A' }]) },
    };
    service = new CurriculumService(prisma, { log: vi.fn().mockResolvedValue(undefined) } as any);
  });

  it('is not activated while the whole grade takes the course', async () => {
    prisma.curriculum.findFirst.mockResolvedValue({ id: 'c-grade' });
    await expect(service.updateCurriculumItem('c-section', { isActive: true }, 'u1')).rejects.toThrow(/already a course of the whole grade/);
    expect(prisma.curriculum.findFirst.mock.calls[0][0].where).toMatchObject({ gradeId: 'g10', subjectId: 'math', sectionId: null, isActive: true });
    expect(prisma.curriculum.update).not.toHaveBeenCalled();
  });

  it('is activated when the whole grade does not take the course', async () => {
    const saved = await service.updateCurriculumItem('c-section', { isActive: true }, 'u1');
    expect(saved.isActive).toBe(true);
  });

  it('does not check anything for a whole-grade entry', async () => {
    prisma.curriculum.findUnique.mockResolvedValue({ ...entry, sectionId: null });
    await service.updateCurriculumItem('c-section', { isActive: true }, 'u1');
    expect(prisma.curriculum.findFirst).not.toHaveBeenCalled();
  });

  it('is listed with the name of its section', async () => {
    prisma.curriculum.findMany.mockResolvedValue([entry, { ...entry, id: 'c-grade', sectionId: null, isActive: true }]);
    const rows = await service.getCurriculumForGrade('y1', 'g10', '', undefined, true);
    expect(rows.map((r) => r.sectionName)).toEqual(['Section A', null]);
  });
});
