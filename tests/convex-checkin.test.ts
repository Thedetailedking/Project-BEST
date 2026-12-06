import { convexTest } from "convex-test";
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { registerPassword } from "@convex-dev/auth/components/password/test";
import { afterEach, describe, expect, it } from "vitest";
import schema from "../convex/schema.js";
import * as authModule from "../convex/auth.js";
import * as checkinModule from "../convex/checkin.js";
import * as checkinActionsModule from "../convex/checkinActions.js";
import * as participantsModule from "../convex/participants.js";
import * as syncModule from "../convex/sync.js";
import * as usersModule from "../convex/users.js";
import { authUsersApi } from "../src/features/auth/convexRef.js";
import { checkinApi } from "../src/features/checkin/convexRef.js";
import { participantsApi } from "../src/features/participants/convexRef.js";
import { signSyncPayload } from "../src/features/sync/auth.js";

function createCheckInTestConvex() {
  const modules = {
    "./_generated/api.ts": async () => ({}),
    "./auth.ts": async () => authModule,
    "./checkin.ts": async () => checkinModule,
    "./checkinActions.ts": async () => checkinActionsModule,
    "./participants.ts": async () => participantsModule,
    "./sync.ts": async () => syncModule,
    "./users.ts": async () => usersModule,
  };
  const t = convexTest(schema, modules);
  registerCore(t, "auth");
  registerPassword(t, "authPassword");
  return t;
}

const TEST_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const ORIGINAL_SYNC_SECRET = process.env.SYNC_SHARED_SECRET;
const ORIGINAL_BOOTSTRAP_EMAIL = process.env.INITIAL_SUPER_ADMIN_EMAIL;
const ORIGINAL_CLOUD_URL = process.env.CONVEX_CLOUD_URL;

afterEach(() => {
  if (ORIGINAL_SYNC_SECRET === undefined) delete process.env.SYNC_SHARED_SECRET;
  else process.env.SYNC_SHARED_SECRET = ORIGINAL_SYNC_SECRET;
  if (ORIGINAL_BOOTSTRAP_EMAIL === undefined) delete process.env.INITIAL_SUPER_ADMIN_EMAIL;
  else process.env.INITIAL_SUPER_ADMIN_EMAIL = ORIGINAL_BOOTSTRAP_EMAIL;
  if (ORIGINAL_CLOUD_URL === undefined) delete process.env.CONVEX_CLOUD_URL;
  else process.env.CONVEX_CLOUD_URL = ORIGINAL_CLOUD_URL;
});

async function setupStaffAndParticipants(t: ReturnType<typeof createCheckInTestConvex>) {
  process.env.CONVEX_CLOUD_URL = "https://some-deployment.convex.cloud";
  process.env.INITIAL_SUPER_ADMIN_EMAIL = "super@best.org";

  const boot = await t.mutation(authUsersApi.auth.bootstrapFirstSuperAdmin, {
    email: "super@best.org",
    name: "Super Admin",
    password: "SuperPassword!2026",
  });
  if (boot.status !== "complete") throw new Error("Failed bootstrap");
  const superClient = t.withIdentity(sessionIdentity(boot.tokens));

  await superClient.mutation(authUsersApi.users.provisionStaffUser, {
    email: "admin@best.org",
    name: "Ops Admin",
    role: "admin",
    password: "AdminPassword!2026",
  });
  await superClient.mutation(authUsersApi.users.provisionStaffUser, {
    email: "staff@best.org",
    name: "Desk Staff",
    role: "checkin_staff",
    password: "StaffPassword!2026",
  });

  const adminSign = await t.mutation(authUsersApi.auth.signInWithEmailPassword, {
    email: "admin@best.org",
    password: "AdminPassword!2026",
  });
  const staffSign = await t.mutation(authUsersApi.auth.signInWithEmailPassword, {
    email: "staff@best.org",
    password: "StaffPassword!2026",
  });
  if (adminSign.status !== "complete" || staffSign.status !== "complete") {
    throw new Error("Failed sign in");
  }

  const adminClient = t.withIdentity(sessionIdentity(adminSign.tokens));
  const staffClient = t.withIdentity(sessionIdentity(staffSign.tokens));

  const participantId = await t.run(async (ctx) => {
    const now = Date.now();
    return await ctx.db.insert("participants", {
      sheet_id: "sheet-ada",
      row_checksum: "c1",
      first_name: "Ada",
      full_name: "Ada Okafor",
      email: "ada@example.com",
      normalized_email: "ada@example.com",
      email_status: "valid",
      phone: "08021378292",
      normalized_phone: "+2348021378292",
      source_updated_at: now,
      origin: "sheet",
      raw_fields: { SecretCol: "SensitiveSheetNote" },
      last_synced_at: now,
      created_at: now,
      updated_at: now,
    });
  });

  return { adminClient, staffClient, participantId };
}

