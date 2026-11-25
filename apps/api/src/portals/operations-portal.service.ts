import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { ActorCode, Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { IamService } from '../iam/iam.service.js';
import type { SmisSession } from '../auth/session.service.js';

@Injectable()
export class OperationsPortalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly iamService: IamService,
  ) {}

  private async ensureCurrentAcademicYearAndTerm() {
    let year = await this.prisma.academicYear.findFirst({ where: { isCurrent: true } });
    if (!year) {
      year = await this.prisma.academicYear.findFirst({ orderBy: { startDate: 'desc' } });
    }
    if (!year) {
      const yr = new Date().getFullYear();
      year = await this.prisma.academicYear.create({
        data: {
          code: `${yr}-${yr + 1}`,
          name: `${yr}/${yr + 1}`,
          startDate: new Date(yr, 8, 1),
          endDate: new Date(yr + 1, 6, 30),
          isCurrent: true,
        },
      });
    }

    let term = await this.prisma.term.findFirst({
      where: { academicYearId: year.id },
      orderBy: { sequenceNo: 'asc' },
    });
    if (!term) {
      term = await this.prisma.term.create({
        data: {
          academicYearId: year.id,
          name: 'Term 1',
          sequenceNo: 1,
          startDate: year.startDate,
          endDate: year.endDate,
        },
      });
    }
    return { year, term };
  }

  async listFacilities() {
    const [classrooms, libraryResources, transportRoutes] = await Promise.all([
      this.prisma.classroom.findMany({ orderBy: { roomCode: 'asc' } }),
      this.prisma.libraryResource.findMany({ orderBy: { title: 'asc' } }),
      this.prisma.transportInformation.findMany({ orderBy: { routeCode: 'asc' } }),
    ]);
    return { success: true, classrooms, libraryResources, transportRoutes };
  }

  async createFacility(
    body: { roomCode: string; building: string; capacity: number; roomType?: string },
    caller: { userId: string; actorCode: string },
  ) {
    const created = await this.prisma.classroom.create({
      data: {
        roomCode: String(body.roomCode).trim(),
        building: String(body.building).trim(),
        capacity: Number(body.capacity || 40),
        roomType: String(body.roomType || 'Standard'),
      },
    });
    await this.audit.log({
      entityType: 'Classroom',
      entityId: created.id,
      eventCategory: 'Academics',
      action: 'CLASSROOM_CREATED',
      actorUserId: caller.userId,
      actorCode: caller.actorCode,
      afterState: { roomCode: created.roomCode, capacity: created.capacity },
    });
    return { success: true, data: created };
  }

  async listHrCandidates() {
    const [vacancies, candidates, applications, departments] = await Promise.all([
      this.prisma.vacancy.findMany({ orderBy: { createdAt: 'desc' } }),
      this.prisma.candidate.findMany({ orderBy: { createdAt: 'desc' }, include: { person: true } }),
      this.prisma.recruitmentApplication.findMany({
        orderBy: { submittedAt: 'desc' },
        include: {
          vacancy: true,
          candidate: { include: { person: true } },
          interviews: true,
          hiringDecisions: true,
        },
      }),
      this.prisma.department.findMany({ orderBy: { name: 'asc' } }),
    ]);
    return {
      success: true,
      vacancies,
      departments,
      candidates: candidates.map((c) => ({
        id: c.id,
        fullName: `${c.person.firstName} ${c.person.lastName}`.trim(),
        email: c.person.primaryEmail,
        phone: c.person.primaryPhone,
        qualificationSummary: c.qualificationSummary,
        createdAt: c.createdAt,
      })),
      applications,
    };
  }

  async createVacancyOrCandidate(body: any, caller: { userId: string; actorCode: string }) {
    if (body.type === 'candidate') {
      const fullName = String(body.fullName || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      if (!fullName || !email.includes('@')) {
        throw Errors.validation('Candidate fullName and valid email are required.');
      }
      const parts = fullName.split(/\s+/);
      const docHash = createHash('sha256').update(`${email}:${Date.now()}`).digest('hex');

      const result = await this.prisma.$transaction(async (tx) => {
        const person = await tx.person.create({
          data: {
            firstName: parts[0] || fullName,
            middleName: '',
            lastName: parts.slice(1).join(' ') || 'Candidate',
            gender: 'UNSPECIFIED',
            primaryPhone: String(body.phone || '').trim(),
            primaryEmail: email,
          },
        });
        const cvFile = await tx.documentFile.create({
          data: {
            storageKey: `hr/cv/${docHash.slice(0, 16)}.pdf`,
            originalFilename: String(body.cvFilename || 'candidate_cv.pdf'),
            mimeType: 'application/pdf',
            byteSize: BigInt(1024),
            sha256Hex: docHash,
            scanStatus: 'Clean',
            uploadedByUserId: caller.userId,
          },
        });
        const candidate = await tx.candidate.create({
          data: {
            personId: person.id,
            cvFileId: cvFile.id,
            qualificationSummary: body.qualifications ? String(body.qualifications) : null,
          },
        });
        let application: any = null;
        if (body.vacancyId) {
          application = await tx.recruitmentApplication.create({
            data: {
              vacancyId: String(body.vacancyId),
              candidateId: candidate.id,
              status: 'Submitted',
            },
          });
        }
        await this.audit.log(
          {
            entityType: 'Candidate',
            entityId: candidate.id,
            eventCategory: 'HR',
            action: 'HR_CANDIDATE_REGISTERED',
            actorUserId: caller.userId,
            actorCode: caller.actorCode,
          },
          tx,
        );
        return { candidate, application };
      });
      return { success: true, ...result };
    }

    let deptId = body.departmentId ? String(body.departmentId) : '';
    if (!deptId) {
      const firstDept = await this.prisma.department.findFirst();
      if (!firstDept) throw Errors.validation('No academic departments exist in reference tables.');
      deptId = firstDept.id;
    }

    const vacancy = await this.prisma.vacancy.create({
      data: {
        departmentId: deptId,
        subjectId: body.subjectId || null,
        title: String(body.title).trim(),
        openingsCount: Number(body.openingsCount || 1),
        status: 'Open',
        closesAt: new Date(body.closesAt || Date.now() + 30 * 86400000),
      },
    });
    await this.audit.log({
      entityType: 'Vacancy',
      entityId: vacancy.id,
      eventCategory: 'HR',
      action: 'HR_VACANCY_CREATED',
      actorUserId: caller.userId,
      actorCode: caller.actorCode,
    });
    return { success: true, vacancy };
  }

  async listHrLeaves() {
    const [leaves, employees] = await Promise.all([
      this.prisma.leaveRequest.findMany({
        orderBy: { createdAt: 'desc' },
        include: { employee: { include: { person: true } } },
      }),
      this.prisma.employee.findMany({ include: { person: true } }),
    ]);
    return {
      success: true,
      leaves: leaves.map((l) => ({
        id: l.id,
        employeeId: l.employeeId,
        employeeCode: l.employee.employeeCode,
        employeeName: `${l.employee.person.firstName} ${l.employee.person.lastName}`.trim(),
        leaveType: l.leaveType,
        startDate: l.startDate,
        endDate: l.endDate,
        reason: l.reason,
        status: l.status,
      })),
      employees,
    };
  }

  async handleHrLeave(body: any, caller: { userId: string; actorCode: string }) {
    if (body.leaveId && body.decision) {
      const nextStatus = body.decision === 'Approve' ? 'Approved' : 'Rejected';
      const updated = await this.prisma.leaveRequest.update({
        where: { id: body.leaveId },
        data: { status: nextStatus, reviewedByUserId: caller.userId },
      });
      await this.audit.log({
        entityType: 'LeaveRequest',
        entityId: updated.id,
        eventCategory: 'HR',
        action: `LEAVE_${nextStatus.toUpperCase()}`,
        actorUserId: caller.userId,
        actorCode: caller.actorCode,
      });
      return { success: true, data: updated };
    }

    const created = await this.prisma.leaveRequest.create({
      data: {
        employeeId: String(body.employeeId),
        leaveType: String(body.leaveType || 'Annual'),
        startDate: new Date(body.startDate),
        endDate: new Date(body.endDate),
        reason: String(body.reason || ''),
        status: 'Pending',
      },
    });
    return { success: true, data: created };
  }

  async listTeacherAssignments(session: SmisSession) {
    const [assignments, teacherAssignments, sections, subjects, terms] = await Promise.all([
      this.prisma.assignment.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: {
          assignmentSubmissions: true,
          teacherAssignment: true,
        },
      }),
      this.prisma.teacherAssignment.findMany({
        where: { employee: { personId: session.personId }, isActive: true },
      }),
      this.prisma.section.findMany(),
      this.prisma.subject.findMany(),
      this.prisma.term.findMany(),
    ]);
    return {
      success: true,
      assignments: assignments.map((a) => ({
        ...a,
        maxScore: Number(a.maxScore),
        submissionsCount: a.assignmentSubmissions.length,
      })),
      teacherAssignments,
      sections,
      subjects,
      terms,
    };
  }

  async createTeacherAssignment(body: any, session: SmisSession) {
    const { year, term } = await this.ensureCurrentAcademicYearAndTerm();
    let teacherAssignmentId = body.teacherAssignmentId ? String(body.teacherAssignmentId) : '';

    if (!teacherAssignmentId) {
      const emp = await this.prisma.employee.findUnique({ where: { personId: session.personId } });
      if (!emp) throw Errors.validation('No active employee record is linked to your teacher account.');
      const existingTa = await this.prisma.teacherAssignment.findFirst({
        where: {
          employeeId: emp.id,
          sectionId: body.sectionId || undefined,
          subjectId: body.subjectId || undefined,
          isActive: true,
        },
      });
      if (existingTa) {
        teacherAssignmentId = existingTa.id;
      } else if (body.sectionId && body.subjectId) {
        const ta = await this.prisma.teacherAssignment.create({
          data: {
            academicYearId: year.id,
            sectionId: String(body.sectionId),
            subjectId: String(body.subjectId),
            employeeId: emp.id,
            assignmentRole: 'Primary',
            isActive: true,
          },
        });
        teacherAssignmentId = ta.id;
      } else {
        throw Errors.validation('teacherAssignmentId or (sectionId + subjectId) is required.');
      }
    }

    const created = await this.prisma.assignment.create({
      data: {
        teacherAssignmentId,
        termId: body.termId ? String(body.termId) : term.id,
        title: String(body.title).trim(),
        instructions: String(body.instructions || body.description || ''),
        dueAt: new Date(body.dueAt || Date.now() + 7 * 86400000),
        maxScore: new Prisma.Decimal(Number(body.maxScore || 100).toFixed(2)),
        status: 'Published',
      },
    });
    await this.audit.log({
      entityType: 'Assignment',
      entityId: created.id,
      eventCategory: 'Academics',
      action: 'ASSIGNMENT_PUBLISHED',
      actorUserId: session.userId,
      actorCode: session.actorCode,
    });
    return { success: true, data: created };
  }

  async listLessonReviews() {
    const [materials, requests, subjects] = await Promise.all([
      this.prisma.teachingMaterial.findMany({
        orderBy: { publishedAt: 'desc' },
        take: 100,
        include: { teacherAssignment: true },
      }),
      this.prisma.institutionalRequest.findMany({
        where: { category: 'LessonReview' },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.subject.findMany({ orderBy: { name: 'asc' } }),
    ]);
    return { success: true, materials, requests, subjects };
  }

  async createOrReviewLessonPlan(body: any, caller: { userId: string; actorCode: string }) {
    if (body.materialId) {
      const updated = await this.prisma.teachingMaterial.update({
        where: { id: body.materialId },
        data: {
          ...(body.title ? { title: String(body.title) } : {}),
          ...(body.description ? { description: String(body.description) } : {}),
        },
      });
      await this.audit.log({
        entityType: 'TeachingMaterial',
        entityId: updated.id,
        eventCategory: 'Academics',
        action: 'LESSON_PLAN_REVIEWED',
        actorUserId: caller.userId,
        actorCode: caller.actorCode,
        reason: body.notes,
      });
      return { success: true, data: updated };
    }

    const teacherAssignmentId = String(body.teacherAssignmentId || '');
    if (!teacherAssignmentId) {
      throw Errors.validation('teacherAssignmentId is required to publish teaching material.');
    }

    const hash = createHash('sha256').update(`${teacherAssignmentId}:${Date.now()}`).digest('hex');
    const docFile = await this.prisma.documentFile.create({
      data: {
        storageKey: `materials/${hash.slice(0, 16)}.pdf`,
        originalFilename: String(body.fileName || 'lesson_material.pdf'),
        mimeType: 'application/pdf',
        byteSize: BigInt(1024),
        sha256Hex: hash,
        scanStatus: 'Clean',
        uploadedByUserId: caller.userId,
      },
    });

    const material = await this.prisma.teachingMaterial.create({
      data: {
        teacherAssignmentId,
        title: String(body.title),
        description: body.description ? String(body.description) : null,
        documentFileId: body.documentFileId || docFile.id,
      },
    });
    return { success: true, data: material };
  }

  async listGradeHeadHouses() {
    const [grades, sections, classrooms, activeEnrollments] = await Promise.all([
      this.prisma.grade.findMany({ orderBy: { gradeNumber: 'asc' } }),
      this.prisma.section.findMany({ orderBy: { name: 'asc' } }),
      this.prisma.classroom.findMany({ orderBy: { roomCode: 'asc' } }),
      this.prisma.studentEnrollment.groupBy({
        by: ['sectionId'],
        where: { status: 'Active', sectionId: { not: null } },
        _count: { _all: true },
      }),
    ]);
    const countMap = new Map(
      activeEnrollments.map((row) => [row.sectionId!, row._count._all]),
    );
    return {
      success: true,
      grades,
      classrooms,
      sections: sections.map((s) => ({
        id: s.id,
        name: s.name,
        gradeId: s.gradeId,
        classroomId: s.classroomId,
        capacity: s.capacity,
        enrolledCount: countMap.get(s.id) ?? 0,
      })),
    };
  }

  async createGradeSection(body: any, caller: { userId: string; actorCode: string }) {
    const { year } = await this.ensureCurrentAcademicYearAndTerm();
    const created = await this.prisma.section.create({
      data: {
        academicYearId: year.id,
        gradeId: String(body.gradeId),
        streamId: body.streamId || null,
        classroomId: body.classroomId || null,
        name: String(body.name).trim(),
        capacity: Number(body.capacity || 45),
      },
    });
    await this.audit.log({
      entityType: 'Section',
      entityId: created.id,
      eventCategory: 'Academics',
      action: 'SECTION_CREATED',
      actorUserId: caller.userId,
      actorCode: caller.actorCode,
    });
    return { success: true, data: created };
  }

  async listSupportTickets() {
    const tickets = await this.prisma.supportTicket.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return { success: true, tickets };
  }

  async createOrUpdateSupportTicket(body: any, session: SmisSession) {
    if (body.ticketId) {
      const updated = await this.prisma.supportTicket.update({
        where: { id: body.ticketId },
        data: {
          ...(body.status ? { status: String(body.status) } : {}),
          ...(body.assignToSelf ? { assignedItUserId: session.userId } : {}),
        },
      });
      await this.audit.log({
        entityType: 'SupportTicket',
        entityId: updated.id,
        eventCategory: 'Ops',
        action: 'SUPPORT_TICKET_UPDATED',
        actorUserId: session.userId,
        actorCode: session.actorCode,
      });
      return { success: true, data: updated };
    }

    const count = await this.prisma.supportTicket.count();
    const ticketCode = `TKT-${new Date().getFullYear()}-${String(count + 1).padStart(5, '0')}`;
    const created = await this.prisma.supportTicket.create({
      data: {
        ticketCode,
        requesterUserId: session.userId,
        category: String(body.category || 'LoginIssue'),
        summary: String(body.summary || '').trim(),
        status: 'Open',
      },
    });
    await this.audit.log({
      entityType: 'SupportTicket',
      entityId: created.id,
      eventCategory: 'Ops',
      action: 'SUPPORT_TICKET_CREATED',
      actorUserId: session.userId,
      actorCode: session.actorCode,
    });
    return { success: true, data: created };
  }

  async listWorkstations() {
    const cfg = await this.prisma.systemConfig.findUnique({ where: { key: 'ops.it_workstations' } });
    const list = Array.isArray(cfg?.valueJson) ? cfg.valueJson : [];
    return { success: true, workstations: list };
  }

  async registerWorkstation(body: any, session: SmisSession) {
    const cfg = await this.prisma.systemConfig.findUnique({ where: { key: 'ops.it_workstations' } });
    const list = Array.isArray(cfg?.valueJson) ? ([...(cfg.valueJson as any[])]) : [];
    const entry = {
      id: `ws_${Date.now()}`,
      assetTag: String(body.assetTag || `MAFED-PC-${list.length + 1}`),
      location: String(body.location || 'Computer Lab'),
      status: String(body.status || 'Online'),
      os: String(body.os || 'Windows / Ubuntu'),
      updatedAt: new Date().toISOString(),
    };
    list.unshift(entry);
    await this.prisma.systemConfig.upsert({
      where: { key: 'ops.it_workstations' },
      update: { valueJson: list, updatedByUserId: session.userId },
      create: {
        key: 'ops.it_workstations',
        valueJson: list,
        category: 'IT',
        updatedByUserId: session.userId,
      },
    });
    await this.audit.log({
      entityType: 'Workstation',
      entityId: entry.id,
      eventCategory: 'Ops',
      action: 'IT_WORKSTATION_REGISTERED',
      actorUserId: session.userId,
      actorCode: session.actorCode,
    });
    return { success: true, data: entry };
  }

  async listRecoverableAccountsForItSupport() {
    const accounts = await this.prisma.userAccount.findMany({
      where: {
        isProtected: false,
        status: { not: 'Archived' },
        userRoles: { none: { revokedAt: null, role: { code: ActorCode.ACT_01 } } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        person: { select: { firstName: true, lastName: true, primaryEmail: true } },
        userRoles: { where: { revokedAt: null }, include: { role: { select: { code: true, name: true } } } },
      },
    });

    return {
      success: true,
      accounts: accounts.map((u) => ({
        id: u.id,
        username: u.username,
        fullName: `${u.person.firstName} ${u.person.lastName}`.trim(),
        email: u.email || u.person.primaryEmail,
        roleCode: u.userRoles[0]?.role?.code ?? null,
        status: u.status,
      })),
    };
  }

  async issueItRecoveryLink(userId: string, session: SmisSession, ipAddress?: string) {
    const target = await this.prisma.userAccount.findUnique({
      where: { id: userId },
      include: { userRoles: { where: { revokedAt: null }, include: { role: true } } },
    });
    if (!target) throw Errors.notFound('Account not found.');
    const roleCode = target.userRoles[0]?.role?.code;
    if (target.isProtected || roleCode === ActorCode.ACT_01) {
      throw Errors.forbidden('IT Support cannot reset primary Super Administrator credentials.');
    }
    return this.iamService.issuePasswordReset(userId, {
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress,
    });
  }

  async listFinancePaymentsAndRefunds() {
    const [payments, refunds] = await Promise.all([
      this.prisma.payment.findMany({ orderBy: { createdAt: 'desc' }, take: 100, include: { receipt: true } }),
      this.prisma.refund.findMany({ orderBy: { createdAt: 'desc' }, take: 100, include: { payment: true } }),
    ]);
    return {
      success: true,
      payments: payments.map((p) => ({
        ...p,
        amount: Number(p.amount),
        receiptNumber: p.receipt?.receiptNumber ?? null,
      })),
      refunds: refunds.map((r) => ({ ...r, amountEtb: Number(r.amountEtb) })),
    };
  }

  async listStaffAppointments() {
    const rows = await this.prisma.appointment.findMany({
      orderBy: { createdAt: 'desc' },
      include: { employee: { include: { person: true } } },
    });
    return {
      success: true,
      data: rows.map((r) => ({
        id: r.id,
        employeeId: r.employeeId,
        employeeCode: r.employee.employeeCode,
        employeeName: `${r.employee.person.firstName} ${r.employee.person.lastName}`.trim(),
        appointmentType: r.appointmentType,
        status: r.status,
        startDate: r.startDate,
        endDate: r.endDate,
      })),
    };
  }

  async listMarksAndSubmissions() {
    const [submissions, marks] = await Promise.all([
      this.prisma.markSubmission.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: { markApprovals: true, markSubmissionLines: true },
      }),
      this.prisma.studentMark.findMany({ orderBy: { updatedAt: 'desc' }, take: 100 }),
    ]);
    return {
      success: true,
      submissions,
      marks: marks.map((m) => ({ ...m, rawScore: Number(m.rawScore) })),
    };
  }

  async listStudentsDirectory() {
    const rows = await this.prisma.student.findMany({
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { person: true, enrollments: { orderBy: { enrolledAt: 'desc' }, take: 1 } },
    });
    return {
      success: true,
      data: rows.map((s) => ({
        id: s.id,
        studentCode: s.studentCode,
        fullName: `${s.person.firstName} ${s.person.lastName}`.trim(),
        email: s.person.primaryEmail,
        lifecycleStatus: s.currentLifecycleStatus,
      })),
    };
  }
}
