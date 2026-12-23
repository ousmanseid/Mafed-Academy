import { Injectable, Logger, Optional } from '@nestjs/common';
import { Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { IamMailerService } from '../iam/iam-mailer.service.js';
import { TimetablePeriodService } from './timetable-period.service.js';
import { semesterForTerm } from './course-enrollment.js';
import { eager } from '../academic-ops/eager.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HM = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const DAY_NAMES = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export interface SlotInput {
  sectionId?: string;
  subjectId?: string;
  teacherEmployeeId?: string;
  classroomId?: string | null;
  dayOfWeek?: number;
  periodNo?: number;
  startTime?: string;
  endTime?: string;
}

interface HogScope {
  grades: Array<{ id: string; name: string; appointmentId: string; sectionId: string | null }>;
}

const toMinutes = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
const timeHm = (d: Date) => d.toISOString().slice(11, 16);
const timeValue = (hm: string) => new Date(`1970-01-01T${hm}:00.000Z`);
const personName = (p: { firstName?: string | null; middleName?: string | null; lastName?: string | null } | null | undefined) =>
  [p?.firstName, p?.middleName, p?.lastName].filter(Boolean).join(' ') || 'Teacher';

// ----- Which timetable is live (shared by every reader) -----

  /** The term of a year that is running today (else the latest started, else the first). */
type TermRow = { id: string; academicYearId: string; startDate: Date; endDate: Date; sequenceNo: number };
type PublishedRow = { id: string; academicYearId: string; termId: string; gradeId: string | null; publishedAt: Date | null };

/** The term of a year that is running today (else the latest started, else the first). */
function pickCurrentTerm(terms: TermRow[], today = new Date()): string | null {
  const sorted = [...terms].sort((a, b) => a.sequenceNo - b.sequenceNo);
  if (sorted.length === 0) return null;
  const running = sorted.find((t) => t.startDate <= today && t.endDate >= today);
  if (running) return running.id;
  const started = sorted.filter((t) => t.startDate <= today);
  return (started[started.length - 1] ?? sorted[0]!).id;
}

/**
 * Of a year's published timetables, the live ones for one grade: the current term's (else the most recently
 * published term's), with a grade's own timetable taking precedence over a legacy school-wide one.
 */
function pickLive(published: PublishedRow[], currentTerm: string | null, gradeId: string | null): string[] {
  if (published.length === 0) return [];
  const byNewest = [...published].sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0));
  const inTerm = byNewest.filter((t) => t.termId === currentTerm);
  const pool = inTerm.length > 0 ? inTerm : byNewest.filter((t) => t.termId === byNewest[0]!.termId);
  if (!gradeId) return pool.map((t) => t.id);
  const own = pool.filter((t) => t.gradeId === gradeId);
  return (own.length > 0 ? own : pool.filter((t) => t.gradeId === null)).map((t) => t.id);
}

export async function currentTermId(prisma: PrismaService, academicYearId: string): Promise<string | null> {
  const terms = await prisma.term.findMany({
    where: { academicYearId },
    select: { id: true, academicYearId: true, startDate: true, endDate: true, sequenceNo: true },
    take: 12,
  });
  return pickCurrentTerm(terms);
}

/** Published timetables that are live for one grade of one year (two queries). */
export async function liveTimetableIds(prisma: PrismaService, academicYearId: string, gradeId: string | null): Promise<string[]> {
  const [published, terms] = await Promise.all([
    prisma.timetable.findMany({
      where: { academicYearId, status: 'Published', ...(gradeId ? { OR: [{ gradeId }, { gradeId: null }] } : {}) },
      select: { id: true, academicYearId: true, termId: true, gradeId: true, publishedAt: true },
      take: 50,
    }),
    prisma.term.findMany({
      where: { academicYearId },
      select: { id: true, academicYearId: true, startDate: true, endDate: true, sequenceNo: true },
      take: 12,
    }),
  ]);
  return pickLive(published, pickCurrentTerm(terms), gradeId);
}

/** Live timetables of every grade of the current academic year(s): what teachers teach this term (two queries). */
export async function liveTimetableIdsForCurrentYears(prisma: PrismaService): Promise<string[]> {
  const [published, terms] = await Promise.all([
    prisma.timetable.findMany({
      where: { status: 'Published', academicYear: { isCurrent: true } },
      select: { id: true, academicYearId: true, termId: true, gradeId: true, publishedAt: true },
      take: 200,
    }),
    prisma.term.findMany({
      where: { academicYear: { isCurrent: true } },
      select: { id: true, academicYearId: true, startDate: true, endDate: true, sequenceNo: true },
      take: 50,
    }),
  ]);
  const out = new Set<string>();
  for (const yearId of new Set(published.map((p) => p.academicYearId))) {
    const yearPublished = published.filter((p) => p.academicYearId === yearId);
    const current = pickCurrentTerm(terms.filter((t) => t.academicYearId === yearId));
    const gradeIds = new Set(yearPublished.map((p) => p.gradeId).filter((g): g is string => Boolean(g)));
    for (const g of gradeIds) {
      for (const id of pickLive(yearPublished, current, g)) {
        out.add(id);
      }
    }
    // A legacy school-wide timetable stays live for grades that have no timetable of their own.
    for (const id of pickLive(yearPublished.filter((p) => p.gradeId === null), current, null)) {
      out.add(id);
    }
  }
  return [...out];
}

