import { describe, expect, it, vi } from 'vitest';
import { TeacherOpsService } from '../../src/academic-ops/teacher-ops.service.js';

// Two teachers share section sec-1. Teacher A (emp-a) wrote a confidential note; teacher B (emp-b) did not.
const NOTES = [
  { id: 'n-open', studentEnrollmentId: 'enr-1', teacherEmployeeId: 'emp-b', noteType: 'Pastoral', summary: 'open', isConfidential: false, createdAt: new Date() },
  { id: 'n-conf', studentEnrollmentId: 'enr-1', teacherEmployeeId: 'emp-a', noteType: 'Pastoral', summary: 'secret', isConfidential: true, createdAt: new Date() },
];

function serviceFor(employeeId: string) {
  const prisma: any = {
    studentEnrollment: {
      findMany: vi.fn(async () => [
        {
          id: 'enr-1',
          studentId: 'stu-1',
          sectionId: 'sec-1',
          student: { studentCode: 'S1', person: { firstName: 'Abel', middleName: null, lastName: 'T', gender: 'M' } },
        },
      ]),
    },
    teacherPastoralNote: {
      // Applies the visibility filter the service builds.
      findMany: vi.fn(async ({ where }: any) =>
        NOTES.filter((n) =>
          where.OR.some((c: any) =>
            c.isConfidential === false ? !n.isConfidential : c.teacherEmployeeId === n.teacherEmployeeId,
          ),
        ),
      ),
    },
    attendanceRecord: {
      groupBy: vi.fn(async () => [
        { studentEnrollmentId: 'enr-1', status: 'Present', _count: { _all: 8 } },
        { studentEnrollmentId: 'enr-1', status: 'AbsentExcused', _count: { _all: 1 } },
        { studentEnrollmentId: 'enr-1', status: 'AbsentUnexcused', _count: { _all: 1 } },
      ]),
    },
  };
  const svc = new TeacherOpsService(prisma, {} as any, {} as any);
  (svc as any).getEmployeeByPersonId = async () => ({ id: employeeId });
  (svc as any).getEnrichedAssignments = async () => [{ sectionId: 'sec-1', sectionName: 'Grade 9-A' }];
  return { svc, prisma };
}

describe('teacher student list with pastoral notes', () => {
  it('confidential notes are returned only to their author', async () => {
    const a = await serviceFor('emp-a').svc.listStudentsWithPastoral({ personId: 'p-a' } as any);
    const b = await serviceFor('emp-b').svc.listStudentsWithPastoral({ personId: 'p-b' } as any);
    expect(a.students[0]!.pastoralNotes.map((n) => n.id).sort()).toEqual(['n-conf', 'n-open']);
    expect(b.students[0]!.pastoralNotes.map((n) => n.id)).toEqual(['n-open']);
  });

  it('attendance rate and absences come from a single aggregate pass', async () => {
    const { svc, prisma } = serviceFor('emp-a');
    const res = await svc.listStudentsWithPastoral({ personId: 'p-a' } as any);
    expect(prisma.attendanceRecord.groupBy).toHaveBeenCalledTimes(1);
    expect(res.students[0]).toMatchObject({ absenceCount: 2, attendanceRate: 80, fullName: 'Abel T', sectionName: 'Grade 9-A' });
  });
});
