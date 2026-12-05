import {
  type DataModelFromSchemaDefinition,
  type MutationBuilder,
  type QueryBuilder,
  internalMutationGeneric,
  internalQueryGeneric,
  mutationGeneric,
  queryGeneric,
} from "convex/server";
import { ConvexError, v, type GenericId } from "convex/values";
import { computeCampaignOutcomeSummary } from "../src/features/campaigns/schemas.js";
import { evaluateEmailEligibility } from "../src/features/email/eligibility.js";
import { PASSWORD_RESET_TTL_MS } from "../src/features/email/passwordReset.js";
import {
  normalizeEmailAddress,
  resolveResendFromAddress,
} from "../src/features/email/schemas.js";
import type schema from "./schema.js";
import { requireAuthorizedUser } from "./users.js";

type AppDataModel = DataModelFromSchemaDefinition<typeof schema>;
const query = queryGeneric as QueryBuilder<AppDataModel, "public">;
const mutation = mutationGeneric as MutationBuilder<AppDataModel, "public">;
const internalQuery = internalQueryGeneric as QueryBuilder<AppDataModel, "internal">;
const internalMutation = internalMutationGeneric as MutationBuilder<AppDataModel, "internal">;

const vSuppressionReason = v.union(
  v.literal("bounced"),
  v.literal("complained"),
  v.literal("unsubscribed"),
  v.literal("manual"),
);

const vEmailLogKind = v.union(
  v.literal("test"),
  v.literal("campaign"),
  v.literal("automation"),
  v.literal("auth_recovery"),
);

const vEmailLogStatus = v.union(
  v.literal("queued"),
  v.literal("sent"),
  v.literal("delivered"),
  v.literal("delivery_delayed"),
  v.literal("bounced"),
  v.literal("complained"),
  v.literal("blocked_suppressed"),
  v.literal("failed"),
);

export const listEmailDashboard = query({
  args: {},
  handler: async (ctx) => {
    await requireAuthorizedUser(ctx, "campaigns:manage");

    const [allLogs, allSuppressions, allEvents] = await Promise.all([
      ctx.db.query("email_logs").withIndex("by_created_at").order("desc").take(100),
      ctx.db
        .query("email_suppressions")
        .withIndex("by_active_updated_at")
        .order("desc")
        .take(200),
      ctx.db.query("email_events").withIndex("by_received_at").order("desc").take(50),
    ]);

    const summary = {
      total_sent: 0,
      delivered: 0,
      delayed: 0,
      bounced: 0,
      complained: 0,
      blocked_suppressed: 0,
      failed: 0,
      active_suppressions: 0,
      recent_events: allEvents.length,
    };

    for (const log of allLogs) {
      if (log.status === "sent") summary.total_sent += 1;
      else if (log.status === "delivered") {
        summary.total_sent += 1;
        summary.delivered += 1;
      } else if (log.status === "delivery_delayed") {
        summary.total_sent += 1;
        summary.delayed += 1;
      } else if (log.status === "bounced") {
        summary.total_sent += 1;
        summary.bounced += 1;
      } else if (log.status === "complained") {
        summary.total_sent += 1;
        summary.complained += 1;
      } else if (log.status === "blocked_suppressed") {
        summary.blocked_suppressed += 1;
      } else if (log.status === "failed") {
        summary.failed += 1;
      }
    }

    for (const row of allSuppressions) {
      if (row.active) {
        summary.active_suppressions += 1;
      }
    }

    return {
      summary,
      fromAddress: resolveResendFromAddress(process.env.RESEND_FROM_EMAIL),
      logs: allLogs.slice(0, 50),
      suppressions: allSuppressions,
      events: allEvents,
    };
  },
});

