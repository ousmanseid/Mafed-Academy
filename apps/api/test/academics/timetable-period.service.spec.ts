import { describe, expect, it, beforeEach } from 'vitest';
import { TimetablePeriodService } from '../../src/academics/timetable-period.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('TimetablePeriodService (MOD-04, BR-004)', () => {
  let service: TimetablePeriodService;

  beforeEach(() => {
    service = new TimetablePeriodService();
  });

  it('retrieves standard period slots including break slots', () => {
    const periods = service.getStandardPeriods();
    expect(periods.length).toBeGreaterThanOrEqual(8);
    expect(periods.some((p) => p.isBreak)).toBe(true);
  });

  it('filters out break periods when requesting teaching periods', () => {
    const teachingPeriods = service.getTeachingPeriods();
    expect(teachingPeriods.every((p) => !p.isBreak)).toBe(true);
  });

  it('retrieves period definition by period number', () => {
    const p1 = service.getPeriodByNumber(1);
    expect(p1.periodNo).toBe(1);
    expect(p1.startTime).toBe('08:30');
    expect(p1.endTime).toBe('09:15');
  });

  it('throws not found for invalid period number', () => {
    expect(() => service.getPeriodByNumber(99)).toThrow(SmisDomainError);
  });

  it('validates start time precedes end time', () => {
    expect(() => service.validatePeriodTiming('08:30', '09:15')).not.toThrow();
    expect(() => service.validatePeriodTiming('10:00', '09:00')).toThrow(SmisDomainError);
    expect(() => service.validatePeriodTiming('09:00', '09:00')).toThrow(SmisDomainError);
  });
});
