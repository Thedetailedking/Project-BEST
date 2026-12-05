import {
  createFunctionHandle,
  makeFunctionReference,
  mutationGeneric,
  type DataModelFromSchemaDefinition,
  type MutationBuilder,
} from "convex/server";
import { ConvexError, v, type GenericId } from "convex/values";
import { setupConvexAuth } from "@convex-dev/auth/server";
import { DEFAULT_MIN_PASSWORD_LENGTH } from "@convex-dev/auth/methods/email-password";
import { normalizeAuthEmail } from "../src/features/auth/rbac.js";
import {
  hashResetToken,
  validateResetPassword,
} from "../src/features/email/passwordReset.js";
import type schema from "./schema.js";
import {
  authComponent,
  passwordComponent,
  revokeAllUserSessions,
  type StaffAuthProfile,
} from "./users.js";

type AppDataModel = DataModelFromSchemaDefinition<typeof schema>;
const mutation = mutationGeneric as MutationBuilder<AppDataModel, "public">;

const METHOD_NAME = "staffEmailPassword" as const;
const PASSWORD_COMPONENT_PATH = "authPassword";
const AUTH_TTL = {
  accessTokenTtlSeconds: 60,
  refreshInactivityTimeoutSeconds: 30 * 24 * 60 * 60,
  sessionMaxLifetimeSeconds: 30 * 24 * 60 * 60,
} as const;

const createAuthUserRef = makeFunctionReference<
  "mutation",
  { method: { name: string; profile: StaffAuthProfile } },
  GenericId<"users">
>("users:createAuthUser");

const onStaffSignInRef = makeFunctionReference<
  "mutation",
  { method: { name: string; profile: StaffAuthProfile }; userId: GenericId<"users"> },
  null
>("users:onStaffSignIn");

const auth = setupConvexAuth({
  component: authComponent,
  usersTable: "users",
  ...AUTH_TTL,
});

export const { signOut, refreshSession, isAuthenticated } = auth;

const vTokenBundle = v.object({
  accessToken: v.string(),
  refreshToken: v.string(),
  refreshTokenExpiresAt: v.number(),
  userId: v.string(),
});

const vSignInComplete = v.object({
  status: v.literal("complete"),
  tokens: vTokenBundle,
});

const signInErrorValidator = v.union(
  v.object({ error: v.literal("INVALID_CREDENTIALS") }),
  v.object({ error: v.literal("ACCOUNT_DISABLED") }),
  v.object({ error: v.literal("RATE_LIMITED"), retryAfterMs: v.number() }),
);

const bootstrapErrorValidator = v.union(
  v.object({ error: v.literal("BOOTSTRAP_NOT_ALLOWED") }),
  v.object({ error: v.literal("INVALID_EMAIL") }),
  v.object({ error: v.literal("INVALID_NAME") }),
  v.object({ error: v.literal("PASSWORD_TOO_SHORT"), minimumLength: v.number() }),
  v.object({ error: v.literal("PASSWORD_TOO_LONG"), maximumLength: v.number() }),
  v.object({ error: v.literal("PASSWORD_HAS_SURROUNDING_WHITESPACE") }),
  v.object({ error: v.literal("PASSWORD_TOO_COMMON") }),
);

/**
 * Authenticates an invited/bootstrapped staff user by email and password,
 * enforcing active status before minting a session via @convex-dev/auth.
 */
