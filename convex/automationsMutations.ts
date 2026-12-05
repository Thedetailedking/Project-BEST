import {
  type DataModelFromSchemaDefinition,
  type GenericMutationCtx,
  type MutationBuilder,
  type QueryBuilder,
  internalMutationGeneric,
  mutationGeneric,
  queryGeneric,
} from "convex/server";
import { ConvexError, v, type GenericId } from "convex/values";
import {
  AutomationInputSchema,
  EventSettingsInputSchema,
} from "../src/features/automations/schemas.js";
import {
  buildAutomationIdempotencyKey,
  computeRetryDelayMs,
  computeScheduledForMs,
  formatEventDateInTimezone,
  getAutomationOccurrenceKey,
  isEventScheduleTrigger,
} from "../src/features/automations/schedule.js";
import { matchesAudienceFilter } from "../src/features/campaigns/audience.js";
import { DEFAULT_EVENT_CONTEXT } from "../src/features/campaigns/schemas.js";
import { evaluateEmailEligibility } from "../src/features/email/eligibility.js";
import { resolveResendFromAddress } from "../src/features/email/schemas.js";
import type schema from "./schema.js";
import { requireAuthorizedUser } from "./users.js";

type AppDataModel = DataModelFromSchemaDefinition<typeof schema>;
const query = queryGeneric as QueryBuilder<AppDataModel, "public">;
const mutation = mutationGeneric as MutationBuilder<AppDataModel, "public">;
const internalMutation = internalMutationGeneric as MutationBuilder<AppDataModel, "internal">;

const vTriggerType = v.union(
  v.literal("registration_welcome"),
  v.literal("registration_confirmation"),
  v.literal("pre_event_reminder"),
  v.literal("post_event_thank_you"),
);

const vAudienceFilter = v.object({
  origin: v.optional(v.union(v.literal("all"), v.literal("sheet"), v.literal("walk_in"))),
  registration_source: v.optional(v.string()),
  team_department: v.optional(v.string()),
  referrer: v.optional(v.string()),
  only_consented: v.optional(v.boolean()),
});

export const listAutomationWorkspace = query({
  args: {},
  handler: async (ctx) => {
    await requireAuthorizedUser(ctx, "automations:manage");

    const [eventSettings, automations, templates, executions, participants] =
      await Promise.all([
        ctx.db
          .query("event_settings")
          .withIndex("by_key", (q) => q.eq("key", "default"))
          .unique(),
        ctx.db.query("automations").collect(),
        ctx.db.query("email_templates").withIndex("by_updated_at").order("desc").take(100),
        ctx.db.query("automation_executions").order("desc").take(150),
        ctx.db.query("participants").collect(),
      ]);

    const templateNameById = new Map<string, string>();
    for (const tpl of templates) {
      templateNameById.set(tpl._id, tpl.name);
    }

    const automationNameById = new Map<string, string>();
    for (const flow of automations) {
      automationNameById.set(flow._id, flow.name);
    }

    const participantNameById = new Map<string, string>();
    const sources = new Set<string>();
    const departments = new Set<string>();
    const referrers = new Set<string>();
    for (const p of participants) {
      participantNameById.set(p._id, p.full_name);
      if (p.registration_source) sources.add(p.registration_source);
      if (p.team_department) departments.add(p.team_department);
      if (p.referrer) referrers.add(p.referrer);
    }

    let pendingJobs = 0;
    let sentOrDelivered = 0;
    let failedOrRetrying = 0;

    for (const exec of executions) {
      if (exec.status === "pending" || exec.status === "processing") {
        pendingJobs += 1;
      } else if (
        exec.status === "sent" ||
        exec.status === "delivered" ||
        exec.status === "delivery_delayed"
      ) {
        sentOrDelivered += 1;
      } else if (exec.status === "failed") {
        failedOrRetrying += 1;
      }
    }

    const enrichedAutomations = [...automations]
      .sort((a, b) => b.updated_at - a.updated_at)
      .map((flow) => ({
        ...flow,
        template_name: templateNameById.get(flow.template_id) ?? "Deleted template",
      }));

    const enrichedExecutions = executions.map((exec) => ({
      ...exec,
      automation_name: automationNameById.get(exec.automation_id) ?? "Deleted automation",
      participant_name: participantNameById.get(exec.participant_id) ?? "Participant",
    }));

    return {
      summary: {
        active_flows: automations.filter((a) => a.active).length,
        pending_jobs: pendingJobs,
        sent_or_delivered: sentOrDelivered,
        failed_or_retrying: failedOrRetrying,
      },
      fromAddress: resolveResendFromAddress(process.env.RESEND_FROM_EMAIL),
      eventSettings,
      automations: enrichedAutomations,
      templates,
      executions: enrichedExecutions,
      facets: {
        sources: [...sources].sort(),
        departments: [...departments].sort(),
        referrers: [...referrers].sort(),
      },
    };
  },
});

