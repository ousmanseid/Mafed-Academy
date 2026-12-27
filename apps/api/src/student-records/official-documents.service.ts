import { createHash, randomInt } from 'node:crypto';
import { Injectable, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ActorCode, Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { resolvePublicWebBaseUrl } from '../common/public-web-url.js';
import type { SmisSession } from '../auth/session.service.js';
import { StudentAcademicResultsService } from '../portals/student-academic-results.service.js';
import { documentTypeLabel, isOfficialDocumentType, type OfficialDocumentType } from '../student-services/document-request-workflow.js';
import { familyAccounts, notify, readClearance, type Clearance } from './student-record-policy.js';

type Transcript = Awaited<ReturnType<StudentAcademicResultsService['getTranscript']>>;

export interface OfficialDocumentContent {
  docType: OfficialDocumentType;
  student: { fullName: string; studentCode: string; gender: string | null; dateOfBirth: string | null };
  /** One entry per grade and academic year at Mafed Academy, oldest first. Grade 12 alone on a certificate. */
  years: Array<Omit<Transcript['years'][number], 'startsAt'>>;
  previousSchools: Transcript['previousSchools'];
  overall: Transcript['overall'];
  passMark: number;
  studentStatus: string;
  graduatedAt: string | null;
}
/** What is stored when a document is issued: the content and who signed it. */
type IssuedContent = OfficialDocumentContent & { verifiedByName: string; issuedByName: string };

// No 0/O or 1/I: the code is typed from paper.
const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const newCode = () => Array.from({ length: 4 }, () => Array.from({ length: 5 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('')).join('-');

/** JSON with sorted keys, so the same content always has the same fingerprint (jsonb does not keep key order). */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((v) => canonical(v ?? null)).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}
export const contentHash = (value: unknown) => createHash('sha256').update(canonical(JSON.parse(JSON.stringify(value)))).digest('hex');

/** The printed documents use the standard PDF typefaces, which have Latin letters only. */
const printable = (text: string) => /^[\u0020-\u007e\u00a0-\u00ff\u2013\u2014\u2018\u2019]*$/.test(text);

/**
 * Official transcripts and graduation certificates.
 * Request -> Registrar verifies -> Director approves -> the content is frozen with a number and a verification code.
 */
@Injectable()
export class OfficialDocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly results: StudentAcademicResultsService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  /** The document as it would be issued now, and everything that stands in the way. Published results only. */
  private async prepare(studentId: string, docType: OfficialDocumentType) {
    const [transcript, graduation, openCorrections, clearance] = await Promise.all([
      this.results.getTranscript(studentId),
      this.prisma.annualAcademicDecision.findFirst({
        where: { studentId, status: 'Graduated', grade: { gradeNumber: 12 } },
        select: { studentEnrollmentId: true, progressedAt: true },
      }),
      this.prisma.correctionRequest.count({
        where: { status: { notIn: ['Rejected', 'Published', 'Closed', 'Cancelled'] }, studentEnrollment: { studentId } },
      }),
      readClearance(this.prisma, studentId),
    ]);
    const certificate = docType === 'GraduationCertificate';
    const all = transcript.years.map(({ startsAt: _startsAt, ...y }) => y);
    const years = certificate ? all.filter((y) => y.enrollmentId === graduation?.studentEnrollmentId) : all;
    const content: OfficialDocumentContent = {
      docType,
      student: {
        fullName: transcript.student.fullName,
        studentCode: transcript.student.studentCode,
        gender: transcript.student.gender ?? null,
        dateOfBirth: transcript.student.dateOfBirth,
      },
      years,
      previousSchools: certificate ? [] : transcript.previousSchools,
      overall: transcript.overall,
      passMark: transcript.passMark,
      studentStatus: transcript.student.status,
      graduatedAt: graduation?.progressedAt?.toISOString() ?? null,
    };

    const issues: string[] = [];
    if (certificate) {
      if (transcript.student.status !== 'Graduated' || !graduation) issues.push('Graduation has not been approved for this student.');
      else if (!years[0]?.complete || years[0].outcome !== 'Pass') issues.push('The Grade 12 results are not complete and passed.');
    } else if (years.length === 0) issues.push('This student has no published results yet.');
    if (openCorrections > 0) issues.push('A mark correction of this student is still open. Finish it first.');
    if (clearance.blocks) issues.push(`School policy asks for fee clearance first. Open balance: ETB ${clearance.outstandingEtb.toFixed(2)}.`);
    const texts = [
      content.student.fullName,
      ...years.flatMap((y) => [y.grade, y.section ?? '', y.academicYear, y.semester1.previousSchool?.schoolName ?? '', y.semester2.previousSchool?.schoolName ?? '', ...y.subjects.map((s) => s.name)]),
      ...content.previousSchools.flatMap((p) => [p.schoolName ?? '', p.gradeName, ...p.subjects.map((s: { subjectName: string }) => s.subjectName)]),
    ];
    const unprintable = texts.find((t) => !printable(t));
    if (unprintable) issues.push(`"${unprintable}" is not written in Latin letters. Correct it in the student's record so that it prints.`);

    const warnings: string[] = [];
    if (!certificate) {
      for (const y of years) if (!y.complete) warnings.push(`${y.grade} (${y.academicYear}) is not complete: only its published results are printed.`);
      for (const y of transcript.yearsWithoutResults) warnings.push(`${y.grade} (${y.academicYear}) has no published results and is left out.`);
    }
    if (clearance.policy !== 'Off' && !clearance.blocks && clearance.outstandingEtb > 0) warnings.push(`Open fee balance: ETB ${clearance.outstandingEtb.toFixed(2)}.`);
    return { content, issues, warnings, clearance };
  }

  private async officialRequest(id: string) {
    const request = await this.prisma.documentRequest.findUnique({ where: { id } });
    if (!request) throw Errors.notFound('Document request not found.');
    if (!isOfficialDocumentType(request.docType)) throw Errors.validation('Only transcripts and graduation certificates are issued this way.');
    return request as typeof request & { docType: OfficialDocumentType };
  }

  /** Registrar and Director: the document of a request, before it is issued. */
  async review(requestId: string) {
    const request = await this.officialRequest(requestId);
    const { content, issues, warnings, clearance } = await this.prepare(request.studentId, request.docType);
    const changed = request.status === 'Verified' && request.verifiedContentHash !== contentHash(content);
    return {
      requestId,
      status: request.status,
      content,
      issues: changed ? [...issues, 'The results changed after the Registrar verified them. Return the request to the Registrar.'] : issues,
      warnings,
      clearance: clearance as Clearance,
    };
  }

  /** Registrar: confirms the student, the years, marks, averages, ranks and clearance, and sends it to the Director. */
  async verify(requestId: string, body: { reviewed?: boolean; note?: string }, session: SmisSession) {
    if (body?.reviewed !== true) throw Errors.validation('Confirm that you checked the student, the results and the clearance.');
    const request = await this.officialRequest(requestId);
    if (request.status !== 'Processing') throw Errors.conflict('Start processing the request first, or refresh: it was changed.', 'INVALID_DOCUMENT_REQUEST_TRANSITION');
    const { content, issues, clearance } = await this.prepare(request.studentId, request.docType);
    if (issues.length > 0) throw Errors.conflict(issues.join(' '), 'DOCUMENT_NOT_READY');
    await this.move(
      requestId,
      'Processing',
      { status: 'Verified', verifiedByUserId: session.userId, verifiedAt: new Date(), verifiedContentHash: contentHash(content), handledByUserId: session.userId, decisionNote: body.note?.trim().slice(0, 1000) || null },
      'DOCUMENT_REQUEST_VERIFIED',
      session,
      { outstandingEtb: clearance.outstandingEtb },
    );
    this.changed(request.studentId);
    void notify(this.prisma, this.realtime, { actor: ActorCode.ACT_03 }, `${documentTypeLabel(request.docType)} waiting for approval`, `The Registrar verified the ${documentTypeLabel(request.docType).toLowerCase()} of ${content.student.fullName} (${content.student.studentCode}).`, request.studentId);
    return { id: requestId, status: 'Verified' };
  }

  /** Director: back to the Registrar with a reason. */
  async sendBack(requestId: string, note: string | undefined, session: SmisSession) {
    const reason = note?.trim().slice(0, 1000) ?? '';
    if (reason.length < 5) throw Errors.validation('Write what the Registrar should correct (at least 5 characters).');
    const request = await this.officialRequest(requestId);
    await this.move(requestId, 'Verified', { status: 'Processing', decisionNote: reason, verifiedAt: null, verifiedByUserId: null, verifiedContentHash: null }, 'DOCUMENT_REQUEST_RETURNED', session, {}, reason);
    this.changed(request.studentId);
    if (request.verifiedByUserId) {
      void notify(this.prisma, this.realtime, { userIds: [request.verifiedByUserId] }, `${documentTypeLabel(request.docType)} returned`, `The Director returned a document request. Reason: ${reason}`, request.studentId);
    }
    return { id: requestId, status: 'Processing' };
  }

  /** Director: approves what the Registrar verified. The document gets its number and code and never changes again. */
  async approve(requestId: string, session: SmisSession) {
    const request = await this.officialRequest(requestId);
    if (request.status !== 'Verified' || !request.verifiedByUserId) throw Errors.conflict('The Registrar has not verified this request, or it was already decided.', 'INVALID_DOCUMENT_REQUEST_TRANSITION');
    const { content, issues } = await this.prepare(request.studentId, request.docType);
    if (issues.length > 0) throw Errors.conflict(issues.join(' '), 'DOCUMENT_NOT_READY');
    if (contentHash(content) !== request.verifiedContentHash) {
      throw Errors.conflict('The results changed after the Registrar verified them. Return the request to the Registrar.', 'DOCUMENT_CHANGED');
    }
    const signers = await this.prisma.userAccount.findMany({
      where: { id: { in: [request.verifiedByUserId, session.userId] } },
      take: 2,
      select: { id: true, person: { select: { firstName: true, middleName: true, lastName: true } } },
    });
    const nameOf = (id: string) => {
      const p = signers.find((s) => s.id === id)?.person;
      const name = p ? [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ') : '';
      return printable(name) ? name : '';
    };
    const issued: IssuedContent = { ...content, verifiedByName: nameOf(request.verifiedByUserId), issuedByName: nameOf(session.userId) };

    const document = await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const taken = await tx.documentRequest.updateMany({
        where: { id: requestId, status: 'Verified', verifiedContentHash: request.verifiedContentHash },
        data: { status: 'Issued', issuedByUserId: session.userId, issuedAt: now, decidedAt: now },
      });
      if (taken.count !== 1) throw Errors.conflict('This request was changed by someone else. Refresh and try again.', 'INVALID_DOCUMENT_REQUEST_TRANSITION');
      const [seq] = await tx.$queryRaw<Array<{ n: bigint }>>`SELECT nextval('official_document_number_seq') AS n`;
      const row = await tx.officialDocument.create({
        data: {
          documentNumber: `MA-${request.docType === 'Transcript' ? 'TR' : 'GC'}-${now.getFullYear()}-${String(seq!.n).padStart(6, '0')}`,
          docType: request.docType,
          studentId: request.studentId,
          documentRequestId: requestId,
          verificationCode: newCode(),
          contentJson: JSON.parse(JSON.stringify(issued)) as Prisma.InputJsonObject,
          contentHash: contentHash(issued),
          verifiedByUserId: request.verifiedByUserId!,
          issuedByUserId: session.userId,
          issuedAt: now,
        },
        select: { id: true, documentNumber: true },
      });
      await this.audit.log(
        {
          actorUserId: session.userId,
          actorCode: session.actorCode,
          action: 'DOCUMENT_REQUEST_ISSUED',
          entityType: 'DocumentRequest',
          entityId: requestId,
          beforeState: { status: 'Verified' },
          afterState: { status: 'Issued', documentNumber: row.documentNumber, docType: request.docType },
        },
        tx,
      );
      return row;
    }).catch((err) => {
      if ((err as { code?: string })?.code === 'P2002') throw Errors.conflict('This student already has a valid graduation certificate. Revoke it before issuing another.', 'CERTIFICATE_ALREADY_ISSUED');
      throw err;
    });
    this.changed(request.studentId);
    const family = await familyAccounts(this.prisma, request.studentId).catch(() => []);
    void notify(this.prisma, this.realtime, { userIds: [...family, request.requestedByUserId] }, `${documentTypeLabel(request.docType)} issued`, `Document ${document.documentNumber} was issued. It can be downloaded from the requests page.`, request.studentId);
    return { id: requestId, status: 'Issued', documentId: document.id, documentNumber: document.documentNumber };
  }

  /** Director: withdraws an issued document. It stays on file and its code answers "revoked". */
  async revoke(documentId: string, reason: string | undefined, session: SmisSession) {
    const why = reason?.trim().slice(0, 1000) ?? '';
    if (why.length < 5) throw Errors.validation('Write why the document is revoked (at least 5 characters).');
    const document = await this.prisma.officialDocument.findUnique({ where: { id: documentId }, select: { studentId: true, documentNumber: true } });
    if (!document) throw Errors.notFound('Document not found.');
    await this.prisma.$transaction(async (tx) => {
      const done = await tx.officialDocument.updateMany({
        where: { id: documentId, status: 'Valid' },
        data: { status: 'Revoked', revokedAt: new Date(), revokedByUserId: session.userId, revokedReason: why },
      });
      if (done.count !== 1) throw Errors.conflict('This document was already revoked.', 'DOCUMENT_ALREADY_REVOKED');
      await this.audit.log(
        { actorUserId: session.userId, actorCode: session.actorCode, action: 'OFFICIAL_DOCUMENT_REVOKED', entityType: 'OfficialDocument', entityId: documentId, reason: why, beforeState: { status: 'Valid' }, afterState: { status: 'Revoked', documentNumber: document.documentNumber } },
        tx,
      );
    });
    this.changed(document.studentId);
    return { id: documentId, status: 'Revoked' };
  }

  /** The issued document for printing: the school's offices, the student, or a guardian with academic access. */
  async getIssued(documentId: string, session: SmisSession) {
    const doc = await this.prisma.officialDocument.findUnique({ where: { id: documentId } });
    if (!doc) throw Errors.notFound('Document not found.');
    // Throws for a student or guardian who is not entitled to this student's academic records.
    await this.results.resolveStudentForSession(session, doc.studentId);
    if (doc.status !== 'Valid') throw Errors.conflict('This document was revoked and can no longer be printed.', 'DOCUMENT_REVOKED');
    if (contentHash(doc.contentJson) !== doc.contentHash) throw Errors.conflict('The stored document does not match its fingerprint.', 'DOCUMENT_ALTERED');
    return {
      documentNumber: doc.documentNumber,
      verificationCode: doc.verificationCode,
      verificationUrl: `${resolvePublicWebBaseUrl().url}/verify/document/${doc.verificationCode}`,
      issuedAt: doc.issuedAt,
      content: doc.contentJson as unknown as IssuedContent,
    };
  }

  /** Public: anyone holding the document can check it. Only what is needed to compare it with the paper. */
  async verifyPublic(code: string) {
    const clean = String(code ?? '').trim().toUpperCase();
    const doc = /^[2-9A-Z]{5}(-[2-9A-Z]{5}){3}$/.test(clean) ? await this.prisma.officialDocument.findUnique({ where: { verificationCode: clean } }) : null;
    if (!doc) return { valid: false, message: 'No document has this verification code.' };
    const c = doc.contentJson as unknown as IssuedContent;
    if (contentHash(doc.contentJson) !== doc.contentHash) return { valid: false, message: 'This document could not be confirmed. Contact the Registrar.' };
    const base = { documentNumber: doc.documentNumber, documentType: documentTypeLabel(doc.docType), issuedAt: doc.issuedAt };
    if (doc.status !== 'Valid') return { valid: false, ...base, message: 'This document was revoked by the school.' };
    return {
      valid: true,
      ...base,
      studentName: c.student.fullName,
      studentCode: c.student.studentCode,
      issuedByName: c.issuedByName || null,
      years: c.years.map((y) => ({ grade: y.grade, academicYear: y.academicYear, average: y.annualAverage })),
    };
  }

  private async move(id: string, from: string, data: Prisma.DocumentRequestUncheckedUpdateManyInput, action: string, session: SmisSession, extra: Record<string, unknown>, reason?: string) {
    await this.prisma.$transaction(async (tx) => {
      const done = await tx.documentRequest.updateMany({ where: { id, status: from }, data });
      if (done.count !== 1) throw Errors.conflict('This request was changed by someone else. Refresh and try again.', 'INVALID_DOCUMENT_REQUEST_TRANSITION');
      await this.audit.log(
        { actorUserId: session.userId, actorCode: session.actorCode, action, entityType: 'DocumentRequest', entityId: id, reason, beforeState: { status: from }, afterState: { status: data.status, ...extra } },
        tx,
      );
    });
  }

  private changed(studentId: string) {
    for (const domain of ['registrar', 'students'] as const) this.realtime?.publish({ domain, action: 'DOCUMENT_REQUEST_UPDATED', targetStudentId: studentId });
  }
}
