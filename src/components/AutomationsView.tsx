"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Switch } from "@headlessui/react";
import { useAction, useMutation, useQuery } from "convex/react";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Lock,
  Play,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { AppShell, type ActiveStaffSession } from "@/components/AppShell";
import { CustomSelect, type SelectOption } from "@/components/ui/CustomSelect";
import { DetailDialog } from "@/components/ui/DetailDialog";
import { automationsApi } from "@/features/automations/convexRef";
import {
  formatEventDateInTimezone,
  formatOffsetLabel,
} from "@/features/automations/schedule";
import type {
  AutomationExecutionStatus,
  AutomationTriggerType,
} from "@/features/automations/schemas";

type OriginFilter = "all" | "sheet" | "walk_in";
type ExecutionStatusFilter = "all" | AutomationExecutionStatus;

interface AutomationRow {
  _id: string;
  name: string;
  trigger_type: AutomationTriggerType;
  offset_minutes: number;
  template_id: string;
  template_name: string;
  reply_to?: string;
  audience_filter: {
    origin?: OriginFilter;
    registration_source?: string;
    team_department?: string;
    referrer?: string;
    only_consented?: boolean;
  };
  active: boolean;
  max_attempts: number;
  updated_at: number;
}

interface ExecutionRow {
  _id: string;
  automation_id: string;
  automation_name: string;
  participant_name: string;
  trigger_type: AutomationTriggerType;
  recipient_email?: string;
  normalized_email?: string;
  status: AutomationExecutionStatus;
  scheduled_for: number;
  attempts: number;
  max_attempts: number;
  last_error?: string;
  updated_at: number;
}

const TRIGGER_OPTIONS: ReadonlyArray<SelectOption<AutomationTriggerType>> = [
  { value: "registration_welcome", label: "Registration Welcome" },
  { value: "registration_confirmation", label: "Registration Confirmation" },
  { value: "pre_event_reminder", label: "Pre-Event Reminder" },
  { value: "post_event_thank_you", label: "Post-Event Thank You" },
];

const TRIGGER_LABELS: Record<AutomationTriggerType, string> = {
  registration_welcome: "Welcome",
  registration_confirmation: "Confirmation",
  pre_event_reminder: "Pre-event",
  post_event_thank_you: "Post-event",
};

const ORIGIN_OPTIONS: ReadonlyArray<SelectOption<OriginFilter>> = [
  { value: "all", label: "All origins" },
  { value: "sheet", label: "Google Sheet only" },
  { value: "walk_in", label: "Walk-ins only" },
];

const EXECUTION_FILTER_OPTIONS: ReadonlyArray<SelectOption<ExecutionStatusFilter>> = [
  { value: "all", label: "All statuses" },
  { value: "pending", label: "Pending" },
  { value: "processing", label: "Processing" },
  { value: "sent", label: "Sent" },
  { value: "delivered", label: "Delivered" },
  { value: "failed", label: "Failed" },
  { value: "blocked_suppressed", label: "Blocked / Suppressed" },
  { value: "cancelled", label: "Cancelled" },
];

const TIMEZONE_PRESETS: ReadonlyArray<SelectOption<string>> = [
  { value: "Africa/Lagos", label: "Africa/Lagos (WAT)" },
  { value: "UTC", label: "UTC" },
  { value: "Europe/London", label: "Europe/London" },
  { value: "America/New_York", label: "America/New_York" },
];

