import { describe, expect, it, vi, beforeEach } from 'vitest';
import { AdmissionCampaignService } from '../../src/admissions/admission-campaign.service.js';
import { SeatCapacityService } from '../../src/admissions/seat-capacity.service.js';
import { AdmissionApplicationService } from '../../src/admissions/admission-application.service.js';
import { DocumentScreeningService } from '../../src/admissions/document-screening.service.js';
import { DocumentVerificationService } from '../../src/admissions/document-verification.service.js';
import { TransferVerificationService } from '../../src/admissions/transfer-verification.service.js';
import { EntranceAssessmentService } from '../../src/admissions/entrance-assessment.service.js';
import { AdmissionDecisionService } from '../../src/admissions/admission-decision.service.js';
import { SeatReservationService } from '../../src/admissions/seat-reservation.service.js';
import { OfferAcceptanceService } from '../../src/admissions/offer-acceptance.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { OutboxService } from '../../src/events/outbox.service.js';
import { SystemConfigService } from '../../src/config/system-config.service.js';
import { OutboxEventType, SmisDomainError } from '@mafed/shared';

// Registration fees quoted at offer acceptance come from the approved tariff (Registration + Enrollment items).
vi.mock('../../src/finance/admission-fee.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/finance/admission-fee.js')>()),
  registrationFeeItemsFor: vi.fn(async () => ({ items: [{ amountEtb: 650 }, { amountEtb: 150 }] })),
}));