export const saveEventSettings = mutation({
  args: {
    event_name: v.string(),
    event_start_at: v.number(),
    event_timezone: v.string(),
    event_venue: v.string(),
  },
  returns: v.object({
    settingsId: v.id("event_settings"),
    rescheduledCount: v.number(),
  }),
  handler: async (ctx, args) => {
    const { user: actor } = await requireAuthorizedUser(ctx, "settings:manage");
    const parsed = EventSettingsInputSchema.safeParse(args);
    if (!parsed.success) {
      throw new ConvexError({
        code: "INVALID_EVENT_SETTINGS",
        message: parsed.error.issues[0]?.message ?? "Invalid event settings.",
      });
    }

    const now = Date.now();
    const existing = await ctx.db
      .query("event_settings")
      .withIndex("by_key", (q) => q.eq("key", "default"))
      .unique();

    let settingsId: GenericId<"event_settings">;
    if (existing !== null) {
      await ctx.db.replace("event_settings", existing._id, {
        key: "default",
        event_name: parsed.data.event_name,
        event_start_at: parsed.data.event_start_at,
        event_timezone: parsed.data.event_timezone,
        event_venue: parsed.data.event_venue,
        updated_by: actor._id,
        updated_at: now,
      });
      settingsId = existing._id;
    } else {
      settingsId = await ctx.db.insert("event_settings", {
        key: "default",
        event_name: parsed.data.event_name,
        event_start_at: parsed.data.event_start_at,
        event_timezone: parsed.data.event_timezone,
        event_venue: parsed.data.event_venue,
        updated_by: actor._id,
        updated_at: now,
      });
    }

    // Safely recalculate pending event-date automations when event_start_at moves, without touching sent/delivered rows.
    const allAutomations = await ctx.db.query("automations").collect();
    let rescheduledCount = 0;
    for (const automation of allAutomations) {
      if (!automation.active || !isEventScheduleTrigger(automation.trigger_type)) {
        continue;
      }
      const nextScheduled = computeScheduledForMs({
        triggerType: automation.trigger_type,
        offsetMinutes: automation.offset_minutes,
        registeredAtMs: now,
        eventStartAtMs: parsed.data.event_start_at,
      });
      if (nextScheduled === null) continue;

      const pendingRows = await ctx.db
        .query("automation_executions")
        .withIndex("by_automation_status", (q) =>
          q.eq("automation_id", automation._id).eq("status", "pending"),
        )
        .collect();
      for (const row of pendingRows) {
        await ctx.db.patch("automation_executions", row._id, {
          scheduled_for: nextScheduled,
          updated_at: now,
        });
        rescheduledCount += 1;
      }
    }

    await ctx.db.insert("audit_logs", {
      actor_user_id: actor._id,
      actor_role: actor.role,
      action: "event_settings.updated",
      target_type: "event_settings",
      target_id: settingsId,
      metadata: {
        event_name: parsed.data.event_name,
        event_timezone: parsed.data.event_timezone,
        rescheduled_pending: String(rescheduledCount),
      },
      created_at: now,
    });

    return { settingsId, rescheduledCount };
  },
});

