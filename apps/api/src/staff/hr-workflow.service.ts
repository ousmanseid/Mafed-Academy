import { Injectable, Logger } from '@nestjs/common';
import { ActorCode, Errors, OutboxEventType } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { OutboxService } from '../events/outbox.service.js';
import { FileValidationService } from '../storage/file-validation.service.js';
import { ClamavScannerService } from '../storage/clamav-scanner.service.js';
import { PrivateStorageAdapter } from '../storage/private-storage.adapter.js';
import { FileDownloadService } from '../storage/file-download.service.js';

@Injectable()
export class HrWorkflowService {
  private readonly logger = new Logger(HrWorkflowService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly outbox: OutboxService,
    private readonly fileValidation: FileValidationService,
    private readonly clamav: ClamavScannerService,
    private readonly storage: PrivateStorageAdapter,
    private readonly fileDownload: FileDownloadService,
  ) {}

  async getOverview() {
    const [
      activeEmployees,
      exitedEmployees,
      activeContracts,
      activeVacanciesCount,
      pendingLeavesCount,
      pendingDirectorHiringCount,
    ] = await Promise.all([
      this.prisma.employee.count({ where: { employmentStatus: { not: 'Exited' } } }),
      this.prisma.employee.count({ where: { employmentStatus: 'Exited' } }),
      this.prisma.employmentContract.findMany({
        where: { status: 'Active' },
        select: { contractType: true, salaryEtb: true },
      }),
      this.prisma.vacancy.count({ where: { status: { in: ['Open', 'Reviewing'] } } }),
      this.prisma.leaveRequest.count({ where: { status: { in: ['Submitted', 'Pending'] } } }),
      this.prisma.recruitmentApplication.count({ where: { status: 'SelectedForDirector' } }),
    ]);

    const fullTimeCount = activeContracts.filter((c) => c.contractType === 'Permanent').length;
    const contractCount = activeContracts.filter((c) => c.contractType !== 'Permanent').length;
    const monthlyPayrollEtb = activeContracts.reduce((sum, c) => sum + Number(c.salaryEtb), 0);
    const totalEver = activeEmployees + exitedEmployees;
    const facultyRetentionPct =
      totalEver > 0 ? Math.round((activeEmployees / totalEver) * 1000) / 10 : 0;

    return {
      totalStaffCount: activeEmployees,
      fullTimeCount,
      contractCount,
      activeVacanciesCount,
      pendingLeavesCount,
      pendingDirectorHiringCount,
      facultyRetentionPct,
      monthlyPayrollEtb,
    };
  }

  async uploadHrDocument(
    dto: { originalFilename: string; mimeType: string; contentBase64: string },
    userId: string,
    actorCode: string,
  ) {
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

    const doc = await this.prisma.documentFile.create({
      data: {
        storageKey: stored.storageKey,
        originalFilename: validated.originalName,
        mimeType: validated.mimeType,
        byteSize: BigInt(stored.sizeBytes),
        sha256Hex: stored.sha256Checksum,
        scanStatus: 'Clean',
        uploadedByUserId: userId,
      },
    });

    await this.audit.log({
      entityType: 'DocumentFile',
      entityId: doc.id,
      eventCategory: 'HR',
      action: 'HR_DOCUMENT_UPLOADED',
      actorUserId: userId,
      actorCode,
      afterState: { originalFilename: doc.originalFilename, mimeType: doc.mimeType },
    });

    const signed = this.fileDownload.generateSignedToken(doc.id);
    return {
      documentFileId: doc.id,
      originalFilename: doc.originalFilename,
      mimeType: doc.mimeType,
      sizeBytes: stored.sizeBytes,
      downloadUrl: `/api/v1/files/${doc.id}/download?token=${signed.token}&expires=${signed.expiresAt}`,
    };
  }

  async listVacancies() {
    const [vacancies, departments] = await Promise.all([
      this.prisma.vacancy.findMany({
        orderBy: { createdAt: 'desc' },
        include: {
          _count: { select: { recruitmentApplications: true } },
        },
      }),
      this.prisma.department.findMany({ select: { id: true, name: true } }),
    ]);

    const deptMap = new Map(departments.map((d) => [d.id, d.name]));
    return vacancies.map((v) => ({
      id: v.id,
      vacancyCode: v.vacancyCode || `VAC-${v.id.slice(0, 8).toUpperCase()}`,
      title: v.title,
      departmentId: v.departmentId,
      department: deptMap.get(v.departmentId) || 'Academic Department',
      openPositions: v.openingsCount,
      qualificationRequired: v.qualificationRequired || 'Standard MoE Pedagogical Qualification',
      deadlineDate: v.closesAt.toISOString().split('T')[0],
      closesAt: v.closesAt,
      status: v.status,
      applicantsCount: v._count.recruitmentApplications,
      postedDate: v.createdAt.toISOString().split('T')[0],
    }));
  }

