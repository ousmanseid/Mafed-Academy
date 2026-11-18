import { describe, it, expect, beforeEach, vi } from 'vitest';
import { InstitutionalRequestService } from '../../src/communications/institutional-request.service.js';

describe('InstitutionalRequestService (MOD-13, WF-17, TC-054, TC-072)', () => {
  let service: InstitutionalRequestService;
  let mockPrisma: any;
  let mockAudit: any;

  beforeEach(() => {
    mockPrisma = {
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
      institutionalRequest: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
        count: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      requestComment: {
        create: vi.fn(),
      },
    };

    mockAudit = {
      log: vi.fn().mockResolvedValue({ id: 'aud-1' }),
    };

    service = new InstitutionalRequestService(mockPrisma, mockAudit);
  });

  it('submits request with sequential REQ ticket number and computes SLA due date (TC-054, TC-072)', async () => {
    const currentYear = new Date().getFullYear();
    mockPrisma.institutionalRequest.count.mockResolvedValue(15);

    mockPrisma.institutionalRequest.create.mockImplementation(async ({ data }: any) => ({
      id: 'req-1',
      ...data,
      createdAt: new Date(),
    }));

    const result = await service.submitRequest(
      {
        category: 'FeeClarification',
        priority: 'HIGH', // SLA: 48h
        initialMessage: 'Clarification requested on transport fee for Meskerem',
      },
      'parent-user-1',
    );

    expect(result.ticketNumber).toBe(`REQ-${currentYear}-000016`);
    expect(result.status).toBe('Submitted');
    expect(result.priority).toBe('HIGH');
    expect(result.dueAt).toBeInstanceOf(Date);

    // Initial comment created
    expect(mockPrisma.requestComment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        requestId: 'req-1',
        authorUserId: 'parent-user-1',
        bodySanitized: 'Clarification requested on transport fee for Meskerem',
        isInternalNote: false,
      }),
    });

    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'INSTITUTIONAL_REQUEST_SUBMITTED',
        entityId: 'req-1',
      }),
      expect.anything(),
    );
  });

  it('assigns request to staff officer', async () => {
    mockPrisma.institutionalRequest.findUnique.mockResolvedValue({
      id: 'req-1',
      status: 'Submitted',
    });

    mockPrisma.institutionalRequest.update.mockResolvedValue({
      id: 'req-1',
      status: 'Assigned',
      ownerUserId: 'staff-officer-1',
    });

    const result = await service.assignRequest('req-1', 'staff-officer-1', 'admin-1');

    expect(result.status).toBe('Assigned');
    expect(mockAudit.log).toHaveBeenCalled();
  });

  it('adds sanitized internal note and filters internal notes from non-staff view', async () => {
    mockPrisma.institutionalRequest.findUnique.mockResolvedValue({
      id: 'req-1',
      status: 'Assigned',
      comments: [
        { id: 'c-1', bodySanitized: 'Parent inquiry', isInternalNote: false },
      ],
    });

    mockPrisma.requestComment.create.mockImplementation(async ({ data }: any) => ({
      id: 'c-2',
      ...data,
    }));

    const comment = await service.addComment(
      'req-1',
      {
        body: 'Internal audit note: student received partial scholarship',
        isInternalNote: true,
      },
      'staff-officer-1',
    );

    expect(comment.isInternalNote).toBe(true);

    // Non-staff view query passes where: { isInternalNote: false }
    await service.getRequestById('req-1', false);
    expect(mockPrisma.institutionalRequest.findUnique).toHaveBeenCalledWith({
      where: { id: 'req-1' },
      include: {
        comments: {
          where: { isInternalNote: false },
          orderBy: { createdAt: 'asc' },
        },
        attachments: true,
      },
    });
  });

  it('resolves and closes request with justification reason', async () => {
    mockPrisma.institutionalRequest.findUnique.mockResolvedValue({
      id: 'req-1',
      status: 'InProgress',
    });

    mockPrisma.institutionalRequest.update.mockResolvedValue({
      id: 'req-1',
      status: 'Closed',
      closureReason: 'Tuition adjustment voucher delivered to parent',
    });

    const closed = await service.closeRequest(
      'req-1',
      'Tuition adjustment voucher delivered to parent',
      'staff-officer-1',
    );

    expect(closed.status).toBe('Closed');
    expect(mockAudit.log).toHaveBeenCalled();
  });
});
