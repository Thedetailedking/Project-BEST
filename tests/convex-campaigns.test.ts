import { createHmac, randomBytes } from "node:crypto";
import { makeFunctionReference, type FunctionReference } from "convex/server";
import { convexTest } from "convex-test";
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { registerPassword } from "@convex-dev/auth/components/password/test";
import { afterEach, describe, expect, it, vi } from "vitest";
import schema from "../convex/schema.js";
import * as authModule from "../convex/auth.js";
import * as campaignsModule from "../convex/campaigns.js";
import * as campaignsMutationsModule from "../convex/campaignsMutations.js";
import * as emailModule from "../convex/email.js";
import * as emailMutationsModule from "../convex/emailMutations.js";
import * as participantsModule from "../convex/participants.js";
import * as syncModule from "../convex/sync.js";
import * as usersModule from "../convex/users.js";
import { authUsersApi } from "../src/features/auth/convexRef.js";
import { campaignsApi } from "../src/features/campaigns/convexRef.js";
import { emailApi } from "../src/features/email/convexRef.js";

function createCampaignTestConvex() {
  const modules = {
    "./_generated/api.ts": async () => ({}),
    "./auth.ts": async () => authModule,
    "./campaigns.ts": async () => campaignsModule,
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

const prepareDispatchInternalRef = makeFunctionReference<
  "mutation",
  { campaignId: string },
  {
    actorId: string;
    actorRole: string;
    campaign: { from_address: string };
    recipients: Array<{
      recipientId: string;
      participantId: string;
      recipientEmail: string;
      normalizedEmail: string;
    }>;
  }
>("campaignsMutations:prepareCampaignDispatch") as unknown as FunctionReference<
  "mutation",
  "internal",
  { campaignId: string },
  {
    actorId: string;
    actorRole: string;
    campaign: { from_address: string };
    recipients: Array<{
      recipientId: string;
      participantId: string;
      recipientEmail: string;
      normalizedEmail: string;
    }>;
  }
>;

const recordBatchOutcomesInternalRef = makeFunctionReference<
  "mutation",
  Record<string, unknown>,
  Record<string, unknown>
>(
  "campaignsMutations:recordCampaignBatchOutcomes",
) as unknown as FunctionReference<
  "mutation",
  "internal",
  Record<string, unknown>,
  Record<string, unknown>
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

async function setupUsersAndParticipants(t: ReturnType<typeof createCampaignTestConvex>) {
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
    throw new Error("Failed staff sign in");
  }

  const adminClient = t.withIdentity(sessionIdentity(adminSign.tokens));
  const staffClient = t.withIdentity(sessionIdentity(staffSign.tokens));

  await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.insert("participants", {
      sheet_id: "s-ada",
      row_checksum: "c1",
      first_name: "Ada",
      last_name: "Okafor",
      full_name: "Ada Okafor",
      email: "ada@example.com",
      normalized_email: "ada@example.com",
      email_status: "valid",
      source_updated_at: now,
      registration_source: "Eventbrite",
      team_department: "Engineering",
      referrer: "Chidi",
      consent_marketing: true,
      origin: "sheet",
      raw_fields: {},
      last_synced_at: now,
      created_at: now,
      updated_at: now,
    });
    await ctx.db.insert("participants", {
      sheet_id: "s-chidi",
      row_checksum: "c2",
      first_name: "Chidi",
      full_name: "Chidi Mensah",
      email: "chidi@example.com",
      normalized_email: "chidi@example.com",
      email_status: "valid",
      source_updated_at: now,
      registration_source: "Eventbrite",
      team_department: "Operations",
      origin: "sheet",
      raw_fields: {},
      last_synced_at: now,
      created_at: now,
      updated_at: now,
    });
    await ctx.db.insert("participants", {
      sheet_id: "s-bounced",
      row_checksum: "c3",
      full_name: "Bounced Guest",
      email: "bounced@example.com",
      normalized_email: "bounced@example.com",
      email_status: "valid",
      source_updated_at: now,
      origin: "sheet",
      raw_fields: {},
      last_synced_at: now,
      created_at: now,
      updated_at: now,
    });
    await ctx.db.insert("participants", {
      sheet_id: "s-nill",
      row_checksum: "c4",
      full_name: "Invalid Guest",
      email: "NILL",
      email_status: "invalid",
      source_updated_at: now,
      origin: "sheet",
      raw_fields: {},
      last_synced_at: now,
      created_at: now,
      updated_at: now,
    });
    await ctx.db.insert("email_suppressions", {
      normalized_email: "bounced@example.com",
      reason: "bounced",
      active: true,
      created_at: now,
      updated_at: now,
    });
  });

  return { superClient, adminClient, staffClient };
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

