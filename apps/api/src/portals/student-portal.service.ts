import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { FileDownloadService } from '../storage/file-download.service.js';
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
 * Student self-service (ACT-11) reads and writes for the student portal: the class timetable, coursework
 * with the student's own submissions, assignment submission and the examination schedule. Every query is
 * scoped to the signed-in student's own enrollment; nothing is taken from the request but ids to act on.
 */
@Injectable()
export class StudentPortalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly fileDownload: FileDownloadService,
  ) {}

  private signedUrl(documentFileId: string): string {
    const signed = this.fileDownload.generateSignedToken(documentFileId);
    return `/api/v1/files/${documentFileId}/download?token=${signed.token}&expiresAt=${signed.expiresAt}`;
  }

  /** The signed-in student's current enrollment (Active first, otherwise the most recent one). */
  private async resolveOwnEnrollment(session: SmisSession) {
    const student = await this.prisma.student.findFirst({
      where: { person: { userAccount: { id: session.userId } } },
      select: { id: true },
    });
    if (!student) throw Errors.notFound('No student record is linked to this account.');
    const enrollments = await this.prisma.studentEnrollment.findMany({
      where: { studentId: student.id },
      orderBy: { enrolledAt: 'desc' },
      select: { id: true, academicYearId: true, gradeId: true, sectionId: true, status: true },
      take: 20,
    });
    const enrollment = enrollments.find((e) => e.status === 'Active') || enrollments[0] || null;
    return { studentId: student.id, enrollment };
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

  async getMyTimetable(session: SmisSession) {
    const { enrollment } = await this.resolveOwnEnrollment(session);
    if (!enrollment?.sectionId) return [];

    const slots = await this.prisma.timetableSlot.findMany({
      where: { sectionId: enrollment.sectionId, timetable: { status: 'Published' } },
      include: { subject: true, classroom: true },
      orderBy: [{ dayOfWeek: 'asc' }, { periodNo: 'asc' }],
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

  /** Coursework of the student's class (published and closed) with the student's own latest submission. */
  async getMyAssignments(session: SmisSession) {
    const { enrollment } = await this.resolveOwnEnrollment(session);
    if (!enrollment?.sectionId) return [];

    const teacherAssignments = await this.prisma.teacherAssignment.findMany({
      where: { sectionId: enrollment.sectionId, academicYearId: enrollment.academicYearId },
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
      return {
        id: a.id,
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
              status: feedback ? 'Graded' : 'Submitted',
              score: feedback?.score != null ? Number(feedback.score) : null,
              teacherFeedback: feedback?.comment || null,
              gradedAt: feedback?.createdAt?.toISOString() || null,
              files: latest.submissionFiles.map((f) => fileView(f.documentFileId)),
            }
          : null,
      };
    });
  }

  /**
   * Records a new versioned submission (TC-032) of the student's own files for coursework of their class.
   * The files must have been uploaded by this student through POST /files/upload.
   */
  async submitMyAssignment(
    session: SmisSession,
    assignmentId: string,
    dto: { documentFileIds?: unknown; notes?: unknown },
  ) {
    const { enrollment } = await this.resolveOwnEnrollment(session);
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
      include: { teacherAssignment: { select: { sectionId: true, academicYearId: true } } },
    });
    if (
      !assignment ||
      assignment.teacherAssignment.sectionId !== enrollment.sectionId ||
      assignment.teacherAssignment.academicYearId !== enrollment.academicYearId ||
      !['Published', 'Closed'].includes(assignment.status)
    ) {
      throw Errors.notFound('This assignment was not found for your class.');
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
      include: { feedbacks: { select: { id: true }, take: 1 } },
    });
    if (latest && latest.feedbacks.length > 0) {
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

  /** Examinations of the student's grade and year (not drafts), one entry per subject component. */
  async getMyExaminations(session: SmisSession) {
    const { enrollment } = await this.resolveOwnEnrollment(session);
    if (!enrollment) return [];

    const exams = await this.prisma.examination.findMany({
      where: {
        academicYearId: enrollment.academicYearId,
        gradeId: enrollment.gradeId,
        status: { not: 'Draft' },
      },
      include: { assessmentComponents: true },
      orderBy: { examWindowStart: 'asc' },
      take: 50,
    });
    const subjectIds = [...new Set(exams.flatMap((e) => e.assessmentComponents.map((c) => c.subjectId)))];
    const subjects = subjectIds.length
      ? await this.prisma.subject.findMany({
          where: { id: { in: subjectIds } },
          select: { id: true, name: true, code: true },
          take: subjectIds.length,
        })
      : [];
    const subjectMap = new Map(subjects.map((s) => [s.id, s]));

    return exams.flatMap((exam) =>
      exam.assessmentComponents.map((c) => {
        const subject = subjectMap.get(c.subjectId);
        return {
          id: c.id,
          examinationId: exam.id,
          title: exam.name,
          paperTitle: c.name,
          subjectName: subject?.name || '',
          subjectCode: subject?.code || '',
          examStatus: exam.status,
          windowStart: isoDate(exam.examWindowStart),
          windowEnd: isoDate(exam.examWindowEnd),
          maxMarks: Number(c.maxScore),
          weightPercent: Number(c.weightPercent),
          isPublished: true,
        };
      }),
    );
  }
}
