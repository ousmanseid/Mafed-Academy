'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { Bell, Calendar, Tag, ChevronRight, Check, ArrowRight, ExternalLink } from 'lucide-react';
import { Heading, Text } from '../ui/typography';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { cachedJsonFetch } from '@/lib/client-cache';

export interface AnnouncementItem {
  id: string;
  title: string;
  titleAmharic?: string;
  category: 'Admissions' | 'Academic' | 'Policy' | 'Event' | 'Vacancy' | string;
  publishedAt: string;
  excerpt: string;
  excerptAmharic?: string;
  content: string;
  targetAudience: 'PUBLIC' | 'APPLICANTS' | 'PARENTS' | string;
  pinned?: boolean;
  vacancyId?: string | null;
  applyPath?: string | null;
  deadlineDate?: string | null;
}

export interface AnnouncementsFeedProps {
  currentLang?: 'en' | 'am';
  announcements?: AnnouncementItem[];
  state?: 'empty' | 'loading' | 'error' | 'unauthorized' | 'partial' | 'success';
}

export const AnnouncementsFeed: React.FC<AnnouncementsFeedProps> = ({
  currentLang = 'en',
  announcements = [],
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
        const res = await cachedJsonFetch<any>('/api/v1/communications/announcements/feed?isPublicOnly=true', {
          ttlMs: 30_000,
        });
        if (res.ok) {
          const data = res.data;
          if (isMounted && Array.isArray(data) && data.length > 0) {
            const mapped = data.map((a: any) => {
              const filter =
                a.audienceFilterJson && typeof a.audienceFilterJson === 'object'
                  ? a.audienceFilterJson
                  : {};
              const rawContent = a.content || a.bodySanitized || '';
              const vacancyId = a.vacancyId || filter.vacancyId || null;
              const applyPath =
                a.applyPath || filter.applyPath || (vacancyId ? `/vacancies/${vacancyId}` : null);
              return {
                id: a.id,
                title: a.title,
                titleAmharic: a.titleAmharic,
                category: a.category || filter.category || 'General',
                publishedAt:
                  (a.publishedAt ? new Date(a.publishedAt).toISOString().split('T')[0] : null) ||
                  'Recent',
                excerpt: rawContent
                  ? rawContent.slice(0, 140) + (rawContent.length > 140 ? '...' : '')
                  : '',
                excerptAmharic: a.contentAmharic ? a.contentAmharic.substring(0, 140) + '...' : '',
                content: rawContent,
                targetAudience: a.targetAudience || filter.targetAudience || a.audienceScope || 'PUBLIC',
                pinned: Boolean(a.pinned || filter.pinned),
                vacancyId,
                applyPath,
                deadlineDate: a.deadlineDate || filter.deadlineDate || null,
              };
            });
            setItems(mapped);
          }
        }
      } catch {
        // Leave the feed empty; no fabricated fallback is permitted.
      }
    }
    fetchAnnouncements();
    return () => {
      isMounted = false;
    };
  }, []);

  const displayedItems = showAll ? items : items.slice(0, 3);

  return (
    <section id="announcements" className="py-20 bg-white border-b border-[#0B1843]/10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-3">
            <span className="text-xs font-black uppercase tracking-[0.22em] text-[#540518]">
              {isAmharic ? 'ተቋማዊ ማስታወቂያዎች' : 'INSTITUTIONAL NOTICEBOARD'}
            </span>
            <h2 className="font-serif text-3xl sm:text-4xl font-bold text-[#0B1843] tracking-tight">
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
              className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#0B1843] hover:text-[#B07D4F] transition-colors pb-1 border-b-2 border-[#0B1843] hover:border-[#B07D4F]"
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
                  className="rounded-2xl border border-[#0B1843]/10 bg-white p-6 flex flex-col justify-between hover:border-[#0B1843]/40 hover:shadow-xl hover:-translate-y-0.5 transition-all duration-300 group shadow-xs"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {item.pinned && (
                          <span className="px-2 py-0.5 rounded-md bg-[#FBF3F5] text-[#540518] text-[10px] font-black uppercase tracking-wider border border-[#EED3DA]">
                            Featured
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#540518] uppercase tracking-wider">
                          <Tag className="w-3 h-3 text-[#540518]" />
                          {item.category}
                        </span>
                      </div>
                      <span className="flex items-center gap-1 text-xs text-slate-400 font-medium shrink-0">
                        <Calendar className="w-3 h-3" />
                        {item.publishedAt}
                      </span>
                    </div>

                    <h4 className="text-base sm:text-lg font-bold text-[#0B1843] group-hover:text-[#540518] transition-colors font-serif leading-snug">
                      {title}
                    </h4>

                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed line-clamp-3">
                      {excerpt}
                    </p>
                  </div>

                  <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between gap-2">
                    <span className="px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider bg-slate-100/80 text-slate-600">
                      {item.targetAudience}
                    </span>
                    <div className="flex items-center gap-3">
                      {item.applyPath && (
                        <Link
                          href={item.applyPath}
                          className="inline-flex items-center text-xs font-bold text-[#B07D4F] hover:text-[#0B1843] transition-colors"
                        >
                          Apply Now
                        </Link>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedAnnouncement(item)}
                        className="inline-flex items-center text-xs font-bold text-[#0B1843] group-hover:text-[#B07D4F] transition-colors cursor-pointer"
                      >
                        <span>{isAmharic ? 'ሙሉውን አንብብ' : 'Read Notice'}</span>
                        <ChevronRight className="w-3.5 h-3.5 ml-0.5" />
                      </button>
                    </div>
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
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-[#0B1843]/10">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-[#B07D4F]">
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
            <h3 className="text-xl font-bold text-[#0B1843] font-serif">
              {isAmharic && selectedAnnouncement.titleAmharic
                ? selectedAnnouncement.titleAmharic
                : selectedAnnouncement.title}
            </h3>
            <p className="text-sm text-slate-700 leading-relaxed font-sans whitespace-pre-line">
              {selectedAnnouncement.content}
            </p>
            {selectedAnnouncement.deadlineDate && (
              <p className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                Application Deadline: {selectedAnnouncement.deadlineDate}
              </p>
            )}
            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
              {selectedAnnouncement.applyPath ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={selectedAnnouncement.applyPath}
                    onClick={() => setSelectedAnnouncement(null)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#540518] text-white text-xs font-bold hover:bg-[#3D0311] transition-colors"
                  >
                    <span>View Vacancy &amp; Apply</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Link>
                  <Link
                    href="/vacancies/track"
                    onClick={() => setSelectedAnnouncement(null)}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-[#0B1843] hover:bg-slate-50 transition-colors"
                  >
                    <span>Track Application</span>
                  </Link>
                </div>
              ) : (
                <span />
              )}
              <Button
                variant="primary"
                size="sm"
                onClick={() => setSelectedAnnouncement(null)}
                className="bg-[#0B1843] text-white"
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
