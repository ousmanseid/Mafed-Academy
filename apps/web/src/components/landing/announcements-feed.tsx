'use client';

import React, { useState, useEffect } from 'react';
import { Bell, Calendar, Tag, ChevronRight, Check, ArrowRight, ExternalLink } from 'lucide-react';
import { Heading, Text } from '../ui/typography';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';

export interface AnnouncementItem {
  id: string;
  title: string;
  titleAmharic?: string;
  category: 'Admissions' | 'Academic' | 'Policy' | 'Event' | string;
  publishedAt: string;
  excerpt: string;
  excerptAmharic?: string;
  content: string;
  targetAudience: 'PUBLIC' | 'APPLICANTS' | 'PARENTS' | string;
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
      'MAFED Academy announces the commencement of admission applications for the upcoming academic year. Both Natural Science and Social Science tracks have limited cohort capacities to preserve low student-to-teacher ratios. Parents and applicants are advised to submit early to ensure document verification before entrance assessment dates.',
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
      'Semester 1 begins in Meskerem (September) and concludes in Tir (January), followed immediately by comprehensive evaluation and report card issuance. School breaks, national holiday observances, and parent-teacher conference schedules are detailed in the official calendar document.',
    targetAudience: 'PUBLIC',
  },
  {
    id: 'ann-03',
    title: 'Digital Student ID Card Issuance & Security Guidelines',
    titleAmharic: 'የተማሪዎች ዲጂታል መታወቂያ አሰጣጥ እና የደህንነት መመሪያ',
    category: 'Policy',
    publishedAt: '2026-10-15',
    excerpt:
      'The administrative office has published updated security guidelines for digital student credentials and active campus enrollment.',
    excerptAmharic:
      'አስተዳደሩ ለተማሪዎች ዲጂታል መታወቂያ እና የካምፓስ ምዝገባ የተሻሻለ የደህንነት መመሪያ አውጥቷል።',
    content:
      'All students must carry their official institutional identification cards while on campus grounds. Digital credentials feature cryptographic QR codes verified against active enrollment status. Lost or damaged cards should be reported immediately to the Registrar Desk.',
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
  const [items, setItems] = useState<AnnouncementItem[]>(announcements);
  const [selectedAnnouncement, setSelectedAnnouncement] = useState<AnnouncementItem | null>(null);
  const [showAll, setShowAll] = useState(false);
  const isAmharic = currentLang === 'am';

  useEffect(() => {
    let isMounted = true;
    async function fetchAnnouncements() {
      try {
        const res = await fetch('/api/v1/communications/announcements/feed?isPublicOnly=true');
        if (res.ok) {
          const data = await res.json();
          if (isMounted && Array.isArray(data) && data.length > 0) {
            const mapped = data.map((a: any) => ({
              id: a.id,
              title: a.title,
              titleAmharic: a.titleAmharic,
              category: a.category || 'General',
              publishedAt: (a.publishedAt ? new Date(a.publishedAt).toISOString().split('T')[0] as string : null) || 'Recent',
              excerpt: a.content ? a.content.substring(0, 140) + '...' : '',
              excerptAmharic: a.contentAmharic ? a.contentAmharic.substring(0, 140) + '...' : '',
              content: a.content || '',
              targetAudience: a.targetAudience || 'PUBLIC',
              pinned: !!a.pinned,
            }));
            setItems(mapped);
          }
        }
      } catch {
        // Keep sample announcements
      }
    }
    fetchAnnouncements();
    return () => {
      isMounted = false;
    };
  }, []);

  const displayedItems = showAll ? items : items.slice(0, 3);

  return (
    <section id="announcements" className="py-20 bg-white border-b border-emerald-950/10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-3">
            <span className="text-xs font-black uppercase tracking-[0.25em] text-[#D99B26]">
              {isAmharic ? 'ተቋማዊ ማስታወቂያዎች' : 'INSTITUTIONAL NOTICEBOARD'}
            </span>
            <h2 className="font-serif text-3xl sm:text-4xl font-black text-[#0C3B2E] tracking-tight">
              {isAmharic ? 'የቅርብ ጊዜ ዜናዎችና ማስታወቂያዎች' : 'Latest News & Announcements'}
            </h2>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed font-sans max-w-2xl">
              {isAmharic
                ? 'ከአካዳሚው አስተዳደር እና ሬጅስትራር ጽሕፈት ቤት የሚወጡ ይፋዊ መረጃዎች።'
                : 'Direct public announcements regarding admissions, academic milestones, and institutional policies.'}
            </p>
          </div>

          {/* View All Button */}
          {items.length > 3 && (
            <button
              type="button"
              onClick={() => setShowAll(!showAll)}
              className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#0C3B2E] hover:text-[#D99B26] transition-colors pb-1 border-b-2 border-[#0C3B2E] hover:border-[#D99B26]"
            >
              <span>{showAll ? 'Show Fewer Notices' : 'View All Bulletins'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* State container */}
        <Card state={state} emptyTitle="No Recent Bulletins" emptyDescription="All announcements are up to date.">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 p-6">
            {displayedItems.map((item) => {
              const title = isAmharic && item.titleAmharic ? item.titleAmharic : item.title;
              const excerpt = isAmharic && item.excerptAmharic ? item.excerptAmharic : item.excerpt;

              return (
                <div
                  key={item.id}
                  className="rounded-2xl border border-emerald-900/10 bg-white p-6 flex flex-col justify-between hover:border-[#0B3A2C]/40 hover:shadow-xl hover:-translate-y-0.5 transition-all duration-300 group shadow-xs"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {item.pinned && (
                          <span className="px-2 py-0.5 rounded-md bg-amber-100/80 text-amber-900 text-[10px] font-black uppercase tracking-wider border border-amber-200/60">
                            ★ Featured
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#D48B38] uppercase tracking-wider">
                          <Tag className="w-3 h-3 text-[#D48B38]" />
                          {item.category}
                        </span>
                      </div>
                      <span className="flex items-center gap-1 text-xs text-slate-400 font-medium shrink-0">
                        <Calendar className="w-3 h-3" />
                        {item.publishedAt}
                      </span>
                    </div>

                    <h4 className="text-base sm:text-lg font-bold text-[#0B3A2C] group-hover:text-[#D48B38] transition-colors font-serif leading-snug">
                      {title}
                    </h4>

                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed line-clamp-3">
                      {excerpt}
                    </p>
                  </div>

                  <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between">
                    <span className="px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider bg-slate-100/80 text-slate-600">
                      {item.targetAudience}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedAnnouncement(item)}
                      className="inline-flex items-center text-xs font-bold text-[#0B3A2C] group-hover:text-[#D48B38] transition-colors cursor-pointer"
                    >
                      <span>{isAmharic ? 'ሙሉውን አንብብ' : 'Read Notice'}</span>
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-emerald-900/10">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-[#D99B26]">
                {selectedAnnouncement.category} • {selectedAnnouncement.publishedAt}
              </span>
              <button
                type="button"
                onClick={() => setSelectedAnnouncement(null)}
                className="text-slate-400 hover:text-slate-700 p-1 text-lg font-bold"
                aria-label="Close modal"
              >
                ✕
              </button>
            </div>
            <h3 className="text-xl font-bold text-[#0C3B2E] font-serif">
              {isAmharic && selectedAnnouncement.titleAmharic
                ? selectedAnnouncement.titleAmharic
                : selectedAnnouncement.title}
            </h3>
            <p className="text-sm text-slate-700 leading-relaxed font-sans">
              {selectedAnnouncement.content}
            </p>
            <div className="pt-3 border-t border-slate-100 flex justify-end">
              <Button
                variant="primary"
                size="sm"
                onClick={() => setSelectedAnnouncement(null)}
                className="bg-[#0C3B2E] text-white"
              >
                Close Notice
              </Button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
