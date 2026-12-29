import { describe, expect, it, vi, beforeEach } from 'vitest';
import { OfferAcceptanceService } from '../../src/admissions/offer-acceptance.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SeatCapacityService } from '../../src/admissions/seat-capacity.service.js';
import { SystemConfigService } from '../../src/config/system-config.service.js';
import { SmisDomainError } from '@mafed/shared';

// The registration fees come from the approved tariff (Registration + Enrollment items), never a default amount.
const tariff = vi.hoisted(() => ({ items: [] as Array<{ amountEtb: number }> | null }));
vi.mock('../../src/finance/admission-fee.js', () => ({
  registrationFeeItemsFor: vi.fn(async () => (tariff.items ? { items: tariff.items } : null)),
}));

describe('OfferAcceptanceService (UC-10, UC-11, BR-009, WF-01)', () => {
  let service: OfferAcceptanceService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;
  let mockCapacity: SeatCapacityService;
  let mockConfig: SystemConfigService;

  beforeEach(() => {
    mockPrisma = {
      offer: { findUnique: vi.fn() },
      $transaction: vi.fn(async (cb) => {
        const fakeTx = {
          offer: { update: vi.fn(), updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
          application: { update: vi.fn() },
          seatReservation: { update: vi.fn() },
        };
        return await cb(fakeTx);
      }),
    } as unknown as PrismaService;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    mockCapacity = {
      releaseReservation: vi.fn().mockResolvedValue(undefined),
    } as unknown as SeatCapacityService;

    mockConfig = {
      getNumber: vi.fn().mockResolvedValue(500),
    } as unknown as SystemConfigService;

    service = new OfferAcceptanceService(mockPrisma, mockAudit, mockCapacity, mockConfig);
  });

  it('quotes 0 when no approved tariff charges registration fees (no invented amount)', async () => {
    tariff.items = null;
    vi.spyOn(mockPrisma.offer, 'findUnique').mockResolvedValue({
      id: 'off_none', applicationId: 'app_2', status: 'OfferIssued', expiresAt: new Date(Date.now() + 86400000),
      application: { id: 'app_2', campaignId: null, targetGradeId: null },
    } as never);
    const result = await service.acceptOffer('off_none', 'user_1');
    expect(result.registrationFeeAmount).toBe(0);
  });

  it('rejects acceptance if offer is not found', async () => {
    vi.spyOn(mockPrisma.offer, 'findUnique').mockResolvedValue(null);

    await expect(service.acceptOffer('nonexistent_offer', 'user_1')).rejects.toThrow(
      SmisDomainError,
    );
  });

  it('rejects acceptance if offer status is not OfferIssued (WF-01)', async () => {
    vi.spyOn(mockPrisma.offer, 'findUnique').mockResolvedValue({
      id: 'off_1',
      status: 'OfferAccepted',
      expiresAt: new Date(Date.now() + 86400000),
    } as never);

    await expect(service.acceptOffer('off_1', 'user_1')).rejects.toThrow(SmisDomainError);
  });

  it('rejects acceptance if offer has expired', async () => {
    vi.spyOn(mockPrisma.offer, 'findUnique').mockResolvedValue({
      id: 'off_expired',
      status: 'OfferIssued',
      expiresAt: new Date(Date.now() - 3600000), // expired 1 hour ago
    } as never);

    await expect(service.acceptOffer('off_expired', 'user_1')).rejects.toThrow(SmisDomainError);
  });

  it('accepts offer successfully and returns registration fee obligation amount (BR-009, UC-11)', async () => {
    tariff.items = [{ amountEtb: 300 }, { amountEtb: 450.5 }];
    vi.spyOn(mockPrisma.offer, 'findUnique').mockResolvedValue({
      id: 'off_valid',
      applicationId: 'app_1',
      status: 'OfferIssued',
      expiresAt: new Date(Date.now() + 86400000),
      application: { id: 'app_1', campaignId: 'camp_1', targetGradeId: 'grade_9' },
    } as never);

    const result = await service.acceptOffer('off_valid', 'user_1');
    expect(result.success).toBe(true);
    expect(result.registrationFeeAmount).toBe(750.5);
    expect(mockConfig.getNumber).not.toHaveBeenCalled();
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'Offer',
        entityId: 'off_valid',
        action: 'APPROVE',
      }),
      expect.anything(),
    );
  });

  it('declining offer updates status and releases seat reservation (IC-10, UC-10)', async () => {
    vi.spyOn(mockPrisma.offer, 'findUnique').mockResolvedValue({
      id: 'off_declined',
      applicationId: 'app_1',
      seatReservationId: 'res_1',
      seatReservation: { seatCapacityId: 'cap_grade_9' },
      status: 'OfferIssued',
    } as never);

    const result = await service.declineOffer('off_declined', 'Relocating to another city');
    expect(result.success).toBe(true);
    expect(mockCapacity.releaseReservation).toHaveBeenCalledWith('cap_grade_9', expect.anything());
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'Offer',
        entityId: 'off_declined',
        action: 'REVOKE',
      }),
      expect.anything(),
    );
  });
});
