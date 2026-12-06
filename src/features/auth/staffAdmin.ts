import { z } from "zod";
import { RoleSchema, type UserRole, type UserStatus } from "./rbac";

export const STAFF_PASSWORD_MIN_LENGTH = 10;
export const STAFF_PASSWORD_MAX_LENGTH = 128;

export const ProvisionStaffFormSchema = z.object({
  name: z.string().trim().min(1, "Enter the staff member's full name."),
  email: z.string().trim().toLowerCase().email("Enter a valid staff email address."),
  role: RoleSchema,
  password: z
    .string()
    .min(STAFF_PASSWORD_MIN_LENGTH, "Password must be at least 10 characters long.")
    .max(STAFF_PASSWORD_MAX_LENGTH, "Password must be 128 characters or fewer.")
    .refine(
      (val) => val.trim() === val,
      "Remove leading or trailing spaces from the password.",
    ),
});

export type ProvisionStaffFormInput = z.infer<typeof ProvisionStaffFormSchema>;

export type AuditActionCategory =
  | "all"
  | "users"
  | "campaigns"
  | "automations"
  | "attendance"
  | "sync"
  | "ops";

export interface StaffAccountRecord {
  _id: string;
  email: string;
  name: string;
  role: UserRole;
  status: UserStatus;
  last_signed_in_at?: number;
  created_at: number;
}

export interface AuditLogEntryRecord {
  _id: string;
  actor_user_id?: string;
  actor_role?: string;
  action: string;
  target_type: string;
  target_id: string;
  metadata?: Record<string, string>;
  created_at: number;
}

export interface StaffSummary {
  total: number;
  active: number;
  disabled: number;
  super_admins: number;
}

export function computeStaffSummary(users: ReadonlyArray<StaffAccountRecord>): StaffSummary {
  let active = 0;
  let disabled = 0;
  let superAdmins = 0;

  for (const user of users) {
    if (user.status === "active") {
      active += 1;
      if (user.role === "super_admin") {
        superAdmins += 1;
      }
    } else {
      disabled += 1;
    }
  }

  return {
    total: users.length,
    active,
    disabled,
    super_admins: superAdmins,
  };
}

export function categorizeAuditAction(action: string): Exclude<AuditActionCategory, "all"> {
  const lower = action.toLowerCase();
  if (lower.startsWith("user.") || lower.includes("password") || lower.includes("auth")) {
    return "users";
  }
  if (lower.startsWith("campaign.") || lower.startsWith("template.") || lower.startsWith("email.")) {
    return "campaigns";
  }
  if (lower.startsWith("automation.") || lower.startsWith("settings.")) {
    return "automations";
  }
  if (lower.startsWith("attendance.") || lower.startsWith("walkin.")) {
    return "attendance";
  }
  if (lower.startsWith("sync.") || lower.startsWith("writeback.")) {
    return "sync";
  }
  return "ops";
}

export function filterAuditLogs<T extends AuditLogEntryRecord>(
  logs: ReadonlyArray<T>,
  searchQuery: string,
  category: AuditActionCategory,
  actorLookup?: ReadonlyMap<string, { name: string; email: string }>,
): T[] {
  const term = searchQuery.trim().toLowerCase();
  return logs.filter((entry) => {
    if (category !== "all" && categorizeAuditAction(entry.action) !== category) {
      return false;
    }
    if (!term) {
      return true;
    }
    const actor = entry.actor_user_id ? actorLookup?.get(entry.actor_user_id) : undefined;
    const haystack = [
      entry.action,
      entry.target_type,
      entry.target_id,
      entry.actor_role ?? "",
      actor?.name ?? "",
      actor?.email ?? "",
      ...Object.values(entry.metadata ?? {}),
    ]
      .join(" ")
      .toLowerCase();

    return haystack.includes(term);
  });
}

export function mapStaffAdminError(raw: unknown): string {
  if (typeof raw === "object" && raw !== null && "data" in raw) {
    const data = (raw as { data?: unknown }).data;
    if (typeof data === "object" && data !== null && "code" in data) {
      const code = String((data as { code?: unknown }).code ?? "");
      switch (code) {
        case "EMAIL_TAKEN":
          return "A staff account with that email already exists.";
        case "INVALID_EMAIL":
          return "Enter a valid staff email address.";
        case "INVALID_NAME":
          return "Enter the staff member's display name.";
        case "INVALID_PASSWORD":
          return "Choose a stronger password (at least 10 non-common characters).";
        case "LAST_SUPER_ADMIN_PROTECTED":
          return "Cannot demote or disable the final active Super Admin account.";
        case "USER_NOT_FOUND":
          return "Staff account no longer exists.";
        default:
          break;
      }
    }
    if (typeof data === "object" && data !== null && "message" in data) {
      const msg = (data as { message?: unknown }).message;
      if (typeof msg === "string" && msg.trim().length > 0) {
        return msg;
      }
    }
  }
  if (raw instanceof Error && raw.message.trim().length > 0) {
    return raw.message;
  }
  return "Operation could not be completed. Check permissions and retry.";
}
