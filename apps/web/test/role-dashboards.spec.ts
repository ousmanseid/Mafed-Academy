import { describe, expect, it } from 'vitest';
import { fillMonths, toMinutes } from '../src/components/dashboards/parts';
import { lessonStates, teacherWork } from '../src/components/dashboards/teacher-today';
import { collectedShare } from '../src/components/dashboards/finance-money';
import { directorWork } from '../src/components/dashboards/director-desk';
import { dueIn } from '../src/components/dashboards/student-day';
import { childFacts } from '../src/components/dashboards/parent-children';
import { gradeSectionRows, sheetsBySubject } from '../src/components/dashboards/leadership-desks';
import { applicationStages, hiringSteps, resultsToPublish } from '../src/components/dashboards/office-desks';
import { backupAge, healthLines, termProgress } from '../src/components/dashboards/system-desks';

const day = [
  { startTime: '08:00', endTime: '08:45' },
  { startTime: '08:45', endTime: '09:30' },
  { startTime: '10:00', endTime: '10:45' },
  { startTime: '11:00', endTime: '11:45' },
];

describe('Role dashboards', () => {
  it('marks the lesson that is on now and only one next lesson', () => {
    expect(lessonStates(day, 8 * 60 + 45)).toEqual(['finished', 'now', 'next', 'later']);
    expect(lessonStates(day, 9 * 60 + 40)).toEqual(['finished', 'finished', 'next', 'later']);
    expect(lessonStates(day, 20 * 60)).toEqual(['finished', 'finished', 'finished', 'finished']);
    expect(lessonStates(day, null)).toEqual(['later', 'later', 'later', 'later']);
    expect(toMinutes('')).toBeNull();
  });

  it('asks for no attendance on a day without lessons, and keeps the count when no timetable is published', () => {
    const overview = (weeklyPeriodsCount: number): any => ({
      todaysSchedule: [],
      metrics: { weeklyPeriodsCount, attendanceNotRecorded: 3, totalStudentsCount: 40, pendingGradingCount: 0, marksOutstanding: 1, returnedMarkSubmissions: 1 },
    });
    const attendance = (o: any) => teacherWork(o).find((i) => i.key === 'attendance')!.count;
    expect(attendance(overview(12))).toBe(0);
    expect(attendance(overview(0))).toBe(3);
    expect(teacherWork(overview(12)).find((i) => i.key === 'marks')!.detail).toContain('1 returned');
  });

  it('shows months without payments as zero, also across the new year', () => {
    expect(fillMonths([{ month: '2027-01', amountEtb: 5 }, { month: '2026-10', amountEtb: 2 }])).toEqual([
      { month: '2026-10', amountEtb: 2 },
      { month: '2026-11', amountEtb: 0 },
      { month: '2026-12', amountEtb: 0 },
      { month: '2027-01', amountEtb: 5 },
    ]);
  });

  it('says 100% only when nothing is left to pay', () => {
    expect(collectedShare({ collectedEtb: 9999, outstandingEtb: 1 })).toBe(99);
    expect(collectedShare({ collectedEtb: 10, outstandingEtb: 0 })).toBe(100);
    expect(collectedShare({ collectedEtb: 0, outstandingEtb: 0 })).toBeNull();
  });

  it('keeps an approval it could not read as unknown, never as zero', () => {
    const items = directorWork(null, { marks: null, signatures: 2, documents: null, cases: 0, fees: null, refunds: 1 });
    expect(items.find((i) => i.key === 'documents')!.count).toBeNull();
    expect(items.find((i) => i.key === 'headMarks')!.count).toBeNull();
    expect(items.find((i) => i.key === 'hiring')!.count).toBeNull();
    expect(items.find((i) => i.key === 'cases')!.count).toBe(0);
  });

  it('says how far away a due date is', () => {
    const now = new Date(2026, 11, 30, 15, 0);
    const on = (day: number, hour = 12) => new Date(2026, 11, day, hour).toISOString();
    expect(dueIn(on(28), now)).toEqual({ text: '2 days late', tone: 'late' });
    expect(dueIn(on(30, 9), now).text).toBe('Today');
    expect(dueIn(on(31), now).text).toBe('Tomorrow');
    expect(dueIn('', now).text).toBe('No date');
  });

  it('shows a parent no invented figures and nothing they may not see', () => {
    const ward: any = { averageLabel: 'Average', academicAccess: true, financialAccess: false, cumulativeAverage: null, totalSessions: 0, attendancePct: 0, outstandingBalanceEtb: 900 };
    expect(childFacts(ward).map((f) => f.value)).toEqual(['—', '—', 'Hidden']);
  });

  it('groups only the waiting mark sheets by subject, longest waiting first', () => {
    const b = (id: string, subjectName: string, status: string, submittedAt: string): any => ({ id, subjectName, status, submittedAt });
    const groups = sheetsBySubject([b('1', 'Math', 'Submitted', '2026-12-20'), b('2', 'Physics', 'ReturnedToDeptHead', '2026-12-10'), b('3', 'Math', 'Submitted', '2026-12-15'), b('4', 'Art', 'Published', '2026-12-01')]);
    expect(groups.map((g) => [g.subject, g.sheets.map((s) => s.id)])).toEqual([['Physics', ['2']], ['Math', ['3', '1']]]);
  });

  it('keeps a section without marks or attendance as not known', () => {
    const [a, b] = gradeSectionRows(
      [{ sectionId: 'a', sectionName: '9-A', submissionCount: 4, gradeApprovedCount: 1, averageScore: 71 }, { sectionId: 'b', sectionName: '9-B', submissionCount: 0, gradeApprovedCount: 0, averageScore: 0 }],
      [{ sectionId: 'a', sectionName: '9-A', attendanceRatePercent: 0, alertStudentsCount: 2 }],
      [{ id: 'a', name: '9-A', enrolledCount: 30, capacity: 40 }],
    );
    expect([a!.attendance, a!.average, a!.students]).toEqual([0, 71, 30]);
    expect([b!.attendance, b!.average, b!.students]).toEqual([null, null, null]);
  });

  it('counts office work by step and loses no candidate', () => {
    expect(resultsToPublish({ examinations: [{ sections: [{ readyToPublish: true, published: null }, { readyToPublish: true, published: {} }, { readyToPublish: false, published: null }] }] })).toBe(1);
    const review = applicationStages([{ status: 'UnderReview', submittedAt: '2026-12-02' }, { status: 'Submitted', submittedAt: '2026-12-01' }] as any)[0]!;
    expect(review.rows.map((r) => r.submittedAt)).toEqual(['2026-12-01', '2026-12-02']);
    const stages = { Submitted: 3, OnHold: 1, Hired: 2, Rejected: 4, SomethingNew: 5 };
    const steps = hiringSteps(stages);
    expect(steps.reduce((n, s) => n + s.count, 0)).toBe(15);
    expect(steps.find((s) => s.label === 'Other')!.count).toBe(5);
  });

  it('never calls an unknown system state good', () => {
    const now = new Date('2026-12-30T12:00:00Z').getTime();
    expect(healthLines(null, null, null, now).every((l) => l.ok === null)).toBe(true);
    expect(healthLines(null, 2, undefined, now).some((l) => l.key === 'security')).toBe(false);
    expect(backupAge('2026-12-30T07:00:00Z', now)).toEqual({ ok: true, text: '5 hours ago' });
    expect(backupAge('2026-12-20T12:00:00Z', now).ok).toBe(false);
    expect(backupAge(null, now)).toEqual({ ok: false, text: 'No backup yet' });
    expect(termProgress({ startDate: '2027-02-01', endDate: '2027-06-30' }, now)).toBe(0);
    expect(termProgress({ startDate: '', endDate: '' }, now)).toBe(0);
  });
});
