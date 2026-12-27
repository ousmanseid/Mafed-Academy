/**
 * MAFED Academy SMIS — who gets an announcement.
 *
 * The API lets the same people read it in the portal (communications/announcement-audience.ts). Each person gets their own
 * event, so a wrong address holds nobody else back, and a retry goes only to the person it failed for.
 */

import type { WorkerDbClient } from '../db/prisma.js';
import { enqueueSms, guardianLinkSelect, guardianRecipients, hoursFromNow, isSmsActive, type SmsRecipient } from './sms-outbox.js';

export const ANNOUNCEMENT_RECIPIENT_EVENT = 'announcement.recipient';
const PAGE = 500;
/** Receipts and other notices share the queue, so a large announcement goes out in steps. */
const PEOPLE_PER_STEP = 25;
const STEP_MS = 30_000;

export interface PublishedAnnouncement {
  id: string;
  title: string;
  audienceScope: string;
  audienceFilterJson: any;
}

/** Null when it was withdrawn or never published. */
export async function readAnnouncement(prisma: WorkerDbClient, id: string): Promise<PublishedAnnouncement | null> {
  const row = await prisma.announcement?.findUnique({
    where: { id },
    select: { id: true, title: true, status: true, audienceScope: true, audienceFilterJson: true },
  });
  return row?.status === 'Published' ? row : null;
}

/** The students an announcement is about. Null: it is not for families, or it does not say which grade or section. */
function studentsOf(a: PublishedAnnouncement): Record<string, unknown> | null {
  const status = { in: ['Active', 'Repeating'] };
  const filter = a.audienceFilterJson ?? {};
  switch (a.audienceScope) {
    case 'Public':
    case 'AllAuthenticated':
      return { status };
    case 'Grade':
      return filter.gradeId ? { status, gradeId: String(filter.gradeId) } : null;
    case 'Section':
      return filter.sectionId ? { status, sectionId: String(filter.sectionId) } : null;
    default:
      return null;
  }
}

const linkTo = (students: Record<string, unknown>) => ({
  verificationStatus: 'Verified',
  isActive: true,
  notificationAccess: true,
  student: { enrollments: { some: students } },
});

/** The accounts to notify. Null: nobody. A public notice is on the website, and guardians are told about it. */
function accountsOf(a: PublishedAnnouncement): Record<string, unknown> | null {
  if (a.audienceScope === 'AllAuthenticated') return { status: 'Active' };
  if (a.audienceScope === 'Role') {
    const codes = a.audienceFilterJson?.roleCodes;
    return Array.isArray(codes) && codes.length > 0 ? { status: 'Active', userRoles: { some: { revokedAt: null, role: { code: { in: codes.map(String) } } } } } : null;
  }
  const students = studentsOf(a);
  if (!students) return null;
  const guardians = { person: { guardian: { parentStudentLinks: { some: linkTo(students) } } } };
  if (a.audienceScope === 'Public') return { status: 'Active', ...guardians };
  return { status: 'Active', OR: [{ person: { student: { enrollments: { some: students } } } }, guardians] };
}

/** One event per person, saved together: all of them or none. Returns how many people. */
export async function fanOutAnnouncement(prisma: WorkerDbClient, a: PublishedAnnouncement): Promise<number> {
  const where = accountsOf(a);
  if (!where) return 0;
  const ids: string[] = [];
  for (;;) {
    const page = await prisma.userAccount.findMany({
      where: { ...where, ...(ids.length > 0 ? { id: { gt: ids[ids.length - 1] } } : {}) },
      orderBy: { id: 'asc' },
      select: { id: true },
      take: PAGE,
    });
    ids.push(...page.map((u) => u.id));
    if (page.length < PAGE) break;
  }
  if (ids.length > 0) {
    const now = Date.now();
    await prisma.outboxEvent.createMany!({
      data: ids.map((userId, i) => ({
        eventType: ANNOUNCEMENT_RECIPIENT_EVENT,
        aggregateType: 'AnnouncementRecipient',
        aggregateId: a.id,
        payload: { userId },
        availableAt: new Date(now + Math.floor(i / PEOPLE_PER_STEP) * STEP_MS),
      })),
    });
  }
  return ids.length;
}

/** The person, if the announcement is still for them. */
export async function readAnnouncementReader(prisma: WorkerDbClient, a: PublishedAnnouncement, userId: string): Promise<any | null> {
  const where = accountsOf(a);
  if (!where) return null;
  const [user] = await prisma.userAccount.findMany({
    where: { AND: [where, { id: userId }] },
    select: { id: true, email: true, username: true, person: { select: { firstName: true, lastName: true, primaryEmail: true } } },
    take: 1,
  });
  return user ?? null;
}

/** Guardians the announcement is for. With an account id: only that guardian. */
async function guardiansOf(prisma: WorkerDbClient, a: PublishedAnnouncement, userId?: string | null): Promise<SmsRecipient[]> {
  const students = studentsOf(a);
  if (!students || !prisma.parentStudentLink?.findMany) return [];
  const links = await prisma.parentStudentLink.findMany({
    where: { ...linkTo(students), ...(userId ? { guardian: { person: { userAccount: { id: userId } } } } : {}) },
    select: guardianLinkSelect,
  });
  return guardianRecipients(links);
}

const isEmergency = (a: PublishedAnnouncement) => a.audienceFilterJson?.sms?.mode === 'Emergency';

/** Only when the Director asked for an SMS. An emergency goes first, and to guardians who did not choose SMS as well. */
export async function enqueueAnnouncementSms(prisma: WorkerDbClient, a: PublishedAnnouncement, sourceEventId?: string): Promise<number> {
  const text = a.audienceFilterJson?.sms?.text;
  if (typeof text !== 'string' || !text.trim() || !(await isSmsActive(prisma))) return 0;
  const emergency = isEmergency(a);
  return enqueueSms(
    prisma,
    {
      key: `announcement:${a.id}`,
      category: 'Announcement',
      template: emergency ? 'EMERGENCY_NOTICE' : 'SCHOOL_ANNOUNCEMENT',
      body: `Mafed Academy: ${text.trim()}`,
      expiresAt: hoursFromNow(emergency ? 6 : 24),
      ...(emergency ? { sendAfter: new Date(0) } : {}),
      sourceEventId,
      everyone: emergency,
    },
    await guardiansOf(prisma, a),
  );
}

/** Asked just before sending. */
export async function announcementSmsRecipients(prisma: WorkerDbClient, id: string, userId?: string | null): Promise<{ recipients: SmsRecipient[]; everyone: boolean }> {
  const a = await readAnnouncement(prisma, id);
  return a ? { recipients: await guardiansOf(prisma, a, userId), everyone: isEmergency(a) } : { recipients: [], everyone: false };
}
