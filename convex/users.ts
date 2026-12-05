import {
  componentsGeneric,
  type DataModelFromSchemaDefinition,
  type GenericMutationCtx,
  type GenericQueryCtx,
  type MutationBuilder,
  type QueryBuilder,
  internalMutationGeneric,
  mutationGeneric,
  queryGeneric,
} from "convex/server";
import { ConvexError, v, type GenericId } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import type { ComponentApi as AuthComponentApi } from "@convex-dev/auth/_generated/component";
import type { ComponentApi as PasswordComponentApi } from "@convex-dev/auth/components/password/_generated/component";
import { DEFAULT_MIN_PASSWORD_LENGTH } from "@convex-dev/auth/methods/email-password";
import {
  ROLE_PERMISSIONS,
  assertAuthorizedUser,
  assertValidUserMutation,
  normalizeAuthEmail,
  type AuthUserContext,
  type Permission,
  type UserRole,
  type UserStatus,
} from "../src/features/auth/rbac.js";
import type schema from "./schema.js";

type AppDataModel = DataModelFromSchemaDefinition<typeof schema>;
type AppQueryCtx = GenericQueryCtx<AppDataModel>;
type AppMutationCtx = GenericMutationCtx<AppDataModel>;

const query = queryGeneric as QueryBuilder<AppDataModel, "public">;
const mutation = mutationGeneric as MutationBuilder<AppDataModel, "public">;
const internalMutation = internalMutationGeneric as MutationBuilder<AppDataModel, "internal">;

const components = componentsGeneric() as unknown as {
  auth: AuthComponentApi;
  authPassword: PasswordComponentApi;
};

export const authComponent = components.auth;
export const passwordComponent = components.authPassword;

const RoleValidator = v.union(
  v.literal("super_admin"),
  v.literal("admin"),
  v.literal("checkin_staff"),
);

const StatusValidator = v.union(v.literal("active"), v.literal("disabled"));

export interface StaffAuthProfile {
  email: string;
  name: string;
  role: UserRole;
  status: UserStatus;
}

function toAuthUserContext(doc: {
  _id: GenericId<"users">;
  email: string;
  name: string;
  role: UserRole;
  status: UserStatus;
}): AuthUserContext {
  return {
    id: doc._id,
    email: doc.email,
    name: doc.name,
    role: doc.role,
    status: doc.status,
  };
}

/**
 * Resolves the authenticated caller from Convex Auth's session store and enforces
 * live DB `status === "active"` plus `requiredPermission` on every backend entrypoint.
 */
export async function requireAuthorizedUser(
  ctx: AppQueryCtx | AppMutationCtx,
  requiredPermission: Permission,
) {
  const userId = await getAuthUserId<"users">(ctx, authComponent);
  if (userId === null) {
    assertAuthorizedUser(null, requiredPermission);
    throw new Error("Unreachable");
  }
  const user = await ctx.db.get("users", userId);
  if (user === null) {
    assertAuthorizedUser(null, requiredPermission);
    throw new Error("Unreachable");
  }
  assertAuthorizedUser(toAuthUserContext(user), requiredPermission);
  return { userId, user };
}

async function writeAuditLog(
  ctx: AppMutationCtx,
  entry: {
    actor_user_id?: GenericId<"users">;
    actor_role?: string;
    action: string;
    target_type: string;
    target_id: string;
    metadata?: Record<string, string>;
  },
) {
  await ctx.db.insert("audit_logs", {
    ...entry,
    created_at: Date.now(),
  });
}

export async function revokeAllUserSessions(ctx: AppMutationCtx, userId: GenericId<"users">) {
  const sessions = await ctx.runQuery(authComponent.public.listSessions, { userId });
  if (sessions.length > 0) {
    await ctx.runMutation(authComponent.public.revokeSessions, {
      sessionIds: sessions.map((session) => session.sessionId),
    });
  }
}

export const createAuthUser = internalMutation({
  args: {
    method: v.object({
      name: v.string(),
      profile: v.object({
        email: v.string(),
        name: v.string(),
        role: RoleValidator,
        status: StatusValidator,
      }),
    }),
  },
  returns: v.id("users"),
  handler: async (ctx, { method }) => {
    const normalizedEmail = normalizeAuthEmail(method.profile.email);
    if (normalizedEmail === null) {
      throw new ConvexError({ code: "INVALID_EMAIL", message: "Valid email is required." });
    }
    const existing = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", normalizedEmail))
      .unique();
    if (existing !== null) {
      throw new ConvexError({ code: "EMAIL_TAKEN", message: "Staff account already exists." });
    }
    const now = Date.now();
    return await ctx.db.insert("users", {
      auth_subject: `${method.name}:${normalizedEmail}`,
      email: normalizedEmail,
      name: method.profile.name.trim(),
      role: method.profile.role,
      status: method.profile.status,
      created_at: now,
      updated_at: now,
    });
  },
});

