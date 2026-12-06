"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  MailCheck,
  RefreshCw,
  UserCheck,
  Users,
} from "lucide-react";
import { AppShell, type ActiveStaffSession } from "@/components/AppShell";
import { participantsApi } from "@/features/participants/convexRef";

function formatTimestamp(epochMs: number): string {
  return new Date(epochMs).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function DashboardContent({ user }: { user: ActiveStaffSession }) {
  const data = useQuery(participantsApi.participants.getDashboardSummary, {});
  const canReadSync = user.permissions.includes("sync:read");

  if (data === undefined) {
    return (
      <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading dashboard">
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
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-5 lg:col-span-2">
            <div className="best-skeleton h-5 w-44 rounded" />
            <div className="mt-4 grid gap-3">
              <div className="best-skeleton h-11 w-full rounded-lg" />
              <div className="best-skeleton h-11 w-full rounded-lg" />
              <div className="best-skeleton h-11 w-full rounded-lg" />
            </div>
          </div>
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-5">
            <div className="best-skeleton h-5 w-36 rounded" />
            <div className="mt-4 grid gap-3">
              <div className="best-skeleton h-10 w-full rounded-lg" />
              <div className="best-skeleton h-10 w-full rounded-lg" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  const { summary, attendance, last_sync, recent_registrations } = data;
  const emailHealthPct =
    summary.total > 0 ? Math.round((summary.valid_emails / summary.total) * 100) : 0;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <span className="font-mono text-[11px] font-medium uppercase tracking-[0.088em] text-[var(--muted)]">
            Registration Control Plane
          </span>
          <h1 className="mt-1 font-[family-name:var(--font-display)] text-2xl font-medium tracking-[-0.02em] text-[var(--ink)] sm:text-[28px]">
            Event Operations Overview
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canReadSync && last_sync && (
            <div
              className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                last_sync.is_stale || last_sync.status !== "success"
                  ? "border-[var(--accent-warm)]/40 bg-[var(--accent-warm-surface)] text-[var(--accent-warm-ink)]"
                  : "border-[var(--hairline)] bg-[var(--canvas-soft)] text-[var(--body)]"
              }`}
            >
              {last_sync.is_stale || last_sync.status !== "success" ? (
                <Clock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--ok)]" strokeWidth={1.75} aria-hidden="true" />
              )}
              <span className="font-mono">
                {last_sync.status === "failed"
                  ? "Sync failed"
                  : last_sync.status === "partial"
                    ? "Partial sync"
                    : last_sync.is_stale
                      ? "Stale sync"
                      : "Synced"}{" "}
                · {formatTimestamp(last_sync.completed_at)}
              </span>
            </div>
          )}

          <Link
            href="/participants"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[var(--primary)] px-4 text-sm font-medium text-[var(--on-primary)] transition-[transform,color,background-color,border-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--primary-hover)]"
          >
            <span>Open directory</span>
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* 4-Column Telemetry Strip */}
      <section aria-label="Registration metrics" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
              Total Registered
            </span>
            <Users className="h-4 w-4 text-[var(--primary-ink)]" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div className="mt-2 font-[family-name:var(--font-display)] text-2xl font-medium tabular-nums text-[var(--ink)]">
            {summary.total}
          </div>
          <div className="mt-1 font-mono text-xs text-[var(--muted)]">
            {summary.walk_ins} walk-in · {summary.total - summary.walk_ins} sheet
          </div>
        </div>

        <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
              Valid Emails
            </span>
            <MailCheck className="h-4 w-4 text-[var(--ok)]" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div className="mt-2 font-[family-name:var(--font-display)] text-2xl font-medium tabular-nums text-[var(--ink)]">
            {summary.valid_emails}{" "}
            <span className="font-mono text-xs text-[var(--ok)]">({emailHealthPct}%)</span>
          </div>
          <div className="mt-1 font-mono text-xs text-[var(--muted)]">
            {summary.missing_emails} missing · {summary.invalid_emails} invalid
          </div>
        </div>

        <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
              Possible Duplicates
            </span>
            <AlertTriangle
              className={`h-4 w-4 ${
                summary.possible_duplicates > 0 ? "text-[var(--accent-warm)]" : "text-[var(--muted)]"
              }`}
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </div>
          <div className="mt-2 font-[family-name:var(--font-display)] text-2xl font-medium tabular-nums text-[var(--ink)]">
            {summary.possible_duplicates}
          </div>
          <div
            className={`mt-1 font-mono text-xs ${
              summary.possible_duplicates > 0 ? "text-[var(--accent-warm-ink)]" : "text-[var(--muted)]"
            }`}
          >
            {summary.possible_duplicates > 0 ? "Preserved for admin review" : "Zero duplicate flags"}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
              {canReadSync ? "Latest Sheet Sync" : "Staff Workspace"}
            </span>
            <RefreshCw className="h-4 w-4 text-[var(--muted)]" strokeWidth={1.75} aria-hidden="true" />
          </div>
          {canReadSync ? (
            last_sync ? (
              <>
                <div className="mt-2 font-[family-name:var(--font-display)] text-2xl font-medium capitalize text-[var(--ink)]">
                  {last_sync.status}
                </div>
                <div className="mt-1 font-mono text-xs text-[var(--muted)]">
                  +{last_sync.created_count} new · {last_sync.updated_count} upd · {last_sync.failed_count} err
                </div>
              </>
            ) : (
              <>
                <div className="mt-2 font-[family-name:var(--font-display)] text-xl font-medium text-[var(--ink)]">
                  Awaiting Sync
                </div>
                <div className="mt-1 font-mono text-xs text-[var(--muted)]">
                  No Google Sheet push logged yet
                </div>
              </>
            )
          ) : (
            <>
              <div className="mt-2 font-[family-name:var(--font-display)] text-xl font-medium text-[var(--ink)]">
                Lookup Active
              </div>
              <div className="mt-1 font-mono text-xs text-[var(--muted)]">
                Minimal directory access
              </div>
            </>
          )}
        </div>
      </section>

      {/* Live Event Pulse & Check-in Telemetry Bar (Rich Moment #1) */}
      <section
        aria-label="Live check-in telemetry"
        className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4 sm:p-5"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <UserCheck className="h-5 w-5 text-[var(--primary-ink)]" strokeWidth={1.75} aria-hidden="true" />
            <div>
              <h2 className="font-[family-name:var(--font-display)] text-base font-medium text-[var(--ink)]">
                Live Attendance Pulse
              </h2>
              <p className="font-mono text-xs tabular-nums text-[var(--muted)]">
                {attendance.checked_in} checked in · {attendance.not_checked_in} remaining ·{" "}
                <span className="text-[var(--accent-warm-ink)]">{attendance.walk_ins} walk-in(s)</span> ·{" "}
                {attendance.attendance_pct}% attendance
              </p>
            </div>
          </div>

          <Link
            href="/checkin"
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-4 text-sm font-medium text-[var(--ink)] transition-[transform,border-color] duration-150 active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:border-[var(--muted)]"
          >
            <span>Open check-in desk</span>
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[var(--canvas-soft)]">
          <div
            className="h-full w-full origin-left rounded-full bg-[var(--ok)] transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]"
            style={{
              transform: `scaleX(${Math.min(1, Math.max(0, attendance.attendance_pct / 100))})`,
            }}
          />
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Recent Registrations */}
        <section className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] lg:col-span-2">
          <div className="flex items-center justify-between gap-4 border-b border-[var(--hairline)] px-5 py-4">
            <div>
              <h2 className="font-[family-name:var(--font-display)] text-lg font-medium text-[var(--ink)]">
                Recent Registrations
              </h2>
              <p className="text-xs text-[var(--muted)]">
                Latest 5 records persisted in Convex
              </p>
            </div>
            <Link
              href="/participants"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[var(--primary-ink)] transition-colors duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--primary-surface)]"
            >
              <span>View all</span>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </div>

          {recent_registrations.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-[var(--ink)]">
                No participants synced yet
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Run a push from Google Apps Script to `/api/sync` to populate this table.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--hairline)] bg-[var(--canvas-soft)] font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
                    <th scope="col" className="px-5 py-3 font-medium">Participant</th>
                    <th scope="col" className="px-4 py-3 font-medium">Email</th>
                    <th scope="col" className="px-4 py-3 font-medium">Source</th>
                    <th scope="col" className="px-5 py-3 font-medium">Origin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--hairline)]">
                  {recent_registrations.map((row) => (
                    <tr
                      key={row._id}
                      className="transition-colors duration-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--surface-hover)]"
                    >
                      <td className="max-w-[200px] px-5 py-3.5">
                        <div className="truncate font-medium text-[var(--ink)]">{row.full_name}</div>
                        <div className="truncate font-mono text-[11px] text-[var(--muted)]">
                          {row.sheet_id}
                        </div>
                      </td>
                      <td className="max-w-[200px] px-4 py-3.5">
                        <div className="truncate text-[var(--body)]">{row.email ?? "—"}</div>
                        <span
                          className={`font-mono text-[11px] ${
                            row.email_status === "valid"
                              ? "text-[var(--ok)]"
                              : row.email_status === "invalid"
                                ? "text-[var(--err)]"
                                : "text-[var(--muted)]"
                          }`}
                        >
                          {row.email_status}
                        </span>
                      </td>
                      <td className="max-w-[160px] truncate px-4 py-3.5 text-xs text-[var(--body)]">
                        {row.registration_source ?? row.team_department ?? "—"}
                      </td>
                      <td className="px-5 py-3.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 font-mono text-[11px] ${
                            row.origin === "walk_in"
                              ? "bg-[var(--accent-warm-surface)] text-[var(--accent-warm-ink)]"
                              : "border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] text-[var(--body)]"
                          }`}
                        >
                          {row.origin}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Source & Department Breakdowns */}
        <section className="flex flex-col gap-4">
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-5">
            <h2 className="font-[family-name:var(--font-display)] text-base font-medium text-[var(--ink)]">
              Registration Sources
            </h2>
            {summary.source_breakdown.length === 0 ? (
              <p className="mt-3 text-xs text-[var(--muted)]">No source labels recorded yet.</p>
            ) : (
              <ul className="mt-4 flex flex-col gap-3">
                {summary.source_breakdown.slice(0, 5).map((item) => {
                  const pct = summary.total > 0 ? Math.round((item.count / summary.total) * 100) : 0;
                  return (
                    <li key={item.label} className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="block min-w-0 truncate text-[var(--body)]">{item.label}</span>
                        <span className="shrink-0 font-mono tabular-nums text-[var(--ink)]">
                          {item.count}
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-[var(--canvas-soft)]">
                        <div
                          className="h-full rounded-full bg-[var(--primary)]"
                          style={{ width: `${Math.max(pct, 4)}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-5">
            <h2 className="font-[family-name:var(--font-display)] text-base font-medium text-[var(--ink)]">
              Departments / Teams
            </h2>
            {summary.department_breakdown.length === 0 ? (
              <p className="mt-3 text-xs text-[var(--muted)]">No departments recorded yet.</p>
            ) : (
              <ul className="mt-4 flex flex-col gap-2.5">
                {summary.department_breakdown.slice(0, 5).map((item) => (
                  <li
                    key={item.label}
                    className="flex items-center justify-between gap-2 border-t border-[var(--hairline)] pt-2.5 text-xs first:border-t-0 first:pt-0"
                  >
                    <span className="block min-w-0 truncate text-[var(--body)]">{item.label}</span>
                    <span className="shrink-0 rounded-md bg-[var(--canvas-soft)] px-2 py-0.5 font-mono tabular-nums text-[var(--ink)]">
                      {item.count}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

export function DashboardView() {
  return <AppShell>{(user) => <DashboardContent user={user} />}</AppShell>;
}
