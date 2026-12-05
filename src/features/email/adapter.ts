import { Resend } from "resend";

export interface SendViaResendInput {
  apiKey: string;
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey?: string;
}

export type SendViaResendResult =
  | { ok: true; messageId: string }
  | { ok: false; errorMessage: string; statusCode?: number };

/**
 * Isolated Resend SDK transport wrapper so domain/Convex modules do not depend
 * directly on SDK error response shapes.
 */
export async function sendViaResend(
  input: SendViaResendInput,
): Promise<SendViaResendResult> {
  if (!input.apiKey || input.apiKey.trim().length === 0) {
    return {
      ok: false,
      errorMessage: "RESEND_API_KEY is not configured.",
    };
  }

  const resend = new Resend(input.apiKey.trim());
  try {
    const response = await resend.emails.send(
      {
        from: input.from,
        to: input.to,
        subject: input.subject,
        html: input.html,
        text: input.text,
      },
      input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : undefined,
    );

    if (response.error) {
      return {
        ok: false,
        errorMessage: response.error.message || "Resend rejected email request.",
        statusCode:
          "statusCode" in response.error && typeof response.error.statusCode === "number"
            ? response.error.statusCode
            : undefined,
      };
    }

    if (!response.data?.id) {
      return {
        ok: false,
        errorMessage: "Resend returned no message ID.",
      };
    }

    return {
      ok: true,
      messageId: response.data.id,
    };
  } catch (error) {
    return {
      ok: false,
      errorMessage: error instanceof Error ? error.message : "Failed to reach Resend API.",
    };
  }
}
