"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useAction, useMutation, useQuery } from "convex/react";
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Lock,
  Mail,
  Plus,
  Send,
  ShieldCheck,
  Webhook,
} from "lucide-react";
import { AppShell, type ActiveStaffSession } from "@/components/AppShell";
import { CustomSelect, type SelectOption } from "@/components/ui/CustomSelect";
import { DetailDialog } from "@/components/ui/DetailDialog";
import { SearchInput } from "@/components/ui/SearchInput";
import { emailApi } from "@/features/email/convexRef";
import type { EmailLogStatus, SuppressionReason } from "@/features/email/schemas";

type SuppressionFilter = "all" | SuppressionReason;

interface EmailLogRow {
  _id: string;
  recipient_email: string;
  normalized_email: string;
  kind: "test" | "campaign" | "automation" | "auth_recovery";
  subject: string;
  from_address: string;
  status: EmailLogStatus;
  provider_message_id?: string;
  error_message?: string;
  created_at: number;
  updated_at: number;
}

interface SuppressionRow {
  _id: string;
  normalized_email: string;
  reason: SuppressionReason;
  active: boolean;
  source_event_id?: string;
  provider_message_id?: string;
  note?: string;
  created_at: number;
  updated_at: number;
}

interface EmailEventRow {
  _id: string;
  svix_id: string;
  event_type: string;
  provider_message_id?: string;
  recipient_email?: string;
  payload_summary: Record<string, string>;
  occurred_at: number;
  received_at: number;
}

const SUPPRESSION_FILTER_OPTIONS: ReadonlyArray<SelectOption<SuppressionFilter>> = [
  { value: "all", label: "All reasons" },
  { value: "bounced", label: "Bounced" },
  { value: "complained", label: "Complained" },
  { value: "unsubscribed", label: "Unsubscribed" },
  { value: "manual", label: "Manual block" },
];

const MANUAL_REASON_OPTIONS: ReadonlyArray<SelectOption<SuppressionReason>> = [
  { value: "manual", label: "Manual block" },
  { value: "unsubscribed", label: "Unsubscribed" },
  { value: "bounced", label: "Bounced" },
  { value: "complained", label: "Complained" },
];

