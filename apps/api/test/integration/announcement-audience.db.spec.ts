/**
 * Who may read an announcement, what the Director may send by SMS, and the notices of a meeting, on real PostgreSQL.
 * Opt-in and isolated like student-news.db.spec.ts (MAFED_TEST_DATABASE_URL on localhost only).
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ActorCode } from '@mafed/shared';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { OutboxService } from '../../src/events/outbox.service.js';
import { AnnouncementService } from '../../src/communications/announcement.service.js';
import { CommunicationsController } from '../../src/communications/communications.controller.js';
import { DirectorOpsService } from '../../src/director-ops/director-ops.service.js';
import { LeadershipOpsService } from '../../src/academic-ops/leadership-ops.service.js';
import { GuardianManagementService } from '../../src/parents/guardian-management.service.js';
import { EnrollmentWorkflowService } from '../../src/portals/enrollment-workflow.service.js';

const TEST_URL = process.env.MAFED_TEST_DATABASE_URL || '';
const isIsolatedLocalDb = /^postgres(ql)?:\/\/[^@]+@(localhost|127\.0\.0\.1)(:\d+)?\//.test(TEST_URL);

describe.skipIf(!isIsolatedLocalDb)('announcement audience and meetings (isolated test DB)', () => {
  let prisma: PrismaService;
  let announcements: AnnouncementService;
  let controller: CommunicationsController;
  let director: DirectorOpsService;
  const tag = randomUUID().slice(0, 6);
  const grades: Record<number, string> = {};
  let year: string;
  const session = (p: { userId: string; personId: string }, role: ActorCode): any => ({ ...p, actorCode: role, roles: [role] });

  const person = async (name: string) => {
    const p = await prisma.person.create({
      data: { firstName: name, middleName: '', lastName: tag, gender: 'Female', primaryPhone: '0900000000', userAccount: { create: { username: `${name}-${randomUUID()}`, email: `${randomUUID()}@example.test`, passwordHash: 'x', status: 'Active' } } },
      include: { userAccount: true },
    });
    return { personId: p.id, userId: p.userAccount!.id };
  };
  const family = async (grade: number, link: Record<string, unknown> = {}) => {
    const [child, parent] = [await person('Child'), await person('Parent')];
    const student = await prisma.student.create({ data: { personId: child.personId, studentCode: `A/${randomUUID().slice(0, 10)}`, enrolledByUserId: staff.userId, currentLifecycleStatus: 'Active' } });
    const enrollment = await prisma.studentEnrollment.create({ data: { studentId: student.id, academicYearId: year, gradeId: grades[grade]!, status: 'Active' } });
    const guardian = await prisma.guardian.create({ data: { personId: parent.personId } });
    await prisma.parentStudentLink.create({
      data: { studentId: student.id, guardianId: guardian.id, relationshipType: 'Mother', verificationStatus: 'Verified', isActive: true, academicAccess: true, notificationAccess: true, ...link } as any,
    });
    return { child, parent, studentId: student.id, enrollmentId: enrollment.id };
  };
  let staff: { userId: string; personId: string };
  let nine: Awaited<ReturnType<typeof family>>;
  let ten: Awaited<ReturnType<typeof family>>;
  let unlinked: Awaited<ReturnType<typeof family>>;

  beforeAll(async () => {
    prisma = new PrismaService({ get: (k: string) => (k === 'DATABASE_URL' ? TEST_URL : undefined) } as any);
    await prisma.$connect();
    const audit = new AuditLogService(prisma);
    announcements = new AnnouncementService(prisma, audit, new OutboxService(prisma));
    controller = new CommunicationsController(announcements, {} as any, {} as any, {} as any);
    director = Object.assign(Object.create(DirectorOpsService.prototype), { prisma, announcements });
    for (const n of [9, 10]) grades[n] = ((await prisma.grade.findFirst({ where: { gradeNumber: n } })) ?? (await prisma.grade.create({ data: { gradeNumber: n, name: `Grade ${n}` } as any }))).id;
    year = (await prisma.academicYear.create({ data: { code: `N${tag}`, name: `N${tag}`, startDate: new Date('2080-09-01'), endDate: new Date('2081-07-01') } })).id;
    staff = await person('Teacher');
    nine = await family(9);
    ten = await family(10);
    unlinked = await family(9, { isActive: false });
  });
  afterAll(() => prisma?.$disconnect());

  const publish = async (audienceScope: string, extra: any = {}) =>
    (await director.createCircular({ title: `${audienceScope} ${randomUUID()}`, body: 'The text of the notice.', audienceScope, publishImmediately: true, ...extra }, session(staff, ActorCode.ACT_03))).id;
  const reads = async (id: string, who?: any) => {
    const listed = (await controller.getAnnouncementsFeed(undefined, undefined, who)).some((a: any) => a.id === id);
    const opened = await controller.getAnnouncementById(id, who).then(() => true, () => false);
    expect(opened).toBe(listed); // the list and the page follow the same rule
    return listed;
  };

  it('shows a grade notice to that grade, a staff notice to staff, and the rest to everyone', async () => {
    const [grade9, staffOnly, all, open] = [await publish('Grade', { gradeId: grades[9] }), await publish('Role'), await publish('AllAuthenticated'), await publish('Public')];
    const who = {
      child9: session(nine.child, ActorCode.ACT_11), parent9: session(nine.parent, ActorCode.ACT_12),
      child10: session(ten.child, ActorCode.ACT_11), parent10: session(ten.parent, ActorCode.ACT_12),
      former: session(unlinked.parent, ActorCode.ACT_12), teacher: session(staff, ActorCode.ACT_08), director: session(staff, ActorCode.ACT_03), visitor: undefined,
    };
    const readers = async (id: string) => {
      const out: string[] = [];
      for (const [name, s] of Object.entries(who)) if (await reads(id, s)) out.push(name);
      return out;
    };
    expect(await readers(grade9)).toEqual(['child9', 'parent9', 'director']);
    expect(await readers(staffOnly)).toEqual(['teacher', 'director']);
    expect(await readers(all)).toEqual(Object.keys(who).filter((k) => k !== 'visitor'));
    expect(await readers(open)).toEqual(Object.keys(who));

    // The parent and student portals follow the same rule.
    const guardians = Object.assign(Object.create(GuardianManagementService.prototype), { prisma, logger: console });
    const portal = JSON.stringify(await guardians.getGuardianPortalPayloadRaw(who.parent10));
    expect(portal).toContain(all);
    expect(portal).not.toContain(grade9);
    expect(portal).not.toContain(staffOnly);
    expect(JSON.stringify(await guardians.getGuardianPortalPayloadRaw(who.parent9))).toContain(grade9);
    const students = new EnrollmentWorkflowService(prisma, new AuditLogService(prisma), {} as any, {} as any);
    const own = JSON.stringify(await students.getMyStudentProfile(who.child10));
    expect(own).toContain(all);
    expect(own).not.toContain(grade9);
    expect(own).not.toContain(staffOnly);
    expect(JSON.stringify(await students.getMyStudentProfile(who.child9))).toContain(grade9);
  });

  it('refuses a grade notice without a grade, and never takes an SMS from a draft', async () => {
    await expect(publish('Grade')).rejects.toThrow(/Choose the grade/);
    await expect(publish('Grade', { gradeId: randomUUID() })).rejects.toThrow(/does not exist/);
    const old = await prisma.announcement.create({ data: { title: 'Old draft', bodySanitized: 'x', audienceScope: 'Grade', status: 'Draft' } });
    await expect(announcements.publishAnnouncement(old.id, staff.userId)).rejects.toThrow(/Choose the grade/);
    const draft = await controller.createAnnouncementDraft(
      { title: 'Sneaky notice', body: 'The text of the notice.', audienceScope: 'AllAuthenticated', audienceFilterJson: { pinned: true, sms: { mode: 'Emergency', text: 'Not allowed here' } } },
      session(staff, ActorCode.ACT_02),
    );
    expect(draft.audienceFilterJson).toEqual({ pinned: true });
  });

  it('adds an SMS only when SMS works, for guardians, with a short text', async () => {
    const sms = { mode: 'Emergency', text: 'The school is closed today because of the flood.' };
    const before = await prisma.announcement.count();
    await expect(publish('AllAuthenticated', { sms })).rejects.toThrow(/nothing was published/);
    expect(await prisma.announcement.count()).toBe(before);
    const set = (key: string, valueJson: any) => prisma.systemConfig.upsert({ where: { key }, create: { key, category: 'Sms', valueJson } as any, update: { valueJson } });
    await set('sms.enabled', { enabled: true });
    await set('email.worker.heartbeat', { lastBeatAt: new Date().toISOString(), sms: { problems: [], senderId: 'MAFED' } });
    await expect(publish('Role', { sms })).rejects.toThrow(/guardians only/);
    await expect(publish('Public', { sms: { ...sms, text: 'x'.repeat(146) } })).rejects.toThrow(/145/);
    await expect(publish('Public', { sms: { ...sms, mode: 'Everyone' } })).rejects.toThrow(/who gets the SMS/);
    await expect(publish('Public', { sms, publishImmediately: false })).rejects.toThrow(/when the announcement is published/);
    const id = await publish('Grade', { gradeId: grades[9], sms });
    expect((await prisma.announcement.findUniqueOrThrow({ where: { id } })).audienceFilterJson).toMatchObject({ gradeId: grades[9], gradeName: 'Grade 9', sms });
    await set('sms.enabled', { enabled: false });
  });

  it('saves one event when a meeting is made and one when it is cancelled', async () => {
    const audit = new AuditLogService(prisma);
    const leadership = Object.assign(Object.create(LeadershipOpsService.prototype), { prisma, audit, resolveActiveAppointment: async () => ({ gradeId: grades[9] }) });
    const s = session(staff, ActorCode.ACT_10);
    const at = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const meeting = await leadership.scheduleConference({ studentId: nine.studentId, proposedSlot: at }, s);
    expect(meeting).toMatchObject({ requesterUserId: nine.parent.userId, guardiansInvited: 1 });
    const news = async (enrollmentId: string) => (await prisma.outboxEvent.findMany({ where: { aggregateId: enrollmentId }, orderBy: { createdAt: 'asc' } })).map((e) => e.payload);
    const tries = await Promise.allSettled([1, 2].map(() => leadership.updateConferenceStatus(meeting.id, { status: 'Declined' }, s)));
    expect(tries.some((t) => t.status === 'fulfilled')).toBe(true);
    await leadership.updateConferenceStatus(meeting.id, { status: 'Completed' }, s);
    expect(await news(nine.enrollmentId)).toEqual([
      { news: 'MeetingScheduled', meetingId: meeting.id, at },
      { news: 'MeetingCancelled', meetingId: meeting.id, at },
    ]);
    // A former guardian is not invited, and a past time or another grade is refused.
    expect(await leadership.scheduleConference({ studentId: unlinked.studentId, proposedSlot: at }, s)).toMatchObject({ requesterUserId: staff.userId, guardiansInvited: 0 });
    await expect(leadership.scheduleConference({ studentId: nine.studentId, proposedSlot: '2020-01-01T08:00:00Z' }, s)).rejects.toThrow(/past/);
    await expect(leadership.scheduleConference({ studentId: ten.studentId, proposedSlot: at }, s)).rejects.toThrow(/appointed grade/);
  });
});
