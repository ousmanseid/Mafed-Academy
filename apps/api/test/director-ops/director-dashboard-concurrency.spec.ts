import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ActorCode } from '@mafed/shared';
import {
  DirectorOpsService,
  DIRECTOR_DASHBOARD_QUERY_CONCURRENCY,
} from '../../src/director-ops/director-ops.service.js';
import type { SmisSession } from '../../src/auth/session.service.js';

// Stage 2 / B: the director dashboards must not ask for more pooled connections than the
// institutional metrics' own fan-out, and must return exactly the same data as before.

const session = {
  sessionId: 's-1',
  userId: 'user-dir',
  personId: 'person-dir',
  actorCode: ActorCode.ACT_03,
  roles: [ActorCode.ACT_03],
  permissions: [],
  appointments: [],
  impersonatorId: null,
  expiresAt: new Date(Date.now() + 3600_000),
} as unknown as SmisSession;

const METRICS_FAN_OUT = 13; // concurrent reads inside InstitutionalMetricsService.getExecutiveOverview

/** Tracks how many simulated DB reads are in flight; every read takes a few ms. */
function makeTracker() {
  const t = {
    inFlight: 0,
    peak: 0,
    ownInFlight: 0,
    ownPeak: 0,
    metricsDoneAt: -1,
    firstOwnReadAt: -1,
    clock: 0,
    calls: [] as string[],
  };
  const read = <T>(name: string, value: T, ms = 5) =>
    vi.fn(async (..._args: unknown[]) => {
      t.calls.push(name);
      if (t.firstOwnReadAt < 0) t.firstOwnReadAt = ++t.clock;
      t.inFlight++;
      t.ownInFlight++;
      t.peak = Math.max(t.peak, t.inFlight);
      t.ownPeak = Math.max(t.ownPeak, t.ownInFlight);
      await new Promise((r) => setTimeout(r, ms));
      t.inFlight--;
      t.ownInFlight--;
      return value;
    });
  const metrics = (value: unknown) =>
    vi.fn(async () => {
      // the metrics service holds METRICS_FAN_OUT connections at once for its duration
      t.inFlight += METRICS_FAN_OUT;
      t.peak = Math.max(t.peak, t.inFlight);
      await new Promise((r) => setTimeout(r, 10));
      t.inFlight -= METRICS_FAN_OUT;
      t.metricsDoneAt = ++t.clock;
      return value;
    });
  return { t, read, metrics };
}

const METRICS = { students: { activeStudents: 812, totalEnrolled: 840 }, finance: { totalPaidEtb: 1234.5 } };
const HIRING = [
  { id: 'h1', status: 'SelectedForDirector' },
  { id: 'h2', status: 'Rejected' },
  { id: 'h3', status: 'AwaitingDirectorApproval' },
  { id: 'h4', status: 'RecommendedForHiring' },
  { id: 'h5', status: 'SelectedForDirector' },
  { id: 'h6', status: 'Hired' },
  { id: 'h7', status: 'AwaitingDirectorApproval' },
  { id: 'h8', status: 'RecommendedForHiring' },
];
const CORRECTIONS = [
  {
    id: 'c1',
    proposedScore: '78.50',
    reason: 'Re-marked paper',
    createdAt: new Date('2026-11-30T08:00:00.000Z'),
    studentEnrollment: { student: { studentCode: 'STU-001', person: { firstName: 'Abebe', lastName: 'Kebede' } } },
  },
];
const PROFILE = { fullName: 'Dr. Tadesse', department: 'Directorate' };

