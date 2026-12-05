import {
  type DataModelFromSchemaDefinition,
  type MutationBuilder,
  type QueryBuilder,
  mutationGeneric,
  queryGeneric,
} from "convex/server";
import { v } from "convex/values";
import { decideSyncAction } from "../src/features/sync/conflict.js";
import type schema from "./schema.js";
import { requireAuthorizedUser } from "./users.js";

type AppDataModel = DataModelFromSchemaDefinition<typeof schema>;
const mutation = mutationGeneric as MutationBuilder<AppDataModel, "public">;
const query = queryGeneric as QueryBuilder<AppDataModel, "public">;

const SyncParticipantArg = v.object({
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
  raw_fields: v.record(v.string(), v.string()),
});

function buildParticipantDocument(
  row: {
    sheet_id: string;
    row_checksum: string;
    first_name?: string;
    last_name?: string;
    full_name: string;
    email?: string;
    normalized_email?: string;
    email_status: "valid" | "missing" | "invalid";
    phone?: string;
    normalized_phone?: string;
    registered_at?: number;
    source_updated_at: number;
    referrer?: string;
    registration_source?: string;
    team_department?: string;
    consent_marketing?: boolean;
    origin: "sheet" | "walk_in";
    raw_fields: Record<string, string>;
  },
  possibleDuplicateId: AppDataModel["participants"]["document"]["possible_duplicate_of"],
  now: number,
  createdAt: number,
) {
  return {
    ...row,
    ...(possibleDuplicateId !== undefined ? { possible_duplicate_of: possibleDuplicateId } : {}),
    last_synced_at: now,
    created_at: createdAt,
    updated_at: now,
  };
}

export const upsertParticipantsBatch = mutation({
  args: {
    sheet_name: v.string(),
    trigger: v.union(v.literal("scheduled"), v.literal("manual"), v.literal("form_submit")),
    initiator: v.string(),
    started_at: v.number(),
    total_rows: v.number(),
    participants: v.array(SyncParticipantArg),
    row_errors: v.array(
      v.object({
        row_key: v.string(),
        message: v.string(),
      }),
    ),
  },
  handler: async (ctx, args) => {
    let createdCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    const failedCount = args.row_errors.length;
    const errors = [...args.row_errors];
    const now = Date.now();

    for (const row of args.participants) {
      const existing = await ctx.db
        .query("participants")
        .withIndex("by_sheet_id", (q) => q.eq("sheet_id", row.sheet_id))
        .first();

      const action = decideSyncAction(
        existing
          ? {
              row_checksum: existing.row_checksum,
              source_updated_at: existing.source_updated_at,
              origin: existing.origin,
            }
          : null,
        {
          row_checksum: row.row_checksum,
          source_updated_at: row.source_updated_at,
        },
      );

      if (action === "skip_unchanged" || action === "skip_stale") {
        skippedCount += 1;
        continue;
      }

      // Flag possible shared-contact duplicates for admin review without auto-merging distinct registrants.
      let possibleDuplicateId: AppDataModel["participants"]["document"]["possible_duplicate_of"];
      if (row.normalized_email !== undefined) {
        const emailMatches = await ctx.db
          .query("participants")
          .withIndex("by_normalized_email", (q) => q.eq("normalized_email", row.normalized_email))
          .take(2);
        const other = emailMatches.find((doc) => doc.sheet_id !== row.sheet_id);
        if (other) {
          possibleDuplicateId = other._id;
        }
      }
      if (possibleDuplicateId === undefined && row.normalized_phone !== undefined) {
        const phoneMatches = await ctx.db
          .query("participants")
          .withIndex("by_normalized_phone", (q) => q.eq("normalized_phone", row.normalized_phone))
          .take(2);
        const other = phoneMatches.find((doc) => doc.sheet_id !== row.sheet_id);
        if (other) {
          possibleDuplicateId = other._id;
        }
      }

      if (action === "create") {
        await ctx.db.insert("participants", buildParticipantDocument(row, possibleDuplicateId, now, now));
        createdCount += 1;
      } else if (existing !== null) {
        // Use full document replacement (preserving created_at) so cleared optional Sheet fields are removed rather than retained by shallow patch().
        await ctx.db.replace(
          existing._id,
          buildParticipantDocument(row, possibleDuplicateId, now, existing.created_at),
        );
        updatedCount += 1;
      }
    }

    const status =
      failedCount === 0
        ? "success"
        : createdCount + updatedCount + skippedCount > 0
          ? "partial"
          : "failed";

    const syncLogId = await ctx.db.insert("sync_logs", {
      trigger: args.trigger,
      sheet_name: args.sheet_name,
      status,
      started_at: args.started_at,
      completed_at: Date.now(),
      total_rows: args.total_rows,
      created_count: createdCount,
      updated_count: updatedCount,
      skipped_count: skippedCount,
      failed_count: failedCount,
      errors,
      initiator: args.initiator,
    });

    return {
      sync_log_id: syncLogId,
      status,
      total_rows: args.total_rows,
      created_count: createdCount,
      updated_count: updatedCount,
      skipped_count: skippedCount,
      failed_count: failedCount,
      errors,
    };
  },
});

export const listRecentSyncLogs = query({
  args: {
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAuthorizedUser(ctx, "sync:read");
    const bound = Math.min(Math.max(args.limit ?? 20, 1), 100);
    return await ctx.db.query("sync_logs").withIndex("by_started_at").order("desc").take(bound);
  },
});