  async createVacancy(
    dto: {
      title: string;
      departmentId?: string;
      subjectId?: string;
      openPositions?: number;
      qualificationRequired?: string;
      deadlineDate?: string;
    },
    userId: string,
    actorCode: string,
  ) {
    const title = dto.title?.trim();
    if (!title || title.length < 3) {
      throw Errors.validation('Vacancy title must be at least 3 characters.');
    }

    let departmentId = dto.departmentId?.trim() || '';
    if (!departmentId) {
      const firstDept = await this.prisma.department.findFirst({ orderBy: { name: 'asc' } });
      if (!firstDept) {
        throw Errors.validation('No institutional departments exist to associate with the vacancy.');
      }
      departmentId = firstDept.id;
    }

    const closesAt = dto.deadlineDate
      ? new Date(dto.deadlineDate)
      : new Date(Date.now() + 30 * 86400000);
    if (isNaN(closesAt.getTime())) {
      throw Errors.validation('Invalid application deadline date.');
    }

    const year = new Date().getFullYear();
    const existingCount = await this.prisma.vacancy.count();
    const vacancyCode = `VAC-${year}-${String(existingCount + 1).padStart(3, '0')}`;

    const vacancy = await this.prisma.vacancy.create({
      data: {
        vacancyCode,
        departmentId,
        subjectId: dto.subjectId || null,
        title,
        openingsCount: Math.max(1, Number(dto.openPositions || 1)),
        qualificationRequired: dto.qualificationRequired?.trim() || null,
        status: 'Open',
        closesAt,
      },
    });

    await this.audit.log({
      entityType: 'Vacancy',
      entityId: vacancy.id,
      eventCategory: 'HR',
      action: 'HR_VACANCY_CREATED',
      actorUserId: userId,
      actorCode,
      afterState: { vacancyCode: vacancy.vacancyCode, title: vacancy.title, departmentId },
    });

    return vacancy;
  }

  async closeVacancy(vacancyId: string, userId: string, actorCode: string) {
    const existing = await this.prisma.vacancy.findUnique({ where: { id: vacancyId } });
    if (!existing) {
      throw Errors.notFound(`Vacancy ${vacancyId} not found.`);
    }
    if (existing.status === 'Closed') {
      throw Errors.conflict('Vacancy is already closed.');
    }

    const updated = await this.prisma.vacancy.update({
      where: { id: vacancyId },
      data: { status: 'Closed' },
    });

    await this.audit.log({
      entityType: 'Vacancy',
      entityId: vacancyId,
      eventCategory: 'HR',
      action: 'HR_VACANCY_CLOSED',
      actorUserId: userId,
      actorCode,
      beforeState: { status: existing.status },
      afterState: { status: 'Closed' },
    });

    return updated;
  }

  async shortlistApplication(applicationId: string, userId: string, actorCode: string) {
    const app = await this.prisma.recruitmentApplication.findUnique({
      where: { id: applicationId },
    });
    if (!app) throw Errors.notFound(`Recruitment application ${applicationId} not found.`);
    if (app.status !== 'Submitted') {
      throw Errors.conflict(`Only Submitted applications can be shortlisted (current: ${app.status}).`);
    }

    const updated = await this.prisma.recruitmentApplication.update({
      where: { id: applicationId },
      data: { status: 'Shortlisted' },
    });

    await this.audit.log({
      entityType: 'RecruitmentApplication',
      entityId: applicationId,
      eventCategory: 'HR',
      action: 'CANDIDATE_SHORTLISTED',
      actorUserId: userId,
      actorCode,
      beforeState: { status: app.status },
      afterState: { status: 'Shortlisted' },
    });

    return updated;
  }

