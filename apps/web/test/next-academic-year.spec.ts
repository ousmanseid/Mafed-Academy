import { describe, expect, it } from 'vitest';
import { nextAcademicYear } from '../src/lib/next-academic-year';

describe('the academic year suggested by the create form', () => {
  it('follows the last year, whatever order the years come in', () => {
    const years = [
      { startDate: '2027-09-01T00:00:00.000Z', endDate: '2028-06-30T00:00:00.000Z' },
      { startDate: '2028-09-01T00:00:00.000Z', endDate: '2029-06-30T00:00:00.000Z' },
      { startDate: '2026-08-31T00:00:00.000Z', endDate: '2027-07-29T00:00:00.000Z' },
    ];
    expect(nextAcademicYear(years)).toEqual({ code: '2029-2030', name: '2029/2030 Academic Year', start: '2029-09-01', end: '2030-06-30' });
  });
  it('handles a leap day and an empty school', () => {
    expect(nextAcademicYear([{ startDate: '2027-09-01', endDate: '2028-02-29' }]).end).toBe('2029-02-28');
    expect(nextAcademicYear([], new Date(2026, 5, 1))).toMatchObject({ code: '2026-2027', start: '2026-09-01' });
  });
});
