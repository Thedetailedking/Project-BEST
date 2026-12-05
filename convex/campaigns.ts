"use node";

import {
  actionGeneric,
  makeFunctionReference,
  type ActionBuilder,
  type DataModelFromSchemaDefinition,
  type GenericActionCtx,
} from "convex/server";
import { ConvexError, v, type GenericId } from "convex/values";
import {
  CampaignTestSendSchema,
  DEFAULT_EVENT_CONTEXT,
  type EventContext,
} from "../src/features/campaigns/schemas.js";
import {
  findUnsupportedVariables,
  renderCampaignMessage,
} from "../src/features/campaigns/template.js";
import {
  sendBatchViaResend,
  sendViaResend,
} from "../src/features/email/adapter.js";
import type { EmailLogKind, EmailLogStatus } from "../src/features/email/schemas.js";
import type schema from "./schema.js";

type AppDataModel = DataModelFromSchemaDefinition<typeof schema>;
const action = actionGeneric as ActionBuilder<AppDataModel, "public">;

interface PreparedRecipient {
  recipientId: GenericId<"campaign_recipients">;
  participantId: GenericId<"participants">;
  recipientEmail: string;
  normalizedEmail: string;
  fullName: string;
  firstName?: string;
  idempotencyKey: string;
  attemptNumber: number;
}

interface PreparedCampaignPayload {
  actorId: GenericId<"users">;
  actorRole: string;
  campaign: {
    _id: GenericId<"campaigns">;
    name: string;
    subject: string;
    from_address: string;
    reply_to?: string;
    html_body: string;
    text_body?: string;
    event_context: EventContext;
  };
  recipients: PreparedRecipient[];
  fallbackSummary?: {
    sent_count: number;
    delivered_count: number;
    bounced_count: number;
    failed_count: number;
    campaign_status: "completed" | "partial" | "failed";
  };
}

const authorizeCampaignTestSendRef = makeFunctionReference<
  "query",
  { recipientEmail: string },
  {
    actorId: GenericId<"users">;
    actorRole: string;
    participantId?: GenericId<"participants">;
    eligibility:
      | { eligible: true; normalizedEmail: string }
      | {
          eligible: false;
          normalizedEmail: string | null;
          reason: "INVALID_EMAIL" | "PARTICIPANT_EMAIL_UNUSABLE" | "SUPPRESSED";
          suppressionReason?: "bounced" | "complained" | "unsubscribed" | "manual";
          message: string;
        };
    fromAddress: string;
  }
>("campaignsMutations:authorizeCampaignTestSend");

const recordEmailAttemptRef = makeFunctionReference<
  "mutation",
  {
    recipientEmail: string;
    normalizedEmail: string;
    participantId?: GenericId<"participants">;
    campaignId?: GenericId<"campaigns">;
    kind: EmailLogKind;
    subject: string;
    fromAddress: string;
    status: EmailLogStatus;
    providerMessageId?: string;
    errorMessage?: string;
    idempotencyKey?: string;
    sentBy?: GenericId<"users">;
    actorRole?: string;
    auditAction?: string;
  },
  { logId: GenericId<"email_logs"> }
>("emailMutations:recordEmailAttempt");

const prepareCampaignDispatchRef = makeFunctionReference<
  "mutation",
  { campaignId: GenericId<"campaigns"> },
  PreparedCampaignPayload
>("campaignsMutations:prepareCampaignDispatch");

const prepareCampaignRetryRef = makeFunctionReference<
  "mutation",
  { campaignId: GenericId<"campaigns"> },
  PreparedCampaignPayload
>("campaignsMutations:prepareCampaignRetry");

const recordCampaignBatchOutcomesRef = makeFunctionReference<
  "mutation",
  {
    campaignId: GenericId<"campaigns">;
    actorId: GenericId<"users">;
    actorRole: string;
    fromAddress: string;
    isRetry: boolean;
    outcomes: Array<{
      recipientId: GenericId<"campaign_recipients">;
      participantId: GenericId<"participants">;
      recipientEmail: string;
      normalizedEmail: string;
      subject: string;
      idempotencyKey: string;
      attemptNumber: number;
      ok: boolean;
      providerMessageId?: string;
      errorMessage?: string;
    }>;
  },
  {
    sent_count: number;
    delivered_count: number;
    bounced_count: number;
    failed_count: number;
    campaign_status: "completed" | "partial" | "failed";
  }
>("campaignsMutations:recordCampaignBatchOutcomes");