  async scheduleInterview(
    applicationId: string,
    dto: { scheduledAt: string; panelUserIds?: string[] },
    userId: string,
    actorCode: string,
  ) {
    const app = await this.prisma.recruitmentApplication.findUnique({
      where: { id: applicationId },
    });
    if (!app) throw Errors.notFound(`Recruitment application ${applicationId} not found.`);
    if (!['Submitted', 'Shortlisted', 'Interviewed'].includes(app.status)) {
      throw Errors.conflict(`Cannot schedule interview in status '${app.status}'.`);
    }

    const scheduledAt = new Date(dto.scheduledAt);
    if (isNaN(scheduledAt.getTime())) {
      throw Errors.validation('Valid interview date and time required.');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const interview = await tx.interview.create({
        data: {
          recruitmentApplicationId: applicationId,
          scheduledAt,
          panelUserIdsJson: dto.panelUserIds && dto.panelUserIds.length > 0 ? dto.panelUserIds : [userId],
          status: 'Scheduled',
        },
      });

      const updatedApp = await tx.recruitmentApplication.update({
        where: { id: applicationId },
        data: { status: 'Interviewed' },
      });

      await this.audit.log(
        {
          entityType: 'Interview',
          entityId: interview.id,
          eventCategory: 'HR',
          action: 'INTERVIEW_SCHEDULED',
          actorUserId: userId,
          actorCode,
          afterState: { applicationId, scheduledAt: scheduledAt.toISOString() },
        },
        tx,
      );

      return { interview, application: updatedApp };
    });

