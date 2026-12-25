export default function LoadingSkeleton() {
  return (
    <section
      aria-label="Memuat informasi video"
      aria-busy="true"
      className="animate-fade-in-up rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-[#11161d]"
    >
      <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
        <div className="md:col-span-5">
          <div className="skeleton-shimmer aspect-video w-full rounded-xl" />
          <div className="mt-3 flex items-center gap-2">
            <div className="skeleton-shimmer h-5 w-20 rounded-full" />
            <div className="skeleton-shimmer h-4 w-28 rounded" />
          </div>
        </div>

        <div className="space-y-4 md:col-span-7">
          <div className="space-y-2">
            <div className="skeleton-shimmer h-5 w-11/12 rounded" />
            <div className="skeleton-shimmer h-5 w-3/4 rounded" />
            <div className="skeleton-shimmer h-4 w-1/2 rounded" />
          </div>

          <div className="flex gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
            <div className="skeleton-shimmer h-9 w-28 rounded-lg" />
            <div className="skeleton-shimmer h-9 w-28 rounded-lg" />
          </div>

          <div className="space-y-2.5">
            <div className="skeleton-shimmer h-14 w-full rounded-xl" />
            <div className="skeleton-shimmer h-14 w-full rounded-xl" />
            <div className="skeleton-shimmer h-14 w-full rounded-xl" />
          </div>
        </div>
      </div>
    </section>
  );
}
