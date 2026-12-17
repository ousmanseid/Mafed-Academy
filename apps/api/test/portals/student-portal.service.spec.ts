import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ActorCode, SmisDomainError } from '@mafed/shared';
import { StudentPortalService } from '../../src/portals/student-portal.service.js';

const session = { actorCode: ActorCode.ACT_11, userId: 'user-stu', personId: 'person-stu' } as any;
const FUTURE = new Date(Date.now() + 86_400_000);
const PAST = new Date(Date.now() - 86_400_000);

function setup() {
  const prisma: any = {
    student: { findFirst: vi.fn().mockResolvedValue({ id: 'stu-1' }) },
    studentEnrollment: {
      findMany: vi.fn().mockResolvedValue([
        { id: 'enr-1', academicYearId: 'ay-1', gradeId: 'g-9', sectionId: 'sec-A', status: 'Active' },
      ]),
    },
    assignment: { findUnique: vi.fn() },
    documentFile: { findMany: vi.fn() },
    assignmentSubmission: { findFirst: vi.fn().mockResolvedValue(null), create: vi.fn() },
    submissionFile: { createMany: vi.fn() },
    $transaction: vi.fn(async (fn: any) => fn(prisma)),
  };
  const audit: any = { log: vi.fn() };
  const files: any = { generateSignedToken: vi.fn(() => ({ token: 't', expiresAt: 1 })) };
  return { prisma, audit, service: new StudentPortalService(prisma, audit, files) };
}

const assignment = (overrides: Record<string, unknown> = {}) => ({
  id: 'asn-1',
  status: 'Published',
  dueAt: FUTURE,
  allowLate: false,
  teacherAssignment: { sectionId: 'sec-A', academicYearId: 'ay-1' },
  ...overrides,
});

describe('StudentPortalService.submitMyAssignment', () => {
  let ctx: ReturnType<typeof setup>;
  beforeEach(() => {
    ctx = setup();
  });

  it('records the next version with the student\'s own uploaded files', async () => {
    ctx.prisma.assignment.findUnique.mockResolvedValue(assignment());
    ctx.prisma.documentFile.findMany.mockResolvedValue([{ id: 'doc-1', uploadedByUserId: 'user-stu', scanStatus: 'Clean' }]);
    ctx.prisma.assignmentSubmission.findFirst.mockResolvedValue({ versionNo: 2, feedbacks: [] });
    ctx.prisma.assignmentSubmission.create.mockImplementation(async ({ data }: any) => ({
      id: 'sub-3',
      ...data,
      submittedAt: new Date(),
    }));

    const result = await ctx.service.submitMyAssignment(session, 'asn-1', { documentFileIds: ['doc-1'], notes: ' see p2 ' });

    expect(result).toMatchObject({ id: 'sub-3', versionNo: 3, isLate: false });
    expect(ctx.prisma.assignmentSubmission.create).toHaveBeenCalledWith({
      data: { assignmentId: 'asn-1', studentEnrollmentId: 'enr-1', versionNo: 3, isLate: false, notes: 'see p2' },
    });
    expect(ctx.prisma.submissionFile.createMany).toHaveBeenCalledWith({
      data: [{ assignmentSubmissionId: 'sub-3', documentFileId: 'doc-1' }],
    });
    expect(ctx.audit.log).toHaveBeenCalled();
  });

  it('rejects a submission without files', async () => {
    await expect(ctx.service.submitMyAssignment(session, 'asn-1', { documentFileIds: [] })).rejects.toBeInstanceOf(SmisDomainError);
  });

  it('rejects coursework of another class', async () => {
    ctx.prisma.assignment.findUnique.mockResolvedValue(assignment({ teacherAssignment: { sectionId: 'sec-B', academicYearId: 'ay-1' } }));
    await expect(ctx.service.submitMyAssignment(session, 'asn-1', { documentFileIds: ['doc-1'] })).rejects.toBeInstanceOf(SmisDomainError);
    expect(ctx.prisma.assignmentSubmission.create).not.toHaveBeenCalled();
  });

  it('rejects closed coursework and late work when late submissions are not allowed', async () => {
    ctx.prisma.assignment.findUnique.mockResolvedValueOnce(assignment({ status: 'Closed' }));
    await expect(ctx.service.submitMyAssignment(session, 'asn-1', { documentFileIds: ['doc-1'] })).rejects.toBeInstanceOf(SmisDomainError);
    ctx.prisma.assignment.findUnique.mockResolvedValueOnce(assignment({ dueAt: PAST }));
    await expect(ctx.service.submitMyAssignment(session, 'asn-1', { documentFileIds: ['doc-1'] })).rejects.toBeInstanceOf(SmisDomainError);
    expect(ctx.prisma.assignmentSubmission.create).not.toHaveBeenCalled();
  });

  it('rejects files uploaded by someone else', async () => {
    ctx.prisma.assignment.findUnique.mockResolvedValue(assignment());
    ctx.prisma.documentFile.findMany.mockResolvedValue([{ id: 'doc-x', uploadedByUserId: 'user-other', scanStatus: 'Clean' }]);
    await expect(ctx.service.submitMyAssignment(session, 'asn-1', { documentFileIds: ['doc-x'] })).rejects.toBeInstanceOf(SmisDomainError);
    expect(ctx.prisma.assignmentSubmission.create).not.toHaveBeenCalled();
  });

  it('rejects a new version once the latest one is graded', async () => {
    ctx.prisma.assignment.findUnique.mockResolvedValue(assignment());
    ctx.prisma.documentFile.findMany.mockResolvedValue([{ id: 'doc-1', uploadedByUserId: 'user-stu', scanStatus: 'Clean' }]);
    ctx.prisma.assignmentSubmission.findFirst.mockResolvedValue({ versionNo: 1, feedbacks: [{ id: 'fb-1' }] });
    await expect(ctx.service.submitMyAssignment(session, 'asn-1', { documentFileIds: ['doc-1'] })).rejects.toBeInstanceOf(SmisDomainError);
  });
});