async function enqueueEventAutomationExecutions(
  ctx: GenericMutationCtx<AppDataModel>,
  automation: {
    _id: GenericId<"automations">;
    trigger_type:
      | "registration_welcome"
      | "registration_confirmation"
      | "pre_event_reminder"
      | "post_event_thank_you";
    offset_minutes: number;
    audience_filter: {
      origin?: "all" | "sheet" | "walk_in";
      registration_source?: string;
      team_department?: string;
      referrer?: string;
      only_consented?: boolean;
    };
    active: boolean;
    max_attempts: number;
  },
  eventStartAtMs: number | undefined,
  now: number,
): Promise<number> {
  if (!automation.active || !isEventScheduleTrigger(automation.trigger_type)) {
    return 0;
  }
  const scheduledFor = computeScheduledForMs({
    triggerType: automation.trigger_type,
    offsetMinutes: automation.offset_minutes,
    registeredAtMs: now,
    eventStartAtMs,
  });
  if (scheduledFor === null) {
    return 0;
  }

  const participants = await ctx.db.query("participants").collect();
  const occurrenceKey = getAutomationOccurrenceKey(automation.trigger_type);
  let created = 0;

  for (const participant of participants) {
    if (!matchesAudienceFilter(participant, automation.audience_filter)) {
      continue;
    }
    const idempotencyKey = buildAutomationIdempotencyKey({
      automationId: automation._id,
      participantId: participant._id,
      triggerType: automation.trigger_type,
    });
    const existing = await ctx.db
      .query("automation_executions")
      .withIndex("by_idempotency_key", (q) => q.eq("idempotency_key", idempotencyKey))
      .unique();
    if (existing !== null) {
      if (existing.status === "cancelled") {
        await ctx.db.patch("automation_executions", existing._id, {
          status: "pending",
          scheduled_for: scheduledFor,
          max_attempts: automation.max_attempts,
          last_error: undefined,
          next_retry_at: undefined,
          updated_at: now,
        });
        created += 1;
      } else if (
        existing.status === "pending" &&
        existing.scheduled_for !== scheduledFor
      ) {
        await ctx.db.patch("automation_executions", existing._id, {
          scheduled_for: scheduledFor,
          updated_at: now,
        });
      }
      continue;
    }

    await ctx.db.insert("automation_executions", {
      automation_id: automation._id,
      participant_id: participant._id,
      trigger_type: automation.trigger_type,
      occurrence_key: occurrenceKey,
      idempotency_key: idempotencyKey,
      ...(participant.email ? { recipient_email: participant.email } : {}),
      ...(participant.normalized_email
        ? { normalized_email: participant.normalized_email }
        : {}),
      status: "pending",
      scheduled_for: scheduledFor,
      attempts: 0,
      max_attempts: automation.max_attempts,
      created_at: now,
      updated_at: now,
    });
    created += 1;
  }
  return created;
}

