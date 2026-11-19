import { describe, it, expect, beforeEach, vi } from 'vitest';
import { StudentServicesController } from '../../src/student-services/student-services.controller.js';
import type { SmisSession } from '../../src/auth/session.service.js';

describe('StudentServicesController (MOD-14, FR-023, UC-46)', () => {
  let controller: StudentServicesController;
  let mockIdCardService: any;
  let mockServicesService: any;

  const mockSession: SmisSession = {
    sessionId: 'sess-stu-serv-1',
    userId: '00000000-0000-0000-0000-000000000001',
    primaryActor: 'ACT-04',
    activeActors: ['ACT-04'],
    roles: ['Registrar'],
    permissions: ['students:manage'],
    impersonatorUserId: null,
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + 3600000),
  };

  beforeEach(() => {
    mockIdCardService = {
      issueDigitalCard: vi.fn().mockResolvedValue({
        id: 'card-1',
        cardSerial: 'MAFED-ID-2026-000001',
        status: 'Active',
      }),
      verifyDigitalCard: vi.fn().mockResolvedValue({
        valid: true,
        studentName: 'Dawit Abebe',
        cardSerial: 'MAFED-ID-2026-000001',
      }),
      revokeCard: vi.fn().mockResolvedValue({
        cardSerial: 'MAFED-ID-2026-000001',
        status: 'Revoked',
      }),
    };

    mockServicesService = {
      requestDocument: vi.fn().mockResolvedValue({
        id: 'doc-1',
        status: 'Submitted',
      }),
      listDocumentRequests: vi.fn().mockResolvedValue([{ id: 'doc-1' }]),
      logLostFoundItem: vi.fn().mockResolvedValue({
        id: 'lf-1',
        status: 'Logged',
      }),
      claimLostFoundItem: vi.fn().mockResolvedValue({
        id: 'lf-1',
        status: 'Claimed',
      }),
      listLostFoundItems: vi.fn().mockResolvedValue([{ id: 'lf-1' }]),
      listTransportRoutes: vi.fn().mockResolvedValue([{ id: 'route-1' }]),
      searchLibraryResources: vi.fn().mockResolvedValue([{ id: 'book-1' }]),
    };

    controller = new StudentServicesController(mockIdCardService, mockServicesService);
  });

  it('delegates digital ID card issuance and verification (FR-023, TC-064)', async () => {
    const card = await controller.issueDigitalCard(
      '00000000-0000-0000-0000-000000000002',
      mockSession,
    );
    expect(card.cardSerial).toBe('MAFED-ID-2026-000001');

    const verify = await controller.verifyDigitalCard('MAFED-ID-2026-000001');
    expect(verify.valid).toBe(true);
    expect(verify.studentName).toBe('Dawit Abebe');
  });

  it('delegates document requests and lost-and-found management (UC-46)', async () => {
    const docReq = await controller.requestDocument(
      {
        studentId: '00000000-0000-0000-0000-000000000003',
        docType: 'Transcript',
      },
      mockSession,
    );
    expect(docReq.status).toBe('Submitted');

    const lf = await controller.logLostFoundItem(
      {
        itemTitle: 'Scientific Calculator fx-991',
        foundLocation: 'Science Lab 2',
      },
      mockSession,
    );
    expect(lf.status).toBe('Logged');
  });
});
