import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { authUsersApi } from "../src/features/auth/convexRef.js";
import { participantsApi } from "../src/features/participants/convexRef.js";
import { syncApi } from "../src/features/sync/convexRef.js";
import { prepareSyncBatch } from "../src/features/sync/service.js";
import {
  createAuthenticatedTestClient,
  createTestConvex,
} from "./helpers/convexTestApp.js";

describe("Convex participants directory, summary, export & RBAC", () => {
  it("enforces role permissions across dashboard summary, directory listing, detail inspection, and exports", async () => {
    const t = createTestConvex();
    const fixturePath = resolve(process.cwd(), "tests/fixtures/sample-sheet-rows.json");
    const fixture = JSON.parse(readFileSync(fixturePath, "utf8")) as unknown;
    const batch = prepareSyncBatch(fixture, {
      expectedSheetName: "PROJECT BEST CONTACTS",
      nowMs: 1_765_000_000_000,
    });
    await t.mutation(syncApi.sync.upsertParticipantsBatch, batch);

    // Unauthenticated access is denied.
    await expect(
      t.query(participantsApi.participants.getDashboardSummary, {}),
    ).rejects.toThrow(/Authentication is required/i);

    const superClient = await createAuthenticatedTestClient(t, "super_admin");
    const adminClient = await createAuthenticatedTestClient(t, "admin");
    const staffClient = await createAuthenticatedTestClient(t, "checkin_staff");

    // Admin sees full summary, sync telemetry, and recent registrations.
    const adminSummary = await adminClient.query(
      participantsApi.participants.getDashboardSummary,
      {},
    );
    expect(adminSummary.summary.total).toBe(6);
    expect(adminSummary.last_sync).not.toBeNull();
    expect(adminSummary.last_sync?.created_count).toBe(6);
    expect(adminSummary.recent_registrations).toHaveLength(5);

    // Check-in staff gets summary counts without sync telemetry.
    const staffSummary = await staffClient.query(
      participantsApi.participants.getDashboardSummary,
      {},
    );
    expect(staffSummary.summary.total).toBe(6);
    expect(staffSummary.last_sync).toBeNull();

    // Directory search, filter & pagination work cleanly.
    const filteredList = await adminClient.query(
      participantsApi.participants.listParticipants,
      { search: "ada", page: 1, page_size: 10 },
    );
    expect(filteredList.can_read_full).toBe(true);
    expect(filteredList.items.length).toBeGreaterThanOrEqual(2);

    const targetId = filteredList.items[0]!._id;

    // Admin detail includes preserved raw_fields; check-in staff detail omits raw_fields.
    const adminDetail = await adminClient.query(
      participantsApi.participants.getParticipantById,
      { participantId: targetId as never },
    );
    expect(adminDetail?.can_read_full).toBe(true);
    expect(adminDetail && "raw_fields" in adminDetail ? adminDetail.raw_fields : null).toBeTruthy();

    const staffDetail = await staffClient.query(
      participantsApi.participants.getParticipantById,
      { participantId: targetId as never },
    );
    expect(staffDetail?.can_read_full).toBe(false);
    expect(staffDetail ? "raw_fields" in staffDetail : true).toBe(false);

    // Check-in staff cannot export participant records.
    await expect(
      staffClient.mutation(participantsApi.participants.exportParticipantsData, {
        format: "csv",
      }),
    ).rejects.toThrow(/does not have permission "participants:export"/i);

    // Admin exports CSV and JSON, logging an audit_logs entry for each.
    const csvExport = await adminClient.mutation(
      participantsApi.participants.exportParticipantsData,
      { format: "csv", search: "ada" },
    );
    expect(csvExport.format).toBe("csv");
    expect(csvExport.count).toBe(filteredList.total_count);
    expect(csvExport.content).toContain("Ada Lovelace");

    const jsonExport = await adminClient.mutation(
      participantsApi.participants.exportParticipantsData,
      { format: "json", email_status: "valid" },
    );
    expect(jsonExport.format).toBe("json");
    const parsedJson = JSON.parse(jsonExport.content) as Array<{ full_name: string }>;
    expect(parsedJson.length).toBe(jsonExport.count);

    const auditLogs = await superClient.query(authUsersApi.users.listRecentAuditLogs, {
      limit: 20,
    });
    expect(auditLogs.some((entry) => entry.action === "participants.exported")).toBe(true);
  });
});
