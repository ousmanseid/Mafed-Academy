import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ActorCode } from '@mafed/shared';
import {
  allowedNextStatuses,
  assertDocumentRequestTransition,
  isAcademicDocumentType,
  normalizeNote,
} from '../../src/student-services/document-request-workflow.js';
import { StudentServicesService } from '../../src/student-services/student-services.service.js';

function codeOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (err) {
    const e = err as { code?: string; subCode?: string; status?: number; httpStatus?: number; getStatus?: () => number };
    return String(e.getStatus?.() ?? e.httpStatus ?? e.status ?? e.code);
  }
  return undefined;
}

describe('document request workflow rules', () => {
  it('allows Submitted → Processing → Issued and rejection from either open state', () => {
    expect(allowedNextStatuses('Submitted')).toEqual(['Processing', 'Rejected']);
    expect(allowedNextStatuses('Processing')).toEqual(['Issued', 'Rejected']);
    expect(allowedNextStatuses('Issued')).toEqual([]);
    expect(allowedNextStatuses('Rejected')).toEqual([]);
    expect(allowedNextStatuses('Bogus')).toEqual([]);

    expect(assertDocumentRequestTransition('Submitted', 'Processing')).toBeNull();
    expect(assertDocumentRequestTransition('Processing', 'Issued', '  Collect at office 2 ')).toBe('Collect at office 2');
    expect(assertDocumentRequestTransition('Submitted', 'Rejected', 'Fees outstanding')).toBe('Fees outstanding');
    expect(assertDocumentRequestTransition('Processing', 'Rejected', 'Record incomplete')).toBe('Record incomplete');
  });

  it('refuses skipping Processing and any change to a decided request (409)', () => {
    expect(codeOf(() => assertDocumentRequestTransition('Submitted', 'Issued'))).toBe('409');
    expect(codeOf(() => assertDocumentRequestTransition('Issued', 'Rejected', 'too late now'))).toBe('409');
    expect(codeOf(() => assertDocumentRequestTransition('Rejected', 'Processing'))).toBe('409');
    expect(codeOf(() => assertDocumentRequestTransition('Processing', 'Processing'))).toBe('409');
  });

  it('requires a rejection reason of at least 5 characters (400)', () => {
    expect(codeOf(() => assertDocumentRequestTransition('Submitted', 'Rejected'))).toBe('400');
    expect(codeOf(() => assertDocumentRequestTransition('Submitted', 'Rejected', '   '))).toBe('400');
    expect(codeOf(() => assertDocumentRequestTransition('Submitted', 'Rejected', 'no'))).toBe('400');
    // Reason is checked before the state, so an invalid rejection never reports a misleading conflict.
    expect(codeOf(() => assertDocumentRequestTransition('Issued', 'Rejected'))).toBe('400');
  });

  it('rejects unknown or backwards target statuses (400)', () => {
    expect(codeOf(() => assertDocumentRequestTransition('Processing', 'Submitted'))).toBe('400');
    expect(codeOf(() => assertDocumentRequestTransition('Submitted', 'Done'))).toBe('400');
    expect(codeOf(() => assertDocumentRequestTransition('Submitted', undefined))).toBe('400');
  });

  it('validates document types and note length', () => {
    expect(isAcademicDocumentType('Transcript')).toBe(true);
    expect(isAcademicDocumentType('EnrollmentCertificate')).toBe(true);
    expect(isAcademicDocumentType('Recommendation')).toBe(true);
    expect(isAcademicDocumentType('Fee question')).toBe(false);
    expect(normalizeNote('', 'Purpose')).toBeNull();
    expect(normalizeNote(undefined, 'Purpose')).toBeNull();
    expect(codeOf(() => normalizeNote('x'.repeat(501), 'Purpose', 500))).toBe('400');
    expect(codeOf(() => normalizeNote(42, 'Purpose'))).toBe('400');
  });
});

