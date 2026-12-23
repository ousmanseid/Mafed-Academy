export default function NewsLoading() {
  return (
    <div role="status" className="min-h-[70vh] bg-[#FAF9F6]">
      <span className="sr-only">Loading news</span>
      <div className="h-44 border-b-4 border-[#540518] bg-[#0B1843]" />
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="h-72 rounded-2xl bg-slate-200/70 motion-safe:animate-pulse" />
      </div>
    </div>
  );
}
