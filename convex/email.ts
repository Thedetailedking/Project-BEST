"use node";

import {
  actionGeneric,
  makeFunctionReference,
  type ActionBuilder,
  type DataModelFromSchemaDefinition,
} from "convex/server";
import { ConvexError, v, type GenericId } from "convex/values";
import { sendViaResend } from "../src/features/email/adapter.js";
import { buildTestEmailBodies } from "../src/features/email/eligibility.js";
import {
  buildPasswordResetEmailContent,
  buildPasswordResetUrl,
  generateResetTokenPair,
} from "../src/features/email/passwordReset.js";
import {
  TestEmailInputSchema,
  resolveResendFromAddress,
  type EmailLogKind,
  type EmailLogStatus,
} from "../src/features/email/schemas.js";
import { verifyAndParseResendWebhook } from "../src/features/email/webhook.js";
import type schema from "./schema.js";

type AppDataModel = DataModelFromSchemaDefinition<typeof schema>;
const action = actionGeneric as ActionBuilder<AppDataModel, "public">;

const authorizeAndCheckSendRef = makeFunctionReference<
  "query",
  { recipientEmail: string },
  {
    actorId: GenericId<"users">;
    actorRole: string;
    participantId?: GenericId<"participants">;
    eligibility:
      | { eligible: true; normalizedEmail: string }
      | {
          eligible: false;
          normalizedEmail: string | null;
          reason: "INVALID_EMAIL" | "PARTICIPANT_EMAIL_UNUSABLE" | "SUPPRESSED";
          suppressionReason?: "bounced" | "complained" | "unsubscribed" | "manual";
          message: string;
        };
    fromAddress: string;
  }
>("emailMutations:authorizeAndCheckSend");

const recordEmailAttemptRef = makeFunctionReference<
  "mutation",
  {
    recipientEmail: string;
    normalizedEmail: string;
    participantId?: GenericId<"participants">;
    kind: EmailLogKind;
    subject: string;
    fromAddress: string;
    status: EmailLogStatus;
    providerMessageId?: string;
    errorMessage?: string;
    idempotencyKey?: string;
    sentBy?: GenericId<"users">;
    actorRole?: string;
    auditAction?: string;
  },
  { logId: GenericId<"email_logs"> }
>("emailMutations:recordEmailAttempt");

const recordResendWebhookEventRef = makeFunctionReference<
  "mutation",
  {
    svixId: string;
    eventType: string;
    providerMessageId?: string;
    recipientEmail?: string;
    nextStatus?: EmailLogStatus;
    suppressReason?: "bounced" | "complained";
    note?: string;
    occurredAt: number;
    payloadSummary: Record<string, string>;
  },
  { deduplicated: boolean; suppressedEmail?: string }
>("emailMutations:recordResendWebhookEvent");

const createPasswordResetChallengeRef = makeFunctionReference<
  "mutation",
  { email: string; tokenHash: string },
  | {
      shouldSend: true;
      userId: GenericId<"users">;
      recipientEmail: string;
      recipientName: string;
      fromAddress: string;
    }
  | { shouldSend: false }
>("emailMutations:createPasswordResetChallenge");

export const sendTestEmail = action({
  args: {
    to: v.string(),
    subject: v.string(),
    message: v.string(),
  },
  returns: v.object({
    ok: v.boolean(),
    status: v.union(
      v.literal("sent"),
      v.literal("blocked_suppressed"),
      v.literal("failed"),
    ),
    messageId: v.optional(v.string()),
    message: v.string(),
  }),
  handler: async (ctx, args) => {
    const parsed = TestEmailInputSchema.safeParse(args);
    if (!parsed.success) {
      throw new ConvexError({
        code: "INVALID_EMAIL_INPUT",
        message: parsed.error.issues[0]?.message ?? "Invalid test email input.",
      });
    }

    const authCheck = await ctx.runQuery(authorizeAndCheckSendRef, {
      recipientEmail: parsed.data.to,
    });

    if (!authCheck.eligibility.eligible) {
      if (authCheck.eligibility.normalizedEmail) {
        await ctx.runMutation(recordEmailAttemptRef, {
          recipientEmail: parsed.data.to.trim(),
          normalizedEmail: authCheck.eligibility.normalizedEmail,
          ...(authCheck.participantId ? { participantId: authCheck.participantId } : {}),
          kind: "test",
          subject: parsed.data.subject,
          fromAddress: authCheck.fromAddress,
          status: "blocked_suppressed",
          errorMessage: authCheck.eligibility.message,
          sentBy: authCheck.actorId,
          actorRole: authCheck.actorRole,
          auditAction: "email.test_blocked",
        });
      }

      return {
        ok: false,
        status: "blocked_suppressed" as const,
        message: authCheck.eligibility.message,
      };
    }

    const bodies = buildTestEmailBodies({
      subject: parsed.data.subject,
      message: parsed.data.message,
    });

    const sendResult = await sendViaResend({
      apiKey: process.env.RESEND_API_KEY ?? "",
      from: authCheck.fromAddress,
      to: authCheck.eligibility.normalizedEmail,
      subject: parsed.data.subject,
      html: bodies.html,
      text: bodies.text,
    });

    if (!sendResult.ok) {
      await ctx.runMutation(recordEmailAttemptRef, {
        recipientEmail: parsed.data.to.trim(),
        normalizedEmail: authCheck.eligibility.normalizedEmail,
        ...(authCheck.participantId ? { participantId: authCheck.participantId } : {}),
        kind: "test",
        subject: parsed.data.subject,
        fromAddress: authCheck.fromAddress,
        status: "failed",
        errorMessage: sendResult.errorMessage,
        sentBy: authCheck.actorId,
        actorRole: authCheck.actorRole,
        auditAction: "email.test_failed",
      });

      return {
        ok: false,
        status: "failed" as const,
        message: sendResult.errorMessage,
      };
    }

    await ctx.runMutation(recordEmailAttemptRef, {
      recipientEmail: parsed.data.to.trim(),
      normalizedEmail: authCheck.eligibility.normalizedEmail,
      ...(authCheck.participantId ? { participantId: authCheck.participantId } : {}),
      kind: "test",
      subject: parsed.data.subject,
      fromAddress: authCheck.fromAddress,
      status: "sent",
      providerMessageId: sendResult.messageId,
      sentBy: authCheck.actorId,
      actorRole: authCheck.actorRole,
      auditAction: "email.test_sent",
    });

    return {
      ok: true,
      status: "sent" as const,
      messageId: sendResult.messageId,
      message: `Test email queued with Resend (${sendResult.messageId}).`,
    };
  },
});

