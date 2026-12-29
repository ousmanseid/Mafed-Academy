import { hasLeftSchool } from '../student-records/student-record-policy.js';
import { Injectable, Optional } from '@nestjs/common';
import { componentCategory } from '../examinations/assessment-structure.js';
import { Prisma } from '@prisma/client';
import { ActorCode, Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { FileDownloadService } from '../storage/file-download.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { allowsNotification } from '../notification-preferences/notification-preference.policy.js';
import { bumpSyncEpoch } from '../common/sync-epoch.js';
import { liveTimetableIds } from '../academics/grade-timetable.service.js';
import type { SmisSession } from '../auth/session.service.js';

const DAY_NAMES = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const ASN_TAG = (assignmentId: string) => `[ASN:${assignmentId}]`;
const MAX_SUBMISSION_FILES = 5;

function timeHm(value: Date | string | null | undefined): string {
  if (!value) return '';
  if (typeof value === 'string') {
    const hm = value.match(/(\d{2}:\d{2})/);
    return hm ? hm[1]! : value;
  }
  return value.toISOString().slice(11, 16);
}

function isoDate(value: Date | string | null | undefined): string {
  if (!value) return '';
  return (value instanceof Date ? value.toISOString() : String(value)).slice(0, 10);
}

function personName(p?: { firstName?: string | null; middleName?: string | null; lastName?: string | null } | null) {
  if (!p) return '';
  return [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ');
}

/** The student's enrollments, newest first, read by the same query that authorizes the reader. */
const TARGET_ENROLLMENTS = {
  orderBy: { enrolledAt: 'desc' },
  select: { id: true, academicYearId: true, gradeId: true, sectionId: true, status: true },
  take: 20,
} as const;
type TargetEnrollment = { id: string; academicYearId: string; gradeId: string; sectionId: string | null; status: string };

/**
 * Student & Verified-Guardian self-service reads (and student coursework writes) for the portal:
 * timetable, coursework with latest submission + teacher evaluation, assignment submission, and examination schedule.
 * Every query is strictly scoped to the signed-in student or verified linked ward (with academicAccess).
 */
@Injectable()
export class StudentPortalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly fileDownload: FileDownloadService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  private signedUrl(documentFileId: string): string {
    const signed = this.fileDownload.generateSignedToken(documentFileId);
    return `/api/v1/files/${documentFileId}/download?token=${signed.token}&expiresAt=${signed.expiresAt}`;
  }

  /** Resolves current enrollment for the signed-in student, or a verified linked ward for ACT-12 guardians. */
  private async resolveTargetEnrollment(session: SmisSession, requestedStudentId?: string) {
    let studentId: string;
    let enrollments: TargetEnrollment[];
    let left: boolean;
    const requested = requestedStudentId?.trim() || undefined;

    if (session.actorCode === ActorCode.ACT_11) {
      const student = await this.prisma.student.findFirst({
        where: { person: { userAccount: { id: session.userId } } },
        select: { id: true, studentCode: true, currentLifecycleStatus: true, enrollments: TARGET_ENROLLMENTS },
      });
      if (!student) throw Errors.notFound('No student record is linked to this account.');
      if (requested && requested !== student.id && requested !== student.studentCode) {
        throw Errors.forbidden('Students may only access their own academic portal.');
      }
      studentId = student.id;
      enrollments = student.enrollments;
      left = hasLeftSchool(student.currentLifecycleStatus);
    } else if (session.actorCode === ActorCode.ACT_12) {
      const links = await this.prisma.parentStudentLink.findMany({
        where: {
          verificationStatus: 'Verified',
          isActive: true,
          academicAccess: true,
          guardian: { person: { userAccount: { id: session.userId } } },
        },
        select: { studentId: true, isPrimary: true, student: { select: { studentCode: true, currentLifecycleStatus: true, enrollments: TARGET_ENROLLMENTS } } },
        orderBy: { isPrimary: 'desc' },
        take: 50,
      });
      const match = requested
        ? links.find((l) => l.studentId === requested || l.student.studentCode === requested)
        : links[0];
      if (!match) {
        throw Errors.forbidden('Parents may only view academic data of verified linked children with academic access.');
      }
      studentId = match.studentId;
      enrollments = match.student.enrollments;
      left = hasLeftSchool(match.student.currentLifecycleStatus);
    } else {
      throw Errors.forbidden('Your role cannot access the student self-service portal.');
    }


    // A former student has no class: no timetable, no assignments and nothing to submit.
    const enrollment = left ? null : enrollments.find((e) => e.status === 'Active') || enrollments[0] || null;
    return { studentId, enrollment, left };
  }

  private async teacherNames(employeeIds: string[]): Promise<Map<string, string>> {
    const ids = [...new Set(employeeIds.filter(Boolean))];
    if (ids.length === 0) return new Map();
    const employees = await this.prisma.employee.findMany({
      where: { id: { in: ids } },
      select: { id: true, person: { select: { firstName: true, middleName: true, lastName: true } } },
      take: ids.length,
    });
    return new Map(employees.map((e) => [e.id, personName(e.person)]));
  }

  /** Teachers assigned to a class in a year, with their names. */
  private classTeachers(sectionId: string, academicYearId: string) {
    return this.prisma.teacherAssignment.findMany({
      where: { sectionId, academicYearId, isActive: true },
      select: {
        id: true,
        subjectId: true,
        employeeId: true,
        employee: { select: { person: { select: { firstName: true, middleName: true, lastName: true } } } },
      },
      take: 400,
    });
  }

  private registeredSubjects(enrollmentId: string): Promise<Array<{ subjectId: string }>> {
    return typeof (this.prisma as any).studentCourseRegistration?.findMany === 'function'
      ? this.prisma.studentCourseRegistration.findMany({
          where: { studentEnrollmentId: enrollmentId, status: 'Registered' },
          select: { subjectId: true },
          take: 100,
        })
      : Promise.resolve([]);
  }
  async getMyTimetable(session: SmisSession, requestedStudentId?: string) {
    const { enrollment } = await this.resolveTargetEnrollment(session, requestedStudentId);
    if (!enrollment?.sectionId) return [];

    // One round trip: every published slot of the class is read, then narrowed to the live timetable of the
    // student's grade for the current semester (one record for all) and to the registered courses.
    const [regs, liveIds, published, assigned] = await Promise.all([
      this.registeredSubjects(enrollment.id),
      liveTimetableIds(this.prisma, enrollment.academicYearId, enrollment.gradeId ?? null),
      this.prisma.timetableSlot.findMany({
        where: { sectionId: enrollment.sectionId, timetable: { academicYearId: enrollment.academicYearId, status: 'Published' } },
        include: { subject: true, classroom: true },
        orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
        take: 2000,
      }),
      this.classTeachers(enrollment.sectionId, enrollment.academicYearId),
    ]);
    const registered = new Set(regs.map((r) => r.subjectId));
    const slots = published
      .filter((s) => liveIds.includes(s.timetableId) && (registered.size === 0 || registered.has(s.subjectId)))
      .slice(0, 300);
    const teachers = new Map(assigned.map((t) => [t.employeeId, personName(t.employee?.person)]));
    // A slot may still name a teacher whose assignment to the class has ended.
    const unnamed = slots.map((s) => s.teacherEmployeeId).filter((id) => !teachers.has(id));
    for (const [id, name] of await this.teacherNames(unnamed)) teachers.set(id, name);
    return slots.map((s) => ({
      id: s.id,
      periodNo: s.periodNo,
      dayOfWeek: DAY_NAMES[s.dayOfWeek] || String(s.dayOfWeek),
      startTime: timeHm(s.startTime),
      endTime: timeHm(s.endTime),
      subjectName: s.subject.name,
      subjectCode: s.subject.code,
      teacherName: teachers.get(s.teacherEmployeeId) || '',
      classroom: [s.classroom.roomCode, s.classroom.building].filter(Boolean).join(' · '),
      isLab: /lab/i.test(s.classroom.roomType || ''),
    }));
  }

  /** Coursework of the student's active registered courses (published and closed) with latest submission. */
  async getMyAssignments(session: SmisSession, requestedStudentId?: string) {
    const { enrollment } = await this.resolveTargetEnrollment(session, requestedStudentId);
    if (!enrollment?.sectionId) return [];

    // Everything of the class is read in one round trip, then narrowed to the registered courses.
    const ofClass = { sectionId: enrollment.sectionId, academicYearId: enrollment.academicYearId, isActive: true };
    const [regs, classAssignments, classItems, classMaterials] = await Promise.all([
      this.registeredSubjects(enrollment.id),
      this.classTeachers(enrollment.sectionId, enrollment.academicYearId),
      this.prisma.assignment.findMany({
        where: { teacherAssignment: ofClass, status: { in: ['Published', 'Closed'] } },
        include: {
          assignmentSubmissions: {
            where: { studentEnrollmentId: enrollment.id },
            orderBy: { versionNo: 'desc' },
            take: 1,
            include: { submissionFiles: true, feedbacks: { orderBy: { createdAt: 'desc' }, take: 1 } },
          },
        },
        orderBy: { dueAt: 'asc' },
        take: 2000,
      }),
      this.prisma.teachingMaterial.findMany({
        where: { teacherAssignment: ofClass, description: { contains: '[ASN:' } },
        select: { id: true, title: true, description: true, documentFileId: true, teacherAssignmentId: true },
        orderBy: { publishedAt: 'desc' },
        take: 2000,
      }),
    ]);
    const registered = new Set(regs.map((r) => r.subjectId));
    const teacherAssignments = classAssignments.filter((t) => registered.size === 0 || registered.has(t.subjectId)).slice(0, 200);
    if (teacherAssignments.length === 0) return [];
    const taMap = new Map(teacherAssignments.map((t) => [t.id, t]));
    const items = classItems.filter((a) => taMap.has(a.teacherAssignmentId)).slice(0, 500);
    const materials = classMaterials.filter((m) => taMap.has(m.teacherAssignmentId)).slice(0, 500);
    const teachers = new Map(teacherAssignments.map((t) => [t.employeeId, personName(t.employee?.person)]));

    const docIds = [
      ...new Set([
        ...materials.map((m) => m.documentFileId),
        ...items.flatMap((a) => a.assignmentSubmissions.flatMap((s) => s.submissionFiles.map((f) => f.documentFileId))),
      ]),
    ];
    const [subjects, docs] = await Promise.all([
      items.length
        ? this.prisma.subject.findMany({
            where: { id: { in: [...new Set(teacherAssignments.map((t) => t.subjectId))] } },
            select: { id: true, name: true, code: true },
            take: teacherAssignments.length,
          })
        : Promise.resolve([]),
      docIds.length
        ? this.prisma.documentFile.findMany({
            where: { id: { in: docIds } },
            select: { id: true, originalFilename: true, byteSize: true, mimeType: true, scanStatus: true },
            take: docIds.length,
          })
        : Promise.resolve([]),
    ]);
    const subjectMap = new Map(subjects.map((s) => [s.id, s]));
    const docMap = new Map(docs.map((d) => [d.id, d]));
    const fileView = (documentFileId: string) => {
      const doc = docMap.get(documentFileId);
      return {
        documentFileId,
        name: doc?.originalFilename || 'file',
        byteSize: doc ? Number(doc.byteSize) : 0,
        mimeType: doc?.mimeType || '',
        url: doc && doc.scanStatus === 'Clean' ? this.signedUrl(doc.id) : null,
      };
    };

    return items.map((a) => {
      const ta = taMap.get(a.teacherAssignmentId);
      const subject = ta ? subjectMap.get(ta.subjectId) : undefined;
      const latest = a.assignmentSubmissions[0] || null;
      const feedback = latest?.feedbacks[0] || null;
      const isResubmitRequested =
        Boolean(feedback) && feedback!.score === null && Boolean(feedback!.comment?.startsWith('[RESUBMIT_REQUESTED]'));
      const cleanComment = feedback?.comment ? feedback.comment.replace(/^\[RESUBMIT_REQUESTED\]\s*/i, '') : null;
      return {
        id: a.id,
        subjectId: ta?.subjectId || '',
        subjectName: subject?.name || '',
        subjectCode: subject?.code || '',
        title: a.title,
        instructions: a.instructions,
        teacherName: (ta && teachers.get(ta.employeeId)) || '',
        assignedDate: isoDate(a.createdAt),
        dueDate: a.dueAt.toISOString(),
        maxScore: Number(a.maxScore),
        allowLate: a.allowLate,
        status: a.status,
        learningMaterials: materials
          .filter((m) => m.description?.includes(ASN_TAG(a.id)))
          .map((m) => ({ ...fileView(m.documentFileId), title: m.title })),
        submission: latest
          ? {
              id: latest.id,
              versionNo: latest.versionNo,
              submittedAt: latest.submittedAt.toISOString(),
              isLate: latest.isLate,
              notes: latest.notes,
              status: feedback
                ? isResubmitRequested
                  ? 'ResubmissionRequested'
                  : 'Graded'
                : 'Submitted',
              canResubmit: !feedback || isResubmitRequested,
              score: feedback?.score != null ? Number(feedback.score) : null,
              teacherFeedback: cleanComment,
              gradedAt: feedback?.createdAt?.toISOString() || null,
              files: latest.submissionFiles.map((f) => fileView(f.documentFileId)),
            }
          : null,
      };
    });
  }

  /**
   * Records a new versioned submission (TC-032) of the student's own files for coursework of their registered class.
   * The files must have been uploaded by this student through POST /files/upload.
   */
  async submitMyAssignment(
    session: SmisSession,
    assignmentId: string,
    dto: { documentFileIds?: unknown; notes?: unknown },
  ) {
    if (session.actorCode !== ActorCode.ACT_11) {
      throw Errors.forbidden('Only students can submit coursework.');
    }
    const { studentId, enrollment, left } = await this.resolveTargetEnrollment(session);
    if (left) throw Errors.forbidden('Former students cannot submit coursework.', 'STUDENT_ALREADY_LEFT');
    if (!enrollment?.sectionId) {
      throw Errors.illegalState('You are not placed in a class section yet, so coursework cannot be submitted.');
    }

    const fileIds = Array.isArray(dto?.documentFileIds)
      ? [...new Set(dto.documentFileIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0))]
      : [];
    if (fileIds.length === 0) throw Errors.validation('Attach at least one file to submit.');
    if (fileIds.length > MAX_SUBMISSION_FILES) {
      throw Errors.validation(`A submission can include at most ${MAX_SUBMISSION_FILES} files.`);
    }
    const notes = typeof dto?.notes === 'string' && dto.notes.trim() ? dto.notes.trim().slice(0, 2000) : null;

    // Read together, checked below in the order the student sees the errors.
    const docsRead = this.prisma.documentFile.findMany({
      where: { id: { in: fileIds } },
      select: { id: true, uploadedByUserId: true, scanStatus: true },
      take: fileIds.length,
    });
    docsRead.catch(() => undefined); // a malformed file id is reported after the assignment checks
    const [assignment, registered, latest] = await Promise.all([
      this.prisma.assignment.findUnique({
        where: { id: assignmentId },
        include: {
          teacherAssignment: {
            select: {
              sectionId: true,
              academicYearId: true,
              subjectId: true,
              isActive: true,
              employeeId: true,
              employee: { select: { person: { select: { userAccount: { select: { id: true, status: true } } } } } },
            },
          },
        },
      }),
      typeof (this.prisma as any).studentCourseRegistration?.findMany === 'function'
        ? this.prisma.studentCourseRegistration.findMany({
            where: { studentEnrollmentId: enrollment.id, status: 'Registered' },
            select: { subjectId: true },
            take: 500,
          })
        : Promise.resolve(null),
      this.prisma.assignmentSubmission.findFirst({
        where: { assignmentId, studentEnrollmentId: enrollment.id },
        orderBy: { versionNo: 'desc' },
        include: { feedbacks: { orderBy: { createdAt: 'desc' }, take: 1 } },
      }),
    ]);
    if (
      !assignment ||
      assignment.teacherAssignment.isActive === false ||
      assignment.teacherAssignment.sectionId !== enrollment.sectionId ||
      assignment.teacherAssignment.academicYearId !== enrollment.academicYearId ||
      !['Published', 'Closed'].includes(assignment.status)
    ) {
      throw Errors.notFound('This assignment was not found for your class.');
    }

    if (registered && !registered.some((r) => r.subjectId === assignment.teacherAssignment.subjectId)) {
      throw Errors.forbidden('You are not actively registered in this course.');
    }

    if (assignment.status !== 'Published') {
      throw Errors.illegalState('This assignment is closed and no longer accepts submissions.');
    }
    const now = new Date();
    const isLate = now.getTime() > assignment.dueAt.getTime();
    if (isLate && !assignment.allowLate) {
      throw Errors.illegalState('The due date has passed and this assignment does not accept late submissions.');
    }

    const docs = await docsRead;
    if (docs.length !== fileIds.length || docs.some((d) => d.uploadedByUserId !== session.userId)) {
      throw Errors.forbidden('Only files you uploaded yourself can be attached to your submission.');
    }
    if (docs.some((d) => d.scanStatus !== 'Clean')) {
      throw Errors.fileValidation('One of the files did not pass the security scan.', 'FILE_NOT_CLEAN');
    }

    const latestFeedback = latest?.feedbacks[0] || null;
    if (latest && latestFeedback && latestFeedback.score !== null) {
      throw Errors.illegalState('This assignment has already been graded; a new version cannot be submitted.');
    }
    const versionNo = (latest?.versionNo || 0) + 1;

    const teacherUid =
      (assignment.teacherAssignment as any).employee?.person?.userAccount?.status === 'Active'
        ? (assignment.teacherAssignment as any).employee.person.userAccount.id
        : null;
    // The preference is read while the submission is saved; it only matters once the submission is committed.
    const notifyTeacher = teacherUid ? allowsNotification(this.prisma, teacherUid, 'Academic') : Promise.resolve(false);
    notifyTeacher.catch(() => undefined);

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const submission = await tx.assignmentSubmission.create({
          data: { assignmentId, studentEnrollmentId: enrollment.id, versionNo, isLate, notes },
        });
        await tx.submissionFile.createMany({
          data: fileIds.map((documentFileId) => ({ assignmentSubmissionId: submission.id, documentFileId })),
        });
        await this.audit.log(
          {
            entityType: 'AssignmentSubmission',
            entityId: submission.id,
            eventCategory: 'ACADEMIC',
            action: 'STUDENT_ASSIGNMENT_SUBMITTED',
            actorUserId: session.userId,
            actorCode: session.actorCode,
            afterState: { assignmentId, versionNo, isLate, fileCount: fileIds.length },
          },
          tx,
        );
        return submission;
      });

      if (teacherUid && (await notifyTeacher)) {
        try {
          if (typeof (this.prisma as any).notification?.create === 'function') {
            await this.prisma.notification.create({
              data: {
                recipientUserId: teacherUid,
                studentContextId: studentId,
                category: 'Academic',
                title: `Assignment Submitted: ${assignment.title}`.slice(0, 160),
                body: `Version ${versionNo}${isLate ? ' (Late)' : ''} submitted for review.`,
              },
            });
            this.realtime?.pushNotifications([teacherUid]);
          }
        } catch {
          // Best-effort notification never cancels submission.
        }
      }
      bumpSyncEpoch('academics');
      bumpSyncEpoch('students');
      this.realtime?.publish({ domain: 'academics', action: 'ASSIGNMENT_SUBMITTED', targetStudentId: studentId });
      this.realtime?.publish({ domain: 'students', action: 'ASSIGNMENT_SUBMITTED', targetStudentId: studentId });

      return {
        id: created.id,
        assignmentId,
        versionNo: created.versionNo,
        submittedAt: created.submittedAt.toISOString(),
        isLate: created.isLate,
      };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw Errors.conflict('Another submission of this assignment was just recorded. Refresh and try again.');
      }
      throw err;
    }
  }
}
