/**
 * Saved draft of the public admission application (apply page). A reload, an accidental refresh or a dev-server
 * full reload must not throw the applicant back to an empty Step 1, so the completed steps and the current step
 * are kept in sessionStorage: it belongs to this browser tab only and is gone when the tab is closed.
 *
 * Uploaded files are kept by their server file id. File contents (data URLs) are kept only for files that have
 * no server id and only while they fit in storage; otherwise that file is dropped from the draft and the
 * applicant is asked for it again on the documents step.
 */

export const ADMISSION_DRAFT_KEY = 'mafed_admission_application_draft';
export const ADMISSION_DRAFT_VERSION = 1;
/** A draft older than this is discarded (stale campaign / tariff data). */
export const ADMISSION_DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export interface AdmissionDraft<S1 = unknown, S2 = unknown, S3 = unknown, S4 = unknown> {
  version: number;
  savedAt: string;
  currentStep: number;
  step1: S1;
  step2: S2;
  step3: S3;
  step4: S4;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function storage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

interface FileLike {
  documentFileId?: string;
  fileDataUrl?: string;
}

/** Removes file contents that the server already holds; with dropUnsaved, also files the server does not hold. */
function slimFile<T extends FileLike>(file: T | null | undefined, dropUnsaved: boolean): T | null {
  if (!file) return null;
  if (file.documentFileId) return { ...file, fileDataUrl: undefined };
  return dropUnsaved ? null : file;
}

function slimDraft(draft: AdmissionDraft, dropUnsaved: boolean): AdmissionDraft {
  const step2 = (draft.step2 ?? {}) as Record<string, any>;
  const step4 = (draft.step4 ?? {}) as Record<string, any>;
  const documents: FileLike[] = Array.isArray(step4.documents) ? step4.documents : [];
  return {
    ...draft,
    step2: { ...step2, guardianIdDocument: slimFile(step2.guardianIdDocument, dropUnsaved) },
    step4: {
      ...step4,
      documents: documents.map((d) => slimFile(d, dropUnsaved)).filter((d): d is FileLike => d !== null),
    },
  };
}

/** Saves the draft; never throws (storage full or unavailable only means no draft). */
export function saveAdmissionDraft(draft: Omit<AdmissionDraft, 'version' | 'savedAt'>, store: StorageLike | null = storage()): boolean {
  if (!store) return false;
  const full: AdmissionDraft = { ...draft, version: ADMISSION_DRAFT_VERSION, savedAt: new Date().toISOString() };
  for (const dropUnsaved of [false, true]) {
    try {
      store.setItem(ADMISSION_DRAFT_KEY, JSON.stringify(slimDraft(full, dropUnsaved)));
      return true;
    } catch {
      /* quota exceeded: retry without file contents the server does not hold */
    }
  }
  return false;
}

/** The saved draft, or null when there is none, it is from another format version, or it is too old. */
export function loadAdmissionDraft<S1, S2, S3, S4>(
  store: StorageLike | null = storage(),
  now: number = Date.now(),
): AdmissionDraft<S1, S2, S3, S4> | null {
  if (!store) return null;
  try {
    const raw = store.getItem(ADMISSION_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AdmissionDraft<S1, S2, S3, S4>;
    const savedAt = Date.parse(parsed?.savedAt);
    if (
      parsed?.version !== ADMISSION_DRAFT_VERSION ||
      !Number.isFinite(savedAt) ||
      now - savedAt > ADMISSION_DRAFT_MAX_AGE_MS ||
      !parsed.step1 ||
      typeof parsed.step1 !== 'object'
    ) {
      store.removeItem(ADMISSION_DRAFT_KEY);
      return null;
    }
    const step = Number(parsed.currentStep);
    return { ...parsed, currentStep: Number.isInteger(step) && step >= 1 && step <= 5 ? step : 1 };
  } catch {
    return null;
  }
}

export function clearAdmissionDraft(store: StorageLike | null = storage()): void {
  try {
    store?.removeItem(ADMISSION_DRAFT_KEY);
  } catch {
    /* storage unavailable */
  }
}
