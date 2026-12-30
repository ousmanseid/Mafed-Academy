import { Injectable, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ActorCode, CorrectAttendanceSchema, Errors } from '@mafed/shared';
import { liveTimetableIdsForCurrentYears } from '../academics/grade-timetable.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { FileValidationService } from '../storage/file-validation.service.js';
import { ClamavScannerService } from '../storage/clamav-scanner.service.js';
import { PrivateStorageAdapter } from '../storage/private-storage.adapter.js';
import { FileDownloadService } from '../storage/file-download.service.js';
import { AttendanceCorrectionService } from '../attendance/attendance-correction.service.js';
import type { MafedAttendanceStatus } from '../attendance/daily-attendance.service.js';
import { MarksAuditAdjustmentService } from '../examinations/marks-audit-adjustment.service.js';
import type { SmisSession } from '../auth/session.service.js';
import { parseStringList } from '../staff/recruitment-helpers.js';
import { bumpSyncEpoch } from '../common/sync-epoch.js';
import { RealtimeService } from '../events/realtime.service.js';
import { TeacherOpsService } from './teacher-ops.service.js';
import { eager } from './eager.js';

const ASN_PREFIX_REGEX = /^\[ASN:([0-9a-f-]+)\]\s*/i;

function formatTimeHm(value: Date | string | null | undefined): string {
  if (!value) return '00:00';
  if (typeof value === 'string') {
    const hm = value.match(/(\d{2}:\d{2})/);
    return hm ? hm[1]! : value;
  }
  return value.toISOString().slice(11, 16);
}

function getIsoWeekday(date: Date): number {
  const day = date.getDay();
  return day === 0 ? 7 : day;
}

