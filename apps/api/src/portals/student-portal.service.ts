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
    let studentId: string | null = null;
    const requested = requestedStudentId?.trim() || undefined;

    if (session.actorCode === ActorCode.ACT_11) {
      const student = await this.prisma.student.findFirst({
        where: { person: { userAccount: { id: session.userId } } },
        select: { id: true, studentCode: true },
      });
      if (!student) throw Errors.notFound('No student record is linked to this account.');
      if (requested && requested !== student.id && requested !== student.studentCode) {
        throw Errors.forbidden('Students may only access their own academic portal.');
      }
      studentId = student.id;
    } else if (session.actorCode === ActorCode.ACT_12) {
      const links = await this.prisma.parentStudentLink.findMany({
        where: {
          verificationStatus: 'Verified',
          isActive: true,
          academicAccess: true,
          guardian: { person: { userAccount: { id: session.userId } } },
        },
        select: { studentId: true, isPrimary: true, student: { select: { studentCode: true } } },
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
    } else {
      throw Errors.forbidden('Your role cannot access the student self-service portal.');
    }

    const enrollments = await this.prisma.studentEnrollment.findMany({
      where: { studentId },
      orderBy: { enrolledAt: 'desc' },
      select: { id: true, academicYearId: true, gradeId: true, sectionId: true, status: true },
      take: 20,
    });
    const enrollment = enrollments.find((e) => e.status === 'Active') || enrollments[0] || null;
    return { studentId, enrollment };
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

  async getMyTimetable(session: SmisSession, requestedStudentId?: string) {
    const { enrollment } = await this.resolveTargetEnrollment(session, requestedStudentId);
    if (!enrollment?.sectionId) return [];

    const regs =
      typeof (this.prisma as any).studentCourseRegistration?.findMany === 'function'
        ? await this.prisma.studentCourseRegistration.findMany({
            where: { studentEnrollmentId: enrollment.id, status: 'Registered' },
            select: { subjectId: true },
            take: 100,
          })
        : [];
    const registeredSubjectIds = regs.map((r) => r.subjectId);

    // The live published timetable of the student's grade for the current semester (one record for all).
    const liveIds = await liveTimetableIds(this.prisma, enrollment.academicYearId, enrollment.gradeId ?? null);
    if (liveIds.length === 0) return [];
    const slots = await this.prisma.timetableSlot.findMany({
      where: {
        sectionId: enrollment.sectionId,
        timetableId: { in: liveIds },
        ...(registeredSubjectIds.length > 0 ? { subjectId: { in: registeredSubjectIds } } : {}),
      },
      include: { subject: true, classroom: true },
      orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
      take: 300,
    });
    const teachers = await this.teacherNames(slots.map((s) => s.teacherEmployeeId));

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

    const regs =
      typeof (this.prisma as any).studentCourseRegistration?.findMany === 'function'
        ? await this.prisma.studentCourseRegistration.findMany({
            where: { studentEnrollmentId: enrollment.id, status: 'Registered' },
            select: { subjectId: true },
            take: 100,
          })
        : [];
    const registeredSubjectIds = [...new Set(regs.map((r) => r.subjectId))];

    const teacherAssignments = await this.prisma.teacherAssignment.findMany({
      where: {
        sectionId: enrollment.sectionId,
        academicYearId: enrollment.academicYearId,
        isActive: true,
        ...(registeredSubjectIds.length > 0 ? { subjectId: { in: registeredSubjectIds } } : {}),
      },
      select: { id: true, subjectId: true, employeeId: true },
      take: 200,
    });
    if (teacherAssignments.length === 0) return [];
    const taMap = new Map(teacherAssignments.map((t) => [t.id, t]));
    const taIds = teacherAssignments.map((t) => t.id);

    const [items, subjects, teachers, materials] = await Promise.all([
      this.prisma.assignment.findMany({
        where: { teacherAssignmentId: { in: taIds }, status: { in: ['Published', 'Closed'] } },
        include: {
          assignmentSubmissions: {
            where: { studentEnrollmentId: enrollment.id },
            orderBy: { versionNo: 'desc' },
            take: 1,
            include: { submissionFiles: true, feedbacks: { orderBy: { createdAt: 'desc' }, take: 1 } },
          },
        },
        orderBy: { dueAt: 'asc' },
        take: 500,
      }),
      this.prisma.subject.findMany({
        where: { id: { in: [...new Set(teacherAssignments.map((t) => t.subjectId))] } },
        select: { id: true, name: true, code: true },
        take: teacherAssignments.length,
      }),
      this.teacherNames(teacherAssignments.map((t) => t.employeeId)),
      this.prisma.teachingMaterial.findMany({
        where: { teacherAssignmentId: { in: taIds }, description: { contains: '[ASN:' } },
        select: { id: true, title: true, description: true, documentFileId: true },
        orderBy: { publishedAt: 'desc' },
        take: 500,
      }),
    ]);
    const subjectMap = new Map(subjects.map((s) => [s.id, s]));

    const docIds = [
      ...new Set([
        ...materials.map((m) => m.documentFileId),
        ...items.flatMap((a) => a.assignmentSubmissions.flatMap((s) => s.submissionFiles.map((f) => f.documentFileId))),
      ]),
    ];
    const docs = docIds.length
      ? await this.prisma.documentFile.findMany({
          where: { id: { in: docIds } },
          select: { id: true, originalFilename: true, byteSize: true, mimeType: true, scanStatus: true },
          take: docIds.length,
        })
      : [];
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
    const { studentId, enrollment } = await this.resolveTargetEnrollment(session);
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

    const assignment = await this.prisma.assignment.findUnique({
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
    });
    if (
      !assignment ||
      assignment.teacherAssignment.isActive === false ||
      assignment.teacherAssignment.sectionId !== enrollment.sectionId ||
      assignment.teacherAssignment.academicYearId !== enrollment.academicYearId ||
      !['Published', 'Closed'].includes(assignment.status)
    ) {
      throw Errors.notFound('This assignment was not found for your class.');
    }

    if (typeof (this.prisma as any).studentCourseRegistration?.findFirst === 'function') {
      const reg = await this.prisma.studentCourseRegistration.findFirst({
        where: {
          studentEnrollmentId: enrollment.id,
          subjectId: assignment.teacherAssignment.subjectId,
          status: 'Registered',
        },
        select: { id: true },
      });
      if (!reg) {
        throw Errors.forbidden('You are not actively registered in this course.');
      }
    }

    if (assignment.status !== 'Published') {
      throw Errors.illegalState('This assignment is closed and no longer accepts submissions.');
    }
    const now = new Date();
    const isLate = now.getTime() > assignment.dueAt.getTime();
    if (isLate && !assignment.allowLate) {
      throw Errors.illegalState('The due date has passed and this assignment does not accept late submissions.');
    }

    const docs = await this.prisma.documentFile.findMany({
      where: { id: { in: fileIds } },
      select: { id: true, uploadedByUserId: true, scanStatus: true },
      take: fileIds.length,
    });
    if (docs.length !== fileIds.length || docs.some((d) => d.uploadedByUserId !== session.userId)) {
      throw Errors.forbidden('Only files you uploaded yourself can be attached to your submission.');
    }
    if (docs.some((d) => d.scanStatus !== 'Clean')) {
      throw Errors.fileValidation('One of the files did not pass the security scan.', 'FILE_NOT_CLEAN');
    }

    const latest = await this.prisma.assignmentSubmission.findFirst({
      where: { assignmentId, studentEnrollmentId: enrollment.id },
      orderBy: { versionNo: 'desc' },
      include: { feedbacks: { orderBy: { createdAt: 'desc' }, take: 1 } },
    });
    const latestFeedback = latest?.feedbacks[0] || null;
    if (latest && latestFeedback && latestFeedback.score !== null) {
      throw Errors.illegalState('This assignment has already been graded; a new version cannot be submitted.');
    }
    const versionNo = (latest?.versionNo || 0) + 1;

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

      const teacherUid =
        (assignment.teacherAssignment as any).employee?.person?.userAccount?.status === 'Active'
          ? (assignment.teacherAssignment as any).employee.person.userAccount.id
          : null;
      if (teacherUid && (await allowsNotification(this.prisma, teacherUid, 'Academic'))) {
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

  /** Examinations (non-draft) of the student's grade and academic year, filtered to registered courses. */
  async getMyExaminations(session: SmisSession, requestedStudentId?: string) {
    const { enrollment } = await this.resolveTargetEnrollment(session, requestedStudentId);
    if (!enrollment) return [];

    const [latestExams, regs, publications] = await Promise.all([
      // The newest 50 examinations (a long year must not hide the upcoming finals), shown in date order.
      this.prisma.examination.findMany({
        where: {
          academicYearId: enrollment.academicYearId,
          gradeId: enrollment.gradeId,
          status: { not: 'Draft' },
        },
        include: { assessmentComponents: true },
        orderBy: [{ examWindowStart: 'desc' }, { createdAt: 'desc' }],
        take: 50,
      }),
      typeof (this.prisma as any).studentCourseRegistration?.findMany === 'function'
        ? this.prisma.studentCourseRegistration.findMany({
            where: { studentEnrollmentId: enrollment.id, status: 'Registered' },
            select: { subjectId: true },
            take: 100,
          })
        : Promise.resolve([]),
      typeof (this.prisma as any).resultPublication?.findMany === 'function'
        ? this.prisma.resultPublication.findMany({
            where: { gradeId: enrollment.gradeId, isCurrent: true },
            select: { examinationId: true, sectionId: true },
            take: 50,
          })
        : Promise.resolve([]),
    ]);
    const registeredIds = new Set(regs.map((r) => r.subjectId));
    const exams = [...latestExams].reverse();
    const subjectIds = [...new Set(exams.flatMap((e) => e.assessmentComponents.map((c) => c.subjectId)))];
    const subjects = subjectIds.length
      ? await this.prisma.subject.findMany({
          where: { id: { in: subjectIds } },
          select: { id: true, name: true, code: true },
          take: subjectIds.length,
        })
      : [];
    const subjectMap = new Map(subjects.map((s) => [s.id, s]));
    // Hall and seat exist only for final examination papers, and only when the Registrar assigned them.
    const seats = exams.length
      ? await this.prisma.examSeatAllocation.findMany({
          where: { studentEnrollmentId: enrollment.id, examinationId: { in: exams.map((e) => e.id) } },
          select: { examinationId: true, hallName: true, seatNo: true },
          take: exams.length,
        })
      : [];
    const seatByExam = new Map(seats.map((s) => [s.examinationId, s]));

    return exams.flatMap((exam) => {
      const hasPublishedResults = publications.some(
        (p) => p.examinationId === exam.id && (p.sectionId === null || p.sectionId === enrollment.sectionId),
      );
      return exam.assessmentComponents
        .filter((c) => registeredIds.size === 0 || registeredIds.has(c.subjectId))
        .map((c) => {
          const subject = subjectMap.get(c.subjectId);
          return {
            id: c.id,
            examinationId: exam.id,
            title: exam.name,
            paperTitle: c.name,
            subjectId: c.subjectId,
            subjectName: subject?.name || '',
            subjectCode: subject?.code || '',
            examStatus: exam.status,
            windowStart: isoDate(exam.examWindowStart),
            windowEnd: isoDate(exam.examWindowEnd),
            maxMarks: Number(c.maxScore),
            weightPercent: Number(c.weightPercent),
            isPublished: hasPublishedResults,
            assessmentType: componentCategory(c.name),
            hall: componentCategory(c.name) === 'final' ? seatByExam.get(exam.id)?.hallName ?? null : null,
            seatNumber: componentCategory(c.name) === 'final' ? seatByExam.get(exam.id)?.seatNo ?? null : null,
          };
        });
    });
  }
}
