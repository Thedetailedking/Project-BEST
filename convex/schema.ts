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
});