describe('Admissions Integration Suite (WF-01, WF-02, TC-005..TC-010, UAT-01)', () => {
  let prisma: PrismaService;
  let audit: AuditLogService;
  let outbox: OutboxService;
  let config: SystemConfigService;

  let campaignService: AdmissionCampaignService;
  let capacityService: SeatCapacityService;
  let appService: AdmissionApplicationService;
  let docScreeningService: DocumentScreeningService;
  let docVerificationService: DocumentVerificationService;
  let transferService: TransferVerificationService;
  let assessmentService: EntranceAssessmentService;
  let decisionService: AdmissionDecisionService;
  let reservationService: SeatReservationService;
  let acceptanceService: OfferAcceptanceService;

  beforeEach(() => {
    prisma = {
      admissionCampaign: {
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
      },
      seatCapacity: {
        findFirst: vi.fn(),
        update: vi.fn(),
      },
      application: {
        findUnique: vi.fn(),
        count: vi.fn().mockResolvedValue(0),
        update: vi.fn(),
      },
      applicationDocument: {
        findUnique: vi.fn(),
        findMany: vi.fn().mockResolvedValue([]),
        create: vi.fn(),
        update: vi.fn(),
      },
      transferRecord: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      assessmentScore: {
        findUnique: vi.fn(),
        upsert: vi.fn(),
      },
      admissionDecision: {
        findUnique: vi.fn(),
        create: vi.fn(),
      },
      offer: {
        findUnique: vi.fn(),
        findMany: vi.fn().mockResolvedValue([]),
        create: vi.fn(),
        update: vi.fn(),
      },
      seatReservation: {
        create: vi.fn(),
        update: vi.fn(),
      },
      $transaction: vi.fn(async (cb) => {
        const tx = {
          person: { create: vi.fn().mockResolvedValue({ id: 'p_applicant' }) },
          application: {
            create: vi.fn().mockResolvedValue({ id: 'app_1', applicationNumber: 'APP-2026-0001' }),
            update: vi.fn().mockResolvedValue({ id: 'app_1' }),
          },
          seatCapacity: {
            update: vi.fn().mockResolvedValue({
              id: 'cap_g9',
              approvedSeats: 100,
              reservedSeats: 11,
              enrolledSeats: 20,
            }),
          },
          seatReservation: {
            create: vi.fn().mockResolvedValue({ id: 'res_1' }),
            update: vi.fn(),
          },
          offer: {
            create: vi.fn().mockResolvedValue({ id: 'off_1' }),
            update: vi.fn().mockResolvedValue({ id: 'off_1' }),
          },
          applicationDocument: { update: vi.fn() },
          documentVerification: { create: vi.fn().mockResolvedValue({ id: 'dv_1' }) },
          admissionDecision: { create: vi.fn().mockResolvedValue({ id: 'dec_1', outcome: 'Accepted' }) },
        };
        return await cb(tx);
      }),
    } as unknown as PrismaService;

    audit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    outbox = {
      emit: vi.fn().mockResolvedValue(undefined),
    } as unknown as OutboxService;

    config = {
      getNumber: vi.fn().mockImplementation((key: string, def: number) => Promise.resolve(def)),
    } as unknown as SystemConfigService;

    campaignService = new AdmissionCampaignService(prisma, audit);
    capacityService = new SeatCapacityService(prisma);
    appService = new AdmissionApplicationService(prisma, audit, outbox, capacityService);
    docScreeningService = new DocumentScreeningService(prisma);
    docVerificationService = new DocumentVerificationService(prisma, audit);
    transferService = new TransferVerificationService(prisma, audit);
    assessmentService = new EntranceAssessmentService(prisma, audit, config);
    decisionService = new AdmissionDecisionService(prisma, audit, transferService);
    reservationService = new SeatReservationService(prisma, audit, outbox, capacityService);
    acceptanceService = new OfferAcceptanceService(prisma, audit, capacityService, config);
  });

  it('WF-01 Full Lifecycle: from public submission to offer acceptance (TC-005, TC-010, BR-009)', async () => {
    // 1. Submit application (TC-005)
    vi.spyOn(prisma.admissionCampaign, 'findUnique').mockResolvedValue({
      id: 'camp_1',
      status: 'Active',
      opensAt: new Date(Date.now() - 86400000),
      closesAt: new Date(Date.now() + 86400000 * 30),
    } as never);
    vi.spyOn(prisma.seatCapacity, 'findFirst').mockResolvedValue({
      id: 'cap_g9',
      approvedSeats: 100,
      reservedSeats: 10,
      enrolledSeats: 20,
    } as never);

    const submission = await appService.submitApplication(
      {
        idempotencyKey: 'idemp-key-test-1234567890',
        campaignId: 'camp_1',
        pathway: 'New',
        targetGradeId: 'grade_9_id',
        applicant: {
          firstName: 'Dawit',
          middleName: 'Yonas',
          lastName: 'Bekele',
          gender: 'MALE',
          dateOfBirth: '2011-05-14',
          primaryPhone: '+251911000111',
          address: {},
        },
        guardian: {
          firstName: 'Yonas',
          lastName: 'Bekele',
          relationship: 'Father',
          phone: '+251911000222',
        },
      },
      'applicant_user_1',
    );

    expect(submission.applicationNumber).toBe('APP-2026-0001');
    expect(outbox.emit).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: OutboxEventType.EV_01_APPLICATION_SUBMITTED,
      }),
      expect.anything(),
    );

    // 2. Document Screening - Duplicate Hash Detection (TC-007)
    (prisma as any).documentFile = {
      findFirst: vi.fn().mockResolvedValue({
        id: 'file_prev',
        sha256Hex: 'abc123hash',
        applicationDocuments: [
          { applicationId: 'app_prev', application: { applicationNumber: 'APP-2025-0010' } },
        ],
      }),
    };

    const screening = await docScreeningService.screenDocument({
      sha256Hex: 'abc123hash',
      originalFilename: 'transcript.pdf',
      currentApplicationId: 'app_1',
      documentType: 'Transcript',
      pathway: 'New',
    });
    expect(screening.isFlagged).toBe(true);
    expect(screening.advisoryNotes[0]).toContain('Identical file hash previously submitted');

    // 3. Document Verification with mandatory rejection check (UAT-01)
    vi.spyOn(prisma.applicationDocument, 'findUnique').mockResolvedValue({
      id: 'doc_current',
      applicationId: 'app_1',
      verificationStatus: 'Pending',
    } as never);

    // Rejection without reason fails UAT-01
    await expect(
      docVerificationService.rejectDocument({
        documentId: 'doc_current',
        reviewerUserId: 'officer_1',
        reason: 'sh', // < 5 chars
      }),
    ).rejects.toThrow(SmisDomainError);

    // Valid verification passes
    await docVerificationService.verifyDocument({
      documentId: 'doc_current',
      reviewerUserId: 'officer_1',
      notes: 'Original ministry birth certificate inspected',
    });
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'ApplicationDocument',
        action: 'APPROVE',
      }),
      expect.anything(),
    );

    // 4. Decision Recording (UC-08, UAT-01)
    vi.spyOn(prisma.application, 'findUnique').mockResolvedValue({
      id: 'app_1',
      status: 'Submitted',
      pathway: 'New',
    } as never);

    const decision = await decisionService.recordDecision(
      {
        applicationId: 'app_1',
        outcome: 'Accepted',
      },
      'officer_1',
    );
    expect(decision.outcome).toBe('Accepted');

    // 5. Issue Offer & Seat Reservation (TC-010, IC-10)
    vi.spyOn(prisma.application, 'findUnique').mockResolvedValue({
      id: 'app_1',
      campaignId: 'camp_1',
      targetGradeId: 'grade_9',
      status: 'Accepted',
    } as never);

    const offer = await reservationService.issueOffer(
      'app_1',
      'officer_1',
      7,
    );
    expect(offer.offerId).toBe('off_1');
    expect(outbox.emit).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: OutboxEventType.EV_02_ADMISSION_DECISION_OR_OFFER,
      }),
      expect.anything(),
    );

    // 6. Accept Offer & Fee Trigger (UC-10, UC-11, BR-009)
    vi.spyOn(prisma.offer, 'findUnique').mockResolvedValue({
      id: 'off_1',
      applicationId: 'app_1',
      status: 'OfferIssued',
      expiresAt: new Date(Date.now() + 86400000),
      application: { id: 'app_1', campaignId: 'camp_1', targetGradeId: 'grade_9' },
    } as never);

    const acceptance = await acceptanceService.acceptOffer('off_1', 'applicant_1');
    expect(acceptance.success).toBe(true);
    expect(acceptance.registrationFeeAmount).toBe(800);
  });

  it('WF-02 Transfer clearance gate blocks acceptance if previous school clearance is rejected (BR-010, TC-008)', async () => {
    vi.spyOn(prisma.application, 'findUnique').mockResolvedValue({
      id: 'app_transfer_1',
      status: 'Submitted',
      pathway: 'Transfer',
    } as never);

    vi.spyOn(transferService, 'isTransferCleared').mockResolvedValue(false);

    await expect(
      decisionService.recordDecision(
        {
          applicationId: 'app_transfer_1',
          outcome: 'Accepted',
        },
        'officer_1',
      ),
    ).rejects.toThrow(SmisDomainError);
  });
});
