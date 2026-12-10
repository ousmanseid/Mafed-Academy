import { Injectable } from '@nestjs/common';
import { Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { semesterForTerm } from '../academics/course-enrollment.js';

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
  ) {}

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
    // Subjects taught per grade this year (the curriculum), for assessment component setup.
    const curriculum = await this.prisma.curriculum.findMany({
      where: { academicYearId: year, isActive: true },
      select: { gradeId: true, semester: true, subject: { select: { id: true, code: true, name: true } } },
    });
    const subjectsByGrade: Record<string, Array<{ id: string; code: string; name: string; semesters: string[] }>> = {};
    for (const c of curriculum) {
      const list = (subjectsByGrade[c.gradeId] ??= []);
      const existing = list.find((s) => s.id === c.subject.id);
      if (existing) existing.semesters.push(c.semester);
      else list.push({ ...c.subject, semesters: [c.semester] });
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
    });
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
    });
  }
}
