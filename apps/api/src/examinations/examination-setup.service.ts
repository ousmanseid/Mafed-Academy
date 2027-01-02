import { Injectable, Optional } from '@nestjs/common';
import { ActorCode, Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { bumpSyncEpoch } from '../common/sync-epoch.js';
import { semesterForTerm } from '../academics/course-enrollment.js';
import {
  assessmentShares,
  componentCategory,
  examAssessments,
  normaliseAssessmentSet,
  presetComponents,
  type AssessmentCategory,
} from './assessment-structure.js';
import { describeWindows, loadEntryWindows } from './assessment-entry-windows.js';

export interface CreateExaminationDto {
  academicYearId: string;
  termId: string;
  gradeId: string;
  /** Written by Mafed when it is left out: "Grade 9 – Semester 1 – 2026/2027". */
  name?: string;
  examWindowStart: string;
  examWindowEnd: string;
  /** Assessments the examination uses (default: Test, Assignment and Final Examination). */
  assessments?: string[];
}

/** Mark entry of one semester for some or all grades. */
export interface SemesterMarkEntryDto {
  academicYearId: string;
  semester: number;
  gradeIds: string[];
  action: 'open' | 'close';
  opensAt?: string;
  closesAt?: string;
  /** For grades that open for the first time: the assessments, and the marks of the test when it is shared. */
  assessments?: string[];
  testMax?: number;
  /** Needed to open a grade again after its mark entry ended. */
  reason?: string;
}

const entryName = (grade: string, semester: string, year: string) => `${grade} – ${semester} – ${year}`.slice(0, 120);

const ASSESSMENT_LABEL: Record<AssessmentCategory, string> = { test: 'Test', assignment: 'Assignment', final: 'Final Examination' };

const EXAM_STATUS_FLOW: Record<string, string[]> = {
  Draft: ['Active'],
  Active: ['Completed'],
  Completed: ['Closed'],
  Closed: [],
};

/**
 * Examination configuration (UC-24 precondition, TBD-13): an examination belongs to one academic
 * year, one term (which maps to Semester 1 / Semester 2 of the course registrations) and one grade.
 */
@Injectable()
export class ExaminationSetupService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Optional() private readonly realtime?: RealtimeService,
  ) { }

  private lastYearId: string | null = null;

  private readYear(year: string) {
    // Flat reads side by side: nested relations would be fetched one after the other.
    return Promise.all([
      this.prisma.term.findMany({
        where: { academicYearId: year },
        orderBy: { sequenceNo: 'asc' },
        select: { id: true, name: true, sequenceNo: true, startDate: true, endDate: true },
      }),
      this.prisma.examination.findMany({
        where: { academicYearId: year },
        orderBy: [{ examWindowStart: 'asc' }, { name: 'asc' }],
        take: 300,
      }),
      this.prisma.assessmentComponent.findMany({
        where: { examination: { academicYearId: year } },
        select: { id: true, examinationId: true, subjectId: true, name: true, maxScore: true, weightPercent: true },
        take: 20000,
      }),
      this.prisma.assessmentEntryWindow.findMany({
        where: { examination: { academicYearId: year } },
        select: { examinationId: true, category: true, opensAt: true, closesAt: true, isActive: true },
        take: 1000,
      }),
      this.prisma.grade.findMany({ where: { isActive: true }, orderBy: { gradeNumber: 'asc' }, select: { id: true, name: true } }),
      // Subjects taught per grade this year (the curriculum), grouped with stream metadata for assessment component setup.
      this.prisma.curriculum.findMany({
        where: { academicYearId: year, isActive: true, subject: { isActive: true } },
        select: { gradeId: true, streamId: true, semester: true, subjectId: true },
        take: 1500,
      }),
      this.prisma.subject.findMany({ select: { id: true, code: true, name: true }, take: 1000 }),
      this.prisma.stream.findMany({ select: { id: true, name: true }, take: 100 }),
    ]);
  }

  async list(academicYearId?: string) {
    // Two academic years can be active together (one closing, one starting), so the year is always chosen by name.
    const yearsRead = Promise.all([
      this.prisma.academicYear.findMany({
        orderBy: [{ isCurrent: 'desc' }, { startDate: 'desc' }],
        select: { id: true, name: true, isCurrent: true },
        take: 30,
      }),
      this.prisma.examination.groupBy({ by: ['academicYearId'], _count: { _all: true } }),
    ]);
    // The year asked for, or the one shown last time, is read while the list of years is; a wrong guess is read again.
    const guess = academicYearId ?? this.lastYearId;
    const early = guess ? this.readYear(guess) : null;
    early?.catch(() => undefined);
    const [years, perYear] = await yearsRead;
    const examinationsIn = new Map(perYear.map((r) => [r.academicYearId, r._count._all]));
    const year = academicYearId ?? years[0]?.id;
    if (!year) return { academicYearId: null, years: [], terms: [], examinations: [] };
    if (!academicYearId) this.lastYearId = year;
    const [terms, exams, components, windows, grades, curriculumRows, subjects, streams] = await (early && guess === year ? early : this.readYear(year));
    const subjectById = new Map(subjects.map((s) => [s.id, s]));
    const streamById = new Map(streams.map((s) => [s.id, s]));
    const curriculum = curriculumRows.flatMap((c) => {
      const subject = subjectById.get(c.subjectId);
      return subject ? [{ ...c, subject, stream: c.streamId ? streamById.get(c.streamId) ?? null : null }] : [];
    });
    const subjectsByGrade: Record<
      string,
      Array<{
        id: string;
        code: string;
        name: string;
        semesters: string[];
        streamIds: Array<string | null>;
        streamNames: string[];
      }>
    > = {};
    for (const c of curriculum) {
      const list = (subjectsByGrade[c.gradeId] ??= []);
      const existing = list.find((s) => s.id === c.subject.id);
      if (existing) {
        if (!existing.semesters.includes(c.semester)) existing.semesters.push(c.semester);
        if (!existing.streamIds.includes(c.streamId)) existing.streamIds.push(c.streamId);
        if (c.stream?.name && !existing.streamNames.includes(c.stream.name)) existing.streamNames.push(c.stream.name);
      } else {
        list.push({
          ...c.subject,
          semesters: [c.semester],
          streamIds: [c.streamId],
          streamNames: c.stream?.name ? [c.stream.name] : [],
        });
      }
    }
    for (const list of Object.values(subjectsByGrade)) list.sort((a, b) => a.name.localeCompare(b.name));
    const termById = new Map(terms.map((t) => [t.id, t]));

    return {
      academicYearId: year,
      years: years.map((y) => ({ ...y, examinations: examinationsIn.get(y.id) ?? 0 })),
      terms: terms.map((t) => ({ ...t, semester: semesterForTerm(t) })),
      grades,
      subjectsByGrade,
      examinations: exams.map((e) => ({
        id: e.id,
        name: e.name,
        status: e.status,
        gradeId: e.gradeId,
        termId: e.termId,
        semester: semesterForTerm(termById.get(e.termId) ?? null),
        examWindowStart: e.examWindowStart,
        examWindowEnd: e.examWindowEnd,
        assessments: examAssessments(e.requiredAssessments),
        components: components.filter((c) => c.examinationId === e.id).map(({ examinationId: _exam, ...c }) => c),
        entryWindows: describeWindows(
          new Map(windows.filter((w) => w.examinationId === e.id).map((w) => [w.category as AssessmentCategory, { ...w, category: w.category as AssessmentCategory }])),
          examAssessments(e.requiredAssessments),
        ),
      })),
    };
  }

  async create(dto: CreateExaminationDto, userId: string) {
    const typed = (dto?.name ?? '').replace(/\s+/g, ' ').trim();
    if (typed && (typed.length < 3 || typed.length > 120)) throw Errors.validation('Examination name must be 3–120 characters.');
    if (!dto.academicYearId || !dto.termId || !dto.gradeId) {
      throw Errors.validation('Academic year, term and grade are required.');
    }
    const start = new Date(dto.examWindowStart);
    const end = new Date(dto.examWindowEnd);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
      throw Errors.validation('Provide a valid examination window (end on or after start).');
    }
    const [year, term, grade] = await Promise.all([
      this.prisma.academicYear.findUnique({ where: { id: dto.academicYearId }, select: { id: true, status: true, name: true, code: true } }),
      this.prisma.term.findUnique({ where: { id: dto.termId }, select: { id: true, academicYearId: true, name: true, sequenceNo: true } }),
      this.prisma.grade.findUnique({ where: { id: dto.gradeId }, select: { id: true, isActive: true, name: true } }),
    ]);
    if (!year) throw Errors.notFound('Academic year not found.');
    if (year.status === 'Closed' || year.status === 'Archived') {
      throw Errors.conflict('Examinations cannot be added to a closed academic year.');
    }
    if (!term || term.academicYearId !== year.id) throw Errors.validation('The term does not belong to this academic year.');
    const semester = semesterForTerm(term);
    if (!semester) throw Errors.validation('The term must map to Semester 1 or Semester 2.');
    if (!grade || !grade.isActive) throw Errors.validation('Grade not found or inactive.');
    let assessments: AssessmentCategory[];
    try {
      assessments = dto.assessments === undefined ? examAssessments(null) : normaliseAssessmentSet(dto.assessments);
    } catch (err) {
      throw Errors.validation((err as Error).message);
    }
    const name = typed || entryName(grade.name, semester, year.name || year.code);

    return await this.prisma.$transaction(async (tx) => {
      // One mark entry for each grade and semester, so two in an academic year; two requests at once make one.
      if (typeof tx.$executeRaw === 'function') await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`mark-entry:${term.id}:${grade.id}`}, 0))`;
      if (await tx.examination.findFirst({ where: { academicYearId: year.id, termId: term.id, gradeId: grade.id }, select: { id: true } })) {
        throw Errors.conflict(`${grade.name} already has its ${semester} mark entry. Open that one again instead.`, 'SEMESTER_ENTRY_EXISTS');
      }
      const exam = await tx.examination.create({
        data: {
          academicYearId: year.id,
          termId: term.id,
          gradeId: grade.id,
          name,
          examWindowStart: start,
          examWindowEnd: end,
          status: 'Draft',
          requiredAssessments: assessments.join(','),
        },
      });
      await this.audit.log(
        {
          actorUserId: userId,
          action: 'EXAMINATION_CREATED',
          entityType: 'Examination',
          entityId: exam.id,
          details: { name, termId: term.id, gradeId: grade.id, assessments },
        },
        tx,
      );
      return exam;
    }).then((exam) => {
      bumpSyncEpoch('academics');
      bumpSyncEpoch('results');
      this.realtime?.publish({ domain: 'academics', action: 'EXAMINATION_CREATED' });
      this.realtime?.publish({ domain: 'results', action: 'EXAMINATION_CREATED' });
      return exam;
    });
  }

  /**
   * Provisions MAFED's standard Test + Assignment + Final Examination (/60) components = 100
   * for one curriculum subject (or every incomplete curriculum subject in the exam's grade).
   */
  async applyStandardComponentPreset(
    dto: { examinationId: string; subjectId?: string; testMax?: number; assignmentMax?: number; departmentId?: string },
    userId: string,
  ) {
    const exam = await this.prisma.examination.findUnique({ where: { id: dto.examinationId } });
    if (!exam) throw Errors.notFound('Examination not found.');
    if (exam.status === 'Closed' || exam.status === 'Completed') {
      throw Errors.conflict(`Cannot configure assessment components for ${exam.status} examination.`);
    }

    const active = examAssessments(exam.requiredAssessments);
    const { sharedMax } = assessmentShares(active);
    const bothShared = active.includes('test') && active.includes('assignment');
    const testMax = Number(dto.testMax ?? sharedMax / 2);
    const assignmentMax = Number(dto.assignmentMax ?? sharedMax - testMax);
    if (bothShared) {
      if (!Number.isFinite(testMax) || !Number.isFinite(assignmentMax) || testMax <= 0 || assignmentMax <= 0) {
        throw Errors.validation('Test and Assignment maximum marks must be positive numbers.');
      }
      if (Math.abs(testMax + assignmentMax - sharedMax) > 0.001) {
        throw Errors.validation(
          `Test (${testMax}) + Assignment (${assignmentMax}) must equal ${sharedMax}${active.includes('final') ? ' so the course totals 100 with the Final Examination' : ''}.`,
        );
      }
    }
    const preset = presetComponents(active, testMax);

    const [term, curriculumSubjects, existingComponents, lockedSubs] = await Promise.all([
      exam.termId
        ? this.prisma.term.findUnique({ where: { id: exam.termId }, select: { name: true, sequenceNo: true } })
        : Promise.resolve(null),
      this.prisma.curriculum.findMany({
        where: {
          academicYearId: exam.academicYearId,
          gradeId: exam.gradeId,
          isActive: true,
          ...(dto.subjectId ? { subjectId: dto.subjectId } : {}),
          subject: {
            isActive: true,
            ...(dto.departmentId ? { departmentId: dto.departmentId } : {}),
          },
        },
        select: { subjectId: true, semester: true, subject: { select: { name: true } } },
        take: 600,
      }),
      this.prisma.assessmentComponent.findMany({
        where: { examinationId: exam.id },
        select: { subjectId: true, name: true },
        take: 2000,
      }),
      this.prisma.markSubmission.findMany({
        where: { examinationId: exam.id, status: { notIn: ['Draft', 'ReturnedToTeacher'] } },
        select: { subjectId: true },
        distinct: ['subjectId'],
        take: 500,
      }),
    ]);
    const semester = semesterForTerm(term);
    const uniqueSubjectIds = [
      ...new Set(curriculumSubjects.filter((c) => !semester || [semester, 'Both'].includes(c.semester)).map((c) => c.subjectId)),
    ];
    if (uniqueSubjectIds.length === 0) {
      throw Errors.validation('No active curriculum subjects found matching this examination and grade.');
    }

    const lockedSet = new Set(lockedSubs.map((s) => s.subjectId));
    const existingBySubj = new Map<string, Set<string>>();
    for (const c of existingComponents) {
      const cat = componentCategory(c.name);
      if (!cat) continue;
      const set = existingBySubj.get(c.subjectId) ?? new Set<string>();
      set.add(cat);
      existingBySubj.set(c.subjectId, set);
    }

    const rowsToCreate: Array<{ examinationId: string; subjectId: string; name: string; maxScore: number; weightPercent: number }> = [];
    for (const sid of uniqueSubjectIds) {
      if (lockedSet.has(sid)) continue;
      const have = existingBySubj.get(sid) ?? new Set<string>();
      if (have.size > 0) continue; // Only preset clean unconfigured subjects to never disrupt custom Test/Assignment splits
      for (const c of preset) {
        rowsToCreate.push({ examinationId: exam.id, subjectId: sid, name: c.name, maxScore: c.maxScore, weightPercent: c.maxScore });
      }
    }

    if (rowsToCreate.length > 0) {
      await this.prisma.assessmentComponent.createMany({ data: rowsToCreate });
      await this.audit.log({
        actorUserId: userId,
        action: 'ASSESSMENT_PRESET_APPLIED',
        actorCode: ActorCode.ACT_04,
        entityType: 'Examination',
        entityId: exam.id,
        details: { assessments: active, components: preset.map((c) => `${c.name} ${c.maxScore}`), componentsCreated: rowsToCreate.length },
      });
      bumpSyncEpoch('academics');
      bumpSyncEpoch('results');
      this.realtime?.publish({ domain: 'academics', action: 'ASSESSMENT_COMPONENTS_CREATED' });
      this.realtime?.publish({ domain: 'results', action: 'ASSESSMENT_COMPONENTS_CREATED' });
    }

    return {
      examinationId: exam.id,
      subjectsConfigured: Math.floor(rowsToCreate.length / Math.max(1, preset.length)),
      componentsCreated: rowsToCreate.length,
    };
  }

  /**
   * Changes which assessments an examination uses (for example Test + Assignment without a Final Examination).
   * Allowed until marks exist for an assessment being removed; components of removed assessments (without marks)
   * are deleted and existing components of kept assessments stay. Teachers then enter only these assessments.
   */
  async setAssessments(examinationId: string, values: unknown, userId: string) {
    let assessments: AssessmentCategory[];
    try {
      assessments = normaliseAssessmentSet(values);
    } catch (err) {
      throw Errors.validation((err as Error).message);
    }
    const [exam, components] = await Promise.all([
      this.prisma.examination.findUnique({ where: { id: examinationId } }),
      this.prisma.assessmentComponent.findMany({
        where: { examinationId },
        select: { id: true, name: true, maxScore: true, _count: { select: { studentMarks: true } } },
        take: 2000,
      }),
    ]);
    if (!exam) throw Errors.notFound('Examination not found.');
    if (!['Draft', 'Active'].includes(exam.status)) {
      throw Errors.conflict(`The assessments of a ${exam.status} examination cannot change.`);
    }
    const previous = examAssessments(exam.requiredAssessments);

    const removed = components.filter((c) => {
      const cat = componentCategory(c.name);
      return !cat || !assessments.includes(cat);
    });
    const withMarks = removed.filter((c) => c._count.studentMarks > 0);
    if (withMarks.length > 0) {
      const names = [...new Set(withMarks.map((c) => c.name))].join(', ');
      throw Errors.conflict(`Marks are already recorded for ${names}; it cannot be removed from this examination.`, 'ASSESSMENT_HAS_MARKS');
    }
    // Kept components must still fit the new shares (e.g. Test 20 cannot stay when Test alone is out of 100).
    const { finalMax, sharedMax } = assessmentShares(assessments);
    const misfit = components.filter((c) => {
      const cat = componentCategory(c.name);
      if (!cat || !assessments.includes(cat)) return false;
      return cat === 'final' ? Number(c.maxScore) !== finalMax : Number(c.maxScore) > sharedMax;
    });
    const misfitWithMarks = misfit.filter((c) => c._count.studentMarks > 0);
    if (misfitWithMarks.length > 0) {
      throw Errors.conflict('Marks are already recorded under the current assessment maximums; the assessments cannot change now.', 'ASSESSMENT_HAS_MARKS');
    }
    const toDelete = [...removed, ...misfit].map((c) => c.id);
    await this.prisma.$transaction(async (tx) => {
      if (toDelete.length > 0) await tx.assessmentComponent.deleteMany({ where: { id: { in: toDelete } } });
      await tx.examination.update({ where: { id: examinationId }, data: { requiredAssessments: assessments.join(',') } });
      await this.audit.log(
        {
          actorUserId: userId,
          action: 'EXAMINATION_ASSESSMENTS_CHANGED',
          entityType: 'Examination',
          entityId: examinationId,
          beforeState: { assessments: previous },
          afterState: { assessments, componentsRemoved: toDelete.length },
        },
        tx,
      );
    });
    bumpSyncEpoch('academics');
    bumpSyncEpoch('results');
    this.realtime?.publish({ domain: 'academics', action: 'EXAMINATION_ASSESSMENTS_CHANGED' });
    this.realtime?.publish({ domain: 'results', action: 'EXAMINATION_ASSESSMENTS_CHANGED' });
    return {
      examinationId,
      assessments,
      labels: assessments.map((a) => ASSESSMENT_LABEL[a]),
      componentsRemoved: toDelete.length,
    };
  }

  async updateStatus(examinationId: string, status: string, userId: string) {
    const exam = await this.prisma.examination.findUnique({ where: { id: examinationId } });
    if (!exam) throw Errors.notFound('Examination not found.');
    const allowed = EXAM_STATUS_FLOW[exam.status] ?? [];
    if (!allowed.includes(status)) {
      throw Errors.conflict(`Examination status cannot change from ${exam.status} to ${status}.`);
    }
    return await this.prisma.$transaction(async (tx) => {
      const res = await tx.examination.updateMany({ where: { id: examinationId, status: exam.status }, data: { status } });
      if (res.count !== 1) throw Errors.conflict('Examination status changed concurrently. Refresh and retry.');
      await this.audit.log(
        {
          actorUserId: userId,
          action: 'EXAMINATION_STATUS_CHANGED',
          entityType: 'Examination',
          entityId: examinationId,
          details: { from: exam.status, to: status },
        },
        tx,
      );
      return tx.examination.findUnique({ where: { id: examinationId } });
    }).then((updated) => {
      bumpSyncEpoch('academics');
      bumpSyncEpoch('results');
      this.realtime?.publish({ domain: 'academics', action: 'EXAMINATION_STATUS_CHANGED' });
      this.realtime?.publish({ domain: 'results', action: 'EXAMINATION_STATUS_CHANGED' });
      return updated;
    });
  }

  /**
   * Mark Submission: the Registrar opens mark entry per assessment type (Test, Assignment, Final) with a start
   * and an end time. Each row is upserted; a type the examination does not use is refused. Teachers' gradebooks
   * refresh live, and every save path enforces these periods on the server.
   */
  async setEntryWindows(examinationId: string, body: unknown, userId: string, reason?: string) {
    const rows = Array.isArray((body as any)?.windows) ? ((body as any).windows as unknown[]) : null;
    if (!rows || rows.length === 0) throw Errors.validation('Send at least one mark-entry period.');
    const [exam, windowsBefore] = await Promise.all([
      this.prisma.examination.findUnique({
        where: { id: examinationId },
        select: { id: true, name: true, status: true, requiredAssessments: true },
      }),
      loadEntryWindows(this.prisma, [examinationId]),
    ]);
    if (!exam) throw Errors.notFound('Examination not found.');
    if (exam.status === 'Closed') throw Errors.conflict('This examination is closed; its mark-entry periods can no longer change.', 'EXAM_CLOSED');
    const used = examAssessments(exam.requiredAssessments);
    const seen = new Set<string>();
    const clean = rows.map((raw) => {
      const r = (raw ?? {}) as Record<string, unknown>;
      const category = String(r.category ?? '').toLowerCase() as AssessmentCategory;
      if (!used.includes(category)) {
        throw Errors.validation(`"${String(r.category)}" is not an assessment of ${exam.name}. Use ${used.map((c) => ASSESSMENT_LABEL[c]).join(', ')}.`);
      }
      if (seen.has(category)) throw Errors.validation(`${ASSESSMENT_LABEL[category]} appears twice.`);
      seen.add(category);
      const opensAt = new Date(String(r.opensAt ?? ''));
      const closesAt = new Date(String(r.closesAt ?? ''));
      if (Number.isNaN(opensAt.getTime()) || Number.isNaN(closesAt.getTime())) {
        throw Errors.validation(`${ASSESSMENT_LABEL[category]}: give both a start and an end date and time.`);
      }
      if (closesAt.getTime() <= opensAt.getTime()) {
        throw Errors.validation(`${ASSESSMENT_LABEL[category]}: the end must be after the start.`);
      }
      return { category, opensAt, closesAt, isActive: r.isActive !== false };
    });
    const before = windowsBefore.get(examinationId);
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        INSERT INTO assessment_entry_window (id, examination_id, category, opens_at, closes_at, is_active, updated_by_user_id, updated_at)
        SELECT gen_random_uuid(), ${examinationId}::uuid, u.category, u.opens_at, u.closes_at, u.is_active, ${userId}::uuid, NOW()
        FROM UNNEST(
          ${clean.map((c) => c.category)}::text[],
          ${clean.map((c) => c.opensAt.toISOString())}::timestamptz[],
          ${clean.map((c) => c.closesAt.toISOString())}::timestamptz[],
          ${clean.map((c) => c.isActive)}::boolean[]
        ) AS u(category, opens_at, closes_at, is_active)
        ON CONFLICT (examination_id, category) DO UPDATE
        SET opens_at = EXCLUDED.opens_at, closes_at = EXCLUDED.closes_at, is_active = EXCLUDED.is_active,
            updated_by_user_id = EXCLUDED.updated_by_user_id, updated_at = NOW()`;
      await this.audit.log(
        {
          actorUserId: userId,
          actorCode: ActorCode.ACT_04,
          action: 'MARK_ENTRY_PERIODS_SET',
          reason,
          entityType: 'Examination',
          entityId: examinationId,
          beforeState: before
            ? Object.fromEntries([...before.values()].map((w) => [w.category, { opensAt: w.opensAt, closesAt: w.closesAt, isActive: w.isActive }]))
            : null,
          afterState: Object.fromEntries(clean.map((c) => [c.category, { opensAt: c.opensAt, closesAt: c.closesAt, isActive: c.isActive }])),
          details: { examination: exam.name },
        },
        tx,
      );
    });
    bumpSyncEpoch('academics');
    this.realtime?.publish({ domain: 'academics', action: 'MARK_ENTRY_PERIODS_SET' });
    const after = (await loadEntryWindows(this.prisma, [examinationId])).get(examinationId);
    return { examinationId, entryWindows: describeWindows(after, used) };
  }

  /**
   * Opens or closes the mark entry of one semester for several grades at once. Each grade has one mark entry per
   * semester: the first opening makes it (named by Mafed, with its assessments), later ones use the same. Opening a
   * grade again after its time ended needs a reason. One grade that cannot be changed does not stop the others.
   */
  async setSemesterEntry(dto: SemesterMarkEntryDto, userId: string) {
    const wanted = Number(dto?.semester) === 1 ? 'Semester 1' : Number(dto?.semester) === 2 ? 'Semester 2' : null;
    if (!wanted) throw Errors.validation('Choose Semester 1 or Semester 2.');
    if (dto.action !== 'open' && dto.action !== 'close') throw Errors.validation("action must be 'open' or 'close'.");
    const gradeIds = [...new Set(Array.isArray(dto.gradeIds) ? dto.gradeIds.map(String) : [])];
    if (gradeIds.length === 0 || gradeIds.length > 20) throw Errors.validation('Choose at least one grade.');
    const opening = dto.action === 'open';
    const [opensAt, closesAt] = [new Date(String(dto.opensAt ?? '')), new Date(String(dto.closesAt ?? ''))];
    if (opening) {
      if (Number.isNaN(opensAt.getTime()) || Number.isNaN(closesAt.getTime())) throw Errors.validation('Give both a start and an end date and time.');
      if (closesAt <= opensAt) throw Errors.validation('The end must be after the start.');
      if (closesAt <= new Date()) throw Errors.validation('The end must be in the future.');
    }
    const reason = String(dto.reason ?? '').trim().slice(0, 500);
    const [year, terms, grades, exams, taughtGrades] = await Promise.all([
      this.prisma.academicYear.findUnique({ where: { id: String(dto.academicYearId) }, select: { id: true, name: true, code: true, status: true } }),
      this.prisma.term.findMany({ where: { academicYearId: String(dto.academicYearId) }, orderBy: { sequenceNo: 'asc' }, select: { id: true, name: true, sequenceNo: true }, take: 10 }),
      this.prisma.grade.findMany({ where: { id: { in: gradeIds }, isActive: true }, orderBy: { gradeNumber: 'asc' }, select: { id: true, name: true }, take: 20 }),
      this.prisma.examination.findMany({ where: { academicYearId: String(dto.academicYearId), gradeId: { in: gradeIds } }, orderBy: { createdAt: 'desc' } }),
      this.prisma.curriculum.groupBy({ by: ['gradeId'], where: { academicYearId: String(dto.academicYearId), gradeId: { in: gradeIds }, isActive: true, semester: { in: [wanted, 'Both'] }, subject: { isActive: true } } }),
    ]);
    if (!year) throw Errors.notFound('Academic year not found.');
    if (opening && ['Closed', 'Archived'].includes(year.status)) throw Errors.conflict('This academic year is closed.');
    const term = terms.find((t) => semesterForTerm(t) === wanted);
    if (!term) throw Errors.conflict(`This academic year has no ${wanted} yet. Add the semesters first.`, 'SEMESTER_MISSING');
    if (grades.length !== gradeIds.length) throw Errors.validation('Grade not found or inactive.');
    const rank = ['Active', 'Draft', 'Completed', 'Closed'];
    const entryOf = (gradeId: string) => exams.filter((e) => e.gradeId === gradeId && e.termId === term.id).sort((a, b) => rank.indexOf(a.status) - rank.indexOf(b.status))[0];
    const windows = await loadEntryWindows(this.prisma, exams.map((e) => e.id));
    const isAgain = (e: (typeof exams)[number]) => {
      const set = [...(windows.get(e.id)?.values() ?? [])];
      return ['Completed', 'Closed'].includes(e.status) || (set.length > 0 && set.every((w) => !w.isActive || w.closesAt < new Date()));
    };
    if (opening && reason.length < 5) {
      const again = grades.filter((g) => entryOf(g.id) && isAgain(entryOf(g.id)!));
      if (again.length > 0) throw Errors.conflict(`The ${wanted} mark entry of ${again.map((g) => g.name).join(', ')} has ended. Write why it is opened again (at least 5 characters).`, 'REASON_REQUIRED');
    }

    const results: Array<{ gradeId: string; gradeName: string; done: boolean; outcome: string }> = [];
    for (const grade of grades) {
      const say = (done: boolean, outcome: string) => results.push({ gradeId: grade.id, gradeName: grade.name, done, outcome });
      try {
        let exam = entryOf(grade.id);
        if (!opening) {
          const open = exam ? [...(windows.get(exam.id)?.values() ?? [])].filter((w) => w.isActive && w.closesAt > new Date()) : [];
          if (!exam || open.length === 0) {
            say(false, 'Mark entry is not open.');
            continue;
          }
          await this.setEntryWindows(exam.id, { windows: open.map((w) => ({ ...w, opensAt: w.opensAt.toISOString(), closesAt: w.closesAt.toISOString(), isActive: false })) }, userId);
          say(true, 'Closed');
          continue;
        }
        if (!taughtGrades.some((t) => t.gradeId === grade.id)) {
          say(false, 'No subjects are set for this grade and semester.');
          continue;
        }
        const first = !exam;
        exam ??= await this.create(
          { academicYearId: year.id, termId: term.id, gradeId: grade.id, examWindowStart: opensAt.toISOString(), examWindowEnd: closesAt.toISOString(), assessments: dto.assessments },
          userId,
        );
        const used = examAssessments(exam.requiredAssessments);
        const shared = used.includes('test') && used.includes('assignment');
        // Subjects that already have their assessments are left as they are.
        await this.applyStandardComponentPreset({ examinationId: exam.id, ...(shared && first && dto.testMax !== undefined ? { testMax: dto.testMax } : {}) }, userId).catch((err) => {
          if (!['Completed', 'Closed'].includes(exam!.status)) throw err;
        });
        if (exam.status !== 'Active') await this.reopen(exam.id, exam.status, reason, userId);
        await this.setEntryWindows(exam.id, { windows: used.map((category) => ({ category, opensAt: opensAt.toISOString(), closesAt: closesAt.toISOString(), isActive: true })) }, userId, first ? undefined : reason || undefined);
        say(true, opensAt > new Date() ? 'Scheduled' : 'Open');
      } catch (err) {
        say(false, err instanceof Error ? err.message : 'It could not be changed.');
      }
    }
    return { semester: wanted, results };
  }

  /** Any earlier state back to open for marks. The reason is kept in the audit log. */
  private async reopen(examinationId: string, from: string, reason: string, userId: string) {
    await this.prisma.$transaction(async (tx) => {
      const done = await tx.examination.updateMany({ where: { id: examinationId, status: from }, data: { status: 'Active' } });
      if (done.count !== 1) throw Errors.conflict('The mark entry was changed by someone else. Refresh and try again.');
      await this.audit.log(
        { actorUserId: userId, actorCode: ActorCode.ACT_04, action: from === 'Draft' ? 'EXAMINATION_STATUS_CHANGED' : 'MARK_ENTRY_REOPENED', entityType: 'Examination', entityId: examinationId, reason: reason || undefined, details: { from, to: 'Active' } },
        tx,
      );
    });
    bumpSyncEpoch('academics');
    bumpSyncEpoch('results');
    this.realtime?.publish({ domain: 'results', action: 'EXAMINATION_STATUS_CHANGED' });
  }
}
