/**
 * MAFED Academy SMIS — Operational Workflow Seed Data
 * Seeds sample teacher assignments, timetable slots, attendance, and fee schedules.
 */

import { PrismaClient } from '@prisma/client';

export async function seedOperationalWorkflows(prisma: PrismaClient) {
  console.log('-> Seeding Operational Workflows (Attendance, Timetables, Fee Schedules)...');

  // Find Academic Year & Term
  const year = await prisma.academicYear.findFirst({ where: { code: '2026-2027' } });
  const term = await prisma.term.findFirst({ where: { academicYearId: year?.id, sequenceNo: 1 } });
  const grade9 = await prisma.grade.findFirst({ where: { gradeNumber: 9 } });

  if (!year || !term || !grade9) return;

  // Create Section 9-A
  const section9A = await prisma.section.create({
    data: {
      academicYearId: year.id,
      gradeId: grade9.id,
      name: 'Section 9-A',
      capacity: 40,
    },
  });

  // Find Math Subject & Teacher Hanna
  const mathSubject = await prisma.subject.findFirst({ where: { code: 'MATH' } });
  const hannaUser = await prisma.userAccount.findFirst({ where: { username: 'teacher.hanna' } });
  const hannaEmployee = await prisma.employee.findFirst({ where: { personId: hannaUser?.personId } });

  if (mathSubject && hannaEmployee) {
    // Teacher Assignment
    const assignment = await prisma.teacherAssignment.create({
      data: {
        academicYearId: year.id,
        sectionId: section9A.id,
        subjectId: mathSubject.id,
        employeeId: hannaEmployee.id,
        assignmentRole: 'Primary',
      },
    });

    // Sample Timetable Slot
    const timetable = await prisma.timetable.create({
      data: {
        academicYearId: year.id,
        termId: term.id,
        versionNo: 1,
        status: 'Published',
      },
    });

    const room101 = await prisma.classroom.findFirst({ where: { roomCode: 'R-101' } });
    if (room101) {
      await prisma.timetableSlot.create({
        data: {
          timetableId: timetable.id,
          sectionId: section9A.id,
          subjectId: mathSubject.id,
          teacherEmployeeId: hannaEmployee.id,
          classroomId: room101.id,
          dayOfWeek: 1, // Monday
          periodNo: 1,
          startTime: new Date('1970-01-01T08:30:00Z'),
          endTime: new Date('1970-01-01T09:15:00Z'),
        },
      });
    }
  }

  // Sample Public Announcement
  await prisma.announcement.create({
    data: {
      title: 'Welcome to Academic Year 2026/2027 at MAFED Academy',
      bodySanitized: '<p>MAFED Academy officially opens its regular admission campaign for Grades 9–12.</p>',
      audienceScope: 'Public',
      status: 'Published',
      publishedAt: new Date(),
    },
  });
}
