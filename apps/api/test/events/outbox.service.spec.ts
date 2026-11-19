import { describe, expect, it, vi, beforeEach } from 'vitest';
import { OutboxService } from '../../src/events/outbox.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { OutboxEventType } from '@mafed/shared';

describe('OutboxService Transactional Publisher (DBR-04, EV-01..14)', () => {
  let service: OutboxService;
  let mockPrisma: PrismaService;

  beforeEach(() => {
    mockPrisma = {
      outboxEvent: {
        create: vi.fn().mockResolvedValue({ id: 'outbox_123' }),
      },
    } as unknown as PrismaService;

    service = new OutboxService(mockPrisma);
  });

  it('emits an outbox event with Pending status and serialized payload', async () => {
    await service.emit({
      eventType: OutboxEventType.EV_01_APPLICATION_SUBMITTED,
      aggregateType: 'AdmissionApplication',
      aggregateId: 'app_999',
      payload: {
        applicationId: 'app_999',
        applicantName: 'Tadesse Bekele',
        gradeNumber: 9,
      },
    });

    expect(mockPrisma.outboxEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        eventType: OutboxEventType.EV_01_APPLICATION_SUBMITTED,
        aggregateType: 'AdmissionApplication',
        aggregateId: 'app_999',
        status: 'Pending',
        retryCount: 0,
        payload: expect.objectContaining({
          applicationId: 'app_999',
          applicantName: 'Tadesse Bekele',
          gradeNumber: 9,
        }),
      }),
    });
  });

  it('delegates outbox event creation to transaction client tx when provided', async () => {
    const mockTx = {
      outboxEvent: {
        create: vi.fn().mockResolvedValue({ id: 'outbox_tx_123' }),
      },
    };

    await service.emit(
      {
        eventType: OutboxEventType.EV_06_RESULTS_PUBLISHED,
        aggregateType: 'AcademicAssessment',
        aggregateId: 'term_1_results',
        payload: { publishedBy: 'Registrar', academicYear: '2018 E.C.' },
      },
      mockTx as never,
    );

    expect(mockTx.outboxEvent.create).toHaveBeenCalledTimes(1);
    expect(mockPrisma.outboxEvent.create).not.toHaveBeenCalled();
  });
});
