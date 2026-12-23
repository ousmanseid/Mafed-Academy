import { cache } from 'react';
import { headers } from 'next/headers';
import { getBackendApiBaseUrl } from '@/lib/server/api-proxy';
import type { NewsArticle, NewsList } from './news-content';

/** Server-side read of the public news API. Null means "not found"; other failures throw. */
async function readNews<T>(path: string): Promise<T | null> {
  const forwardedFor = headers().get('x-forwarded-for');
  const response = await fetch(`${getBackendApiBaseUrl()}/public/news${path}`, {
    cache: 'no-store', // a withdrawn notice must disappear at once
    headers: forwardedFor ? { 'x-forwarded-for': forwardedFor } : {},
    signal: AbortSignal.timeout(15_000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`News request failed (${response.status})`);
  return (await response.json()) as T;
}

export async function getNewsList(page: number, category: string): Promise<NewsList> {
  const query = new URLSearchParams({ page: String(page), pageSize: '10' });
  if (category) query.set('category', category);
  const list = await readNews<NewsList>(`?${query}`);
  if (!list) throw new Error('News request failed (404)');
  return list;
}

/** Cached for one request, so the page and its metadata share a single read. */
export const getNewsArticle = cache(async (id: string): Promise<NewsArticle | null> =>
  /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ? readNews<NewsArticle>(`/${id}`) : null,
);
