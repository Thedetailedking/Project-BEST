import { makeFunctionReference, type FunctionReference } from "convex/server";
import { convexTest } from "convex-test";
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { registerPassword } from "@convex-dev/auth/components/password/test";
import { afterEach, describe, expect, it } from "vitest";
import schema from "../convex/schema.js";
import * as authModule from "../convex/auth.js";
import * as syncModule from "../convex/sync.js";
import * as usersModule from "../convex/users.js";
import { authUsersApi } from "../src/features/auth/convexRef.js";

function createAuthTestConvex() {
  const modules = {
    "./_generated/api.ts": async () => ({}),
    "./auth.ts": async () => authModule,
    "./sync.ts": async () => syncModule,
    "./users.ts": async () => usersModule,
  };
  const t = convexTest(schema, modules);
  registerCore(t, "auth");
  registerPassword(t, "authPassword");
  return t;
}

const ORIGINAL_BOOTSTRAP_ENV = process.env.INITIAL_SUPER_ADMIN_EMAIL;
const ORIGINAL_CLOUD_URL = process.env.CONVEX_CLOUD_URL;

afterEach(() => {
  if (ORIGINAL_BOOTSTRAP_ENV === undefined) {
    delete process.env.INITIAL_SUPER_ADMIN_EMAIL;
  } else {
    process.env.INITIAL_SUPER_ADMIN_EMAIL = ORIGINAL_BOOTSTRAP_ENV;
  }
  if (ORIGINAL_CLOUD_URL === undefined) {
    delete process.env.CONVEX_CLOUD_URL;
  } else {
    process.env.CONVEX_CLOUD_URL = ORIGINAL_CLOUD_URL;
  }
});

