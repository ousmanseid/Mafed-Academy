import { isAssignmentScopedActor, resolveOwnEmployeeId } from '../auth/teacher-assignment-scope.js';
import { Injectable, Logger, Optional } from '@nestjs/common';
import * as crypto from 'node:crypto';
import * as argon2 from 'argon2';
import ExcelJS from 'exceljs';
import { Prisma } from '@prisma/client';
import { ActorCode, Errors } from '@mafed/shared';
import { planCurriculumCourses, registerEnrollmentCourses } from '../academics/course-enrollment.js';
import { assertRecordFitsPlan, canonicalGradeLabel, canonicalYearLabel, computePreviousHistoryPlan } from './previous-history-slots.js';
import { evaluateAnnualProgressionRule } from '../examinations/academic-calculation.js';
import { PrismaService, runWithConcurrency } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { IamMailerService } from '../iam/iam-mailer.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { bumpSyncEpoch } from '../common/sync-epoch.js';
import { billEnrollmentAfterCommit } from '../finance/enrollment-billing.js';
import type { SmisSession } from '../auth/session.service.js';

export interface NumericalSubjectScoreInput {
  subjectId?: string;
  subjectCode?: string;
  subjectName: string;
  score: number;
  maxMarks?: number;
  passingMark?: number;
  rank?: number | null;
  remarks?: string;
  /** Yearly (annual) subject average as printed on an external report card; stored, never recalculated. */
  yearlyAverage?: number | null;
}

/** Record sources whose ranks and averages come from another authority and must be stored as entered. */
export const EXTERNAL_RECORD_SOURCES = new Set(['TransferHistorical', 'Transfer', 'DirectEntry', 'MinistryExam', 'ExcelImport']);
export const MINISTRY_EXAM_TERM = 'Ministry Examination';
export const MINISTRY_EXAM_GRADE = 'Grade 8';
export const MINISTRY_MAX_SCORE = 100;

export { canonicalGradeLabel, canonicalYearLabel };

export interface SaveAcademicRecordDto {
  studentId: string;
  academicYear?: string;
  academicYearId?: string;
  gradeLevel?: string;
  gradeId?: string;
  sectionId?: string;
  sectionName?: string;
  schoolName?: string;
  sourceType?: 'MAFED' | 'TransferHistorical' | 'Transfer' | 'DirectEntry' | 'ExcelImport' | string;
  termName: 'Semester 1' | 'Semester 2' | string;
  promotionStatus?: string;
  remarks?: string;
  subjects: NumericalSubjectScoreInput[];
  /** Grade 8 Ministry examination: the one national score (0..100). Required for sourceType MinistryExam. */
  ministryScore?: number | string | null;
  /** Entered rank for external records, e.g. "4" or "4 / 52". */
  semesterRank?: string | number | null;
  annualAverage?: number | null;
  overallRank?: string | number | null;
  /**
   * Registration-time history import: never overwrite an existing record for the same
   * student/year/grade/semester, and never attach the student's new (current) section to it.
   */
  preserveExisting?: boolean;
}

export interface ParsedImportRow {
  rowNumber: number;
  fullName: string;
  email: string;
  phone: string;
  gender: string;
  dateOfBirth: string;
  academicYear: string;
  gradeLevel: string;
  sectionName?: string;
  streamCode?: string;
  schoolName?: string;
  sourceType?: string;
  semester?: string;
  guardianName?: string;
  guardianPhone?: string;
  guardianEmail?: string;
  subjects: NumericalSubjectScoreInput[];
  errors: string[];
  isDuplicate: boolean;
}

function generateTemporaryPassword(): string {
  const random = crypto.randomBytes(6).toString('base64url');
  return `Mafed#${random}9`;
}

function sanitizeUsernameBase(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '.')
      .replace(/^\.+|\.+$/g, '')
      .slice(0, 22) || 'student'
  );
}

/** What a caller saving records already holds, so it is not read again for every record. */
export interface AcademicRecordContext {
  student?: {
    id: string;
    studentCode: string;
    enrollments: Array<{ id: string; academicYearId: string; gradeId: string; sectionId: string | null; status: string }>;
  };
  /** Every academic year and grade (loadRecordReferences). */
  years?: Array<{ id: string; code: string; name: string }>;
  grades?: Array<{ id: string; name: string; gradeNumber: number }>;
  section?: { id: string; name: string } | null;
  /** The caller does not use the returned record. */
  resultUnused?: boolean;
}

@Injectable()
export class AcademicRecordsService {
  private readonly logger = new Logger(AcademicRecordsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly mailer: IamMailerService,
    @Optional() private readonly realtime?: RealtimeService,
  ) { }

  private formatPersonName(person: { firstName: string; middleName: string; lastName: string }): string {
    return [person.firstName, person.middleName, person.lastName].filter(Boolean).join(' ');
  }

  private normalizeTermName(term: string): 'Semester 1' | 'Semester 2' | string {
    const clean = (term || '').trim().toLowerCase();
    if (clean === '1' || clean === 'sem1' || clean === 'sem 1' || clean === 'semester 1') {
      return 'Semester 1';
    }
    if (clean === '2' || clean === 'sem2' || clean === 'sem 2' || clean === 'semester 2') {
      return 'Semester 2';
    }
    if (clean === 'ministry' || clean === 'ministry exam' || clean === 'ministry examination' || clean === 'national exam') {
      return MINISTRY_EXAM_TERM;
    }
    return term?.trim() || 'Semester 1';
  }

  private normalizeSubjects(inputs: NumericalSubjectScoreInput[]) {
    if (!Array.isArray(inputs) || inputs.length === 0) {
      throw Errors.validation('At least one subject numerical score is required.');
    }

    let totalMarks = 0;
    let maxTotalMarks = 0;

    const normalized = inputs.map((item) => {
      const name = String(item.subjectName || item.subjectCode || '').trim();
      if (!name) {
        throw Errors.validation('Each subject record must include a subject name.');
      }
      // Previous-school subject marks preserve their original mark and grading scale (e.g. out of 100, 60, 50);
      // MAFED's own assessment breakdown (Test/Assignment/Final) never applies to them.
      const maxMarks = item.maxMarks === undefined || item.maxMarks === null || String(item.maxMarks).trim() === ''
        ? 100
        : Number(item.maxMarks);
      if (!Number.isFinite(maxMarks) || maxMarks <= 0 || maxMarks > 1000) {
        throw Errors.validation(`Previous-school grading scale for '${name}' must be a positive number up to 1000 (received ${item.maxMarks}).`, undefined, 'PREVIOUS_MARK_SCALE');
      }
      if (item.score === null || item.score === undefined || String(item.score).trim() === '') {
        throw Errors.validation(`A score is required for '${name}'; leave out subjects without a recorded mark.`);
      }
      const score = Number(item.score);
      if (!Number.isFinite(score) || score < 0 || score > maxMarks) {
        throw Errors.validation(
          `Numerical score (${item.score}) for '${name}' must be between 0 and ${maxMarks}.`,
        );
      }

      const passingMark =
        item.passingMark !== undefined ? Number(item.passingMark) : Math.round((maxMarks * 50) / 100);
      const roundedScore = Math.round(score * 100) / 100;
      totalMarks += roundedScore;
      maxTotalMarks += maxMarks;

      return {
        subjectId: item.subjectId || null,
        subjectCode: item.subjectCode ? String(item.subjectCode).trim().toUpperCase() : null,
        subjectName: name,
        score: roundedScore,
        maxMarks,
        passingMark,
        percentage: Math.round((roundedScore / maxMarks) * 10000) / 100,
        isPassing: roundedScore >= passingMark,
        rank: item.rank ?? null,
        remarks: item.remarks?.trim() || null,
        ...(item.yearlyAverage !== undefined && item.yearlyAverage !== null && Number.isFinite(Number(item.yearlyAverage))
          ? { yearlyAverage: Math.round(Number(item.yearlyAverage) * 100) / 100 }
          : {}),
      };
    });

    const roundedTotal = Math.round(totalMarks * 100) / 100;
    const roundedMax = Math.round(maxTotalMarks * 100) / 100;
    const average = roundedMax > 0 ? Math.round((roundedTotal / roundedMax) * 10000) / 100 : 0;

    return {
      subjects: normalized,
      totalMarks: roundedTotal,
      maxTotalMarks: roundedMax,
      average,
    };
  }

  /** Academic years and grades for saving several records (AcademicRecordContext). */
  async loadRecordReferences(): Promise<Pick<AcademicRecordContext, 'years' | 'grades'>> {
    const [years, grades] = await Promise.all([
      this.prisma.academicYear.findMany({ select: { id: true, code: true, name: true }, take: 200 }),
      this.prisma.grade.findMany({ select: { id: true, name: true, gradeNumber: true }, take: 200 }),
    ]);
    return { years, grades };
  }