describe("Phase 5 Convex campaigns, templates, and webhook rollup", () => {
  it("enforces RBAC, template CRUD, audience preview, and atomic draft dispatch guard", async () => {
    const t = createCampaignTestConvex();
    const { adminClient, staffClient } = await setupUsersAndParticipants(t);

    await expect(
      staffClient.query(campaignsApi.campaignsMutations.listCampaignWorkspace, {}),
    ).rejects.toThrow();

    await expect(
      adminClient.mutation(campaignsApi.campaignsMutations.saveTemplate, {
        name: "Bad Template",
        subject: "Hi {{unknown_var}}",
        html_body: "<p>Hello</p>",
      }),
    ).rejects.toThrow(/Unsupported or malformed/);

    const { templateId } = await adminClient.mutation(
      campaignsApi.campaignsMutations.saveTemplate,
      {
        name: "Venue Reminder",
        subject: "See you at {{event_name}}, {{first_name}}",
        html_body: "<p>Hello {{full_name}}, meet us at {{event_venue}} on {{event_date}}.</p>",
      },
    );

    await adminClient.mutation(campaignsApi.campaignsMutations.saveTemplate, {
      templateId,
      name: "Venue Reminder v2",
      subject: "See you at {{event_name}}, {{first_name}}",
      html_body: "<p>Hi {{full_name}}, venue: {{event_venue}} on {{event_date}}.</p>",
    });

    const preview = await adminClient.query(
      campaignsApi.campaignsMutations.previewCampaignAudience,
      {
        audience_filter: { origin: "all" },
        subject: "See you at {{event_name}}, {{first_name}}",
        html_body: "<p>Hi {{full_name}}</p>",
        event_context: {
          event_name: "B.E.S.T Summit",
          event_date: "Dec 12",
          event_venue: "Main Hall",
        },
      },
    );

    expect(preview.matchedCount).toBe(4);
    expect(preview.eligibleCount).toBe(2);
    expect(preview.excluded).toEqual({
      invalid_or_missing: 1,
      suppressed: 1,
      duplicate_in_campaign: 0,
      unconsented: 0,
    });
    expect(preview.renderedPreview?.subject).toBe("See you at B.E.S.T Summit, Ada");

    const { campaignId, eligibleCount } = await adminClient.mutation(
      campaignsApi.campaignsMutations.saveCampaignDraft,
      {
        name: "Summit Announcement",
        subject: "See you at {{event_name}}, {{first_name}}",
        reply_to: "ops@best.org",
        template_id: templateId,
        html_body: "<p>Hi {{full_name}}</p>",
        audience_filter: { origin: "all" },
        event_context: {
          event_name: "B.E.S.T Summit",
          event_date: "Dec 12",
          event_venue: "Main Hall",
        },
      },
    );
    expect(eligibleCount).toBe(2);

    const workspace = await adminClient.query(
      campaignsApi.campaignsMutations.listCampaignWorkspace,
      {},
    );
    expect(workspace.campaigns).toHaveLength(1);
    expect(workspace.templates).toHaveLength(1);
    expect(workspace.facets.sources).toEqual(["Eventbrite"]);

    // Atomic dispatch transitions draft -> sending and rejects a second dispatch attempt.
    const prepared = await adminClient.mutation(prepareDispatchInternalRef, { campaignId });
    expect(prepared.recipients).toHaveLength(2);
    await expect(
      adminClient.mutation(prepareDispatchInternalRef, { campaignId }),
    ).rejects.toThrow(/CAMPAIGN_ALREADY_DISPATCHED/);

    const [firstRecipient, secondRecipient] = prepared.recipients;
    if (!firstRecipient || !secondRecipient) {
      throw new Error("Expected two prepared recipients");
    }

    await adminClient.mutation(recordBatchOutcomesInternalRef, {
      campaignId,
      actorId: prepared.actorId,
      actorRole: prepared.actorRole,
      fromAddress: prepared.campaign.from_address,
      isRetry: false,
      outcomes: [
        {
          recipientId: firstRecipient.recipientId,
          participantId: firstRecipient.participantId,
          recipientEmail: firstRecipient.recipientEmail,
          normalizedEmail: firstRecipient.normalizedEmail,
          subject: "See you at B.E.S.T Summit, Ada",
          idempotencyKey: `campaign:${campaignId}:${firstRecipient.normalizedEmail}`,
          attemptNumber: 1,
          ok: true,
          providerMessageId: "re_camp_msg_1",
        },
        {
          recipientId: secondRecipient.recipientId,
          participantId: secondRecipient.participantId,
          recipientEmail: secondRecipient.recipientEmail,
          normalizedEmail: secondRecipient.normalizedEmail,
          subject: "See you at B.E.S.T Summit, Chidi",
          idempotencyKey: `campaign:${campaignId}:${secondRecipient.normalizedEmail}`,
          attemptNumber: 1,
          ok: false,
          errorMessage: "Rate limited",
        },
      ],
    });

    const details = await adminClient.query(
      campaignsApi.campaignsMutations.getCampaignDetails,
      {
        campaignId,
      },
    );
    expect(details.campaign.status).toBe("partial");
    expect(details.campaign.sent_count).toBe(1);
    expect(details.campaign.failed_count).toBe(1);

    // Resend delivered webhook updates campaign_recipients and rolls up delivered_count on campaigns.
    const rawKey = randomBytes(32);
    process.env.RESEND_WEBHOOK_SECRET = `whsec_${rawKey.toString("base64")}`;
    const nowSec = Math.floor(Date.now() / 1000);
    const svixId = "msg_camp_delivered_1";
    const rawBody = JSON.stringify({
      type: "email.delivered",
      created_at: new Date(nowSec * 1000).toISOString(),
      data: {
        email_id: "re_camp_msg_1",
        to: ["ada@example.com"],
      },
    });
    await t.action(emailApi.email.ingestResendWebhook, {
      rawBody,
      svixId,
      svixTimestamp: String(nowSec),
      svixSignature: signSvixPayload({ svixId, timestampSec: nowSec, rawBody, keyBytes: rawKey }),
    });

    const afterWebhook = await adminClient.query(
      campaignsApi.campaignsMutations.getCampaignDetails,
      {
        campaignId,
      },
    );
    expect(afterWebhook.campaign.delivered_count).toBe(1);
    expect(
      afterWebhook.recipients.find((r: { normalized_email: string }) => r.normalized_email === "ada@example.com")
        ?.status,
    ).toBe("delivered");

    // Cannot delete non-draft campaign; can delete templates.
    await expect(
      adminClient.mutation(campaignsApi.campaignsMutations.deleteCampaignDraft, { campaignId }),
    ).rejects.toThrow(/Dispatched campaigns cannot be deleted/);
    await adminClient.mutation(campaignsApi.campaignsMutations.deleteTemplate, { templateId });
  });

  it("executes sendCampaignTestEmail, dispatchCampaign batching, and retryFailedCampaignRecipients without resending sent recipients", async () => {
    const t = createCampaignTestConvex();
    const { adminClient, staffClient } = await setupUsersAndParticipants(t);

    process.env.RESEND_API_KEY = "re_campaign_test_key";

    // Suppressed address is blocked before Resend is invoked on test send.
    const blockedTest = await adminClient.action(campaignsApi.campaigns.sendCampaignTestEmail, {
      to: "bounced@example.com",
      subject: "Hello {{first_name}}",
      html_body: "<p>Welcome to {{event_name}}</p>",
    });
    expect(blockedTest.ok).toBe(false);
    expect(blockedTest.status).toBe("blocked_suppressed");

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "re_test_camp_1" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [{ id: "re_batch_ada" }],
            errors: [{ index: 1, message: "Transient mailbox error" }],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [{ id: "re_retry_chidi" }],
            errors: [],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );

    const testOk = await adminClient.action(campaignsApi.campaigns.sendCampaignTestEmail, {
      to: "preview-check@example.com",
      subject: "Hello {{first_name}}",
      reply_to: "reply@best.org",
      html_body: "<p>Welcome to {{event_name}}</p>",
      sample_first_name: "Ada",
    });
    expect(testOk).toMatchObject({
      ok: true,
      status: "sent",
      messageId: "re_test_camp_1",
    });

    const { campaignId } = await adminClient.mutation(
      campaignsApi.campaignsMutations.saveCampaignDraft,
      {
        name: "Live Batch Dispatch",
        subject: "Update for {{first_name}}",
        reply_to: "ops@best.org",
        html_body: "<p>Hi {{full_name}}, welcome to {{event_name}}</p>",
        audience_filter: { origin: "all" },
        event_context: {
          event_name: "B.E.S.T Live",
          event_date: "Dec 12",
          event_venue: "Main Hall",
        },
      },
    );

    // Check-in staff cannot dispatch campaigns.
    await expect(
      staffClient.action(campaignsApi.campaigns.dispatchCampaign, { campaignId }),
    ).rejects.toThrow();

    const dispatchResult = await adminClient.action(
      campaignsApi.campaigns.dispatchCampaign,
      { campaignId },
    );
    expect(dispatchResult).toEqual({
      status: "partial",
      sent_count: 1,
      delivered_count: 0,
      bounced_count: 0,
      failed_count: 1,
    });

    // Double dispatch on non-draft is blocked.
    await expect(
      adminClient.action(campaignsApi.campaigns.dispatchCampaign, { campaignId }),
    ).rejects.toThrow(/CAMPAIGN_ALREADY_DISPATCHED/);

    // Retry sends strictly the 1 failed recipient (Chidi), never Ada.
    const retryResult = await adminClient.action(
      campaignsApi.campaigns.retryFailedCampaignRecipients,
      { campaignId },
    );
    expect(retryResult).toEqual({
      retriedCount: 1,
      status: "completed",
      sent_count: 2,
      failed_count: 0,
    });

    expect(fetchSpy).toHaveBeenCalledTimes(3);
    const retryRequestBody = JSON.parse(String(fetchSpy.mock.calls[2]?.[1]?.body));
    expect(retryRequestBody).toHaveLength(1);
    expect(retryRequestBody[0].to).toBe("chidi@example.com");

    const finalDetails = await adminClient.query(
      campaignsApi.campaignsMutations.getCampaignDetails,
      {
        campaignId,
      },
    );
    expect(finalDetails.campaign.status).toBe("completed");
    expect(finalDetails.campaign.sent_count).toBe(2);
    expect(finalDetails.campaign.failed_count).toBe(0);
    expect(finalDetails.campaign.last_error).toBeUndefined();
    const retriedChidi = finalDetails.recipients.find(
      (r: { normalized_email: string }) => r.normalized_email === "chidi@example.com",
    );
    expect(retriedChidi?.status).toBe("sent");
    expect(retriedChidi?.error_message).toBeUndefined();

    // Deleting a template unlinks any draft referencing it so re-saving the draft still works.
    const { templateId: tempId } = await adminClient.mutation(
      campaignsApi.campaignsMutations.saveTemplate,
      {
        name: "Temp Draft Template",
        subject: "Hi {{first_name}}",
        html_body: "<p>Draft body</p>",
      },
    );
    const { campaignId: draftWithTplId } = await adminClient.mutation(
      campaignsApi.campaignsMutations.saveCampaignDraft,
      {
        name: "Linked Draft",
        subject: "Hi {{first_name}}",
        template_id: tempId,
        html_body: "<p>Draft body</p>",
        audience_filter: { origin: "all" },
        event_context: {
          event_name: "B.E.S.T Live",
          event_date: "Dec 12",
          event_venue: "Main Hall",
        },
      },
    );
    await adminClient.mutation(campaignsApi.campaignsMutations.deleteTemplate, {
      templateId: tempId,
    });
    const unlinkedDetails = await adminClient.query(
      campaignsApi.campaignsMutations.getCampaignDetails,
      { campaignId: draftWithTplId },
    );
    expect(unlinkedDetails.campaign.template_id).toBeUndefined();
  });
});