export const onStaffSignIn = internalMutation({
  args: {
    method: v.object({
      name: v.string(),
      profile: v.any(),
    }),
    userId: v.id("users"),
  },
  returns: v.null(),
  handler: async (ctx, { method, userId }) => {
    const user = await ctx.db.get("users", userId);
    if (user === null || user.status !== "active") {
      throw new ConvexError({
        code: "ACCOUNT_DISABLED",
        message: "This staff account is disabled.",
      });
    }
    const now = Date.now();
    await ctx.db.patch("users", userId, {
      last_signed_in_at: now,
      updated_at: now,
    });
    await writeAuditLog(ctx, {
      actor_user_id: user._id,
      actor_role: user.role,
      action: "auth.sign_in",
      target_type: "user",
      target_id: user._id,
      metadata: { method: method.name },
    });
    return null;
  },
});

export const getSetupStatus = query({
  args: {},
  returns: v.object({ needsBootstrap: v.boolean() }),
  handler: async (ctx) => {
    const firstUser = await ctx.db.query("users").first();
    return { needsBootstrap: firstUser === null };
  },
});

export const getCurrentUser = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      _id: v.id("users"),
      email: v.string(),
      name: v.string(),
      role: RoleValidator,
      status: StatusValidator,
      permissions: v.array(v.string()),
    }),
  ),
  handler: async (ctx) => {
    const userId = await getAuthUserId<"users">(ctx, authComponent);
    if (userId === null) {
      return null;
    }
    const user = await ctx.db.get("users", userId);
    if (user === null) {
      return null;
    }
    return {
      _id: user._id,
      email: user.email,
      name: user.name,
      role: user.role,
      status: user.status,
      permissions: user.status === "active" ? [...ROLE_PERMISSIONS[user.role]] : [],
    };
  },
});

export const listUsers = query({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("users"),
      email: v.string(),
      name: v.string(),
      role: RoleValidator,
      status: StatusValidator,
      last_signed_in_at: v.optional(v.number()),
      created_at: v.number(),
    }),
  ),
  handler: async (ctx) => {
    await requireAuthorizedUser(ctx, "users:manage");
    const docs = await ctx.db.query("users").order("desc").collect();
    return docs.map((doc) => ({
      _id: doc._id,
      email: doc.email,
      name: doc.name,
      role: doc.role,
      status: doc.status,
      last_signed_in_at: doc.last_signed_in_at,
      created_at: doc.created_at,
    }));
  },
});

export const listRecentAuditLogs = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requireAuthorizedUser(ctx, "audit:read");
    const bounded = Math.min(Math.max(args.limit ?? 50, 1), 200);
    return await ctx.db
      .query("audit_logs")
      .withIndex("by_created_at")
      .order("desc")
      .take(bounded);
  },
});

export const provisionStaffUser = mutation({
  args: {
    email: v.string(),
    name: v.string(),
    role: RoleValidator,
    password: v.string(),
  },
  returns: v.object({ userId: v.id("users") }),
  handler: async (ctx, args) => {
    const { user: actor } = await requireAuthorizedUser(ctx, "users:manage");

    const normalizedEmail = normalizeAuthEmail(args.email);
    if (normalizedEmail === null) {
      throw new ConvexError({ code: "INVALID_EMAIL", message: "Provide a valid staff email." });
    }
    const trimmedName = args.name.trim();
    if (trimmedName.length === 0) {
      throw new ConvexError({ code: "INVALID_NAME", message: "Staff name is required." });
    }

    const existing = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", normalizedEmail))
      .unique();
    if (existing !== null) {
      throw new ConvexError({
        code: "EMAIL_TAKEN",
        message: "A staff account with this email already exists.",
      });
    }

    const now = Date.now();
    const userId = await ctx.db.insert("users", {
      auth_subject: `staffEmailPassword:${normalizedEmail}`,
      email: normalizedEmail,
      name: trimmedName,
      role: args.role,
      status: "active",
      invited_by: actor._id,
      created_at: now,
      updated_at: now,
    });

    const passwordResult = await ctx.runMutation(
      passwordComponent.public._internal_dangerous_setPassword,
      {
        userId,
        password: args.password,
        minimumLength: DEFAULT_MIN_PASSWORD_LENGTH,
      },
    );

    if (!passwordResult.success) {
      // Throw inside the mutation so the newly inserted user record rolls back atomically.
      throw new ConvexError({
        code: "INVALID_PASSWORD",
        detail: passwordResult.userError,
      });
    }

    await writeAuditLog(ctx, {
      actor_user_id: actor._id,
      actor_role: actor.role,
      action: "user.provisioned",
      target_type: "user",
      target_id: userId,
      metadata: {
        email: normalizedEmail,
        role: args.role,
      },
    });

    return { userId };
  },
});

