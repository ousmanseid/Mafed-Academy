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

export const DEFAULT_PASSING_THRESHOLD = 50;

export type SupplementaryScoreRule = 'REPLACE_ANNUAL' | 'AVERAGE_WITH_ORIGINAL';

export interface SupplementaryPolicyConfig {
  configured: boolean;
  passingMark: number | null;
  maxAttempts: number | null;
  maxFailedSubjectsAllowed: number | null;
  scoreCalculationRule: SupplementaryScoreRule;
  updatedAt?: string | null;
  updatedByUserId?: string | null;
}

export const DEFAULT_SUPPLEMENTARY_POLICY: SupplementaryPolicyConfig = {
  configured: false,
  passingMark: null,
  maxAttempts: null,
  maxFailedSubjectsAllowed: null,
  scoreCalculationRule: 'REPLACE_ANNUAL',
  updatedAt: null,
  updatedByUserId: null,
};

function unwrapConfigValue(v: unknown): unknown {
  return v && typeof v === 'object' && 'value' in (v as Record<string, unknown>)
    ? (v as Record<string, unknown>).value
    : v;
}

/**
 * Unifies passing-mark lookup across `academics.pass_mark` and `PASSING_SCORE_PERCENTAGE`
 * so every service shares one threshold instead of drifting between 50 / stale overrides.
 */
export function resolveEffectivePassMark(
  configs: Array<{ key: string; valueJson: unknown }> | null | undefined,
): number {
  if (!Array.isArray(configs) || configs.length === 0) return DEFAULT_PASSING_THRESHOLD;
  const pick = (k: string) => {
    const row = configs.find((c) => c.key === k);
    if (!row) return null;
    const num = Number(unwrapConfigValue(row.valueJson));
    return Number.isFinite(num) && num > 0 && num <= 100 ? round2(num) : null;
  };
  return pick('PASSING_SCORE_PERCENTAGE') ?? pick('academics.pass_mark') ?? DEFAULT_PASSING_THRESHOLD;
}

export function normalizeSupplementaryPolicy(raw: unknown): SupplementaryPolicyConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
  if (!obj) return { ...DEFAULT_SUPPLEMENTARY_POLICY };
  const configured = obj.configured === true;
  const passingMarkRaw = Number(obj.passingMark);
  const passingMark =
    configured && Number.isFinite(passingMarkRaw) && passingMarkRaw > 0 && passingMarkRaw <= 100
      ? round2(passingMarkRaw)
      : null;
  const maxAttemptsRaw = Number(obj.maxAttempts);
  const maxAttempts =
    configured && Number.isInteger(maxAttemptsRaw) && maxAttemptsRaw >= 1 && maxAttemptsRaw <= 5
      ? maxAttemptsRaw
      : null;
  const maxFailedRaw =
    obj.maxFailedSubjectsAllowed === null || obj.maxFailedSubjectsAllowed === undefined || obj.maxFailedSubjectsAllowed === ''
      ? null
      : Number(obj.maxFailedSubjectsAllowed);
  const maxFailedSubjectsAllowed =
    configured && maxFailedRaw !== null && Number.isInteger(maxFailedRaw) && maxFailedRaw >= 1 && maxFailedRaw <= 20
      ? maxFailedRaw
      : null;
  const rule: SupplementaryScoreRule =
    obj.scoreCalculationRule === 'AVERAGE_WITH_ORIGINAL' ? 'AVERAGE_WITH_ORIGINAL' : 'REPLACE_ANNUAL';

  if (!configured || passingMark === null || maxAttempts === null) {
    return {
      ...DEFAULT_SUPPLEMENTARY_POLICY,
      scoreCalculationRule: rule,
      updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : null,
      updatedByUserId: typeof obj.updatedByUserId === 'string' ? obj.updatedByUserId : null,
    };
  }
  return {
    configured: true,
    passingMark,
    maxAttempts,
    maxFailedSubjectsAllowed,
    scoreCalculationRule: rule,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : null,
    updatedByUserId: typeof obj.updatedByUserId === 'string' ? obj.updatedByUserId : null,
  };
}

export function isMathSubject(
  subject: { subjectId?: string; code?: string | null; name?: string | null },
  explicitIds?: Set<string>,
): boolean {
  if (subject.subjectId && explicitIds?.has(subject.subjectId)) return true;
  const code = String(subject.code ?? '').trim().toUpperCase();
  if (code && /^(?:MATH|MTH)(?:[-_ ]?(?:G?\d+|GEN|CORE|NAT|SOC))?$/.test(code)) return true;
  if (!code) {
    const name = String(subject.name ?? '').trim().toLowerCase();
    return name === 'mathematics' || name === 'maths';
  }
  return false;
}

