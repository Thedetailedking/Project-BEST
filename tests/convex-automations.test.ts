import { createHmac, randomBytes } from "node:crypto";
import { makeFunctionReference, type FunctionReference } from "convex/server";
import { convexTest } from "convex-test";
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { registerPassword } from "@convex-dev/auth/components/password/test";
import { afterEach, describe, expect, it, vi } from "vitest";
import schema from "../convex/schema.js";
import * as authModule from "../convex/auth.js";
import crons from "../convex/crons.js";
import * as automationsModule from "../convex/automations.js";
import * as automationsMutationsModule from "../convex/automationsMutations.js";
import * as campaignsMutationsModule from "../convex/campaignsMutations.js";
import * as emailModule from "../convex/email.js";
import * as emailMutationsModule from "../convex/emailMutations.js";
import * as participantsModule from "../convex/participants.js";
import * as syncModule from "../convex/sync.js";
import * as usersModule from "../convex/users.js";
import { authUsersApi } from "../src/features/auth/convexRef.js";
import { automationsApi } from "../src/features/automations/convexRef.js";
import { campaignsApi } from "../src/features/campaigns/convexRef.js";
import { emailApi } from "../src/features/email/convexRef.js";
import { syncApi } from "../src/features/sync/convexRef.js";

function createAutomationTestConvex() {
  const modules = {
    "./_generated/api.ts": async () => ({}),
    "./auth.ts": async () => authModule,
    "./automations.ts": async () => automationsModule,
    "./automationsMutations.ts": async () => automationsMutationsModule,
    "./campaignsMutations.ts": async () => campaignsMutationsModule,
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

const autoRefs = {
  listAutomationWorkspace: makeFunctionReference<
    "query",
    Record<string, never>,
    {
      summary: {
        active_flows: number;
        pending_jobs: number;
        sent_or_delivered: number;
        failed_or_retrying: number;
      };
      eventSettings: { event_start_at: number; event_timezone: string } | null;
      automations: Array<{ _id: string; name: string; active: boolean }>;
      executions: Array<{
        _id: string;
        automation_id: string;
        participant_id: string;
        status: string;
        scheduled_for: number;
        attempts: number;
        last_error?: string;
        next_retry_at?: number;
      }>;
    }
  >("automationsMutations:listAutomationWorkspace"),
  saveEventSettings: makeFunctionReference<
    "mutation",
    {
      event_name: string;
      event_start_at: number;
      event_timezone: string;
      event_venue: string;
    },
    { settingsId: string; rescheduledCount: number }
  >("automationsMutations:saveEventSettings"),
  saveAutomation: makeFunctionReference<
    "mutation",
    Record<string, unknown>,
    { automationId: string }
  >("automationsMutations:saveAutomation"),
  setAutomationActive: makeFunctionReference<
    "mutation",
    { automationId: string; active: boolean },
    null
  >("automationsMutations:setAutomationActive"),
  retryFailedAutomationExecutions: makeFunctionReference<
    "mutation",
    { automationId?: string; executionId?: string },
    { queuedCount: number }
  >("automationsMutations:retryFailedAutomationExecutions"),
};

const claimDueInternalRef = makeFunctionReference<
  "mutation",
  { limit?: number },
  {
    fromAddress: string;
    eventContext: { event_name: string; event_date: string; event_venue: string };
    claimed: Array<{
      executionId: string;
      automationId: string;
      participantId: string;
      recipientEmail: string;
      normalizedEmail: string;
      fullName: string;
      firstName?: string;
      subject: string;
      htmlBody: string;
      textBody?: string;
      replyTo?: string;
      idempotencyKey: string;
      attemptNumber: number;
      maxAttempts: number;
    }>;
  }
>("automationsMutations:claimDueExecutions") as unknown as FunctionReference<
  "mutation",
  "internal",
  { limit?: number },
  {
    fromAddress: string;
    eventContext: { event_name: string; event_date: string; event_venue: string };
    claimed: Array<{
      executionId: string;
      automationId: string;
      participantId: string;
      recipientEmail: string;
      normalizedEmail: string;
      fullName: string;
      firstName?: string;
      subject: string;
      htmlBody: string;
      textBody?: string;
      replyTo?: string;
      idempotencyKey: string;
      attemptNumber: number;
      maxAttempts: number;
    }>;
  }
>;

const recordOutcomesInternalRef = makeFunctionReference<
  "mutation",
  Record<string, unknown>,
  { sentCount: number; failedCount: number }
>("automationsMutations:recordAutomationBatchOutcomes") as unknown as FunctionReference<
  "mutation",
  "internal",
  Record<string, unknown>,
  { sentCount: number; failedCount: number }
>;

const processDueInternalRef = makeFunctionReference<
  "action",
  Record<string, never>,
  { processedCount: number; sentCount: number; failedCount: number }
>("automations:processDueAutomations") as unknown as FunctionReference<
  "action",
  "internal",
  Record<string, never>,
  { processedCount: number; sentCount: number; failedCount: number }
>;

const ORIGINAL_RESEND_KEY = process.env.RESEND_API_KEY;
const ORIGINAL_WEBHOOK_SECRET = process.env.RESEND_WEBHOOK_SECRET;
const ORIGINAL_BOOTSTRAP_EMAIL = process.env.INITIAL_SUPER_ADMIN_EMAIL;
const ORIGINAL_CLOUD_URL = process.env.CONVEX_CLOUD_URL;

afterEach(() => {
  vi.restoreAllMocks();
  if (ORIGINAL_RESEND_KEY === undefined) delete process.env.RESEND_API_KEY;
  else process.env.RESEND_API_KEY = ORIGINAL_RESEND_KEY;
  if (ORIGINAL_WEBHOOK_SECRET === undefined) delete process.env.RESEND_WEBHOOK_SECRET;
  else process.env.RESEND_WEBHOOK_SECRET = ORIGINAL_WEBHOOK_SECRET;
  if (ORIGINAL_BOOTSTRAP_EMAIL === undefined) delete process.env.INITIAL_SUPER_ADMIN_EMAIL;
  else process.env.INITIAL_SUPER_ADMIN_EMAIL = ORIGINAL_BOOTSTRAP_EMAIL;
  if (ORIGINAL_CLOUD_URL === undefined) delete process.env.CONVEX_CLOUD_URL;
  else process.env.CONVEX_CLOUD_URL = ORIGINAL_CLOUD_URL;
});

async function setupStaffAndTemplate(t: ReturnType<typeof createAutomationTestConvex>) {
  process.env.CONVEX_CLOUD_URL = "https://some-deployment.convex.cloud";
  process.env.INITIAL_SUPER_ADMIN_EMAIL = "super@best.org";

  const boot = await t.mutation(authUsersApi.auth.bootstrapFirstSuperAdmin, {
    email: "super@best.org",
    name: "Super Admin",
    password: "SuperPassword!2026",
  });
  if (boot.status !== "complete") throw new Error("Failed bootstrap");
  const superClient = t.withIdentity(sessionIdentity(boot.tokens));

  await superClient.mutation(authUsersApi.users.provisionStaffUser, {
    email: "admin@best.org",
    name: "Ops Admin",
    role: "admin",
    password: "AdminPassword!2026",
  });
  await superClient.mutation(authUsersApi.users.provisionStaffUser, {
    email: "staff@best.org",
    name: "Checkin Staff",
    role: "checkin_staff",
    password: "StaffPassword!2026",
  });

  const adminSign = await t.mutation(authUsersApi.auth.signInWithEmailPassword, {
    email: "admin@best.org",
    password: "AdminPassword!2026",
  });
  const staffSign = await t.mutation(authUsersApi.auth.signInWithEmailPassword, {
    email: "staff@best.org",
    password: "StaffPassword!2026",
  });
  if (adminSign.status !== "complete" || staffSign.status !== "complete") {
    throw new Error("Failed sign in");
  }

  const adminClient = t.withIdentity(sessionIdentity(adminSign.tokens));
  const staffClient = t.withIdentity(sessionIdentity(staffSign.tokens));

  const { templateId } = await adminClient.mutation(
    campaignsApi.campaignsMutations.saveTemplate,
    {
      name: "Automation Base Template",
      subject: "{{event_name}} — {{first_name}}",
      html_body: "<p>Hi {{full_name}}, see you on {{event_date}} at {{event_venue}}.</p>",
    },
  );

  return { superClient, adminClient, staffClient, templateId };
}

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

describe("Phase 6 Convex automations, sync enrollment, event rescheduling, and retries", () => {
  it("enforces RBAC, enrolls new sync registrants without repeat duplicates, handles event date moves, and rolls up webhooks", async () => {
    const t = createAutomationTestConvex();
    const { superClient, adminClient, staffClient, templateId } =
      await setupStaffAndTemplate(t);

    // Check-in staff blocked from automations; admin blocked from settings:manage.
    await expect(
      staffClient.query(autoRefs.listAutomationWorkspace, {}),
    ).rejects.toThrow();

    const eventStart = Date.now() + 72 * 60 * 60 * 1000;
    await expect(
      adminClient.mutation(autoRefs.saveEventSettings, {
        event_name: "B.E.S.T Summit",
        event_start_at: eventStart,
        event_timezone: "Africa/Lagos",
        event_venue: "Main Hall",
      }),
    ).rejects.toThrow();

    // Activating an event-based automation before event_settings exists fails cleanly.
    await expect(
      adminClient.mutation(autoRefs.saveAutomation, {
        name: "24h Reminder",
        trigger_type: "pre_event_reminder",
        offset_minutes: -1440,
        template_id: templateId,
        audience_filter: { origin: "all" },
        active: true,
      }),
    ).rejects.toThrow(/EVENT_SETTINGS_REQUIRED/);

    // Super Admin configures event date & timezone.
    await superClient.mutation(autoRefs.saveEventSettings, {
      event_name: "B.E.S.T Summit",
      event_start_at: eventStart,
      event_timezone: "Africa/Lagos",
      event_venue: "Main Hall",
    });

    // Admin creates active registration_welcome + active pre_event_reminder.
    const { automationId: welcomeId } = await adminClient.mutation(
      autoRefs.saveAutomation,
      {
        name: "Welcome Email",
        trigger_type: "registration_welcome",
        offset_minutes: 0,
        template_id: templateId,
        audience_filter: { origin: "all" },
        active: true,
      },
    );
    const { automationId: reminderId } = await adminClient.mutation(
      autoRefs.saveAutomation,
      {
        name: "24h Reminder",
        trigger_type: "pre_event_reminder",
        offset_minutes: -1440,
        template_id: templateId,
        audience_filter: { origin: "all" },
        active: true,
      },
    );

    // Sync creates Ada (new) -> enrolls welcome execution once; re-sync update does NOT duplicate.
    const syncTime1 = Date.now() - 10_000;
    await t.mutation(syncApi.sync.upsertParticipantsBatch, {
      sheet_name: "PROJECT BEST CONTACTS",
      trigger: "scheduled",
      initiator: "apps-script",
      started_at: syncTime1,
      total_rows: 1,
      participants: [
        {
          sheet_id: "auto-ada",
          row_checksum: "sum-1",
          first_name: "Ada",
          full_name: "Ada Okafor",
          email: "ada@example.com",
          normalized_email: "ada@example.com",
          email_status: "valid",
          source_updated_at: syncTime1,
          origin: "sheet",
          raw_fields: {},
        },
      ],
      row_errors: [],
    });

    await t.mutation(syncApi.sync.upsertParticipantsBatch, {
      sheet_name: "PROJECT BEST CONTACTS",
      trigger: "scheduled",
      initiator: "apps-script",
      started_at: syncTime1 + 5000,
      total_rows: 1,
      participants: [
        {
          sheet_id: "auto-ada",
          row_checksum: "sum-2-updated",
          first_name: "Ada",
          full_name: "Ada Okafor",
          email: "ada@example.com",
          normalized_email: "ada@example.com",
          email_status: "valid",
          team_department: "Operations",
          source_updated_at: syncTime1 + 5000,
          origin: "sheet",
          raw_fields: {},
        },
      ],
      row_errors: [],
    });

    const claimed = await t.mutation(claimDueInternalRef, { limit: 10 });
    expect(claimed.claimed).toHaveLength(1);
    expect(claimed.claimed[0]?.automationId).toBe(welcomeId);

    // Moving event date recalculates pending pre_event_reminder execution safely.
    const newEventStart = eventStart + 24 * 60 * 60 * 1000;
    const moved = await superClient.mutation(autoRefs.saveEventSettings, {
      event_name: "B.E.S.T Summit",
      event_start_at: newEventStart,
      event_timezone: "Africa/Lagos",
      event_venue: "Main Hall",
    });
    expect(moved.rescheduledCount).toBe(1);

    const workspaceAfterMove = await adminClient.query(
      autoRefs.listAutomationWorkspace,
      {},
    );
    const reminderExec = workspaceAfterMove.executions.find(
      (e) => e.automation_id === reminderId,
    );
    expect(reminderExec?.scheduled_for).toBe(newEventStart - 1440 * 60_000);

    // Pausing reminder cancels its pending job; resuming restores it and offset edits reschedule it.
    await adminClient.mutation(autoRefs.setAutomationActive, {
      automationId: reminderId,
      active: false,
    });
    const afterPause = await adminClient.query(autoRefs.listAutomationWorkspace, {});
    expect(
      afterPause.executions.find((e) => e.automation_id === reminderId)?.status,
    ).toBe("cancelled");

    await adminClient.mutation(autoRefs.setAutomationActive, {
      automationId: reminderId,
      active: true,
    });
    const afterResume = await adminClient.query(autoRefs.listAutomationWorkspace, {});
    expect(
      afterResume.executions.find((e) => e.automation_id === reminderId)?.status,
    ).toBe("pending");

    await adminClient.mutation(autoRefs.saveAutomation, {
      automationId: reminderId,
      name: "12h Reminder",
      trigger_type: "pre_event_reminder",
      offset_minutes: -720,
      template_id: templateId,
      audience_filter: { origin: "all" },
      active: true,
    });
    const afterOffsetEdit = await adminClient.query(
      autoRefs.listAutomationWorkspace,
      {},
    );
    expect(
      afterOffsetEdit.executions.find((e) => e.automation_id === reminderId)?.scheduled_for,
    ).toBe(newEventStart - 720 * 60_000);

    // Simulate failed send then manual retry & webhook delivery rollup.
    const firstClaim = claimed.claimed[0]!;
    await t.mutation(recordOutcomesInternalRef, {
      fromAddress: claimed.fromAddress,
      outcomes: [
        {
          executionId: firstClaim.executionId,
          automationId: firstClaim.automationId,
          participantId: firstClaim.participantId,
          recipientEmail: firstClaim.recipientEmail,
          normalizedEmail: firstClaim.normalizedEmail,
          subject: "Welcome",
          idempotencyKey: firstClaim.idempotencyKey,
          attemptNumber: 1,
          maxAttempts: firstClaim.maxAttempts,
          ok: false,
          errorMessage: "Temporary 429",
        },
      ],
    });

    const retried = await adminClient.mutation(
      autoRefs.retryFailedAutomationExecutions,
      { executionId: firstClaim.executionId },
    );
    expect(retried.queuedCount).toBe(1);

    const claimedRetry = await t.mutation(claimDueInternalRef, { limit: 10 });
    expect(claimedRetry.claimed).toHaveLength(1);
    const secondClaim = claimedRetry.claimed[0]!;
    expect(secondClaim.attemptNumber).toBe(2);

    await t.mutation(recordOutcomesInternalRef, {
      fromAddress: claimedRetry.fromAddress,
      outcomes: [
        {
          executionId: secondClaim.executionId,
          automationId: secondClaim.automationId,
          participantId: secondClaim.participantId,
          recipientEmail: secondClaim.recipientEmail,
          normalizedEmail: secondClaim.normalizedEmail,
          subject: "Welcome",
          idempotencyKey: secondClaim.idempotencyKey,
          attemptNumber: 2,
          maxAttempts: secondClaim.maxAttempts,
          ok: true,
          providerMessageId: "re_auto_msg_1",
        },
      ],
    });

    const rawKey = randomBytes(32);
    process.env.RESEND_WEBHOOK_SECRET = `whsec_${rawKey.toString("base64")}`;
    const nowSec = Math.floor(Date.now() / 1000);
    const svixId = "msg_auto_delivered_1";
    const rawBody = JSON.stringify({
      type: "email.delivered",
      created_at: new Date(nowSec * 1000).toISOString(),
      data: {
        email_id: "re_auto_msg_1",
        to: ["ada@example.com"],
      },
    });
    await t.action(emailApi.email.ingestResendWebhook, {
      rawBody,
      svixId,
      svixTimestamp: String(nowSec),
      svixSignature: signSvixPayload({ svixId, timestampSec: nowSec, rawBody, keyBytes: rawKey }),
    });

    const finalWorkspace = await adminClient.query(
      autoRefs.listAutomationWorkspace,
      {},
    );
    const deliveredExec = finalWorkspace.executions.find(
      (e) => e._id === secondClaim.executionId,
    );
    expect(deliveredExec?.status).toBe("delivered");
    expect(deliveredExec?.last_error).toBeUndefined();
  });

  it("executes processDueAutomations and runDueAutomationsNow with suppression blocks, backoff retries, and RBAC", async () => {
    const t = createAutomationTestConvex();
    const { superClient, adminClient, staffClient, templateId } =
      await setupStaffAndTemplate(t);

    process.env.RESEND_API_KEY = "re_auto_test_key";

    // Check-in staff cannot trigger manual automation sweep.
    await expect(
      staffClient.action(automationsApi.automations.runDueAutomationsNow, {}),
    ).rejects.toThrow();

    // Configure event in the past so post_event_thank_you is immediately due.
    const pastEventStart = Date.now() - 2 * 60 * 60 * 1000;
    await superClient.mutation(automationsApi.automationsMutations.saveEventSettings, {
      event_name: "B.E.S.T Summit",
      event_start_at: pastEventStart,
      event_timezone: "Africa/Lagos",
      event_venue: "Main Hall",
    });

    await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("participants", {
        sheet_id: "p-ok",
        row_checksum: "r1",
        first_name: "Zainab",
        full_name: "Zainab Bello",
        email: "zainab@example.com",
        normalized_email: "zainab@example.com",
        email_status: "valid",
        source_updated_at: now - 5000,
        origin: "sheet",
        raw_fields: {},
        last_synced_at: now,
        created_at: now,
        updated_at: now,
      });
      await ctx.db.insert("participants", {
        sheet_id: "p-suppressed",
        row_checksum: "r2",
        first_name: "Blocked",
        full_name: "Blocked User",
        email: "blocked@example.com",
        normalized_email: "blocked@example.com",
        email_status: "valid",
        source_updated_at: now - 5000,
        origin: "sheet",
        raw_fields: {},
        last_synced_at: now,
        created_at: now,
        updated_at: now,
      });
      await ctx.db.insert("email_suppressions", {
        normalized_email: "blocked@example.com",
        reason: "bounced",
        active: true,
        created_at: now,
        updated_at: now,
      });
    });

    const { automationId } = await adminClient.mutation(
      automationsApi.automationsMutations.saveAutomation,
      {
        name: "Post-Event Thank You",
        trigger_type: "post_event_thank_you",
        offset_minutes: 30,
        template_id: templateId,
        reply_to: "thanks@best.org",
        audience_filter: { origin: "all" },
        active: true,
        max_attempts: 3,
      },
    );

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ message: "Resend temporary 503", statusCode: 503 }),
          { status: 503, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ data: [{ id: "re_thank_you_1" }], errors: [] }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );

    // First sweep: blocked@example.com blocked pre-send, zainab fails transiently & gets next_retry_at.
    const firstSweep = await adminClient.action(
      automationsApi.automations.runDueAutomationsNow,
      {},
    );
    expect(firstSweep).toEqual({
      processedCount: 1,
      sentCount: 0,
      failedCount: 1,
    });

    const midWorkspace = await adminClient.query(
      automationsApi.automationsMutations.listAutomationWorkspace,
      {},
    );
    const blockedRow = midWorkspace.executions.find(
      (e) => e.normalized_email === "blocked@example.com",
    );
    const failedZainab = midWorkspace.executions.find(
      (e) => e.normalized_email === "zainab@example.com",
    );
    expect(blockedRow?.status).toBe("blocked_suppressed");
    expect(failedZainab?.status).toBe("failed");
    expect(failedZainab?.attempts).toBe(1);
    expect(failedZainab?.next_retry_at).toBeTypeOf("number");

    // Simulate retry window arriving by setting next_retry_at <= now and invoking cron internalAction.
    await t.run(async (ctx) => {
      if (failedZainab) {
        await ctx.db.patch("automation_executions", failedZainab._id as never, {
          next_retry_at: Date.now() - 1000,
        });
      }
    });

    const cronSweep = await t.action(processDueInternalRef, {});
    expect(cronSweep).toEqual({
      processedCount: 1,
      sentCount: 1,
      failedCount: 0,
    });
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    // Subsequent cron sweep is a no-op (no duplicate sends).
    const repeatCron = await t.action(processDueInternalRef, {});
    expect(repeatCron).toEqual({
      processedCount: 0,
      sentCount: 0,
      failedCount: 0,
    });

    await adminClient.mutation(automationsApi.automationsMutations.deleteAutomation, {
      automationId,
    });
  });

  it("prevents exhausted failed rows (next_retry_at: undefined) from starving due retries and registers 1m cron", async () => {
    expect(crons.crons["process-due-automations"]).toMatchObject({
      name: "automations:processDueAutomations",
      schedule: { type: "interval", minutes: 1 },
    });

    const t = createAutomationTestConvex();
    const { adminClient, templateId } = await setupStaffAndTemplate(t);
    const { automationId } = await adminClient.mutation(
      automationsApi.automationsMutations.saveAutomation,
      {
        name: "Welcome Starvation Guard",
        trigger_type: "registration_welcome",
        offset_minutes: 0,
        template_id: templateId,
        audience_filter: { origin: "all" },
        active: true,
        max_attempts: 3,
      },
    );

    const now = Date.now();
    await t.run(async (ctx) => {
      for (let i = 0; i < 55; i += 1) {
        const pid = await ctx.db.insert("participants", {
          sheet_id: `exhausted-${i}`,
          row_checksum: `ex-${i}`,
          full_name: `Exhausted ${i}`,
          email: `exhausted${i}@example.com`,
          normalized_email: `exhausted${i}@example.com`,
          email_status: "valid",
          source_updated_at: now - 10_000,
          origin: "sheet",
          raw_fields: {},
          last_synced_at: now,
          created_at: now,
          updated_at: now,
        });
        await ctx.db.insert("automation_executions", {
          automation_id: automationId as never,
          participant_id: pid,
          trigger_type: "registration_welcome",
          occurrence_key: "registration",
          idempotency_key: `auto:${automationId}:${pid}:registration`,
          status: "failed",
          scheduled_for: now - 10_000,
          attempts: 3,
          max_attempts: 3,
          next_retry_at: undefined,
          last_error: "Exhausted",
          created_at: now - 10_000,
          updated_at: now - 10_000,
        });
      }

      const retryPid = await ctx.db.insert("participants", {
        sheet_id: "retryable-user",
        row_checksum: "retry-1",
        full_name: "Retryable User",
        email: "retryable@example.com",
        normalized_email: "retryable@example.com",
        email_status: "valid",
        source_updated_at: now - 10_000,
        origin: "sheet",
        raw_fields: {},
        last_synced_at: now,
        created_at: now,
        updated_at: now,
      });
      await ctx.db.insert("automation_executions", {
        automation_id: automationId as never,
        participant_id: retryPid,
        trigger_type: "registration_welcome",
        occurrence_key: "registration",
        idempotency_key: `auto:${automationId}:${retryPid}:registration`,
        status: "failed",
        scheduled_for: now - 5_000,
        attempts: 1,
        max_attempts: 3,
        next_retry_at: now - 1_000,
        last_error: "Transient 503",
        created_at: now - 5_000,
        updated_at: now - 5_000,
      });
    });

    const claimed = await t.mutation(claimDueInternalRef, { limit: 50 });
    expect(claimed.claimed).toHaveLength(1);
    expect(claimed.claimed[0]?.normalizedEmail).toBe("retryable@example.com");
  });
});
