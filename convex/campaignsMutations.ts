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
import { resolveCampaignAudience } from "../src/features/campaigns/audience.js";
import {
  CampaignInputSchema,
  DEFAULT_EVENT_CONTEXT,
  TemplateInputSchema,
  computeCampaignOutcomeSummary,
} from "../src/features/campaigns/schemas.js";
import {
  extractTemplateVariables,
  findUnsupportedVariables,
  renderCampaignMessage,
} from "../src/features/campaigns/template.js";
import { evaluateEmailEligibility } from "../src/features/email/eligibility.js";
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

const vAudienceFilter = v.object({
  origin: v.optional(v.union(v.literal("all"), v.literal("sheet"), v.literal("walk_in"))),
  registration_source: v.optional(v.string()),
  team_department: v.optional(v.string()),
  referrer: v.optional(v.string()),
  only_consented: v.optional(v.boolean()),
});

const vEventContext = v.object({
  event_name: v.string(),
  event_date: v.string(),
  event_venue: v.string(),
});

function assertTemplateSyntaxValid(parts: {
  subject: string;
  htmlBody: string;
  textBody?: string;
}): void {
  const unsupported = findUnsupportedVariables(parts);
  if (unsupported.length > 0) {
    throw new ConvexError({
      code: "UNSUPPORTED_TEMPLATE_VARIABLE",
      message: `Unsupported or malformed template variable(s): ${unsupported.join(", ")}.`,
    });
  }
}

export const listCampaignWorkspace = query({
  args: {},
  handler: async (ctx) => {
    await requireAuthorizedUser(ctx, "campaigns:manage");

    const [campaigns, templates, participants] = await Promise.all([
      ctx.db.query("campaigns").withIndex("by_created_at").order("desc").take(50),
      ctx.db.query("email_templates").withIndex("by_updated_at").order("desc").take(100),
      ctx.db.query("participants").collect(),
    ]);

    const sources = new Set<string>();
    const departments = new Set<string>();
    const referrers = new Set<string>();
    for (const participant of participants) {
      if (participant.registration_source) sources.add(participant.registration_source);
      if (participant.team_department) departments.add(participant.team_department);
      if (participant.referrer) referrers.add(participant.referrer);
    }

    let totalSent = 0;
    let totalDelivered = 0;
    for (const campaign of campaigns) {
      totalSent += campaign.sent_count;
      totalDelivered += campaign.delivered_count;
    }

    return {
      summary: {
        total_campaigns: campaigns.length,
        total_sent: totalSent,
        total_delivered: totalDelivered,
        total_templates: templates.length,
      },
      fromAddress: resolveResendFromAddress(process.env.RESEND_FROM_EMAIL),
      campaigns,
      templates,
      facets: {
        sources: [...sources].sort(),
        departments: [...departments].sort(),
        referrers: [...referrers].sort(),
      },
    };
  },
});

export const previewCampaignAudience = query({
  args: {
    audience_filter: vAudienceFilter,
    subject: v.optional(v.string()),
    html_body: v.optional(v.string()),
    text_body: v.optional(v.string()),
    event_context: v.optional(vEventContext),
  },
  handler: async (ctx, args) => {
    await requireAuthorizedUser(ctx, "campaigns:manage");

    const [participants, activeSuppressions] = await Promise.all([
      ctx.db.query("participants").collect(),
      ctx.db
        .query("email_suppressions")
        .withIndex("by_active_updated_at", (q) => q.eq("active", true))
        .collect(),
    ]);

    const audience = resolveCampaignAudience(
      participants,
      activeSuppressions,
      args.audience_filter,
    );

    let renderedPreview: {
      subject: string;
      html: string;
      text: string;
      sampleName: string;
      sampleEmail: string;
    } | null = null;
    let templateError: string | null = null;

    if (args.subject?.trim() && args.html_body?.trim()) {
      const sample = audience.sampleRecipients[0];
      try {
        const rendered = renderCampaignMessage(
          {
            subject: args.subject,
            htmlBody: args.html_body,
            textBody: args.text_body,
          },
          {
            first_name: sample?.firstName,
            full_name: sample?.fullName ?? "Ada Okafor",
          },
          args.event_context ?? DEFAULT_EVENT_CONTEXT,
        );
        renderedPreview = {
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
          sampleName: sample?.fullName ?? "Ada Okafor (sample fallback)",
          sampleEmail: sample?.normalizedEmail ?? "sample@example.com",
        };
      } catch (error) {
        templateError =
          error instanceof Error ? error.message : "Invalid template placeholder.";
      }
    }

    return {
      matchedCount: audience.matchedCount,
      eligibleCount: audience.eligibleCount,
      excluded: audience.excluded,
      sampleRecipients: audience.sampleRecipients,
      renderedPreview,
      templateError,
    };
  },
});

