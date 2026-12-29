import { emitStudentNewsTx } from '../events/student-news-event.js';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { ActorCode, Errors } from '@mafed/shared';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { bumpSyncEpoch } from '../common/sync-epoch.js';
import { assertStudying } from '../student-records/student-record-policy.js';
import { planCurriculumCourses, registerEnrollmentCourses, semesterForTerm } from '../academics/course-enrollment.js';
import { annualDecisionView } from './annual-decision-view.js';
import { readStreamChoices } from './stream-choice.js';
import { billEnrollmentAfterCommit } from '../finance/enrollment-billing.js';
import { canonicalGradeLabel, canonicalYearLabel } from '../portals/previous-history-slots.js';
import type { SmisSession } from '../auth/session.service.js';
import {
  DEFAULT_PASSING_THRESHOLD,
  evaluateAnnualProgressionRule,
  mean,
  normalizeSupplementaryPolicy,
  PROMOTION_RULE_VERSION,
  resolveEffectivePassMark,
  round2,
  type AnnualSubjectEvaluationInput,
  type SupplementaryPolicyConfig,
} from './academic-calculation.js';

const ACTIVE_ENROLLMENT = ['Active', 'Repeating', 'Completed'];
const PREVIOUS_SOURCES = ['TransferHistorical', 'Transfer', 'DirectEntry', 'ExcelImport'];
const FINALIZED_PROGRESSION_STATUSES = new Set(['Promoted', 'Repeating', 'Graduated']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertUuid(value: unknown, label: string): string {
  const s = String(value ?? '').trim();
  if (!UUID_RE.test(s)) throw Errors.validation(`${label} must be a valid UUID.`);
  return s;
}

function parseUuidArrayConfig(v: unknown): Set<string> {
  const unwrapped = v && typeof v === 'object' && 'value' in (v as any) ? (v as any).value : v;
  if (!Array.isArray(unwrapped)) return new Set();
  return new Set(unwrapped.map((x) => String(x || '').trim()).filter((x) => UUID_RE.test(x)));
}

function applySupplementaryScore(
  originalAnnual: number,
  rawSuppScore: number,
  maxMarks: number,
  rule: SupplementaryPolicyConfig['scoreCalculationRule'],
): number {
  const safeMax = maxMarks > 0 ? maxMarks : 100;
  const pct = round2((rawSuppScore / safeMax) * 100);
  if (rule === 'AVERAGE_WITH_ORIGINAL') {
    return round2((originalAnnual + pct) / 2);
  }
  return pct;
}

@Injectable()
export class AcademicProgressionService {
  private readonly logger = new Logger(AcademicProgressionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  private async loadPolicyContext(): Promise<{
    /** Subject pass mark: names weak subjects only. Promotion itself is fixed (PROMOTION_THRESHOLD). */
    passingThreshold: number;
    supplementaryPolicy: SupplementaryPolicyConfig;
    mathSubjectIds: Set<string>;
  }> {
    if (typeof (this.prisma as any).systemConfig?.findMany !== 'function') {
      return {
        passingThreshold: DEFAULT_PASSING_THRESHOLD,
        supplementaryPolicy: normalizeSupplementaryPolicy(null),
        mathSubjectIds: new Set(),
      };
    }
    const rows = await this.prisma.systemConfig.findMany({
      where: {
        key: {
          in: [
            'PASSING_SCORE_PERCENTAGE',
            'academics.pass_mark',
            'academics.supplementary_policy',
            'academics.math_subject_ids',
          ],
        },
      },
      select: { key: true, valueJson: true },
      take: 20,
    });
    const suppRow = rows.find((r) => r.key === 'academics.supplementary_policy')?.valueJson;
    return {
      passingThreshold: resolveEffectivePassMark(rows),
      supplementaryPolicy: normalizeSupplementaryPolicy(suppRow),
      mathSubjectIds: parseUuidArrayConfig(rows.find((r) => r.key === 'academics.math_subject_ids')?.valueJson),
    };
  }

  /**
   * Evaluates and persists the annual academic decision for every enrollment of an academic year + grade
   * strictly from Registrar-published official results and the previous school's marks of the same year.
   * Preserves already-progressed enrollment outcomes (Promoted / Repeating / Graduated) untouched.
   */
  async evaluateAcademicYearGrade(
    academicYearId: string,
    gradeId: string,
    evaluatorUserId?: string,
    onlyEnrollmentIds?: string[],
  ): Promise<{ evaluated: number; updated: number; passed: number; failed: number; pending: number }> {
    assertUuid(academicYearId, 'academicYearId');
    assertUuid(gradeId, 'gradeId');

    if (typeof (this.prisma as any).annualAcademicDecision?.findMany !== 'function') {
      return { evaluated: 0, updated: 0, passed: 0, failed: 0, pending: 0 };
    }

    const [year, grade, enrollments, policy] = await Promise.all([
      this.prisma.academicYear.findUnique({
        where: { id: academicYearId },
        select: { id: true, code: true, name: true, startDate: true },
      }),
      this.prisma.grade.findUnique({
        where: { id: gradeId },
        select: { id: true, name: true, gradeNumber: true, requiresStream: true },
      }),
      this.prisma.studentEnrollment.findMany({
        where: { academicYearId, gradeId, status: { in: ACTIVE_ENROLLMENT }, ...(onlyEnrollmentIds ? { id: { in: onlyEnrollmentIds } } : {}) },
        select: {
          id: true,
          studentId: true,
          sectionId: true,
          streamId: true,
          admissionSemester: true,
          status: true,
        },
        take: 2500,
      }),
      this.loadPolicyContext(),
    ]);

    if (!year || !grade || enrollments.length === 0) {
      return { evaluated: 0, updated: 0, passed: 0, failed: 0, pending: 0 };
    }

    const enrollmentIds = enrollments.map((e) => e.id);
    const studentIds = [...new Set(enrollments.map((e) => e.studentId))];

    const [regs, publications, terms, existingDecisions, suppRecords, extRecords, publishedResults] = await Promise.all([
      this.prisma.studentCourseRegistration.findMany({
        where: { studentEnrollmentId: { in: enrollmentIds }, status: { not: 'Dropped' } },
        select: {
          studentEnrollmentId: true,
          subjectId: true,
          semester: true,
          maxMarks: true,
          subject: { select: { id: true, code: true, name: true } },
        },
        take: 30000,
      }),
      this.prisma.resultPublication.findMany({
        where: { isCurrent: true, gradeId, examination: { academicYearId } },
        select: {
          id: true,
          examinationId: true,
          versionNo: true,
          publishedAt: true,
          examination: { select: { id: true, name: true, termId: true } },
        },
        take: 500,
      }),
      this.prisma.term.findMany({
        where: { academicYearId },
        select: { id: true, name: true, sequenceNo: true },
        take: 20,
      }),
      this.prisma.annualAcademicDecision.findMany({
        where: { studentEnrollmentId: { in: enrollmentIds } },
        take: 2500,
      }),
      this.prisma.supplementaryExamRecord.findMany({
        where: { studentEnrollmentId: { in: enrollmentIds }, status: { not: 'Cancelled' } },
        orderBy: [{ attemptNo: 'desc' }, { updatedAt: 'desc' }],
        take: 5000,
      }),
      this.prisma.studentAcademicRecord.findMany({
        where: {
          studentId: { in: studentIds },
          sourceType: { in: PREVIOUS_SOURCES },
          semester: { in: ['Semester 1', 'Semester 2'] },
        },
        select: {
          studentId: true,
          academicYearId: true,
          academicYear: true,
          gradeId: true,
          grade: true,
          semester: true,
          subjectsJson: true,
        },
        take: 2500,
      }),
      this.prisma.publishedResult.findMany({
        where: {
          studentEnrollmentId: { in: enrollmentIds },
          resultPublication: { isCurrent: true, gradeId, examination: { academicYearId } },
        },
        select: {
          studentEnrollmentId: true,
          subjectId: true,
          finalScore: true,
          publishedAt: true,
          resultPublicationId: true,
        },
        take: 40000,
      }),
    ]);

    const termById = new Map(terms.map((t) => [t.id, t]));
    const pubById = new Map(publications.map((p) => [p.id, p]));
    const existingByEnr = new Map(existingDecisions.map((d) => [d.studentEnrollmentId, d]));

    // Latest current published result per (enrollment, subject, examination), averaged per semester when >1 exam.
    const latestPubPerExam = new Map<string, (typeof publishedResults)[number]>();
    for (const r of publishedResults) {
      const pub = pubById.get(r.resultPublicationId);
      if (!pub) continue;
      const k = `${r.studentEnrollmentId}|${r.subjectId}|${pub.examinationId}`;
      const prev = latestPubPerExam.get(k);
      if (!prev || prev.publishedAt < r.publishedAt) latestPubPerExam.set(k, r);
    }

    const semScores = new Map<
      string,
      { scores: number[]; pubs: Map<string, { resultPublicationId: string; examinationId: string; examinationName: string; semester: string; versionNo: number; publishedAt: string }> }
    >();
    const subjectMeta = new Map<string, { code: string; name: string; maxMarks: number }>();

    const regMap = new Map<string, Map<string, { s1: boolean; s2: boolean; maxMarks: number }>>();
    for (const r of regs) {
      subjectMeta.set(r.subjectId, {
        code: r.subject.code,
        name: r.subject.name,
        maxMarks: Number(r.maxMarks || 100),
      });
      const bySub = regMap.get(r.studentEnrollmentId) ?? new Map();
      const cur = bySub.get(r.subjectId) ?? { s1: false, s2: false, maxMarks: Number(r.maxMarks || 100) };
      if (r.semester === 'Semester 1') cur.s1 = true;
      else if (r.semester === 'Semester 2') cur.s2 = true;
      bySub.set(r.subjectId, cur);
      regMap.set(r.studentEnrollmentId, bySub);
    }

    for (const r of latestPubPerExam.values()) {
      const pub = pubById.get(r.resultPublicationId);
      if (!pub) continue;
      const sem = semesterForTerm(termById.get(pub.examination.termId) ?? null);
      if (!sem) continue;
      const maxM = regMap.get(r.studentEnrollmentId)?.get(r.subjectId)?.maxMarks ?? 100;
      const pct = maxM > 0 ? round2((Number(r.finalScore) / maxM) * 100) : Number(r.finalScore);
      const key = `${r.studentEnrollmentId}|${r.subjectId}|${sem}`;
      let entry = semScores.get(key);
      if (!entry) {
        entry = { scores: [], pubs: new Map() };
        semScores.set(key, entry);
      }
      entry.scores.push(pct);
      entry.pubs.set(pub.id, {
        resultPublicationId: pub.id,
        examinationId: pub.examinationId,
        examinationName: pub.examination.name,
        semester: sem,
        versionNo: pub.versionNo,
        publishedAt: pub.publishedAt.toISOString(),
      });
      semScores.set(key, entry);
    }

    // Verified TransferHistorical external S1/S2 records matching this year & grade.
    const yearKeys = new Set([year.name, year.code].filter(Boolean).map((y) => canonicalYearLabel(y)));
    const gradeCanon = canonicalGradeLabel(grade.name);
    const extByStudentSemSub = new Map<string, number>();
    const extSubjectIdsByStudent = new Map<string, Set<string>>();
    const nameToCatalogSub = new Map<string, string>();
    for (const [id, m] of subjectMeta) nameToCatalogSub.set(m.name.trim().toLowerCase(), id);

    for (const rec of extRecords) {
      if (
        (rec.academicYearId !== academicYearId && !yearKeys.has(canonicalYearLabel(rec.academicYear))) ||
        (rec.gradeId !== gradeId && canonicalGradeLabel(rec.grade) !== gradeCanon)
      ) {
        continue;
      }
      for (const s of Array.isArray(rec.subjectsJson) ? (rec.subjectsJson as Array<Record<string, unknown>>) : []) {
        const score = Number(s.score);
        if (!Number.isFinite(score)) continue;
        const maxM = Number(s.maxMarks ?? 100);
        const pct = maxM > 0 ? round2((score / maxM) * 100) : score;
        const sid =
          (typeof s.subjectId === 'string' && s.subjectId) ||
          nameToCatalogSub.get(String(s.subjectName ?? '').trim().toLowerCase()) ||
          '';
        if (!sid) continue;
        if (!subjectMeta.has(sid)) {
          subjectMeta.set(sid, {
            code: String(s.subjectCode ?? ''),
            name: String(s.subjectName ?? 'Subject'),
            maxMarks: maxM > 0 ? maxM : 100,
          });
        }
        extByStudentSemSub.set(`${rec.studentId}|${rec.semester}|${sid}`, pct);
        const set = extSubjectIdsByStudent.get(rec.studentId) ?? new Set<string>();
        set.add(sid);
        extSubjectIdsByStudent.set(rec.studentId, set);
      }
    }

    const suppByEnrSub = new Map<string, (typeof suppRecords)[number]>();
    const suppAllByEnr = new Map<string, Array<(typeof suppRecords)[number]>>();
    for (const sr of suppRecords) {
      const list = suppAllByEnr.get(sr.studentEnrollmentId) ?? [];
      list.push(sr);
      suppAllByEnr.set(sr.studentEnrollmentId, list);
      const k = `${sr.studentEnrollmentId}|${sr.subjectId}`;
      if (!suppByEnrSub.has(k)) suppByEnrSub.set(k, sr);
    }

    const payloads: Array<{
      studentEnrollmentId: string;
      studentId: string;
      academicYearId: string;
      gradeId: string;
      sectionId: string | null;
      data: Prisma.AnnualAcademicDecisionUncheckedCreateInput;
      outcome: 'Pass' | 'Fail' | 'Pending';
    }> = [];

    let passedCount = 0;
    let failedCount = 0;
    let pendingCount = 0;

    for (const enr of enrollments) {
      const existing = existingByEnr.get(enr.id);
      if (existing && (existing.progressionEnrollmentId || FINALIZED_PROGRESSION_STATUSES.has(existing.status))) {
        if (existing.decisionOutcome === 'Pass') passedCount += 1;
        else if (existing.decisionOutcome === 'Fail') failedCount += 1;
        else pendingCount += 1;
        continue;
      }

      const bySub = regMap.get(enr.id) ?? new Map();
      const allSubIds = new Set<string>([...bySub.keys(), ...(extSubjectIdsByStudent.get(enr.studentId) ?? [])]);
      const isS2Admit = Number(enr.admissionSemester ?? 0) >= 2;

      const evalInputs: AnnualSubjectEvaluationInput[] = [];
      const pubVersionsMap = new Map<string, any>();

      for (const subjectId of allSubIds) {
        const meta = subjectMeta.get(subjectId);
        if (!meta) continue;
        const reg = bySub.get(subjectId);
        const s1Pub = semScores.get(`${enr.id}|${subjectId}|Semester 1`);
        const s2Pub = semScores.get(`${enr.id}|${subjectId}|Semester 2`);
        const s1Ext = extByStudentSemSub.get(`${enr.studentId}|Semester 1|${subjectId}`);
        const s2Ext = extByStudentSemSub.get(`${enr.studentId}|Semester 2|${subjectId}`);

        const s1Reg = (reg?.s1 && !isS2Admit) || s1Ext !== undefined || s1Pub !== undefined;
        const s2Reg = Boolean(reg?.s2) || s2Ext !== undefined || s2Pub !== undefined;

        const s1Val =
          isS2Admit && s1Ext !== undefined
            ? s1Ext
            : s1Pub
              ? round2(mean(s1Pub.scores)!)
              : s1Ext !== undefined
                ? s1Ext
                : null;
        const s2Val = s2Pub ? round2(mean(s2Pub.scores)!) : s2Ext !== undefined ? s2Ext : null;

        if (s1Pub) for (const [pk, pv] of s1Pub.pubs) pubVersionsMap.set(pk, pv);
        if (s2Pub) for (const [pk, pv] of s2Pub.pubs) pubVersionsMap.set(pk, pv);

        const sr = suppByEnrSub.get(`${enr.id}|${subjectId}`);
        let effectiveOverride: number | null = null;
        if (sr && ['Passed', 'Failed'].includes(sr.status) && sr.supplementaryScore !== null) {
          const rule = (sr.policyConfigSnapshotJson as any)?.scoreCalculationRule || policy.supplementaryPolicy.scoreCalculationRule;
          effectiveOverride = applySupplementaryScore(
            Number(sr.originalAnnualAverage),
            Number(sr.supplementaryScore),
            Number(sr.maxMarks || 100),
            rule,
          );
        }

        evalInputs.push({
          subjectId,
          code: meta.code,
          name: meta.name,
          semester1: s1Val,
          semester2: s2Val,
          semester1Registered: s1Reg,
          semester2Registered: s2Reg,
          originS1: isS2Admit && s1Ext !== undefined ? 'previous_school' : s1Pub ? 'mafed' : s1Ext !== undefined ? 'previous_school' : null,
          originS2: s2Pub ? 'mafed' : s2Ext !== undefined ? 'previous_school' : null,
          supplementaryScore: sr?.supplementaryScore !== null && sr?.supplementaryScore !== undefined ? Number(sr.supplementaryScore) : null,
          supplementaryStatus: sr?.status ?? null,
          effectiveAnnualAverage: effectiveOverride,
        });
      }

      const evalOut = evaluateAnnualProgressionRule({
        subjects: evalInputs.sort((a, b) => a.name.localeCompare(b.name)),
        subjectPassMark: policy.passingThreshold,
        joinedInSemester2: isS2Admit,
        gradeNumber: grade.gradeNumber,
        mathSubjectIds: policy.mathSubjectIds,
      });

      const enrSupps = suppAllByEnr.get(enr.id) ?? [];
      const suppApplied = enrSupps.some((x) => ['Passed', 'Failed'].includes(x.status));
      const hasCompletedSuppPending = enrSupps.some((x) => x.status === 'Completed');
      const hasAuthorizedSupp = enrSupps.some((x) => ['Authorized', 'Scheduled'].includes(x.status));

      let status = 'Pending';
      let progressionStatus = 'None';
      if (!evalOut.complete) {
        pendingCount += 1;
      } else if (evalOut.decisionOutcome === 'Pass') {
        passedCount += 1;
        status = 'Passed';
        progressionStatus = grade.gradeNumber >= 12 ? 'EligibleForGraduation' : 'EligibleForPromotion';
      } else {
        failedCount += 1;
        if (hasCompletedSuppPending) {
          status = 'SupplementaryPending';
          progressionStatus = 'None';
        } else if (hasAuthorizedSupp) {
          status = 'SupplementaryEligible';
          progressionStatus = 'None';
        } else {
          status = 'Failed';
          progressionStatus = 'EligibleForRepeating';
        }
      }

      const now = new Date();
      payloads.push({
        studentEnrollmentId: enr.id,
        studentId: enr.studentId,
        academicYearId,
        gradeId,
        sectionId: enr.sectionId,
        outcome: evalOut.decisionOutcome,
        data: {
          studentEnrollmentId: enr.id,
          studentId: enr.studentId,
          academicYearId,
          gradeId,
          sectionId: enr.sectionId,
          status,
          decisionOutcome: evalOut.decisionOutcome,
          progressionStatus,
          mathSubjectId: evalOut.mathSubjectId,
          mathAnnualAverage: evalOut.mathAnnualAverage !== null ? new Prisma.Decimal(evalOut.mathAnnualAverage) : null,
          mathPassed: evalOut.mathPassed,
          // English is not part of the decision; the columns stay for the history of earlier decisions.
          englishSubjectId: null,
          englishAnnualAverage: null,
          englishPassed: null,
          overallAnnualAverage: evalOut.overallAnnualAverage !== null ? new Prisma.Decimal(evalOut.overallAnnualAverage) : null,
          overallPassed: evalOut.overallPassed,
          passingThresholdUsed: new Prisma.Decimal(evalOut.passingThreshold),
          supplementaryApplied: suppApplied,
          failedSubjectIdsJson: evalOut.failedSubjects as unknown as Prisma.InputJsonValue,
          calculationDetailsJson: evalOut.details as unknown as Prisma.InputJsonValue,
          publicationVersionsJson: [...pubVersionsMap.values()] as unknown as Prisma.InputJsonValue,
          blockingReasonsJson: evalOut.blockingReasons as unknown as Prisma.InputJsonValue,
          evaluatedAt: now,
          evaluatedByUserId: evaluatorUserId ?? null,
        },
      });
    }

    if (payloads.length > 0) {
      const toCreate = payloads.filter((p) => !existingByEnr.has(p.studentEnrollmentId));
      const toUpdate = payloads.filter((p) => existingByEnr.has(p.studentEnrollmentId));
      await this.prisma.$transaction(async (tx) => {
        const hasCreateMany = typeof (tx.annualAcademicDecision as any).createMany === 'function';
        if (toCreate.length > 0 && hasCreateMany) {
          await (tx.annualAcademicDecision as any).createMany({
            data: toCreate.map((item) => item.data),
            skipDuplicates: true,
          });
        }
        const remaining = hasCreateMany ? toUpdate : payloads;
        if (remaining.length > 0 && typeof (tx as any).$executeRaw === 'function') {
          await this.upsertDecisions(tx, remaining.map((item) => item.data));
        } else if (remaining.length > 0) {
          await Promise.all(
            remaining.map((item) =>
              tx.annualAcademicDecision.upsert({
                where: { studentEnrollmentId: item.studentEnrollmentId },
                create: item.data,
                update: {
                  sectionId: item.sectionId,
                  status: item.data.status,
                  decisionOutcome: item.data.decisionOutcome,
                  progressionStatus: item.data.progressionStatus,
                  mathSubjectId: item.data.mathSubjectId,
                  mathAnnualAverage: item.data.mathAnnualAverage,
                  mathPassed: item.data.mathPassed,
                  englishSubjectId: item.data.englishSubjectId,
                  englishAnnualAverage: item.data.englishAnnualAverage,
                  englishPassed: item.data.englishPassed,
                  overallAnnualAverage: item.data.overallAnnualAverage,
                  overallPassed: item.data.overallPassed,
                  passingThresholdUsed: item.data.passingThresholdUsed,
                  supplementaryApplied: item.data.supplementaryApplied,
                  failedSubjectIdsJson: item.data.failedSubjectIdsJson,
                  calculationDetailsJson: item.data.calculationDetailsJson,
                  publicationVersionsJson: item.data.publicationVersionsJson,
                  blockingReasonsJson: item.data.blockingReasonsJson,
                  evaluatedAt: item.data.evaluatedAt,
                  evaluatedByUserId: item.data.evaluatedByUserId,
                },
              }),
            ),
          );
        }
      }, { timeout: 30000 });

      bumpSyncEpoch('results');
      bumpSyncEpoch('registrar');
      bumpSyncEpoch('students');
      bumpSyncEpoch('parents');
      this.realtime?.publish({ domain: 'results', action: 'ANNUAL_DECISIONS_EVALUATED', actorCode: ActorCode.ACT_04 });
      this.realtime?.publish({ domain: 'registrar', action: 'ANNUAL_DECISIONS_EVALUATED', actorCode: ActorCode.ACT_04 });
    }

    return {
      evaluated: enrollments.length,
      updated: payloads.length,
      passed: passedCount,
      failed: failedCount,
      pending: pendingCount,
    };
  }

  /**
   * Decides again for one student after their previous-school marks or admission semester changed, so that no decision
   * outlives the marks it was made from. Only years that already have a decision; confirmed ones stay untouched.
   */
  async reevaluateStudent(studentId: string, evaluatorUserId?: string): Promise<void> {
    const open = await this.prisma.annualAcademicDecision.findMany({
      where: { studentId, progressionEnrollmentId: null, status: { notIn: [...FINALIZED_PROGRESSION_STATUSES] } },
      select: { studentEnrollmentId: true, academicYearId: true, gradeId: true },
    });
    for (const d of open) await this.evaluateAcademicYearGrade(d.academicYearId, d.gradeId, evaluatorUserId, [d.studentEnrollmentId]);
  }

  /**
   * Decisions stored under an earlier promotion rule are evaluated again from the same published marks. Confirmed
   * promotions, repetitions and graduations are never changed. Returns how many decisions were evaluated.
   */
  async refreshOutdatedDecisions(): Promise<number> {
    const outdated = await this.prisma.$queryRaw<Array<{ academic_year_id: string; grade_id: string; enrollments: string[] }>>`
      SELECT d.academic_year_id::text, d.grade_id::text, array_agg(d.student_enrollment_id::text) AS enrollments
      FROM annual_academic_decision d
      JOIN student_enrollment se ON se.id = d.student_enrollment_id
        AND se.academic_year_id = d.academic_year_id AND se.grade_id = d.grade_id
      WHERE d.progression_enrollment_id IS NULL
        AND d.status <> ALL(${[...FINALIZED_PROGRESSION_STATUSES]}::text[])
        AND se.status = ANY(${ACTIVE_ENROLLMENT}::text[])
        AND jsonb_array_length(COALESCE(d.calculation_details_json, '[]'::jsonb)) > 0
        AND NOT d.calculation_details_json @> ${JSON.stringify([{ ruleVersion: PROMOTION_RULE_VERSION }])}::jsonb
      GROUP BY d.academic_year_id, d.grade_id`;
    let count = 0;
    for (const g of outdated) {
      count += (await this.evaluateAcademicYearGrade(g.academic_year_id, g.grade_id, undefined, g.enrollments)).updated;
    }
    return count;
  }

  /** Re-evaluated decisions in one statement (one per student made a whole-grade evaluation wait on every row). */
  private async upsertDecisions(tx: Prisma.TransactionClient, rows: Prisma.AnnualAcademicDecisionUncheckedCreateInput[]) {
    for (let i = 0; i < rows.length; i += 500) {
      const json = JSON.stringify(rows.slice(i, i + 500));
      await tx.$executeRaw`
        INSERT INTO annual_academic_decision (
          id, student_enrollment_id, student_id, academic_year_id, grade_id, section_id, status, decision_outcome, progression_status,
          math_subject_id, math_annual_average, math_passed, english_subject_id, english_annual_average, english_passed,
          overall_annual_average, overall_passed, passing_threshold_used, supplementary_applied, failed_subject_ids_json,
          calculation_details_json, publication_versions_json, blocking_reasons_json, evaluated_at, evaluated_by_user_id, created_at, updated_at)
        SELECT gen_random_uuid(), x."studentEnrollmentId", x."studentId", x."academicYearId", x."gradeId", x."sectionId", x.status,
          x."decisionOutcome", x."progressionStatus", x."mathSubjectId", x."mathAnnualAverage", x."mathPassed", x."englishSubjectId",
          x."englishAnnualAverage", x."englishPassed", x."overallAnnualAverage", x."overallPassed", x."passingThresholdUsed",
          x."supplementaryApplied", x."failedSubjectIdsJson", x."calculationDetailsJson", x."publicationVersionsJson",
          x."blockingReasonsJson", x."evaluatedAt", x."evaluatedByUserId", NOW(), NOW()
        FROM jsonb_to_recordset(${json}::jsonb) AS x(
          "studentEnrollmentId" uuid, "studentId" uuid, "academicYearId" uuid, "gradeId" uuid, "sectionId" uuid, status text,
          "decisionOutcome" text, "progressionStatus" text, "mathSubjectId" uuid, "mathAnnualAverage" numeric, "mathPassed" boolean,
          "englishSubjectId" uuid, "englishAnnualAverage" numeric, "englishPassed" boolean, "overallAnnualAverage" numeric,
          "overallPassed" boolean, "passingThresholdUsed" numeric, "supplementaryApplied" boolean, "failedSubjectIdsJson" jsonb,
          "calculationDetailsJson" jsonb, "publicationVersionsJson" jsonb, "blockingReasonsJson" jsonb, "evaluatedAt" timestamptz,
          "evaluatedByUserId" uuid)
        ON CONFLICT (student_enrollment_id) DO UPDATE SET
          section_id = EXCLUDED.section_id, status = EXCLUDED.status, decision_outcome = EXCLUDED.decision_outcome,
          progression_status = EXCLUDED.progression_status, math_subject_id = EXCLUDED.math_subject_id,
          math_annual_average = EXCLUDED.math_annual_average, math_passed = EXCLUDED.math_passed,
          english_subject_id = EXCLUDED.english_subject_id, english_annual_average = EXCLUDED.english_annual_average,
          english_passed = EXCLUDED.english_passed, overall_annual_average = EXCLUDED.overall_annual_average,
          overall_passed = EXCLUDED.overall_passed, passing_threshold_used = EXCLUDED.passing_threshold_used,
          supplementary_applied = EXCLUDED.supplementary_applied, failed_subject_ids_json = EXCLUDED.failed_subject_ids_json,
          calculation_details_json = EXCLUDED.calculation_details_json, publication_versions_json = EXCLUDED.publication_versions_json,
          blocking_reasons_json = EXCLUDED.blocking_reasons_json, evaluated_at = EXCLUDED.evaluated_at,
          evaluated_by_user_id = EXCLUDED.evaluated_by_user_id, updated_at = NOW()`;
    }
  }

  /**
   * Registrar workspace for "Student Promotion and Re-registration":
   * returns Eligible for Promotion, Failed / Not Eligible for Promotion, and Pending Results.
   */
  async getProgressionWorkspace(filter: {
    academicYearId?: string;
    gradeId?: string;
    sectionId?: string;
    q?: string;
  }) {
    const [years, grades, streams, policy, populated] = await Promise.all([
      this.prisma.academicYear.findMany({
        orderBy: [{ isCurrent: 'desc' }, { startDate: 'desc' }],
        take: 50,
      }),
      this.prisma.grade.findMany({
        where: { isActive: true, gradeNumber: { gte: 9, lte: 12 } },
        orderBy: { gradeNumber: 'asc' },
        take: 20,
      }),
      this.prisma.stream.findMany({ orderBy: { name: 'asc' }, take: 20 }),
      this.loadPolicyContext(),
      // Which years have students: decides the default year when none is asked for.
      !filter.academicYearId && typeof this.prisma.studentEnrollment.groupBy === 'function'
        ? this.prisma.studentEnrollment.groupBy({
            by: ['academicYearId'],
            where: { status: { in: ACTIVE_ENROLLMENT } },
            _count: { id: true },
          })
        : Promise.resolve([]),
    ]);

    const currentYear = years.find((y) => y.isCurrent) ?? years[0] ?? null;
    let sourceYear =
      (filter.academicYearId && years.find((y) => y.id === filter.academicYearId)) ?? currentYear;
    if (!filter.academicYearId && sourceYear && years.length > 1) {
      const popIds = new Set(populated.filter((p) => p._count.id > 0).map((p) => p.academicYearId));
      if (!popIds.has(sourceYear.id)) sourceYear = years.find((y) => popIds.has(y.id)) ?? sourceYear;
    }
    const sourceGrade = (filter.gradeId && grades.find((g) => g.id === filter.gradeId)) ?? grades[0] ?? null;

    if (!sourceYear || !sourceGrade) {
      return {
        academicYears: years,
        targetAcademicYears: [],
        grades,
        nextGrade: null,
        streams,
        sourceSections: [],
        targetSections: [],
        policy,
        summary: { eligibleCount: 0, failedCount: 0, pendingCount: 0, totalCount: 0 },
        eligibleForPromotion: [],
        failedNotEligible: [],
        pendingResults: [],
      };
    }

    const nextGrade = grades.find((g) => g.gradeNumber === sourceGrade.gradeNumber + 1) ?? null;
    const targetYears = years
      .filter(
        (y) =>
          new Date(y.startDate).getTime() > new Date(sourceYear.startDate).getTime() &&
          !['Closed', 'Archived'].includes(y.status),
      )
      // The very next year first: it is the one offered, and the one students choose their stream for.
      .sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime());
    const targetYearIds = targetYears.map((y) => y.id);
    const targetGradeIds = [...new Set([sourceGrade.id, ...(nextGrade ? [nextGrade.id] : [])])];

    const inScope = {
      academicYearId: sourceYear.id,
      gradeId: sourceGrade.id,
      ...(filter.sectionId ? { sectionId: filter.sectionId } : {}),
    };
    // Decisions, the students they are about and their supplementary exams are read side by side: as nested
    // relations they were five lookups one after the other.
    const loadDecisions = async () => {
      const [rows, people, exams] = await Promise.all([
        this.prisma.annualAcademicDecision.findMany({
          where: inScope,
          // The breakdown of every subject is large and read per student when opened (getDecisionDetail).
          omit: { calculationDetailsJson: true, publicationVersionsJson: true, blockingReasonsJson: true },
          orderBy: [{ updatedAt: 'desc' }],
          take: 2500,
        }),
        this.prisma.$queryRaw<
          Array<{
            decisionId: string; studentCode: string; lifecycleStatus: string; name: string;
            enrollmentStatus: string; streamId: string | null; admissionSemester: number | null; reasons: unknown;
            awaitingApproval: string | null; hasAccount: boolean;
          }>
        >`
          SELECT d.id::text AS "decisionId", s.student_code AS "studentCode", s.current_lifecycle_status AS "lifecycleStatus",
                 CONCAT_WS(' ', NULLIF(p.first_name, ''), NULLIF(p.middle_name, ''), NULLIF(p.last_name, '')) AS name,
                 se.status AS "enrollmentStatus", se.stream_id::text AS "streamId", se.admission_semester AS "admissionSemester",
                 (SELECT c.kind FROM student_status_case c WHERE c.student_id = d.student_id AND c.status = 'PendingApproval') AS "awaitingApproval",
                 EXISTS (SELECT 1 FROM user_account u WHERE u.person_id = s.person_id AND u.status = 'Active') AS "hasAccount",
                 -- The list shows the first three reasons; opening the student loads the full breakdown.
                 jsonb_path_query_array(d.blocking_reasons_json, '$[0 to 2]') AS reasons
          FROM annual_academic_decision d
          JOIN student s ON s.id = d.student_id
          JOIN person p ON p.id = s.person_id
          JOIN student_enrollment se ON se.id = d.student_enrollment_id
          WHERE d.academic_year_id = ${sourceYear.id}::uuid AND d.grade_id = ${sourceGrade.id}::uuid
            ${filter.sectionId ? Prisma.sql`AND d.section_id = ${filter.sectionId}::uuid` : Prisma.empty}`,
        this.prisma.supplementaryExamRecord.findMany({
          where: { annualDecision: inScope, status: { not: 'Cancelled' } },
          include: { subject: { select: { id: true, code: true, name: true } } },
          orderBy: [{ attemptNo: 'asc' }, { createdAt: 'asc' }],
          take: 5000,
        }),
      ]);
      const personOf = new Map(people.map((x) => [x.decisionId, x]));
      // A decision written between the reads appears on the next refresh.
      return rows.flatMap((d) => {
        const person = personOf.get(d.id);
        return person ? [{ ...d, person, supplementaryExams: exams.filter((x) => x.annualDecisionId === d.id) }] : [];
      });
    };
    const loadTargetSections = async () => {
      if (targetYearIds.length === 0) return { targetSections: [], occupiedCounts: [] };
      const targetSections = await this.prisma.section.findMany({
        where: { academicYearId: { in: targetYearIds }, gradeId: { in: targetGradeIds }, isActive: true },
        select: { id: true, name: true, academicYearId: true, gradeId: true, streamId: true, capacity: true },
        orderBy: { name: 'asc' },
        take: 500,
      });
      const occupiedCounts = targetSections.length
        ? await this.prisma.studentEnrollment.groupBy({
            by: ['sectionId'],
            where: { sectionId: { in: targetSections.map((s) => s.id) }, status: { in: ['Active', 'Repeating'] } },
            _count: { id: true },
          })
        : [];
      return { targetSections, occupiedCounts };
    };

    const [undecided, loadedDecisions, sourceSections, { targetSections, occupiedCounts }] = await Promise.all([
      this.prisma.studentEnrollment.findFirst({
        where: {
          academicYearId: sourceYear.id,
          gradeId: sourceGrade.id,
          status: { in: ACTIVE_ENROLLMENT },
          // Without a decision for this very year and grade (a decision of another grade does not count).
          OR: [
            { annualDecision: { is: null } },
            {
              annualDecision: {
                is: { OR: [{ academicYearId: { not: sourceYear.id } }, { gradeId: { not: sourceGrade.id } }] },
              },
            },
          ],
        },
        select: { id: true },
      }),
      loadDecisions(),
      this.prisma.section.findMany({
        where: { academicYearId: sourceYear.id, gradeId: sourceGrade.id, isActive: true },
        select: { id: true, name: true, capacity: true, streamId: true },
        orderBy: { name: 'asc' },
        take: 100,
      }),
      loadTargetSections(),
    ]);

    // Ensure every active/completed enrollment in scope has a persisted decision record on first load.
    let decisions = loadedDecisions;
    if (undecided) {
      await this.evaluateAcademicYearGrade(sourceYear.id, sourceGrade.id);
      decisions = await loadDecisions();
    }
    // Only students about to enter the streams have a choice to show.
    const streamChoices = nextGrade?.requiresStream
      ? await readStreamChoices(this.prisma, decisions.map((d) => d.studentId), targetYearIds)
      : new Map<string, { streamId: string; byStudent: boolean; academicYearId: string }>();
    const occupiedBySec = new Map(occupiedCounts.map((o) => [o.sectionId!, o._count.id]));
    const secNameById = new Map([...sourceSections, ...targetSections].map((s) => [s.id, s.name]));
    const yearById = new Map(years.map((y) => [y.id, y]));
    const gradeById = new Map(grades.map((g) => [g.id, g]));

    const queryText = String(filter.q ?? '').trim().toLowerCase();
    const mapped = decisions
      .map((d) => {
        const targetYear = d.targetAcademicYearId ? yearById.get(d.targetAcademicYearId) : null;
        const targetGrade = d.targetGradeId ? gradeById.get(d.targetGradeId) : null;
        const targetSectionName = d.targetSectionId ? secNameById.get(d.targetSectionId) ?? null : null;

        return {
          id: d.id,
          studentEnrollmentId: d.studentEnrollmentId,
          studentId: d.studentId,
          studentCode: d.person.studentCode,
          studentName: d.person.name || d.person.studentCode,
          lifecycleStatus: d.person.lifecycleStatus,
          /** Transfer, Withdrawal or Graduation waiting for the Director. */
          awaitingApproval: d.person.awaitingApproval ?? null,
          enrollmentStatus: d.person.enrollmentStatus,
          admissionSemester: d.person.admissionSemester,
          streamId: d.person.streamId,
          /** The stream chosen for the next grade, and for which year; null while the student has not chosen. */
          streamChoice: streamChoices.get(d.studentId) ?? null,
          /** Can sign in, so chooses the stream in the student portal. */
          hasAccount: Boolean(d.person.hasAccount),
          academicYearId: d.academicYearId,
          academicYearName: sourceYear.name || sourceYear.code,
          gradeId: d.gradeId,
          gradeNumber: sourceGrade.gradeNumber,
          gradeName: sourceGrade.name,
          sectionId: d.sectionId,
          sectionName: d.sectionId ? secNameById.get(d.sectionId) ?? null : null,
          status: d.status,
          decisionOutcome: d.decisionOutcome,
          progressionStatus: d.progressionStatus,
          mathAnnualAverage: d.mathAnnualAverage !== null ? Number(d.mathAnnualAverage) : null,
          mathPassed: d.mathPassed,
          overallAnnualAverage: d.overallAnnualAverage !== null ? Number(d.overallAnnualAverage) : null,
          overallPassed: d.overallPassed,
          passingThresholdUsed: Number(d.passingThresholdUsed),
          supplementaryApplied: d.supplementaryApplied,
          failedSubjects: Array.isArray(d.failedSubjectIdsJson) ? d.failedSubjectIdsJson : [],
          blockingReasons: Array.isArray(d.person.reasons) ? (d.person.reasons as string[]) : [],
          evaluatedAt: d.evaluatedAt?.toISOString() ?? null,
          progressionEnrollmentId: d.progressionEnrollmentId,
          targetAcademicYearName: targetYear?.name || targetYear?.code || null,
          targetGradeName: targetGrade?.name || null,
          targetSectionName,
          progressedAt: d.progressedAt?.toISOString() ?? null,
          progressionNotes: d.progressionNotes,
          supplementaryExams: d.supplementaryExams.map((sr) => ({
            id: sr.id,
            subjectId: sr.subjectId,
            subjectCode: sr.subject.code,
            subjectName: sr.subject.name,
            attemptNo: sr.attemptNo,
            status: sr.status,
            originalAnnualAverage: Number(sr.originalAnnualAverage),
            supplementaryScore: sr.supplementaryScore !== null ? Number(sr.supplementaryScore) : null,
            maxMarks: Number(sr.maxMarks),
            passingMarkRequired: sr.passingMarkRequired !== null ? Number(sr.passingMarkRequired) : null,
            examDate: sr.examDate ? sr.examDate.toISOString().slice(0, 10) : null,
            remarks: sr.remarks,
            gradedAt: sr.gradedAt?.toISOString() ?? null,
            recalculatedAt: sr.recalculatedAt?.toISOString() ?? null,
          })),
        };
      })
      .filter((row) => !queryText || row.studentName.toLowerCase().includes(queryText) || row.studentCode.toLowerCase().includes(queryText))
      .sort((a, b) => a.studentName.localeCompare(b.studentName));

    const eligibleForPromotion = mapped.filter((r) => r.decisionOutcome === 'Pass');
    const failedNotEligible = mapped.filter((r) => r.decisionOutcome === 'Fail');
    const pendingResults = mapped.filter((r) => r.decisionOutcome === 'Pending');

    return {
      academicYears: years.map((y) => ({ id: y.id, code: y.code, name: y.name, status: y.status, isCurrent: y.isCurrent })),
      selectedAcademicYearId: sourceYear.id,
      targetAcademicYears: targetYears.map((y) => ({ id: y.id, code: y.code, name: y.name, status: y.status })),
      grades,
      selectedGradeId: sourceGrade.id,
      nextGrade,
      streams,
      sourceSections,
      targetSections: targetSections.map((s) => ({
        ...s,
        occupied: occupiedBySec.get(s.id) ?? 0,
      })),
      policy,
      summary: {
        eligibleCount: eligibleForPromotion.length,
        failedCount: failedNotEligible.length,
        pendingCount: pendingResults.length,
        totalCount: mapped.length,
      },
      eligibleForPromotion,
      failedNotEligible,
      pendingResults,
    };
  }

  async getDecisionDetail(decisionId: string) {
    assertUuid(decisionId, 'decisionId');
    const decision = await this.prisma.annualAcademicDecision.findUnique({
      where: { id: decisionId },
      include: {
        student: {
          select: {
            id: true,
            studentCode: true,
            person: { select: { firstName: true, middleName: true, lastName: true } },
          },
        },
        academicYear: { select: { id: true, name: true, code: true } },
        grade: { select: { id: true, name: true, gradeNumber: true } },
        supplementaryExams: {
          include: { subject: { select: { id: true, code: true, name: true } } },
          orderBy: [{ createdAt: 'asc' }],
        },
      },
    });
    if (!decision) throw Errors.notFound('Annual academic decision not found.');
    return decision;
  }

  /**
   * Authorizes a Failed student for supplementary examination(s) in specific failed subject(s),
   * storing separate SupplementaryExamRecord entries without modifying original published marks.
   */
  async authorizeSupplementaryExam(
    decisionId: string,
    dto: { subjectIds: string[]; examDate?: string; remarks?: string },
    caller: { userId: string; actorCode: string },
  ) {
    assertUuid(decisionId, 'decisionId');
    const subjectIds = Array.isArray(dto?.subjectIds)
      ? [...new Set(dto.subjectIds.map((s) => String(s || '').trim()).filter((s) => UUID_RE.test(s)))]
      : [];
    if (subjectIds.length === 0) {
      throw Errors.validation('Select at least one failed subject for the supplementary examination.');
    }

    const [decision, policy] = await Promise.all([
      this.prisma.annualAcademicDecision.findUnique({
        where: { id: decisionId },
        include: { supplementaryExams: { where: { status: { not: 'Cancelled' } } } },
      }),
      this.loadPolicyContext(),
    ]);
    if (!decision) throw Errors.notFound('Annual academic decision not found.');
    if (decision.progressionEnrollmentId || FINALIZED_PROGRESSION_STATUSES.has(decision.status)) {
      throw Errors.conflict('Progression has already been confirmed for this enrollment.', 'PROGRESSION_ALREADY_COMPLETED');
    }
    if (decision.decisionOutcome !== 'Fail') {
      throw Errors.conflict(
        'Supplementary examinations can only be authorized for students with a Failed annual decision.',
        'SUPPLEMENTARY_NOT_FAILED',
      );
    }

    const failedList = Array.isArray(decision.failedSubjectIdsJson)
      ? (decision.failedSubjectIdsJson as Array<{ subjectId: string; name: string; annualAverage: number }>)
      : [];
    const failedMap = new Map(failedList.map((f) => [f.subjectId, f]));
    for (const sid of subjectIds) {
      if (!failedMap.has(sid)) {
        throw Errors.validation(`Subject ${sid} is not among this student's failed subjects.`);
      }
    }

    const suppPolicy = policy.supplementaryPolicy;
    if (suppPolicy.configured && suppPolicy.maxFailedSubjectsAllowed !== null) {
      if (failedList.length > suppPolicy.maxFailedSubjectsAllowed) {
        throw Errors.conflict(
          `School supplementary policy permits at most ${suppPolicy.maxFailedSubjectsAllowed} failed subject(s); this student failed ${failedList.length}.`,
          'SUPPLEMENTARY_POLICY_LIMIT_EXCEEDED',
        );
      }
    }

    const examDate = dto.examDate ? new Date(dto.examDate) : null;
    if (examDate && Number.isNaN(examDate.getTime())) {
      throw Errors.validation('Invalid supplementary examination date.');
    }

    const rowsToCreate = subjectIds.map((sid) => {
      const failed = failedMap.get(sid)!;
      const existingForSub = decision.supplementaryExams.filter((x) => x.subjectId === sid);
      if (existingForSub.some((x) => ['Authorized', 'Scheduled', 'Completed'].includes(x.status))) {
        throw Errors.conflict(`An active supplementary exam is already recorded for ${failed.name}.`);
      }
      const attemptNo = existingForSub.reduce((m, x) => Math.max(m, x.attemptNo), 0) + 1;
      if (suppPolicy.configured && suppPolicy.maxAttempts !== null && attemptNo > suppPolicy.maxAttempts) {
        throw Errors.conflict(
          `Maximum supplementary attempts (${suppPolicy.maxAttempts}) reached for ${failed.name}.`,
          'SUPPLEMENTARY_MAX_ATTEMPTS',
        );
      }
      return {
        annualDecisionId: decision.id,
        studentEnrollmentId: decision.studentEnrollmentId,
        studentId: decision.studentId,
        academicYearId: decision.academicYearId,
        gradeId: decision.gradeId,
        subjectId: sid,
        attemptNo,
        status: examDate ? 'Scheduled' : 'Authorized',
        originalAnnualAverage: new Prisma.Decimal(failed.annualAverage),
        maxMarks: new Prisma.Decimal(100),
        examDate,
        remarks: dto.remarks?.trim() || null,
        authorizedByUserId: caller.userId,
      };
    });

    const created = await this.prisma.$transaction(async (tx) => {
      const out = await tx.supplementaryExamRecord.createManyAndReturn({ data: rowsToCreate });

      await tx.annualAcademicDecision.update({
        where: { id: decision.id },
        data: {
          status: 'SupplementaryEligible',
          progressionStatus: 'None',
        },
      });

      await this.audit.log(
        {
          actorUserId: caller.userId,
          actorCode: caller.actorCode,
          action: 'SUPPLEMENTARY_EXAM_AUTHORIZED',
          entityType: 'AnnualAcademicDecision',
          entityId: decision.id,
          afterState: { subjectIds, examDate: dto.examDate || null, count: out.length },
        },
        tx,
      );
      await emitStudentNewsTx(tx, [
        {
          news: 'SupplementaryExam',
          studentEnrollmentId: decision.studentEnrollmentId,
          recordId: out.map((r) => r.id).sort()[0]!,
          subjects: subjectIds.map((sid) => failedMap.get(sid)!.name),
          examDate: examDate ? examDate.toISOString().slice(0, 10) : null,
        },
      ]);
      return out;
    });

    bumpSyncEpoch('registrar');
    bumpSyncEpoch('results');
    bumpSyncEpoch('students');
    bumpSyncEpoch('parents');
    this.realtime?.publish({ domain: 'registrar', action: 'SUPPLEMENTARY_AUTHORIZED', targetStudentId: decision.studentId });
    this.realtime?.publish({ domain: 'students', action: 'SUPPLEMENTARY_AUTHORIZED', targetStudentId: decision.studentId });
    return { records: created };
  }

  /** Records a separate supplementary examination score (never modifying original published marks). */
  async recordSupplementaryScore(
    recordId: string,
    dto: { score: number; examDate?: string; remarks?: string },
    caller: { userId: string; actorCode: string },
  ) {
    assertUuid(recordId, 'recordId');
    const score = Number(dto?.score);
    const record = await this.prisma.supplementaryExamRecord.findUnique({
      where: { id: recordId },
      include: { annualDecision: true },
    });
    if (!record) throw Errors.notFound('Supplementary exam record not found.');
    if (record.annualDecision.progressionEnrollmentId) {
      throw Errors.conflict('Progression has already been confirmed for this student.', 'PROGRESSION_ALREADY_COMPLETED');
    }
    if (!['Authorized', 'Scheduled', 'Completed'].includes(record.status)) {
      throw Errors.conflict(`Supplementary exam score cannot be edited in status '${record.status}'.`);
    }
    const maxMarks = Number(record.maxMarks || 100);
    if (!Number.isFinite(score) || score < 0 || score > maxMarks) {
      throw Errors.validation(`Supplementary score must be between 0 and ${maxMarks}.`);
    }
    const examDate = dto.examDate ? new Date(dto.examDate) : record.examDate;

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.supplementaryExamRecord.update({
        where: { id: recordId },
        data: {
          supplementaryScore: new Prisma.Decimal(round2(score)),
          examDate,
          remarks: dto.remarks?.trim() || record.remarks,
          status: 'Completed',
          gradedByUserId: caller.userId,
          gradedAt: new Date(),
        },
      });
      await tx.annualAcademicDecision.update({
        where: { id: record.annualDecisionId },
        data: { status: 'SupplementaryPending', progressionStatus: 'None' },
      });
      await this.audit.log(
        {
          actorUserId: caller.userId,
          actorCode: caller.actorCode,
          action: 'SUPPLEMENTARY_SCORE_RECORDED',
          entityType: 'SupplementaryExamRecord',
          entityId: record.id,
          afterState: { score: round2(score), maxMarks, subjectId: record.subjectId },
        },
        tx,
      );
      return saved;
    });

    bumpSyncEpoch('registrar');
    bumpSyncEpoch('results');
    bumpSyncEpoch('students');
    this.realtime?.publish({ domain: 'registrar', action: 'SUPPLEMENTARY_SCORE_RECORDED', targetStudentId: record.studentId });
    return updated;
  }

  /**
   * Recalculates final annual eligibility after completed supplementary exam(s).
   * Explicitly requires an approved supplementary policy in SystemConfig before finalizing any supplementary result.
   */
  async evaluateSupplementaryDecision(
    decisionId: string,
    caller: { userId: string; actorCode: string },
  ) {
    assertUuid(decisionId, 'decisionId');
    const [decision, policy, grade] = await Promise.all([
      this.prisma.annualAcademicDecision.findUnique({
        where: { id: decisionId },
        include: {
          supplementaryExams: { where: { status: { not: 'Cancelled' } }, orderBy: [{ attemptNo: 'desc' }] },
          studentEnrollment: { select: { admissionSemester: true } },
        },
      }),
      this.loadPolicyContext(),
      this.prisma.annualAcademicDecision.findUnique({
        where: { id: decisionId },
        select: { grade: { select: { gradeNumber: true } } },
      }),
    ]);
    if (!decision) throw Errors.notFound('Annual academic decision not found.');
    if (decision.progressionEnrollmentId || FINALIZED_PROGRESSION_STATUSES.has(decision.status)) {
      throw Errors.conflict('Progression has already been confirmed for this student.', 'PROGRESSION_ALREADY_COMPLETED');
    }

    const suppPolicy = policy.supplementaryPolicy;
    if (!suppPolicy.configured || suppPolicy.passingMark === null) {
      throw Errors.illegalState(
        'Cannot finalize supplementary decision: no approved institutional Supplementary Examination Policy is configured yet. An authorized Director must set the supplementary passing mark, max attempts, and calculation rule in Academic Policies.',
        'SUPPLEMENTARY_POLICY_NOT_CONFIGURED',
      );
    }

    const completed = decision.supplementaryExams.filter((x) => x.status === 'Completed');
    if (completed.length === 0) {
      throw Errors.conflict('Record supplementary examination score(s) before recalculating final eligibility.', 'NO_COMPLETED_SUPPLEMENTARY');
    }

    const details = Array.isArray(decision.calculationDetailsJson) ? (decision.calculationDetailsJson as Array<any>) : [];
    const latestSuppBySub = new Map<string, (typeof decision.supplementaryExams)[number]>();
    for (const sr of decision.supplementaryExams) {
      if (!latestSuppBySub.has(sr.subjectId)) latestSuppBySub.set(sr.subjectId, sr);
    }

    const suppOutcomes: Array<{ id: string; passed: boolean; effectiveAverage: number }> = [];
    const updatedInputs: AnnualSubjectEvaluationInput[] = details.map((d) => {
      const sr = latestSuppBySub.get(d.subjectId);
      let effectiveAverage = d.effectiveAnnualAverage ?? d.originalAnnualAverage;
      let suppStatus = sr?.status ?? d.supplementaryStatus ?? null;
      let suppScore = d.supplementaryScore ?? null;
      if (sr && sr.supplementaryScore !== null && ['Completed', 'Passed', 'Failed'].includes(sr.status)) {
        const rawScore = Number(sr.supplementaryScore);
        const maxM = Number(sr.maxMarks || 100);
        const pct = maxM > 0 ? round2((rawScore / maxM) * 100) : rawScore;
        const suppPassed = pct >= suppPolicy.passingMark!;
        effectiveAverage = applySupplementaryScore(
          Number(sr.originalAnnualAverage),
          rawScore,
          maxM,
          suppPolicy.scoreCalculationRule,
        );
        suppStatus = suppPassed ? 'Passed' : 'Failed';
        suppScore = rawScore;
        suppOutcomes.push({ id: sr.id, passed: suppPassed, effectiveAverage });
      }
      return {
        subjectId: d.subjectId,
        code: d.code,
        name: d.name,
        semester1: d.semester1,
        semester2: d.semester2,
        semester1Registered: Boolean(d.semester1Registered),
        semester2Registered: Boolean(d.semester2Registered),
        originS1: d.originS1 ?? null,
        originS2: d.originS2 ?? null,
        supplementaryScore: suppScore,
        supplementaryStatus: suppStatus,
        effectiveAnnualAverage: effectiveAverage,
      };
    });

    const evalOut = evaluateAnnualProgressionRule({
      subjects: updatedInputs,
      subjectPassMark: policy.passingThreshold,
      joinedInSemester2: Number(decision.studentEnrollment?.admissionSemester ?? 0) >= 2,
      gradeNumber: grade?.grade.gradeNumber ?? null,
      mathSubjectIds: policy.mathSubjectIds,
    });

    const anyPendingMore = decision.supplementaryExams.some((x) => ['Authorized', 'Scheduled'].includes(x.status));
    const gradeNumber = grade?.grade.gradeNumber ?? 9;
    const finalStatus =
      evalOut.decisionOutcome === 'Pass'
        ? 'Passed'
        : anyPendingMore
          ? 'SupplementaryEligible'
          : 'Failed';
    const progressionStatus =
      evalOut.decisionOutcome === 'Pass'
        ? gradeNumber >= 12
          ? 'EligibleForGraduation'
          : 'EligibleForPromotion'
        : anyPendingMore
          ? 'None'
          : 'EligibleForRepeating';

    const result = await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const passedSuppIds = suppOutcomes.filter((s) => s.passed).map((s) => s.id);
      const failedSuppIds = suppOutcomes.filter((s) => !s.passed).map((s) => s.id);
      if (passedSuppIds.length > 0) {
        await tx.supplementaryExamRecord.updateMany({
          where: { id: { in: passedSuppIds } },
          data: {
            status: 'Passed',
            passingMarkRequired: new Prisma.Decimal(suppPolicy.passingMark!),
            policyConfigSnapshotJson: suppPolicy as unknown as Prisma.InputJsonValue,
            recalculatedAt: now,
          },
        });
      }
      if (failedSuppIds.length > 0) {
        await tx.supplementaryExamRecord.updateMany({
          where: { id: { in: failedSuppIds } },
          data: {
            status: 'Failed',
            passingMarkRequired: new Prisma.Decimal(suppPolicy.passingMark!),
            policyConfigSnapshotJson: suppPolicy as unknown as Prisma.InputJsonValue,
            recalculatedAt: now,
          },
        });
      }

      const savedDecision = await tx.annualAcademicDecision.update({
        where: { id: decision.id },
        data: {
          status: finalStatus,
          decisionOutcome: evalOut.decisionOutcome,
          progressionStatus,
          mathAnnualAverage: evalOut.mathAnnualAverage !== null ? new Prisma.Decimal(evalOut.mathAnnualAverage) : null,
          mathPassed: evalOut.mathPassed,
          englishSubjectId: null,
          englishAnnualAverage: null,
          englishPassed: null,
          overallAnnualAverage: evalOut.overallAnnualAverage !== null ? new Prisma.Decimal(evalOut.overallAnnualAverage) : null,
          overallPassed: evalOut.overallPassed,
          passingThresholdUsed: new Prisma.Decimal(evalOut.passingThreshold),
          supplementaryApplied: true,
          failedSubjectIdsJson: evalOut.failedSubjects as unknown as Prisma.InputJsonValue,
          calculationDetailsJson: evalOut.details as unknown as Prisma.InputJsonValue,
          evaluatedAt: now,
          evaluatedByUserId: caller.userId,
        },
      });

      await this.audit.log(
        {
          actorUserId: caller.userId,
          actorCode: caller.actorCode,
          action: 'SUPPLEMENTARY_DECISION_EVALUATED',
          entityType: 'AnnualAcademicDecision',
          entityId: decision.id,
          afterState: { finalStatus, decisionOutcome: evalOut.decisionOutcome, progressionStatus },
        },
        tx,
      );
      // Announced once every subject is decided, not subject by subject.
      if (finalStatus !== 'SupplementaryEligible') {
        await emitStudentNewsTx(tx, [
          { news: 'SupplementaryResult', studentEnrollmentId: decision.studentEnrollmentId, recordId: completed.map((r) => r.id).sort()[0]! },
        ]);
      }
      return savedDecision;
    });

    bumpSyncEpoch('registrar');
    bumpSyncEpoch('results');
    bumpSyncEpoch('students');
    bumpSyncEpoch('parents');
    this.realtime?.publish({ domain: 'results', action: 'SUPPLEMENTARY_DECISION_EVALUATED', targetStudentId: decision.studentId });
    this.realtime?.publish({ domain: 'students', action: 'SUPPLEMENTARY_DECISION_EVALUATED', targetStudentId: decision.studentId });
    return result;
  }

  /** Promotes a Passed student (Grades 9-11 -> Grade + 1) into the next academic year atomically. */
  async confirmPromotion(
    decisionId: string,
    dto: { targetAcademicYearId?: string; targetGradeId?: string; targetSectionId?: string; targetStreamId?: string; notes?: string },
    caller: { userId: string; actorCode: string },
  ) {
    assertUuid(decisionId, 'decisionId');
    const decision = await this.prisma.annualAcademicDecision.findUnique({
      where: { id: decisionId },
      include: {
        student: { select: { id: true, studentCode: true, currentLifecycleStatus: true } },
        studentEnrollment: { select: { id: true, status: true, streamId: true } },
        academicYear: { select: { id: true, code: true, name: true, startDate: true } },
        grade: { select: { id: true, name: true, gradeNumber: true } },
      },
    });
    if (!decision) throw Errors.notFound('Annual academic decision not found.');
    if (decision.progressionEnrollmentId || FINALIZED_PROGRESSION_STATUSES.has(decision.status)) {
      throw Errors.conflict('This student has already completed academic progression for this year.', 'PROGRESSION_ALREADY_COMPLETED');
    }
    if (decision.decisionOutcome !== 'Pass' || decision.status !== 'Passed') {
      throw Errors.forbidden(
        'Cannot promote this student: the Mathematics annual average and the overall annual average must both be above 50%.',
        'PROMOTION_REQUIREMENTS_NOT_MET',
      );
    }

    assertStudying(decision.student.currentLifecycleStatus);
    // Grade 12 has no next grade: graduation is verified by the Registrar and approved by the Director (StudentCaseService).
    if (decision.grade.gradeNumber >= 12) {
      throw Errors.conflict('Grade 12 students graduate. Send this student for graduation approval instead.', 'GRADUATION_NEEDS_APPROVAL');
    }

    const targetYearId = assertUuid(dto.targetAcademicYearId, 'targetAcademicYearId');
    const expectedGradeNumber = decision.grade.gradeNumber + 1;
    // The target year, grade, section and any enrollment of that year are read together and judged in order below.
    const [targetYear, gradeRow, existingTargetEnr, targetSection] = await Promise.all([
      this.prisma.academicYear.findUnique({ where: { id: targetYearId } }),
      !dto.targetGradeId
        ? this.prisma.grade.findFirst({ where: { gradeNumber: expectedGradeNumber, isActive: true } })
        : UUID_RE.test(String(dto.targetGradeId).trim())
          ? this.prisma.grade.findUnique({ where: { id: String(dto.targetGradeId).trim() } })
          : null,
      this.prisma.studentEnrollment.findUnique({
        where: { ic_02_unique_student_year: { studentId: decision.studentId, academicYearId: targetYearId } },
      }),
      UUID_RE.test(String(dto.targetSectionId ?? '').trim())
        ? this.prisma.section.findUnique({ where: { id: String(dto.targetSectionId).trim() } })
        : null,
    ]);
    if (!targetYear) throw Errors.notFound('Target academic year not found.');
    if (['Closed', 'Archived'].includes(targetYear.status)) {
      throw Errors.conflict(`Academic year '${targetYear.name}' is closed and cannot accept registrations.`, 'YEAR_NOT_OPEN');
    }
    if (new Date(targetYear.startDate).getTime() <= new Date(decision.academicYear.startDate).getTime()) {
      throw Errors.validation('Target academic year for promotion must be a subsequent academic year.');
    }

    if (dto.targetGradeId) assertUuid(dto.targetGradeId, 'targetGradeId');
    const targetGrade = gradeRow;
    if (!targetGrade || !targetGrade.isActive) {
      throw Errors.notFound(`Next grade (Grade ${expectedGradeNumber}) not found or inactive.`);
    }
    if (targetGrade.gradeNumber !== expectedGradeNumber) {
      throw Errors.validation(`A passing ${decision.grade.name} student may only be promoted to Grade ${expectedGradeNumber}.`);
    }

    if (existingTargetEnr) {
      throw Errors.conflict(
        `Student ${decision.student.studentCode} already has an enrollment in ${targetYear.name}.`,
        'DUPLICATE_ACADEMIC_YEAR_ENROLLMENT',
      );
    }

    let resolvedSectionId: string | null = dto.targetSectionId ? assertUuid(dto.targetSectionId, 'targetSectionId') : null;
    // Students entering the streams go where they chose themselves; the Registrar never picks for them.
    const choosesStream = targetGrade.requiresStream && !decision.studentEnrollment.streamId;
    const chosenStream = async (db: Pick<Prisma.TransactionClient, 'streamPreference'>) =>
      (await readStreamChoices(db, [decision.studentId], [targetYear.id])).get(decision.studentId)?.streamId ?? null;
    const resolvedStreamId: string | null = !targetGrade.requiresStream
      ? null
      : choosesStream
        ? await chosenStream(this.prisma)
        : decision.studentEnrollment.streamId;
    if (targetGrade.requiresStream && !resolvedStreamId) {
      throw Errors.conflict(`The student has not chosen a stream for ${targetGrade.name} yet.`, 'STREAM_NOT_CHOSEN');
    }

    if (resolvedSectionId) {
      const sec = targetSection;
      if (!sec || !sec.isActive || sec.academicYearId !== targetYear.id || sec.gradeId !== targetGrade.id) {
        throw Errors.validation('Selected section does not belong to the chosen academic year and target grade.');
      }
      if (targetGrade.requiresStream && sec.streamId && sec.streamId !== resolvedStreamId) {
        throw Errors.validation(`Section ${sec.name} belongs to the other stream. Choose a section of the student's stream.`);
      }
    }

    const plannedCourses = await planCurriculumCourses(this.prisma, {
      academicYearId: targetYear.id,
      academicYearName: targetYear.name,
      gradeId: targetGrade.id,
      gradeName: targetGrade.name,
      requiresStream: targetGrade.requiresStream,
      streamId: resolvedStreamId,
      sectionId: resolvedSectionId,
    });

    const outcome = await this.prisma.$transaction(async (tx) => {
      if (resolvedSectionId) {
        const [secLocked] = await tx.$queryRaw<Array<{ id: string; name: string; capacity: number }>>`
          SELECT id, name, capacity FROM section WHERE id = ${resolvedSectionId}::uuid FOR UPDATE`;
        if (secLocked) {
          const occ = await tx.studentEnrollment.count({
            where: { sectionId: secLocked.id, status: { in: ['Active', 'Repeating'] } },
          });
          if (occ >= secLocked.capacity) {
            throw Errors.conflict(`Section ${secLocked.name} has reached capacity (${secLocked.capacity}).`);
          }
        }
      }

      const newEnrollment = await tx.studentEnrollment.create({
        data: {
          studentId: decision.studentId,
          academicYearId: targetYear.id,
          gradeId: targetGrade.id,
          sectionId: resolvedSectionId,
          streamId: resolvedStreamId,
          pathway: 'Returning',
          admissionSemester: 1,
          status: 'Active',
        },
      });

      const lock = await tx.annualAcademicDecision.updateMany({
        where: { id: decision.id, progressionEnrollmentId: null, status: 'Passed' },
        data: {
          status: 'Promoted',
          progressionStatus: 'Promoted',
          progressionEnrollmentId: newEnrollment.id,
          targetAcademicYearId: targetYear.id,
          targetGradeId: targetGrade.id,
          targetSectionId: resolvedSectionId,
          progressedByUserId: caller.userId,
          progressedAt: new Date(),
          progressionNotes: dto.notes?.trim() || null,
        },
      });
      if (lock.count !== 1) {
        throw Errors.conflict('Promotion was already confirmed concurrently.', 'PROGRESSION_ALREADY_COMPLETED');
      }
      // The decision is locked now: a choice changed a moment ago is never overruled.
      if (choosesStream && (await chosenStream(tx)) !== resolvedStreamId) {
        throw Errors.conflict('The student has just changed the stream. Refresh the list and confirm again.', 'STREAM_CHOICE_CHANGED');
      }

      await tx.studentEnrollment.update({
        where: { id: decision.studentEnrollmentId },
        data: { status: 'Completed' },
      });

      await tx.student.update({
        where: { id: decision.studentId },
        data: { currentLifecycleStatus: 'Active' },
      });

      await registerEnrollmentCourses(tx, {
        studentId: decision.studentId,
        studentEnrollmentId: newEnrollment.id,
        academicYearId: targetYear.id,
        gradeId: targetGrade.id,
        sectionId: resolvedSectionId,
        registeredByUserId: caller.userId,
        courses: plannedCourses,
      });

      await tx.registrationAudit.create({
        data: {
          studentId: decision.studentId,
          registeredById: caller.userId,
          method: 'Promotion',
          detailsJson: {
            studentCode: decision.student.studentCode,
            sourceEnrollmentId: decision.studentEnrollmentId,
            targetEnrollmentId: newEnrollment.id,
            academicYear: targetYear.code,
            targetGrade: targetGrade.name,
            sectionId: resolvedSectionId,
            coursesCount: plannedCourses.length,
          },
        },
      });

      await this.audit.log(
        {
          actorUserId: caller.userId,
          actorCode: caller.actorCode,
          action: 'STUDENT_PROMOTED',
          entityType: 'AnnualAcademicDecision',
          entityId: decision.id,
          afterState: {
            studentCode: decision.student.studentCode,
            fromGrade: decision.grade.name,
            toGrade: targetGrade.name,
            targetAcademicYear: targetYear.name,
            newEnrollmentId: newEnrollment.id,
          },
        },
        tx,
      );

      await emitStudentNewsTx(tx, [{ news: 'Promoted', studentEnrollmentId: newEnrollment.id, gradeName: targetGrade.name, yearName: targetYear.name }]);
      return newEnrollment;
    }, { timeout: 30000 });

    await billEnrollmentAfterCommit(this.prisma, outcome.id, (msg) =>
      this.logger.warn(`Post-promotion fee billing deferred for enrollment ${outcome.id}: ${msg}`),
    );

    bumpSyncEpoch('registrar');
    bumpSyncEpoch('students');
    bumpSyncEpoch('parents');
    bumpSyncEpoch('academics');
    bumpSyncEpoch('results');
    this.realtime?.publish({ domain: 'registrar', action: 'STUDENT_PROMOTED', targetStudentId: decision.studentId });
    this.realtime?.publish({ domain: 'students', action: 'STUDENT_PROMOTED', targetStudentId: decision.studentId });
    this.realtime?.publish({ domain: 'parents', action: 'STUDENT_PROMOTED', targetStudentId: decision.studentId });

    return { action: 'Promoted', newEnrollment: outcome };
  }

  /** Registers a Failed student to repeat the SAME grade in a subsequent academic year atomically. */
  async confirmRepeating(
    decisionId: string,
    dto: { targetAcademicYearId?: string; targetSectionId?: string; targetStreamId?: string; notes?: string },
    caller: { userId: string; actorCode: string },
  ) {
    assertUuid(decisionId, 'decisionId');
    const decision = await this.prisma.annualAcademicDecision.findUnique({
      where: { id: decisionId },
      include: {
        student: { select: { id: true, studentCode: true, currentLifecycleStatus: true } },
        studentEnrollment: { select: { id: true, streamId: true } },
        academicYear: { select: { id: true, code: true, name: true, startDate: true } },
        grade: { select: { id: true, name: true, gradeNumber: true, requiresStream: true } },
        supplementaryExams: { where: { status: { in: ['Authorized', 'Scheduled', 'Completed'] } }, take: 50 },
      },
    });
    if (!decision) throw Errors.notFound('Annual academic decision not found.');
    if (decision.progressionEnrollmentId || FINALIZED_PROGRESSION_STATUSES.has(decision.status)) {
      throw Errors.conflict('Progression has already been confirmed for this enrollment.', 'PROGRESSION_ALREADY_COMPLETED');
    }
    assertStudying(decision.student.currentLifecycleStatus);
    if (decision.decisionOutcome !== 'Fail') {
      throw Errors.conflict('Only a Failed student can be registered as repeating.', 'REPEAT_REQUIRES_FAIL_DECISION');
    }
    if (decision.supplementaryExams.length > 0) {
      throw Errors.conflict(
        'This student has an active or un-evaluated supplementary examination. Complete and evaluate the supplementary decision before registering them to repeat.',
        'SUPPLEMENTARY_IN_PROGRESS',
      );
    }

    const targetYearId = assertUuid(dto.targetAcademicYearId, 'targetAcademicYearId');
    // The target year, section and any enrollment of that year are read together and judged in order below.
    const [targetYear, existingTargetEnr, targetSection] = await Promise.all([
      this.prisma.academicYear.findUnique({ where: { id: targetYearId } }),
      this.prisma.studentEnrollment.findUnique({
        where: { ic_02_unique_student_year: { studentId: decision.studentId, academicYearId: targetYearId } },
      }),
      UUID_RE.test(String(dto.targetSectionId ?? '').trim())
        ? this.prisma.section.findUnique({ where: { id: String(dto.targetSectionId).trim() } })
        : null,
    ]);
    if (!targetYear) throw Errors.notFound('Target academic year not found.');
    if (['Closed', 'Archived'].includes(targetYear.status)) {
      throw Errors.conflict(`Academic year '${targetYear.name}' is closed and cannot accept registrations.`, 'YEAR_NOT_OPEN');
    }
    if (new Date(targetYear.startDate).getTime() <= new Date(decision.academicYear.startDate).getTime()) {
      throw Errors.validation('Target academic year for repeating registration must be a subsequent academic year.');
    }

    if (existingTargetEnr) {
      throw Errors.conflict(
        `Student ${decision.student.studentCode} already has an enrollment in ${targetYear.name}.`,
        'DUPLICATE_ACADEMIC_YEAR_ENROLLMENT',
      );
    }

    let resolvedSectionId: string | null = dto.targetSectionId ? assertUuid(dto.targetSectionId, 'targetSectionId') : null;
    let resolvedStreamId: string | null = decision.grade.requiresStream
      ? (dto.targetStreamId ? assertUuid(dto.targetStreamId, 'targetStreamId') : decision.studentEnrollment.streamId)
      : null;

    if (resolvedSectionId) {
      const sec = targetSection;
      if (!sec || !sec.isActive || sec.academicYearId !== targetYear.id || sec.gradeId !== decision.gradeId) {
        throw Errors.validation(`Selected section must belong to ${targetYear.name} and ${decision.grade.name}.`);
      }
      if (decision.grade.requiresStream && sec.streamId) resolvedStreamId = sec.streamId;
    }

    const plannedCourses = await planCurriculumCourses(this.prisma, {
      academicYearId: targetYear.id,
      academicYearName: targetYear.name,
      gradeId: decision.gradeId,
      gradeName: decision.grade.name,
      requiresStream: decision.grade.requiresStream,
      streamId: resolvedStreamId,
      sectionId: resolvedSectionId,
    });

    const newEnrollment = await this.prisma.$transaction(async (tx) => {
      if (resolvedSectionId) {
        const [secLocked] = await tx.$queryRaw<Array<{ id: string; name: string; capacity: number }>>`
          SELECT id, name, capacity FROM section WHERE id = ${resolvedSectionId}::uuid FOR UPDATE`;
        if (secLocked) {
          const occ = await tx.studentEnrollment.count({
            where: { sectionId: secLocked.id, status: { in: ['Active', 'Repeating'] } },
          });
          if (occ >= secLocked.capacity) {
            throw Errors.conflict(`Section ${secLocked.name} has reached capacity (${secLocked.capacity}).`);
          }
        }
      }

      const created = await tx.studentEnrollment.create({
        data: {
          studentId: decision.studentId,
          academicYearId: targetYear.id,
          gradeId: decision.gradeId, // Repeating SAME grade
          sectionId: resolvedSectionId,
          streamId: resolvedStreamId,
          pathway: 'Returning',
          admissionSemester: 1,
          status: 'Repeating',
        },
      });

      const lock = await tx.annualAcademicDecision.updateMany({
        where: { id: decision.id, progressionEnrollmentId: null, decisionOutcome: 'Fail' },
        data: {
          status: 'Repeating',
          progressionStatus: 'Repeating',
          progressionEnrollmentId: created.id,
          targetAcademicYearId: targetYear.id,
          targetGradeId: decision.gradeId,
          targetSectionId: resolvedSectionId,
          progressedByUserId: caller.userId,
          progressedAt: new Date(),
          progressionNotes: dto.notes?.trim() || null,
        },
      });
      if (lock.count !== 1) {
        throw Errors.conflict('Repeating registration was already confirmed concurrently.', 'PROGRESSION_ALREADY_COMPLETED');
      }

      await tx.studentEnrollment.update({
        where: { id: decision.studentEnrollmentId },
        data: { status: 'Completed' },
      });

      await tx.student.update({
        where: { id: decision.studentId },
        data: { currentLifecycleStatus: 'Active' },
      });

      await registerEnrollmentCourses(tx, {
        studentId: decision.studentId,
        studentEnrollmentId: created.id,
        academicYearId: targetYear.id,
        gradeId: decision.gradeId,
        sectionId: resolvedSectionId,
        registeredByUserId: caller.userId,
        courses: plannedCourses,
      });

      await tx.registrationAudit.create({
        data: {
          studentId: decision.studentId,
          registeredById: caller.userId,
          method: 'Repeating',
          detailsJson: {
            studentCode: decision.student.studentCode,
            sourceEnrollmentId: decision.studentEnrollmentId,
            targetEnrollmentId: created.id,
            academicYear: targetYear.code,
            grade: decision.grade.name,
            sectionId: resolvedSectionId,
            coursesCount: plannedCourses.length,
          },
        },
      });

      await this.audit.log(
        {
          actorUserId: caller.userId,
          actorCode: caller.actorCode,
          action: 'STUDENT_REGISTERED_REPEATING',
          entityType: 'AnnualAcademicDecision',
          entityId: decision.id,
          afterState: {
            studentCode: decision.student.studentCode,
            grade: decision.grade.name,
            targetAcademicYear: targetYear.name,
            newEnrollmentId: created.id,
          },
        },
        tx,
      );

      await emitStudentNewsTx(tx, [{ news: 'Repeating', studentEnrollmentId: created.id, gradeName: decision.grade.name, yearName: targetYear.name }]);
      return created;
    }, { timeout: 30000 });

    await billEnrollmentAfterCommit(this.prisma, newEnrollment.id, (msg) =>
      this.logger.warn(`Post-repeating fee billing deferred for enrollment ${newEnrollment.id}: ${msg}`),
    );

    bumpSyncEpoch('registrar');
    bumpSyncEpoch('students');
    bumpSyncEpoch('parents');
    bumpSyncEpoch('academics');
    bumpSyncEpoch('results');
    this.realtime?.publish({ domain: 'registrar', action: 'STUDENT_REPEATING', targetStudentId: decision.studentId });
    this.realtime?.publish({ domain: 'students', action: 'STUDENT_REPEATING', targetStudentId: decision.studentId });
    this.realtime?.publish({ domain: 'parents', action: 'STUDENT_REPEATING', targetStudentId: decision.studentId });

    return { action: 'Repeating', newEnrollment };
  }

  /** Student/Guardian read-only official annual decision & standing (never returns unapproved marks). */
  async getStudentProgression(session: SmisSession, requestedStudentId?: string, academicYearId?: string) {
    // The enrollments and their decisions come with the student in the query that authorizes the reader.
    const enrollmentsWithDecision = {
      where: { status: { in: ACTIVE_ENROLLMENT } },
      orderBy: [{ enrolledAt: 'desc' }],
      take: 20,
      select: {
        id: true,
        academicYearId: true,
        enrolledAt: true,
        annualDecision: {
          include: {
            supplementaryExams: {
              where: { status: { not: 'Cancelled' } },
              include: { subject: { select: { id: true, code: true, name: true } } },
              orderBy: [{ attemptNo: 'asc' }],
            },
          },
        },
      },
    } satisfies Prisma.Student$enrollmentsArgs;
    let rawEnrollments: Array<Prisma.StudentEnrollmentGetPayload<{ select: (typeof enrollmentsWithDecision)['select'] }>>;
    if (session.actorCode === ActorCode.ACT_11) {
      const own = await this.prisma.student.findFirst({
        where: { person: { userAccount: { id: session.userId } } },
        select: { id: true, studentCode: true, enrollments: enrollmentsWithDecision },
      });
      if (!own) throw Errors.notFound('No student record linked to this account.');
      if (requestedStudentId && requestedStudentId !== own.id && requestedStudentId !== own.studentCode) {
        throw Errors.forbidden('Students may only view their own academic decision.');
      }
      rawEnrollments = own.enrollments;
    } else if (session.actorCode === ActorCode.ACT_12) {
      const links = await this.prisma.parentStudentLink.findMany({
        where: {
          verificationStatus: 'Verified',
          isActive: true,
          academicAccess: true,
          guardian: { person: { userAccount: { id: session.userId } } },
        },
        select: { studentId: true, isPrimary: true, student: { select: { studentCode: true, enrollments: enrollmentsWithDecision } } },
        orderBy: { isPrimary: 'desc' },
        take: 20,
      });
      const match = requestedStudentId
        ? links.find((l) => l.studentId === requestedStudentId || l.student.studentCode === requestedStudentId)
        : links[0];
      if (!match) throw Errors.forbidden('Verified guardian link with academic access required.');
      rawEnrollments = match.student.enrollments;
    } else if ([ActorCode.ACT_01, ActorCode.ACT_02, ActorCode.ACT_03, ActorCode.ACT_04].includes(session.actorCode as ActorCode)) {
      if (!requestedStudentId) throw Errors.validation('studentId is required.');
      const st = await this.prisma.student.findFirst({
        where: UUID_RE.test(requestedStudentId) ? { OR: [{ id: requestedStudentId }, { studentCode: requestedStudentId }] } : { studentCode: requestedStudentId },
        select: { id: true, enrollments: enrollmentsWithDecision },
      });
      if (!st) throw Errors.notFound('Student not found.');
      rawEnrollments = st.enrollments;
    } else {
      throw Errors.forbidden('Your role cannot access student progression records.');
    }

    const yrIds = [...new Set(rawEnrollments.map((e) => e.academicYearId))];
    // Year dates only order the enrollments, so one enrollment (or a named year) needs no lookup.
    const yrRows = yrIds.length > 1 && !academicYearId
      ? await this.prisma.academicYear.findMany({
          where: { id: { in: yrIds } },
          select: { id: true, startDate: true },
          take: 20,
        })
      : [];
    const yrStartById = new Map(yrRows.map((y) => [y.id, y.startDate?.getTime?.() ?? 0]));
    const enrollments = [...rawEnrollments].sort((a, b) => {
      const diff = (yrStartById.get(b.academicYearId) ?? 0) - (yrStartById.get(a.academicYearId) ?? 0);
      return diff !== 0 ? diff : b.enrolledAt.getTime() - a.enrolledAt.getTime();
    });
    const chosen = academicYearId
      ? enrollments.find((e) => e.academicYearId === academicYearId)
      : enrollments[0];
    if (!chosen) return { decision: null };

    // Database decimals travel as text, which the guardian's page cannot show.
    return { decision: chosen.annualDecision ? await annualDecisionView(this.prisma, chosen.annualDecision) : null };
  }
}
