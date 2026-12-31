import { Injectable, Logger, Optional } from '@nestjs/common';
import { ActorCode } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { IamMailerService } from '../iam/iam-mailer.service.js';
import { filterRecipientsByPreference } from '../notification-preferences/notification-preference.policy.js';
import { addisTodayDateOnly } from '../common/date-only.js';
import { directorReviewStages } from './director-review.js';

/**
 * Routes each step of the marks approval chain (WF-06/WF-07) to the next responsible actor:
 *   Teacher submit      -> Department Head(s) of the subject's department
 *   Dept Head approve   -> Head(s) of Grade of the section's grade
 *   Dept Head return    -> submitting teacher
 *   Head of Grade approve -> Registrar(s)
 *   Head of Grade return  -> Department Head(s)
 *   Registrar return      -> Department Head(s)
 *   Registrar publish     -> students (+ verified parents) of the published enrollments, and the teachers
 *   A step whose own reviewer may not decide it (their own marks) -> the Director
 *   The submitting teacher is also told each time their marks move on or come back (Department Head approval,
 *   Head of Grade or Registrar return), so the teacher always knows where the mark sheet is.
 *
 * Notifications are best-effort: a delivery failure never rolls back the approval decision.
 */
export type MarksWorkflowStep =
  | 'Submitted'
  | 'DeptApproved'
  | 'DeptReturned'
  | 'GradeApproved'
  | 'GradeReturned'
  | 'RegistrarReturned'
  | 'DirectorApprovedDept'
  | 'DirectorApprovedGrade'
  | 'DirectorReturned';

@Injectable()
export class MarksWorkflowNotifierService {
  private readonly logger = new Logger(MarksWorkflowNotifierService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly realtime?: RealtimeService,
    @Optional() private readonly mailer?: IamMailerService,
  ) {}

  private async emailUsers(userIds: string[], title: string, message: string, dedupePrefix: string) {
    if (!this.mailer || typeof this.mailer.sendMarksWorkflowEmail !== 'function' || userIds.length === 0) return;
    if (typeof (this.prisma as any).userAccount?.findMany !== 'function') return;
    const uniqueIds = [...new Set(userIds.filter(Boolean))];
    const users = await this.prisma.userAccount
      .findMany({
        where: { id: { in: uniqueIds }, status: 'Active' },
        select: { id: true, email: true, username: true, person: { select: { firstName: true, lastName: true, primaryEmail: true } } },
        take: uniqueIds.length,
      })
      .catch(() => []);
    for (let i = 0; i < users.length; i += 3) {
      await Promise.allSettled(
        users.slice(i, i + 3).map((u) => {
          const toEmail = (u.email || u.person?.primaryEmail || '').trim();
          if (!toEmail) return Promise.resolve();
          const recipientName = `${u.person?.firstName ?? ''} ${u.person?.lastName ?? ''}`.trim() || u.username || 'Staff Member';
          return this.mailer!.sendMarksWorkflowEmail({
            toEmail,
            recipientName,
            title,
            message,
            dedupeKey: `${dedupePrefix}_${u.id}`,
          });
        }),
      );
    }
  }

  private async activeAppointeeUserIds(where: {
    appointmentType: 'DepartmentHead' | 'HeadOfGrade';
    departmentId?: string | null;
    gradeId?: string | null;
  }): Promise<string[]> {
    const today = addisTodayDateOnly();
    const appointments = await this.prisma.appointment.findMany({
      where: {
        appointmentType: where.appointmentType,
        status: 'Active',
        startDate: { lte: today },
        endDate: { gte: today },
        ...(where.departmentId ? { departmentId: where.departmentId } : {}),
        ...(where.gradeId ? { gradeId: where.gradeId } : {}),
      },
      select: { employee: { select: { person: { select: { userAccount: { select: { id: true, status: true } } } } } } },
    });
    return appointments
      .map((a: any) => a.employee?.person?.userAccount)
      .filter((u: any) => u && u.status === 'Active')
      .map((u: any) => u.id as string);
  }

  private async roleUserIds(code: ActorCode): Promise<string[]> {
    const rows = await this.prisma.userRole.findMany({
      where: { revokedAt: null, role: { code }, user: { status: 'Active' } },
      select: { userId: true },
    });
    return rows.map((r) => r.userId);
  }

  /** Different notices for different people in one preference lookup and one insert. */
  private async createNotices(notices: Array<{ recipients: string[]; title: string; body: string }>) {
    const allowed = new Set(await filterRecipientsByPreference(this.prisma, notices.flatMap((n) => n.recipients), 'Academic'));
    const rows = notices.flatMap((n) =>
      [...new Set(n.recipients)]
        .filter((id) => allowed.has(id))
        .map((recipientUserId) => ({ recipientUserId, category: 'Academic', title: n.title.slice(0, 160), body: n.body })),
    );
    if (rows.length === 0) return 0;
    await this.prisma.notification.createMany({ data: rows });
    this.realtime?.pushNotifications([...new Set(rows.map((r) => r.recipientUserId))]);
    return rows.length;
  }

