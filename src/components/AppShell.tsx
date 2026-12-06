"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import {
  Activity,
  Clock,
  LogOut,
  Mail,
  RefreshCw,
  Send,
  ShieldAlert,
  UserCheck,
  Users,
} from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { ThemeToggle } from "@/components/ThemeProvider";
import { authUsersApi } from "@/features/auth/convexRef";
import type { UserRole, UserStatus } from "@/features/auth/rbac";

export interface ActiveStaffSession {
  _id: string;
  email: string;
  name: string;
  role: UserRole;
  status: UserStatus;
  permissions: string[];
}

const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: "Super Admin",
  admin: "Operations Admin",
  checkin_staff: "Check-in Staff",
};

interface AppShellProps {
  loadingSkeleton?: ReactNode;
  children: (user: ActiveStaffSession) => ReactNode;
}

function DefaultSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading view">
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
        <div className="mt-4 grid gap-3">
          <div className="best-skeleton h-12 w-full rounded-lg" />
          <div className="best-skeleton h-12 w-full rounded-lg" />
          <div className="best-skeleton h-12 w-full rounded-lg" />
        </div>
      </div>
    </div>
  );
}

export function AppShell({ loadingSkeleton, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const currentUser = useQuery(authUsersApi.users.getCurrentUser, {});
  const { signOut } = useAuthActions();
  const [signingOut, setSigningOut] = useState(false);

  const canReadSync =
    currentUser !== undefined &&
    currentUser !== null &&
    currentUser.permissions.includes("sync:read");

  const canManageEmail =
    currentUser !== undefined &&
    currentUser !== null &&
    currentUser.permissions.includes("campaigns:manage");

  const canManageAutomations =
    currentUser !== undefined &&
    currentUser !== null &&
    currentUser.permissions.includes("automations:manage");

  const canCheckIn =
    currentUser !== undefined &&
    currentUser !== null &&
    currentUser.permissions.includes("attendance:checkin");

  const navItems = [
    { href: "/", label: "Overview", icon: Activity, visible: true },
    { href: "/participants", label: "Participants", icon: Users, visible: true },
    { href: "/checkin", label: "Check-in", icon: UserCheck, visible: canCheckIn },
    { href: "/campaigns", label: "Campaigns", icon: Send, visible: canManageEmail },
    { href: "/automations", label: "Automations", icon: Clock, visible: canManageAutomations },
    { href: "/email", label: "Email", icon: Mail, visible: canManageEmail },
    { href: "/sync", label: "Sync Logs", icon: RefreshCw, visible: canReadSync },
  ].filter((item) => item.visible);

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
    <div className="flex min-h-dvh flex-col bg-[var(--canvas)] pb-24 md:pb-10">
      <header className="sticky top-0 z-40 border-b border-[var(--hairline)] bg-[var(--canvas)]/85 backdrop-blur-md">
        <div className="pb-circuit-hairline" aria-hidden="true" />
        <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-4 px-4 md:px-8">
          <Link href="/" className="shrink-0 rounded-lg focus-visible:outline-none">
            <BrandMark />
          </Link>

          <nav aria-label="Workspace modules" className="hidden items-center gap-2 md:flex">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors duration-150 ${
                    active
                      ? "bg-[var(--primary-surface)] text-[var(--ink)]"
                      : "text-[var(--body)] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--canvas-soft)] [@media(hover:hover)_and_(pointer:fine)]:hover:text-[var(--ink)]"
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 ${
                      active ? "text-[var(--primary-ink)]" : "text-[var(--muted)]"
                    }`}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </Link>
              );
            })}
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
        {currentUser === undefined && (loadingSkeleton ?? <DefaultSkeleton />)}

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

        {currentUser &&
          currentUser.status === "active" &&
          children(currentUser)}
      </main>

      <nav
        aria-label="Mobile navigation"
        className={`fixed inset-x-0 bottom-0 z-40 grid grid-flow-col auto-cols-fr border-t border-[var(--hairline)] bg-[var(--canvas-soft)]/95 px-2 pt-1.5 pb-[calc(6px+env(safe-area-inset-bottom))] backdrop-blur-md md:hidden`}
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-lg ${
                active ? "text-[var(--primary-ink)]" : "text-[var(--muted)]"
              }`}
            >
              <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span className="text-[11px] font-medium">{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