export const saveAutomation = mutation({
  args: {
    automationId: v.optional(v.id("automations")),
    name: v.string(),
    trigger_type: vTriggerType,
    offset_minutes: v.number(),
    template_id: v.id("email_templates"),
    reply_to: v.optional(v.string()),
    audience_filter: vAudienceFilter,
    active: v.optional(v.boolean()),
    max_attempts: v.optional(v.number()),
  },
  returns: v.object({ automationId: v.id("automations") }),
  handler: async (ctx, args) => {
    const { user: actor } = await requireAuthorizedUser(ctx, "automations:manage");
    const parsed = AutomationInputSchema.safeParse(args);
    if (!parsed.success) {
      throw new ConvexError({
        code: "INVALID_AUTOMATION_INPUT",
        message: parsed.error.issues[0]?.message ?? "Invalid automation fields.",
      });
    }

    const template = await ctx.db.get("email_templates", args.template_id);
    if (!template) {
      throw new ConvexError({
        code: "TEMPLATE_NOT_FOUND",
        message: "Selected email template does not exist.",
      });
    }

    const eventSettings = await ctx.db
      .query("event_settings")
      .withIndex("by_key", (q) => q.eq("key", "default"))
      .unique();

    if (
      parsed.data.active &&
      isEventScheduleTrigger(parsed.data.trigger_type) &&
      eventSettings === null
    ) {
      throw new ConvexError({
        code: "EVENT_SETTINGS_REQUIRED",
        message:
          "Configure event date, time, and timezone before activating event-based automations.",
      });
    }

    const now = Date.now();
    const cleanReplyTo = parsed.data.reply_to?.trim() || undefined;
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

    let automationId: GenericId<"automations">;
    let auditAction = "automation.created";

    if (args.automationId) {
      const existing = await ctx.db.get("automations", args.automationId);
      if (!existing) {
        throw new ConvexError({
          code: "AUTOMATION_NOT_FOUND",
          message: "Automation not found.",
        });
      }
      await ctx.db.replace("automations", existing._id, {
        name: parsed.data.name,
        trigger_type: parsed.data.trigger_type,
        offset_minutes: parsed.data.offset_minutes,
        template_id: args.template_id,
        ...(cleanReplyTo ? { reply_to: cleanReplyTo } : {}),
        audience_filter: filterDoc,
        active: parsed.data.active,
        max_attempts: parsed.data.max_attempts,
        created_by: existing.created_by,
        updated_by: actor._id,
        created_at: existing.created_at,
        updated_at: now,
      });
      automationId = existing._id;
      auditAction = "automation.updated";
    } else {
      automationId = await ctx.db.insert("automations", {
        name: parsed.data.name,
        trigger_type: parsed.data.trigger_type,
        offset_minutes: parsed.data.offset_minutes,
        template_id: args.template_id,
        ...(cleanReplyTo ? { reply_to: cleanReplyTo } : {}),
        audience_filter: filterDoc,
        active: parsed.data.active,
        max_attempts: parsed.data.max_attempts,
        created_by: actor._id,
        updated_by: actor._id,
        created_at: now,
        updated_at: now,
      });
    }

    if (!parsed.data.active) {
      const pendingRows = await ctx.db
        .query("automation_executions")
        .withIndex("by_automation_status", (q) =>
          q.eq("automation_id", automationId).eq("status", "pending"),
        )
        .collect();
      for (const row of pendingRows) {
        await ctx.db.patch("automation_executions", row._id, {
          status: "cancelled",
          updated_at: now,
        });
      }
    } else if (isEventScheduleTrigger(parsed.data.trigger_type)) {
      await enqueueEventAutomationExecutions(
        ctx,
        {
          _id: automationId,
          trigger_type: parsed.data.trigger_type,
          offset_minutes: parsed.data.offset_minutes,
          audience_filter: filterDoc,
          active: parsed.data.active,
          max_attempts: parsed.data.max_attempts,
        },
        eventSettings?.event_start_at,
        now,
      );
    }

    await ctx.db.insert("audit_logs", {
      actor_user_id: actor._id,
      actor_role: actor.role,
      action: auditAction,
      target_type: "automation",
      target_id: automationId,
      metadata: {
        name: parsed.data.name,
        trigger_type: parsed.data.trigger_type,
        active: String(parsed.data.active),
      },
      created_at: now,
    });

    return { automationId };
  },
});

export const setAutomationActive = mutation({
  args: {
    automationId: v.id("automations"),
    active: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { user: actor } = await requireAuthorizedUser(ctx, "automations:manage");
    const existing = await ctx.db.get("automations", args.automationId);
    if (!existing) {
      throw new ConvexError({
        code: "AUTOMATION_NOT_FOUND",
        message: "Automation not found.",
      });
    }

    const eventSettings = await ctx.db
      .query("event_settings")
      .withIndex("by_key", (q) => q.eq("key", "default"))
      .unique();

    if (
      args.active &&
      isEventScheduleTrigger(existing.trigger_type) &&
      eventSettings === null
    ) {
      throw new ConvexError({
        code: "EVENT_SETTINGS_REQUIRED",
        message:
          "Configure event date, time, and timezone before activating event-based automations.",
      });
    }

    const now = Date.now();
    await ctx.db.patch("automations", existing._id, {
      active: args.active,
      updated_by: actor._id,
      updated_at: now,
    });

    if (!args.active) {
      const pendingRows = await ctx.db
        .query("automation_executions")
        .withIndex("by_automation_status", (q) =>
          q.eq("automation_id", existing._id).eq("status", "pending"),
        )
        .collect();
      for (const row of pendingRows) {
        await ctx.db.patch("automation_executions", row._id, {
          status: "cancelled",
          updated_at: now,
        });
      }
    } else if (isEventScheduleTrigger(existing.trigger_type)) {
      await enqueueEventAutomationExecutions(
        ctx,
        { ...existing, active: true },
        eventSettings?.event_start_at,
        now,
      );
    }

    await ctx.db.insert("audit_logs", {
      actor_user_id: actor._id,
      actor_role: actor.role,
      action: args.active ? "automation.enabled" : "automation.paused",
      target_type: "automation",
      target_id: existing._id,
      metadata: { name: existing.name },
      created_at: now,
    });

    return null;
  },
});