  /**
   * Creates or updates an authoritative numerical Semester 1 / Semester 2 record for a student,
   * then automatically recomputes cohort subject ranks, semester ranks, and annual summaries.
   */
  async saveStudentAcademicRecord(
    dto: SaveAcademicRecordDto,
    caller: { userId: string; actorCode: string; enforceApprovalChain?: boolean },
    tx?: Prisma.TransactionClient,
    known: AcademicRecordContext = {},
  ) {
    const db = (tx ?? this.prisma) as PrismaService;
    const student =
      known.student ??
      (await db.student.findFirst({
        where: { OR: [{ id: dto.studentId }, { studentCode: dto.studentId }] },
        include: {
          person: true,
          enrollments: { orderBy: { enrolledAt: 'desc' }, take: 3 },
        },
      }));
    if (!student) {
      throw Errors.notFound(`Student '${dto.studentId}' not found.`);
    }

    const latestEnrollment = student.enrollments[0] || null;

    let ay: { id: string; code: string; name: string } | null = null;
    if (known.years) {
      const wantedYearId = dto.academicYearId || (dto.academicYear ? null : latestEnrollment?.academicYearId);
      ay = known.years.find((y) => (wantedYearId ? y.id === wantedYearId : y.code === dto.academicYear || y.name === dto.academicYear)) ?? null;
    } else if (dto.academicYearId) {
      ay = await db.academicYear.findUnique({ where: { id: dto.academicYearId } });
    } else if (dto.academicYear) {
      ay = await db.academicYear.findFirst({
        where: { OR: [{ code: dto.academicYear }, { name: dto.academicYear }] },
      });
    } else if (latestEnrollment) {
      ay = await db.academicYear.findUnique({ where: { id: latestEnrollment.academicYearId } });
    }
    const ayLabel = canonicalYearLabel(dto.academicYear?.trim() || ay?.code || ay?.name || '2026-2027');

    let grade: { id: string; name: string; gradeNumber: number } | null = null;
    if (known.grades) {
      const wantedGradeId = dto.gradeId || (dto.gradeLevel ? null : latestEnrollment?.gradeId);
      const wantedNumber = Number(dto.gradeLevel?.match(/\d+/)?.[0]);
      grade = known.grades.find((g) => (wantedGradeId ? g.id === wantedGradeId : !!wantedNumber && g.gradeNumber === wantedNumber)) ?? null;
    } else if (dto.gradeId) {
      grade = await db.grade.findUnique({ where: { id: dto.gradeId } });
    } else if (dto.gradeLevel) {
      const numMatch = dto.gradeLevel.match(/\d+/);
      const gradeNum = numMatch ? Number(numMatch[0]) : undefined;
      if (gradeNum) {
        grade = await db.grade.findFirst({ where: { gradeNumber: gradeNum } });
      }
    } else if (latestEnrollment) {
      grade = await db.grade.findUnique({ where: { id: latestEnrollment.gradeId } });
    }
    const sourceTypeEarly = String(dto.sourceType || 'MAFED');
    // The Grade 8 Ministry examination always belongs to Grade 8, whatever grade label was sent.
    const gradeLabel =
      sourceTypeEarly === 'MinistryExam'
        ? MINISTRY_EXAM_GRADE
        : canonicalGradeLabel(dto.gradeLevel?.trim() || grade?.name || 'Grade 9');

    let section: { id: string; name: string } | null = null;
    if (dto.sectionId) {
      section =
        known.section?.id === dto.sectionId ? known.section : await db.section.findUnique({ where: { id: dto.sectionId } });
    } else if (latestEnrollment?.sectionId && !dto.preserveExisting && !EXTERNAL_RECORD_SOURCES.has(String(dto.sourceType || 'MAFED'))) {
      section = await db.section.findUnique({ where: { id: latestEnrollment.sectionId } });
    }
    const sectionLabel = dto.sectionName?.trim() || section?.name || null;

    const semesterName = this.normalizeTermName(dto.termName);
    const sourceType = String(dto.sourceType || 'MAFED');
    const isExternal = EXTERNAL_RECORD_SOURCES.has(sourceType);
    if (semesterName === MINISTRY_EXAM_TERM && sourceType !== 'MinistryExam') {
      throw Errors.validation('Ministry examination results must use sourceType MinistryExam.');
    }
    const isMinistry = sourceType === 'MinistryExam';
    if (isMinistry && semesterName !== MINISTRY_EXAM_TERM) {
      throw Errors.validation('A Grade 8 Ministry examination record uses the term "Ministry Examination".');
    }
    if (!isMinistry && isExternal && gradeLabel === MINISTRY_EXAM_GRADE) {
      // Grade 8 history is the Ministry examination result only, kept apart from school report cards.
      throw Errors.validation(
        'Grade 8 is recorded as the Grade 8 Ministry examination result (one score out of 100), not as a school report card.',
        undefined,
        'GRADE8_IS_MINISTRY_ONLY',
      );
    }
    let ministryScore: number | null = null;
    if (isMinistry) {
      const raw = dto.ministryScore;
      if (raw === null || raw === undefined || String(raw).trim() === '') {
        throw Errors.validation('Enter the Grade 8 Ministry examination result: one score out of 100.', undefined, 'MINISTRY_SCORE_REQUIRED');
      }
      ministryScore = Number(raw);
      if (!Number.isFinite(ministryScore) || ministryScore < 0 || ministryScore > MINISTRY_MAX_SCORE) {
        throw Errors.validation('The Grade 8 Ministry examination score must be between 0 and 100.', undefined, 'MINISTRY_SCORE_RANGE');
      }
      ministryScore = Math.round(ministryScore * 100) / 100;
    }
    const textOrNull = (v: unknown) =>
      v !== undefined && v !== null && String(v).trim() ? String(v).trim().slice(0, 30) : null;
    const enteredRank = textOrNull(dto.semesterRank);
    const enteredOverallRank = textOrNull(dto.overallRank);
    let enteredAnnualAverage: number | null = null;
    if (dto.annualAverage !== undefined && dto.annualAverage !== null && String(dto.annualAverage) !== '') {
      enteredAnnualAverage = Number(dto.annualAverage);
      if (!Number.isFinite(enteredAnnualAverage) || enteredAnnualAverage < 0 || enteredAnnualAverage > 100) {
        throw Errors.validation('Annual average must be a number between 0 and 100.');
      }
    }
    if (!isExternal && (enteredRank || enteredOverallRank || enteredAnnualAverage !== null)) {
      throw Errors.validation('Ranks and averages of MAFED records are calculated from approved marks and cannot be entered.');
    }
    if (!isExternal && caller.enforceApprovalChain && ay) {
      const currentEnrollment = student.enrollments.find(
        (e) => e.academicYearId === ay!.id && ['Active', 'Repeating'].includes(e.status),
      );
      if (currentEnrollment) {
        // Current-year MAFED marks only enter through Teacher → Department Head → Head of Grade → Registrar.
        throw Errors.forbidden(
          'Current academic year MAFED marks cannot be entered directly; they are published from approved mark submissions.',
          'APPROVAL_CHAIN_REQUIRED',
        );
      }
    }
    // The Ministry examination is one score; report cards are per-subject marks.
    const { subjects, totalMarks, maxTotalMarks, average } = isMinistry
      ? { subjects: [], totalMarks: ministryScore!, maxTotalMarks: MINISTRY_MAX_SCORE, average: ministryScore! }
      : this.normalizeSubjects(dto.subjects);

    // Update-or-create: a student has ONE Ministry record (whatever year label was typed), and one report card
    // per year/grade/semester where years written "2024/2025" and "2024-2025" are the same year.
    const existing = isMinistry
      ? await db.studentAcademicRecord.findFirst({ where: { studentId: student.id, sourceType: 'MinistryExam' } })
      : await db.studentAcademicRecord
        .findMany({ where: { studentId: student.id, semester: semesterName } })
        .then(
          (rows) =>
            rows.find(
              (r) => canonicalYearLabel(r.academicYear) === ayLabel && canonicalGradeLabel(r.grade) === gradeLabel,
            ) ??
            // A previous school's report card is one per grade and semester: correcting its year updates it
            // instead of leaving a second copy of the same semester.
            (isExternal
              ? rows.find(
                (r) => EXTERNAL_RECORD_SOURCES.has(r.sourceType) && r.sourceType !== 'MinistryExam' && canonicalGradeLabel(r.grade) === gradeLabel,
              )
              : undefined) ??
            null,
        );

    if (existing && dto.preserveExisting) {
      // Historical academic records are immutable during registration (preserve prior years).
      return existing;
    }

    const record = existing
      ? await db.studentAcademicRecord.update({
        where: { id: existing.id },
        data: {
          academicYear: ayLabel,
          grade: gradeLabel,
          ...(isMinistry ? { ministryScore: new Prisma.Decimal(ministryScore!), ministryMaxScore: new Prisma.Decimal(MINISTRY_MAX_SCORE) } : {}),
          academicYearId: ay?.id ?? existing.academicYearId,
          gradeId: grade?.id ?? existing.gradeId,
          sectionId: section?.id ?? existing.sectionId,
          sectionName: sectionLabel,
          schoolName: dto.schoolName?.trim() || existing.schoolName || 'MAFED Academy',
          sourceType: dto.sourceType || existing.sourceType || 'MAFED',
          ...(isExternal ? { semesterRank: enteredRank, overallRank: enteredOverallRank } : {}),
          subjectsJson: subjects as unknown as Prisma.InputJsonValue,
          totalMarks: new Prisma.Decimal(totalMarks),
          maxTotalMarks: new Prisma.Decimal(maxTotalMarks),
          averageMarks: new Prisma.Decimal(average),
          promotionStatus: dto.promotionStatus ?? existing.promotionStatus,
          verified: true,
          verifiedBy: caller.userId,
        },
      })
      : await db.studentAcademicRecord.create({
        data: {
          studentId: student.id,
          academicYearId: ay?.id ?? null,
          academicYear: ayLabel,
          gradeId: grade?.id ?? null,
          grade: gradeLabel,
          sectionId: section?.id ?? null,
          sectionName: sectionLabel,
          schoolName: dto.schoolName?.trim() || 'MAFED Academy',
          sourceType,
          semester: semesterName,
          semesterRank: isExternal ? enteredRank : null,
          overallRank: isExternal ? enteredOverallRank : null,
          ...(isMinistry ? { ministryScore: new Prisma.Decimal(ministryScore!), ministryMaxScore: new Prisma.Decimal(MINISTRY_MAX_SCORE) } : {}),
          subjectsJson: subjects as unknown as Prisma.InputJsonValue,
          totalMarks: new Prisma.Decimal(totalMarks),
          maxTotalMarks: new Prisma.Decimal(maxTotalMarks),
          averageMarks: new Prisma.Decimal(average),
          promotionStatus: dto.promotionStatus ?? null,
          verified: true,
          verifiedBy: caller.userId,
        },
      });

    if (!isExternal) {
      await this.recalculateCohortRanks(ayLabel, gradeLabel, semesterName, db);
    }
    if (semesterName !== MINISTRY_EXAM_TERM) {
      await this.recalculateAnnualSummaryForStudent(student.id, ayLabel, gradeLabel, db, isExternal);
    }
    if (isExternal && (enteredAnnualAverage !== null || enteredOverallRank)) {
      // Report-card figures from the previous school are authoritative: store them as entered.
      await db.studentAcademicRecord.updateMany({
        where: { studentId: student.id, academicYear: ayLabel, grade: gradeLabel },
        data: {
          ...(enteredAnnualAverage !== null ? { annualAverage: new Prisma.Decimal(enteredAnnualAverage) } : {}),
          ...(enteredOverallRank ? { overallRank: enteredOverallRank } : {}),
        },
      });
    }

    await this.audit.log({
      entityType: 'StudentAcademicRecord',
      entityId: record.id,
      action: existing ? 'UPDATE' : 'CREATE',
      actorCode: caller.actorCode,
      actorUserId: caller.userId,
      afterState: {
        studentCode: student.studentCode,
        academicYear: ayLabel,
        grade: gradeLabel,
        semester: semesterName,
        totalMarks,
        maxTotalMarks,
        average,
        sourceType,
        ministryScore,
        semesterRank: enteredRank,
        annualAverage: enteredAnnualAverage,
        overallRank: enteredOverallRank,
      },
    }, tx);

    // Inside a caller's transaction the caller publishes once the whole batch has committed.
    if (!tx) {
      bumpSyncEpoch('results');
      bumpSyncEpoch('academics');
      bumpSyncEpoch('registrar');
      this.realtime?.publish({ domain: 'results', action: 'ACADEMIC_RECORD_SAVED', targetStudentId: student.id, actorCode: caller.actorCode });
      this.realtime?.publish({ domain: 'academics', action: 'ACADEMIC_RECORD_SAVED', targetStudentId: student.id, actorCode: caller.actorCode });
      this.realtime?.publish({ domain: 'registrar', action: 'ACADEMIC_RECORD_SAVED', targetStudentId: student.id, actorCode: caller.actorCode });
      this.realtime?.publish({ domain: 'students', action: 'ACADEMIC_RECORD_SAVED', targetStudentId: student.id, actorCode: caller.actorCode });
      this.realtime?.publish({ domain: 'parents', action: 'ACADEMIC_RECORD_SAVED', targetStudentId: student.id, actorCode: caller.actorCode });
    }

    if (known.resultUnused) return record;
    return await db.studentAcademicRecord.findUnique({ where: { id: record.id } });
  }

