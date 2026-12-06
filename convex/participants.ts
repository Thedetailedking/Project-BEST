import {
  type DataModelFromSchemaDefinition,
  type MutationBuilder,
  type QueryBuilder,
  mutationGeneric,
  queryGeneric,
} from "convex/server";
import { v } from "convex/values";
import { hasPermission } from "../src/features/auth/rbac.js";
import { computeAttendanceStats } from "../src/features/checkin/matching.js";
import {
  serializeParticipantsCsv,
  serializeParticipantsJson,
} from "../src/features/participants/export.js";
import {
  computeParticipantSummary,
  filterAndSearchParticipants,
  isSyncStale,
  paginateParticipants,
  redactParticipantForMinimalRole,
  type ParticipantRecord,
} from "../src/features/participants/query.js";
import type schema from "./schema.js";
import { requireAuthorizedUser } from "./users.js";

type AppDataModel = DataModelFromSchemaDefinition<typeof schema>;
const query = queryGeneric as QueryBuilder<AppDataModel, "public">;
const mutation = mutationGeneric as MutationBuilder<AppDataModel, "public">;

const FilterArgs = {
  search: v.optional(v.string()),
  email_status: v.optional(
    v.union(
      v.literal("all"),
      v.literal("valid"),
      v.literal("missing"),
      v.literal("invalid"),
    ),
  ),
  origin: v.optional(
    v.union(v.literal("all"), v.literal("sheet"), v.literal("walk_in")),
  ),
  registration_source: v.optional(v.string()),
  team_department: v.optional(v.string()),
  referrer: v.optional(v.string()),
  only_duplicates: v.optional(v.boolean()),
  date_from: v.optional(v.number()),
  date_to: v.optional(v.number()),
};

function toParticipantRecord(doc: {
  _id: string;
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
  possible_duplicate_of?: string;
  raw_fields: Record<string, string>;
  last_synced_at: number;
  created_at: number;
  updated_at: number;
}): ParticipantRecord {
  return {
    _id: doc._id,
    sheet_id: doc.sheet_id,
    row_checksum: doc.row_checksum,
    first_name: doc.first_name,
    last_name: doc.last_name,
    full_name: doc.full_name,
    email: doc.email,
    normalized_email: doc.normalized_email,
    email_status: doc.email_status,
    phone: doc.phone,
    normalized_phone: doc.normalized_phone,
    registered_at: doc.registered_at,
    source_updated_at: doc.source_updated_at,
    referrer: doc.referrer,
    registration_source: doc.registration_source,
    team_department: doc.team_department,
    consent_marketing: doc.consent_marketing,
    origin: doc.origin,
    possible_duplicate_of: doc.possible_duplicate_of,
    raw_fields: doc.raw_fields,
    last_synced_at: doc.last_synced_at,
    created_at: doc.created_at,
    updated_at: doc.updated_at,
  };
}

function projectDirectoryRow(row: ParticipantRecord, canReadFull: boolean) {
  const minimal = redactParticipantForMinimalRole(row);
  if (!canReadFull) {
    return minimal;
  }
  return {
    ...minimal,
    normalized_email: row.normalized_email,
    consent_marketing: row.consent_marketing,
    source_updated_at: row.source_updated_at,
  };
}

