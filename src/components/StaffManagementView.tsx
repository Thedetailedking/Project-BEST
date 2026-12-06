"use client";

import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import {
  AlertCircle,
  CheckCircle2,
  DatabaseBackup,
  Download,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  Upload,
  UserPlus,
  Users,
} from "lucide-react";
import { useStaffSession, type ActiveStaffSession } from "@/components/AppShell";
import { CustomSelect, type SelectOption } from "@/components/ui/CustomSelect";
import { DetailDialog } from "@/components/ui/DetailDialog";
import { KpiStripSkeleton, RowsSkeleton } from "@/components/ui/PageSkeleton";
import { SearchInput } from "@/components/ui/SearchInput";
import { authUsersApi } from "@/features/auth/convexRef";
import type { UserRole, UserStatus } from "@/features/auth/rbac";
import {
  ProvisionStaffFormSchema,
  computeStaffSummary,
  filterAuditLogs,
  mapStaffAdminError,
  type AuditActionCategory,
  type AuditLogEntryRecord,
  type StaffAccountRecord,
} from "@/features/auth/staffAdmin";
import { validateBackupSnapshot, type WorkspaceBackupSnapshot } from "@/features/ops/backup";
import { opsApi } from "@/features/ops/convexRef";

const ROLE_OPTIONS: Array<SelectOption<UserRole>> = [
  { value: "checkin_staff", label: "Check-in Staff" },
  { value: "admin", label: "Operations Admin" },
  { value: "super_admin", label: "Super Admin" },
];

const AUDIT_CATEGORY_OPTIONS: Array<SelectOption<AuditActionCategory>> = [
  { value: "all", label: "All categories" },
  { value: "users", label: "Staff & Auth" },
  { value: "campaigns", label: "Campaigns & Email" },
  { value: "automations", label: "Automations" },
  { value: "attendance", label: "Attendance & Walk-ins" },
  { value: "sync", label: "Sheet Sync" },
  { value: "ops", label: "Backup & Ops" },
];

