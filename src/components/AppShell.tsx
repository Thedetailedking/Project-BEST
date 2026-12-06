"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import {
  Activity,
  Clock,
  LogOut,
  Mail,
  MoreHorizontal,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from "@headlessui/react";
import { BrandMark } from "@/components/BrandMark";
import { ThemeToggle, useTheme } from "@/components/ThemeProvider";
import {
  PageSkeleton,
  resolveRouteSkeletonVariant,
} from "@/components/ui/PageSkeleton";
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

const ROUTE_TITLES: Record<string, { eyebrow: string; title: string }> = {
  "/": { eyebrow: "Operations Hub", title: "Event Overview" },
  "/participants": { eyebrow: "Directory", title: "Participants" },
  "/checkin": { eyebrow: "Floor Desk", title: "Check-in & Walk-ins" },
  "/campaigns": { eyebrow: "Messaging", title: "Campaigns & Templates" },
  "/automations": { eyebrow: "Scheduled Flows", title: "Automations" },
  "/email": { eyebrow: "Delivery & Health", title: "Email Foundation" },
  "/sync": { eyebrow: "Sheet Integration", title: "Sync Logs" },
  "/staff": { eyebrow: "Production & Ops", title: "Staff & Audit" },
};

const PRIMARY_NAV_HREFS = new Set(["/", "/participants", "/checkin"]);

const StaffSessionContext = createContext<ActiveStaffSession | null>(null);

export function useStaffSession(): ActiveStaffSession {
  const ctx = useContext(StaffSessionContext);
  if (!ctx) {
    throw new Error("useStaffSession must be used inside an active AppShell session.");
  }
  return ctx;
}

interface NavGroupItem {
  href: string;
  label: string;
  icon: typeof Activity;
  group: "operations" | "messaging" | "administration";
  visible: boolean;
}

interface AppShellProps {
  loadingSkeleton?: ReactNode;
  children: ReactNode | ((user: ActiveStaffSession) => ReactNode);
}

