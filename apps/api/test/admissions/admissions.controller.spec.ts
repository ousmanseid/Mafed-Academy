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
});