  /**
   * Saves a student's complete prior academic history in one transaction: Grade 8 Ministry
   * examination results plus, for each earlier grade, Semester 1 / Semester 2 report cards with the
   * yearly averages and ranks printed by the previous school. Either every record is stored or none is.
   */
  async saveStudentPreviousRecords(
    studentIdOrCode: string,
    dto: { records: Array<Omit<SaveAcademicRecordDto, 'studentId'>> },
    caller: { userId: string; actorCode: string },
  ) {
    const records = Array.isArray(dto?.records) ? dto.records : [];
    if (records.length === 0) {
      throw Errors.validation('At least one previous academic record is required.');
    }
    if (records.length > 40) {
      throw Errors.validation('At most 40 previous records can be saved at once.');
    }
    for (const r of records) {
      const source = String(r.sourceType || '');
      if (!EXTERNAL_RECORD_SOURCES.has(source)) {
        throw Errors.validation('Previous records must be TransferHistorical, DirectEntry or MinistryExam records.');
      }
      if (!String(r.academicYear || '').trim() && !r.academicYearId) {
        throw Errors.validation('Each previous record needs the academic year it belongs to.');
      }
      if (!String(r.gradeLevel || '').trim() && !r.gradeId) {
        throw Errors.validation('Each previous record needs its grade.');
      }
      if (!String(r.schoolName || '').trim()) {
        throw Errors.validation('Each previous record needs the school that issued it.');
      }
    }
    const student = await this.prisma.student.findFirst({
      where: { OR: [{ id: studentIdOrCode }, { studentCode: studentIdOrCode }] },
      select: {
        id: true,
        studentCode: true,
        enrollments: {
          orderBy: { enrolledAt: 'desc' },
          take: 3,
          select: { id: true, academicYearId: true, gradeId: true, sectionId: true, status: true },
        },
      },
    });
    if (!student) {
      throw Errors.notFound(`Student '${studentIdOrCode}' not found.`);
    }
    const referencesRead = this.loadRecordReferences();
    referencesRead.catch(() => undefined); // awaited below, after the validation
    // Only the student's applicable previous grades and semesters (never a future grade or a grade studied at
    // MAFED); saving an already-saved slot again corrects it instead of adding a duplicate.
    const plan = await computePreviousHistoryPlan(this.prisma, student.id);
    const seen = new Set<string>();
    for (const r of records) {
      const slot = assertRecordFitsPlan(plan, r);
      if (seen.has(slot.key)) {
        throw Errors.validation(`${slot.gradeName} ${slot.semester} appears twice in this request.`, undefined, 'HISTORY_DUPLICATE');
      }
      seen.add(slot.key);
    }
    await this.linkHistorySubjectsToCourses(records);
    const known: AcademicRecordContext = { student, ...(await referencesRead) };
    const saved = await this.prisma.$transaction(
      async (tx) => {
        const out = [];
        for (const r of records) {
          out.push(
            await this.saveStudentAcademicRecord(
              { ...r, studentId: student.id, sectionId: undefined, preserveExisting: false } as SaveAcademicRecordDto,
              caller,
              tx,
              known,
            ),
          );
        }
        // Clean up any leftover unassessed MAFED Semester 1 registrations when recording S1 previous history for an S2 admit.
        if (records.some((r) => String(r.termName || (r as any).term || (r as any).semester || '') === 'Semester 1')) {
          const s2Enrollments = await tx.studentEnrollment.findMany({
            where: { studentId: student.id, admissionSemester: 2 },
            select: { id: true },
          });
          for (const e of s2Enrollments) {
            await this.dropUnassessedSemester1Registrations(tx, e.id);
          }
        }
        return out;
      },
      { timeout: 30000 },
    );
    bumpSyncEpoch('results');
    bumpSyncEpoch('academics');
    bumpSyncEpoch('registrar');
    this.realtime?.publish({
      domain: 'results',
      action: 'ACADEMIC_RECORD_SAVED',
      targetStudentId: student.id,
      actorCode: caller.actorCode,
    });
    this.realtime?.publish({
      domain: 'academics',
      action: 'ACADEMIC_RECORD_SAVED',
      targetStudentId: student.id,
      actorCode: caller.actorCode,
    });
    this.realtime?.publish({
      domain: 'registrar',
      action: 'ACADEMIC_RECORD_SAVED',
      targetStudentId: student.id,
      actorCode: caller.actorCode,
    });
    this.realtime?.publish({
      domain: 'students',
      action: 'ACADEMIC_RECORD_SAVED',
      targetStudentId: student.id,
      actorCode: caller.actorCode,
    });
    this.realtime?.publish({
      domain: 'parents',
      action: 'ACADEMIC_RECORD_SAVED',
      targetStudentId: student.id,
      actorCode: caller.actorCode,
    });
    return saved;
  }

  /**
   * Report-card subjects of previous history are MAFED courses chosen from course storage, never free text: each
   * subject must carry the id of an existing subject linked to the record's grade (subject_grade). The stored
   * name and code are taken from the course itself, so history is linked by id and a typed name can never create
   * or imitate a course. Ministry records have no subjects.
   */
  async linkHistorySubjectsToCourses(
    records: Array<Omit<SaveAcademicRecordDto, 'studentId'>>,
    opts: { strict?: boolean } = { strict: true },
  ) {
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const reportCards = records.filter((r) => String(r.sourceType) !== 'MinistryExam');
    if (opts.strict === false) {
      await this.matchDeclaredSubjectsToCourses(reportCards);
      return;
    }
    const ids = new Set<string>();
    for (const r of reportCards) {
      for (const sub of (Array.isArray(r.subjects) ? r.subjects : []) as NumericalSubjectScoreInput[]) {
        const id = String(sub?.subjectId ?? '');
        if (!UUID.test(id)) {
          throw Errors.validation(
            `Choose "${String(sub?.subjectName ?? 'each subject').trim() || 'each subject'}" from the registered courses; previous history cannot use typed course names.`,
            undefined,
            'HISTORY_SUBJECT_NOT_SELECTED',
          );
        }
        ids.add(id.toLowerCase());
      }
    }
    if (!ids.size) return;
    const rows = await this.prisma.$queryRaw<Array<{ id: string; name: string; code: string; grade_numbers: number[] | null }>>`
      SELECT s.id::text AS id, s.name, s.code,
             array_remove(array_agg(DISTINCT g.grade_number), NULL) AS grade_numbers
        FROM subject s
        LEFT JOIN subject_grade sg ON sg.subject_id = s.id
        LEFT JOIN grade g ON g.id = sg.grade_id
       WHERE s.id = ANY(${[...ids]}::uuid[]) AND s.is_active = TRUE
       GROUP BY s.id`;
    const byId = new Map(rows.map((r) => [r.id.toLowerCase(), r]));
    for (const r of reportCards) {
      const gradeNo = Number((String(r.gradeLevel ?? '').match(/\d+/) ?? ['0'])[0]);
      const seenIds = new Set<string>();
      for (const sub of r.subjects as NumericalSubjectScoreInput[]) {
        const course = byId.get(String(sub.subjectId).toLowerCase());
        if (!course) throw Errors.validation('A selected course no longer exists in course storage.', undefined, 'HISTORY_SUBJECT_UNKNOWN');
        if (gradeNo && !(course.grade_numbers ?? []).includes(gradeNo)) {
          throw Errors.validation(
            `${course.name} is not a Grade ${gradeNo} course. Choose from the Grade ${gradeNo} courses.`,
            undefined,
            'HISTORY_SUBJECT_WRONG_GRADE',
          );
        }
        if (seenIds.has(course.id)) throw Errors.validation(`${course.name} is listed twice.`, undefined, 'HISTORY_DUPLICATE_SUBJECT');
        seenIds.add(course.id);
        sub.subjectId = course.id;
        sub.subjectName = course.name;
        sub.subjectCode = course.code;
      }
    }
  }

  /**
   * Marks an applicant declared on the public form carry typed subject names (the applicant has no course list).
   * Each is linked to the grade's course with the same name or code; one that matches nothing keeps the name the
   * applicant gave (it is never turned into a new course).
   */
  private async matchDeclaredSubjectsToCourses(reportCards: Array<Omit<SaveAcademicRecordDto, 'studentId'>>) {
    const grades = [...new Set(reportCards.map((r) => Number((String(r.gradeLevel ?? '').match(/\d+/) ?? ['0'])[0])).filter(Boolean))];
    if (!grades.length) return;
    const rows = await this.prisma.$queryRaw<Array<{ id: string; name: string; code: string; grade_number: number }>>`
      SELECT s.id::text AS id, s.name, s.code, g.grade_number
        FROM subject s JOIN subject_grade sg ON sg.subject_id = s.id JOIN grade g ON g.id = sg.grade_id
       WHERE g.grade_number = ANY(${grades}::int[])`;
    for (const r of reportCards) {
      const gradeNo = Number((String(r.gradeLevel ?? '').match(/\d+/) ?? ['0'])[0]);
      for (const sub of (Array.isArray(r.subjects) ? r.subjects : []) as NumericalSubjectScoreInput[]) {
        const n = String(sub.subjectName ?? '').trim().toLowerCase();
        const m = rows.find((c) => c.grade_number === gradeNo && (c.name.toLowerCase() === n || c.code.toLowerCase() === n));
        if (m) {
          sub.subjectId = m.id;
          sub.subjectName = m.name;
          sub.subjectCode = m.code;
        }
      }
    }
  }

  private async dropUnassessedSemester1Registrations(tx: any, enrollmentId: string) {
    if (typeof tx?.studentCourseRegistration?.updateMany !== 'function') return;
    const s1Regs = await tx.studentCourseRegistration.findMany({
      where: { studentEnrollmentId: enrollmentId, semester: 'Semester 1', status: 'Registered' },
      select: { id: true, subjectId: true },
    });
    if (s1Regs.length === 0) return;
    const assessedPubs =
      typeof tx.publishedResult?.findMany === 'function'
        ? await tx.publishedResult.findMany({
            where: { studentEnrollmentId: enrollmentId },
            select: { subjectId: true },
          })
        : [];
    const assessedMarks =
      typeof tx.studentMark?.findMany === 'function'
        ? await tx.studentMark.findMany({
            where: { studentEnrollmentId: enrollmentId },
            select: { assessmentComponent: { select: { subjectId: true } } },
          })
        : [];
    const keepSubjects = new Set<string>([
      ...assessedPubs.map((p: any) => p.subjectId),
      ...assessedMarks.map((m: any) => m.assessmentComponent?.subjectId).filter(Boolean),
    ]);
    const dropIds = s1Regs.filter((r: any) => !keepSubjects.has(r.subjectId)).map((r: any) => r.id);
    if (dropIds.length > 0) {
      await tx.studentCourseRegistration.updateMany({
        where: { id: { in: dropIds } },
        data: { status: 'Dropped' },
      });
    }
  }