export const deleteAutomation = mutation({
  args: {
    automationId: v.id("automations"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { user: actor } = await requireAuthorizedUser(ctx, "automations:manage");
    const existing = await ctx.db.get("automations", args.automationId);
    if (!existing) {
      throw new ConvexError({
        code: "AUTOMATION_NOT_FOUND",
        message: "Automation not found.",
      });
    }

    const now = Date.now();
    const pendingRows = await ctx.db
      .query("automation_executions")
      .withIndex("by_automation_status", (q) =>
        q.eq("automation_id", existing._id).eq("status", "pending"),
      )
      .collect();
    for (const row of pendingRows) {
      await ctx.db.patch("automation_executions", row._id, {
        status: "cancelled",
        updated_at: now,
      });
    }

    await ctx.db.delete("automations", existing._id);
    await ctx.db.insert("audit_logs", {
      actor_user_id: actor._id,
      actor_role: actor.role,
      action: "automation.deleted",
      target_type: "automation",
      target_id: existing._id,
      metadata: { name: existing.name },
      created_at: now,
    });
    return null;
  },
});

export const retryFailedAutomationExecutions = mutation({
  args: {
    automationId: v.optional(v.id("automations")),
    executionId: v.optional(v.id("automation_executions")),
  },
  returns: v.object({ queuedCount: v.number() }),
  handler: async (ctx, args) => {
    const { user: actor } = await requireAuthorizedUser(ctx, "automations:manage");
    const now = Date.now();
    let targets: Array<AppDataModel["automation_executions"]["document"]> = [];

    if (args.executionId) {
      const single = await ctx.db.get("automation_executions", args.executionId);
      if (single && single.status === "failed") {
        targets = [single];
      }
    } else if (args.automationId) {
      targets = await ctx.db
        .query("automation_executions")
        .withIndex("by_automation_status", (q) =>
          q.eq("automation_id", args.automationId!).eq("status", "failed"),
        )
        .collect();
    } else {
      targets = await ctx.db
        .query("automation_executions")
        .withIndex("by_status_scheduled_for", (q) => q.eq("status", "failed"))
        .take(50);
    }

    let queuedCount = 0;
    for (const row of targets) {
      const parent = await ctx.db.get("automations", row.automation_id);
      if (!parent || !parent.active) {
        continue;
      }
      await ctx.db.patch("automation_executions", row._id, {
        status: "pending",
        scheduled_for: now,
        next_retry_at: undefined,
        last_error: undefined,
        max_attempts: Math.max(row.max_attempts, row.attempts + 1),
        updated_at: now,
      });
      queuedCount += 1;
    }

    await ctx.db.insert("audit_logs", {
      actor_user_id: actor._id,
      actor_role: actor.role,
      action: "automation.manual_retry_queued",
      target_type: "automation_execution",
      target_id: args.executionId ?? args.automationId ?? "batch",
      metadata: { queued_count: String(queuedCount) },
      created_at: now,
    });

    return { queuedCount };
  },
});

export const authorizeManualSweep = query({
  args: {},
  handler: async (ctx) => {
    const { user } = await requireAuthorizedUser(ctx, "automations:manage");
    return { actorId: user._id, actorRole: user.role };
  },
});

/**
 * Reconciles active event-schedule automations, claims due pending & retryable failed
 * jobs atomically into `processing`, and blocks suppressed/invalid recipients pre-send.
 */
export const claimDueExecutions = internalMutation({
  args: {
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const batchLimit = Math.min(Math.max(args.limit ?? 50, 1), 100);

    const eventSettings = await ctx.db
      .query("event_settings")
      .withIndex("by_key", (q) => q.eq("key", "default"))
      .unique();

    if (eventSettings !== null) {
      const [preFlows, postFlows] = await Promise.all([
        ctx.db
          .query("automations")
          .withIndex("by_trigger_active", (q) =>
            q.eq("trigger_type", "pre_event_reminder").eq("active", true),
          )
          .collect(),
        ctx.db
          .query("automations")
          .withIndex("by_trigger_active", (q) =>
            q.eq("trigger_type", "post_event_thank_you").eq("active", true),
          )
          .collect(),
      ]);

      for (const flow of [...preFlows, ...postFlows]) {
        await enqueueEventAutomationExecutions(
          ctx,
          flow,
          eventSettings.event_start_at,
          now,
        );
      }
    }

    const [duePending, dueFailed] = await Promise.all([
      ctx.db
        .query("automation_executions")
        .withIndex("by_status_scheduled_for", (q) =>
          q.eq("status", "pending").lte("scheduled_for", now),
        )
        .take(batchLimit),
      ctx.db
        .query("automation_executions")
        .withIndex("by_status_next_retry", (q) =>
          // Convex sorts `undefined` before numbers in indexes; bound > 0 so exhausted rows never starve due retries.
          q.eq("status", "failed").gt("next_retry_at", 0).lte("next_retry_at", now),
        )
        .take(batchLimit),
    ]);

    const candidates = [...duePending, ...dueFailed].slice(0, batchLimit);
    if (candidates.length === 0) {
      return {
        fromAddress: resolveResendFromAddress(process.env.RESEND_FROM_EMAIL),
        eventContext: {
          event_name: eventSettings?.event_name ?? DEFAULT_EVENT_CONTEXT.event_name,
          event_date: eventSettings
            ? formatEventDateInTimezone(
                eventSettings.event_start_at,
                eventSettings.event_timezone,
              )
            : DEFAULT_EVENT_CONTEXT.event_date,
          event_venue: eventSettings?.event_venue ?? DEFAULT_EVENT_CONTEXT.event_venue,
        },
        claimed: [],
      };
    }

    const activeSuppressions = await ctx.db
      .query("email_suppressions")
      .withIndex("by_active_updated_at", (q) => q.eq("active", true))
      .collect();
    const suppressionByEmail = new Map(
      activeSuppressions.map((s) => [s.normalized_email, s]),
    );

    const fromAddress = resolveResendFromAddress(process.env.RESEND_FROM_EMAIL);
    const eventContext = {
      event_name: eventSettings?.event_name ?? DEFAULT_EVENT_CONTEXT.event_name,
      event_date: eventSettings
        ? formatEventDateInTimezone(
            eventSettings.event_start_at,
            eventSettings.event_timezone,
          )
        : DEFAULT_EVENT_CONTEXT.event_date,
      event_venue: eventSettings?.event_venue ?? DEFAULT_EVENT_CONTEXT.event_venue,
    };

    const claimed: Array<{
      executionId: GenericId<"automation_executions">;
      automationId: GenericId<"automations">;
      participantId: GenericId<"participants">;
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
    }> = [];

    for (const row of candidates) {
      const automation = await ctx.db.get("automations", row.automation_id);
      if (!automation || !automation.active) {
        await ctx.db.patch("automation_executions", row._id, {
          status: "cancelled",
          last_error: "Automation paused or deleted before dispatch.",
          updated_at: now,
        });
        continue;
      }

      if (
        row.status === "failed" &&
        (row.next_retry_at === undefined || row.attempts >= row.max_attempts)
      ) {
        continue;
      }

      const participant = await ctx.db.get("participants", row.participant_id);
      if (!participant) {
        await ctx.db.patch("automation_executions", row._id, {
          status: "cancelled",
          last_error: "Participant record not found.",
          updated_at: now,
        });
        continue;
      }

      if (
        !matchesAudienceFilter(participant, automation.audience_filter) ||
        participant.consent_marketing === false ||
        (automation.audience_filter.only_consented &&
          participant.consent_marketing !== true)
      ) {
        await ctx.db.patch("automation_executions", row._id, {
          status: "blocked_suppressed",
          last_error: "Participant excluded by consent or audience filter.",
          updated_at: now,
        });
        continue;
      }

      const candidateEmail = participant.normalized_email ?? participant.email ?? "";
      const activeSuppression = candidateEmail
        ? suppressionByEmail.get(candidateEmail.trim().toLowerCase()) ?? null
        : null;
      const eligibility = evaluateEmailEligibility({
        email: candidateEmail,
        participantEmailStatus: participant.email_status,
        activeSuppression,
      });

      if (!eligibility.eligible) {
        await ctx.db.patch("automation_executions", row._id, {
          status: "blocked_suppressed",
          last_error: eligibility.message,
          updated_at: now,
        });
        if (eligibility.normalizedEmail) {
          await ctx.db.insert("email_logs", {
            recipient_email: participant.email ?? eligibility.normalizedEmail,
            normalized_email: eligibility.normalizedEmail,
            participant_id: participant._id,
            automation_id: automation._id,
            kind: "automation",
            subject: automation.name,
            from_address: fromAddress,
            status: "blocked_suppressed",
            error_message: eligibility.message,
            idempotency_key: row.idempotency_key,
            created_at: now,
            updated_at: now,
          });
        }
        continue;
      }

      const template = await ctx.db.get("email_templates", automation.template_id);
      if (!template) {
        await ctx.db.patch("automation_executions", row._id, {
          status: "failed",
          attempts: row.attempts + 1,
          last_error: "Linked email template not found.",
          next_retry_at: undefined,
          updated_at: now,
        });
        continue;
      }

      await ctx.db.patch("automation_executions", row._id, {
        status: "processing",
        recipient_email: participant.email ?? eligibility.normalizedEmail,
        normalized_email: eligibility.normalizedEmail,
        next_retry_at: undefined,
        updated_at: now,
      });

      claimed.push({
        executionId: row._id,
        automationId: automation._id,
        participantId: participant._id,
        recipientEmail: participant.email ?? eligibility.normalizedEmail,
        normalizedEmail: eligibility.normalizedEmail,
        fullName: participant.full_name,
        ...(participant.first_name ? { firstName: participant.first_name } : {}),
        subject: template.subject,
        htmlBody: template.html_body,
        ...(template.text_body ? { textBody: template.text_body } : {}),
        ...(automation.reply_to ? { replyTo: automation.reply_to } : {}),
        idempotencyKey: row.idempotency_key,
        attemptNumber: row.attempts + 1,
        maxAttempts: row.max_attempts,
      });
    }

    return {
      fromAddress,
      eventContext,
      claimed,
    };
  },
});

export const recordAutomationBatchOutcomes = internalMutation({
  args: {
    fromAddress: v.string(),
    outcomes: v.array(
      v.object({
        executionId: v.id("automation_executions"),
        automationId: v.id("automations"),
        participantId: v.id("participants"),
        recipientEmail: v.string(),
        normalizedEmail: v.string(),
        subject: v.string(),
        idempotencyKey: v.string(),
        attemptNumber: v.number(),
        maxAttempts: v.number(),
        ok: v.boolean(),
        providerMessageId: v.optional(v.string()),
        errorMessage: v.optional(v.string()),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    let sentCount = 0;
    let failedCount = 0;

    for (const item of args.outcomes) {
      if (item.ok) {
        sentCount += 1;
        await ctx.db.patch("automation_executions", item.executionId, {
          status: "sent",
          attempts: item.attemptNumber,
          ...(item.providerMessageId ? { provider_message_id: item.providerMessageId } : {}),
          last_error: undefined,
          next_retry_at: undefined,
          last_attempt_at: now,
          sent_at: now,
          updated_at: now,
        });
      } else {
        failedCount += 1;
        const canRetry = item.attemptNumber < item.maxAttempts;
        await ctx.db.patch("automation_executions", item.executionId, {
          status: "failed",
          attempts: item.attemptNumber,
          last_error: item.errorMessage ?? "Automation send failed.",
          next_retry_at: canRetry
            ? now + computeRetryDelayMs(item.attemptNumber)
            : undefined,
          last_attempt_at: now,
          updated_at: now,
        });
      }

      await ctx.db.insert("email_logs", {
        recipient_email: item.recipientEmail,
        normalized_email: item.normalizedEmail,
        participant_id: item.participantId,
        automation_id: item.automationId,
        kind: "automation",
        subject: item.subject,
        from_address: args.fromAddress,
        status: item.ok ? "sent" : "failed",
        ...(item.providerMessageId ? { provider_message_id: item.providerMessageId } : {}),
        ...(item.errorMessage ? { error_message: item.errorMessage } : {}),
        idempotency_key: `${item.idempotencyKey}:a${item.attemptNumber}`,
        created_at: now,
        updated_at: now,
      });
    }

    return { sentCount, failedCount };
  },
});
