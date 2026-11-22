import { NextResponse, NextRequest } from 'next/server';
import { workflowEngine } from '@/lib/server/workflow-engine';
import { getCurriculumSubjectsForGrade } from '@/lib/curriculum-subjects';
import {
  INITIAL_MONTHLY_OBLIGATIONS,
  INITIAL_STUDENT_ANNOUNCEMENTS,
  INITIAL_STUDENT_NOTIFICATIONS,
  INITIAL_SERVICE_REQUESTS,
  TimetablePeriod,
  AttendanceRecordItem,
  AssignmentItem,
  ExaminationScheduleItem,
  PublishedResultItem,
} from '@/lib/student-data';

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url);
    const identifier =
      url.searchParams.get('identifier') ||
      req.headers.get('x-student-id') ||
      req.headers.get('x-user-username') ||
      req.headers.get('x-user-id');

    if (!identifier) {
      return NextResponse.json(
        { success: false, error: 'Student identifier is required.' },
        { status: 400 }
      );
    }

    // Backend Authorization Check:
    // If request originates from an authenticated Student (ACT_11), verify that they only request their own profile.
    const requestingActor = req.headers.get('x-user-actor') || req.headers.get('x-actor-code');
    const requestingUserId = req.headers.get('x-user-id');
    const requestingUsername = req.headers.get('x-user-username');
    const requestingStudentId = req.headers.get('x-student-id');

    if (
      (requestingActor === 'ACT_11' || requestingActor === 'act_11') &&
      (requestingStudentId || requestingUsername || requestingUserId)
    ) {
      const cleanReqId = identifier.trim().toLowerCase();
      const ownIds = [
        requestingStudentId?.trim().toLowerCase(),
        requestingUsername?.trim().toLowerCase(),
        requestingUserId?.trim().toLowerCase(),
      ].filter(Boolean);

      const isOwnProfile = ownIds.some(
        (id) =>
          id === cleanReqId ||
          (cleanReqId.startsWith('student.') && cleanReqId.replace('student.', '') === id) ||
          (id && id.startsWith('student.') && id.replace('student.', '') === cleanReqId)
      );

      if (!isOwnProfile) {
        return NextResponse.json(
          {
            success: false,
            error: 'Forbidden: Students are strictly prohibited from accessing another scholar’s profile and academic docket.',
          },
          { status: 403 }
        );
      }
    }

    const student = workflowEngine.getStudentByIdentifier(identifier);

    if (!student) {
      return NextResponse.json(
        {
          success: false,
          error: `No student record found for identifier "${identifier}". Verify login credentials.`,
        },
        { status: 404 }
      );
    }

    const nameParts = student.fullName.trim().split(/\s+/);
    const firstName = nameParts[0] || 'Student';
    const middleName = nameParts.length > 2 ? nameParts[1] : '';
    const lastName = nameParts.length > 1 ? nameParts[nameParts.length - 1] : '';

    const isSenior = student.currentGrade.includes('11') || student.currentGrade.includes('12');
    const isSocial = (student.enrolledSubjects || []).some(
      (s) => s.stream && s.stream.toLowerCase().includes('social')
    );
    const stream = isSenior
      ? isSocial
        ? 'Social Science Stream'
        : 'Natural Science STEM Stream'
      : 'Foundation Secondary Stream';

    const cleanSeq = student.studentId.replace(/[^0-9]/g, '').slice(-4) || '0042';

    const profile = {
      id: student.id,
      studentIdNumber: student.studentId,
      cardSerial: `MAF-2026-${cleanSeq}`,
      qrTokenHash: `MAF-2026-SECURE-${student.studentId}`,
      fullName: student.fullName,
      firstName,
      middleName,
      lastName,
      gender: student.gender,
      dateOfBirth: student.dateOfBirth,
      email: student.account.email,
      phone: student.guardianPhone || '+251911000000',
      addressSubcity: 'Bole Sub-City',
      addressCity: 'Addis Ababa',
      grade: student.currentGrade,
      section: student.currentSection,
      stream,
      academicYear: student.currentAcademicYear,
      term: 'Semester I',
      enrollmentStatus: student.lifecycleStatus,
      campus: 'Bole Bulbula Campus (HQ)',
      homeroomTeacher: 'Hanna Solomon Gebre',
      homeroomTeacherEmail: 'teacher.hanna@mafed.edu.et',
      guardianName: student.guardianName,
      guardianPhone: student.guardianPhone,
      guardianEmail: student.guardianEmail,
      guardianRelation: 'Guardian / Parent',
    };

    // Dynamic Curriculum Subjects tailored to the student's grade and stream
    const enrolledSubjects =
      student.enrolledSubjects && student.enrolledSubjects.length > 0
        ? student.enrolledSubjects
        : getCurriculumSubjectsForGrade(student.currentGrade, stream, student.currentAcademicYear);

    // Build Grade- and Section-specific Timetable
    const days: ('Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday')[] = [
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
    ];
    const timetableSlots = [
      { periodNo: 1, startTime: '08:30', endTime: '09:15' },
      { periodNo: 2, startTime: '09:20', endTime: '10:05' },
      { periodNo: 3, startTime: '10:25', endTime: '11:10' },
      { periodNo: 4, startTime: '11:15', endTime: '12:00' },
      { periodNo: 5, startTime: '13:00', endTime: '13:45' },
      { periodNo: 6, startTime: '13:50', endTime: '14:35' },
    ];

    const timetable: TimetablePeriod[] = [];
    let subjectIdx = 0;
    const roomName = `Room ${student.currentSection || '10-A'}`;

    for (const day of days) {
      for (const slot of timetableSlots) {
        if (enrolledSubjects.length === 0) break;
        const subj = enrolledSubjects[subjectIdx % enrolledSubjects.length]!;
        subjectIdx++;
        timetable.push({
          periodNo: slot.periodNo,
          dayOfWeek: day,
          startTime: slot.startTime,
          endTime: slot.endTime,
          subjectName: subj.subjectName,
          subjectCode: subj.subjectCode,
          teacherName: subj.teacherName || 'Faculty Instructor',
          classroom: subj.subjectName.toLowerCase().includes('physics') || subj.subjectName.toLowerCase().includes('chemistry') || subj.subjectName.toLowerCase().includes('it')
            ? 'Science / STEM Lab 2'
            : roomName,
          isLab: subj.subjectName.toLowerCase().includes('lab'),
        });
      }
    }

    // Build Student-Specific Attendance Records
    const attendance: AttendanceRecordItem[] = [
      {
        id: `att-${student.studentId}-1`,
        attendanceDate: '2026-11-20',
        dayOfWeek: 'Friday',
        sessionType: 'Full Day',
        status: 'Present',
        recordedByTeacher: 'Hanna Solomon Gebre (Homeroom Teacher)',
      },
      {
        id: `att-${student.studentId}-2`,
        attendanceDate: '2026-11-19',
        dayOfWeek: 'Thursday',
        sessionType: 'Full Day',
        status: 'Present',
        recordedByTeacher: 'Hanna Solomon Gebre (Homeroom Teacher)',
      },
      {
        id: `att-${student.studentId}-3`,
        attendanceDate: '2026-11-18',
        dayOfWeek: 'Wednesday',
        sessionType: 'Full Day',
        status: 'Present',
        recordedByTeacher: 'Hanna Solomon Gebre (Homeroom Teacher)',
      },
      {
        id: `att-${student.studentId}-4`,
        attendanceDate: '2026-11-17',
        dayOfWeek: 'Tuesday',
        sessionType: 'Full Day',
        status: 'Present',
        recordedByTeacher: 'Hanna Solomon Gebre (Homeroom Teacher)',
      },
      {
        id: `att-${student.studentId}-5`,
        attendanceDate: '2026-11-16',
        dayOfWeek: 'Monday',
        sessionType: 'Full Day',
        status: 'Present',
        recordedByTeacher: 'Hanna Solomon Gebre (Homeroom Teacher)',
      },
    ];

    // Build Grade-Specific Assignments tailored to student's curriculum
    const assignments: AssignmentItem[] = enrolledSubjects.slice(0, 3).map((subj, idx) => ({
      id: `asg-${student.studentId}-${idx + 1}`,
      title: `${subj.subjectName} Term I Independent Project`,
      subjectName: subj.subjectName,
      teacherName: subj.teacherName || 'Faculty Instructor',
      assignedDate: '2026-11-15',
      dueDate: '2026-11-28',
      maxScore: 20,
      allowLate: true,
      status: 'Published' as const,
      instructions: `Comprehensive coursework and problem exercises for ${student.currentGrade} ${subj.subjectName}. Submit via PDF docket.`,
      submission: undefined,
    }));

    // Build Upcoming Examinations for student's subjects
    const examinations: ExaminationScheduleItem[] = enrolledSubjects.slice(0, 4).map((subj, idx) => ({
      id: `exam-${student.studentId}-${idx + 1}`,
      title: `Mid-Semester I Examination: ${subj.subjectName}`,
      subjectName: subj.subjectName,
      examType: 'Midterm' as const,
      date: `2026-12-0${idx + 1}`,
      startTime: '09:00',
      durationMinutes: 120,
      classroomVenue: roomName,
      maxMarks: 30,
      instructions: 'Standard academic integrity regulations apply. Bring scientific calculator and school ID.',
      isPublished: true,
      subjectCode: subj.subjectCode,
      paperTitle: `${subj.subjectName} Theory & Application`,
    }));

    // Published Results (based on student's actual transcripts or current active dockets)
    const results: PublishedResultItem[] = (student.priorAcademicTranscripts || []).flatMap((t, tIdx) =>
      (t.subjects || []).map((s, sIdx) => ({
        id: `res-${student.studentId}-${tIdx}-${sIdx}`,
        subjectName: s.subjectName,
        subjectCode: `SUB-${t.grade}-${sIdx + 1}`,
        teacherName: 'Academic Registrar Department',
        credits: 3,
        assignmentScore: Math.round(s.score * 0.2),
        midtermScore: Math.round(s.score * 0.3),
        finalExamScore: Math.round(s.score * 0.5),
        totalScore: s.score,
        letterGrade: s.score >= 90 ? 'A+' : s.score >= 80 ? 'A' : s.score >= 70 ? 'B' : 'C',
        gpaPoint: s.score >= 90 ? 4.0 : s.score >= 80 ? 3.75 : s.score >= 70 ? 3.0 : 2.0,
        remarks: 'Official Historical Verified Academic Record',
        publishedDate: t.academicYear,
        status: 'Published' as const,
      }))
    );

    // Personalized payments derived from student's real payment history
    const payments = student.paymentHistory.map((p, idx) => ({
      id: `pay-user-${idx + 1}`,
      receiptNumber: p.receiptNumber,
      paymentDate: p.paidAt,
      amountEtb: p.amountEtb,
      paymentMethod: p.paymentMethod as any,
      transactionReference: p.paymentReference,
      purpose: p.month,
      status: 'Verified' as const,
      verifiedBy: p.verifiedBy,
      downloadUrl: `/receipts/${p.receiptNumber}.pdf`,
    }));

    const finalPayments = payments.length > 0 ? payments : [];

    // Obligations aligned with student's payment history
    const feeObligations = (INITIAL_MONTHLY_OBLIGATIONS || []).map((ob, idx) => {
      const monthNameLower = (ob?.monthName || '').toLowerCase();
      const matchPayment = (student.paymentHistory || []).find((p) =>
        p?.month && monthNameLower && p.month.toLowerCase().includes(monthNameLower)
      );
      if (matchPayment) {
        return {
          ...ob,
          status: 'Paid' as const,
          paidDate: matchPayment.paidAt,
          receiptNumber: matchPayment.receiptNumber,
        };
      }
      if (idx === 0 && student.paymentHistory && student.paymentHistory.length > 0) {
        return {
          ...ob,
          status: 'Paid' as const,
          paidDate: student.paymentHistory[0]!.paidAt,
          receiptNumber: student.paymentHistory[0]!.receiptNumber,
        };
      }
      return ob;
    });

    return NextResponse.json({
      success: true,
      data: {
        profile,
        priorAcademicTranscripts: student.priorAcademicTranscripts || [],
        enrolledSubjects,
        timetable,
        attendance,
        assignments,
        examinations,
        results,
        feeObligations,
        payments: finalPayments,
        announcements: INITIAL_STUDENT_ANNOUNCEMENTS,
        notifications: INITIAL_STUDENT_NOTIFICATIONS,
        requests: INITIAL_SERVICE_REQUESTS,
      },
    });
  } catch (err: any) {
    console.error('ERROR in /api/v1/students/me:', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to fetch student data' },
      { status: 500 }
    );
  }
}
