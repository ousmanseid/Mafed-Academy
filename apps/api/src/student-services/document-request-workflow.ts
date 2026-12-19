import { Errors } from '@mafed/shared';

/**
 * Academic document request workflow (MOD-14).
 *
 * Submitted ──► Processing ──► Issued
 *     │              │
 *     └──────────────┴──────► Rejected (a reason is mandatory)
 *
 * Issued and Rejected are final. The registrar cannot skip Processing: a request is issued only after
 * someone took it into processing, so the docket always shows who is working on what.
 */
export const ACADEMIC_DOCUMENT_TYPES = ['Transcript', 'EnrollmentCertificate', 'Recommendation'] as const;
export type AcademicDocumentType = (typeof ACADEMIC_DOCUMENT_TYPES)[number];

export const DOCUMENT_REQUEST_STATUSES = ['Submitted', 'Processing', 'Issued', 'Rejected'] as const;
export type DocumentRequestStatus = (typeof DOCUMENT_REQUEST_STATUSES)[number];

/** Requests that still hold the slot of their document type for that student (duplicates are refused). */
export const OPEN_DOCUMENT_REQUEST_STATUSES: readonly DocumentRequestStatus[] = ['Submitted', 'Processing'];

export const DOCUMENT_TYPE_LABELS: Record<AcademicDocumentType, string> = {
  Transcript: 'Official transcript',
  EnrollmentCertificate: 'Enrollment certificate',
  Recommendation: 'Recommendation letter',
};

const ALLOWED_TRANSITIONS: Record<DocumentRequestStatus, readonly DocumentRequestStatus[]> = {
  Submitted: ['Processing', 'Rejected'],
  Processing: ['Issued', 'Rejected'],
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

export function allowedNextStatuses(from: string): readonly DocumentRequestStatus[] {
  return isDocumentRequestStatus(from) ? ALLOWED_TRANSITIONS[from] : [];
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
export function assertDocumentRequestTransition(from: string, to: unknown, note?: unknown): string | null {
  if (!isDocumentRequestStatus(to) || to === 'Submitted') {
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
  if (!allowedNextStatuses(from).includes(to)) {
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
