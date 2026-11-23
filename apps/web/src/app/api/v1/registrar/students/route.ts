import { NextResponse } from 'next/server';
import { INITIAL_REGISTRAR_STUDENTS, RegistrarStudent } from '@/lib/registrar-data';
import { workflowEngine } from '@/lib/server/workflow-engine';

/**
 * GET /api/v1/registrar/students
 * Returns master student registration roster (MOD-04) with IC-01 permanent student IDs.
 */
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const grade = searchParams.get('grade');
    const status = searchParams.get('status');

    const dynamicStudents: RegistrarStudent[] = workflowEngine.getAllStudents().map((student) => {
      const nameParts = student.fullName.trim().split(/\s+/);
      return {
      id: student.id,
      studentCode: student.studentId,
      fullName: student.fullName,
      firstName: nameParts[0] || 'Student',
      lastName: nameParts[nameParts.length - 1] || 'Student',
      gender: student.gender,
      dateOfBirth: student.dateOfBirth,
      grade: student.currentGrade,
      section: student.currentSection,
      sectionId: `section-${student.currentSection.replace(/\s+/g, '-').toLowerCase()}`,
      stream: 'Foundation Secondary',
      campus: 'Bole Bulbula Campus (HQ)',
      homeroomTeacher: 'Hanna Solomon Gebre',
      enrollmentPathway: student.pathway === 'NEW' ? 'New' : student.pathway === 'TRANSFER' ? 'Transfer' : 'Returning',
      enrollmentStatus: student.lifecycleStatus === 'Active' || student.lifecycleStatus === 'Returning'
        ? 'Active'
        : student.lifecycleStatus === 'Pending Registration'
          ? 'Pending'
          : student.lifecycleStatus === 'Withdrawn'
            ? 'Withdrawn'
            : student.lifecycleStatus === 'Probation'
              ? 'Repeating'
              : 'Withdrawn',
      enrollmentDate: new Date().toISOString().split('T')[0]!,
      digitalIdIssued: true,
      attendanceRatePct: 100,
      cumulativeGpa: 0,
      guardianName: student.guardianName,
      guardianPhone: student.guardianPhone,
      guardianRelationship: 'Guardian',
      guardianLinkStatus: 'Verified',
      documentsVerified: true,
      };
    });
    let result = dynamicStudents.length > 0 ? dynamicStudents : INITIAL_REGISTRAR_STUDENTS;

    if (grade && grade !== 'ALL') {
      result = result.filter((s) => s.grade === grade);
    }
    if (status && status !== 'ALL') {
      result = result.filter((s) => s.enrollmentStatus === status);
    }

    return NextResponse.json({
      success: true,
      data: {
        total: result.length,
        students: result,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to retrieve students roster' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/v1/registrar/students
 * Handles enrollment state transitions (ACTIVATE UC-13, TRANSFER_OUT WF-18, WITHDRAW).
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { studentCode, action, registrarName, academicYear, grade, section } = body;

    if (!studentCode || !action) {
      return NextResponse.json(
        { success: false, error: 'studentCode and action are required' },
        { status: 400 }
      );
    }

    const validActions = ['ACTIVATE', 'REACTIVATE', 'TRANSFER_OUT', 'WITHDRAW'];
    if (!validActions.includes(action)) {
      return NextResponse.json(
        { success: false, error: `Invalid action. Permitted: ${validActions.join(', ')}` },
        { status: 400 }
      );
    }

    let nextStatus = '';
    if (action === 'ACTIVATE' || action === 'REACTIVATE') {
      const reactivated = workflowEngine.reactivateStudent(studentCode, registrarName || 'Registrar (ACT-04)', {
        academicYear: academicYear || '2017 E.C. (2026/2027)',
        grade: grade || 'Grade 9',
        section: section || 'Section 9-A',
      });
      nextStatus = reactivated.lifecycleStatus;
    } else if (action === 'WITHDRAW') {
      const withdrawn = workflowEngine.withdrawStudent(studentCode, registrarName || 'Registrar (ACT-04)', body.reason);
      nextStatus = withdrawn.lifecycleStatus;
    } else if (action === 'TRANSFER_OUT') {
      nextStatus = 'TransferredOut';
      workflowEngine.updateStudentAcademicRecord(studentCode, {
        lifecycleStatus: 'Withdrawn',
        registrarName: registrarName || 'Registrar (ACT-04)',
      });
    }

    return NextResponse.json({
      success: true,
      message: `Enrollment status for ${studentCode} updated to ${nextStatus}.`,
      data: {
        studentCode,
        action,
        newStatus: nextStatus,
        auditedBy: 'Meseret Berhanu Kassa · Registrar (ACT-04)',
        timestamp: new Date().toISOString(),
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to update student enrollment' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const actor = req.headers.get('x-user-actor') || req.headers.get('x-actor-code');
    if (actor && actor !== 'ACT_04' && actor !== 'ACT_01' && actor !== 'ACT_02') {
      return NextResponse.json({ success: false, error: 'Forbidden: Registrar authority is required.' }, { status: 403 });
    }
    const body = await req.json();
    const { studentCode, studentId, grade, section, academicYear, stream, enrolledSubjects, priorAcademicTranscripts, lifecycleStatus, registrarName } = body;
    const targetCode = studentCode || studentId;

    if (!targetCode) {
      return NextResponse.json(
        { success: false, error: 'studentCode or studentId is required.' },
        { status: 400 }
      );
    }

    const updated = workflowEngine.updateStudentAcademicRecord(targetCode, {
      grade,
      section,
      academicYear,
      stream,
      enrolledSubjects,
      priorAcademicTranscripts,
      lifecycleStatus,
      registrarName: registrarName || 'Meseret Berhanu Kassa (ACT-04)',
    });

    return NextResponse.json({
      success: true,
      message: `Academic records for ${targetCode} updated successfully.`,
      data: updated,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to update student academic record' },
      { status: 500 }
    );
  }
}