function formatDateTime(epochMs?: number): string {
  if (!epochMs) return "Never";
  return new Date(epochMs).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function downloadJsonFile(filename: string, payload: unknown) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function StaffManagementContent({ user }: { user: ActiveStaffSession }) {
  const canManageUsers = user.permissions.includes("users:manage");
  const canReadAudit = user.permissions.includes("audit:read");
  const canManageSettings = user.permissions.includes("settings:manage");

  const staffUsers = useQuery(
    authUsersApi.users.listUsers,
    canManageUsers ? {} : "skip",
  );
  const auditLogs = useQuery(
    authUsersApi.users.listRecentAuditLogs,
    canReadAudit ? { limit: 150 } : "skip",
  );

  const provisionStaff = useMutation(authUsersApi.users.provisionStaffUser);
  const updateAccess = useMutation(authUsersApi.users.updateStaffUserAccess);
  const exportBackup = useMutation(opsApi.ops.exportWorkspaceBackup);
  const restoreBackup = useMutation(opsApi.ops.restoreWorkspaceBackup);

  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [auditSearch, setAuditSearch] = useState("");
  const [auditCategory, setAuditCategory] = useState<AuditActionCategory>("all");

  // Invite staff modal state
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<UserRole>("checkin_staff");
  const [invitePassword, setInvitePassword] = useState("");
  const [showInvitePassword, setShowInvitePassword] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);

  // Confirm role / status change modal state
  const [pendingAccessChange, setPendingAccessChange] = useState<{
    target: StaffAccountRecord;
    nextRole: UserRole;
    nextStatus: UserStatus;
  } | null>(null);
  const [updatingAccess, setUpdatingAccess] = useState(false);

  // Backup export & restore state
  const [exportingBackup, setExportingBackup] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<{
    snapshot: WorkspaceBackupSnapshot;
    rawJson: string;
    filename: string;
  } | null>(null);
  const [restoringBackup, setRestoringBackup] = useState(false);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const actorMap = useMemo(() => {
    const map = new Map<string, { name: string; email: string }>();
    for (const member of staffUsers ?? []) {
      map.set(member._id, { name: member.name, email: member.email });
    }
    return map;
  }, [staffUsers]);

  const summary = useMemo(
    () => computeStaffSummary((staffUsers ?? []) as StaffAccountRecord[]),
    [staffUsers],
  );

  const filteredLogs = useMemo(
    () =>
      filterAuditLogs(
        (auditLogs ?? []) as AuditLogEntryRecord[],
        auditSearch,
        auditCategory,
        actorMap,
      ),
    [auditLogs, auditSearch, auditCategory, actorMap],
  );

  if (!canManageUsers && !canReadAudit) {
    return (
      <section className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-6">
        <div className="flex items-start gap-3">
          <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[var(--muted)]" strokeWidth={1.75} aria-hidden="true" />
          <div>
            <h1 className="font-[family-name:var(--font-display)] text-xl font-medium text-[var(--ink)]">
              Staff & Audit Restricted
            </h1>
            <p className="mt-1 text-sm text-[var(--body)]">
              Staff provisioning, access controls, workspace backups, and the security audit trail require Super Admin permissions.
            </p>
          </div>
        </div>
      </section>
    );
  }

  async function handleInviteSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setInviteError(null);
    const parsed = ProvisionStaffFormSchema.safeParse({
      name: inviteName,
      email: inviteEmail,
      role: inviteRole,
      password: invitePassword,
    });
    if (!parsed.success) {
      setInviteError(parsed.error.issues[0]?.message ?? "Check staff details and try again.");
      return;
    }

    setInviting(true);
    try {
      await provisionStaff(parsed.data);
      setInviteOpen(false);
      setInviteName("");
      setInviteEmail("");
      setInviteRole("checkin_staff");
      setInvitePassword("");
      setBanner({
        ok: true,
        text: `Staff account created for ${parsed.data.email} (${parsed.data.role}).`,
      });
    } catch (error) {
      setInviteError(mapStaffAdminError(error));
    } finally {
      setInviting(false);
    }
  }

  async function confirmAccessUpdate() {
    if (!pendingAccessChange) return;
    setUpdatingAccess(true);
    setBanner(null);
    try {
      await updateAccess({
        targetUserId: pendingAccessChange.target._id as never,
        role: pendingAccessChange.nextRole,
        status: pendingAccessChange.nextStatus,
      });
      setBanner({
        ok: true,
        text: `Updated ${pendingAccessChange.target.name}: role=${pendingAccessChange.nextRole}, status=${pendingAccessChange.nextStatus}.`,
      });
      setPendingAccessChange(null);
    } catch (error) {
      setBanner({ ok: false, text: mapStaffAdminError(error) });
      setPendingAccessChange(null);
    } finally {
      setUpdatingAccess(false);
    }
  }

  async function handleExportBackup() {
    setExportingBackup(true);
    setBanner(null);
    try {
      const snapshot = await exportBackup({});
      const stamp = new Date(snapshot.exported_at).toISOString().slice(0, 10);
      downloadJsonFile(`best-hub-backup-${stamp}.json`, snapshot);
      setBanner({
        ok: true,
        text: `Exported verified workspace backup (${snapshot.counts.participants} participants, ${snapshot.counts.attendance} attendance records).`,
      });
    } catch (error) {
      setBanner({ ok: false, text: mapStaffAdminError(error) });
    } finally {
      setExportingBackup(false);
    }
  }

  async function handleRestoreFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBanner(null);
    try {
      const rawJson = await file.text();
      const snapshot = validateBackupSnapshot(rawJson);
      setPendingRestore({ snapshot, rawJson, filename: file.name });
    } catch (error) {
      setBanner({ ok: false, text: mapStaffAdminError(error) });
    }
  }

  async function confirmWorkspaceRestore() {
    if (!pendingRestore) return;
    setRestoringBackup(true);
    setBanner(null);
    try {
      const res = await restoreBackup({ snapshotJson: pendingRestore.rawJson });
      setBanner({
        ok: true,
        text: `Restore complete: +${res.participants_restored} participants, +${res.templates_restored} templates, +${res.attendance_restored} attendance (${res.skipped_existing} existing skipped).`,
      });
      setPendingRestore(null);
    } catch (error) {
      setBanner({ ok: false, text: mapStaffAdminError(error) });
      setPendingRestore(null);
    } finally {
      setRestoringBackup(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <span className="font-mono text-[11px] font-medium uppercase tracking-[0.088em] text-[var(--muted)]">
            Production, RBAC &amp; Compliance
          </span>
          <h1 className="mt-1 font-[family-name:var(--font-display)] text-2xl font-medium tracking-[-0.02em] text-[var(--ink)] sm:text-[28px]">
            Staff, Audit &amp; Backups
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManageSettings && (
            <button
              type="button"
              disabled={exportingBackup}
              onClick={handleExportBackup}
              className="inline-flex h-11 shrink-0 items-center gap-2 rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface)] px-3.5 text-sm font-medium whitespace-nowrap text-[var(--ink)] transition-[transform,border-color] duration-150 active:scale-[0.97] disabled:opacity-60 [@media(hover:hover)_and_(pointer:fine)]:hover:border-[var(--muted)]"
            >
              <Download className="h-4 w-4 shrink-0 text-[var(--muted)]" strokeWidth={1.75} aria-hidden="true" />
              <span>{exportingBackup ? "Exporting..." : "Export backup"}</span>
            </button>
          )}
          {canManageUsers && (
            <button
              type="button"
              onClick={() => {
                setInviteError(null);
                setInviteOpen(true);
              }}
              className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-[var(--primary)] px-4 text-sm font-medium whitespace-nowrap text-[var(--on-primary)] transition-[transform,background-color] duration-150 active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--primary-hover)]"
            >
              <UserPlus className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>Invite staff</span>
            </button>
          )}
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
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ok)]" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--err)]" strokeWidth={1.75} aria-hidden="true" />
          )}
          <span className="min-w-0 flex-1">{banner.text}</span>
        </div>
      )}

      {/* 4-Card KPI Telemetry Row */}
      {staffUsers === undefined ? (
        <KpiStripSkeleton columns={4} />
      ) : (
        <section aria-label="Staff & security summary" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Staff Accounts
            </span>
            <p className="mt-2 font-[family-name:var(--font-display)] text-2xl font-medium tabular-nums text-[var(--ink)]">
              {summary.total}
            </p>
            <p className="mt-1 font-mono text-xs text-[var(--muted)]">Invite-only workspace</p>
          </div>
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Active Staff
            </span>
            <p className="mt-2 font-[family-name:var(--font-display)] text-2xl font-medium tabular-nums text-[var(--ok)]">
              {summary.active}
            </p>
            <p className="mt-1 font-mono text-xs text-[var(--muted)]">{summary.disabled} disabled</p>
          </div>
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Super Admins
            </span>
            <p className="mt-2 font-[family-name:var(--font-display)] text-2xl font-medium tabular-nums text-[var(--ink)]">
              {summary.super_admins}
            </p>
            <p className="mt-1 font-mono text-xs text-[var(--muted)]">Final admin protected</p>
          </div>
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-4">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Audit Trail Events
            </span>
            <p className="mt-2 font-[family-name:var(--font-display)] text-2xl font-medium tabular-nums text-[var(--ink)]">
              {auditLogs ? auditLogs.length : 0}
            </p>
            <p className="mt-1 font-mono text-xs text-[var(--muted)]">Latest 150 persisted</p>
          </div>
        </section>
      )}

      {/* Staff Accounts Management */}
      {canManageUsers && (
        <section className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)]">
          <div className="flex items-center justify-between gap-3 border-b border-[var(--hairline)] bg-[var(--canvas-soft)] px-5 py-3.5">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[var(--primary-ink)]" strokeWidth={1.75} aria-hidden="true" />
              <h2 className="font-[family-name:var(--font-display)] text-base font-medium text-[var(--ink)]">
                Staff Accounts &amp; Roles
              </h2>
            </div>
            <span className="inline-flex shrink-0 items-center rounded-full border border-[var(--hairline-strong)] bg-[var(--surface)] px-2.5 py-0.5 font-mono text-xs tabular-nums whitespace-nowrap text-[var(--body)]">
              {summary.total} total
            </span>
          </div>

          {staffUsers === undefined ? (
            <div className="p-4">
              <RowsSkeleton rows={3} />
            </div>
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--hairline)] bg-[var(--canvas-soft)]/70 font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
                      <th scope="col" className="px-5 py-3 font-medium">Staff Member</th>
                      <th scope="col" className="px-4 py-3 font-medium">Role</th>
                      <th scope="col" className="px-4 py-3 font-medium">Status</th>
                      <th scope="col" className="px-4 py-3 font-medium">Last Sign-in</th>
                      <th scope="col" className="px-5 py-3 text-right font-medium">Access</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--hairline)]">
                    {staffUsers.map((member) => {
                      const isFinalSuperAdmin =
                        member.role === "super_admin" &&
                        member.status === "active" &&
                        summary.super_admins <= 1;
                      const nextStatus: UserStatus =
                        member.status === "active" ? "disabled" : "active";

                      return (
                        <tr
                          key={member._id}
                          className="transition-colors duration-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--surface-hover)]"
                        >
                          <td className="max-w-[240px] px-5 py-3.5">
                            <div className="truncate font-medium text-[var(--ink)]">{member.name}</div>
                            <div className="truncate font-mono text-xs text-[var(--muted)]">
                              {member.email}
                            </div>
                          </td>
                          <td className="w-48 px-4 py-3.5">
                            <CustomSelect
                              label={`Role for ${member.name}`}
                              value={member.role}
                              disabled={isFinalSuperAdmin}
                              onChange={(nextRole) =>
                                setPendingAccessChange({
                                  target: member as StaffAccountRecord,
                                  nextRole,
                                  nextStatus: member.status,
                                })
                              }
                              options={ROLE_OPTIONS}
                            />
                          </td>
                          <td className="px-4 py-3.5">
                            <span
                              className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 font-mono text-[11px] font-medium whitespace-nowrap ${
                                member.status === "active"
                                  ? "bg-[var(--ok)]/15 text-[var(--ok)]"
                                  : "bg-[var(--err)]/15 text-[var(--err)]"
                              }`}
                            >
                              {member.status}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs tabular-nums text-[var(--muted)]">
                            {formatDateTime(member.last_signed_in_at)}
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <button
                              type="button"
                              disabled={isFinalSuperAdmin}
                              onClick={() =>
                                setPendingAccessChange({
                                  target: member as StaffAccountRecord,
                                  nextRole: member.role,
                                  nextStatus,
                                })
                              }
                              className={`inline-flex h-11 shrink-0 items-center justify-center rounded-lg border px-3.5 text-xs font-medium whitespace-nowrap transition-[transform,border-color,color] duration-150 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45 ${
                                member.status === "active"
                                  ? "border-[var(--err)]/40 bg-[var(--err)]/10 text-[var(--err)]"
                                  : "border-[var(--ok)]/40 bg-[var(--ok)]/10 text-[var(--ok)]"
                              }`}
                            >
                              {member.status === "active" ? "Disable" : "Reactivate"}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 divide-y divide-[var(--hairline)] md:hidden">
                {staffUsers.map((member) => {
                  const isFinalSuperAdmin =
                    member.role === "super_admin" &&
                    member.status === "active" &&
                    summary.super_admins <= 1;
                  const nextStatus: UserStatus =
                    member.status === "active" ? "disabled" : "active";

                  return (
                    <article key={member._id} className="flex flex-col gap-3 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="truncate font-medium text-[var(--ink)]">{member.name}</h3>
                          <p className="truncate font-mono text-xs text-[var(--muted)]">{member.email}</p>
                        </div>
                        <span
                          className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 font-mono text-[11px] font-medium whitespace-nowrap ${
                            member.status === "active"
                              ? "bg-[var(--ok)]/15 text-[var(--ok)]"
                              : "bg-[var(--err)]/15 text-[var(--err)]"
                          }`}
                        >
                          {member.status}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="min-w-[160px] flex-1">
                          <CustomSelect
                            label={`Role for ${member.name}`}
                            value={member.role}
                            disabled={isFinalSuperAdmin}
                            onChange={(nextRole) =>
                              setPendingAccessChange({
                                target: member as StaffAccountRecord,
                                nextRole,
                                nextStatus: member.status,
                              })
                            }
                            options={ROLE_OPTIONS}
                          />
                        </div>
                        <button
                          type="button"
                          disabled={isFinalSuperAdmin}
                          onClick={() =>
                            setPendingAccessChange({
                              target: member as StaffAccountRecord,
                              nextRole: member.role,
                              nextStatus,
                            })
                          }
                          className={`inline-flex h-11 shrink-0 items-center justify-center rounded-lg border px-3.5 text-xs font-medium whitespace-nowrap transition-[transform,border-color] duration-150 active:scale-[0.97] disabled:opacity-45 ${
                            member.status === "active"
                              ? "border-[var(--err)]/40 bg-[var(--err)]/10 text-[var(--err)]"
                              : "border-[var(--ok)]/40 bg-[var(--ok)]/10 text-[var(--ok)]"
                          }`}
                        >
                          {member.status === "active" ? "Disable" : "Reactivate"}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </section>
      )}

      {/* Phase 8 Disaster Recovery: Verified Workspace Backup & Idempotent Restore */}
      {canManageSettings && (
        <section className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-5">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <DatabaseBackup className="mt-0.5 h-5 w-5 shrink-0 text-[var(--primary-ink)]" strokeWidth={1.75} aria-hidden="true" />
              <div>
                <h2 className="font-[family-name:var(--font-display)] text-base font-medium text-[var(--ink)]">
                  Disaster Recovery Backup &amp; Idempotent Restore
                </h2>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  Exports sanitized participants, suppressions, templates, event schedule, automations, and attendance (never password hashes or tokens). Restore skips existing keys safely.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={exportingBackup}
                onClick={handleExportBackup}
                className="inline-flex h-11 shrink-0 items-center gap-2 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3.5 text-xs font-medium whitespace-nowrap text-[var(--ink)] transition-[transform,border-color] duration-150 active:scale-[0.97] disabled:opacity-60"
              >
                <Download className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{exportingBackup ? "Exporting..." : "Download JSON"}</span>
              </button>

              <input
                ref={restoreInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleRestoreFileChange}
                className="hidden"
                aria-label="Choose workspace backup JSON file"
              />
              <button
                type="button"
                onClick={() => restoreInputRef.current?.click()}
                className="inline-flex h-11 shrink-0 items-center gap-2 rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface)] px-3.5 text-xs font-medium whitespace-nowrap text-[var(--ink)] transition-[transform,border-color] duration-150 active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:border-[var(--muted)]"
              >
                <Upload className="h-4 w-4 shrink-0 text-[var(--primary-ink)]" strokeWidth={1.75} aria-hidden="true" />
                <span>Restore JSON</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Security Audit Trail */}
      {canReadAudit && (
        <section className="rounded-xl border border-[var(--hairline)] bg-[var(--surface)]">
          <div className="flex flex-col gap-3 border-b border-[var(--hairline)] bg-[var(--canvas-soft)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[var(--primary-ink)]" strokeWidth={1.75} aria-hidden="true" />
              <h2 className="font-[family-name:var(--font-display)] text-base font-medium text-[var(--ink)]">
                Security Audit Trail
              </h2>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <SearchInput
                label="Search audit logs"
                value={auditSearch}
                onDebouncedChange={setAuditSearch}
                placeholder="Search action, actor, metadata..."
              />
              <div className="w-full sm:w-48">
                <CustomSelect
                  label="Audit action category"
                  value={auditCategory}
                  onChange={setAuditCategory}
                  options={AUDIT_CATEGORY_OPTIONS}
                />
              </div>
            </div>
          </div>

          {auditLogs === undefined ? (
            <div className="p-4">
              <RowsSkeleton rows={5} />
            </div>
          ) : filteredLogs.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-[var(--ink)]">
                No matching audit entries
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Adjust the search term or category filter to view persisted audit logs.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[740px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--hairline)] bg-[var(--canvas-soft)]/70 font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--muted)]">
                    <th scope="col" className="px-5 py-3 font-medium">Timestamp</th>
                    <th scope="col" className="px-4 py-3 font-medium">Actor</th>
                    <th scope="col" className="px-4 py-3 font-medium">Action</th>
                    <th scope="col" className="px-4 py-3 font-medium">Target</th>
                    <th scope="col" className="px-5 py-3 font-medium">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--hairline)]">
                  {filteredLogs.map((entry) => {
                    const actor = entry.actor_user_id ? actorMap.get(entry.actor_user_id) : undefined;
                    const metaEntries = Object.entries(entry.metadata ?? {});
                    return (
                      <tr
                        key={entry._id}
                        className="transition-colors duration-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--surface-hover)]"
                      >
                        <td className="px-5 py-3 font-mono text-xs tabular-nums whitespace-nowrap text-[var(--muted)]">
                          {formatDateTime(entry.created_at)}
                        </td>
                        <td className="max-w-[180px] px-4 py-3">
                          <div className="truncate text-xs font-medium text-[var(--ink)]">
                            {actor?.name ?? entry.actor_role ?? "System"}
                          </div>
                          {actor && (
                            <div className="truncate font-mono text-[11px] text-[var(--muted)]">
                              {actor.email}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-flex shrink-0 items-center rounded-md border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-2 py-0.5 font-mono text-[11px] whitespace-nowrap text-[var(--ink)]">
                            {entry.action}
                          </span>
                        </td>
                        <td className="max-w-[180px] truncate px-4 py-3 font-mono text-xs text-[var(--body)]">
                          {entry.target_type}:{entry.target_id}
                        </td>
                        <td className="max-w-[240px] truncate px-5 py-3 font-mono text-[11px] text-[var(--muted)]">
                          {metaEntries.length > 0
                            ? metaEntries.map(([k, v]) => `${k}=${v}`).join(" · ")
                            : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Invite Staff Modal */}
      <DetailDialog
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite Staff Account"
        subtitle="Creates an invite-only Convex Auth password account and logs an audit entry."
      >
        <form onSubmit={handleInviteSubmit} className="flex flex-col gap-4">
          {inviteError && (
            <div role="alert" className="rounded-lg border border-[var(--err)]/40 bg-[var(--err)]/10 p-3 text-xs text-[var(--err)]">
              {inviteError}
            </div>
          )}

          <label className="flex flex-col gap-1.5">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Full Name
            </span>
            <input
              type="text"
              required
              value={inviteName}
              onChange={(e) => setInviteName(e.target.value)}
              placeholder="Chinedu Okafor"
              className="h-11 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-base text-[var(--ink)] sm:text-sm"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Staff Email
            </span>
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="staff@projectbest.org"
              className="h-11 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-base text-[var(--ink)] sm:text-sm"
            />
          </label>

          <div className="flex flex-col gap-1.5">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Assigned Role
            </span>
            <CustomSelect
              label="Assigned Role"
              value={inviteRole}
              onChange={setInviteRole}
              options={ROLE_OPTIONS}
            />
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
              Temporary Password (min 10 chars)
            </span>
            <div className="relative">
              <input
                type={showInvitePassword ? "text" : "password"}
                required
                minLength={10}
                value={invitePassword}
                onChange={(e) => setInvitePassword(e.target.value)}
                placeholder="At least 10 characters"
                className="h-11 w-full rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] pr-12 pl-3 text-base text-[var(--ink)] sm:text-sm"
              />
              <button
                type="button"
                onClick={() => setShowInvitePassword((prev) => !prev)}
                aria-label={showInvitePassword ? "Hide password" : "Show password"}
                className="absolute top-1/2 right-0 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-md text-[var(--muted)] [@media(hover:hover)_and_(pointer:fine)]:hover:text-[var(--ink)]"
              >
                {showInvitePassword ? (
                  <EyeOff className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                )}
              </button>
            </div>
          </label>

          <div className="mt-2 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setInviteOpen(false)}
              className="inline-flex h-11 shrink-0 items-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface)] px-4 text-sm font-medium whitespace-nowrap text-[var(--ink)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={inviting}
              className="inline-flex h-11 shrink-0 items-center rounded-lg bg-[var(--primary)] px-4 text-sm font-medium whitespace-nowrap text-[var(--on-primary)] transition-[transform,background-color] duration-150 active:scale-[0.97] disabled:opacity-50"
            >
              {inviting ? "Creating..." : "Create staff account"}
            </button>
          </div>
        </form>
      </DetailDialog>

      {/* Confirm Access Change Dialog */}
      <DetailDialog
        open={pendingAccessChange !== null}
        onClose={() => setPendingAccessChange(null)}
        title="Confirm Staff Access Update"
        subtitle={pendingAccessChange?.target.email}
      >
        {pendingAccessChange && (
          <div className="flex flex-col gap-4 text-sm text-[var(--body)]">
            <p>
              Apply role <strong className="text-[var(--ink)]">{pendingAccessChange.nextRole}</strong> and status{" "}
              <strong className="text-[var(--ink)]">{pendingAccessChange.nextStatus}</strong> to{" "}
              <strong className="text-[var(--ink)]">{pendingAccessChange.target.name}</strong>?
            </p>
            {pendingAccessChange.nextStatus === "disabled" && (
              <p className="rounded-lg border border-[var(--err)]/40 bg-[var(--err)]/10 p-3 text-xs text-[var(--err)]">
                Disabling this account immediately revokes all active Convex Auth sessions for this staff member.
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingAccessChange(null)}
                className="inline-flex h-11 shrink-0 items-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface)] px-4 text-sm font-medium whitespace-nowrap text-[var(--ink)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={updatingAccess}
                onClick={confirmAccessUpdate}
                className="inline-flex h-11 shrink-0 items-center rounded-lg bg-[var(--primary)] px-4 text-sm font-medium whitespace-nowrap text-[var(--on-primary)] transition-[transform,opacity] duration-150 active:scale-[0.97] disabled:opacity-50"
              >
                {updatingAccess ? "Updating..." : "Confirm update"}
              </button>
            </div>
          </div>
        )}
      </DetailDialog>

      {/* Confirm Backup Restore Dialog */}
      <DetailDialog
        open={pendingRestore !== null}
        onClose={() => setPendingRestore(null)}
        title="Confirm Idempotent Backup Restore"
        subtitle={pendingRestore?.filename}
      >
        {pendingRestore && (
          <div className="flex flex-col gap-4 text-sm text-[var(--body)]">
            <p>
              Restore missing records from backup exported on{" "}
              <span className="font-mono text-[var(--ink)]">
                {formatDateTime(pendingRestore.snapshot.exported_at)}
              </span>{" "}
              by <span className="font-mono text-[var(--ink)]">{pendingRestore.snapshot.exported_by_email}</span>?
            </p>
            <div className="grid grid-cols-2 gap-2 rounded-xl border border-[var(--hairline)] bg-[var(--canvas-soft)] p-3 font-mono text-xs">
              <div>Participants: {pendingRestore.snapshot.counts.participants}</div>
              <div>Suppressions: {pendingRestore.snapshot.counts.email_suppressions}</div>
              <div>Templates: {pendingRestore.snapshot.counts.email_templates}</div>
              <div>Automations: {pendingRestore.snapshot.counts.automations}</div>
              <div>Attendance: {pendingRestore.snapshot.counts.attendance}</div>
              <div>Audit logs: {pendingRestore.snapshot.counts.audit_logs}</div>
            </div>
            <p className="text-xs text-[var(--muted)]">
              Existing records sharing the same Sheet ID, normalized email, template name, or attendance key will be preserved untouched.
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingRestore(null)}
                className="inline-flex h-11 shrink-0 items-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface)] px-4 text-sm font-medium whitespace-nowrap text-[var(--ink)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={restoringBackup}
                onClick={confirmWorkspaceRestore}
                className="inline-flex h-11 shrink-0 items-center rounded-lg bg-[var(--primary)] px-4 text-sm font-medium whitespace-nowrap text-[var(--on-primary)] transition-[transform,opacity] duration-150 active:scale-[0.97] disabled:opacity-50"
              >
                {restoringBackup ? "Restoring..." : "Run restore"}
              </button>
            </div>
          </div>
        )}
      </DetailDialog>
    </div>
  );
}

export function StaffManagementView() {
  const user = useStaffSession();
  return <StaffManagementContent user={user} />;
}
