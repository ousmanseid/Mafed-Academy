/**
 * MAFED Academy marking policy: every course is assessed with exactly three components.
 *
 *   Test + Assignment + Final Examination (out of 60) = course total (out of 100)
 *
 * Marks count at face value: a component's weight equals its maximum mark, so the weighted total
 * computed at submission (sum of rawScore / maxScore * weight) is exactly Test + Assignment + Final.
 */
export type AssessmentCategory = 'test' | 'assignment' | 'final';

export const ASSESSMENT_COMPONENTS: ReadonlyArray<{ category: AssessmentCategory; name: string }> = [
  { category: 'test', name: 'Test' },
  { category: 'assignment', name: 'Assignment' },
  { category: 'final', name: 'Final Examination' },
];

export const FINAL_EXAM_MAX = 60;
export const COURSE_TOTAL_MAX = 100;

/** Which of the three components a stored component name belongs to (null = not part of the policy). */
export function componentCategory(name: string | null | undefined): AssessmentCategory | null {
  const n = String(name ?? '').toLowerCase().replace(/[\s_-]+/g, '');
  if (!n) return null;
  if (n.includes('final')) return 'final';
  if (n.includes('assign') || n.includes('project') || n.includes('homework')) return 'assignment';
  if (n.includes('test') || n.includes('quiz')) return 'test';
  return null;
}

/** Canonical display name for a submitted component name, or null when it is not one of the three. */
export function canonicalComponentName(name: string | null | undefined): string | null {
  const category = componentCategory(name);
  return category ? ASSESSMENT_COMPONENTS.find((c) => c.category === category)!.name : null;
}

/** Order the three components are shown and entered in: Test, Assignment, Final Examination. */
export function componentOrder(name: string | null | undefined): number {
  const category = componentCategory(name);
  return category === 'test' ? 0 : category === 'assignment' ? 1 : category === 'final' ? 2 : 3;
}

/** The full, established set: Test + Assignment + Final Examination (out of 60) = 100. */
export const DEFAULT_ASSESSMENTS: ReadonlyArray<AssessmentCategory> = ['test', 'assignment', 'final'];

/**
 * The assessments an examination uses, from its stored configuration ("test,assignment,final"). Anything
 * unreadable falls back to the full established set.
 */
export function examAssessments(config: string | null | undefined): AssessmentCategory[] {
  const parsed = String(config ?? '')
    .split(',')
    .map((v) => v.trim().toLowerCase())
    .filter((v): v is AssessmentCategory => v === 'test' || v === 'assignment' || v === 'final');
  const unique = DEFAULT_ASSESSMENTS.filter((c) => parsed.includes(c));
  return unique.length > 0 ? unique : [...DEFAULT_ASSESSMENTS];
}

/** Validates a requested set; returns it in canonical order or throws a readable message. */
export function normaliseAssessmentSet(values: unknown): AssessmentCategory[] {
  const list = Array.isArray(values) ? values : String(values ?? '').split(',');
  const cats = DEFAULT_ASSESSMENTS.filter((c) => list.map((v) => String(v).trim().toLowerCase()).includes(c));
  if (cats.length === 0) throw new Error('Choose at least one assessment: Test, Assignment or Final Examination.');
  return cats;
}

/**
 * The maximum marks of each assessment in a set. The course total is always 100 so averages and ranks stay
 * comparable: with the Final Examination and other assessments, the Final is 60 (the established rule) and the
 * others share 40; without a Final, Test and Assignment share 100; a single assessment is out of 100.
 */
export function assessmentShares(active: ReadonlyArray<AssessmentCategory>): { finalMax: number; sharedMax: number } {
  const hasFinal = active.includes('final');
  const others = active.filter((c) => c !== 'final').length;
  if (hasFinal && others === 0) return { finalMax: COURSE_TOTAL_MAX, sharedMax: 0 };
  if (hasFinal) return { finalMax: FINAL_EXAM_MAX, sharedMax: COURSE_TOTAL_MAX - FINAL_EXAM_MAX };
  return { finalMax: 0, sharedMax: COURSE_TOTAL_MAX };
}

/**
 * True when a subject's components follow the marking policy for the examination's assessments: exactly one
 * component per configured assessment, the Final at its share, totalling 100. Without a configuration this is
 * the established Test + Assignment + Final Examination (out of 60) = 100.
 */
export function followsMarkingPolicy(
  components: Array<{ name: string; maxScore: unknown }>,
  active: ReadonlyArray<AssessmentCategory> = DEFAULT_ASSESSMENTS,
): boolean {
  if (components.length !== active.length) return false;
  const byCategory = new Map<AssessmentCategory, number>();
  for (const c of components) {
    const category = componentCategory(c.name);
    if (!category || byCategory.has(category) || !active.includes(category)) return false;
    byCategory.set(category, Number(c.maxScore));
  }
  const { finalMax } = assessmentShares(active);
  if (active.includes('final') && Math.abs((byCategory.get('final') ?? 0) - finalMax) > 0.001) return false;
  const total = [...byCategory.values()].reduce((s, v) => s + v, 0);
  return Math.abs(total - COURSE_TOTAL_MAX) < 0.001;
}

/**
 * The components a course gets for an examination's assessments. `testMax` splits the shared marks between
 * Test and Assignment when both are used (default: an even split).
 */
export function presetComponents(
  active: ReadonlyArray<AssessmentCategory>,
  testMax?: number,
): Array<{ category: AssessmentCategory; name: string; maxScore: number }> {
  const { finalMax, sharedMax } = assessmentShares(active);
  const nonFinal = active.filter((c) => c !== 'final');
  const split =
    nonFinal.length === 2
      ? Number.isFinite(testMax) && testMax! > 0 && testMax! < sharedMax
        ? testMax!
        : sharedMax / 2
      : sharedMax;
  return ASSESSMENT_COMPONENTS.filter((c) => active.includes(c.category)).map((c) => ({
    category: c.category,
    name: c.name,
    maxScore: c.category === 'final' ? finalMax : c.category === 'test' || nonFinal.length === 1 ? split : sharedMax - split,
  }));
}