@Injectable()
export class TeacherMaterialsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly fileValidation: FileValidationService,
    private readonly clamav: ClamavScannerService,
    private readonly storage: PrivateStorageAdapter,
    private readonly fileDownload: FileDownloadService,
    private readonly teacherOps: TeacherOpsService,
    @Optional() private readonly attendanceCorrection?: AttendanceCorrectionService,
    @Optional() private readonly marksAdjustment?: MarksAuditAdjustmentService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  private buildSignedDownloadUrl(documentFileId: string): string {
    const signed = this.fileDownload.generateSignedToken(documentFileId);
    return `/api/v1/files/${documentFileId}/download?token=${signed.token}&expiresAt=${signed.expiresAt}`;
  }

  private async getEmployeeOrThrow(personId: string) {
    const employee = await this.prisma.employee.findUnique({
      where: { personId },
      include: { person: true },
    });
    if (!employee) {
      throw Errors.forbidden(
        'No active employee profile found for authenticated user.',
        'TEACHER_EMPLOYEE_NOT_FOUND',
      );
    }
    return employee;
  }

  /**
   * Single round trip for the teacher's assignment scope (was 7–8 queries in 3 round trips, one of
   * which pulled every enrollment row of the teacher's sections only to count them).
   */
  private async getActiveAssignmentsEnrichedSql(personId: string) {
    const rows = await this.prisma.$queryRaw<Array<{
      id: string; employee_id: string; academic_year_id: string; section_id: string; subject_id: string;
      assignment_role: string; year_name: string | null; year_code: string | null; section_name: string | null;
      grade_id: string | null; grade_name: string | null; stream_name: string | null; subject_code: string | null;
      subject_name: string | null; department_id: string | null; department_name: string | null;
      slot_room: string | null; section_room: string | null; slot_count: number; enrolled: number;
    }>>`
      SELECT ta.id, ta.employee_id, ta.academic_year_id, ta.section_id, ta.subject_id, ta.assignment_role,
             ay.name AS year_name, ay.code AS year_code, s.name AS section_name,
             s.grade_id, g.name AS grade_name, st.name AS stream_name,
             sub.code AS subject_code, sub.name AS subject_name, sub.department_id, d.name AS department_name,
             slots.first_room AS slot_room,
             CASE WHEN sc.id IS NULL THEN NULL ELSE sc.room_code || ' (' || sc.building || ')' END AS section_room,
             COALESCE(slots.n, 0)::int AS slot_count,
             COALESCE(ec.enrolled, 0)::int AS enrolled
        FROM teacher_assignment ta
        LEFT JOIN academic_year ay ON ay.id = ta.academic_year_id
        LEFT JOIN section s ON s.id = ta.section_id
        LEFT JOIN grade g ON g.id = s.grade_id
        LEFT JOIN stream st ON st.id = s.stream_id
        LEFT JOIN classroom sc ON sc.id = s.classroom_id
        LEFT JOIN subject sub ON sub.id = ta.subject_id
        LEFT JOIN department d ON d.id = sub.department_id
        LEFT JOIN LATERAL (
          SELECT COUNT(*) AS n,
                 (ARRAY_AGG(c.room_code || ' (' || c.building || ')' ORDER BY ts.id))[1] AS first_room
            FROM timetable_slot ts JOIN classroom c ON c.id = ts.classroom_id
           WHERE ts.teacher_employee_id = ta.employee_id AND ts.section_id = ta.section_id AND ts.subject_id = ta.subject_id
        ) slots ON TRUE
        LEFT JOIN LATERAL (
          SELECT COUNT(*) AS enrolled FROM student_enrollment se
           WHERE se.section_id = ta.section_id AND se.academic_year_id = ta.academic_year_id
             AND se.status IN ('Active', 'Repeating')
        ) ec ON TRUE
       WHERE ta.employee_id = (SELECT e.id FROM employee e WHERE e.person_id = ${personId}::uuid) AND ta.is_active = TRUE
       ORDER BY ta.created_at ASC`;
    return rows.map((r) => {
      const room = r.slot_room || r.section_room || null;
      return {
        id: r.id,
        employeeId: r.employee_id,
        academicYearId: r.academic_year_id,
        academicYearName: r.year_name || r.year_code || r.academic_year_id,
        sectionId: r.section_id,
        sectionName: r.grade_name && r.section_name ? `${r.grade_name}-${r.section_name}` : r.section_id,
        gradeId: r.grade_id || null,
        gradeName: r.grade_name || null,
        streamName: r.stream_name || null,
        subjectId: r.subject_id,
        subjectCode: r.subject_code || '',
        subjectName: r.subject_name || r.subject_id,
        departmentId: r.department_id || null,
        departmentName: r.department_name || null,
        assignmentRole: r.assignment_role,
        enrolledStudentsCount: Number(r.enrolled) || 0,
        classroom: room,
        weeklyPeriodsCount: Number(r.slot_count) || 0,
      };
    });
  }

  /** The signed-in teacher's employee profile and active assignments, loaded together in one round trip. */
  private async loadTeacherScope(personId: string) {
    const assignments$ =
      typeof (this.prisma as any).$queryRaw === 'function' ? eager(() => this.getActiveAssignmentsEnrichedSql(personId)) : null;
    const employee = await this.getEmployeeOrThrow(personId);
    return { employee, assignments: await (assignments$ ?? this.getActiveAssignmentsEnriched(employee.id)) };
  }

  private async getActiveAssignmentsEnriched(employeeId: string) {
    const assignments = await this.prisma.teacherAssignment.findMany({
      where: { employeeId, isActive: true },
      orderBy: { createdAt: 'asc' },
    });
    if (assignments.length === 0) return [];

    const sectionIds = [...new Set(assignments.map((a) => a.sectionId))];
    const subjectIds = [...new Set(assignments.map((a) => a.subjectId))];
    const yearIds = [...new Set(assignments.map((a) => a.academicYearId))];

    const [sections, subjects, years, timetableSlots, enrollments] = await Promise.all([
      this.prisma.section.findMany({
        where: { id: { in: sectionIds } },
        include: { grade: true, stream: true, classroom: true },
      }),
      this.prisma.subject.findMany({ where: { id: { in: subjectIds } } }),
      this.prisma.academicYear.findMany({ where: { id: { in: yearIds } } }),
      this.prisma.timetableSlot.findMany({
        where: { teacherEmployeeId: employeeId },
        include: { classroom: true },
      }),
      this.prisma.studentEnrollment.findMany({
        where: { sectionId: { in: sectionIds }, status: { in: ['Active', 'Repeating'] } },
        select: { sectionId: true, academicYearId: true },
      }),
    ]);

    const deptIds = [...new Set(subjects.map((s) => s.departmentId))];
    const depts =
      deptIds.length > 0
        ? await this.prisma.department.findMany({ where: { id: { in: deptIds } } })
        : [];

    const sectionMap = new Map(sections.map((s) => [s.id, s]));
    const subjectMap = new Map(subjects.map((s) => [s.id, s]));
    const yearMap = new Map(years.map((y) => [y.id, y]));
    const deptMap = new Map(depts.map((d) => [d.id, d]));

    return assignments.map((a) => {
      const sec = sectionMap.get(a.sectionId);
      const sub = subjectMap.get(a.subjectId);
      const yr = yearMap.get(a.academicYearId);
      const dept = sub ? deptMap.get(sub.departmentId) : undefined;
      const slotsForAssignment = timetableSlots.filter(
        (sl) => sl.sectionId === a.sectionId && sl.subjectId === a.subjectId,
      );
      const primaryRoom = slotsForAssignment[0]?.classroom || sec?.classroom || null;
      const enrolledCount = enrollments.filter(
        (e) => e.sectionId === a.sectionId && e.academicYearId === a.academicYearId,
      ).length;

      return {
        id: a.id,
        employeeId: a.employeeId,
        academicYearId: a.academicYearId,
        academicYearName: yr?.name || yr?.code || a.academicYearId,
        sectionId: a.sectionId,
        sectionName: sec ? `${sec.grade.name}-${sec.name}` : a.sectionId,
        gradeId: sec?.gradeId || null,
        gradeName: sec?.grade.name || null,
        streamName: sec?.stream?.name || null,
        subjectId: a.subjectId,
        subjectCode: sub?.code || '',
        subjectName: sub?.name || a.subjectId,
        departmentId: sub?.departmentId || null,
        departmentName: dept?.name || null,
        assignmentRole: a.assignmentRole,
        enrolledStudentsCount: enrolledCount,
        classroom: primaryRoom
          ? `${primaryRoom.roomCode} (${primaryRoom.building})`
          : null,
        weeklyPeriodsCount: slotsForAssignment.length,
      };
    });
  }

  /**
   * Validates, scans with ClamAV, and persists file bytes to disk BEFORE opening a DB transaction,
   * preventing slow AV/disk I/O from holding PostgreSQL pool connections open.
   */
  private async prepareValidatedDocument(dto: {
    originalFilename: string;
    mimeType: string;
    contentBase64: string;
  }) {
    if (!dto?.contentBase64 || !dto?.originalFilename || !dto?.mimeType) {
      throw Errors.validation('Document file name, MIME type, and file content are required.');
    }

    const base64Clean = dto.contentBase64.includes(',')
      ? dto.contentBase64.split(',').pop() || ''
      : dto.contentBase64;
    const buffer = Buffer.from(base64Clean, 'base64');

    const validated = this.fileValidation.validate(buffer, dto.mimeType, dto.originalFilename);
    await this.clamav.scan(validated.buffer);
    const stored = await this.storage.save(validated.buffer, validated.originalName);
    return { validated, stored };
  }

  private async persistPreparedDocument(
    prepared: Awaited<ReturnType<TeacherMaterialsService['prepareValidatedDocument']>>,
    userId: string,
    tx: Prisma.TransactionClient,
  ) {
    const doc = await tx.documentFile.create({
      data: {
        storageKey: prepared.stored.storageKey,
        originalFilename: prepared.validated.originalName,
        mimeType: prepared.validated.mimeType,
        byteSize: BigInt(prepared.stored.sizeBytes),
        sha256Hex: prepared.stored.sha256Checksum,
        scanStatus: 'Clean',
        uploadedByUserId: userId,
      },
    });
    return { doc, sizeBytes: prepared.stored.sizeBytes };
  }

  // =========================================================================
  // TEACHING MATERIALS (REQ F)
  // =========================================================================

  async listMaterials(session: SmisSession) {
    const materials$ = eager(() =>
      this.prisma.teachingMaterial.findMany({
        where: { teacherAssignment: { employee: { personId: session.personId }, isActive: true } },
        orderBy: { publishedAt: 'desc' },
      }),
    );
    const { assignments } = await this.loadTeacherScope(session.personId);
    if (assignments.length === 0) return [];

    const taMap = new Map(assignments.map((a) => [a.id, a]));
    const materials = await materials$;

    const docIds = [...new Set(materials.map((m) => m.documentFileId))];
    const docs =
      docIds.length > 0
        ? await this.prisma.documentFile.findMany({ where: { id: { in: docIds } } })
        : [];
    const docMap = new Map(docs.map((d) => [d.id, d]));

    return materials.map((m) => {
      const ta = taMap.get(m.teacherAssignmentId);
      const doc = docMap.get(m.documentFileId);
      const asnMatch = m.description?.match(ASN_PREFIX_REGEX);
      return {
        id: m.id,
        teacherAssignmentId: m.teacherAssignmentId,
        assignmentRefId: asnMatch ? asnMatch[1]! : null,
        title: m.title,
        description: m.description ? m.description.replace(ASN_PREFIX_REGEX, '') : '',
        publishedAt: m.publishedAt.toISOString(),
        subjectId: ta?.subjectId || '',
        subjectCode: ta?.subjectCode || '',
        subjectName: ta?.subjectName || '',
        gradeId: ta?.gradeId || null,
        gradeName: ta?.gradeName || '',
        sectionId: ta?.sectionId || '',
        sectionName: ta?.sectionName || '',
        academicYearName: ta?.academicYearName || '',
        documentFileId: m.documentFileId,
        originalFilename: doc?.originalFilename || 'document.pdf',
        mimeType: doc?.mimeType || 'application/pdf',
        byteSize: doc ? Number(doc.byteSize) : 0,
        downloadUrl: doc ? this.buildSignedDownloadUrl(doc.id) : null,
      };
    });
  }

  async uploadMaterial(
    dto: {
      teacherAssignmentId: string;
      title: string;
      description?: string;
      originalFilename: string;
      mimeType: string;
      contentBase64: string;
    },
    session: SmisSession,
  ) {
    const { assignments } = await this.loadTeacherScope(session.personId);
    if (!dto.title?.trim() || dto.title.trim().length < 2) {
      throw Errors.validation('Material title must be at least 2 characters.');
    }

    const targetAssignment = assignments.find((a) => a.id === dto.teacherAssignmentId);
    if (!targetAssignment) {
      throw Errors.forbidden(
        'Selected teaching assignment is not actively assigned to you (BR-017).',
      );
    }

    // Validate, AV-scan, and write bytes outside the transaction so DB pool connections stay free.
    const prepared = await this.prepareValidatedDocument(dto);

    const result = await this.prisma.$transaction(async (tx) => {
      const { doc, sizeBytes } = await this.persistPreparedDocument(prepared, session.userId, tx);

      const material = await tx.teachingMaterial.create({
        data: {
          teacherAssignmentId: targetAssignment.id,
          title: dto.title.trim(),
          description: dto.description?.trim() || null,
          documentFileId: doc.id,
          publishedAt: new Date(),
        },
      });

      await this.audit.log(
        {
          entityType: 'TeachingMaterial',
          entityId: material.id,
          eventCategory: 'Academics',
          action: 'TEACHING_MATERIAL_PUBLISHED',
          actorUserId: session.userId,
          actorCode: session.actorCode,
          afterState: {
            title: material.title,
            subjectId: targetAssignment.subjectId,
            sectionId: targetAssignment.sectionId,
            documentFileId: doc.id,
          },
        },
        tx,
      );

      return { material, doc, sizeBytes };
    });

    return {
      id: result.material.id,
      teacherAssignmentId: result.material.teacherAssignmentId,
      title: result.material.title,
      description: result.material.description || '',
      publishedAt: result.material.publishedAt.toISOString(),
      subjectId: targetAssignment.subjectId,
      subjectCode: targetAssignment.subjectCode,
      subjectName: targetAssignment.subjectName,
      gradeId: targetAssignment.gradeId,
      gradeName: targetAssignment.gradeName,
      sectionId: targetAssignment.sectionId,
      sectionName: targetAssignment.sectionName,
      academicYearName: targetAssignment.academicYearName,
      documentFileId: result.doc.id,
      originalFilename: result.doc.originalFilename,
      mimeType: result.doc.mimeType,
      byteSize: result.sizeBytes,
      downloadUrl: this.buildSignedDownloadUrl(result.doc.id),
    };
  }

  async updateMaterial(
    materialId: string,
    dto: {
      title?: string;
      description?: string;
      teacherAssignmentId?: string;
      originalFilename?: string;
      mimeType?: string;
      contentBase64?: string;
    },
    session: SmisSession,
  ) {
    const existing$ = eager(() =>
      this.prisma.teachingMaterial.findUnique({
        where: { id: materialId },
        include: { teacherAssignment: true },
      }),
    );
    const { employee, assignments } = await this.loadTeacherScope(session.personId);
    const existing = await existing$;
    if (!existing) {
      throw Errors.notFound(`Teaching material ${materialId} not found.`);
    }
    if (existing.teacherAssignment.employeeId !== employee.id) {
      throw Errors.forbidden('You can only update teaching materials you published (BR-017).');
    }

    const targetTaId = dto.teacherAssignmentId?.trim() || existing.teacherAssignmentId;
    const targetAssignment = assignments.find((a) => a.id === targetTaId);
    if (!targetAssignment) {
      throw Errors.forbidden('Target teaching assignment is not actively assigned to you (BR-017).');
    }

    const prepared =
      dto.contentBase64 && dto.originalFilename && dto.mimeType
        ? await this.prepareValidatedDocument({
            originalFilename: dto.originalFilename,
            mimeType: dto.mimeType,
            contentBase64: dto.contentBase64,
          })
        : null;

    // A document that is kept is read alongside the update; a new one is already known from its insert.
    const keptDocument$ = prepared
      ? null
      : eager(() => this.prisma.documentFile.findUnique({ where: { id: existing.documentFileId } }));
    const { updated: result, uploadedDocument } = await this.prisma.$transaction(async (tx) => {
      const uploadedDocument = prepared ? (await this.persistPreparedDocument(prepared, session.userId, tx)).doc : null;
      const documentFileId = uploadedDocument?.id ?? existing.documentFileId;

      const updated = await tx.teachingMaterial.update({
        where: { id: materialId },
        data: {
          teacherAssignmentId: targetAssignment.id,
          title: dto.title?.trim() || existing.title,
          description:
            dto.description !== undefined ? dto.description.trim() || null : existing.description,
          documentFileId,
        },
      });

      await this.audit.log(
        {
          entityType: 'TeachingMaterial',
          entityId: materialId,
          eventCategory: 'Academics',
          action: 'TEACHING_MATERIAL_UPDATED',
          actorUserId: session.userId,
          actorCode: session.actorCode,
          afterState: {
            title: updated.title,
            teacherAssignmentId: updated.teacherAssignmentId,
            documentFileId,
          },
        },
        tx,
      );

      return { updated, uploadedDocument };
    });

    const doc = uploadedDocument ?? (await keptDocument$);
    return {
      id: result.id,
      teacherAssignmentId: result.teacherAssignmentId,
      title: result.title,
      description: result.description ? result.description.replace(ASN_PREFIX_REGEX, '') : '',
      publishedAt: result.publishedAt.toISOString(),
      subjectId: targetAssignment.subjectId,
      subjectCode: targetAssignment.subjectCode,
      subjectName: targetAssignment.subjectName,
      gradeId: targetAssignment.gradeId,
      gradeName: targetAssignment.gradeName,
      sectionId: targetAssignment.sectionId,
      sectionName: targetAssignment.sectionName,
      academicYearName: targetAssignment.academicYearName,
      documentFileId: result.documentFileId,
      originalFilename: doc?.originalFilename || 'document.pdf',
      mimeType: doc?.mimeType || 'application/pdf',
      byteSize: doc ? Number(doc.byteSize) : 0,
      downloadUrl: doc ? this.buildSignedDownloadUrl(doc.id) : null,
    };
  }

  // =========================================================================
  // COURSEWORK ASSIGNMENTS & SUBMISSION FILES (REQ E)
  // =========================================================================

  async attachSupportingFileToAssignment(
    assignmentId: string,
    dto: { title?: string; originalFilename: string; mimeType: string; contentBase64: string },
    session: SmisSession,
  ) {
    const assignment$ = eager(() =>
      this.prisma.assignment.findUnique({
        where: { id: assignmentId },
        include: { teacherAssignment: true },
      }),
    );
    const employee = await this.getEmployeeOrThrow(session.personId);
    const assignment = await assignment$;
    if (!assignment) {
      throw Errors.notFound(`Assignment ${assignmentId} not found.`);
    }
    if (assignment.teacherAssignment.employeeId !== employee.id) {
      throw Errors.forbidden('Cannot upload supporting material for an unassigned coursework item.');
    }

    return await this.uploadMaterial(
      {
        teacherAssignmentId: assignment.teacherAssignmentId,
        title: dto.title?.trim() || `${assignment.title} — Supporting Material`,
        description: `[ASN:${assignment.id}] Supporting resource for assignment ${assignment.title}`,
        originalFilename: dto.originalFilename,
        mimeType: dto.mimeType,
        contentBase64: dto.contentBase64,
      },
      session,
    );
  }

  async updateAssignmentStatus(
    assignmentId: string,
    status: 'Draft' | 'Published' | 'Closed',
    session: SmisSession,
  ) {
    const assignment$ = eager(() =>
      this.prisma.assignment.findUnique({
        where: { id: assignmentId },
        include: { teacherAssignment: true },
      }),
    );
    const employee = await this.getEmployeeOrThrow(session.personId);
    const assignment = await assignment$;
    if (!assignment) {
      throw Errors.notFound(`Assignment ${assignmentId} not found.`);
    }
    if (assignment.teacherAssignment.employeeId !== employee.id) {
      throw Errors.forbidden('You may only publish or close your own assignments.');
    }
    if (!['Draft', 'Published', 'Closed'].includes(status)) {
      throw Errors.validation('Status must be Draft, Published, or Closed.');
    }

    const updated = await this.prisma.assignment.update({
      where: { id: assignmentId },
      data: { status },
    });

    await this.audit.log({
      entityType: 'Assignment',
      entityId: assignmentId,
      eventCategory: 'Academics',
      action: 'ASSIGNMENT_STATUS_UPDATED',
      actorUserId: session.userId,
      actorCode: session.actorCode,
      afterState: { status },
    });

    bumpSyncEpoch('academics');
    bumpSyncEpoch('students');
    this.realtime?.publish({ domain: 'academics', action: 'ASSIGNMENT_STATUS_UPDATED' });
    if (status === 'Published') {
      this.realtime?.publish({ domain: 'students', action: 'ASSIGNMENT_PUBLISHED' });
    }

    return updated;
  }

  async listEnrichedAssignments(session: SmisSession) {
    const ownAssignments = { teacherAssignment: { employee: { personId: session.personId }, isActive: true } };
    const coursework$ = eager(() =>
      this.prisma.assignment.findMany({
        where: ownAssignments,
        include: {
          assignmentSubmissions: {
            include: { feedbacks: { orderBy: { createdAt: 'desc' }, take: 1 } },
            orderBy: { versionNo: 'desc' },
          },
        },
        orderBy: { dueAt: 'desc' },
      }),
    );
    const materials$ = eager(() =>
      this.prisma.teachingMaterial.findMany({
        where: ownAssignments,
        orderBy: { publishedAt: 'desc' },
      }),
    );
    const { assignments } = await this.loadTeacherScope(session.personId);
    if (assignments.length === 0) return { teacherAssignments: [], coursework: [] };

    const taMap = new Map(assignments.map((a) => [a.id, a]));
    const [coursework, materials] = await Promise.all([coursework$, materials$]);

    const termIds = [...new Set(coursework.map((a) => a.termId))];
    const docIds = [...new Set(materials.map((m) => m.documentFileId))];
    const [terms, docs] = await Promise.all([
      termIds.length > 0 ? this.prisma.term.findMany({ where: { id: { in: termIds } } }) : [],
      docIds.length > 0 ? this.prisma.documentFile.findMany({ where: { id: { in: docIds } } }) : [],
    ]);
    const termMap = new Map(terms.map((t) => [t.id, t.name]));
    const docMap = new Map(docs.map((d) => [d.id, d]));

    return {
      teacherAssignments: assignments,
      coursework: coursework.map((a) => {
        const ta = taMap.get(a.teacherAssignmentId);
        // Deduplicate to latest submission version per studentEnrollmentId so resubmissions never inflate pending counts.
        const latestByStudent = new Map<string, (typeof a.assignmentSubmissions)[number]>();
        for (const s of a.assignmentSubmissions) {
          if (!latestByStudent.has(s.studentEnrollmentId)) latestByStudent.set(s.studentEnrollmentId, s);
        }
        const latestList = [...latestByStudent.values()];
        const totalSubs = latestList.length;
        const lateSubs = latestList.filter((s) => s.isLate).length;
        const gradedSubs = latestList.filter((s) => s.feedbacks.length > 0 && s.feedbacks[0]!.score !== null).length;
        const attachedMaterials = materials
          .filter((m) => m.description?.includes(`[ASN:${a.id}]`))
          .map((m) => {
            const doc = docMap.get(m.documentFileId);
            return {
              id: m.id,
              title: m.title,
              documentFileId: m.documentFileId,
              originalFilename: doc?.originalFilename || 'attachment.pdf',
              downloadUrl: doc ? this.buildSignedDownloadUrl(doc.id) : null,
            };
          });

        return {
          id: a.id,
          teacherAssignmentId: a.teacherAssignmentId,
          academicYearId: ta?.academicYearId || '',
          academicYearName: ta?.academicYearName || '',
          termId: a.termId,
          termName: termMap.get(a.termId) || '',
          subjectId: ta?.subjectId || '',
          subjectName: ta?.subjectName || '',
          gradeName: ta?.gradeName || '',
          sectionId: ta?.sectionId || '',
          sectionName: ta?.sectionName || '',
          title: a.title,
          instructions: a.instructions,
          maxScore: Number(a.maxScore),
          dueAt: a.dueAt.toISOString(),
          allowLate: a.allowLate,
          status: a.status,
          submissionsCount: totalSubs,
          expectedStudentsCount: ta?.enrolledStudentsCount ?? 0,
          missingCount: Math.max(0, (ta?.enrolledStudentsCount ?? 0) - totalSubs),
          lateSubmissionsCount: lateSubs,
          gradedCount: gradedSubs,
          pendingCount: totalSubs - gradedSubs,
          supportingMaterials: attachedMaterials,
        };
      }),
    };
  }

  async listEnrichedSubmissions(session: SmisSession, assignmentId?: string, includeMissing = false) {
    const ownAssignments = { teacherAssignment: { employee: { personId: session.personId }, isActive: true } };
    const rows$ = eager(() =>
      this.prisma.assignmentSubmission.findMany({
        where: {
          assignment: {
            ...ownAssignments,
            ...(assignmentId ? { id: assignmentId } : {}),
          },
        },
        include: {
          assignment: true,
          studentEnrollment: { include: { student: { include: { person: true } } } },
          submissionFiles: true,
          feedbacks: { orderBy: { createdAt: 'desc' } },
        },
        orderBy: [{ versionNo: 'desc' }, { submittedAt: 'desc' }],
      }),
    );
    const listsMissing = includeMissing && typeof (this.prisma as any).assignment?.findMany === 'function';
    const publishedAssignments$ = eager(() =>
      listsMissing
        ? this.prisma.assignment.findMany({
            where: {
              ...ownAssignments,
              status: { in: ['Published', 'Closed'] },
              ...(assignmentId ? { id: assignmentId } : {}),
            },
            orderBy: { dueAt: 'desc' },
            take: 200,
          })
        : [],
    );
    const { assignments } = await this.loadTeacherScope(session.personId);
    if (assignments.length === 0) return [];

    const taMap = new Map(assignments.map((a) => [a.id, a]));
    const [rows, publishedAssignments] = await Promise.all([rows$, publishedAssignments$]);
    const sectionEnrollments$ = eager(() =>
      publishedAssignments.length > 0
        ? this.prisma.studentEnrollment.findMany({
            where: {
              OR: assignments.map((a) => ({ academicYearId: a.academicYearId, sectionId: a.sectionId })),
              status: { in: ['Active', 'Repeating'] },
            },
            select: {
              id: true,
              academicYearId: true,
              sectionId: true,
              student: { select: { studentCode: true, person: { select: { firstName: true, lastName: true } } } },
              courseRegistrations: { where: { status: 'Registered' }, select: { subjectId: true } },
            },
            take: 1500,
          })
        : [],
    );

    // Keep latest version per (assignmentId, studentEnrollmentId) so resubmissions don't duplicate/inflate pending queue
    const latestMap = new Map<string, { sub: (typeof rows)[number]; versionsCount: number }>();
    for (const row of rows) {
      const key = `${row.assignmentId}::${row.studentEnrollmentId}`;
      const existing = latestMap.get(key);
      if (!existing) {
        latestMap.set(key, { sub: row, versionsCount: 1 });
      } else {
        existing.versionsCount += 1;
      }
    }
    const latestEntries = [...latestMap.values()];

    const docIds = [
      ...new Set(latestEntries.flatMap(({ sub }) => sub.submissionFiles.map((f) => f.documentFileId))),
    ];
    const docs =
      docIds.length > 0
        ? await this.prisma.documentFile.findMany({ where: { id: { in: docIds } } })
        : [];
    const docMap = new Map(docs.map((d) => [d.id, d]));

    const submittedRows = latestEntries.map(({ sub, versionsCount }) => {
      const ta = taMap.get(sub.assignment.teacherAssignmentId);
      const latestFb = sub.feedbacks[0] || null;
      const isResubmitRequested =
        Boolean(latestFb) && latestFb?.score === null && Boolean(latestFb?.comment?.startsWith('[RESUBMIT_REQUESTED]'));
      const displayComment = latestFb?.comment
        ? latestFb.comment.replace(/^\[RESUBMIT_REQUESTED\]\s*/i, '')
        : null;
      const stu = sub.studentEnrollment.student;
      return {
        id: sub.id,
        assignmentId: sub.assignmentId,
        studentEnrollmentId: sub.studentEnrollmentId,
        assignmentTitle: sub.assignment.title,
        maxScore: Number(sub.assignment.maxScore),
        dueDate: sub.assignment.dueAt.toISOString(),
        sectionName: ta?.sectionName || '',
        subjectName: ta?.subjectName || '',
        academicYearName: ta?.academicYearName || '',
        studentCode: stu.studentCode,
        studentName: [stu.person.firstName, stu.person.lastName].filter(Boolean).join(' '),
        versionNo: sub.versionNo,
        versionsCount,
        submittedAt: sub.submittedAt.toISOString(),
        isLate: sub.isLate,
        notes: sub.notes || null,
        status: latestFb
          ? isResubmitRequested
            ? 'ResubmissionRequested'
            : 'Graded'
          : 'Pending Review',
        isMissing: false,
        score: latestFb?.score != null ? Number(latestFb.score) : null,
        comment: displayComment,
        gradedAt: latestFb?.createdAt?.toISOString() || null,
        files: sub.submissionFiles.map((sf) => {
          const doc = docMap.get(sf.documentFileId);
          return {
            id: sf.id,
            documentFileId: sf.documentFileId,
            originalFilename: doc?.originalFilename || 'submission-file',
            mimeType: doc?.mimeType || 'application/octet-stream',
            byteSize: doc ? Number(doc.byteSize) : 0,
            downloadUrl: doc ? this.buildSignedDownloadUrl(doc.id) : null,
          };
        }),
      };
    });

    if (publishedAssignments.length === 0) return submittedRows;

    const sectionEnrollments = await sectionEnrollments$;

    const missingRows: typeof submittedRows = [];
    for (const asn of publishedAssignments) {
      const ta = taMap.get(asn.teacherAssignmentId);
      if (!ta) continue;
      for (const enr of sectionEnrollments) {
        if (enr.academicYearId !== ta.academicYearId || enr.sectionId !== ta.sectionId) continue;
        if (!enr.courseRegistrations.some((cr) => cr.subjectId === ta.subjectId)) continue;
        const key = `${asn.id}::${enr.id}`;
        if (latestMap.has(key)) continue;
        missingRows.push({
          id: `missing:${asn.id}:${enr.id}`,
          assignmentId: asn.id,
          studentEnrollmentId: enr.id,
          assignmentTitle: asn.title,
          maxScore: Number(asn.maxScore),
          dueDate: asn.dueAt.toISOString(),
          sectionName: ta.sectionName || '',
          subjectName: ta.subjectName || '',
          academicYearName: ta.academicYearName || '',
          studentCode: enr.student.studentCode,
          studentName: [enr.student.person.firstName, enr.student.person.lastName].filter(Boolean).join(' '),
          versionNo: 0,
          versionsCount: 0,
          submittedAt: '',
          isLate: Date.now() > asn.dueAt.getTime(),
          notes: null,
          status: 'Missing',
          isMissing: true,
          score: null,
          comment: null,
          gradedAt: null,
          files: [],
        });
      }
    }

    return [...submittedRows, ...missingRows];
  }

  // =========================================================================
  // ATTENDANCE RECORDS, CORRECTIONS & ABSENCE EXPLANATIONS (REQ D)
  // =========================================================================

  private async verifyAttendanceScope(
    session: SmisSession,
    sectionId: string,
    subjectId?: string | null,
  ) {
    const activeAssignments$ = eager(() =>
      this.prisma.teacherAssignment.findMany({
        where: {
          employee: { personId: session.personId },
          sectionId,
          isActive: true,
          ...(subjectId ? { subjectId } : {}),
        },
      }),
    );
    const section$ = eager(() =>
      this.prisma.section.findUnique({
        where: { id: sectionId },
        select: { gradeId: true },
      }),
    );
    const employee = await this.getEmployeeOrThrow(session.personId);
    if ((await activeAssignments$).length > 0) return employee;

    const section = await section$;
    if (section) {
      const now = new Date();
      const activeGradeApt = await this.prisma.appointment.findFirst({
        where: {
          employeeId: employee.id,
          appointmentType: 'HeadOfGrade',
          gradeId: section.gradeId,
          status: 'Active',
          startDate: { lte: now },
          endDate: { gte: now },
        },
      });
      if (activeGradeApt) return employee;
    }

    throw Errors.forbidden(
      'You are not assigned to this section/subject or appointed as its Head of Grade (BR-017).',
      'UNASSIGNED_TEACHER_ATTENDANCE_SCOPE',
    );
  }

  async getTeacherAttendanceRecords(
    query: { sectionId: string; subjectId?: string; date?: string; periodNo?: number },
    session: SmisSession,
  ) {
    if (!query.sectionId) {
      throw Errors.validation('sectionId is required.');
    }
    const scope$ = eager(() => this.verifyAttendanceScope(session, query.sectionId, query.subjectId || undefined));

    const where: Prisma.AttendanceRecordWhereInput = {
      sectionId: query.sectionId,
    };
    if (query.subjectId) where.subjectId = query.subjectId;
    if (query.periodNo) where.periodNo = Number(query.periodNo);
    if (query.date) where.attendanceDate = new Date(query.date);

    const records$ = eager(() =>
      this.prisma.attendanceRecord.findMany({
        where,
        include: {
          studentEnrollment: {
            include: {
              student: { include: { person: true } },
            },
          },
          attendanceCorrections: {
            orderBy: { createdAt: 'desc' },
          },
          absenceExplanations: {
            orderBy: { createdAt: 'desc' },
          },
        },
        orderBy: [{ attendanceDate: 'desc' }, { periodNo: 'asc' }, { createdAt: 'desc' }],
        take: 150,
      }),
    );
    await scope$;
    const records = await records$;

    const userIds = [
      ...new Set([
        ...records.flatMap((r) => r.attendanceCorrections.map((c) => c.approvedByUserId)),
        ...records.flatMap((r) =>
          r.absenceExplanations
            .map((e) => e.reviewedByUserId)
            .filter((x): x is string => Boolean(x)),
        ),
      ]),
    ];
    const subjectIds = [
      ...new Set(records.map((r) => r.subjectId).filter((s): s is string => Boolean(s))),
    ];
    const [users, subjects] = await Promise.all([
      userIds.length > 0
        ? this.prisma.userAccount.findMany({
            where: { id: { in: userIds } },
            include: { person: true },
          })
        : [],
      subjectIds.length > 0 ? this.prisma.subject.findMany({ where: { id: { in: subjectIds } } }) : [],
    ]);
    const userMap = new Map(
      users.map((u) => [
        u.id,
        [u.person.firstName, u.person.lastName].filter(Boolean).join(' ') || u.username,
      ]),
    );

    const subjectMap = new Map(subjects.map((s) => [s.id, s.name]));

    return records.map((r) => {
      const stu = r.studentEnrollment.student;
      return {
        id: r.id,
        studentEnrollmentId: r.studentEnrollmentId,
        studentCode: stu.studentCode,
        studentName: [stu.person.firstName, stu.person.lastName].filter(Boolean).join(' '),
        sectionId: r.sectionId,
        subjectId: r.subjectId,
        subjectName: r.subjectId ? subjectMap.get(r.subjectId) || r.subjectId : 'Daily Homeroom',
        attendanceDate: r.attendanceDate.toISOString().split('T')[0],
        periodNo: r.periodNo,
        status: r.status,
        corrections: r.attendanceCorrections.map((c) => ({
          id: c.id,
          previousStatus: c.previousStatus,
          correctedStatus: c.correctedStatus,
          reason: c.reason,
          approvedByName: userMap.get(c.approvedByUserId) || 'Authorized Staff',
          createdAt: c.createdAt.toISOString(),
        })),
        explanations: r.absenceExplanations.map((e) => ({
          id: e.id,
          explanationText: e.explanationText,
          status: e.status,
          evidenceFileId: e.evidenceFileId,
          evidenceDownloadUrl: e.evidenceFileId ? this.buildSignedDownloadUrl(e.evidenceFileId) : null,
          reviewedByName: e.reviewedByUserId ? userMap.get(e.reviewedByUserId) || 'Reviewer' : null,
          createdAt: e.createdAt.toISOString(),
        })),
      };
    });
  }

  async listTeacherAbsenceExplanations(session: SmisSession) {
    const now = new Date();
    const scope$ = eager(() =>
      Promise.all([
        this.prisma.teacherAssignment.findMany({
          where: { employee: { personId: session.personId }, isActive: true },
          select: { sectionId: true, subjectId: true },
        }),
        this.prisma.appointment.findMany({
          where: {
            employee: { personId: session.personId },
            appointmentType: 'HeadOfGrade',
            status: 'Active',
            startDate: { lte: now },
            endDate: { gte: now },
          },
          select: { gradeId: true },
        }),
      ]),
    );
    await this.getEmployeeOrThrow(session.personId);
    const [assignments, gradeHeadApts] = await scope$;

    const gradeIds = gradeHeadApts.map((a) => a.gradeId).filter((id): id is string => Boolean(id));
    const gradeSections =
      gradeIds.length > 0
        ? await this.prisma.section.findMany({
            where: { gradeId: { in: gradeIds } },
            select: { id: true },
          })
        : [];

    const allowedSectionIds = [
      ...new Set([
        ...assignments.map((a) => a.sectionId),
        ...gradeSections.map((s) => s.id),
      ]),
    ];
    if (allowedSectionIds.length === 0) return [];

    const sections$ = eager(() =>
      this.prisma.section.findMany({
        where: { id: { in: allowedSectionIds } },
        include: { grade: true },
      }),
    );
    const explanations = await this.prisma.absenceExplanation.findMany({
      where: {
        attendanceRecord: {
          sectionId: { in: allowedSectionIds },
        },
      },
      include: {
        attendanceRecord: {
          include: {
            studentEnrollment: {
              include: {
                student: { include: { person: true } },
              },
            },
          },
        },
      },
      orderBy: [{ status: 'desc' }, { createdAt: 'desc' }], // Submitted, Rejected, Approved: waiting ones first
      take: 100,
    });

    const filtered = explanations.filter((e) => {
      const rec = e.attendanceRecord;
      if (gradeSections.some((gs) => gs.id === rec.sectionId)) return true;
      return assignments.some(
        (a) => a.sectionId === rec.sectionId && (!rec.subjectId || a.subjectId === rec.subjectId),
      );
    });

    const sections = await sections$;
    const sectionMap = new Map(sections.map((s) => [s.id, `${s.grade.name}-${s.name}`]));

    return filtered.map((e) => {
      const rec = e.attendanceRecord;
      const stu = rec.studentEnrollment.student;
      return {
        id: e.id,
        attendanceRecordId: e.attendanceRecordId,
        studentCode: stu.studentCode,
        studentName: [stu.person.firstName, stu.person.lastName].filter(Boolean).join(' '),
        sectionName: sectionMap.get(rec.sectionId) || rec.sectionId,
        attendanceDate: rec.attendanceDate.toISOString().split('T')[0],
        periodNo: rec.periodNo,
        currentStatus: rec.status,
        explanationText: e.explanationText,
        status: e.status,
        evidenceDownloadUrl: e.evidenceFileId ? this.buildSignedDownloadUrl(e.evidenceFileId) : null,
        createdAt: e.createdAt.toISOString(),
      };
    });
  }

  async correctTeacherAttendance(
    dto: {
      attendanceRecordId: string;
      correctedStatus: MafedAttendanceStatus;
      reason: string;
    },
    session: SmisSession,
  ) {
    const parsed = CorrectAttendanceSchema.safeParse(dto);
    if (!parsed.success) {
      throw Errors.validation(
        parsed.error.issues[0]?.message || 'Valid status and mandatory correction reason (min 10 characters) are required.',
      );
    }

    const record = await this.prisma.attendanceRecord.findUnique({
      where: { id: dto.attendanceRecordId },
    });
    if (!record) {
      throw Errors.notFound(`Attendance record ${dto.attendanceRecordId} not found.`);
    }

    await this.verifyAttendanceScope(session, record.sectionId, record.subjectId);

    if (!this.attendanceCorrection) {
      throw Errors.conflict('Attendance correction service unavailable.');
    }

    return await this.attendanceCorrection.correctAttendanceStatus(
      {
        attendanceRecordId: parsed.data.attendanceRecordId,
        correctedStatus: parsed.data.correctedStatus,
        reason: parsed.data.reason,
      },
      session.userId,
    );
  }

  async reviewTeacherAbsenceExplanation(
    explanationId: string,
    dto: { status: 'Approved' | 'Rejected'; reviewReason?: string },
    session: SmisSession,
  ) {
    const explanation = await this.prisma.absenceExplanation.findUnique({
      where: { id: explanationId },
      include: { attendanceRecord: true },
    });
    if (!explanation) {
      throw Errors.notFound(`Absence explanation ${explanationId} not found.`);
    }

    await this.verifyAttendanceScope(
      session,
      explanation.attendanceRecord.sectionId,
      explanation.attendanceRecord.subjectId,
    );

    if (!this.attendanceCorrection) {
      throw Errors.conflict('Attendance explanation review service unavailable.');
    }

    return await this.attendanceCorrection.reviewAbsenceExplanation(
      {
        explanationId,
        status: dto.status,
        reviewReason: dto.reviewReason,
      },
      session.userId,
    );
  }

  // =========================================================================
  // TIMETABLE WITH CONFLICT DETECTION (REQ C)
  // =========================================================================

  private computeTimetableConflicts(
    formattedSlots: Array<{
      id: string;
      timetableId: string;
      dayOfWeek: number;
      periodNo: number;
      startTime: string;
      endTime: string;
      subjectId: string;
      subjectCode: string;
      subjectName: string;
      sectionId: string;
      sectionName: string;
      gradeName: string;
      classroomId: string;
      roomCode: string;
      building: string;
      termName: string;
      academicYearName: string;
      readOnly: boolean;
    }>,
    roomPeerSlots: Array<{
      id: string;
      dayOfWeek: number;
      periodNo: number;
      classroomId: string;
      startTime: string;
      endTime: string;
      subjectName: string;
      sectionName: string;
    }>,
  ) {
    const conflicts: {
      type: 'TeacherDoubleBooking' | 'TimeOverlap' | 'ClassroomDoubleBooking';
      dayOfWeek: number;
      periodNo: number;
      slotIds: string[];
      description: string;
    }[] = [];

    for (let i = 0; i < formattedSlots.length; i++) {
      for (let j = i + 1; j < formattedSlots.length; j++) {
        const a = formattedSlots[i]!;
        const b = formattedSlots[j]!;
        if (a.dayOfWeek !== b.dayOfWeek) continue;
        const overlapsTime = a.startTime < b.endTime && b.startTime < a.endTime;
        if (a.periodNo === b.periodNo || overlapsTime) {
          conflicts.push({
            type: a.periodNo === b.periodNo ? 'TeacherDoubleBooking' : 'TimeOverlap',
            dayOfWeek: a.dayOfWeek,
            periodNo: a.periodNo,
            slotIds: [a.id, b.id],
            description: `${a.subjectName} (${a.sectionName}, ${a.startTime}-${a.endTime}) overlaps with ${b.subjectName} (${b.sectionName}, ${b.startTime}-${b.endTime})`,
          });
        }
      }
    }

    for (const mySlot of formattedSlots) {
      for (const peer of roomPeerSlots) {
        if (
          peer.dayOfWeek === mySlot.dayOfWeek &&
          peer.classroomId === mySlot.classroomId &&
          (peer.periodNo === mySlot.periodNo ||
            (peer.startTime < mySlot.endTime && mySlot.startTime < peer.endTime))
        ) {
          conflicts.push({
            type: 'ClassroomDoubleBooking',
            dayOfWeek: mySlot.dayOfWeek,
            periodNo: mySlot.periodNo,
            slotIds: [mySlot.id, peer.id],
            description: `Classroom ${mySlot.roomCode} conflict with ${peer.subjectName} (${peer.sectionName})`,
          });
        }
      }
    }

    return conflicts;
  }

  async getTimetableWithConflicts(session: SmisSession) {
    if (typeof (this.prisma as any).$queryRaw === 'function') {
      // Only live published timetables (current semester of the current year): no drafts, no archived versions.
      const liveIds = await liveTimetableIdsForCurrentYears(this.prisma);
      const [row] = await this.prisma.$queryRaw<
        Array<{ hasEmployee: boolean; slots: any; peers: any }>
      >`
        WITH emp AS (
          SELECT id FROM employee WHERE person_id = ${session.personId}::uuid LIMIT 1
        ),
        my_slots AS (
          SELECT
            ts.id,
            ts.timetable_id AS "timetableId",
            ts.day_of_week AS "dayOfWeek",
            ts.period_no AS "periodNo",
            TO_CHAR(ts.start_time, 'HH24:MI') AS "startTime",
            TO_CHAR(ts.end_time, 'HH24:MI') AS "endTime",
            ts.subject_id AS "subjectId",
            sub.code AS "subjectCode",
            sub.name AS "subjectName",
            ts.section_id AS "sectionId",
            CONCAT(gr.name, '-', sec.name) AS "sectionName",
            gr.name AS "gradeName",
            ts.classroom_id AS "classroomId",
            cls.room_code AS "roomCode",
            cls.building AS "building",
            t.name AS "termName",
            ay.name AS "academicYearName",
            true AS "readOnly"
          FROM emp
          JOIN timetable_slot ts ON ts.teacher_employee_id = emp.id
          JOIN timetable tt ON tt.id = ts.timetable_id AND tt.id = ANY(${liveIds}::uuid[])
          JOIN subject sub ON sub.id = ts.subject_id
          JOIN section sec ON sec.id = ts.section_id
          JOIN grade gr ON gr.id = sec.grade_id
          JOIN classroom cls ON cls.id = ts.classroom_id
          JOIN term t ON t.id = tt.term_id
          JOIN academic_year ay ON ay.id = tt.academic_year_id
          ORDER BY ts.day_of_week ASC, ts.period_no ASC
        ),
        room_peers AS (
          SELECT DISTINCT ON (ts.id)
            ts.id,
            ts.day_of_week AS "dayOfWeek",
            ts.period_no AS "periodNo",
            ts.classroom_id AS "classroomId",
            TO_CHAR(ts.start_time, 'HH24:MI') AS "startTime",
            TO_CHAR(ts.end_time, 'HH24:MI') AS "endTime",
            sub.name AS "subjectName",
            CONCAT(gr.name, '-', sec.name) AS "sectionName"
          FROM my_slots ms
          CROSS JOIN emp
          JOIN timetable_slot ts ON ts.timetable_id = ms."timetableId"
            AND ts.classroom_id = ms."classroomId"
            AND ts.teacher_employee_id <> emp.id
            AND ts.day_of_week = ms."dayOfWeek"
          JOIN subject sub ON sub.id = ts.subject_id
          JOIN section sec ON sec.id = ts.section_id
          JOIN grade gr ON gr.id = sec.grade_id
        )
        SELECT
          EXISTS(SELECT 1 FROM emp) AS "hasEmployee",
          COALESCE((SELECT json_agg(row_to_json(my_slots)) FROM my_slots), '[]'::json) AS slots,
          COALESCE((SELECT json_agg(row_to_json(room_peers)) FROM room_peers), '[]'::json) AS peers`;

      if (!row?.hasEmployee) {
        throw Errors.forbidden(
          'No active employee profile found for authenticated user.',
          'TEACHER_EMPLOYEE_NOT_FOUND',
        );
      }
      const formattedSlots = Array.isArray(row.slots) ? row.slots : [];
      const roomPeers = Array.isArray(row.peers) ? row.peers : [];
      return {
        slots: formattedSlots,
        conflicts: this.computeTimetableConflicts(formattedSlots, roomPeers),
      };
    }

    const employee = await this.getEmployeeOrThrow(session.personId);
    const slots = await this.prisma.timetableSlot.findMany({
      where: {
        teacherEmployeeId: employee.id,
        timetable: { status: { in: ['Published', 'Active'] } },
      },
      include: {
        subject: true,
        section: { include: { grade: true } },
        classroom: true,
        timetable: { include: { term: true, academicYear: true } },
      },
      orderBy: [{ dayOfWeek: 'asc' }, { periodNo: 'asc' }],
      take: 250,
    });

    const formattedSlots = slots.map((s) => ({
      id: s.id,
      timetableId: s.timetableId,
      dayOfWeek: s.dayOfWeek,
      periodNo: s.periodNo,
      startTime: formatTimeHm(s.startTime),
      endTime: formatTimeHm(s.endTime),
      subjectId: s.subjectId,
      subjectCode: s.subject.code,
      subjectName: s.subject.name,
      sectionId: s.sectionId,
      sectionName: `${s.section.grade.name}-${s.section.name}`,
      gradeName: s.section.grade.name,
      classroomId: s.classroomId,
      roomCode: s.classroom.roomCode,
      building: s.classroom.building,
      termName: s.timetable.term.name,
      academicYearName: s.timetable.academicYear.name,
      readOnly: true,
    }));

    let roomPeersFormatted: Array<{
      id: string;
      dayOfWeek: number;
      periodNo: number;
      classroomId: string;
      startTime: string;
      endTime: string;
      subjectName: string;
      sectionName: string;
    }> = [];

    if (formattedSlots.length > 0) {
      const timetableIds = [...new Set(formattedSlots.map((s) => s.timetableId))];
      const roomPeerSlots = await this.prisma.timetableSlot.findMany({
        where: {
          timetableId: { in: timetableIds },
          classroomId: { in: [...new Set(formattedSlots.map((s) => s.classroomId))] },
          teacherEmployeeId: { not: employee.id },
        },
        include: { subject: true, section: { include: { grade: true } }, classroom: true },
        take: 250,
      });
      roomPeersFormatted = roomPeerSlots.map((peer) => ({
        id: peer.id,
        dayOfWeek: peer.dayOfWeek,
        periodNo: peer.periodNo,
        classroomId: peer.classroomId,
        startTime: formatTimeHm(peer.startTime),
        endTime: formatTimeHm(peer.endTime),
        subjectName: peer.subject.name,
        sectionName: `${peer.section.grade.name}-${peer.section.name}`,
      }));
    }

    return {
      slots: formattedSlots,
      conflicts: this.computeTimetableConflicts(formattedSlots, roomPeersFormatted),
    };
  }

  // =========================================================================
  // GRADEBOOK DETAILS, VERSIONS & POST-PUBLICATION CORRECTIONS (REQ G)
  // =========================================================================

  /** Every submitted version of a mark sheet with its reviewers' names, and its current published results. */
  private async loadSheetVersions(sheet: {
    examinationId: string;
    academicYearId: string;
    sectionId: string;
    subjectId: string;
    gradeId: string | null;
  }) {
    const { examinationId, sectionId, subjectId } = sheet;
    const loadPublication = async () => {
      const gradeId =
        sheet.gradeId ??
        (await this.prisma.section.findUnique({ where: { id: sectionId }, select: { gradeId: true } }))?.gradeId;
      if (!gradeId) return null;
      return await this.prisma.resultPublication.findFirst({
        where: {
          examinationId,
          gradeId,
          isCurrent: true,
          OR: [{ sectionId }, { sectionId: null }],
        },
        orderBy: { versionNo: 'desc' },
        include: {
          publishedResults: {
            where: { subjectId, studentEnrollment: { academicYearId: sheet.academicYearId, sectionId } },
          },
          correctionRequests: {
            where: { subjectId },
            orderBy: { createdAt: 'desc' },
          },
        },
      });
    };
    type NamedUser = { id: string; username: string; person: { firstName: string; lastName: string } };
    // The submitters and approvers of this sheet, found from the sheet itself instead of from the loaded rows.
    const peopleSql$: Promise<NamedUser[]> | null =
      typeof (this.prisma as any).$queryRaw === 'function'
        ? eager(async () =>
            (
              await this.prisma.$queryRaw<Array<{ id: string; username: string; first_name: string; last_name: string }>>`
                WITH sheet AS (
                  SELECT id, submitted_by_user_id FROM mark_submission
                   WHERE examination_id = ${examinationId}::uuid AND section_id = ${sectionId}::uuid AND subject_id = ${subjectId}::uuid
                )
                SELECT u.id::text AS id, u.username, p.first_name, p.last_name
                  FROM user_account u JOIN person p ON p.id = u.person_id
                 WHERE u.id IN (SELECT submitted_by_user_id FROM sheet
                                UNION SELECT ma.approver_user_id FROM mark_approval ma JOIN sheet ON sheet.id = ma.mark_submission_id)`
            ).map((u) => ({ id: u.id, username: u.username, person: { firstName: u.first_name, lastName: u.last_name } })),
          )
        : null;
    const [submissions, currentPublication] = await Promise.all([
      this.prisma.markSubmission.findMany({
        where: { examinationId, sectionId, subjectId },
        include: {
          markApprovals: { orderBy: { createdAt: 'asc' } },
        },
        orderBy: { createdAt: 'asc' },
      }),
      loadPublication(),
    ]);
    if (peopleSql$) return { submissions, users: await peopleSql$, currentPublication };

    const userIds = [
      ...new Set([
        ...submissions.map((s) => s.submittedByUserId),
        ...submissions.flatMap((s) => s.markApprovals.map((a) => a.approverUserId)),
      ]),
    ];
    const users: NamedUser[] =
      userIds.length > 0
        ? await this.prisma.userAccount.findMany({
            where: { id: { in: userIds } },
            select: {
              id: true,
              username: true,
              person: { select: { firstName: true, lastName: true } },
            },
          })
        : [];
    return { submissions, users, currentPublication };
  }

  async getGradebookDetails(
    query: { examinationId?: string; sectionId?: string; subjectId?: string; academicYearId?: string },
    session: SmisSession,
  ) {
    let versions$: ReturnType<TeacherMaterialsService['loadSheetVersions']> | undefined;
    const base = await this.teacherOps.getGradebookWorkbench(session, query, (sheet) => {
      versions$ = eager(() => this.loadSheetVersions(sheet));
    });
    const activeSectionId = base.activeAssignment?.sectionId;
    const activeSubjectId = base.activeAssignment?.subjectId;
    const activeExamId = base.activeExaminationId;

    if (!activeExamId || !activeSectionId || !activeSubjectId) {
      return {
        ...base,
        submissions: [],
        isLocked: false,
        latestStatus: 'Draft',
        publication: null,
        correctionRequests: [],
      };
    }

    // Mark submissions, the people named on them and the current publication load alongside the marks above.
    const { submissions, users, currentPublication } = await (versions$ ??
      this.loadSheetVersions({
        examinationId: activeExamId,
        academicYearId: base.activeAssignment!.academicYearId,
        sectionId: activeSectionId,
        subjectId: activeSubjectId,
        gradeId: (base.activeAssignment as { gradeId?: string | null }).gradeId ?? null,
      }));
    const rosterIds = new Set(base.roster.map((r) => r.studentEnrollmentId));
    const userMap = new Map(
      users.map((u) => [
        u.id,
        [u.person.firstName, u.person.lastName].filter(Boolean).join(' ') || u.username,
      ]),
    );

    const versionedSubmissions = submissions
      .map((s, idx) => ({
        id: s.id,
        versionNo: idx + 1,
        status: s.status,
        submittedByUserId: s.submittedByUserId,
        submittedByName: userMap.get(s.submittedByUserId) || 'Teacher',
        submittedAt: s.submittedAt?.toISOString() || s.createdAt.toISOString(),
        approvals: [...s.markApprovals]
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .map((a) => ({
            id: a.id,
            approvalStage: a.approvalStage,
            decision: a.decision,
            comments: a.comments,
            approverName: userMap.get(a.approverUserId) || 'Reviewer',
            createdAt: a.createdAt.toISOString(),
          })),
      }))
      .reverse();

    const latestStatus = versionedSubmissions[0]?.status || 'Draft';
    const isLocked = [
      'Submitted',
      'ReturnedToDeptHead',
      'SubjectApproved',
      'GradeApproved',
      'Published',
    ].includes(latestStatus);

    return {
      ...base,
      submissions: versionedSubmissions,
      latestStatus,
      isLocked,
      publication: currentPublication
        ? {
            id: currentPublication.id,
            versionNo: currentPublication.versionNo,
            publishedAt: currentPublication.publishedAt.toISOString(),
            resultsByEnrollment: Object.fromEntries(
              currentPublication.publishedResults.filter((pr) => rosterIds.has(pr.studentEnrollmentId)).map((pr) => [
                pr.studentEnrollmentId,
                {
                  finalScore: Number(pr.finalScore),
                  letterGrade: pr.letterGrade,
                },
              ]),
            ),
          }
        : null,
      correctionRequests: currentPublication
        ? currentPublication.correctionRequests.map((cr) => ({
            id: cr.id,
            studentEnrollmentId: cr.studentEnrollmentId,
            proposedScore: Number(cr.proposedScore),
            reason: cr.reason,
            status: cr.status,
            createdAt: cr.createdAt.toISOString(),
          }))
        : [],
    };
  }

  async saveDraftMarksSafe(
    dto: {
      examinationId: string;
      sectionId: string;
      subjectId: string;
      assessmentComponentId: string;
      scores: { studentEnrollmentId: string; rawScore: number }[];
    },
    session: SmisSession,
  ) {
    const editable = eager(async () => {
      const latest = await this.prisma.markSubmission.findFirst({
        where: {
          examinationId: dto.examinationId,
          sectionId: dto.sectionId,
          subjectId: dto.subjectId,
        },
        orderBy: { createdAt: 'desc' },
      });
      if (latest && !['Draft', 'ReturnedToTeacher'].includes(latest.status)) {
        throw Errors.conflict(
          `Cannot edit marks while submission status is '${latest.status}'. Locked until returned or requested via post-publication correction.`,
        );
      }
    });
    // Nothing is written before this check passes; the read-only lookups of the save run alongside it.
    const [saved] = await Promise.all([this.teacherOps.saveDraftMarksForTeacher(dto, session, editable), editable]);
    return saved;
  }

  async requestPostPublicationCorrection(
    dto: {
      resultPublicationId: string;
      studentEnrollmentId: string;
      subjectId: string;
      proposedScore: number;
      reason: string;
    },
    session: SmisSession,
  ) {
    const enrollment$ = eager(() =>
      this.prisma.studentEnrollment.findUnique({
        where: { id: dto.studentEnrollmentId },
        select: { sectionId: true, academicYearId: true },
      }),
    );
    const employee = await this.getEmployeeOrThrow(session.personId);
    const enrollment = await enrollment$;
    if (!enrollment) {
      throw Errors.notFound(`Student enrollment ${dto.studentEnrollmentId} not found.`);
    }
    if (!enrollment.sectionId) {
      throw Errors.validation('Student enrollment has no assigned section.');
    }

    const assigned = await this.prisma.teacherAssignment.findFirst({
      where: {
        employeeId: employee.id,
        sectionId: enrollment.sectionId,
        subjectId: dto.subjectId,
        isActive: true,
      },
    });
    if (!assigned) {
      throw Errors.forbidden(
        'Only the assigned subject teacher can request a post-publication mark correction (BR-017).',
      );
    }

    if (!this.marksAdjustment) {
      throw Errors.conflict('Post-publication marks correction service unavailable.');
    }

    return await this.marksAdjustment.requestCorrection(dto, session.userId);
  }

  // =========================================================================
  // PROFILE & DASHBOARD METRICS (REQ A, B, K)
  // =========================================================================

  async getProfileDetails(session: SmisSession) {
    const now = new Date();
    const activeAppointments$ = eager(() =>
      this.prisma.appointment.findMany({
        where: {
          employee: { personId: session.personId },
          status: 'Active',
          startDate: { lte: now },
          endDate: { gte: now },
        },
        orderBy: { startDate: 'desc' },
      }),
    );
    const userAccount$ = eager(() =>
      this.prisma.userAccount.findUnique({
        where: { id: session.userId },
        select: { username: true, email: true, phone: true },
      }),
    );
    const { employee, assignments } = await this.loadTeacherScope(session.personId);
    const [activeAppointments, userAccount] = await Promise.all([activeAppointments$, userAccount$]);

    const qualifiedIds = parseStringList((employee as any).qualifiedSubjectIdsJson);
    const aptDeptIds = activeAppointments
      .map((a) => a.departmentId)
      .filter((x): x is string => Boolean(x));
    const aptGradeIds = activeAppointments
      .map((a) => a.gradeId)
      .filter((x): x is string => Boolean(x));

    const [department, qualifiedSubjects, aptDepts, aptGrades] = await Promise.all([
      employee.departmentId
        ? this.prisma.department.findUnique({ where: { id: employee.departmentId } })
        : Promise.resolve(null),
      qualifiedIds.length > 0
        ? this.prisma.subject.findMany({ where: { id: { in: qualifiedIds } } })
        : Promise.resolve([]),
      aptDeptIds.length > 0
        ? this.prisma.department.findMany({ where: { id: { in: aptDeptIds } } })
        : Promise.resolve([]),
      aptGradeIds.length > 0
        ? this.prisma.grade.findMany({ where: { id: { in: aptGradeIds } } })
        : Promise.resolve([]),
    ]);

    const deptMap = new Map(aptDepts.map((d) => [d.id, d.name]));
    const gradeMap = new Map(aptGrades.map((g) => [g.id, g.name]));

    return {
      employeeId: employee.id,
      employeeCode: employee.employeeCode,
      username: userAccount?.username || session.username,
      fullName: [employee.person.firstName, employee.person.middleName, employee.person.lastName]
        .filter(Boolean)
        .join(' '),
      email: userAccount?.email || employee.person.primaryEmail || session.email || '',
      phone: userAccount?.phone || employee.person.primaryPhone || '',
      hireDate: employee.hireDate.toISOString().split('T')[0],
      employmentStatus: employee.employmentStatus,
      departmentName: department?.name || null,
      teachingMajor: (employee as any).teachingMajor || null,
      qualifiedSubjects: qualifiedSubjects.map((s) => `${s.name} (${s.code})`),
      roles: session.roles,
      assignments,
      appointments: activeAppointments.map((apt) => ({
        id: apt.id,
        appointmentType: apt.appointmentType,
        departmentId: apt.departmentId,
        departmentName: apt.departmentId ? deptMap.get(apt.departmentId) || null : null,
        gradeId: apt.gradeId,
        gradeName: apt.gradeId ? gradeMap.get(apt.gradeId) || null : null,
        startDate: apt.startDate.toISOString().split('T')[0],
        endDate: apt.endDate.toISOString().split('T')[0],
        status: apt.status,
      })),
    };
  }

  async getDashboardOverview(session: SmisSession) {
    const now = new Date();
    const todayEthIso = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Addis_Ababa',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
    const todayDate = new Date(todayEthIso);
    const todayWeekday = getIsoWeekday(todayDate);

    if (typeof (this.prisma as any).$queryRaw === 'function') {
      const liveIds = await liveTimetableIdsForCurrentYears(this.prisma);
      const [bundle] = await this.prisma.$queryRaw<
        Array<{
          teacher: any;
          assignments: any;
          slots: any;
          peers: any;
          todaysRecorded: any;
          activeExams: any;
          latestSubmissions: any;
          deptLeadership: any;
          gradeLeadership: any;
          teachingAssignmentCoverage: number | null;
          totalStudentsCount: number;
          pendingGradingCount: number;
          lessonPlansCount: number;
        }>
      >`
        WITH emp AS (
          SELECT
            e.id AS "employeeId",
            e.employee_code AS "employeeCode",
            TRIM(CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name)) AS "fullName",
            COALESCE(NULLIF(p.primary_email, ''), '') AS email,
            COALESCE(NULLIF(p.primary_phone, ''), '') AS phone,
            ua.username AS username,
            e.job_title AS "jobTitle",
            dpt.name AS "departmentName",
            TO_CHAR(e.hire_date, 'YYYY-MM-DD') AS "hireDate",
            e.employment_status AS "employmentStatus",
            ua.status AS "accountStatus",
            ua.activated_at AS "accountActivatedAt",
            (
              SELECT json_build_object(
                'contractType', ec.contract_type,
                'startDate', TO_CHAR(ec.start_date, 'YYYY-MM-DD'),
                'endDate', TO_CHAR(ec.end_date, 'YYYY-MM-DD'),
                'status', ec.status,
                'versionNo', ec.version_no
              )
              FROM employment_contract ec
              WHERE ec.employee_id = e.id AND ec.status = 'Active'
              ORDER BY ec.version_no DESC
              LIMIT 1
            ) AS contract
          FROM employee e
          JOIN person p ON p.id = e.person_id
          LEFT JOIN user_account ua ON ua.person_id = p.id
          LEFT JOIN department dpt ON dpt.id = e.department_id
          WHERE e.person_id = ${session.personId}::uuid
          LIMIT 1
        ),
        ta_raw AS (
          SELECT
            ta.id,
            ta.employee_id AS "employeeId",
            ta.academic_year_id AS "academicYearId",
            COALESCE(NULLIF(ay.name, ''), ay.code, ta.academic_year_id::text) AS "academicYearName",
            ta.section_id AS "sectionId",
            CONCAT(gr.name, '-', sec.name) AS "sectionName",
            sec.grade_id AS "gradeId",
            gr.name AS "gradeName",
            st.name AS "streamName",
            ta.subject_id AS "subjectId",
            COALESCE(sub.code, '') AS "subjectCode",
            COALESCE(sub.name, ta.subject_id::text) AS "subjectName",
            sub.department_id AS "departmentId",
            sd.name AS "departmentName",
            ta.assignment_role AS "assignmentRole",
            sec.classroom_id AS "secClassroomId",
            COALESCE(
              (SELECT COUNT(*)::int FROM student_enrollment se WHERE se.section_id = ta.section_id AND se.academic_year_id = ta.academic_year_id AND se.status IN ('Active', 'Repeating')),
              0
            ) AS "enrolledStudentsCount"
          FROM emp
          JOIN teacher_assignment ta ON ta.employee_id = emp."employeeId" AND ta.is_active = true
          LEFT JOIN academic_year ay ON ay.id = ta.academic_year_id
          LEFT JOIN section sec ON sec.id = ta.section_id
          LEFT JOIN grade gr ON gr.id = sec.grade_id
          LEFT JOIN stream st ON st.id = sec.stream_id
          LEFT JOIN subject sub ON sub.id = ta.subject_id
          LEFT JOIN department sd ON sd.id = sub.department_id
          ORDER BY ta.created_at ASC
        ),
        my_slots AS (
          SELECT
            ts.id,
            ts.timetable_id AS "timetableId",
            tt.status AS "timetableStatus",
            ts.day_of_week AS "dayOfWeek",
            ts.period_no AS "periodNo",
            TO_CHAR(ts.start_time, 'HH24:MI') AS "startTime",
            TO_CHAR(ts.end_time, 'HH24:MI') AS "endTime",
            ts.subject_id AS "subjectId",
            sub.code AS "subjectCode",
            sub.name AS "subjectName",
            ts.section_id AS "sectionId",
            CONCAT(gr.name, '-', sec.name) AS "sectionName",
            gr.name AS "gradeName",
            ts.classroom_id AS "classroomId",
            cls.room_code AS "roomCode",
            cls.building AS "building",
            t.name AS "termName",
            ay.name AS "academicYearName",
            true AS "readOnly"
          FROM emp
          JOIN timetable_slot ts ON ts.teacher_employee_id = emp."employeeId"
          JOIN timetable tt ON tt.id = ts.timetable_id AND tt.id = ANY(${liveIds}::uuid[])
          JOIN subject sub ON sub.id = ts.subject_id
          JOIN section sec ON sec.id = ts.section_id
          JOIN grade gr ON gr.id = sec.grade_id
          JOIN classroom cls ON cls.id = ts.classroom_id
          JOIN term t ON t.id = tt.term_id
          JOIN academic_year ay ON ay.id = tt.academic_year_id
          ORDER BY ts.day_of_week ASC, ts.period_no ASC
        ),
        room_peers AS (
          SELECT DISTINCT ON (ts.id)
            ts.id,
            ts.day_of_week AS "dayOfWeek",
            ts.period_no AS "periodNo",
            ts.classroom_id AS "classroomId",
            TO_CHAR(ts.start_time, 'HH24:MI') AS "startTime",
            TO_CHAR(ts.end_time, 'HH24:MI') AS "endTime",
            sub.name AS "subjectName",
            CONCAT(gr.name, '-', sec.name) AS "sectionName"
          FROM my_slots ms
          CROSS JOIN emp
          JOIN timetable_slot ts ON ts.timetable_id = ms."timetableId"
            AND ts.classroom_id = ms."classroomId"
            AND ts.teacher_employee_id <> emp."employeeId"
            AND ts.day_of_week = ms."dayOfWeek"
          JOIN subject sub ON sub.id = ts.subject_id
          JOIN section sec ON sec.id = ts.section_id
          JOIN grade gr ON gr.id = sec.grade_id
        ),
        assignments_enriched AS (
          SELECT
            tr.id,
            tr."employeeId",
            tr."academicYearId",
            tr."academicYearName",
            tr."sectionId",
            tr."sectionName",
            tr."gradeId",
            tr."gradeName",
            tr."streamName",
            tr."subjectId",
            tr."subjectCode",
            tr."subjectName",
            tr."departmentId",
            tr."departmentName",
            tr."assignmentRole",
            tr."enrolledStudentsCount",
            COALESCE(
              (SELECT CONCAT(scls.room_code, ' (', scls.building, ')') FROM my_slots ms JOIN classroom scls ON scls.id = ms."classroomId" WHERE ms."sectionId" = tr."sectionId" AND ms."subjectId" = tr."subjectId" LIMIT 1),
              (SELECT CONCAT(scls.room_code, ' (', scls.building, ')') FROM classroom scls WHERE scls.id = tr."secClassroomId" LIMIT 1)
            ) AS classroom,
            (SELECT COUNT(*)::int FROM timetable_slot ts WHERE ts.teacher_employee_id = tr."employeeId" AND ts.section_id = tr."sectionId" AND ts.subject_id = tr."subjectId") AS "weeklyPeriodsCount"
          FROM ta_raw tr
        ),
        dept_apt AS (
          SELECT a.id, a.department_id AS "departmentId", d.name AS "departmentName"
          FROM emp
          JOIN appointment a ON a.employee_id = emp."employeeId"
          LEFT JOIN department d ON d.id = a.department_id
          WHERE a.appointment_type = 'DepartmentHead' AND a.status = 'Active' AND a.start_date <= ${now} AND a.end_date >= ${now}
          ORDER BY a.start_date DESC LIMIT 1
        ),
        grade_apt AS (
          SELECT a.id, a.grade_id AS "gradeId", g.name AS "gradeName"
          FROM emp
          JOIN appointment a ON a.employee_id = emp."employeeId"
          LEFT JOIN grade g ON g.id = a.grade_id
          WHERE a.appointment_type = 'HeadOfGrade' AND a.status = 'Active' AND a.start_date <= ${now} AND a.end_date >= ${now}
          ORDER BY a.start_date DESC LIMIT 1
        ),
        todays_att AS (
          SELECT DISTINCT ar.section_id AS "sectionId", ar.subject_id AS "subjectId", ar.period_no AS "periodNo"
          FROM attendance_record ar
          WHERE ar.attendance_date = ${todayDate}
            AND ar.section_id IN (SELECT DISTINCT "sectionId" FROM ta_raw)
        ),
        exams_cte AS (
          SELECT
            ex.id,
            ex.grade_id AS "gradeId",
            COALESCE(
              (SELECT json_agg(DISTINCT ac.subject_id) FROM assessment_component ac WHERE ac.examination_id = ex.id),
              '[]'::json
            ) AS "componentSubjectIds"
          FROM examination ex
          WHERE ex.status <> 'Closed'
            AND ex.grade_id IN (SELECT DISTINCT "gradeId" FROM ta_raw WHERE "gradeId" IS NOT NULL)
        ),
        latest_subs AS (
          SELECT DISTINCT ON (ms.examination_id, ms.section_id, ms.subject_id)
            ms.examination_id AS "examinationId",
            ms.section_id AS "sectionId",
            ms.subject_id AS "subjectId",
            ms.status
          FROM mark_submission ms
          JOIN ta_raw tr ON tr."sectionId" = ms.section_id AND tr."subjectId" = ms.subject_id
          ORDER BY ms.examination_id, ms.section_id, ms.subject_id, ms.created_at DESC
        )
        SELECT
          (SELECT row_to_json(emp) FROM emp) AS teacher,
          COALESCE((SELECT json_agg(row_to_json(assignments_enriched)) FROM assignments_enriched), '[]'::json) AS assignments,
          COALESCE((SELECT json_agg(row_to_json(my_slots)) FROM my_slots), '[]'::json) AS slots,
          COALESCE((SELECT json_agg(row_to_json(room_peers)) FROM room_peers), '[]'::json) AS peers,
          COALESCE((SELECT json_agg(row_to_json(todays_att)) FROM todays_att), '[]'::json) AS "todaysRecorded",
          COALESCE((SELECT json_agg(row_to_json(exams_cte)) FROM exams_cte), '[]'::json) AS "activeExams",
          COALESCE((SELECT json_agg(row_to_json(latest_subs)) FROM latest_subs), '[]'::json) AS "latestSubmissions",
          COALESCE((
            SELECT COUNT(*)::int FROM student_enrollment se
            WHERE se.section_id IN (SELECT DISTINCT "sectionId" FROM ta_raw) AND se.status IN ('Active', 'Repeating')
          ), 0) AS "totalStudentsCount",
          COALESCE((
            SELECT COUNT(*)::int FROM (
              SELECT DISTINCT ON (asub.assignment_id, asub.student_enrollment_id) asub.id
              FROM assignment_submission asub
              JOIN assignment asn ON asn.id = asub.assignment_id
              WHERE asn.teacher_assignment_id IN (SELECT id FROM ta_raw)
              ORDER BY asub.assignment_id, asub.student_enrollment_id, asub.version_no DESC
            ) latest_asub
            WHERE NOT EXISTS (SELECT 1 FROM feedback f WHERE f.assignment_submission_id = latest_asub.id)
          ), 0) AS "pendingGradingCount",
          COALESCE((
            SELECT COUNT(*)::int FROM lesson_plan lp WHERE lp.teacher_assignment_id IN (SELECT id FROM ta_raw)
          ), 0) AS "lessonPlansCount",
          (
            SELECT json_build_object(
              'appointmentId', da.id,
              'departmentId', da."departmentId",
              'departmentName', COALESCE(da."departmentName", 'Academic Department'),
              'pendingMarkSubmissions', COALESCE((
                SELECT COUNT(*)::int FROM mark_submission ms
                JOIN subject s ON s.id = ms.subject_id
                WHERE s.department_id = da."departmentId" AND ms.status = 'Submitted'
              ), 0),
              'pendingLessonReviews', COALESCE((
                SELECT COUNT(*)::int FROM lesson_plan lp
                JOIN teacher_assignment ta2 ON ta2.id = lp.teacher_assignment_id
                JOIN subject s ON s.id = ta2.subject_id
                WHERE s.department_id = da."departmentId" AND lp.status = 'Submitted'
              ), 0)
            )
            FROM dept_apt da
          ) AS "deptLeadership",
          (
            SELECT json_build_object(
              'appointmentId', ga.id,
              'gradeId', ga."gradeId",
              'gradeName', COALESCE(ga."gradeName", 'Grade Cohort'),
              'openDisciplinaryCases', COALESCE((
                SELECT COUNT(*)::int FROM disciplinary_case dc
                WHERE dc.status IN ('Open', 'Investigating', 'HearingScheduled')
                  AND EXISTS (SELECT 1 FROM student_enrollment se WHERE se.student_id = dc.student_id AND se.grade_id = ga."gradeId")
              ), 0),
              'pendingGradeMarkReviews', COALESCE((
                SELECT COUNT(*)::int FROM mark_submission ms
                JOIN section s ON s.id = ms.section_id
                WHERE s.grade_id = ga."gradeId" AND ms.status = 'SubjectApproved'
              ), 0),
              'activeProbationCases', COALESCE((
                SELECT COUNT(*)::int FROM academic_probation_case apc
                WHERE apc.grade_id = ga."gradeId" AND apc.status IN ('Active', 'Monitoring')
              ), 0)
            )
            FROM grade_apt ga
          ) AS "gradeLeadership",
          (
            SELECT
              CASE
                WHEN da."departmentId" IS NULL THEN NULL
                ELSE (
                  WITH asec AS (
                    SELECT s.id, s.academic_year_id, s.grade_id, s.stream_id
                    FROM section s
                    JOIN academic_year ay ON ay.id = s.academic_year_id
                    WHERE ay.is_current = true AND s.is_active = true
                  ),
                  expected_pairs AS (
                    SELECT DISTINCT sec.id AS section_id, cur.subject_id
                    FROM asec sec
                    JOIN curriculum cur
                      ON cur.academic_year_id = sec.academic_year_id
                     AND cur.grade_id = sec.grade_id
                     AND cur.is_active = true
                     AND (cur.section_id IS NULL OR cur.section_id = sec.id)
                     AND (cur.stream_id IS NULL OR cur.stream_id = sec.stream_id)
                    JOIN subject sub ON sub.id = cur.subject_id AND sub.department_id = da."departmentId" AND sub.is_active = true
                  )
                  SELECT CASE
                    WHEN (SELECT COUNT(*) FROM expected_pairs) = 0 THEN 100
                    ELSE LEAST(
                      100,
                      ROUND(
                        (
                          SELECT COUNT(*)::numeric FROM (
                            SELECT DISTINCT ta3.section_id, ta3.subject_id
                            FROM teacher_assignment ta3
                            WHERE ta3.is_active = true
                              AND (ta3.section_id, ta3.subject_id) IN (SELECT section_id, subject_id FROM expected_pairs)
                          ) cov
                        ) * 100.0 / (SELECT COUNT(*) FROM expected_pairs)
                      )::int
                    )
                  END
                )
              END
            FROM dept_apt da
          ) AS "teachingAssignmentCoverage"`;

      if (!bundle?.teacher) {
        throw Errors.forbidden(
          'No active employee profile found for authenticated user.',
          'TEACHER_EMPLOYEE_NOT_FOUND',
        );
      }

      const assignments: any[] = Array.isArray(bundle.assignments) ? bundle.assignments : [];
      const slots: any[] = Array.isArray(bundle.slots) ? bundle.slots : [];
      const peers: any[] = Array.isArray(bundle.peers) ? bundle.peers : [];
      const todaysRecorded: any[] = Array.isArray(bundle.todaysRecorded) ? bundle.todaysRecorded : [];
      const activeExams: any[] = Array.isArray(bundle.activeExams) ? bundle.activeExams : [];
      const latestSubmissions: any[] = Array.isArray(bundle.latestSubmissions) ? bundle.latestSubmissions : [];

      const publishedSlots = slots.filter((s) => s.timetableStatus === 'Published');
      const opsSlots = publishedSlots.length > 0 ? publishedSlots : slots;
      const baseTodaysSchedule = opsSlots
        .filter((s) => s.dayOfWeek === todayWeekday)
        .map((s) => ({
          id: s.id,
          periodNo: s.periodNo,
          subjectName: s.subjectName,
          sectionName: s.sectionName,
          roomCode: s.roomCode,
          building: s.building,
          startTime: s.startTime,
          endTime: s.endTime,
        }));

      const todaysSlots = slots.filter((s) => s.dayOfWeek === todayWeekday);
      const targetSessionsForToday =
        todaysSlots.length > 0
          ? todaysSlots.map((s) => ({
              sectionId: s.sectionId,
              subjectId: s.subjectId,
              periodNo: s.periodNo,
            }))
          : assignments.map((a) => ({
              sectionId: a.sectionId,
              subjectId: a.subjectId,
              periodNo: undefined,
            }));

      const attendanceNotRecorded = targetSessionsForToday.filter(
        (target) =>
          !todaysRecorded.some(
            (r) =>
              r.sectionId === target.sectionId &&
              r.subjectId === target.subjectId &&
              (target.periodNo === undefined || r.periodNo === target.periodNo),
          ),
      ).length;

      const latestByCombo = new Map<string, string>();
      for (const sub of latestSubmissions) {
        latestByCombo.set(`${sub.examinationId}::${sub.sectionId}::${sub.subjectId}`, sub.status);
      }

      let marksOutstanding = 0;
      let returnedMarkSubmissions = 0;
      for (const asg of assignments) {
        for (const exam of activeExams) {
          if (exam.gradeId !== asg.gradeId) continue;
          const compSubjects: string[] = Array.isArray(exam.componentSubjectIds)
            ? exam.componentSubjectIds
            : [];
          if (!compSubjects.includes(asg.subjectId)) continue;
          const latestStatus = latestByCombo.get(`${exam.id}::${asg.sectionId}::${asg.subjectId}`);
          if (!latestStatus || latestStatus === 'Draft' || latestStatus === 'ReturnedToTeacher') {
            marksOutstanding += 1;
          }
          if (latestStatus === 'ReturnedToTeacher') {
            returnedMarkSubmissions += 1;
          }
        }
      }

      const uniqueSectionCount = new Set(assignments.map((a) => a.sectionId)).size;
      const uniqueSubjectCount = new Set(assignments.map((a) => a.subjectId)).size;
      const conflicts = this.computeTimetableConflicts(slots, peers);
      const deptLeadership = bundle.deptLeadership || null;
      const gradeLeadership = bundle.gradeLeadership || null;

      return {
        teacher: bundle.teacher,
        // Live from active teacher_assignment rows on every request (no cached assignment state).
        assignmentStatus: assignments.length > 0 ? 'ASSIGNED' : 'AWAITING_ASSIGNMENT',
        checkedAt: new Date().toISOString(),
        assignments,
        // Each of today's lessons says whether its attendance is saved (same rule as attendanceNotRecorded).
        todaysSchedule: todaysSlots.length > 0
          ? todaysSlots.map((s) => ({
              ...s,
              attendanceRecorded: todaysRecorded.some(
                (r) => r.sectionId === s.sectionId && r.subjectId === s.subjectId && r.periodNo === s.periodNo,
              ),
            }))
          : baseTodaysSchedule,
        timetableConflictsCount: conflicts.length,
        departmentLeadership: deptLeadership,
        gradeLeadership: gradeLeadership,
        metrics: {
          assignedSectionsCount: uniqueSectionCount,
          assignedSubjectsCount: uniqueSubjectCount,
          totalStudentsCount: Number(bundle.totalStudentsCount ?? 0),
          pendingGradingCount: Number(bundle.pendingGradingCount ?? 0),
          lessonPlansCount: Number(bundle.lessonPlansCount ?? 0),
          weeklyPeriodsCount: opsSlots.length,
          classesToday: todaysSlots.length,
          attendanceNotRecorded,
          assignmentsAwaitingGrading: Number(bundle.pendingGradingCount ?? 0),
          marksOutstanding,
          returnedMarkSubmissions,
          pendingDepartmentalApprovals: deptLeadership?.pendingMarkSubmissions ?? null,
          pendingGradeApprovals: gradeLeadership ? gradeLeadership.pendingGradeMarkReviews ?? 0 : null,
          teachingAssignmentCoverage:
            bundle.teachingAssignmentCoverage !== null &&
            bundle.teachingAssignmentCoverage !== undefined
              ? Number(bundle.teachingAssignmentCoverage)
              : null,
        },
      };
    }

    const [baseOverview, profileDetails, timetableData] = await Promise.all([
      this.teacherOps.getOverview(session),
      this.getProfileDetails(session),
      this.getTimetableWithConflicts(session),
    ]);

    const employeeId = profileDetails.employeeId;
    const assignments = profileDetails.assignments;

    const todaysSlots = timetableData.slots.filter((s) => s.dayOfWeek === todayWeekday);

    // 1. Attendance not recorded today for scheduled periods (or active assignments if no slots scheduled)
    const targetSessionsForToday =
      todaysSlots.length > 0
        ? todaysSlots.map((s) => ({
            sectionId: s.sectionId,
            subjectId: s.subjectId,
            periodNo: s.periodNo,
          }))
        : assignments.map((a) => ({
            sectionId: a.sectionId,
            subjectId: a.subjectId,
            periodNo: undefined,
          }));

    const todaysRecorded =
      assignments.length > 0
        ? await this.prisma.attendanceRecord.findMany({
            where: {
              attendanceDate: todayDate,
              sectionId: { in: [...new Set(assignments.map((a) => a.sectionId))] },
            },
            select: { sectionId: true, subjectId: true, periodNo: true },
          })
        : [];

    const attendanceNotRecorded = targetSessionsForToday.filter(
      (target) =>
        !todaysRecorded.some(
          (r) =>
            r.sectionId === target.sectionId &&
            r.subjectId === target.subjectId &&
            (target.periodNo === undefined || r.periodNo === target.periodNo),
        ),
    ).length;

    // 2. Marks outstanding & returned submissions across assigned classes and active exams
    const activeExams = await this.prisma.examination.findMany({
      where: {
        status: { not: 'Closed' },
        gradeId: { in: [...new Set(assignments.map((a) => a.gradeId).filter((g): g is string => Boolean(g)))] },
      },
      include: { assessmentComponents: { select: { subjectId: true } } },
    });

    const allAssignedSubmissions =
      assignments.length > 0
        ? await this.prisma.markSubmission.findMany({
            where: {
              OR: assignments.map((a) => ({
                sectionId: a.sectionId,
                subjectId: a.subjectId,
              })),
            },
            orderBy: { createdAt: 'desc' },
          })
        : [];

    const latestByCombo = new Map<string, string>();
    for (const sub of allAssignedSubmissions) {
      const key = `${sub.examinationId}::${sub.sectionId}::${sub.subjectId}`;
      if (!latestByCombo.has(key)) {
        latestByCombo.set(key, sub.status);
      }
    }

    let marksOutstanding = 0;
    let returnedMarkSubmissions = 0;
    for (const asg of assignments) {
      for (const exam of activeExams) {
        if (exam.gradeId !== asg.gradeId) continue;
        const hasComponents = exam.assessmentComponents.some((c) => c.subjectId === asg.subjectId);
        if (!hasComponents) continue;
        const latestStatus = latestByCombo.get(`${exam.id}::${asg.sectionId}::${asg.subjectId}`);
        if (!latestStatus || latestStatus === 'Draft' || latestStatus === 'ReturnedToTeacher') {
          marksOutstanding += 1;
        }
        if (latestStatus === 'ReturnedToTeacher' || latestStatus === 'ReturnedToDeptHead') {
          returnedMarkSubmissions += 1;
        }
      }
    }

    // 3. Leadership statistics strictly gated by active non-expired appointments
    let teachingAssignmentCoverage: number | null = null;
    const deptHeadApt = profileDetails.appointments.find((a) => a.appointmentType === 'DepartmentHead');
    if (deptHeadApt?.departmentId) {
      const [deptSubjects, activeSections, currentYear] = await Promise.all([
        this.prisma.subject.findMany({
          where: { departmentId: deptHeadApt.departmentId, isActive: true },
          select: { id: true },
        }),
        this.prisma.section.findMany({
          where: { academicYear: { isCurrent: true }, isActive: true },
          select: { id: true, academicYearId: true, gradeId: true, streamId: true },
        }),
        this.prisma.academicYear.findFirst({ where: { isCurrent: true }, select: { id: true } }),
      ]);
      const deptSubjectIds = deptSubjects.map((s) => s.id);
      const currRows =
        currentYear && deptSubjectIds.length > 0 && typeof (this.prisma as any).curriculum?.findMany === 'function'
          ? await this.prisma.curriculum.findMany({
              where: { academicYearId: currentYear.id, subjectId: { in: deptSubjectIds }, isActive: true },
              select: { gradeId: true, streamId: true, sectionId: true, subjectId: true },
            })
          : [];
      const expectedPairs = new Set<string>();
      for (const sec of activeSections) {
        if (currRows.length > 0) {
          for (const c of currRows) {
            if (c.gradeId !== sec.gradeId) continue;
            if (c.sectionId && c.sectionId !== sec.id) continue;
            if (c.streamId !== null && c.streamId !== (sec as any).streamId) continue;
            expectedPairs.add(`${sec.id}::${c.subjectId}`);
          }
        } else {
          for (const sid of deptSubjectIds) expectedPairs.add(`${sec.id}::${sid}`);
        }
      }
      if (expectedPairs.size > 0) {
        const coveredAssignments = await this.prisma.teacherAssignment.findMany({
          where: {
            subjectId: { in: deptSubjectIds },
            sectionId: { in: activeSections.map((s) => s.id) },
            isActive: true,
          },
          select: { subjectId: true, sectionId: true },
        });
        const uniqueCovered = new Set(
          coveredAssignments
            .map((ca) => `${ca.sectionId}::${ca.subjectId}`)
            .filter((k) => expectedPairs.has(k)),
        ).size;
        teachingAssignmentCoverage = Math.min(
          100,
          Math.round((uniqueCovered / expectedPairs.size) * 100),
        );
      } else {
        teachingAssignmentCoverage = 100;
      }
    }

    const gradeHeadApt = profileDetails.appointments.find((a) => a.appointmentType === 'HeadOfGrade');

    return {
      ...baseOverview,
      assignments,
      todaysSchedule:
        todaysSlots.length > 0
          ? todaysSlots.map((s) => ({
              ...s,
              attendanceRecorded: todaysRecorded.some(
                (r) => r.sectionId === s.sectionId && r.subjectId === s.subjectId && r.periodNo === s.periodNo,
              ),
            }))
          : baseOverview.todaysSchedule,
      timetableConflictsCount: timetableData.conflicts.length,
      metrics: {
        ...baseOverview.metrics,
        classesToday: todaysSlots.length,
        attendanceNotRecorded,
        assignmentsAwaitingGrading: baseOverview.metrics.pendingGradingCount,
        marksOutstanding,
        returnedMarkSubmissions,
        pendingDepartmentalApprovals: baseOverview.departmentLeadership?.pendingMarkSubmissions ?? null,
        pendingGradeApprovals: gradeHeadApt
          ? baseOverview.gradeLeadership?.pendingGradeMarkReviews ?? 0
          : null,
        teachingAssignmentCoverage,
      },
    };
  }
}
