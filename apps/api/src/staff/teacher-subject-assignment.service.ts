import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { Errors } from '@mafed/shared';
import { parseStringList } from './recruitment-helpers.js';
import { IamMailerService } from '../iam/iam-mailer.service.js';
import { allowsNotification } from '../notification-preferences/notification-preference.policy.js';
import { bumpSyncEpoch } from '../common/sync-epoch.js';

export interface AssignTeacherDto {
  academicYearId: string;
  sectionId: string;
  subjectId: string;
  employeeId: string;
  /** Optional: when given, the section must belong to this grade. */
  gradeId?: string;
  /** Optional: required/validated only for Grades 11–12; rejected for Grades 9–10. */
  streamId?: string | null;
  /** Optional: selected department scope. */
  departmentId?: string;
  assignmentRole?: 'Primary' | 'CoTeacher';
}

export interface ReassignAssignmentDto {
  employeeId?: string;
  assignmentRole?: 'Primary' | 'CoTeacher';
  academicYearId?: string;
  gradeId?: string;
  streamId?: string | null;
  sectionId?: string;
  subjectId?: string;
  departmentId?: string;
  isActive?: boolean;
}

export interface AssignmentScopeOptions {
  departmentId?: string;
  allowCrossDepartment?: boolean;
  allowQualificationOverride?: boolean;
}

const CLOSED_YEAR_STATUSES = new Set(['Closed', 'Archived', 'Completed']);

const STOP_WORDS = new Set(['grade', 'general', 'level', 'course', 'studies', 'basic', 'advanced', 'and', 'for', 'the', 'in', 'of']);

function extractKeywords(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
}

function majorMatchesSubject(major: string, subjectName: string, subjectCode: string): boolean {
  const majorTokens = extractKeywords(major);
  if (majorTokens.length === 0) return true;
  const subjectTokens = extractKeywords(`${subjectName} ${subjectCode}`);
  if (subjectTokens.length === 0) return true;

  return majorTokens.some((mt) =>
    subjectTokens.some((st) => st.startsWith(mt.slice(0, 4)) || mt.startsWith(st.slice(0, 4))),
  );
}

/**
 * Enterprise Teacher-Subject-Section Assignment Service
 * Source Authority: MOD-06, BR-004, BR-017 (D-45)
 */
@Injectable()
export class TeacherSubjectAssignmentService {
  private readonly logger = new Logger(TeacherSubjectAssignmentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Optional() private readonly mailer?: IamMailerService,
    @Optional() private readonly realtime?: RealtimeService,
  ) { }

  /**
   * Grade → Stream → Section → Academic Year integrity (teacher_assignment has no FKs to these tables,
   * so the service is the only guard against phantom classes on teacher dashboards).
   */
  private async resolveClassContext(dto: {
    academicYearId: string;
    sectionId: string;
    gradeId?: string;
    streamId?: string | null;
  }) {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuid.test(dto.academicYearId || '') || !uuid.test(dto.sectionId || '')) {
      throw Errors.validation('Valid academic year and section are required.');
    }
    if (dto.gradeId && !uuid.test(dto.gradeId)) {
      throw Errors.validation('Valid grade is required.');
    }
    if (dto.streamId && !uuid.test(dto.streamId)) {
      throw Errors.validation('Valid academic stream is required.');
    }
    const [year, section] = await Promise.all([
      this.prisma.academicYear.findUnique({ where: { id: dto.academicYearId } }),
      this.prisma.section.findUnique({ where: { id: dto.sectionId }, include: { grade: true } }),
    ]);
    if (!year) throw Errors.notFound('The selected academic year does not exist.');
    if (CLOSED_YEAR_STATUSES.has(year.status)) {
      throw Errors.conflict(`Academic year ${year.name} is ${year.status}; teaching assignments cannot be added.`, 'ACADEMIC_YEAR_CLOSED');
    }
    if (!section || !section.isActive) throw Errors.notFound('The selected section does not exist or is inactive.');
    if (!section.grade?.isActive) throw Errors.conflict('The selected grade is inactive.');
    if (dto.gradeId && section.gradeId !== dto.gradeId) {
      throw Errors.validation(`Section ${section.name} does not belong to the selected grade.`, undefined, 'SECTION_GRADE_MISMATCH');
    }
    if (section.academicYearId !== year.id) {
      throw Errors.validation(`Section ${section.grade.name}-${section.name} does not belong to academic year ${year.name}.`, undefined, 'SECTION_YEAR_MISMATCH');
    }

