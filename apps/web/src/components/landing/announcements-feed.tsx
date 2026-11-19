'use client';

import React, { useState } from 'react';
import { Bell, Calendar, Tag, ChevronRight, Check } from 'lucide-react';
import { Heading, Text } from '../ui/typography';
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';

export interface AnnouncementItem {
  id: string;
  title: string;
  titleAmharic?: string;
  category: 'Admissions' | 'Academic' | 'Policy' | 'Event';
  publishedAt: string;
  excerpt: string;
  excerptAmharic?: string;
  content: string;
  targetAudience: 'PUBLIC' | 'APPLICANTS' | 'PARENTS';
  pinned?: boolean;
}

const sampleAnnouncements: AnnouncementItem[] = [
  {
    id: 'ann-01',
    title: '2026/2027 Secondary School Admissions Officially Open',
    titleAmharic: 'የ 2017/2018 የትምህርት ዘመን የሁለተኛ ደረጃ ምዝገባ በይፋ ተጀመረ',
    category: 'Admissions',
    publishedAt: '2026-11-01',
    excerpt:
      'Online applications for Grades 9 through 12 are now being received. Prospective applicants must submit transcripts and valid identification.',
    excerptAmharic:
      'ከ 9ኛ እስከ 12ኛ ክፍል አዲስ ተማሪዎች ምዝገባ ተጀምሯል። አመልካቾች አስፈላጊ ማስረጃዎችን በኦንላይን ማስገባት ይችላሉ።',
    content:
      'MAFED Academy announces the commencement of admission applications for the upcoming academic year. Both Natural Science and Social Science tracks have limited cohort capacities to preserve low student-to-teacher ratios.',
    targetAudience: 'PUBLIC',
    pinned: true,
  },
  {
    id: 'ann-02',
    title: 'MoE Approved 2026/2027 Academic Calendar Released',
    titleAmharic: 'በትምህርት ሚኒስቴር የፀደቀው የ 2017/2018 የትምህርት ካላንደር ይፋ ሆነ',
    category: 'Academic',
    publishedAt: '2026-10-25',
    excerpt:
      'The approved academic calendar features 2 full semesters, mid-term assessment intervals, and national examination windows.',
    excerptAmharic:
      'የፀደቀው የትምህርት ካላንደር ሁለት ወሰነ ትምህርቶችን፣ የምዘና ጊዜያትን እና የሀገር አቀፍ ፈተና ቀናትን ያካትታል።',
    content:
      'Semester 1 begins in Meskerem (September) and concludes in Tir (January), followed immediately by comprehensive evaluation and report card issuance.',
    targetAudience: 'PUBLIC',
  },
  {
    id: 'ann-03',
    title: 'Digital ID Card dynamic QR verification portal operational',
    titleAmharic: 'የተማሪዎች ዲጂታል መታወቂያ ፈጣን የ QR ኮድ ማረጋገጫ አገልግሎት ጀመረ',
    category: 'Policy',
    publishedAt: '2026-10-15',
    excerpt:
      'Campus security and examination officers can instantly verify student credentials and active enrollment via dynamic cryptographic QR verification.',
    excerptAmharic:
      'የግቢው የጥበቃ እና የፈተና ኃላፊዎች የተማሪዎችን ትክክለኛነት በዲጂታል QR ኮድ ወዲያውኑ ማረጋገጥ ይችላሉ።',
    content:
      'The digital credential verification system adheres strictly to the security framework, preventing forgery and unauthorized campus entry.',
    targetAudience: 'PARENTS',
  },
];

export interface AnnouncementsFeedProps {
  currentLang?: 'en' | 'am';
  announcements?: AnnouncementItem[];
  state?: 'empty' | 'loading' | 'error' | 'unauthorized' | 'partial' | 'success';
}

