import { z } from "zod";
import { RoleSchema, UserStatusSchema } from "../auth/rbac";

export const BACKUP_FORMAT_VERSION = 1 as const;

export const BackupUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1),
  role: RoleSchema,
  status: UserStatusSchema,
  last_signed_in_at: z.number().optional(),
  created_at: z.number(),
  updated_at: z.number(),
});

export const BackupParticipantSchema = z.object({
  sheet_id: z.string().min(1),
  row_checksum: z.string().min(1),
  first_name: z.string().optional(),
  last_name: z.string().optional(),
  full_name: z.string().min(1),
  email: z.string().optional(),
  normalized_email: z.string().optional(),
  email_status: z.enum(["valid", "missing", "invalid"]),
  phone: z.string().optional(),
  normalized_phone: z.string().optional(),
  registered_at: z.number().optional(),
  source_updated_at: z.number(),
  referrer: z.string().optional(),
  registration_source: z.string().optional(),
  team_department: z.string().optional(),
  consent_marketing: z.boolean().optional(),
  origin: z.enum(["sheet", "walk_in"]),
  raw_fields: z.record(z.string(), z.string()),
  last_synced_at: z.number(),
  created_at: z.number(),
  updated_at: z.number(),
});

export const BackupSuppressionSchema = z.object({
  normalized_email: z.string().min(1),
  reason: z.enum(["bounced", "complained", "unsubscribed", "manual"]),
  active: z.boolean(),
  note: z.string().optional(),
  created_at: z.number(),
  updated_at: z.number(),
});

export const BackupTemplateSchema = z.object({
  name: z.string().min(1),
  subject: z.string().min(1),
  html_body: z.string().min(1),
  text_body: z.string().optional(),
  supported_variables: z.array(z.string()),
  created_at: z.number(),
  updated_at: z.number(),
});

export const BackupEventSettingsSchema = z.object({
  key: z.literal("default"),
  event_name: z.string().min(1),
  event_start_at: z.number(),
  event_timezone: z.string().min(1),
  event_venue: z.string().min(1),
  updated_at: z.number(),
});

export const BackupAudienceFilterSchema = z.object({
  origin: z.enum(["all", "sheet", "walk_in"]).optional(),
  registration_source: z.string().optional(),
  team_department: z.string().optional(),
  referrer: z.string().optional(),
  only_consented: z.boolean().optional(),
});

export const BackupAutomationSchema = z.object({
  name: z.string().min(1),
  trigger_type: z.enum([
    "registration_welcome",
    "registration_confirmation",
    "pre_event_reminder",
    "post_event_thank_you",
  ]),
  offset_minutes: z.number(),
  template_name: z.string().min(1),
  reply_to: z.string().optional(),
  audience_filter: BackupAudienceFilterSchema,
  active: z.boolean(),
  max_attempts: z.number(),
  created_at: z.number(),
  updated_at: z.number(),
});

export const BackupAttendanceSchema = z.object({
  participant_sheet_id: z.string().min(1),
  event_key: z.string().min(1),
  attendance_key: z.string().min(1),
  status: z.enum(["checked_in", "reversed"]),
  method: z.enum(["staff_search", "walk_in"]),
  walk_in: z.boolean(),
  checked_in_at: z.number(),
  checked_in_by_name: z.string().min(1),
  correction_reason: z.string().optional(),
  corrected_by_name: z.string().optional(),
  corrected_at: z.number().optional(),
  created_at: z.number(),
  updated_at: z.number(),
});

export const BackupAuditSummarySchema = z.object({
  action: z.string(),
  actor_role: z.string().optional(),
  target_type: z.string(),
  target_id: z.string(),
  created_at: z.number(),
});

export const BackupCountsSchema = z.object({
  users: z.number().int().nonnegative(),
  participants: z.number().int().nonnegative(),
  email_suppressions: z.number().int().nonnegative(),
  email_templates: z.number().int().nonnegative(),
  automations: z.number().int().nonnegative(),
  attendance: z.number().int().nonnegative(),
  audit_logs: z.number().int().nonnegative(),
});

export const WorkspaceBackupSnapshotSchema = z.object({
  version: z.literal(BACKUP_FORMAT_VERSION),
  exported_at: z.number().finite().positive(),
  exported_by_email: z.string().email(),
  counts: BackupCountsSchema,
  tables: z.object({
    users: z.array(BackupUserSchema),
    participants: z.array(BackupParticipantSchema),
    email_suppressions: z.array(BackupSuppressionSchema),
    email_templates: z.array(BackupTemplateSchema),
    event_settings: BackupEventSettingsSchema.optional(),
    automations: z.array(BackupAutomationSchema),
    attendance: z.array(BackupAttendanceSchema),
    audit_logs: z.array(BackupAuditSummarySchema),
  }),
});

export type WorkspaceBackupSnapshot = z.infer<typeof WorkspaceBackupSnapshotSchema>;

export function sanitizeUsersForBackup<
  T extends {
    email: string;
    name: string;
    role: "super_admin" | "admin" | "checkin_staff";
    status: "active" | "disabled";
    last_signed_in_at?: number;
    created_at: number;
    updated_at: number;
  },
>(users: ReadonlyArray<T>): Array<z.infer<typeof BackupUserSchema>> {
  return users.map((u) => ({
    email: u.email,
    name: u.name,
    role: u.role,
    status: u.status,
    ...(u.last_signed_in_at !== undefined ? { last_signed_in_at: u.last_signed_in_at } : {}),
    created_at: u.created_at,
    updated_at: u.updated_at,
  }));
}

export function computeBackupCounts(
  tables: WorkspaceBackupSnapshot["tables"],
): WorkspaceBackupSnapshot["counts"] {
  return {
    users: tables.users.length,
    participants: tables.participants.length,
    email_suppressions: tables.email_suppressions.length,
    email_templates: tables.email_templates.length,
    automations: tables.automations.length,
    attendance: tables.attendance.length,
    audit_logs: tables.audit_logs.length,
  };
}

export function validateBackupSnapshot(rawInput: string | unknown): WorkspaceBackupSnapshot {
  let candidate: unknown = rawInput;
  if (typeof rawInput === "string") {
    try {
      candidate = JSON.parse(rawInput);
    } catch {
      throw new Error("Invalid backup file: expected valid JSON.");
    }
  }

  const parsed = WorkspaceBackupSnapshotSchema.safeParse(candidate);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const path = firstIssue?.path.join(".") || "snapshot";
    throw new Error(
      `Invalid backup snapshot at "${path}": ${firstIssue?.message ?? "Schema mismatch."}`,
    );
  }
  return parsed.data;
}
