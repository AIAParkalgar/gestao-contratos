/** Esqueleto mostrado de imediato ao mudar de página, enquanto os dados chegam. */
export default function PageSkeleton() {
  return (
    <div className="animate-pulse space-y-6" aria-busy="true" aria-live="polite">
      <span className="sr-only">A carregar…</span>
      <div className="space-y-2">
        <div className="h-6 w-64 bg-neutral-200" />
        <div className="h-4 w-96 max-w-full bg-neutral-100" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="card h-24 p-4">
            <div className="h-3 w-24 bg-neutral-100" />
            <div className="mt-3 h-6 w-16 bg-neutral-200" />
          </div>
        ))}
      </div>
      <div className="card p-5">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex gap-4 border-b border-neutral-100 py-3 last:border-0">
            <div className="h-4 w-1/4 bg-neutral-200" />
            <div className="h-4 w-1/6 bg-neutral-100" />
            <div className="h-4 w-1/5 bg-neutral-100" />
            <div className="ml-auto h-4 w-20 bg-neutral-100" />
          </div>
        ))}
      </div>
    </div>
  );
}
