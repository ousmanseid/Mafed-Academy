import { Injectable, Optional } from '@nestjs/common';
import { ActorCode, Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { bumpSyncEpoch } from '../common/sync-epoch.js';
import { hasLeftSchool } from '../student-records/student-record-policy.js';
import { filterRecipientsByPreference } from '../notification-preferences/notification-preference.policy.js';
import type { SmisSession } from '../auth/session.service.js';
import { CHOSEN_BY_STUDENT, RECORDED_BY_REGISTRAR, readStreamChoices } from './stream-choice.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REMINDER_TITLE = 'Choose your stream';
/** A student is reminded at most once in this time. */
const REMINDER_GAP_MS = 24 * 60 * 60_000;

type Caller = { userId: string; actorCode: string };

/**
 * Students who passed the grade before the streams begin choose Natural or Social Science themselves, until the
 * Registrar confirms their promotion. The Registrar only records the choice of a student who cannot sign in.
 */
@Injectable()
export class StreamChoiceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  /** What the student (or a verified guardian, who only reads) sees. Null when there is nothing to choose. */
  async read(session: SmisSession, requestedStudentId?: string) {
    const open = await this.openDecision(await this.studentFor(session, requestedStudentId));
    if (!open) return { choice: null };
    const chosen = (await readStreamChoices(this.prisma, [open.studentId], [open.year.id])).get(open.studentId) ?? null;
    return {
      choice: {
        gradeName: open.grade.name,
        academicYearName: open.year.name,
        streams: open.streams,
        streamId: chosen?.streamId ?? null,
        byStudent: chosen?.byStudent ?? false,
        canChoose: session.actorCode === ActorCode.ACT_11,
      },
    };
  }

  /** The student's own choice; it replaces an earlier one until the promotion is confirmed. */
  async choose(session: SmisSession, streamId: unknown) {
    if (session.actorCode !== ActorCode.ACT_11) throw Errors.forbidden('Only the student can choose the stream.');
    const open = await this.openDecision(await this.studentFor(session));
    if (!open) throw Errors.conflict('There is no stream to choose now.', 'STREAM_CHOICE_CLOSED');
    await this.save(open, streamId, CHOSEN_BY_STUDENT, { userId: session.userId, actorCode: session.actorCode });
    return await this.read(session);
  }

  /** The choice of a student without a working account, given to the Registrar by the student or the family. */
  async recordFor(decisionId: string, streamId: unknown, caller: Caller) {
    const decision = await this.prisma.annualAcademicDecision.findUnique({
      where: { id: decisionId },
      select: { studentId: true, student: { select: { person: { select: { userAccount: { select: { status: true } } } } } } },
    });
    if (!decision) throw Errors.notFound('Annual academic decision not found.');
    if (decision.student.person.userAccount?.status === 'Active') {
      throw Errors.forbidden('This student has an account and chooses the stream in the student portal.', 'STUDENT_CHOOSES_STREAM');
    }
    const open = await this.openDecision(decision.studentId);
    if (!open || open.decisionId !== decisionId) throw Errors.conflict('There is no stream to choose for this student now.', 'STREAM_CHOICE_CLOSED');
    await this.save(open, streamId, RECORDED_BY_REGISTRAR, caller);
    return { streamId, byStudent: false };
  }

  /** A notice in Mafed (no email, no SMS) for the listed students who can sign in and have not chosen yet. */
  async remind(decisionIds: unknown, caller: Caller) {
    const ids = [...new Set((Array.isArray(decisionIds) ? decisionIds : []).map(String))].filter((id) => UUID_RE.test(id)).slice(0, 500);
    if (ids.length === 0) throw Errors.validation('Select at least one student.');
    const decisions = await this.prisma.annualAcademicDecision.findMany({
      where: { id: { in: ids }, student: { person: { userAccount: { status: 'Active' } } } },
      select: { id: true, studentId: true, student: { select: { person: { select: { userAccount: { select: { id: true } } } } } } },
      take: ids.length,
    });
    const waiting: Array<{ userId: string; studentId: string; gradeName: string }> = [];
    for (const d of decisions) {
      const open = await this.openDecision(d.studentId);
      if (!open || open.decisionId !== d.id) continue;
      if ((await readStreamChoices(this.prisma, [d.studentId], [open.year.id])).size > 0) continue;
      waiting.push({ userId: d.student.person.userAccount!.id, studentId: d.studentId, gradeName: open.grade.name });
    }
    const recent = new Set(
      (
        await this.prisma.notification.findMany({
          where: { recipientUserId: { in: waiting.map((w) => w.userId) }, title: REMINDER_TITLE, createdAt: { gte: new Date(Date.now() - REMINDER_GAP_MS) } },
          select: { recipientUserId: true },
          distinct: ['recipientUserId'],
          take: 500,
        })
      ).map((n) => n.recipientUserId),
    );
    const allowed = new Set(await filterRecipientsByPreference(this.prisma, waiting.map((w) => w.userId), 'Academic'));
    const send = waiting.filter((w) => allowed.has(w.userId) && !recent.has(w.userId));
    if (send.length > 0) {
      await this.prisma.notification.createMany({
        data: send.map((w) => ({
          recipientUserId: w.userId,
          studentContextId: w.studentId,
          category: 'Academic',
          title: REMINDER_TITLE,
          body: `You passed. Choose Natural Science or Social Science for ${w.gradeName} on your dashboard, so that the Registrar can confirm your promotion.`,
        })),
      });
      this.realtime?.pushNotifications(send.map((w) => w.userId));
      await this.audit.log({
        actorUserId: caller.userId, actorCode: caller.actorCode, action: 'STREAM_CHOICE_REMINDER_SENT', entityType: 'UserAccount', entityId: caller.userId,
        afterState: { students: send.map((w) => w.studentId) },
      });
    }
    return { reminded: send.length, alreadyReminded: waiting.filter((w) => recent.has(w.userId)).length };
  }

  private async studentFor(session: SmisSession, requested?: string): Promise<string> {
    if (session.actorCode === ActorCode.ACT_11) {
      const own = await this.prisma.student.findFirst({ where: { person: { userAccount: { id: session.userId } } }, select: { id: true, studentCode: true } });
      if (!own) throw Errors.notFound('No student record is linked to this account.');
      if (requested && requested !== own.id && requested !== own.studentCode) throw Errors.forbidden('Students may only see their own stream choice.');
      return own.id;
    }
    if (session.actorCode === ActorCode.ACT_12) {
      const links = await this.prisma.parentStudentLink.findMany({
        where: { verificationStatus: 'Verified', isActive: true, academicAccess: true, guardian: { person: { userAccount: { id: session.userId } } } },
        select: { studentId: true, student: { select: { studentCode: true } } },
        orderBy: { isPrimary: 'desc' },
        take: 20,
      });
      const match = requested ? links.find((l) => l.studentId === requested || l.student.studentCode === requested) : links[0];
      if (!match) throw Errors.forbidden('Verified guardian link with academic access required.');
      return match.studentId;
    }
    throw Errors.forbidden('Your role cannot read stream choices here.');
  }

  /** The passed, not yet promoted decision of the student whose next grade needs a stream the student does not have. */
  private async openDecision(studentId: string) {
    const decision = await this.prisma.annualAcademicDecision.findFirst({
      where: { studentId },
      orderBy: { academicYear: { startDate: 'desc' } },
      select: {
        id: true, status: true, decisionOutcome: true, progressionEnrollmentId: true,
        academicYear: { select: { startDate: true } },
        grade: { select: { gradeNumber: true } },
        studentEnrollment: { select: { streamId: true } },
        student: { select: { currentLifecycleStatus: true } },
      },
    });
    if (
      !decision || decision.decisionOutcome !== 'Pass' || decision.status !== 'Passed' || decision.progressionEnrollmentId ||
      decision.studentEnrollment.streamId || hasLeftSchool(decision.student.currentLifecycleStatus)
    ) return null;
    const [grade, year] = await Promise.all([
      this.prisma.grade.findFirst({
        where: { gradeNumber: decision.grade.gradeNumber + 1, isActive: true, requiresStream: true },
        select: { id: true, name: true, streamGrades: { select: { stream: { select: { id: true, name: true } } } } },
      }),
      this.prisma.academicYear.findFirst({
        where: { startDate: { gt: decision.academicYear.startDate }, status: { notIn: ['Closed', 'Archived'] } },
        orderBy: { startDate: 'asc' },
        select: { id: true, name: true },
      }),
    ]);
    if (!grade || !year) return null;
    const streams = grade.streamGrades.map((s) => s.stream).sort((a, b) => a.name.localeCompare(b.name));
    return { decisionId: decision.id, studentId, grade: { id: grade.id, name: grade.name }, year, streams };
  }

  private async save(open: NonNullable<Awaited<ReturnType<StreamChoiceService['openDecision']>>>, streamId: unknown, status: string, caller: Caller) {
    const stream = open.streams.find((s) => s.id === streamId);
    if (!stream) throw Errors.validation(`Choose one of the streams of ${open.grade.name}.`);
    const key = { studentId: open.studentId, targetAcademicYearId: open.year.id };
    await this.prisma.$transaction(async (tx) => {
      // The same row a promotion locks: the choice cannot change while, or after, the student is promoted.
      const [free] = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id::text FROM annual_academic_decision
        WHERE id = ${open.decisionId}::uuid AND progression_enrollment_id IS NULL AND status = 'Passed' FOR UPDATE`;
      if (!free) throw Errors.conflict('The promotion is already confirmed, so the stream can no longer be changed here.', 'STREAM_CHOICE_CLOSED');
      const before = await tx.streamPreference.findUnique({ where: { studentId_targetAcademicYearId: key } });
      if (before?.firstChoiceStreamId === stream.id && before.status === status) return;
      const data = {
        firstChoiceStreamId: stream.id,
        secondChoiceStreamId: open.streams.find((s) => s.id !== stream.id)?.id ?? stream.id,
        status,
      };
      await tx.streamPreference.upsert({ where: { studentId_targetAcademicYearId: key }, create: { ...key, ...data }, update: data });
      await this.audit.log(
        {
          actorUserId: caller.userId, actorCode: caller.actorCode, action: status === CHOSEN_BY_STUDENT ? 'STREAM_CHOSEN' : 'STREAM_CHOICE_RECORDED',
          entityType: 'AnnualAcademicDecision', entityId: open.decisionId,
          beforeState: before ? { streamId: before.firstChoiceStreamId, status: before.status } : undefined,
          afterState: { studentId: open.studentId, streamId: stream.id, stream: stream.name, academicYear: open.year.name, status },
        },
        tx,
      );
    });
    for (const domain of ['registrar', 'students', 'parents'] as const) {
      bumpSyncEpoch(domain);
      this.realtime?.publish({ domain, action: 'STREAM_CHOSEN', targetStudentId: open.studentId });
    }
  }
}