/**
 * The school timetable, owned by the Head of Grade.
 *
 * One authoritative record per (academic year, term, grade): the Head of Grade edits a Draft version and
 * publishes it; publishing archives that grade's previous version for the term. Every dashboard (student,
 * guardian, teacher, Department Head, admin) reads the Published version, so there is one timetable, not a
 * copy per dashboard.
 *
 * Each slot is validated on save and again on publish:
 *  - the section belongs to the timetable's grade and year;
 *  - the subject is in the grade's active curriculum for the term's semester;
 *  - the teacher holds an active teaching assignment for that subject in that section;
 *  - no section, teacher or classroom is double-booked (same day, overlapping time), both inside the
 *    timetable and against every other grade's Published timetable for the same term.
 */
@Injectable()
export class GradeTimetableService {
  private readonly logger = new Logger(GradeTimetableService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly periods: TimetablePeriodService,
    @Optional() private readonly realtime?: RealtimeService,
    @Optional() private readonly mailer?: IamMailerService,
  ) {}

  // ---------------------------------------------------------------------------------------------------------
  // Scope
  // ---------------------------------------------------------------------------------------------------------

  /** Grades the person heads today (one active HeadOfGrade appointment per grade). */
  async headOfGradeScope(personId: string): Promise<HogScope> {
    const now = new Date();
    // The school has only a few grades: they are read together with the appointments and matched below.
    const [appointments, allGrades] = await Promise.all([
      this.prisma.appointment.findMany({
        where: {
          employee: { personId },
          appointmentType: 'HeadOfGrade',
          status: 'Active',
          startDate: { lte: now },
          endDate: { gte: now },
          gradeId: { not: null },
        },
        select: { id: true, gradeId: true, sectionId: true },
        take: 20,
      }),
      this.prisma.grade.findMany({
        select: { id: true, name: true, gradeNumber: true },
        orderBy: { gradeNumber: 'asc' },
        take: 200,
      }),
    ]);
    if (appointments.length === 0) {
      throw Errors.forbidden("Action requires an active temporal appointment as 'HeadOfGrade' (IC-11).", 'APPOINTMENT_EXPIRED_OR_INACTIVE');
    }
    const grades = allGrades.filter((g) => appointments.some((a) => a.gradeId === g.id));
    return {
      grades: grades.map((g) => {
        const a = appointments.find((x) => x.gradeId === g.id)!;
        return { id: g.id, name: g.name, appointmentId: a.id, sectionId: a.sectionId ?? null };
      }),
    };
  }

  private async assertGrade(personId: string, gradeId: string) {
    return this.gradeInScope(await this.headOfGradeScope(personId), gradeId);
  }

  private gradeInScope(scope: HogScope, gradeId: string) {
    const grade = scope.grades.find((g) => g.id === gradeId);
    if (!grade) throw Errors.forbidden('You are not the Head of Grade of that grade.', 'GRADE_SCOPE_MISMATCH');
    return { scope, grade };
  }

  private async loadOwnTimetable(personId: string, timetableId: string) {
    if (!UUID.test(timetableId || '')) throw Errors.validation('Choose a timetable.');
    const scope$ = eager(() => this.headOfGradeScope(personId));
    const timetable = await this.prisma.timetable.findUnique({ where: { id: timetableId } });
    if (!timetable || !timetable.gradeId) throw Errors.notFound('Timetable not found.');
    this.gradeInScope(await scope$, timetable.gradeId);
    return timetable;
  }

  // ---------------------------------------------------------------------------------------------------------
  // Which timetable is "live"
  // ---------------------------------------------------------------------------------------------------------

  currentTermId(academicYearId: string) {
    return currentTermId(this.prisma, academicYearId);
  }

  liveTimetableIds(academicYearId: string, gradeId: string | null) {
    return liveTimetableIds(this.prisma, academicYearId, gradeId);
  }

  liveTimetableIdsForCurrentYears() {
    return liveTimetableIdsForCurrentYears(this.prisma);
  }

  // ---------------------------------------------------------------------------------------------------------
  // Head of Grade: list, create, detail
  // ---------------------------------------------------------------------------------------------------------

  async overview(personId: string, query: { gradeId?: string; academicYearId?: string }) {
    const years$ = eager(() =>
      this.prisma.academicYear.findMany({
        select: { id: true, name: true, code: true, isCurrent: true, status: true },
        orderBy: { startDate: 'desc' },
        take: 20,
      }),
    );
    const scope = await this.headOfGradeScope(personId);
    const grade = query.gradeId ? scope.grades.find((g) => g.id === query.gradeId) : scope.grades[0];
    if (!grade) throw Errors.forbidden('You are not the Head of Grade of that grade.', 'GRADE_SCOPE_MISMATCH');
    const years = await years$;
    const year =
      (query.academicYearId && years.find((y) => y.id === query.academicYearId)) || years.find((y) => y.isCurrent) || years[0] || null;
    if (!year) return { grades: scope.grades, gradeId: grade.id, academicYears: [], academicYearId: null, terms: [], timetables: [], periods: this.periods.getStandardPeriods() };
    const [terms, timetables] = await Promise.all([
      this.prisma.term.findMany({
        where: { academicYearId: year.id },
        select: { id: true, name: true, sequenceNo: true, startDate: true, endDate: true },
        orderBy: { sequenceNo: 'asc' },
        take: 12,
      }),
      this.prisma.timetable.findMany({
        where: { academicYearId: year.id, gradeId: grade.id },
        select: { id: true, termId: true, versionNo: true, status: true, publishedAt: true, createdAt: true, updatedAt: true, _count: { select: { timetableSlots: true } } },
        orderBy: [{ termId: 'asc' }, { versionNo: 'desc' }],
        take: 100,
      }),
    ]);
    const termById = new Map(terms.map((t) => [t.id, t]));
    return {
      grades: scope.grades.map((g) => ({ id: g.id, name: g.name })),
      gradeId: grade.id,
      academicYears: years.map((y) => ({ id: y.id, name: y.name || y.code, isCurrent: y.isCurrent })),
      academicYearId: year.id,
      terms: terms.map((t) => ({ id: t.id, name: t.name, semester: semesterForTerm(t) })),
      timetables: timetables.map((t) => ({
        id: t.id,
        termId: t.termId,
        termName: termById.get(t.termId)?.name ?? '',
        semester: semesterForTerm(termById.get(t.termId)),
        versionNo: t.versionNo,
        status: t.status,
        publishedAt: t.publishedAt,
        updatedAt: t.updatedAt,
        slotCount: t._count.timetableSlots,
      })),
      periods: this.periods.getStandardPeriods(),
    };
  }