export const signInWithEmailPassword = mutation({
  args: {
    email: v.string(),
    password: v.string(),
  },
  returns: v.union(
    vSignInComplete,
    v.object({ status: v.literal("error"), userError: signInErrorValidator }),
  ),
  handler: async (ctx, args) => {
    const normalizedEmail = normalizeAuthEmail(args.email);
    if (normalizedEmail === null) {
      return {
        status: "error" as const,
        userError: { error: "INVALID_CREDENTIALS" as const },
      };
    }

    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", normalizedEmail))
      .unique();

    if (user === null) {
      return {
        status: "error" as const,
        userError: { error: "INVALID_CREDENTIALS" as const },
      };
    }

    const verification = await ctx.runMutation(
      passwordComponent.public.verifyPassword,
      {
        userId: user._id,
        password: args.password,
      },
    );

    if (!verification.success) {
      if (verification.userError.error === "RATE_LIMITED") {
        return {
          status: "error" as const,
          userError: verification.userError,
        };
      }
      return {
        status: "error" as const,
        userError: { error: "INVALID_CREDENTIALS" as const },
      };
    }

    if (user.status !== "active") {
      return {
        status: "error" as const,
        userError: { error: "ACCOUNT_DISABLED" as const },
      };
    }

    const onSignInHandle = await createFunctionHandle(onStaffSignInRef);
    const tokens = await ctx.runMutation(
      authComponent.public._internal_dangerous_signIn,
      {
        claims: {
          method: METHOD_NAME,
          profile: {
            email: user.email,
            name: user.name,
            role: user.role,
            status: user.status,
          },
        },
        componentPath: PASSWORD_COMPONENT_PATH,
        userId: user._id,
        onSignInHandle,
        ...AUTH_TTL,
      },
    );

    return { status: "complete" as const, tokens };
  },
});

/**
 * One-time bootstrap for the very first super_admin account when zero users exist.
 * Enforces INITIAL_SUPER_ADMIN_EMAIL when configured in deployment env vars.
 */