export const upsertManualSuppression = mutation({
  args: {
    email: v.string(),
    reason: v.optional(vSuppressionReason),
    note: v.optional(v.string()),
  },
  returns: v.object({ suppressionId: v.id("email_suppressions") }),
  handler: async (ctx, args) => {
    const { user: actor } = await requireAuthorizedUser(ctx, "campaigns:manage");
    const normalizedEmail = normalizeEmailAddress(args.email);
    if (normalizedEmail === null) {
      throw new ConvexError({
        code: "INVALID_EMAIL",
        message: "Enter a valid email address to suppress.",
      });
    }

    const now = Date.now();
    const reason = args.reason ?? "manual";
    const note = args.note?.trim() || undefined;
    const existing = await ctx.db
      .query("email_suppressions")
      .withIndex("by_normalized_email", (q) => q.eq("normalized_email", normalizedEmail))
      .unique();

    let suppressionId: GenericId<"email_suppressions">;
    if (existing !== null) {
      await ctx.db.replace("email_suppressions", existing._id, {
        normalized_email: normalizedEmail,
        reason,
        active: true,
        ...(existing.source_event_id ? { source_event_id: existing.source_event_id } : {}),
        ...(existing.provider_message_id
          ? { provider_message_id: existing.provider_message_id }
          : {}),
        ...(note ? { note } : {}),
        created_by: actor._id,
        created_at: existing.created_at,
        updated_at: now,
      });
      suppressionId = existing._id;
    } else {
      suppressionId = await ctx.db.insert("email_suppressions", {
        normalized_email: normalizedEmail,
        reason,
        active: true,
        ...(note ? { note } : {}),
        created_by: actor._id,
        created_at: now,
        updated_at: now,
      });
    }

    await ctx.db.insert("audit_logs", {
      actor_user_id: actor._id,
      actor_role: actor.role,
      action: "email.suppression_added",
      target_type: "email_suppression",
      target_id: suppressionId,
      metadata: {
        email: normalizedEmail,
        reason,
      },
      created_at: now,
    });

    return { suppressionId };
  },
});

export const setSuppressionStatus = mutation({
  args: {
    suppressionId: v.id("email_suppressions"),
    active: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { user: actor } = await requireAuthorizedUser(ctx, "campaigns:manage");
    const existing = await ctx.db.get("email_suppressions", args.suppressionId);
    if (existing === null) {
      throw new ConvexError({
        code: "SUPPRESSION_NOT_FOUND",
        message: "Suppression record not found.",
      });
    }

    const now = Date.now();
    await ctx.db.patch("email_suppressions", existing._id, {
      active: args.active,
      updated_at: now,
    });

    await ctx.db.insert("audit_logs", {
      actor_user_id: actor._id,
      actor_role: actor.role,
      action: args.active ? "email.suppression_reactivated" : "email.suppression_lifted",
      target_type: "email_suppression",
      target_id: existing._id,
      metadata: {
        email: existing.normalized_email,
        reason: existing.reason,
      },
      created_at: now,
    });

    return null;
  },
});

/**
 * Verifies caller `campaigns:manage` permission plus participant email quality and
 * suppression status before `convex/email.ts` invokes Resend.
 */
export const authorizeAndCheckSend = internalQuery({
  args: {
    recipientEmail: v.string(),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuthorizedUser(ctx, "campaigns:manage");
    const normalizedEmail = normalizeEmailAddress(args.recipientEmail);

    const participant =
      normalizedEmail !== null
        ? await ctx.db
            .query("participants")
            .withIndex("by_normalized_email", (q) => q.eq("normalized_email", normalizedEmail))
            .first()
        : null;

    const suppression =
      normalizedEmail !== null
        ? await ctx.db
            .query("email_suppressions")
            .withIndex("by_normalized_email", (q) => q.eq("normalized_email", normalizedEmail))
            .unique()
        : null;

    const eligibility = evaluateEmailEligibility({
      email: args.recipientEmail,
      participantEmailStatus: participant?.email_status ?? null,
      activeSuppression: suppression,
    });

    return {
      actorId: user._id,
      actorRole: user.role,
      participantId: participant?._id,
      eligibility,
      fromAddress: resolveResendFromAddress(process.env.RESEND_FROM_EMAIL),
    };
  },
});

export const recordEmailAttempt = internalMutation({
  args: {
    recipientEmail: v.string(),
    normalizedEmail: v.string(),
    participantId: v.optional(v.id("participants")),
    campaignId: v.optional(v.id("campaigns")),
    automationId: v.optional(v.id("automations")),
    kind: vEmailLogKind,
    subject: v.string(),
    fromAddress: v.string(),
    status: vEmailLogStatus,
    providerMessageId: v.optional(v.string()),
    errorMessage: v.optional(v.string()),
    idempotencyKey: v.optional(v.string()),
    sentBy: v.optional(v.id("users")),
    actorRole: v.optional(v.string()),
    auditAction: v.optional(v.string()),
  },
  returns: v.object({ logId: v.id("email_logs") }),
  handler: async (ctx, args) => {
    const now = Date.now();
    const logId = await ctx.db.insert("email_logs", {
      recipient_email: args.recipientEmail,
      normalized_email: args.normalizedEmail,
      ...(args.participantId ? { participant_id: args.participantId } : {}),
      ...(args.campaignId ? { campaign_id: args.campaignId } : {}),
      ...(args.automationId ? { automation_id: args.automationId } : {}),
      kind: args.kind,
      subject: args.subject,
      from_address: args.fromAddress,
      status: args.status,
      ...(args.providerMessageId ? { provider_message_id: args.providerMessageId } : {}),
      ...(args.errorMessage ? { error_message: args.errorMessage } : {}),
      ...(args.idempotencyKey ? { idempotency_key: args.idempotencyKey } : {}),
      ...(args.sentBy ? { sent_by: args.sentBy } : {}),
      created_at: now,
      updated_at: now,
    });

    if (args.auditAction) {
      await ctx.db.insert("audit_logs", {
        ...(args.sentBy ? { actor_user_id: args.sentBy } : {}),
        ...(args.actorRole ? { actor_role: args.actorRole } : {}),
        action: args.auditAction,
        target_type: "email_log",
        target_id: logId,
        metadata: {
          recipient: args.normalizedEmail,
          status: args.status,
          ...(args.providerMessageId ? { provider_message_id: args.providerMessageId } : {}),
        },
        created_at: now,
      });
    }

    return { logId };
  },
});

