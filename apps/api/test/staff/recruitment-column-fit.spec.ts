import { describe, expect, it } from 'vitest';
import {
  deriveJobTitleFromVacancy,
  fitColumnText,
  EMPLOYEE_JOB_TITLE_MAX,
} from '../../src/staff/recruitment-helpers.js';

describe('recruitment → employee column fitting', () => {
  it('keeps values that fit, collapsing whitespace', () => {
    expect(fitColumnText('  Physics   Teacher ', 100)).toBe('Physics Teacher');
    expect(fitColumnText(null, 10)).toBe('');
  });

  it('cuts long values at a word boundary within the limit', () => {
    const out = fitColumnText('alpha beta gamma delta epsilon', 18);
    expect(out).toBe('alpha beta gamma');
    expect(fitColumnText('x'.repeat(50), 20)).toHaveLength(20);
  });

  it('derives a job title from a pasted announcement-style vacancy title', () => {
    const title =
      'Vacancy Announcement: Senior Physics Teacher  Position: Senior Physics Teacher Employment Type: Full-Time';
    expect(title.length).toBeGreaterThan(EMPLOYEE_JOB_TITLE_MAX);
    expect(deriveJobTitleFromVacancy(title)).toBe('Senior Physics Teacher');
    expect(deriveJobTitleFromVacancy('Physics Teacher')).toBe('Physics Teacher');
    const long = 'Teacher of '.repeat(15);
    const derived = deriveJobTitleFromVacancy(long);
    expect(derived.length).toBeLessThanOrEqual(EMPLOYEE_JOB_TITLE_MAX);
    expect(derived).not.toMatch(/[\s:;,.-]$/);
  });
});
