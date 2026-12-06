"use client";

import { usePathname } from "next/navigation";
import { BrandMark } from "@/components/BrandMark";

export type PageSkeletonVariant =
  | "overview"
  | "directory"
  | "checkin"
  | "campaigns"
  | "automations"
  | "email"
  | "sync"
  | "staff";

export function resolveRouteSkeletonVariant(pathname: string | null | undefined): PageSkeletonVariant {
  if (!pathname || pathname === "/") return "overview";
  if (pathname.startsWith("/participants")) return "directory";
  if (pathname.startsWith("/checkin")) return "checkin";
  if (pathname.startsWith("/campaigns")) return "campaigns";
  if (pathname.startsWith("/automations")) return "automations";
  if (pathname.startsWith("/email")) return "email";
  if (pathname.startsWith("/sync")) return "sync";
  if (pathname.startsWith("/staff")) return "staff";
  return "overview";
}

function HeaderSkeleton({ actionWidths = [132] }: { actionWidths?: number[] }) {
  return (
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div className="space-y-2">
        <div className="best-skeleton h-3 w-40 rounded" />
        <div className="best-skeleton h-7 w-60 rounded-lg sm:w-72" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {actionWidths.map((w, idx) => (
          <div
            key={idx}
            className="best-skeleton h-11 rounded-lg"
            style={{ width: `${w}px` }}
          />
        ))}
      </div>
    </div>
  );
}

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

