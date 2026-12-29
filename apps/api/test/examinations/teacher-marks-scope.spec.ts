import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { ActorCode } from '@mafed/shared';
import { REQUIRED_ACTORS_KEY } from '../../src/auth/decorators/auth.decorators.js';
import { ExaminationsController } from '../../src/examinations/examinations.controller.js';
import { OperationsPortalController } from '../../src/portals/operations-portal.controller.js';

// Teacher person-u-t is employee emp-t, actively assigned to sec-1 / sub-1 only.
const prisma: any = {
  employee: { findUnique: vi.fn(async ({ where }: any) => (where.personId === 'person-u-t' ? { id: 'emp-t' } : null)) },
  teacherAssignment: {
    findFirst: vi.fn(async ({ where }: any) =>
      where.employeeId === 'emp-t' && (where.sectionId?.in ?? [where.sectionId]).includes('sec-1') && (!where.subjectId || where.subjectId === 'sub-1')
        ? { id: 'ta' }
        : null,
    ),
  },
  studentEnrollment: {
    findUnique: vi.fn(async ({ where }: any) => ({ 'enr-mine': { sectionId: 'sec-1' }, 'enr-other': { sectionId: 'sec-9' } } as any)[where.id] ?? null),
  },
};
const session = (actorCode: ActorCode, userId = 'u-t') => ({ userId, personId: `person-${userId}`, actorCode }) as any;

function controller(submission: any = { id: 's', sectionId: 'sec-1', subjectId: 'sub-1' }) {
  const markVerification = { getSubmissionApprovals: vi.fn(async () => submission) };
  const marksLock = { getStudentPublishedResults: vi.fn(async () => ['result']) };
  const marksAdjustment = { requestCorrection: vi.fn(async () => ({ id: 'req' })) };
  const c = new ExaminationsController(
    {} as any, {} as any, {} as any, markVerification as any, marksLock as any, marksAdjustment as any, {} as any, prisma,
  );
  return { c, marksLock, marksAdjustment };
}
const status = async (p: Promise<unknown>) => {
  try {
    await p;
    return 'ok';
  } catch (e: any) {
    return e?.httpStatus;
  }
};

describe('examination data is scoped to the teacher’s assignments (BR-017)', () => {
  it('published results: own section allowed, other section refused', async () => {
    const { c } = controller();
    expect(await status(c.getStudentPublishedResults('enr-mine', undefined, session(ActorCode.ACT_08)))).toBe('ok');
    expect(await status(c.getStudentPublishedResults('enr-other', undefined, session(ActorCode.ACT_08)))).toBe(403);
    expect(await status(c.getStudentPublishedResults('enr-other', undefined, session(ActorCode.ACT_04, 'u-reg')))).toBe('ok');
  });

  it('mark submission detail: requires an actor and, for teachers, the section and subject', async () => {
    expect(Reflect.getMetadata(REQUIRED_ACTORS_KEY, ExaminationsController.prototype.getSubmissionDetails)).not.toContain(ActorCode.ACT_11);
    expect(Reflect.getMetadata(REQUIRED_ACTORS_KEY, ExaminationsController.prototype.getSubmissionDetails)).not.toContain(ActorCode.ACT_12);
    expect(Reflect.getMetadata(REQUIRED_ACTORS_KEY, ExaminationsController.prototype.getSubmissionDetails)).not.toContain(ActorCode.ACT_13);
    expect(await status(controller().c.getSubmissionDetails('s', session(ActorCode.ACT_08)))).toBe('ok');
    expect(await status(controller({ id: 's', sectionId: 'sec-9', subjectId: 'sub-1' }).c.getSubmissionDetails('s', session(ActorCode.ACT_08)))).toBe(403);
    expect(await status(controller({ id: 's', sectionId: 'sec-1', subjectId: 'sub-9' }).c.getSubmissionDetails('s', session(ActorCode.ACT_09)))).toBe(403);
  });

  it('correction petitions: a teacher cannot petition for a student or subject they do not teach', async () => {
    const { c, marksAdjustment } = controller();
    const dto = (studentEnrollmentId: string, subjectId: string) =>
      ({ resultPublicationId: 'p', studentEnrollmentId, subjectId, proposedScore: 80, reason: 'transcription error' }) as any;
    expect(await status(c.requestCorrection(dto('enr-other', 'sub-1'), session(ActorCode.ACT_08)))).toBe(403);
    expect(await status(c.requestCorrection(dto('enr-mine', 'sub-9'), session(ActorCode.ACT_08)))).toBe(403);
    expect(marksAdjustment.requestCorrection).not.toHaveBeenCalled();
    expect(await status(c.requestCorrection(dto('enr-mine', 'sub-1'), session(ActorCode.ACT_08)))).toBe('ok');
  });

  it('school-wide mark and student listings are not open to classroom teachers', () => {
    for (const handler of ['getExamMarks', 'getExamSubmissions', 'listStudents'] as const) {
      expect(Reflect.getMetadata(REQUIRED_ACTORS_KEY, OperationsPortalController.prototype[handler])).not.toContain(ActorCode.ACT_08);
    }
  });
});