export function AppShell({ loadingSkeleton, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const currentUser = useQuery(authUsersApi.users.getCurrentUser, {});
  const { signOut } = useAuthActions();
  const { theme, toggleTheme } = useTheme();
  const [signingOut, setSigningOut] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  const isAuthLoading = currentUser === undefined;
  const isActiveStaff =
    currentUser !== undefined && currentUser !== null && currentUser.status === "active";

  const canReadSync = isActiveStaff && currentUser.permissions.includes("sync:read");
  const canManageEmail = isActiveStaff && currentUser.permissions.includes("campaigns:manage");
  const canManageAutomations =
    isActiveStaff && currentUser.permissions.includes("automations:manage");
  const canCheckIn = isActiveStaff && currentUser.permissions.includes("attendance:checkin");
  const canAccessStaffAdmin =
    isActiveStaff &&
    (currentUser.permissions.includes("users:manage") ||
      currentUser.permissions.includes("audit:read"));

  const allNavItems: NavGroupItem[] = [
    { href: "/", label: "Overview", icon: Activity, group: "operations" as const, visible: true },
    {
      href: "/participants",
      label: "Participants",
      icon: Users,
      group: "operations" as const,
      visible: true,
    },
    {
      href: "/checkin",
      label: "Check-in",
      icon: UserCheck,
      group: "operations" as const,
      visible: canCheckIn,
    },
    {
      href: "/campaigns",
      label: "Campaigns",
      icon: Send,
      group: "messaging" as const,
      visible: canManageEmail,
    },
    {
      href: "/automations",
      label: "Automations",
      icon: Clock,
      group: "messaging" as const,
      visible: canManageAutomations,
    },
    {
      href: "/email",
      label: "Email",
      icon: Mail,
      group: "messaging" as const,
      visible: canManageEmail,
    },
    {
      href: "/sync",
      label: "Sync Logs",
      icon: RefreshCw,
      group: "administration" as const,
      visible: canReadSync,
    },
    {
      href: "/staff",
      label: "Staff & Audit",
      icon: ShieldCheck,
      group: "administration" as const,
      visible: canAccessStaffAdmin,
    },
  ].filter((item) => item.visible);

  const sidebarGroups: Array<{
    key: "operations" | "messaging" | "administration";
    heading: string;
    items: NavGroupItem[];
  }> = [
    {
      key: "operations" as const,
      heading: "Operations",
      items: allNavItems.filter((item) => item.group === "operations"),
    },
    {
      key: "messaging" as const,
      heading: "Messaging",
      items: allNavItems.filter((item) => item.group === "messaging"),
    },
    {
      key: "administration" as const,
      heading: "Administration",
      items: allNavItems.filter((item) => item.group === "administration"),
    },
  ].filter((group) => group.items.length > 0);

  const primaryItems = allNavItems.filter((item) => PRIMARY_NAV_HREFS.has(item.href));
  const overflowItems = allNavItems.filter((item) => !PRIMARY_NAV_HREFS.has(item.href));
  const isOverflowActive = overflowItems.some((item) => item.href === pathname);

  const routeMeta = ROUTE_TITLES[pathname] ?? {
    eyebrow: "Workspace",
    title: "PROJECT B.E.S.T Event Hub",
  };

  const activeSkeleton = loadingSkeleton ?? (
    <PageSkeleton variant={resolveRouteSkeletonVariant(pathname)} />
  );

  async function handleSignOut() {
    setSigningOut(true);
    setMobileMoreOpen(false);
    try {
      await signOut();
      router.replace("/sign-in");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--canvas)] md:h-dvh md:flex-row md:overflow-hidden">
      {/* Desktop Independent Scrollable Sidebar (md+) */}
      <aside
        aria-label="Primary workspace navigation"
        className="hidden md:flex md:w-64 md:shrink-0 md:flex-col md:border-r md:border-[var(--hairline)] md:bg-[var(--surface)]"
      >
        <div className="pb-circuit-hairline shrink-0" aria-hidden="true" />
        <div className="flex h-16 shrink-0 items-center border-b border-[var(--hairline)] px-4">
          <Link href="/" className="shrink-0 rounded-lg focus-visible:outline-none">
            <BrandMark />
          </Link>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-3 py-4">
          {isAuthLoading && (
            <div className="space-y-5" aria-busy="true" aria-label="Loading navigation">
              {[3, 3, 2].map((count, groupIdx) => (
                <div key={groupIdx} className="space-y-2">
                  <div className="best-skeleton mx-2 h-3 w-20 rounded" />
                  <div className="space-y-1.5">
                    {Array.from({ length: count }).map((_, slot) => (
                      <div key={slot} className="best-skeleton h-10 w-full rounded-lg" />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {isActiveStaff &&
            sidebarGroups.map((group) => (
              <div key={group.key}>
                <span className="block px-2.5 font-mono text-[11px] font-medium uppercase tracking-[0.088em] text-[var(--muted)]">
                  {group.heading}
                </span>
                <div className="mt-1.5 flex flex-col gap-1">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = pathname === item.href;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={`flex h-10 items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium whitespace-nowrap transition-colors duration-150 ${
                          active
                            ? "bg-[var(--primary-surface)] text-[var(--ink)]"
                            : "text-[var(--body)] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--canvas-soft)] [@media(hover:hover)_and_(pointer:fine)]:hover:text-[var(--ink)]"
                        }`}
                      >
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            active ? "text-[var(--primary-ink)]" : "text-[var(--muted)]"
                          }`}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span className="whitespace-nowrap">{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
        </nav>

        <div className="shrink-0 border-t border-[var(--hairline)] bg-[var(--canvas-soft)]/50 p-3">
          {isAuthLoading ? (
            <div className="best-skeleton h-12 w-full rounded-xl" />
          ) : currentUser ? (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--hairline)] bg-[var(--surface)] px-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-[var(--ink)]">
                  {currentUser.name}
                </p>
                <p className="truncate font-mono text-[11px] text-[var(--muted)]">
                  {currentUser.email}
                </p>
              </div>
              <span className="inline-flex shrink-0 items-center rounded-full border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-2 py-0.5 font-mono text-[11px] whitespace-nowrap text-[var(--body)]">
                {currentUser.role === "super_admin"
                  ? "Root"
                  : currentUser.role === "admin"
                    ? "Admin"
                    : "Desk"}
              </span>
            </div>
          ) : (
            <p className="px-1 font-mono text-xs text-[var(--muted)]">Session inactive</p>
          )}
        </div>
      </aside>

      {/* Right Column: Compact Sticky Top Utility Bar + Scrollable Main Workspace */}
      <div className="flex min-w-0 flex-1 flex-col md:h-dvh md:overflow-hidden">
        <header className="sticky top-0 z-30 shrink-0 border-b border-[var(--hairline)] bg-[var(--surface)]/95 backdrop-blur-md">
          <div className="pb-circuit-hairline md:hidden" aria-hidden="true" />
          <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-3 px-4 md:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <Link href="/" className="shrink-0 rounded-lg focus-visible:outline-none md:hidden">
                <BrandMark />
              </Link>
              <div className="hidden min-w-0 items-baseline gap-2.5 md:flex">
                <span className="font-mono text-[11px] font-medium uppercase tracking-[0.088em] whitespace-nowrap text-[var(--muted)]">
                  {routeMeta.eyebrow}
                </span>
                <span className="text-[var(--hairline-strong)]" aria-hidden="true">
                  /
                </span>
                <span className="block truncate font-[family-name:var(--font-display)] text-base font-medium text-[var(--ink)]">
                  {routeMeta.title}
                </span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {isAuthLoading ? (
                <>
                  <div className="best-skeleton hidden h-7 w-24 rounded-full sm:block" />
                  <ThemeToggle />
                  <div className="best-skeleton hidden h-11 w-24 rounded-lg sm:block" />
                </>
              ) : (
                <>
                  {canReadSync && (
                    <Link
                      href="/sync"
                      className="hidden h-9 shrink-0 items-center gap-1.5 rounded-full border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 font-mono text-xs whitespace-nowrap text-[var(--body)] transition-colors duration-150 lg:inline-flex [@media(hover:hover)_and_(pointer:fine)]:hover:border-[var(--muted)] [@media(hover:hover)_and_(pointer:fine)]:hover:text-[var(--ink)]"
                    >
                      <RefreshCw className="h-3.5 w-3.5 shrink-0 text-[var(--primary-ink)]" strokeWidth={1.75} aria-hidden="true" />
                      <span>Sync Logs</span>
                    </Link>
                  )}
                  {currentUser && (
                    <span
                      title={`${currentUser.name} (${currentUser.email})`}
                      className="hidden shrink-0 items-center rounded-full border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 py-1 font-mono text-xs whitespace-nowrap text-[var(--body)] sm:inline-flex"
                    >
                      {ROLE_LABELS[currentUser.role]}
                    </span>
                  )}
                  <ThemeToggle />
                  {currentUser && (
                    <button
                      type="button"
                      onClick={handleSignOut}
                      disabled={signingOut}
                      aria-label={signingOut ? "Signing out" : "Sign out"}
                      className="inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-sm font-medium whitespace-nowrap text-[var(--ink)] transition-[transform,color,background-color,border-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] disabled:opacity-60 [@media(hover:hover)_and_(pointer:fine)]:hover:border-[var(--muted)]"
                    >
                      <LogOut className="h-4 w-4 shrink-0 text-[var(--muted)]" strokeWidth={1.75} aria-hidden="true" />
                      <span className="hidden whitespace-nowrap sm:inline">
                        {signingOut ? "Signing out..." : "Sign out"}
                      </span>
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 md:overflow-y-auto overscroll-contain">
          <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-4 pt-6 pb-24 md:px-8 md:pt-8 md:pb-10">
            {isAuthLoading && activeSkeleton}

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
                  className="mt-4 inline-flex h-11 shrink-0 items-center justify-center rounded-lg bg-[var(--primary)] px-4 text-sm font-medium whitespace-nowrap text-[var(--on-primary)] transition-[transform,color,background-color,border-color] duration-150 active:scale-[0.97]"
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
                      className="mt-4 inline-flex h-11 shrink-0 items-center justify-center rounded-lg bg-[var(--primary)] px-4 text-sm font-medium whitespace-nowrap text-[var(--on-primary)] transition-[transform,color,background-color,border-color] duration-150 active:scale-[0.97]"
                    >
                      Sign out
                    </button>
                  </div>
                </div>
              </section>
            )}

            {isActiveStaff && (
              <StaffSessionContext.Provider value={currentUser}>
                {typeof children === "function" ? children(currentUser) : children}
              </StaffSessionContext.Provider>
            )}
          </div>
        </main>
      </div>

      {/* Mobile bottom bar loading skeleton matching exact 4-slot layout */}
      {isAuthLoading && (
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
      )}

      {/* Mobile bottom bar (<768px): primary tabs + More bottom sheet drawer trigger */}
      {isActiveStaff && (
        <nav
          aria-label="Mobile navigation"
          className="fixed inset-x-0 bottom-0 z-40 grid grid-flow-col auto-cols-fr border-t border-[var(--hairline)] bg-[var(--surface)]/95 px-2 pt-1.5 pb-[calc(6px+env(safe-area-inset-bottom))] backdrop-blur-md md:hidden"
        >
          {primaryItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-lg px-1 whitespace-nowrap transition-colors duration-150 ${
                  active
                    ? "bg-[var(--primary-surface)] text-[var(--primary-ink)]"
                    : "text-[var(--muted)]"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span className="text-[11px] font-medium whitespace-nowrap">{item.label}</span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={() => setMobileMoreOpen(true)}
            aria-expanded={mobileMoreOpen}
            aria-label="More workspace modules"
            className={`relative flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-lg px-1 whitespace-nowrap transition-[transform,color,background-color] duration-150 active:scale-[0.97] ${
              isOverflowActive || mobileMoreOpen
                ? "bg-[var(--primary-surface)] text-[var(--primary-ink)]"
                : "text-[var(--muted)]"
            }`}
          >
            <MoreHorizontal className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span className="text-[11px] font-medium whitespace-nowrap">More</span>
          </button>
        </nav>
      )}

      {/* Mobile "More" bottom-sheet drawer */}
      {isActiveStaff && (
        <Dialog
          open={mobileMoreOpen}
          onClose={() => setMobileMoreOpen(false)}
          className="relative z-50 md:hidden"
        >
          <DialogBackdrop
            transition
            className="fixed inset-0 bg-black/55 backdrop-blur-[2px] transition-opacity duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] data-[closed]:opacity-0"
          />

          <div className="fixed inset-0 flex items-end justify-center p-0">
            <DialogPanel
              transition
              className="flex max-h-[85dvh] w-full origin-bottom flex-col overflow-hidden rounded-t-2xl border-t border-[var(--hairline-strong)] bg-[var(--surface)] pb-[calc(16px+env(safe-area-inset-bottom))] transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] data-[closed]:translate-y-4 data-[closed]:opacity-0"
            >
              <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-[var(--hairline-strong)]" aria-hidden="true" />

              <div className="flex items-center justify-between gap-3 border-b border-[var(--hairline)] px-5 py-3.5">
                <div className="min-w-0">
                  <DialogTitle className="truncate font-[family-name:var(--font-display)] text-base font-medium text-[var(--ink)]">
                    {currentUser.name}
                  </DialogTitle>
                  <p className="mt-0.5 truncate font-mono text-xs text-[var(--muted)]">
                    {currentUser.email}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="inline-flex shrink-0 items-center rounded-full border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-2.5 py-1 font-mono text-[11px] whitespace-nowrap text-[var(--body)]">
                    {ROLE_LABELS[currentUser.role]}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMobileMoreOpen(false)}
                    aria-label="Close navigation drawer"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface)] text-[var(--muted)] transition-[transform,color,border-color] duration-150 active:scale-[0.97]"
                  >
                    <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4">
                {overflowItems.length > 0 && (
                  <div className="mb-4">
                    <span className="block px-1 font-mono text-[11px] font-medium uppercase tracking-[0.088em] text-[var(--muted)]">
                      Workspace Modules
                    </span>
                    <div className="mt-2 grid grid-cols-1 gap-1.5">
                      {overflowItems.map((item) => {
                        const Icon = item.icon;
                        const active = pathname === item.href;
                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            onClick={() => setMobileMoreOpen(false)}
                            className={`flex min-h-11 items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-sm font-medium whitespace-nowrap transition-colors duration-150 ${
                              active
                                ? "border-[var(--primary)]/35 bg-[var(--primary-surface)] text-[var(--ink)]"
                                : "border-[var(--hairline)] bg-[var(--canvas-soft)] text-[var(--body)]"
                            }`}
                          >
                            <span className="inline-flex items-center gap-3 whitespace-nowrap">
                              <Icon
                                className={`h-4 w-4 shrink-0 ${
                                  active ? "text-[var(--primary-ink)]" : "text-[var(--muted)]"
                                }`}
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                              <span>{item.label}</span>
                            </span>
                            {active && (
                              <span className="inline-flex shrink-0 items-center rounded-full bg-[var(--primary)] px-2 py-0.5 font-mono text-[11px] whitespace-nowrap text-[var(--on-primary)]">
                                Active
                              </span>
                            )}
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5 border-t border-[var(--hairline)] pt-4">
                  <button
                    type="button"
                    onClick={toggleTheme}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-sm font-medium whitespace-nowrap text-[var(--ink)] transition-[transform,background-color] duration-150 active:scale-[0.97]"
                  >
                    <span className="whitespace-nowrap">
                      {theme === "dark" ? "Light mode" : "Dark mode"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    disabled={signingOut}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--err)]/35 bg-[var(--err)]/10 px-3 text-sm font-medium whitespace-nowrap text-[var(--err)] transition-[transform,background-color] duration-150 active:scale-[0.97] disabled:opacity-60"
                  >
                    <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span className="whitespace-nowrap">
                      {signingOut ? "Signing out..." : "Sign out"}
                    </span>
                  </button>
                </div>
              </div>
            </DialogPanel>
          </div>
        </Dialog>
      )}
    </div>
  );
}
