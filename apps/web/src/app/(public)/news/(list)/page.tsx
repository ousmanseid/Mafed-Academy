import Link from '@/components/ui/link';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { LeadStory, NoNews, StoryCard } from '@/components/landing/news-cards';
import { getNewsList } from '@/components/landing/news-server';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'News & Announcements | MAFED Academy',
  description: 'Official news and announcements from MAFED Academy, Bole Bulbula, Addis Ababa.',
};

type Search = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? '';

function hrefFor(category: string, page = 1): string {
  const query = new URLSearchParams();
  if (category) query.set('category', category);
  if (page > 1) query.set('page', String(page));
  const text = query.toString();
  return text ? `/news?${text}` : '/news';
}

export default async function NewsPage({ searchParams }: { searchParams: Search }) {
  const category = one(searchParams.category).slice(0, 60);
  const list = await getNewsList(Number(one(searchParams.page)) || 1, category);
  const [lead, ...others] = list.items;
  const pageLink =
    'inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#D4DCF0] bg-white px-4 text-sm font-semibold text-[#0B1843] transition-colors hover:border-[#0B1843]';

  return (
    <div className="bg-[#FAF9F6]">
      <div className="border-b-4 border-[#540518] bg-[#0B1843] px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
        <div className="mx-auto max-w-7xl space-y-3">
          <h1 className="font-serif text-3xl font-bold tracking-tight text-white sm:text-5xl">News &amp; Announcements</h1>
          <p className="max-w-2xl text-base leading-relaxed text-slate-200">
            Official notices from the school about admissions, classes, events and vacancies.
          </p>
        </div>
      </div>

      <div className="mx-auto max-w-7xl space-y-8 px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        {list.categories.length > 1 && (
          <nav aria-label="News categories" className="flex flex-wrap gap-2">
            {['', ...list.categories].map((name) => {
              const active = name.toLowerCase() === category.toLowerCase();
              return (
                <Link
                  key={name || 'all'}
                  href={hrefFor(name)}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex min-h-[40px] items-center rounded-full border px-4 text-sm font-semibold transition-colors ${
                    active
                      ? 'border-[#0B1843] bg-[#0B1843] text-white'
                      : 'border-[#D4DCF0] bg-white text-[#0B1843] hover:border-[#0B1843]'
                  }`}
                >
                  {name || 'All'}
                </Link>
              );
            })}
          </nav>
        )}

        {!lead ? (
          <NoNews>
            {category ? (
              <>
                There is nothing in this category at the moment.{' '}
                <Link href="/news" className="font-semibold text-[#0B1843] underline underline-offset-2">
                  See all news
                </Link>
              </>
            ) : undefined}
          </NoNews>
        ) : (
          <div className="space-y-6">
            <LeadStory item={lead} headingLevel="h2" />
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {others.map((item) => (
                <StoryCard key={item.id} item={item} headingLevel="h2" />
              ))}
            </div>
          </div>
        )}

        {list.totalPages > 1 && (
          <nav aria-label="News pages" className="flex flex-wrap items-center justify-between gap-4 border-t border-[#D4DCF0] pt-6">
            {list.page > 1 ? (
              <Link href={hrefFor(category, list.page - 1)} className={pageLink}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Newer
              </Link>
            ) : (
              <span />
            )}
            <span className="text-sm text-slate-600">
              Page {list.page} of {list.totalPages}
            </span>
            {list.page < list.totalPages ? (
              <Link href={hrefFor(category, list.page + 1)} className={pageLink}>
                Older
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            ) : (
              <span />
            )}
          </nav>
        )}
      </div>
    </div>
  );
}