describe("Convex Auth v2 & server-side RBAC integration", () => {
  it("bootstraps first super_admin, blocks repeat bootstrap, enforces RBAC, and revokes disabled staff immediately", async () => {
    const t = createAuthTestConvex();
    process.env.CONVEX_CLOUD_URL = "https://some-deployment.convex.cloud";
    process.env.INITIAL_SUPER_ADMIN_EMAIL = "founder@best.org";

    expect(await t.query(authUsersApi.users.getSetupStatus, {})).toEqual({
      needsBootstrap: true,
    });

    // Rejects unauthorized email when INITIAL_SUPER_ADMIN_EMAIL is configured.
    const rejectedBootstrap = await t.mutation(
      authUsersApi.auth.bootstrapFirstSuperAdmin,
      {
        email: "attacker@best.org",
        name: "Attacker",
        password: "StrongPassword!2026",
      },
    );
    expect(rejectedBootstrap).toEqual({
      status: "error",
      userError: { error: "BOOTSTRAP_NOT_ALLOWED" },
    });

    // Bootstraps matching initial super_admin and mints session tokens.
    const bootstrapResult = await t.mutation(
      authUsersApi.auth.bootstrapFirstSuperAdmin,
      {
        email: "Founder@Best.org",
        name: "B.E.S.T Lead",
        password: "StrongPassword!2026",
      },
    );
    expect(bootstrapResult.status).toBe("complete");
    if (bootstrapResult.status !== "complete") {
      throw new Error("Expected bootstrap to succeed");
    }

    expect(await t.query(authUsersApi.users.getSetupStatus, {})).toEqual({
      needsBootstrap: false,
    });

    // Repeat bootstrap must fail once any user exists.
    const secondBootstrap = await t.mutation(
      authUsersApi.auth.bootstrapFirstSuperAdmin,
      {
        email: "founder@best.org",
        name: "Second",
        password: "StrongPassword!2026",
      },
    );
    expect(secondBootstrap).toEqual({
      status: "error",
      userError: { error: "BOOTSTRAP_NOT_ALLOWED" },
    });

    const superClient = t.withIdentity(sessionIdentity(bootstrapResult.tokens));
    const currentSuper = await superClient.query(authUsersApi.users.getCurrentUser, {});
    expect(currentSuper?.role).toBe("super_admin");
    expect(currentSuper?.status).toBe("active");
    expect(currentSuper?.permissions).toContain("users:manage");

    // Super Admin provisions an admin and a checkin_staff member.
    const adminCreated = await superClient.mutation(
      authUsersApi.users.provisionStaffUser,
      {
        email: "ops@best.org",
        name: "Ops Manager",
        role: "admin",
        password: "OpsPassword!2026",
      },
    );
    const staffCreated = await superClient.mutation(
      authUsersApi.users.provisionStaffUser,
      {
        email: "gate@best.org",
        name: "Gate Staff",
        role: "checkin_staff",
        password: "GatePassword!2026",
      },
    );
    expect(adminCreated.userId).toBeDefined();
    expect(staffCreated.userId).toBeDefined();

    // Non-enumerating sign-in error for unknown email or wrong password.
    expect(
      await t.mutation(authUsersApi.auth.signInWithEmailPassword, {
        email: "unknown@best.org",
        password: "GatePassword!2026",
      }),
    ).toEqual({
      status: "error",
      userError: { error: "INVALID_CREDENTIALS" },
    });
    expect(
      await t.mutation(authUsersApi.auth.signInWithEmailPassword, {
        email: "gate@best.org",
        password: "WrongPassword!2026",
      }),
    ).toEqual({
      status: "error",
      userError: { error: "INVALID_CREDENTIALS" },
    });

    // Staff signs in cleanly and gets restricted permissions.
    const staffSignIn = await t.mutation(authUsersApi.auth.signInWithEmailPassword, {
      email: "gate@best.org",
      password: "GatePassword!2026",
    });
    expect(staffSignIn.status).toBe("complete");
    if (staffSignIn.status !== "complete") {
      throw new Error("Expected staff sign-in to succeed");
    }

    const staffClient = t.withIdentity(sessionIdentity(staffSignIn.tokens));
    expect(await staffClient.query(authUsersApi.auth.isAuthenticated, {})).toBe(true);
    await expect(
      staffClient.query(authUsersApi.users.listUsers, {}),
    ).rejects.toThrow(/does not have permission "users:manage"/);
    await expect(
      staffClient.query(authUsersApi.users.listRecentAuditLogs, {}),
    ).rejects.toThrow(/does not have permission "audit:read"/);

    // Last active super_admin cannot be demoted or disabled.
    await expect(
      superClient.mutation(authUsersApi.users.updateStaffUserAccess, {
        targetUserId: bootstrapResult.tokens.userId as never,
        role: "admin",
        status: "active",
      }),
    ).rejects.toThrow(/final active Super Admin/i);

    // Super Admin disables gate staff -> existing session immediately becomes unauthenticated.
    await superClient.mutation(authUsersApi.users.updateStaffUserAccess, {
      targetUserId: staffCreated.userId,
      role: "checkin_staff",
      status: "disabled",
    });

    expect(await staffClient.query(authUsersApi.auth.isAuthenticated, {})).toBe(false);
    expect(await staffClient.query(authUsersApi.users.getCurrentUser, {})).toBeNull();

    // Disabled staff cannot sign back in.
    expect(
      await t.mutation(authUsersApi.auth.signInWithEmailPassword, {
        email: "gate@best.org",
        password: "GatePassword!2026",
      }),
    ).toEqual({
      status: "error",
      userError: { error: "ACCOUNT_DISABLED" },
    });

    // Audit trail captures bootstrap, sign-in, provisioning, and access revocation.
    const auditLogs = await superClient.query(authUsersApi.users.listRecentAuditLogs, {
      limit: 10,
    });
    const actions = auditLogs.map((entry) => entry.action);
    expect(actions).toContain("auth.bootstrap_super_admin");
    expect(actions).toContain("auth.sign_in");
    expect(actions).toContain("user.provisioned");
    expect(actions).toContain("user.access_updated");

    // Super Admin can list all provisioned users, while Admin cannot manage users.
    const allUsers = await superClient.query(authUsersApi.users.listUsers, {});
    expect(allUsers).toHaveLength(3);

    const adminSignIn = await t.mutation(authUsersApi.auth.signInWithEmailPassword, {
      email: "ops@best.org",
      password: "OpsPassword!2026",
    });
    if (adminSignIn.status !== "complete") {
      throw new Error("Expected admin sign-in to succeed");
    }
    const adminClient = t.withIdentity(sessionIdentity(adminSignIn.tokens));
    await expect(
      adminClient.mutation(authUsersApi.users.provisionStaffUser, {
        email: "extra@best.org",
        name: "Unauthorized",
        role: "checkin_staff",
        password: "ExtraPassword!2026",
      }),
    ).rejects.toThrow(/does not have permission "users:manage"/);
  });

  it("supports CLI seedSuperAdmin only when workspace has zero users", async () => {
    const t = createAuthTestConvex();
    process.env.CONVEX_CLOUD_URL = "https://some-deployment.convex.cloud";

    const seedSuperAdminRef = makeFunctionReference<
      "mutation",
      { email: string; name: string; password: string },
      { userId: string }
    >("users:seedSuperAdmin") as unknown as FunctionReference<
      "mutation",
      "public",
      { email: string; name: string; password: string },
      { userId: string }
    >;

    const seeded = await t.mutation(seedSuperAdminRef, {
      email: "cli-lead@best.org",
      name: "CLI Founder",
      password: "SeedPassword!2026",
    });
    expect(seeded.userId).toBeDefined();

    // Repeat seed fails once any user exists.
    await expect(
      t.mutation(seedSuperAdminRef, {
        email: "another@best.org",
        name: "Duplicate",
        password: "SeedPassword!2026",
      }),
    ).rejects.toThrow(/Users already exist/i);

    // Seeded super_admin can sign in immediately.
    const signIn = await t.mutation(authUsersApi.auth.signInWithEmailPassword, {
      email: "cli-lead@best.org",
      password: "SeedPassword!2026",
    });
    expect(signIn.status).toBe("complete");
  });

  it("resets staff password via internal resetStaffPassword, revokes prior sessions, and logs audit entry", async () => {
    const t = createAuthTestConvex();
    process.env.CONVEX_CLOUD_URL = "https://some-deployment.convex.cloud";

    const seedSuperAdminRef = makeFunctionReference<
      "mutation",
      { email: string; name: string; password: string },
      { userId: string }
    >("users:seedSuperAdmin") as unknown as FunctionReference<
      "mutation",
      "public",
      { email: string; name: string; password: string },
      { userId: string }
    >;

    const resetStaffPasswordRef = makeFunctionReference<
      "mutation",
      { email: string; newPassword: string },
      { userId: string }
    >("users:resetStaffPassword") as unknown as FunctionReference<
      "mutation",
      "public",
      { email: string; newPassword: string },
      { userId: string }
    >;

    await t.mutation(seedSuperAdminRef, {
      email: "cli-lead@best.org",
      name: "CLI Founder",
      password: "OldPassword!2026",
    });

    const firstSignIn = await t.mutation(authUsersApi.auth.signInWithEmailPassword, {
      email: "cli-lead@best.org",
      password: "OldPassword!2026",
    });
    if (firstSignIn.status !== "complete") {
      throw new Error("Expected initial sign-in to succeed");
    }
    const oldSessionClient = t.withIdentity(sessionIdentity(firstSignIn.tokens));
    expect(await oldSessionClient.query(authUsersApi.auth.isAuthenticated, {})).toBe(true);

    // Rejects unknown email and weak/whitespace passwords cleanly.
    await expect(
      t.mutation(resetStaffPasswordRef, {
        email: "missing@best.org",
        newPassword: "NewStrongPassword!2026",
      }),
    ).rejects.toThrow(/Staff account not found/i);

    await expect(
      t.mutation(resetStaffPasswordRef, {
        email: "cli-lead@best.org",
        newPassword: "short",
      }),
    ).rejects.toThrow(/at least 10 characters/i);

    // Valid reset updates credentials, revokes prior sessions, and records audit entry.
    await t.mutation(resetStaffPasswordRef, {
      email: "CLI-Lead@Best.org",
      newPassword: "NewStrongPassword!2026",
    });

    expect(await oldSessionClient.query(authUsersApi.auth.isAuthenticated, {})).toBe(false);

    expect(
      await t.mutation(authUsersApi.auth.signInWithEmailPassword, {
        email: "cli-lead@best.org",
        password: "OldPassword!2026",
      }),
    ).toEqual({
      status: "error",
      userError: { error: "INVALID_CREDENTIALS" },
    });

    const newSignIn = await t.mutation(authUsersApi.auth.signInWithEmailPassword, {
      email: "cli-lead@best.org",
      password: "NewStrongPassword!2026",
    });
    expect(newSignIn.status).toBe("complete");
    if (newSignIn.status !== "complete") {
      throw new Error("Expected post-reset sign-in to succeed");
    }

    const freshClient = t.withIdentity(sessionIdentity(newSignIn.tokens));
    const logs = await freshClient.query(authUsersApi.users.listRecentAuditLogs, { limit: 10 });
    expect(logs.map((entry) => entry.action)).toContain("user.password_reset");
  });
});
