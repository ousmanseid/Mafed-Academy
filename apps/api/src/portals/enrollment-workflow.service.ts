import { Injectable, Logger } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { ActorCode, Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { AccountService } from '../auth/account.service.js';
import { IamMailerService } from '../iam/iam-mailer.service.js';
import type { SmisSession } from '../auth/session.service.js';

@Injectable()
export class EnrollmentWorkflowService {
  private readonly logger = new Logger(EnrollmentWorkflowService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly accountService: AccountService,
    private readonly mailer: IamMailerService,
  ) {}

  private async ensureActiveCampaignAndYear() {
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

    let campaign = await this.prisma.admissionCampaign.findFirst({
      where: { status: 'Active' },
      orderBy: { createdAt: 'desc' },
    });
    if (!campaign) {
      campaign = await this.prisma.admissionCampaign.create({
        data: {
          academicYearId: year.id,
          name: `${year.name} Regular Admission Cycle`,
          opensAt: new Date(Date.now() - 86400000),
          closesAt: new Date(Date.now() + 180 * 86400000),
          allowGrade9Transfer: true,
          applicationFeeRequired: true,
          status: 'Active',
        },
      });
    }

    return { year, campaign };
  }

  private async resolveGradeByLevel(gradeLevel: string) {
    const numMatch = String(gradeLevel).match(/\d+/);
    const gradeNumber = numMatch ? Number(numMatch[0]) : 9;
    let grade = await this.prisma.grade.findFirst({ where: { gradeNumber } });
    if (!grade) {
      grade = await this.prisma.grade.findFirst({ orderBy: { gradeNumber: 'asc' } });
    }
    if (!grade) {
      throw Errors.validation('Academic grades reference data is missing. Run reference seed.');
    }
    return grade;
  }

  private async resolveStreamByName(streamName?: string | null) {
    if (!streamName || streamName === 'None' || streamName === 'General') return null;
    const found = await this.prisma.stream.findFirst({
      where: {
        OR: [
          { name: { contains: streamName, mode: 'insensitive' } },
          { code: { contains: streamName.replace(/\s+/g, '_'), mode: 'insensitive' } },
        ],
      },
    });
    return found;
  }

  private async generateApplicationNumber(): Promise<string> {
    const year = new Date().getFullYear();
    const count = await this.prisma.application.count();
    let seq = 100 + count + 1;
    while (true) {
      const code = `ADM-${year}-${String(seq).padStart(6, '0')}`;
      const exists = await this.prisma.application.findUnique({ where: { applicationNumber: code } });
      if (!exists) return code;
      seq++;
    }
  }

  private async generateStudentCode(): Promise<string> {
    const year = new Date().getFullYear();
    const count = await this.prisma.student.count();
    let seq = count + 1;
    while (true) {
      const code = `MAFED/${year}/${String(seq).padStart(4, '0')}`;
      const exists = await this.prisma.student.findUnique({ where: { studentCode: code } });
      if (!exists) return code;
      seq++;
    }
  }

  private async generateReceiptNumber(): Promise<string> {
    const year = new Date().getFullYear();
    const count = await this.prisma.receipt.count();
    let seq = 100 + count + 1;
    while (true) {
      const code = `RCT-${year}-${String(seq).padStart(6, '0')}`;
      const exists = await this.prisma.receipt.findUnique({ where: { receiptNumber: code } });
      if (!exists) return code;
      seq++;
    }
  }

  private async ensureUniqueUsername(baseName: string): Promise<string> {
    const base = baseName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .join('.');
    const clean = base.length >= 3 ? base : `student.${randomBytes(3).toString('hex')}`;
    let candidate = clean.slice(0, 50);
    let idx = 1;
    while (await this.prisma.userAccount.findUnique({ where: { username: candidate } })) {
      candidate = `${clean.slice(0, 42)}.${idx++}`;
    }
    return candidate;
  }

  private mapApplicationRow(row: any) {
    const personal = (row.personalInfoJson as Record<string, any> | null) || {};
    const parent = (row.parentContactJson as Record<string, any> | null) || {};
    const payment = (row.paymentInfoJson as Record<string, any> | null) || {};
    return {
      id: row.id,
      applicationNumber: row.applicationNumber,
      studentName: row.studentName || personal.fullName || '',
      email: row.applicantEmail || personal.email || '',
      phone: row.applicantPhone || personal.phone || '',
      gender: personal.gender || '',
      dateOfBirth: personal.dateOfBirth || '',
      address: personal.address || '',
      admissionCycle: row.admissionCycle || row.campaign?.name || '',
      pathway: row.pathway,
      gradeLevel: row.gradeLevel || `Grade ${row.personalInfoJson?.gradeNumber ?? ''}`,
      streamName: row.streamName || '',
      previousSchool: row.previousSchool || '',
      academicAverage: row.academicAverage ? Number(row.academicAverage) : null,
      status: row.status,
      financeStatus: row.financeStatus || 'Pending',
      registrarStatus: row.registrarStatus || 'NotReady',
      admissionNotes: row.admissionNotes || null,
      rejectionReason: row.rejectionReason || null,
      correctionReason: row.correctionReason || null,
      enrolledStudentId: row.enrolledStudentId || null,
      submittedAt: row.submittedAt || row.createdAt,
      updatedAt: row.updatedAt,
      personalInfo: personal,
      parentContact: parent,
      paymentInfo: payment,
      subjectMarks: (row.subjectMarks || []).map((m: any) => ({
        id: m.id,
        subjectName: m.subjectName,
        marks: Number(m.marks),
        maxMarks: m.maxMarks ? Number(m.maxMarks) : 100,
        semester: m.semester,
      })),
      documents: (row.applicationDocuments || []).map((d: any) => ({
        id: d.id,
        requirementCode: d.docRequirementCode,
        verificationStatus: d.verificationStatus,
        filename: d.documentFile?.originalFilename || '',
        mimeType: d.documentFile?.mimeType || '',
        byteSize: d.documentFile ? Number(d.documentFile.byteSize) : 0,
      })),
      timeline: (row.statusHistory || []).map((h: any) => ({
        id: h.id,
        fromStatus: h.fromStatus,
        toStatus: h.toStatus,
        reason: h.reason,
        createdAt: h.createdAt,
      })),
    };
  }

  async submitApplication(
    body: any,
    caller: { userId?: string; ipAddress?: string; userAgent?: string },
  ) {
    const studentName = String(body.studentName || body.applicantFullName || '').trim();
    const applicantEmail = String(body.email || body.applicantEmail || '').trim().toLowerCase();
    const applicantPhone = String(body.phone || body.applicantPhone || '').trim();
    const gradeLevel = String(body.gradeLevel || body.targetGrade || '').trim();
    const pathway = body.pathway === 'Transfer' ? 'Transfer' : 'New';
    const admissionCycle = String(body.admissionCycle || '2026/2027').trim();

    if (!studentName || studentName.length < 3) {
      throw Errors.validation('Full student name is required.');
    }
    if (!applicantEmail || !applicantEmail.includes('@')) {
      throw Errors.validation('Valid applicant email address is required.');
    }
    if (!gradeLevel) {
      throw Errors.validation('Target grade level is required.');
    }

    const rawMarks = Array.isArray(body.subjectMarks) ? body.subjectMarks : [];
    const validMarks = rawMarks
      .filter((m: any) => m?.subjectName && m?.marks !== undefined && m?.marks !== '')
      .map((m: any) => ({
        subjectName: String(m.subjectName).trim(),
        marks: Number(m.marks),
        maxMarks: Number(m.maxMarks || 100),
        semester: String(m.semester || 'Official Transcript'),
      }));

    if (validMarks.length === 0) {
      throw Errors.validation(
        'Students must manually enter at least one subject mark for admission review.',
      );
    }

    const duplicate = await this.prisma.application.findFirst({
      where: {
        applicantEmail: { equals: applicantEmail, mode: 'insensitive' },
        admissionCycle,
        status: { notIn: ['Rejected', 'Withdrawn'] },
      },
      select: { applicationNumber: true, status: true },
    });

    if (duplicate) {
      throw Errors.conflict(
        `An active application (${duplicate.applicationNumber}) already exists for '${applicantEmail}' in cycle ${admissionCycle}. Please track your existing application instead of submitting a duplicate.`,
        'DUPLICATE_APPLICATION_IN_CYCLE',
      );
    }

    const { campaign } = await this.ensureActiveCampaignAndYear();
    const grade = await this.resolveGradeByLevel(gradeLevel);
    const stream = await this.resolveStreamByName(body.streamName || body.stream);
    const applicationNumber = await this.generateApplicationNumber();

    const avg =
      validMarks.length > 0
        ? validMarks.reduce((sum: number, m: { marks: number }) => sum + m.marks, 0) /
          validMarks.length
        : null;

    const parts = studentName.split(/\s+/);
    const firstName = parts[0] || studentName;
    const lastName = parts.slice(1).join(' ') || 'Applicant';

    const documentName = String(
      body.documentFileName || body.ministryDocumentName || 'ministry_document.pdf',
    );
    const docHash = createHash('sha256')
      .update(`${applicationNumber}:${applicantEmail}:${documentName}:${Date.now()}`)
      .digest('hex');

    const created = await this.prisma.$transaction(async (tx) => {
      const person = await tx.person.create({
        data: {
          firstName,
          middleName: String(body.middleName || ''),
          lastName,
          gender: String(body.gender || 'UNSPECIFIED'),
          primaryPhone: applicantPhone || '',
          primaryEmail: applicantEmail,
          homeAddress: body.address ? String(body.address) : null,
        },
      });

      const docFile = await tx.documentFile.create({
        data: {
          storageKey: `admissions/${applicationNumber}/${docHash.slice(0, 16)}_${documentName.replace(/[^a-zA-Z0-9._-]/g, '_')}`,
          originalFilename: documentName.slice(0, 255),
          mimeType: String(body.documentMimeType || 'application/pdf').slice(0, 100),
          byteSize: BigInt(Number(body.documentSize || 1024)),
          sha256Hex: docHash,
          scanStatus: 'Clean',
          uploadedByUserId: caller.userId || person.id,
        },
      });

      const app = await tx.application.create({
        data: {
          applicationNumber,
          campaignId: campaign.id,
          applicantPersonId: person.id,
          submittedByUserId: caller.userId || person.id,
          pathway,
          targetGradeId: grade.id,
          targetStreamId: stream?.id ?? null,
          status: 'Submitted',
          studentName,
          applicantEmail,
          applicantPhone: applicantPhone || null,
          admissionCycle,
          gradeLevel,
          streamName: stream?.name || (body.streamName ? String(body.streamName) : null),
          personalInfoJson: {
            fullName: studentName,
            email: applicantEmail,
            phone: applicantPhone,
            gender: body.gender || '',
            dateOfBirth: body.dateOfBirth || '',
            address: body.address || '',
            nationality: body.nationality || 'Ethiopian',
          },
          parentContactJson: body.parentContact || {
            guardianName: body.guardianName || '',
            guardianPhone: body.guardianPhone || '',
            guardianEmail: body.guardianEmail || '',
            relationship: body.relationship || 'Parent',
          },
          paymentInfoJson: body.paymentInfo || {
            method: body.paymentMethod || 'telebirr',
            reference: body.paymentReference || '',
            amountEtb: Number(body.applicationFeeAmount || 500),
            payerName: body.payerName || studentName,
          },
          previousSchool: body.previousSchool ? String(body.previousSchool) : null,
          academicAverage: avg !== null ? new Prisma.Decimal(avg.toFixed(2)) : null,
          financeStatus: 'Pending',
          registrarStatus: 'NotReady',
          submittedAt: new Date(),
        },
      });

      await tx.applicationDocument.create({
        data: {
          applicationId: app.id,
          docRequirementCode: 'MinistryTranscript',
          documentFileId: docFile.id,
          verificationStatus: 'Pending',
        },
      });

      await tx.applicationSubjectMark.createMany({
        data: validMarks.map((m: any) => ({
          applicationId: app.id,
          subjectName: m.subjectName.slice(0, 120),
          marks: new Prisma.Decimal(m.marks.toFixed(2)),
          maxMarks: new Prisma.Decimal(m.maxMarks.toFixed(2)),
          semester: m.semester.slice(0, 20),
        })),
      });

      await tx.applicationStatusHistory.create({
        data: {
          applicationId: app.id,
          fromStatus: null,
          toStatus: 'Submitted',
          actorUserId: caller.userId || null,
          reason: 'Application submitted via admission portal with Ministry document and manual subject marks.',
        },
      });

      await this.audit.log(
        {
          entityType: 'Application',
          entityId: app.id,
          eventCategory: 'Admissions',
          action: 'APPLICATION_SUBMITTED',
          actorUserId: caller.userId,
          ipAddress: caller.ipAddress,
          userAgent: caller.userAgent,
          afterState: {
            applicationNumber,
            applicantEmail,
            gradeLevel,
            pathway,
            marksCount: validMarks.length,
          },
        },
        tx,
      );

      return tx.application.findUnique({
        where: { id: app.id },
        include: {
          campaign: true,
          subjectMarks: true,
          applicationDocuments: { include: { documentFile: true } },
          statusHistory: { orderBy: { createdAt: 'asc' } },
        },
      });
    });

    const mailResult = await this.mailer.sendApplicationConfirmation({
      toEmail: applicantEmail,
      studentName,
      applicationNumber,
      gradeLevel,
      admissionCycle,
    });

    return {
      success: true,
      emailSent: mailResult.sent,
      emailStatus: mailResult.status,
      data: this.mapApplicationRow(created),
    };
  }

  async trackByApplicationNumber(searchCode: string) {
    const clean = searchCode.trim();
    if (!clean) {
      throw Errors.validation('Application ID or reference number is required.');
    }

    const found = await this.prisma.application.findFirst({
      where: {
        OR: [
          { applicationNumber: { equals: clean, mode: 'insensitive' } },
          { applicantEmail: { equals: clean, mode: 'insensitive' } },
        ],
      },
      orderBy: { createdAt: 'desc' },
      include: {
        campaign: true,
        subjectMarks: true,
        applicationDocuments: { include: { documentFile: true } },
        statusHistory: { orderBy: { createdAt: 'asc' } },
      },
    });

    if (!found) {
      throw Errors.notFound(`No application record matching '${clean}' was found.`);
    }

    return {
      success: true,
      data: this.mapApplicationRow(found),
    };
  }

  async listApplications(filters?: { status?: string; search?: string }) {
    const where: Prisma.ApplicationWhereInput = {};
    if (filters?.status && filters.status !== 'ALL') {
      where.status = filters.status;
    }
    if (filters?.search?.trim()) {
      const q = filters.search.trim();
      where.OR = [
        { applicationNumber: { contains: q, mode: 'insensitive' } },
        { studentName: { contains: q, mode: 'insensitive' } },
        { applicantEmail: { contains: q, mode: 'insensitive' } },
      ];
    }

    const rows = await this.prisma.application.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        campaign: true,
        subjectMarks: true,
        applicationDocuments: { include: { documentFile: true } },
        statusHistory: { orderBy: { createdAt: 'asc' } },
      },
    });

    return {
      success: true,
      total: rows.length,
      data: rows.map((r) => this.mapApplicationRow(r)),
    };
  }

  async updateApplicationWorkflow(
    idOrCode: string,
    body: {
      action: string;
      notes?: string;
      correctionNotes?: string;
      reason?: string;
      updatedData?: Record<string, any>;
    },
    caller: { userId?: string; actorCode?: string; ipAddress?: string },
  ) {
    const app = await this.prisma.application.findFirst({
      where: {
        OR: [
          { applicationNumber: { equals: idOrCode, mode: 'insensitive' } },
          ...(idOrCode.length === 36 ? [{ id: idOrCode }] : []),
        ],
      },
      include: {
        applicationDocuments: true,
        subjectMarks: true,
      },
    });
    if (!app) {
      throw Errors.notFound(`Application '${idOrCode}' not found.`);
    }

    const action = (body.action || '').toUpperCase();

    if (action === 'RESUBMIT') {
      if (app.status !== 'NeedsCorrection') {
        throw Errors.illegalState(
          'Documents and details can only be replaced when the Admission Office requests corrections.',
          'CORRECTION_NOT_REQUESTED',
        );
      }

      const upd = body.updatedData || {};
      const updated = await this.prisma.$transaction(async (tx) => {
        if (Array.isArray(upd.subjectMarks) && upd.subjectMarks.length > 0) {
          await tx.applicationSubjectMark.deleteMany({ where: { applicationId: app.id } });
          await tx.applicationSubjectMark.createMany({
            data: upd.subjectMarks.map((m: any) => ({
              applicationId: app.id,
              subjectName: String(m.subjectName).slice(0, 120),
              marks: new Prisma.Decimal(Number(m.marks).toFixed(2)),
              maxMarks: new Prisma.Decimal(Number(m.maxMarks || 100).toFixed(2)),
              semester: String(m.semester || 'Official Transcript').slice(0, 20),
            })),
          });
        }

        const updatedApp = await tx.application.update({
          where: { id: app.id },
          data: {
            status: 'Submitted',
            correctionReason: null,
            ...(upd.studentName ? { studentName: String(upd.studentName) } : {}),
            ...(upd.previousSchool ? { previousSchool: String(upd.previousSchool) } : {}),
            ...(upd.paymentInfo ? { paymentInfoJson: upd.paymentInfo } : {}),
          },
          include: {
            campaign: true,
            subjectMarks: true,
            applicationDocuments: { include: { documentFile: true } },
            statusHistory: { orderBy: { createdAt: 'asc' } },
          },
        });

        await tx.applicationStatusHistory.create({
          data: {
            applicationId: app.id,
            fromStatus: app.status,
            toStatus: 'Submitted',
            actorUserId: caller.userId || null,
            reason: 'Applicant submitted requested corrections for re-verification.',
          },
        });

        await this.audit.log(
          {
            entityType: 'Application',
            entityId: app.id,
            eventCategory: 'Admissions',
            action: 'APPLICATION_CORRECTIONS_RESUBMITTED',
            actorUserId: caller.userId,
            ipAddress: caller.ipAddress,
          },
          tx,
        );
        return updatedApp;
      });

      return { success: true, data: this.mapApplicationRow(updated) };
    }

    if (!caller.actorCode || ![ActorCode.ACT_05, ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02].includes(caller.actorCode as ActorCode)) {
      throw Errors.forbidden('Admissions officer authorization required.', 'ACTOR_FORBIDDEN');
    }

    if (action === 'APPROVE') {
      const updated = await this.prisma.$transaction(async (tx) => {
        await tx.applicationDocument.updateMany({
          where: { applicationId: app.id },
          data: { verificationStatus: 'Verified' },
        });
        await tx.admissionDecision.create({
          data: {
            applicationId: app.id,
            decidedByUserId: caller.userId!,
            outcome: 'Accepted',
            reason: body.notes || 'Marks and Ministry document verified by Admission Office.',
          },
        });
        const nextApp = await tx.application.update({
          where: { id: app.id },
          data: {
            status: 'ApprovedByAdmissions',
            financeStatus: 'Pending',
            admissionNotes: body.notes || null,
            rejectionReason: null,
            correctionReason: null,
          },
          include: {
            campaign: true,
            subjectMarks: true,
            applicationDocuments: { include: { documentFile: true } },
            statusHistory: { orderBy: { createdAt: 'asc' } },
          },
        });
        await tx.applicationStatusHistory.create({
          data: {
            applicationId: app.id,
            fromStatus: app.status,
            toStatus: 'ApprovedByAdmissions',
            actorUserId: caller.userId!,
            reason: body.notes || 'Approved by Admission Office and routed to Finance.',
          },
        });
        await this.audit.log(
          {
            entityType: 'Application',
            entityId: app.id,
            eventCategory: 'Admissions',
            action: 'APPLICATION_APPROVED_BY_ADMISSIONS',
            actorUserId: caller.userId,
            actorCode: caller.actorCode,
            ipAddress: caller.ipAddress,
            beforeState: { status: app.status },
            afterState: { status: 'ApprovedByAdmissions' },
          },
          tx,
        );
        return nextApp;
      });

      if (updated.applicantEmail) {
        await this.mailer.sendStatusUpdateEmail({
          toEmail: updated.applicantEmail,
          studentName: updated.studentName || 'Applicant',
          applicationNumber: updated.applicationNumber,
          status: 'Approved by Admissions — Awaiting Finance Verification',
          notes: body.notes,
        });
      }

      return { success: true, data: this.mapApplicationRow(updated) };
    }

    if (action === 'REQUEST_CORRECTION') {
      const correctionReason = String(body.correctionNotes || body.reason || '').trim();
      if (correctionReason.length < 5) {
        throw Errors.validation('Detailed correction instructions are required.');
      }

      const updated = await this.prisma.$transaction(async (tx) => {
        const nextApp = await tx.application.update({
          where: { id: app.id },
          data: {
            status: 'NeedsCorrection',
            correctionReason,
          },
          include: {
            campaign: true,
            subjectMarks: true,
            applicationDocuments: { include: { documentFile: true } },
            statusHistory: { orderBy: { createdAt: 'asc' } },
          },
        });
        await tx.applicationStatusHistory.create({
          data: {
            applicationId: app.id,
            fromStatus: app.status,
            toStatus: 'NeedsCorrection',
            actorUserId: caller.userId!,
            reason: correctionReason,
          },
        });
        await this.audit.log(
          {
            entityType: 'Application',
            entityId: app.id,
            eventCategory: 'Admissions',
            action: 'APPLICATION_CORRECTION_REQUESTED',
            actorUserId: caller.userId,
            actorCode: caller.actorCode,
            reason: correctionReason,
          },
          tx,
        );
        return nextApp;
      });

      if (updated.applicantEmail) {
        await this.mailer.sendStatusUpdateEmail({
          toEmail: updated.applicantEmail,
          studentName: updated.studentName || 'Applicant',
          applicationNumber: updated.applicationNumber,
          status: 'Correction Requested',
          notes: correctionReason,
        });
      }

      return { success: true, data: this.mapApplicationRow(updated) };
    }

    if (action === 'REJECT') {
      const rejectionReason = String(body.reason || '').trim();
      if (rejectionReason.length < 5) {
        throw Errors.validation('Mandatory Rule UAT-01: Rejection reason must be provided.');
      }

      const updated = await this.prisma.$transaction(async (tx) => {
        await tx.admissionDecision.create({
          data: {
            applicationId: app.id,
            decidedByUserId: caller.userId!,
            outcome: 'Rejected',
            reason: rejectionReason,
          },
        });
        const nextApp = await tx.application.update({
          where: { id: app.id },
          data: {
            status: 'Rejected',
            rejectionReason,
          },
          include: {
            campaign: true,
            subjectMarks: true,
            applicationDocuments: { include: { documentFile: true } },
            statusHistory: { orderBy: { createdAt: 'asc' } },
          },
        });
        await tx.applicationStatusHistory.create({
          data: {
            applicationId: app.id,
            fromStatus: app.status,
            toStatus: 'Rejected',
            actorUserId: caller.userId!,
            reason: rejectionReason,
          },
        });
        await this.audit.log(
          {
            entityType: 'Application',
            entityId: app.id,
            eventCategory: 'Admissions',
            action: 'APPLICATION_REJECTED',
            actorUserId: caller.userId,
            actorCode: caller.actorCode,
            reason: rejectionReason,
          },
          tx,
        );
        return nextApp;
      });

      if (updated.applicantEmail) {
        await this.mailer.sendStatusUpdateEmail({
          toEmail: updated.applicantEmail,
          studentName: updated.studentName || 'Applicant',
          applicationNumber: updated.applicationNumber,
          status: 'Rejected',
          notes: rejectionReason,
        });
      }

      return { success: true, data: this.mapApplicationRow(updated) };
    }

    throw Errors.validation(`Unsupported application action '${action}'.`);
  }

  async listFinanceApplications() {
    const [applications, payments] = await Promise.all([
      this.prisma.application.findMany({
        where: {
          status: { in: ['ApprovedByAdmissions', 'FinancePending', 'PaymentVerified', 'Enrolled'] },
        },
        orderBy: { updatedAt: 'desc' },
        include: { campaign: true, subjectMarks: true, applicationDocuments: { include: { documentFile: true } }, statusHistory: true },
      }),
      this.prisma.payment.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: { receipt: true },
      }),
    ]);

    return {
      success: true,
      data: applications.map((a) => this.mapApplicationRow(a)),
      payments: payments.map((p) => ({
        id: p.id,
        applicationId: p.applicationId,
        studentId: p.studentId,
        provider: p.provider,
        providerReference: p.providerReference,
        amount: Number(p.amount),
        status: p.status,
        receiptNumber: p.receipt?.receiptNumber ?? null,
        issuedToName: p.receipt?.issuedToName ?? null,
        createdAt: p.createdAt,
      })),
    };
  }

  async verifyAdmissionPayment(
    body: { applicationNumber?: string; applicationId?: string; provider?: string; providerReference?: string; amount?: number },
    caller: { userId: string; actorCode: string; ipAddress?: string },
  ) {
    const key = body.applicationNumber || body.applicationId;
    if (!key) throw Errors.validation('applicationNumber or applicationId is required.');

    const app = await this.prisma.application.findFirst({
      where: {
        OR: [
          { applicationNumber: { equals: key, mode: 'insensitive' } },
          ...(key.length === 36 ? [{ id: key }] : []),
        ],
      },
    });
    if (!app) throw Errors.notFound('Application not found.');
    if (!['ApprovedByAdmissions', 'FinancePending'].includes(app.status)) {
      throw Errors.illegalState(
        `Application must be approved by Admissions before payment verification (current: '${app.status}').`,
      );
    }

    const paymentInfo = (app.paymentInfoJson as Record<string, any> | null) || {};
    const provider = String(body.provider || paymentInfo.method || 'telebirr').toLowerCase();
    const providerReference = String(
      body.providerReference || paymentInfo.reference || `FIN-${app.applicationNumber}-${Date.now()}`,
    ).trim();
    const amountEtb = Number(body.amount || paymentInfo.amountEtb || 500);
    if (!Number.isFinite(amountEtb) || amountEtb <= 0) {
      throw Errors.validation('Verified payment amount must be greater than zero.');
    }

    const duplicateRef = await this.prisma.payment.findUnique({
      where: { ic_07_unique_provider_ref: { provider, providerReference } },
    });
    if (duplicateRef) {
      throw Errors.conflict(
        `Duplicate payment reference '${providerReference}' for provider '${provider}' (IC-07).`,
        'DUPLICATE_PAYMENT_REFERENCE',
      );
    }

    const receiptNumber = await this.generateReceiptNumber();
    const issuedTo = app.studentName || paymentInfo.payerName || 'Applicant';

    const result = await this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.create({
        data: {
          applicationId: app.id,
          provider,
          providerReference,
          amount: new Prisma.Decimal(amountEtb.toFixed(2)),
          currency: 'ETB',
          status: 'Receipted',
          verifiedByUserId: caller.userId,
        },
      });

      await tx.paymentEvent.create({
        data: {
          paymentId: payment.id,
          fromStatus: 'Confirmed',
          toStatus: 'Receipted',
          actorUserId: caller.userId,
          metadataJson: { receiptNumber, applicationNumber: app.applicationNumber },
        },
      });

      const receipt = await tx.receipt.create({
        data: {
          receiptNumber,
          paymentId: payment.id,
          issuedToName: issuedTo.slice(0, 160),
          amountEtb: new Prisma.Decimal(amountEtb.toFixed(2)),
          coveredPeriodsJson: ['AdmissionRegistrationFee'],
        },
      });

      const updatedApp = await tx.application.update({
        where: { id: app.id },
        data: {
          status: 'PaymentVerified',
          financeStatus: 'Verified',
          financeVerifiedBy: caller.userId,
          financeVerifiedAt: new Date(),
          registrarStatus: 'ReadyForEnrollment',
          paymentInfoJson: {
            ...paymentInfo,
            method: provider,
            reference: providerReference,
            amountEtb,
            receiptNumber,
          },
        },
        include: {
          campaign: true,
          subjectMarks: true,
          applicationDocuments: { include: { documentFile: true } },
          statusHistory: { orderBy: { createdAt: 'asc' } },
        },
      });

      await tx.applicationStatusHistory.create({
        data: {
          applicationId: app.id,
          fromStatus: app.status,
          toStatus: 'PaymentVerified',
          actorUserId: caller.userId,
          reason: `Payment verified (${providerReference}); receipt ${receiptNumber} issued.`,
        },
      });

      await this.audit.log(
        {
          entityType: 'Payment',
          entityId: payment.id,
          eventCategory: 'Finance',
          action: 'ADMISSION_PAYMENT_VERIFIED',
          actorUserId: caller.userId,
          actorCode: caller.actorCode,
          ipAddress: caller.ipAddress,
          afterState: {
            applicationNumber: app.applicationNumber,
            receiptNumber,
            amountEtb,
            provider,
            providerReference,
          },
        },
        tx,
      );

      return { payment, receipt, application: updatedApp };
    });

    if (app.applicantEmail) {
      await this.mailer.sendStatusUpdateEmail({
        toEmail: app.applicantEmail,
        studentName: app.studentName || 'Applicant',
        applicationNumber: app.applicationNumber,
        status: 'Payment Verified — Forwarded to Registrar',
        notes: `Official ETB receipt issued: ${receiptNumber}`,
      });
    }

    return {
      success: true,
      receiptNumber,
      data: this.mapApplicationRow(result.application),
    };
  }

  async listRegistrarQueue() {
    const { year } = await this.ensureActiveCampaignAndYear();
    const [readyApps, enrolledStudents, grades, sections, streams] = await Promise.all([
      this.prisma.application.findMany({
        where: { status: { in: ['PaymentVerified', 'Enrolled'] } },
        orderBy: { updatedAt: 'desc' },
        include: { subjectMarks: true, statusHistory: true },
      }),
      this.prisma.student.findMany({
        orderBy: { createdAt: 'desc' },
        take: 150,
        include: {
          person: {
            include: {
              userAccount: { select: { id: true, username: true, email: true, status: true, activatedAt: true } },
            },
          },
          enrollments: { orderBy: { enrolledAt: 'desc' }, take: 1 },
        },
      }),
      this.prisma.grade.findMany({ orderBy: { gradeNumber: 'asc' } }),
      this.prisma.section.findMany({ where: { academicYearId: year.id }, orderBy: { name: 'asc' } }),
      this.prisma.stream.findMany({ orderBy: { name: 'asc' } }),
    ]);

    const gradeMap = new Map(grades.map((g) => [g.id, g.name]));
    const sectionMap = new Map(sections.map((s) => [s.id, s.name]));
    const streamMap = new Map(streams.map((s) => [s.id, s.name]));

    return {
      success: true,
      currentAcademicYear: year,
      grades,
      sections,
      streams,
      readyApplications: readyApps.map((a) => this.mapApplicationRow(a)),
      students: enrolledStudents.map((s) => {
        const enr = s.enrollments[0];
        return {
          id: s.id,
          studentCode: s.studentCode,
          fullName: `${s.person.firstName} ${s.person.lastName}`.trim(),
          email: s.person.userAccount?.email || s.person.primaryEmail,
          phone: s.person.primaryPhone,
          username: s.person.userAccount?.username || null,
          accountStatus: s.person.userAccount?.status || 'NoAccount',
          activatedAt: s.person.userAccount?.activatedAt || null,
          lifecycleStatus: s.currentLifecycleStatus,
          gradeName: enr ? gradeMap.get(enr.gradeId) || '' : '',
          sectionName: enr?.sectionId ? sectionMap.get(enr.sectionId) || 'Unassigned' : 'Unassigned',
          streamName: enr?.streamId ? streamMap.get(enr.streamId) || '' : '',
          firstEnrolledAt: s.firstEnrolledAt,
        };
      }),
    };
  }

  async confirmApplicantEnrollment(
    body: { applicationNumber?: string; applicationId?: string; sectionId?: string },
    caller: { userId: string; actorCode: string; ipAddress?: string },
  ) {
    const key = body.applicationNumber || body.applicationId;
    if (!key) throw Errors.validation('applicationNumber or applicationId is required.');

    const app = await this.prisma.application.findFirst({
      where: {
        OR: [
          { applicationNumber: { equals: key, mode: 'insensitive' } },
          ...(key.length === 36 ? [{ id: key }] : []),
        ],
      },
      include: { subjectMarks: true },
    });
    if (!app) throw Errors.notFound('Application not found.');
    if (app.status !== 'PaymentVerified') {
      throw Errors.illegalState(
        `Application must have Finance payment verification before official enrollment (current: '${app.status}').`,
      );
    }

    const { year } = await this.ensureActiveCampaignAndYear();
    const studentRole = await this.prisma.role.findUnique({ where: { code: ActorCode.ACT_11 } });
    if (!studentRole) throw Errors.notFound('Student role ACT-11 missing.');

    const studentName = app.studentName || 'Student';
    const username = await this.ensureUniqueUsername(studentName);
    const studentCode = await this.generateStudentCode();
    const email = (app.applicantEmail || `${username}@students.mafed.edu.et`).toLowerCase();
    const { rawToken, tokenHash, expiresAt } = this.accountService.generateSecureToken(72);
    const unactivatedSentinel = `$pending_activation$${randomBytes(24).toString('hex')}`;

    const totalMarks = app.subjectMarks.reduce((s, m) => s + Number(m.marks), 0);
    const averageMarks =
      app.subjectMarks.length > 0 ? totalMarks / app.subjectMarks.length : 0;

    const created = await this.prisma.$transaction(async (tx) => {
      const student = await tx.student.create({
        data: {
          personId: app.applicantPersonId,
          studentCode,
          enrolledByUserId: caller.userId,
          currentLifecycleStatus: 'Active',
        },
      });

      const enrollment = await tx.studentEnrollment.create({
        data: {
          studentId: student.id,
          academicYearId: year.id,
          gradeId: app.targetGradeId,
          streamId: app.targetStreamId,
          sectionId: body.sectionId || null,
          pathway: app.pathway,
          status: 'Active',
        },
      });

      if (app.subjectMarks.length > 0) {
        await tx.studentAcademicRecord.create({
          data: {
            studentId: student.id,
            academicYear: year.name,
            grade: app.gradeLevel || 'Grade 9',
            semester: 'Admission Baseline',
            subjectsJson: app.subjectMarks.map((m) => ({
              subjectName: m.subjectName,
              marks: Number(m.marks),
              maxMarks: m.maxMarks ? Number(m.maxMarks) : 100,
            })),
            totalMarks: new Prisma.Decimal(totalMarks.toFixed(2)),
            averageMarks: new Prisma.Decimal(averageMarks.toFixed(2)),
            verified: true,
            verifiedBy: caller.userId,
          },
        });
      }

      const userAccount = await tx.userAccount.create({
        data: {
          personId: app.applicantPersonId,
          username,
          email,
          phone: app.applicantPhone,
          passwordHash: unactivatedSentinel,
          status: 'PendingActivation',
          mustChangePassword: true,
          createdByUserId: caller.userId,
        },
      });

      await tx.userRole.create({
        data: {
          userId: userAccount.id,
          roleId: studentRole.id,
          assignedByUserId: caller.userId,
        },
      });

      await tx.activationToken.create({
        data: {
          userId: userAccount.id,
          purpose: 'Activation',
          tokenHash,
          channel: 'Email',
          expiresAt,
        },
      });

      await tx.registrationAudit.create({
        data: {
          studentId: student.id,
          registeredById: caller.userId,
          method: 'AdmissionEnrollment',
          applicationId: app.id,
          detailsJson: {
            applicationNumber: app.applicationNumber,
            studentCode,
            username,
          },
        },
      });

      await tx.application.update({
        where: { id: app.id },
        data: {
          status: 'Enrolled',
          registrarStatus: 'Enrolled',
          enrolledStudentId: student.id,
        },
      });

      await tx.applicationStatusHistory.create({
        data: {
          applicationId: app.id,
          fromStatus: app.status,
          toStatus: 'Enrolled',
          actorUserId: caller.userId,
          reason: `Enrolled officially by Registrar as ${studentCode}. Activation link dispatched to ${email}.`,
        },
      });

      await this.audit.log(
        {
          entityType: 'Student',
          entityId: student.id,
          eventCategory: 'Enrollment',
          action: 'STUDENT_ENROLLED_FROM_APPLICATION',
          actorUserId: caller.userId,
          actorCode: caller.actorCode,
          ipAddress: caller.ipAddress,
          afterState: {
            studentCode,
            username,
            email,
            applicationNumber: app.applicationNumber,
          },
        },
        tx,
      );

      return { student, enrollment, userAccount };
    });

    const mailResult = await this.mailer.sendStudentActivationEmail({
      toEmail: email,
      studentName,
      studentCode,
      username,
      activationToken: rawToken,
      expiresAt,
    });

    return {
      success: true,
      emailSent: mailResult.sent,
      emailStatus: mailResult.status,
      emailError: mailResult.error,
      data: {
        studentId: created.student.id,
        studentCode,
        username,
        email,
        fullName: studentName,
        accountStatus: 'PendingActivation',
      },
    };
  }

  async directRegisterStudent(
    body: {
      fullName: string;
      email: string;
      phone?: string;
      gender?: string;
      gradeLevel: string;
      streamName?: string;
      pathway?: string;
      subjectMarks?: Array<{ subjectName: string; marks: number; maxMarks?: number }>;
    },
    caller: { userId: string; actorCode: string; ipAddress?: string },
  ) {
    const fullName = String(body.fullName || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const gradeLevel = String(body.gradeLevel || '').trim();
    if (fullName.length < 3) throw Errors.validation('Student full name is required.');
    if (!email.includes('@')) throw Errors.validation('Valid student email is required.');
    if (!gradeLevel) throw Errors.validation('Target grade is required.');

    const existingUser = await this.prisma.userAccount.findFirst({
      where: {
        OR: [
          { email: { equals: email, mode: 'insensitive' } },
          { person: { primaryEmail: { equals: email, mode: 'insensitive' } } },
        ],
      },
    });
    if (existingUser) {
      throw Errors.conflict(`An account already exists for email '${email}'.`);
    }

    const { year } = await this.ensureActiveCampaignAndYear();
    const grade = await this.resolveGradeByLevel(gradeLevel);
    const stream = await this.resolveStreamByName(body.streamName);
    const studentRole = await this.prisma.role.findUnique({ where: { code: ActorCode.ACT_11 } });
    if (!studentRole) throw Errors.notFound('Student role ACT-11 missing.');

    const studentCode = await this.generateStudentCode();
    const username = await this.ensureUniqueUsername(fullName);
    const { rawToken, tokenHash, expiresAt } = this.accountService.generateSecureToken(72);
    const unactivatedSentinel = `$pending_activation$${randomBytes(24).toString('hex')}`;

    const parts = fullName.split(/\s+/);
    const firstName = parts[0] || fullName;
    const lastName = parts.slice(1).join(' ') || 'Student';
    const marks = Array.isArray(body.subjectMarks) ? body.subjectMarks : [];

    const created = await this.prisma.$transaction(async (tx) => {
      const person = await tx.person.create({
        data: {
          firstName,
          middleName: '',
          lastName,
          gender: String(body.gender || 'UNSPECIFIED'),
          primaryPhone: body.phone?.trim() || '',
          primaryEmail: email,
        },
      });

      const student = await tx.student.create({
        data: {
          personId: person.id,
          studentCode,
          enrolledByUserId: caller.userId,
          currentLifecycleStatus: 'Active',
        },
      });

      await tx.studentEnrollment.create({
        data: {
          studentId: student.id,
          academicYearId: year.id,
          gradeId: grade.id,
          streamId: stream?.id ?? null,
          pathway: body.pathway === 'Transfer' ? 'Transfer' : 'New',
          status: 'Active',
        },
      });

      if (marks.length > 0) {
        const total = marks.reduce((s, m) => s + Number(m.marks), 0);
        await tx.studentAcademicRecord.create({
          data: {
            studentId: student.id,
            academicYear: year.name,
            grade: grade.name,
            semester: 'Admission Baseline',
            subjectsJson: marks,
            totalMarks: new Prisma.Decimal(total.toFixed(2)),
            averageMarks: new Prisma.Decimal((total / marks.length).toFixed(2)),
            verified: true,
            verifiedBy: caller.userId,
          },
        });
      }

      const account = await tx.userAccount.create({
        data: {
          personId: person.id,
          username,
          email,
          phone: body.phone?.trim() || null,
          passwordHash: unactivatedSentinel,
          status: 'PendingActivation',
          mustChangePassword: true,
          createdByUserId: caller.userId,
        },
      });

      await tx.userRole.create({
        data: { userId: account.id, roleId: studentRole.id, assignedByUserId: caller.userId },
      });

      await tx.activationToken.create({
        data: {
          userId: account.id,
          purpose: 'Activation',
          tokenHash,
          channel: 'Email',
          expiresAt,
        },
      });

      await tx.registrationAudit.create({
        data: {
          studentId: student.id,
          registeredById: caller.userId,
          method: 'DirectRegistration',
          detailsJson: { studentCode, username, email },
        },
      });

      await this.audit.log(
        {
          entityType: 'Student',
          entityId: student.id,
          eventCategory: 'Enrollment',
          action: 'STUDENT_DIRECT_REGISTERED',
          actorUserId: caller.userId,
          actorCode: caller.actorCode,
          ipAddress: caller.ipAddress,
          afterState: { studentCode, username, email },
        },
        tx,
      );

      return { student, account };
    });

    const mailResult = await this.mailer.sendStudentActivationEmail({
      toEmail: email,
      studentName: fullName,
      studentCode,
      username,
      activationToken: rawToken,
      expiresAt,
    });

    return {
      success: true,
      emailSent: mailResult.sent,
      emailStatus: mailResult.status,
      emailError: mailResult.error,
      data: {
        studentId: created.student.id,
        studentCode,
        username,
        email,
        fullName,
        accountStatus: 'PendingActivation',
      },
    };
  }

  async resendStudentActivation(
    identifier: string,
    caller: { userId: string; actorCode: string; ipAddress?: string; userAgent?: string },
  ) {
    const clean = identifier.trim();
    if (!clean) throw Errors.validation('Student identifier is required.');

    const student = await this.prisma.student.findFirst({
      where: {
        OR: [
          { studentCode: { equals: clean, mode: 'insensitive' } },
          { person: { primaryEmail: { equals: clean, mode: 'insensitive' } } },
          { person: { userAccount: { username: { equals: clean, mode: 'insensitive' } } } },
          ...(clean.length === 36 ? [{ id: clean }] : []),
        ],
      },
      include: {
        person: { include: { userAccount: true } },
      },
    });

    const user = student?.person?.userAccount;
    if (!student || !user) {
      throw Errors.notFound(`No enrolled student account found matching '${clean}'.`);
    }

    const toEmail = (user.email || student.person.primaryEmail || '').trim();
    if (!toEmail) {
      throw Errors.validation('Student account has no email address for activation delivery.');
    }

    const { rawToken, tokenHash, expiresAt } = this.accountService.generateSecureToken(48);
    await this.prisma.$transaction(async (tx) => {
      await tx.activationToken.updateMany({
        where: { userId: user.id, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      await tx.activationToken.create({
        data: {
          userId: user.id,
          purpose: user.status === 'PendingActivation' ? 'Activation' : 'Recovery',
          tokenHash,
          channel: 'Email',
          expiresAt,
        },
      });
      await this.audit.log(
        {
          entityType: 'Student',
          entityId: student.id,
          eventCategory: 'Enrollment',
          action: 'STUDENT_ACTIVATION_LINK_REISSUED',
          actorUserId: caller.userId,
          actorCode: caller.actorCode,
          ipAddress: caller.ipAddress,
        },
        tx,
      );
    });

    const fullName = `${student.person.firstName} ${student.person.lastName}`.trim();
    const mailResult = await this.mailer.sendStudentActivationEmail({
      toEmail,
      studentName: fullName,
      studentCode: student.studentCode,
      username: user.username,
      activationToken: rawToken,
      expiresAt,
    });

    return {
      success: true,
      emailSent: mailResult.sent,
      emailStatus: mailResult.status,
      emailError: mailResult.error,
      data: {
        studentId: student.id,
        studentCode: student.studentCode,
        username: user.username,
        recipientEmail: toEmail,
      },
    };
  }

  async getMyStudentProfile(session: SmisSession, requestedIdentifier?: string) {
    let student: any = null;

    if (session.actorCode === ActorCode.ACT_11) {
      // Strictly resolve by authenticated session personId — never by query/client storage
      student = await this.prisma.student.findUnique({
        where: { personId: session.personId },
        include: {
          person: true,
          enrollments: { orderBy: { enrolledAt: 'desc' }, take: 5 },
          academicRecords: { orderBy: { createdAt: 'desc' } },
        },
      });
    } else if (requestedIdentifier?.trim()) {
      const q = requestedIdentifier.trim();
      student = await this.prisma.student.findFirst({
        where: {
          OR: [
            { studentCode: { equals: q, mode: 'insensitive' } },
            { person: { userAccount: { username: { equals: q, mode: 'insensitive' } } } },
            ...(q.length === 36 ? [{ id: q }] : []),
          ],
        },
        include: {
          person: true,
          enrollments: { orderBy: { enrolledAt: 'desc' }, take: 5 },
          academicRecords: { orderBy: { createdAt: 'desc' } },
        },
      });
    }

    if (!student) {
      throw Errors.notFound('Student profile could not be resolved for the authenticated account.');
    }

    const enrollmentIds = student.enrollments.map((e: any) => e.id);
    const activeEnrollment = student.enrollments[0] ?? null;

    const [grades, sections, streams, years, attendanceRows, publishedResults, invoices, payments, idCards, announcements] =
      await Promise.all([
        this.prisma.grade.findMany(),
        this.prisma.section.findMany(),
        this.prisma.stream.findMany(),
        this.prisma.academicYear.findMany(),
        enrollmentIds.length > 0
          ? this.prisma.attendanceRecord.findMany({
              where: { studentEnrollmentId: { in: enrollmentIds } },
              orderBy: { attendanceDate: 'desc' },
              take: 60,
            })
          : [],
        enrollmentIds.length > 0
          ? this.prisma.publishedResult.findMany({
              where: { studentEnrollmentId: { in: enrollmentIds } },
              include: { resultPublication: true },
            })
          : [],
        enrollmentIds.length > 0
          ? this.prisma.invoice.findMany({
              where: { studentEnrollmentId: { in: enrollmentIds } },
              include: { monthlyObligations: true },
              orderBy: { issuedAt: 'desc' },
            })
          : [],
        this.prisma.payment.findMany({
          where: { studentId: student.id },
          include: { receipt: true },
          orderBy: { createdAt: 'desc' },
        }),
        this.prisma.digitalIdCard.findMany({
          where: { studentId: student.id, status: 'Active' },
          orderBy: { issuedAt: 'desc' },
          take: 1,
        }),
        this.prisma.announcement.findMany({
          where: { status: 'Published' },
          orderBy: { publishedAt: 'desc' },
          take: 10,
        }),
      ]);

    const gradeMap = new Map(grades.map((g) => [g.id, g.name]));
    const sectionMap = new Map(sections.map((s) => [s.id, s.name]));
    const streamMap = new Map(streams.map((s) => [s.id, s.name]));
    const yearMap = new Map(years.map((y) => [y.id, y.name]));

    const fullName = `${student.person.firstName} ${student.person.middleName ?? ''} ${student.person.lastName}`
      .replace(/\s+/g, ' ')
      .trim();
    const mappedGrade = activeEnrollment ? gradeMap.get(activeEnrollment.gradeId) || '' : '';
    const mappedSection = activeEnrollment?.sectionId
      ? sectionMap.get(activeEnrollment.sectionId) || 'Unassigned'
      : 'Unassigned';
    const mappedStream = activeEnrollment?.streamId ? streamMap.get(activeEnrollment.streamId) || 'Foundation' : 'Foundation';
    const mappedYear = activeEnrollment ? yearMap.get(activeEnrollment.academicYearId) || '' : '';

    const profileObj = {
      firstName: student.person.firstName || '',
      middleName: student.person.middleName || '',
      lastName: student.person.lastName || '',
      fullName,
      studentIdNumber: student.studentCode,
      username: session.username || '',
      email: student.person.primaryEmail || session.email || '',
      phone: student.person.primaryPhone || '',
      gender: student.person.gender || '',
      grade: mappedGrade,
      section: mappedSection,
      stream: mappedStream,
      academicYear: mappedYear,
      campus: 'MAFED Academy Main Campus',
      addressCity: 'Addis Ababa',
      addressSubcity: student.person.homeAddress || '',
      lifecycleStatus: student.currentLifecycleStatus,
    };

    const payload = {
      id: student.id,
      studentCode: student.studentCode,
      personId: student.personId,
      fullName,
      email: profileObj.email,
      phone: profileObj.phone,
      gender: student.person.gender,
      lifecycleStatus: student.currentLifecycleStatus,
      firstEnrolledAt: student.firstEnrolledAt,
      currentEnrollment: activeEnrollment
        ? {
            id: activeEnrollment.id,
            academicYear: mappedYear,
            grade: mappedGrade,
            section: mappedSection,
            stream: mappedStream,
            pathway: activeEnrollment.pathway,
            status: activeEnrollment.status,
          }
        : null,
      academicRecords: student.academicRecords,
      publishedResults: publishedResults.map((r: any) => ({
        id: r.id,
        finalScore: Number(r.finalScore),
        letterGrade: r.letterGrade,
        versionNo: r.resultPublication?.versionNo ?? 1,
        publishedAt: r.publishedAt,
      })),
      attendance: attendanceRows.map((a: any) => ({
        id: a.id,
        date: a.attendanceDate,
        status: a.status,
        periodNo: a.periodNo ?? null,
      })),
      finance: {
        invoices: invoices.map((inv: any) => ({
          id: inv.id,
          invoiceNumber: inv.invoiceNumber,
          totalAmountEtb: Number(inv.totalAmountEtb),
          status: inv.status,
        })),
        payments: payments.map((p: any) => ({
          id: p.id,
          provider: p.provider,
          reference: p.providerReference,
          amountEtb: Number(p.amount),
          status: p.status,
          receiptNumber: p.receipt?.receiptNumber ?? null,
          createdAt: p.createdAt,
        })),
      },
      idCard: idCards[0] ?? null,
      announcements,
    };

    return {
      success: true,
      data: payload,
      profile: profileObj,
      attendance: payload.attendance,
      results: payload.publishedResults,
      priorAcademicTranscripts: student.academicRecords,
      feeObligations: invoices,
      announcements,
    };
  }

  async listReturningCases(query?: { q?: string; status?: string }) {
    if (query?.q?.trim()) {
      const q = query.q.trim();
      const students = await this.prisma.student.findMany({
        where: {
          OR: [
            { studentCode: { contains: q, mode: 'insensitive' } },
            { person: { firstName: { contains: q, mode: 'insensitive' } } },
            { person: { lastName: { contains: q, mode: 'insensitive' } } },
          ],
        },
        take: 25,
        include: {
          person: true,
          enrollments: { orderBy: { enrolledAt: 'desc' }, take: 1 },
        },
      });
      return {
        success: true,
        type: 'SEARCH_RESULTS',
        data: students.map((s) => ({
          id: s.id,
          studentCode: s.studentCode,
          fullName: `${s.person.firstName} ${s.person.lastName}`.trim(),
          lifecycleStatus: s.currentLifecycleStatus,
        })),
      };
    }

    const cases = await this.prisma.returningCase.findMany({
      where: query?.status ? { status: query.status } : undefined,
      orderBy: { createdAt: 'desc' },
      include: { student: { include: { person: true } } },
    });

    return {
      success: true,
      type: 'RETURNING_CASES',
      data: cases.map((c) => ({
        caseId: c.caseCode,
        id: c.id,
        studentId: c.studentId,
        studentCode: c.student.studentCode,
        studentName: `${c.student.person.firstName} ${c.student.person.lastName}`.trim(),
        currentGrade: c.currentGrade,
        targetGrade: c.targetGrade,
        promotionStatus: c.promotionStatus,
        financeCleared: c.financeCleared,
        financeStatus: c.financeStatus,
        paymentReference: c.paymentReference,
        registrarStatus: c.registrarStatus,
        status: c.status,
        createdAt: c.createdAt,
      })),
    };
  }

  async initiateReturningCase(
    body: { studentId: string; targetGrade: string; streamRequested?: string; promotionStatus?: string },
    caller: { userId: string; actorCode: string; ipAddress?: string },
  ) {
    const student = await this.prisma.student.findUnique({
      where: { id: body.studentId },
      include: { person: true, enrollments: { orderBy: { enrolledAt: 'desc' }, take: 1 } },
    });
    if (!student) throw Errors.notFound('Student not found.');

    const { year } = await this.ensureActiveCampaignAndYear();
    const count = await this.prisma.returningCase.count();
    const caseCode = `RET-${new Date().getFullYear()}-${String(count + 1).padStart(5, '0')}`;

    const prevGrade = student.enrollments[0]
      ? (await this.prisma.grade.findUnique({ where: { id: student.enrollments[0].gradeId } }))?.name || 'Grade 9'
      : 'Grade 9';

    const created = await this.prisma.returningCase.create({
      data: {
        caseCode,
        studentId: student.id,
        academicYearId: year.id,
        currentGrade: prevGrade,
        targetGrade: body.targetGrade,
        promotionStatus: body.promotionStatus || 'Promoted',
        streamRequested: body.streamRequested || null,
        financeStatus: 'Pending',
        registrarStatus: 'PendingFinance',
        status: 'Awaiting Payment',
      },
    });

    await this.audit.log({
      entityType: 'ReturningCase',
      entityId: created.id,
      eventCategory: 'Enrollment',
      action: 'RETURNING_CASE_INITIATED',
      actorUserId: caller.userId,
      actorCode: caller.actorCode,
      ipAddress: caller.ipAddress,
      afterState: { caseCode, studentCode: student.studentCode, targetGrade: body.targetGrade },
    });

    return { success: true, data: { caseId: created.caseCode, ...created } };
  }

  async payReturningCase(
    caseIdOrCode: string,
    body: { provider?: string; providerReference?: string; amountEtb?: number },
    caller: { userId: string; actorCode: string; ipAddress?: string },
  ) {
    const retCase = await this.prisma.returningCase.findFirst({
      where: {
        OR: [
          { caseCode: { equals: caseIdOrCode, mode: 'insensitive' } },
          ...(caseIdOrCode.length === 36 ? [{ id: caseIdOrCode }] : []),
        ],
      },
      include: { student: { include: { person: true } } },
    });
    if (!retCase) throw Errors.notFound('Returning re-enrollment case not found.');

    const provider = String(body.provider || 'telebirr').toLowerCase();
    const providerReference = String(body.providerReference || `RET-PAY-${Date.now()}`).trim();
    const amountEtb = Number(body.amountEtb || 2000);
    const receiptNumber = await this.generateReceiptNumber();

    const updated = await this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.create({
        data: {
          studentId: retCase.studentId,
          provider,
          providerReference,
          amount: new Prisma.Decimal(amountEtb.toFixed(2)),
          currency: 'ETB',
          status: 'Receipted',
          verifiedByUserId: caller.userId,
        },
      });
      await tx.receipt.create({
        data: {
          receiptNumber,
          paymentId: payment.id,
          issuedToName: `${retCase.student.person.firstName} ${retCase.student.person.lastName}`.trim(),
          amountEtb: new Prisma.Decimal(amountEtb.toFixed(2)),
          coveredPeriodsJson: ['ReturningTuitionMonth1'],
        },
      });
      const next = await tx.returningCase.update({
        where: { id: retCase.id },
        data: {
          financeCleared: true,
          financeStatus: 'Verified',
          paymentReference: providerReference,
          registrarStatus: 'ReadyForConfirmation',
          status: 'Awaiting Registrar Confirmation',
        },
      });
      await this.audit.log(
        {
          entityType: 'ReturningCase',
          entityId: retCase.id,
          eventCategory: 'Finance',
          action: 'RETURNING_CASE_PAID',
          actorUserId: caller.userId,
          actorCode: caller.actorCode,
          afterState: { caseCode: retCase.caseCode, receiptNumber, amountEtb },
        },
        tx,
      );
      return next;
    });

    return { success: true, receiptNumber, data: updated };
  }

  async confirmReturningCase(
    caseIdOrCode: string,
    caller: { userId: string; actorCode: string; ipAddress?: string },
  ) {
    const retCase = await this.prisma.returningCase.findFirst({
      where: {
        OR: [
          { caseCode: { equals: caseIdOrCode, mode: 'insensitive' } },
          ...(caseIdOrCode.length === 36 ? [{ id: caseIdOrCode }] : []),
        ],
      },
    });
    if (!retCase) throw Errors.notFound('Returning case not found.');
    if (!retCase.financeCleared) {
      throw Errors.illegalState('Finance tuition clearance is required before re-enrollment confirmation.');
    }

    const grade = await this.resolveGradeByLevel(retCase.targetGrade);
    const stream = await this.resolveStreamByName(retCase.streamRequested);

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.studentEnrollment.upsert({
        where: {
          ic_02_unique_student_year: {
            studentId: retCase.studentId,
            academicYearId: retCase.academicYearId,
          },
        },
        update: {
          gradeId: grade.id,
          streamId: stream?.id ?? null,
          pathway: 'Returning',
          status: 'Active',
        },
        create: {
          studentId: retCase.studentId,
          academicYearId: retCase.academicYearId,
          gradeId: grade.id,
          streamId: stream?.id ?? null,
          pathway: 'Returning',
          status: 'Active',
        },
      });

      const next = await tx.returningCase.update({
        where: { id: retCase.id },
        data: {
          registrarStatus: 'Confirmed',
          status: 'Confirmed',
        },
      });

      await this.audit.log(
        {
          entityType: 'ReturningCase',
          entityId: retCase.id,
          eventCategory: 'Enrollment',
          action: 'RETURNING_ENROLLMENT_CONFIRMED',
          actorUserId: caller.userId,
          actorCode: caller.actorCode,
          ipAddress: caller.ipAddress,
        },
        tx,
      );
      return next;
    });

    return { success: true, data: updated };
  }
}
