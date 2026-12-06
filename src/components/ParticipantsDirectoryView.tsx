"use client";

import { useState } from "react";
import { Switch } from "@headlessui/react";
import { useMutation, useQuery } from "convex/react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Download,
  RotateCcw,
} from "lucide-react";
import { AppShell, type ActiveStaffSession } from "@/components/AppShell";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DetailDialog } from "@/components/ui/DetailDialog";
import { PageSkeleton, RowsSkeleton } from "@/components/ui/PageSkeleton";
import { SearchInput } from "@/components/ui/SearchInput";
import { participantsApi } from "@/features/participants/convexRef";

type EmailFilter = "all" | "valid" | "missing" | "invalid";
type OriginFilter = "all" | "sheet" | "walk_in";
type DateWindow = "all" | "7d" | "30d";

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function formatDateTime(epochMs: number | undefined): string {
  if (epochMs === undefined) return "—";
  return new Date(epochMs).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function DirectoryContent({ user }: { user: ActiveStaffSession }) {
  const [search, setSearch] = useState("");
  const [emailStatus, setEmailStatus] = useState<EmailFilter>("all");
  const [origin, setOrigin] = useState<OriginFilter>("all");
  const [source, setSource] = useState("");
  const [department, setDepartment] = useState("");
  const [referrer, setReferrer] = useState("");
  const [onlyDuplicates, setOnlyDuplicates] = useState(false);
  const [dateWindow, setDateWindow] = useState<DateWindow>("all");
  const [page, setPage] = useState(1);
  const [selectedParticipantId, setSelectedParticipantId] = useState<string | null>(null);
  const [exportingFormat, setExportingFormat] = useState<"csv" | "json" | null>(null);
  const [exportFeedback, setExportFeedback] = useState<{
    kind: "ok" | "err";
    text: string;
  } | null>(null);

  const canExport = user.permissions.includes("participants:export");
  const [nowSnapshot] = useState(() => Date.now());

  const dateFrom =
    dateWindow === "7d"
      ? nowSnapshot - 7 * 24 * 60 * 60 * 1000
      : dateWindow === "30d"
        ? nowSnapshot - 30 * 24 * 60 * 60 * 1000
        : undefined;

  const queryArgs = {
    search: search || undefined,
    email_status: emailStatus,
    origin,
    registration_source: source || undefined,
    team_department: department || undefined,
    referrer: referrer || undefined,
    only_duplicates: onlyDuplicates,
    date_from: dateFrom,
    page,
    page_size: 25,
  };

  const result = useQuery(participantsApi.participants.listParticipants, queryArgs);
  const detail = useQuery(
    participantsApi.participants.getParticipantById,
    selectedParticipantId
      ? { participantId: selectedParticipantId as never }
      : "skip",
  );
  const exportMutation = useMutation(participantsApi.participants.exportParticipantsData);

  const hasActiveFilters =
    search.length > 0 ||
    emailStatus !== "all" ||
    origin !== "all" ||
    source.length > 0 ||
    department.length > 0 ||
    referrer.length > 0 ||
    onlyDuplicates ||
    dateWindow !== "all";

  function resetFilters() {
    setSearch("");
    setEmailStatus("all");
    setOrigin("all");
    setSource("");
    setDepartment("");
    setReferrer("");
    setOnlyDuplicates(false);
    setDateWindow("all");
    setPage(1);
  }

  async function handleExport(format: "csv" | "json") {
    setExportFeedback(null);
    setExportingFormat(format);
    try {
      const exported = await exportMutation({
        format,
        search: search || undefined,
        email_status: emailStatus,
        origin,
        registration_source: source || undefined,
        team_department: department || undefined,
        referrer: referrer || undefined,
        only_duplicates: onlyDuplicates,
        date_from: dateFrom,
      });
      downloadTextFile(
        exported.filename,
        exported.content,
        format === "csv" ? "text/csv;charset=utf-8" : "application/json;charset=utf-8",
      );
      setExportFeedback({
        kind: "ok",
        text: `Exported ${exported.count} participants to ${exported.filename}.`,
      });
    } catch {
      setExportFeedback({
        kind: "err",
        text: "Export failed. Confirm your role permissions and retry.",
      });
    } finally {
      setExportingFormat(null);
    }
  }

  const sourceOptions = [
    { value: "", label: "All sources" },
    ...(result?.facets.sources.map((item) => ({ value: item, label: item })) ?? []),
  ];
  const departmentOptions = [
    { value: "", label: "All departments" },
    ...(result?.facets.departments.map((item) => ({ value: item, label: item })) ?? []),
  ];
  const referrerOptions = [
    { value: "", label: "All referrers" },
    ...(result?.facets.referrers.map((item) => ({ value: item, label: item })) ?? []),
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <span className="font-mono text-[11px] font-medium uppercase tracking-[0.088em] text-[var(--muted)]">
            Registrations &amp; Data Quality
          </span>
          <div className="mt-1 flex items-center gap-3">
            <h1 className="font-[family-name:var(--font-display)] text-2xl font-medium tracking-[-0.02em] text-[var(--ink)] sm:text-[28px]">
              Participant Directory
            </h1>
            {result && (
              <span className="inline-flex shrink-0 items-center rounded-full border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-2.5 py-0.5 font-mono text-xs tabular-nums whitespace-nowrap text-[var(--body)]">
                {result.total_count}
              </span>
            )}
          </div>
        </div>

        {canExport && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exportingFormat !== null}
              onClick={() => handleExport("csv")}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface)] px-3.5 text-sm font-medium text-[var(--ink)] transition-[transform,color,background-color,border-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] disabled:opacity-60 [@media(hover:hover)_and_(pointer:fine)]:hover:border-[var(--muted)]"
            >
              <Download className="h-4 w-4 text-[var(--primary-ink)]" strokeWidth={1.75} aria-hidden="true" />
              <span>{exportingFormat === "csv" ? "Exporting..." : "Export CSV"}</span>
            </button>
            <button
              type="button"
              disabled={exportingFormat !== null}
              onClick={() => handleExport("json")}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface)] px-3.5 text-sm font-medium text-[var(--ink)] transition-[transform,color,background-color,border-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] disabled:opacity-60 [@media(hover:hover)_and_(pointer:fine)]:hover:border-[var(--muted)]"
            >
              <Download className="h-4 w-4 text-[var(--muted)]" strokeWidth={1.75} aria-hidden="true" />
              <span>{exportingFormat === "json" ? "Exporting..." : "Export JSON"}</span>
            </button>
          </div>
        )}
      </div>

      {exportFeedback && (
        <div
          role={exportFeedback.kind === "err" ? "alert" : "status"}
          className={`rounded-lg border px-4 py-2.5 text-xs ${
            exportFeedback.kind === "err"
              ? "border-[var(--err)]/40 bg-[var(--err)]/10 text-[var(--err)]"
              : "border-[var(--ok)]/40 bg-[var(--ok)]/10 text-[var(--ok)]"
          }`}
        >
          {exportFeedback.text}
        </div>
      )}

      {/* Filter Control Panel */}
      <section
        aria-label="Participant filters"
        className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4 sm:p-5"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <SearchInput
              label="Search"
              value={search}
              onDebouncedChange={(next) => {
                setSearch(next);
                setPage(1);
              }}
            />
          </div>

          <CustomSelect
            label="Email Quality"
            value={emailStatus}
            onChange={(next) => {
              setEmailStatus(next);
              setPage(1);
            }}
            options={[
              { value: "all", label: "All emails" },
              { value: "valid", label: "Valid only" },
              { value: "missing", label: "Missing" },
              { value: "invalid", label: "Invalid (NILL / malformed)" },
            ]}
          />

          <CustomSelect
            label="Origin"
            value={origin}
            onChange={(next) => {
              setOrigin(next);
              setPage(1);
            }}
            options={[
              { value: "all", label: "All origins" },
              { value: "sheet", label: "Google Sheet" },
              { value: "walk_in", label: "Walk-in" },
            ]}
          />

          <CustomSelect
            label="Source"
            value={source}
            onChange={(next) => {
              setSource(next);
              setPage(1);
            }}
            options={sourceOptions}
          />

          <CustomSelect
            label="Department"
            value={department}
            onChange={(next) => {
              setDepartment(next);
              setPage(1);
            }}
            options={departmentOptions}
          />

          <CustomSelect
            label="Referrer"
            value={referrer}
            onChange={(next) => {
              setReferrer(next);
              setPage(1);
            }}
            options={referrerOptions}
          />

          <CustomSelect
            label="Date Window"
            value={dateWindow}
            onChange={(next) => {
              setDateWindow(next);
              setPage(1);
            }}
            options={[
              { value: "all", label: "All dates" },
              { value: "7d", label: "Last 7 days" },
              { value: "30d", label: "Last 30 days" },
            ]}
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--hairline)] pt-3.5">
          <div className="flex items-center gap-2">
            <Switch
              checked={onlyDuplicates}
              onChange={(checked) => {
                setOnlyDuplicates(checked);
                setPage(1);
              }}
              aria-label="Show possible duplicates only"
              className="group relative inline-flex h-11 w-12 shrink-0 cursor-pointer items-center justify-center rounded-lg"
            >
              <span
                className={`inline-flex h-6 w-11 items-center rounded-full border transition-colors duration-150 ${
                  onlyDuplicates
                    ? "border-[var(--accent-warm)] bg-[var(--accent-warm)]"
                    : "border-[var(--hairline-strong)] bg-[var(--canvas-soft)]"
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-white transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                    onlyDuplicates ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </span>
            </Switch>
            <span className="text-sm text-[var(--body)]">Possible duplicates only</span>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex h-11 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-[var(--primary-ink)] transition-colors duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--primary-surface)]"
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Reset filters</span>
            </button>
          )}
        </div>
      </section>

      {/* Loading Skeleton */}
      {result === undefined && <RowsSkeleton rows={5} />}

      {/* Empty State */}
      {result && result.items.length === 0 && (
        <section className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-8 text-center">
          <h2 className="font-[family-name:var(--font-display)] text-lg font-medium text-[var(--ink)]">
            {hasActiveFilters ? "No participants match the current filters" : "No participants synced yet"}
          </h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {hasActiveFilters
              ? "Adjust your search term or reset filters to view all registrants."
              : "Push rows from Google Sheets to /api/sync to populate the directory."}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-4 inline-flex h-11 items-center justify-center rounded-lg bg-[var(--primary)] px-4 text-sm font-medium text-[var(--on-primary)] transition-[transform,color,background-color,border-color] duration-150 active:scale-[0.97]"
            >
              Reset filters
            </button>
          )}
        </section>
      )}

      {/* Populated Desktop Table + Mobile Card List */}
      {result && result.items.length > 0 && (
        <>
          <div className="mtbl-wrap hidden md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--hairline)] bg-[var(--canvas-soft)] font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
                  <th scope="col" className="px-5 py-3 font-medium">Participant</th>
                  <th scope="col" className="px-4 py-3 font-medium">Email</th>
                  <th scope="col" className="px-4 py-3 font-medium">Phone</th>
                  <th scope="col" className="px-4 py-3 font-medium">Source / Dept</th>
                  <th scope="col" className="px-4 py-3 font-medium">Flags</th>
                  <th scope="col" className="px-5 py-3 text-right font-medium">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hairline)]">
                {result.items.map((item) => (
                  <tr
                    key={item._id}
                    className="transition-colors duration-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--surface-hover)]"
                  >
                    <td className="max-w-[220px] px-5 py-3.5">
                      <div className="truncate font-medium text-[var(--ink)]">{item.full_name}</div>
                      <div className="truncate font-mono text-[11px] text-[var(--muted)]">
                        {item.sheet_id}
                      </div>
                    </td>
                    <td className="max-w-[220px] px-4 py-3.5">
                      <div className="truncate text-[var(--body)]">{item.email ?? "—"}</div>
                      <span
                        className={`font-mono text-[11px] ${
                          item.email_status === "valid"
                            ? "text-[var(--ok)]"
                            : item.email_status === "invalid"
                              ? "text-[var(--err)]"
                              : "text-[var(--muted)]"
                        }`}
                      >
                        {item.email_status}
                      </span>
                    </td>
                    <td className="max-w-[160px] truncate px-4 py-3.5 font-mono text-xs text-[var(--body)]">
                      {item.normalized_phone ?? item.phone ?? "—"}
                    </td>
                    <td className="max-w-[180px] px-4 py-3.5 text-xs text-[var(--body)]">
                      <div className="truncate">{item.registration_source ?? "—"}</div>
                      <div className="truncate text-[var(--muted)]">{item.team_department ?? "—"}</div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap gap-1.5">
                        <span
                          className={`inline-flex shrink-0 rounded-full px-2 py-0.5 font-mono text-[11px] whitespace-nowrap ${
                            item.origin === "walk_in"
                              ? "bg-[var(--accent-warm-surface)] text-[var(--accent-warm-ink)]"
                              : "border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] text-[var(--body)]"
                          }`}
                        >
                          {item.origin}
                        </span>
                        {item.possible_duplicate_of && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--accent-warm-surface)] px-2 py-0.5 font-mono text-[11px] whitespace-nowrap text-[var(--accent-warm-ink)]">
                            <AlertTriangle className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                            dup
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedParticipantId(item._id)}
                        className="inline-flex h-11 items-center justify-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-xs font-medium text-[var(--ink)] transition-[transform,color,background-color,border-color] duration-150 active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:border-[var(--muted)]"
                      >
                        Details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 gap-3 md:hidden">
            {result.items.map((item) => (
              <article
                key={item._id}
                className="flex flex-col gap-3 rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate font-medium text-[var(--ink)]">{item.full_name}</h2>
                    <p className="truncate text-xs text-[var(--body)]">{item.email ?? "No email"}</p>
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 font-mono text-[11px] whitespace-nowrap ${
                      item.email_status === "valid"
                        ? "bg-[var(--ok)]/15 text-[var(--ok)]"
                        : item.email_status === "invalid"
                          ? "bg-[var(--err)]/15 text-[var(--err)]"
                          : "bg-[var(--canvas-soft)] text-[var(--muted)]"
                    }`}
                  >
                    {item.email_status}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-[var(--hairline)] pt-3">
                  <div className="min-w-0 truncate font-mono text-xs text-[var(--muted)]">
                    {item.normalized_phone ?? item.phone ?? "No phone"}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedParticipantId(item._id)}
                    className="inline-flex h-11 shrink-0 items-center justify-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3.5 text-xs font-medium text-[var(--ink)] transition-[transform,color,background-color,border-color] duration-150 active:scale-[0.97]"
                  >
                    Inspect
                  </button>
                </div>
              </article>
            ))}
          </div>

          {/* Pagination Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--hairline)] bg-[var(--surface)] px-4 py-3">
            <span className="font-mono text-xs tabular-nums text-[var(--muted)]">
              Page {result.page} of {result.total_pages} · {result.total_count} records
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!result.has_prev_page}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex h-11 items-center gap-1 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-xs font-medium text-[var(--ink)] transition-[transform,color,background-color,border-color] duration-150 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Previous</span>
              </button>
              <button
                type="button"
                disabled={!result.has_next_page}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex h-11 items-center gap-1 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-xs font-medium text-[var(--ink)] transition-[transform,color,background-color,border-color] duration-150 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span>Next</span>
                <ChevronRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          </div>
        </>
      )}

      {/* Participant Detail Dialog */}
      <DetailDialog
        open={selectedParticipantId !== null}
        onClose={() => setSelectedParticipantId(null)}
        title={detail?.full_name ?? "Participant Details"}
        subtitle={
          detail
            ? detail.sheet_id
            : detail === null
              ? "Record unavailable"
              : "Loading record..."
        }
      >
        {detail === undefined && (
          <div className="grid gap-3" aria-busy="true">
            <div className="best-skeleton h-10 w-full rounded-lg" />
            <div className="best-skeleton h-10 w-full rounded-lg" />
            <div className="best-skeleton h-24 w-full rounded-lg" />
          </div>
        )}

        {detail === null && (
          <p className="text-sm text-[var(--muted)]">Participant record could not be found.</p>
        )}

        {detail && (
          <div className="flex flex-col gap-5">
            {detail.duplicate_target && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-lg border border-[var(--accent-warm)]/40 bg-[var(--accent-warm-surface)] p-3.5 text-xs text-[var(--accent-warm-ink)]"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <div>
                  <span className="font-medium">Possible duplicate detected:</span> matches{" "}
                  <span className="font-mono">{detail.duplicate_target.full_name}</span> (
                  <span className="font-mono">{detail.duplicate_target.sheet_id}</span>). Both records are preserved.
                </div>
              </div>
            )}

            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {[
                { label: "Email", value: detail.email ?? "—" },
                { label: "Email Quality", value: detail.email_status },
                { label: "Phone (Raw)", value: detail.phone ?? "—" },
                { label: "Phone (Normalized)", value: detail.normalized_phone ?? "—" },
                { label: "Source", value: detail.registration_source ?? "—" },
                { label: "Department", value: detail.team_department ?? "—" },
                { label: "Referrer", value: detail.referrer ?? "—" },
                { label: "Origin", value: detail.origin },
                { label: "Registered At", value: formatDateTime(detail.registered_at) },
                { label: "Last Synced", value: formatDateTime(detail.last_synced_at) },
              ].map((field) => (
                <div
                  key={field.label}
                  className="rounded-lg border border-[var(--hairline)] bg-[var(--canvas-soft)] px-3.5 py-2.5"
                >
                  <dt className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
                    {field.label}
                  </dt>
                  <dd className="mt-1 break-words text-sm text-[var(--ink)]">{field.value}</dd>
                </div>
              ))}
            </dl>

            {detail.can_read_full && "raw_fields" in detail && (
              <div>
                <h3 className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
                  Preserved Sheet Columns (`raw_fields`)
                </h3>
                <div className="mt-2 divide-y divide-[var(--hairline)] rounded-xl border border-[var(--hairline)] bg-[var(--canvas-soft)]">
                  {Object.entries(detail.raw_fields).length === 0 ? (
                    <p className="p-3.5 text-xs text-[var(--muted)]">No extra raw columns stored.</p>
                  ) : (
                    Object.entries(detail.raw_fields).map(([key, value]) => (
                      <div
                        key={key}
                        className="grid grid-cols-1 gap-1 px-3.5 py-2.5 text-xs sm:grid-cols-3 sm:gap-4"
                      >
                        <span className="font-mono text-[var(--muted)]">{key}</span>
                        <span className="break-words text-[var(--ink)] sm:col-span-2">{value}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </DetailDialog>
    </div>
  );
}

export function ParticipantsDirectoryView() {
  return (
    <AppShell loadingSkeleton={<PageSkeleton variant="table" label="Loading participants" />}>
      {(user) => <DirectoryContent user={user} />}
    </AppShell>
  );
}
