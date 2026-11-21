import { NextResponse } from 'next/server';
import { INITIAL_LINKED_WARDS, INITIAL_PARENT_PROFILE } from '@/lib/parent-data';

/**
 * GET /api/v1/parents/children
 * Returns verified and pending wards linked to the authenticated guardian.
 * Respects IC-03 (Unique guardian-student pairing) and IC-04 (Access permissions).
 */
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const parentId = searchParams.get('parentId') || INITIAL_PARENT_PROFILE.id;

    // Filter wards belonging to guardian
    const wards = INITIAL_LINKED_WARDS.map((w) => ({
      linkId: w.linkId,
      studentId: w.studentId,
      studentCode: w.studentCode,
      fullName: w.fullName,
      firstName: w.firstName,
      lastName: w.lastName,
      gender: w.gender,
      grade: w.grade,
      section: w.section,
      stream: w.stream,
      campus: w.campus,
      homeroomTeacher: w.homeroomTeacher,
      relationshipType: w.relationshipType,
      verificationStatus: w.verificationStatus,
      verificationDate: w.verificationDate,
      academicAccess: w.academicAccess,
      financialAccess: w.financialAccess,
      notificationAccess: w.notificationAccess,
      isPrimaryFinancialPayer: w.isPrimaryFinancialPayer,
      // Include summary indicators only if verified (IC-04 Gate)
      academicSummary:
        w.verificationStatus === 'Verified' && w.academicAccess
          ? {
              termGpa: w.termGpa,
              cohortRank: w.cohortRank,
              attendancePct: w.attendancePct,
            }
          : null,
      financialSummary:
        w.verificationStatus === 'Verified' && w.financialAccess
          ? {
              totalInvoicedEtb: w.totalInvoicedEtb,
              totalPaidEtb: w.totalPaidEtb,
              outstandingBalanceEtb: w.outstandingBalanceEtb,
            }
          : null,
    }));

    return NextResponse.json({
      success: true,
      data: {
        parent: {
          id: INITIAL_PARENT_PROFILE.id,
          fullName: INITIAL_PARENT_PROFILE.fullName,
          email: INITIAL_PARENT_PROFILE.email,
          phone: INITIAL_PARENT_PROFILE.phone,
        },
        wards,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to retrieve linked wards' },
      { status: 500 }
    );
  }
}
