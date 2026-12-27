import type { Metadata } from 'next';
import { NewsletterLinkAction } from '@/components/landing/newsletter-link-action';

// The address of this page holds a private token: keep it out of search engines and Referer headers.
export const metadata: Metadata = {
  title: 'Confirm your subscription | MAFED Academy',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function Page({ searchParams }: { searchParams: { token?: string | string[] } }) {
  const token = typeof searchParams.token === 'string' ? searchParams.token : '';
  return <NewsletterLinkAction action="confirm" token={token} />;
}
