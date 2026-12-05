import { createHmac, randomBytes } from "node:crypto";
import { makeFunctionReference, type FunctionReference } from "convex/server";
import { convexTest } from "convex-test";
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { registerPassword } from "@convex-dev/auth/components/password/test";
import { afterEach, describe, expect, it, vi } from "vitest";
import schema from "../convex/schema.js";
import * as authModule from "../convex/auth.js";
import * as emailModule from "../convex/email.js";
import * as emailMutationsModule from "../convex/emailMutations.js";
import * as participantsModule from "../convex/participants.js";
import * as syncModule from "../convex/sync.js";
import * as usersModule from "../convex/users.js";
import { authUsersApi } from "../src/features/auth/convexRef.js";
import { emailApi } from "../src/features/email/convexRef.js";
import { generateResetTokenPair } from "../src/features/email/passwordReset.js";

function createEmailTestConvex() {
  const modules = {
    "./_generated/api.ts": async () => ({}),
    "./auth.ts": async () => authModule,
    "./email.ts": async () => emailModule,
    "./emailMutations.ts": async () => emailMutationsModule,
    "./participants.ts": async () => participantsModule,
    "./sync.ts": async () => syncModule,
    "./users.ts": async () => usersModule,
  };
  const t = convexTest(schema, modules);
  registerCore(t, "auth");
  registerPassword(t, "authPassword");
  return t;
}

const ORIGINAL_WEBHOOK_SECRET = process.env.RESEND_WEBHOOK_SECRET;
const ORIGINAL_RESEND_KEY = process.env.RESEND_API_KEY;
const ORIGINAL_SITE_URL = process.env.SITE_URL;
const ORIGINAL_BOOTSTRAP_EMAIL = process.env.INITIAL_SUPER_ADMIN_EMAIL;
const ORIGINAL_CLOUD_URL = process.env.CONVEX_CLOUD_URL;

afterEach(() => {
  vi.restoreAllMocks();
  if (ORIGINAL_WEBHOOK_SECRET === undefined) delete process.env.RESEND_WEBHOOK_SECRET;
  else process.env.RESEND_WEBHOOK_SECRET = ORIGINAL_WEBHOOK_SECRET;
  if (ORIGINAL_RESEND_KEY === undefined) delete process.env.RESEND_API_KEY;
  else process.env.RESEND_API_KEY = ORIGINAL_RESEND_KEY;
  if (ORIGINAL_SITE_URL === undefined) delete process.env.SITE_URL;
  else process.env.SITE_URL = ORIGINAL_SITE_URL;
  if (ORIGINAL_BOOTSTRAP_EMAIL === undefined) delete process.env.INITIAL_SUPER_ADMIN_EMAIL;
  else process.env.INITIAL_SUPER_ADMIN_EMAIL = ORIGINAL_BOOTSTRAP_EMAIL;
  if (ORIGINAL_CLOUD_URL === undefined) delete process.env.CONVEX_CLOUD_URL;
  else process.env.CONVEX_CLOUD_URL = ORIGINAL_CLOUD_URL;
});

function signSvixPayload(params: {
  svixId: string;
  timestampSec: number;
  rawBody: string;
  keyBytes: Buffer;
}) {
  const signature = createHmac("sha256", params.keyBytes)
    .update(`${params.svixId}.${params.timestampSec}.${params.rawBody}`)
    .digest("base64");
  return `v1,${signature}`;
}

