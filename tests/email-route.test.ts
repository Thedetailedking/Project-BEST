import { createHmac, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { handleEmailWebhookPost } from "../src/app/api/email/route";

function signSvixBody(params: {
  svixId: string;
  timestampSec: number;
  rawBody: string;
  keyBytes: Buffer;
}) {
  const sig = createHmac("sha256", params.keyBytes)
    .update(`${params.svixId}.${params.timestampSec}.${params.rawBody}`)
    .digest("base64");
  return `v1,${sig}`;
}

describe("POST /api/email Resend webhook route adapter", () => {
  it("rejects missing or invalid Svix signatures and forwards verified raw payloads", async () => {
    const keyBytes = randomBytes(32);
    const webhookSecret = `whsec_${keyBytes.toString("base64")}`;
    const rawBody = JSON.stringify({
      type: "email.delivered",
      created_at: "2026-12-05T23:10:00.000Z",
      data: {
        email_id: "re_delivered_1",
        to: ["ada@example.com"],
        subject: "Delivered check",
      },
    });
    const timestampSec = Math.floor(Date.now() / 1000);
    const svixId = "svix_route_001";
    const signature = signSvixBody({
      svixId,
      timestampSec,
      rawBody,
      keyBytes,
    });

    const missingHeadersReq = new Request("https://proect-best.vercel.app/api/email", {
      method: "POST",
      body: rawBody,
    });
    const missingRes = await handleEmailWebhookPost(missingHeadersReq, { webhookSecret });
    expect(missingRes.status).toBe(401);

    const invalidSigReq = new Request("https://proect-best.vercel.app/api/email", {
      method: "POST",
      headers: {
        "svix-id": svixId,
        "svix-timestamp": String(timestampSec),
        "svix-signature": "v1,tampered",
      },
      body: rawBody,
    });
    const invalidRes = await handleEmailWebhookPost(invalidSigReq, { webhookSecret });
    expect(invalidRes.status).toBe(401);

    let capturedRawBody: string | null = null;
    const validReq = new Request("https://proect-best.vercel.app/api/email", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "svix-id": svixId,
        "svix-timestamp": String(timestampSec),
        "svix-signature": signature,
      },
      body: rawBody,
    });
    const validRes = await handleEmailWebhookPost(validReq, {
      webhookSecret,
      executeWebhook: async (input) => {
        capturedRawBody = input.rawBody;
        return { ok: true, deduplicated: false, eventType: "email.delivered" };
      },
    });
    expect(validRes.status).toBe(200);
    expect(await validRes.json()).toEqual({
      ok: true,
      deduplicated: false,
      eventType: "email.delivered",
    });
    expect(capturedRawBody).toBe(rawBody);
  });
});
