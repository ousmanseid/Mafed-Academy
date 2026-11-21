import { NextResponse } from 'next/server';
import { INITIAL_STUDENT_INVOICES } from '@/lib/finance-data';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: INITIAL_STUDENT_INVOICES,
    total: INITIAL_STUDENT_INVOICES.length,
  });
}

/**
 * UC-30 / IC-12 / BR-024: Generate student fee invoice
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { studentCode, studentName, gradeLevel, guardianName, guardianPhone, totalDueEtb, periodMonth, dueDate } = body;

    if (!studentCode || !studentName || !gradeLevel || !totalDueEtb || !periodMonth) {
      return NextResponse.json(
        {
          success: false,
          message: 'studentCode, studentName, gradeLevel, totalDueEtb, and periodMonth are required.',
        },
        { status: 400 }
      );
    }

    const randNum = Math.floor(Math.random() * 9000) + 1000;
    const invoiceNumber = `INV-2026-${String(randNum).padStart(6, '0')}`;

    return NextResponse.json({
      success: true,
      message: `Invoice ${invoiceNumber} created successfully for ${studentName} (BR-024).`,
      data: {
        id: `inv-${Date.now()}`,
        invoiceNumber,
        studentCode,
        studentName,
        gradeLevel,
        guardianName: guardianName || 'Guardian',
        guardianPhone: guardianPhone || '+251 91 000 0000',
        totalDueEtb: Number(totalDueEtb),
        paidAmountEtb: 0,
        outstandingBalanceEtb: Number(totalDueEtb),
        status: 'UNPAID',
        periodMonth,
        dueDate: dueDate || '2026-11-10',
        createdDate: new Date().toISOString().split('T')[0] ?? '',
      },
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal server error creating student invoice.' },
      { status: 500 }
    );
  }
}
