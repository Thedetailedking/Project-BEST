import { createHmac, timingSafeEqual } from "node:crypto";

export const SYNC_SIGNATURE_HEADER = "x-sync-signature";
export const SYNC_TIMESTAMP_HEADER = "x-sync-timestamp";
const DEFAULT_MAX_SKEW_SECONDS = 300;
const HEX_64_PATTERN = /^[0-9a-f]{64}$/;

export function buildSignatureInput(timestampSec: string, rawBody: string): string {
  return `${timestampSec}.${rawBody}`;
}

export function signSyncPayload(
  rawBody: string,
  secret: string,
  timestampSec = Math.floor(Date.now() / 1000),
): { timestamp: string; signature: string } {
  if (!secret) {
    throw new Error("SYNC_SHARED_SECRET must be non-empty");
  }
  const timestamp = String(Math.trunc(timestampSec));
  const digest = createHmac("sha256", secret)
    .update(buildSignatureInput(timestamp, rawBody), "utf8")
    .digest("hex");
  return {
    timestamp,
    signature: `sha256=${digest}`,
  };
}

export interface VerifySyncSignatureInput {
  rawBody: string;
  signatureHeader: string | null | undefined;
  timestampHeader: string | null | undefined;
  secret: string | undefined;
  nowMs?: number;
  maxSkewSeconds?: number;
}

export type VerifySyncSignatureResult =
  | { valid: true; timestampSec: number }
  | { valid: false; reason: string };

export function verifySyncSignature(input: VerifySyncSignatureInput): VerifySyncSignatureResult {
  const {
    rawBody,
    signatureHeader,
    timestampHeader,
    secret,
    nowMs = Date.now(),
    maxSkewSeconds = DEFAULT_MAX_SKEW_SECONDS,
  } = input;

  if (!secret || secret.trim().length === 0) {
    return { valid: false, reason: "Server sync secret is not configured" };
  }
  if (!timestampHeader || !signatureHeader) {
    return { valid: false, reason: "Missing sync authentication headers" };
  }

  const parsedTs = Number(timestampHeader.trim());
  if (!Number.isInteger(parsedTs) || parsedTs <= 0) {
    return { valid: false, reason: "Invalid sync timestamp header" };
  }

  const nowSec = Math.floor(nowMs / 1000);
  if (Math.abs(nowSec - parsedTs) > maxSkewSeconds) {
    return { valid: false, reason: "Sync request timestamp outside replay window" };
  }

  const normalizedSig = signatureHeader.trim().toLowerCase();
  if (!normalizedSig.startsWith("sha256=")) {
    return { valid: false, reason: "Malformed sync signature prefix" };
  }
  const providedHex = normalizedSig.slice("sha256=".length);
  if (!HEX_64_PATTERN.test(providedHex)) {
    return { valid: false, reason: "Malformed sync signature digest" };
  }

  const expectedHex = createHmac("sha256", secret)
    .update(buildSignatureInput(String(parsedTs), rawBody), "utf8")
    .digest("hex");

  const providedBuf = Buffer.from(providedHex, "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
    return { valid: false, reason: "Invalid sync signature" };
  }

  return { valid: true, timestampSec: parsedTs };
}
