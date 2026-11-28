import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ActorCode } from '@mafed/shared';
import { DirectorOpsService } from '../../src/director-ops/director-ops.service.js';
import type { SmisSession } from '../../src/auth/session.service.js';

describe('Stage 3 School Director Operations Service (ACT-03)', () => {
  const directorSession = {
    sessionId: 'sess-dir-1',
    userId: 'user-dir-1',
    personId: 'person-dir-1',
    actorCode: ActorCode.ACT_03,
    roles: [ActorCode.ACT_03],
    permissions: [],
    appointments: [],
    impersonatorId: null,
    expiresAt: new Date(Date.now() + 3600_000),
  } as unknown as SmisSession;

  let prisma: any;
  let audit: any;
  let metrics: any;
  let hrWorkflow: any;
  let appointments: any;
  let staffProfile: any;
  let contracts: any;
  let restrictions: any;
  let disciplinary: any;
  let marksAdjustment: any;
  let announcements: any;
  let requests: any;
  let config: any;
  let service: DirectorOpsService;

  beforeEach(() => {
    prisma = {
      recruitmentApplication: { count: vi.fn().mockResolvedValue(2) },
      correctionRequest: { count: vi.fn().mockResolvedValue(1), findMany: vi.fn().mockResolvedValue([]) },
      restrictionReview: { count: vi.fn().mockResolvedValue(1), findMany: vi.fn().mockResolvedValue([]) },
      disciplinaryCase: { count: vi.fn().mockResolvedValue(1), findMany: vi.fn().mockResolvedValue([]) },
      appointment: { count: vi.fn().mockResolvedValue(4), findMany: vi.fn().mockResolvedValue([]) },
      institutionalRequest: { count: vi.fn().mockResolvedValue(3) },
      grade: { findMany: vi.fn().mockResolvedValue([]) },
      department: { findMany: vi.fn().mockResolvedValue([]) },
      curriculum: { findMany: vi.fn().mockResolvedValue([]) },
      academicYear: { findMany: vi.fn().mockResolvedValue([]) },
      subject: { findMany: vi.fn().mockResolvedValue([]) },
      userAccount: { findMany: vi.fn().mockResolvedValue([]) },
      announcement: { findMany: vi.fn().mockResolvedValue([]) },
      studentEnrollment: { groupBy: vi.fn().mockResolvedValue([]) },
      teacherAssignment: { findMany: vi.fn().mockResolvedValue([]) },
    };
    audit = { log: vi.fn().mockResolvedValue(undefined) };
    metrics = { getExecutiveOverview: vi.fn().mockResolvedValue({ students: { totalEnrolled: 42 } }) };
    hrWorkflow = {
      listHiringDocket: vi.fn().mockResolvedValue([{ id: 'app-1', status: 'SelectedForDirector' }]),
      recordDirectorHiringDecision: vi.fn().mockResolvedValue({ decision: { decision: 'Approved' } }),
    };
    appointments = {
      createAppointment: vi.fn().mockResolvedValue({ id: 'apt-1', status: 'Draft' }),
      activateAppointment: vi.fn().mockResolvedValue({ id: 'apt-1', status: 'Active' }),
      endAppointment: vi.fn().mockResolvedValue({ id: 'apt-1', status: 'Ended' }),
    };
    staffProfile = {
      getMyProfile: vi.fn().mockResolvedValue({ fullName: 'Dr. Tadesse', department: 'Directorate' }),
      listEmployees: vi.fn().mockResolvedValue([]),
      listDepartments: vi.fn().mockResolvedValue([]),
      updateMyContact: vi.fn().mockResolvedValue({ phone: '+251911223344' }),
    };
    contracts = { listContracts: vi.fn().mockResolvedValue({ contracts: [], summary: {} }) };
    restrictions = { reviewAppeal: vi.fn().mockResolvedValue({ outcome: 'Restored' }) };
    disciplinary = { transitionStatus: vi.fn().mockResolvedValue({ status: 'DecisionMade' }) };
    marksAdjustment = {
      reviewCorrectionRequest: vi.fn().mockResolvedValue({ status: 'Approved' }),
      publishCorrectionRevision: vi.fn().mockResolvedValue({ publication: { versionNo: 2 } }),
    };
    announcements = {
      createDraft: vi.fn().mockResolvedValue({ id: 'ann-1', status: 'Draft' }),
      publishAnnouncement: vi.fn().mockResolvedValue({ id: 'ann-1', status: 'Published' }),
      withdrawAnnouncement: vi.fn().mockResolvedValue({ id: 'ann-1', status: 'Withdrawn' }),
    };
    requests = {
      listStaffQueue: vi.fn().mockResolvedValue([]),
      assignRequest: vi.fn(),
      addComment: vi.fn(),
      resolveRequest: vi.fn(),
      closeRequest: vi.fn(),
    };
    config = {
      getNumber: vi.fn().mockResolvedValue(50),
      set: vi.fn().mockResolvedValue(undefined),
    };

    service = new DirectorOpsService(
      prisma,
      audit,
      metrics,
      hrWorkflow,
      appointments,
      staffProfile,
      contracts,
      restrictions,
      disciplinary,
      marksAdjustment,
      announcements,
      requests,
      config,
    );
  });

  it('aggregates live pending dockets for Executive Overview', async () => {
    const res = await service.getExecutiveOverview(directorSession);
    expect(res.dockets.pendingHiringCount).toBe(1 + 1); // count mock returned 2
    expect(res.dockets.totalPendingApprovals).toBe(4);
    expect(res.institutionalMetrics.students.totalEnrolled).toBe(42);
  });

  it('routes Director hiring approval strictly with ACT_03 authority (BR-021)', async () => {
    await service.reviewHiringDecision('app-1', { decision: 'Approved' }, directorSession);
    expect(hrWorkflow.recordDirectorHiringDecision).toHaveBeenCalledWith(
      'app-1',
      { decision: 'Approved' },
      'user-dir-1',
      ActorCode.ACT_03,
    );
  });

  it('creates and optionally activates a leadership appointment immediately', async () => {
    const res = await service.createAppointment(
      {
        employeeId: 'emp-1',
        appointmentType: 'DepartmentHead',
        departmentId: 'dept-1',
        startDate: '2026-09-01',
        endDate: '2027-07-01',
        activateImmediately: true,
      },
      directorSession,
    );
    expect(appointments.createAppointment).toHaveBeenCalledTimes(1);
    expect(appointments.activateAppointment).toHaveBeenCalledWith('apt-1', 'user-dir-1');
    expect(res.status).toBe('Active');
  });

  it('rejects ending appointment without documented reason', async () => {
    await expect(service.endAppointment('apt-1', 'no', directorSession)).rejects.toThrow(
      /minimum 5 characters/i,
    );
  });

  it('creates and publishes official circular immediately when requested', async () => {
    const res = await service.createCircular(
      {
        title: 'Midterm Assessment Guidelines',
        body: 'All departments must finalize weighted exam components before Friday.',
        audienceScope: 'AllAuthenticated',
        publishImmediately: true,
      },
      directorSession,
    );
    expect(announcements.createDraft).toHaveBeenCalledTimes(1);
    expect(announcements.publishAnnouncement).toHaveBeenCalledWith('ann-1', 'user-dir-1');
    expect(res.status).toBe('Published');
  });

  it('updates academic threshold policies dynamically via SystemConfigService', async () => {
    await service.updateAcademicPolicies({ passingScorePercentage: 55 }, directorSession);
    expect(config.set).toHaveBeenCalledWith(
      'PASSING_SCORE_PERCENTAGE',
      55,
      'person-dir-1',
      'Director update',
    );
    expect(audit.log).toHaveBeenCalled();
  });
});