  /** Registrar records the semester (1 or 2) in which the student joined MAFED (the first enrollment). */
  async setAdmissionSemester(studentIdOrCode: string, semester: number, caller: { userId: string; actorCode: string }) {
    if (semester !== 1 && semester !== 2) {
      throw Errors.validation('The admission semester is 1 or 2.', undefined, 'ADMISSION_SEMESTER_INVALID');
    }
    const student = await this.prisma.student.findFirst({
      where: { OR: [{ id: studentIdOrCode }, { studentCode: studentIdOrCode }] },
      select: { id: true, studentCode: true },
    });
    if (!student) throw Errors.notFound(`Student '${studentIdOrCode}' not found.`);
    const entry = await this.prisma.studentEnrollment.findFirst({
      where: { studentId: student.id },
      orderBy: { enrolledAt: 'asc' },
      select: { id: true, academicYearId: true, gradeId: true, sectionId: true, admissionSemester: true },
    });
    if (!entry) throw Errors.illegalState('The student has no enrollment yet.', 'NO_ENROLLMENT');
    // Switching back to Semester 1 never deletes a saved first-semester record: it simply stops being offered.
    await this.prisma.$transaction(async (tx) => {
      await tx.studentEnrollment.update({ where: { id: entry.id }, data: { admissionSemester: semester } });
      if (typeof (tx as any).studentCourseRegistration?.updateMany === 'function') {
        if (semester === 2) {
          // Transfer student joining in Semester 2 did Semester 1 at previous school: drop unassessed S1
          // registrations so MAFED S1 teachers/approvals never stall waiting for nonexistent MAFED marks.
          await this.dropUnassessedSemester1Registrations(tx, entry.id);
        } else {
          await tx.studentCourseRegistration.updateMany({
            where: { studentEnrollmentId: entry.id, semester: 'Semester 1', status: 'Dropped' },
            data: { status: 'Registered' },
          });
        }
      }
      await this.audit.log(
        {
          entityType: 'StudentEnrollment',
          entityId: entry.id,
          action: 'ADMISSION_SEMESTER_SET',
          actorCode: caller.actorCode,
          actorUserId: caller.userId,
          beforeState: { admissionSemester: entry.admissionSemester },
          afterState: { studentCode: student.studentCode, admissionSemester: semester },
        },
        tx,
      );
    });
    bumpSyncEpoch('registrar');
    bumpSyncEpoch('results');
    bumpSyncEpoch('academics');
    this.realtime?.publish({ domain: 'registrar', action: 'ADMISSION_SEMESTER_SET', targetStudentId: student.id, actorCode: caller.actorCode });
    this.realtime?.publish({ domain: 'results', action: 'ADMISSION_SEMESTER_SET', targetStudentId: student.id, actorCode: caller.actorCode });
    this.realtime?.publish({ domain: 'academics', action: 'ADMISSION_SEMESTER_SET', targetStudentId: student.id, actorCode: caller.actorCode });
    return computePreviousHistoryPlan(this.prisma, student.id);
  }

