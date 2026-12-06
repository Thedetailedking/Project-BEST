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
import { hasPermission } from "../src/features/auth/rbac.js";
import {
  computeAttendanceStats,
  findPossibleWalkInMatches,
  normalizeCheckInPhone,
} from "../src/features/checkin/matching.js";
import {
  AttendanceCorrectionSchema,
  WalkInInputSchema,
} from "../src/features/checkin/schemas.js";
import { normalizeEmailAddress } from "../src/features/email/schemas.js";
import { redactParticipantForMinimalRole } from "../src/features/participants/query.js";
import type schema from "./schema.js";
import { requireAuthorizedUser } from "./users.js";

type AppDataModel = DataModelFromSchemaDefinition<typeof schema>;
const query = queryGeneric as QueryBuilder<AppDataModel, "public">;
const mutation = mutationGeneric as MutationBuilder<AppDataModel, "public">;
const internalQuery = internalQueryGeneric as QueryBuilder<AppDataModel, "internal">;
const internalMutation = internalMutationGeneric as MutationBuilder<AppDataModel, "internal">;

const DEFAULT_EVENT_KEY = "default";

function toAttendanceKey(participantId: GenericId<"participants">): string {
  return `${DEFAULT_EVENT_KEY}:${participantId}`;
}

export const listCheckInRoster = query({
  args: {
    search: v.optional(v.string()),
    status_filter: v.optional(
      v.union(
        v.literal("all"),
        v.literal("checked_in"),
        v.literal("not_checked_in"),
        v.literal("walk_in"),
      ),
    ),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuthorizedUser(ctx, "participants:read_minimal");
    const canReadFull = hasPermission(user.role, "participants:read");
    const canCorrect = hasPermission(user.role, "attendance:correct");
    const canReadSync = hasPermission(user.role, "sync:read");

    const [participants, attendanceRows, writebackRows] = await Promise.all([
      ctx.db.query("participants").withIndex("by_created_at").order("desc").collect(),
      ctx.db.query("attendance").collect(),
      canReadSync
        ? ctx.db.query("walk_in_writebacks").order("desc").take(50)
        : Promise.resolve([]),
    ]);

    const attendanceByParticipant = new Map<
      string,
      AppDataModel["attendance"]["document"]
    >();
    for (const row of attendanceRows) {
      attendanceByParticipant.set(row.participant_id, row);
    }

    const stats = computeAttendanceStats(
      participants.map((p) => ({ _id: p._id, origin: p.origin })),
      attendanceRows.map((a) => ({
        participant_id: a.participant_id,
        status: a.status,
      })),
    );

    const searchQuery = args.search?.trim().toLowerCase() ?? "";
    const statusFilter = args.status_filter ?? "all";
    const bound = Math.min(Math.max(args.limit ?? 100, 1), 250);

    const participantNameById = new Map<string, string>();
    for (const p of participants) {
      participantNameById.set(p._id, p.full_name);
    }

    const filtered = participants.filter((p) => {
      const att = attendanceByParticipant.get(p._id);
      const isCheckedIn = att?.status === "checked_in";

      if (statusFilter === "checked_in" && !isCheckedIn) return false;
      if (statusFilter === "not_checked_in" && isCheckedIn) return false;
      if (statusFilter === "walk_in" && p.origin !== "walk_in") return false;

      if (searchQuery.length > 0) {
        const haystack = [
          p.full_name,
          p.email ?? "",
          p.phone ?? "",
          p.normalized_phone ?? "",
          p.sheet_id,
          p.team_department ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(searchQuery)) return false;
      }

      return true;
    });

    const items = filtered.slice(0, bound).map((p) => {
      const att = attendanceByParticipant.get(p._id);
      const base = redactParticipantForMinimalRole({
        _id: p._id,
        sheet_id: p.sheet_id,
        row_checksum: p.row_checksum,
        first_name: p.first_name,
        last_name: p.last_name,
        full_name: p.full_name,
        email: p.email,
        normalized_email: p.normalized_email,
        email_status: p.email_status,
        phone: p.phone,
        normalized_phone: p.normalized_phone,
        registered_at: p.registered_at,
        source_updated_at: p.source_updated_at,
        referrer: p.referrer,
        registration_source: p.registration_source,
        team_department: p.team_department,
        consent_marketing: p.consent_marketing,
        origin: p.origin,
        possible_duplicate_of: p.possible_duplicate_of,
        raw_fields: p.raw_fields,
        last_synced_at: p.last_synced_at,
        created_at: p.created_at,
        updated_at: p.updated_at,
      });

      return {
        ...base,
        ...(canReadFull ? { raw_fields: p.raw_fields } : {}),
        attendance: att
          ? {
              status: att.status,
              method: att.method,
              walk_in: att.walk_in,
              checked_in_at: att.checked_in_at,
              checked_in_by_name: att.checked_in_by_name,
              ...(canCorrect && att.correction_reason
                ? { correction_reason: att.correction_reason }
                : {}),
              ...(canCorrect && att.corrected_by_name
                ? { corrected_by_name: att.corrected_by_name }
                : {}),
              ...(att.corrected_at ? { corrected_at: att.corrected_at } : {}),
            }
          : null,
      };
    });

    const writebacks = writebackRows.map((wb) => ({
      ...wb,
      full_name: participantNameById.get(wb.participant_id) ?? wb.sheet_id,
    }));

    return {
      stats,
      total_matches: filtered.length,
      items,
      writebacks,
      permissions: {
        can_correct: canCorrect,
        can_read_sync: canReadSync,
      },
    };
  },
});