export const bootstrapFirstSuperAdmin = mutation({
  args: {
    email: v.string(),
    name: v.string(),
    password: v.string(),
  },
  returns: v.union(
    vSignInComplete,
    v.object({ status: v.literal("error"), userError: bootstrapErrorValidator }),
  ),
  handler: async (ctx, args) => {
    const existingAnyUser = await ctx.db.query("users").first();
    if (existingAnyUser !== null) {
      return {
        status: "error" as const,
        userError: { error: "BOOTSTRAP_NOT_ALLOWED" as const },
      };
    }

    const normalizedEmail = normalizeAuthEmail(args.email);
    if (normalizedEmail === null) {
      return {
        status: "error" as const,
        userError: { error: "INVALID_EMAIL" as const },
      };
    }

    const configuredBootstrapEmail = process.env.INITIAL_SUPER_ADMIN_EMAIL;
    if (configuredBootstrapEmail && configuredBootstrapEmail.trim().length > 0) {
      const expected = normalizeAuthEmail(configuredBootstrapEmail);
      if (expected === null || normalizedEmail !== expected) {
        return {
          status: "error" as const,
          userError: { error: "BOOTSTRAP_NOT_ALLOWED" as const },
        };
      }
    }

    const trimmedName = args.name.trim();
    if (trimmedName.length === 0) {
      return {
        status: "error" as const,
        userError: { error: "INVALID_NAME" as const },
      };
    }

    if (args.password.trim() !== args.password) {
      return {
        status: "error" as const,
        userError: { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" as const },
      };
    }
    if (args.password.length < DEFAULT_MIN_PASSWORD_LENGTH) {
      return {
        status: "error" as const,
        userError: {
          error: "PASSWORD_TOO_SHORT" as const,
          minimumLength: DEFAULT_MIN_PASSWORD_LENGTH,
        },
      };
    }
    if (args.password.length > 128) {
      return {
        status: "error" as const,
        userError: { error: "PASSWORD_TOO_LONG" as const, maximumLength: 128 },
      };
    }

    const [createUserHandle, onSignInHandle] = await Promise.all([
      createFunctionHandle(createAuthUserRef),
      createFunctionHandle(onStaffSignInRef),
    ]);

    const tokens = await ctx.runMutation(
      authComponent.public._internal_dangerous_signUp,
      {
        claims: {
          method: METHOD_NAME,
          profile: {
            email: normalizedEmail,
            name: trimmedName,
            role: "super_admin",
            status: "active",
          },
        },
        componentPath: PASSWORD_COMPONENT_PATH,
        createUserHandle,
        onSignInHandle,
        ...AUTH_TTL,
      },
    );

    const passwordResult = await ctx.runMutation(
      passwordComponent.public._internal_dangerous_setPassword,
      {
        userId: tokens.userId,
        password: args.password,
        minimumLength: DEFAULT_MIN_PASSWORD_LENGTH,
      },
    );

    if (!passwordResult.success) {
      // Throw inside the transaction so the created user and session roll back atomically.
      throw new ConvexError({
        code: "BOOTSTRAP_PASSWORD_REJECTED",
        userError: passwordResult.userError,
      });
    }

    await ctx.db.insert("audit_logs", {
      actor_user_id: tokens.userId as GenericId<"users">,
      actor_role: "super_admin",
      action: "auth.bootstrap_super_admin",
      target_type: "user",
      target_id: tokens.userId,
      metadata: { source: "web_bootstrap", email: normalizedEmail },
      created_at: Date.now(),
    });

    return { status: "complete" as const, tokens };
  },
});

const resetPasswordErrorValidator = v.union(
  v.object({ error: v.literal("RESET_TOKEN_INVALID_OR_EXPIRED") }),
  v.object({ error: v.literal("ACCOUNT_DISABLED") }),
  v.object({ error: v.literal("PASSWORD_TOO_SHORT"), minimumLength: v.number() }),
  v.object({ error: v.literal("PASSWORD_TOO_LONG"), maximumLength: v.number() }),
  v.object({ error: v.literal("PASSWORD_HAS_SURROUNDING_WHITESPACE") }),
  v.object({ error: v.literal("PASSWORD_TOO_COMMON") }),
);

/**
 * Completes a staff self-service password reset using a single-use 10-minute
 * SHA-256 token, revoking all active sessions immediately upon completion.
 */
export const completePasswordReset = mutation({
  args: {
    token: v.string(),
    newPassword: v.string(),
  },
  returns: v.union(
    v.object({ status: v.literal("complete") }),
    v.object({ status: v.literal("error"), userError: resetPasswordErrorValidator }),
  ),
  handler: async (ctx, args) => {
    const trimmedToken = args.token.trim();
    if (trimmedToken.length === 0) {
      return {
        status: "error" as const,
        userError: { error: "RESET_TOKEN_INVALID_OR_EXPIRED" as const },
      };
    }

    const passwordValidation = validateResetPassword(args.newPassword);
    if (!passwordValidation.valid) {
      if (passwordValidation.error.code === "PASSWORD_TOO_SHORT") {
        return {
          status: "error" as const,
          userError: {
            error: "PASSWORD_TOO_SHORT" as const,
            minimumLength: DEFAULT_MIN_PASSWORD_LENGTH,
          },
        };
      }
      if (passwordValidation.error.code === "PASSWORD_TOO_LONG") {
        return {
          status: "error" as const,
          userError: { error: "PASSWORD_TOO_LONG" as const, maximumLength: 128 },
        };
      }
      return {
        status: "error" as const,
        userError: { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" as const },
      };
    }

    const now = Date.now();
    const tokenHash = await hashResetToken(trimmedToken);
    const resetDoc = await ctx.db
      .query("password_reset_tokens")
      .withIndex("by_token_hash", (q) => q.eq("token_hash", tokenHash))
      .unique();

    if (resetDoc === null || resetDoc.used_at !== undefined || resetDoc.expires_at <= now) {
      return {
        status: "error" as const,
        userError: { error: "RESET_TOKEN_INVALID_OR_EXPIRED" as const },
      };
    }

    const user = await ctx.db.get("users", resetDoc.user_id);
    if (user === null) {
      return {
        status: "error" as const,
        userError: { error: "RESET_TOKEN_INVALID_OR_EXPIRED" as const },
      };
    }
    if (user.status !== "active") {
      return {
        status: "error" as const,
        userError: { error: "ACCOUNT_DISABLED" as const },
      };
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
      return {
        status: "error" as const,
        userError: passwordResult.userError,
      };
    }

    await ctx.db.patch("password_reset_tokens", resetDoc._id, {
      used_at: now,
    });
    await revokeAllUserSessions(ctx, user._id);
    await ctx.db.patch("users", user._id, {
      updated_at: now,
    });

    await ctx.db.insert("audit_logs", {
      actor_user_id: user._id,
      actor_role: user.role,
      action: "auth.password_reset_completed",
      target_type: "user",
      target_id: user._id,
      metadata: {
        source: "email_recovery",
        email: user.email,
      },
      created_at: now,
    });

    return { status: "complete" as const };
  },
});