describe('StudentServicesService document request authorization', () => {
  const studentId = '11111111-1111-4111-8111-111111111111';
  const otherStudentId = '22222222-2222-4222-8222-222222222222';
  let prisma: any;
  let audit: any;
  let realtime: any;
  let service: StudentServicesService;

  const session = (actorCode: ActorCode, extra: Record<string, unknown> = {}) =>
    ({ userId: '33333333-3333-4333-8333-333333333333', personId: '44444444-4444-4444-8444-444444444444', actorCode, ...extra }) as any;

  beforeEach(() => {
    prisma = {
      student: { findUnique: vi.fn().mockResolvedValue({ id: studentId }) },
      parentStudentLink: { findFirst: vi.fn(), findMany: vi.fn().mockResolvedValue([]) },
      $queryRaw: vi.fn(),
      $transaction: vi.fn(),
      userRole: { findMany: vi.fn().mockResolvedValue([]) },
      userAccount: { findMany: vi.fn().mockResolvedValue([]) },
      notification: { createMany: vi.fn() },
    };
    audit = { log: vi.fn() };
    realtime = { publish: vi.fn(), pushNotifications: vi.fn() };
    service = new StudentServicesService(prisma, audit, realtime);
  });

  it('refuses an unknown document type before touching the database', async () => {
    await expect(service.requestDocument({ docType: 'Diploma' as any }, session(ActorCode.ACT_11))).rejects.toMatchObject({
      message: expect.stringContaining('Invalid document type'),
    });
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('does not let a student request a document for another student', async () => {
    await expect(
      service.requestDocument({ docType: 'Transcript', studentId: otherStudentId }, session(ActorCode.ACT_11)),
    ).rejects.toMatchObject({ message: expect.stringContaining('only for themselves') });
  });

  it('requires a verified link with academic access for guardians', async () => {
    prisma.parentStudentLink.findFirst.mockResolvedValueOnce(null);
    await expect(
      service.requestDocument({ docType: 'Transcript', studentId }, session(ActorCode.ACT_12)),
    ).rejects.toMatchObject({ message: expect.stringContaining('Verified guardian link') });

    prisma.parentStudentLink.findFirst.mockResolvedValueOnce({ academicAccess: false });
    await expect(
      service.requestDocument({ docType: 'Transcript', studentId }, session(ActorCode.ACT_12)),
    ).rejects.toMatchObject({ message: expect.stringContaining('Academic access') });
  });

  it('returns a 409 when an open request of the same type exists', async () => {
    prisma.$queryRaw
      .mockResolvedValueOnce([{ id: studentId, name: 'Hana Test', code: 'MA-1' }])
      .mockResolvedValueOnce([{ id: '55555555-5555-4555-8555-555555555555', status: 'Processing' }]);
    const err = await service
      .requestDocument({ docType: 'Transcript' }, session(ActorCode.ACT_11))
      .catch((e) => e);
    expect(String(err.getStatus?.() ?? err.httpStatus ?? err.status)).toBe('409');
    expect(err.message).toContain('already open');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('only registry actors can decide a request', async () => {
    await expect(
      service.transitionDocumentRequest(studentId, { status: 'Processing' }, session(ActorCode.ACT_11)),
    ).rejects.toMatchObject({ message: expect.stringContaining('Only the Registrar') });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('refuses a file attachment on anything but issuing', async () => {
    await expect(
      service.transitionDocumentRequest(
        studentId,
        { status: 'Processing', issuedFileId: otherStudentId },
        session(ActorCode.ACT_04),
      ),
    ).rejects.toMatchObject({ message: expect.stringContaining('only be attached when issuing') });
  });

  it('a lost race (row no longer in the read status) is a 409, not a silent success', async () => {
    const tx = {
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([
          { id: studentId, status: 'Submitted', studentId, docType: 'Transcript', requestedByUserId: 'u', studentName: 'H', studentPersonId: 'p' },
        ])
        .mockResolvedValueOnce([]),
      invoice: { findFirst: vi.fn().mockResolvedValue(null) }, // no document fee
    };
    prisma.$transaction.mockImplementation((fn: any) => fn(tx));
    const err = await service
      .transitionDocumentRequest(studentId, { status: 'Processing' }, session(ActorCode.ACT_04))
      .catch((e) => e);
    expect(String(err.getStatus?.() ?? err.httpStatus ?? err.status)).toBe('409');
    expect(audit.log).not.toHaveBeenCalled();
    expect(realtime.publish).not.toHaveBeenCalled();
  });

  it('a valid transition writes one audit row and publishes registrar + student events', async () => {
    const tx = {
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([
          { id: studentId, status: 'Processing', studentId, docType: 'Transcript', requestedByUserId: 'u', studentName: 'H', studentPersonId: 'p' },
        ])
        .mockResolvedValueOnce([]) // no document fee to close
        .mockResolvedValueOnce([{ updatedAt: new Date(), decisionNote: 'Unpaid fees' }]),
    };
    prisma.$transaction.mockImplementation((fn: any) => fn(tx));
    const res = await service.transitionDocumentRequest(
      studentId,
      { status: 'Rejected', note: 'Unpaid fees' },
      session(ActorCode.ACT_04),
    );
    expect(res.status).toBe('Rejected');
    expect(res.previousStatus).toBe('Processing');
    expect(res.allowedNextStatuses).toEqual([]);
    expect(audit.log).toHaveBeenCalledTimes(1);
    expect(audit.log.mock.calls[0][0]).toMatchObject({
      action: 'DOCUMENT_REQUEST_REJECTED',
      reason: 'Unpaid fees',
      beforeState: { status: 'Processing' },
    });
    expect(realtime.publish).toHaveBeenCalledWith(expect.objectContaining({ domain: 'registrar', targetStudentId: studentId }));
    expect(realtime.publish).toHaveBeenCalledWith(expect.objectContaining({ domain: 'students', targetStudentId: studentId }));
  });
});
