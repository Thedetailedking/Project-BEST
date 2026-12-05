"use client";

import { useState } from "react";
import { useQuery } from "convex/react";
import { AlertCircle, CheckCircle2, Lock, RefreshCw } from "lucide-react";
import { AppShell, type ActiveStaffSession } from "@/components/AppShell";
import { DetailDialog } from "@/components/ui/DetailDialog";
import { participantsApi } from "@/features/participants/convexRef";

interface SyncLogRow {
  _id: string;
  trigger: "scheduled" | "manual" | "form_submit";
  sheet_name: string;
  status: "success" | "partial" | "failed";
  started_at: number;
  completed_at: number;
  total_rows: number;
  created_count: number;
  updated_count: number;
  skipped_count: number;
  failed_count: number;
  errors: Array<{ row_key: string; message: string }>;
  initiator: string;
}

function formatDateTime(epochMs: number): string {
  return new Date(epochMs).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function SyncLogsContent({ user }: { user: ActiveStaffSession }) {
  const canReadSync = user.permissions.includes("sync:read");
  const logs = useQuery(
    participantsApi.sync.listRecentSyncLogs,
    canReadSync ? { limit: 30 } : "skip",
  );
  const [selectedLog, setSelectedLog] = useState<SyncLogRow | null>(null);

  if (!canReadSync) {
    return (
      <section className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-6">
        <div className="flex items-start gap-3">
          <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[var(--muted)]" strokeWidth={1.75} aria-hidden="true" />
          <div>
            <h1 className="font-[family-name:var(--font-display)] text-xl font-medium text-[var(--ink)]">
              Sync Logs Restricted
            </h1>
            <p className="mt-1 text-sm text-[var(--body)]">
              Google Sheet sync telemetry requires Operations Admin or Super Admin permissions.
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <span className="font-mono text-[11px] font-medium uppercase tracking-[0.088em] text-[var(--muted)]">
          Google Apps Script Telemetry
        </span>
        <h1 className="mt-1 font-[family-name:var(--font-display)] text-2xl font-medium tracking-[-0.02em] text-[var(--ink)] sm:text-[28px]">
          Sheet Sync Logs
        </h1>
      </div>

      {logs === undefined && (
        <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4" aria-busy="true">
          <div className="grid gap-3">
            {[0, 1, 2, 3].map((row) => (
              <div key={row} className="best-skeleton h-12 w-full rounded-lg" />
            ))}
          </div>
        </div>
      )}

      {logs && logs.length === 0 && (
        <section className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-8 text-center">
          <RefreshCw className="mx-auto h-6 w-6 text-[var(--muted)]" strokeWidth={1.75} aria-hidden="true" />
          <h2 className="mt-3 font-[family-name:var(--font-display)] text-lg font-medium text-[var(--ink)]">
            No sync runs recorded yet
          </h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Configure your Google Apps Script trigger to push rows to /api/sync.
          </p>
        </section>
      )}

      {logs && logs.length > 0 && (
        <div className="mtbl-wrap">
          <table className="w-full min-w-[700px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--hairline)] bg-[var(--canvas-soft)] font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
                <th scope="col" className="px-5 py-3 font-medium">Completed</th>
                <th scope="col" className="px-4 py-3 font-medium">Status</th>
                <th scope="col" className="px-4 py-3 font-medium">Trigger / Sheet</th>
                <th scope="col" className="px-4 py-3 font-medium">Rows (New / Upd / Skip / Err)</th>
                <th scope="col" className="px-5 py-3 text-right font-medium">Errors</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--hairline)]">
              {logs.map((log) => (
                <tr
                  key={log._id}
                  className="transition-colors duration-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--surface-hover)]"
                >
                  <td className="px-5 py-3.5 font-mono text-xs tabular-nums text-[var(--ink)]">
                    {formatDateTime(log.completed_at)}
                  </td>
                  <td className="px-4 py-3.5">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[11px] ${
                        log.status === "success"
                          ? "bg-[var(--ok)]/15 text-[var(--ok)]"
                          : log.status === "partial"
                            ? "bg-[var(--accent-warm-surface)] text-[var(--accent-warm-ink)]"
                            : "bg-[var(--err)]/15 text-[var(--err)]"
                      }`}
                    >
                      {log.status === "success" ? (
                        <CheckCircle2 className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <AlertCircle className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                      )}
                      {log.status}
                    </span>
                  </td>
                  <td className="max-w-[200px] px-4 py-3.5">
                    <div className="truncate font-medium text-[var(--ink)]">{log.sheet_name}</div>
                    <div className="font-mono text-[11px] text-[var(--muted)]">
                      {log.trigger} · {log.initiator}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs tabular-nums text-[var(--body)]">
                    {log.total_rows} total ({log.created_count} / {log.updated_count} /{" "}
                    {log.skipped_count} / {log.failed_count})
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    {log.errors.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => setSelectedLog(log as SyncLogRow)}
                        className="inline-flex h-11 items-center justify-center rounded-lg border border-[var(--err)]/40 bg-[var(--err)]/10 px-3 font-mono text-xs font-medium text-[var(--err)] transition-[transform,color,background-color,border-color] duration-150 active:scale-[0.97]"
                      >
                        {log.errors.length} error{log.errors.length > 1 ? "s" : ""}
                      </button>
                    ) : (
                      <span className="font-mono text-xs text-[var(--muted)]">None</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <DetailDialog
        open={selectedLog !== null}
        onClose={() => setSelectedLog(null)}
        title="Sync Run Row Errors"
        subtitle={
          selectedLog
            ? `${selectedLog.sheet_name} · ${formatDateTime(selectedLog.completed_at)}`
            : undefined
        }
      >
        {selectedLog && (
          <div className="divide-y divide-[var(--hairline)] rounded-xl border border-[var(--hairline)] bg-[var(--canvas-soft)]">
            {selectedLog.errors.map((err, idx) => (
              <div key={`${err.row_key}-${idx}`} className="flex flex-col gap-1 px-4 py-3 text-xs">
                <span className="font-mono font-medium text-[var(--ink)]">{err.row_key}</span>
                <span className="break-words text-[var(--err)]">{err.message}</span>
              </div>
            ))}
          </div>
        )}
      </DetailDialog>
    </div>
  );
}

export function SyncLogsView() {
  return <AppShell>{(user) => <SyncLogsContent user={user} />}</AppShell>;
}