function formatDateTime(epochMs: number): string {
  return new Date(epochMs).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function StatusBadge({ status }: { status: EmailLogStatus }) {
  const styles =
    status === "delivered" || status === "sent"
      ? "border-[var(--ok)]/40 bg-[var(--ok)]/10 text-[var(--ok)]"
      : status === "delivery_delayed" || status === "queued"
        ? "border-[var(--accent-warm)]/40 bg-[var(--accent-warm-surface)] text-[var(--accent-warm-ink)]"
        : "border-[var(--err)]/40 bg-[var(--err)]/10 text-[var(--err)]";

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium ${styles}`}
    >
      {status.replaceAll("_", " ")}
    </span>
  );
}

function EmailFoundationContent({ user }: { user: ActiveStaffSession }) {
  const canManageEmail = user.permissions.includes("campaigns:manage");
  const dashboard = useQuery(
    emailApi.emailMutations.listEmailDashboard,
    canManageEmail ? {} : "skip",
  );

  const sendTestEmail = useAction(emailApi.email.sendTestEmail);
  const upsertManualSuppression = useMutation(
    emailApi.emailMutations.upsertManualSuppression,
  );
  const setSuppressionStatus = useMutation(emailApi.emailMutations.setSuppressionStatus);

  const [testTo, setTestTo] = useState(user.email);
  const [testSubject, setTestSubject] = useState(
    "PROJECT B.E.S.T Resend Foundation Check",
  );
  const [testMessage, setTestMessage] = useState(
    "This is a verification email from PROJECT B.E.S.T Event Hub confirming shared-domain delivery and webhook tracking.",
  );
  const [sendingTest, setSendingTest] = useState(false);
  const [testBanner, setTestBanner] = useState<{
    kind: "ok" | "err";
    text: string;
  } | null>(null);

  const [suppressionSearch, setSuppressionSearch] = useState("");
  const [reasonFilter, setReasonFilter] = useState<SuppressionFilter>("all");
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualEmail, setManualEmail] = useState("");
  const [manualReason, setManualReason] = useState<SuppressionReason>("manual");
  const [manualNote, setManualNote] = useState("");
  const [savingSuppression, setSavingSuppression] = useState(false);
  const [suppressionError, setSuppressionError] = useState<string | null>(null);

  const [pendingToggleRow, setPendingToggleRow] = useState<SuppressionRow | null>(null);
  const [togglingStatus, setTogglingStatus] = useState(false);
  const [toggleError, setToggleError] = useState<string | null>(null);
  const [selectedLog, setSelectedLog] = useState<EmailLogRow | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<EmailEventRow | null>(null);

  if (!canManageEmail) {
    return (
      <section className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-6">
        <div className="flex items-start gap-3">
          <Lock
            className="mt-0.5 h-5 w-5 shrink-0 text-[var(--muted)]"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <div>
            <h1 className="font-[family-name:var(--font-display)] text-xl font-medium text-[var(--ink)]">
              Email Foundation Restricted
            </h1>
            <p className="mt-1 text-sm text-[var(--body)]">
              Resend test sends, webhooks, and suppression controls require Operations Admin or Super Admin permissions.
            </p>
          </div>
        </div>
      </section>
    );
  }

  async function handleSendTest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTestBanner(null);
    setSendingTest(true);
    try {
      const result = await sendTestEmail({
        to: testTo,
        subject: testSubject,
        message: testMessage,
      });
      setTestBanner({
        kind: result.ok ? "ok" : "err",
        text: result.message,
      });
    } catch (error) {
      setTestBanner({
        kind: "err",
        text:
          error instanceof Error
            ? error.message
            : "Unable to complete Resend test email.",
      });
    } finally {
      setSendingTest(false);
    }
  }

  async function handleAddSuppression(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSuppressionError(null);
    setSavingSuppression(true);
    try {
      await upsertManualSuppression({
        email: manualEmail,
        reason: manualReason,
        note: manualNote.trim() || undefined,
      });
      setManualEmail("");
      setManualNote("");
      setManualReason("manual");
      setManualModalOpen(false);
    } catch (error) {
      setSuppressionError(
        error instanceof Error ? error.message : "Failed to save suppression.",
      );
    } finally {
      setSavingSuppression(false);
    }
  }

  async function handleConfirmToggleSuppression() {
    if (!pendingToggleRow) return;
    setToggleError(null);
    setTogglingStatus(true);
    try {
      await setSuppressionStatus({
        suppressionId: pendingToggleRow._id as never,
        active: !pendingToggleRow.active,
      });
      setPendingToggleRow(null);
    } catch (error) {
      setToggleError(
        error instanceof Error ? error.message : "Failed to update suppression status.",
      );
    } finally {
      setTogglingStatus(false);
    }
  }

  const suppressions: ReadonlyArray<SuppressionRow> = dashboard?.suppressions ?? [];
  const filteredSuppressions = suppressions.filter((row) => {
    const matchesReason = reasonFilter === "all" || row.reason === reasonFilter;
    const query = suppressionSearch.trim().toLowerCase();
    const matchesSearch =
      query.length === 0 ||
      row.normalized_email.includes(query) ||
      (row.note?.toLowerCase().includes(query) ?? false);
    return matchesReason && matchesSearch;
  });

  const logs: ReadonlyArray<EmailLogRow> = dashboard?.logs ?? [];
  const events: ReadonlyArray<EmailEventRow> = dashboard?.events ?? [];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="font-mono text-[11px] font-medium uppercase tracking-[0.088em] text-[var(--muted)]">
            Resend Delivery & Suppressions
          </span>
          <h1 className="mt-1 font-[family-name:var(--font-display)] text-2xl font-medium tracking-[-0.02em] text-[var(--ink)] sm:text-[28px]">
            Email Foundation
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 py-1 font-mono text-xs text-[var(--body)]">
            <ShieldCheck
              className="h-3.5 w-3.5 text-[var(--ok)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span className="block max-w-[240px] truncate">
              {dashboard?.fromAddress ?? "PROJECT B.E.S.T <onboarding@resend.dev>"}
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 py-1 font-mono text-xs text-[var(--muted)]">
            <Webhook className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>/api/email</span>
          </span>
          <Link
            href="/campaigns"
            className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--ink)] transition-[transform,border-color] duration-150 active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:border-[var(--muted)]"
          >
            <Send className="h-3.5 w-3.5 text-[var(--primary-ink)]" strokeWidth={1.75} aria-hidden="true" />
            <span>Campaigns</span>
          </Link>
        </div>
      </div>

      {dashboard === undefined ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-busy="true">
          {[0, 1, 2, 3].map((slot) => (
            <div
              key={slot}
              className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4"
            >
              <div className="best-skeleton h-3 w-24 rounded" />
              <div className="best-skeleton mt-3 h-7 w-16 rounded" />
              <div className="best-skeleton mt-2 h-3 w-28 rounded" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Outbound Sent
            </span>
            <p className="mt-2 font-mono text-2xl font-medium tabular-nums text-[var(--ink)]">
              {dashboard.summary.total_sent}
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Includes test & recovery sends
            </p>
          </div>
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Webhook Delivered
            </span>
            <p className="mt-2 font-mono text-2xl font-medium tabular-nums text-[var(--ok)]">
              {dashboard.summary.delivered}
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Confirmed by Svix webhook
            </p>
          </div>
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Blocked / Bounced
            </span>
            <p className="mt-2 font-mono text-2xl font-medium tabular-nums text-[var(--accent-warm-ink)]">
              {dashboard.summary.blocked_suppressed +
                dashboard.summary.bounced +
                dashboard.summary.complained}
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Pre-send guards & bounces
            </p>
          </div>
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Active Suppressions
            </span>
            <p className="mt-2 font-mono text-2xl font-medium tabular-nums text-[var(--ink)]">
              {dashboard.summary.active_suppressions}
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              {dashboard.summary.recent_events} recent webhook events
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-5 lg:col-span-5">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h2 className="font-[family-name:var(--font-display)] text-lg font-medium text-[var(--ink)]">
                Send Test Email
              </h2>
              <p className="mt-1 text-xs leading-5 text-[var(--muted)]">
                Uses Resend&apos;s shared domain server-side. Suppressed or invalid addresses are blocked automatically.
              </p>
            </div>
            <Mail className="h-5 w-5 shrink-0 text-[var(--primary-ink)]" strokeWidth={1.75} aria-hidden="true" />
          </div>

          <form onSubmit={handleSendTest} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="test-email-to" className="text-sm font-medium text-[var(--body)]">
                Recipient email
              </label>
              <input
                id="test-email-to"
                type="email"
                required
                value={testTo}
                onChange={(event) => setTestTo(event.target.value)}
                disabled={sendingTest}
                placeholder="staff@example.com"
                className="h-11 w-full rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3.5 text-base text-[var(--ink)] placeholder:text-[var(--muted)] transition-colors duration-150 focus:border-[var(--primary)] focus:outline-none sm:text-sm"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="test-email-subject" className="text-sm font-medium text-[var(--body)]">
                Subject
              </label>
              <input
                id="test-email-subject"
                type="text"
                required
                value={testSubject}
                onChange={(event) => setTestSubject(event.target.value)}
                disabled={sendingTest}
                className="h-11 w-full rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3.5 text-base text-[var(--ink)] placeholder:text-[var(--muted)] transition-colors duration-150 focus:border-[var(--primary)] focus:outline-none sm:text-sm"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="test-email-body" className="text-sm font-medium text-[var(--body)]">
                Message
              </label>
              <textarea
                id="test-email-body"
                rows={4}
                required
                value={testMessage}
                onChange={(event) => setTestMessage(event.target.value)}
                disabled={sendingTest}
                className="w-full rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] p-3.5 text-base text-[var(--ink)] placeholder:text-[var(--muted)] transition-colors duration-150 focus:border-[var(--primary)] focus:outline-none sm:text-sm"
              />
            </div>

            {testBanner && (
              <div
                role="status"
                className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-sm ${
                  testBanner.kind === "ok"
                    ? "border-[var(--ok)]/40 bg-[var(--ok)]/10 text-[var(--ok)]"
                    : "border-[var(--err)]/40 bg-[var(--err)]/10 text-[var(--err)]"
                }`}
              >
                {testBanner.kind === "ok" ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                )}
                <span className="min-w-0 break-words">{testBanner.text}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={sendingTest}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[var(--primary)] px-4 text-sm font-medium text-[var(--on-primary)] transition-[transform,color,background-color,border-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-60 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--primary-hover)]"
            >
              <Send className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>{sendingTest ? "Sending via Resend..." : "Send test email"}</span>
            </button>
          </form>
        </section>

        <section className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-5 lg:col-span-7">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-[family-name:var(--font-display)] text-lg font-medium text-[var(--ink)]">
                Suppression Registry
              </h2>
              <p className="mt-0.5 text-xs text-[var(--muted)]">
                Blocked addresses never leave the server to Resend.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSuppressionError(null);
                setManualModalOpen(true);
              }}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3.5 text-sm font-medium text-[var(--ink)] transition-[transform,color,background-color,border-color] duration-150 active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:border-[var(--muted)]"
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Add suppression</span>
            </button>
          </div>

          <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <SearchInput
              label="Filter address"
              value={suppressionSearch}
              onDebouncedChange={setSuppressionSearch}
              placeholder="Search email or note..."
            />
            <CustomSelect
              label="Reason"
              value={reasonFilter}
              onChange={setReasonFilter}
              options={SUPPRESSION_FILTER_OPTIONS}
            />
          </div>

          {dashboard === undefined ? (
            <div className="grid gap-2.5" aria-busy="true">
              {[0, 1, 2].map((slot) => (
                <div key={slot} className="best-skeleton h-14 w-full rounded-lg" />
              ))}
            </div>
          ) : filteredSuppressions.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[var(--hairline-strong)] bg-[var(--canvas-soft)] p-6 text-center">
              <Ban className="mx-auto h-5 w-5 text-[var(--muted)]" strokeWidth={1.75} aria-hidden="true" />
              <p className="mt-2 text-sm font-medium text-[var(--ink)]">
                No matching suppressed addresses
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Hard bounces, spam complaints, and manual opt-outs appear here automatically.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--hairline)] rounded-lg border border-[var(--hairline)]">
              {filteredSuppressions.map((row) => (
                <div
                  key={row._id}
                  className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="block max-w-full truncate font-mono text-sm text-[var(--ink)]">
                        {row.normalized_email}
                      </span>
                      <span
                        className={`inline-flex rounded px-2 py-0.5 font-mono text-[11px] font-medium ${
                          row.active
                            ? "bg-[var(--err)]/15 text-[var(--err)]"
                            : "bg-[var(--canvas-soft)] text-[var(--muted)]"
                        }`}
                      >
                        {row.active ? row.reason : `${row.reason} (lifted)`}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-xs text-[var(--muted)]">
                      {row.note ?? "Recorded by Resend policy guard"} ·{" "}
                      {formatDateTime(row.updated_at)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setToggleError(null);
                      setPendingToggleRow(row);
                    }}
                    className="inline-flex h-11 shrink-0 items-center justify-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-xs font-medium text-[var(--ink)] transition-[transform,color,border-color] duration-150 active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:border-[var(--muted)]"
                  >
                    {row.active ? "Lift suppression" : "Re-suppress"}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-5">
        <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-[family-name:var(--font-display)] text-lg font-medium text-[var(--ink)]">
              Recent Email & Webhook Telemetry
            </h2>
            <p className="text-xs text-[var(--muted)]">
              Outbound Resend dispatches and Svix webhook updates persisted in Convex.
            </p>
          </div>
          <span className="font-mono text-xs text-[var(--muted)]">
            {logs.length} sends · {events.length} webhook events
          </span>
        </div>

        {dashboard === undefined ? (
          <div className="grid gap-2.5" aria-busy="true">
            {[0, 1, 2, 3].map((slot) => (
              <div key={slot} className="best-skeleton h-12 w-full rounded-lg" />
            ))}
          </div>
        ) : logs.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[var(--hairline-strong)] bg-[var(--canvas-soft)] p-6 text-center">
            <Mail className="mx-auto h-5 w-5 text-[var(--muted)]" strokeWidth={1.75} aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-[var(--ink)]">
              No email activity recorded yet
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Send a test email above to verify Resend API delivery and live webhook updates.
            </p>
          </div>
        ) : (
          <div className="mtbl-wrap overflow-x-auto rounded-lg border border-[var(--hairline)]">
            <table className="w-full min-w-[680px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--hairline)] bg-[var(--canvas-soft)]">
                  <th scope="col" className="px-4 py-3 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">
                    Recipient
                  </th>
                  <th scope="col" className="px-4 py-3 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">
                    Kind
                  </th>
                  <th scope="col" className="px-4 py-3 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">
                    Timestamp
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">
                    Inspect
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hairline)]">
                {logs.map((log) => (
                  <tr key={log._id} className="[@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--surface-hover)]">
                    <td className="max-w-[240px] px-4 py-3">
                      <span className="block truncate font-mono text-sm text-[var(--ink)]">
                        {log.normalized_email}
                      </span>
                      <span className="block truncate text-xs text-[var(--muted)]">
                        {log.subject}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[var(--body)]">
                      {log.kind}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={log.status} />
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums text-[var(--muted)]">
                      {formatDateTime(log.updated_at)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedLog(log)}
                        className="inline-flex h-11 items-center justify-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-xs font-medium text-[var(--ink)] transition-[transform,color,border-color] duration-150 active:scale-[0.97]"
                      >
                        Details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {events.length > 0 && (
          <div className="mt-5">
            <h3 className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">
              Verified Webhook Deliveries
            </h3>
            <div className="divide-y divide-[var(--hairline)] rounded-lg border border-[var(--hairline)]">
              {events.slice(0, 12).map((evt) => (
                <div
                  key={evt._id}
                  className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <span className="block truncate font-mono text-xs font-medium text-[var(--ink)]">
                      {evt.event_type} · {evt.recipient_email ?? evt.provider_message_id ?? "event"}
                    </span>
                    <span className="block truncate font-mono text-[11px] text-[var(--muted)]">
                      svix-id: {evt.svix_id} · {formatDateTime(evt.received_at)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedEvent(evt)}
                    className="inline-flex h-11 shrink-0 items-center justify-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-xs font-medium text-[var(--ink)]"
                  >
                    Inspect event
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      <DetailDialog
        open={manualModalOpen}
        onClose={() => setManualModalOpen(false)}
        title="Add Email Suppression"
        subtitle="Suppressed recipients are blocked before calling Resend"
      >
        <form onSubmit={handleAddSuppression} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="suppress-email" className="text-sm font-medium text-[var(--body)]">
              Email address
            </label>
            <input
              id="suppress-email"
              type="email"
              required
              value={manualEmail}
              onChange={(event) => setManualEmail(event.target.value)}
              disabled={savingSuppression}
              placeholder="participant@example.com"
              className="h-11 w-full rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3.5 text-base text-[var(--ink)] focus:border-[var(--primary)] focus:outline-none sm:text-sm"
            />
          </div>

          <CustomSelect
            label="Suppression reason"
            value={manualReason}
            onChange={setManualReason}
            options={MANUAL_REASON_OPTIONS}
            disabled={savingSuppression}
          />

          <div className="flex flex-col gap-1.5">
            <label htmlFor="suppress-note" className="text-sm font-medium text-[var(--body)]">
              Note (optional)
            </label>
            <input
              id="suppress-note"
              type="text"
              value={manualNote}
              onChange={(event) => setManualNote(event.target.value)}
              disabled={savingSuppression}
              placeholder="Requested removal during registration check"
              className="h-11 w-full rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3.5 text-base text-[var(--ink)] focus:border-[var(--primary)] focus:outline-none sm:text-sm"
            />
          </div>

          {suppressionError && (
            <div
              role="alert"
              className="rounded-lg border border-[var(--err)]/40 bg-[var(--err)]/10 px-3.5 py-2.5 text-sm text-[var(--err)]"
            >
              {suppressionError}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setManualModalOpen(false)}
              className="inline-flex h-11 items-center justify-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--ink)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingSuppression}
              className="inline-flex h-11 items-center justify-center rounded-lg bg-[var(--primary)] px-4 text-sm font-medium text-[var(--on-primary)] disabled:opacity-60"
            >
              {savingSuppression ? "Saving..." : "Save suppression"}
            </button>
          </div>
        </form>
      </DetailDialog>

      <DetailDialog
        open={pendingToggleRow !== null}
        onClose={() => setPendingToggleRow(null)}
        title={pendingToggleRow?.active ? "Lift Email Suppression?" : "Re-Suppress Address?"}
        subtitle={pendingToggleRow?.normalized_email}
      >
        <p className="text-sm leading-6 text-[var(--body)]">
          {pendingToggleRow?.active
            ? "Lifting suppression allows future campaigns and test sends to target this address again. Only confirm if the recipient's inbox issue is resolved."
            : "Re-suppressing immediately blocks outbound sends to this address across test emails, campaigns, and automations."}
        </p>
        {toggleError && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-[var(--err)]/40 bg-[var(--err)]/10 px-3.5 py-2.5 text-sm text-[var(--err)]"
          >
            {toggleError}
          </div>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setPendingToggleRow(null)}
            className="inline-flex h-11 items-center justify-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--ink)]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={togglingStatus}
            onClick={handleConfirmToggleSuppression}
            className="inline-flex h-11 items-center justify-center rounded-lg bg-[var(--primary)] px-4 text-sm font-medium text-[var(--on-primary)] disabled:opacity-60"
          >
            {togglingStatus
              ? "Updating..."
              : pendingToggleRow?.active
                ? "Confirm lift"
                : "Confirm suppress"}
          </button>
        </div>
      </DetailDialog>

      <DetailDialog
        open={selectedLog !== null}
        onClose={() => setSelectedLog(null)}
        title={selectedLog?.subject ?? "Email Log"}
        subtitle={selectedLog?.normalized_email}
      >
        {selectedLog && (
          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <div className="rounded-lg border border-[var(--hairline)] bg-[var(--canvas-soft)] p-3">
              <dt className="font-mono text-[11px] uppercase text-[var(--muted)]">Status</dt>
              <dd className="mt-1">
                <StatusBadge status={selectedLog.status} />
              </dd>
            </div>
            <div className="rounded-lg border border-[var(--hairline)] bg-[var(--canvas-soft)] p-3">
              <dt className="font-mono text-[11px] uppercase text-[var(--muted)]">From</dt>
              <dd className="mt-1 break-all font-mono text-xs text-[var(--ink)]">
                {selectedLog.from_address}
              </dd>
            </div>
            <div className="rounded-lg border border-[var(--hairline)] bg-[var(--canvas-soft)] p-3 sm:col-span-2">
              <dt className="font-mono text-[11px] uppercase text-[var(--muted)]">
                Provider Message ID
              </dt>
              <dd className="mt-1 break-all font-mono text-xs text-[var(--ink)]">
                {selectedLog.provider_message_id ?? "Blocked before provider send"}
              </dd>
            </div>
            {selectedLog.error_message && (
              <div className="rounded-lg border border-[var(--err)]/40 bg-[var(--err)]/10 p-3 sm:col-span-2">
                <dt className="font-mono text-[11px] uppercase text-[var(--err)]">Detail</dt>
                <dd className="mt-1 text-xs text-[var(--err)]">{selectedLog.error_message}</dd>
              </div>
            )}
          </dl>
        )}
      </DetailDialog>

      <DetailDialog
        open={selectedEvent !== null}
        onClose={() => setSelectedEvent(null)}
        title={selectedEvent?.event_type ?? "Webhook Event"}
        subtitle={selectedEvent?.svix_id}
      >
        {selectedEvent && (
          <div className="flex flex-col gap-3">
            <p className="font-mono text-xs text-[var(--muted)]">
              Received {formatDateTime(selectedEvent.received_at)}
            </p>
            <dl className="grid gap-2">
              {Object.entries(selectedEvent.payload_summary).map(([key, value]) => (
                <div
                  key={key}
                  className="flex flex-col gap-0.5 rounded-lg border border-[var(--hairline)] bg-[var(--canvas-soft)] p-3"
                >
                  <dt className="font-mono text-[11px] uppercase text-[var(--muted)]">{key}</dt>
                  <dd className="break-all font-mono text-xs text-[var(--ink)]">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </DetailDialog>
    </div>
  );
}

export function EmailFoundationView() {
  return <AppShell>{(user) => <EmailFoundationContent user={user} />}</AppShell>;
}
