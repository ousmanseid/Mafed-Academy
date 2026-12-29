import { describe, it, expect, vi, afterEach } from 'vitest';
import { TeacherOpsService } from '../../src/academic-ops/teacher-ops.service.js';

describe('the term of a new assignment', () => {
  afterEach(() => { vi.useRealTimers(); });
  const terms = [
    { name: 'Semester 1', startDate: new Date('2026-09-01'), endDate: new Date('2027-01-31') },
    { name: 'Semester 2', startDate: new Date('2027-02-01'), endDate: new Date('2027-07-31') },
  ];
  it.each([
    ['2026-12-29T09:00:00Z', 'Semester 1'],
    ['2027-01-31T20:00:00Z', 'Semester 1'], // still the last day in Addis Ababa
    ['2027-01-31T21:30:00Z', 'Semester 2'], // already 1 February there
    ['2027-08-20T09:00:00Z', 'Semester 1'], // between terms
  ])('at %s is %s', async (now, name) => {
    vi.useFakeTimers({ now: new Date(now) });
    const service = new TeacherOpsService({ term: { findMany: async () => terms } } as any, {} as any, {} as any);
    expect((await (service as any).termForNewWork('y')).name).toBe(name);
  });
});
