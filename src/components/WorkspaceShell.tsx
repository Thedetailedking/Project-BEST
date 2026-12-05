"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import {
  Activity,
  CheckCircle2,
  ClipboardCheck,
  LogOut,
  Mail,
  ShieldAlert,
  Users,
} from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { ThemeToggle } from "@/components/ThemeProvider";
import { authUsersApi } from "@/features/auth/convexRef";

const ROLE_LABELS: Record<"super_admin" | "admin" | "checkin_staff", string> = {
  super_admin: "Super Admin",
  admin: "Operations Admin",
  checkin_staff: "Check-in Staff",
};

function WorkspaceSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading workspace">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
      <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-6">
        <div className="best-skeleton h-5 w-48 rounded" />
        <div className="best-skeleton mt-3 h-4 w-72 rounded" />
        <div className="mt-6 grid gap-3">
          <div className="best-skeleton h-12 w-full rounded-lg" />
          <div className="best-skeleton h-12 w-full rounded-lg" />
        </div>
      </div>
    </div>
  );
}

export function WorkspaceShell() {
  const router = useRouter();
  const currentUser = useQuery(authUsersApi.users.getCurrentUser, {});
  const { signOut } = useAuthActions();
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await signOut();
      router.replace("/sign-in");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--canvas)] pb-20 md:pb-8">
      <header className="sticky top-0 z-40 border-b border-[var(--hairline)] bg-[var(--canvas)]/85 backdrop-blur-md">
        <div className="pb-circuit-hairline" aria-hidden="true" />
        <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-4 px-4 md:px-8">
          <BrandMark />

          <nav aria-label="Workspace modules" className="hidden items-center gap-6 md:flex">
            <span className="inline-flex items-center gap-2 text-sm font-medium text-[var(--ink)]">
              <Activity className="h-4 w-4 text-[var(--primary-ink)]" strokeWidth={1.75} aria-hidden="true" />
              Control Plane
            </span>
            <span className="text-sm text-[var(--muted)]">Participants (Phase 3)</span>
            <span className="text-sm text-[var(--muted)]">Campaigns (Phase 5)</span>
            <span className="text-sm text-[var(--muted)]">Check-in (Phase 7)</span>
          </nav>

          <div className="flex items-center gap-2.5">
            {currentUser && (
              <span className="hidden rounded-full border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 py-1 font-mono text-xs text-[var(--body)] sm:inline-flex">
                {ROLE_LABELS[currentUser.role]}
              </span>
            )}
            <ThemeToggle />
            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface)] px-3.5 text-sm font-medium text-[var(--ink)] transition-[transform,color,background-color,border-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] disabled:opacity-60 [@media(hover:hover)_and_(pointer:fine)]:hover:border-[var(--muted)]"
            >
              <LogOut className="h-4 w-4 text-[var(--muted)]" strokeWidth={1.75} aria-hidden="true" />
              <span className="hidden sm:inline">
                {signingOut ? "Signing out..." : "Sign out"}
              </span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-6 px-4 pt-6 md:px-8 md:pt-8">
        {currentUser === undefined && <WorkspaceSkeleton />}

        {currentUser === null && (
          <section className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-6">
            <h1 className="font-[family-name:var(--font-display)] text-xl font-medium text-[var(--ink)]">
              Session verification required
            </h1>
            <p className="mt-2 text-sm text-[var(--body)]">
              Your session is no longer active. Return to the sign-in screen to authenticate.
            </p>
            <button
              type="button"
              onClick={() => router.replace("/sign-in")}
              className="mt-4 inline-flex h-11 items-center justify-center rounded-lg bg-[var(--primary)] px-4 text-sm font-medium text-[var(--on-primary)] transition-[transform,color,background-color,border-color] duration-150 active:scale-[0.97]"
            >
              Go to sign in
            </button>
          </section>
        )}

        {currentUser && currentUser.status === "disabled" && (
          <section
            role="alert"
            className="rounded-xl border border-[var(--err)]/40 bg-[var(--surface)] p-6"
          >
            <div className="flex items-start gap-3">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[var(--err)]" strokeWidth={1.75} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <h1 className="font-[family-name:var(--font-display)] text-xl font-medium text-[var(--ink)]">
                  Staff access revoked
                </h1>
                <p className="mt-1 text-sm text-[var(--body)]">
                  The account <span className="font-mono text-[var(--ink)]">{currentUser.email}</span> is currently disabled. Contact a Super Admin to restore access.
                </p>
                <button
                  type="button"
                  onClick={handleSignOut}
                  disabled={signingOut}
                  className="mt-4 inline-flex h-11 items-center justify-center rounded-lg bg-[var(--primary)] px-4 text-sm font-medium text-[var(--on-primary)] transition-[transform,color,background-color,border-color] duration-150 active:scale-[0.97]"
                >
                  Sign out
                </button>
              </div>
            </div>
          </section>
        )}

        {currentUser && currentUser.status === "active" && (
          <>
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <span className="font-mono text-[11px] font-medium uppercase tracking-[0.088em] text-[var(--muted)]">
                  Phase 2 Foundation Active
                </span>
                <h1 className="mt-1 font-[family-name:var(--font-display)] text-2xl font-medium tracking-[-0.02em] text-[var(--ink)] sm:text-[28px]">
                  PROJECT B.E.S.T Operations Hub
                </h1>
              </div>
              <div className="flex min-w-0 max-w-full items-center gap-2 rounded-lg border border-[var(--hairline)] bg-[var(--canvas-soft)] px-3 py-2 text-xs text-[var(--body)]">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--ok)]" strokeWidth={1.75} aria-hidden="true" />
                <span className="truncate">{currentUser.email}</span>
              </div>
            </div>

            <section
              aria-label="Workspace telemetry"
              className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
            >
              <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
                <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
                  Active Role
                </div>
                <div className="mt-1 font-[family-name:var(--font-display)] text-xl font-medium text-[var(--ink)]">
                  {ROLE_LABELS[currentUser.role]}
                </div>
                <div className="mt-1 font-mono text-xs text-[var(--primary-ink)]">
                  {currentUser.permissions.length} server permissions
                </div>
              </div>

              <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
                <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
                  Sheet Sync Endpoint
                </div>
                <div className="mt-1 font-mono text-xl font-medium tabular-nums text-[var(--ink)]">
                  /api/sync
                </div>
                <div className="mt-1 text-xs text-[var(--ok)]">
                  HMAC-SHA256 bypass preserved
                </div>
              </div>

              <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
                <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
                  Participant Directory
                </div>
                <div className="mt-1 font-[family-name:var(--font-display)] text-xl font-medium text-[var(--ink)]">
                  Phase 3 Ready
                </div>
                <div className="mt-1 text-xs text-[var(--muted)]">
                  Search, filters, and export queued
                </div>
              </div>

              <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
                <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
                  Walk-In &amp; Check-in
                </div>
                <div className="mt-1 font-[family-name:var(--font-display)] text-xl font-medium text-[var(--ink)]">
                  Phase 7 Ready
                </div>
                <div className="mt-1 font-mono text-xs text-[var(--accent-warm-ink)]">
                  Mobile-floor ergonomics active
                </div>
              </div>
            </section>

            <section className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-6">
              <div className="flex flex-col gap-1 border-b border-[var(--hairline)] pb-4">
                <h2 className="font-[family-name:var(--font-display)] text-lg font-medium text-[var(--ink)]">
                  Server-Enforced Role Capabilities
                </h2>
                <p className="text-sm text-[var(--body)]">
                  Every query and mutation validates live account status and role permissions on Convex.
                </p>
              </div>

              <div className="divide-y divide-[var(--hairline)]">
                <div className="grid grid-cols-1 gap-2 py-4 sm:grid-cols-3 sm:gap-6">
                  <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
                    Granted Permissions
                  </div>
                  <div className="flex flex-wrap gap-2 sm:col-span-2">
                    {currentUser.permissions.map((permission) => (
                      <span
                        key={permission}
                        className="rounded-md border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-2.5 py-1 font-mono text-xs text-[var(--ink)]"
                      >
                        {permission}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-2 py-4 sm:grid-cols-3 sm:gap-6">
                  <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
                    Next Build Phase
                  </div>
                  <div className="text-sm text-[var(--body)] sm:col-span-2">
                    Phase 3 adds the live Participant Directory, search/filtering, sync log viewer, and CSV/JSON export on top of this authenticated shell.
                  </div>
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      {/* Mobile bottom action bar honoring 44px floor and safe-area-inset-bottom */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-3 border-t border-[var(--hairline)] bg-[var(--canvas-soft)]/95 px-2 pt-1.5 pb-[calc(6px+env(safe-area-inset-bottom))] backdrop-blur-md md:hidden"
      >
        <div className="flex min-h-11 flex-col items-center justify-center gap-0.5 text-[var(--primary-ink)]">
          <Users className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          <span className="text-[11px] font-medium">Hub</span>
        </div>
        <div className="flex min-h-11 flex-col items-center justify-center gap-0.5 text-[var(--muted)]">
          <Mail className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          <span className="text-[11px] font-medium">Campaigns</span>
        </div>
        <div className="flex min-h-11 flex-col items-center justify-center gap-0.5 text-[var(--muted)]">
          <ClipboardCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          <span className="text-[11px] font-medium">Check-in</span>
        </div>
      </nav>
    </div>
  );
}
