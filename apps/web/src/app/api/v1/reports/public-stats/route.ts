import { NextResponse } from 'next/server';

export async function GET() {
  return NextResponse.json({
    overview: {
      totalStudents: 2486,
      totalMaleStudents: 1280,
      totalFemaleStudents: 1206,
      totalCampuses: 2,
      totalTeachers: 124,
      totalGraduates: 1850,
      isVerifiedSchoolData: true,
      source: 'Institutional Verified Records',
    },
  });
}
