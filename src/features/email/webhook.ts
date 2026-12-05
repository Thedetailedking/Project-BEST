import { Resend } from "resend";
import {
  ResendWebhookEnvelopeSchema,
  mapResendEventToOutcome,
  type NormalizedWebhookOutcome,
} from "./schemas";

export interface SvixHeaders {
  id: string;
  timestamp: string;
  signature: string;
}

export type VerifyWebhookResult =
  | {
      valid: true;
      svixId: string;
      outcome: NormalizedWebhookOutcome;
    }
  | {
      valid: false;
      statusCode: 400 | 401 | 500;
      reason: string;
    };

export function extractSvixHeaders(headers: Headers): SvixHeaders | null {
  const id = headers.get("svix-id")?.trim() ?? "";
  const timestamp = headers.get("svix-timestamp")?.trim() ?? "";
  const signature = headers.get("svix-signature")?.trim() ?? "";
  if (!id || !timestamp || !signature) {
    return null;
  }
  return { id, timestamp, signature };
}

/**
 * Verifies Resend's Svix HMAC signature against the exact raw HTTP payload text
 * using the official `resend.webhooks.verify` SDK primitive, then parses the event.
 */
export function verifyAndParseResendWebhook(params: {
  rawBody: string;
  headers: SvixHeaders | null;
  webhookSecret?: string | null;
  nowMs?: number;
}): VerifyWebhookResult {
  const secret = params.webhookSecret?.trim();
  if (!secret) {
    return {
      valid: false,
      statusCode: 500,
      reason: "RESEND_WEBHOOK_SECRET is not configured.",
    };
  }

  if (!params.headers) {
    return {
      valid: false,
      statusCode: 401,
      reason: "Missing Resend Svix webhook headers.",
    };
  }

  const resend = new Resend("re_webhook_verification_only");
  let verifiedPayload: unknown;
  try {
    verifiedPayload = resend.webhooks.verify({
      payload: params.rawBody,
      headers: params.headers,
      webhookSecret: secret,
    });
  } catch {
    return {
      valid: false,
      statusCode: 401,
      reason: "Invalid Resend webhook signature.",
    };
  }

  const parsed = ResendWebhookEnvelopeSchema.safeParse(verifiedPayload);
  if (!parsed.success) {
    return {
      valid: false,
      statusCode: 400,
      reason: "Unsupported Resend webhook event payload.",
    };
  }

  return {
    valid: true,
    svixId: params.headers.id,
    outcome: mapResendEventToOutcome(parsed.data, params.nowMs),
  };
}
