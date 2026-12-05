import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  handleSyncPost,
  type SyncBatchExecutionResult,
} from "../src/app/api/sync/route.js";
import {
  SYNC_SIGNATURE_HEADER,
  SYNC_TIMESTAMP_HEADER,
  signSyncPayload,
} from "../src/features/sync/auth.js";
import { syncApi } from "../src/features/sync/convexRef.js";
import type { PreparedSyncBatch } from "../src/features/sync/service.js";
import { createTestConvex } from "./helpers/convexTestApp.js";

const SECRET = "test-shared-secret-32-chars-minimum";
const NOW_MS = 1_765_000_000_000;

function makeSignedRequest(rawBody: string, timestampSec = Math.floor(NOW_MS / 1000), signatureOverride?: string) {
  const signed = signSyncPayload(rawBody, SECRET, timestampSec);
  return new Request("https://hub.example.test/api/sync", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      [SYNC_TIMESTAMP_HEADER]: signed.timestamp,
      [SYNC_SIGNATURE_HEADER]: signatureOverride ?? signed.signature,
    },
    body: rawBody,
  });
}

describe("POST /api/sync route adapter", () => {
  it("rejects missing, invalid, and expired HMAC signatures with 401", async () => {
    const body = JSON.stringify({ sheet_name: "PROJECT BEST CONTACTS", rows: [] });

    const unsigned = new Request("https://hub.example.test/api/sync", {
      method: "POST",
      body,
    });
    const resMissing = await handleSyncPost(unsigned, { secret: SECRET, nowMs: () => NOW_MS });
    expect(resMissing.status).toBe(401);

    const badSigReq = makeSignedRequest(body, Math.floor(NOW_MS / 1000), "sha256=" + "0".repeat(64));
    const resBadSig = await handleSyncPost(badSigReq, { secret: SECRET, nowMs: () => NOW_MS });
    expect(resBadSig.status).toBe(401);

    const expiredReq = makeSignedRequest(body, Math.floor(NOW_MS / 1000) - 600);
    const resExpired = await handleSyncPost(expiredReq, { secret: SECRET, nowMs: () => NOW_MS });
    expect(resExpired.status).toBe(401);
  });

  it("rejects malformed JSON and invalid payloads with 400", async () => {
    const malformedBody = "{not-json";
    const malformedReq = makeSignedRequest(malformedBody);
    const resMalformed = await handleSyncPost(malformedReq, { secret: SECRET, nowMs: () => NOW_MS });
    expect(resMalformed.status).toBe(400);

    const wrongSheetBody = JSON.stringify({ sheet_name: "Other Sheet", rows: [] });
    const wrongSheetReq = makeSignedRequest(wrongSheetBody);
    const resWrongSheet = await handleSyncPost(wrongSheetReq, {
      secret: SECRET,
      expectedSheetName: "PROJECT BEST CONTACTS",
      nowMs: () => NOW_MS,
    });
    expect(resWrongSheet.status).toBe(400);
  });

  it("executes a full signed sync through Convex and stays idempotent on repeat", async () => {
    const t = createTestConvex();
    const fixturePath = resolve(process.cwd(), "tests/fixtures/sample-sheet-rows.json");
    const fixtureRaw = readFileSync(fixturePath, "utf8");

    const deps = {
      secret: SECRET,
      expectedSheetName: "PROJECT BEST CONTACTS",
      nowMs: () => NOW_MS,
      executeBatch: async (batch: PreparedSyncBatch) =>
        (await t.mutation(syncApi.sync.upsertParticipantsBatch, batch)) as SyncBatchExecutionResult,
    };

    const firstRes = await handleSyncPost(makeSignedRequest(fixtureRaw), deps);
    expect(firstRes.status).toBe(200);
    const firstJson = (await firstRes.json()) as { ok: boolean } & SyncBatchExecutionResult;
    expect(firstJson.ok).toBe(true);
    expect(firstJson.created_count).toBe(6);
    expect(firstJson.sync_log_id).toBeTruthy();

    const repeatRes = await handleSyncPost(makeSignedRequest(fixtureRaw), deps);
    expect(repeatRes.status).toBe(200);
    const repeatJson = (await repeatRes.json()) as { ok: boolean } & SyncBatchExecutionResult;
    expect(repeatJson.created_count).toBe(0);
    expect(repeatJson.skipped_count).toBe(6);
  });
});
