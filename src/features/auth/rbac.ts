import { z } from "zod";

export const RoleSchema = z.enum(["super_admin", "admin", "checkin_staff"]);
export type UserRole = z.infer<typeof RoleSchema>;

export const UserStatusSchema = z.enum(["active", "disabled"]);
export type UserStatus = z.infer<typeof UserStatusSchema>;

export type Permission =
  | "users:manage"
  | "settings:manage"
  | "automations:manage"
  | "campaigns:manage"
  | "participants:read"
  | "participants:read_minimal"
  | "participants:write"
  | "participants:export"
  | "attendance:checkin"
  | "attendance:correct"
  | "walkin:create"
  | "audit:read"
  | "sync:read";

export const ROLE_PERMISSIONS: Record<UserRole, ReadonlyArray<Permission>> = {
  super_admin: [
    "users:manage",
    "settings:manage",
    "automations:manage",
    "campaigns:manage",
    "participants:read",
    "participants:read_minimal",
    "participants:write",
    "participants:export",
    "attendance:checkin",
    "attendance:correct",
    "walkin:create",
    "audit:read",
    "sync:read",
  ],
  admin: [
    "automations:manage",
    "campaigns:manage",
    "participants:read",
    "participants:read_minimal",
    "participants:write",
    "participants:export",
    "attendance:checkin",
    "attendance:correct",
    "walkin:create",
    "sync:read",
  ],
  checkin_staff: [
    "participants:read_minimal",
    "attendance:checkin",
    "walkin:create",
  ],
};

export interface AuthUserContext {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  status: UserStatus;
}

export type AuthorizationErrorCode =
  | "UNAUTHENTICATED"
  | "ACCOUNT_DISABLED"
  | "FORBIDDEN"
  | "LAST_SUPER_ADMIN_PROTECTED"
  | "VALIDATION_ERROR";

export class AuthorizationError extends Error {
  public readonly code: AuthorizationErrorCode;
  public readonly statusCode: 400 | 401 | 403 | 409;

  constructor(
    code: AuthorizationErrorCode,
    message: string,
    statusCode: 400 | 401 | 403 | 409,
  ) {
    super(message);
    this.name = "AuthorizationError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

/**
 * Enforces authentication, active account status, and role permission on the server.
 * Always checks live database status so disabled accounts lose access immediately.
 */
export function assertAuthorizedUser<T extends AuthUserContext>(
  user: T | null | undefined,
  requiredPermission: Permission,
): T & { status: "active" } {
  if (!user) {
    throw new AuthorizationError(
      "UNAUTHENTICATED",
      "Authentication is required to access this resource.",
      401,
    );
  }
  if (user.status !== "active") {
    throw new AuthorizationError(
      "ACCOUNT_DISABLED",
      "This staff account is disabled. Contact a Super Admin.",
      403,
    );
  }
  if (!hasPermission(user.role, requiredPermission)) {
    throw new AuthorizationError(
      "FORBIDDEN",
      `Role "${user.role}" does not have permission "${requiredPermission}".`,
      403,
    );
  }
  return user as T & { status: "active" };
}

const JwtRoleClaimSchema = z.object({
  subject: z.string().min(1).optional(),
  role: RoleSchema.optional(),
  status: UserStatusSchema.optional(),
});

export interface ParsedJwtRoleClaims {
  subject: string | null;
  role: UserRole | null;
  status: UserStatus | null;
}

export function extractJwtRoleClaims(identity: unknown): ParsedJwtRoleClaims {
  if (typeof identity !== "object" || identity === null) {
    return { subject: null, role: null, status: null };
  }
  const parsed = JwtRoleClaimSchema.safeParse(identity);
  if (!parsed.success) {
    return { subject: null, role: null, status: null };
  }
  return {
    subject: parsed.data.subject ?? null,
    role: parsed.data.role ?? null,
    status: parsed.data.status ?? null,
  };
}

const EmailSchema = z.string().trim().toLowerCase().email();

export function normalizeAuthEmail(email: string): string | null {
  const parsed = EmailSchema.safeParse(email);
  return parsed.success ? parsed.data : null;
}

/**
 * Prevents privilege escalation and protects the workspace from losing its
 * final active super_admin account.
 */
export function assertValidUserMutation(params: {
  actor: AuthUserContext | null | undefined;
  target: AuthUserContext;
  nextRole: UserRole;
  nextStatus: UserStatus;
  activeSuperAdminCount: number;
}): void {
  assertAuthorizedUser(params.actor, "users:manage");

  const targetWasActiveSuperAdmin =
    params.target.role === "super_admin" && params.target.status === "active";
  const targetRemainsActiveSuperAdmin =
    params.nextRole === "super_admin" && params.nextStatus === "active";

  if (
    targetWasActiveSuperAdmin &&
    !targetRemainsActiveSuperAdmin &&
    params.activeSuperAdminCount <= 1
  ) {
    throw new AuthorizationError(
      "LAST_SUPER_ADMIN_PROTECTED",
      "Cannot demote or disable the final active Super Admin account.",
      409,
    );
  }
}
