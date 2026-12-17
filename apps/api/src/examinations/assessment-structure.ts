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

/**
 * True when a subject's components follow the marking policy: exactly one Test, one Assignment and one
 * Final Examination (out of 60), totalling 100.
 */
export function followsMarkingPolicy(components: Array<{ name: string; maxScore: unknown }>): boolean {
  if (components.length !== 3) return false;
  const byCategory = new Map<AssessmentCategory, number>();
  for (const c of components) {
    const category = componentCategory(c.name);
    if (!category || byCategory.has(category)) return false;
    byCategory.set(category, Number(c.maxScore));
  }
  if (Math.abs((byCategory.get('final') ?? 0) - FINAL_EXAM_MAX) > 0.001) return false;
  const total = [...byCategory.values()].reduce((s, v) => s + v, 0);
  return Math.abs(total - COURSE_TOTAL_MAX) < 0.001;
}