  async notifyStep(markSubmissionId: string, step: MarksWorkflowStep, comments?: string | null) {
    try {
      const submission = await this.prisma.markSubmission.findUnique({
        where: { id: markSubmissionId },
        select: {
          id: true,
          sectionId: true,
          subjectId: true,
          submittedByUserId: true,
          examination: { select: { name: true, gradeId: true } },
        },
      });
      if (!submission) return;
      const [subject, section] = await Promise.all([
        this.prisma.subject.findUnique({
          where: { id: submission.subjectId },
          select: { name: true, departmentId: true },
        }),
        this.prisma.section.findUnique({
          where: { id: submission.sectionId },
          select: { name: true, gradeId: true },
        }),
      ]);
      const label = `${subject?.name ?? 'Subject'} · ${section?.name ?? 'Section'} · ${submission.examination?.name ?? 'Examination'}`;
      const note = comments ? ` Comment: ${comments}` : '';
      const gradeId = section?.gradeId ?? submission.examination?.gradeId ?? null;

      let recipients: string[] = [];
      let title = '';
      let body = '';
      switch (step) {
        case 'Submitted':
          recipients = await this.activeAppointeeUserIds({
            appointmentType: 'DepartmentHead',
            departmentId: subject?.departmentId,
          });
          title = 'Marks submitted for department review';
          body = `${label} was submitted and is waiting for your review.`;
          break;
        case 'DeptApproved':
        case 'DirectorApprovedDept':
          recipients = await this.activeAppointeeUserIds({ appointmentType: 'HeadOfGrade', gradeId });
          title = step === 'DeptApproved' ? 'Marks approved by Department Head' : 'Marks approved by the Director';
          body = `${label} is waiting for Head of Grade review.`;
          break;
        case 'DeptReturned':
          recipients = [submission.submittedByUserId];
          title = 'Marks returned for correction';
          body = `${label} was returned by the Department Head.${note}`;
          break;
        case 'DirectorReturned':
          recipients = [submission.submittedByUserId];
          title = 'Marks returned for correction';
          body = `${label} was returned by the Director.${note}`;
          break;
        case 'GradeApproved':
        case 'DirectorApprovedGrade':
          recipients = await this.roleUserIds(ActorCode.ACT_04);
          title = 'Results ready for final approval';
          body = `${label} was approved by the ${step === 'GradeApproved' ? 'Head of Grade' : 'Director'} and is ready for Registrar final approval.`;
          break;
        case 'GradeReturned':
        case 'RegistrarReturned':
          recipients = await this.activeAppointeeUserIds({
            appointmentType: 'DepartmentHead',
            departmentId: subject?.departmentId,
          });
          title =
            step === 'GradeReturned' ? 'Results returned by Head of Grade' : 'Results returned by Registrar';
          body = `${label} was returned to the department for review.${note}`;
          break;
      }
      // The head this step belongs to may not decide their own marks: the Director is told instead of them.
      const withDirector = (await directorReviewStages(this.prisma, [markSubmissionId])).has(markSubmissionId);
      if (withDirector) {
        recipients = await this.roleUserIds(ActorCode.ACT_03);
        title = 'Marks waiting for your approval';
        body = `${label} is waiting for you, because the head who normally approves it may not approve their own work.${note}`;
      }
      void this.emailUsers(recipients, title, body, `marks_${markSubmissionId}_${step}`);

      // Keep the submitting teacher informed of where their mark sheet is (DeptReturned already went to them).
      const teacherNotice: Partial<Record<MarksWorkflowStep, { title: string; body: string }>> = {
        DeptApproved: { title: 'Your marks were approved by the Department Head', body: `${label} is now with the ${withDirector ? 'Director' : 'Head of Grade'}.` },
        DirectorApprovedDept: { title: 'Your marks were approved by the Director', body: `${label} is now with the ${withDirector ? 'Director for the grade approval' : 'Head of Grade'}.` },
        DirectorApprovedGrade: { title: 'Your marks were approved by the Director', body: `${label} is now with the Registrar.` },
        GradeApproved: { title: 'Your marks were approved by the Head of Grade', body: `${label} is now with the Registrar.` },
        GradeReturned: {
          title: 'Your marks were returned by the Head of Grade',
          body: `${label} went back to the ${withDirector ? 'Director' : 'Department Head'} for review. They may return it to you for correction.${note}`,
        },
        RegistrarReturned: {
          title: 'Your marks were returned by the Registrar',
          body: `${label} went back to the ${withDirector ? 'Director' : 'Department Head'} for review. They may return it to you for correction.${note}`,
        },
      };
      const notice = teacherNotice[step];
      const toTeacher = Boolean(notice && submission.submittedByUserId && !recipients.includes(submission.submittedByUserId));
      await this.createNotices([
        { recipients, title, body },
        ...(notice && toTeacher ? [{ recipients: [submission.submittedByUserId], ...notice }] : []),
      ]);
      if (notice && toTeacher) {
        void this.emailUsers([submission.submittedByUserId], notice.title, notice.body, `marks_t_${markSubmissionId}_${step}`);
      }
      this.realtime?.publish({ domain: 'academics', action: `marks.${step}`, broad: true });
      this.realtime?.publish({ domain: 'results', action: `marks.${step}`, broad: true });
    } catch (err) {
      this.logger.warn(`Marks workflow notification failed (${step}): ${(err as Error).message}`);
    }
  }

