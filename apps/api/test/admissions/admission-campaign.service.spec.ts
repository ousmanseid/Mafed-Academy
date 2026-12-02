import { describe, expect, it, vi, beforeEach } from 'vitest';
import { AdmissionCampaignService } from '../../src/admissions/admission-campaign.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('AdmissionCampaignService (BR-001, C-23, UC-05)', () => {
  let service: AdmissionCampaignService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;

  beforeEach(() => {
    mockPrisma = {
      admissionCampaign: {
        create: vi.fn(),
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        update: vi.fn(),
      },
    } as unknown as PrismaService;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    service = new AdmissionCampaignService(mockPrisma, mockAudit);
  });

  const validDates = {
    opensAt: new Date(Date.now() + 10000),
    closesAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
  };

  it('rejects campaign creation if opening date does not precede closing date', async () => {
    await expect(
      service.createCampaign(
        {
          academicYearId: 'ay_1',
          name: '2018 E.C. Admissions',
          opensAt: validDates.closesAt,
          closesAt: validDates.opensAt, // inverted
        },
        'user_director',
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('creates draft campaign and writes audit entry', async () => {
    vi.spyOn(mockPrisma.admissionCampaign, 'create').mockResolvedValue({
      id: 'camp_101',
      name: '2018 E.C. Admissions',
      status: 'Draft',
    } as never);

    const result = await service.createCampaign(
      {
        academicYearId: 'ay_1',
        name: '2018 E.C. Admissions',
        opensAt: validDates.opensAt,
        closesAt: validDates.closesAt,
      },
      'user_director',
    );

    expect(result.id).toBe('camp_101');
    expect(result.status).toBe('Draft');
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({ entityType: 'AdmissionCampaign', action: 'CREATE' }),
    );
  });

  it('activates campaign transitioning Draft to Active', async () => {
    vi.spyOn(mockPrisma.admissionCampaign, 'findUnique').mockResolvedValue({
      id: 'camp_101',
      name: '2018 E.C. Admissions',
      academicYearId: 'ay_1',
      status: 'Draft',
    } as never);

    vi.spyOn(mockPrisma.admissionCampaign, 'findFirst').mockResolvedValue(null); // No other active campaign

    await service.activateCampaign('camp_101', 'user_director');

    expect(mockPrisma.admissionCampaign.update).toHaveBeenCalledWith({
      where: { id: 'camp_101' },
      data: expect.objectContaining({ status: 'Active' }),
    });
  });

  it('rejects activating campaign if another active campaign already exists for the academic year', async () => {
    vi.spyOn(mockPrisma.admissionCampaign, 'findUnique').mockResolvedValue({
      id: 'camp_102',
      name: 'Late Admissions',
      academicYearId: 'ay_1',
      status: 'Draft',
    } as never);

    vi.spyOn(mockPrisma.admissionCampaign, 'findFirst').mockResolvedValue({
      id: 'camp_101',
      name: 'Regular Admissions',
      status: 'Active',
    } as never);

    try {
      await service.activateCampaign('camp_102', 'user_director');
      expect.fail('Expected conflict error');
    } catch (err) {
      expect(err).toBeInstanceOf(SmisDomainError);
      expect((err as SmisDomainError).subCode).toBe('ACTIVE_CAMPAIGN_CONFLICT');
    }
  });

  it('closes active campaign transitioning Active to Closed', async () => {
    vi.spyOn(mockPrisma.admissionCampaign, 'findUnique').mockResolvedValue({
      id: 'camp_101',
      name: 'Regular Admissions',
      status: 'Active',
    } as never);

    await service.closeCampaign('camp_101', 'user_director');

    expect(mockPrisma.admissionCampaign.update).toHaveBeenCalledWith({
      where: { id: 'camp_101' },
      data: expect.objectContaining({ status: 'Closed' }),
    });
  });

  it('re-activates a Closed campaign back to Active (Closed -> Active)', async () => {
    vi.spyOn(mockPrisma.admissionCampaign, 'findUnique').mockResolvedValue({
      id: 'camp_101',
      name: 'Regular Admissions',
      academicYearId: 'ay_1',
      status: 'Closed',
      opensAt: new Date(Date.now() - 86400000),
      closesAt: new Date(Date.now() + 30 * 86400000),
    } as never);

    vi.spyOn(mockPrisma.admissionCampaign, 'findFirst').mockResolvedValue(null);

    await service.activateCampaign('camp_101', 'user_admission_officer');

    expect(mockPrisma.admissionCampaign.update).toHaveBeenCalledWith({
      where: { id: 'camp_101' },
      data: expect.objectContaining({ status: 'Active' }),
    });
  });

  it('rejects activating an Archived campaign', async () => {
    vi.spyOn(mockPrisma.admissionCampaign, 'findUnique').mockResolvedValue({
      id: 'camp_arch',
      name: 'Archived Cycle',
      academicYearId: 'ay_old',
      status: 'Archived',
    } as never);

    await expect(service.activateCampaign('camp_arch', 'user_admission_officer')).rejects.toThrow(
      SmisDomainError,
    );
  });

  it('supports one-click toggleAdmissionsState OFF then ON', async () => {
    vi.spyOn(mockPrisma.admissionCampaign, 'findFirst')
      .mockResolvedValueOnce({
        id: 'camp_101',
        name: '2026 Intake',
        academicYearId: 'ay_1',
        status: 'Active',
        opensAt: new Date(Date.now() - 86400000),
        closesAt: new Date(Date.now() + 86400000),
      } as never)
      .mockResolvedValueOnce({
        id: 'camp_101',
        name: '2026 Intake',
        academicYearId: 'ay_1',
        status: 'Closed',
        opensAt: new Date(Date.now() - 86400000),
        closesAt: new Date(Date.now() + 86400000),
      } as never)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: 'camp_101',
        name: '2026 Intake',
        academicYearId: 'ay_1',
        status: 'Active',
        opensAt: new Date(Date.now() - 86400000),
        closesAt: new Date(Date.now() + 86400000),
      } as never);

    vi.spyOn(mockPrisma.admissionCampaign, 'findUnique')
      .mockResolvedValueOnce({
        id: 'camp_101',
        name: '2026 Intake',
        status: 'Active',
      } as never)
      .mockResolvedValueOnce({
        id: 'camp_101',
        name: '2026 Intake',
        status: 'Closed',
      } as never)
      .mockResolvedValueOnce({
        id: 'camp_101',
        name: '2026 Intake',
        academicYearId: 'ay_1',
        status: 'Closed',
        opensAt: new Date(Date.now() - 86400000),
        closesAt: new Date(Date.now() + 86400000),
      } as never);

    const closedRes = await service.toggleAdmissionsState({
      open: false,
      userId: 'user_admission_officer',
    });
    expect(closedRes.isOpen).toBe(false);

    const reopenedRes = await service.toggleAdmissionsState({
      open: true,
      userId: 'user_admission_officer',
    });
    expect(reopenedRes.isOpen).toBe(true);
  });
});
