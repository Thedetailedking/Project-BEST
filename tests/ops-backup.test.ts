import { convexTest } from "convex-test";
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { registerPassword } from "@convex-dev/auth/components/password/test";
import { afterEach, describe, expect, it } from "vitest";
import schema from "../convex/schema.js";
import * as authModule from "../convex/auth.js";
import * as automationsMutationsModule from "../convex/automationsMutations.js";
import * as campaignsMutationsModule from "../convex/campaignsMutations.js";
import * as checkinModule from "../convex/checkin.js";
import * as emailMutationsModule from "../convex/emailMutations.js";
import * as opsModule from "../convex/ops.js";
import * as syncModule from "../convex/sync.js";
import * as usersModule from "../convex/users.js";
import { authUsersApi } from "../src/features/auth/convexRef.js";
import { automationsApi } from "../src/features/automations/convexRef.js";
import { campaignsApi } from "../src/features/campaigns/convexRef.js";
import { checkinApi } from "../src/features/checkin/convexRef.js";
import { emailApi } from "../src/features/email/convexRef.js";
import { opsApi } from "../src/features/ops/convexRef.js";
import { validateBackupSnapshot } from "../src/features/ops/backup.js";

function createOpsTestConvex() {
  const modules = {
    "./_generated/api.ts": async () => ({}),
    "./auth.ts": async () => authModule,
    "./automationsMutations.ts": async () => automationsMutationsModule,
    "./campaignsMutations.ts": async () => campaignsMutationsModule,
    "./checkin.ts": async () => checkinModule,
    "./emailMutations.ts": async () => emailMutationsModule,
    "./ops.ts": async () => opsModule,
    "./sync.ts": async () => syncModule,
    "./users.ts": async () => usersModule,
  };
  const t = convexTest(schema, modules);
  registerCore(t, "auth");
  registerPassword(t, "authPassword");
  return t;
}

const ORIGINAL_BOOTSTRAP_EMAIL = process.env.INITIAL_SUPER_ADMIN_EMAIL;
const ORIGINAL_CLOUD_URL = process.env.CONVEX_CLOUD_URL;

afterEach(() => {
  if (ORIGINAL_BOOTSTRAP_EMAIL === undefined) delete process.env.INITIAL_SUPER_ADMIN_EMAIL;
  else process.env.INITIAL_SUPER_ADMIN_EMAIL = ORIGINAL_BOOTSTRAP_EMAIL;
  if (ORIGINAL_CLOUD_URL === undefined) delete process.env.CONVEX_CLOUD_URL;
  else process.env.CONVEX_CLOUD_URL = ORIGINAL_CLOUD_URL;
});