export function isEnglishSubject(
  subject: { subjectId?: string; code?: string | null; name?: string | null },
  explicitIds?: Set<string>,
): boolean {
  if (subject.subjectId && explicitIds?.has(subject.subjectId)) return true;
  const code = String(subject.code ?? '').trim().toUpperCase();
  if (code && /^ENG(?:[-_ ]?(?:G?\d+|GEN|CORE|NAT|SOC))?$/.test(code)) return true;
  if (!code) {
    const name = String(subject.name ?? '').trim().toLowerCase();
    return name === 'english' || name === 'english language';
  }
  return false;
}

export interface AnnualSubjectEvaluationInput {
  subjectId: string;
  code: string;
  name: string;
  semester1: number | null;
  semester2: number | null;
  semester1Registered: boolean;
  semester2Registered: boolean;
  originS1?: 'mafed' | 'previous_school' | null;
  originS2?: 'mafed' | 'previous_school' | null;
  supplementaryScore?: number | null;
  supplementaryPassed?: boolean | null;
  supplementaryStatus?: string | null;
  effectiveAnnualAverage?: number | null;
}

export interface AnnualSubjectEvaluationDetail {
  subjectId: string;
  code: string;
  name: string;
  semester1: number | null;
  semester2: number | null;
  semester1Registered: boolean;
  semester2Registered: boolean;
  originS1: 'mafed' | 'previous_school' | null;
  originS2: 'mafed' | 'previous_school' | null;
  originalAnnualAverage: number | null;
  effectiveAnnualAverage: number | null;
  passed: boolean | null;
  isMath: boolean;
  isEnglish: boolean;
  supplementaryScore: number | null;
  supplementaryStatus: string | null;
}

export interface AnnualProgressionEvaluation {
  complete: boolean;
  decisionOutcome: 'Pending' | 'Pass' | 'Fail';
  passingThreshold: number;
  mathSubjectId: string | null;
  mathAnnualAverage: number | null;
  mathPassed: boolean | null;
  englishSubjectId: string | null;
  englishAnnualAverage: number | null;
  englishPassed: boolean | null;
  overallAnnualAverage: number | null;
  overallPassed: boolean | null;
  failedSubjects: Array<{
    subjectId: string;
    code: string;
    name: string;
    semester1: number | null;
    semester2: number | null;
    annualAverage: number;
    passMark: number;
  }>;
  blockingReasons: string[];
  details: AnnualSubjectEvaluationDetail[];
}

/**
 * Evaluates Mafed Academy's canonical annual pass/fail decision rule from official published
 * semester results (never treating missing marks as zero and never concluding while incomplete):
 *
 * A student PASSES only when ALL conditions hold:
 *  - Mathematics annual average >= passingThreshold (default 50%)
 *  - Overall annual average across applicable registered subjects >= passingThreshold (default 50%)
 *
 * English is treated like any other registered subject (counted in the overall average when present,
 * not a separate required-pass blocker).
 */
