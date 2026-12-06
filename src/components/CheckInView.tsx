"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Lock,
  RefreshCw,
  RotateCcw,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { AppShell, type ActiveStaffSession } from "@/components/AppShell";
import { DetailDialog } from "@/components/ui/DetailDialog";
import { SearchInput } from "@/components/ui/SearchInput";
import { checkinApi } from "@/features/checkin/convexRef";
import type { WalkInMatch } from "@/features/checkin/matching";

type RosterStatusFilter = "all" | "not_checked_in" | "checked_in" | "walk_in";

interface RosterItem {
  _id: string;
  sheet_id: string;
  full_name: string;
  email?: string;
  email_status: "valid" | "missing" | "invalid";
  phone?: string;
  normalized_phone?: string;
  team_department?: string;
  referrer?: string;
  origin: "sheet" | "walk_in";
  possible_duplicate_of?: string;
  attendance: {
    status: "checked_in" | "reversed";
    method: "staff_search" | "walk_in";
    walk_in: boolean;
    checked_in_at: number;
    checked_in_by_name: string;
    correction_reason?: string;
    corrected_by_name?: string;
    corrected_at?: number;
  } | null;
}

interface WritebackRow {
  _id: string;
  sheet_id: string;
  full_name: string;
  status: "pending" | "synced" | "failed";
  attempts: number;
  last_error?: string;
  updated_at: number;
}

const FILTER_TABS: ReadonlyArray<{ value: RosterStatusFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "not_checked_in", label: "Remaining" },
  { value: "checked_in", label: "Checked in" },
  { value: "walk_in", label: "Walk-ins" },
];

function formatTime(epochMs: number): string {
  return new Date(epochMs).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function extractErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ConvexError) {
    const data = error.data as { message?: string } | string | undefined;
    if (typeof data === "string" && data.trim().length > 0) return data;
    if (data && typeof data === "object" && typeof data.message === "string") {
      return data.message;
    }
  }
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return fallback;
}