describe("Phase 8 workspace backup, idempotent restore & RBAC", () => {
  it("enforces super_admin RBAC, excludes secrets, and restores wiped workspace data idempotently", async () => {
    const t = createOpsTestConvex();
    process.env.INITIAL_SUPER_ADMIN_EMAIL = "ops-root@best.example";
    process.env.CONVEX_CLOUD_URL = "https://best-event-hub.convex.cloud";

    const boot = await t.mutation(authUsersApi.auth.bootstrapFirstSuperAdmin, {
      email: "ops-root@best.example",
      name: "Ops Root",
      password: "Ops-Strong-Password!99",
    });
    expect(boot.status).toBe("complete");
    if (boot.status !== "complete") throw new Error("Expected complete");

    const asSuperAdmin = t.withIdentity(sessionIdentity(boot.tokens));

    await asSuperAdmin.mutation(authUsersApi.users.provisionStaffUser, {
      email: "admin-ops@best.example",
      name: "Admin Ops",
      role: "admin",
      password: "Admin-Strong-Password!99",
    });
    const adminSignIn = await t.mutation(authUsersApi.auth.signInWithEmailPassword, {
      email: "admin-ops@best.example",
      password: "Admin-Strong-Password!99",
    });
    if (adminSignIn.status !== "complete") throw new Error("Admin sign-in failed");
    const asAdmin = t.withIdentity(sessionIdentity(adminSignIn.tokens));

    // RBAC check: non-super_admin cannot export or restore workspace backups.
    await expect(asAdmin.mutation(opsApi.ops.exportWorkspaceBackup, {})).rejects.toThrow();
    await expect(
      asAdmin.mutation(opsApi.ops.restoreWorkspaceBackup, { snapshotJson: "{}" }),
    ).rejects.toThrow();

    // Seed workspace data across participants, suppressions, templates, event_settings, automations, and attendance.
    await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("participants", {
        sheet_id: "reg-ops-1",
        row_checksum: "sum-1",
        full_name: "Adaeze Nwachukwu",
        first_name: "Adaeze",
        last_name: "Nwachukwu",
        email: "adaeze@example.com",
        normalized_email: "adaeze@example.com",
        email_status: "valid",
        phone: "+2348011112222",
        normalized_phone: "+2348011112222",
        source_updated_at: 1_760_000_000_000,
        origin: "sheet",
        raw_fields: { "Full Name": "Adaeze Nwachukwu" },
        last_synced_at: now,
        created_at: now,
        updated_at: now,
      });
    });

    await asSuperAdmin.mutation(emailApi.emailMutations.upsertManualSuppression, {
      email: "bounced-guest@example.com",
      reason: "manual",
      note: "Bounce verification",
    });

    const tpl = await asSuperAdmin.mutation(campaignsApi.campaignsMutations.saveTemplate, {
      name: "Welcome Pack",
      subject: "Welcome {{first_name}}",
      html_body: "<p>Hello {{first_name}}</p>",
    });

    await asSuperAdmin.mutation(automationsApi.automationsMutations.saveEventSettings, {
      event_name: "PROJECT B.E.S.T Summit",
      event_start_at: Date.UTC(2026, 11, 20, 8, 0),
      event_timezone: "Africa/Lagos",
      event_venue: "Main Auditorium",
    });

    await asSuperAdmin.mutation(automationsApi.automationsMutations.saveAutomation, {
      name: "Instant Welcome",
      trigger_type: "registration_welcome",
      offset_minutes: 0,
      template_id: tpl.templateId,
      audience_filter: { origin: "all" },
      active: true,
    });

    const roster = await asSuperAdmin.query(checkinApi.checkin.listCheckInRoster, {});
    const targetParticipant = roster.items.find((r) => r.sheet_id === "reg-ops-1");
    if (!targetParticipant) throw new Error("Seeded participant not found");

    await asSuperAdmin.mutation(checkinApi.checkin.checkInParticipant, {
      participantId: targetParticipant._id as never,
    });

    const snapshot = await asSuperAdmin.mutation(opsApi.ops.exportWorkspaceBackup, {});
    expect(snapshot.version).toBe(1);
    expect(snapshot.counts.participants).toBe(1);
    expect(snapshot.counts.email_suppressions).toBe(1);
    expect(snapshot.counts.email_templates).toBe(1);
    expect(snapshot.counts.automations).toBe(1);
    expect(snapshot.counts.attendance).toBe(1);

    const rawSerialized = JSON.stringify(snapshot);
    expect(rawSerialized).not.toContain("auth_subject");
    expect(rawSerialized).not.toContain("password");
    expect(rawSerialized).not.toContain("token_hash");

    // Simulate data wipe on operational tables before testing recovery.
    await t.run(async (ctx) => {
      for (const row of await ctx.db.query("attendance").collect()) await ctx.db.delete(row._id);
      for (const row of await ctx.db.query("automations").collect()) await ctx.db.delete(row._id);
      for (const row of await ctx.db.query("event_settings").collect()) await ctx.db.delete(row._id);
      for (const row of await ctx.db.query("email_templates").collect()) await ctx.db.delete(row._id);
      for (const row of await ctx.db.query("email_suppressions").collect()) await ctx.db.delete(row._id);
      for (const row of await ctx.db.query("participants").collect()) await ctx.db.delete(row._id);
    });

    const restoreFirst = await asSuperAdmin.mutation(opsApi.ops.restoreWorkspaceBackup, {
      snapshotJson: rawSerialized,
    });
    expect(restoreFirst).toEqual({
      participants_restored: 1,
      suppressions_restored: 1,
      templates_restored: 1,
      event_settings_restored: 1,
      automations_restored: 1,
      attendance_restored: 1,
      skipped_existing: 0,
    });

    // Repeat restore must stay idempotent without duplicating records.
    const restoreRepeat = await asSuperAdmin.mutation(opsApi.ops.restoreWorkspaceBackup, {
      snapshotJson: rawSerialized,
    });
    expect(restoreRepeat.participants_restored).toBe(0);
    expect(restoreRepeat.templates_restored).toBe(0);
    expect(restoreRepeat.automations_restored).toBe(0);
    expect(restoreRepeat.attendance_restored).toBe(0);
    expect(restoreRepeat.skipped_existing).toBe(6);

    const postRestoreRoster = await asSuperAdmin.query(checkinApi.checkin.listCheckInRoster, {});
    expect(postRestoreRoster.items).toHaveLength(1);
    expect(postRestoreRoster.items[0]?.attendance?.status).toBe("checked_in");
  });

  it("rejects malformed or wrong-version backup payloads", () => {
    expect(() => validateBackupSnapshot("{not json")).toThrow(/valid JSON/i);
    expect(() => validateBackupSnapshot({ version: 99 })).toThrow(/snapshot/i);
  });
});
