import { Injectable, Logger, Optional } from '@nestjs/common';
import { Errors } from '@mafed/shared';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { filterRecipientsByPreference } from '../notification-preferences/notification-preference.policy.js';
import { semesterForTerm } from '../academics/course-enrollment.js';
import { examAssessments } from './assessment-structure.js';

const ACTIVE_ENROLLMENT = ['Active', 'Repeating'];

interface Candidate {
  enrollment_id: string;
  student_code: string;
  first_name: string | null;
  last_name: string | null;
  section_name: string | null;
  user_id: string | null;
}

/**
 * Final-examination halls and seats. Only for examinations with a Final Examination, and only when the
 * Registrar assigns them: tests and assignments never get a hall or seat. Candidates are the students actively
 * enrolled in the examination's grade and year who are registered in a course of its semester.
 */
@Injectable()
export class ExamSeatingService {
  private readonly logger = new Logger(ExamSeatingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  private async examFor(examinationId: string) {
    const exam = await this.prisma.examination.findUnique({
      where: { id: examinationId },
      select: { id: true, name: true, status: true, academicYearId: true, gradeId: true, termId: true, requiredAssessments: true },
    });
    if (!exam) throw Errors.notFound('Examination not found.');
    return exam;
  }

  private assertHasFinal(exam: { requiredAssessments: string | null; name: string }) {
    if (!examAssessments(exam.requiredAssessments).includes('final')) {
      throw Errors.conflict(
        `${exam.name} has no Final Examination: halls and seats apply to final examinations only.`,
        'NO_FINAL_EXAMINATION',
      );
    }
  }

  private async candidates(exam: { academicYearId: string; gradeId: string; termId: string }): Promise<Candidate[]> {
    const term = await this.prisma.term.findUnique({ where: { id: exam.termId }, select: { name: true, sequenceNo: true } });
    const semester = semesterForTerm(term);
    return await this.prisma.$queryRaw<Candidate[]>`
      SELECT se.id AS enrollment_id, st.student_code, p.first_name, p.last_name, sec.name AS section_name, ua.id AS user_id
        FROM student_enrollment se
        JOIN student st ON st.id = se.student_id
        JOIN person p ON p.id = st.person_id
        LEFT JOIN section sec ON sec.id = se.section_id
        LEFT JOIN user_account ua ON ua.person_id = p.id
       WHERE se.academic_year_id = ${exam.academicYearId}::uuid
         AND se.grade_id = ${exam.gradeId}::uuid
         AND se.status = ANY(${ACTIVE_ENROLLMENT}::text[])
         AND EXISTS (
           SELECT 1 FROM course_registration cr
            WHERE cr.student_enrollment_id = se.id AND cr.status = 'Registered'
              AND (${semester}::text IS NULL OR cr.semester = ${semester}::text)
         )
       ORDER BY sec.name NULLS LAST, p.last_name, p.first_name, st.student_code
       LIMIT 5000`;
  }

  /** Current halls and seats of an examination, its candidates and the classrooms available as halls. */
  async getSeating(examinationId: string) {
    const exam = await this.examFor(examinationId);
    const [candidates, allocations, classrooms] = await Promise.all([
      this.candidates(exam),
      this.prisma.examSeatAllocation.findMany({
        where: { examinationId },
        select: { studentEnrollmentId: true, classroomId: true, hallName: true, seatNo: true, updatedAt: true },
        take: 5000,
      }),
      this.prisma.classroom.findMany({
        select: { id: true, roomCode: true, building: true, capacity: true, roomType: true },
        orderBy: [{ building: 'asc' }, { roomCode: 'asc' }],
        take: 500,
      }),
    ]);
    const byEnrollment = new Map(allocations.map((a) => [a.studentEnrollmentId, a]));
    const halls = new Map<string, { hallName: string; classroomId: string | null; seated: number; capacity: number | null }>();
    for (const a of allocations) {
      const h = halls.get(a.hallName) ?? {
        hallName: a.hallName,
        classroomId: a.classroomId,
        seated: 0,
        capacity: classrooms.find((c) => c.id === a.classroomId)?.capacity ?? null,
      };
      h.seated += 1;
      halls.set(a.hallName, h);
    }
    return {
      examination: {
        id: exam.id,
        name: exam.name,
        status: exam.status,
        hasFinalExamination: examAssessments(exam.requiredAssessments).includes('final'),
      },
      classrooms,
      halls: [...halls.values()].sort((a, b) => a.hallName.localeCompare(b.hallName)),
      candidates: candidates.map((c) => {
        const a = byEnrollment.get(c.enrollment_id);
        return {
          studentEnrollmentId: c.enrollment_id,
          studentCode: c.student_code,
          studentName: [c.first_name, c.last_name].filter(Boolean).join(' ') || 'Student',
          sectionName: c.section_name,
          hallName: a?.hallName ?? null,
          seatNo: a?.seatNo ?? null,
        };
      }),
      seatedCount: allocations.length,
    };
  }

  private hallLabel(room: { roomCode: string; building: string }) {
    return `${room.building} · ${room.roomCode}`.slice(0, 80);
  }

  private async notifyCandidates(userIds: string[], examName: string) {
    try {
      const recipients = await filterRecipientsByPreference(this.prisma, userIds, 'Academic');
      if (recipients.length === 0) return;
      await this.prisma.notification.createMany({
        data: recipients.map((recipientUserId) => ({
          recipientUserId,
          category: 'Academic',
          title: `Final examination seat assigned: ${examName}`.slice(0, 160),
          body: 'Your hall and seat for the final examination are now on your Examinations page.',
        })),
      });
      this.realtime?.pushNotifications(recipients);
    } catch (err) {
      this.logger.warn(`Seating notification failed: ${(err as Error).message}`);
    }
  }

  /**
   * Seats every candidate in the chosen classrooms, in the given order and up to each room's capacity, numbering
   * seats from 1 in each hall. Replaces the previous allocation of this examination in one transaction.
   */
  async autoAllocate(examinationId: string, body: { classroomIds?: unknown }, userId: string) {
    const exam = await this.examFor(examinationId);
    this.assertHasFinal(exam);
    if (exam.status === 'Closed') throw Errors.conflict('Seats cannot change for a Closed examination.');
    const ids = Array.isArray(body?.classroomIds) ? [...new Set(body.classroomIds.map(String))] : [];
    if (ids.length === 0) throw Errors.validation('Choose the classrooms to use as examination halls.');
    const rooms = await this.prisma.classroom.findMany({
      where: { id: { in: ids } },
      select: { id: true, roomCode: true, building: true, capacity: true },
      take: ids.length,
    });
    if (rooms.length !== ids.length) throw Errors.validation('One of the chosen classrooms was not found.');
    const ordered = ids.map((id) => rooms.find((r) => r.id === id)!);
    const candidates = await this.candidates(exam);
    if (candidates.length === 0) throw Errors.conflict('No students are registered for this examination yet.', 'NO_CANDIDATES');
    const capacity = ordered.reduce((s, r) => s + Math.max(0, r.capacity), 0);
    if (capacity < candidates.length) {
      throw Errors.validation(
        `The chosen halls seat ${capacity} but ${candidates.length} students sit this examination. Add more classrooms.`,
        undefined,
        'HALL_CAPACITY_EXCEEDED',
      );
    }

    const rows: Array<{ examinationId: string; studentEnrollmentId: string; classroomId: string; hallName: string; seatNo: string; assignedByUserId: string }> = [];
    let roomIdx = 0;
    let seat = 0;
    for (const c of candidates) {
      while (seat >= Math.max(0, ordered[roomIdx]!.capacity)) {
        roomIdx += 1;
        seat = 0;
      }
      seat += 1;
      const room = ordered[roomIdx]!;
      rows.push({
        examinationId,
        studentEnrollmentId: c.enrollment_id,
        classroomId: room.id,
        hallName: this.hallLabel(room),
        seatNo: String(seat),
        assignedByUserId: userId,
      });
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.examSeatAllocation.deleteMany({ where: { examinationId } });
      await tx.examSeatAllocation.createMany({ data: rows });
      await this.audit.log(
        {
          actorUserId: userId,
          action: 'EXAM_SEATS_ALLOCATED',
          entityType: 'Examination',
          entityId: examinationId,
          afterState: { candidates: rows.length, halls: ordered.map((r) => this.hallLabel(r)) },
        },
        tx,
      );
    });
    await this.notifyCandidates(candidates.map((c) => c.user_id).filter((u): u is string => !!u), exam.name);
    this.realtime?.publish({ domain: 'academics', action: 'EXAM_SEATS_ALLOCATED' });
    return { examinationId, seated: rows.length, halls: ordered.length };
  }