export const findWalkInMatches = query({
  args: {
    full_name: v.string(),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireAuthorizedUser(ctx, "walkin:create");
    const participants = await ctx.db.query("participants").collect();
    return findPossibleWalkInMatches(args, participants);
  },
});

export const checkInParticipant = mutation({
  args: {
    participantId: v.id("participants"),
  },
  returns: v.object({
    attendanceId: v.id("attendance"),
    checked_in_at: v.number(),
    checked_in_by_name: v.string(),
  }),
  handler: async (ctx, args) => {
    const { user: actor } = await requireAuthorizedUser(ctx, "attendance:checkin");
    const participant = await ctx.db.get("participants", args.participantId);
    if (!participant) {
      throw new ConvexError({
        code: "PARTICIPANT_NOT_FOUND",
        message: "Participant record not found.",
      });
    }

    const attendanceKey = toAttendanceKey(participant._id);
    const existingRows = await ctx.db
      .query("attendance")
      .withIndex("by_attendance_key", (q) => q.eq("attendance_key", attendanceKey))
      .collect();

    const activeRow = existingRows.find((r) => r.status === "checked_in");
    if (activeRow) {
      throw new ConvexError({
        code: "ALREADY_CHECKED_IN",
        message: `${participant.full_name} was already checked in by ${activeRow.checked_in_by_name} at ${new Date(activeRow.checked_in_at).toLocaleTimeString()}.`,
      });
    }

    const now = Date.now();
    const reversedRow = existingRows[0];
    let attendanceId: GenericId<"attendance">;

    if (reversedRow) {
      await ctx.db.patch("attendance", reversedRow._id, {
        status: "checked_in",
        method: participant.origin === "walk_in" ? "walk_in" : "staff_search",
        walk_in: participant.origin === "walk_in",
        checked_in_at: now,
        checked_in_by: actor._id,
        checked_in_by_name: actor.name,
        correction_reason: undefined,
        corrected_by: undefined,
        corrected_by_name: undefined,
        corrected_at: undefined,
        updated_at: now,
      });
      attendanceId = reversedRow._id;
    } else {
      attendanceId = await ctx.db.insert("attendance", {
        participant_id: participant._id,
        event_key: DEFAULT_EVENT_KEY,
        attendance_key: attendanceKey,
        status: "checked_in",
        method: participant.origin === "walk_in" ? "walk_in" : "staff_search",
        walk_in: participant.origin === "walk_in",
        checked_in_at: now,
        checked_in_by: actor._id,
        checked_in_by_name: actor.name,
        created_at: now,
        updated_at: now,
      });
    }

    await ctx.db.insert("audit_logs", {
      actor_user_id: actor._id,
      actor_role: actor.role,
      action: "attendance.checked_in",
      target_type: "attendance",
      target_id: attendanceId,
      metadata: {
        participant_id: participant._id,
        full_name: participant.full_name,
      },
      created_at: now,
    });

    return {
      attendanceId,
      checked_in_at: now,
      checked_in_by_name: actor.name,
    };
  },
});