export const AnnouncementsFeed: React.FC<AnnouncementsFeedProps> = ({
  currentLang = 'en',
  announcements = sampleAnnouncements,
  state = 'success',
}) => {
  const [selectedAnnouncement, setSelectedAnnouncement] = useState<AnnouncementItem | null>(null);
  const isAmharic = currentLang === 'am';

  return (
    <section id="announcements" className="py-16 sm:py-24 bg-stitch-surface border-b border-stitch-border">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-3">
            <Badge variant="gold" size="sm" dot>
              <span className="flex items-center gap-1.5 font-semibold">
                <Bell className="w-3.5 h-3.5 text-stitch-gold-700" />
                {isAmharic ? 'ተቋማዊ ማስታወቂያዎች' : 'Institutional Noticeboard (MOD-13)'}
              </span>
            </Badge>
            <Heading level="h2" isAmharic={isAmharic}>
              {isAmharic ? 'የቅርብ ጊዜ ዜናዎችና ማስታወቂያዎች' : 'Official Bulletins & Notices'}
            </Heading>
            <Text variant="lead" isAmharic={isAmharic}>
              {isAmharic
                ? 'ከአካዳሚው አስተዳደር እና ሬጅስትራር ጽሕፈት ቤት የሚወጡ ይፋዊ መረጃዎች።'
                : 'Direct public announcements regarding admissions, academic milestones, and institutional policies.'}
            </Text>
          </div>
        </div>

        {/* State container */}
        <Card state={state} emptyTitle="No Recent Bulletins" emptyDescription="All announcements are up to date.">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 p-6">
            {announcements.map((item) => {
              const title = isAmharic && item.titleAmharic ? item.titleAmharic : item.title;
              const excerpt = isAmharic && item.excerptAmharic ? item.excerptAmharic : item.excerpt;

              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-stitch-border bg-white p-5 flex flex-col justify-between hover:border-stitch-border-strong hover:shadow-stitch-card transition-all"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-stitch-gold-700 uppercase tracking-wide">
                        <Tag className="w-3 h-3 text-stitch-gold-600" />
                        {item.category}
                      </span>
                      <span className="flex items-center gap-1 text-xs text-stitch-slate-muted">
                        <Calendar className="w-3 h-3" />
                        {item.publishedAt}
                      </span>
                    </div>

                    <h4 className="text-base font-bold text-stitch-primary hover:text-stitch-gold transition-colors font-heading leading-snug">
                      {title}
                    </h4>

                    <p className="text-xs text-stitch-slate-muted leading-relaxed line-clamp-3">
                      {excerpt}
                    </p>
                  </div>

                  <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between">
                    <Badge variant="neutral" size="sm">
                      {item.targetAudience}
                    </Badge>
                    <button
                      type="button"
                      onClick={() => setSelectedAnnouncement(item)}
                      className="inline-flex items-center text-xs font-semibold text-stitch-primary hover:text-stitch-gold transition-colors"
                    >
                      <span>{isAmharic ? 'ሙሉውን አንብብ' : 'Read Full Notice'}</span>
                      <ChevronRight className="w-3.5 h-3.5 ml-0.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      {/* Modal Dialog for Full Announcement */}
      {selectedAnnouncement && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-stitch-border">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-stitch-gold-700">
                {selectedAnnouncement.category} • {selectedAnnouncement.publishedAt}
              </span>
              <button
                type="button"
                onClick={() => setSelectedAnnouncement(null)}
                className="text-slate-400 hover:text-slate-700 p-1 text-lg font-bold"
              >
                ✕
              </button>
            </div>
            <h3 className="text-lg font-bold text-stitch-primary font-heading">
              {isAmharic && selectedAnnouncement.titleAmharic
                ? selectedAnnouncement.titleAmharic
                : selectedAnnouncement.title}
            </h3>
            <p className="text-sm text-stitch-slate-body leading-relaxed">
              {selectedAnnouncement.content}
            </p>
            <div className="pt-3 border-t border-slate-100 flex justify-end">
              <Button variant="primary" size="sm" onClick={() => setSelectedAnnouncement(null)}>
                Close Notice
              </Button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
