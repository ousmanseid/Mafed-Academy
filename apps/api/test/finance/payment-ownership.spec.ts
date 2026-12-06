import { describe, expect, it, vi } from 'vitest';
import { ActorCode } from '@mafed/shared';
import { assertCanInitiateFor, assertPaymentOwnership } from '../../src/finance/payment-ownership.js';

// student-own belongs to user u-stu; parent u-par is verified + financialAccess for student-own only;
// applicant u-app owns application app-own.
const prisma: any = {
  student: {
    count: vi.fn(async ({ where }: any) => (where.id === 'student-own' && where.person.userAccount.is.id === 'u-stu' ? 1 : 0)),
  },
  parentStudentLink: {
    count: vi.fn(async ({ where }: any) => {
      expect(where).toMatchObject({ verificationStatus: 'Verified', financialAccess: true, isActive: true });
      return where.studentId === 'student-own' && where.guardian.person.userAccount.is.id === 'u-par' ? 1 : 0;
    }),
  },
  application: {
    count: vi.fn(async ({ where }: any) => (where.id === 'app-own' && where.applicantUserId === 'u-app' ? 1 : 0)),
  },
};
const s = (actorCode: ActorCode, userId: string) => ({ actorCode, userId }) as any;
const status = async (p: Promise<unknown>) => {
  try {
    await p;
    return 'ok';
  } catch (e: any) {
    return e?.httpStatus;
  }
};

describe('payment ownership for self-service actors', () => {
  it('the payer, the student, a financially-linked parent and the applicant may see their payment', async () => {
    expect(await status(assertPaymentOwnership(prisma, s(ActorCode.ACT_12, 'u-x'), { payerUserId: 'u-x' }))).toBe('ok');
    expect(await status(assertPaymentOwnership(prisma, s(ActorCode.ACT_11, 'u-stu'), { studentId: 'student-own' }))).toBe('ok');
    expect(await status(assertPaymentOwnership(prisma, s(ActorCode.ACT_12, 'u-par'), { studentId: 'student-own' }))).toBe('ok');
    expect(await status(assertPaymentOwnership(prisma, s(ActorCode.ACT_13, 'u-app'), { applicationId: 'app-own' }))).toBe('ok');
  });

  it("anyone else's payment answers 404 (no existence oracle)", async () => {
    expect(await status(assertPaymentOwnership(prisma, s(ActorCode.ACT_11, 'u-other'), { studentId: 'student-own' }))).toBe(404);
    expect(await status(assertPaymentOwnership(prisma, s(ActorCode.ACT_12, 'u-other'), { studentId: 'student-own' }))).toBe(404);
    expect(await status(assertPaymentOwnership(prisma, s(ActorCode.ACT_13, 'u-other'), { applicationId: 'app-own' }))).toBe(404);
    expect(await status(assertPaymentOwnership(prisma, s(ActorCode.ACT_13, 'u-app'), { studentId: 'student-own' }))).toBe(404);
    expect(await status(assertPaymentOwnership(prisma, s(ActorCode.ACT_11, 'u-stu'), null))).toBe(404);
  });

  it('finance staff are not limited by this check', async () => {
    expect(await status(assertPaymentOwnership(prisma, s(ActorCode.ACT_07, 'u-fin'), { studentId: 'student-own' }))).toBe('ok');
  });

  it('initiation: self-service callers pay only for their own student record or application', async () => {
    expect(await status(assertCanInitiateFor(prisma, s(ActorCode.ACT_13, 'u-app'), { applicationId: 'app-own' }))).toBe('ok');
    expect(await status(assertCanInitiateFor(prisma, s(ActorCode.ACT_13, 'u-other'), { applicationId: 'app-own' }))).toBe(403);
    expect(await status(assertCanInitiateFor(prisma, s(ActorCode.ACT_13, 'u-app'), { studentId: 'student-own' }))).toBe(403);
    expect(await status(assertCanInitiateFor(prisma, s(ActorCode.ACT_12, 'u-par'), { studentId: 'student-own' }))).toBe('ok');
    expect(await status(assertCanInitiateFor(prisma, s(ActorCode.ACT_07, 'u-fin'), { studentId: 'anything' }))).toBe('ok');
  });
});
