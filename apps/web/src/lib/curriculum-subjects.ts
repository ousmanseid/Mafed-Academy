/**
 * MAFED Academy Official Curriculum Subjects Registry
 * Supports Foundation Secondary (Grades 9 & 10) and
 * Natural Science STEM / Social Science Streams (Grades 11 & 12).
 */

export interface CurriculumSubjectItem {
  subjectName: string;
  subjectCode: string;
  teacherName: string;
  creditHours: number;
  periodsPerWeek: number;
  academicYear: string;
  grade: string;
  stream: string;
  category?: 'CORE' | 'STREAM' | 'ELECTIVE';
  status: 'Enrolled' | 'Completed' | 'Dropped';
}

export function getCurriculumSubjectsForGrade(
  grade: string,
  stream: string = 'Foundation Secondary',
  academicYear: string = '2017 E.C. (2026/2027)'
): CurriculumSubjectItem[] {
  const gNum = grade.replace(/[^0-9]/g, '') || '9';
  const isSocial = stream.toLowerCase().includes('social');
  let items: CurriculumSubjectItem[] = [];

  if (gNum === '9' || gNum === '10') {
    items = [
      {
        subjectName: 'English Language',
        subjectCode: `ENG-${gNum}01`,
        creditHours: 4,
        periodsPerWeek: 5,
        academicYear,
        grade,
        stream: 'Foundation Secondary',
        status: 'Enrolled',
        teacherName: 'Alemayehu Tadesse',
      },
      {
        subjectName: 'Amharic Literature',
        subjectCode: `AMH-${gNum}01`,
        creditHours: 3,
        periodsPerWeek: 4,
        academicYear,
        grade,
        stream: 'Foundation Secondary',
        status: 'Enrolled',
        teacherName: 'Selamawit Kebede',
      },
      {
        subjectName: 'Mathematics',
        subjectCode: `MAT-${gNum}01`,
        creditHours: 4,
        periodsPerWeek: 6,
        academicYear,
        grade,
        stream: 'Foundation Secondary',
        status: 'Enrolled',
        teacherName: 'Dawit Mengistu',
      },
      {
        subjectName: 'Physics',
        subjectCode: `PHY-${gNum}01`,
        creditHours: 3,
        periodsPerWeek: 4,
        academicYear,
        grade,
        stream: 'Foundation Secondary',
        status: 'Enrolled',
        teacherName: 'Yared Getachew',
      },
      {
        subjectName: 'Chemistry',
        subjectCode: `CHM-${gNum}01`,
        creditHours: 3,
        periodsPerWeek: 4,
        academicYear,
        grade,
        stream: 'Foundation Secondary',
        status: 'Enrolled',
        teacherName: 'Tigist Haile',
      },
      {
        subjectName: 'Biology',
        subjectCode: `BIO-${gNum}01`,
        creditHours: 3,
        periodsPerWeek: 4,
        academicYear,
        grade,
        stream: 'Foundation Secondary',
        status: 'Enrolled',
        teacherName: 'Hanna Solomon',
      },
      {
        subjectName: 'Geography',
        subjectCode: `GEO-${gNum}01`,
        creditHours: 3,
        periodsPerWeek: 3,
        academicYear,
        grade,
        stream: 'Foundation Secondary',
        status: 'Enrolled',
        teacherName: 'Bizuayehu Mulu',
      },
      {
        subjectName: 'History',
        subjectCode: `HIS-${gNum}01`,
        creditHours: 3,
        periodsPerWeek: 3,
        academicYear,
        grade,
        stream: 'Foundation Secondary',
        status: 'Enrolled',
        teacherName: 'Tamirat Desta',
      },
      {
        subjectName: 'Civics & Ethical Education',
        subjectCode: `CIV-${gNum}01`,
        creditHours: 2,
        periodsPerWeek: 2,
        academicYear,
        grade,
        stream: 'Foundation Secondary',
        status: 'Enrolled',
        teacherName: 'Berhanu Kassa',
      },
      {
        subjectName: 'Information Technology (ICT)',
        subjectCode: `ICT-${gNum}01`,
        creditHours: 2,
        periodsPerWeek: 3,
        academicYear,
        grade,
        stream: 'Foundation Secondary',
        status: 'Enrolled',
        teacherName: 'Kaleb Petros',
      },
    ];
  } else if (isSocial) {
    items = [
      {
        subjectName: 'English Language',
        subjectCode: `ENG-${gNum}01`,
        creditHours: 4,
        periodsPerWeek: 5,
        academicYear,
        grade,
        stream: 'Social Science',
        status: 'Enrolled',
        teacherName: 'Alemayehu Tadesse',
      },
      {
        subjectName: 'Social Mathematics',
        subjectCode: `MAT-SOC-${gNum}`,
        creditHours: 4,
        periodsPerWeek: 5,
        academicYear,
        grade,
        stream: 'Social Science',
        status: 'Enrolled',
        teacherName: 'Dawit Mengistu',
      },
      {
        subjectName: 'Economics',
        subjectCode: `ECN-${gNum}01`,
        creditHours: 4,
        periodsPerWeek: 5,
        academicYear,
        grade,
        stream: 'Social Science',
        status: 'Enrolled',
        teacherName: 'Ermias Belay',
      },
      {
        subjectName: 'Geography',
        subjectCode: `GEO-${gNum}01`,
        creditHours: 4,
        periodsPerWeek: 4,
        academicYear,
        grade,
        stream: 'Social Science',
        status: 'Enrolled',
        teacherName: 'Bizuayehu Mulu',
      },
      {
        subjectName: 'History',
        subjectCode: `HIS-${gNum}01`,
        creditHours: 4,
        periodsPerWeek: 4,
        academicYear,
        grade,
        stream: 'Social Science',
        status: 'Enrolled',
        teacherName: 'Tamirat Desta',
      },
      {
        subjectName: 'General Business',
        subjectCode: `BUS-${gNum}01`,
        creditHours: 3,
        periodsPerWeek: 3,
        academicYear,
        grade,
        stream: 'Social Science',
        status: 'Enrolled',
        teacherName: 'Mulugeta Assefa',
      },
      {
        subjectName: 'Civics & Ethics',
        subjectCode: `CIV-${gNum}01`,
        creditHours: 2,
        periodsPerWeek: 2,
        academicYear,
        grade,
        stream: 'Social Science',
        status: 'Enrolled',
        teacherName: 'Berhanu Kassa',
      },
      {
        subjectName: 'Information Technology',
        subjectCode: `ICT-${gNum}01`,
        creditHours: 2,
        periodsPerWeek: 2,
        academicYear,
        grade,
        stream: 'Social Science',
        status: 'Enrolled',
        teacherName: 'Kaleb Petros',
      },
    ];
  } else {
    items = [
    {
      subjectName: 'English Language',
      subjectCode: `ENG-${gNum}01`,
      creditHours: 4,
      periodsPerWeek: 5,
      academicYear,
      grade,
      stream: 'Natural Science STEM',
      status: 'Enrolled',
      teacherName: 'Alemayehu Tadesse',
    },
    {
      subjectName: 'Advanced Mathematics (Natural)',
      subjectCode: `MAT-NAT-${gNum}`,
      creditHours: 5,
      periodsPerWeek: 6,
      academicYear,
      grade,
      stream: 'Natural Science STEM',
      status: 'Enrolled',
      teacherName: 'Dawit Mengistu',
    },
    {
      subjectName: 'Physics (STEM)',
      subjectCode: `PHY-${gNum}01`,
      creditHours: 4,
      periodsPerWeek: 5,
      academicYear,
      grade,
      stream: 'Natural Science STEM',
      status: 'Enrolled',
      teacherName: 'Yared Getachew',
    },
    {
      subjectName: 'Chemistry (STEM)',
      subjectCode: `CHM-${gNum}01`,
      creditHours: 4,
      periodsPerWeek: 5,
      academicYear,
      grade,
      stream: 'Natural Science STEM',
      status: 'Enrolled',
      teacherName: 'Tigist Haile',
    },
    {
      subjectName: 'Biology (STEM)',
      subjectCode: `BIO-${gNum}01`,
      creditHours: 4,
      periodsPerWeek: 4,
      academicYear,
      grade,
      stream: 'Natural Science STEM',
      status: 'Enrolled',
      teacherName: 'Hanna Solomon',
    },
    {
      subjectName: 'Technical Drawing / ICT',
      subjectCode: `TD-ICT-${gNum}`,
      creditHours: 3,
      periodsPerWeek: 3,
      academicYear,
      grade,
      stream: 'Natural Science STEM',
      status: 'Enrolled',
      teacherName: 'Kaleb Petros',
    },
    {
      subjectName: 'Civics & Ethics',
      subjectCode: `CIV-${gNum}01`,
      creditHours: 2,
      periodsPerWeek: 2,
      academicYear,
      grade,
      stream: 'Natural Science STEM',
      status: 'Enrolled',
      teacherName: 'Berhanu Kassa',
    },
  ];
  }

  return items.map((s) => ({
    ...s,
    category: s.category || (s.stream === 'Foundation Secondary' ? 'CORE' : 'STREAM'),
  }));
}