export const getCampaignDetails = query({
  args: {
    campaignId: v.id("campaigns"),
  },
  handler: async (ctx, args) => {
    await requireAuthorizedUser(ctx, "campaigns:manage");

    const campaign = await ctx.db.get("campaigns", args.campaignId);
    if (!campaign) {
      throw new ConvexError({
        code: "CAMPAIGN_NOT_FOUND",
        message: "Campaign not found.",
      });
    }

    const recipients = await ctx.db
      .query("campaign_recipients")
      .withIndex("by_campaign_id", (q) => q.eq("campaign_id", args.campaignId))
      .take(500);

    return {
      campaign,
      recipients,
    };
  },
});

export const saveTemplate = mutation({
  args: {
    templateId: v.optional(v.id("email_templates")),
    name: v.string(),
    subject: v.string(),
    html_body: v.string(),
    text_body: v.optional(v.string()),
  },
  returns: v.object({ templateId: v.id("email_templates") }),
  handler: async (ctx, args) => {
    const { user: actor } = await requireAuthorizedUser(ctx, "campaigns:manage");
    const parsed = TemplateInputSchema.safeParse(args);
    if (!parsed.success) {
      throw new ConvexError({
        code: "INVALID_TEMPLATE_INPUT",
        message: parsed.error.issues[0]?.message ?? "Invalid template fields.",
      });
    }

    const cleanText = parsed.data.text_body?.trim() || undefined;
    assertTemplateSyntaxValid({
      subject: parsed.data.subject,
      htmlBody: parsed.data.html_body,
      textBody: cleanText,
    });

    const usedVariables = [
      ...new Set([
        ...extractTemplateVariables(parsed.data.subject),
        ...extractTemplateVariables(parsed.data.html_body),
        ...extractTemplateVariables(cleanText ?? ""),
      ]),
    ];

    const now = Date.now();
    let templateId: GenericId<"email_templates">;
    let auditAction = "campaign.template_created";

    if (args.templateId) {
      const existing = await ctx.db.get("email_templates", args.templateId);
      if (!existing) {
        throw new ConvexError({
          code: "TEMPLATE_NOT_FOUND",
          message: "Template not found.",
        });
      }
      await ctx.db.replace("email_templates", existing._id, {
        name: parsed.data.name,
        subject: parsed.data.subject,
        html_body: parsed.data.html_body,
        ...(cleanText ? { text_body: cleanText } : {}),
        supported_variables: usedVariables,
        created_by: existing.created_by,
        updated_by: actor._id,
        created_at: existing.created_at,
        updated_at: now,
      });
      templateId = existing._id;
      auditAction = "campaign.template_updated";
    } else {
      templateId = await ctx.db.insert("email_templates", {
        name: parsed.data.name,
        subject: parsed.data.subject,
        html_body: parsed.data.html_body,
        ...(cleanText ? { text_body: cleanText } : {}),
        supported_variables: usedVariables,
        created_by: actor._id,
        updated_by: actor._id,
        created_at: now,
        updated_at: now,
      });
    }

    await ctx.db.insert("audit_logs", {
      actor_user_id: actor._id,
      actor_role: actor.role,
      action: auditAction,
      target_type: "email_template",
      target_id: templateId,
      metadata: {
        name: parsed.data.name,
      },
      created_at: now,
    });

    return { templateId };
  },
});