export function RowsSkeleton({ rows = 5 }: { rows?: number }) {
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
  variant,
  label,
}: {
  variant?: PageSkeletonVariant;
  label?: string;
}) {
  const pathname = usePathname();
  const activeVariant = variant ?? resolveRouteSkeletonVariant(pathname);

  return (
    <div
      className="flex flex-col gap-6"
      aria-busy="true"
      aria-label={label ?? `Loading ${activeVariant} workspace`}
    >
      {activeVariant === "overview" && (
        <>
          <HeaderSkeleton actionWidths={[180, 148]} />
          <KpiStripSkeleton columns={4} />
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-2">
                <div className="best-skeleton h-5 w-44 rounded" />
                <div className="best-skeleton h-3.5 w-64 rounded" />
              </div>
              <div className="best-skeleton h-11 w-44 rounded-lg" />
            </div>
            <div className="best-skeleton mt-4 h-2 w-full rounded-full" />
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-5 lg:col-span-2">
              <div className="best-skeleton h-5 w-44 rounded" />
              <div className="mt-4 grid gap-3">
                {[0, 1, 2, 3, 4].map((slot) => (
                  <div key={slot} className="best-skeleton h-12 w-full rounded-lg" />
                ))}
              </div>
            </div>
            <div className="grid gap-4">
              <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-5">
                <div className="best-skeleton h-5 w-36 rounded" />
                <div className="mt-4 grid gap-3">
                  <div className="best-skeleton h-8 w-full rounded-lg" />
                  <div className="best-skeleton h-8 w-full rounded-lg" />
                  <div className="best-skeleton h-8 w-full rounded-lg" />
                </div>
              </div>
              <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-5">
                <div className="best-skeleton h-5 w-36 rounded" />
                <div className="mt-4 grid gap-2.5">
                  <div className="best-skeleton h-7 w-full rounded-lg" />
                  <div className="best-skeleton h-7 w-full rounded-lg" />
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {activeVariant === "directory" && (
        <>
          <HeaderSkeleton actionWidths={[128, 128]} />
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="best-skeleton h-11 w-full rounded-lg sm:col-span-2" />
              <div className="best-skeleton h-11 w-full rounded-lg" />
              <div className="best-skeleton h-11 w-full rounded-lg" />
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="best-skeleton h-11 w-full rounded-lg" />
              <div className="best-skeleton h-11 w-full rounded-lg" />
              <div className="best-skeleton h-11 w-full rounded-lg" />
            </div>
          </div>
          <RowsSkeleton rows={5} />
          <div className="flex items-center justify-between rounded-xl border border-[var(--hairline)] bg-[var(--surface)] px-4 py-3">
            <div className="best-skeleton h-4 w-40 rounded" />
            <div className="flex gap-2">
              <div className="best-skeleton h-11 w-24 rounded-lg" />
              <div className="best-skeleton h-11 w-24 rounded-lg" />
            </div>
          </div>
        </>
      )}

      {activeVariant === "checkin" && (
        <>
          <HeaderSkeleton actionWidths={[144]} />
          <KpiStripSkeleton columns={2} />
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="best-skeleton h-11 w-full rounded-lg sm:max-w-sm" />
              <div className="flex flex-wrap gap-2">
                {[76, 108, 96, 84].map((w, idx) => (
                  <div key={idx} className="best-skeleton h-11 rounded-lg" style={{ width: `${w}px` }} />
                ))}
              </div>
            </div>
          </div>
          <RowsSkeleton rows={5} />
        </>
      )}

      {activeVariant === "campaigns" && (
        <>
          <HeaderSkeleton actionWidths={[164, 144]} />
          <KpiStripSkeleton columns={4} />
          <div className="flex gap-2 rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-1.5 sm:w-fit">
            <div className="best-skeleton h-10 w-32 rounded-lg" />
            <div className="best-skeleton h-10 w-32 rounded-lg" />
          </div>
          <RowsSkeleton rows={4} />
        </>
      )}

      {activeVariant === "automations" && (
        <>
          <HeaderSkeleton actionWidths={[136, 152]} />
          <KpiStripSkeleton columns={4} />
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-2">
                <div className="best-skeleton h-5 w-48 rounded" />
                <div className="best-skeleton h-3.5 w-72 rounded" />
              </div>
              <div className="best-skeleton h-11 w-40 rounded-lg" />
            </div>
          </div>
          <RowsSkeleton rows={3} />
          <RowsSkeleton rows={4} />
        </>
      )}

      {activeVariant === "email" && (
        <>
          <HeaderSkeleton actionWidths={[210, 110, 120]} />
          <KpiStripSkeleton columns={4} />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-5">
              <div className="best-skeleton h-5 w-40 rounded" />
              <div className="mt-4 grid gap-3">
                <div className="best-skeleton h-11 w-full rounded-lg" />
                <div className="best-skeleton h-11 w-full rounded-lg" />
                <div className="best-skeleton h-11 w-36 rounded-lg" />
              </div>
            </div>
            <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-5">
              <div className="best-skeleton h-5 w-44 rounded" />
              <div className="mt-4 grid gap-3">
                <div className="best-skeleton h-12 w-full rounded-lg" />
                <div className="best-skeleton h-12 w-full rounded-lg" />
              </div>
            </div>
          </div>
          <RowsSkeleton rows={4} />
        </>
      )}

      {activeVariant === "sync" && (
        <>
          <HeaderSkeleton actionWidths={[]} />
          <RowsSkeleton rows={6} />
        </>
      )}

      {activeVariant === "staff" && (
        <>
          <HeaderSkeleton actionWidths={[160, 136]} />
          <KpiStripSkeleton columns={4} />
          <RowsSkeleton rows={4} />
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-5">
            <div className="best-skeleton h-5 w-48 rounded" />
            <div className="mt-4 flex flex-wrap gap-3">
              <div className="best-skeleton h-11 w-48 rounded-lg" />
              <div className="best-skeleton h-11 w-44 rounded-lg" />
            </div>
          </div>
          <RowsSkeleton rows={5} />
        </>
      )}
    </div>
  );
}

export function ShellRouteSkeleton() {
  const pathname = usePathname();
  const variant = resolveRouteSkeletonVariant(pathname);

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--canvas)] md:h-dvh md:flex-row md:overflow-hidden">
      {/* Desktop Left Scrollable Sidebar Skeleton */}
      <aside
        aria-hidden="true"
        className="hidden md:flex md:w-64 md:shrink-0 md:flex-col md:border-r md:border-[var(--hairline)] md:bg-[var(--surface)]"
      >
        <div className="pb-circuit-hairline shrink-0" />
        <div className="flex h-16 shrink-0 items-center border-b border-[var(--hairline)] px-4">
          <BrandMark />
        </div>
        <div className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {[3, 3, 2].map((count, groupIdx) => (
            <div key={groupIdx} className="space-y-2">
              <div className="best-skeleton mx-2 h-3 w-20 rounded" />
              <div className="space-y-1.5">
                {Array.from({ length: count }).map((_, itemIdx) => (
                  <div key={itemIdx} className="best-skeleton h-10 w-full rounded-lg" />
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="shrink-0 border-t border-[var(--hairline)] p-3">
          <div className="best-skeleton h-12 w-full rounded-xl" />
        </div>
      </aside>

      {/* Right Scrollable Workspace Column */}
      <div className="flex min-w-0 flex-1 flex-col md:h-dvh md:overflow-hidden">
        <header className="sticky top-0 z-30 shrink-0 border-b border-[var(--hairline)] bg-[var(--surface)]/95 backdrop-blur-md">
          <div className="pb-circuit-hairline md:hidden" aria-hidden="true" />
          <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-3 px-4 md:px-8">
            <div className="md:hidden">
              <BrandMark />
            </div>
            <div className="hidden items-center gap-2 md:flex" aria-hidden="true">
              <div className="best-skeleton h-5 w-40 rounded" />
            </div>
            <div className="flex items-center gap-2" aria-hidden="true">
              <div className="best-skeleton hidden h-7 w-24 rounded-full sm:block" />
              <div className="best-skeleton h-10 w-10 rounded-lg sm:w-20" />
              <div className="best-skeleton h-10 w-10 rounded-lg sm:w-24" />
            </div>
          </div>
        </header>

        <main className="flex-1 md:overflow-y-auto">
          <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-4 pt-6 pb-24 md:px-8 md:pt-8 md:pb-10">
            <PageSkeleton variant={variant} />
          </div>
        </main>
      </div>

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