export const updateStaffUserAccess = mutation({
  args: {
    targetUserId: v.id("users"),
    role: RoleValidator,
    status: StatusValidator,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { user: actor } = await requireAuthorizedUser(ctx, "users:manage");
    const target = await ctx.db.get("users", args.targetUserId);
    if (target === null) {
      throw new ConvexError({ code: "USER_NOT_FOUND", message: "Target user not found." });
    }

    const activeSuperAdmins = await ctx.db
      .query("users")
      .withIndex("by_role_status", (q) => q.eq("role", "super_admin").eq("status", "active"))
      .collect();

    assertValidUserMutation({
      actor: toAuthUserContext(actor),
      target: toAuthUserContext(target),
      nextRole: args.role,
      nextStatus: args.status,
      activeSuperAdminCount: activeSuperAdmins.length,
    });

    await ctx.db.patch("users", target._id, {
      role: args.role,
      status: args.status,
      updated_at: Date.now(),
    });

    // Revoke active sessions immediately on disablement so tokens stop working at once.
    if (args.status === "disabled") {
      await revokeAllUserSessions(ctx, target._id);
    }

    await writeAuditLog(ctx, {
      actor_user_id: actor._id,
      actor_role: actor.role,
      action: "user.access_updated",
      target_type: "user",
      target_id: target._id,
      metadata: {
        previous_role: target.role,
        next_role: args.role,
        previous_status: target.status,
        next_status: args.status,
      },
    });

    return null;
  },
});

export const seedSuperAdmin = internalMutation({
  args: {
    email: v.string(),
    name: v.string(),
    password: v.string(),
  },
  returns: v.object({ userId: v.id("users") }),
  handler: async (ctx, args) => {
    const existing = await ctx.db.query("users").first();
    if (existing !== null) {
      throw new ConvexError({
        code: "BOOTSTRAP_NOT_ALLOWED",
        message: "Users already exist; seedSuperAdmin can only initialize an empty workspace.",
      });
    }
    const normalizedEmail = normalizeAuthEmail(args.email);
    if (normalizedEmail === null) {
      throw new ConvexError({ code: "INVALID_EMAIL", message: "Valid email is required." });
    }
    const trimmedName = args.name.trim();
    if (trimmedName.length === 0) {
      throw new ConvexError({ code: "INVALID_NAME", message: "Name is required." });
    }

    const now = Date.now();
    const userId = await ctx.db.insert("users", {
      auth_subject: `staffEmailPassword:${normalizedEmail}`,
      email: normalizedEmail,
      name: trimmedName,
      role: "super_admin",
      status: "active",
      created_at: now,
      updated_at: now,
    });

    const passwordResult = await ctx.runMutation(
      passwordComponent.public._internal_dangerous_setPassword,
      {
        userId,
        password: args.password,
        minimumLength: DEFAULT_MIN_PASSWORD_LENGTH,
      },
    );

    if (!passwordResult.success) {
      throw new ConvexError({
        code: "INVALID_PASSWORD",
        detail: passwordResult.userError,
      });
    }

    await writeAuditLog(ctx, {
      actor_user_id: userId,
      actor_role: "super_admin",
      action: "auth.bootstrap_super_admin",
      target_type: "user",
      target_id: userId,
      metadata: { source: "cli_seed", email: normalizedEmail },
    });

    return { userId };
  },
});

/**
 * Operator-only break-glass password reset invoked via Convex CLI/Dashboard
 * before Phase 4 email recovery (Resend) is available. Revokes all active sessions.
 */
export const resetStaffPassword = internalMutation({
  args: {
    email: v.string(),
    newPassword: v.string(),
  },
  returns: v.object({ userId: v.id("users") }),
  handler: async (ctx, args) => {
    const normalizedEmail = normalizeAuthEmail(args.email);
    if (normalizedEmail === null) {
      throw new ConvexError({ code: "INVALID_EMAIL", message: "Valid email is required." });
    }

    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", normalizedEmail))
      .unique();
    if (user === null) {
      throw new ConvexError({ code: "USER_NOT_FOUND", message: "Staff account not found." });
    }

    if (args.newPassword.trim() !== args.newPassword) {
      throw new ConvexError({
        code: "INVALID_PASSWORD",
        message: "Password must not start or end with whitespace.",
      });
    }
    if (args.newPassword.length < DEFAULT_MIN_PASSWORD_LENGTH) {
      throw new ConvexError({
        code: "INVALID_PASSWORD",
        message: `Password must be at least ${DEFAULT_MIN_PASSWORD_LENGTH} characters long.`,
      });
    }
    if (args.newPassword.length > 128) {
      throw new ConvexError({
        code: "INVALID_PASSWORD",
        message: "Password must be 128 characters or fewer.",
      });
    }

    const passwordResult = await ctx.runMutation(
      passwordComponent.public._internal_dangerous_setPassword,
      {
        userId: user._id,
        password: args.newPassword,
        minimumLength: DEFAULT_MIN_PASSWORD_LENGTH,
      },
    );
    if (!passwordResult.success) {
      throw new ConvexError({
        code: "INVALID_PASSWORD",
        detail: passwordResult.userError,
      });
    }

    await revokeAllUserSessions(ctx, user._id);
    await ctx.db.patch("users", user._id, {
      updated_at: Date.now(),
    });

    await writeAuditLog(ctx, {
      actor_user_id: user._id,
      actor_role: user.role,
      action: "user.password_reset",
      target_type: "user",
      target_id: user._id,
      metadata: { source: "cli_reset", email: normalizedEmail },
    });

    return { userId: user._id };
  },
});