export const deleteTemplate = mutation({
  args: {
    templateId: v.id("email_templates"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { user: actor } = await requireAuthorizedUser(ctx, "campaigns:manage");
    const existing = await ctx.db.get("email_templates", args.templateId);
    if (!existing) {
      throw new ConvexError({
        code: "TEMPLATE_NOT_FOUND",
        message: "Template not found.",
      });
    }

    const drafts = await ctx.db
      .query("campaigns")
      .withIndex("by_status", (q) => q.eq("status", "draft"))
      .collect();
    const now = Date.now();
    for (const draft of drafts) {
      if (draft.template_id === existing._id) {
        await ctx.db.patch("campaigns", draft._id, {
          template_id: undefined,
          updated_at: now,
        });
      }
    }

    await ctx.db.delete("email_templates", existing._id);
    await ctx.db.insert("audit_logs", {
      actor_user_id: actor._id,
      actor_role: actor.role,
      action: "campaign.template_deleted",
      target_type: "email_template",
      target_id: existing._id,
      metadata: { name: existing.name },
      created_at: now,
    });
    return null;
  },
});

export const saveCampaignDraft = mutation({
  args: {
    campaignId: v.optional(v.id("campaigns")),
    name: v.string(),
    subject: v.string(),
    reply_to: v.optional(v.string()),
    template_id: v.optional(v.id("email_templates")),
    html_body: v.string(),
    text_body: v.optional(v.string()),
    audience_filter: vAudienceFilter,
    event_context: vEventContext,
  },
  returns: v.object({
    campaignId: v.id("campaigns"),
    eligibleCount: v.number(),
  }),
  handler: async (ctx, args) => {
    const { user: actor } = await requireAuthorizedUser(ctx, "campaigns:manage");
    const parsed = CampaignInputSchema.safeParse(args);
    if (!parsed.success) {
      throw new ConvexError({
        code: "INVALID_CAMPAIGN_INPUT",
        message: parsed.error.issues[0]?.message ?? "Invalid campaign fields.",
      });
    }

    const cleanText = parsed.data.text_body?.trim() || undefined;
    const cleanReplyTo = parsed.data.reply_to?.trim() || undefined;
    assertTemplateSyntaxValid({
      subject: parsed.data.subject,
      htmlBody: parsed.data.html_body,
      textBody: cleanText,
    });

    if (args.template_id) {
      const template = await ctx.db.get("email_templates", args.template_id);
      if (!template) {
        throw new ConvexError({
          code: "TEMPLATE_NOT_FOUND",
          message: "Referenced template does not exist.",
        });
      }
    }

    const [participants, activeSuppressions] = await Promise.all([
      ctx.db.query("participants").collect(),
      ctx.db
        .query("email_suppressions")
        .withIndex("by_active_updated_at", (q) => q.eq("active", true))
        .collect(),
    ]);

    const audience = resolveCampaignAudience(
      participants,
      activeSuppressions,
      parsed.data.audience_filter,
    );

    const fromAddress = resolveResendFromAddress(process.env.RESEND_FROM_EMAIL);
    const now = Date.now();
    const filterDoc = {
      origin: parsed.data.audience_filter.origin,
      ...(parsed.data.audience_filter.registration_source
        ? { registration_source: parsed.data.audience_filter.registration_source }
        : {}),
      ...(parsed.data.audience_filter.team_department
        ? { team_department: parsed.data.audience_filter.team_department }
        : {}),
      ...(parsed.data.audience_filter.referrer
        ? { referrer: parsed.data.audience_filter.referrer }
        : {}),
      only_consented: parsed.data.audience_filter.only_consented,
    };

    let campaignId: GenericId<"campaigns">;
    let auditAction = "campaign.draft_created";

    if (args.campaignId) {
      const existing = await ctx.db.get("campaigns", args.campaignId);
      if (!existing) {
        throw new ConvexError({
          code: "CAMPAIGN_NOT_FOUND",
          message: "Campaign not found.",
        });
      }
      if (existing.status !== "draft") {
        throw new ConvexError({
          code: "CAMPAIGN_LOCKED",
          message: "Only draft campaigns can be modified.",
        });
      }

      await ctx.db.replace("campaigns", existing._id, {
        name: parsed.data.name,
        subject: parsed.data.subject,
        from_address: fromAddress,
        ...(cleanReplyTo ? { reply_to: cleanReplyTo } : {}),
        ...(args.template_id ? { template_id: args.template_id } : {}),
        html_body: parsed.data.html_body,
        ...(cleanText ? { text_body: cleanText } : {}),
        audience_filter: filterDoc,
        event_context: parsed.data.event_context,
        status: "draft",
        recipient_snapshot_count: audience.eligibleCount,
        excluded_counts: audience.excluded,
        sent_count: 0,
        delivered_count: 0,
        bounced_count: 0,
        failed_count: 0,
        created_by: existing.created_by,
        created_at: existing.created_at,
        updated_at: now,
      });
      campaignId = existing._id;
      auditAction = "campaign.draft_updated";
    } else {
      campaignId = await ctx.db.insert("campaigns", {
        name: parsed.data.name,
        subject: parsed.data.subject,
        from_address: fromAddress,
        ...(cleanReplyTo ? { reply_to: cleanReplyTo } : {}),
        ...(args.template_id ? { template_id: args.template_id } : {}),
        html_body: parsed.data.html_body,
        ...(cleanText ? { text_body: cleanText } : {}),
        audience_filter: filterDoc,
        event_context: parsed.data.event_context,
        status: "draft",
        recipient_snapshot_count: audience.eligibleCount,
        excluded_counts: audience.excluded,
        sent_count: 0,
        delivered_count: 0,
        bounced_count: 0,
        failed_count: 0,
        created_by: actor._id,
        created_at: now,
        updated_at: now,
      });
    }

    await ctx.db.insert("audit_logs", {
      actor_user_id: actor._id,
      actor_role: actor.role,
      action: auditAction,
      target_type: "campaign",
      target_id: campaignId,
      metadata: {
        name: parsed.data.name,
        eligible_count: String(audience.eligibleCount),
      },
      created_at: now,
    });

    return {
      campaignId,
      eligibleCount: audience.eligibleCount,
    };
  },
});

export const deleteCampaignDraft = mutation({
  args: {
    campaignId: v.id("campaigns"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { user: actor } = await requireAuthorizedUser(ctx, "campaigns:manage");
    const existing = await ctx.db.get("campaigns", args.campaignId);
    if (!existing) {
      throw new ConvexError({
        code: "CAMPAIGN_NOT_FOUND",
        message: "Campaign not found.",
      });
    }
    if (existing.status !== "draft") {
      throw new ConvexError({
        code: "CAMPAIGN_LOCKED",
        message: "Dispatched campaigns cannot be deleted.",
      });
    }

    await ctx.db.delete("campaigns", existing._id);
    await ctx.db.insert("audit_logs", {
      actor_user_id: actor._id,
      actor_role: actor.role,
      action: "campaign.draft_deleted",
      target_type: "campaign",
      target_id: existing._id,
      metadata: { name: existing.name },
      created_at: Date.now(),
    });
    return null;
  },
});

export const authorizeCampaignTestSend = internalQuery({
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

/**
 * Atomically transitions a draft campaign to `sending` and snapshots deduplicated
 * eligible recipients so concurrent double-clicks cannot duplicate bulk sends.
 */
export const prepareCampaignDispatch = internalMutation({
  args: {
    campaignId: v.id("campaigns"),
  },
  handler: async (ctx, args) => {
    const { user: actor } = await requireAuthorizedUser(ctx, "campaigns:manage");
    const campaign = await ctx.db.get("campaigns", args.campaignId);
    if (!campaign) {
      throw new ConvexError({
        code: "CAMPAIGN_NOT_FOUND",
        message: "Campaign not found.",
      });
    }
    if (campaign.status !== "draft") {
      throw new ConvexError({
        code: "CAMPAIGN_ALREADY_DISPATCHED",
        message: `Campaign is already in "${campaign.status}" state and cannot be dispatched again.`,
      });
    }

    assertTemplateSyntaxValid({
      subject: campaign.subject,
      htmlBody: campaign.html_body,
      textBody: campaign.text_body,
    });

    const [participants, activeSuppressions] = await Promise.all([
      ctx.db.query("participants").collect(),
      ctx.db
        .query("email_suppressions")
        .withIndex("by_active_updated_at", (q) => q.eq("active", true))
        .collect(),
    ]);

    const audience = resolveCampaignAudience(
      participants,
      activeSuppressions,
      campaign.audience_filter,
    );

    if (audience.eligibleCount === 0) {
      throw new ConvexError({
        code: "NO_ELIGIBLE_RECIPIENTS",
        message: "Zero eligible recipients match this campaign filter.",
      });
    }

    const now = Date.now();
    await ctx.db.patch("campaigns", campaign._id, {
      status: "sending",
      recipient_snapshot_count: audience.eligibleCount,
      excluded_counts: audience.excluded,
      sent_by: actor._id,
      sent_at: now,
      updated_at: now,
    });

    const dispatchQueue: Array<{
      recipientId: GenericId<"campaign_recipients">;
      participantId: GenericId<"participants">;
      recipientEmail: string;
      normalizedEmail: string;
      fullName: string;
      firstName?: string;
      idempotencyKey: string;
      attemptNumber: number;
    }> = [];

    for (const recipient of audience.eligibleRecipients) {
      const idempotencyKey = `campaign:${campaign._id}:${recipient.normalizedEmail}`;
      const existing = await ctx.db
        .query("campaign_recipients")
        .withIndex("by_idempotency_key", (q) => q.eq("idempotency_key", idempotencyKey))
        .unique();
      if (existing !== null) {
        continue;
      }

      const recipientId = await ctx.db.insert("campaign_recipients", {
        campaign_id: campaign._id,
        participant_id: recipient.participantId as GenericId<"participants">,
        recipient_email: recipient.recipientEmail,
        normalized_email: recipient.normalizedEmail,
        full_name: recipient.fullName,
        idempotency_key: idempotencyKey,
        status: "queued",
        attempts: 0,
        created_at: now,
        updated_at: now,
      });

      dispatchQueue.push({
        recipientId,
        participantId: recipient.participantId as GenericId<"participants">,
        recipientEmail: recipient.recipientEmail,
        normalizedEmail: recipient.normalizedEmail,
        fullName: recipient.fullName,
        ...(recipient.firstName ? { firstName: recipient.firstName } : {}),
        idempotencyKey,
        attemptNumber: 1,
      });
    }

    await ctx.db.insert("audit_logs", {
      actor_user_id: actor._id,
      actor_role: actor.role,
      action: "campaign.dispatch_started",
      target_type: "campaign",
      target_id: campaign._id,
      metadata: {
        name: campaign.name,
        eligible_count: String(dispatchQueue.length),
      },
      created_at: now,
    });

    return {
      actorId: actor._id,
      actorRole: actor.role,
      campaign: {
        _id: campaign._id,
        name: campaign.name,
        subject: campaign.subject,
        from_address: campaign.from_address,
        reply_to: campaign.reply_to,
        html_body: campaign.html_body,
        text_body: campaign.text_body,
        event_context: campaign.event_context,
      },
      recipients: dispatchQueue,
    };
  },
});

/**
 * Selects only `failed` campaign recipients for retry and blocks any recipients
 * that became suppressed since the initial send, never touching sent/delivered rows.
 */
export const prepareCampaignRetry = internalMutation({
  args: {
    campaignId: v.id("campaigns"),
  },
  handler: async (ctx, args) => {
    const { user: actor } = await requireAuthorizedUser(ctx, "campaigns:manage");
    const campaign = await ctx.db.get("campaigns", args.campaignId);
    if (!campaign) {
      throw new ConvexError({
        code: "CAMPAIGN_NOT_FOUND",
        message: "Campaign not found.",
      });
    }
    if (campaign.status !== "partial" && campaign.status !== "failed") {
      throw new ConvexError({
        code: "CAMPAIGN_NOT_RETRYABLE",
        message: "Only partial or failed campaigns have failed recipients to retry.",
      });
    }

    const failedRows = await ctx.db
      .query("campaign_recipients")
      .withIndex("by_campaign_status", (q) =>
        q.eq("campaign_id", campaign._id).eq("status", "failed"),
      )
      .collect();

    if (failedRows.length === 0) {
      throw new ConvexError({
        code: "NO_FAILED_RECIPIENTS",
        message: "No failed recipients remain in this campaign.",
      });
    }

    const activeSuppressions = await ctx.db
      .query("email_suppressions")
      .withIndex("by_active_updated_at", (q) => q.eq("active", true))
      .collect();
    const suppressedSet = new Set(activeSuppressions.map((s) => s.normalized_email));

    const now = Date.now();
    await ctx.db.patch("campaigns", campaign._id, {
      status: "sending",
      updated_at: now,
    });

    const retryQueue: Array<{
      recipientId: GenericId<"campaign_recipients">;
      participantId: GenericId<"participants">;
      recipientEmail: string;
      normalizedEmail: string;
      fullName: string;
      firstName?: string;
      idempotencyKey: string;
      attemptNumber: number;
    }> = [];

    for (const row of failedRows) {
      if (suppressedSet.has(row.normalized_email)) {
        await ctx.db.patch("campaign_recipients", row._id, {
          status: "blocked_suppressed",
          error_message: "Recipient suppressed before retry.",
          updated_at: now,
        });
        continue;
      }

      const participant = await ctx.db.get("participants", row.participant_id);
      await ctx.db.patch("campaign_recipients", row._id, {
        status: "queued",
        // Clear prior failure note on re-queue so recovered rows never show stale errors.
        error_message: undefined,
        updated_at: now,
      });

      retryQueue.push({
        recipientId: row._id,
        participantId: row.participant_id,
        recipientEmail: row.recipient_email,
        normalizedEmail: row.normalized_email,
        fullName: row.full_name,
        ...(participant?.first_name ? { firstName: participant.first_name } : {}),
        idempotencyKey: row.idempotency_key,
        attemptNumber: row.attempts + 1,
      });
    }

    let fallbackSummary:
      | {
          sent_count: number;
          delivered_count: number;
          bounced_count: number;
          failed_count: number;
          campaign_status: "completed" | "partial" | "failed";
        }
      | undefined;

    if (retryQueue.length === 0) {
      const allRecipients = await ctx.db
        .query("campaign_recipients")
        .withIndex("by_campaign_id", (q) => q.eq("campaign_id", campaign._id))
        .collect();
      const summary = computeCampaignOutcomeSummary(allRecipients.map((r) => r.status));
      fallbackSummary = summary;
      await ctx.db.patch("campaigns", campaign._id, {
        status: summary.campaign_status,
        sent_count: summary.sent_count,
        delivered_count: summary.delivered_count,
        bounced_count: summary.bounced_count,
        failed_count: summary.failed_count,
        completed_at: now,
        updated_at: now,
      });
    }

    await ctx.db.insert("audit_logs", {
      actor_user_id: actor._id,
      actor_role: actor.role,
      action: "campaign.retry_started",
      target_type: "campaign",
      target_id: campaign._id,
      metadata: {
        retry_count: String(retryQueue.length),
      },
      created_at: now,
    });

    return {
      actorId: actor._id,
      actorRole: actor.role,
      campaign: {
        _id: campaign._id,
        name: campaign.name,
        subject: campaign.subject,
        from_address: campaign.from_address,
        reply_to: campaign.reply_to,
        html_body: campaign.html_body,
        text_body: campaign.text_body,
        event_context: campaign.event_context,
      },
      recipients: retryQueue,
      ...(fallbackSummary ? { fallbackSummary } : {}),
    };
  },
});

export const recordCampaignBatchOutcomes = internalMutation({
  args: {
    campaignId: v.id("campaigns"),
    actorId: v.id("users"),
    actorRole: v.string(),
    fromAddress: v.string(),
    isRetry: v.boolean(),
    outcomes: v.array(
      v.object({
        recipientId: v.id("campaign_recipients"),
        participantId: v.id("participants"),
        recipientEmail: v.string(),
        normalizedEmail: v.string(),
        subject: v.string(),
        idempotencyKey: v.string(),
        attemptNumber: v.number(),
        ok: v.boolean(),
        providerMessageId: v.optional(v.string()),
        errorMessage: v.optional(v.string()),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    let firstError: string | undefined;

    for (const item of args.outcomes) {
      const nextStatus = item.ok ? ("sent" as const) : ("failed" as const);
      if (!item.ok && !firstError && item.errorMessage) {
        firstError = item.errorMessage;
      }

      await ctx.db.patch("campaign_recipients", item.recipientId, {
        status: nextStatus,
        attempts: item.attemptNumber,
        ...(item.providerMessageId ? { provider_message_id: item.providerMessageId } : {}),
        error_message: item.ok ? undefined : item.errorMessage,
        last_attempt_at: now,
        updated_at: now,
      });

      await ctx.db.insert("email_logs", {
        recipient_email: item.recipientEmail,
        normalized_email: item.normalizedEmail,
        participant_id: item.participantId,
        campaign_id: args.campaignId,
        kind: "campaign",
        subject: item.subject,
        from_address: args.fromAddress,
        status: nextStatus,
        ...(item.providerMessageId ? { provider_message_id: item.providerMessageId } : {}),
        ...(item.errorMessage ? { error_message: item.errorMessage } : {}),
        idempotency_key: `${item.idempotencyKey}:a${item.attemptNumber}`,
        sent_by: args.actorId,
        created_at: now,
        updated_at: now,
      });
    }

    const allRecipients = await ctx.db
      .query("campaign_recipients")
      .withIndex("by_campaign_id", (q) => q.eq("campaign_id", args.campaignId))
      .collect();

    const summary = computeCampaignOutcomeSummary(allRecipients.map((r) => r.status));
    await ctx.db.patch("campaigns", args.campaignId, {
      status: summary.campaign_status,
      sent_count: summary.sent_count,
      delivered_count: summary.delivered_count,
      bounced_count: summary.bounced_count,
      failed_count: summary.failed_count,
      last_error: firstError,
      completed_at: now,
      updated_at: now,
    });

    await ctx.db.insert("audit_logs", {
      actor_user_id: args.actorId,
      actor_role: args.actorRole,
      action: args.isRetry ? "campaign.retry_completed" : "campaign.dispatch_completed",
      target_type: "campaign",
      target_id: args.campaignId,
      metadata: {
        status: summary.campaign_status,
        sent_count: String(summary.sent_count),
        failed_count: String(summary.failed_count),
      },
      created_at: now,
    });

    return summary;
  },
});
