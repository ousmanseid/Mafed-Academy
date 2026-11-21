import { describe, it, expect } from 'vitest';
import {
  INITIAL_STUDENT_PROFILE,
  INITIAL_TIMETABLE,
  INITIAL_ATTENDANCE_RECORDS,
  INITIAL_ASSIGNMENTS,
  INITIAL_EXAMINATIONS,
  INITIAL_PUBLISHED_RESULTS,
  INITIAL_MONTHLY_OBLIGATIONS,
  INITIAL_PAYMENT_TRANSACTIONS,
  INITIAL_STUDENT_ANNOUNCEMENTS,
  INITIAL_STUDENT_NOTIFICATIONS,
  INITIAL_SERVICE_REQUESTS,
} from '../src/lib/student-data';
import { STUDENT_NAV_ITEMS } from '../src/components/layout/authenticated-layout';

describe('ACT-11: Student Actor Specification & Data Integrity', () => {
  it('defines the official 12 dedicated student navigation items', () => {
    expect(STUDENT_NAV_ITEMS).toHaveLength(12);

    const labels = STUDENT_NAV_ITEMS.map((item) => item.label);
    expect(labels).toContain('Dashboard');
    expect(labels).toContain('My Profile');
    expect(labels).toContain('Timetable');
    expect(labels).toContain('Attendance');
    expect(labels).toContain('Assignments');
    expect(labels).toContain('Examinations');
    expect(labels).toContain('Results');
    expect(labels).toContain('Fees & Payments');
    expect(labels).toContain('Announcements');
    expect(labels).toContain('Notifications');
    expect(labels).toContain('Requests & Complaints');
    expect(labels).toContain('Keleme Help');

    // All routes must point under /student
    STUDENT_NAV_ITEMS.forEach((item) => {
      expect(item.href).toMatch(/^\/student(\/|$)/);
    });
  });

  it('verifies Kaleb Fikru Alemu permanent identity metadata (IC-01)', () => {
    expect(INITIAL_STUDENT_PROFILE.studentIdNumber).toBe('STD-2026-0042');
    expect(INITIAL_STUDENT_PROFILE.fullName).toBe('Kaleb Fikru Alemu');
    expect(INITIAL_STUDENT_PROFILE.grade).toBe('Grade 11');
    expect(INITIAL_STUDENT_PROFILE.section).toBe('Section 11-A');
    expect(INITIAL_STUDENT_PROFILE.stream).toBe('Natural Science STEM Stream');
    expect(INITIAL_STUDENT_PROFILE.campus).toBe('Bole Bulbula Campus (HQ)');
    expect(INITIAL_STUDENT_PROFILE.cardSerial).toBe('MAF-2026-0042');
    expect(INITIAL_STUDENT_PROFILE.enrollmentStatus).toBe('Active');
  });

  it('verifies 5-day 7-period weekly timetable structure', () => {
    expect(INITIAL_TIMETABLE.length).toBeGreaterThanOrEqual(25);
    const days = new Set(INITIAL_TIMETABLE.map((t) => t.dayOfWeek));
    expect(days.has('Monday')).toBe(true);
    expect(days.has('Wednesday')).toBe(true);
    expect(days.has('Friday')).toBe(true);

    const labPeriods = INITIAL_TIMETABLE.filter((t) => t.isLab);
    expect(labPeriods.length).toBeGreaterThan(0);
  });

  it('calculates verified attendance rate from session history (FR-011)', () => {
    const total = INITIAL_ATTENDANCE_RECORDS.length;
    const present = INITIAL_ATTENDANCE_RECORDS.filter((r) => r.status === 'Present').length;
    const rate = (present / total) * 100;

    expect(total).toBe(14);
    expect(present).toBe(12);
    expect(rate).toBeGreaterThanOrEqual(85); // MoE compliant for exam entry (> 85%)
  });

  it('verifies continuous assessment deliverables and submission tracking (FR-012, FR-013)', () => {
    expect(INITIAL_ASSIGNMENTS.length).toBe(5);

    const pending = INITIAL_ASSIGNMENTS.filter((a) => !a.submission);
    const graded = INITIAL_ASSIGNMENTS.filter((a) => a.submission?.status === 'Graded');

    expect(pending.length).toBe(3);
    expect(graded.length).toBe(2);

    // Verify grading score doesn't exceed max score
    graded.forEach((g) => {
      expect(g.submission!.score!).toBeLessThanOrEqual(g.maxScore);
      expect(g.submission!.teacherFeedback).toBeDefined();
    });
  });

  it('verifies official dual-certified results and credit points calculation (MOD-09, IC-05)', () => {
    expect(INITIAL_PUBLISHED_RESULTS.length).toBe(7);

    const totalCredits = INITIAL_PUBLISHED_RESULTS.reduce((sum, r) => sum + r.credits, 0);
    const totalWeightedPoints = INITIAL_PUBLISHED_RESULTS.reduce(
      (sum, r) => sum + r.gpaPoint * r.credits,
      0
    );
    const computedGpa = (totalWeightedPoints / totalCredits).toFixed(2);

    expect(totalCredits).toBe(25);
    expect(Number(computedGpa)).toBeGreaterThanOrEqual(3.8);

    // All marks are published and dual-verified
    INITIAL_PUBLISHED_RESULTS.forEach((res) => {
      expect(res.status).toBe('Published');
      expect(res.assignmentScore).toBeDefined();
      expect(res.midtermScore).toBeDefined();
      expect(res.finalExamScore).toBeDefined();
      expect(res.totalScore).toBe(
        res.assignmentScore + res.midtermScore + res.finalExamScore
      );
    });
  });

  it('verifies 10-month tuition fee obligations and payment reconciliation (FR-018, FR-024)', () => {
    expect(INITIAL_MONTHLY_OBLIGATIONS.length).toBe(10);

    const totalInvoiced = INITIAL_MONTHLY_OBLIGATIONS.reduce((sum, o) => sum + o.amountDueEtb, 0);
    const totalPaid = INITIAL_MONTHLY_OBLIGATIONS.reduce((sum, o) => sum + o.amountAllocatedEtb, 0);
    const outstanding = totalInvoiced - totalPaid;

    expect(totalInvoiced).toBe(40000);
    expect(totalPaid).toBe(24000);
    expect(outstanding).toBe(16000);

    // Verify verified receipt codes are present on paid obligations
    const paidObligations = INITIAL_MONTHLY_OBLIGATIONS.filter((o) => o.status === 'Paid');
    paidObligations.forEach((p) => {
      expect(p.receiptNumber).toMatch(/^RCT-2026-\d{4}$/);
    });
  });

  it('verifies service desk ticket audit trails and replies (FR-022)', () => {
    expect(INITIAL_SERVICE_REQUESTS.length).toBeGreaterThan(0);
    const firstRequest = INITIAL_SERVICE_REQUESTS[0];

    expect(firstRequest.ticketNumber).toMatch(/^REQ-2026-\d{4}$/);
    expect(firstRequest.comments.length).toBeGreaterThanOrEqual(1);
    expect(firstRequest.assignedOffice).toBeDefined();
  });
});
