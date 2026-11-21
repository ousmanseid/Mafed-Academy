import { NextResponse } from 'next/server';

export async function GET() {
  const announcements = [
    {
      id: 'ann-01',
      title: '2026/2027 Secondary School Admissions Officially Open',
      titleAmharic: 'የ 2017/2018 የትምህርት ዘመን የሁለተኛ ደረጃ ምዝገባ በይፋ ተጀመረ',
      category: 'Admissions',
      publishedAt: '2026-11-01T08:00:00Z',
      content:
        'MAFED Academy announces the commencement of admission applications for the upcoming academic year. Both Natural Science and Social Science tracks have limited cohort capacities to preserve low student-to-teacher ratios.',
      contentAmharic:
        'ከ 9ኛ እስከ 12ኛ ክፍል አዲስ ተማሪዎች ምዝገባ ተጀምሯል። አመልካቾች አስፈላጊ ማስረጃዎችን በኦንላይን ማስገባት ይችላሉ።',
      targetAudience: 'PUBLIC',
      pinned: true,
    },
    {
      id: 'ann-02',
      title: 'MoE Approved 2026/2027 Academic Calendar Released',
      titleAmharic: 'በትምህርት ሚኒስቴር የፀደቀው የ 2017/2018 የትምህርት ካላንደር ይፋ ሆነ',
      category: 'Academic',
      publishedAt: '2026-10-25T08:00:00Z',
      content:
        'The approved academic calendar features 2 full semesters, mid-term assessment intervals, and national examination windows.',
      contentAmharic:
        'የፀደቀው የትምህርት ካላንደር ሁለት ወሰነ ትምህርቶችን፣ የምዘና ጊዜያትን እና የሀገር አቀፍ ፈተና ቀናትን ያካትታል።',
      targetAudience: 'PUBLIC',
      pinned: false,
    },
    {
      id: 'ann-03',
      title: 'Digital Student ID Card Issuance & Security Guidelines',
      titleAmharic: 'የተማሪዎች ዲጂታል መታወቂያ አሰጣጥ እና የደህንነት መመሪያ',
      category: 'Policy',
      publishedAt: '2026-10-15T08:00:00Z',
      content:
        'The administrative office has published updated security guidelines for digital student credentials and active campus enrollment.',
      contentAmharic:
        'የትምህርት ቤቱ አስተዳደር ለተማሪዎች ዲጂታል መታወቂያ እና የካምፓስ ደህንነት የወጣውን አዲስ መመሪያ ይፋ አድርጓል።',
      targetAudience: 'PUBLIC',
      pinned: false,
    },
  ];

  return NextResponse.json(announcements);
}
