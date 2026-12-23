import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { Errors } from '@mafed/shared';

export interface TimetableSlotCandidate {
  timetableId: string;
  sectionId: string;
  subjectId: string;
  teacherEmployeeId: string;
  classroomId: string;
  dayOfWeek: number; // 1 (Mon) .. 7 (Sun)
  periodNo: number;  // 1 .. 8
  excludeSlotId?: string;
}

/**
 * Enterprise Timetable Conflict & Double-Booking Validator
 * Source Authority: IC-05, WF-05, TC-021, TC-022, TC-023
 *
 * Rules (IC-05):
 * 1. Teacher Double-Booking (TC-021): A teacher cannot be in 2 places in the same period.
 * 2. Room Double-Booking (TC-022): A classroom cannot host 2 sections in the same period.
 * 3. Section Double-Booking (TC-023): A section cannot have 2 classes in the same period.
 */
@Injectable()
export class TimetableClashValidator {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Validate that a candidate slot does not violate any of the 3 IC-05 constraints
   */
  async assertNoClash(candidate: TimetableSlotCandidate): Promise<void> {
    const {
      timetableId,
      sectionId,
      teacherEmployeeId,
      classroomId,
      dayOfWeek,
      periodNo,
      excludeSlotId,
    } = candidate;

    const whereExclude = excludeSlotId ? { not: excludeSlotId } : undefined;
    // Run all three IC-05 conflict checks concurrently with narrow projections.
    const [teacherClash, classroomClash, sectionClash] = await Promise.all([
      this.prisma.timetableSlot.findFirst({
        where: { timetableId, teacherEmployeeId, dayOfWeek, periodNo, id: whereExclude },
        select: { section: { select: { name: true } }, subject: { select: { name: true } } },
      }),
      this.prisma.timetableSlot.findFirst({
        where: { timetableId, classroomId, dayOfWeek, periodNo, id: whereExclude },
        select: { classroom: { select: { roomCode: true } }, section: { select: { name: true } } },
      }),
      this.prisma.timetableSlot.findFirst({
        where: { timetableId, sectionId, dayOfWeek, periodNo, id: whereExclude },
        select: { section: { select: { name: true } }, subject: { select: { name: true } } },
      }),
    ]);

    if (teacherClash) {
      throw Errors.conflict(
        `Teacher is already assigned to Section '${teacherClash.section.name}' (${teacherClash.subject.name}) on Day ${dayOfWeek}, Period ${periodNo} (IC-05, TC-021).`,
        'TEACHER_DOUBLE_BOOKED',
      );
    }

    if (classroomClash) {
      throw Errors.conflict(
        `Classroom '${classroomClash.classroom.roomCode}' is already occupied by Section '${classroomClash.section.name}' on Day ${dayOfWeek}, Period ${periodNo} (IC-05, TC-022).`,
        'CLASSROOM_DOUBLE_BOOKED',
      );
    }

    if (sectionClash) {
      throw Errors.conflict(
        `Section '${sectionClash.section.name}' is already scheduled for '${sectionClash.subject.name}' on Day ${dayOfWeek}, Period ${periodNo} (IC-05, TC-023).`,
        'SECTION_DOUBLE_BOOKED',
      );
    }
  }
}
