import { describe, expect, it, vi, beforeEach } from 'vitest';
import { EntranceAssessmentService } from '../../src/admissions/entrance-assessment.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SystemConfigService } from '../../src/config/system-config.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('EntranceAssessmentService (UC-07, BR-034)', () => {
  let service: EntranceAssessmentService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;
  let mockConfig: SystemConfigService;

  beforeEach(() => {
    mockPrisma = {
      application: {
        findUnique: vi.fn(),
        update: vi.fn().mockResolvedValue({ id: 'app_1' }),
      },
    } as unknown as PrismaService;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    mockConfig = {
      getNumber: vi.fn().mockResolvedValue(60), // Configured pass threshold: 60%
    } as unknown as SystemConfigService;

    service = new EntranceAssessmentService(mockPrisma, mockAudit, mockConfig);
  });

  it('rejects assessment scheduled in the past', async () => {
    vi.spyOn(mockPrisma.application, 'findUnique').mockResolvedValue({
      id: 'app_1',
    } as never);

    await expect(
      service.scheduleAssessment(
        {
          applicationId: 'app_1',
          assessmentType: 'WrittenExam',
          scheduledAt: new Date(Date.now() - 100000), // past
          venue: 'Room 101',
        },
        'officer_user',
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('records score and dynamically evaluates passing threshold (BR-034)', async () => {
    vi.spyOn(mockPrisma.application, 'findUnique').mockResolvedValue({
      id: 'app_1',
    } as never);

    // Score 65 >= threshold 60 -> Passed
    const passingResult = await service.recordScore({
      applicationId: 'app_1',
      score: 65,
      notes: 'Strong analytical skills',
      evaluatorUserId: 'officer_user',
    });

    expect(passingResult.isPassed).toBe(true);
    expect(passingResult.score).toBe(65);

    // Score 55 < threshold 60 -> Failed
    const failingResult = await service.recordScore({
      applicationId: 'app_1',
      score: 55,
      notes: 'Below threshold',
      evaluatorUserId: 'officer_user',
    });

    expect(failingResult.isPassed).toBe(false);
  });

  it('rejects score outside 0 to 100 range', async () => {
    await expect(
      service.recordScore({
        applicationId: 'app_1',
        score: 105,
        evaluatorUserId: 'officer_user',
      }),
    ).rejects.toThrow(SmisDomainError);
  });
});