describe("Phase 4 Convex email suppressions, webhooks, RBAC, and password reset integration", () => {
  it("enforces campaigns:manage RBAC, blocks suppressed/invalid addresses, deduplicates Svix webhooks, and auto-suppresses bounces", async () => {
    const t = createEmailTestConvex();
    process.env.CONVEX_CLOUD_URL = "https://some-deployment.convex.cloud";
    process.env.INITIAL_SUPER_ADMIN_EMAIL = "lead@best.org";

    const bootstrap = await t.mutation(authUsersApi.auth.bootstrapFirstSuperAdmin, {
      email: "lead@best.org",
      name: "B.E.S.T Lead",
      password: "LeadPassword!2026",
    });
    if (bootstrap.status !== "complete") {
      throw new Error("Bootstrap failed");
    }
    const superClient = t.withIdentity(sessionIdentity(bootstrap.tokens));

    await superClient.mutation(authUsersApi.users.provisionStaffUser, {
      email: "gate@best.org",
      name: "Gate Staff",
      role: "checkin_staff",
      password: "GatePassword!2026",
    });
    const gateSignIn = await t.mutation(authUsersApi.auth.signInWithEmailPassword, {
      email: "gate@best.org",
      password: "GatePassword!2026",
    });
    if (gateSignIn.status !== "complete") {
      throw new Error("Gate sign-in failed");
    }
    const staffClient = t.withIdentity(sessionIdentity(gateSignIn.tokens));

    // Unauthenticated & checkin_staff cannot read or mutate email foundation state.
    await expect(t.query(emailApi.emailMutations.listEmailDashboard, {})).rejects.toThrow(
      /Authentication is required/i,
    );
    await expect(
      staffClient.query(emailApi.emailMutations.listEmailDashboard, {}),
    ).rejects.toThrow(/does not have permission "campaigns:manage"/);
    await expect(
      staffClient.mutation(emailApi.emailMutations.upsertManualSuppression, {
        email: "blocked@example.com",
      }),
    ).rejects.toThrow(/does not have permission "campaigns:manage"/);
    await expect(
      staffClient.action(emailApi.email.sendTestEmail, {
        to: "blocked@example.com",
        subject: "Denied",
        message: "Staff should not send test email",
      }),
    ).rejects.toThrow(/does not have permission "campaigns:manage"/);

    // Add manual suppression and toggle active state.
    const added = await superClient.mutation(
      emailApi.emailMutations.upsertManualSuppression,
      {
        email: "Blocked.Person@Example.com",
        reason: "manual",
        note: "Requested opt-out",
      },
    );
    expect(added.suppressionId).toBeDefined();

    // Suppressed address is blocked before calling Resend in sendTestEmail.
    const blockedSend = await superClient.action(emailApi.email.sendTestEmail, {
      to: "blocked.person@example.com",
      subject: "Blocked check",
      message: "Should not go to Resend",
    });
    expect(blockedSend).toMatchObject({
      ok: false,
      status: "blocked_suppressed",
    });

    // Lift suppression and verify participant email_status="invalid" also blocks sends.
    await superClient.mutation(emailApi.emailMutations.setSuppressionStatus, {
      suppressionId: added.suppressionId,
      active: false,
    });

    await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("participants", {
        sheet_id: "sheet_bad_1",
        row_checksum: "chk_bad_1",
        full_name: "Invalid Contact",
        email: "nill@bad.example",
        normalized_email: "nill@bad.example",
        email_status: "invalid",
        source_updated_at: now,
        origin: "sheet",
        raw_fields: {},
        last_synced_at: now,
        created_at: now,
        updated_at: now,
      });
    });

    const invalidParticipantBlock = await superClient.action(emailApi.email.sendTestEmail, {
      to: "nill@bad.example",
      subject: "Invalid participant check",
      message: "Should block invalid participant address",
    });
    expect(invalidParticipantBlock).toMatchObject({
      ok: false,
      status: "blocked_suppressed",
    });

    // Record a sent log and verify real Svix webhook ingestion updates status & auto-suppresses bounces.
    const recordAttemptRef = makeFunctionReference<
      "mutation",
      Record<string, unknown>,
      { logId: string }
    >("emailMutations:recordEmailAttempt") as unknown as FunctionReference<
      "mutation",
      "public",
      Record<string, unknown>,
      { logId: string }
    >;

    await t.mutation(recordAttemptRef, {
      recipientEmail: "bounce-target@example.com",
      normalizedEmail: "bounce-target@example.com",
      kind: "test",
      subject: "Webhook test",
      fromAddress: "PROJECT B.E.S.T <onboarding@resend.dev>",
      status: "sent",
      providerMessageId: "re_msg_9001",
    });

    const keyBytes = randomBytes(32);
    process.env.RESEND_WEBHOOK_SECRET = `whsec_${keyBytes.toString("base64")}`;
    const rawBody = JSON.stringify({
      type: "email.bounced",
      created_at: "2026-12-05T23:00:00.000Z",
      data: {
        email_id: "re_msg_9001",
        to: ["Bounce-Target@Example.com"],
        subject: "Webhook test",
        bounce: {
          type: "Permanent",
          subType: "NoEmail",
          message: "Mailbox does not exist",
        },
      },
    });
    const timestampSec = Math.floor(Date.now() / 1000);
    const svixId = "svix_evt_9001";
    const signature = signSvixPayload({
      svixId,
      timestampSec,
      rawBody,
      keyBytes,
    });

    // Rejects tampered signature inside Convex action.
    await expect(
      t.action(emailApi.email.ingestResendWebhook, {
        rawBody,
        svixId,
        svixTimestamp: String(timestampSec),
        svixSignature: "v1,invalid",
      }),
    ).rejects.toThrow(/Invalid Resend webhook signature/i);

    const firstIngest = await t.action(emailApi.email.ingestResendWebhook, {
      rawBody,
      svixId,
      svixTimestamp: String(timestampSec),
      svixSignature: signature,
    });
    expect(firstIngest).toEqual({
      ok: true,
      deduplicated: false,
      eventType: "email.bounced",
    });

    // Replay of same svixId is deduplicated cleanly.
    const duplicateIngest = await t.action(emailApi.email.ingestResendWebhook, {
      rawBody,
      svixId,
      svixTimestamp: String(timestampSec),
      svixSignature: signature,
    });
    expect(duplicateIngest).toEqual({
      ok: true,
      deduplicated: true,
      eventType: "email.bounced",
    });

    // Out-of-order earlier `email.sent` webhook must not regress terminal `bounced` log status.
    const staleSentBody = JSON.stringify({
      type: "email.sent",
      created_at: "2026-12-05T22:59:58.000Z",
      data: {
        email_id: "re_msg_9001",
        to: ["bounce-target@example.com"],
        subject: "Webhook test",
      },
    });
    const staleSig = signSvixPayload({
      svixId: "svix_evt_9002_out_of_order",
      timestampSec,
      rawBody: staleSentBody,
      keyBytes,
    });
    await t.action(emailApi.email.ingestResendWebhook, {
      rawBody: staleSentBody,
      svixId: "svix_evt_9002_out_of_order",
      svixTimestamp: String(timestampSec),
      svixSignature: staleSig,
    });

    // Missing RESEND_API_KEY records failed status cleanly; configured key records sent status.
    delete process.env.RESEND_API_KEY;
    const missingKeySend = await superClient.action(emailApi.email.sendTestEmail, {
      to: "ok-recipient@example.com",
      subject: "Missing Key",
      message: "Should log failure cleanly",
    });
    expect(missingKeySend).toMatchObject({
      ok: false,
      status: "failed",
    });

    process.env.RESEND_API_KEY = "re_test_live_key";
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ id: "re_sent_success_1" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const liveSend = await superClient.action(emailApi.email.sendTestEmail, {
      to: "ok-recipient@example.com",
      subject: "Live Test",
      message: "Should persist sent provider_message_id",
    });
    expect(liveSend).toMatchObject({
      ok: true,
      status: "sent",
      messageId: "re_sent_success_1",
    });

    const dashboard = await superClient.query(emailApi.emailMutations.listEmailDashboard, {});
    expect(dashboard.summary.bounced).toBe(1);
    expect(dashboard.summary.total_sent).toBe(2);
    expect(dashboard.summary.failed).toBe(1);
    expect(dashboard.summary.blocked_suppressed).toBe(2);
    expect(dashboard.summary.active_suppressions).toBe(1);
    expect(dashboard.suppressions.find((s) => s.normalized_email === "bounce-target@example.com")?.reason).toBe("bounced");
  });

  it("enforces single-use, 10-minute expiry, and session revocation on completePasswordReset", async () => {
    const t = createEmailTestConvex();
    process.env.CONVEX_CLOUD_URL = "https://some-deployment.convex.cloud";
    process.env.INITIAL_SUPER_ADMIN_EMAIL = "lead@best.org";

    const bootstrap = await t.mutation(authUsersApi.auth.bootstrapFirstSuperAdmin, {
      email: "lead@best.org",
      name: "B.E.S.T Lead",
      password: "OriginalPass!2026",
    });
    if (bootstrap.status !== "complete") {
      throw new Error("Bootstrap failed");
    }
    const priorClient = t.withIdentity(sessionIdentity(bootstrap.tokens));
    expect(await priorClient.query(authUsersApi.auth.isAuthenticated, {})).toBe(true);

    const createChallengeRef = makeFunctionReference<
      "mutation",
      { email: string; tokenHash: string },
      { shouldSend: boolean }
    >("emailMutations:createPasswordResetChallenge") as unknown as FunctionReference<
      "mutation",
      "public",
      { email: string; tokenHash: string },
      { shouldSend: boolean }
    >;

    // Unknown email returns shouldSend: false without leaking user existence.
    const missingPair = await generateResetTokenPair();
    expect(
      await t.mutation(createChallengeRef, {
        email: "nobody@best.org",
        tokenHash: missingPair.tokenHash,
      }),
    ).toEqual({ shouldSend: false });

    // Expired token is rejected.
    const expiredPair = await generateResetTokenPair();
    await t.run(async (ctx) => {
      await ctx.db.insert("password_reset_tokens", {
        user_id: bootstrap.tokens.userId as never,
        normalized_email: "lead@best.org",
        token_hash: expiredPair.tokenHash,
        expires_at: Date.now() - 1000,
        created_at: Date.now() - 600_000,
      });
    });
    expect(
      await t.mutation(authUsersApi.auth.completePasswordReset, {
        token: expiredPair.rawToken,
        newPassword: "UpdatedPass!2026",
      }),
    ).toEqual({
      status: "error",
      userError: { error: "RESET_TOKEN_INVALID_OR_EXPIRED" },
    });

    // Valid token resets password, revokes prior sessions, and cannot be reused.
    const validPair = await generateResetTokenPair();
    const challenge = await t.mutation(createChallengeRef, {
      email: "Lead@Best.org",
      tokenHash: validPair.tokenHash,
    });
    expect(challenge.shouldSend).toBe(true);

    expect(
      await t.mutation(authUsersApi.auth.completePasswordReset, {
        token: validPair.rawToken,
        newPassword: "UpdatedPass!2026",
      }),
    ).toEqual({ status: "complete" });

    // Existing session is immediately revoked.
    expect(await priorClient.query(authUsersApi.auth.isAuthenticated, {})).toBe(false);

    // Reusing the same token fails.
    expect(
      await t.mutation(authUsersApi.auth.completePasswordReset, {
        token: validPair.rawToken,
        newPassword: "AnotherPass!2026",
      }),
    ).toEqual({
      status: "error",
      userError: { error: "RESET_TOKEN_INVALID_OR_EXPIRED" },
    });

    // Old password rejected, new password succeeds.
    expect(
      await t.mutation(authUsersApi.auth.signInWithEmailPassword, {
        email: "lead@best.org",
        password: "OriginalPass!2026",
      }),
    ).toEqual({
      status: "error",
      userError: { error: "INVALID_CREDENTIALS" },
    });

    const newSignIn = await t.mutation(authUsersApi.auth.signInWithEmailPassword, {
      email: "lead@best.org",
      password: "UpdatedPass!2026",
    });
    expect(newSignIn.status).toBe("complete");

    // Public requestPasswordReset action returns generic response for unknown & active users and logs recovery send.
    process.env.RESEND_API_KEY = "re_test_reset_key";
    process.env.SITE_URL = "https://proect-best.vercel.app";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ id: "re_reset_msg_1" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    const unknownRes = await t.action(emailApi.email.requestPasswordReset, {
      email: "missing@best.org",
    });
    expect(unknownRes.ok).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();

    const activeRes = await t.action(emailApi.email.requestPasswordReset, {
      email: "lead@best.org",
    });
    expect(activeRes.ok).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const logs = await t.run(async (ctx) => ctx.db.query("email_logs").collect());
    expect(
      logs.some(
        (row) =>
          row.kind === "auth_recovery" &&
          row.normalized_email === "lead@best.org" &&
          row.provider_message_id === "re_reset_msg_1",
      ),
    ).toBe(true);
  });
});
