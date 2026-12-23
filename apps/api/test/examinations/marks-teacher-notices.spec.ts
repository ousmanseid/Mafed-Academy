import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MarksWorkflowNotifierService } from '../../src/examinations/marks-workflow-notifier.service.js';

/** The submitting teacher always learns where their mark sheet is, through to publication. */
describe('MarksWorkflowNotifierService — teacher notices', () => {
  let prisma: any;
  let realtime: any;
  let notifier: MarksWorkflowNotifierService;
  const created = () => prisma.notification.createMany.mock.calls.flatMap((c: any[]) => c[0].data);

  beforeEach(() => {
    realtime = { publish: vi.fn(), pushNotifications: vi.fn() };
    prisma = {
      markSubmission: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'ms-1',
          sectionId: 'sec-1',
          subjectId: 'math',
          submittedByUserId: 'teacher-1',
          examination: { name: 'Semester 1 Final', gradeId: 'g9' },
        }),
        findMany: vi.fn().mockResolvedValue([
          { submittedByUserId: 'teacher-1', subjectId: 'math', sectionId: 'sec-1' },
          { submittedByUserId: 'teacher-1', subjectId: 'math', sectionId: 'sec-2' },
          { submittedByUserId: 'teacher-2', subjectId: 'eng', sectionId: 'sec-1' },
        ]),
      },
      subject: {
        findUnique: vi.fn().mockResolvedValue({ name: 'Mathematics', departmentId: 'd1' }),
        findMany: vi.fn().mockResolvedValue([{ id: 'math', name: 'Mathematics' }, { id: 'eng', name: 'English' }]),
      },
      section: {
        findUnique: vi.fn().mockResolvedValue({ name: 'A', gradeId: 'g9' }),
        findMany: vi.fn().mockResolvedValue([{ id: 'sec-1', name: 'A' }, { id: 'sec-2', name: 'B' }]),
      },
      appointment: { findMany: vi.fn().mockResolvedValue([{ employee: { person: { userAccount: { id: 'dh-1', status: 'Active' } } } }]) },
      userRole: { findMany: vi.fn().mockResolvedValue([{ userId: 'registrar-1' }]) },
      notificationPreference: { findMany: vi.fn().mockResolvedValue([]) },
      userAccount: { findMany: vi.fn(async ({ where }: any) => (where?.id?.in ?? []).map((id: string) => ({ id, status: 'Active' }))) },
      notification: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
    };
    notifier = new MarksWorkflowNotifierService(prisma, realtime);
  });

  it.each([
    ['GradeReturned', 'Your marks were returned by the Head of Grade'],
    ['RegistrarReturned', 'Your marks were returned by the Registrar'],
    ['DeptApproved', 'Your marks were approved by the Department Head'],
    ['GradeApproved', 'Your marks were approved by the Head of Grade'],
  ] as const)('tells the teacher on %s', async (step, title) => {
    await notifier.notifyStep('ms-1', step, 'Check section B');
    const toTeacher = created().filter((n: any) => n.recipientUserId === 'teacher-1');
    expect(toTeacher).toHaveLength(1);
    expect(toTeacher[0].title).toBe(title);
    expect(realtime.publish).toHaveBeenCalledWith({ domain: 'academics', action: `marks.${step}`, broad: true });
    // The bell of every recipient (the teacher included) is told after the rows are saved.
    expect(realtime.pushNotifications).toHaveBeenCalledWith(expect.arrayContaining(['teacher-1']));
  });

  it('does not send the teacher a second notice for a Department Head return', async () => {
    await notifier.notifyStep('ms-1', 'DeptReturned', 'Fix the Final marks');
    expect(created().filter((n: any) => n.recipientUserId === 'teacher-1')).toHaveLength(1);
  });

  it('tells each teacher once which of their classes were published', async () => {
    await notifier.notifyTeachersPublished(['ms-1', 'ms-2', 'ms-3'], 'Semester 1 Final');
    const rows = created();
    expect(rows.map((r: any) => r.recipientUserId).sort()).toEqual(['teacher-1', 'teacher-2']);
    expect(rows.find((r: any) => r.recipientUserId === 'teacher-1').body).toBe(
      'Semester 1 Final: Mathematics · A, Mathematics · B published to students.',
    );
  });
});
