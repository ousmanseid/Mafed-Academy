import { Errors } from '@mafed/shared';
import { componentCategory, type AssessmentCategory } from './assessment-structure.js';

/**
 * Mark-entry periods set by the Registrar on the Mark Submission page: one period per assessment type
 * (Test, Assignment, Final) of an examination. Teachers may enter or change marks of an assessment type only
 * while its period is switched on and the current time is between its start and end. Enforced here, on the
 * server, for every path that writes marks.
 */
export interface EntryWindow {
  category: AssessmentCategory;
  opensAt: Date;
  closesAt: Date;
  isActive: boolean;
}

export type EntryWindowState = 'open' | 'not_set' | 'inactive' | 'not_started' | 'ended';

export const CATEGORY_LABEL: Record<AssessmentCategory, string> = {
  test: 'Test',
  assignment: 'Assignment',
  final: 'Final',
};

interface RawQueryable {
  $queryRaw<T = unknown>(query: TemplateStringsArray, ...values: unknown[]): Promise<T>;
}

/** All periods of the given examinations, in one query. */
export async function loadEntryWindows(db: RawQueryable, examinationIds: string[]): Promise<Map<string, Map<AssessmentCategory, EntryWindow>>> {
  const out = new Map<string, Map<AssessmentCategory, EntryWindow>>();
  const ids = [...new Set(examinationIds.filter(Boolean))];
  if (ids.length === 0 || typeof db?.$queryRaw !== 'function') return out;
  const rows = await db.$queryRaw<Array<{ examination_id: string; category: string; opens_at: Date; closes_at: Date; is_active: boolean }>>`
    SELECT examination_id::text AS examination_id, category, opens_at, closes_at, is_active
    FROM assessment_entry_window WHERE examination_id = ANY(${ids}::uuid[])`;
  for (const r of rows ?? []) {
    const cat = r.category as AssessmentCategory;
    if (!out.has(r.examination_id)) out.set(r.examination_id, new Map());
    out.get(r.examination_id)!.set(cat, { category: cat, opensAt: new Date(r.opens_at), closesAt: new Date(r.closes_at), isActive: r.is_active });
  }
  return out;
}

export function windowState(w: EntryWindow | undefined, now = new Date()): EntryWindowState {
  if (!w) return 'not_set';
  if (!w.isActive) return 'inactive';
  if (now < w.opensAt) return 'not_started';
  if (now > w.closesAt) return 'ended';
  return 'open';
}

function fmt(d: Date) {
  return d.toLocaleString('en-GB', { timeZone: 'Africa/Addis_Ababa', dateStyle: 'medium', timeStyle: 'short' });
}

/** Why marks of this assessment type cannot be entered now (null when they can). */
export function closedReason(category: AssessmentCategory, w: EntryWindow | undefined, now = new Date()): string | null {
  const label = CATEGORY_LABEL[category];
  switch (windowState(w, now)) {
    case 'open':
      return null;
    case 'not_set':
      return `${label} mark entry has not been opened by the Registrar.`;
    case 'inactive':
      return `${label} mark entry is switched off by the Registrar.`;
    case 'not_started':
      return `${label} mark entry opens ${fmt(w!.opensAt)}.`;
    case 'ended':
      return `${label} mark entry closed ${fmt(w!.closesAt)}.`;
  }
}

/**
 * The entry-period type of a gradebook column. Legacy "Midterm" columns (older examinations) are mid-semester
 * tests, so they follow the Test period; without this they could never be entered again.
 */
export function entryCategory(componentName: string | null | undefined): AssessmentCategory | null {
  const category = componentCategory(componentName);
  if (category) return category;
  return /mid/i.test(String(componentName ?? '')) ? 'test' : null;
}

/** Throws MARK_ENTRY_CLOSED when marks of the component's assessment type cannot be entered now. */
export function assertComponentOpen(
  componentName: string,
  windows: Map<AssessmentCategory, EntryWindow> | undefined,
  now = new Date(),
) {
  const category = entryCategory(componentName);
  if (!category) {
    throw Errors.conflict(`"${componentName}" is not a Test, Assignment or Final assessment, so it has no mark-entry period.`, 'MARK_ENTRY_CLOSED');
  }
  const reason = closedReason(category, windows?.get(category), now);
  if (reason) throw Errors.conflict(reason, 'MARK_ENTRY_CLOSED');
}

/** Per-type summary for the gradebook and the Mark Submission page. */
export function describeWindows(windows: Map<AssessmentCategory, EntryWindow> | undefined, categories: AssessmentCategory[], now = new Date()) {
  return categories.map((category) => {
    const w = windows?.get(category);
    return {
      category,
      label: CATEGORY_LABEL[category],
      opensAt: w ? w.opensAt.toISOString() : null,
      closesAt: w ? w.closesAt.toISOString() : null,
      isActive: w?.isActive ?? false,
      state: windowState(w, now),
      open: windowState(w, now) === 'open',
      reason: closedReason(category, w, now),
    };
  });
}
