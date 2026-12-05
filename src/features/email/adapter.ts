import { Resend } from "resend";

export interface SendViaResendInput {
  apiKey: string;
  from: string;
  to: string;
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey?: string;
}

export type SendViaResendResult =
  | { ok: true; messageId: string }
  | { ok: false; errorMessage: string; statusCode?: number };

export interface BatchResendEmailItem {
  from: string;
  to: string;
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
}

export type BatchResendItemResult =
  | { ok: true; messageId: string }
  | { ok: false; errorMessage: string };

export const RESEND_BATCH_MAX_SIZE = 100;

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
        ...(input.replyTo ? { replyTo: input.replyTo } : {}),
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

/**
 * Sends personalized emails in Resend-bounded chunks (<= 100 per call) using permissive
 * batch validation so one invalid item does not abort healthy recipients in the same batch.
 */
export async function sendBatchViaResend(input: {
  apiKey: string;
  emails: ReadonlyArray<BatchResendEmailItem>;
  idempotencyPrefix?: string;
}): Promise<BatchResendItemResult[]> {
  if (input.emails.length === 0) {
    return [];
  }
  if (!input.apiKey || input.apiKey.trim().length === 0) {
    return input.emails.map(() => ({
      ok: false,
      errorMessage: "RESEND_API_KEY is not configured.",
    }));
  }

  const resend = new Resend(input.apiKey.trim());
  const results: BatchResendItemResult[] = [];

  for (let start = 0; start < input.emails.length; start += RESEND_BATCH_MAX_SIZE) {
    const chunk = input.emails.slice(start, start + RESEND_BATCH_MAX_SIZE);
    const chunkNumber = Math.floor(start / RESEND_BATCH_MAX_SIZE);
    const chunkKey = input.idempotencyPrefix
      ? `${input.idempotencyPrefix}:c${chunkNumber}`
      : undefined;

    try {
      const response = await resend.batch.send(
        chunk.map((item) => ({
          from: item.from,
          to: item.to,
          ...(item.replyTo ? { replyTo: item.replyTo } : {}),
          subject: item.subject,
          html: item.html,
          text: item.text,
        })),
        {
          batchValidation: "permissive",
          ...(chunkKey ? { idempotencyKey: chunkKey } : {}),
        },
      );

      if (response.error) {
        const message = response.error.message || "Resend batch request failed.";
        for (let i = 0; i < chunk.length; i += 1) {
          results.push({ ok: false, errorMessage: message });
        }
        continue;
      }

      const errorByIndex = new Map<number, string>();
      for (const err of response.data?.errors ?? []) {
        errorByIndex.set(err.index, err.message);
      }

      // Resend's permissive batch `data` array contains only succeeded items in order, omitting failed indices.
      const sentEntries = response.data?.data ?? [];
      let sentCursor = 0;

      for (let i = 0; i < chunk.length; i += 1) {
        const itemError = errorByIndex.get(i);
        if (itemError !== undefined) {
          results.push({ ok: false, errorMessage: itemError });
          continue;
        }
        const entry = sentEntries[sentCursor];
        sentCursor += 1;
        if (entry?.id) {
          results.push({ ok: true, messageId: entry.id });
        } else {
          results.push({ ok: false, errorMessage: "Resend batch omitted message ID." });
        }
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to reach Resend batch API.";
      for (let i = 0; i < chunk.length; i += 1) {
        results.push({ ok: false, errorMessage: message });
      }
    }
  }

  return results;
}
