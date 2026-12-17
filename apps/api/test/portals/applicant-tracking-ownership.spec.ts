import { describe, expect, it, vi } from 'vitest';
import { ActorCode } from '@mafed/shared';
import {
  EnrollmentWorkflowService,
  applicantEmailMatches,
} from '../../src/portals/enrollment-workflow.service.js';

// Application numbers are sequential, so the number alone must not unlock data or corrections.
const APP = {
  id: '0b000000-0000-4000-8000-000000000001',
  applicationNumber: 'APP-2026-0007',
  applicantEmail: 'Family@Example.org',
  applicantUserId: null as string | null,
  status: 'NeedsCorrection',
  studentName: 'Original Name',
  applicantPhone: '+251900000000',
  previousSchool: null,
};

function serviceWith(app: typeof APP) {
  const prisma: any = {
    application: {
      findFirst: vi.fn(async () => ({
        ...app,
        campaign: null,
        subjectMarks: [],
        applicationDocuments: [],
        transferRecords: [],
        statusHistory: [],
      })),
    },
    payment: { findMany: vi.fn(async () => []) },
    // The application invoice: the amount owed shown to the applicant until the fee is paid.
    invoice: { findFirst: vi.fn(async () => ({ id: 'inv-1', invoiceNumber: 'INV-1', totalAmountEtb: 950, status: 'Issued' })) },
    // Reaching the transaction means the ownership gate let the caller through.
    $transaction: vi.fn(async () => {
      throw new Error('REACHED_UPDATE');
    }),
  };
  const svc = new EnrollmentWorkflowService(prisma, {} as any, {} as any, {} as any);
  (svc as any).mapApplicationRow = (row: any) => ({ ...row, documents: [] });
  return { svc, prisma };
}

const httpStatus = async (p: Promise<unknown>) => {
  try {
    await p;
    return 'ok';
  } catch (e: any) {
    return e?.message === 'REACHED_UPDATE' ? 'reached-update' : e?.httpStatus;
  }
};

describe('applicantEmailMatches', () => {
  it('matches case- and whitespace-insensitively and never matches empty values', () => {
    expect(applicantEmailMatches('Family@Example.org', ' family@example.ORG ')).toBe(true);
    expect(applicantEmailMatches('family@example.org', 'other@example.org')).toBe(false);
    expect(applicantEmailMatches(null, '')).toBe(false);
    expect(applicantEmailMatches('', '')).toBe(false);
    expect(applicantEmailMatches('family@example.org', undefined)).toBe(false);
  });
});

describe('public application tracking requires applicant proof', () => {
  it('anonymous lookup by number alone answers 404, like an unknown number', async () => {
    const { svc } = serviceWith(APP);
    expect(await httpStatus(svc.trackByApplicationNumber(APP.applicationNumber, undefined))).toBe(404);
    expect(await httpStatus(svc.trackByApplicationNumber(APP.applicationNumber, undefined, 'wrong@example.org'))).toBe(404);
  });

  it('anonymous lookup with the email on file returns the limited view', async () => {
    const { svc } = serviceWith(APP);
    const res: any = await svc.trackByApplicationNumber(APP.applicationNumber, undefined, 'family@example.org');
    expect(res.data.applicationNumber).toBe(APP.applicationNumber);
    expect(res.data.applicantEmail).toBeUndefined();
    // Until it is paid, the fee shown is what the application's invoice bills now, not an amount saved earlier.
    expect(res.data.paymentRequiredEtb).toBe(950);
  });

  it('a signed-in non-owner (e.g. a student) is treated like anonymous', async () => {
    const { svc } = serviceWith(APP);
    const student = { userId: 'u-student', actorCode: ActorCode.ACT_11 } as any;
    expect(await httpStatus(svc.trackByApplicationNumber(APP.applicationNumber, student))).toBe(404);
  });

  it('the owning applicant account and admission staff need no email', async () => {
    const { svc } = serviceWith({ ...APP, applicantUserId: 'u-owner' });
    const owner = { userId: 'u-owner', actorCode: ActorCode.ACT_13 } as any;
    const staff = { userId: 'u-adm', actorCode: ActorCode.ACT_05 } as any;
    expect(await httpStatus(svc.trackByApplicationNumber(APP.applicationNumber, owner))).toBe('ok');
    expect(await httpStatus(svc.trackByApplicationNumber(APP.applicationNumber, staff))).toBe('ok');
  });
});