export const getDashboardSummary = query({
  args: {},
  handler: async (ctx) => {
    const { user } = await requireAuthorizedUser(ctx, "participants:read_minimal");
    const canReadFull = hasPermission(user.role, "participants:read");
    const canReadSync = hasPermission(user.role, "sync:read");

    const [docs, attendanceRows] = await Promise.all([
      ctx.db
        .query("participants")
        .withIndex("by_created_at")
        .order("desc")
        .collect(),
      ctx.db.query("attendance").collect(),
    ]);
    const records = docs.map(toParticipantRecord);
    const summary = computeParticipantSummary(records);
    const attendance = computeAttendanceStats(
      records.map((r) => ({ _id: r._id, origin: r.origin })),
      attendanceRows.map((a) => ({
        participant_id: a.participant_id,
        status: a.status,
      })),
    );

    const latestSyncDoc = canReadSync
      ? await ctx.db.query("sync_logs").withIndex("by_started_at").order("desc").first()
      : null;

    const nowMs = Date.now();
    const last_sync = latestSyncDoc
      ? {
          _id: latestSyncDoc._id,
          trigger: latestSyncDoc.trigger,
          sheet_name: latestSyncDoc.sheet_name,
          status: latestSyncDoc.status,
          started_at: latestSyncDoc.started_at,
          completed_at: latestSyncDoc.completed_at,
          total_rows: latestSyncDoc.total_rows,
          created_count: latestSyncDoc.created_count,
          updated_count: latestSyncDoc.updated_count,
          skipped_count: latestSyncDoc.skipped_count,
          failed_count: latestSyncDoc.failed_count,
          error_count: latestSyncDoc.errors.length,
          is_stale: isSyncStale(latestSyncDoc.completed_at, nowMs),
        }
      : null;

    return {
      summary,
      attendance,
      last_sync,
      recent_registrations: records
        .slice(0, 5)
        .map((row) => projectDirectoryRow(row, canReadFull)),
    };
  },
});

export const listParticipants = query({
  args: {
    ...FilterArgs,
    page: v.optional(v.number()),
    page_size: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuthorizedUser(ctx, "participants:read_minimal");
    const canReadFull = hasPermission(user.role, "participants:read");

    const docs = await ctx.db
      .query("participants")
      .withIndex("by_created_at")
      .order("desc")
      .collect();
    const records = docs.map(toParticipantRecord);
    const summary = computeParticipantSummary(records);
    const filtered = filterAndSearchParticipants(records, args);
    const paginated = paginateParticipants(filtered, args.page, args.page_size);

    return {
      ...paginated,
      items: paginated.items.map((row) => projectDirectoryRow(row, canReadFull)),
      facets: {
        sources: summary.sources,
        departments: summary.departments,
        referrers: summary.referrers,
      },
      can_read_full: canReadFull,
    };
  },
});

export const getParticipantById = query({
  args: {
    participantId: v.id("participants"),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuthorizedUser(ctx, "participants:read_minimal");
    const canReadFull = hasPermission(user.role, "participants:read");

    const doc = await ctx.db.get("participants", args.participantId);
    if (doc === null) {
      return null;
    }

    const record = toParticipantRecord(doc);
    let duplicate_target: {
      _id: string;
      full_name: string;
      sheet_id: string;
      email?: string;
    } | null = null;

    if (doc.possible_duplicate_of) {
      const targetDoc = await ctx.db.get("participants", doc.possible_duplicate_of);
      if (targetDoc !== null) {
        duplicate_target = {
          _id: targetDoc._id,
          full_name: targetDoc.full_name,
          sheet_id: targetDoc.sheet_id,
          email: canReadFull ? targetDoc.email : undefined,
        };
      }
    }

    if (!canReadFull) {
      return {
        ...redactParticipantForMinimalRole(record),
        can_read_full: false as const,
        duplicate_target,
      };
    }

    return {
      ...record,
      can_read_full: true as const,
      duplicate_target,
    };
  },
});

export const exportParticipantsData = mutation({
  args: {
    format: v.union(v.literal("csv"), v.literal("json")),
    ...FilterArgs,
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuthorizedUser(ctx, "participants:export");

    const docs = await ctx.db
      .query("participants")
      .withIndex("by_created_at")
      .order("desc")
      .collect();
    const records = docs.map(toParticipantRecord);
    const filtered = filterAndSearchParticipants(records, args);

    const content =
      args.format === "csv"
        ? serializeParticipantsCsv(filtered)
        : serializeParticipantsJson(filtered);

    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = `best-event-participants-${dateStamp}.${args.format}`;

    await ctx.db.insert("audit_logs", {
      actor_user_id: user._id,
      actor_role: user.role,
      action: "participants.exported",
      target_type: "participants",
      target_id: filename,
      metadata: {
        format: args.format,
        count: String(filtered.length),
      },
      created_at: Date.now(),
    });

    return {
      format: args.format,
      filename,
      content,
      count: filtered.length,
    };
  },
});
