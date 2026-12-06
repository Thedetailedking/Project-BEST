import {
  type DataModelFromSchemaDefinition,
  type MutationBuilder,
  mutationGeneric,
} from "convex/server";
import { v, type GenericId } from "convex/values";
import {
  BACKUP_FORMAT_VERSION,
  computeBackupCounts,
  sanitizeUsersForBackup,
  validateBackupSnapshot,
} from "../src/features/ops/backup.js";
import type schema from "./schema.js";
import { requireAuthorizedUser } from "./users.js";

type AppDataModel = DataModelFromSchemaDefinition<typeof schema>;
const mutation = mutationGeneric as MutationBuilder<AppDataModel, "public">;

export const exportWorkspaceBackup = mutation({
  args: {},
  handler: async (ctx) => {
    const { user } = await requireAuthorizedUser(ctx, "settings:manage");
    const now = Date.now();

    const [
      users,
      participants,
      suppressions,
      templates,
      settingsDoc,
      automations,
      attendanceDocs,
      auditLogs,
    ] = await Promise.all([
      ctx.db.query("users").collect(),
      ctx.db.query("participants").collect(),
      ctx.db.query("email_suppressions").collect(),
      ctx.db.query("email_templates").collect(),
      ctx.db
        .query("event_settings")
        .withIndex("by_key", (q) => q.eq("key", "default"))
        .unique(),
      ctx.db.query("automations").collect(),
      ctx.db.query("attendance").collect(),
      ctx.db.query("audit_logs").withIndex("by_created_at").order("desc").take(500),
    ]);

    const templateNameById = new Map(templates.map((t) => [t._id, t.name]));
    const participantSheetIdById = new Map(participants.map((p) => [p._id, p.sheet_id]));

    const tables = {
      users: sanitizeUsersForBackup(users),
      participants: participants.map((p) => ({
        sheet_id: p.sheet_id,
        row_checksum: p.row_checksum,
        ...(p.first_name !== undefined ? { first_name: p.first_name } : {}),
        ...(p.last_name !== undefined ? { last_name: p.last_name } : {}),
        full_name: p.full_name,
        ...(p.email !== undefined ? { email: p.email } : {}),
        ...(p.normalized_email !== undefined ? { normalized_email: p.normalized_email } : {}),
        email_status: p.email_status,
        ...(p.phone !== undefined ? { phone: p.phone } : {}),
        ...(p.normalized_phone !== undefined ? { normalized_phone: p.normalized_phone } : {}),
        ...(p.registered_at !== undefined ? { registered_at: p.registered_at } : {}),
        source_updated_at: p.source_updated_at,
        ...(p.referrer !== undefined ? { referrer: p.referrer } : {}),
        ...(p.registration_source !== undefined
          ? { registration_source: p.registration_source }
          : {}),
        ...(p.team_department !== undefined ? { team_department: p.team_department } : {}),
        ...(p.consent_marketing !== undefined ? { consent_marketing: p.consent_marketing } : {}),
        origin: p.origin,
        raw_fields: p.raw_fields,
        last_synced_at: p.last_synced_at,
        created_at: p.created_at,
        updated_at: p.updated_at,
      })),
      email_suppressions: suppressions.map((s) => ({
        normalized_email: s.normalized_email,
        reason: s.reason,
        active: s.active,
        ...(s.note !== undefined ? { note: s.note } : {}),
        created_at: s.created_at,
        updated_at: s.updated_at,
      })),
      email_templates: templates.map((t) => ({
        name: t.name,
        subject: t.subject,
        html_body: t.html_body,
        ...(t.text_body !== undefined ? { text_body: t.text_body } : {}),
        supported_variables: t.supported_variables,
        created_at: t.created_at,
        updated_at: t.updated_at,
      })),
      ...(settingsDoc
        ? {
            event_settings: {
              key: "default" as const,
              event_name: settingsDoc.event_name,
              event_start_at: settingsDoc.event_start_at,
              event_timezone: settingsDoc.event_timezone,
              event_venue: settingsDoc.event_venue,
              updated_at: settingsDoc.updated_at,
            },
          }
        : {}),
      automations: automations.map((a) => ({
        name: a.name,
        trigger_type: a.trigger_type,
        offset_minutes: a.offset_minutes,
        template_name: templateNameById.get(a.template_id) ?? "Recovered Template",
        ...(a.reply_to !== undefined ? { reply_to: a.reply_to } : {}),
        audience_filter: a.audience_filter,
        active: a.active,
        max_attempts: a.max_attempts,
        created_at: a.created_at,
        updated_at: a.updated_at,
      })),
      attendance: attendanceDocs
        .map((att) => {
          const sheetId = participantSheetIdById.get(att.participant_id);
          if (!sheetId) return null;
          return {
            participant_sheet_id: sheetId,
            event_key: att.event_key,
            attendance_key: att.attendance_key,
            status: att.status,
            method: att.method,
            walk_in: att.walk_in,
            checked_in_at: att.checked_in_at,
            checked_in_by_name: att.checked_in_by_name,
            ...(att.correction_reason !== undefined
              ? { correction_reason: att.correction_reason }
              : {}),
            ...(att.corrected_by_name !== undefined
              ? { corrected_by_name: att.corrected_by_name }
              : {}),
            ...(att.corrected_at !== undefined ? { corrected_at: att.corrected_at } : {}),
            created_at: att.created_at,
            updated_at: att.updated_at,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null),
      audit_logs: auditLogs.map((log) => ({
        action: log.action,
        ...(log.actor_role !== undefined ? { actor_role: log.actor_role } : {}),
        target_type: log.target_type,
        target_id: log.target_id,
        created_at: log.created_at,
      })),
    };

    const counts = computeBackupCounts(tables);

    await ctx.db.insert("audit_logs", {
      actor_user_id: user._id,
      actor_role: user.role,
      action: "workspace.backup_exported",
      target_type: "workspace",
      target_id: "default",
      metadata: {
        participants: String(counts.participants),
        templates: String(counts.email_templates),
        attendance: String(counts.attendance),
      },
      created_at: now,
    });

    return {
      version: BACKUP_FORMAT_VERSION,
      exported_at: now,
      exported_by_email: user.email,
      counts,
      tables,
    };
  },
});

export const restoreWorkspaceBackup = mutation({
  args: {
    snapshotJson: v.string(),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuthorizedUser(ctx, "settings:manage");
    const snapshot = validateBackupSnapshot(args.snapshotJson);
    const now = Date.now();

    let participantsRestored = 0;
    let suppressionsRestored = 0;
    let templatesRestored = 0;
    let eventSettingsRestored = 0;
    let automationsRestored = 0;
    let attendanceRestored = 0;
    let skippedExisting = 0;

    const participantIdBySheetId = new Map<string, GenericId<"participants">>();

    // 1. Participants (keyed idempotently by sheet_id; never overwrite newer live records)
    for (const row of snapshot.tables.participants) {
      const existing = await ctx.db
        .query("participants")
        .withIndex("by_sheet_id", (q) => q.eq("sheet_id", row.sheet_id))
        .unique();
      if (existing !== null) {
        participantIdBySheetId.set(row.sheet_id, existing._id);
        skippedExisting += 1;
        continue;
      }
      const insertedId = await ctx.db.insert("participants", {
        ...row,
      });
      participantIdBySheetId.set(row.sheet_id, insertedId);
      participantsRestored += 1;
    }

    // 2. Email suppressions (keyed idempotently by normalized_email)
    for (const sup of snapshot.tables.email_suppressions) {
      const existing = await ctx.db
        .query("email_suppressions")
        .withIndex("by_normalized_email", (q) => q.eq("normalized_email", sup.normalized_email))
        .unique();
      if (existing !== null) {
        skippedExisting += 1;
        continue;
      }
      await ctx.db.insert("email_suppressions", {
        ...sup,
        created_by: user._id,
      });
      suppressionsRestored += 1;
    }

    // 3. Email templates (match by normalized name)
    const existingTemplates = await ctx.db.query("email_templates").collect();
    const templateIdByName = new Map(
      existingTemplates.map((t) => [t.name.trim().toLowerCase(), t._id]),
    );
    for (const tpl of snapshot.tables.email_templates) {
      const normalizedName = tpl.name.trim().toLowerCase();
      if (templateIdByName.has(normalizedName)) {
        skippedExisting += 1;
        continue;
      }
      const insertedTplId = await ctx.db.insert("email_templates", {
        ...tpl,
        created_by: user._id,
        updated_by: user._id,
      });
      templateIdByName.set(normalizedName, insertedTplId);
      templatesRestored += 1;
    }

    // 4. Event settings ("default" key)
    if (snapshot.tables.event_settings) {
      const existingSettings = await ctx.db
        .query("event_settings")
        .withIndex("by_key", (q) => q.eq("key", "default"))
        .unique();
      if (existingSettings === null) {
        await ctx.db.insert("event_settings", {
          ...snapshot.tables.event_settings,
          updated_by: user._id,
        });
        eventSettingsRestored = 1;
      } else {
        skippedExisting += 1;
      }
    }

    // 5. Automations (match by normalized name and resolved template)
    const existingAutomations = await ctx.db.query("automations").collect();
    const existingAutoNames = new Set(existingAutomations.map((a) => a.name.trim().toLowerCase()));
    for (const auto of snapshot.tables.automations) {
      const normalizedName = auto.name.trim().toLowerCase();
      if (existingAutoNames.has(normalizedName)) {
        skippedExisting += 1;
        continue;
      }
      const templateId = templateIdByName.get(auto.template_name.trim().toLowerCase());
      if (!templateId) {
        skippedExisting += 1;
        continue;
      }
      await ctx.db.insert("automations", {
        name: auto.name,
        trigger_type: auto.trigger_type,
        offset_minutes: auto.offset_minutes,
        template_id: templateId,
        ...(auto.reply_to !== undefined ? { reply_to: auto.reply_to } : {}),
        audience_filter: auto.audience_filter,
        active: auto.active,
        max_attempts: auto.max_attempts,
        created_by: user._id,
        updated_by: user._id,
        created_at: auto.created_at,
        updated_at: auto.updated_at,
      });
      existingAutoNames.add(normalizedName);
      automationsRestored += 1;
    }

    // 6. Attendance records (keyed idempotently by attendance_key)
    for (const att of snapshot.tables.attendance) {
      const existingAtt = await ctx.db
        .query("attendance")
        .withIndex("by_attendance_key", (q) => q.eq("attendance_key", att.attendance_key))
        .unique();
      if (existingAtt !== null) {
        skippedExisting += 1;
        continue;
      }
      const participantId = participantIdBySheetId.get(att.participant_sheet_id);
      if (!participantId) {
        skippedExisting += 1;
        continue;
      }
      await ctx.db.insert("attendance", {
        participant_id: participantId,
        event_key: att.event_key,
        attendance_key: att.attendance_key,
        status: att.status,
        method: att.method,
        walk_in: att.walk_in,
        checked_in_at: att.checked_in_at,
        checked_in_by: user._id,
        checked_in_by_name: att.checked_in_by_name,
        ...(att.correction_reason !== undefined
          ? { correction_reason: att.correction_reason }
          : {}),
        ...(att.corrected_by_name !== undefined
          ? { corrected_by_name: att.corrected_by_name }
          : {}),
        ...(att.corrected_at !== undefined ? { corrected_at: att.corrected_at } : {}),
        created_at: att.created_at,
        updated_at: att.updated_at,
      });
      attendanceRestored += 1;
    }

    await ctx.db.insert("audit_logs", {
      actor_user_id: user._id,
      actor_role: user.role,
      action: "workspace.backup_restored",
      target_type: "workspace",
      target_id: "default",
      metadata: {
        participants_restored: String(participantsRestored),
        templates_restored: String(templatesRestored),
        attendance_restored: String(attendanceRestored),
        skipped_existing: String(skippedExisting),
      },
      created_at: now,
    });

    return {
      participants_restored: participantsRestored,
      suppressions_restored: suppressionsRestored,
      templates_restored: templatesRestored,
      event_settings_restored: eventSettingsRestored,
      automations_restored: automationsRestored,
      attendance_restored: attendanceRestored,
      skipped_existing: skippedExisting,
    };
  },
});