describe('RESUBMIT of a correction requires applicant ownership', () => {
  const body = (extra: Record<string, unknown> = {}) => ({
    action: 'RESUBMIT',
    updatedData: { studentName: 'Attacker Name', email: 'attacker@example.org' },
    ...extra,
  });

  it('anonymous caller with only the number is refused (403) before anything changes', async () => {
    const { svc, prisma } = serviceWith(APP);
    expect(await httpStatus(svc.updateApplicationWorkflow(APP.applicationNumber, body(), {}))).toBe(403);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('anonymous caller with the email on file may resubmit', async () => {
    const { svc } = serviceWith(APP);
    expect(
      await httpStatus(svc.updateApplicationWorkflow(APP.applicationNumber, body({ verificationEmail: 'family@example.org' }), {})),
    ).toBe('reached-update');
  });

  it('another applicant account cannot resubmit an application it does not own', async () => {
    const { svc } = serviceWith({ ...APP, applicantUserId: 'u-owner' });
    const other = { userId: 'u-other', actorCode: ActorCode.ACT_13, email: 'other@example.org' };
    expect(await httpStatus(svc.updateApplicationWorkflow(APP.applicationNumber, body(), other))).toBe(403);
  });

  it('an applicant account takes over an unlinked application only when its email matches', async () => {
    const { svc } = serviceWith(APP);
    const stranger = { userId: 'u-x', actorCode: ActorCode.ACT_13, email: 'stranger@example.org' };
    const family = { userId: 'u-f', actorCode: ActorCode.ACT_13, email: 'family@example.org' };
    expect(await httpStatus(svc.updateApplicationWorkflow(APP.applicationNumber, body(), stranger))).toBe(403);
    expect(await httpStatus(svc.updateApplicationWorkflow(APP.applicationNumber, body(), family))).toBe('reached-update');
  });

  it('the owning applicant account may resubmit', async () => {
    const { svc } = serviceWith({ ...APP, applicantUserId: 'u-owner' });
    const owner = { userId: 'u-owner', actorCode: ActorCode.ACT_13 };
    expect(await httpStatus(svc.updateApplicationWorkflow(APP.applicationNumber, body(), owner))).toBe('reached-update');
  });
});

describe('attaching an already-uploaded file to an application', () => {
  const ANON = '00000000-0000-0000-0000-000000000000';
  const fileRow = (over: Record<string, unknown>) => ({
    id: 'f-1',
    originalFilename: 'doc.pdf',
    uploadedByUserId: ANON,
    createdAt: new Date(),
    _count: { applicationDocuments: 0, transferRecords: 0 },
    ...over,
  });
  const attach = async (row: any, uploader: string) => {
    const svc = new EnrollmentWorkflowService(
      { documentFile: { findUnique: vi.fn(async () => row) } } as any,
      {} as any,
      {} as any,
      {} as any,
    );
    try {
      await (svc as any).persistIncomingFile({ documentFileId: 'f-1' }, uploader);
      return 'ok';
    } catch (e: any) {
      return e?.httpStatus;
    }
  };

  it("allows the caller's own upload", async () => {
    expect(await attach(fileRow({ uploadedByUserId: 'u-1' }), 'u-1')).toBe('ok');
  });

  it("refuses someone else's upload (404, no oracle)", async () => {
    expect(await attach(fileRow({ uploadedByUserId: 'u-guardian' }), 'u-1')).toBe(404);
    expect(await attach(fileRow({ uploadedByUserId: 'u-guardian' }), ANON)).toBe(404);
  });

  it('allows a fresh anonymous wizard upload that is not attached anywhere', async () => {
    expect(await attach(fileRow({}), ANON)).toBe('ok');
    expect(await attach(fileRow({}), 'u-1')).toBe('ok');
  });

  it('refuses an anonymous upload that is already attached or older than a day', async () => {
    expect(await attach(fileRow({ _count: { applicationDocuments: 1, transferRecords: 0 } }), ANON)).toBe(404);
    expect(await attach(fileRow({ _count: { applicationDocuments: 0, transferRecords: 1 } }), ANON)).toBe(404);
    expect(await attach(fileRow({ createdAt: new Date(Date.now() - 25 * 3600 * 1000) }), ANON)).toBe(404);
  });

  it('refuses a missing file', async () => {
    expect(await attach(null, 'u-1')).toBe(404);
  });
});
