'use client';

import Link from '@/components/ui/link';
import { siteButtonClass } from '@/components/landing/site-button';

export default function NewsError({ reset }: { reset: () => void }) {
  return (
    <div role="alert" className="flex min-h-[60vh] flex-col items-center justify-center gap-4 bg-[#FAF9F6] px-4 py-16 text-center">
      <h1 className="font-serif text-2xl font-bold text-[#0B1843] sm:text-3xl">The news could not be loaded</h1>
      <p className="max-w-md text-base leading-relaxed text-slate-600">Please try again in a moment.</p>
      <div className="flex flex-wrap items-center justify-center gap-4">
        <button type="button" onClick={reset} className={siteButtonClass}>
          Try again
        </button>
        <Link href="/" className="text-sm font-semibold text-[#0B1843] underline underline-offset-4">
          Go to the home page
        </Link>
      </div>
    </div>
  );
}
