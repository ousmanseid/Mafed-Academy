import type { Metadata } from 'next';
import Image from 'next/image';
import Link from '@/components/ui/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { NewsBody, formatNewsDate, newsPhoto, newsSummary } from '@/components/landing/news-content';
import { getNewsArticle } from '@/components/landing/news-server';
import { siteButtonClass } from '@/components/landing/site-button';

export const dynamic = 'force-dynamic';

type Props = { params: { id: string } };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const article = await getNewsArticle(params.id).catch(() => null);
  if (!article) return { title: 'News | MAFED Academy' };
  return {
    title: `${article.item.title} | MAFED Academy`,
    description: newsSummary(article.item.body, 155),
  };
}

export default async function NewsArticlePage({ params }: Props) {
  const article = await getNewsArticle(params.id);
  if (!article) notFound();
  const { item, newer, older } = article;

  return (
    <article className="bg-[#FAF9F6] pb-16">
      <header className="relative isolate overflow-hidden border-b-4 border-[#540518] bg-[#0B1843]">
        <Image src={newsPhoto(item.category)} alt="" fill priority sizes="100vw" className="-z-10 object-cover opacity-25" />
        <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:py-20">
          <Link
            href="/news"
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#DFB478] underline-offset-4 hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            All news
          </Link>
          <h1 className="mt-6 break-words font-serif text-3xl font-bold leading-tight tracking-tight text-white sm:text-4xl lg:text-5xl lg:leading-[1.15]">
            {item.title}
          </h1>
          <p className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] text-slate-100">
            <span className="font-semibold">{item.category}</span>
            <span aria-hidden="true" className="h-3.5 w-px bg-white/40" />
            <span>
              Published <time dateTime={item.publishedAt}>{formatNewsDate(item.publishedAt)}</time>
            </span>
          </p>
        </div>
      </header>

      <div className="mx-auto max-w-4xl px-4 sm:px-6">
        <div className="py-10 lg:py-14">
          <div className="max-w-[44rem]">
            <NewsBody body={item.body} />
            {(item.applyPath || item.deadlineDate) && (
              <div className="mt-10 flex flex-wrap items-center gap-x-5 gap-y-4 rounded-2xl border border-[#D4DCF0] bg-white p-5 sm:p-6">
                {item.deadlineDate && (
                  <p className="text-[15px] text-slate-700">
                    Apply by <strong className="text-[#0B1843]">{formatNewsDate(item.deadlineDate)}</strong>
                  </p>
                )}
                {item.applyPath && (
                  <Link href={item.applyPath} className={`${siteButtonClass} sm:ml-auto`}>
                    View vacancy and apply
                  </Link>
                )}
              </div>
            )}
          </div>
        </div>

        {(newer || older) && (
          <nav aria-label="More announcements" className="grid gap-4 border-t border-[#D4DCF0] pt-8 sm:grid-cols-2">
            {[
              { link: newer, label: 'Newer', Icon: ArrowLeft, end: false },
              { link: older, label: 'Older', Icon: ArrowRight, end: true },
            ].map(({ link, label, Icon, end }) =>
              link ? (
                <Link
                  key={label}
                  href={`/news/${link.id}`}
                  className={`group rounded-2xl border border-[#D4DCF0] bg-white p-5 transition-colors hover:border-[#0B1843] ${
                    end ? 'sm:col-start-2 sm:text-right' : ''
                  }`}
                >
                  <span className={`flex items-center gap-2 text-sm text-slate-500 ${end ? 'sm:flex-row-reverse' : ''}`}>
                    <Icon className="h-4 w-4 text-[#8A5F38]" aria-hidden="true" />
                    {label}
                  </span>
                  <span className="mt-2 line-clamp-2 break-words font-serif font-bold leading-snug text-[#0B1843] group-hover:text-[#540518]">
                    {link.title}
                  </span>
                </Link>
              ) : null,
            )}
          </nav>
        )}
      </div>
    </article>
  );
}