export const sendCampaignTestEmail = action({
  args: {
    to: v.string(),
    subject: v.string(),
    reply_to: v.optional(v.string()),
    html_body: v.string(),
    text_body: v.optional(v.string()),
    event_context: v.optional(
      v.object({
        event_name: v.string(),
        event_date: v.string(),
        event_venue: v.string(),
      }),
    ),
    sample_first_name: v.optional(v.string()),
    sample_full_name: v.optional(v.string()),
  },
  returns: v.object({
    ok: v.boolean(),
    status: v.union(
      v.literal("sent"),
      v.literal("blocked_suppressed"),
      v.literal("failed"),
    ),
    messageId: v.optional(v.string()),
    message: v.string(),
  }),
  handler: async (ctx, args) => {
    const parsed = CampaignTestSendSchema.safeParse({
      ...args,
      event_context: args.event_context ?? DEFAULT_EVENT_CONTEXT,
    });
    if (!parsed.success) {
      throw new ConvexError({
        code: "INVALID_CAMPAIGN_TEST_INPUT",
        message: parsed.error.issues[0]?.message ?? "Invalid campaign test email input.",
      });
    }

    const unsupported = findUnsupportedVariables({
      subject: parsed.data.subject,
      htmlBody: parsed.data.html_body,
      textBody: parsed.data.text_body,
    });
    if (unsupported.length > 0) {
      throw new ConvexError({
        code: "UNSUPPORTED_TEMPLATE_VARIABLE",
        message: `Unsupported or malformed template variable(s): ${unsupported.join(", ")}.`,
      });
    }

    const authCheck = await ctx.runQuery(authorizeCampaignTestSendRef, {
      recipientEmail: parsed.data.to,
    });

    const rendered = renderCampaignMessage(
      {
        subject: parsed.data.subject,
        htmlBody: parsed.data.html_body,
        textBody: parsed.data.text_body,
      },
      {
        first_name: parsed.data.sample_first_name,
        full_name: parsed.data.sample_full_name ?? "Ada Okafor",
      },
      parsed.data.event_context,
    );

    if (!authCheck.eligibility.eligible) {
      if (authCheck.eligibility.normalizedEmail) {
        await ctx.runMutation(recordEmailAttemptRef, {
          recipientEmail: parsed.data.to.trim(),
          normalizedEmail: authCheck.eligibility.normalizedEmail,
          ...(authCheck.participantId ? { participantId: authCheck.participantId } : {}),
          kind: "test",
          subject: `[Test] ${rendered.subject}`,
          fromAddress: authCheck.fromAddress,
          status: "blocked_suppressed",
          errorMessage: authCheck.eligibility.message,
          sentBy: authCheck.actorId,
          actorRole: authCheck.actorRole,
          auditAction: "email.campaign_test_blocked",
        });
      }

      return {
        ok: false,
        status: "blocked_suppressed" as const,
        message: authCheck.eligibility.message,
      };
    }

    const sendResult = await sendViaResend({
      apiKey: process.env.RESEND_API_KEY ?? "",
      from: authCheck.fromAddress,
      to: authCheck.eligibility.normalizedEmail,
      ...(parsed.data.reply_to ? { replyTo: parsed.data.reply_to } : {}),
      subject: `[Test] ${rendered.subject}`,
      html: rendered.html,
      text: rendered.text,
    });

    if (!sendResult.ok) {
      await ctx.runMutation(recordEmailAttemptRef, {
        recipientEmail: parsed.data.to.trim(),
        normalizedEmail: authCheck.eligibility.normalizedEmail,
        ...(authCheck.participantId ? { participantId: authCheck.participantId } : {}),
        kind: "test",
        subject: `[Test] ${rendered.subject}`,
        fromAddress: authCheck.fromAddress,
        status: "failed",
        errorMessage: sendResult.errorMessage,
        sentBy: authCheck.actorId,
        actorRole: authCheck.actorRole,
        auditAction: "email.campaign_test_failed",
      });

      return {
        ok: false,
        status: "failed" as const,
        message: sendResult.errorMessage,
      };
    }

    await ctx.runMutation(recordEmailAttemptRef, {
      recipientEmail: parsed.data.to.trim(),
      normalizedEmail: authCheck.eligibility.normalizedEmail,
      ...(authCheck.participantId ? { participantId: authCheck.participantId } : {}),
      kind: "test",
      subject: `[Test] ${rendered.subject}`,
      fromAddress: authCheck.fromAddress,
      status: "sent",
      providerMessageId: sendResult.messageId,
      sentBy: authCheck.actorId,
      actorRole: authCheck.actorRole,
      auditAction: "email.campaign_test_sent",
    });

    return {
      ok: true,
      status: "sent" as const,
      messageId: sendResult.messageId,
      message: `Campaign test email queued (${sendResult.messageId}).`,
    };
  },
});

