import { Injectable, Optional } from '@nestjs/common';
import { ActorCode, Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { bumpSyncEpoch } from '../common/sync-epoch.js';
import { semesterForTerm } from '../academics/course-enrollment.js';
import { componentCategory, COURSE_TOTAL_MAX, FINAL_EXAM_MAX } from './assessment-structure.js';

export interface CreateExaminationDto {
  academicYearId: string;
  termId: string;
  gradeId: string;
  name: string;
  examWindowStart: string;
  examWindowEnd: string;
}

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

  async list(academicYearId?: string) {
    const year =
      academicYearId ??
      (await this.prisma.academicYear.findFirst({ where: { status: 'Active' }, select: { id: true } }))?.id;
    if (!year) return { academicYearId: null, terms: [], examinations: [] };
    const [terms, exams, grades] = await Promise.all([
      this.prisma.term.findMany({
        where: { academicYearId: year },
        orderBy: { sequenceNo: 'asc' },
        select: { id: true, name: true, sequenceNo: true, startDate: true, endDate: true },
      }),
      this.prisma.examination.findMany({
        where: { academicYearId: year },
        orderBy: [{ examWindowStart: 'asc' }, { name: 'asc' }],
        include: { assessmentComponents: { select: { id: true, subjectId: true, name: true, maxScore: true, weightPercent: true } } },
      }),
      this.prisma.grade.findMany({ where: { isActive: true }, orderBy: { gradeNumber: 'asc' }, select: { id: true, name: true } }),
    ]);
    // Subjects taught per grade this year (the curriculum), grouped with stream metadata for assessment component setup.
    const curriculum = await this.prisma.curriculum.findMany({
      where: { academicYearId: year, isActive: true, subject: { isActive: true } },
      select: {
        gradeId: true,
        streamId: true,
        semester: true,
        stream: { select: { id: true, code: true, name: true } },
        subject: { select: { id: true, code: true, name: true } },
      },
      take: 1500,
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
        components: e.assessmentComponents,
      })),
    };
  }

  async create(dto: CreateExaminationDto, userId: string) {
    const name = (dto?.name ?? '').replace(/\s+/g, ' ').trim();
    if (name.length < 3 || name.length > 120) throw Errors.validation('Examination name must be 3–120 characters.');
    if (!dto.academicYearId || !dto.termId || !dto.gradeId) {
      throw Errors.validation('Academic year, term and grade are required.');
    }
    const start = new Date(dto.examWindowStart);
    const end = new Date(dto.examWindowEnd);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
      throw Errors.validation('Provide a valid examination window (end on or after start).');
    }
    const [year, term, grade] = await Promise.all([
      this.prisma.academicYear.findUnique({ where: { id: dto.academicYearId }, select: { id: true, status: true } }),
      this.prisma.term.findUnique({ where: { id: dto.termId }, select: { id: true, academicYearId: true, name: true, sequenceNo: true } }),
      this.prisma.grade.findUnique({ where: { id: dto.gradeId }, select: { id: true, isActive: true } }),
    ]);
    if (!year) throw Errors.notFound('Academic year not found.');
    if (year.status === 'Closed' || year.status === 'Archived') {
      throw Errors.conflict('Examinations cannot be added to a closed academic year.');
    }
    if (!term || term.academicYearId !== year.id) throw Errors.validation('The term does not belong to this academic year.');
    if (!semesterForTerm(term)) throw Errors.validation('The term must map to Semester 1 or Semester 2.');
    if (!grade || !grade.isActive) throw Errors.validation('Grade not found or inactive.');

    const duplicate = await this.prisma.examination.findFirst({
      where: { academicYearId: year.id, termId: term.id, gradeId: grade.id, name: { equals: name, mode: 'insensitive' } },
      select: { id: true },
    });
    if (duplicate) throw Errors.conflict('An examination with this name already exists for this grade and term.');

    return await this.prisma.$transaction(async (tx) => {
      const exam = await tx.examination.create({
        data: {
          academicYearId: year.id,
          termId: term.id,
          gradeId: grade.id,
          name,
          examWindowStart: start,
          examWindowEnd: end,
          status: 'Draft',
        },
      });
      await this.audit.log(
        {
          actorUserId: userId,
          action: 'EXAMINATION_CREATED',
          entityType: 'Examination',
          entityId: exam.id,
          details: { name, termId: term.id, gradeId: grade.id },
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

    const testMax = Number(dto.testMax ?? 20);
    const assignmentMax = Number(dto.assignmentMax ?? 20);
    if (!Number.isFinite(testMax) || !Number.isFinite(assignmentMax) || testMax <= 0 || assignmentMax <= 0) {
      throw Errors.validation('Test and Assignment maximum marks must be positive numbers.');
    }
    if (Math.abs(testMax + assignmentMax - (COURSE_TOTAL_MAX - FINAL_EXAM_MAX)) > 0.001) {
      throw Errors.validation(
        `Test (${testMax}) + Assignment (${assignmentMax}) must equal ${COURSE_TOTAL_MAX - FINAL_EXAM_MAX} so Final Examination (${FINAL_EXAM_MAX}) makes ${COURSE_TOTAL_MAX}.`,
      );
    }

    const term = exam.termId
      ? await this.prisma.term.findUnique({ where: { id: exam.termId }, select: { name: true, sequenceNo: true } })
      : null;
    const semester = semesterForTerm(term);

    const curriculumSubjects = await this.prisma.curriculum.findMany({
      where: {
        academicYearId: exam.academicYearId,
        gradeId: exam.gradeId,
        isActive: true,
        ...(dto.subjectId ? { subjectId: dto.subjectId } : {}),
        ...(semester ? { semester: { in: [semester, 'Both'] } } : {}),
        subject: {
          isActive: true,
          ...(dto.departmentId ? { departmentId: dto.departmentId } : {}),
        },
      },
      select: { subjectId: true, subject: { select: { name: true } } },
      take: 200,
    });
    const uniqueSubjectIds = [...new Set(curriculumSubjects.map((c) => c.subjectId))];
    if (uniqueSubjectIds.length === 0) {
      throw Errors.validation('No active curriculum subjects found matching this examination and grade.');
    }

    const [existingComponents, lockedSubs] = await Promise.all([
      this.prisma.assessmentComponent.findMany({
        where: { examinationId: exam.id, subjectId: { in: uniqueSubjectIds } },
        select: { subjectId: true, name: true },
        take: 1000,
      }),
      this.prisma.markSubmission.findMany({
        where: { examinationId: exam.id, subjectId: { in: uniqueSubjectIds }, status: { notIn: ['Draft', 'ReturnedToTeacher'] } },
        select: { subjectId: true },
        take: 500,
      }),
    ]);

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
      rowsToCreate.push(
        { examinationId: exam.id, subjectId: sid, name: 'Test', maxScore: testMax, weightPercent: testMax },
        { examinationId: exam.id, subjectId: sid, name: 'Assignment', maxScore: assignmentMax, weightPercent: assignmentMax },
        { examinationId: exam.id, subjectId: sid, name: 'Final Examination', maxScore: FINAL_EXAM_MAX, weightPercent: FINAL_EXAM_MAX },
      );
    }

    if (rowsToCreate.length > 0) {
      await this.prisma.assessmentComponent.createMany({ data: rowsToCreate });
      await this.audit.log({
        actorUserId: userId,
        action: 'ASSESSMENT_PRESET_APPLIED',
        actorCode: ActorCode.ACT_04,
        entityType: 'Examination',
        entityId: exam.id,
        details: { testMax, assignmentMax, finalMax: FINAL_EXAM_MAX, componentsCreated: rowsToCreate.length },
      });
      bumpSyncEpoch('academics');
      bumpSyncEpoch('results');
      this.realtime?.publish({ domain: 'academics', action: 'ASSESSMENT_COMPONENTS_CREATED' });
      this.realtime?.publish({ domain: 'results', action: 'ASSESSMENT_COMPONENTS_CREATED' });
    }

    return {
      examinationId: exam.id,
      subjectsConfigured: Math.floor(rowsToCreate.length / 3),
      componentsCreated: rowsToCreate.length,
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
}
