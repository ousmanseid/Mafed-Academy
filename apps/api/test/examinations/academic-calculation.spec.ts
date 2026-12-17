import { describe, expect, it } from 'vitest';
import {
  competitionRanks,
  completeAverage,
  mean,
  rankCohort,
  weightedCourseTotal,
} from '../../src/examinations/academic-calculation.js';

const STANDARD = [
  { id: 't', name: 'Test', maxScore: 20, weightPercent: 20 },
  { id: 'a', name: 'Assignment', maxScore: 20, weightPercent: 20 },
  { id: 'f', name: 'Final Examination', maxScore: 60, weightPercent: 60 },
];

describe('academic calculation', () => {
  it('course total is Test + Assignment + Final at face value', () => {
    const marks: Record<string, number> = { t: 15, a: 18, f: 47.5 };
    const r = weightedCourseTotal(STANDARD, (id) => marks[id]);
    expect(r.total).toBe(80.5);
    expect(r.missing).toEqual([]);
    expect(r.breakdown.f).toMatchObject({ rawScore: 47.5, maxScore: 60, weight: 60, weightedScore: 47.5 });
  });

  it('a missing component leaves the course without a total (never counted as zero)', () => {
    const r = weightedCourseTotal(STANDARD, (id) => (id === 'f' ? null : 10));
    expect(r.total).toBeNull();
    expect(r.missing).toEqual(['Final Examination']);
  });

  it('semester average needs every registered course', () => {
    expect(completeAverage([80, 70], 3)).toBeNull();
    expect(completeAverage([80, 70, 75], 3)).toBe(75);
    expect(completeAverage([], 0)).toBeNull();
    expect(mean([1, 2])).toBe(1.5);
  });

  it('competition ranking shares ranks on equal averages and skips the next', () => {
    const ranks = competitionRanks(new Map([['a', 90], ['b', 85], ['c', 85], ['d', 70]]));
    expect([...ranks.entries()]).toEqual([['a', 1], ['b', 2], ['c', 2], ['d', 4]]);
  });

  it('students without an average are not ranked', () => {
    const { ranks, rankedCount } = rankCohort(new Map([['a', 60], ['b', null], ['c', 75]]));
    expect(rankedCount).toBe(2);
    expect(ranks.get('c')).toBe(1);
    expect(ranks.has('b')).toBe(false);
  });
});
