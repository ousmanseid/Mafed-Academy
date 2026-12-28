import { Injectable, Optional } from '@nestjs/common';
import { ActorCode, Errors } from '@mafed/shared';
import { liveTimetableIds } from '../academics/grade-timetable.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import type { SmisSession } from '../auth/session.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { FeeBillingService } from '../finance/fee-billing.service.js';
import { assertPaymentOwnership, isSelfServicePayer } from '../finance/payment-ownership.js';
import { StudentAcademicResultsService } from '../portals/student-academic-results.service.js';
import { contentHash } from '../student-records/official-documents.service.js';
import { documentTypeLabel } from '../student-services/document-request-workflow.js';
import { AUTO_SIGN_KEY, autoSigningDirector } from './director-auto-sign.js';
import { readSignatureImage } from './signature-image.js';
import { resultSignatures, signatureLines, type ResultSignatures, type SignatureLine } from './signature-lines.js';

/** The roles whose approval appears on a printed document. */
const SIGNERS: ReadonlySet<string> = new Set([ActorCode.ACT_03, ActorCode.ACT_04, ActorCode.ACT_07, ActorCode.ACT_10]);
/** A Head of Grade is signed in as a teacher who also holds that role. */
const signs = (session: { actorCode: string; roles?: string[] }) => [session.actorCode, ...(session.roles ?? [])].some((r) => SIGNERS.has(r));
const CHANGED = 'This changed after you opened it. Refresh, check it again and sign.';
const SIGN_LIMIT = 200;
const nameOf = (p: { firstName: string; middleName?: string | null; lastName: string }) => [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ');

@Injectable()
export class SignaturesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly results: StudentAcademicResultsService,
    private readonly billing: FeeBillingService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  // ---------------------------------------------------------------- a person's own signature

  async mine(session: SmisSession) {
    if (!signs(session)) return { maySign: false, signature: null };
    const row = await this.prisma.userSignature.findFirst({ where: { userId: session.userId, replacedAt: null, removedAt: null }, select: { imagePng: true, createdAt: true } });
    return { maySign: true, signature: row && { image: `data:image/png;base64,${Buffer.from(row.imagePng).toString('base64')}`, createdAt: row.createdAt } };
  }

  /** Always the signed-in person's own; nobody can add a signature for someone else. */
  async saveMine(image: unknown, session: SmisSession) {
    this.assertSigner(session);
    const imagePng = new Uint8Array(readSignatureImage(image));
    await this.prisma.$transaction(async (tx) => {
      const replaced = await tx.userSignature.updateMany({ where: { userId: session.userId, replacedAt: null, removedAt: null }, data: { replacedAt: new Date() } });
      const row = await tx.userSignature.create({ data: { userId: session.userId, imagePng }, select: { id: true } });
      await this.audit.log({ actorUserId: session.userId, actorCode: session.actorCode, action: replaced.count ? 'SIGNATURE_REPLACED' : 'SIGNATURE_ADDED', entityType: 'UserSignature', entityId: row.id }, tx);
    }).catch((err) => {
      if ((err as { code?: string })?.code === 'P2002') throw Errors.conflict('Your signature was changed at the same moment. Refresh and try again.');
      throw err;
    });
    return this.mine(session);
  }

  /** Takes the person's signature, every version of it, off all printed documents. Their approvals stay. */
  async removeMine(session: SmisSession) {
    this.assertSigner(session);
    await this.prisma.$transaction(async (tx) => {
      const done = await tx.userSignature.updateMany({ where: { userId: session.userId, removedAt: null }, data: { removedAt: new Date() } });
      await tx.systemConfig.deleteMany({ where: { key: AUTO_SIGN_KEY, updatedByUserId: session.userId } });
      if (done.count) await this.audit.log({ actorUserId: session.userId, actorCode: session.actorCode, action: 'SIGNATURE_REMOVED', entityType: 'UserSignature', entityId: session.userId }, tx);
    });
    return this.mine(session);
  }

  private assertSigner(session: SmisSession) {
    if (!signs(session)) throw Errors.forbidden('Your role does not sign documents.');
  }

  private async assertHasSignature(session: SmisSession) {
    if (!(await this.mine(session)).signature) throw Errors.conflict('Add your signature in your profile first.', 'SIGNATURE_MISSING');
  }

  // ---------------------------------------------------------------- the Director's sign-off

  /** What the Director can sign: published results, active ID cards and documents the Registrar issued. */
  async waiting(session: SmisSession) {
    const [mine, registers, cards, documents, autoSigner] = await Promise.all([this.mine(session), this.publishedResults(), this.unsigned('IdCard'), this.unsigned('OfficialDocument'), autoSigningDirector(this.prisma)]);
    const [cardRows, documentRows] = await Promise.all([
      this.prisma.digitalIdCard.findMany({ where: { id: { in: cards.ids } }, orderBy: { issuedAt: 'asc' }, take: SIGN_LIMIT, select: { id: true, cardSerial: true, issuedAt: true, studentEnrollmentId: true } }),
      this.prisma.officialDocument.findMany({
        where: { id: { in: documents.ids } },
        orderBy: { issuedAt: 'asc' },
        take: SIGN_LIMIT,
        select: { id: true, documentNumber: true, docType: true, issuedAt: true, student: { select: { studentCode: true, person: { select: { firstName: true, middleName: true, lastName: true } } } } },
      }),
    ]);
    const enrollments = await this.prisma.studentEnrollment.findMany({
      where: { id: { in: cardRows.map((c) => c.studentEnrollmentId) } },
      take: SIGN_LIMIT,
      select: { id: true, gradeId: true, student: { select: { studentCode: true, person: { select: { firstName: true, middleName: true, lastName: true } } } } },
    });
    const grades = await this.prisma.grade.findMany({ where: { id: { in: enrollments.map((e) => e.gradeId) } }, take: 50, select: { id: true, name: true } });
    const byId = new Map(enrollments.map((e) => [e.id, e]));
    return {
      hasSignature: Boolean(mine.signature),
      autoSign: autoSigner === session.userId,
      results: registers,
      idCards: {
        total: cards.total,
        rows: cardRows.map((c) => {
          const e = byId.get(c.studentEnrollmentId);
          return { id: c.id, cardSerial: c.cardSerial, issuedAt: c.issuedAt, studentName: e ? nameOf(e.student.person) : '', studentCode: e?.student.studentCode ?? '', grade: grades.find((g) => g.id === e?.gradeId)?.name ?? '' };
        }),
      },
      documents: {
        total: documents.total,
        rows: documentRows.map((d) => ({ id: d.id, documentNumber: d.documentNumber, documentType: documentTypeLabel(d.docType), issuedAt: d.issuedAt, studentName: nameOf(d.student.person), studentCode: d.student.studentCode })),
      },
    };
  }

  /** The Director's own permission to put their signature on every transcript and certificate the Registrar issues. */
  async setAutoSign(on: unknown, session: SmisSession) {
    if (session.actorCode !== ActorCode.ACT_03) throw Errors.forbidden('Only the School Director decides this.');
    if (typeof on !== 'boolean') throw Errors.validation('Choose on or off.');
    if (on) await this.assertHasSignature(session);
    await this.prisma.$transaction(async (tx) => {
      if (on) {
        const data = { valueJson: { userId: session.userId }, updatedByUserId: session.userId };
        await tx.systemConfig.upsert({ where: { key: AUTO_SIGN_KEY }, update: data, create: { key: AUTO_SIGN_KEY, category: 'Signatures', ...data } });
      } else await tx.systemConfig.deleteMany({ where: { key: AUTO_SIGN_KEY } });
      await this.audit.log({ actorUserId: session.userId, actorCode: session.actorCode, action: on ? 'DIRECTOR_AUTO_SIGN_ON' : 'DIRECTOR_AUTO_SIGN_OFF', entityType: 'UserSignature', entityId: session.userId }, tx);
    });
    return { autoSign: on };
  }

  private async unsigned(kind: 'IdCard' | 'OfficialDocument'): Promise<{ total: number; ids: string[] }> {
    const rows =
      kind === 'IdCard'
        ? await this.prisma.$queryRaw<Array<{ id: string; total: bigint }>>`
            SELECT c.id::text, count(*) OVER () AS total FROM digital_id_card c
            WHERE c.status = 'Active' AND NOT EXISTS (SELECT 1 FROM record_signature s WHERE s.kind = 'IdCard' AND s.subject_id = c.id)
            ORDER BY c.issued_at LIMIT ${SIGN_LIMIT}`
        : // Documents the Director issued carry their approval already.
          await this.prisma.$queryRaw<Array<{ id: string; total: bigint }>>`
            SELECT d.id::text, count(*) OVER () AS total FROM official_document d
            WHERE d.status = 'Valid' AND d.content_json->>'issuedByRole' = 'Registrar'
              AND NOT EXISTS (SELECT 1 FROM record_signature s WHERE s.kind = 'OfficialDocument' AND s.subject_id = d.id)
            ORDER BY d.issued_at LIMIT ${SIGN_LIMIT}`;
    return { total: Number(rows[0]?.total ?? 0), ids: rows.map((r) => r.id) };
  }

  /** One row per grade, year and semester with published results. */
  private async publishedResults() {
    const rows = await this.prisma.$queryRaw<
      Array<{ registerId: string; academicYear: string; grade: string; semester: number; sections: string | null; publishedAt: Date; signedAt: Date | null }>
    >`
      SELECT r.id::text AS "registerId", y.name AS "academicYear", g.name AS grade, t.sequence_no AS semester,
        string_agg(DISTINCT sec.name, ', ') AS sections, max(p.published_at) AS "publishedAt",
        (SELECT max(s.signed_at) FROM record_signature s WHERE s.kind = 'Results' AND s.subject_id = r.id AND s.part = t.sequence_no) AS "signedAt"
      FROM academic_result_register r
      JOIN academic_year y ON y.id = r.academic_year_id
      JOIN grade g ON g.id = r.grade_id
      JOIN examination e ON e.academic_year_id = r.academic_year_id AND e.grade_id = r.grade_id
      JOIN term t ON t.id = e.term_id AND t.sequence_no IN (1, 2)
      JOIN result_publication p ON p.examination_id = e.id AND p.is_current
      LEFT JOIN section sec ON sec.id = p.section_id
      GROUP BY r.id, y.name, y.start_date, g.name, g.grade_number, t.sequence_no
      ORDER BY y.start_date DESC, g.grade_number, t.sequence_no
      LIMIT 200`;
    return rows.map((r) => ({ ...r, state: !r.signedAt ? ('Waiting' as const) : r.signedAt < r.publishedAt ? ('Changed' as const) : ('Signed' as const) }));
  }

  /** Signs what the Director chose. `publishedAt` is what they were shown: newer marks are never signed unseen. */
  async sign(body: { kind?: string; ids?: unknown; registerId?: string; semester?: number; publishedAt?: string }, session: SmisSession) {
    await this.assertHasSignature(session);
    if (body?.kind === 'Results') {
      const row = (await this.publishedResults()).find((r) => r.registerId === body.registerId && r.semester === Number(body.semester));
      if (!row) throw Errors.notFound('These results are not published.');
      if (row.publishedAt.toISOString() !== body.publishedAt) throw Errors.conflict(CHANGED, 'RESULTS_CHANGED');
      if (row.state !== 'Signed') await this.record([{ kind: 'Results', subjectId: row.registerId, part: row.semester }], session);
      return { signed: 1 };
    }
    const kind = body?.kind === 'IdCard' || body?.kind === 'OfficialDocument' ? body.kind : null;
    const ids = Array.isArray(body?.ids) ? [...new Set(body.ids.map(String))] : [];
    if (!kind || ids.length === 0 || ids.length > SIGN_LIMIT) throw Errors.validation(`Choose what to sign (up to ${SIGN_LIMIT} at a time).`);
    const open = new Set((await this.unsigned(kind)).ids);
    if (ids.some((id) => !open.has(id))) throw Errors.conflict(CHANGED, 'RECORD_CHANGED');
    await this.record(ids.map((subjectId) => ({ kind, subjectId, part: 0 })), session);
    return { signed: ids.length };
  }

  private async record(rows: Array<{ kind: string; subjectId: string; part: number; contentHash?: string }>, session: SmisSession) {
    await this.prisma.$transaction(async (tx) => {
      await tx.recordSignature.createMany({ data: rows.map((r) => ({ ...r, signedByUserId: session.userId })) });
      await this.audit.log(
        { actorUserId: session.userId, actorCode: session.actorCode, action: 'RECORDS_SIGNED', entityType: rows[0]!.kind, entityId: rows[0]!.subjectId, afterState: { count: rows.length, part: rows[0]!.part, subjects: rows.map((r) => r.subjectId) } },
        tx,
      );
    });
    this.realtime?.publish({ domain: 'registrar', action: 'RECORDS_SIGNED' });
  }

  // ---------------------------------------------------------------- signatures of a printed page

  /** Per enrollment of the student: who approved its published results. Same access as the results themselves. */
  async forStudentResults(session: SmisSession, studentId?: string): Promise<Record<string, ResultSignatures>> {
    const { enrollments } = await this.results.resolveStudentEnrollments(session, studentId);
    const signed = await resultSignatures(this.prisma, enrollments);
    return Object.fromEntries(enrollments.map((e, i) => [e.id, signed[i]!]));
  }

  async forRegister(session: SmisSession, q: { academicYearId: string; gradeId: string; sectionId?: string }): Promise<ResultSignatures> {
    await this.assertReadsGrade(session, q.academicYearId, q.gradeId);
    return (await resultSignatures(this.prisma, [{ academicYearId: q.academicYearId, gradeId: q.gradeId, sectionId: q.sectionId || null }]))[0]!;
  }

  /** Teachers and Heads of Grade: only a grade they lead, teach or whose department subjects they head. */
  private async assertReadsGrade(session: SmisSession, academicYearId: string, gradeId: string) {
    if (![ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10].includes(session.actorCode as ActorCode)) return;
    const now = Date.now();
    const leads = (session.appointments ?? []).some(
      (a) => a.status === 'Active' && new Date(a.startDate).getTime() <= now && new Date(a.endDate).getTime() >= now &&
        (a.appointmentType === 'DepartmentHead' || (a.appointmentType === 'HeadOfGrade' && a.gradeId === gradeId)),
    );
    if (leads) return;
    const sections = await this.prisma.section.findMany({ where: { gradeId }, take: 200, select: { id: true } });
    const teaches = await this.prisma.teacherAssignment.count({ where: { academicYearId, isActive: true, employee: { personId: session.personId }, sectionId: { in: sections.map((s) => s.id) } } });
    if (!teaches) throw Errors.forbidden('This grade is outside your classes.');
  }

  /** The timetable the student sees now, signed by the Head of Grade who published it. */
  async forTimetable(session: SmisSession, studentId?: string): Promise<SignatureLine[]> {
    const { enrollments } = await this.results.resolveStudentEnrollments(session, studentId);
    const enrollment = enrollments.find((e) => e.status === 'Active') ?? enrollments[0];
    if (!enrollment) return [];
    const ids = await liveTimetableIds(this.prisma, enrollment.academicYearId, enrollment.gradeId);
    const timetable = await this.prisma.timetable.findFirst({ where: { id: { in: ids } }, orderBy: { publishedAt: 'desc' }, select: { publishedByUserId: true, publishedAt: true } });
    if (!timetable) return [];
    return (await signatureLines(this.prisma, [[['Head of Grade', { userId: timetable.publishedByUserId, at: timetable.publishedAt }]]]))[0]!;
  }

  /** The Finance Officer who verified the payment. An online payment is verified by the system, not by a person. */
  async forReceipt(session: SmisSession, receiptId: string): Promise<SignatureLine[]> {
    const receipt = await this.prisma.receipt.findUnique({
      where: { id: receiptId },
      select: { payment: { select: { payerUserId: true, studentId: true, applicationId: true, provider: true, verifiedByUserId: true, verifiedAt: true } } },
    });
    if (!receipt) throw Errors.notFound('Receipt not found.');
    const p = receipt.payment;
    if (isSelfServicePayer(session)) await assertPaymentOwnership(this.prisma, session, p, 'Receipt not found.');
    const online = p.provider === 'chapa';
    return (await signatureLines(this.prisma, [[[online ? 'Finance Office' : 'Finance Officer', online ? { userId: null, at: null, note: 'Issued automatically by the Finance Office after the online payment was verified' } : { userId: p.verifiedByUserId, at: p.verifiedAt }]]]))[0]!;
  }

  async forIdCard(cardId: string): Promise<SignatureLine[]> {
    return (await signatureLines(this.prisma, [[['School Director', await this.latest('IdCard', cardId)]]]))[0]!;
  }

  private async latest(kind: string, subjectId: string) {
    const s = await this.prisma.recordSignature.findFirst({ where: { kind, subjectId }, orderBy: { signedAt: 'desc' }, select: { signedByUserId: true, signedAt: true, contentHash: true } });
    return s && { userId: s.signedByUserId, at: s.signedAt, contentHash: s.contentHash };
  }

  // ---------------------------------------------------------------- the financial report

  private async reportFigures(academicYearId: string) {
    const { generatedAt: _generatedAt, ...figures } = (await this.billing.report(academicYearId)) as Record<string, unknown>;
    return contentHash(figures);
  }

  /** Signed only while the figures are the ones that were signed: a new payment or invoice needs a new signature. */
  async forFinanceReport(academicYearId: string) {
    const [hash, last] = await Promise.all([this.reportFigures(academicYearId), this.latest('FinanceReport', academicYearId)]);
    const valid = last?.contentHash === hash;
    const [lines] = await signatureLines(this.prisma, [[['Finance Officer', valid ? last : last ? { userId: null, at: null, note: 'The figures changed after the last signature' } : null]]]);
    return { version: hash, lines: lines! };
  }

  async signFinanceReport(academicYearId: string, version: string | undefined, session: SmisSession) {
    await this.assertHasSignature(session);
    const hash = await this.reportFigures(academicYearId);
    if (hash !== version) throw Errors.conflict(CHANGED, 'REPORT_CHANGED');
    await this.record([{ kind: 'FinanceReport', subjectId: academicYearId, part: 0, contentHash: hash }], session);
    return this.forFinanceReport(academicYearId);
  }
}
