import { describe, expect, it } from 'vitest';
import { assertComponentOpen, closedReason, entryCategory, windowState, type EntryWindow } from '../../src/examinations/assessment-entry-windows.js';

const now = new Date('2026-12-19T09:00:00Z');
const win = (category: EntryWindow['category'], opens: string, closes: string, isActive = true): EntryWindow => ({
  category,
  opensAt: new Date(opens),
  closesAt: new Date(closes),
  isActive,
});

describe('Registrar mark-entry periods (Test / Assignment / Final)', () => {
  it('reports each state of a period', () => {
    expect(windowState(undefined, now)).toBe('not_set');
    expect(windowState(win('test', '2026-12-18T00:00:00Z', '2026-12-20T00:00:00Z'), now)).toBe('open');
    expect(windowState(win('test', '2026-12-18T00:00:00Z', '2026-12-20T00:00:00Z', false), now)).toBe('inactive');
    expect(windowState(win('test', '2026-12-20T00:00:00Z', '2026-12-21T00:00:00Z'), now)).toBe('not_started');
    expect(windowState(win('test', '2026-12-10T00:00:00Z', '2026-12-11T00:00:00Z'), now)).toBe('ended');
  });

  it('explains why a type is closed and returns null while open', () => {
    expect(closedReason('final', undefined, now)).toMatch(/Final.*not been opened/);
    expect(closedReason('assignment', win('assignment', '2026-12-10T00:00:00Z', '2026-12-11T00:00:00Z'), now)).toMatch(/Assignment mark entry closed/);
    expect(closedReason('test', win('test', '2026-12-18T00:00:00Z', '2026-12-20T00:00:00Z'), now)).toBeNull();
  });

  it('maps gradebook columns to their period, legacy Midterm following the Test period', () => {
    expect(entryCategory('Final Examination')).toBe('final');
    expect(entryCategory('FinalExam')).toBe('final');
    expect(entryCategory('Assignment')).toBe('assignment');
    expect(entryCategory('Test')).toBe('test');
    expect(entryCategory('Midterm')).toBe('test');
    expect(entryCategory('Attendance')).toBeNull();
  });

  it('refuses entry for a closed type even when another type is open', () => {
    const windows = new Map([
      ['assignment', win('assignment', '2026-12-18T00:00:00Z', '2026-12-20T00:00:00Z')],
      ['final', win('final', '2026-12-10T00:00:00Z', '2026-12-11T00:00:00Z')],
    ] as const);
    expect(() => assertComponentOpen('Assignment', windows as any, now)).not.toThrow();
    expect(() => assertComponentOpen('Final Examination', windows as any, now)).toThrow(/closed/);
    expect(() => assertComponentOpen('Test', windows as any, now)).toThrow(/not been opened/);
    expect(() => assertComponentOpen('Attendance', windows as any, now)).toThrow(/no mark-entry period/);
  });
});