  /**
   * Opens the grade's Draft for the term, creating it when there is none. A new Draft starts as a copy of
   * the grade's Published version, so editing a published timetable never empties it for students.
   */
  async createDraft(personId: string, userId: string, dto: { gradeId?: string; academicYearId?: string; termId?: string }) {
    if (!UUID.test(dto?.gradeId ?? '') || !UUID.test(dto?.academicYearId ?? '') || !UUID.test(dto?.termId ?? '')) {
      throw Errors.validation('Choose the grade, academic year and semester.');
    }
    const term$ = eager(() => this.prisma.term.findUnique({ where: { id: dto.termId! }, select: { id: true, academicYearId: true } }));
    await this.assertGrade(personId, dto.gradeId!);
    const term = await term$;
    if (!term || term.academicYearId !== dto.academicYearId) throw Errors.validation('That semester does not belong to the academic year.');

    return this.prisma.$transaction(async (tx) => {
      // One draft per grade and term; serialise concurrent "create" clicks on the same key.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`timetable:${dto.academicYearId}:${dto.termId}:${dto.gradeId}`}))`;
      const existing = await tx.timetable.findFirst({
        where: { academicYearId: dto.academicYearId!, termId: dto.termId!, gradeId: dto.gradeId!, status: 'Draft' },
      });
      if (existing) return { ...existing, reused: true };
      const [latest, published] = await Promise.all([
        tx.timetable.findFirst({ where: { academicYearId: dto.academicYearId!, termId: dto.termId!, gradeId: dto.gradeId! }, orderBy: { versionNo: 'desc' }, select: { versionNo: true } }),
        tx.timetable.findFirst({
          where: { academicYearId: dto.academicYearId!, termId: dto.termId!, gradeId: dto.gradeId!, status: 'Published' },
          select: { id: true, timetableSlots: true },
        }),
      ]);
      const draft = await tx.timetable.create({
        data: {
          academicYearId: dto.academicYearId!,
          termId: dto.termId!,
          gradeId: dto.gradeId!,
          versionNo: (latest?.versionNo ?? 0) + 1,
          status: 'Draft',
          createdByUserId: userId,
        },
      });
      if (published?.timetableSlots.length) {
        await tx.timetableSlot.createMany({
          data: published.timetableSlots.map((s) => ({
            timetableId: draft.id,
            sectionId: s.sectionId,
            subjectId: s.subjectId,
            teacherEmployeeId: s.teacherEmployeeId,
            classroomId: s.classroomId,
            dayOfWeek: s.dayOfWeek,
            periodNo: s.periodNo,
            startTime: s.startTime,
            endTime: s.endTime,
          })),
        });
      }
      await this.audit.log(
        {
          entityType: 'Timetable',
          entityId: draft.id,
          action: 'CREATE',
          actorUserId: userId,
          afterState: { gradeId: dto.gradeId, termId: dto.termId, versionNo: draft.versionNo, copiedSlots: published?.timetableSlots.length ?? 0 },
        },
        tx,
      );
      return { ...draft, reused: false };
    });
  }

  /** A timetable with its slots and everything the editor needs to choose from. */
  async detail(personId: string, timetableId: string) {
    const timetable = await this.loadOwnTimetable(personId, timetableId);
    return this.buildDetail(timetable);
  }

