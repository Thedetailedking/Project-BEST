"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Switch } from "@headlessui/react";
import { useAction, useMutation, useQuery } from "convex/react";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  FileText,
  Lock,
  Mail,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Users,
} from "lucide-react";
import { AppShell, type ActiveStaffSession } from "@/components/AppShell";
import { CustomSelect, type SelectOption } from "@/components/ui/CustomSelect";
import { DetailDialog } from "@/components/ui/DetailDialog";
import { campaignsApi } from "@/features/campaigns/convexRef";
import {
  DEFAULT_EVENT_CONTEXT,
  SUPPORTED_TEMPLATE_VARIABLES,
  type CampaignStatus,
  type RecipientOutcomeStatus,
} from "@/features/campaigns/schemas";

type WorkspaceTab = "campaigns" | "templates";
type OriginFilter = "all" | "sheet" | "walk_in";

interface AudienceFilterState {
  origin: OriginFilter;
  registration_source: string;
  team_department: string;
  referrer: string;
  only_consented: boolean;
}

interface TemplateRow {
  _id: string;
  name: string;
  subject: string;
  html_body: string;
  text_body?: string;
  supported_variables: string[];
  updated_at: number;
}

interface CampaignRow {
  _id: string;
  name: string;
  subject: string;
  from_address: string;
  reply_to?: string;
  template_id?: string;
  html_body: string;
  text_body?: string;
  audience_filter: {
    origin?: OriginFilter;
    registration_source?: string;
    team_department?: string;
    referrer?: string;
    only_consented?: boolean;
  };
  event_context: {
    event_name: string;
    event_date: string;
    event_venue: string;
  };
  status: CampaignStatus;
  recipient_snapshot_count: number;
  excluded_counts: {
    invalid_or_missing: number;
    suppressed: number;
    duplicate_in_campaign: number;
    unconsented: number;
  };
  sent_count: number;
  delivered_count: number;
  bounced_count: number;
  failed_count: number;
  sent_at?: number;
  completed_at?: number;
  last_error?: string;
  created_at: number;
  updated_at: number;
}

interface CampaignRecipientRow {
  _id: string;
  recipient_email: string;
  normalized_email: string;
  full_name: string;
  status: RecipientOutcomeStatus;
  attempts: number;
  provider_message_id?: string;
  error_message?: string;
  updated_at: number;
}

const ORIGIN_OPTIONS: ReadonlyArray<SelectOption<OriginFilter>> = [
  { value: "all", label: "All origins" },
  { value: "sheet", label: "Google Sheet only" },
  { value: "walk_in", label: "Walk-ins only" },
];

const DEFAULT_FILTER: AudienceFilterState = {
  origin: "all",
  registration_source: "",
  team_department: "",
  referrer: "",
  only_consented: false,
};

const DEFAULT_HTML_SNIPPET =
  "<p>Hello {{first_name}},</p>\n<p>We are excited to welcome you to {{event_name}} on {{event_date}} at {{event_venue}}.</p>\n<p>Best regards,<br />PROJECT B.E.S.T Team</p>";

