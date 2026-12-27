/**
 * The one place MAFED Academy's derived academic values are calculated. Teachers enter component marks only;
 * every total, average and rank shown on any dashboard comes from these functions.
 *
 *   Course total      = Σ (raw mark / component max × component weight)   (Test 20 + Assignment 20 + Final 60)
 *   Semester average  = mean of the course totals, only when every registered course of the semester has one
 *   Annual average    = per course, the mean of its Semester 1 and Semester 2 values; overall, the mean of the course
 *                       averages. A student who joined for Semester 2 has the previous school's Semester 1 marks in it
 *                       (as percentages; the marks themselves are never changed). Semester 2 alone is never shown as
 *                       the annual average: without the previous school's marks there is none yet.
 *   Promotion         = Mathematics annual average above 50 AND overall annual average above 50. Nothing else.
 *   Overall rank      = competition ranking of the semester (or yearly) averages in the cohort: equal averages
 *                       share a rank and the next rank is skipped ("1, 2, 2, 4"). No course ranks.
 */

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function mean(values: number[]): number | null {
  return values.length > 0 ? round2(values.reduce((a, b) => a + b, 0) / values.length) : null;
}

export type ResultOrigin = 'mafed' | 'previous_school' | null | undefined;

export interface AnnualCourseSemester {
  registered: boolean;
  value: number | null | undefined;
  origin: ResultOrigin;
}

/** A course's annual average from its semesters. */
export interface AnnualCourseResult {
  /** False for a course taken only at the previous school: kept as history, not part of the annual result here. */
  counts: boolean;
  average: number | null;
  missing: Array<'Semester 1' | 'Semester 2'>;
}

const hasValue = (v: number | null | undefined): v is number => v !== null && v !== undefined && Number.isFinite(v);

/**
 * The annual averages of all courses of one student's year, used by the results tables and by the promotion decision.
 *
 * `joinedInSemester2`: Semester 1 was studied elsewhere. Until the previous school's marks are entered there is no
 * annual average (`awaitingPreviousSchool`), and Mathematics always needs its own Semester 1 mark. Another course the
 * previous school did not teach is averaged on the semester it was taken in.
 */
export function annualCourseResults(
  courses: Array<{ semester1: AnnualCourseSemester; semester2: AnnualCourseSemester; isMath: boolean }>,
  joinedInSemester2: boolean,
): { courses: AnnualCourseResult[]; awaitingPreviousSchool: boolean } {
  const awaitingPreviousSchool = joinedInSemester2 && !courses.some((c) => hasValue(c.semester1.value));
  return {
    awaitingPreviousSchool,
    courses: courses.map(({ semester1: s1, semester2: s2, isMath }) => {
      const counts = [s1, s2].some((x) => x.registered && x.origin !== 'previous_school');
      const needsS1 = s1.registered || (joinedInSemester2 && (awaitingPreviousSchool || isMath));
      const missing: AnnualCourseResult['missing'] = [];
      if (needsS1 && !hasValue(s1.value)) missing.push('Semester 1');
      if (s2.registered && !hasValue(s2.value)) missing.push('Semester 2');
      const values = [needsS1 ? s1.value : null, s2.registered ? s2.value : null].filter(hasValue);
      return { counts, missing, average: counts && missing.length === 0 ? mean(values) : null };
    }),
  };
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

/**
 * The official promotion rule: Mathematics and the overall annual average must each be ABOVE this value (50 itself is
 * not enough). Fixed by the school, so the configurable subject pass mark does not change it.
 */
export const PROMOTION_THRESHOLD = 50;

export const isAbovePromotionThreshold = (average: number): boolean => round2(average) > PROMOTION_THRESHOLD;

/** Stored with every decision, so that decisions made under an earlier rule are found and evaluated again. */
export const PROMOTION_RULE_VERSION = 2;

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
  supplementaryScore: number | null;
  supplementaryStatus: string | null;
  /** Taken only at the previous school: shown as history, left out of averages and of the promotion decision. */
  historicalOnly?: boolean;
  ruleVersion: number;
}