function formatShortDateTime(epochMs: number): string {
  return new Date(epochMs).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function toDatetimeLocalValue(epochMs: number): string {
  const date = new Date(epochMs);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function ExecutionStatusBadge({ status }: { status: AutomationExecutionStatus }) {
  const styles =
    status === "delivered" || status === "sent"
      ? "border-[var(--ok)]/40 bg-[var(--ok)]/10 text-[var(--ok)]"
      : status === "pending" || status === "processing" || status === "delivery_delayed"
        ? "border-[var(--accent-warm)]/40 bg-[var(--accent-warm-surface)] text-[var(--accent-warm-ink)]"
        : status === "cancelled"
          ? "border-[var(--hairline-strong)] bg-[var(--canvas-soft)] text-[var(--muted)]"
          : "border-[var(--err)]/40 bg-[var(--err)]/10 text-[var(--err)]";

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium ${styles}`}
    >
      {status.replaceAll("_", " ")}
    </span>
  );
}

function AutomationsContent({ user }: { user: ActiveStaffSession }) {
  const canManage = user.permissions.includes("automations:manage");
  const canManageSettings = user.permissions.includes("settings:manage");

  const workspace = useQuery(
    automationsApi.automationsMutations.listAutomationWorkspace,
    canManage ? {} : "skip",
  );

  const saveEventSettings = useMutation(
    automationsApi.automationsMutations.saveEventSettings,
  );
  const saveAutomation = useMutation(
    automationsApi.automationsMutations.saveAutomation,
  );
  const setAutomationActive = useMutation(
    automationsApi.automationsMutations.setAutomationActive,
  );
  const deleteAutomation = useMutation(
    automationsApi.automationsMutations.deleteAutomation,
  );
  const retryFailedAutomationExecutions = useMutation(
    automationsApi.automationsMutations.retryFailedAutomationExecutions,
  );
  const runDueAutomationsNow = useAction(
    automationsApi.automations.runDueAutomationsNow,
  );

  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [statusFilter, setStatusFilter] = useState<ExecutionStatusFilter>("all");
  const [runningSweep, setRunningSweep] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  // Event settings dialog
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [eventName, setEventName] = useState("PROJECT B.E.S.T Event");
  const [eventDateLocal, setEventDateLocal] = useState(() =>
    toDatetimeLocalValue(Date.now() + 7 * 24 * 60 * 60 * 1000),
  );
  const [eventTimezone, setEventTimezone] = useState("Africa/Lagos");
  const [eventVenue, setEventVenue] = useState("Main Auditorium");
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  // Automation composer modal
  const [flowModalOpen, setFlowModalOpen] = useState(false);
  const [editingFlowId, setEditingFlowId] = useState<string | undefined>(undefined);
  const [flowName, setFlowName] = useState("");
  const [flowTrigger, setFlowTrigger] =
    useState<AutomationTriggerType>("registration_welcome");
  const [flowOffsetMinutes, setFlowOffsetMinutes] = useState("0");
  const [flowTemplateId, setFlowTemplateId] = useState("");
  const [flowReplyTo, setFlowReplyTo] = useState("");
  const [flowOrigin, setFlowOrigin] = useState<OriginFilter>("all");
  const [flowSource, setFlowSource] = useState("");
  const [flowDept, setFlowDept] = useState("");
  const [flowOnlyConsented, setFlowOnlyConsented] = useState(false);
  const [flowActive, setFlowActive] = useState(true);
  const [savingFlow, setSavingFlow] = useState(false);
  const [flowError, setFlowError] = useState<string | null>(null);

  // Delete confirmation modal (zero window.confirm)
  const [deleteTarget, setDeleteTarget] = useState<AutomationRow | null>(null);
  const [deletingFlow, setDeletingFlow] = useState(false);

  if (!canManage) {
    return (
      <section className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-6">
        <div className="flex items-start gap-3">
          <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[var(--muted)]" strokeWidth={1.75} />
          <div>
            <h1 className="font-[family-name:var(--font-display)] text-xl font-medium text-[var(--ink)]">
              Automation permissions required
            </h1>
            <p className="mt-1 text-sm text-[var(--body)]">
              Timed email automations and execution logs are restricted to Operations Admins and Super Admins.
            </p>
          </div>
        </div>
      </section>
    );
  }

  const templates = workspace?.templates ?? [];
  const automations: ReadonlyArray<AutomationRow> = workspace?.automations ?? [];
  const executions: ReadonlyArray<ExecutionRow> = workspace?.executions ?? [];
  const filteredExecutions = executions.filter(
    (exec) => statusFilter === "all" || exec.status === statusFilter,
  );

  const templateOptions: SelectOption<string>[] =
    templates.length > 0
      ? templates.map((t: { _id: string; name: string }) => ({ value: t._id, label: t.name }))
      : [{ value: "", label: "No templates available" }];

  const sourceOptions: SelectOption<string>[] = [
    { value: "", label: "All sources" },
    ...(workspace?.facets.sources ?? []).map((s: string) => ({ value: s, label: s })),
  ];
  const deptOptions: SelectOption<string>[] = [
    { value: "", label: "All departments" },
    ...(workspace?.facets.departments ?? []).map((d: string) => ({ value: d, label: d })),
  ];

  function openSettingsModal() {
    if (workspace?.eventSettings) {
      setEventName(workspace.eventSettings.event_name);
      setEventDateLocal(toDatetimeLocalValue(workspace.eventSettings.event_start_at));
      setEventTimezone(workspace.eventSettings.event_timezone);
      setEventVenue(workspace.eventSettings.event_venue);
    }
    setSettingsError(null);
    setSettingsOpen(true);
  }

  async function handleSaveSettings(event: FormEvent) {
    event.preventDefault();
    setSettingsError(null);
    const parsedTime = Date.parse(eventDateLocal);
    if (!Number.isFinite(parsedTime) || parsedTime <= 0) {
      setSettingsError("Enter a valid event date and time.");
      return;
    }

    setSavingSettings(true);
    try {
      const res = await saveEventSettings({
        event_name: eventName,
        event_start_at: parsedTime,
        event_timezone: eventTimezone,
        event_venue: eventVenue,
      });
      setSettingsOpen(false);
      setBanner({
        ok: true,
        text: `Event schedule updated (${res.rescheduledCount} pending reminder job(s) rescheduled).`,
      });
    } catch (error) {
      setSettingsError(
        error instanceof Error ? error.message : "Failed to save event settings.",
      );
    } finally {
      setSavingSettings(false);
    }
  }

  function openNewAutomation() {
    setEditingFlowId(undefined);
    setFlowName("");
    setFlowTrigger("registration_welcome");
    setFlowOffsetMinutes("0");
    setFlowTemplateId(templates[0]?._id ?? "");
    setFlowReplyTo("");
    setFlowOrigin("all");
    setFlowSource("");
    setFlowDept("");
    setFlowOnlyConsented(false);
    setFlowActive(true);
    setFlowError(null);
    setFlowModalOpen(true);
  }

  function openEditAutomation(row: AutomationRow) {
    setEditingFlowId(row._id);
    setFlowName(row.name);
    setFlowTrigger(row.trigger_type);
    setFlowOffsetMinutes(String(row.offset_minutes));
    setFlowTemplateId(
      templates.some((t: { _id: string }) => t._id === row.template_id)
        ? row.template_id
        : templates[0]?._id ?? "",
    );
    setFlowReplyTo(row.reply_to ?? "");
    setFlowOrigin(row.audience_filter.origin ?? "all");
    setFlowSource(row.audience_filter.registration_source ?? "");
    setFlowDept(row.audience_filter.team_department ?? "");
    setFlowOnlyConsented(row.audience_filter.only_consented ?? false);
    setFlowActive(row.active);
    setFlowError(null);
    setFlowModalOpen(true);
  }

  async function handleSaveAutomation(event: FormEvent) {
    event.preventDefault();
    setFlowError(null);
    const parsedOffset = Number(flowOffsetMinutes);
    if (!Number.isInteger(parsedOffset)) {
      setFlowError("Offset minutes must be a whole integer.");
      return;
    }
    if (!flowTemplateId) {
      setFlowError("Create a template under Campaigns before saving an automation.");
      return;
    }

    setSavingFlow(true);
    try {
      await saveAutomation({
        ...(editingFlowId ? { automationId: editingFlowId as never } : {}),
        name: flowName,
        trigger_type: flowTrigger,
        offset_minutes: parsedOffset,
        template_id: flowTemplateId as never,
        ...(flowReplyTo.trim() ? { reply_to: flowReplyTo.trim() } : {}),
        audience_filter: {
          origin: flowOrigin,
          ...(flowSource ? { registration_source: flowSource } : {}),
          ...(flowDept ? { team_department: flowDept } : {}),
          only_consented: flowOnlyConsented,
        },
        active: flowActive,
      });
      setFlowModalOpen(false);
      setBanner({ ok: true, text: "Automation rule saved." });
    } catch (error) {
      setFlowError(
        error instanceof Error ? error.message : "Could not save automation rule.",
      );
    } finally {
      setSavingFlow(false);
    }
  }

  async function handleToggleActive(row: AutomationRow, nextActive: boolean) {
    try {
      await setAutomationActive({
        automationId: row._id as never,
        active: nextActive,
      });
      setBanner({
        ok: true,
        text: nextActive
          ? `Automation "${row.name}" activated.`
          : `Automation "${row.name}" paused (unsent pending jobs cancelled).`,
      });
    } catch (error) {
      setBanner({
        ok: false,
        text: error instanceof Error ? error.message : "Could not update automation state.",
      });
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeletingFlow(true);
    try {
      await deleteAutomation({ automationId: deleteTarget._id as never });
      setBanner({ ok: true, text: `Deleted automation "${deleteTarget.name}".` });
      setDeleteTarget(null);
    } catch (error) {
      setBanner({
        ok: false,
        text: error instanceof Error ? error.message : "Could not delete automation.",
      });
    } finally {
      setDeletingFlow(false);
    }
  }

  async function handleRunDueNow() {
    setRunningSweep(true);
    try {
      const result = await runDueAutomationsNow({});
      setBanner({
        ok: result.failedCount === 0,
        text: `Automation sweep completed: ${result.processedCount} processed (${result.sentCount} sent, ${result.failedCount} failed).`,
      });
    } catch (error) {
      setBanner({
        ok: false,
        text: error instanceof Error ? error.message : "Failed to run automation sweep.",
      });
    } finally {
      setRunningSweep(false);
    }
  }

  async function handleRetryExecution(executionId?: string) {
    setRetryingId(executionId ?? "all");
    try {
      const queued = await retryFailedAutomationExecutions(
        executionId ? { executionId: executionId as never } : {},
      );
      if (queued.queuedCount > 0) {
        const sweep = await runDueAutomationsNow({});
        setBanner({
          ok: sweep.failedCount === 0,
          text: `Retried ${queued.queuedCount} failed job(s): ${sweep.sentCount} sent, ${sweep.failedCount} failed.`,
        });
      } else {
        setBanner({ ok: true, text: "No active failed jobs remained to retry." });
      }
    } catch (error) {
      setBanner({
        ok: false,
        text: error instanceof Error ? error.message : "Retry failed.",
      });
    } finally {
      setRetryingId(null);
    }
  }

  const parsedSettingsPreviewMs = Date.parse(eventDateLocal);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="font-mono text-[11px] font-medium uppercase tracking-[0.088em] text-[var(--muted)]">
            Scheduled Convex Flows & Retries
          </span>
          <h1 className="mt-1 font-[family-name:var(--font-display)] text-2xl font-medium tracking-[-0.02em] text-[var(--ink)] sm:text-[28px]">
            Email Automations
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={runningSweep}
            onClick={handleRunDueNow}
            className="inline-flex h-11 items-center gap-2 rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface)] px-3.5 text-sm font-medium text-[var(--ink)] transition-[transform,border-color] duration-150 active:scale-[0.97] disabled:opacity-50"
          >
            <Play className="h-4 w-4 text-[var(--primary-ink)]" strokeWidth={1.75} />
            <span>{runningSweep ? "Running..." : "Run due now"}</span>
          </button>
          <button
            type="button"
            onClick={openNewAutomation}
            className="inline-flex h-11 items-center gap-2 rounded-lg bg-[var(--primary)] px-4 text-sm font-medium text-[var(--on-primary)] transition-[transform,background-color] duration-150 active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--primary-hover)]"
          >
            <Plus className="h-4 w-4" strokeWidth={1.75} />
            <span>New automation</span>
          </button>
        </div>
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

      {/* 4-Card KPI Row */}
      {workspace === undefined ? (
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
              Active Flows
            </span>
            <p className="mt-2 font-mono text-2xl font-medium tabular-nums text-[var(--ink)]">
              {workspace.summary.active_flows}
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">Cron sweep every 1 min</p>
          </div>
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Pending Jobs
            </span>
            <p className="mt-2 font-mono text-2xl font-medium tabular-nums text-[var(--accent-warm-ink)]">
              {workspace.summary.pending_jobs}
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">Queued for schedule</p>
          </div>
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Sent / Delivered
            </span>
            <p className="mt-2 font-mono text-2xl font-medium tabular-nums text-[var(--ok)]">
              {workspace.summary.sent_or_delivered}
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">Idempotent executions</p>
          </div>
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Failed / Retrying
            </span>
            <p className="mt-2 font-mono text-2xl font-medium tabular-nums text-[var(--err)]">
              {workspace.summary.failed_or_retrying}
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">Auto-backoff up to 3x</p>
          </div>
        </div>
      )}

      {/* Workspace Event Schedule Card */}
      <section className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <CalendarClock
              className="mt-0.5 h-5 w-5 shrink-0 text-[var(--primary-ink)]"
              strokeWidth={1.75}
            />
            <div>
              <h2 className="font-[family-name:var(--font-display)] text-base font-medium text-[var(--ink)]">
                Event Schedule & Timezone
              </h2>
              {workspace?.eventSettings ? (
                <p className="mt-1 text-sm text-[var(--body)]">
                  <span className="font-medium text-[var(--ink)]">
                    {workspace.eventSettings.event_name}
                  </span>{" "}
                  —{" "}
                  <span className="font-mono text-xs">
                    {formatEventDateInTimezone(
                      workspace.eventSettings.event_start_at,
                      workspace.eventSettings.event_timezone,
                    )}
                  </span>{" "}
                  at {workspace.eventSettings.event_venue} ({workspace.eventSettings.event_timezone})
                </p>
              ) : (
                <p className="mt-1 text-sm text-[var(--muted)]">
                  No event date configured yet. Pre-event reminders and post-event thank-you flows require an event date and IANA timezone.
                </p>
              )}
            </div>
          </div>

          {canManageSettings ? (
            <button
              type="button"
              onClick={openSettingsModal}
              className="inline-flex h-11 shrink-0 items-center justify-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-4 text-sm font-medium text-[var(--ink)] transition-[transform,border-color] duration-150 active:scale-[0.97]"
            >
              {workspace?.eventSettings ? "Update event schedule" : "Configure event schedule"}
            </button>
          ) : (
            <span className="font-mono text-xs text-[var(--muted)]">
              Super Admin manages schedule
            </span>
          )}
        </div>
      </section>

      {/* Automations List */}
      <section className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)]">
        <div className="flex items-center justify-between border-b border-[var(--hairline)] bg-[var(--canvas-soft)] px-5 py-3.5">
          <h2 className="font-[family-name:var(--font-display)] text-base font-medium text-[var(--ink)]">
            Configured Automation Rules
          </h2>
          {templates.length === 0 && (
            <Link
              href="/campaigns"
              className="text-xs font-medium text-[var(--primary-ink)] hover:underline"
            >
              Create templates in Campaigns
            </Link>
          )}
        </div>

        {workspace === undefined ? (
          <div className="space-y-3 p-5" aria-busy="true">
            <div className="best-skeleton h-14 w-full rounded-lg" />
            <div className="best-skeleton h-14 w-full rounded-lg" />
          </div>
        ) : automations.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-[var(--ink)]">No automations configured yet</p>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Create registration welcome flows or event-date reminders backed by Convex scheduled jobs.
            </p>
            <button
              type="button"
              onClick={openNewAutomation}
              className="mt-4 inline-flex h-11 items-center gap-2 rounded-lg bg-[var(--primary)] px-4 text-sm font-medium text-[var(--on-primary)] transition-[transform,background-color] duration-150 active:scale-[0.97]"
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} />
              <span>Create first automation</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[var(--hairline)]">
            {automations.map((row) => (
              <div
                key={row._id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="block max-w-full truncate font-medium text-[var(--ink)]">{row.name}</span>
                    <span className="rounded-md border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-2 py-0.5 font-mono text-[11px] text-[var(--body)]">
                      {TRIGGER_LABELS[row.trigger_type]}
                    </span>
                    <span className="font-mono text-xs text-[var(--muted)]">
                      {formatOffsetLabel(row.trigger_type, row.offset_minutes)}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-xs text-[var(--muted)]">
                    Template: {row.template_name} · Max attempts: {row.max_attempts}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <Switch
                    checked={row.active}
                    onChange={(next) => handleToggleActive(row, next)}
                    aria-label={`Toggle automation ${row.name}`}
                    className="group relative inline-flex h-11 w-12 shrink-0 cursor-pointer items-center justify-center rounded-lg"
                  >
                    <span
                      className={`inline-flex h-6 w-11 items-center rounded-full border transition-colors duration-150 ${
                        row.active
                          ? "border-[var(--ok)] bg-[var(--ok)]"
                          : "border-[var(--hairline-strong)] bg-[var(--canvas-soft)]"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 rounded-full bg-white transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                          row.active ? "translate-x-6" : "translate-x-1"
                        }`}
                      />
                    </span>
                  </Switch>

                  <button
                    type="button"
                    onClick={() => openEditAutomation(row)}
                    className="inline-flex h-11 items-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3.5 text-xs font-medium text-[var(--ink)] transition-[transform,border-color] duration-150 active:scale-[0.97]"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(row)}
                    aria-label={`Delete automation ${row.name}`}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] text-[var(--muted)] transition-[transform,color] duration-150 active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:text-[var(--err)]"
                  >
                    <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Execution History & Retry Panel */}
      <section className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)]">
        <div className="flex flex-col gap-3 border-b border-[var(--hairline)] bg-[var(--canvas-soft)] px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-[var(--primary-ink)]" strokeWidth={1.75} />
            <h2 className="font-[family-name:var(--font-display)] text-base font-medium text-[var(--ink)]">
              Execution History
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="w-48">
              <CustomSelect
                label="Filter status"
                value={statusFilter}
                onChange={setStatusFilter}
                options={EXECUTION_FILTER_OPTIONS}
              />
            </div>
            {(workspace?.summary.failed_or_retrying ?? 0) > 0 && (
              <button
                type="button"
                disabled={retryingId !== null}
                onClick={() => handleRetryExecution()}
                className="mt-4 inline-flex h-11 items-center gap-2 rounded-lg bg-[var(--primary)] px-3.5 text-xs font-medium text-[var(--on-primary)] transition-[transform,background-color] duration-150 active:scale-[0.97] disabled:opacity-50 sm:mt-5"
              >
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>{retryingId === "all" ? "Retrying..." : "Retry all failed"}</span>
              </button>
            )}
          </div>
        </div>

        {workspace === undefined ? (
          <div className="space-y-3 p-5" aria-busy="true">
            <div className="best-skeleton h-12 w-full rounded-lg" />
            <div className="best-skeleton h-12 w-full rounded-lg" />
            <div className="best-skeleton h-12 w-full rounded-lg" />
          </div>
        ) : filteredExecutions.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-[var(--ink)]">
              No automation executions match this filter
            </p>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Executions appear here once new registrants sync or scheduled event reminders enqueue.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--hairline)] bg-[var(--canvas-soft)] font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
                  <th scope="col" className="px-4 py-3">Recipient</th>
                  <th scope="col" className="px-4 py-3">Automation</th>
                  <th scope="col" className="px-4 py-3">Status</th>
                  <th scope="col" className="px-4 py-3">Scheduled</th>
                  <th scope="col" className="px-4 py-3">Attempts</th>
                  <th scope="col" className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hairline)]">
                {filteredExecutions.map((exec) => (
                  <tr
                    key={exec._id}
                    className="transition-colors duration-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--surface-hover)]"
                  >
                    <td className="max-w-[230px] px-4 py-3">
                      <span className="block truncate font-medium text-[var(--ink)]">
                        {exec.participant_name}
                      </span>
                      <span className="block truncate font-mono text-xs text-[var(--muted)]">
                        {exec.normalized_email ?? exec.recipient_email ?? "No email"}
                      </span>
                      {exec.last_error && (
                        <span className="mt-0.5 block truncate text-xs text-[var(--err)]">
                          {exec.last_error}
                        </span>
                      )}
                    </td>
                    <td className="max-w-[180px] px-4 py-3">
                      <span className="block truncate text-[var(--ink)]">
                        {exec.automation_name}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <ExecutionStatusBadge status={exec.status} />
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums text-[var(--muted)]">
                      {formatShortDateTime(exec.scheduled_for)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums text-[var(--body)]">
                      {exec.attempts}/{exec.max_attempts}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {exec.status === "failed" && (
                        <button
                          type="button"
                          disabled={retryingId !== null}
                          onClick={() => handleRetryExecution(exec._id)}
                          className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-xs font-medium text-[var(--ink)] transition-[transform,border-color] duration-150 active:scale-[0.97] disabled:opacity-50"
                        >
                          <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
                          <span>{retryingId === exec._id ? "Retrying..." : "Retry"}</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Event Schedule Modal */}
      <DetailDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="Configure Event Schedule"
        subtitle="Controls pre-event reminders, post-event thank-you flows, and {{event_date}} formatting."
      >
        <form onSubmit={handleSaveSettings} className="flex flex-col gap-4">
          {settingsError && (
            <div
              role="alert"
              className="rounded-lg border border-[var(--err)]/40 bg-[var(--err)]/10 p-3 text-xs text-[var(--err)]"
            >
              {settingsError}
            </div>
          )}
          <label className="flex flex-col gap-1">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Event name
            </span>
            <input
              type="text"
              required
              value={eventName}
              onChange={(e) => setEventName(e.target.value)}
              className="h-11 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-base text-[var(--ink)] sm:text-sm"
            />
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
                Event start date & time
              </span>
              <input
                type="datetime-local"
                required
                value={eventDateLocal}
                onChange={(e) => setEventDateLocal(e.target.value)}
                className="h-11 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-base text-[var(--ink)] sm:text-sm"
              />
            </label>
            <CustomSelect
              label="Event timezone (IANA)"
              value={eventTimezone}
              onChange={setEventTimezone}
              options={TIMEZONE_PRESETS}
            />
          </div>
          <label className="flex flex-col gap-1">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Event venue
            </span>
            <input
              type="text"
              required
              value={eventVenue}
              onChange={(e) => setEventVenue(e.target.value)}
              className="h-11 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-base text-[var(--ink)] sm:text-sm"
            />
          </label>
          {Number.isFinite(parsedSettingsPreviewMs) && (
            <p className="rounded-lg border border-[var(--hairline)] bg-[var(--canvas-soft)] p-3 font-mono text-xs text-[var(--body)]">
              Formatted preview:{" "}
              {formatEventDateInTimezone(parsedSettingsPreviewMs, eventTimezone)}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              className="inline-flex h-11 items-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--ink)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex h-11 items-center rounded-lg bg-[var(--primary)] px-4 text-sm font-medium text-[var(--on-primary)] transition-[transform,background-color] duration-150 active:scale-[0.97] disabled:opacity-50"
            >
              {savingSettings ? "Saving..." : "Save schedule"}
            </button>
          </div>
        </form>
      </DetailDialog>

      {/* Automation Rule Modal */}
      <DetailDialog
        open={flowModalOpen}
        onClose={() => setFlowModalOpen(false)}
        title={editingFlowId ? "Edit Automation Rule" : "New Automation Rule"}
      >
        <form onSubmit={handleSaveAutomation} className="flex flex-col gap-4">
          {flowError && (
            <div
              role="alert"
              className="rounded-lg border border-[var(--err)]/40 bg-[var(--err)]/10 p-3 text-xs text-[var(--err)]"
            >
              {flowError}
            </div>
          )}
          <label className="flex flex-col gap-1">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Automation name
            </span>
            <input
              type="text"
              required
              value={flowName}
              onChange={(e) => setFlowName(e.target.value)}
              placeholder="24h Pre-Event Reminder"
              className="h-11 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-base text-[var(--ink)] sm:text-sm"
            />
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <CustomSelect
              label="Trigger"
              value={flowTrigger}
              onChange={(val) => {
                setFlowTrigger(val);
                if (val === "pre_event_reminder" && Number(flowOffsetMinutes) > 0) {
                  setFlowOffsetMinutes("-1440");
                } else if (val !== "pre_event_reminder" && Number(flowOffsetMinutes) < 0) {
                  setFlowOffsetMinutes("0");
                }
              }}
              options={TRIGGER_OPTIONS}
            />
            <label className="flex flex-col gap-1">
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
                Offset minutes
              </span>
              <input
                type="number"
                required
                value={flowOffsetMinutes}
                onChange={(e) => setFlowOffsetMinutes(e.target.value)}
                className="h-11 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 font-mono text-base text-[var(--ink)] sm:text-sm"
              />
              <span className="text-[11px] text-[var(--muted)]">
                {flowTrigger === "pre_event_reminder"
                  ? "Use negative minutes before event (e.g. -1440 = 24h before)."
                  : "Use 0 for immediate or positive minutes delay."}
              </span>
            </label>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <CustomSelect
              label="Email template"
              value={flowTemplateId}
              onChange={setFlowTemplateId}
              options={templateOptions}
            />
            <label className="flex flex-col gap-1">
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
                Reply-to (optional)
              </span>
              <input
                type="email"
                value={flowReplyTo}
                onChange={(e) => setFlowReplyTo(e.target.value)}
                placeholder="ops@projectbest.org"
                className="h-11 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-base text-[var(--ink)] sm:text-sm"
              />
            </label>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <CustomSelect
              label="Origin"
              value={flowOrigin}
              onChange={setFlowOrigin}
              options={ORIGIN_OPTIONS}
            />
            <CustomSelect
              label="Source"
              value={flowSource}
              onChange={setFlowSource}
              options={sourceOptions}
            />
            <CustomSelect
              label="Department"
              value={flowDept}
              onChange={setFlowDept}
              options={deptOptions}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Switch
                checked={flowOnlyConsented}
                onChange={setFlowOnlyConsented}
                aria-label="Require explicit marketing consent"
                className="group relative inline-flex h-11 w-12 shrink-0 cursor-pointer items-center justify-center rounded-lg"
              >
                <span
                  className={`inline-flex h-6 w-11 items-center rounded-full border transition-colors duration-150 ${
                    flowOnlyConsented
                      ? "border-[var(--primary)] bg-[var(--primary)]"
                      : "border-[var(--hairline-strong)] bg-[var(--canvas-soft)]"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full bg-white transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                      flowOnlyConsented ? "translate-x-6" : "translate-x-1"
                    }`}
                  />
                </span>
              </Switch>
              <span className="text-sm text-[var(--body)]">Require consent flag</span>
            </div>
            <div className="flex items-center gap-2">
              <Switch
                checked={flowActive}
                onChange={setFlowActive}
                aria-label="Enable automation immediately"
                className="group relative inline-flex h-11 w-12 shrink-0 cursor-pointer items-center justify-center rounded-lg"
              >
                <span
                  className={`inline-flex h-6 w-11 items-center rounded-full border transition-colors duration-150 ${
                    flowActive
                      ? "border-[var(--ok)] bg-[var(--ok)]"
                      : "border-[var(--hairline-strong)] bg-[var(--canvas-soft)]"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full bg-white transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                      flowActive ? "translate-x-6" : "translate-x-1"
                    }`}
                  />
                </span>
              </Switch>
              <span className="text-sm text-[var(--body)]">Active</span>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFlowModalOpen(false)}
              className="inline-flex h-11 items-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--ink)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingFlow}
              className="inline-flex h-11 items-center rounded-lg bg-[var(--primary)] px-4 text-sm font-medium text-[var(--on-primary)] transition-[transform,background-color] duration-150 active:scale-[0.97] disabled:opacity-50"
            >
              {savingFlow ? "Saving..." : "Save automation"}
            </button>
          </div>
        </form>
      </DetailDialog>

      {/* Delete Confirmation Dialog (Zero window.confirm) */}
      <DetailDialog
        open={Boolean(deleteTarget)}
        onClose={() => !deletingFlow && setDeleteTarget(null)}
        title="Delete Automation Rule"
        subtitle={deleteTarget?.name}
      >
        <div className="flex flex-col gap-4 text-sm text-[var(--body)]">
          <p>
            Deleting this automation will cancel all unsent pending jobs for{" "}
            <span className="font-medium text-[var(--ink)]">{deleteTarget?.name}</span>. Past sent logs remain in execution history.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={deletingFlow}
              onClick={() => setDeleteTarget(null)}
              className="inline-flex h-11 items-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--ink)]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deletingFlow}
              onClick={handleConfirmDelete}
              className="inline-flex h-11 items-center rounded-lg bg-[var(--err)] px-4 text-sm font-medium text-white transition-[transform,opacity] duration-150 active:scale-[0.97] disabled:opacity-50"
            >
              {deletingFlow ? "Deleting..." : "Confirm delete"}
            </button>
          </div>
        </div>
      </DetailDialog>
    </div>
  );
}

export function AutomationsView() {
  return <AppShell>{(user) => <AutomationsContent user={user} />}</AppShell>;
}
