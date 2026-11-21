import { NextResponse } from 'next/server';
import { INITIAL_EMPLOYEES } from '@/lib/hr-data';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: INITIAL_EMPLOYEES,
    total: INITIAL_EMPLOYEES.length,
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { fullName, email, phone, nationalIdOrKebele, department, roleTitle, employmentType, salaryMonthlyEtb } = body;

    if (!fullName || !email || !phone || !nationalIdOrKebele || !department) {
      return NextResponse.json(
        {
          success: false,
          message:
            'fullName, email, phone, nationalIdOrKebele, and department are mandatory for employee registration.',
        },
        { status: 400 }
      );
    }

    const randNum = Math.floor(Math.random() * 9000) + 1000;
    const empCode = `EMP-2026-${String(randNum).padStart(4, '0')}`;

    return NextResponse.json({
      success: true,
      message: `Employee master record ${empCode} created successfully.`,
      data: {
        employeeCode: empCode,
        fullName,
        email,
        phone,
        nationalIdOrKebele,
        department,
        roleTitle: roleTitle || 'Teacher',
        employmentType: employmentType || 'FULL_TIME',
        salaryMonthlyEtb: salaryMonthlyEtb || 28000,
        hireDate: new Date().toISOString().split('T')[0],
        contractStatus: 'Active',
        credentialStatus: 'Pending Document',
      },
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
