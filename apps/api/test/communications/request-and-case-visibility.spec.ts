import { describe, expect, it, vi } from 'vitest';
import { ActorCode } from '@mafed/shared';
import { CommunicationsController } from '../../src/communications/communications.controller.js';
import { GovernanceController } from '../../src/governance/governance.controller.js';

const s = (actorCode: ActorCode, userId: string) => ({ actorCode, userId, roles: [] }) as any;
const status = async (p: Promise<unknown>) => {
  try {
    await p;
    return 'ok';
  } catch (e: any) {
    return e?.httpStatus;
  }
};

describe('institutional requests are visible to handlers, assignee and submitter only', () => {
  const request = {
    id: 'r1',
    submittedByUserId: 'u-sub',
    ownerUserId: 'u-owner',
    comments: [
      { id: 'c1', isInternalNote: false },
      { id: 'c2', isInternalNote: true },
    ],
  };
  const make = () => {
    const requestService = {
      getRequestById: vi.fn(async () => structuredClone(request)),
      addComment: vi.fn(async (_id: string, dto: any) => dto),
    };
    return { c: new CommunicationsController({} as any, requestService as any, {} as any), requestService };
  };

  it('an unrelated user (even staff outside the queue) gets 404', async () => {
    const { c } = make();
    expect(await status(c.getRequestById('r1', s(ActorCode.ACT_11, 'u-other')))).toBe(404);
    expect(await status(c.getRequestById('r1', s(ActorCode.ACT_08, 'u-teacher')))).toBe(404);
    expect(await status(c.addComment('r1', { body: 'hi' } as any, s(ActorCode.ACT_12, 'u-other')))).toBe(404);
  });

  it('the submitter sees the request without internal notes and cannot write one', async () => {
    const { c, requestService } = make();
    const res: any = await c.getRequestById('r1', s(ActorCode.ACT_12, 'u-sub'));
    expect(res.comments.map((x: any) => x.id)).toEqual(['c1']);
    await c.addComment('r1', { body: 'hi', isInternalNote: true } as any, s(ActorCode.ACT_12, 'u-sub'));
    expect(requestService.addComment.mock.calls[0][1].isInternalNote).toBe(false);
  });

  it('queue handlers and the assignee see internal notes and may write them', async () => {
    const { c, requestService } = make();
    const res: any = await c.getRequestById('r1', s(ActorCode.ACT_04, 'u-reg'));
    expect(res.comments).toHaveLength(2);
    const asOwner: any = await c.getRequestById('r1', s(ActorCode.ACT_14, 'u-owner'));
    expect(asOwner.comments).toHaveLength(2);
    await c.addComment('r1', { body: 'note', isInternalNote: true } as any, s(ActorCode.ACT_07, 'u-fin'));
    expect(requestService.addComment.mock.calls[0][1].isInternalNote).toBe(true);
  });
});

describe('disciplinary case detail is limited to the student, a verified parent, and staff', () => {
  const prisma: any = {
    student: { count: vi.fn(async ({ where }: any) => (where.id === 'stu-1' && where.person.userAccount.is.id === 'u-stu' ? 1 : 0)) },
    parentStudentLink: {
      count: vi.fn(async ({ where }: any) =>
        where.studentId === 'stu-1' && where.academicAccess && where.guardian.person.userAccount.is.id === 'u-par' ? 1 : 0,
      ),
    },
  };
  const disciplinary = { getCaseById: vi.fn(async () => ({ id: 'case-1', studentId: 'stu-1' })) };
  const c = new GovernanceController({} as any, disciplinary as any, {} as any, prisma);
  const ID = '0c000000-0000-4000-8000-000000000001';

  it('own student and verified parent allowed; other students and parents get 404; staff allowed', async () => {
    expect(await status(c.getDisciplinaryCaseById(ID, s(ActorCode.ACT_11, 'u-stu')))).toBe('ok');
    expect(await status(c.getDisciplinaryCaseById(ID, s(ActorCode.ACT_12, 'u-par')))).toBe('ok');
    expect(await status(c.getDisciplinaryCaseById(ID, s(ActorCode.ACT_11, 'u-other')))).toBe(404);
    expect(await status(c.getDisciplinaryCaseById(ID, s(ActorCode.ACT_12, 'u-other')))).toBe(404);
    expect(await status(c.getDisciplinaryCaseById(ID, s(ActorCode.ACT_04, 'u-reg')))).toBe('ok');
  });
});

describe('announcement detail does not leak drafts', () => {
  const make = (row: any) =>
    new CommunicationsController({ getAnnouncementById: vi.fn(async () => row) } as any, {} as any, {} as any);
  const ID = '0d000000-0000-4000-8000-000000000001';

  it('anonymous: only published public announcements', async () => {
    expect(await status(make({ status: 'Published', audienceScope: 'Public' }).getAnnouncementById(ID))).toBe('ok');
    expect(await status(make({ status: 'Draft', audienceScope: 'Public' }).getAnnouncementById(ID))).toBe(404);
    expect(await status(make({ status: 'Published', audienceScope: 'AllAuthenticated' }).getAnnouncementById(ID))).toBe(404);
  });

  it('signed-in users see published internal announcements; managers also see drafts', async () => {
    expect(
      await status(make({ status: 'Published', audienceScope: 'AllAuthenticated' }).getAnnouncementById(ID, s(ActorCode.ACT_11, 'u'))),
    ).toBe('ok');
    expect(await status(make({ status: 'Draft', audienceScope: 'Role' }).getAnnouncementById(ID, s(ActorCode.ACT_11, 'u')))).toBe(404);
    expect(await status(make({ status: 'Draft', audienceScope: 'Role' }).getAnnouncementById(ID, s(ActorCode.ACT_03, 'u')))).toBe('ok');
  });
});
