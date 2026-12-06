import { BrandMark } from "@/components/BrandMark";

export type PageSkeletonVariant = "overview" | "table" | "split";

export function KpiStripSkeleton({ columns = 4 }: { columns?: 2 | 4 }) {
  return (
    <div
      className={
        columns === 4
          ? "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
          : "grid grid-cols-2 gap-3 lg:grid-cols-4"
      }
      aria-busy="true"
    >
      {[0, 1, 2, 3].map((slot) => (
        <div
          key={slot}
          className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4"
        >
          <div className="best-skeleton h-3 w-24 rounded" />
          <div className="best-skeleton mt-3 h-7 w-16 rounded" />
          <div className="best-skeleton mt-2 h-3 w-32 rounded" />
        </div>
      ))}
    </div>
  );
}

export function RowsSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4" aria-busy="true">
      <div className="grid gap-3">
        {Array.from({ length: rows }).map((_, row) => (
          <div key={row} className="best-skeleton h-12 w-full rounded-lg" />
        ))}
      </div>
    </div>
  );
}

export function PageSkeleton({
  variant = "table",
  label = "Loading workspace",
}: {
  variant?: PageSkeletonVariant;
  label?: string;
}) {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label={label}>
      {/* Page Title & Action Strip */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-2">
          <div className="best-skeleton h-3 w-36 rounded" />
          <div className="best-skeleton h-7 w-56 rounded-lg sm:w-64" />
        </div>
        <div className="best-skeleton h-10 w-36 rounded-lg" />
      </div>

      {/* 4-Column Telemetry Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((slot) => (
          <div
            key={slot}
            className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4 shadow-[0_1px_2px_rgba(15,20,30,0.04)]"
          >
            <div className="best-skeleton h-3 w-24 rounded" />
            <div className="best-skeleton mt-3 h-7 w-16 rounded" />
            <div className="best-skeleton mt-2 h-3 w-32 rounded" />
          </div>
        ))}
      </div>

      {variant === "overview" || variant === "split" ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-5 shadow-[0_1px_2px_rgba(15,20,30,0.04)] lg:col-span-2">
            <div className="best-skeleton h-5 w-44 rounded" />
            <div className="mt-4 grid gap-3">
              <div className="best-skeleton h-12 w-full rounded-lg" />
              <div className="best-skeleton h-12 w-full rounded-lg" />
              <div className="best-skeleton h-12 w-full rounded-lg" />
            </div>
          </div>
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-5 shadow-[0_1px_2px_rgba(15,20,30,0.04)]">
            <div className="best-skeleton h-5 w-36 rounded" />
            <div className="mt-4 grid gap-3">
              <div className="best-skeleton h-11 w-full rounded-lg" />
              <div className="best-skeleton h-11 w-full rounded-lg" />
              <div className="best-skeleton h-11 w-full rounded-lg" />
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-5 shadow-[0_1px_2px_rgba(15,20,30,0.04)]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hairline)] pb-4">
            <div className="best-skeleton h-10 w-full rounded-lg sm:w-72" />
            <div className="flex gap-2">
              <div className="best-skeleton h-10 w-24 rounded-lg" />
              <div className="best-skeleton h-10 w-24 rounded-lg" />
            </div>
          </div>
          <div className="mt-4 grid gap-3">
            <div className="best-skeleton h-12 w-full rounded-lg" />
            <div className="best-skeleton h-12 w-full rounded-lg" />
            <div className="best-skeleton h-12 w-full rounded-lg" />
            <div className="best-skeleton h-12 w-full rounded-lg" />
          </div>
        </div>
      )}
    </div>
  );
}

export function ShellRouteSkeleton() {
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--canvas)] pb-24 md:pb-10">
      <header className="sticky top-0 z-40 border-b border-[var(--hairline)] bg-[var(--surface)]/90 backdrop-blur-md">
        <div className="pb-circuit-hairline" aria-hidden="true" />
        <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-4 px-4 lg:px-8">
          <BrandMark />
          <div className="hidden items-center gap-2 md:flex" aria-hidden="true">
            <div className="best-skeleton h-8 w-20 rounded-lg" />
            <div className="best-skeleton h-8 w-24 rounded-lg" />
            <div className="best-skeleton h-8 w-20 rounded-lg" />
            <div className="best-skeleton h-8 w-20 rounded-lg" />
          </div>
          <div className="flex items-center gap-2" aria-hidden="true">
            <div className="best-skeleton hidden h-7 w-24 rounded-full sm:block" />
            <div className="best-skeleton h-10 w-10 rounded-lg sm:w-20" />
            <div className="best-skeleton h-10 w-10 rounded-lg sm:w-24" />
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-6 px-4 pt-6 lg:px-8 lg:pt-8">
        <PageSkeleton variant="overview" />
      </main>

      <div
        aria-hidden="true"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-[var(--hairline)] bg-[var(--surface)]/95 px-2 pt-1.5 pb-[calc(6px+env(safe-area-inset-bottom))] backdrop-blur-md md:hidden"
      >
        {[0, 1, 2, 3].map((slot) => (
          <div key={slot} className="flex min-h-11 flex-col items-center justify-center gap-1.5">
            <div className="best-skeleton h-4 w-4 rounded" />
            <div className="best-skeleton h-2.5 w-12 rounded" />
          </div>
        ))}
      </div>
    </div>
  );
}
