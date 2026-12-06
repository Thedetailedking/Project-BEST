import { describe, expect, it } from "vitest";
import { handleCheckInPost } from "../src/app/api/checkin/route";
import {
  SYNC_SIGNATURE_HEADER,
  SYNC_TIMESTAMP_HEADER,
  signSyncPayload,
} from "../src/features/sync/auth";

const TEST_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

describe("POST /api/checkin signed walk-in write-back route", () => {
  it("rejects missing or invalid HMAC signatures with 401 and malformed JSON with 400", async () => {
    const unsignedReq = new Request("https://proect-best.vercel.app/api/checkin", {
      method: "POST",
      body: JSON.stringify({ action: "pull_pending" }),
    });
    const res401 = await handleCheckInPost(unsignedReq, { secret: TEST_SECRET });
    expect(res401.status).toBe(401);

    const nowSec = Math.floor(Date.now() / 1000);
    const badJson = "{not-json";
    const badJsonSig = signSyncPayload(badJson, TEST_SECRET, nowSec);
    const res400 = await handleCheckInPost(
      new Request("https://proect-best.vercel.app/api/checkin", {
        method: "POST",
        headers: {
          [SYNC_TIMESTAMP_HEADER]: badJsonSig.timestamp,
          [SYNC_SIGNATURE_HEADER]: badJsonSig.signature,
        },
        body: badJson,
      }),
      { secret: TEST_SECRET, nowMs: () => nowSec * 1000 },
    );
    expect(res400.status).toBe(400);
  });

  it("forwards authenticated pull_pending and ack_writeback payloads cleanly", async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const body = JSON.stringify({
      action: "ack_writeback",
      results: [{ writeback_id: "wb_1", ok: true }],
    });
    const signed = signSyncPayload(body, TEST_SECRET, nowSec);

    let capturedRawBody = "";
    const res = await handleCheckInPost(
      new Request("https://proect-best.vercel.app/api/checkin", {
        method: "POST",
        headers: {
          [SYNC_TIMESTAMP_HEADER]: signed.timestamp,
          [SYNC_SIGNATURE_HEADER]: signed.signature,
        },
        body,
      }),
      {
        secret: TEST_SECRET,
        nowMs: () => nowSec * 1000,
        executeSignedWriteback: async (args) => {
          capturedRawBody = args.rawBody;
          return { action: "ack_writeback", syncedCount: 1, failedCount: 0 };
        },
      },
    );

    expect(res.status).toBe(200);
    expect(capturedRawBody).toBe(body);
    const json = (await res.json()) as { ok: boolean; result: { syncedCount: number } };
    expect(json.ok).toBe(true);
    expect(json.result.syncedCount).toBe(1);
  });
});