  /** Moves one candidate to a hall and seat (the seat must be free in this examination). */
  async setSeat(examinationId: string, studentEnrollmentId: string, body: { hallName?: unknown; seatNo?: unknown; classroomId?: unknown }, userId: string) {
    const exam = await this.examFor(examinationId);
    this.assertHasFinal(exam);
    if (exam.status === 'Closed') throw Errors.conflict('Seats cannot change for a Closed examination.');
    const hallName = String(body?.hallName ?? '').trim().slice(0, 80);
    const seatNo = String(body?.seatNo ?? '').trim().slice(0, 20);
    if (!hallName || !seatNo) throw Errors.validation('Enter the hall and the seat number.');
    const classroomId = body?.classroomId ? String(body.classroomId) : null;
    const candidates = await this.candidates(exam);
    if (!candidates.some((c) => c.enrollment_id === studentEnrollmentId)) {
      throw Errors.validation('This student does not sit this examination.');
    }
    try {
      const row = await this.prisma.examSeatAllocation.upsert({
        where: { examinationId_studentEnrollmentId: { examinationId, studentEnrollmentId } },
        create: { examinationId, studentEnrollmentId, hallName, seatNo, classroomId, assignedByUserId: userId },
        update: { hallName, seatNo, classroomId, assignedByUserId: userId },
      });
      await this.audit.log({
        actorUserId: userId,
        action: 'EXAM_SEAT_SET',
        entityType: 'ExamSeatAllocation',
        entityId: row.id,
        afterState: { examinationId, studentEnrollmentId, hallName, seatNo },
      });
      this.realtime?.publish({ domain: 'academics', action: 'EXAM_SEAT_SET' });
      return { studentEnrollmentId, hallName, seatNo };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw Errors.conflict(`Seat ${seatNo} in ${hallName} is already taken.`, 'SEAT_TAKEN');
      }
      throw err;
    }
  }

  /** Removes every hall and seat of an examination (students then see their usual classroom). */
  async clear(examinationId: string, userId: string) {
    const exam = await this.examFor(examinationId);
    if (exam.status === 'Closed') throw Errors.conflict('Seats cannot change for a Closed examination.');
    const res = await this.prisma.examSeatAllocation.deleteMany({ where: { examinationId } });
    await this.audit.log({
      actorUserId: userId,
      action: 'EXAM_SEATS_CLEARED',
      entityType: 'Examination',
      entityId: examinationId,
      afterState: { removed: res.count },
    });
    this.realtime?.publish({ domain: 'academics', action: 'EXAM_SEATS_CLEARED' });
    return { examinationId, removed: res.count };
  }
}