export const correctAttendanceRecord = mutation({
  args: {
    participantId: v.id("participants"),
    reason: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { user: actor } = await requireAuthorizedUser(ctx, "attendance:correct");
    const parsed = AttendanceCorrectionSchema.safeParse(args);
    if (!parsed.success) {
      throw new ConvexError({
        code: "INVALID_CORRECTION_REASON",
        message: parsed.error.issues[0]?.message ?? "Provide a reversal reason.",
      });
    }

    const attendanceKey = toAttendanceKey(args.participantId);
    const existing = await ctx.db
      .query("attendance")
      .withIndex("by_attendance_key", (q) => q.eq("attendance_key", attendanceKey))
      .first();

    if (!existing || existing.status !== "checked_in") {
      throw new ConvexError({
        code: "ATTENDANCE_NOT_ACTIVE",
        message: "No active check-in record found for this participant.",
      });
    }

    const now = Date.now();
    await ctx.db.patch("attendance", existing._id, {
      status: "reversed",
      correction_reason: parsed.data.reason,
      corrected_by: actor._id,
      corrected_by_name: actor.name,
      corrected_at: now,
      updated_at: now,
    });

    await ctx.db.insert("audit_logs", {
      actor_user_id: actor._id,
      actor_role: actor.role,
      action: "attendance.reversed",
      target_type: "attendance",
      target_id: existing._id,
      metadata: {
        participant_id: args.participantId,
        reason: parsed.data.reason,
      },
      created_at: now,
    });

    return null;
  },
});

export const createWalkInParticipant = mutation({
  args: {
    full_name: v.string(),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    team_department: v.optional(v.string()),
    referrer: v.optional(v.string()),
    confirm_duplicate: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { user: actor } = await requireAuthorizedUser(ctx, "walkin:create");
    const parsed = WalkInInputSchema.safeParse(args);
    if (!parsed.success) {
      throw new ConvexError({
        code: "INVALID_WALKIN_INPUT",
        message: parsed.error.issues[0]?.message ?? "Invalid walk-in details.",
      });
    }

    const allParticipants = await ctx.db.query("participants").collect();
    const matches = findPossibleWalkInMatches(parsed.data, allParticipants);
    if (matches.length > 0 && !parsed.data.confirm_duplicate) {
      return {
        created: false as const,
        matches,
      };
    }

    const now = Date.now();
    const sheetId = `walkin:${crypto.randomUUID()}`;
    const rawEmail = parsed.data.email?.trim() || undefined;
    const normalizedEmail = rawEmail ? normalizeEmailAddress(rawEmail) : null;
    const emailStatus = !rawEmail
      ? ("missing" as const)
      : normalizedEmail
        ? ("valid" as const)
        : ("invalid" as const);

    const rawPhone = parsed.data.phone?.trim() || undefined;
    const normalizedPhone = normalizeCheckInPhone(rawPhone) ?? undefined;
    const department = parsed.data.team_department?.trim() || undefined;
    const referrer = parsed.data.referrer?.trim() || undefined;

    const nameParts = parsed.data.full_name.trim().split(/\s+/);
    const firstName = nameParts[0];
    const lastName = nameParts.length > 1 ? nameParts.slice(1).join(" ") : undefined;

    const participantId = await ctx.db.insert("participants", {
      sheet_id: sheetId,
      row_checksum: `walkin:${now}`,
      ...(firstName ? { first_name: firstName } : {}),
      ...(lastName ? { last_name: lastName } : {}),
      full_name: parsed.data.full_name,
      ...(rawEmail ? { email: rawEmail } : {}),
      ...(normalizedEmail ? { normalized_email: normalizedEmail } : {}),
      email_status: emailStatus,
      ...(rawPhone ? { phone: rawPhone } : {}),
      ...(normalizedPhone ? { normalized_phone: normalizedPhone } : {}),
      registered_at: now,
      source_updated_at: now,
      ...(referrer ? { referrer } : {}),
      registration_source: "Walk-in Desk",
      ...(department ? { team_department: department } : {}),
      origin: "walk_in",
      ...(matches[0]
        ? { possible_duplicate_of: matches[0].participant_id as GenericId<"participants"> }
        : {}),
      raw_fields: {
        "Registration ID": sheetId,
        "Full Name": parsed.data.full_name,
        ...(rawEmail ? { Email: rawEmail } : {}),
        ...(rawPhone ? { Phone: rawPhone } : {}),
        ...(department ? { Department: department } : {}),
        ...(referrer ? { Referrer: referrer } : {}),
        "Registration Source": "Walk-in Desk",
      },
      last_synced_at: now,
      created_at: now,
      updated_at: now,
    });

    const attendanceId = await ctx.db.insert("attendance", {
      participant_id: participantId,
      event_key: DEFAULT_EVENT_KEY,
      attendance_key: toAttendanceKey(participantId),
      status: "checked_in",
      method: "walk_in",
      walk_in: true,
      checked_in_at: now,
      checked_in_by: actor._id,
      checked_in_by_name: actor.name,
      created_at: now,
      updated_at: now,
    });

    const writebackId = await ctx.db.insert("walk_in_writebacks", {
      participant_id: participantId,
      sheet_id: sheetId,
      status: "pending",
      attempts: 0,
      created_at: now,
      updated_at: now,
    });

    await ctx.db.insert("audit_logs", {
      actor_user_id: actor._id,
      actor_role: actor.role,
      action: "walkin.created",
      target_type: "participant",
      target_id: participantId,
      metadata: {
        sheet_id: sheetId,
        full_name: parsed.data.full_name,
        attendance_id: attendanceId,
        writeback_id: writebackId,
      },
      created_at: now,
    });

    return {
      created: true as const,
      participantId,
      attendanceId,
      writebackId,
      sheet_id: sheetId,
    };
  },
});