  private async buildDetail(timetable: { id: string; academicYearId: string; termId: string; gradeId: string | null; versionNo: number; status: string; publishedAt: Date | null; updatedAt: Date }) {
    const gradeId = timetable.gradeId!;
    const [grade, term, year, sections, slots, classrooms, yearCurriculum] = await Promise.all([
      this.prisma.grade.findUnique({ where: { id: gradeId }, select: { id: true, name: true } }),
      this.prisma.term.findUnique({ where: { id: timetable.termId }, select: { id: true, name: true, sequenceNo: true } }),
      this.prisma.academicYear.findUnique({ where: { id: timetable.academicYearId }, select: { id: true, name: true, code: true } }),
      this.prisma.section.findMany({
        where: { academicYearId: timetable.academicYearId, gradeId, isActive: true },
        select: { id: true, name: true, streamId: true, classroomId: true },
        orderBy: { name: 'asc' },
        take: 100,
      }),
      this.prisma.timetableSlot.findMany({
        where: { timetableId: timetable.id },
        orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
        take: 2000,
      }),
      this.prisma.classroom.findMany({ select: { id: true, roomCode: true, building: true, roomType: true, capacity: true }, orderBy: { roomCode: 'asc' }, take: 500 }),
      this.prisma.curriculum.findMany({
        where: { academicYearId: timetable.academicYearId, gradeId, isActive: true },
        select: { semester: true, subjectId: true, streamId: true, sectionId: true, weeklyPeriods: true, subject: { select: { id: true, code: true, name: true } } },
        take: 1000,
      }),
    ]);
    const semester = semesterForTerm(term);
    const curriculum = semester ? yearCurriculum.filter((c) => c.semester === semester || c.semester === 'Both') : yearCurriculum;
    const sectionIds = sections.map((s) => s.id);
    const subjectById = new Map(curriculum.map((c) => [c.subjectId, c.subject]));
    const extraSubjectIds = [...new Set(slots.map((s) => s.subjectId))].filter((id) => !subjectById.has(id));
    const slotTeacherIds = [...new Set(slots.map((s) => s.teacherEmployeeId))];
    const [assignments, slotTeachers, extraSubjects, conflicts] = await Promise.all([
      sectionIds.length
        ? this.prisma.teacherAssignment.findMany({
            where: { academicYearId: timetable.academicYearId, sectionId: { in: sectionIds }, isActive: true },
            select: { sectionId: true, subjectId: true, employeeId: true, assignmentRole: true, employee: { select: { person: { select: { firstName: true, middleName: true, lastName: true } } } } },
            take: 2000,
          })
        : Promise.resolve([]),
      slotTeacherIds.length
        ? this.prisma.employee.findMany({
            where: { id: { in: slotTeacherIds } },
            select: { id: true, person: { select: { firstName: true, middleName: true, lastName: true } } },
            take: slotTeacherIds.length,
          })
        : Promise.resolve([]),
      extraSubjectIds.length
        ? this.prisma.subject.findMany({
            where: { id: { in: extraSubjectIds } },
            select: { id: true, code: true, name: true },
            take: extraSubjectIds.length,
          })
        : Promise.resolve([]),
      this.findExternalConflicts(timetable, slots),
    ]);
    const teacherName = new Map(slotTeachers.map((t) => [t.id, personName(t.person)]));
    for (const subj of extraSubjects) {
      subjectById.set(subj.id, subj);
    }
    const classroomById = new Map(classrooms.map((c) => [c.id, c]));
    const sectionById = new Map(sections.map((s) => [s.id, s]));

    const sectionOptions = sections.map((sec) => {
      const subjects = curriculum
        .filter((c) => (!c.streamId || c.streamId === sec.streamId) && (!c.sectionId || c.sectionId === sec.id))
        .filter((c, i, all) => all.findIndex((x) => x.subjectId === c.subjectId) === i)
        .map((c) => {
          const scheduled = slots.filter((s) => s.sectionId === sec.id && s.subjectId === c.subjectId).length;
          return {
            subjectId: c.subjectId,
            code: c.subject.code,
            name: c.subject.name,
            weeklyPeriods: c.weeklyPeriods,
            scheduledPeriods: scheduled,
            teachers: assignments
              .filter((a) => a.sectionId === sec.id && a.subjectId === c.subjectId)
              .map((a) => ({ employeeId: a.employeeId, name: personName(a.employee.person), role: a.assignmentRole })),
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
      const home = sec.classroomId ? classroomById.get(sec.classroomId) : undefined;
      return { id: sec.id, name: sec.name, classroomId: sec.classroomId, classroomCode: home?.roomCode ?? null, subjects };
    });

    return {
      timetable: {
        id: timetable.id,
        status: timetable.status,
        versionNo: timetable.versionNo,
        publishedAt: timetable.publishedAt,
        updatedAt: timetable.updatedAt,
        editable: timetable.status === 'Draft',
      },
      grade,
      term: term ? { id: term.id, name: term.name, semester } : null,
      academicYear: year ? { id: year.id, name: year.name || year.code } : null,
      periods: this.periods.getStandardPeriods(),
      days: [1, 2, 3, 4, 5, 6].map((d) => ({ dayOfWeek: d, name: DAY_NAMES[d] })),
      sections: sectionOptions,
      classrooms,
      slots: slots.map((s) => ({
        id: s.id,
        sectionId: s.sectionId,
        sectionName: sectionById.get(s.sectionId)?.name ?? '',
        subjectId: s.subjectId,
        subjectName: subjectById.get(s.subjectId)?.name ?? 'Subject',
        subjectCode: subjectById.get(s.subjectId)?.code ?? '',
        teacherEmployeeId: s.teacherEmployeeId,
        teacherName: teacherName.get(s.teacherEmployeeId) ?? 'Teacher',
        classroomId: s.classroomId,
        classroomCode: classroomById.get(s.classroomId)?.roomCode ?? '',
        dayOfWeek: s.dayOfWeek,
        dayName: DAY_NAMES[s.dayOfWeek] ?? String(s.dayOfWeek),
        periodNo: s.periodNo,
        startTime: timeHm(s.startTime),
        endTime: timeHm(s.endTime),
        conflict: conflicts.get(s.id) ?? null,
      })),
      conflictCount: conflicts.size,
    };
  }

  // ---------------------------------------------------------------------------------------------------------
  // Slots
  // ---------------------------------------------------------------------------------------------------------

  async addSlot(personId: string, userId: string, timetableId: string, input: SlotInput) {
    const timetable = await this.loadOwnTimetable(personId, timetableId);
    this.assertEditable(timetable.status);
    const slot = await this.validateSlot(timetable, input, null);
    const created = await this.writeSlot(() =>
      this.prisma.timetableSlot.create({ data: { timetableId: timetable.id, ...slot } }),
    );
    await this.touch(timetable.id, userId, 'TimetableSlot', created.id, 'CREATE', slot);
    return this.buildDetail({ ...timetable, updatedAt: new Date() });
  }

  async updateSlot(personId: string, userId: string, timetableId: string, slotId: string, input: SlotInput) {
    const current$ = eager(() => this.prisma.timetableSlot.findFirst({ where: { id: slotId, timetableId } }));
    const timetable = await this.loadOwnTimetable(personId, timetableId);
    this.assertEditable(timetable.status);
    if (!UUID.test(slotId || '')) throw Errors.validation('Choose a period to change.');
    const current = await current$;
    if (!current) throw Errors.notFound('That period is not on this timetable.');
    const merged: SlotInput = {
      sectionId: input.sectionId ?? current.sectionId,
      subjectId: input.subjectId ?? current.subjectId,
      teacherEmployeeId: input.teacherEmployeeId ?? current.teacherEmployeeId,
      classroomId: input.classroomId === undefined ? current.classroomId : input.classroomId,
      dayOfWeek: input.dayOfWeek ?? current.dayOfWeek,
      periodNo: input.periodNo ?? current.periodNo,
      startTime: input.startTime ?? timeHm(current.startTime),
      endTime: input.endTime ?? timeHm(current.endTime),
    };
    const slot = await this.validateSlot(timetable, merged, slotId);
    await this.writeSlot(() => this.prisma.timetableSlot.update({ where: { id: slotId }, data: slot }));
    await this.touch(timetable.id, userId, 'TimetableSlot', slotId, 'UPDATE', slot);
    return this.buildDetail({ ...timetable, updatedAt: new Date() });
  }

  async deleteSlot(personId: string, userId: string, timetableId: string, slotId: string) {
    const timetable = await this.loadOwnTimetable(personId, timetableId);
    this.assertEditable(timetable.status);
    const res = await this.prisma.timetableSlot.deleteMany({ where: { id: slotId, timetableId: timetable.id } });
    if (res.count === 0) throw Errors.notFound('That period is not on this timetable.');
    await this.touch(timetable.id, userId, 'TimetableSlot', slotId, 'DELETE', {});
    return this.buildDetail({ ...timetable, updatedAt: new Date() });
  }

  /** Throws away an unpublished draft (the Published version, if any, stays live). */
  async discardDraft(personId: string, userId: string, timetableId: string) {
    const timetable = await this.loadOwnTimetable(personId, timetableId);
    this.assertEditable(timetable.status);
    await this.prisma.timetable.delete({ where: { id: timetable.id } });
    await this.audit.log({ entityType: 'Timetable', entityId: timetable.id, action: 'DELETE', actorUserId: userId, beforeState: { status: 'Draft', versionNo: timetable.versionNo } });
    return { discarded: true, id: timetable.id };
  }

  /**
   * Publishes the draft: every slot is re-validated (curriculum, teacher assignment, clashes with other
   * grades' published timetables), the grade's previous version for the term is archived, and every reader
   * sees the new version at once.
   */
  async publish(personId: string, userId: string, timetableId: string) {
    const slots$ = eager(() => this.prisma.timetableSlot.findMany({ where: { timetableId }, take: 2000 }));
    const timetable = await this.loadOwnTimetable(personId, timetableId);
    if (timetable.status === 'Published') throw Errors.conflict('This timetable is already published.', 'ALREADY_PUBLISHED');
    this.assertEditable(timetable.status);
    const slots = await slots$;
    if (slots.length === 0) throw Errors.illegalState('Add at least one period before publishing.', 'EMPTY_TIMETABLE');

    const inputs: SlotInput[] = slots.map((s) => ({
      sectionId: s.sectionId,
      subjectId: s.subjectId,
      teacherEmployeeId: s.teacherEmployeeId,
      classroomId: s.classroomId,
      dayOfWeek: s.dayOfWeek,
      periodNo: s.periodNo,
      startTime: timeHm(s.startTime),
      endTime: timeHm(s.endTime),
    }));
    const ctx = await this.loadValidationContext(timetable, inputs);
    const problems: string[] = [];
    slots.forEach((s, i) => {
      try {
        this.checkSlot(timetable, inputs[i]!, s.id, ctx);
      } catch (err) {
        problems.push(`${DAY_NAMES[s.dayOfWeek]} ${timeHm(s.startTime)}: ${(err as Error).message}`);
      }
    });
    if (problems.length > 0) {
      throw Errors.conflict(
        `The timetable cannot be published until these periods are fixed: ${problems.slice(0, 6).join(' · ')}${problems.length > 6 ? ` (and ${problems.length - 6} more)` : ''}`,
        'TIMETABLE_INVALID',
      );
    }

    const published = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`timetable:${timetable.academicYearId}:${timetable.termId}:${timetable.gradeId}`}))`;
      const moved = await tx.timetable.updateMany({
        where: { id: timetable.id, status: 'Draft' },
        data: { status: 'Published', publishedAt: new Date(), publishedByUserId: userId },
      });
      if (moved.count === 0) throw Errors.conflict('This timetable was published or discarded by someone else. Reload it.', 'STALE_TIMETABLE');
      await tx.timetable.updateMany({
        where: {
          academicYearId: timetable.academicYearId,
          termId: timetable.termId,
          gradeId: timetable.gradeId,
          status: 'Published',
          id: { not: timetable.id },
        },
        data: { status: 'Archived' },
      });
      await this.audit.log(
        {
          entityType: 'Timetable',
          entityId: timetable.id,
          action: 'APPROVE',
          actorUserId: userId,
          beforeState: { status: 'Draft' },
          afterState: { status: 'Published', versionNo: timetable.versionNo, gradeId: timetable.gradeId, slots: slots.length },
        },
        tx,
      );
      return tx.timetable.findUniqueOrThrow({ where: { id: timetable.id } });
    });
    this.logger.log(`Published grade timetable v${published.versionNo} (${published.id}) with ${slots.length} periods`);
    // Students, guardians, teachers and staff dashboards all listen on 'academics' and reload the timetable.
    this.realtime?.publish({ domain: 'academics', action: 'TIMETABLE_PUBLISHED' });
    if (this.mailer && typeof this.mailer.sendTimetablePublishedEmail === 'function') {
      const sectionIds = [...new Set(slots.map((s) => s.sectionId).filter(Boolean))];
      const teacherIds = [...new Set(slots.map((s) => s.teacherEmployeeId).filter(Boolean))];
      void this.emailGradeTimetableRecipients(published.id, published.versionNo, published.academicYearId, sectionIds, teacherIds).catch(() => undefined);
    }
    return this.buildDetail(published);
  }

  private async emailGradeTimetableRecipients(
    timetableId: string,
    versionNo: number,
    academicYearId: string,
    sectionIds: string[],
    teacherEmpIds: string[],
  ) {
    if (!this.mailer) return;
    const recipients = new Map<string, string>();
    const add = (email?: string | null, name?: string | null) => {
      const e = email?.trim();
      if (e && !recipients.has(e.toLowerCase())) recipients.set(e.toLowerCase(), name?.trim() || 'Member');
    };
    const [teachers, enrollments] = await Promise.all([
      teacherEmpIds.length
        ? this.prisma.employee.findMany({
            where: { id: { in: teacherEmpIds } },
            select: { person: { select: { firstName: true, lastName: true, primaryEmail: true, userAccount: { select: { email: true } } } } },
            take: teacherEmpIds.length,
          })
        : Promise.resolve([]),
      sectionIds.length
        ? this.prisma.studentEnrollment.findMany({
            where: { academicYearId, sectionId: { in: sectionIds }, status: { in: ['Active', 'Repeating'] } },
            select: {
              student: {
                select: {
                  person: { select: { firstName: true, lastName: true, primaryEmail: true, userAccount: { select: { email: true } } } },
                  parentStudentLinks: {
                    where: { verificationStatus: 'Verified', notificationAccess: true, isActive: true },
                    select: {
                      guardian: {
                        select: { person: { select: { firstName: true, lastName: true, primaryEmail: true, userAccount: { select: { email: true } } } } },
                      },
                    },
                  },
                },
              },
            },
            take: 500,
          })
        : Promise.resolve([]),
    ]);
    for (const t of teachers as any[]) add(t.person?.userAccount?.email || t.person?.primaryEmail, personName(t.person));
    for (const e of enrollments as any[]) {
      add(e.student?.person?.userAccount?.email || e.student?.person?.primaryEmail, personName(e.student?.person));
      for (const l of e.student?.parentStudentLinks || []) {
        const gp = l.guardian?.person;
        add(gp?.userAccount?.email || gp?.primaryEmail, personName(gp));
      }
    }
    const jobs = [...recipients.entries()].map(([toEmail, recipientName]) => () =>
      this.mailer!.sendTimetablePublishedEmail({
        toEmail,
        recipientName,
        scopeLabel: 'Grade Timetable',
        versionNo,
        dedupeKey: `gtt_pub_${timetableId}_${toEmail}`,
      }),
    );
    for (let i = 0; i < jobs.length; i += 4) {
      await Promise.allSettled(jobs.slice(i, i + 4).map((fn) => fn()));
    }
  }

  // ---------------------------------------------------------------------------------------------------------
  // Validation
  // ---------------------------------------------------------------------------------------------------------

  private assertEditable(status: string) {
    if (status !== 'Draft') {
      throw Errors.illegalState(`A ${status.toLowerCase()} timetable cannot be edited. Open a new draft to make changes.`, 'TIMETABLE_NOT_EDITABLE');
    }
  }

  private async writeSlot<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err: any) {
      // The unique indexes are the last line of defence against two simultaneous saves of the same period.
      if (err?.code === 'P2002') throw Errors.conflict('That period was just taken by another change. Reload the timetable.', 'SLOT_TAKEN');
      throw err;
    }
  }

  private async touch(timetableId: string, userId: string, entityType: string, entityId: string, action: 'CREATE' | 'UPDATE' | 'DELETE', state: unknown) {
    await Promise.all([
      this.prisma.timetable.update({ where: { id: timetableId }, data: { updatedAt: new Date() } }),
      this.audit.log({ entityType, entityId, action, actorUserId: userId, afterState: state as any }),
    ]);
  }

  /**
   * Everything slot validation needs, loaded in ONE parallel round: the term, the grade's sections (with
   * home rooms), the curriculum, teacher assignments, classrooms, subject and teacher names, and every slot
   * that could clash (this timetable + other grades' published timetables of the term). Publishing a
   * 140-period timetable used to cost ~4 sequential queries per period; now it is one round plus memory.
   */
  private async loadValidationContext(
    timetable: { id: string; academicYearId: string; termId: string; gradeId: string | null },
    inputs: SlotInput[],
  ) {
    const ids = (pick: (i: SlotInput) => unknown) =>
      [...new Set(inputs.map((i) => String(pick(i) ?? '')).filter((v) => UUID.test(v)))];
    const subjectIds = ids((i) => i.subjectId);
    const teacherIds = ids((i) => i.teacherEmployeeId);
    const classroomIds = ids((i) => i.classroomId);
    const sectionIds = ids((i) => i.sectionId);

    const slotInclude = { section: { select: { name: true, grade: { select: { name: true } } } }, subject: { select: { name: true } } } as const;
    const [term, sections, curriculum, assignments, classrooms, subjects, teachers, candidates] = await Promise.all([
      this.prisma.term.findUnique({ where: { id: timetable.termId }, select: { name: true, sequenceNo: true } }),
      this.prisma.section.findMany({
        where: { id: { in: sectionIds } },
        select: { id: true, name: true, gradeId: true, academicYearId: true, streamId: true, classroomId: true, isActive: true, classroom: { select: { id: true, roomCode: true } } },
        take: 200,
      }),
      timetable.gradeId
        ? this.prisma.curriculum.findMany({
            where: { academicYearId: timetable.academicYearId, gradeId: timetable.gradeId, isActive: true, subjectId: { in: subjectIds } },
            select: { subjectId: true, semester: true, streamId: true, sectionId: true },
            take: 2000,
          })
        : Promise.resolve([]),
      this.prisma.teacherAssignment.findMany({
        where: { academicYearId: timetable.academicYearId, sectionId: { in: sectionIds }, isActive: true },
        select: { sectionId: true, subjectId: true, employeeId: true },
        take: 2000,
      }),
      this.prisma.classroom.findMany({ where: { id: { in: classroomIds } }, select: { id: true, roomCode: true }, take: 500 }),
      this.prisma.subject.findMany({ where: { id: { in: subjectIds } }, select: { id: true, name: true }, take: 500 }),
      this.prisma.employee.findMany({
        where: { id: { in: teacherIds } },
        select: { id: true, person: { select: { firstName: true, middleName: true, lastName: true } } },
        take: 500,
      }),
      this.prisma.timetableSlot.findMany({
        where: {
          OR: [
            { timetableId: timetable.id },
            {
              timetable: {
                academicYearId: timetable.academicYearId,
                termId: timetable.termId,
                status: 'Published',
                id: { not: timetable.id },
                NOT: { gradeId: timetable.gradeId },
              },
            },
          ],
        },
        include: slotInclude,
        take: 5000,
      }),
    ]);
    const classroomById = new Map(classrooms.map((c) => [c.id, c]));
    for (const sec of sections) if (sec.classroom) classroomById.set(sec.classroom.id, sec.classroom);
    return {
      semester: semesterForTerm(term),
      sectionById: new Map(sections.map((x) => [x.id, x])),
      curriculum,
      assignmentKeys: new Set(assignments.map((a) => `${a.sectionId}|${a.subjectId}|${a.employeeId}`)),
      classroomById,
      subjectById: new Map(subjects.map((x) => [x.id, x])),
      teacherById: new Map(teachers.map((x) => [x.id, x])),
      candidates,
    };
  }

  /** Validates one slot (used for add and edit: loads only what that slot needs). */
  private async validateSlot(
    timetable: { id: string; academicYearId: string; termId: string; gradeId: string | null },
    input: SlotInput,
    excludeSlotId: string | null,
  ) {
    this.checkSlotShape(input);
    const ctx = await this.loadValidationContext(timetable, [input]);
    return this.checkSlot(timetable, input, excludeSlotId, ctx);
  }

  /** Field checks that need no database (ids, day, period, times). */
  private checkSlotShape(input: SlotInput) {
    if (!UUID.test(String(input.sectionId ?? ''))) throw Errors.validation('Choose a section.');
    if (!UUID.test(String(input.subjectId ?? ''))) throw Errors.validation('Choose a subject.');
    if (!UUID.test(String(input.teacherEmployeeId ?? ''))) throw Errors.validation('Choose a teacher.');
  }

  /** The full rule set for one slot against a preloaded context (no queries). */
  private checkSlot(
    timetable: { id: string; academicYearId: string; termId: string; gradeId: string | null },
    input: SlotInput,
    excludeSlotId: string | null,
    ctx: Awaited<ReturnType<GradeTimetableService['loadValidationContext']>>,
  ) {
    this.checkSlotShape(input);
    const sectionId = String(input.sectionId);
    const subjectId = String(input.subjectId);
    const teacherEmployeeId = String(input.teacherEmployeeId);
    const dayOfWeek = Number(input.dayOfWeek);
    if (!Number.isInteger(dayOfWeek) || dayOfWeek < 1 || dayOfWeek > 6) throw Errors.validation('Choose a school day (Monday to Saturday).');
    const periodNo = Number(input.periodNo);
    if (!Number.isInteger(periodNo) || periodNo < 1 || periodNo > 12) throw Errors.validation('Choose a period between 1 and 12.');

    let startTime = input.startTime?.trim();
    let endTime = input.endTime?.trim();
    const standard = this.periods.getStandardPeriods().find((p) => p.periodNo === periodNo);
    if (!startTime || !endTime) {
      if (!standard) throw Errors.validation(`Period ${periodNo} has no standard time; enter the start and end time.`);
      if (standard.isBreak) throw Errors.validation(`Period ${periodNo} is the ${standard.name}; classes cannot be scheduled in it.`);
      startTime = startTime || standard.startTime;
      endTime = endTime || standard.endTime;
    }
    if (!HM.test(startTime) || !HM.test(endTime)) throw Errors.validation('Times must be in 24-hour HH:MM format.');
    if (toMinutes(endTime) <= toMinutes(startTime)) throw Errors.validation('The end time must be after the start time.');

    const section = ctx.sectionById.get(sectionId);
    if (!section || section.gradeId !== timetable.gradeId || section.academicYearId !== timetable.academicYearId || !section.isActive) {
      throw Errors.validation('That section is not an active section of this grade and academic year.');
    }
    const semester = ctx.semester;
    const classroomId = input.classroomId || section.classroomId;
    if (!classroomId || !UUID.test(classroomId)) throw Errors.validation(`Choose a classroom (section ${section.name} has no home room).`);

    const subjectName = ctx.subjectById.get(subjectId)?.name ?? 'This subject';
    const inCurriculum = ctx.curriculum.some(
      (c) =>
        c.subjectId === subjectId &&
        (!semester || c.semester === semester || c.semester === 'Both') &&
        (c.streamId === null || c.streamId === section.streamId) &&
        (c.sectionId === null || c.sectionId === section.id),
    );
    if (!inCurriculum) {
      throw Errors.validation(`${subjectName} is not in the ${semester ?? 'term'} curriculum of this grade${section.streamId ? ' and stream' : ''}.`, undefined, 'SUBJECT_NOT_IN_CURRICULUM');
    }
    const teacher = ctx.teacherById.get(teacherEmployeeId);
    if (!teacher) throw Errors.validation('That teacher does not exist.');
    if (!ctx.assignmentKeys.has(`${section.id}|${subjectId}|${teacherEmployeeId}`)) {
      throw Errors.validation(
        `${personName(teacher.person)} is not assigned to teach ${subjectName} in section ${section.name}. Assign the teacher first (Department Head) or choose the assigned teacher.`,
        undefined,
        'TEACHER_NOT_ASSIGNED',
      );
    }
    const classroom = ctx.classroomById.get(classroomId);
    if (!classroom) throw Errors.validation('That classroom does not exist.');

    // Clashes: same day and overlapping time. Inside this timetable for the section, teacher and room;
    // against other grades' Published timetables of the same term for the teacher and room.
    const s0 = toMinutes(startTime);
    const e0 = toMinutes(endTime);
    for (const c of ctx.candidates) {
      if (c.dayOfWeek !== dayOfWeek || c.id === excludeSlotId) continue;
      const own = c.timetableId === timetable.id;
      const related = own
        ? c.sectionId === section.id || c.teacherEmployeeId === teacherEmployeeId || c.classroomId === classroomId
        : c.teacherEmployeeId === teacherEmployeeId || c.classroomId === classroomId;
      if (!related) continue;
      const overlap = c.periodNo === periodNo && own ? true : toMinutes(timeHm(c.startTime)) < e0 && s0 < toMinutes(timeHm(c.endTime));
      if (!overlap) continue;
      const where = `${c.section.grade.name} ${c.section.name} (${c.subject.name}, ${DAY_NAMES[dayOfWeek]} ${timeHm(c.startTime)}–${timeHm(c.endTime)})`;
      if (own && c.sectionId === section.id) {
        throw Errors.conflict(`Section ${section.name} already has ${c.subject.name} at that time.`, 'SECTION_DOUBLE_BOOKED');
      }
      if (c.teacherEmployeeId === teacherEmployeeId) {
        throw Errors.conflict(`${personName(teacher.person)} is already teaching ${where}.`, 'TEACHER_DOUBLE_BOOKED');
      }
      if (c.classroomId === classroomId) {
        throw Errors.conflict(`Classroom ${classroom.roomCode} is already used by ${where}.`, 'CLASSROOM_DOUBLE_BOOKED');
      }
    }

    return {
      sectionId: section.id,
      subjectId,
      teacherEmployeeId,
      classroomId,
      dayOfWeek,
      periodNo,
      startTime: timeValue(startTime),
      endTime: timeValue(endTime),
    };
  }

  /** Slots of this timetable that clash with another grade's published timetable (shown, not blocking). */
  private async findExternalConflicts(
    timetable: { id: string; academicYearId: string; termId: string; gradeId: string | null },
    slots: Array<{ id: string; teacherEmployeeId: string; classroomId: string; dayOfWeek: number; startTime: Date; endTime: Date }>,
  ) {
    const out = new Map<string, string>();
    if (slots.length === 0) return out;
    const others = await this.prisma.timetableSlot.findMany({
      where: {
        timetable: {
          academicYearId: timetable.academicYearId,
          termId: timetable.termId,
          status: 'Published',
          id: { not: timetable.id },
          NOT: { gradeId: timetable.gradeId },
        },
        OR: [
          { teacherEmployeeId: { in: [...new Set(slots.map((s) => s.teacherEmployeeId))] } },
          { classroomId: { in: [...new Set(slots.map((s) => s.classroomId))] } },
        ],
      },
      include: { section: { select: { name: true, grade: { select: { name: true } } } } },
      take: 2000,
    });
    for (const s of slots) {
      const a0 = toMinutes(timeHm(s.startTime));
      const a1 = toMinutes(timeHm(s.endTime));
      const hit = others.find(
        (o) =>
          o.dayOfWeek === s.dayOfWeek &&
          (o.teacherEmployeeId === s.teacherEmployeeId || o.classroomId === s.classroomId) &&
          toMinutes(timeHm(o.startTime)) < a1 &&
          a0 < toMinutes(timeHm(o.endTime)),
      );
      if (hit) {
        out.set(
          s.id,
          `${hit.teacherEmployeeId === s.teacherEmployeeId ? 'Teacher' : 'Classroom'} also booked in ${hit.section.grade.name} ${hit.section.name} at ${timeHm(hit.startTime)}`,
        );
      }
    }
    return out;
  }

  // ---------------------------------------------------------------------------------------------------------
  // Readers (one authoritative published timetable for every dashboard)
  // ---------------------------------------------------------------------------------------------------------

  /** The live published timetable of a section (student, guardian, admin, registrar views). */
  async sectionTimetable(sectionId: string) {
    if (!UUID.test(sectionId || '')) throw Errors.validation('Choose a section.');
    const section = await this.prisma.section.findUnique({ where: { id: sectionId }, select: { id: true, academicYearId: true, gradeId: true } });
    if (!section) throw Errors.notFound('Section not found.');
    const ids = await this.liveTimetableIds(section.academicYearId, section.gradeId);
    if (ids.length === 0) return [];
    return this.prisma.timetableSlot.findMany({
      where: { timetableId: { in: ids }, sectionId },
      include: { subject: true, classroom: true },
      orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
      take: 500,
    });
  }
}
