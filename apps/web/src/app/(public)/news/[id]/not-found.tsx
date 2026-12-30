import Link from '@/components/ui/link';
import { siteButtonClass } from '@/components/landing/site-button';

export default function NewsNotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 bg-[#FAF9F6] px-4 py-16 text-center">
      <h1 className="font-serif text-2xl font-bold text-[#0B1843] sm:text-3xl">This announcement is not available</h1>
      <p className="max-w-md text-base leading-relaxed text-slate-600">
        It may have been withdrawn, or its closing date may have passed.
      </p>
      <Link href="/news" className={siteButtonClass}>
        See all news
      </Link>
    </div>
  );
}