function CheckInContent({ user }: { user: ActiveStaffSession }) {
  const canCheckIn = user.permissions.includes("attendance:checkin");
  const canCreateWalkIn = user.permissions.includes("walkin:create");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<RosterStatusFilter>("all");
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Reverse attendance modal
  const [reverseTarget, setReverseTarget] = useState<RosterItem | null>(null);
  const [reverseReason, setReverseReason] = useState("");
  const [reversing, setReversing] = useState(false);
  const [reverseError, setReverseError] = useState<string | null>(null);

  // Walk-in modal
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [walkInName, setWalkInName] = useState("");
  const [walkInEmail, setWalkInEmail] = useState("");
  const [walkInPhone, setWalkInPhone] = useState("");
  const [walkInDept, setWalkInDept] = useState("");
  const [walkInReferrer, setWalkInReferrer] = useState("");
  const [creatingWalkIn, setCreatingWalkIn] = useState(false);
  const [walkInError, setWalkInError] = useState<string | null>(null);
  const [duplicateMatches, setDuplicateMatches] = useState<WalkInMatch[] | null>(null);

  const roster = useQuery(
    checkinApi.checkin.listCheckInRoster,
    canCheckIn
      ? {
          search,
          status_filter: statusFilter,
          limit: 120,
        }
      : "skip",
  );

  const liveMatches = useQuery(
    checkinApi.checkin.findWalkInMatches,
    canCreateWalkIn && walkInOpen && walkInName.trim().length >= 2
      ? {
          full_name: walkInName,
          ...(walkInEmail.trim() ? { email: walkInEmail.trim() } : {}),
          ...(walkInPhone.trim() ? { phone: walkInPhone.trim() } : {}),
        }
      : "skip",
  );

  const checkInParticipant = useMutation(checkinApi.checkin.checkInParticipant);
  const correctAttendanceRecord = useMutation(
    checkinApi.checkin.correctAttendanceRecord,
  );
  const createWalkInParticipant = useMutation(
    checkinApi.checkin.createWalkInParticipant,
  );
  const retryWalkInWriteback = useMutation(checkinApi.checkin.retryWalkInWriteback);

  if (!canCheckIn) {
    return (
      <section className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-6">
        <div className="flex items-start gap-3">
          <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[var(--muted)]" strokeWidth={1.75} />
          <div>
            <h1 className="font-[family-name:var(--font-display)] text-xl font-medium text-[var(--ink)]">
              Check-in permissions required
            </h1>
            <p className="mt-1 text-sm text-[var(--body)]">
              Your account role does not permit live floor check-in operations.
            </p>
          </div>
        </div>
      </section>
    );
  }

  async function handleCheckIn(item: RosterItem) {
    setBusyId(item._id);
    setBanner(null);
    try {
      const res = await checkInParticipant({ participantId: item._id as never });
      setBanner({
        ok: true,
        text: `Checked in ${item.full_name} at ${formatTime(res.checked_in_at)}.`,
      });
    } catch (error) {
      setBanner({
        ok: false,
        text: extractErrorMessage(error, `Failed to save check-in for ${item.full_name}.`),
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleCheckInMatch(match: WalkInMatch) {
    setBusyId(match.participant_id);
    setBanner(null);
    try {
      const res = await checkInParticipant({
        participantId: match.participant_id as never,
      });
      setWalkInOpen(false);
      setDuplicateMatches(null);
      setBanner({
        ok: true,
        text: `Checked in existing registrant ${match.full_name} at ${formatTime(res.checked_in_at)}.`,
      });
    } catch (error) {
      setWalkInError(
        extractErrorMessage(error, `Could not check in ${match.full_name}.`),
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleSubmitReverse(event: FormEvent) {
    event.preventDefault();
    if (!reverseTarget) return;
    setReverseError(null);
    setReversing(true);
    try {
      await correctAttendanceRecord({
        participantId: reverseTarget._id as never,
        reason: reverseReason,
      });
      setBanner({
        ok: true,
        text: `Reversed check-in for ${reverseTarget.full_name}.`,
      });
      setReverseTarget(null);
      setReverseReason("");
    } catch (error) {
      setReverseError(extractErrorMessage(error, "Failed to reverse check-in."));
    } finally {
      setReversing(false);
    }
  }

  function openWalkInModal() {
    setWalkInName("");
    setWalkInEmail("");
    setWalkInPhone("");
    setWalkInDept("");
    setWalkInReferrer("");
    setWalkInError(null);
    setDuplicateMatches(null);
    setWalkInOpen(true);
  }

  async function submitWalkIn(confirmDuplicate: boolean) {
    setWalkInError(null);
    setCreatingWalkIn(true);
    try {
      const res = await createWalkInParticipant({
        full_name: walkInName,
        ...(walkInEmail.trim() ? { email: walkInEmail.trim() } : {}),
        ...(walkInPhone.trim() ? { phone: walkInPhone.trim() } : {}),
        ...(walkInDept.trim() ? { team_department: walkInDept.trim() } : {}),
        ...(walkInReferrer.trim() ? { referrer: walkInReferrer.trim() } : {}),
        confirm_duplicate: confirmDuplicate,
      });

      if (!res.created) {
        setDuplicateMatches(res.matches);
        return;
      }

      setWalkInOpen(false);
      setDuplicateMatches(null);
      setBanner({
        ok: true,
        text: `Added and checked in walk-in ${walkInName.trim()} (queued for Sheet write-back).`,
      });
    } catch (error) {
      setWalkInError(
        extractErrorMessage(error, "Failed to create walk-in record."),
      );
    } finally {
      setCreatingWalkIn(false);
    }
  }

  async function handleRetryWriteback(writebackId: string) {
    setBusyId(writebackId);
    try {
      await retryWalkInWriteback({ writebackId: writebackId as never });
      setBanner({
        ok: true,
        text: "Walk-in Sheet write-back re-queued for the next sync cycle.",
      });
    } catch (error) {
      setBanner({
        ok: false,
        text: extractErrorMessage(error, "Could not retry write-back."),
      });
    } finally {
      setBusyId(null);
    }
  }

  const items: ReadonlyArray<RosterItem> = roster?.items ?? [];
  const writebacks: ReadonlyArray<WritebackRow> = roster?.writebacks ?? [];
  const stats = roster?.stats;
  const activeMatches = duplicateMatches ?? liveMatches ?? [];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="font-mono text-[11px] font-medium uppercase tracking-[0.088em] text-[var(--muted)]">
            Event Floor Desk
          </span>
          <h1 className="mt-1 font-[family-name:var(--font-display)] text-2xl font-medium tracking-[-0.02em] text-[var(--ink)] sm:text-[28px]">
            Attendance Check-in
          </h1>
        </div>
        {canCreateWalkIn && (
          <button
            type="button"
            onClick={openWalkInModal}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[var(--primary)] px-4 text-sm font-medium text-[var(--on-primary)] transition-[transform,background-color] duration-150 active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--primary-hover)]"
          >
            <UserPlus className="h-4 w-4" strokeWidth={1.75} />
            <span>Add Walk-in</span>
          </button>
        )}
      </div>

      {banner && (
        <div
          role={banner.ok ? "status" : "alert"}
          className={`flex items-start gap-2.5 rounded-xl border p-4 text-sm ${
            banner.ok
              ? "border-[var(--ok)]/40 bg-[var(--ok)]/10 text-[var(--ink)]"
              : "border-[var(--err)]/40 bg-[var(--err)]/10 text-[var(--err)]"
          }`}
        >
          {banner.ok ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ok)]" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--err)]" />
          )}
          <span className="min-w-0 flex-1">{banner.text}</span>
        </div>
      )}

      {/* 4-Card Attendance Telemetry Row */}
      {stats === undefined ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-busy="true">
          {[0, 1, 2, 3].map((slot) => (
            <div
              key={slot}
              className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4"
            >
              <div className="best-skeleton h-3 w-20 rounded" />
              <div className="best-skeleton mt-3 h-7 w-14 rounded" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Registered
            </span>
            <p className="mt-2 font-mono text-2xl font-medium tabular-nums text-[var(--ink)]">
              {stats.total_registered}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Checked In
            </span>
            <p className="mt-2 font-mono text-2xl font-medium tabular-nums text-[var(--ok)]">
              {stats.checked_in}{" "}
              <span className="text-xs text-[var(--muted)]">({stats.attendance_pct}%)</span>
            </p>
          </div>
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Remaining
            </span>
            <p className="mt-2 font-mono text-2xl font-medium tabular-nums text-[var(--ink)]">
              {stats.not_checked_in}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Walk-ins
            </span>
            <p className="mt-2 font-mono text-2xl font-medium tabular-nums text-[var(--accent-warm-ink)]">
              {stats.walk_ins}
            </p>
          </div>
        </div>
      )}

      {/* Search & Instant Filter Controls (Zero entrance animation on typing) */}
      <section className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex-1">
            <SearchInput
              label="Search participants"
              value={search}
              onDebouncedChange={setSearch}
              placeholder="Search name, email, phone, or department..."
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5 pt-1 md:pt-5">
            {FILTER_TABS.map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => setStatusFilter(tab.value)}
                className={`inline-flex h-11 items-center rounded-lg border px-3 text-xs font-medium ${
                  statusFilter === tab.value
                    ? "border-[var(--primary)] bg-[var(--primary-surface)] text-[var(--ink)]"
                    : "border-[var(--hairline-strong)] bg-[var(--canvas-soft)] text-[var(--body)]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Participant Roster */}
      <section className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)]">
        <div className="border-b border-[var(--hairline)] bg-[var(--canvas-soft)] px-5 py-3.5">
          <h2 className="font-[family-name:var(--font-display)] text-base font-medium text-[var(--ink)]">
            Participant Check-in List
          </h2>
        </div>

        {roster === undefined ? (
          <div className="space-y-3 p-5" aria-busy="true">
            <div className="best-skeleton h-16 w-full rounded-lg" />
            <div className="best-skeleton h-16 w-full rounded-lg" />
            <div className="best-skeleton h-16 w-full rounded-lg" />
          </div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-[var(--ink)]">
              No participants match this search
            </p>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Clear your search filter or register a new walk-in attendee.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {(search.trim().length > 0 || statusFilter !== "all") && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setStatusFilter("all");
                  }}
                  className="inline-flex h-11 items-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-4 text-sm font-medium text-[var(--ink)]"
                >
                  Reset filters
                </button>
              )}
              {canCreateWalkIn && (
                <button
                  type="button"
                  onClick={openWalkInModal}
                  className="inline-flex h-11 items-center gap-2 rounded-lg bg-[var(--primary)] px-4 text-sm font-medium text-[var(--on-primary)]"
                >
                  <UserPlus className="h-4 w-4" strokeWidth={1.75} />
                  <span>Add Walk-in</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="divide-y divide-[var(--hairline)]">
            {items.map((item) => {
              const isCheckedIn = item.attendance?.status === "checked_in";
              const isBusy = busyId === item._id;
              return (
                <div
                  key={item._id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="block max-w-full truncate font-medium text-[var(--ink)]">
                        {item.full_name}
                      </span>
                      {item.origin === "walk_in" && (
                        <span className="rounded-md border border-[var(--accent-warm)]/40 bg-[var(--accent-warm-surface)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--accent-warm-ink)]">
                          Walk-in
                        </span>
                      )}
                      {item.possible_duplicate_of && (
                        <span className="rounded-md border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-2 py-0.5 font-mono text-[11px] text-[var(--muted)]">
                          Possible duplicate
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate font-mono text-xs text-[var(--muted)]">
                      {[item.email, item.phone, item.team_department]
                        .filter(Boolean)
                        .join(" · ") || item.sheet_id}
                    </p>
                    {isCheckedIn && item.attendance && (
                      <p className="mt-1 font-mono text-xs text-[var(--ok)]">
                        Attended at {formatTime(item.attendance.checked_in_at)} ·{" "}
                        {item.attendance.checked_in_by_name}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {isCheckedIn ? (
                      <>
                        <span className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-[var(--ok)]/40 bg-[var(--ok)]/10 px-3.5 text-xs font-medium text-[var(--ok)]">
                          <UserCheck className="h-4 w-4" strokeWidth={1.75} />
                          <span>Checked in</span>
                        </span>
                        {roster.permissions.can_correct && (
                          <button
                            type="button"
                            onClick={() => {
                              setReverseTarget(item);
                              setReverseReason("");
                              setReverseError(null);
                            }}
                            className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-xs font-medium text-[var(--body)] transition-[transform,border-color] duration-150 active:scale-[0.97]"
                          >
                            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                            <span>Reverse</span>
                          </button>
                        )}
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleCheckIn(item)}
                        className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[var(--primary)] px-4 text-sm font-medium text-[var(--on-primary)] transition-[transform,background-color] duration-150 active:scale-[0.97] disabled:opacity-50"
                      >
                        <UserCheck className="h-4 w-4" strokeWidth={1.75} />
                        <span>{isBusy ? "Saving..." : "Mark as Attended"}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Walk-in Sheet Write-back Status (Admin / Super Admin) */}
      {roster?.permissions.can_read_sync && writebacks.length > 0 && (
        <section className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)]">
          <div className="border-b border-[var(--hairline)] bg-[var(--canvas-soft)] px-5 py-3.5">
            <h2 className="font-[family-name:var(--font-display)] text-base font-medium text-[var(--ink)]">
              Walk-in Google Sheet Write-back Queue
            </h2>
          </div>
          <div className="divide-y divide-[var(--hairline)]">
            {writebacks.map((wb) => (
              <div
                key={wb._id}
                className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[var(--ink)]">
                    {wb.full_name}
                  </p>
                  <p className="truncate font-mono text-xs text-[var(--muted)]">
                    {wb.sheet_id} · attempts: {wb.attempts}
                  </p>
                  {wb.last_error && (
                    <p className="mt-0.5 text-xs text-[var(--err)]">{wb.last_error}</p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span
                    className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium ${
                      wb.status === "synced"
                        ? "border-[var(--ok)]/40 bg-[var(--ok)]/10 text-[var(--ok)]"
                        : wb.status === "pending"
                          ? "border-[var(--accent-warm)]/40 bg-[var(--accent-warm-surface)] text-[var(--accent-warm-ink)]"
                          : "border-[var(--err)]/40 bg-[var(--err)]/10 text-[var(--err)]"
                    }`}
                  >
                    {wb.status}
                  </span>
                  {wb.status === "failed" && (
                    <button
                      type="button"
                      disabled={busyId === wb._id}
                      onClick={() => handleRetryWriteback(wb._id)}
                      className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-xs font-medium text-[var(--ink)]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>Retry write-back</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Add Walk-in Dialog with Live Duplicate Match Warning */}
      <DetailDialog
        open={walkInOpen}
        onClose={() => !creatingWalkIn && setWalkInOpen(false)}
        title="Add Walk-in Attendee"
        subtitle="Creates a checked-in walk-in record and queues Google Sheet write-back."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitWalkIn(false);
          }}
          className="flex flex-col gap-4"
        >
          {walkInError && (
            <div
              role="alert"
              className="rounded-lg border border-[var(--err)]/40 bg-[var(--err)]/10 p-3 text-xs text-[var(--err)]"
            >
              {walkInError}
            </div>
          )}

          <label className="flex flex-col gap-1">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Full name
            </span>
            <input
              type="text"
              required
              value={walkInName}
              onChange={(e) => {
                setWalkInName(e.target.value);
                setDuplicateMatches(null);
              }}
              placeholder="Tunde Bakare"
              className="h-11 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-base text-[var(--ink)] sm:text-sm"
            />
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
                Email (optional)
              </span>
              <input
                type="email"
                value={walkInEmail}
                onChange={(e) => {
                  setWalkInEmail(e.target.value);
                  setDuplicateMatches(null);
                }}
                placeholder="tunde@example.com"
                className="h-11 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-base text-[var(--ink)] sm:text-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
                Phone (optional)
              </span>
              <input
                type="tel"
                value={walkInPhone}
                onChange={(e) => {
                  setWalkInPhone(e.target.value);
                  setDuplicateMatches(null);
                }}
                placeholder="08030001111"
                className="h-11 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-base text-[var(--ink)] sm:text-sm"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
                Department / Team (optional)
              </span>
              <input
                type="text"
                value={walkInDept}
                onChange={(e) => setWalkInDept(e.target.value)}
                className="h-11 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-base text-[var(--ink)] sm:text-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
                Referrer (optional)
              </span>
              <input
                type="text"
                value={walkInReferrer}
                onChange={(e) => setWalkInReferrer(e.target.value)}
                className="h-11 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-base text-[var(--ink)] sm:text-sm"
              />
            </label>
          </div>

          {activeMatches.length > 0 && (
            <div className="rounded-xl border border-[var(--accent-warm)]/40 bg-[var(--accent-warm-surface)] p-4">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-warm-ink)]" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-[var(--ink)]">
                    Possible existing registrant match found
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--body)]">
                    Check in an existing match below or confirm creating a separate walk-in record.
                  </p>
                  <div className="mt-3 space-y-2">
                    {activeMatches.map((match: WalkInMatch) => (
                      <div
                        key={match.participant_id}
                        className="flex flex-col gap-2 rounded-lg border border-[var(--hairline)] bg-[var(--surface)] p-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[var(--ink)]">
                            {match.full_name}
                          </p>
                          <p className="truncate font-mono text-xs text-[var(--muted)]">
                            Matched on: {match.reasons.join(", ")} ·{" "}
                            {match.email ?? match.phone ?? match.sheet_id}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busyId === match.participant_id}
                          onClick={() => handleCheckInMatch(match)}
                          className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3 text-xs font-medium text-[var(--on-primary)]"
                        >
                          <UserCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                          <span>Check in existing</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={creatingWalkIn}
              onClick={() => setWalkInOpen(false)}
              className="inline-flex h-11 items-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--ink)]"
            >
              Cancel
            </button>
            {activeMatches.length > 0 ? (
              <button
                type="button"
                disabled={creatingWalkIn}
                onClick={() => submitWalkIn(true)}
                className="inline-flex h-11 items-center gap-2 rounded-lg border border-[var(--accent-warm)] bg-[var(--accent-warm)] px-4 text-sm font-medium text-[#0F141E]"
              >
                <UserPlus className="h-4 w-4" strokeWidth={1.75} />
                <span>{creatingWalkIn ? "Creating..." : "Create walk-in anyway"}</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={creatingWalkIn}
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-[var(--primary)] px-4 text-sm font-medium text-[var(--on-primary)]"
              >
                <UserPlus className="h-4 w-4" strokeWidth={1.75} />
                <span>{creatingWalkIn ? "Creating..." : "Add & Check in"}</span>
              </button>
            )}
          </div>
        </form>
      </DetailDialog>

      {/* Reverse Attendance Dialog (Zero window.prompt) */}
      <DetailDialog
        open={Boolean(reverseTarget)}
        onClose={() => !reversing && setReverseTarget(null)}
        title="Reverse Check-in Record"
        subtitle={reverseTarget?.full_name}
      >
        <form onSubmit={handleSubmitReverse} className="flex flex-col gap-4">
          {reverseError && (
            <div
              role="alert"
              className="rounded-lg border border-[var(--err)]/40 bg-[var(--err)]/10 p-3 text-xs text-[var(--err)]"
            >
              {reverseError}
            </div>
          )}
          <label className="flex flex-col gap-1">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Correction reason
            </span>
            <input
              type="text"
              required
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              placeholder="Checked in wrong attendee"
              className="h-11 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-base text-[var(--ink)] sm:text-sm"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={reversing}
              onClick={() => setReverseTarget(null)}
              className="inline-flex h-11 items-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--ink)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={reversing}
              className="inline-flex h-11 items-center rounded-lg bg-[var(--err)] px-4 text-sm font-medium text-white"
            >
              {reversing ? "Reversing..." : "Confirm reversal"}
            </button>
          </div>
        </form>
      </DetailDialog>
    </div>
  );
}

export function CheckInView() {
  return <AppShell>{(user) => <CheckInContent user={user} />}</AppShell>;
}
