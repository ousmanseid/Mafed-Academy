import { Errors } from '@mafed/shared';

/**
 * Academic document request workflow (MOD-14).
 *
 * Submitted ──► Processing ──► Issued
 *     │              │
 *     └──────────────┴──────► Rejected (a reason is mandatory)
 *
 * Official documents (transcripts and graduation certificates) are never marked issued by hand:
 * Processing ──► Verified (Registrar) ──► Issued (by the Registrar, or by the Director where school policy asks for it;
 * see OfficialDocumentsService). A TransferTranscript is asked for with a transfer request only, which bills its fee.
 *
 * Issued and Rejected are final. The registrar cannot skip Processing: a request is issued only after
 * someone took it into processing, so the docket always shows who is working on what.
 */
export const ACADEMIC_DOCUMENT_TYPES = ['Transcript', 'GraduationCertificate', 'EnrollmentCertificate', 'Recommendation', 'TransferTranscript'] as const;
export type AcademicDocumentType = (typeof ACADEMIC_DOCUMENT_TYPES)[number];

/** Generated from the student's own published results and verified by the Registrar. */
export const OFFICIAL_DOCUMENT_TYPES = ['Transcript', 'GraduationCertificate', 'TransferTranscript'] as const;
export type OfficialDocumentType = (typeof OFFICIAL_DOCUMENT_TYPES)[number];
export const isOfficialDocumentType = (value: unknown): value is OfficialDocumentType => (OFFICIAL_DOCUMENT_TYPES as readonly unknown[]).includes(value);

export const DOCUMENT_REQUEST_STATUSES = ['Submitted', 'Processing', 'Verified', 'Issued', 'Rejected'] as const;
export type DocumentRequestStatus = (typeof DOCUMENT_REQUEST_STATUSES)[number];

/** Requests that still hold the slot of their document type for that student (duplicates are refused). */
export const OPEN_DOCUMENT_REQUEST_STATUSES: readonly DocumentRequestStatus[] = ['Submitted', 'Processing', 'Verified'];

export const DOCUMENT_TYPE_LABELS: Record<AcademicDocumentType, string> = {
  Transcript: 'Official transcript',
  GraduationCertificate: 'Graduation certificate',
  EnrollmentCertificate: 'Enrollment certificate',
  Recommendation: 'Recommendation letter',
  TransferTranscript: 'Transfer letter and transcript',
};

const ALLOWED_TRANSITIONS: Record<DocumentRequestStatus, readonly DocumentRequestStatus[]> = {
  Submitted: ['Processing', 'Rejected'],
  Processing: ['Issued', 'Rejected'],
  Verified: [],
  Issued: [],
  Rejected: [],
};

export const MIN_REJECTION_REASON_LENGTH = 5;
export const MAX_NOTE_LENGTH = 1000;
export const MAX_PURPOSE_LENGTH = 500;

export function isAcademicDocumentType(value: unknown): value is AcademicDocumentType {
  return typeof value === 'string' && (ACADEMIC_DOCUMENT_TYPES as readonly string[]).includes(value);
}

export function isDocumentRequestStatus(value: unknown): value is DocumentRequestStatus {
  return typeof value === 'string' && (DOCUMENT_REQUEST_STATUSES as readonly string[]).includes(value);
}

export function documentTypeLabel(docType: string): string {
  return isAcademicDocumentType(docType) ? DOCUMENT_TYPE_LABELS[docType] : docType;
}

export function allowedNextStatuses(from: string, docType?: string): readonly DocumentRequestStatus[] {
  const next = isDocumentRequestStatus(from) ? ALLOWED_TRANSITIONS[from] : [];
  return isOfficialDocumentType(docType) ? next.filter((s) => s !== 'Issued') : next;
}

/** Cleans an optional free-text field; empty strings become null. Throws when it is too long. */
export function normalizeNote(value: unknown, field: string, max = MAX_NOTE_LENGTH): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw Errors.validation(`${field} must be text.`);
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > max) throw Errors.validation(`${field} must be at most ${max} characters.`);
  return trimmed;
}

/**
 * Validates one registrar decision. Returns the cleaned note (mandatory for a rejection).
 * Throws a 400 for an unknown target status or a missing/short rejection reason and a 409 when the
 * request is no longer in a state that allows the move (already decided, or decided by someone else).
 */
export function assertDocumentRequestTransition(from: string, to: unknown, note?: unknown, docType?: string): string | null {
  if (!isDocumentRequestStatus(to) || to === 'Submitted' || to === 'Verified') {
    throw Errors.validation(`Invalid target status '${String(to)}'. Use Processing, Issued or Rejected.`);
  }
  const cleaned = normalizeNote(note, to === 'Rejected' ? 'Rejection reason' : 'Note');
  if (to === 'Rejected' && (!cleaned || cleaned.length < MIN_REJECTION_REASON_LENGTH)) {
    throw Errors.validation(
      `A rejection reason of at least ${MIN_REJECTION_REASON_LENGTH} characters is required.`,
      undefined,
      'REJECTION_REASON_REQUIRED',
    );
  }
  if (!allowedNextStatuses(from, docType).includes(to)) {
    if (to === 'Issued' && isOfficialDocumentType(docType)) {
      throw Errors.conflict('This document is issued from its review, after its results were verified. Where school policy asks for it, the Director approves it.', 'OFFICIAL_DOCUMENT_NEEDS_APPROVAL');
    }
    const final = from === 'Issued' || from === 'Rejected';
    throw Errors.conflict(
      final
        ? `This request was already ${from.toLowerCase()}; it cannot be changed.`
        : `A request in status ${from} cannot move to ${to}.`,
      'INVALID_DOCUMENT_REQUEST_TRANSITION',
    );
  }
  return cleaned;
}
