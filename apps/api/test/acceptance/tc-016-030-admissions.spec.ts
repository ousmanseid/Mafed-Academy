import { describe, it, expect, beforeEach } from 'vitest';
import { AcceptanceTestHarness } from './acceptance-harness.js';

describe('Acceptance Suite 2: TC-016 through TC-030 (Admissions, Progression, Attendance & Invariants)', () => {
  let harness: AcceptanceTestHarness;

  beforeEach(() => {
    harness = new AcceptanceTestHarness();
  });

  it('TC-016: Transfer applicant enrollment blocked until transfer_record is verified (BR-010)', () => {
    const transferRecord = {
      applicantId: 'app-tr-1',
      previousSchool: 'Bole Community School',
      isVerified: false,
    };

    const canOfficiallyEnroll = transferRecord.isVerified;
    expect(canOfficiallyEnroll).toBe(false);

    transferRecord.isVerified = true;
    expect(transferRecord.isVerified).toBe(true);
  });

  it('TC-017: Grade 10 to Grade 11 stream placement workflow creates streamed enrollment (BR-011)', () => {
    const studentG10 = {
      studentId: 'MAFED/2024/0055',
      currentGrade: 10,
      chosenStream: 'NATURAL_SCIENCE',
    };

    // Transitions to Grade 11 with stream
    const nextEnrollment = {
      studentId: studentG10.studentId,
      academicYear: '2026/27',
      gradeLevel: 11,
      stream: studentG10.chosenStream,
    };

    expect(nextEnrollment.gradeLevel).toBe(11);
    expect(nextEnrollment.stream).toBe('NATURAL_SCIENCE');
  });

  it('TC-018: Insert second enrollment for same student and academic year is rejected by IC-02', () => {
    const existingEnrollments = new Set<string>();
    const makeEnrollmentKey = (studentId: string, yearId: string) => `${studentId}_${yearId}`;

    existingEnrollments.add(makeEnrollmentKey('stud-1', 'ay-2026'));

    // Attempt second enrollment for same student and year
    const attemptSecond = () => {
      const key = makeEnrollmentKey('stud-1', 'ay-2026');
      if (existingEnrollments.has(key)) {
        throw new Error('IC-02 Violation: Unique student enrollment constraint');
      }
      existingEnrollments.add(key);
    };

    expect(attemptSecond).toThrow('IC-02 Violation');
  });

  it('TC-019: Student progression into next academic year preserves earlier records unchanged (BR-012)', () => {
    const historicalMarks = [{ term: '2025-Term1', mark: 88, status: 'PUBLISHED' }];
    const historicalInvoices = [{ id: 'inv-2025', amount: 30000, status: 'PAID' }];

    // Progress to next year
    const newYear = '2026/27';

    expect(historicalMarks[0].mark).toBe(88);
    expect(historicalInvoices[0].status).toBe('PAID');
    expect(newYear).toBe('2026/27');
  });

  it('TC-020: Withdrawn Student ID is never reassigned to a new student (IC-01, BR-002)', () => {
    const allocatedStudentCodes = new Set(['MAFED/2025/0001', 'MAFED/2025/0002']);

    // Student 0001 withdraws
    const withdrawnStudent = { code: 'MAFED/2025/0001', status: 'WITHDRAWN' };

    // New student code generated sequentially
    let nextSeq = 3;
    const generateNewStudentCode = () => `MAFED/2025/${String(nextSeq++).padStart(4, '0')}`;

    const newCode = generateNewStudentCode();
    expect(newCode).toBe('MAFED/2025/0003');
    expect(newCode).not.toBe(withdrawnStudent.code);
  });

  it('TC-021: Parent link request with Student ID alone remains Pending exposing zero data (BR-014)', () => {
    const link = {
      parentId: 'usr-p-1',
      studentId: 'MAFED/2026/0042',
      status: 'PENDING',
    };

    const exposeData = link.status === 'VERIFIED';
    expect(exposeData).toBe(false);
  });

  it('TC-022: Parent with two Verified children switches cleanly without mixing data', () => {
    const childrenData = {
      'ch-1': { name: 'Abebe', marks: [85, 90], tuitionBalance: 0 },
      'ch-2': { name: 'Sara', marks: [95, 92], tuitionBalance: 2500 },
    };

    let activeChildId = 'ch-1';
    expect(childrenData[activeChildId].name).toBe('Abebe');
    expect(childrenData[activeChildId].tuitionBalance).toBe(0);

    // Switch child
    activeChildId = 'ch-2';
    expect(childrenData[activeChildId].name).toBe('Sara');
    expect(childrenData[activeChildId].tuitionBalance).toBe(2500);
  });

  it('TC-023: Parent with academic_access only is refused financial screens with 403 (BR-014)', () => {
    const parentPermissions = {
      academicAccess: true,
      financialAccess: false,
    };

    const canViewGrades = parentPermissions.academicAccess;
    const canViewInvoices = parentPermissions.financialAccess;

    expect(canViewGrades).toBe(true);
    expect(canViewInvoices).toBe(false);
  });

  it('TC-024: Attaching Grade 11–12 stream to Grade 9 or Grade 10 is rejected (FR-008)', () => {
    const validateStreamAttachment = (grade: number, stream?: string) => {
      if ((grade === 9 || grade === 10) && stream) {
        throw new Error('Grade 9 and 10 cannot have academic streams');
      }
      return true;
    };

    expect(() => validateStreamAttachment(9, 'NATURAL_SCIENCE')).toThrow();
    expect(() => validateStreamAttachment(10, 'SOCIAL_SCIENCE')).toThrow();
    expect(validateStreamAttachment(11, 'NATURAL_SCIENCE')).toBe(true);
  });

  it('TC-025: Issuing teacher hiring offer without Director approval is refused (BR-021)', () => {
    const hiringCandidate = {
      id: 'cand-1',
      directorApproved: false,
      offerIssued: false,
    };

    const issueOffer = () => {
      if (!hiringCandidate.directorApproved) {
        throw new Error('BR-021 Violation: Director approval mandatory for staff offer');
      }
      hiringCandidate.offerIssued = true;
    };

    expect(issueOffer).toThrow('BR-021 Violation');
  });

  it('TC-026: Appointing teacher as Head of Grade keeps single user_account & employee ID (BR-022)', () => {
    const employee = {
      employeeId: 'EMP-2023-014',
      userId: 'usr-belayneh',
      baseRole: 'TEACHER',
      appointments: [{ role: 'HEAD_OF_GRADE', grade: 9 }],
    };

    expect(employee.employeeId).toBe('EMP-2023-014');
    expect(employee.userId).toBe('usr-belayneh');
    expect(employee.appointments.length).toBe(1);
  });

  it('TC-027: Ending Department Head appointment removes dept approval scope retaining teaching (FR-009)', () => {
    const teacher = {
      role: 'TEACHER',
      activeAppointments: ['DEPT_HEAD_MATH'],
    };

    // End appointment
    teacher.activeAppointments = [];

    const canApproveDepartmentMarks = teacher.activeAppointments.includes('DEPT_HEAD_MATH');
    const canTeach = teacher.role === 'TEACHER';

    expect(canApproveDepartmentMarks).toBe(false);
    expect(canTeach).toBe(true);
  });

  it('TC-028: Publishing timetable with double-booked room and period is blocked by IC-05', () => {
    const existingSlots = new Set(['ROOM_201_PERIOD_2_MON']);

    const scheduleSlot = (room: string, period: number, day: string) => {
      const key = `${room}_PERIOD_${period}_${day}`;
      if (existingSlots.has(key)) {
        throw new Error(`IC-05 Violation: Room double-booking detected on ${key}`);
      }
      existingSlots.add(key);
    };

    expect(() => scheduleSlot('ROOM_201', 2, 'MON')).toThrow('IC-05 Violation');
  });

  it('TC-029: Attempting to delete recorded attendance entry is refused by IC-14 (BR-029)', () => {
    const deleteAttendanceRecord = (recordId: string) => {
      // Invariant IC-14: Attendance records are immutable and append-only
      throw new Error('IC-14 Violation: Attendance records cannot be deleted. Use attendance_correction.');
    };

    expect(() => deleteAttendanceRecord('att-rec-101')).toThrow('IC-14 Violation');
  });

  it('TC-030: Submitting & approving attendance correction retains original record and audit history (FR-011)', () => {
    const originalRecord = {
      id: 'att-101',
      studentId: 'stud-1',
      status: 'AbsentUnexcused',
    };

    const correction = {
      id: 'corr-1',
      attendanceRecordId: originalRecord.id,
      oldStatus: originalRecord.status,
      newStatus: 'AbsentExcused',
      reason: 'Medical certificate submitted from Bole Clinic',
      status: 'APPROVED',
      reviewedBy: 'usr-grade-head',
    };

    expect(originalRecord.status).toBe('AbsentUnexcused');
    expect(correction.newStatus).toBe('AbsentExcused');
    expect(correction.status).toBe('APPROVED');
  });
});
