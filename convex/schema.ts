import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  users: defineTable({
    auth_subject: v.string(),
    email: v.string(),
    name: v.string(),
    role: v.union(
      v.literal("super_admin"),
      v.literal("admin"),
      v.literal("checkin_staff"),
    ),
    status: v.union(v.literal("active"), v.literal("disabled")),
    invited_by: v.optional(v.id("users")),
    last_signed_in_at: v.optional(v.number()),
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_auth_subject", ["auth_subject"])
    .index("by_email", ["email"])
    .index("by_role_status", ["role", "status"]),

  audit_logs: defineTable({
    actor_user_id: v.optional(v.id("users")),
    actor_role: v.optional(v.string()),
    action: v.string(),
    target_type: v.string(),
    target_id: v.string(),
    metadata: v.optional(v.record(v.string(), v.string())),
    created_at: v.number(),
  }).index("by_created_at", ["created_at"]),

  participants: defineTable({
    sheet_id: v.string(),
    row_checksum: v.string(),
    first_name: v.optional(v.string()),
    last_name: v.optional(v.string()),
    full_name: v.string(),
    email: v.optional(v.string()),
    normalized_email: v.optional(v.string()),
    email_status: v.union(v.literal("valid"), v.literal("missing"), v.literal("invalid")),
    phone: v.optional(v.string()),
    normalized_phone: v.optional(v.string()),
    registered_at: v.optional(v.number()),
    source_updated_at: v.number(),
    referrer: v.optional(v.string()),
    registration_source: v.optional(v.string()),
    team_department: v.optional(v.string()),
    consent_marketing: v.optional(v.boolean()),
    origin: v.union(v.literal("sheet"), v.literal("walk_in")),
    possible_duplicate_of: v.optional(v.id("participants")),
    raw_fields: v.record(v.string(), v.string()),
    last_synced_at: v.number(),
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_sheet_id", ["sheet_id"])
    .index("by_normalized_email", ["normalized_email"])
    .index("by_normalized_phone", ["normalized_phone"])
    .index("by_email_status", ["email_status"])
    .index("by_created_at", ["created_at"]),

  sync_logs: defineTable({
    trigger: v.union(v.literal("scheduled"), v.literal("manual"), v.literal("form_submit")),
    sheet_name: v.string(),
    status: v.union(v.literal("success"), v.literal("partial"), v.literal("failed")),
    started_at: v.number(),
    completed_at: v.number(),
    total_rows: v.number(),
    created_count: v.number(),
    updated_count: v.number(),
    skipped_count: v.number(),
    failed_count: v.number(),
    errors: v.array(
      v.object({
        row_key: v.string(),
        message: v.string(),
      }),
    ),
    initiator: v.string(),
  }).index("by_started_at", ["started_at"]),

  email_suppressions: defineTable({
    normalized_email: v.string(),
    reason: v.union(
      v.literal("bounced"),
      v.literal("complained"),
      v.literal("unsubscribed"),
      v.literal("manual"),
    ),
    active: v.boolean(),
    source_event_id: v.optional(v.string()),
    provider_message_id: v.optional(v.string()),
    note: v.optional(v.string()),
    created_by: v.optional(v.id("users")),
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_normalized_email", ["normalized_email"])
    .index("by_active_updated_at", ["active", "updated_at"]),

  email_logs: defineTable({
    recipient_email: v.string(),
    normalized_email: v.string(),
    participant_id: v.optional(v.id("participants")),
    campaign_id: v.optional(v.id("campaigns")),
    automation_id: v.optional(v.id("automations")),
    kind: v.union(
      v.literal("test"),
      v.literal("campaign"),
      v.literal("automation"),
      v.literal("auth_recovery"),
    ),
    subject: v.string(),
    from_address: v.string(),
    status: v.union(
      v.literal("queued"),
      v.literal("sent"),
      v.literal("delivered"),
      v.literal("delivery_delayed"),
      v.literal("bounced"),
      v.literal("complained"),
      v.literal("blocked_suppressed"),
      v.literal("failed"),
    ),
    provider_message_id: v.optional(v.string()),
    error_message: v.optional(v.string()),
    idempotency_key: v.optional(v.string()),
    sent_by: v.optional(v.id("users")),
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_provider_message_id", ["provider_message_id"])
    .index("by_idempotency_key", ["idempotency_key"])
    .index("by_campaign_id", ["campaign_id"])
    .index("by_automation_id", ["automation_id"])
    .index("by_created_at", ["created_at"]),

  email_templates: defineTable({
    name: v.string(),
    subject: v.string(),
    html_body: v.string(),
    text_body: v.optional(v.string()),
    supported_variables: v.array(v.string()),
    created_by: v.id("users"),
    updated_by: v.id("users"),
    created_at: v.number(),
    updated_at: v.number(),
  }).index("by_updated_at", ["updated_at"]),

  campaigns: defineTable({
    name: v.string(),
    subject: v.string(),
    from_address: v.string(),
    reply_to: v.optional(v.string()),
    template_id: v.optional(v.id("email_templates")),
    html_body: v.string(),
    text_body: v.optional(v.string()),
    audience_filter: v.object({
      origin: v.optional(v.union(v.literal("all"), v.literal("sheet"), v.literal("walk_in"))),
      registration_source: v.optional(v.string()),
      team_department: v.optional(v.string()),
      referrer: v.optional(v.string()),
      only_consented: v.optional(v.boolean()),
    }),
    event_context: v.object({
      event_name: v.string(),
      event_date: v.string(),
      event_venue: v.string(),
    }),
    status: v.union(
      v.literal("draft"),
      v.literal("sending"),
      v.literal("completed"),
      v.literal("partial"),
      v.literal("failed"),
    ),
    recipient_snapshot_count: v.number(),
    excluded_counts: v.object({
      invalid_or_missing: v.number(),
      suppressed: v.number(),
      duplicate_in_campaign: v.number(),
      unconsented: v.number(),
    }),
    sent_count: v.number(),
    delivered_count: v.number(),
    bounced_count: v.number(),
    failed_count: v.number(),
    created_by: v.id("users"),
    sent_by: v.optional(v.id("users")),
    sent_at: v.optional(v.number()),
    completed_at: v.optional(v.number()),
    last_error: v.optional(v.string()),
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_created_at", ["created_at"])
    .index("by_status", ["status"]),

  campaign_recipients: defineTable({
    campaign_id: v.id("campaigns"),
    participant_id: v.id("participants"),
    recipient_email: v.string(),
    normalized_email: v.string(),
    full_name: v.string(),
    idempotency_key: v.string(),
    status: v.union(
      v.literal("queued"),
      v.literal("sent"),
      v.literal("delivered"),
      v.literal("delivery_delayed"),
      v.literal("bounced"),
      v.literal("complained"),
      v.literal("blocked_suppressed"),
      v.literal("failed"),
    ),
    attempts: v.number(),
    provider_message_id: v.optional(v.string()),
    error_message: v.optional(v.string()),
    last_attempt_at: v.optional(v.number()),
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_campaign_id", ["campaign_id"])
    .index("by_campaign_status", ["campaign_id", "status"])
    .index("by_idempotency_key", ["idempotency_key"])
    .index("by_provider_message_id", ["provider_message_id"]),

  email_events: defineTable({
    svix_id: v.string(),
    event_type: v.string(),
    provider_message_id: v.optional(v.string()),
    recipient_email: v.optional(v.string()),
    payload_summary: v.record(v.string(), v.string()),
    occurred_at: v.number(),
    received_at: v.number(),
  })
    .index("by_svix_id", ["svix_id"])
    .index("by_received_at", ["received_at"]),

  password_reset_tokens: defineTable({
    user_id: v.id("users"),
    normalized_email: v.string(),
    token_hash: v.string(),
    expires_at: v.number(),
    used_at: v.optional(v.number()),
    created_at: v.number(),
  })
    .index("by_token_hash", ["token_hash"])
    .index("by_user_id", ["user_id"]),

  event_settings: defineTable({
    key: v.literal("default"),
    event_name: v.string(),
    event_start_at: v.number(),
    event_timezone: v.string(),
    event_venue: v.string(),
    updated_by: v.id("users"),
    updated_at: v.number(),
  }).index("by_key", ["key"]),

  automations: defineTable({
    name: v.string(),
    trigger_type: v.union(
      v.literal("registration_welcome"),
      v.literal("registration_confirmation"),
      v.literal("pre_event_reminder"),
      v.literal("post_event_thank_you"),
    ),
    offset_minutes: v.number(),
    template_id: v.id("email_templates"),
    reply_to: v.optional(v.string()),
    audience_filter: v.object({
      origin: v.optional(v.union(v.literal("all"), v.literal("sheet"), v.literal("walk_in"))),
      registration_source: v.optional(v.string()),
      team_department: v.optional(v.string()),
      referrer: v.optional(v.string()),
      only_consented: v.optional(v.boolean()),
    }),
    active: v.boolean(),
    max_attempts: v.number(),
    created_by: v.id("users"),
    updated_by: v.id("users"),
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_active", ["active"])
    .index("by_trigger_active", ["trigger_type", "active"]),

  automation_executions: defineTable({
    automation_id: v.id("automations"),
    participant_id: v.id("participants"),
    trigger_type: v.union(
      v.literal("registration_welcome"),
      v.literal("registration_confirmation"),
      v.literal("pre_event_reminder"),
      v.literal("post_event_thank_you"),
    ),
    occurrence_key: v.string(),
    idempotency_key: v.string(),
    recipient_email: v.optional(v.string()),
    normalized_email: v.optional(v.string()),
    status: v.union(
      v.literal("pending"),
      v.literal("processing"),
      v.literal("sent"),
      v.literal("delivered"),
      v.literal("delivery_delayed"),
      v.literal("bounced"),
      v.literal("complained"),
      v.literal("blocked_suppressed"),
      v.literal("failed"),
      v.literal("cancelled"),
    ),
    scheduled_for: v.number(),
    attempts: v.number(),
    max_attempts: v.number(),
    next_retry_at: v.optional(v.number()),
    provider_message_id: v.optional(v.string()),
    last_error: v.optional(v.string()),
    last_attempt_at: v.optional(v.number()),
    sent_at: v.optional(v.number()),
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_idempotency_key", ["idempotency_key"])
    .index("by_automation_status", ["automation_id", "status"])
    .index("by_status_scheduled_for", ["status", "scheduled_for"])
    .index("by_status_next_retry", ["status", "next_retry_at"])
    .index("by_provider_message_id", ["provider_message_id"]),

  attendance: defineTable({
    participant_id: v.id("participants"),
    event_key: v.string(),
    attendance_key: v.string(),
    status: v.union(v.literal("checked_in"), v.literal("reversed")),
    method: v.union(v.literal("staff_search"), v.literal("walk_in")),
    walk_in: v.boolean(),
    checked_in_at: v.number(),
    checked_in_by: v.id("users"),
    checked_in_by_name: v.string(),
    correction_reason: v.optional(v.string()),
    corrected_by: v.optional(v.id("users")),
    corrected_by_name: v.optional(v.string()),
    corrected_at: v.optional(v.number()),
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_attendance_key", ["attendance_key"])
    .index("by_participant_id", ["participant_id"])
    .index("by_status_checked_in_at", ["status", "checked_in_at"]),

  walk_in_writebacks: defineTable({
    participant_id: v.id("participants"),
    sheet_id: v.string(),
    status: v.union(v.literal("pending"), v.literal("synced"), v.literal("failed")),
    attempts: v.number(),
    last_error: v.optional(v.string()),
    synced_at: v.optional(v.number()),
    last_attempt_at: v.optional(v.number()),
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_status_created_at", ["status", "created_at"])
    .index("by_status_attempts_created_at", ["status", "attempts", "created_at"])
    .index("by_participant_id", ["participant_id"]),
});