export const STATUS_RANK = {
  queued: 0,
  sent: 1,
  delivery_delayed: 2,
  delivered: 3,
  bounced: 4,
  complained: 5,
  failed: 5,
  blocked_suppressed: 5,
} as const;

export const recordResendWebhookEvent = internalMutation({
  args: {
    svixId: v.string(),
    eventType: v.string(),
    providerMessageId: v.optional(v.string()),
    recipientEmail: v.optional(v.string()),
    nextStatus: v.optional(vEmailLogStatus),
    suppressReason: v.optional(v.union(v.literal("bounced"), v.literal("complained"))),
    note: v.optional(v.string()),
    occurredAt: v.number(),
    payloadSummary: v.record(v.string(), v.string()),
  },
  returns: v.object({
    deduplicated: v.boolean(),
    suppressedEmail: v.optional(v.string()),
  }),
  handler: async (ctx, args) => {
    const existingEvent = await ctx.db
      .query("email_events")
      .withIndex("by_svix_id", (q) => q.eq("svix_id", args.svixId))
      .unique();
    if (existingEvent !== null) {
      return { deduplicated: true };
    }

    const now = Date.now();
    await ctx.db.insert("email_events", {
      svix_id: args.svixId,
      event_type: args.eventType,
      ...(args.providerMessageId ? { provider_message_id: args.providerMessageId } : {}),
      ...(args.recipientEmail ? { recipient_email: args.recipientEmail } : {}),
      payload_summary: args.payloadSummary,
      occurred_at: args.occurredAt,
      received_at: now,
    });

    if (args.providerMessageId && args.nextStatus) {
      const matchingLogs = await ctx.db
        .query("email_logs")
        .withIndex("by_provider_message_id", (q) =>
          q.eq("provider_message_id", args.providerMessageId),
        )
        .collect();
      for (const log of matchingLogs) {
        // Guard against out-of-order Resend webhooks regressing terminal delivery/bounce states.
        if (STATUS_RANK[args.nextStatus] < STATUS_RANK[log.status]) {
          continue;
        }
        await ctx.db.patch("email_logs", log._id, {
          status: args.nextStatus,
          ...(args.note ? { error_message: args.note } : {}),
          updated_at: now,
        });
      }

      const matchingRecipients = await ctx.db
        .query("campaign_recipients")
        .withIndex("by_provider_message_id", (q) =>
          q.eq("provider_message_id", args.providerMessageId),
        )
        .collect();
      const touchedCampaignIds = new Set<GenericId<"campaigns">>();
      for (const recipient of matchingRecipients) {
        if (STATUS_RANK[args.nextStatus] < STATUS_RANK[recipient.status]) {
          continue;
        }
        await ctx.db.patch("campaign_recipients", recipient._id, {
          status: args.nextStatus,
          ...(args.note ? { error_message: args.note } : {}),
          updated_at: now,
        });
        touchedCampaignIds.add(recipient.campaign_id);
      }

      for (const campaignId of touchedCampaignIds) {
        const campaign = await ctx.db.get("campaigns", campaignId);
        if (!campaign || campaign.status === "draft" || campaign.status === "sending") {
          continue;
        }
        const allRecipients = await ctx.db
          .query("campaign_recipients")
          .withIndex("by_campaign_id", (q) => q.eq("campaign_id", campaignId))
          .collect();
        const summary = computeCampaignOutcomeSummary(
          allRecipients.map((row) => row.status),
        );
        await ctx.db.patch("campaigns", campaignId, {
          sent_count: summary.sent_count,
          delivered_count: summary.delivered_count,
          bounced_count: summary.bounced_count,
          failed_count: summary.failed_count,
          updated_at: now,
        });
      }

      if (args.nextStatus !== "queued") {
        const matchingExecutions = await ctx.db
          .query("automation_executions")
          .withIndex("by_provider_message_id", (q) =>
            q.eq("provider_message_id", args.providerMessageId),
          )
          .collect();
        for (const execution of matchingExecutions) {
          const currentRank =
            execution.status in STATUS_RANK
              ? STATUS_RANK[execution.status as keyof typeof STATUS_RANK]
              : 0;
          if (STATUS_RANK[args.nextStatus] < currentRank) {
            continue;
          }
          await ctx.db.patch("automation_executions", execution._id, {
            status: args.nextStatus,
            ...(args.note ? { last_error: args.note } : {}),
            updated_at: now,
          });
        }
      }
    }

    let suppressedEmail: string | undefined;
    if (args.suppressReason && args.recipientEmail) {
      const normalizedEmail = normalizeEmailAddress(args.recipientEmail);
      if (normalizedEmail !== null) {
        suppressedEmail = normalizedEmail;
        const existingSuppression = await ctx.db
          .query("email_suppressions")
          .withIndex("by_normalized_email", (q) =>
            q.eq("normalized_email", normalizedEmail),
          )
          .unique();

        let suppressionId: GenericId<"email_suppressions">;
        if (existingSuppression !== null) {
          await ctx.db.replace("email_suppressions", existingSuppression._id, {
            normalized_email: normalizedEmail,
            reason: args.suppressReason,
            active: true,
            source_event_id: args.svixId,
            ...(args.providerMessageId
              ? { provider_message_id: args.providerMessageId }
              : {}),
            ...(args.note ? { note: args.note } : {}),
            ...(existingSuppression.created_by
              ? { created_by: existingSuppression.created_by }
              : {}),
            created_at: existingSuppression.created_at,
            updated_at: now,
          });
          suppressionId = existingSuppression._id;
        } else {
          suppressionId = await ctx.db.insert("email_suppressions", {
            normalized_email: normalizedEmail,
            reason: args.suppressReason,
            active: true,
            source_event_id: args.svixId,
            ...(args.providerMessageId
              ? { provider_message_id: args.providerMessageId }
              : {}),
            ...(args.note ? { note: args.note } : {}),
            created_at: now,
            updated_at: now,
          });
        }

        await ctx.db.insert("audit_logs", {
          action: "email.auto_suppressed",
          target_type: "email_suppression",
          target_id: suppressionId,
          metadata: {
            email: normalizedEmail,
            reason: args.suppressReason,
            svix_id: args.svixId,
          },
          created_at: now,
        });
      }
    }

    return {
      deduplicated: false,
      ...(suppressedEmail ? { suppressedEmail } : {}),
    };
  },
});

