import { describe, it, expect, vi, beforeEach } from 'vitest';
import { HrWorkflowService } from '../../src/staff/hr-workflow.service.js';
import { ActorCode, SmisDomainError } from '@mafed/shared';

describe('HrWorkflowService (MOD-07, MOD-11, WF-05, WF-07, BR-021)', () => {
  let service: HrWorkflowService;
  let mockPrisma: any;
  let mockAudit: any;
  let mockOutbox: any;
  let mockFileValidation: any;
  let mockClamav: any;
  let mockStorage: any;
  let mockFileDownload: any;

  beforeEach(() => {
    mockPrisma = {
      employee: { count: vi.fn(), findUnique: vi.fn() },
      employmentContract: { findMany: vi.fn() },
      vacancy: { count: vi.fn(), findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
      leaveRequest: { count: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
      recruitmentApplication: { count: vi.fn(), findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn() },
      department: { findFirst: vi.fn(), findMany: vi.fn() },
      interview: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
      evaluation: { upsert: vi.fn() },
      hiringDecision: { create: vi.fn() },
      employeeCredential: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
      userRole: { findMany: vi.fn().mockResolvedValue([]) },
      notification: { create: vi.fn() },
      documentFile: { create: vi.fn() },
      $transaction: vi.fn(async (cb: any) => await cb(mockPrisma)),
    };

    mockAudit = { log: vi.fn().mockResolvedValue(undefined) };
    mockOutbox = { emit: vi.fn().mockResolvedValue(undefined) };
    mockFileValidation = {
      validate: vi.fn((buf: Buffer, mime: string, name: string) => ({
        buffer: buf,
        mimeType: mime,
        sizeBytes: buf.length,
        originalName: name,
      })),
    };
    mockClamav = { scan: vi.fn().mockResolvedValue({ isInfected: false }) };
    mockStorage = {
      save: vi.fn().mockResolvedValue({
        storageKey: 'file_123.pdf',
        sha256Checksum: 'a'.repeat(64),
        sizeBytes: 12,
      }),
    };
    mockFileDownload = {
      generateSignedToken: vi.fn().mockReturnValue({ token: 'sig', expiresAt: 99999999 }),
    };

    service = new HrWorkflowService(
      mockPrisma,
      mockAudit,
      mockOutbox,
      mockFileValidation,
      mockClamav,
      mockStorage,
      mockFileDownload,
    );
  });

  it('computes overview KPIs strictly from PostgreSQL aggregates', async () => {
    mockPrisma.employee.count.mockResolvedValueOnce(12).mockResolvedValueOnce(3);
    mockPrisma.employmentContract.findMany.mockResolvedValue([
      { contractType: 'Permanent', salaryEtb: 24000 },
      { contractType: 'FixedTerm', salaryEtb: 18000 },
    ]);
    mockPrisma.vacancy.count.mockResolvedValue(2);
    mockPrisma.leaveRequest.count.mockResolvedValue(4);
    mockPrisma.recruitmentApplication.count.mockResolvedValue(1);

    const overview = await service.getOverview();
    expect(overview).toEqual({
      totalStaffCount: 12,
      fullTimeCount: 1,
      contractCount: 1,
      activeVacanciesCount: 2,
      pendingLeavesCount: 4,
      pendingDirectorHiringCount: 1,
      facultyRetentionPct: 80,
      monthlyPayrollEtb: 42000,
    });
  });

  it('blocks HR Officer (ACT-06) from approving final hiring decisions under BR-021', async () => {
    await expect(
      service.recordDirectorHiringDecision(
        'app-1',
        { decision: 'Approved' },
        'hr-user-1',
        ActorCode.ACT_06,
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('allows School Director (ACT-03) to approve SelectedForDirector hiring application and notifies HR', async () => {
    mockPrisma.recruitmentApplication.findUnique.mockResolvedValue({
      id: 'app-1',
      status: 'SelectedForDirector',
      candidate: { person: { firstName: 'Dawit', lastName: 'Bekele' } },
      vacancy: { title: 'Physics Lecturer' },
    });
    mockPrisma.userRole.findMany.mockResolvedValue([{ userId: 'hr-user-1' }]);
    mockPrisma.hiringDecision.create.mockResolvedValue({ id: 'hd-1', decision: 'Approved' });
    mockPrisma.recruitmentApplication.update.mockResolvedValue({ id: 'app-1', status: 'Offered' });

    const res = await service.recordDirectorHiringDecision(
      'app-1',
      { decision: 'Approved' },
      'dir-user-1',
      ActorCode.ACT_03,
    );

    expect(res.application.status).toBe('Offered');
    expect(mockPrisma.notification.create).toHaveBeenCalledTimes(1);
    expect(mockAudit.log).toHaveBeenCalled();
  });

  it('blocks self-substitution and duplicate decisions on leave requests', async () => {
    mockPrisma.leaveRequest.findUnique.mockResolvedValueOnce({
      id: 'lv-1',
      employeeId: 'emp-1',
      status: 'Submitted',
      startDate: new Date('2026-12-01'),
      endDate: new Date('2026-12-03'),
      leaveType: 'Annual',
      employee: { person: { userAccount: { id: 'u-emp-1' } } },
    });

    await expect(
      service.decideLeave(
        'lv-1',
        { decision: 'Approved', substituteEmployeeId: 'emp-1' },
        'hr-1',
        ActorCode.ACT_06,
      ),
    ).rejects.toThrow('Substitute teacher cannot be the employee requesting leave.');

    mockPrisma.leaveRequest.findUnique.mockResolvedValueOnce({
      id: 'lv-2',
      employeeId: 'emp-1',
      status: 'Approved',
      employee: { person: { userAccount: null } },
    });

    await expect(
      service.decideLeave('lv-2', { decision: 'Rejected', reason: 'Late conflict check' }, 'hr-1', ActorCode.ACT_06),
    ).rejects.toThrow('already finalized');
  });

  it('verifies credential and records MoE certification + verifier attribution', async () => {
    mockPrisma.employeeCredential.findUnique.mockResolvedValue({
      id: 'cred-1',
      status: 'PendingVerification',
    });
    mockPrisma.employeeCredential.update.mockResolvedValue({
      id: 'cred-1',
      status: 'Verified',
      moeEquivalenceCertified: true,
    });

    const updated = await service.verifyCredential(
      'cred-1',
      { status: 'Verified', moeEquivalenceCertified: true },
      'hr-1',
      ActorCode.ACT_06,
    );

    expect(updated.status).toBe('Verified');
    expect(updated.moeEquivalenceCertified).toBe(true);
    expect(mockAudit.log).toHaveBeenCalled();
  });

  it('validates and stores uploaded HR documents cleanly through FileValidationService + ClamAV + Storage', async () => {
    mockPrisma.documentFile.create.mockResolvedValue({
      id: 'doc-99',
      originalFilename: 'cv.pdf',
      mimeType: 'application/pdf',
    });

    const res = await service.uploadHrDocument(
      {
        originalFilename: 'cv.pdf',
        mimeType: 'application/pdf',
        contentBase64: Buffer.from('%PDF-1.4\nhello').toString('base64'),
      },
      'hr-1',
      ActorCode.ACT_06,
    );

    expect(res.documentFileId).toBe('doc-99');
    expect(res.downloadUrl).toContain('/api/v1/files/doc-99/download');
    expect(mockFileValidation.validate).toHaveBeenCalled();
    expect(mockClamav.scan).toHaveBeenCalled();
    expect(mockStorage.save).toHaveBeenCalled();
  });
});
