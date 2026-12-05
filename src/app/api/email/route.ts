import { ConvexHttpClient } from "convex/browser";
import { emailApi } from "../../../features/email/convexRef";
import {
  extractSvixHeaders,
  verifyAndParseResendWebhook,
  type SvixHeaders,
} from "../../../features/email/webhook";

export interface EmailWebhookIngestResult {
  ok: true;
  deduplicated: boolean;
  eventType: string;
}

export interface EmailRouteDeps {
  webhookSecret?: string;
  nowMs?: () => number;
  executeWebhook?: (input: {
    rawBody: string;
    svixId: string;
    svixTimestamp: string;
    svixSignature: string;
  }) => Promise<EmailWebhookIngestResult>;
}

function defaultExecuteWebhook(convexUrl: string | undefined) {
  return async (input: {
    rawBody: string;
    svixId: string;
    svixTimestamp: string;
    svixSignature: string;
  }): Promise<EmailWebhookIngestResult> => {
    if (!convexUrl || convexUrl.trim().length === 0) {
      throw new Error("CONVEX_URL is not configured");
    }
    const client = new ConvexHttpClient(convexUrl);
    return (await client.action(
      emailApi.email.ingestResendWebhook,
      input,
    )) as EmailWebhookIngestResult;
  };
}

export async function handleEmailWebhookPost(
  request: Request,
  deps: EmailRouteDeps = {},
): Promise<Response> {
  let rawBody: string;
  try {
    // Always read raw text so whitespace changes never break Svix HMAC verification.
    rawBody = await request.text();
  } catch {
    return Response.json({ ok: false, error: "Unable to read webhook body" }, { status: 400 });
  }

  const svixHeaders: SvixHeaders | null = extractSvixHeaders(request.headers);
  const webhookSecret = deps.webhookSecret ?? process.env.RESEND_WEBHOOK_SECRET;
  const verification = verifyAndParseResendWebhook({
    rawBody,
    headers: svixHeaders,
    webhookSecret,
    nowMs: deps.nowMs ? deps.nowMs() : Date.now(),
  });

  if (!verification.valid || !svixHeaders) {
    return Response.json(
      { ok: false, error: verification.valid ? "Missing headers" : verification.reason },
      { status: verification.valid ? 401 : verification.statusCode },
    );
  }

  const runWebhook =
    deps.executeWebhook ??
    defaultExecuteWebhook(process.env.CONVEX_URL ?? process.env.NEXT_PUBLIC_CONVEX_URL);

  try {
    const result = await runWebhook({
      rawBody,
      svixId: svixHeaders.id,
      svixTimestamp: svixHeaders.timestamp,
      svixSignature: svixHeaders.signature,
    });
    return Response.json(result, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to persist Resend webhook event";
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function POST(request: Request): Promise<Response> {
  return handleEmailWebhookPost(request);
}