export const retryWalkInWriteback = mutation({
  args: {
    writebackId: v.id("walk_in_writebacks"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { user: actor } = await requireAuthorizedUser(ctx, "participants:write");
    const row = await ctx.db.get("walk_in_writebacks", args.writebackId);
    if (!row) {
      throw new ConvexError({
        code: "WRITEBACK_NOT_FOUND",
        message: "Write-back record not found.",
      });
    }

    const now = Date.now();
    await ctx.db.patch("walk_in_writebacks", row._id, {
      status: "pending",
      attempts: 0,
      last_error: undefined,
      updated_at: now,
    });

    await ctx.db.insert("audit_logs", {
      actor_user_id: actor._id,
      actor_role: actor.role,
      action: "walkin.writeback_retry_queued",
      target_type: "walk_in_writeback",
      target_id: row._id,
      metadata: { sheet_id: row.sheet_id },
      created_at: now,
    });

    return null;
  },
});

export const pullPendingWritebacksInternal = internalQuery({
  args: {
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const bound = Math.min(Math.max(args.limit ?? 50, 1), 100);
    const [pendingRows, failedRows] = await Promise.all([
      ctx.db
        .query("walk_in_writebacks")
        .withIndex("by_status_created_at", (q) => q.eq("status", "pending"))
        .take(bound),
      ctx.db
        .query("walk_in_writebacks")
        .withIndex("by_status_attempts_created_at", (q) =>
          // Filter attempts < 5 at index level so exhausted rows never crowd out retryable write-backs.
          q.eq("status", "failed").lt("attempts", 5),
        )
        .take(bound),
    ]);

    const combined = [...pendingRows, ...failedRows].slice(0, bound);

    const items = [];
    for (const row of combined) {
      const participant = await ctx.db.get("participants", row.participant_id);
      if (!participant) continue;
      items.push({
        writeback_id: row._id,
        participant_id: row.participant_id,
        sheet_id: row.sheet_id,
        full_name: participant.full_name,
        first_name: participant.first_name ?? "",
        last_name: participant.last_name ?? "",
        email: participant.email ?? "",
        phone: participant.phone ?? "",
        referrer: participant.referrer ?? "",
        team_department: participant.team_department ?? "",
        registration_source: participant.registration_source ?? "Walk-in Desk",
        registered_at: participant.registered_at ?? participant.created_at,
      });
    }
    return items;
  },
});

export const ackWritebacksInternal = internalMutation({
  args: {
    results: v.array(
      v.object({
        writeback_id: v.id("walk_in_writebacks"),
        ok: v.boolean(),
        error: v.optional(v.string()),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    let syncedCount = 0;
    let failedCount = 0;

    for (const item of args.results) {
      const existing = await ctx.db.get("walk_in_writebacks", item.writeback_id);
      if (!existing) continue;

      if (item.ok) {
        syncedCount += 1;
        await ctx.db.patch("walk_in_writebacks", existing._id, {
          status: "synced",
          attempts: existing.attempts + 1,
          last_error: undefined,
          synced_at: now,
          last_attempt_at: now,
          updated_at: now,
        });
      } else {
        failedCount += 1;
        await ctx.db.patch("walk_in_writebacks", existing._id, {
          status: "failed",
          attempts: existing.attempts + 1,
          last_error: item.error ?? "Google Sheet write-back failed.",
          last_attempt_at: now,
          updated_at: now,
        });
      }
    }

    return { syncedCount, failedCount };
  },
});