    return result;
  }

  async recordEvaluation(
    interviewId: string,
    dto: { score: number; recommendation: string; notes?: string },
    evaluatorUserId: string,
    actorCode: string,
  ) {
    const score = Number(dto.score);
    if (isNaN(score) || score < 0 || score > 100) {
      throw Errors.validation('Interview evaluation score must be between 0 and 100.');
    }
    const allowedRecs = ['StrongHire', 'Hire', 'Hold', 'Reject'];
    const recommendation = dto.recommendation || 'Hire';
    if (!allowedRecs.includes(recommendation)) {
      throw Errors.validation(`Recommendation must be one of: ${allowedRecs.join(', ')}.`);
    }

    const interview = await this.prisma.interview.findUnique({ where: { id: interviewId } });
    if (!interview) throw Errors.notFound(`Interview ${interviewId} not found.`);

    const result = await this.prisma.$transaction(async (tx) => {
      const evaluation = await tx.evaluation.upsert({
        where: {
          interviewId_evaluatorUserId: {
            interviewId,
            evaluatorUserId,
          },
        },
        update: {
          score,
          recommendation,
          notes: dto.notes?.trim() || null,
        },
        create: {
          interviewId,
          evaluatorUserId,
          score,
          recommendation,
          notes: dto.notes?.trim() || null,
        },
      });

      await tx.interview.update({
        where: { id: interviewId },
        data: { status: 'Completed' },
      });

      await this.audit.log(
        {
          entityType: 'Evaluation',
          entityId: evaluation.id,
          eventCategory: 'HR',
          action: 'INTERVIEW_EVALUATION_RECORDED',
          actorUserId: evaluatorUserId,
          actorCode,
          afterState: { interviewId, score, recommendation },
        },
        tx,
      );

      return evaluation;
    });

    return result;
  }

  async submitToDirector(applicationId: string, userId: string, actorCode: string) {
    const app = await this.prisma.recruitmentApplication.findUnique({
      where: { id: applicationId },
      include: {
        candidate: { include: { person: true } },
        vacancy: true,
      },
    });
    if (!app) throw Errors.notFound(`Recruitment application ${applicationId} not found.`);
    if (!['Shortlisted', 'Interviewed'].includes(app.status)) {
      throw Errors.conflict(
        `Candidate must be Shortlisted or Interviewed before Director submission (current: ${app.status}).`,
      );
    }

    const directors = await this.prisma.userRole.findMany({
      where: { revokedAt: null, role: { code: ActorCode.ACT_03 }, user: { status: 'Active' } },
      select: { userId: true },
    });

    const updated = await this.prisma.$transaction(async (tx) => {
      const nextApp = await tx.recruitmentApplication.update({
        where: { id: applicationId },
        data: { status: 'SelectedForDirector' },
      });

      const candidateName = `${app.candidate.person.firstName} ${app.candidate.person.lastName}`.trim();
      for (const dir of directors) {
        await tx.notification.create({
          data: {
            recipientUserId: dir.userId,
            category: 'Academic',
            title: 'Director Hiring Approval Required (BR-021)',
            body: `HR Officer submitted ${candidateName} for vacancy "${app.vacancy.title}" for School Director hiring sign-off.`,
          },
        });
      }

      await this.audit.log(
        {
          entityType: 'RecruitmentApplication',
          entityId: applicationId,
          eventCategory: 'HR',
          action: 'SUBMITTED_TO_DIRECTOR_FOR_HIRING',
          actorUserId: userId,
          actorCode,
          beforeState: { status: app.status },
          afterState: { status: 'SelectedForDirector' },
        },
        tx,
      );

      return nextApp;
    });

    return updated;
  }

  /**
   * BR-021 & UC-40: Exclusive School Director (ACT-03) Final Hiring Approval
   */
  async recordDirectorHiringDecision(
    applicationId: string,
    dto: { decision: 'Approved' | 'Rejected'; reason?: string },
    directorUserId: string,
    actorCode: string,
  ) {
    if (actorCode !== ActorCode.ACT_03) {
      throw Errors.forbidden(
        'Statutory rule BR-021: Only the School Director (ACT-03) may approve or reject hiring decisions.',
        'DIRECTOR_HIRING_AUTHORITY_REQUIRED',
      );
    }

    if (!['Approved', 'Rejected'].includes(dto.decision)) {
      throw Errors.validation("Decision must be 'Approved' or 'Rejected'.");
    }

    if (dto.decision === 'Rejected' && (!dto.reason || dto.reason.trim().length < 5)) {
      throw Errors.validation('A documented reason (minimum 5 characters) is required when rejecting a candidate.');
    }

    const app = await this.prisma.recruitmentApplication.findUnique({
      where: { id: applicationId },
      include: { candidate: { include: { person: true } }, vacancy: true },
    });
    if (!app) throw Errors.notFound(`Recruitment application ${applicationId} not found.`);
    if (app.status !== 'SelectedForDirector') {
      throw Errors.conflict(
        `Application must be in 'SelectedForDirector' state before Director decision (current: ${app.status}).`,
      );
    }

    const hrUsers = await this.prisma.userRole.findMany({
      where: { revokedAt: null, role: { code: ActorCode.ACT_06 }, user: { status: 'Active' } },
      select: { userId: true },
    });

    return await this.prisma.$transaction(async (tx) => {
      const decisionRecord = await tx.hiringDecision.create({
        data: {
          recruitmentApplicationId: applicationId,
          directorUserId,
          decision: dto.decision,
          reason: dto.reason?.trim() || null,
        },
      });

      const nextStatus = dto.decision === 'Approved' ? 'Offered' : 'Rejected';
      const updatedApp = await tx.recruitmentApplication.update({
        where: { id: applicationId },
        data: { status: nextStatus },
      });

      const candidateName = `${app.candidate.person.firstName} ${app.candidate.person.lastName}`.trim();
      for (const hr of hrUsers) {
        await tx.notification.create({
          data: {
            recipientUserId: hr.userId,
            category: 'Academic',
            title: `Director Hiring Decision: ${dto.decision}`,
            body: `School Director ${dto.decision.toLowerCase()} hiring dossier for ${candidateName} (${app.vacancy.title}).`,
          },
        });
      }

      await this.audit.log(
        {
          entityType: 'HiringDecision',
          entityId: decisionRecord.id,
          eventCategory: 'HR',
          action: `DIRECTOR_HIRING_${dto.decision.toUpperCase()}`,
          actorUserId: directorUserId,
          actorCode,
          afterState: {
            applicationId,
            decision: dto.decision,
            nextStatus,
            reason: dto.reason?.trim() || null,
          },
        },
        tx,
      );

      return { decision: decisionRecord, application: updatedApp };
    });
  }

  async listHiringDocket() {
    const [applications, departments] = await Promise.all([
      this.prisma.recruitmentApplication.findMany({
        where: {
          status: { in: ['SelectedForDirector', 'Offered', 'Rejected'] },
        },
        orderBy: { submittedAt: 'desc' },
        include: {
          vacancy: true,
          candidate: { include: { person: true } },
          interviews: {
            include: { evaluations: true },
            orderBy: { scheduledAt: 'desc' },
          },
          hiringDecisions: {
            orderBy: { decidedAt: 'desc' },
          },
        },
      }),
      this.prisma.department.findMany({ select: { id: true, name: true } }),
    ]);

    const deptMap = new Map(departments.map((d) => [d.id, d.name]));

    return applications.map((app) => {
      const allEvals = app.interviews.flatMap((i) => i.evaluations);
      const avgScore =
        allEvals.length > 0
          ? Math.round(allEvals.reduce((s, e) => s + Number(e.score), 0) / allEvals.length)
          : undefined;
      const latestDecision = app.hiringDecisions[0];
      return {
        id: app.id,
        applicationCode: `APP-${app.id.slice(0, 8).toUpperCase()}`,
        candidateId: app.candidateId,
        candidateName: `${app.candidate.person.firstName} ${app.candidate.person.lastName}`.trim(),
        email: app.candidate.person.primaryEmail || '',
        phone: app.candidate.person.primaryPhone || '',
        degree: app.candidate.qualificationSummary || 'Not specified',
        vacancyId: app.vacancyId,
        vacancyCode: app.vacancy.vacancyCode || `VAC-${app.vacancy.id.slice(0, 8).toUpperCase()}`,
        vacancyTitle: app.vacancy.title,
        department: deptMap.get(app.vacancy.departmentId) || 'Academic Department',
        interviewScore: avgScore,
        status: app.status,
        directorApprovalStatus: latestDecision
          ? latestDecision.decision.toUpperCase()
          : 'PENDING',
        decisionReason: latestDecision?.reason || null,
        submittedAt: app.submittedAt.toISOString().split('T')[0],
      };
    });
  }

  async decideLeave(
    leaveId: string,
    dto: {
      decision: 'Approved' | 'Rejected';
      reason?: string;
      substituteEmployeeId?: string;
    },
    reviewerUserId: string,
    actorCode: string,
  ) {
    if (!['Approved', 'Rejected'].includes(dto.decision)) {
      throw Errors.validation("Leave decision must be 'Approved' or 'Rejected'.");
    }
    if (dto.decision === 'Rejected' && (!dto.reason || dto.reason.trim().length < 5)) {
      throw Errors.validation('Denial rationale (minimum 5 characters) is required when rejecting leave.');
    }

    const leave = await this.prisma.leaveRequest.findUnique({
      where: { id: leaveId },
      include: { employee: { include: { person: { include: { userAccount: true } } } } },
    });
    if (!leave) {
      throw Errors.notFound(`Leave request ${leaveId} not found.`);
    }
    if (!['Submitted', 'Pending'].includes(leave.status)) {
      throw Errors.conflict(`Leave request is already finalized (${leave.status}).`);
    }

    let substituteId = dto.substituteEmployeeId || leave.substituteEmployeeId || null;
    if (substituteId) {
      if (substituteId === leave.employeeId) {
        throw Errors.validation('Substitute teacher cannot be the employee requesting leave.');
      }
      const subEmp = await this.prisma.employee.findUnique({ where: { id: substituteId } });
      if (!subEmp) {
        throw Errors.notFound(`Designated substitute employee ${substituteId} not found.`);
      }
    }

    return await this.prisma.$transaction(async (tx) => {
      const updated = await tx.leaveRequest.update({
        where: { id: leaveId },
        data: {
          status: dto.decision,
          reviewedByUserId: reviewerUserId,
          reviewedAt: new Date(),
          substituteEmployeeId: substituteId,
          decisionReason: dto.reason?.trim() || null,
        },
      });

      const recipientUserId = leave.employee.person.userAccount?.id;
      if (recipientUserId) {
        await tx.notification.create({
          data: {
            recipientUserId,
            category: 'Academic',
            title: `Leave Request ${dto.decision}`,
            body: `Your ${leave.leaveType} leave request (${leave.startDate.toISOString().split('T')[0]} to ${leave.endDate.toISOString().split('T')[0]}) was ${dto.decision.toLowerCase()}${dto.reason ? `: ${dto.reason.trim()}` : '.'}`,
          },
        });
      }

      await this.outbox.emit(
        OutboxEventType.EV_11_ANNOUNCEMENT_OR_ALERT_PUBLISHED,
        {
          aggregateType: 'LeaveRequest',
          aggregateId: leaveId,
          employeeId: leave.employeeId,
          status: dto.decision,
        },
        tx,
      );

      await this.audit.log(
        {
          entityType: 'LeaveRequest',
          entityId: leaveId,
          eventCategory: 'HR',
          action: `LEAVE_${dto.decision.toUpperCase()}`,
          actorUserId: reviewerUserId,
          actorCode,
          beforeState: { status: leave.status },
          afterState: {
            status: dto.decision,
            substituteEmployeeId: substituteId,
            decisionReason: dto.reason?.trim() || null,
          },
        },
        tx,
      );

      return updated;
    });
  }

  async listCredentials() {
    const credentials = await this.prisma.employeeCredential.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        employee: { include: { person: true } },
      },
    });

    return credentials.map((c) => {
      const signed = c.documentFileId
        ? this.fileDownload.generateSignedToken(c.documentFileId)
        : null;
      return {
        id: c.id,
        employeeId: c.employeeId,
        employeeCode: c.employee.employeeCode,
        employeeName: `${c.employee.person.firstName} ${c.employee.person.lastName}`.trim(),
        qualificationName: c.qualificationName,
        institutionName: c.institutionName,
        graduationYear: c.graduationYear,
        moeEquivalenceCertified: c.moeEquivalenceCertified,
        documentFileId: c.documentFileId,
        downloadUrl: signed
          ? `/api/v1/files/${c.documentFileId}/download?token=${signed.token}&expires=${signed.expiresAt}`
          : null,
        status: c.status === 'Verified' ? 'Verified' : 'Pending Verification',
        rawStatus: c.status,
        verifiedAt: c.verifiedAt ? c.verifiedAt.toISOString().split('T')[0] : null,
      };
    });
  }

  async createCredential(
    dto: {
      employeeId: string;
      qualificationName: string;
      institutionName: string;
      graduationYear: number;
      moeEquivalenceCertified?: boolean;
      documentFileId?: string;
    },
    userId: string,
    actorCode: string,
  ) {
    if (!dto.employeeId || !dto.qualificationName?.trim() || !dto.institutionName?.trim()) {
      throw Errors.validation('Employee, qualification name, and institution name are required.');
    }
    const year = Number(dto.graduationYear);
    if (isNaN(year) || year < 1950 || year > new Date().getFullYear() + 1) {
      throw Errors.validation('Valid graduation year is required.');
    }

    const emp = await this.prisma.employee.findUnique({ where: { id: dto.employeeId } });
    if (!emp) throw Errors.notFound(`Employee ${dto.employeeId} not found.`);

    const created = await this.prisma.employeeCredential.create({
      data: {
        employeeId: dto.employeeId,
        qualificationName: dto.qualificationName.trim(),
        institutionName: dto.institutionName.trim(),
        graduationYear: year,
        moeEquivalenceCertified: Boolean(dto.moeEquivalenceCertified),
        documentFileId: dto.documentFileId || null,
        status: 'PendingVerification',
      },
    });

    await this.audit.log({
      entityType: 'EmployeeCredential',
      entityId: created.id,
      eventCategory: 'HR',
      action: 'EMPLOYEE_CREDENTIAL_RECORDED',
      actorUserId: userId,
      actorCode,
      afterState: {
        employeeId: dto.employeeId,
        qualificationName: created.qualificationName,
      },
    });

    return created;
  }

  async verifyCredential(
    credentialId: string,
    dto: { status?: 'Verified' | 'Rejected'; moeEquivalenceCertified?: boolean },
    userId: string,
    actorCode: string,
  ) {
    const existing = await this.prisma.employeeCredential.findUnique({
      where: { id: credentialId },
    });
    if (!existing) throw Errors.notFound(`Credential ${credentialId} not found.`);

    const nextStatus = dto.status === 'Rejected' ? 'Rejected' : 'Verified';
    const updated = await this.prisma.employeeCredential.update({
      where: { id: credentialId },
      data: {
        status: nextStatus,
        moeEquivalenceCertified:
          dto.moeEquivalenceCertified !== undefined
            ? Boolean(dto.moeEquivalenceCertified)
            : nextStatus === 'Verified',
        verifiedByUserId: userId,
        verifiedAt: new Date(),
      },
    });

    await this.audit.log({
      entityType: 'EmployeeCredential',
      entityId: credentialId,
      eventCategory: 'HR',
      action: `CREDENTIAL_${nextStatus.toUpperCase()}`,
      actorUserId: userId,
      actorCode,
      beforeState: { status: existing.status },
      afterState: {
        status: nextStatus,
        moeEquivalenceCertified: updated.moeEquivalenceCertified,
      },
    });

    return updated;
  }
}
