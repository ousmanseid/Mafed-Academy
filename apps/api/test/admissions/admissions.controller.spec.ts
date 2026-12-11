import { describe, expect, it, vi, beforeEach } from 'vitest';
import { AdmissionsController } from '../../src/admissions/admissions.controller.js';
import { AdmissionCampaignService } from '../../src/admissions/admission-campaign.service.js';
import { AdmissionApplicationService } from '../../src/admissions/admission-application.service.js';
import { DocumentVerificationService } from '../../src/admissions/document-verification.service.js';
import { AdmissionDecisionService } from '../../src/admissions/admission-decision.service.js';
import { SeatReservationService } from '../../src/admissions/seat-reservation.service.js';
import { OfferAcceptanceService } from '../../src/admissions/offer-acceptance.service.js';

describe('AdmissionsController (MOD-02, UC-05..UC-11)', () => {
  let controller: AdmissionsController;
  let mockCampaign: AdmissionCampaignService;
  let mockApplication: AdmissionApplicationService;
  let mockDocVerification: DocumentVerificationService;
  let mockDecision: AdmissionDecisionService;
  let mockReservation: SeatReservationService;
  let mockOfferAcceptance: OfferAcceptanceService;

  beforeEach(() => {
    mockCampaign = {
      createCampaign: vi.fn().mockResolvedValue({ id: 'camp_1' }),
      getActiveCampaign: vi.fn().mockResolvedValue({ id: 'camp_1', name: '2026/27 Campaign' }),
    } as unknown as AdmissionCampaignService;

    mockApplication = {
      submitApplication: vi.fn().mockResolvedValue({ id: 'app_1', applicationNumber: 'APP-2026-0001' }),
    } as unknown as AdmissionApplicationService;

    mockDocVerification = {
      verifyDocument: vi.fn().mockResolvedValue({ id: 'doc_1', verificationStatus: 'Verified' }),
      rejectDocument: vi.fn().mockResolvedValue({ id: 'doc_1', verificationStatus: 'Rejected' }),
    } as unknown as DocumentVerificationService;

    mockDecision = {
      recordDecision: vi.fn().mockResolvedValue({ id: 'app_1', status: 'Accepted' }),
    } as unknown as AdmissionDecisionService;

    mockReservation = {
      issueOffer: vi.fn().mockResolvedValue({ id: 'off_1', status: 'OfferIssued' }),
    } as unknown as SeatReservationService;

    mockOfferAcceptance = {
      acceptOffer: vi.fn().mockResolvedValue({ success: true, registrationFeeAmount: 500 }),
      declineOffer: vi.fn().mockResolvedValue({ success: true }),
    } as unknown as OfferAcceptanceService;

    controller = new AdmissionsController(
      mockCampaign,
      mockApplication,
      mockDocVerification,
      mockDecision,
      mockReservation,
      mockOfferAcceptance,
    );
  });

  it('delegates getActiveCampaign to AdmissionCampaignService', async () => {
    const res = await controller.getActiveCampaign();
    expect(res).toEqual({ id: 'camp_1', name: '2026/27 Campaign' });
    expect(mockCampaign.getActiveCampaign).toHaveBeenCalled();
  });

  it('verifies applicant document through DocumentVerificationService (UC-06)', async () => {
    const fakeSession = { userId: 'officer_1', actorCode: 'ACT_04' } as any;
    const res = await controller.verifyDocument('doc_1', { notes: 'Verified valid stamp' }, fakeSession);
    expect(res.verificationStatus).toBe('Verified');
    expect(mockDocVerification.verifyDocument).toHaveBeenCalledWith({
      documentId: 'doc_1',
      reviewerUserId: 'officer_1',
      notes: 'Verified valid stamp',
      flagDismissalReason: undefined,
    });
  });

  it('records admission decision through AdmissionDecisionService (UC-08)', async () => {
    const fakeSession = { userId: 'officer_1', actorCode: 'ACT_04' } as any;
    const res = await controller.recordDecision(
      {
        applicationId: '123e4567-e89b-12d3-a456-426614174000',
        outcome: 'Accepted',
      },
      fakeSession,
    );
    expect((res as any).status).toBe('Accepted');
    expect(mockDecision.recordDecision).toHaveBeenCalledWith(
      {
        applicationId: '123e4567-e89b-12d3-a456-426614174000',
        outcome: 'Accepted',
        reason: undefined,
      },
      'officer_1',
    );
  });

  it('accepts offer through OfferAcceptanceService (UC-10, UC-11)', async () => {
    const fakeSession = { userId: 'applicant_1', actorCode: 'ACT_13' } as any;
    const res = await controller.acceptOffer('off_1', fakeSession);
    expect(res.success).toBe(true);
    expect(res.registrationFeeAmount).toBe(500);
    expect(mockOfferAcceptance.acceptOffer).toHaveBeenCalledWith('off_1', 'applicant_1');
  });

  it('declines offer through OfferAcceptanceService (UC-10)', async () => {
    const res = await controller.declineOffer('off_1', { reason: 'Relocating' });
    expect(res.success).toBe(true);
    expect(mockOfferAcceptance.declineOffer).toHaveBeenCalledWith('off_1', 'Relocating');
  });
  it('lists website contact inquiries newest first with clamped paging and mapped fields', async () => {
    const prisma = {
      systemConfig: {
        count: vi.fn().mockResolvedValue(1),
        findMany: vi.fn().mockResolvedValue([
          {
            key: 'contact.inquiry.INQ-2026-ABC123',
            updatedAt: new Date('2026-12-01T10:00:00Z'),
            valueJson: {
              referenceId: 'INQ-2026-ABC123',
              senderName: 'Abebe',
              senderEmail: 'abebe@example.com',
              subject: 'Grade 9 seats',
              message: 'Are seats still open?',
              status: 'Delivered',
              destinationEmail: 'office@example.com',
              submittedAt: '2026-12-01T10:00:00.000Z',
            },
          },
        ]),
      },
    };
    const withPrisma = new AdmissionsController(
      mockCampaign,
      mockApplication,
      mockDocVerification,
      mockDecision,
      mockReservation,
      mockOfferAcceptance,
      undefined,
      undefined,
      prisma as any,
    );
    const res = await withPrisma.listContactInquiries('seats', '500', '-3');
    expect(res.total).toBe(1);
    expect(res.rows[0]).toMatchObject({ referenceId: 'INQ-2026-ABC123', senderEmail: 'abebe@example.com', deliveryStatus: 'Delivered' });
    const args = prisma.systemConfig.findMany.mock.calls[0][0];
    expect(args.take).toBe(100);
    expect(args.skip).toBe(0);
    expect(args.where.category).toBe('ContactInquiries');
    expect(args.where.key).toEqual({ startsWith: 'contact.inquiry.' });
    expect(args.orderBy).toEqual({ updatedAt: 'desc' });
  });
});
