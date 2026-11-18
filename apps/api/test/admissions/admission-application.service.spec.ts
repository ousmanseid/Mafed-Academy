import { describe, expect, it, vi, beforeEach } from 'vitest';
import { AdmissionApplicationService } from '../../src/admissions/admission-application.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { OutboxService } from '../../src/events/outbox.service.js';
import { SeatCapacityService } from '../../src/admissions/seat-capacity.service.js';
import { OutboxEventType, SmisDomainError } from '@mafed/shared';

describe('AdmissionApplicationService (BR-001, PR-03, UC-05, EV-01)', () => {
  let service: AdmissionApplicationService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;
  let mockOutbox: OutboxService;
  let mockCapacity: SeatCapacityService;

  beforeEach(() => {
    mockPrisma = {
      admissionCampaign: {
        findUnique: vi.fn(),
      },
      application: {
        count: vi.fn().mockResolvedValue(4),
        findUnique: vi.fn(),
      },
      $transaction: vi.fn(async (cb) => {
        const fakeTx = {
          person: {
            create: vi.fn().mockResolvedValue({ id: 'person_applicant_1' }),
          },
          application: {
            create: vi.fn().mockImplementation(({ data }) =>
              Promise.resolve({ id: 'app_new_1', ...data }),
            ),
          },
        };
        return await cb(fakeTx);
      }),
    } as unknown as PrismaService;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    mockOutbox = {
      emit: vi.fn().mockResolvedValue(undefined),
    } as unknown as OutboxService;

    mockCapacity = {
      assertSeatAvailable: vi.fn().mockResolvedValue(undefined),
    } as unknown as SeatCapacityService;

    service = new AdmissionApplicationService(mockPrisma, mockAudit, mockOutbox, mockCapacity);
  });

  const validPayload = {
    campaignId: 'camp_2018',
    targetGradeId: 'grade_9',
    pathway: 'New' as const,
    applicant: {
      firstName: 'Almaz',
      middleName: 'Kebede',
      lastName: 'Tadesse',
      gender: 'Female' as const,
      primaryPhone: '+251911223344',
      primaryEmail: 'almaz@example.com',
    },
  };

  it('rejects submission if campaign is not active or window has closed', async () => {
    vi.spyOn(mockPrisma.admissionCampaign, 'findUnique').mockResolvedValue({
      id: 'camp_2018',
      status: 'Closed',
    } as never);

    await expect(service.submitApplication(validPayload, 'user_parent_1')).rejects.toThrow(
      SmisDomainError,
    );
  });

  it('submits application atomically with formatted number and outbox event EV-01 (BR-001)', async () => {
    vi.spyOn(mockPrisma.admissionCampaign, 'findUnique').mockResolvedValue({
      id: 'camp_2018',
      status: 'Active',
      opensAt: new Date(Date.now() - 100000),
      closesAt: new Date(Date.now() + 100000),
    } as never);

    const result = await service.submitApplication(validPayload, 'user_parent_1');

    // Count is 4, so next application number is APP-<YEAR>-0005
    expect(result.applicationNumber).toMatch(/^APP-\d{4}-0005$/);
    expect(result.status).toBe('Submitted');
    expect(mockCapacity.assertSeatAvailable).toHaveBeenCalledWith(
      'camp_2018',
      'grade_9',
      undefined,
    );
    expect(mockOutbox.emit).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: OutboxEventType.EV_01_APPLICATION_SUBMITTED,
        aggregateType: 'Application',
      }),
      expect.anything(),
    );
    expect(mockAudit.log).toHaveBeenCalledTimes(1);
  });
});