  /**
   * Removes one previous-school / Ministry record entered by mistake (Registrar correction). MAFED records
   * built from approved results are never removed here.
   */
  async deleteStudentPreviousRecord(studentIdOrCode: string, recordId: string, caller: { userId: string; actorCode: string }) {
    if (!/^[0-9a-f-]{36}$/i.test(recordId || '')) throw Errors.notFound('Record not found.');
    const student = await this.prisma.student.findFirst({
      where: { OR: [{ id: studentIdOrCode }, { studentCode: studentIdOrCode }] },
      select: { id: true, studentCode: true },
    });
    if (!student) throw Errors.notFound(`Student '${studentIdOrCode}' not found.`);
    const record = await this.prisma.studentAcademicRecord.findFirst({ where: { id: recordId, studentId: student.id } });
    if (!record) throw Errors.notFound('Record not found.');
    if (!EXTERNAL_RECORD_SOURCES.has(record.sourceType) && record.sourceType !== 'SupersededMinistryExam') {
      throw Errors.forbidden('MAFED academic records come from approved results and cannot be deleted.', 'RECORD_NOT_REMOVABLE');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.studentAcademicRecord.delete({ where: { id: record.id } });
      await this.audit.log(
        {
          entityType: 'StudentAcademicRecord',
          entityId: record.id,
          action: 'DELETE',
          actorCode: caller.actorCode,
          actorUserId: caller.userId,
          beforeState: {
            studentCode: student.studentCode,
            sourceType: record.sourceType,
            academicYear: record.academicYear,
            grade: record.grade,
            semester: record.semester,
            schoolName: record.schoolName,
            ministryScore: record.ministryScore !== null ? Number(record.ministryScore) : null,
            subjects: record.subjectsJson,
          },
        },
        tx,
      );
    });
    bumpSyncEpoch('results');
    bumpSyncEpoch('academics');
    bumpSyncEpoch('registrar');
    this.realtime?.publish({ domain: 'results', action: 'ACADEMIC_RECORD_SAVED', targetStudentId: student.id, actorCode: caller.actorCode });
    this.realtime?.publish({ domain: 'academics', action: 'ACADEMIC_RECORD_SAVED', targetStudentId: student.id, actorCode: caller.actorCode });
    this.realtime?.publish({ domain: 'registrar', action: 'ACADEMIC_RECORD_SAVED', targetStudentId: student.id, actorCode: caller.actorCode });
    this.realtime?.publish({ domain: 'students', action: 'ACADEMIC_RECORD_SAVED', targetStudentId: student.id, actorCode: caller.actorCode });
    this.realtime?.publish({ domain: 'parents', action: 'ACADEMIC_RECORD_SAVED', targetStudentId: student.id, actorCode: caller.actorCode });
    return { deleted: true, id: record.id };
  }

  /**
   * Computes dense numerical rankings (total & per-subject) across a cohort
   */
  async recalculateCohortRanks(academicYear: string, grade: string, semester: string, client?: PrismaService) {
    const db = client ?? this.prisma;
    // Only MAFED records form a ranking cohort; transfer/ministry ranks were set by other schools.
    const records = await db.studentAcademicRecord.findMany({
      where: { academicYear, grade, semester, sourceType: 'MAFED' },
    });
    if (records.length === 0) return;

    const sortedOverall = [...records].sort(
      (a, b) => Number(b.averageMarks ?? 0) - Number(a.averageMarks ?? 0),
    );
    const overallRankMap = new Map<string, number>();
    let currentRank = 1;
    sortedOverall.forEach((rec, idx) => {
      const prev = idx > 0 ? sortedOverall[idx - 1] : undefined;
      if (prev && Number(rec.averageMarks ?? 0) < Number(prev.averageMarks ?? 0)) {
        currentRank = idx + 1;
      }
      overallRankMap.set(rec.id, currentRank);
    });

    // Overall semester rank only — MAFED policy does not assign per-subject ranks.
    const updates = records.map((rec) => {
      const rankNum = overallRankMap.get(rec.id);
      const list = Array.isArray(rec.subjectsJson) ? (rec.subjectsJson as any[]) : [];
      const cleanedSubjects = list.map((s) => {
        const { rank: _dropSubjectRank, ...rest } = s || {};
        return rest;
      });
      return {
        id: rec.id,
        semesterRank: rankNum ? `${rankNum} / ${records.length}` : null,
        subjectsJson: cleanedSubjects,
      };
    });

    if (typeof (db as any).$queryRaw === 'function') {
      const ids = updates.map((u) => u.id);
      const ranks = updates.map((u) => u.semesterRank);
      const jsons = updates.map((u) => JSON.stringify(u.subjectsJson));
      await db.$queryRaw`
        UPDATE "student_academic_record" AS sar
           SET "semester_rank" = v."semester_rank",
               "subjects_json" = v."subjects_json"::jsonb,
               "updated_at" = NOW()
          FROM unnest(${ids}::uuid[], ${ranks}::text[], ${jsons}::text[])
            AS v("id", "semester_rank", "subjects_json")
         WHERE sar."id" = v."id"
      `;
    } else {
      await Promise.all(
        updates.map((u) =>
          db.studentAcademicRecord.update({
            where: { id: u.id },
            data: {
              semesterRank: u.semesterRank,
              subjectsJson: u.subjectsJson as unknown as Prisma.InputJsonValue,
            },
          }),
        ),
      );
    }
  }

  private async recalculateAnnualSummaryForStudent(
    studentId: string,
    academicYear: string,
    grade: string,
    client?: PrismaService,
    external = false,
  ) {
    const db = client ?? this.prisma;
    const semRecords = await db.studentAcademicRecord.findMany({
      where: {
        studentId,
        academicYear,
        grade,
        semester: { in: ['Semester 1', 'Semester 2'] },
      },
    });
    if (semRecords.length === 0) return;

    const annualTotalMarks = semRecords.reduce((acc, r) => acc + Number(r.totalMarks ?? 0), 0);
    const annualMaxTotal = semRecords.reduce(
      (acc, r) =>
        acc + Number(r.maxTotalMarks ?? (Array.isArray(r.subjectsJson) ? r.subjectsJson.length * 100 : 100)),
      0,
    );

    const sem1 = semRecords.find((r) => r.semester === 'Semester 1');
    const sem2 = semRecords.find((r) => r.semester === 'Semester 2');
    const annualAvg =
      sem1 && sem2
        ? Math.round(((Number(sem1.averageMarks ?? 0) + Number(sem2.averageMarks ?? 0)) / 2) * 100) / 100
        : null;

    // A previous school's promotion decision is stored as printed, never derived here.
    let promoStatus: string | null = null;
    if (!external && sem1 && sem2 && annualAvg !== null) {
      const bySub = new Map<string, { subjectId: string; code: string; name: string; s1: number | null; s2: number | null }>();
      const pushSem = (rec: typeof sem1, field: 's1' | 's2') => {
        for (const s of Array.isArray(rec.subjectsJson) ? (rec.subjectsJson as any[]) : []) {
          const id = String(s.subjectId || s.subjectCode || s.subjectName || '').trim();
          if (!id) continue;
          const maxM = Number(s.maxMarks || 100);
          const pct = maxM > 0 ? Math.round(((Number(s.score ?? 0) / maxM) * 100) * 100) / 100 : null;
          const cur = bySub.get(id) ?? { subjectId: id, code: String(s.subjectCode || ''), name: String(s.subjectName || ''), s1: null, s2: null };
          cur[field] = pct;
          bySub.set(id, cur);
        }
      };
      pushSem(sem1, 's1');
      pushSem(sem2, 's2');
      if (bySub.size > 0) {
        const evalRes = evaluateAnnualProgressionRule({
          subjects: [...bySub.values()].map((x) => ({
            subjectId: x.subjectId,
            code: x.code,
            name: x.name,
            semester1: x.s1,
            semester2: x.s2,
            semester1Registered: x.s1 !== null,
            semester2Registered: x.s2 !== null,
            annualAverage: null,
          })),
        });
        if (evalRes.decisionOutcome === 'Pass') promoStatus = 'Promoted';
        else if (evalRes.decisionOutcome === 'Fail') promoStatus = 'Retained';
      }
    }

    await db.studentAcademicRecord.updateMany({
      where: {
        studentId,
        academicYear,
        grade,
        semester: { in: ['Semester 1', 'Semester 2'] },
        ...(external ? { sourceType: { in: ['TransferHistorical', 'Transfer', 'DirectEntry', 'ExcelImport'] } } : { sourceType: 'MAFED' }),
      },
      data: {
        annualTotalMarks: new Prisma.Decimal(Math.round(annualTotalMarks * 100) / 100),
        annualMaxTotalMarks: new Prisma.Decimal(Math.round(annualMaxTotal * 100) / 100),
        annualAverage: annualAvg !== null ? new Prisma.Decimal(annualAvg) : null,
        ...(promoStatus ? { promotionStatus: promoStatus } : {}),
      },
    });
  }

  /**
   * Returns complete student academic history (Semester 1, Semester 2, Annual combined numerical summaries,
   * published exam results, and ranks). Enforces ACT_11/ACT_12 self/linked-child authorization.
   */
  async getStudentAcademicHistory(
    studentIdentifier: string,
    session?: SmisSession,
    prefetched?: {
      student?: any;
      rawRecords?: any[];
      years?: any[];
      grades?: any[];
      sections?: any[];
      streams?: any[];
      cohortCounts?: Map<string, number>;
      allCohortYearRecords?: Array<{ academicYear?: string; grade?: string; studentId: string; averageMarks: any }>;
      authorized?: boolean;
    },
  ) {
    // The student's records and the catalogs are read together with the student; the access checks below decide
    // whether any of it is used.
    const ownerFilter = { OR: [{ id: studentIdentifier }, { studentCode: studentIdentifier }] };
    const historyRead = runWithConcurrency([
      () =>
        prefetched?.rawRecords
          ? Promise.resolve(prefetched.rawRecords)
          : this.prisma.studentAcademicRecord.findMany({
            where: prefetched?.student ? { studentId: prefetched.student.id } : { student: ownerFilter },
            orderBy: [{ academicYear: 'desc' }, { grade: 'desc' }, { semester: 'asc' }],
            take: 200,
          }),
      () => prefetched?.years ? Promise.resolve(prefetched.years) : this.prisma.academicYear.findMany({ take: 200 }),
      () => prefetched?.grades ? Promise.resolve(prefetched.grades) : this.prisma.grade.findMany({ take: 200 }),
      () => prefetched?.sections ? Promise.resolve(prefetched.sections) : this.prisma.section.findMany({ take: 500 }),
      () => prefetched?.streams ? Promise.resolve(prefetched.streams) : this.prisma.stream.findMany({ take: 200 }),
    ], 5);
    historyRead.catch(() => undefined);
    const student =
      prefetched?.student ??
      (await this.prisma.student.findFirst({
        where: ownerFilter,
        include: {
          person: { include: { userAccount: { select: { id: true, username: true } } } },
          enrollments: { orderBy: { enrolledAt: 'desc' } },
        },
      }));

    if (!student) {
      throw Errors.notFound(`Student '${studentIdentifier}' not found.`);
    }

    if (!prefetched?.authorized) {
      if (session?.actorCode === ActorCode.ACT_11 && student.person.userAccount?.id !== session.userId) {
        throw Errors.forbidden('Students may only inspect their own academic history.');
      }

      if (session && isAssignmentScopedActor(session)) {
        // Teachers and department heads see only students they teach (BR-017); a wrong id answers
        // like any other out-of-scope record.
        const sectionIds = [...new Set((student.enrollments ?? []).map((e: any) => e.sectionId).filter(Boolean))];
        const employeeId = await resolveOwnEmployeeId(this.prisma, session);
        const teaches =
          sectionIds.length > 0 &&
          (await this.prisma.teacherAssignment.findFirst({
            where: { employeeId, sectionId: { in: sectionIds as string[] }, isActive: true },
            select: { id: true },
          }));
        if (!teaches) {
          throw Errors.forbidden('Teachers may only view academic history for students they teach (BR-017).');
        }
      }

      if (session?.actorCode === ActorCode.ACT_12) {
        const link = await this.prisma.parentStudentLink.findFirst({
          where: {
            studentId: student.id,
            verificationStatus: 'Verified',
            academicAccess: true,
            guardian: { person: { userAccount: { id: session.userId } } },
          },
        });
        if (!link) {
          throw Errors.forbidden('Parents may only view academic history for verified linked children.');
        }
      }
    }

    const [rawRecords, years, grades, sections, streams] = await historyRead;

    const yearMap = new Map(years.map((y) => [y.id, y]));
    const gradeMap = new Map(grades.map((g) => [g.id, g]));
    const sectionMap = new Map(sections.map((s) => [s.id, s]));
    const streamMap = new Map(streams.map((st) => [st.id, st]));

    // Distinct (year, grade, semester) cohorts for rank/size lookups in one batch phase.
    const cohorts = new Map<string, { academicYear: string; grade: string; semester: any }>();
    const yearGradePairs = new Map<string, { academicYear: string; grade: string }>();
    for (const r of rawRecords) {
      const key = `${r.academicYear}||${r.grade}||${r.semester}`;
      if (!cohorts.has(key)) {
        cohorts.set(key, { academicYear: r.academicYear, grade: r.grade, semester: r.semester });
      }
      const ygKey = `${r.academicYear}||${r.grade}`;
      if (!yearGradePairs.has(ygKey)) {
        yearGradePairs.set(ygKey, { academicYear: r.academicYear, grade: r.grade });
      }
    }

    let cohortCounts: Map<string, number>;
    let allCohortYearRecords: Array<{ academicYear?: string; grade?: string; studentId: string; averageMarks: any }> | null = null;

    if (prefetched?.cohortCounts && prefetched?.allCohortYearRecords) {
      cohortCounts = prefetched.cohortCounts;
      allCohortYearRecords = prefetched.allCohortYearRecords;
    } else if (
      cohorts.size > 0 &&
      typeof (this.prisma.studentAcademicRecord as any).groupBy === 'function'
    ) {
      const cohortOrFilters = Array.from(cohorts.values());
      const ygOrFilters = Array.from(yearGradePairs.values()).map((p) => ({
        academicYear: p.academicYear,
        grade: p.grade,
        semester: { in: ['Semester 1', 'Semester 2'] },
      }));
      const [groupedCounts, fetchedCohortRecords] = await Promise.all([
        (this.prisma.studentAcademicRecord as any).groupBy({
          by: ['academicYear', 'grade', 'semester'],
          where: { OR: cohortOrFilters },
          _count: { _all: true },
        }),
        ygOrFilters.length > 0
          ? this.prisma.studentAcademicRecord.findMany({
            where: { OR: ygOrFilters },
            select: { academicYear: true, grade: true, studentId: true, averageMarks: true },
            take: 5000,
          })
          : Promise.resolve([]),
      ]);
      cohortCounts = new Map<string, number>(
        (groupedCounts || []).map((row: any) => [
          `${row.academicYear}||${row.grade}||${row.semester}`,
          Number(row._count?._all ?? 0),
        ]),
      );
      allCohortYearRecords = fetchedCohortRecords as any[];
    } else {
      cohortCounts = new Map<string, number>(
        await Promise.all(
          Array.from(cohorts.entries()).map(
            async ([key, where]) =>
              [key, await this.prisma.studentAcademicRecord.count({ where })] as [string, number],
          ),
        ),
      );
    }

    const grouped = new Map<
      string,
      {
        academicYear: string;
        gradeLevel: string;
        sectionName: string | null;
        schoolName: string;
        sourceType: string;
        semester1: any | null;
        semester2: any | null;
        annual: any | null;
      }
    >();

    for (const rec of rawRecords) {
      const groupKey = `${rec.academicYear}||${rec.grade}`;
      if (!grouped.has(groupKey)) {
        grouped.set(groupKey, {
          academicYear: rec.academicYear,
          gradeLevel: rec.grade,
          sectionName: rec.sectionName,
          schoolName: rec.schoolName || 'MAFED Academy',
          sourceType: rec.sourceType || 'MAFED',
          semester1: null,
          semester2: null,
          annual: null,
        });
      }
      const entry = grouped.get(groupKey)!;
      const cohortTotal = cohortCounts.get(`${rec.academicYear}||${rec.grade}||${rec.semester}`) || 1;
      const parsedRankNum = rec.semesterRank ? parseInt(String(rec.semesterRank), 10) : null;
      const payload = {
        id: rec.id,
        termName: rec.semester,
        schoolName: rec.schoolName || 'MAFED Academy',
        sourceType: rec.sourceType || 'MAFED',
        sectionName: rec.sectionName,
        subjects: Array.isArray(rec.subjectsJson) ? rec.subjectsJson : [],
        totalMarks: Number(rec.totalMarks ?? 0),
        maxTotalMarks: Number(rec.maxTotalMarks ?? 0),
        average: Number(rec.averageMarks ?? 0),
        rank: Number.isFinite(parsedRankNum) ? parsedRankNum : null,
        rankLabel: rec.semesterRank || null,
        cohortSize: cohortTotal,
        promotionStatus: rec.promotionStatus,
        recordedAt: rec.createdAt,
      };
      if (rec.semester === 'Semester 1') entry.semester1 = payload;
      else if (rec.semester === 'Semester 2') entry.semester2 = payload;
    }

    for (const [, entry] of grouped) {
      const s1 = entry.semester1;
      const s2 = entry.semester2;
      if (s1 || s2) {
        const subjectMap = new Map<
          string,
          { subjectName: string; semester1Score: number | null; semester2Score: number | null; maxMarks: number }
        >();
        for (const sub of s1?.subjects || []) {
          subjectMap.set(sub.subjectId ? `id:${sub.subjectId}` : String(sub.subjectName).toLowerCase(), {
            subjectName: sub.subjectName,
            semester1Score: Number(sub.score),
            semester2Score: null,
            maxMarks: Number(sub.maxMarks || 100),
          });
        }
        for (const sub of s2?.subjects || []) {
          const k = sub.subjectId ? `id:${sub.subjectId}` : String(sub.subjectName).toLowerCase();
          const cur = subjectMap.get(k);
          if (cur) {
            cur.semester2Score = Number(sub.score);
          } else {
            subjectMap.set(k, {
              subjectName: sub.subjectName,
              semester1Score: null,
              semester2Score: Number(sub.score),
              maxMarks: Number(sub.maxMarks || 100),
            });
          }
        }

        const subjectsAnnual = Array.from(subjectMap.values()).map((row) => {
          const vals = [row.semester1Score, row.semester2Score].filter((v): v is number => v !== null);
          const avg = vals.length > 0 ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100 : 0;
          return {
            subjectName: row.subjectName,
            semester1Score: row.semester1Score,
            semester2Score: row.semester2Score,
            annualAverage: avg,
            maxMarks: row.maxMarks,
          };
        });

        const totalMarks = (s1?.totalMarks ?? 0) + (s2?.totalMarks ?? 0);
        const maxTotalMarks = (s1?.maxTotalMarks ?? 0) + (s2?.maxTotalMarks ?? 0);
        const avgs = [s1?.average, s2?.average].filter((v): v is number => typeof v === 'number');
        const annualAverage =
          avgs.length > 0 ? Math.round((avgs.reduce((a, b) => a + b, 0) / avgs.length) * 100) / 100 : 0;

        const allCohortYear = allCohortYearRecords
          ? allCohortYearRecords.filter(
            (r) => r.academicYear === entry.academicYear && r.grade === entry.gradeLevel,
          )
          : await this.prisma.studentAcademicRecord.findMany({
            where: {
              academicYear: entry.academicYear,
              grade: entry.gradeLevel,
              semester: { in: ['Semester 1', 'Semester 2'] },
            },
            select: { studentId: true, averageMarks: true },
          });
        const studentAvgMap = new Map<string, number[]>();
        for (const r of allCohortYear) {
          const list = studentAvgMap.get(r.studentId) || [];
          list.push(Number(r.averageMarks ?? 0));
          studentAvgMap.set(r.studentId, list);
        }
        const cohortAnnualAverages = Array.from(studentAvgMap.entries())
          .map(([sid, vals]) => ({
            sid,
            avg: vals.reduce((a, b) => a + b, 0) / vals.length,
          }))
          .sort((a, b) => b.avg - a.avg);
        const rankIdx = cohortAnnualAverages.findIndex((c) => c.sid === student.id);

        entry.annual = {
          totalMarks: Math.round(totalMarks * 100) / 100,
          maxTotalMarks: Math.round(maxTotalMarks * 100) / 100,
          average: annualAverage,
          annualRank: rankIdx >= 0 ? rankIdx + 1 : null,
          cohortSize: cohortAnnualAverages.length,
          promotionStatus:
            s1?.promotionStatus || s2?.promotionStatus || (annualAverage >= 50 ? 'Promoted' : 'Needs Review'),
          subjects: subjectsAnnual,
        };
      }
    }

    return {
      student: {
        id: student.id,
        studentCode: student.studentCode,
        fullName: this.formatPersonName(student.person),
        currentLifecycleStatus: student.currentLifecycleStatus,
        enrollments: (student.enrollments || []).map((e: any) => ({
          id: e.id,
          academicYearId: e.academicYearId,
          academicYear: yearMap.get(e.academicYearId)?.code || '',
          gradeId: e.gradeId,
          gradeName: gradeMap.get(e.gradeId)?.name || '',
          sectionId: e.sectionId,
          sectionName: e.sectionId ? sectionMap.get(e.sectionId)?.name || null : null,
          streamName: e.streamId ? streamMap.get(e.streamId)?.name || null : null,
          status: e.status,
          pathway: e.pathway,
        })),
      },
      records: rawRecords.map((r) => ({
        id: r.id,
        academicYear: r.academicYear,
        gradeLevel: r.grade,
        sectionName: r.sectionName,
        schoolName: r.schoolName || 'MAFED Academy',
        sourceType: r.sourceType || 'MAFED',
        termName: r.semester,
        subjects: Array.isArray(r.subjectsJson) ? r.subjectsJson : [],
        totalMarks: Number(r.totalMarks ?? 0),
        maxTotalMarks: Number(r.maxTotalMarks ?? 0),
        average: Number(r.averageMarks ?? 0),
        rank: r.semesterRank,
        promotionStatus: r.promotionStatus,
        recordedAt: r.createdAt,
      })),
      groupedYears: Array.from(grouped.values()),
    };
  }

  /**
   * Withdraws a student cleanly while preserving full academic, enrollment, and finance history.
   */
  async withdrawStudent(
    studentIdOrCode: string,
    dto: { withdrawalDate?: string; reason: string; remarks?: string },
    caller: { userId: string; actorCode: string },
  ) {
    if (!dto.reason || dto.reason.trim().length < 5) {
      throw Errors.validation('Withdrawal reason must be at least 5 characters.');
    }

    const student = await this.prisma.student.findFirst({
      where: { OR: [{ id: studentIdOrCode }, { studentCode: studentIdOrCode }] },
      include: { enrollments: { orderBy: { enrolledAt: 'desc' } }, person: true },
    });
    if (!student) {
      throw Errors.notFound(`Student '${studentIdOrCode}' not found.`);
    }

    if (student.currentLifecycleStatus === 'Withdrawn') {
      throw Errors.conflict(`Student ${student.studentCode} is already withdrawn.`);
    }

    const withdrawalDate = dto.withdrawalDate ? new Date(dto.withdrawalDate) : new Date();
    const latestEnr = student.enrollments[0];

    const withdrawal = await this.prisma.$transaction(async (tx) => {
      const created = await tx.studentWithdrawal.create({
        data: {
          studentId: student.id,
          academicYearId: latestEnr?.academicYearId || null,
          enrollmentId: latestEnr?.id || null,
          withdrawalDate,
          reason: dto.reason.trim(),
          recordedByUserId: caller.userId,
          reactivationNotes: dto.remarks?.trim() || null,
        },
      });

      await tx.student.update({
        where: { id: student.id },
        data: {
          currentLifecycleStatus: 'Withdrawn',
          withdrawalDate,
          withdrawalReason: dto.reason.trim(),
          withdrawnByUserId: caller.userId,
        },
      });

      await tx.studentEnrollment.updateMany({
        where: { studentId: student.id, status: 'Active' },
        data: { status: 'Withdrawn' },
      });

      await this.audit.log(
        {
          entityType: 'StudentWithdrawal',
          entityId: created.id,
          action: 'WITHDRAW',
          actorCode: caller.actorCode,
          actorUserId: caller.userId,
          afterState: {
            studentCode: student.studentCode,
            withdrawalDate: withdrawalDate.toISOString(),
            reason: dto.reason.trim(),
          },
        },
        tx,
      );

      return created;
    });

    this.realtime?.publish({
      domain: 'students',
      action: 'STUDENT_WITHDRAWN',
      targetStudentId: student.id,
      actorCode: caller.actorCode,
    });
    this.realtime?.publish({
      domain: 'registrar',
      action: 'STUDENT_WITHDRAWN',
      targetStudentId: student.id,
      actorCode: caller.actorCode,
    });

    return {
      success: true,
      withdrawal,
      studentCode: student.studentCode,
      status: 'Withdrawn',
    };
  }

  /**
   * Searches withdrawn / previously enrolled returning students with full history & withdrawal details.
   */
  async searchWithdrawnAndPreviousStudents(query?: string) {
    const clean = (query || '').trim();
    const whereClause: Prisma.StudentWhereInput = clean
      ? {
        OR: [
          { studentCode: { contains: clean, mode: 'insensitive' } },
          { person: { firstName: { contains: clean, mode: 'insensitive' } } },
          { person: { middleName: { contains: clean, mode: 'insensitive' } } },
          { person: { lastName: { contains: clean, mode: 'insensitive' } } },
          { person: { primaryEmail: { contains: clean, mode: 'insensitive' } } },
          { person: { primaryPhone: { contains: clean, mode: 'insensitive' } } },
        ],
      }
      : {
        OR: [{ currentLifecycleStatus: 'Withdrawn' }, { withdrawals: { some: {} } }],
      };

    const [students, years, grades, sections] = await Promise.all([
      this.prisma.student.findMany({
        where: whereClause,
        include: {
          person: true,
          enrollments: { orderBy: { enrolledAt: 'desc' }, take: 1 },
          withdrawals: { orderBy: { createdAt: 'desc' }, take: 1 },
          _count: { select: { academicRecords: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 80,
      }),
      this.prisma.academicYear.findMany({ take: 200 }),
      this.prisma.grade.findMany({ take: 200 }),
      this.prisma.section.findMany({ take: 500 }),
    ]);

    const yearMap = new Map(years.map((y) => [y.id, y]));
    const gradeMap = new Map(grades.map((g) => [g.id, g]));
    const sectionMap = new Map(sections.map((s) => [s.id, s]));

    return students.map((s) => {
      const latestEnr = s.enrollments[0];
      return {
        id: s.id,
        studentCode: s.studentCode,
        fullName: this.formatPersonName(s.person),
        email: s.person.primaryEmail,
        phone: s.person.primaryPhone,
        gender: s.person.gender,
        currentLifecycleStatus: s.currentLifecycleStatus,
        withdrawalDate: s.withdrawalDate,
        withdrawalReason: s.withdrawalReason,
        latestWithdrawal: s.withdrawals[0] || null,
        lastEnrollment: latestEnr
          ? {
            academicYear: yearMap.get(latestEnr.academicYearId)?.code || '',
            gradeName: gradeMap.get(latestEnr.gradeId)?.name || '',
            sectionName: latestEnr.sectionId ? sectionMap.get(latestEnr.sectionId)?.name || null : null,
            status: latestEnr.status,
          }
          : null,
        academicRecordsCount: (s as any)._count?.academicRecords ?? (s as any).academicRecords?.length ?? 0,
      };
    });
  }

  /**
   * Reactivates a withdrawn student for a target academic year/grade/section while preserving history.
   */
  async reactivateWithdrawnStudent(
    dto: {
      studentId: string;
      targetAcademicYearId: string;
      targetGradeId: string;
      targetSectionId?: string;
      targetStreamId?: string;
      subjectIds?: string[];
      remarks?: string;
    },
    caller: { userId: string; actorCode: string },
  ) {
    const [student, grade, section, occupied] = await Promise.all([
      this.prisma.student.findFirst({
        where: { OR: [{ id: dto.studentId }, { studentCode: dto.studentId }] },
        include: {
          person: { include: { userAccount: true } },
          withdrawals: { where: { reactivatedAt: null }, orderBy: { createdAt: 'desc' } },
        },
      }),
      this.prisma.grade.findUnique({ where: { id: dto.targetGradeId } }),
      dto.targetSectionId ? this.prisma.section.findUnique({ where: { id: dto.targetSectionId } }) : null,
      dto.targetSectionId
        ? this.prisma.studentEnrollment.count({ where: { sectionId: dto.targetSectionId, status: 'Active' } })
        : 0,
    ]);
    if (!student) {
      throw Errors.notFound('Student not found for reactivation.');
    }
    if (!grade) throw Errors.notFound('Target grade not found.');

    if (dto.targetSectionId) {
      if (!section || !section.isActive) {
        throw Errors.notFound('Target section not found or inactive.');
      }
      if (section.academicYearId !== dto.targetAcademicYearId || section.gradeId !== dto.targetGradeId) {
        throw Errors.validation('Target section does not belong to the chosen academic year and grade.');
      }
      if (occupied >= section.capacity) {
        throw Errors.conflict(`Section ${section.name} is at full capacity (${section.capacity}).`);
      }
    }

    const plannedCourses = await planCurriculumCourses(this.prisma, {
      academicYearId: dto.targetAcademicYearId,
      gradeId: dto.targetGradeId,
      gradeName: grade.name,
      requiresStream: grade.requiresStream,
      streamId: grade.requiresStream ? dto.targetStreamId || null : null,
      sectionId: dto.targetSectionId || null,
      requestedSubjectIds: dto.subjectIds,
    });

    const result = await this.prisma.$transaction(async (tx) => {
      await tx.student.update({
        where: { id: student.id },
        data: { currentLifecycleStatus: 'Active' },
      });

      if (student.withdrawals[0]) {
        await tx.studentWithdrawal.update({
          where: { id: student.withdrawals[0].id },
          data: {
            reactivatedAt: new Date(),
            reactivatedById: caller.userId,
            reactivationNotes: dto.remarks?.trim() || student.withdrawals[0].reactivationNotes,
          },
        });
      }

      if (student.person.userAccount) {
        await tx.userAccount.update({
          where: { id: student.person.userAccount.id },
          data: { status: 'Active' },
        });
      }

      const enrollment = await tx.studentEnrollment.upsert({
        where: {
          ic_02_unique_student_year: {
            studentId: student.id,
            academicYearId: dto.targetAcademicYearId,
          },
        },
        update: {
          gradeId: dto.targetGradeId,
          sectionId: dto.targetSectionId || null,
          streamId: grade.requiresStream ? dto.targetStreamId || null : null,
          pathway: 'Returning',
          status: 'Active',
        },
        create: {
          studentId: student.id,
          academicYearId: dto.targetAcademicYearId,
          gradeId: dto.targetGradeId,
          sectionId: dto.targetSectionId || null,
          streamId: grade.requiresStream ? dto.targetStreamId || null : null,
          pathway: 'Returning',
          status: 'Active',
        },
      });

      await registerEnrollmentCourses(tx, {
        studentId: student.id,
        studentEnrollmentId: enrollment.id,
        academicYearId: dto.targetAcademicYearId,
        gradeId: dto.targetGradeId,
        sectionId: dto.targetSectionId || null,
        registeredByUserId: caller.userId,
        courses: plannedCourses,
      });

      await this.audit.log(
        {
          entityType: 'Student',
          entityId: student.id,
          action: 'REACTIVATE',
          actorCode: caller.actorCode,
          actorUserId: caller.userId,
          afterState: {
            studentCode: student.studentCode,
            targetAcademicYearId: dto.targetAcademicYearId,
            targetGrade: grade.name,
            targetSectionId: dto.targetSectionId || null,
          },
        },
        tx,
      );

      return enrollment;
    });

    // The reactivated student is billed for the year's approved fees not yet invoiced to this enrollment.
    await billEnrollmentAfterCommit(this.prisma, result.id, (m) =>
      this.logger?.warn?.(`Year billing for reactivated ${student.studentCode} deferred: ${m}`),
    );

    this.realtime?.publish({
      domain: 'students',
      action: 'STUDENT_REACTIVATED',
      targetStudentId: student.id,
      actorCode: caller.actorCode,
    });
    this.realtime?.publish({
      domain: 'registrar',
      action: 'STUDENT_REACTIVATED',
      targetStudentId: student.id,
      actorCode: caller.actorCode,
    });

    // Best effort (its failure was always ignored), so the reply does not wait for the mail server.
    void (async () => {
      const ay = await this.prisma.academicYear.findUnique({ where: { id: dto.targetAcademicYearId } });
      const sEmail = (student.person.userAccount?.email || student.person.primaryEmail || '').trim();
      const sName =
        `${student.person.firstName ?? ''} ${student.person.lastName ?? ''}`.trim() || student.studentCode;
      if (sEmail) {
        await this.mailer.sendReturningStudentConfirmationEmail({
          toEmail: sEmail,
          studentName: sName,
          studentCode: student.studentCode,
          academicYearName: ay?.name || ay?.code || 'Current Academic Year',
          gradeName: grade.name,
        });
      }
    })().catch(() => undefined);

    return {
      success: true,
      studentCode: student.studentCode,
      enrollment: result,
      status: 'Active',
    };
  }

  async generateImportTemplateBuffer(): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'MAFED Academy Registrar Office';
    workbook.created = new Date();

    const sheet = workbook.addWorksheet('StudentsImport');
    sheet.columns = [
      { header: 'FullName', key: 'fullName', width: 28 },
      { header: 'Email', key: 'email', width: 28 },
      { header: 'Phone', key: 'phone', width: 16 },
      { header: 'Gender', key: 'gender', width: 10 },
      { header: 'DateOfBirth', key: 'dateOfBirth', width: 14 },
      { header: 'AcademicYear', key: 'academicYear', width: 14 },
      { header: 'GradeLevel', key: 'gradeLevel', width: 12 },
      { header: 'SectionName', key: 'sectionName', width: 14 },
      { header: 'StreamCode', key: 'streamCode', width: 18 },
      { header: 'SchoolName', key: 'schoolName', width: 22 },
      { header: 'SourceType', key: 'sourceType', width: 14 },
      { header: 'Semester', key: 'semester', width: 14 },
      { header: 'SubjectsAndMarks', key: 'subjectsAndMarks', width: 45 },
      { header: 'GuardianName', key: 'guardianName', width: 24 },
      { header: 'GuardianPhone', key: 'guardianPhone', width: 16 },
      { header: 'GuardianEmail', key: 'guardianEmail', width: 26 },
    ];

    sheet.getRow(1).font = { bold: true };
    sheet.addRow({
      fullName: 'Example Student Name',
      email: 'example.student@mafed.edu.et',
      phone: '+251911000000',
      gender: 'Female',
      dateOfBirth: '2010-05-14',
      academicYear: '2026-2027',
      gradeLevel: 'Grade 9',
      sectionName: 'Section A',
      streamCode: '',
      schoolName: 'MAFED Academy',
      sourceType: 'ExcelImport',
      semester: 'Semester 1',
      subjectsAndMarks: 'Mathematics:88/100;English:84/100;Physics:91/100',
      guardianName: 'Guardian Full Name',
      guardianPhone: '+251911000001',
      guardianEmail: 'guardian@example.com',
    });

    const instructions = workbook.addWorksheet('Instructions');
    instructions.addRow(['MAFED Academy Bulk Student & Historical Marks Migration Instructions']);
    instructions.addRow(['1. Delete the Example row on StudentsImport before uploading real records.']);
    instructions.addRow(['2. SubjectsAndMarks uses SubjectName:Score/MaxMarks separated by semicolons (no letter grades).']);
    instructions.addRow(['3. Semester must be Semester 1 or Semester 2 (if both exist for a student, add two rows).']);
    instructions.addRow(['4. Email addresses must be valid to receive portal username and temporary password automatically.']);

    const arrBuf = await workbook.xlsx.writeBuffer();
    return Buffer.from(arrBuf);
  }

  private parseSubjectsString(raw: string): { subjects: NumericalSubjectScoreInput[]; errors: string[] } {
    const errors: string[] = [];
    const subjects: NumericalSubjectScoreInput[] = [];
    if (!raw || !raw.trim()) return { subjects, errors };

    const chunks = raw
      .split(/[;,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const chunk of chunks) {
      const m = /^([^:=]+)\s*[:=]\s*([0-9]+(?:\.[0-9]+)?)(?:\s*\/\s*([0-9]+(?:\.[0-9]+)?))?$/.exec(
        chunk,
      );
      if (!m) {
        errors.push(`Invalid subject score format '${chunk}' (expected Subject:Score/MaxMarks).`);
        continue;
      }
      const subjectName = m[1]!.trim();
      const score = Number(m[2]);
      const maxMarks = m[3] ? Number(m[3]) : 100;
      if (maxMarks !== 100) {
        errors.push(`'${subjectName}' must be out of 100 (previous-school marks use the 100-point scale), not ${maxMarks}.`);
        continue;
      }
      if (score < 0 || score > maxMarks) {
        errors.push(`Score ${score}/${maxMarks} out of bounds for '${subjectName}'.`);
        continue;
      }
      subjects.push({ subjectName, score, maxMarks });
    }
    return { subjects, errors };
  }

  async previewExcelImport(base64Content: string) {
    const parts = base64Content.includes(',') ? base64Content.split(',') : [base64Content];
    const cleanBase64 = parts[1] ?? parts[0] ?? '';
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length === 0) {
      throw Errors.validation('Uploaded Excel file is empty.');
    }

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as any);
    const sheet = workbook.getWorksheet('StudentsImport') || workbook.worksheets[0];
    if (!sheet) {
      throw Errors.validation('Excel workbook contains no worksheets.');
    }

    const headerRow = sheet.getRow(1);
    const colIndex = new Map<string, number>();
    headerRow.eachCell((cell, colNumber) => {
      const key = String(cell.value || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
      if (key) colIndex.set(key, colNumber);
    });

    const getCellText = (row: ExcelJS.Row, ...names: string[]) => {
      for (const n of names) {
        const idx = colIndex.get(n.toLowerCase());
        if (idx) {
          const val = row.getCell(idx).text ?? row.getCell(idx).value;
          if (val !== null && val !== undefined) return String(val).trim();
        }
      }
      return '';
    };

    const existingEmails = new Set(
      (
        await this.prisma.person.findMany({
          where: { primaryEmail: { not: null } },
          select: { primaryEmail: true },
          take: 10000,
        })
      ).map((p) => (p.primaryEmail || '').toLowerCase()),
    );

    const parsedRows: ParsedImportRow[] = [];
    for (let r = 2; r <= sheet.rowCount; r++) {
      const row = sheet.getRow(r);
      const fullName = getCellText(row, 'fullname', 'studentname', 'name');
      const email = getCellText(row, 'email', 'studentemail');
      if (!fullName && !email) continue;
      if (email === 'example.student@mafed.edu.et' || fullName === 'Example Student Name') continue;

      const phone = getCellText(row, 'phone') || '+251900000000';
      const gender = getCellText(row, 'gender') || 'Female';
      const dateOfBirth = getCellText(row, 'dateofbirth', 'dob') || '2010-01-01';
      const academicYear = getCellText(row, 'academicyear', 'year') || '2026-2027';
      const gradeLevel = getCellText(row, 'gradelevel', 'grade') || 'Grade 9';
      const sectionName = getCellText(row, 'sectionname', 'section') || undefined;
      const streamCode = getCellText(row, 'streamcode', 'stream') || undefined;
      const schoolName = getCellText(row, 'schoolname', 'school') || 'MAFED Academy';
      const sourceType = getCellText(row, 'sourcetype') || 'ExcelImport';
      const semester = this.normalizeTermName(getCellText(row, 'semester', 'term') || 'Semester 1');
      const rawMarks = getCellText(row, 'subjectsandmarks', 'marks', 'subjects');
      const guardianName = getCellText(row, 'guardianname') || undefined;
      const guardianPhone = getCellText(row, 'guardianphone') || undefined;
      const guardianEmail = getCellText(row, 'guardianemail') || undefined;

      const errors: string[] = [];
      if (!fullName || fullName.split(/\s+/).length < 2) {
        errors.push('FullName must contain at least first and last name.');
      }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        errors.push('Valid Email address is required.');
      }
      const { subjects, errors: markErrors } = this.parseSubjectsString(rawMarks);
      errors.push(...markErrors);

      const isDuplicate = Boolean(email && existingEmails.has(email.toLowerCase()));

      parsedRows.push({
        rowNumber: r,
        fullName,
        email,
        phone,
        gender,
        dateOfBirth,
        academicYear,
        gradeLevel,
        sectionName,
        streamCode,
        schoolName,
        sourceType,
        semester,
        guardianName,
        guardianPhone,
        guardianEmail,
        subjects,
        errors,
        isDuplicate,
      });
    }

    return {
      totalRows: parsedRows.length,
      validCount: parsedRows.filter((r) => r.errors.length === 0 && !r.isDuplicate).length,
      duplicateCount: parsedRows.filter((r) => r.isDuplicate).length,
      errorCount: parsedRows.filter((r) => r.errors.length > 0).length,
      rows: parsedRows,
    };
  }

  async commitExcelImport(
    rows: ParsedImportRow[],
    caller: { userId: string; actorCode: string },
  ) {
    const cleanRows = (rows || []).filter((r) => !r.errors || r.errors.length === 0);
    if (cleanRows.length === 0) {
      throw Errors.validation('No valid rows provided to import.');
    }

    const studentRole = await this.prisma.role.findUnique({ where: { code: ActorCode.ACT_11 } });
    if (!studentRole) {
      throw Errors.notFound('ACT_11 Student role not found in database.');
    }

    const results: Array<{
      rowNumber: number;
      fullName: string;
      email: string;
      studentCode?: string;
      username?: string;
      emailStatus: string;
      status: 'Created' | 'UpdatedRecord' | 'SkippedDuplicate' | 'Failed';
      error?: string;
    }> = [];

    const [allYears, allGrades, allStreams, existingStudentCount] = await Promise.all([
      this.prisma.academicYear.findMany({ take: 200 }),
      this.prisma.grade.findMany({ take: 200 }),
      this.prisma.stream.findMany({ select: { id: true, code: true, name: true }, take: 200 }),
      this.prisma.student.count(),
    ]);
    let seqCounter = existingStudentCount;
    const sectionCache = new Map<string, any>();
    const planCache = new Map<string, Awaited<ReturnType<typeof planCurriculumCourses>>>();
    // Who already has each email, read once for the file; people created below are added as they are created.
    const personByEmail = new Map<string, { student: { id: string; studentCode: string } | null }>();
    const emails = [...new Set(cleanRows.map((r) => String(r.email ?? '').trim().toLowerCase()).filter(Boolean))];
    for (let i = 0; i < emails.length; i += 500) {
      const people = await this.prisma.person.findMany({
        where: { primaryEmail: { in: emails.slice(i, i + 500), mode: 'insensitive' } },
        select: { primaryEmail: true, student: { select: { id: true, studentCode: true } } },
        take: 5000,
      });
      for (const p of people) {
        const key = String(p.primaryEmail).toLowerCase();
        if (!personByEmail.has(key)) personByEmail.set(key, p);
      }
    }
    const pendingWelcomeEmails: Array<{
      toEmail: string;
      studentName: string;
      studentCode: string;
      username: string;
      activationToken: string;
      expiresAt: Date;
    }> = [];

    for (const row of cleanRows) {
      try {
        const emailLower = row.email.trim().toLowerCase();
        let ay =
          allYears.find((y) => y.code === row.academicYear || y.name === row.academicYear) ??
          allYears.find((y) => (y as any).isCurrent);
        if (!ay) throw Errors.notFound('No AcademicYear configured.');

        const numMatch = row.gradeLevel.match(/\d+/);
        const gradeNum = numMatch ? Number(numMatch[0]) : 9;
        const grade = allGrades.find((g) => g.gradeNumber === gradeNum);
        if (!grade) throw Errors.notFound(`Grade ${gradeNum} not found.`);

        const secCacheKey = `${ay.id}||${grade.id}||${(row.sectionName || '').toLowerCase()}`;
        let section = row.sectionName
          ? (sectionCache.get(secCacheKey) ??
            (await this.prisma.section.findFirst({
              where: {
                academicYearId: ay.id,
                gradeId: grade.id,
                name: { equals: row.sectionName, mode: 'insensitive' },
              },
            })))
          : null;
        if (section) sectionCache.set(secCacheKey, section);

        const existingPerson = personByEmail.get(emailLower) ?? null;

        const isCurrentYearImport = Boolean((ay as any).isCurrent);
        let streamId: string | null = null;
        if (isCurrentYearImport && grade.requiresStream && row.streamCode) {
          const cleanStream = row.streamCode.trim().toLowerCase();
          const stream = allStreams.find(
            (s) => s.code.toLowerCase() === cleanStream || s.name.toLowerCase() === cleanStream,
          );
          if (!stream) throw Errors.validation(`Stream "${row.streamCode}" not found.`);
          streamId = stream.id;
        }
        const planKey = `${ay.id}||${grade.id}||${streamId ?? ''}||${section?.id ?? ''}`;
        const plannedCourses = isCurrentYearImport
          ? (planCache.get(planKey) ??
            (await planCurriculumCourses(this.prisma, {
              academicYearId: ay.id,
              academicYearName: ay.name,
              gradeId: grade.id,
              gradeName: grade.name,
              requiresStream: grade.requiresStream,
              streamId,
              sectionId: section?.id || null,
            })))
          : null;
        if (plannedCourses) planCache.set(planKey, plannedCourses);

        if (!section && row.sectionName) {
          section = await this.prisma.section.create({
            data: { academicYearId: ay.id, gradeId: grade.id, name: row.sectionName, capacity: 45, isActive: true },
          });
          sectionCache.set(secCacheKey, section);
        }

        let student: { id: string; studentCode: string } | null = existingPerson?.student ?? null;
        let newEnrollment: NonNullable<AcademicRecordContext['student']>['enrollments'][number] | null = null;
        let issuedUsername: string | undefined;
        let emailStatus = 'AlreadyProvisioned';
        let tempPasswordToEmail: string | null = null;

        if (!student) {
          const parts = row.fullName.trim().split(/\s+/);
          const firstName = parts[0] || 'Student';
          const middleName = parts[1] || 'MAFED';
          const lastName = parts.slice(2).join(' ') || 'Scholar';

          seqCounter++;
          let seq = seqCounter;
          let studentCode = `MAFED/${new Date().getFullYear()}/${String(seq).padStart(4, '0')}`;
          while (await this.prisma.student.findUnique({ where: { studentCode } })) {
            seq++;
            seqCounter = seq;
            studentCode = `MAFED/${new Date().getFullYear()}/${String(seq).padStart(4, '0')}`;
          }

          let username = `${sanitizeUsernameBase(row.fullName)}.${seq}`;
          while (await this.prisma.userAccount.findUnique({ where: { username } })) {
            username = `${sanitizeUsernameBase(row.fullName)}.${seq}.${crypto.randomInt(10, 99)}`;
          }
          issuedUsername = username;

          const placeholderSecret = crypto.randomBytes(24).toString('hex');
          const activationTokenRaw = crypto.randomBytes(32).toString('base64url');
          const activationTokenHash = crypto.createHash('sha256').update(activationTokenRaw).digest('hex');
          const activationExpiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);
          const passwordHash = await argon2.hash(placeholderSecret, { type: argon2.argon2id });

          const imported = await this.prisma.$transaction(async (tx) => {
            const person = await tx.person.create({
              data: {
                firstName,
                middleName,
                lastName,
                primaryEmail: emailLower,
                primaryPhone: row.phone,
                gender: row.gender || 'Female',
                dateOfBirth: new Date(row.dateOfBirth || '2010-01-01'),
              },
            });

            const user = await tx.userAccount.create({
              data: {
                personId: person.id,
                username,
                email: emailLower,
                phone: row.phone,
                passwordHash,
                status: 'PendingActivation',
                mustChangePassword: false,
                activatedAt: null,
              },
            });

            if (typeof (tx as any).activationToken?.create === 'function') {
              await tx.activationToken.create({
                data: {
                  userId: user.id,
                  purpose: 'Activation',
                  tokenHash: activationTokenHash,
                  channel: 'Email',
                  expiresAt: activationExpiresAt,
                },
              });
            }

            await tx.userRole.create({
              data: {
                userId: user.id,
                roleId: studentRole.id,
                assignedByUserId: caller.userId,
              },
            });

            const createdStudent = await tx.student.create({
              data: {
                personId: person.id,
                studentCode,
                enrolledByUserId: caller.userId,
                currentLifecycleStatus: 'Active',
              },
            });

            const enrollment = await tx.studentEnrollment.create({
              data: {
                studentId: createdStudent.id,
                academicYearId: ay!.id,
                gradeId: grade!.id,
                sectionId: section?.id || null,
                streamId,
                pathway: row.sourceType === 'Transfer' ? 'Transfer' : 'New',
                status: 'Active',
              },
            });

            if (plannedCourses) {
              await registerEnrollmentCourses(tx, {
                studentId: createdStudent.id,
                studentEnrollmentId: enrollment.id,
                academicYearId: ay!.id,
                gradeId: grade!.id,
                sectionId: section?.id || null,
                registeredByUserId: caller.userId,
                courses: plannedCourses,
              });
            }

            return { student: createdStudent, enrollment };
          });
          student = imported.student;
          newEnrollment = imported.enrollment;
          personByEmail.set(emailLower, { student });

          // Imported students are billed for the year's approved fees like any other new enrollment.
          if (newEnrollment) {
            await billEnrollmentAfterCommit(this.prisma, newEnrollment.id, (m) =>
              this.logger?.warn?.(`Year billing for imported ${student!.studentCode} deferred: ${m}`),
            );
          }

          if (issuedUsername) {
            pendingWelcomeEmails.push({
              toEmail: emailLower,
              studentName: row.fullName,
              studentCode: student.studentCode,
              username: issuedUsername,
              activationToken: activationTokenRaw,
              expiresAt: activationExpiresAt,
            });
            emailStatus = 'Queued';
          }
        } else if (plannedCourses) {
          // Existing student: never create a duplicate enrollment here (registrar workflows own
          // enrollment). If they already hold an active enrollment for this current year, make sure
          // its curriculum courses are registered (idempotent).
          const existingStudent = student;
          const currentEnrollment = await this.prisma.studentEnrollment.findFirst({
            where: {
              studentId: existingStudent.id,
              academicYearId: ay.id,
              gradeId: grade.id,
              status: { in: ['Active', 'Repeating'] },
            },
            select: { id: true, sectionId: true, streamId: true },
          });
          if (currentEnrollment) {
            const courses =
              currentEnrollment.sectionId === (section?.id || null) && currentEnrollment.streamId === streamId
                ? plannedCourses
                : await planCurriculumCourses(this.prisma, {
                  academicYearId: ay.id,
                  academicYearName: ay.name,
                  gradeId: grade.id,
                  gradeName: grade.name,
                  requiresStream: grade.requiresStream,
                  streamId: currentEnrollment.streamId,
                  sectionId: currentEnrollment.sectionId,
                });
            await this.prisma.$transaction((tx) =>
              registerEnrollmentCourses(tx, {
                studentId: existingStudent.id,
                studentEnrollmentId: currentEnrollment.id,
                academicYearId: ay!.id,
                gradeId: grade.id,
                sectionId: currentEnrollment.sectionId,
                registeredByUserId: caller.userId,
                courses,
              }),
            );
          }
        }

        if (row.subjects.length > 0 && student) {
          await this.saveStudentAcademicRecord(
            {
              studentId: student.id,
              academicYearId: ay.id,
              academicYear: ay.code,
              gradeId: grade.id,
              gradeLevel: grade.name,
              sectionId: section?.id,
              sectionName: section?.name,
              schoolName: row.schoolName,
              sourceType: row.sourceType || 'ExcelImport',
              termName: row.semester || 'Semester 1',
              subjects: row.subjects,
            },
            caller,
            undefined,
            {
              ...(newEnrollment ? { student: { id: student.id, studentCode: student.studentCode, enrollments: [newEnrollment] } } : {}),
              years: allYears,
              grades: allGrades,
              section,
              resultUnused: true,
            },
          );
        }

        results.push({
          rowNumber: row.rowNumber,
          fullName: row.fullName,
          email: emailLower,
          studentCode: student?.studentCode,
          username: issuedUsername,
          emailStatus,
          status: existingPerson ? 'UpdatedRecord' : 'Created',
        });
      } catch (err: any) {
        results.push({
          rowNumber: row.rowNumber,
          fullName: row.fullName,
          email: row.email,
          emailStatus: 'Failed',
          status: 'Failed',
          error: err?.message || 'Row import failed.',
        });
      }
    }

    if (pendingWelcomeEmails.length > 0) {
      void (async () => {
        let sent = 0;
        let failed = 0;
        for (let i = 0; i < pendingWelcomeEmails.length; i += 3) {
          const batch = await Promise.allSettled(
            pendingWelcomeEmails.slice(i, i + 3).map((payload) =>
              this.mailer.sendStudentActivationEmail(payload),
            ),
          );
          for (const r of batch) {
            if (r.status === 'fulfilled' && r.value?.sent) sent += 1;
            else failed += 1;
          }
        }
        this.logger.log(`Bulk import welcome emails processed: sent=${sent}, failed=${failed}, total=${pendingWelcomeEmails.length}`);
      })();
    }

    this.realtime?.publish({ domain: 'registrar', action: 'BULK_IMPORT_COMPLETED', actorCode: caller.actorCode });
    this.realtime?.publish({ domain: 'students', action: 'BULK_IMPORT_COMPLETED', actorCode: caller.actorCode });

    return {
      importedCount: results.filter((r) => r.status === 'Created').length,
      updatedCount: results.filter((r) => r.status === 'UpdatedRecord').length,
      failedCount: results.filter((r) => r.status === 'Failed').length,
      results,
    };
  }
}