  /** Tells each teacher whose mark sheets were in a publication that their marks are now published. */
  async notifyTeachersPublished(submissionIds: string[], examName: string) {
    if (submissionIds.length === 0) return;
    try {
      const subs = await this.prisma.markSubmission.findMany({
        where: { id: { in: submissionIds } },
        select: { submittedByUserId: true, subjectId: true, sectionId: true },
      });
      const [subjects, sections] = await Promise.all([
        this.prisma.subject.findMany({ where: { id: { in: [...new Set(subs.map((s) => s.subjectId))] } }, select: { id: true, name: true } }),
        this.prisma.section.findMany({ where: { id: { in: [...new Set(subs.map((s) => s.sectionId))] } }, select: { id: true, name: true } }),
      ]);
      const subjectName = new Map(subjects.map((s) => [s.id, s.name]));
      const sectionName = new Map(sections.map((s) => [s.id, s.name]));
      const byTeacher = new Map<string, string[]>();
      for (const s of subs) {
        if (!s.submittedByUserId) continue;
        const list = byTeacher.get(s.submittedByUserId) ?? [];
        list.push(`${subjectName.get(s.subjectId) ?? 'Subject'} · ${sectionName.get(s.sectionId) ?? 'Section'}`);
        byTeacher.set(s.submittedByUserId, list);
      }
      await this.createNotices(
        [...byTeacher].map(([userId, classes]) => ({
          recipients: [userId],
          title: 'Your marks were published',
          body: `${examName}: ${classes.join(', ')} published to students.`,
        })),
      );
      this.realtime?.publish({ domain: 'academics', action: 'marks.Published' });
      this.realtime?.publish({ domain: 'results', action: 'marks.Published' });
      this.realtime?.publish({ domain: 'registrar', action: 'marks.Published' });
    } catch (err) {
      this.logger.warn(`Teacher publish notification failed: ${(err as Error).message}`);
    }
  }

  /** In-app notice to each student (and verified parents with notification access) whose results were published. */
  async notifyPublished(enrollmentIds: string[], examName: string) {
    if (enrollmentIds.length === 0) return;
    try {
      const enrollments = await this.prisma.studentEnrollment.findMany({
        where: { id: { in: enrollmentIds } },
        select: {
          studentId: true,
          student: {
            select: {
              person: { select: { userAccount: { select: { id: true } } } },
              parentStudentLinks: {
                where: { verificationStatus: 'Verified', isActive: true, notificationAccess: true },
                select: { guardian: { select: { person: { select: { userAccount: { select: { id: true } } } } } } },
              },
            },
          },
        },
      });
      const rows: Array<{ recipientUserId: string; studentContextId: string }> = [];
      for (const e of enrollments as any[]) {
        const studentUser = e.student?.person?.userAccount?.id;
        if (studentUser) rows.push({ recipientUserId: studentUser, studentContextId: e.studentId });
        for (const link of e.student?.parentStudentLinks ?? []) {
          const parentUser = link.guardian?.person?.userAccount?.id;
          if (parentUser) rows.push({ recipientUserId: parentUser, studentContextId: e.studentId });
        }
      }
      const allowedRecipients = new Set(
        await filterRecipientsByPreference(this.prisma, rows.map((r) => r.recipientUserId), 'Academic'),
      );
      const deliverable = rows.filter((r) => allowedRecipients.has(r.recipientUserId));
      if (deliverable.length) {
        await this.prisma.notification.createMany({
          data: deliverable.map((r) => ({
            ...r,
            category: 'Academic',
            title: 'New approved results available',
            body: `Approved results for ${examName} are now available in Registered Courses and Academic History.`,
          })),
        });
        this.realtime?.pushNotifications(deliverable.map((r) => r.recipientUserId));
      }
      for (const e of enrollments) {
        this.realtime?.publish({ domain: 'results', action: 'results.published', targetStudentId: e.studentId });
        this.realtime?.publish({ domain: 'parents', action: 'results.published', targetStudentId: e.studentId });
      }
    } catch (err) {
      this.logger.warn(`Results-published notification failed: ${(err as Error).message}`);
    }
  }
}