function formatDateTime(epochMs: number): string {
  return new Date(epochMs).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function CampaignStatusBadge({ status }: { status: CampaignStatus | RecipientOutcomeStatus }) {
  const styles =
    status === "completed" || status === "delivered" || status === "sent"
      ? "border-[var(--ok)]/40 bg-[var(--ok)]/10 text-[var(--ok)]"
      : status === "sending" || status === "partial" || status === "queued" || status === "delivery_delayed"
        ? "border-[var(--accent-warm)]/40 bg-[var(--accent-warm-surface)] text-[var(--accent-warm-ink)]"
        : status === "draft"
          ? "border-[var(--hairline-strong)] bg-[var(--canvas-soft)] text-[var(--body)]"
          : "border-[var(--err)]/40 bg-[var(--err)]/10 text-[var(--err)]";

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium ${styles}`}
    >
      {status.replaceAll("_", " ")}
    </span>
  );
}

function CampaignsContent({ user }: { user: ActiveStaffSession }) {
  const canManage = user.permissions.includes("campaigns:manage");
  const workspace = useQuery(
    campaignsApi.campaignsMutations.listCampaignWorkspace,
    canManage ? {} : "skip",
  );

  const saveTemplate = useMutation(campaignsApi.campaignsMutations.saveTemplate);
  const deleteTemplate = useMutation(campaignsApi.campaignsMutations.deleteTemplate);
  const saveCampaignDraft = useMutation(campaignsApi.campaignsMutations.saveCampaignDraft);
  const deleteCampaignDraft = useMutation(campaignsApi.campaignsMutations.deleteCampaignDraft);
  const sendCampaignTestEmail = useAction(campaignsApi.campaigns.sendCampaignTestEmail);
  const dispatchCampaign = useAction(campaignsApi.campaigns.dispatchCampaign);
  const retryFailedCampaignRecipients = useAction(
    campaignsApi.campaigns.retryFailedCampaignRecipients,
  );

  const [activeTab, setActiveTab] = useState<WorkspaceTab>("campaigns");
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);

  // Campaign composer drawer state
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingCampaignId, setEditingCampaignId] = useState<string | undefined>(undefined);
  const [campName, setCampName] = useState("");
  const [campSubject, setCampSubject] = useState("");
  const [campReplyTo, setCampReplyTo] = useState("");
  const [campTemplateId, setCampTemplateId] = useState("");
  const [campHtml, setCampHtml] = useState(DEFAULT_HTML_SNIPPET);
  const [campText, setCampText] = useState("");
  const [campEventName, setCampEventName] = useState<string>(DEFAULT_EVENT_CONTEXT.event_name);
  const [campEventDate, setCampEventDate] = useState<string>(DEFAULT_EVENT_CONTEXT.event_date);
  const [campEventVenue, setCampEventVenue] = useState<string>(DEFAULT_EVENT_CONTEXT.event_venue);
  const [campFilter, setCampFilter] = useState<AudienceFilterState>(DEFAULT_FILTER);
  const [savingDraft, setSavingDraft] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);

  // Test send inside composer
  const [testTo, setTestTo] = useState(user.email);
  const [sendingTest, setSendingTest] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Confirm bulk dispatch dialog
  const [confirmDispatchOpen, setConfirmDispatchOpen] = useState(false);
  const [dispatchTargetId, setDispatchTargetId] = useState<string | null>(null);
  const [dispatching, setDispatching] = useState(false);

  // Outcome inspection drawer
  const [inspectCampaignId, setInspectCampaignId] = useState<string | null>(null);
  const campaignDetails = useQuery(
    campaignsApi.campaignsMutations.getCampaignDetails,
    canManage && inspectCampaignId ? { campaignId: inspectCampaignId as never } : "skip",
  );
  const [retrying, setRetrying] = useState(false);

  // Template editor dialog state
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | undefined>(undefined);
  const [tplName, setTplName] = useState("");
  const [tplSubject, setTplSubject] = useState("");
  const [tplHtml, setTplHtml] = useState(DEFAULT_HTML_SNIPPET);
  const [tplText, setTplText] = useState("");
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [templateError, setTemplateError] = useState<string | null>(null);

  // Live audience preview query while composer is open
  const preview = useQuery(
    campaignsApi.campaignsMutations.previewCampaignAudience,
    canManage && composerOpen
      ? {
          audience_filter: campFilter,
          subject: campSubject,
          html_body: campHtml,
          ...(campText.trim() ? { text_body: campText } : {}),
          event_context: {
            event_name: campEventName || DEFAULT_EVENT_CONTEXT.event_name,
            event_date: campEventDate || DEFAULT_EVENT_CONTEXT.event_date,
            event_venue: campEventVenue || DEFAULT_EVENT_CONTEXT.event_venue,
          },
        }
      : "skip",
  );

  if (!canManage) {
    return (
      <section className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-6">
        <div className="flex items-start gap-3">
          <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[var(--muted)]" strokeWidth={1.75} />
          <div>
            <h1 className="font-[family-name:var(--font-display)] text-xl font-medium text-[var(--ink)]">
              Campaign permissions required
            </h1>
            <p className="mt-1 text-sm text-[var(--body)]">
              Manual email campaigns and templates are restricted to Operations Admins and Super Admins.
            </p>
          </div>
        </div>
      </section>
    );
  }

  const templates: ReadonlyArray<TemplateRow> = workspace?.templates ?? [];
  const campaigns: ReadonlyArray<CampaignRow> = workspace?.campaigns ?? [];

  const sourceOptions: SelectOption<string>[] = [
    { value: "", label: "All sources" },
    ...(workspace?.facets.sources ?? []).map((s: string) => ({ value: s, label: s })),
  ];
  const departmentOptions: SelectOption<string>[] = [
    { value: "", label: "All departments" },
    ...(workspace?.facets.departments ?? []).map((d: string) => ({ value: d, label: d })),
  ];
  const referrerOptions: SelectOption<string>[] = [
    { value: "", label: "All referrers" },
    ...(workspace?.facets.referrers ?? []).map((r: string) => ({ value: r, label: r })),
  ];
  const templateOptions: SelectOption<string>[] = [
    { value: "", label: "Custom inline content" },
    ...templates.map((t) => ({ value: t._id, label: t.name })),
  ];

  function openNewCampaign() {
    setEditingCampaignId(undefined);
    setCampName("");
    setCampSubject("Important update for {{event_name}}");
    setCampReplyTo("");
    setCampTemplateId("");
    setCampHtml(DEFAULT_HTML_SNIPPET);
    setCampText("");
    setCampEventName(DEFAULT_EVENT_CONTEXT.event_name);
    setCampEventDate(DEFAULT_EVENT_CONTEXT.event_date);
    setCampEventVenue(DEFAULT_EVENT_CONTEXT.event_venue);
    setCampFilter(DEFAULT_FILTER);
    setComposerError(null);
    setTestFeedback(null);
    setComposerOpen(true);
  }

  function openEditCampaign(row: CampaignRow) {
    setEditingCampaignId(row._id);
    setCampName(row.name);
    setCampSubject(row.subject);
    setCampReplyTo(row.reply_to ?? "");
    setCampTemplateId(
      row.template_id && templates.some((t) => t._id === row.template_id)
        ? row.template_id
        : "",
    );
    setCampHtml(row.html_body);
    setCampText(row.text_body ?? "");
    setCampEventName(row.event_context.event_name);
    setCampEventDate(row.event_context.event_date);
    setCampEventVenue(row.event_context.event_venue);
    setCampFilter({
      origin: row.audience_filter.origin ?? "all",
      registration_source: row.audience_filter.registration_source ?? "",
      team_department: row.audience_filter.team_department ?? "",
      referrer: row.audience_filter.referrer ?? "",
      only_consented: row.audience_filter.only_consented ?? false,
    });
    setComposerError(null);
    setTestFeedback(null);
    setComposerOpen(true);
  }

  function handleSelectTemplateInComposer(nextId: string) {
    setCampTemplateId(nextId);
    if (!nextId) return;
    const match = templates.find((t) => t._id === nextId);
    if (match) {
      setCampSubject(match.subject);
      setCampHtml(match.html_body);
      setCampText(match.text_body ?? "");
    }
  }

  async function persistCurrentDraft(): Promise<string | null> {
    setComposerError(null);
    setSavingDraft(true);
    try {
      const result = await saveCampaignDraft({
        ...(editingCampaignId ? { campaignId: editingCampaignId as never } : {}),
        name: campName,
        subject: campSubject,
        ...(campReplyTo.trim() ? { reply_to: campReplyTo.trim() } : {}),
        ...(campTemplateId ? { template_id: campTemplateId as never } : {}),
        html_body: campHtml,
        ...(campText.trim() ? { text_body: campText.trim() } : {}),
        audience_filter: campFilter,
        event_context: {
          event_name: campEventName,
          event_date: campEventDate,
          event_venue: campEventVenue,
        },
      });
      setEditingCampaignId(result.campaignId);
      setBanner({
        ok: true,
        text: `Campaign draft saved (${result.eligibleCount} eligible recipients).`,
      });
      return result.campaignId;
    } catch (error) {
      setComposerError(
        error instanceof Error ? error.message : "Failed to save campaign draft.",
      );
      return null;
    } finally {
      setSavingDraft(false);
    }
  }

  async function handleSaveDraftSubmit(event: FormEvent) {
    event.preventDefault();
    const savedId = await persistCurrentDraft();
    if (savedId) {
      setComposerOpen(false);
    }
  }

  async function handleSendTestEmail() {
    setTestFeedback(null);
    setSendingTest(true);
    try {
      const result = await sendCampaignTestEmail({
        to: testTo,
        subject: campSubject,
        ...(campReplyTo.trim() ? { reply_to: campReplyTo.trim() } : {}),
        html_body: campHtml,
        ...(campText.trim() ? { text_body: campText.trim() } : {}),
        event_context: {
          event_name: campEventName || DEFAULT_EVENT_CONTEXT.event_name,
          event_date: campEventDate || DEFAULT_EVENT_CONTEXT.event_date,
          event_venue: campEventVenue || DEFAULT_EVENT_CONTEXT.event_venue,
        },
        sample_full_name: preview?.sampleRecipients?.[0]?.fullName,
      });
      setTestFeedback({ ok: result.ok, text: result.message });
    } catch (error) {
      setTestFeedback({
        ok: false,
        text: error instanceof Error ? error.message : "Failed to send test email.",
      });
    } finally {
      setSendingTest(false);
    }
  }

  async function handleOpenConfirmDispatch() {
    const savedId = await persistCurrentDraft();
    if (!savedId) return;
    setDispatchTargetId(savedId);
    setConfirmDispatchOpen(true);
  }

  async function handleConfirmDispatch() {
    if (!dispatchTargetId) return;
    setDispatching(true);
    setComposerError(null);
    try {
      const result = await dispatchCampaign({ campaignId: dispatchTargetId as never });
      setConfirmDispatchOpen(false);
      setComposerOpen(false);
      setInspectCampaignId(dispatchTargetId);
      setBanner({
        ok: result.status === "completed",
        text: `Campaign finished (${result.status}): ${result.sent_count} sent, ${result.failed_count} failed.`,
      });
    } catch (error) {
      setComposerError(
        error instanceof Error ? error.message : "Campaign dispatch failed.",
      );
      setConfirmDispatchOpen(false);
    } finally {
      setDispatching(false);
    }
  }

  async function handleRetryFailed(campaignId: string) {
    setRetrying(true);
    try {
      const result = await retryFailedCampaignRecipients({
        campaignId: campaignId as never,
      });
      setBanner({
        ok: result.failed_count === 0,
        text: `Retried ${result.retriedCount} recipient(s): ${result.sent_count} sent total, ${result.failed_count} failed.`,
      });
    } catch (error) {
      setBanner({
        ok: false,
        text: error instanceof Error ? error.message : "Retry failed.",
      });
    } finally {
      setRetrying(false);
    }
  }

  async function handleDeleteDraft(campaignId: string) {
    try {
      await deleteCampaignDraft({ campaignId: campaignId as never });
      setBanner({ ok: true, text: "Draft campaign deleted." });
    } catch (error) {
      setBanner({
        ok: false,
        text: error instanceof Error ? error.message : "Could not delete draft.",
      });
    }
  }

  function openNewTemplate() {
    setEditingTemplateId(undefined);
    setTplName("");
    setTplSubject("Welcome to {{event_name}}, {{first_name}}");
    setTplHtml(DEFAULT_HTML_SNIPPET);
    setTplText("");
    setTemplateError(null);
    setTemplateModalOpen(true);
  }

  function openEditTemplate(tpl: TemplateRow) {
    setEditingTemplateId(tpl._id);
    setTplName(tpl.name);
    setTplSubject(tpl.subject);
    setTplHtml(tpl.html_body);
    setTplText(tpl.text_body ?? "");
    setTemplateError(null);
    setTemplateModalOpen(true);
  }

  async function handleSaveTemplate(event: FormEvent) {
    event.preventDefault();
    setTemplateError(null);
    setSavingTemplate(true);
    try {
      await saveTemplate({
        ...(editingTemplateId ? { templateId: editingTemplateId as never } : {}),
        name: tplName,
        subject: tplSubject,
        html_body: tplHtml,
        ...(tplText.trim() ? { text_body: tplText.trim() } : {}),
      });
      setTemplateModalOpen(false);
      setBanner({ ok: true, text: "Email template saved." });
    } catch (error) {
      setTemplateError(
        error instanceof Error ? error.message : "Failed to save template.",
      );
    } finally {
      setSavingTemplate(false);
    }
  }

  async function handleDeleteTemplate(templateId: string) {
    try {
      await deleteTemplate({ templateId: templateId as never });
      setBanner({ ok: true, text: "Template deleted." });
    } catch (error) {
      setBanner({
        ok: false,
        text: error instanceof Error ? error.message : "Could not delete template.",
      });
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="font-mono text-[11px] font-medium uppercase tracking-[0.088em] text-[var(--muted)]">
            Manual Bulk Dispatch & Templates
          </span>
          <h1 className="mt-1 font-[family-name:var(--font-display)] text-2xl font-medium tracking-[-0.02em] text-[var(--ink)] sm:text-[28px]">
            Campaigns & Templates
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/email"
            className="inline-flex h-11 items-center gap-2 rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface)] px-3.5 text-sm font-medium text-[var(--body)] transition-[transform,color,border-color] duration-150 active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:border-[var(--muted)] [@media(hover:hover)_and_(pointer:fine)]:hover:text-[var(--ink)]"
          >
            <Mail className="h-4 w-4 text-[var(--muted)]" strokeWidth={1.75} />
            <span>Suppressions & Logs</span>
          </Link>
          <button
            type="button"
            onClick={activeTab === "campaigns" ? openNewCampaign : openNewTemplate}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[var(--primary)] px-4 text-sm font-medium text-[var(--on-primary)] transition-[transform,background-color] duration-150 active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--primary-hover)]"
          >
            <Plus className="h-4 w-4" strokeWidth={1.75} />
            <span>{activeTab === "campaigns" ? "New campaign" : "New template"}</span>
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
              Campaigns
            </span>
            <p className="mt-2 font-mono text-2xl font-medium tabular-nums text-[var(--ink)]">
              {workspace.summary.total_campaigns}
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">Drafts & dispatched runs</p>
          </div>
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Emails Sent
            </span>
            <p className="mt-2 font-mono text-2xl font-medium tabular-nums text-[var(--ink)]">
              {workspace.summary.total_sent}
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">Accepted by Resend batch</p>
          </div>
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Delivered
            </span>
            <p className="mt-2 font-mono text-2xl font-medium tabular-nums text-[var(--ok)]">
              {workspace.summary.total_delivered}
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">Confirmed via webhook</p>
          </div>
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Saved Templates
            </span>
            <p className="mt-2 font-mono text-2xl font-medium tabular-nums text-[var(--ink)]">
              {workspace.summary.total_templates}
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">Reusable message layouts</p>
          </div>
        </div>
      )}

      <div className="inline-flex w-fit items-center gap-1 rounded-xl border border-[var(--hairline)] bg-[var(--canvas-soft)] p-1">
        <button
          type="button"
          onClick={() => setActiveTab("campaigns")}
          className={`inline-flex h-11 items-center gap-2 rounded-lg px-4 text-sm font-medium transition-[transform,color,background-color] duration-150 active:scale-[0.97] ${
            activeTab === "campaigns"
              ? "bg-[var(--surface)] text-[var(--ink)] shadow-sm"
              : "text-[var(--muted)] [@media(hover:hover)_and_(pointer:fine)]:hover:text-[var(--ink)]"
          }`}
        >
          <Send className="h-4 w-4" strokeWidth={1.75} />
          <span>Campaigns</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("templates")}
          className={`inline-flex h-11 items-center gap-2 rounded-lg px-4 text-sm font-medium transition-[transform,color,background-color] duration-150 active:scale-[0.97] ${
            activeTab === "templates"
              ? "bg-[var(--surface)] text-[var(--ink)] shadow-sm"
              : "text-[var(--muted)] [@media(hover:hover)_and_(pointer:fine)]:hover:text-[var(--ink)]"
          }`}
        >
          <FileText className="h-4 w-4" strokeWidth={1.75} />
          <span>Templates</span>
        </button>
      </div>

      {activeTab === "campaigns" && (
        <section className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)]">
          <div className="border-b border-[var(--hairline)] bg-[var(--canvas-soft)] px-5 py-3.5">
            <h2 className="font-[family-name:var(--font-display)] text-base font-medium text-[var(--ink)]">
              Campaign History & Drafts
            </h2>
          </div>

          {workspace === undefined ? (
            <div className="space-y-3 p-5" aria-busy="true">
              <div className="best-skeleton h-14 w-full rounded-lg" />
              <div className="best-skeleton h-14 w-full rounded-lg" />
            </div>
          ) : campaigns.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-[var(--ink)]">No campaigns created yet</p>
              <p className="mt-1 text-sm text-[var(--muted)]">
                Create a campaign draft to filter participants, preview personalized content, and send via Resend.
              </p>
              <button
                type="button"
                onClick={openNewCampaign}
                className="mt-4 inline-flex h-11 items-center gap-2 rounded-lg bg-[var(--primary)] px-4 text-sm font-medium text-[var(--on-primary)] transition-[transform,background-color] duration-150 active:scale-[0.97]"
              >
                <Plus className="h-4 w-4" strokeWidth={1.75} />
                <span>Create first campaign</span>
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--hairline)] bg-[var(--canvas-soft)] font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
                    <th scope="col" className="px-4 py-3">Campaign</th>
                    <th scope="col" className="px-4 py-3">Status</th>
                    <th scope="col" className="px-4 py-3">Audience</th>
                    <th scope="col" className="px-4 py-3">Outcomes</th>
                    <th scope="col" className="px-4 py-3">Updated</th>
                    <th scope="col" className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--hairline)]">
                  {campaigns.map((camp) => (
                    <tr
                      key={camp._id}
                      className="transition-colors duration-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--surface-hover)]"
                    >
                      <td className="max-w-[260px] px-4 py-3">
                        <span className="block truncate font-medium text-[var(--ink)]">
                          {camp.name}
                        </span>
                        <span className="block truncate text-xs text-[var(--muted)]">
                          {camp.subject}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <CampaignStatusBadge status={camp.status} />
                      </td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums text-[var(--body)]">
                        {camp.recipient_snapshot_count} eligible
                      </td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums text-[var(--body)]">
                        {camp.sent_count} sent / {camp.delivered_count} deliv / {camp.failed_count} fail
                      </td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums text-[var(--muted)]">
                        {formatDateTime(camp.updated_at)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          {camp.status === "draft" ? (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditCampaign(camp)}
                                className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-xs font-medium text-[var(--ink)] transition-[transform,border-color] duration-150 active:scale-[0.97]"
                              >
                                <span>Compose & Send</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteDraft(camp._id)}
                                aria-label={`Delete draft ${camp.name}`}
                                className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] text-[var(--muted)] transition-[transform,color] duration-150 active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:text-[var(--err)]"
                              >
                                <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setInspectCampaignId(camp._id)}
                              className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-xs font-medium text-[var(--ink)] transition-[transform,border-color] duration-150 active:scale-[0.97]"
                            >
                              <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
                              <span>Outcomes</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === "templates" && (
        <section className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)]">
          <div className="border-b border-[var(--hairline)] bg-[var(--canvas-soft)] px-5 py-3.5">
            <h2 className="font-[family-name:var(--font-display)] text-base font-medium text-[var(--ink)]">
              Reusable Email Templates
            </h2>
          </div>

          {templates.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-[var(--ink)]">No email templates saved yet</p>
              <p className="mt-1 text-sm text-[var(--muted)]">
                Save reusable subjects and HTML bodies with personalized variables for fast campaign creation.
              </p>
              <button
                type="button"
                onClick={openNewTemplate}
                className="mt-4 inline-flex h-11 items-center gap-2 rounded-lg bg-[var(--primary)] px-4 text-sm font-medium text-[var(--on-primary)] transition-[transform,background-color] duration-150 active:scale-[0.97]"
              >
                <Plus className="h-4 w-4" strokeWidth={1.75} />
                <span>Create first template</span>
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[var(--hairline)]">
              {templates.map((tpl) => (
                <div
                  key={tpl._id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-[var(--ink)]">{tpl.name}</p>
                    <p className="mt-0.5 truncate text-xs text-[var(--muted)]">
                      Subject: {tpl.subject}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-[var(--muted)]">
                      Variables:{" "}
                      {tpl.supported_variables.length > 0
                        ? tpl.supported_variables.map((vName) => `{{${vName}}}`).join(", ")
                        : "None"}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditTemplate(tpl)}
                      className="inline-flex h-11 items-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3.5 text-xs font-medium text-[var(--ink)] transition-[transform,border-color] duration-150 active:scale-[0.97]"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteTemplate(tpl._id)}
                      aria-label={`Delete template ${tpl.name}`}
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
      )}

      {/* Campaign Audience Preview & Dispatch Drawer */}
      <DetailDialog
        open={composerOpen}
        onClose={() => setComposerOpen(false)}
        title={editingCampaignId ? "Edit Campaign Draft" : "New Email Campaign"}
        subtitle={`Sender: ${workspace?.fromAddress ?? "PROJECT B.E.S.T <onboarding@resend.dev>"}`}
      >
        <form onSubmit={handleSaveDraftSubmit} className="flex flex-col gap-5">
          {composerError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-[var(--err)]/40 bg-[var(--err)]/10 p-3 text-sm text-[var(--err)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{composerError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
                Campaign name
              </span>
              <input
                type="text"
                required
                value={campName}
                onChange={(e) => setCampName(e.target.value)}
                placeholder="Venue & Arrival Reminder"
                className="h-11 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-base text-[var(--ink)] sm:text-sm"
              />
            </label>
            <CustomSelect
              label="Load template"
              value={campTemplateId}
              onChange={handleSelectTemplateInComposer}
              options={templateOptions}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
                Email subject
              </span>
              <input
                type="text"
                required
                value={campSubject}
                onChange={(e) => setCampSubject(e.target.value)}
                placeholder="Important update for {{event_name}}"
                className="h-11 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-base text-[var(--ink)] sm:text-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
                Reply-to (optional)
              </span>
              <input
                type="email"
                value={campReplyTo}
                onChange={(e) => setCampReplyTo(e.target.value)}
                placeholder="ops@projectbest.org"
                className="h-11 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-base text-[var(--ink)] sm:text-sm"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1">
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
                Event name
              </span>
              <input
                type="text"
                required
                value={campEventName}
                onChange={(e) => setCampEventName(e.target.value)}
                className="h-11 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-base text-[var(--ink)] sm:text-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
                Event date
              </span>
              <input
                type="text"
                required
                value={campEventDate}
                onChange={(e) => setCampEventDate(e.target.value)}
                className="h-11 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-base text-[var(--ink)] sm:text-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
                Event venue
              </span>
              <input
                type="text"
                required
                value={campEventVenue}
                onChange={(e) => setCampEventVenue(e.target.value)}
                className="h-11 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-base text-[var(--ink)] sm:text-sm"
              />
            </label>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
                HTML Body (click variable to append)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {SUPPORTED_TEMPLATE_VARIABLES.map((varName) => (
                  <button
                    key={varName}
                    type="button"
                    onClick={() => setCampHtml((prev) => `${prev}{{${varName}}}`)}
                    className="inline-flex h-11 items-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-2.5 font-mono text-xs text-[var(--primary-ink)] transition-[transform,border-color] duration-150 active:scale-[0.97]"
                  >
                    {`{{${varName}}}`}
                  </button>
                ))}
              </div>
            </div>
            <textarea
              required
              rows={5}
              value={campHtml}
              onChange={(e) => setCampHtml(e.target.value)}
              className="rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] p-3 font-mono text-base text-[var(--ink)] sm:text-xs"
            />
          </div>

          <label className="flex flex-col gap-1">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Plain-text fallback (optional)
            </span>
            <textarea
              rows={2}
              value={campText}
              onChange={(e) => setCampText(e.target.value)}
              placeholder="Auto-generated from HTML when left blank"
              className="rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] p-3 font-mono text-base text-[var(--ink)] sm:text-xs"
            />
          </label>

          {/* Audience Filter & Estimate */}
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--canvas-soft)] p-4">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[var(--primary-ink)]" strokeWidth={1.75} />
              <span className="text-sm font-medium text-[var(--ink)]">
                Audience Filter & Estimate
              </span>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <CustomSelect
                label="Origin"
                value={campFilter.origin}
                onChange={(val) => setCampFilter((prev) => ({ ...prev, origin: val }))}
                options={ORIGIN_OPTIONS}
              />
              <CustomSelect
                label="Registration source"
                value={campFilter.registration_source}
                onChange={(val) =>
                  setCampFilter((prev) => ({ ...prev, registration_source: val }))
                }
                options={sourceOptions}
              />
              <CustomSelect
                label="Team / Department"
                value={campFilter.team_department}
                onChange={(val) =>
                  setCampFilter((prev) => ({ ...prev, team_department: val }))
                }
                options={departmentOptions}
              />
              <CustomSelect
                label="Referrer"
                value={campFilter.referrer}
                onChange={(val) => setCampFilter((prev) => ({ ...prev, referrer: val }))}
                options={referrerOptions}
              />
            </div>

            <div className="mt-3 flex items-center gap-2">
              <Switch
                checked={campFilter.only_consented}
                onChange={(checked) =>
                  setCampFilter((prev) => ({ ...prev, only_consented: checked }))
                }
                aria-label="Only include explicit marketing consent"
                className="group relative inline-flex h-11 w-12 shrink-0 cursor-pointer items-center justify-center rounded-lg"
              >
                <span
                  className={`inline-flex h-6 w-11 items-center rounded-full border transition-colors duration-150 ${
                    campFilter.only_consented
                      ? "border-[var(--primary)] bg-[var(--primary)]"
                      : "border-[var(--hairline-strong)] bg-[var(--surface)]"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full bg-white transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                      campFilter.only_consented ? "translate-x-6" : "translate-x-1"
                    }`}
                  />
                </span>
              </Switch>
              <span className="text-sm text-[var(--body)]">
                Require explicit consent flag
              </span>
            </div>

            {preview && (
              <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[var(--hairline)] pt-3 font-mono text-xs sm:grid-cols-5">
                <div>
                  <span className="block text-[10px] uppercase text-[var(--muted)]">
                    Eligible
                  </span>
                  <span className="text-sm font-semibold tabular-nums text-[var(--ok)]">
                    {preview.eligibleCount}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase text-[var(--muted)]">
                    Invalid/Miss
                  </span>
                  <span className="tabular-nums text-[var(--body)]">
                    {preview.excluded.invalid_or_missing}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase text-[var(--muted)]">
                    Suppressed
                  </span>
                  <span className="tabular-nums text-[var(--body)]">
                    {preview.excluded.suppressed}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase text-[var(--muted)]">
                    Duplicate
                  </span>
                  <span className="tabular-nums text-[var(--body)]">
                    {preview.excluded.duplicate_in_campaign}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase text-[var(--muted)]">
                    Opted out
                  </span>
                  <span className="tabular-nums text-[var(--body)]">
                    {preview.excluded.unconsented}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Live Rendered Preview */}
          {preview?.templateError && (
            <div className="rounded-lg border border-[var(--err)]/40 bg-[var(--err)]/10 p-3 text-xs text-[var(--err)]">
              {preview.templateError}
            </div>
          )}
          {preview?.renderedPreview && (
            <div className="rounded-xl border border-[var(--hairline)] bg-[var(--canvas-soft)] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
                  Rendered Preview ({preview.renderedPreview.sampleName})
                </span>
              </div>
              <p className="mt-1.5 text-sm font-medium text-[var(--ink)]">
                Subject: {preview.renderedPreview.subject}
              </p>
              <iframe
                title="Rendered campaign email preview"
                sandbox=""
                srcDoc={`<!doctype html><html><body style="margin:0;padding:16px;font-family:Inter,Arial,sans-serif;background:#ffffff;color:#0f141e;">${preview.renderedPreview.html}</body></html>`}
                className="mt-2 h-44 w-full rounded-lg border border-[var(--hairline-strong)] bg-white"
              />
            </div>
          )}

          {/* Test Send */}
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--canvas-soft)] p-4">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Send Test Email
            </span>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input
                type="email"
                value={testTo}
                onChange={(e) => setTestTo(e.target.value)}
                placeholder="you@example.com"
                className="h-11 flex-1 rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-base text-[var(--ink)] sm:text-sm"
              />
              <button
                type="button"
                onClick={handleSendTestEmail}
                disabled={sendingTest || Boolean(preview?.templateError)}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--ink)] transition-[transform,border-color] duration-150 active:scale-[0.97] disabled:opacity-50"
              >
                <Mail className="h-4 w-4" strokeWidth={1.75} />
                <span>{sendingTest ? "Sending..." : "Send test"}</span>
              </button>
            </div>
            {testFeedback && (
              <p
                className={`mt-2 text-xs ${
                  testFeedback.ok ? "text-[var(--ok)]" : "text-[var(--err)]"
                }`}
              >
                {testFeedback.text}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--hairline)] pt-4">
            <button
              type="submit"
              disabled={savingDraft || Boolean(preview?.templateError)}
              className="inline-flex h-11 items-center justify-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--ink)] transition-[transform,border-color] duration-150 active:scale-[0.97] disabled:opacity-50"
            >
              {savingDraft ? "Saving..." : "Save draft"}
            </button>
            <button
              type="button"
              onClick={handleOpenConfirmDispatch}
              disabled={
                savingDraft ||
                Boolean(preview?.templateError) ||
                (preview?.eligibleCount ?? 0) === 0
              }
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[var(--primary)] px-4 text-sm font-medium text-[var(--on-primary)] transition-[transform,background-color] duration-150 active:scale-[0.97] disabled:opacity-50"
            >
              <Send className="h-4 w-4" strokeWidth={1.75} />
              <span>Review & send ({preview?.eligibleCount ?? 0})</span>
            </button>
          </div>
        </form>
      </DetailDialog>

      {/* Explicit Bulk Confirmation Dialog (Zero window.confirm) */}
      <DetailDialog
        open={confirmDispatchOpen}
        onClose={() => !dispatching && setConfirmDispatchOpen(false)}
        title="Confirm Bulk Campaign Dispatch"
        subtitle={campName}
      >
        <div className="flex flex-col gap-4 text-sm text-[var(--body)]">
          <p>
            This action will send personalized emails via Resend to{" "}
            <span className="font-mono font-semibold text-[var(--ink)]">
              {preview?.eligibleCount ?? 0}
            </span>{" "}
            eligible participant(s).
          </p>
          <div className="rounded-lg border border-[var(--hairline)] bg-[var(--canvas-soft)] p-3 font-mono text-xs">
            <p>Subject: {campSubject}</p>
            <p className="mt-1">
              Excluded: {preview?.excluded.invalid_or_missing ?? 0} invalid/missing,{" "}
              {preview?.excluded.suppressed ?? 0} suppressed,{" "}
              {preview?.excluded.duplicate_in_campaign ?? 0} duplicate,{" "}
              {preview?.excluded.unconsented ?? 0} opted out
            </p>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={dispatching}
              onClick={() => setConfirmDispatchOpen(false)}
              className="inline-flex h-11 items-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--ink)]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={dispatching}
              onClick={handleConfirmDispatch}
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-[var(--primary)] px-4 text-sm font-medium text-[var(--on-primary)] transition-[transform,background-color] duration-150 active:scale-[0.97] disabled:opacity-50"
            >
              <Send className="h-4 w-4" strokeWidth={1.75} />
              <span>{dispatching ? "Dispatching..." : "Confirm & send now"}</span>
            </button>
          </div>
        </div>
      </DetailDialog>

      {/* Campaign Outcome & Per-Recipient Drawer */}
      <DetailDialog
        open={Boolean(inspectCampaignId)}
        onClose={() => setInspectCampaignId(null)}
        title={campaignDetails?.campaign.name ?? "Campaign Outcomes"}
        subtitle={campaignDetails?.campaign.subject}
      >
        {campaignDetails === undefined ? (
          <div className="space-y-3" aria-busy="true">
            <div className="best-skeleton h-14 w-full rounded-lg" />
            <div className="best-skeleton h-28 w-full rounded-lg" />
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--hairline)] bg-[var(--canvas-soft)] p-4">
              <div className="flex items-center gap-3">
                <CampaignStatusBadge status={campaignDetails.campaign.status} />
                <span className="font-mono text-xs tabular-nums text-[var(--body)]">
                  {campaignDetails.campaign.sent_count} sent /{" "}
                  {campaignDetails.campaign.delivered_count} delivered /{" "}
                  {campaignDetails.campaign.bounced_count} bounced /{" "}
                  {campaignDetails.campaign.failed_count} failed
                </span>
              </div>
              {campaignDetails.campaign.failed_count > 0 && (
                <button
                  type="button"
                  disabled={retrying}
                  onClick={() => handleRetryFailed(campaignDetails.campaign._id)}
                  className="inline-flex h-11 items-center gap-2 rounded-lg bg-[var(--primary)] px-3.5 text-xs font-medium text-[var(--on-primary)] transition-[transform,background-color] duration-150 active:scale-[0.97] disabled:opacity-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>{retrying ? "Retrying..." : "Retry failed"}</span>
                </button>
              )}
            </div>

            <div className="divide-y divide-[var(--hairline)] rounded-xl border border-[var(--hairline)]">
              {(campaignDetails.recipients as ReadonlyArray<CampaignRecipientRow>).map(
                (rec) => (
                  <div
                    key={rec._id}
                    className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[var(--ink)]">
                        {rec.full_name}
                      </p>
                      <p className="truncate font-mono text-xs text-[var(--muted)]">
                        {rec.normalized_email}
                      </p>
                      {rec.error_message && (
                        <p className="mt-1 text-xs text-[var(--err)]">{rec.error_message}</p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="font-mono text-[11px] text-[var(--muted)]">
                        att {rec.attempts}
                      </span>
                      <CampaignStatusBadge status={rec.status} />
                    </div>
                  </div>
                ),
              )}
            </div>
          </div>
        )}
      </DetailDialog>

      {/* Template Editor Modal */}
      <DetailDialog
        open={templateModalOpen}
        onClose={() => setTemplateModalOpen(false)}
        title={editingTemplateId ? "Edit Email Template" : "New Email Template"}
      >
        <form onSubmit={handleSaveTemplate} className="flex flex-col gap-4">
          {templateError && (
            <div
              role="alert"
              className="rounded-lg border border-[var(--err)]/40 bg-[var(--err)]/10 p-3 text-xs text-[var(--err)]"
            >
              {templateError}
            </div>
          )}
          <label className="flex flex-col gap-1">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Template name
            </span>
            <input
              type="text"
              required
              value={tplName}
              onChange={(e) => setTplName(e.target.value)}
              className="h-11 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-base text-[var(--ink)] sm:text-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Subject
            </span>
            <input
              type="text"
              required
              value={tplSubject}
              onChange={(e) => setTplSubject(e.target.value)}
              className="h-11 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-base text-[var(--ink)] sm:text-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              HTML Body
            </span>
            <textarea
              required
              rows={6}
              value={tplHtml}
              onChange={(e) => setTplHtml(e.target.value)}
              className="rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] p-3 font-mono text-base text-[var(--ink)] sm:text-xs"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Plain-text fallback (optional)
            </span>
            <textarea
              rows={2}
              value={tplText}
              onChange={(e) => setTplText(e.target.value)}
              className="rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] p-3 font-mono text-base text-[var(--ink)] sm:text-xs"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setTemplateModalOpen(false)}
              className="inline-flex h-11 items-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--ink)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingTemplate}
              className="inline-flex h-11 items-center rounded-lg bg-[var(--primary)] px-4 text-sm font-medium text-[var(--on-primary)] transition-[transform,background-color] duration-150 active:scale-[0.97] disabled:opacity-50"
            >
              {savingTemplate ? "Saving..." : "Save template"}
            </button>
          </div>
        </form>
      </DetailDialog>
    </div>
  );
}

export function CampaignsView() {
  return <AppShell>{(user) => <CampaignsContent user={user} />}</AppShell>;
}
