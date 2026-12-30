import React from 'react';
import Image from 'next/image';
import Link from '@/components/ui/link';
import { ArrowRight } from 'lucide-react';
import { formatNewsDate, newsPhoto, newsSummary, type NewsItem } from './news-content';

const titleLink =
  'after:absolute after:inset-0 focus:outline-none focus-visible:after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-[#B07D4F]';

const Meta: React.FC<{ item: NewsItem }> = ({ item }) => (
  <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-slate-500">
    <span className="font-semibold text-[#540518]">{item.category}</span>
    <span aria-hidden="true" className="h-3 w-px bg-slate-300" />
    <time dateTime={item.publishedAt}>{formatNewsDate(item.publishedAt)}</time>
  </p>
);

const Deadline: React.FC<{ item: NewsItem }> = ({ item }) =>
  item.deadlineDate ? (
    <p className="text-[13px] font-semibold text-[#7A502C]">Apply by {formatNewsDate(item.deadlineDate)}</p>
  ) : null;

/** The first story: large headline beside a photo of the school. */
export const LeadStory: React.FC<{ item: NewsItem; headingLevel?: 'h2' | 'h3' }> = ({ item, headingLevel: Heading = 'h3' }) => (
  <article className="group relative grid overflow-hidden rounded-2xl border border-[#D4DCF0] bg-white transition-shadow hover:shadow-stitch-hover lg:grid-cols-[1.15fr_1fr]">
    <div className="relative aspect-[16/9] overflow-hidden bg-[#0B1843] lg:aspect-auto lg:min-h-[360px]">
      <Image
        src={newsPhoto(item.category)}
        alt=""
        fill
        sizes="(max-width: 1024px) 100vw, 55vw"
        className="object-cover transition-transform duration-700 motion-safe:group-hover:scale-[1.03]"
      />
    </div>
    <div className="flex flex-col justify-center gap-4 border-t-4 border-[#540518] p-6 sm:p-9 lg:border-l-4 lg:border-t-0">
      <Meta item={item} />
      <Heading className="break-words font-serif text-2xl font-bold leading-tight tracking-tight text-[#0B1843] sm:text-3xl">
        <Link href={`/news/${item.id}`} className={titleLink}>
          {item.title}
        </Link>
      </Heading>
      <p className="break-words text-base leading-relaxed text-slate-600">{newsSummary(item.body, 260)}</p>
      <Deadline item={item} />
      <span aria-hidden="true" className="inline-flex items-center gap-2 text-sm font-semibold text-[#0B1843] group-hover:text-[#540518]">
        Read the full story
        <ArrowRight className="h-4 w-4 transition-transform motion-safe:group-hover:translate-x-1" />
      </span>
    </div>
  </article>
);

export const StoryCard: React.FC<{ item: NewsItem; headingLevel?: 'h2' | 'h3' }> = ({ item, headingLevel: Heading = 'h3' }) => (
  <article className="group relative flex h-full flex-col gap-3 rounded-2xl border border-[#D4DCF0] bg-white p-6 transition-shadow hover:shadow-stitch-hover">
    <Meta item={item} />
    <Heading className="line-clamp-3 break-words font-serif text-lg font-bold leading-snug text-[#0B1843] group-hover:text-[#540518] sm:text-xl">
      <Link href={`/news/${item.id}`} className={titleLink}>
        {item.title}
      </Link>
    </Heading>
    <p className="line-clamp-4 break-words text-[15px] leading-relaxed text-slate-600">{newsSummary(item.body)}</p>
    <div className="mt-auto flex items-center justify-between gap-3 pt-3">
      <Deadline item={item} />
      <ArrowRight
        aria-hidden="true"
        className="ml-auto h-4 w-4 text-[#8A5F38] transition-transform motion-safe:group-hover:translate-x-1"
      />
    </div>
  </article>
);

export const NoNews: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <div className="rounded-2xl border border-[#D4DCF0] bg-white px-6 py-14 text-center">
    <p className="font-serif text-xl font-bold text-[#0B1843]">No announcements right now</p>
    <p className="mx-auto mt-2 max-w-md text-[15px] leading-relaxed text-slate-600">
      {children ?? 'New school notices will appear here as soon as they are published.'}
    </p>
  </div>
);
