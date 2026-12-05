import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { syncApi } from "../src/features/sync/convexRef.js";
import { prepareSyncBatch } from "../src/features/sync/service.js";
import {
  createAuthenticatedTestClient,
  createTestConvex,
} from "./helpers/convexTestApp.js";

describe("Convex upsertParticipantsBatch integration", () => {
  it("upserts sample rows, stays idempotent on repeat sync, flags duplicates, and logs sync outcomes", async () => {
    const t = createTestConvex();
    const fixturePath = resolve(process.cwd(), "tests/fixtures/sample-sheet-rows.json");
    const fixture = JSON.parse(readFileSync(fixturePath, "utf8")) as unknown;

    const firstBatch = prepareSyncBatch(fixture, {
      expectedSheetName: "PROJECT BEST CONTACTS",
      nowMs: 1_765_000_000_000,
    });

    const firstResult = await t.mutation(syncApi.sync.upsertParticipantsBatch, firstBatch);
    expect(firstResult.status).toBe("success");
    expect(firstResult.created_count).toBe(6);
    expect(firstResult.updated_count).toBe(0);
    expect(firstResult.skipped_count).toBe(0);
    expect(firstResult.failed_count).toBe(0);

    // Repeat identical sync must be completely idempotent.
    const repeatBatch = prepareSyncBatch(fixture, {
      expectedSheetName: "PROJECT BEST CONTACTS",
      nowMs: 1_765_000_060_000,
    });
    const repeatResult = await t.mutation(syncApi.sync.upsertParticipantsBatch, repeatBatch);
    expect(repeatResult.created_count).toBe(0);
    expect(repeatResult.updated_count).toBe(0);
    expect(repeatResult.skipped_count).toBe(6);

    const participants = await t.run(async (ctx) => ctx.db.query("participants").collect());
    expect(participants).toHaveLength(6);

    const primaryAda = participants.find((p) => p.full_name === "Ada Lovelace");
    const duplicateAda = participants.find((p) => p.full_name === "Ada Lovelace Duplicate");
    expect(primaryAda).toBeDefined();
    expect(duplicateAda?.possible_duplicate_of).toBe(primaryAda?._id);

    // listRecentSyncLogs requires authenticated admin or super_admin ("sync:read").
    await expect(
      t.query(syncApi.sync.listRecentSyncLogs, { limit: 10 }),
    ).rejects.toThrow(/Authentication is required/i);

    const staffClient = await createAuthenticatedTestClient(t, "checkin_staff");
    await expect(
      staffClient.query(syncApi.sync.listRecentSyncLogs, { limit: 10 }),
    ).rejects.toThrow(/does not have permission "sync:read"/i);

    const adminClient = await createAuthenticatedTestClient(t, "admin");
    const logs = await adminClient.query(syncApi.sync.listRecentSyncLogs, { limit: 10 });
    expect(logs).toHaveLength(2);
    expect(logs[0]?.skipped_count).toBe(6);
    expect(logs[1]?.created_count).toBe(6);
  });

  it("blocks stale timestamps and protects walk_in records from Sheet overwrites", async () => {
    const t = createTestConvex();

    const newerBatch = prepareSyncBatch(
      {
        sheet_name: "PROJECT BEST CONTACTS",
        synced_at: 2_000_000,
        rows: [
          {
            "Registration ID": "REG-100",
            "Full Name": "Updated Registrant",
            Email: "updated@example.com",
            Notes: "Newest state",
          },
        ],
      },
      { nowMs: 2_000_000 },
    );
    await t.mutation(syncApi.sync.upsertParticipantsBatch, newerBatch);

    const staleBatch = prepareSyncBatch(
      {
        sheet_name: "PROJECT BEST CONTACTS",
        synced_at: 1_000_000,
        rows: [
          {
            "Registration ID": "REG-100",
            "Full Name": "Old Registrant Name",
            Email: "old@example.com",
            Notes: "Stale state",
          },
        ],
      },
      { nowMs: 3_000_000 },
    );
    const staleResult = await t.mutation(syncApi.sync.upsertParticipantsBatch, staleBatch);
    expect(staleResult.skipped_count).toBe(1);
    expect(staleResult.updated_count).toBe(0);

    // Seed a walk-in record and verify Sheet sync cannot overwrite it silently.
    await t.run(async (ctx) => {
      await ctx.db.insert("participants", {
        sheet_id: "WALKIN-01",
        row_checksum: "initial",
        full_name: "Walk In Guest",
        email_status: "missing",
        source_updated_at: 1_000_000,
        origin: "walk_in",
        raw_fields: {},
        last_synced_at: 1_000_000,
        created_at: 1_000_000,
        updated_at: 1_000_000,
      });
    });

    const overwriteAttempt = prepareSyncBatch(
      {
        sheet_name: "PROJECT BEST CONTACTS",
        synced_at: 5_000_000,
        rows: [
          {
            "Registration ID": "WALKIN-01",
            "Full Name": "Overwritten By Sheet",
            Email: "sheet@example.com",
          },
        ],
      },
      { nowMs: 5_000_000 },
    );
    const walkinResult = await t.mutation(syncApi.sync.upsertParticipantsBatch, overwriteAttempt);
    expect(walkinResult.skipped_count).toBe(1);

    const storedWalkin = await t.run(async (ctx) =>
      ctx.db
        .query("participants")
        .withIndex("by_sheet_id", (q) => q.eq("sheet_id", "WALKIN-01"))
        .first(),
    );
    expect(storedWalkin?.full_name).toBe("Walk In Guest");
  });

  it("updates existing participants, clears removed optional fields, flags phone-only duplicates, and logs partial errors", async () => {
    const t = createTestConvex();

    const initialBatch = prepareSyncBatch(
      {
        sheet_name: "PROJECT BEST CONTACTS",
        synced_at: 1_000_000,
        rows: [
          {
            "Registration ID": "REG-200",
            "First Name": "Kemi",
            "Last Name": "Adeyemi",
            Email: "kemi@example.com",
            Phone: "08021378292",
            Referrer: "Mentor A",
            "Organization Department": "Design",
          },
        ],
      },
      { nowMs: 1_000_000 },
    );
    const createdRes = await t.mutation(syncApi.sync.upsertParticipantsBatch, initialBatch);
    expect(createdRes.created_count).toBe(1);

    const originalDoc = await t.run(async (ctx) =>
      ctx.db
        .query("participants")
        .withIndex("by_sheet_id", (q) => q.eq("sheet_id", "REG-200"))
        .first(),
    );
    expect(originalDoc?.normalized_email).toBe("kemi@example.com");
    expect(originalDoc?.referrer).toBe("Mentor A");

    // Newer update invalidates email to NILL and clears Referrer + Department + Phone.
    const updateBatch = prepareSyncBatch(
      {
        sheet_name: "PROJECT BEST CONTACTS",
        synced_at: 2_000_000,
        rows: [
          {
            "Registration ID": "REG-200",
            "First Name": "Kemi",
            "Last Name": "Adeyemi",
            Email: "NILL",
            Phone: "",
            Referrer: "",
            "Organization Department": "",
          },
          {
            "Registration ID": "REG-201",
            "First Name": "Phone Primary",
            Email: "NIL",
            Phone: "08030001111",
          },
          {
            "Registration ID": "REG-202",
            "First Name": "Phone Match",
            Email: "NIL",
            Phone: "8030001111",
          },
          {
            "Registration ID": "REG-BAD",
            "First Name": "",
            Email: "invalid-row@example.com",
          },
        ],
      },
      { nowMs: 2_000_000 },
    );

    const updateRes = await t.mutation(syncApi.sync.upsertParticipantsBatch, updateBatch);
    expect(updateRes.status).toBe("partial");
    expect(updateRes.updated_count).toBe(1);
    expect(updateRes.created_count).toBe(2);
    expect(updateRes.failed_count).toBe(1);
    expect(updateRes.errors).toEqual([
      { row_key: "REG-BAD", message: "Participant full name is required" },
    ]);

    const updatedDoc = await t.run(async (ctx) =>
      ctx.db
        .query("participants")
        .withIndex("by_sheet_id", (q) => q.eq("sheet_id", "REG-200"))
        .first(),
    );
    expect(updatedDoc?.email_status).toBe("invalid");
    expect(updatedDoc?.normalized_email).toBeUndefined();
    expect(updatedDoc?.normalized_phone).toBeUndefined();
    expect(updatedDoc?.referrer).toBeUndefined();
    expect(updatedDoc?.team_department).toBeUndefined();
    expect(updatedDoc?.created_at).toBe(originalDoc?.created_at);

    const phonePrimary = await t.run(async (ctx) =>
      ctx.db
        .query("participants")
        .withIndex("by_sheet_id", (q) => q.eq("sheet_id", "REG-201"))
        .first(),
    );
    const phoneMatch = await t.run(async (ctx) =>
      ctx.db
        .query("participants")
        .withIndex("by_sheet_id", (q) => q.eq("sheet_id", "REG-202"))
        .first(),
    );
    expect(phoneMatch?.possible_duplicate_of).toBe(phonePrimary?._id);
  });
});