describe("Phase 7 Convex check-in, walk-ins, redaction, and write-back integration", () => {
  it("enforces duplicate guard, RBAC correction, minimal redaction, walk-in match check, and signed write-back", async () => {
    const t = createCheckInTestConvex();
    const { adminClient, staffClient, participantId } =
      await setupStaffAndParticipants(t);

    // Check-in staff sees minimal redacted fields (no raw_fields, no writebacks, no correct permission).
    const staffRoster = await staffClient.query(checkinApi.checkin.listCheckInRoster, {});
    expect(staffRoster.permissions.can_correct).toBe(false);
    expect(staffRoster.writebacks).toHaveLength(0);
    expect("raw_fields" in (staffRoster.items[0] ?? {})).toBe(false);

    // Staff checks in Ada -> succeeds; repeat check-in blocked atomically.
    const checkedIn = await staffClient.mutation(checkinApi.checkin.checkInParticipant, {
      participantId,
    });
    expect(checkedIn.checked_in_by_name).toBe("Desk Staff");

    await expect(
      staffClient.mutation(checkinApi.checkin.checkInParticipant, { participantId }),
    ).rejects.toThrow(/ALREADY_CHECKED_IN/);

    // Check-in staff cannot reverse attendance; admin can reverse with reason and staff can re-check-in.
    await expect(
      staffClient.mutation(checkinApi.checkin.correctAttendanceRecord, {
        participantId,
        reason: "Wrong person",
      }),
    ).rejects.toThrow();

    await adminClient.mutation(checkinApi.checkin.correctAttendanceRecord, {
      participantId,
      reason: "Accidental tap",
    });

    await staffClient.mutation(checkinApi.checkin.checkInParticipant, { participantId });

    // Walk-in duplicate detection warns on matching email/phone/name before creating.
    const matchCheck = await staffClient.mutation(
      checkinApi.checkin.createWalkInParticipant,
      {
        full_name: "Ada Okafor",
        email: "ada@example.com",
      },
    );
    expect(matchCheck.created).toBe(false);
    if (!matchCheck.created) {
      expect(matchCheck.matches).toHaveLength(1);
    }

    // Distinct walk-in creates participant, attendance, and pending write-back.
    const walkInResult = await staffClient.mutation(
      checkinApi.checkin.createWalkInParticipant,
      {
        full_name: "Tunde Bakare",
        email: "tunde@example.com",
        phone: "08030001111",
        team_department: "Logistics",
      },
    );
    expect(walkInResult.created).toBe(true);
    if (!walkInResult.created) throw new Error("Expected walk-in created");
    expect(walkInResult.sheet_id.startsWith("walkin:")).toBe(true);

    // Overview dashboard summary includes accurate attendance metrics.
    const dash = await adminClient.query(participantsApi.participants.getDashboardSummary, {});
    expect(dash.attendance).toEqual({
      total_registered: 2,
      prior_registered: 1,
      checked_in: 2,
      not_checked_in: 0,
      walk_ins: 1,
      attendance_pct: 100,
    });

    // Signed write-back action rejects bad signatures, pulls pending, records failed -> retry -> synced.
    process.env.SYNC_SHARED_SECRET = TEST_SECRET;
    const pullBody = JSON.stringify({ action: "pull_pending", limit: 10 });
    const nowSec = Math.floor(Date.now() / 1000);
    const badSig = signSyncPayload(pullBody, "f".repeat(64), nowSec);

    await expect(
      t.action(checkinApi.checkinActions.handleSignedWritebackAction, {
        rawBody: pullBody,
        timestampHeader: badSig.timestamp,
        signatureHeader: badSig.signature,
      }),
    ).rejects.toThrow(/UNAUTHORIZED_WRITEBACK/);

    const goodPullSig = signSyncPayload(pullBody, TEST_SECRET, nowSec);
    const pulled = await t.action(
      checkinApi.checkinActions.handleSignedWritebackAction,
      {
        rawBody: pullBody,
        timestampHeader: goodPullSig.timestamp,
        signatureHeader: goodPullSig.signature,
      },
    );
    expect(pulled.action).toBe("pull_pending");
    if (pulled.action !== "pull_pending") throw new Error("Expected pull_pending");
    expect(pulled.items).toHaveLength(1);
    expect(pulled.items[0]?.sheet_id).toBe(walkInResult.sheet_id);

    // Mark failed -> retry -> mark synced.
    const failBody = JSON.stringify({
      action: "ack_writeback",
      results: [
        {
          writeback_id: walkInResult.writebackId,
          ok: false,
          error: "Sheet temporarily locked",
        },
      ],
    });
    const failSig = signSyncPayload(failBody, TEST_SECRET, nowSec);
    await t.action(checkinApi.checkinActions.handleSignedWritebackAction, {
      rawBody: failBody,
      timestampHeader: failSig.timestamp,
      signatureHeader: failSig.signature,
    });

    await adminClient.mutation(checkinApi.checkin.retryWalkInWriteback, {
      writebackId: walkInResult.writebackId,
    });

    const syncBody = JSON.stringify({
      action: "ack_writeback",
      results: [{ writeback_id: walkInResult.writebackId, ok: true }],
    });
    const syncSig = signSyncPayload(syncBody, TEST_SECRET, nowSec);
    const acked = await t.action(checkinApi.checkinActions.handleSignedWritebackAction, {
      rawBody: syncBody,
      timestampHeader: syncSig.timestamp,
      signatureHeader: syncSig.signature,
    });
    expect(acked).toEqual({
      action: "ack_writeback",
      syncedCount: 1,
      failedCount: 0,
    });

    const adminRoster = await adminClient.query(checkinApi.checkin.listCheckInRoster, {});
    expect(adminRoster.writebacks[0]?.status).toBe("synced");
    expect(adminRoster.writebacks[0]?.last_error).toBeUndefined();
  });

  it("prevents exhausted walk-in write-backs (attempts >= 5) from starving retryable failed rows", async () => {
    const t = createCheckInTestConvex();
    process.env.SYNC_SHARED_SECRET = TEST_SECRET;
    const now = Date.now();

    await t.run(async (ctx) => {
      for (let i = 0; i < 55; i += 1) {
        const pid = await ctx.db.insert("participants", {
          sheet_id: `walkin:ex-${i}`,
          row_checksum: `wex-${i}`,
          full_name: `Exhausted Walkin ${i}`,
          email_status: "missing",
          source_updated_at: now - 20_000,
          origin: "walk_in",
          raw_fields: {},
          last_synced_at: now,
          created_at: now,
          updated_at: now,
        });
        await ctx.db.insert("walk_in_writebacks", {
          participant_id: pid,
          sheet_id: `walkin:ex-${i}`,
          status: "failed",
          attempts: 5,
          last_error: "Exhausted",
          created_at: now - 20_000 + i,
          updated_at: now - 20_000 + i,
        });
      }

      const retryPid = await ctx.db.insert("participants", {
        sheet_id: "walkin:retryable-1",
        row_checksum: "wret-1",
        full_name: "Retryable Walkin",
        email_status: "missing",
        source_updated_at: now,
        origin: "walk_in",
        raw_fields: {},
        last_synced_at: now,
        created_at: now,
        updated_at: now,
      });
      await ctx.db.insert("walk_in_writebacks", {
        participant_id: retryPid,
        sheet_id: "walkin:retryable-1",
        status: "failed",
        attempts: 1,
        last_error: "Transient timeout",
        created_at: now,
        updated_at: now,
      });
    });

    const pullBody = JSON.stringify({ action: "pull_pending", limit: 50 });
    const nowSec = Math.floor(now / 1000);
    const sig = signSyncPayload(pullBody, TEST_SECRET, nowSec);
    const pulled = await t.action(
      checkinApi.checkinActions.handleSignedWritebackAction,
      {
        rawBody: pullBody,
        timestampHeader: sig.timestamp,
        signatureHeader: sig.signature,
      },
    );

    expect(pulled.action).toBe("pull_pending");
    if (pulled.action !== "pull_pending") throw new Error("Expected pull_pending");
    expect(pulled.items).toHaveLength(1);
    expect(pulled.items[0]?.sheet_id).toBe("walkin:retryable-1");
  });
});