    const gradeNumber = Number((section.grade as any)?.gradeNumber ?? 0);
    const explicitRequiresStream = (section.grade as any)?.requiresStream;
    const requiresStream =
      typeof explicitRequiresStream === 'boolean'
        ? explicitRequiresStream
        : gradeNumber >= 11;
    const requestedStreamId = dto.streamId?.trim() || null;
    if (requestedStreamId) {
      if (explicitRequiresStream === false || (gradeNumber > 0 && gradeNumber <= 10)) {
        throw Errors.validation(
          'Grades 9 and 10 do not have academic streams. Remove the stream selection and try again.',
          undefined,
          'STREAM_NOT_ALLOWED_FOR_GRADE',
        );
      }
      if ((section as any).streamId && (section as any).streamId !== requestedStreamId) {
        throw Errors.validation(
          `Section ${section.name} belongs to a different academic stream.`,
          undefined,
          'SECTION_STREAM_MISMATCH',
        );
      }
    }

    const effectiveStreamId = requiresStream
      ? ((section as any).streamId || requestedStreamId || null)
      : null;

    return { year, section, requiresStream, effectiveStreamId };
  }

  private async resolveMaxWorkload(): Promise<number> {
    let maxLoad = 24;
    if (typeof (this.prisma as any).systemConfig?.findUnique === 'function') {
      const cfg = await this.prisma.systemConfig.findUnique({
        where: { key: 'hr.max_assignments_per_teacher' },
        select: { valueJson: true },
      });
      const configured = Number((cfg?.valueJson as any)?.max ?? cfg?.valueJson);
      if (!Number.isNaN(configured) && configured > 0) {
        maxLoad = configured;
      }
    }
    return maxLoad;
  }

  private async assertSubjectInActiveCurriculum(
    academicYearId: string,
    section: { gradeId: string; streamId?: string | null },
    subjectId: string,
    effectiveStreamId: string | null,
  ) {
    if (typeof (this.prisma as any).curriculum?.findFirst !== 'function') return;
    const streamFilter = effectiveStreamId
      ? { OR: [{ streamId: null }, { streamId: effectiveStreamId }] }
      : { streamId: null };
    const mapped = await this.prisma.curriculum.findFirst({
      where: {
        academicYearId,
        gradeId: section.gradeId,
        subjectId,
        isActive: true,
        ...streamFilter,
      },
      select: { id: true },
    });
    if (!mapped) {
      throw Errors.validation(
        'This subject is not mapped as an active course in the grade/stream curriculum for this academic year. Ask the Registrar to register it in the Course Catalog first.',
        undefined,
        'SUBJECT_NOT_IN_CURRICULUM',
      );
    }
  }

  private async validateSubjectAndQualification(
    subjectId: string,
    employee: any,
    options?: AssignmentScopeOptions,
  ) {
    if (typeof (this.prisma as any).subject?.findUnique !== 'function') {
      return { subject: null, matchesQualification: true, matchesDepartment: true };
    }
    const subject = await this.prisma.subject.findUnique({
      where: { id: subjectId },
      select: { id: true, name: true, code: true, departmentId: true, isActive: true },
    });
    if (!subject || !subject.isActive) {
      throw Errors.notFound(`Subject ${subjectId} not found or inactive.`);
    }

    if (options?.departmentId && subject.departmentId !== options.departmentId) {
      throw Errors.forbidden(
        `Subject "${subject.name}" does not belong to the selected department.`,
        'SUBJECT_DEPARTMENT_MISMATCH',
      );
    }

    const matchesDepartment = !employee.departmentId || subject.departmentId === employee.departmentId;
    if (!options?.allowCrossDepartment && !matchesDepartment) {
      throw Errors.conflict(
        `Teacher belongs to a different academic department and cannot be assigned to "${subject.name}".`,
        'TEACHER_DEPARTMENT_MISMATCH',
      );
    }

    const qualifiedIds = parseStringList((employee as any).qualifiedSubjectIdsJson);
    const teachingMajor = (employee as any).teachingMajor ? String((employee as any).teachingMajor) : '';
    const explicitQual = qualifiedIds.includes(subjectId);
    const majorOk = Boolean(teachingMajor && majorMatchesSubject(teachingMajor, subject.name, subject.code));
    const matchesQualification =
      (qualifiedIds.length === 0 && !teachingMajor) || explicitQual || majorOk;

    if (!options?.allowQualificationOverride && !matchesQualification) {
      const teacherName = `${employee.person?.firstName || ''} ${employee.person?.lastName || ''}`.trim();
      if (qualifiedIds.length > 0) {
        throw Errors.conflict(
          `Teacher ${teacherName || employee.employeeCode} is not qualified for subject "${subject.name}" based on registered qualifications (major: ${teachingMajor || 'Unspecified'}).`,
          'TEACHER_SUBJECT_QUALIFICATION_MISMATCH',
        );
      }
      throw Errors.conflict(
        `Teacher ${teacherName || employee.employeeCode} has teaching major "${teachingMajor}" which does not qualify for "${subject.name}".`,
        'TEACHER_SUBJECT_QUALIFICATION_MISMATCH',
      );
    }

    return { subject, matchesQualification, matchesDepartment };
  }

  private async notifyTeacher(
    assignment: { id: string; employeeId: string; subjectId: string; sectionId: string; academicYearId: string },
    change: 'Assigned' | 'Removed',
  ) {
    try {
      const [employee, section, subject, year] = await Promise.all([
        this.prisma.employee.findUnique({
          where: { id: assignment.employeeId },
          include: { person: { include: { userAccount: { select: { id: true, email: true } } } } },
        }),
        this.prisma.section.findUnique({ where: { id: assignment.sectionId }, include: { grade: true } }),
        this.prisma.subject.findUnique({ where: { id: assignment.subjectId }, select: { name: true } }),
        this.prisma.academicYear.findUnique({ where: { id: assignment.academicYearId }, select: { name: true } }),
      ]);
      if (!employee || !section) return;
      const teacherName = `${employee.person.firstName} ${employee.person.lastName}`.trim();
      const label = `${section.grade.name} Section ${section.name} · ${subject?.name || 'Subject'} (${year?.name || ''})`;
      const account = employee.person.userAccount;
      if (account && (await allowsNotification(this.prisma, account.id, 'Academic'))) {
        await this.prisma.notification.create({
          data: {
            recipientUserId: account.id,
            category: 'Academic',
            title: change === 'Assigned' ? 'New Teaching Assignment' : 'Teaching Assignment Removed',
            body: change === 'Assigned' ? `You have been assigned to ${label}.` : `Your assignment to ${label} was removed.`,
          },
        });
        this.realtime?.pushNotifications([account.id]);
      }
      const email = account?.email || employee.person.primaryEmail;
      if (this.mailer && email) {
        const result = await this.mailer.sendTeacherAssignmentNotification({
          toEmail: email,
          teacherName,
          change,
          gradeName: section.grade.name,
          sectionName: section.name,
          subjectName: subject?.name || 'Subject',
          academicYearName: year?.name || '',
          dedupeKey: `teacher_assignment_${change}_${assignment.id}`,
        });
        if (!result.sent) {
          this.logger.warn(`Assignment notification for ${employee.employeeCode} not delivered: ${result.status}`);
        }
      }
    } catch (err: any) {
      // Notification failure must never undo a committed assignment.
      this.logger.warn(`Assignment notification failed: ${err?.message || err}`);
    }
  }

  /**
   * Assign a teacher to a section and subject (BR-017) with qualification,
   * duplicate, department, and workload enforcement.
   */
  async assignTeacher(
    dto: AssignTeacherDto,
    actorUserId: string,
    options?: AssignmentScopeOptions,
  ) {
    const role = dto.assignmentRole || 'Primary';
    if (!['Primary', 'CoTeacher'].includes(role)) {
      throw Errors.validation("Assignment role must be 'Primary' or 'CoTeacher'.");
    }
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuid.test(dto?.employeeId || '') || !uuid.test(dto?.subjectId || '')) {
      throw Errors.validation('A valid teacher and subject are required.');
    }

    // Independent reads start together; each problem is still reported in the same order as before.
    const classContext = this.resolveClassContext(dto);
    classContext.catch(() => undefined);
    const maxWorkload = this.resolveMaxWorkload();
    maxWorkload.catch(() => undefined);
    const employee = await this.prisma.employee.findUnique({
      where: { id: dto.employeeId },
      include: { person: true },
    });

    if (!employee || employee.employmentStatus !== 'Active') {
      throw Errors.illegalState(
        'Teacher must be an active employee to receive teaching assignments.',
        'INACTIVE_EMPLOYEE',
      );
    }

    const { section, effectiveStreamId } = await classContext;
    const subjectCheck = this.validateSubjectAndQualification(dto.subjectId, employee, options);
    subjectCheck.catch(() => undefined);
    await this.assertSubjectInActiveCurriculum(dto.academicYearId, section, dto.subjectId, effectiveStreamId);
    const { matchesDepartment, matchesQualification } = await subjectCheck;

    const runCreate = async (tx: any) => {
      const db = tx?.teacherAssignment ? tx : this.prisma;
      const hasTx = Boolean(tx?.teacherAssignment && tx !== this.prisma);

      // Duplicate assignment guard for the exact (academicYear, section, subject, employee)
      const duplicate = await db.teacherAssignment.findFirst({
        where: {
          academicYearId: dto.academicYearId,
          sectionId: dto.sectionId,
          subjectId: dto.subjectId,
          employeeId: dto.employeeId,
          isActive: true,
        },
      });
      if (duplicate && duplicate.employeeId === dto.employeeId) {
        throw Errors.conflict(
          'This teacher is already actively assigned to this subject and section for the selected academic year.',
          'DUPLICATE_TEACHER_ASSIGNMENT',
        );
      }

      // Workload ceiling validation using SystemConfig when available
      if (typeof db.teacherAssignment?.count === 'function') {
        const maxLoad = await maxWorkload;

        const currentLoad = await db.teacherAssignment.count({
          where: {
            employeeId: dto.employeeId,
            academicYearId: dto.academicYearId,
            isActive: true,
          },
        });
        if (currentLoad >= maxLoad) {
          throw Errors.conflict(
            `Teacher has reached the maximum configured workload of ${maxLoad} active teaching assignments for this academic year.`,
            'WORKLOAD_LIMIT_EXCEEDED',
          );
        }
      }

      // If Primary, ensure no other active Primary teacher is already assigned
      if (role === 'Primary') {
        const existingPrimary = await db.teacherAssignment.findFirst({
          where: {
            academicYearId: dto.academicYearId,
            sectionId: dto.sectionId,
            subjectId: dto.subjectId,
            assignmentRole: 'Primary',
            isActive: true,
          },
          include: { employee: { include: { person: true } } },
        });

        if (existingPrimary && existingPrimary.employeeId !== dto.employeeId) {
          throw Errors.conflict(
            `Section already has a primary teacher assigned for this subject (${existingPrimary.employee.person.firstName} ${existingPrimary.employee.person.lastName}).`,
            'PRIMARY_TEACHER_EXISTS',
          );
        }
      }

      const created = await db.teacherAssignment.create({
        data: {
          academicYearId: dto.academicYearId,
          sectionId: dto.sectionId,
          subjectId: dto.subjectId,
          employeeId: dto.employeeId,
          assignmentRole: role,
          isActive: true,
        },
      });

      const auditPayload = {
        entityType: 'TeacherAssignment',
        entityId: created.id,
        action: 'CREATE',
        actorUserId,
        afterState: {
          academicYearId: dto.academicYearId,
          sectionId: dto.sectionId,
          subjectId: dto.subjectId,
          employeeId: dto.employeeId,
          assignmentRole: role,
          authorizationMode:
            matchesDepartment && matchesQualification ? 'QUALIFIED' : 'DEPT_HEAD_CROSS_SUBJECT',
        },
      };
      if (hasTx) {
        await this.audit.log(auditPayload, db);
      } else {
        await this.audit.log(auditPayload);
      }

      return created;
    };

    const assignment =
      typeof (this.prisma as any).$transaction === 'function'
        ? await this.prisma.$transaction((tx) => runCreate(tx))
        : await runCreate(this.prisma);

    this.logger.log(
      `Assigned ${employee.employeeCode} as ${role} teacher for section ${dto.sectionId}, subject ${dto.subjectId}`,
    );

    bumpSyncEpoch('academics');
    bumpSyncEpoch('students');
    bumpSyncEpoch('results');
    this.realtime?.publish({ domain: 'academics', action: 'TEACHER_ASSIGNED' });
    this.realtime?.publish({ domain: 'students', action: 'TEACHER_ASSIGNED' });
    this.realtime?.publish({ domain: 'results', action: 'TEACHER_ASSIGNED' });
    void this.notifyTeacher(assignment, 'Assigned').catch(() => undefined);
    return { ...assignment, assignmentStatus: 'ASSIGNED' as const };
  }

  /**
   * Edit or reassign a teaching assignment (teacher, role, academic year, grade/stream/section, subject, status)
   * while validating curriculum mapping, department scope, qualifications, workload, and single-primary constraints.
   */
  async reassignAssignment(
    assignmentId: string,
    dto: ReassignAssignmentDto,
    actorUserId: string,
    options?: AssignmentScopeOptions,
  ) {
    const existing = await this.prisma.teacherAssignment.findUnique({ where: { id: assignmentId } });
    if (!existing) throw Errors.notFound(`Assignment ${assignmentId} not found.`);
    const targetIsActive = dto.isActive !== undefined ? Boolean(dto.isActive) : existing.isActive;
    if (!existing.isActive && !targetIsActive) {
      throw Errors.conflict('Inactive assignments cannot be edited without reactivating them.');
    }

    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const targetEmployeeId = dto.employeeId?.trim() || existing.employeeId;
    const targetAcademicYearId = dto.academicYearId?.trim() || existing.academicYearId;
    const targetSectionId = dto.sectionId?.trim() || existing.sectionId;
    const targetSubjectId = dto.subjectId?.trim() || existing.subjectId;
    const targetRole = dto.assignmentRole || (existing.assignmentRole as 'Primary' | 'CoTeacher') || 'Primary';

    if (!uuid.test(targetEmployeeId) || !uuid.test(targetSubjectId) || !uuid.test(targetSectionId) || !uuid.test(targetAcademicYearId)) {
      throw Errors.validation('Valid academic year, section, subject, and teacher are required.');
    }
    if (!['Primary', 'CoTeacher'].includes(targetRole)) {
      throw Errors.validation("Assignment role must be 'Primary' or 'CoTeacher'.");
    }

    const maxWorkload = this.resolveMaxWorkload();
    maxWorkload.catch(() => undefined);
    const [existingYear, employee] = await Promise.all([
      this.prisma.academicYear.findUnique({ where: { id: existing.academicYearId } }),
      this.prisma.employee.findUnique({
        where: { id: targetEmployeeId },
        include: { person: true },
      }),
    ]);
    if (existingYear && CLOSED_YEAR_STATUSES.has(existingYear.status)) {
      throw Errors.conflict(`Academic year ${existingYear.name} is ${existingYear.status}; assignments cannot be altered.`, 'ACADEMIC_YEAR_CLOSED');
    }

    if (!employee || employee.employmentStatus !== 'Active') {
      throw Errors.illegalState('Teacher must be an active employee to receive teaching assignments.', 'INACTIVE_EMPLOYEE');
    }

    const classScopeChanged =
      targetAcademicYearId !== existing.academicYearId ||
      targetSectionId !== existing.sectionId ||
      targetSubjectId !== existing.subjectId ||
      Boolean(dto.gradeId) ||
      Boolean(dto.streamId);

    if (classScopeChanged && typeof (this.prisma as any).section?.findUnique === 'function') {
      const { section, effectiveStreamId } = await this.resolveClassContext({
        academicYearId: targetAcademicYearId,
        sectionId: targetSectionId,
        gradeId: dto.gradeId?.trim() || undefined,
        streamId: dto.streamId ?? undefined,
      });
      await this.assertSubjectInActiveCurriculum(targetAcademicYearId, section, targetSubjectId, effectiveStreamId);
    }

    await this.validateSubjectAndQualification(targetSubjectId, employee, options);

    const runUpdate = async (tx: any) => {
      const db = tx?.teacherAssignment ? tx : this.prisma;
      const hasTx = Boolean(tx?.teacherAssignment && tx !== this.prisma);

      if (targetIsActive) {
        const duplicate = await db.teacherAssignment.findFirst({
          where: {
            id: { not: assignmentId },
            academicYearId: targetAcademicYearId,
            sectionId: targetSectionId,
            subjectId: targetSubjectId,
            employeeId: targetEmployeeId,
            isActive: true,
          },
        });
        if (duplicate) {
          throw Errors.conflict(
            'Selected teacher is already actively assigned to this section and course for the selected academic year.',
            'DUPLICATE_TEACHER_ASSIGNMENT',
          );
        }

        const needsLoadCheck =
          !existing.isActive ||
          targetEmployeeId !== existing.employeeId ||
          targetAcademicYearId !== existing.academicYearId;
        if (needsLoadCheck && typeof db.teacherAssignment?.count === 'function') {
          const maxLoad = await maxWorkload;
          const currentLoad = await db.teacherAssignment.count({
            where: {
              id: { not: assignmentId },
              employeeId: targetEmployeeId,
              academicYearId: targetAcademicYearId,
              isActive: true,
            },
          });
          if (currentLoad >= maxLoad) {
            throw Errors.conflict(
              `Teacher has reached the maximum configured workload of ${maxLoad} active teaching assignments for this academic year.`,
              'WORKLOAD_LIMIT_EXCEEDED',
            );
          }
        }

        if (targetRole === 'Primary') {
          const otherPrimary = await db.teacherAssignment.findFirst({
            where: {
              id: { not: assignmentId },
              academicYearId: targetAcademicYearId,
              sectionId: targetSectionId,
              subjectId: targetSubjectId,
              assignmentRole: 'Primary',
              isActive: true,
            },
          });
          if (otherPrimary) {
            throw Errors.conflict(
              'This section and course already has another Primary teacher assigned.',
              'PRIMARY_TEACHER_EXISTS',
            );
          }
        }
      }

      const updated = await db.teacherAssignment.update({
        where: { id: assignmentId },
        data: {
          employeeId: targetEmployeeId,
          assignmentRole: targetRole,
          academicYearId: targetAcademicYearId,
          sectionId: targetSectionId,
          subjectId: targetSubjectId,
          isActive: targetIsActive,
        },
      });

      const auditPayload = {
        entityType: 'TeacherAssignment',
        entityId: assignmentId,
        action: 'UPDATE',
        actorUserId,
        beforeState: {
          employeeId: existing.employeeId,
          assignmentRole: existing.assignmentRole,
          academicYearId: existing.academicYearId,
          sectionId: existing.sectionId,
          subjectId: existing.subjectId,
          isActive: existing.isActive,
        },
        afterState: {
          employeeId: updated.employeeId,
          assignmentRole: updated.assignmentRole,
          academicYearId: updated.academicYearId,
          sectionId: updated.sectionId,
          subjectId: updated.subjectId,
          isActive: updated.isActive,
        },
      };
      if (hasTx) {
        await this.audit.log(auditPayload, db);
      } else {
        await this.audit.log(auditPayload);
      }
      return updated;
    };

    const updated =
      typeof (this.prisma as any).$transaction === 'function'
        ? await this.prisma.$transaction((tx) => runUpdate(tx))
        : await runUpdate(this.prisma);

    bumpSyncEpoch('academics');
    bumpSyncEpoch('students');
    bumpSyncEpoch('results');
    this.realtime?.publish({ domain: 'academics', action: 'TEACHER_REASSIGNED' });
    this.realtime?.publish({ domain: 'students', action: 'TEACHER_REASSIGNED' });
    this.realtime?.publish({ domain: 'results', action: 'TEACHER_REASSIGNED' });

    if (
      targetEmployeeId !== existing.employeeId ||
      targetSectionId !== existing.sectionId ||
      targetSubjectId !== existing.subjectId ||
      !targetIsActive
    ) {
      void Promise.all([
        this.notifyTeacher(existing, 'Removed'),
        targetIsActive ? this.notifyTeacher(updated, 'Assigned') : Promise.resolve(),
      ]).catch(() => undefined);
    }
    return updated;
  }

  async deactivateAssignment(assignmentId: string, actorUserId: string) {
    const assignment = await this.prisma.teacherAssignment.findUnique({
      where: { id: assignmentId },
    });

    if (!assignment) {
      throw Errors.notFound(`Assignment ${assignmentId} not found.`);
    }

    const year = await this.prisma.academicYear.findUnique({ where: { id: assignment.academicYearId } });
    if (year && CLOSED_YEAR_STATUSES.has(year.status)) {
      throw Errors.conflict(`Academic year ${year.name} is ${year.status}; assignments cannot be removed.`, 'ACADEMIC_YEAR_CLOSED');
    }

    if (!assignment.isActive) {
      return assignment;
    }

    const updated = await this.prisma.teacherAssignment.update({
      where: { id: assignmentId },
      data: { isActive: false },
    });

    await this.audit.log({
      entityType: 'TeacherAssignment',
      entityId: assignmentId,
      action: 'REVOKE',
      actorUserId,
      beforeState: { isActive: true },
      afterState: { isActive: false },
    });

    bumpSyncEpoch('academics');
    bumpSyncEpoch('students');
    bumpSyncEpoch('results');
    this.realtime?.publish({ domain: 'academics', action: 'TEACHER_UNASSIGNED' });
    this.realtime?.publish({ domain: 'students', action: 'TEACHER_UNASSIGNED' });
    this.realtime?.publish({ domain: 'results', action: 'TEACHER_UNASSIGNED' });
    void this.notifyTeacher(updated, 'Removed').catch(() => undefined);
    return updated;
  }

  async getTeacherAssignments(employeeId: string, academicYearId?: string) {
    return await this.prisma.teacherAssignment.findMany({
      where: {
        employeeId,
        academicYearId,
        isActive: true,
      },
      take: 200,
    });
  }

  async isTeacherAssigned(
    employeeId: string,
    sectionId: string,
    subjectId: string,
    academicYearId: string,
  ): Promise<boolean> {
    const assignment = await this.prisma.teacherAssignment.findFirst({
      where: {
        employeeId,
        sectionId,
        subjectId,
        academicYearId,
        isActive: true,
      },
    });

    return !!assignment;
  }
}
