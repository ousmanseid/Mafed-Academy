'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from '@/components/ui/link';
import { ArrowRight } from 'lucide-react';
import { cachedJsonFetch } from '@/lib/client-cache';
import { LeadStory, NoNews, StoryCard } from './news-cards';
import type { NewsItem, NewsList } from './news-content';

export interface AnnouncementsFeedProps {
  currentLang?: 'en' | 'am';
  /** Shown at once instead of being loaded. */
  announcements?: NewsItem[];
}

/** Latest public news on the home page. The full list is at /news. */
export const AnnouncementsFeed: React.FC<AnnouncementsFeedProps> = ({ currentLang = 'en', announcements }) => {
  const [items, setItems] = useState<NewsItem[] | null>(announcements ?? null);
  const [failed, setFailed] = useState(false);
  const isAmharic = currentLang === 'am';

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const response = await cachedJsonFetch<NewsList>('/api/v1/public/news?pageSize=4', { ttlMs: 30_000 });
      if (!response.ok || !Array.isArray(response.data?.items)) throw new Error('News could not be loaded');
      setItems(response.data.items);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    if (!announcements) void load();
  }, [announcements, load]);

  const [lead, ...others] = items ?? [];

  return (
    <section aria-labelledby="news-heading" className="border-b border-[#0B1843]/10 bg-[#FAF9F6] py-16 sm:py-20">
      <div className="mx-auto max-w-7xl space-y-10 px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div className="max-w-2xl space-y-3">
            <h2 id="news-heading" className="font-serif text-3xl font-bold tracking-tight text-[#0B1843] sm:text-4xl">
              {isAmharic ? 'የቅርብ ጊዜ ዜናዎችና ማስታወቂያዎች' : 'News & Announcements'}
            </h2>
            <p className="text-base leading-relaxed text-slate-600">
              {isAmharic
                ? 'ከአካዳሚው አስተዳደር እና ሬጅስትራር ጽሕፈት ቤት የሚወጡ ይፋዊ መረጃዎች።'
                : 'Official notices from the school about admissions, classes, events and vacancies.'}
            </p>
          </div>
          <Link
            href="/news"
            className="inline-flex shrink-0 items-center gap-2 self-start border-b-2 border-[#540518] pb-1 text-sm font-semibold text-[#0B1843] transition-colors hover:text-[#540518]"
          >
            All news
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        {failed ? (
          <div role="alert" className="rounded-2xl border border-[#D4DCF0] bg-white px-6 py-12 text-center">
            <p className="text-[15px] text-slate-700">The news could not be loaded.</p>
            <button
              type="button"
              onClick={() => void load()}
              className="mt-4 inline-flex min-h-[44px] items-center rounded-lg border border-[#0B1843] px-5 text-sm font-semibold text-[#0B1843] hover:bg-[#0B1843] hover:text-white"
            >
              Try again
            </button>
          </div>
        ) : items === null ? (
          <div role="status" className="rounded-2xl border border-[#D4DCF0] bg-white">
            <span className="sr-only">Loading news</span>
            <div className="h-72 rounded-2xl bg-slate-200/60 motion-safe:animate-pulse" />
          </div>
        ) : !lead ? (
          <NoNews />
        ) : (
          <div className="space-y-6">
            <LeadStory item={lead} />
            {others.length > 0 && (
              <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {others.map((item) => (
                  <StoryCard key={item.id} item={item} />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