export const createPasswordResetChallenge = internalMutation({
  args: {
    email: v.string(),
    tokenHash: v.string(),
  },
  returns: v.union(
    v.object({
      shouldSend: v.literal(true),
      userId: v.id("users"),
      recipientEmail: v.string(),
      recipientName: v.string(),
      fromAddress: v.string(),
    }),
    v.object({
      shouldSend: v.literal(false),
    }),
  ),
  handler: async (ctx, args) => {
    const normalizedEmail = normalizeEmailAddress(args.email);
    if (normalizedEmail === null) {
      return { shouldSend: false as const };
    }

    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", normalizedEmail))
      .unique();
    if (user === null || user.status !== "active") {
      return { shouldSend: false as const };
    }

    const now = Date.now();
    // Invalidate earlier unused tokens for this user so only the newest reset link stays valid.
    const existingTokens = await ctx.db
      .query("password_reset_tokens")
      .withIndex("by_user_id", (q) => q.eq("user_id", user._id))
      .collect();

    const recentWindowCount = existingTokens.filter(
      (token) => token.created_at > now - PASSWORD_RESET_TTL_MS,
    ).length;
    if (recentWindowCount >= 5) {
      return { shouldSend: false as const };
    }

    for (const oldToken of existingTokens) {
      if (oldToken.used_at === undefined && oldToken.expires_at > now) {
        await ctx.db.patch("password_reset_tokens", oldToken._id, {
          used_at: now,
        });
      }
    }

    await ctx.db.insert("password_reset_tokens", {
      user_id: user._id,
      normalized_email: normalizedEmail,
      token_hash: args.tokenHash,
      expires_at: now + PASSWORD_RESET_TTL_MS,
      created_at: now,
    });

    await ctx.db.insert("audit_logs", {
      actor_user_id: user._id,
      actor_role: user.role,
      action: "auth.password_reset_requested",
      target_type: "user",
      target_id: user._id,
      metadata: {
        email: normalizedEmail,
      },
      created_at: now,
    });

    return {
      shouldSend: true as const,
      userId: user._id,
      recipientEmail: user.email,
      recipientName: user.name,
      fromAddress: resolveResendFromAddress(process.env.RESEND_FROM_EMAIL),
    };
  },
});