async function executeCampaignBatchSend(
  ctx: GenericActionCtx<AppDataModel>,
  prepared: PreparedCampaignPayload,
  isRetry: boolean,
  idempotencyPrefix: string,
) {
  const renderedMessages = prepared.recipients.map((recipient) => {
    const rendered = renderCampaignMessage(
      {
        subject: prepared.campaign.subject,
        htmlBody: prepared.campaign.html_body,
        textBody: prepared.campaign.text_body,
      },
      {
        first_name: recipient.firstName,
        full_name: recipient.fullName,
      },
      prepared.campaign.event_context,
    );
    return { recipient, rendered };
  });

  let batchResults;
  try {
    batchResults = await sendBatchViaResend({
      apiKey: process.env.RESEND_API_KEY ?? "",
      idempotencyPrefix,
      emails: renderedMessages.map(({ recipient, rendered }) => ({
        from: prepared.campaign.from_address,
        to: recipient.normalizedEmail,
        ...(prepared.campaign.reply_to ? { replyTo: prepared.campaign.reply_to } : {}),
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      })),
    });
  } catch (error) {
    const fallbackError =
      error instanceof Error ? error.message : "Unexpected error calling Resend batch API.";
    batchResults = renderedMessages.map(() => ({
      ok: false as const,
      errorMessage: fallbackError,
    }));
  }

  const outcomes = renderedMessages.map(({ recipient, rendered }, idx) => {
    const result = batchResults[idx] ?? {
      ok: false as const,
      errorMessage: "Missing batch response item.",
    };
    return {
      recipientId: recipient.recipientId,
      participantId: recipient.participantId,
      recipientEmail: recipient.recipientEmail,
      normalizedEmail: recipient.normalizedEmail,
      subject: rendered.subject,
      idempotencyKey: recipient.idempotencyKey,
      attemptNumber: recipient.attemptNumber,
      ok: result.ok,
      ...(result.ok ? { providerMessageId: result.messageId } : {}),
      ...(!result.ok ? { errorMessage: result.errorMessage } : {}),
    };
  });

  const summary = await ctx.runMutation(recordCampaignBatchOutcomesRef, {
    campaignId: prepared.campaign._id,
    actorId: prepared.actorId,
    actorRole: prepared.actorRole,
    fromAddress: prepared.campaign.from_address,
    isRetry,
    outcomes,
  });

  return summary;
}

export const dispatchCampaign = action({
  args: {
    campaignId: v.id("campaigns"),
  },
  returns: v.object({
    status: v.union(v.literal("completed"), v.literal("partial"), v.literal("failed")),
    sent_count: v.number(),
    delivered_count: v.number(),
    bounced_count: v.number(),
    failed_count: v.number(),
  }),
  handler: async (ctx, args) => {
    const prepared = await ctx.runMutation(prepareCampaignDispatchRef, {
      campaignId: args.campaignId,
    });
    const summary = await executeCampaignBatchSend(
      ctx,
      prepared,
      false,
      `campaign:${args.campaignId}:d1`,
    );

    return {
      status: summary.campaign_status,
      sent_count: summary.sent_count,
      delivered_count: summary.delivered_count,
      bounced_count: summary.bounced_count,
      failed_count: summary.failed_count,
    };
  },
});

export const retryFailedCampaignRecipients = action({
  args: {
    campaignId: v.id("campaigns"),
  },
  returns: v.object({
    retriedCount: v.number(),
    status: v.union(v.literal("completed"), v.literal("partial"), v.literal("failed")),
    sent_count: v.number(),
    failed_count: v.number(),
  }),
  handler: async (ctx, args) => {
    const prepared = await ctx.runMutation(prepareCampaignRetryRef, {
      campaignId: args.campaignId,
    });

    if (prepared.recipients.length === 0) {
      return {
        retriedCount: 0,
        status: prepared.fallbackSummary?.campaign_status ?? ("partial" as const),
        sent_count: prepared.fallbackSummary?.sent_count ?? 0,
        failed_count: prepared.fallbackSummary?.failed_count ?? 0,
      };
    }

    const summary = await executeCampaignBatchSend(
      ctx,
      prepared,
      true,
      `campaign:${args.campaignId}:retry:${Date.now()}`,
    );

    return {
      retriedCount: prepared.recipients.length,
      status: summary.campaign_status,
      sent_count: summary.sent_count,
      failed_count: summary.failed_count,
    };
  },
});
