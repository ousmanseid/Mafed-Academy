/**
 * The one place MAFED Academy's derived academic values are calculated. Teachers enter component marks only;
 * every total, average and rank shown on any dashboard comes from these functions.
 *
 *   Course total      = Σ (raw mark / component max × component weight)   (Test 20 + Assignment 20 + Final 60)
 *   Semester average  = mean of the course totals, only when every registered course of the semester has one
 *   Yearly average    = mean of the semester values of the semesters the course is registered in
 *   Overall rank      = competition ranking of the semester (or yearly) averages in the cohort: equal averages
 *                       share a rank and the next rank is skipped ("1, 2, 2, 4"). No course ranks.
 */

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function mean(values: number[]): number | null {
  return values.length > 0 ? round2(values.reduce((a, b) => a + b, 0) / values.length) : null;
}

/** Competition ranking ("1, 2, 2, 4"): equal values share a rank. Keys without a value are not ranked. */
export function competitionRanks(values: Map<string, number>): Map<string, number> {
  const sorted = [...values.entries()].sort((a, b) => b[1] - a[1]);
  const ranks = new Map<string, number>();
  sorted.forEach(([key, value], idx) => {
    const prev = idx > 0 ? sorted[idx - 1] : undefined;
    ranks.set(key, prev && Math.abs(prev[1] - value) < 1e-9 ? ranks.get(prev[0])! : idx + 1);
  });
  return ranks;
}

export interface ComponentDefinition {
  id: string;
  name: string;
  maxScore: number | { toString(): string };
  weightPercent: number | { toString(): string };
}

export interface ComponentBreakdownEntry {
  name: string;
  rawScore: number;
  maxScore: number;
  weight: number;
  weightedScore: number;
}

/**
 * A course total from its component marks. `missing` names the components without a mark: a course with a
 * missing component has no total (it is not treated as zero).
 */
export function weightedCourseTotal(
  components: ComponentDefinition[],
  scoreFor: (componentId: string) => number | null | undefined,
): { total: number | null; missing: string[]; breakdown: Record<string, ComponentBreakdownEntry> } {
  let sum = 0;
  const missing: string[] = [];
  const breakdown: Record<string, ComponentBreakdownEntry> = {};
  for (const c of components) {
    const raw = scoreFor(c.id);
    const maxScore = Number(c.maxScore);
    const weight = Number(c.weightPercent);
    const has = raw !== null && raw !== undefined && Number.isFinite(Number(raw));
    if (!has) missing.push(c.name);
    const rawScore = has ? Number(raw) : 0;
    const weighted = maxScore > 0 ? (rawScore / maxScore) * weight : 0;
    sum += weighted;
    breakdown[c.id] = { name: c.name, rawScore, maxScore, weight, weightedScore: round2(weighted) };
  }
  return { total: missing.length === 0 && components.length > 0 ? round2(sum) : null, missing, breakdown };
}

/** Semester average: only a complete semester (a total for every registered course) has one. */
export function completeAverage(courseTotals: Array<number | null | undefined>, registeredCourses: number): number | null {
  if (registeredCourses <= 0) return null;
  const present = courseTotals.filter((v): v is number => v !== null && v !== undefined && Number.isFinite(v));
  if (present.length < registeredCourses) return null;
  return round2(present.reduce((a, b) => a + b, 0) / registeredCourses);
}

/** Rank of every member of a cohort from their averages (members without an average are left unranked). */
export function rankCohort(averages: Map<string, number | null>): { ranks: Map<string, number>; rankedCount: number } {
  const values = new Map<string, number>();
  for (const [k, v] of averages) if (v !== null && v !== undefined) values.set(k, v);
  return { ranks: competitionRanks(values), rankedCount: values.size };
}