export function evaluateAnnualProgressionRule(params: {
  subjects: AnnualSubjectEvaluationInput[];
  passingThreshold?: number;
  gradeNumber?: number | null;
  mathSubjectIds?: Set<string>;
  englishSubjectIds?: Set<string>;
  requireCoreSubjects?: boolean;
}): AnnualProgressionEvaluation {
  const passMark = Number.isFinite(params.passingThreshold) && (params.passingThreshold ?? 0) > 0
    ? round2(params.passingThreshold!)
    : DEFAULT_PASSING_THRESHOLD;
  const requireCore = params.requireCoreSubjects ?? (params.gradeNumber === undefined || params.gradeNumber === null || (params.gradeNumber >= 9 && params.gradeNumber <= 12));

  const blockingReasons: string[] = [];
  if (params.subjects.length === 0) {
    blockingReasons.push('No registered courses or official results exist for this academic year.');
    return {
      complete: false,
      decisionOutcome: 'Pending',
      passingThreshold: passMark,
      mathSubjectId: null,
      mathAnnualAverage: null,
      mathPassed: null,
      englishSubjectId: null,
      englishAnnualAverage: null,
      englishPassed: null,
      overallAnnualAverage: null,
      overallPassed: null,
      failedSubjects: [],
      blockingReasons,
      details: [],
    };
  }

  const details: AnnualSubjectEvaluationDetail[] = [];
  for (const s of params.subjects) {
    const isMath = isMathSubject(s, params.mathSubjectIds);
    const isEng = isEnglishSubject(s, params.englishSubjectIds);
    const needed: number[] = [];
    if (s.semester1Registered) {
      if (s.semester1 === null || s.semester1 === undefined || !Number.isFinite(s.semester1)) {
        blockingReasons.push(`${s.name} — Semester 1 official result missing`);
      } else {
        needed.push(s.semester1);
      }
    }
    if (s.semester2Registered) {
      if (s.semester2 === null || s.semester2 === undefined || !Number.isFinite(s.semester2)) {
        blockingReasons.push(`${s.name} — Semester 2 official result missing`);
      } else {
        needed.push(s.semester2);
      }
    }
    if (!s.semester1Registered && !s.semester2Registered) {
      blockingReasons.push(`${s.name} — no active semester registration`);
    }

    const completeSubject =
      (s.semester1Registered || s.semester2Registered) &&
      (!s.semester1Registered || (s.semester1 !== null && Number.isFinite(s.semester1))) &&
      (!s.semester2Registered || (s.semester2 !== null && Number.isFinite(s.semester2)));

    const originalAnnual = completeSubject && needed.length > 0 ? round2(mean(needed)!) : null;
    const effectiveAnnual =
      completeSubject && s.effectiveAnnualAverage !== undefined && s.effectiveAnnualAverage !== null
        ? round2(s.effectiveAnnualAverage)
        : originalAnnual;

    details.push({
      subjectId: s.subjectId,
      code: s.code,
      name: s.name,
      semester1: s.semester1,
      semester2: s.semester2,
      semester1Registered: s.semester1Registered,
      semester2Registered: s.semester2Registered,
      originS1: s.originS1 ?? null,
      originS2: s.originS2 ?? null,
      originalAnnualAverage: originalAnnual,
      effectiveAnnualAverage: effectiveAnnual,
      passed: effectiveAnnual !== null ? effectiveAnnual >= passMark : null,
      isMath,
      isEnglish: isEng,
      supplementaryScore: s.supplementaryScore ?? null,
      supplementaryStatus: s.supplementaryStatus ?? null,
    });
  }

  const mathRows = details.filter((d) => d.isMath);
  const engRows = details.filter((d) => d.isEnglish);
  if (requireCore && mathRows.length === 0) {
    blockingReasons.push('Mathematics curriculum mapping or official results missing for this grade.');
  }

  const complete = blockingReasons.length === 0 && details.every((d) => d.effectiveAnnualAverage !== null);
  if (!complete) {
    return {
      complete: false,
      decisionOutcome: 'Pending',
      passingThreshold: passMark,
      mathSubjectId: mathRows[0]?.subjectId ?? null,
      mathAnnualAverage: mathRows[0]?.effectiveAnnualAverage ?? null,
      mathPassed: null,
      englishSubjectId: engRows[0]?.subjectId ?? null,
      englishAnnualAverage: engRows[0]?.effectiveAnnualAverage ?? null,
      englishPassed: null,
      overallAnnualAverage: null,
      overallPassed: null,
      failedSubjects: [],
      blockingReasons,
      details,
    };
  }

  const mathAvg = mathRows.length > 0 ? round2(mean(mathRows.map((d) => d.effectiveAnnualAverage!))!) : null;
  const engAvg = engRows.length > 0 ? round2(mean(engRows.map((d) => d.effectiveAnnualAverage!))!) : null;
  const overallAvg = round2(mean(details.map((d) => d.effectiveAnnualAverage!))!);

  const mathPassed = mathRows.length > 0 ? mathAvg! >= passMark : !requireCore;
  const englishPassed = engRows.length > 0 ? engAvg! >= passMark : null;
  const overallPassed = overallAvg >= passMark;

  const failedSubjects = details
    .filter((d) => d.effectiveAnnualAverage! < passMark)
    .map((d) => ({
      subjectId: d.subjectId,
      code: d.code,
      name: d.name,
      semester1: d.semester1,
      semester2: d.semester2,
      annualAverage: d.effectiveAnnualAverage!,
      passMark,
    }));

  return {
    complete: true,
    decisionOutcome: mathPassed && overallPassed ? 'Pass' : 'Fail',
    passingThreshold: passMark,
    mathSubjectId: mathRows[0]?.subjectId ?? null,
    mathAnnualAverage: mathAvg,
    mathPassed: mathRows.length > 0 ? mathPassed : null,
    englishSubjectId: engRows[0]?.subjectId ?? null,
    englishAnnualAverage: engAvg,
    englishPassed,
    overallAnnualAverage: overallAvg,
    overallPassed,
    failedSubjects,
    blockingReasons: [],
    details,
  };
}
