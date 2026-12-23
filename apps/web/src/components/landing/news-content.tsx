import React from 'react';

/** One public announcement as GET /public/news returns it. */
export interface NewsItem {
  id: string;
  title: string;
  category: string;
  publishedAt: string;
  body: string;
  applyPath: string | null;
  deadlineDate: string | null;
}

export interface NewsList {
  items: NewsItem[];
  page: number;
  totalPages: number;
  total: number;
  categories: string[];
}

export interface NewsArticle {
  item: NewsItem;
  newer: { id: string; title: string } | null;
  older: { id: string; title: string } | null;
}

const TIME_ZONE = 'Africa/Addis_Ababa';

export function formatNewsDate(value: string): string {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: TIME_ZONE }).format(
    new Date(value),
  );
}

/**
 * Announcements have no pictures of their own, so the lead story and the article page show a general photo of
 * the school. It is decoration (empty alt text) and never presented as a picture of the event.
 */
export function newsPhoto(category: string): string {
  return category === 'Academic' || category === 'Vacancy'
    ? '/images/facility-classrooms.jpg'
    : '/images/campus-building.jpg';
}

const BULLET = /^[-•*]\s+/;
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' };

/** The text of an announcement, one entry per line. Markup is dropped: React shows the result as plain text. */
function toLines(body: string): string[] {
  return body
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<br\s*\/?>|<\/(p|div|li|ul|ol|h[1-6]|tr)>/gi, '\n')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/gi, (_, name: string) => ENTITIES[name.toLowerCase()] ?? ' ')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

export function newsSummary(body: string, maxLength = 170): string {
  const text = toLines(body)
    .map((line) => (BULLET.test(line) ? line.replace(BULLET, '').replace(/([^.!?;,])$/, '$1.') : line))
    .join(' ')
    .replace(/\s+/g, ' ');
  if (text.length <= maxLength) return text;
  const cut = text.slice(0, maxLength);
  const lastSpace = cut.lastIndexOf(' ');
  return `${cut.slice(0, lastSpace > maxLength * 0.6 ? lastSpace : maxLength).replace(/[\s,;:.]+$/, '')}…`;
}

type Block =
  | { kind: 'text'; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'details'; rows: Array<[string, string]> };

const DETAIL = /^([^:.!?]{2,48}):\s+(\S.*)$/;

/** Groups lines into paragraphs, bullet lists and "Label: value" tables (two such lines or more in a row). */
export function newsBlocks(body: string): Block[] {
  const lines = toLines(body);
  const blocks: Block[] = [];
  for (let i = 0; i < lines.length; ) {
    let end = i;
    while (end < lines.length && BULLET.test(lines[end]!)) end += 1;
    if (end > i) {
      blocks.push({ kind: 'list', items: lines.slice(i, end).map((line) => line.replace(BULLET, '')) });
      i = end;
      continue;
    }
    while (end < lines.length && DETAIL.test(lines[end]!)) end += 1;
    if (end - i >= 2) {
      const rows = lines.slice(i, end).map((line): [string, string] => {
        const match = DETAIL.exec(line)!;
        return [match[1]!, match[2]!];
      });
      blocks.push({ kind: 'details', rows });
      i = end;
      continue;
    }
    blocks.push({ kind: 'text', text: lines[i]! });
    i += 1;
  }
  return blocks;
}

export const NewsBody: React.FC<{ body: string }> = ({ body }) => (
  <div className="space-y-5 text-base leading-[1.8] text-slate-700 sm:text-[17px]">
    {newsBlocks(body).map((block, index) => {
      if (block.kind === 'list') {
        return (
          <ul key={index} className="list-disc space-y-2 pl-6 marker:text-[#B07D4F]">
            {block.items.map((item, i) => (
              <li key={i} className="break-words">{item}</li>
            ))}
          </ul>
        );
      }
      if (block.kind === 'details') {
        return (
          <dl key={index} className="divide-y divide-[#E4E9F5] border-y border-[#D4DCF0] text-[15px] leading-relaxed">
            {block.rows.map(([label, value], i) => (
              <div key={i} className="grid gap-1 py-3 sm:grid-cols-[13rem_1fr] sm:gap-6">
                <dt className="font-semibold text-[#0B1843]">{label}</dt>
                <dd className="min-w-0 break-words">{value}</dd>
              </div>
            ))}
          </dl>
        );
      }
      return (
        <p key={index} className={index === 0 ? 'break-words text-lg text-[#0B1843] sm:text-xl sm:leading-[1.7]' : 'break-words'}>
          {block.text}
        </p>
      );
    })}
  </div>
);