function build(overrides: { profileFails?: boolean; countFails?: boolean } = {}) {
  const { t, read, metrics } = makeTracker();
  const prisma: any = {
    recruitmentApplication: { count: read('recruitmentApplication.count', 3) },
    correctionRequest: {
      count: read('correctionRequest.count', 1),
      findMany: read('correctionRequest.findMany', CORRECTIONS, 15),
    },
    restrictionReview: { count: read('restrictionReview.count', 2) },
    disciplinaryCase: {
      count: overrides.countFails
        ? vi.fn(async () => {
            throw new Error('db down');
          })
        : read('disciplinaryCase.count', 4),
    },
    appointment: { count: read('appointment.count', 6) },
    institutionalRequest: { count: read('institutionalRequest.count', 7) },
    grade: {
      findMany: read('grade.findMany', [
        { id: 'g9', name: 'Grade 9', gradeNumber: 9 },
        { id: 'g10', name: 'Grade 10', gradeNumber: 10 },
      ]),
    },
    department: {
      findMany: read('department.findMany', [
        { id: 'd-sci', code: 'SCI', name: 'Science', subjects: [{ id: 's-phy' }, { id: 's-chem' }] },
        { id: 'd-lang', code: 'LANG', name: 'Languages', subjects: [{ id: 's-eng' }] },
        { id: 'd-art', code: 'ART', name: 'Arts', subjects: [] },
      ]),
    },
    studentEnrollment: { groupBy: read('studentEnrollment.groupBy', [{ gradeId: 'g9', _count: { id: 31 } }]) },
    teacherAssignment: {
      findMany: read('teacherAssignment.findMany', [
        { employeeId: 'e1', subjectId: 's-phy' },
        { employeeId: 'e1', subjectId: 's-chem' }, // same teacher, same department: counted once
        { employeeId: 'e2', subjectId: 's-chem' },
        { employeeId: 'e3', subjectId: 's-eng' },
        { employeeId: 'e4', subjectId: 's-unmapped' }, // subject without department: ignored
      ]),
    },
  };
  const metricsSvc = { getExecutiveOverview: metrics(METRICS) };
  const hrWorkflow = { listHiringDocket: read('hrWorkflow.listHiringDocket', HIRING, 15) };
  const staffProfile = {
    getMyProfile: overrides.profileFails
      ? vi.fn(async () => {
          throw new Error('no employee record');
        })
      : read('staffProfile.getMyProfile', PROFILE, 15),
  };
  const none = {} as any;
  const service = new DirectorOpsService(
    prisma,
    none,
    metricsSvc as any,
    hrWorkflow as any,
    none,
    staffProfile as any,
    none,
    none,
    none,
    none,
    none,
    none,
    none,
  );
  return { service, prisma, metricsSvc, hrWorkflow, staffProfile, t };
}