export interface AnnualProgressionEvaluation {
  complete: boolean;
  decisionOutcome: 'Pending' | 'Pass' | 'Fail';
  passingThreshold: number;
  mathSubjectId: string | null;
  mathAnnualAverage: number | null;
  mathPassed: boolean | null;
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
 * The annual promotion decision from official published results. A student is promoted only when BOTH hold:
 *  - Mathematics annual average above 50
 *  - overall annual average above 50
 * No other subject is a condition. Missing marks are never zero: an incomplete year stays Pending.
 * `subjectPassMark` only names the weak subjects (`passed`, `failedSubjects`); it does not decide promotion.
 */
export function evaluateAnnualProgressionRule(params: {
  subjects: AnnualSubjectEvaluationInput[];
  subjectPassMark?: number;
  joinedInSemester2?: boolean;
  gradeNumber?: number | null;
  mathSubjectIds?: Set<string>;
  requireCoreSubjects?: boolean;
}): AnnualProgressionEvaluation {
  const passMark = Number.isFinite(params.subjectPassMark) && (params.subjectPassMark ?? 0) > 0
    ? round2(params.subjectPassMark!)
    : DEFAULT_PASSING_THRESHOLD;
  const requireMath = params.requireCoreSubjects ?? (params.gradeNumber === undefined || params.gradeNumber === null || (params.gradeNumber >= 9 && params.gradeNumber <= 12));

  const blockingReasons: string[] = [];
  if (params.subjects.length === 0) {
    blockingReasons.push('No registered courses or official results exist for this academic year.');
  }

  const mathFlags = params.subjects.map((s) => isMathSubject(s, params.mathSubjectIds));
  const annual = annualCourseResults(
    params.subjects.map((s, i) => ({
      semester1: { registered: s.semester1Registered, value: s.semester1, origin: s.originS1 },
      semester2: { registered: s.semester2Registered, value: s.semester2, origin: s.originS2 },
      isMath: mathFlags[i]!,
    })),
    params.joinedInSemester2 ?? false,
  );
  if (params.subjects.length > 0 && annual.awaitingPreviousSchool) {
    blockingReasons.push('Semester 1 marks from the previous school are not entered yet.');
  }

  const details = params.subjects.map((s, i): AnnualSubjectEvaluationDetail => {
    const result = annual.courses[i]!;
    const isMath = mathFlags[i]!;
    if (!s.semester1Registered && !s.semester2Registered) {
      blockingReasons.push(`${s.name} — no active semester registration`);
    } else if (result.counts) {
      for (const semester of result.missing) {
        if (semester === 'Semester 1' && annual.awaitingPreviousSchool) continue; // said once above
        blockingReasons.push(`${s.name} — ${semester} official result missing`);
      }
    }
    const effective =
      result.average !== null && s.effectiveAnnualAverage !== undefined && s.effectiveAnnualAverage !== null
        ? round2(s.effectiveAnnualAverage)
        : result.average;
    return {
      subjectId: s.subjectId,
      code: s.code,
      name: s.name,
      semester1: s.semester1,
      semester2: s.semester2,
      semester1Registered: s.semester1Registered,
      semester2Registered: s.semester2Registered,
      originS1: s.originS1 ?? null,
      originS2: s.originS2 ?? null,
      originalAnnualAverage: result.average,
      effectiveAnnualAverage: effective,
      passed: effective === null ? null : isMath ? isAbovePromotionThreshold(effective) : effective >= passMark,
      isMath,
      supplementaryScore: s.supplementaryScore ?? null,
      supplementaryStatus: s.supplementaryStatus ?? null,
      historicalOnly: (s.semester1Registered || s.semester2Registered) && !result.counts,
      ruleVersion: PROMOTION_RULE_VERSION,
    };
  });

  const counted = details.filter((d) => !d.historicalOnly);
  const mathRows = counted.filter((d) => d.isMath);
  if (params.subjects.length > 0 && counted.length === 0) {
    blockingReasons.push('No Mafed Academy results exist for this academic year yet.');
  }
  if (params.subjects.length > 0 && requireMath && mathRows.length === 0) {
    blockingReasons.push('Mathematics curriculum mapping or official results missing for this grade.');
  }

  const mathValues = mathRows.map((d) => d.effectiveAnnualAverage);
  const mathAvg = mathValues.every((v): v is number => v !== null) ? mean(mathValues) : null;
  const complete = blockingReasons.length === 0 && counted.every((d) => d.effectiveAnnualAverage !== null);
  if (!complete) {
    return {
      complete: false,
      decisionOutcome: 'Pending',
      passingThreshold: PROMOTION_THRESHOLD,
      mathSubjectId: mathRows[0]?.subjectId ?? null,
      mathAnnualAverage: mathAvg,
      mathPassed: null,
      overallAnnualAverage: null,
      overallPassed: null,
      failedSubjects: [],
      blockingReasons,
      details,
    };
  }

  const overallAvg = mean(counted.map((d) => d.effectiveAnnualAverage!))!;
  const mathPassed = mathAvg === null ? null : isAbovePromotionThreshold(mathAvg);
  const overallPassed = isAbovePromotionThreshold(overallAvg);

  return {
    complete: true,
    decisionOutcome: mathPassed !== false && overallPassed ? 'Pass' : 'Fail',
    passingThreshold: PROMOTION_THRESHOLD,
    mathSubjectId: mathRows[0]?.subjectId ?? null,
    mathAnnualAverage: mathAvg,
    mathPassed,
    overallAnnualAverage: overallAvg,
    overallPassed,
    failedSubjects: counted
      .filter((d) => d.passed === false)
      .map((d) => ({
        subjectId: d.subjectId,
        code: d.code,
        name: d.name,
        semester1: d.semester1,
        semester2: d.semester2,
        annualAverage: d.effectiveAnnualAverage!,
        passMark: d.isMath ? PROMOTION_THRESHOLD : passMark,
      })),
    blockingReasons: [],
    details,
  };
}

/**
 * The promotion outcome of a year recorded as two report cards, by the same rule. Null while the rule cannot decide.
 * `fromPreviousSchool` names the semesters that were completed elsewhere.
 */
export function reportCardPromotion(
  semester1Subjects: unknown,
  semester2Subjects: unknown,
  fromPreviousSchool: { semester1: boolean; semester2: boolean },
): 'Promoted' | 'Not promoted' | null {
  const rows = new Map<string, AnnualSubjectEvaluationInput>();
  const add = (subjects: unknown, field: 'semester1' | 'semester2') => {
    for (const s of Array.isArray(subjects) ? (subjects as Array<Record<string, any>>) : []) {
      const id = String(s?.subjectId || s?.subjectCode || s?.subjectName || '').trim();
      const score = s?.score === null || s?.score === undefined || s?.score === '' ? NaN : Number(s.score);
      if (!id) continue;
      const max = Number(s.maxMarks || 100);
      const row = rows.get(id) ?? {
        subjectId: id, code: String(s.subjectCode || ''), name: String(s.subjectName || ''),
        semester1: null, semester2: null, semester1Registered: false, semester2Registered: false,
      };
      row[field] = Number.isFinite(score) && max > 0 ? round2((score / max) * 100) : null;
      if (field === 'semester1') {
        row.semester1Registered = true;
        row.originS1 = fromPreviousSchool.semester1 ? 'previous_school' : 'mafed';
      } else {
        row.semester2Registered = true;
        row.originS2 = fromPreviousSchool.semester2 ? 'previous_school' : 'mafed';
      }
      rows.set(id, row);
    }
  };
  add(semester1Subjects, 'semester1');
  add(semester2Subjects, 'semester2');
  const { decisionOutcome } = evaluateAnnualProgressionRule({ subjects: [...rows.values()], joinedInSemester2: fromPreviousSchool.semester1 });
  return decisionOutcome === 'Pass' ? 'Promoted' : decisionOutcome === 'Fail' ? 'Not promoted' : null;
}
