import { NextResponse, NextRequest } from 'next/server';
import { workflowEngine } from '@/lib/server/workflow-engine';
import {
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
    const stream = isSenior ? 'Natural Science STEM Stream' : 'Foundation Secondary Stream';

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

    // If no payments yet, default empty array (do NOT use other students' payments)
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
        enrolledSubjects: student.enrolledSubjects || [],
        timetable: INITIAL_TIMETABLE,
        attendance: INITIAL_ATTENDANCE_RECORDS,
        assignments: INITIAL_ASSIGNMENTS,
        examinations: INITIAL_EXAMINATIONS,
        results: INITIAL_PUBLISHED_RESULTS,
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
