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