export const ingestResendWebhook = action({
  args: {
    rawBody: v.string(),
    svixId: v.string(),
    svixTimestamp: v.string(),
    svixSignature: v.string(),
  },
  returns: v.object({
    ok: v.literal(true),
    deduplicated: v.boolean(),
    eventType: v.string(),
  }),
  handler: async (ctx, args) => {
    // Re-verify Resend's Svix HMAC inside Convex so direct Convex calls cannot forge webhook writes.
    const verified = verifyAndParseResendWebhook({
      rawBody: args.rawBody,
      headers: {
        id: args.svixId,
        timestamp: args.svixTimestamp,
        signature: args.svixSignature,
      },
      webhookSecret: process.env.RESEND_WEBHOOK_SECRET,
    });

    if (!verified.valid) {
      throw new ConvexError({
        code: "WEBHOOK_VERIFICATION_FAILED",
        message: verified.reason,
      });
    }

    const persisted = await ctx.runMutation(recordResendWebhookEventRef, {
      svixId: verified.svixId,
      eventType: verified.outcome.eventType,
      ...(verified.outcome.providerMessageId
        ? { providerMessageId: verified.outcome.providerMessageId }
        : {}),
      ...(verified.outcome.recipientEmail
        ? { recipientEmail: verified.outcome.recipientEmail }
        : {}),
      ...(verified.outcome.nextStatus ? { nextStatus: verified.outcome.nextStatus } : {}),
      ...(verified.outcome.suppressReason
        ? { suppressReason: verified.outcome.suppressReason }
        : {}),
      ...(verified.outcome.note ? { note: verified.outcome.note } : {}),
      occurredAt: verified.outcome.occurredAt,
      payloadSummary: verified.outcome.payloadSummary,
    });

    return {
      ok: true as const,
      deduplicated: persisted.deduplicated,
      eventType: verified.outcome.eventType,
    };
  },
});

export const requestPasswordReset = action({
  args: {
    email: v.string(),
  },
  returns: v.object({
    ok: v.literal(true),
    message: v.string(),
  }),
  handler: async (ctx, args) => {
    const genericMessage =
      "If an active staff account matches that email, a password reset link has been sent.";
    const { rawToken, tokenHash } = await generateResetTokenPair();

    const challenge = await ctx.runMutation(createPasswordResetChallengeRef, {
      email: args.email,
      tokenHash,
    });

    if (!challenge.shouldSend) {
      return { ok: true as const, message: genericMessage };
    }

    const resetUrl = buildPasswordResetUrl(process.env.SITE_URL, rawToken);
    const emailContent = buildPasswordResetEmailContent({
      recipientName: challenge.recipientName,
      resetUrl,
    });
    const fromAddress = resolveResendFromAddress(
      challenge.fromAddress ?? process.env.RESEND_FROM_EMAIL,
    );

    const sendResult = await sendViaResend({
      apiKey: process.env.RESEND_API_KEY ?? "",
      from: fromAddress,
      to: challenge.recipientEmail,
      subject: emailContent.subject,
      html: emailContent.html,
      text: emailContent.text,
    });

    await ctx.runMutation(recordEmailAttemptRef, {
      recipientEmail: challenge.recipientEmail,
      normalizedEmail: challenge.recipientEmail,
      kind: "auth_recovery",
      subject: emailContent.subject,
      fromAddress,
      status: sendResult.ok ? "sent" : "failed",
      ...(sendResult.ok
        ? { providerMessageId: sendResult.messageId }
        : { errorMessage: sendResult.errorMessage }),
      sentBy: challenge.userId,
      auditAction: sendResult.ok
        ? "auth.password_reset_email_sent"
        : "auth.password_reset_email_failed",
    });

    return {
      ok: true as const,
      message: genericMessage,
    };
  },
});
