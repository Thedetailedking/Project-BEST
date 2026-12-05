import { z } from "zod";

export const RESEND_DEFAULT_FROM = "PROJECT B.E.S.T <onboarding@resend.dev>";

export const SuppressionReasonSchema = z.enum([
  "bounced",
  "complained",
  "unsubscribed",
  "manual",
]);
export type SuppressionReason = z.infer<typeof SuppressionReasonSchema>;

export const EmailLogKindSchema = z.enum([
  "test",
  "campaign",
  "automation",
  "auth_recovery",
]);
export type EmailLogKind = z.infer<typeof EmailLogKindSchema>;

export const EmailLogStatusSchema = z.enum([
  "queued",
  "sent",
  "delivered",
  "delivery_delayed",
  "bounced",
  "complained",
  "blocked_suppressed",
  "failed",
]);
export type EmailLogStatus = z.infer<typeof EmailLogStatusSchema>;

export const TestEmailInputSchema = z.object({
  to: z.string().trim().min(3, "Recipient email is required.").max(320),
  subject: z.string().trim().min(1, "Subject is required.").max(200),
  message: z.string().trim().min(1, "Message body is required.").max(10_000),
});
export type TestEmailInput = z.infer<typeof TestEmailInputSchema>;

export const ManualSuppressionInputSchema = z.object({
  email: z.string().trim().min(3, "Email address is required.").max(320),
  reason: SuppressionReasonSchema.default("manual"),
  note: z.string().trim().max(500).optional(),
});
export type ManualSuppressionInput = z.infer<typeof ManualSuppressionInputSchema>;

export const ResendEmailEventDataSchema = z
  .object({
    email_id: z.string().min(1).optional(),
    message_id: z.string().min(1).optional(),
    from: z.string().optional(),
    to: z.array(z.string()).optional(),
    subject: z.string().optional(),
    created_at: z.string().optional(),
    bounce: z
      .object({
        message: z.string().optional(),
        subType: z.string().optional(),
        type: z.string().optional(),
      })
      .optional(),
    failed: z
      .object({
        reason: z.string().optional(),
      })
      .optional(),
    suppressed: z
      .object({
        message: z.string().optional(),
        type: z.string().optional(),
      })
      .optional(),
  })
  .passthrough();

export const ResendWebhookEnvelopeSchema = z
  .object({
    type: z.string().min(1),
    created_at: z.string().optional(),
    data: ResendEmailEventDataSchema,
  })
  .passthrough();
export type ResendWebhookEnvelope = z.infer<typeof ResendWebhookEnvelopeSchema>;

export interface NormalizedWebhookOutcome {
  eventType: string;
  providerMessageId?: string;
  recipientEmail?: string;
  nextStatus?: EmailLogStatus;
  suppressReason?: "bounced" | "complained";
  note?: string;
  occurredAt: number;
  payloadSummary: Record<string, string>;
}

const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmailAddress(raw: string): string | null {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.length === 0 || trimmed.length > 320 || !SIMPLE_EMAIL_REGEX.test(trimmed)) {
    return null;
  }
  return trimmed;
}

/**
 * Resolves the sender address while keeping Resend's default shared sender
 * active whenever no custom env override is supplied.
 */
export function resolveResendFromAddress(configured?: string | null): string {
  const trimmed = configured?.trim();
  if (!trimmed) {
    return RESEND_DEFAULT_FROM;
  }
  return trimmed;
}

export function mapResendEventToOutcome(
  envelope: ResendWebhookEnvelope,
  nowMs = Date.now(),
): NormalizedWebhookOutcome {
  const rawRecipient = envelope.data.to?.[0];
  const recipientEmail = rawRecipient ? (normalizeEmailAddress(rawRecipient) ?? rawRecipient.trim()) : undefined;
  const providerMessageId = envelope.data.email_id ?? envelope.data.message_id;
  const parsedTimestamp = Date.parse(envelope.created_at ?? envelope.data.created_at ?? "");
  const occurredAt = Number.isFinite(parsedTimestamp) ? parsedTimestamp : nowMs;

  let nextStatus: EmailLogStatus | undefined;
  let suppressReason: "bounced" | "complained" | undefined;
  let note: string | undefined;

  switch (envelope.type) {
    case "email.sent":
      nextStatus = "sent";
      break;
    case "email.delivered":
      nextStatus = "delivered";
      break;
    case "email.delivery_delayed":
      nextStatus = "delivery_delayed";
      break;
    case "email.bounced": {
      nextStatus = "bounced";
      suppressReason = "bounced";
      const bounceParts = [
        envelope.data.bounce?.type,
        envelope.data.bounce?.subType,
        envelope.data.bounce?.message,
      ].filter((part): part is string => Boolean(part && part.trim().length > 0));
      note = bounceParts.length > 0 ? bounceParts.join(" — ") : "Resend reported email bounce.";
      break;
    }
    case "email.complained":
      nextStatus = "complained";
      suppressReason = "complained";
      note = "Recipient marked message as spam (Resend complaint webhook).";
      break;
    case "email.failed":
      nextStatus = "failed";
      note = envelope.data.failed?.reason ?? "Resend delivery failed.";
      break;
    case "email.suppressed":
      nextStatus = "blocked_suppressed";
      note = envelope.data.suppressed?.message ?? "Resend suppressed delivery.";
      break;
    default:
      break;
  }

  const payloadSummary: Record<string, string> = {
    type: envelope.type,
  };
  if (providerMessageId) {
    payloadSummary.email_id = providerMessageId;
  }
  if (recipientEmail) {
    payloadSummary.recipient = recipientEmail;
  }
  if (envelope.data.subject) {
    payloadSummary.subject = envelope.data.subject.slice(0, 160);
  }
  if (note) {
    payloadSummary.detail = note.slice(0, 240);
  }

  return {
    eventType: envelope.type,
    providerMessageId,
    recipientEmail,
    nextStatus,
    suppressReason,
    note,
    occurredAt,
    payloadSummary,
  };
}
