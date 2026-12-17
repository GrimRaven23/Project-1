/**
 * Route-level loading fallback for the root segment.
 *
 * Deliberately text-free: it renders before the I18nProvider's client state
 * is guaranteed to be interactive, so any label here would be locked to one
 * language. The skeleton is purely visual and marked aria-busy for assistive
 * tech.
 */
export default function RootLoading() {
  return (
    <div
      aria-busy="true"
      className="flex-1 animate-pulse p-4 sm:p-6 space-y-4"
      data-testid="route-loading"
    >
      <div className="h-7 w-56 rounded-lg bg-slate-200 dark:bg-slate-800" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="h-28 rounded-xl bg-slate-200 dark:bg-slate-800"
          />
        ))}
      </div>
      <div className="h-64 rounded-xl bg-slate-200 dark:bg-slate-800" />
    </div>
  );
}
