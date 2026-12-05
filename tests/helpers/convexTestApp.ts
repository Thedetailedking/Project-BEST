import { convexTest } from "convex-test";
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { registerPassword } from "@convex-dev/auth/components/password/test";
import schema from "../../convex/schema.js";
import * as authModule from "../../convex/auth.js";
import * as participantsModule from "../../convex/participants.js";
import * as syncModule from "../../convex/sync.js";
import * as usersModule from "../../convex/users.js";
import { authUsersApi } from "../../src/features/auth/convexRef.js";
import type { UserRole } from "../../src/features/auth/rbac.js";

const convexModules = {
  "./_generated/api.ts": async () => ({}),
  "./auth.ts": async () => authModule,
  "./participants.ts": async () => participantsModule,
  "./sync.ts": async () => syncModule,
  "./users.ts": async () => usersModule,
};

export function createTestConvex() {
  const t = convexTest(schema, convexModules);
  registerCore(t, "auth");
  registerPassword(t, "authPassword");
  return t;
}

export async function createAuthenticatedTestClient(
  t: ReturnType<typeof createTestConvex>,
  role: UserRole,
) {
  process.env.CONVEX_CLOUD_URL = "https://some-deployment.convex.cloud";

  const bootstrapEmail = "bootstrap-admin@best.org";
  const bootstrapPassword = "SuperStrongPassword!2026";

  const setupStatus = await t.query(authUsersApi.users.getSetupStatus, {});
  let superTokens: { accessToken: string };

  if (setupStatus.needsBootstrap) {
    const previousAllow = process.env.INITIAL_SUPER_ADMIN_EMAIL;
    process.env.INITIAL_SUPER_ADMIN_EMAIL = bootstrapEmail;
    try {
      const boot = await t.mutation(authUsersApi.auth.bootstrapFirstSuperAdmin, {
        email: bootstrapEmail,
        name: "Bootstrap Super Admin",
        password: bootstrapPassword,
      });
      if (boot.status !== "complete") {
        throw new Error(`Failed to bootstrap super_admin: ${boot.userError.error}`);
      }
      superTokens = boot.tokens;
    } finally {
      if (previousAllow === undefined) {
        delete process.env.INITIAL_SUPER_ADMIN_EMAIL;
      } else {
        process.env.INITIAL_SUPER_ADMIN_EMAIL = previousAllow;
      }
    }
  } else {
    const signInSuper = await t.mutation(authUsersApi.auth.signInWithEmailPassword, {
      email: bootstrapEmail,
      password: bootstrapPassword,
    });
    if (signInSuper.status !== "complete") {
      throw new Error("Failed to sign in bootstrap super_admin");
    }
    superTokens = signInSuper.tokens;
  }

  const superClient = t.withIdentity(sessionIdentity(superTokens));
  if (role === "super_admin") {
    return superClient;
  }

  const email = `${role}@best.org`;
  const password = `TestPassword!${role}`;
  await superClient.mutation(authUsersApi.users.provisionStaffUser, {
    email,
    name: `Test ${role}`,
    role,
    password,
  });

  const signIn = await t.mutation(authUsersApi.auth.signInWithEmailPassword, {
    email,
    password,
  });
  if (signIn.status !== "complete") {
    throw new Error(`Failed to sign in ${role}`);
  }
  return t.withIdentity(sessionIdentity(signIn.tokens));
}