describe('Director dashboards: bounded query concurrency (Stage 2 / B)', () => {
  beforeEach(() => vi.useRealTimers());

  it('executive overview returns exactly the expected dashboard data', async () => {
    const { service } = build();
    const res = await service.getExecutiveOverview(session, 'year-1');
    expect(res).toEqual({
      director: PROFILE,
      institutionalMetrics: METRICS,
      dockets: {
        pendingHiringCount: 3,
        pendingCorrectionsCount: 1,
        pendingAppealsCount: 2,
        escalatedDisciplinaryCount: 4,
        activeAppointmentsCount: 6,
        openRequestsCount: 7,
        totalPendingApprovals: 6,
      },
      pendingHiringPreview: [
        { id: 'h1', status: 'SelectedForDirector' },
        { id: 'h3', status: 'AwaitingDirectorApproval' },
        { id: 'h4', status: 'RecommendedForHiring' },
        { id: 'h5', status: 'SelectedForDirector' },
        { id: 'h7', status: 'AwaitingDirectorApproval' },
      ],
      pendingCorrectionsPreview: [
        {
          id: 'c1',
          studentCode: 'STU-001',
          studentName: 'Abebe Kebede',
          proposedScore: 78.5,
          reason: 'Re-marked paper',
          createdAt: '2026-11-30T08:00:00.000Z',
        },
      ],
    });
  });

  it('executive overview issues the same queries as before, each exactly once', async () => {
    const { service, prisma, metricsSvc, staffProfile } = build();
    await service.getExecutiveOverview(session, 'year-1');
    expect(metricsSvc.getExecutiveOverview).toHaveBeenCalledWith('year-1');
    expect(staffProfile.getMyProfile).toHaveBeenCalledWith('user-dir', 'person-dir');
    expect(prisma.recruitmentApplication.count).toHaveBeenCalledWith({
      where: { status: { in: ['SelectedForDirector', 'AwaitingDirectorApproval', 'RecommendedForHiring'] } },
    });
    expect(prisma.correctionRequest.count).toHaveBeenCalledWith({ where: { status: 'CorrectionRequested' } });
    expect(prisma.restrictionReview.count).toHaveBeenCalledWith({ where: { outcome: 'Pending' } });
    expect(prisma.disciplinaryCase.count).toHaveBeenCalledWith({
      where: { severity: { in: ['Major', 'Severe'] }, status: { not: 'Closed' } },
    });
    expect(prisma.appointment.count).toHaveBeenCalledWith({ where: { status: 'Active' } });
    expect(prisma.institutionalRequest.count).toHaveBeenCalledWith({
      where: { status: { in: ['Submitted', 'Assigned', 'InProgress'] } },
    });
    expect(prisma.correctionRequest.findMany).toHaveBeenCalledWith({
      where: { status: 'CorrectionRequested' },
      include: { studentEnrollment: { include: { student: { include: { person: true } } } } },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });
    for (const fn of [
      prisma.recruitmentApplication.count,
      prisma.correctionRequest.count,
      prisma.correctionRequest.findMany,
      prisma.restrictionReview.count,
      prisma.disciplinaryCase.count,
      prisma.appointment.count,
      prisma.institutionalRequest.count,
    ]) {
      expect(fn).toHaveBeenCalledTimes(1);
    }
  });

  it('executive overview: metrics finish before the director reads start, which run at most N at a time', async () => {
    const { service, t } = build();
    await service.getExecutiveOverview(session);
    expect(DIRECTOR_DASHBOARD_QUERY_CONCURRENCY).toBe(9);
    expect(DIRECTOR_DASHBOARD_QUERY_CONCURRENCY).toBeLessThanOrEqual(METRICS_FAN_OUT);
    expect(t.metricsDoneAt).toBeGreaterThan(0);
    expect(t.firstOwnReadAt).toBeGreaterThan(t.metricsDoneAt);
    expect(t.ownPeak).toBeLessThanOrEqual(DIRECTOR_DASHBOARD_QUERY_CONCURRENCY);
    expect(t.calls).toHaveLength(9);
  });

  it('executive overview: one request never needs more connections than the metrics fan-out (was 13 + 9)', async () => {
    const { service, t } = build();
    await service.getExecutiveOverview(session);
    expect(t.peak).toBeLessThanOrEqual(METRICS_FAN_OUT);
  });

  it('executive overview: a missing director profile still yields the dashboard (director: null)', async () => {
    const { service } = build({ profileFails: true });
    const res = await service.getExecutiveOverview(session);
    expect(res.director).toBeNull();
    expect(res.dockets.totalPendingApprovals).toBe(6);
  });

  it('executive overview: a failing read still fails the request (no partial or invented totals)', async () => {
    const { service } = build({ countFails: true });
    await expect(service.getExecutiveOverview(session)).rejects.toThrow('db down');
  });

  it('analytics returns exactly the expected grade and department metrics', async () => {
    const { service, prisma } = build();
    const res = await service.getAnalytics('year-1');
    expect(res).toEqual({
      overview: METRICS,
      gradeDistribution: [
        { gradeId: 'g9', gradeName: 'Grade 9', gradeNumber: 9, enrolledCount: 31 },
        { gradeId: 'g10', gradeName: 'Grade 10', gradeNumber: 10, enrolledCount: 0 },
      ],
      departmentMetrics: [
        { departmentId: 'd-sci', code: 'SCI', name: 'Science', subjectsCount: 2, assignedFacultyCount: 2 },
        { departmentId: 'd-lang', code: 'LANG', name: 'Languages', subjectsCount: 1, assignedFacultyCount: 1 },
        { departmentId: 'd-art', code: 'ART', name: 'Arts', subjectsCount: 0, assignedFacultyCount: 0 },
      ],
    });
    expect(prisma.grade.findMany).toHaveBeenCalledWith({ orderBy: { gradeNumber: 'asc' } });
    expect(prisma.department.findMany).toHaveBeenCalledWith({ include: { subjects: true }, orderBy: { name: 'asc' } });
    expect(prisma.studentEnrollment.groupBy).toHaveBeenCalledWith({
      by: ['gradeId'],
      where: { status: { in: ['Active', 'Repeating'] } },
      _count: { id: true },
    });
    expect(prisma.teacherAssignment.findMany).toHaveBeenCalledWith({
      where: { isActive: true },
      select: { employeeId: true, subjectId: true },
    });
  });

  it('analytics: metrics finish first, own reads bounded, one request within the metrics fan-out (was 13 + 3)', async () => {
    const { service, t } = build();
    await service.getAnalytics();
    expect(t.firstOwnReadAt).toBeGreaterThan(t.metricsDoneAt);
    expect(t.ownPeak).toBeLessThanOrEqual(DIRECTOR_DASHBOARD_QUERY_CONCURRENCY);
    expect(t.peak).toBeLessThanOrEqual(METRICS_FAN_OUT);
    expect(t.calls).toHaveLength(4);
  });

  it('concurrent dashboard requests each get complete, independent results', async () => {
    const { service } = build();
    const results = await Promise.all([
      ...Array.from({ length: 5 }, () => service.getExecutiveOverview(session)),
      ...Array.from({ length: 5 }, () => service.getAnalytics()),
    ]);
    for (const r of results.slice(0, 5) as any[]) expect(r.dockets.totalPendingApprovals).toBe(6);
    for (const r of results.slice(5) as any[]) expect(r.departmentMetrics[0].assignedFacultyCount).toBe(2);
  });
});
