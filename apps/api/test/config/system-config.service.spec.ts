import { describe, expect, it, vi, beforeEach } from 'vitest';
import { SystemConfigService } from '../../src/config/system-config.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';

describe('SystemConfigService Dynamic Policies (BR-034, D-21..D-67)', () => {
  let service: SystemConfigService;
  let mockPrisma: PrismaService;

  beforeEach(() => {
    mockPrisma = {
      systemConfig: {
        findUnique: vi.fn(),
        findMany: vi.fn().mockResolvedValue([
          { key: 'PASSING_SCORE_PERCENTAGE', valueJson: 50 },
          { key: 'CLASSROOM_SEAT_CEILING_DEFAULT', valueJson: 35 },
          { key: 'KELEME_AI_ENABLED', valueJson: true },
          { key: 'ACADEMIC_CALENDAR_DEFAULT_YEAR', valueJson: '2018 E.C.' },
        ]),
        upsert: vi.fn().mockResolvedValue({}),
      },
    } as unknown as PrismaService;

    service = new SystemConfigService(mockPrisma);
  });

  it('retrieves typed numbers, booleans, and strings with type coercion', async () => {
    const passMark = await service.getNumber('PASSING_SCORE_PERCENTAGE', 50);
    expect(passMark).toBe(50);

    const seatCap = await service.getNumber('CLASSROOM_SEAT_CEILING_DEFAULT', 30);
    expect(seatCap).toBe(35);

    const aiEnabled = await service.getBoolean('KELEME_AI_ENABLED', false);
    expect(aiEnabled).toBe(true);

    const year = await service.getString('ACADEMIC_CALENDAR_DEFAULT_YEAR');
    expect(year).toBe('2018 E.C.');
  });

  it('falls back to default value when configuration key is missing', async () => {
    const customSetting = await service.getNumber('NON_EXISTENT_FEE_KEY', 1500);
    expect(customSetting).toBe(1500);
  });

  it('updates configuration dynamically via upsert and updates cache', async () => {
    await service.set('PASSING_SCORE_PERCENTAGE', 60, 'admin_person', 'Updated passing threshold');

    expect(mockPrisma.systemConfig.upsert).toHaveBeenCalledWith({
      where: { key: 'PASSING_SCORE_PERCENTAGE' },
      update: expect.objectContaining({
        valueJson: 60,
        updatedByUserId: 'admin_person',
      }),
      create: expect.objectContaining({
        key: 'PASSING_SCORE_PERCENTAGE',
        valueJson: 60,
        category: 'General',
      }),
    });

    const updated = await service.getNumber('PASSING_SCORE_PERCENTAGE', 50);
    expect(updated).toBe(60);
  });
});
