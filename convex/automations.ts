"use node";

import {
  actionGeneric,
  internalActionGeneric,
  makeFunctionReference,
  type ActionBuilder,
  type DataModelFromSchemaDefinition,
  type FunctionReference,
  type GenericActionCtx,
} from "convex/server";
import { v, type GenericId } from "convex/values";
import type { EventContext } from "../src/features/campaigns/schemas.js";
import { renderCampaignMessage } from "../src/features/campaigns/template.js";
import { sendBatchViaResend } from "../src/features/email/adapter.js";
import type schema from "./schema.js";

type AppDataModel = DataModelFromSchemaDefinition<typeof schema>;
const action = actionGeneric as ActionBuilder<AppDataModel, "public">;
const internalAction = internalActionGeneric as ActionBuilder<AppDataModel, "internal">;

interface ClaimedExecutionItem {
  executionId: GenericId<"automation_executions">;
  automationId: GenericId<"automations">;
  participantId: GenericId<"participants">;
  recipientEmail: string;
  normalizedEmail: string;
  fullName: string;
  firstName?: string;
  subject: string;
  htmlBody: string;
  textBody?: string;
  replyTo?: string;
  idempotencyKey: string;
  attemptNumber: number;
  maxAttempts: number;
}

const authorizeManualSweepRef = makeFunctionReference<
  "query",
  Record<string, never>,
  { actorId: GenericId<"users">; actorRole: string }
>("automationsMutations:authorizeManualSweep");

const claimDueExecutionsRef = makeFunctionReference<
  "mutation",
  { limit?: number },
  {
    fromAddress: string;
    eventContext: EventContext;
    claimed: ClaimedExecutionItem[];
  }
>("automationsMutations:claimDueExecutions") as unknown as FunctionReference<
  "mutation",
  "internal",
  { limit?: number },
  {
    fromAddress: string;
    eventContext: EventContext;
    claimed: ClaimedExecutionItem[];
  }
>;

const recordAutomationBatchOutcomesRef = makeFunctionReference<
  "mutation",
  {
    fromAddress: string;
    outcomes: Array<{
      executionId: GenericId<"automation_executions">;
      automationId: GenericId<"automations">;
      participantId: GenericId<"participants">;
      recipientEmail: string;
      normalizedEmail: string;
      subject: string;
      idempotencyKey: string;
      attemptNumber: number;
      maxAttempts: number;
      ok: boolean;
      providerMessageId?: string;
      errorMessage?: string;
    }>;
  },
  { sentCount: number; failedCount: number }
>("automationsMutations:recordAutomationBatchOutcomes") as unknown as FunctionReference<
  "mutation",
  "internal",
  {
    fromAddress: string;
    outcomes: Array<{
      executionId: GenericId<"automation_executions">;
      automationId: GenericId<"automations">;
      participantId: GenericId<"participants">;
      recipientEmail: string;
      normalizedEmail: string;
      subject: string;
      idempotencyKey: string;
      attemptNumber: number;
      maxAttempts: number;
      ok: boolean;
      providerMessageId?: string;
      errorMessage?: string;
    }>;
  },
  { sentCount: number; failedCount: number }
>;

async function executeDueAutomationSweep(ctx: GenericActionCtx<AppDataModel>) {
  const claimedBatch = await ctx.runMutation(claimDueExecutionsRef, { limit: 50 });
  if (claimedBatch.claimed.length === 0) {
    return { processedCount: 0, sentCount: 0, failedCount: 0 };
  }

  const prepared: Array<{
    item: ClaimedExecutionItem;
    rendered: { subject: string; html: string; text: string } | null;
    renderError?: string;
  }> = claimedBatch.claimed.map((item) => {
    try {
      const rendered = renderCampaignMessage(
        {
          subject: item.subject,
          htmlBody: item.htmlBody,
          textBody: item.textBody,
        },
        {
          first_name: item.firstName,
          full_name: item.fullName,
        },
        claimedBatch.eventContext,
      );
      return { item, rendered };
    } catch (error) {
      return {
        item,
        rendered: null,
        renderError:
          error instanceof Error ? error.message : "Template rendering failed.",
      };
    }
  });

  const sendable = prepared.filter(
    (entry): entry is { item: ClaimedExecutionItem; rendered: { subject: string; html: string; text: string } } =>
      entry.rendered !== null,
  );

  let batchResults: Array<{ ok: true; messageId: string } | { ok: false; errorMessage: string }> =
    [];

  if (sendable.length > 0) {
    try {
      batchResults = await sendBatchViaResend({
        apiKey: process.env.RESEND_API_KEY ?? "",
        idempotencyPrefix: `auto-sweep:${Date.now()}`,
        emails: sendable.map(({ item, rendered }) => ({
          from: claimedBatch.fromAddress,
          to: item.normalizedEmail,
          ...(item.replyTo ? { replyTo: item.replyTo } : {}),
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
        })),
      });
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : "Unexpected Resend batch failure.";
      batchResults = sendable.map(() => ({ ok: false as const, errorMessage: msg }));
    }
  }

  let sendCursor = 0;
  const outcomes = prepared.map((entry) => {
    if (entry.rendered === null) {
      return {
        executionId: entry.item.executionId,
        automationId: entry.item.automationId,
        participantId: entry.item.participantId,
        recipientEmail: entry.item.recipientEmail,
        normalizedEmail: entry.item.normalizedEmail,
        subject: entry.item.subject,
        idempotencyKey: entry.item.idempotencyKey,
        attemptNumber: entry.item.attemptNumber,
        maxAttempts: entry.item.maxAttempts,
        ok: false,
        errorMessage: entry.renderError ?? "Template rendering failed.",
      };
    }

    const res = batchResults[sendCursor] ?? {
      ok: false as const,
      errorMessage: "Missing batch response item.",
    };
    sendCursor += 1;
    return {
      executionId: entry.item.executionId,
      automationId: entry.item.automationId,
      participantId: entry.item.participantId,
      recipientEmail: entry.item.recipientEmail,
      normalizedEmail: entry.item.normalizedEmail,
      subject: entry.rendered.subject,
      idempotencyKey: entry.item.idempotencyKey,
      attemptNumber: entry.item.attemptNumber,
      maxAttempts: entry.item.maxAttempts,
      ok: res.ok,
      ...(res.ok ? { providerMessageId: res.messageId } : {}),
      ...(!res.ok ? { errorMessage: res.errorMessage } : {}),
    };
  });

  const recorded = await ctx.runMutation(recordAutomationBatchOutcomesRef, {
    fromAddress: claimedBatch.fromAddress,
    outcomes,
  });

  return {
    processedCount: outcomes.length,
    sentCount: recorded.sentCount,
    failedCount: recorded.failedCount,
  };
}

export const processDueAutomations = internalAction({
  args: {},
  returns: v.object({
    processedCount: v.number(),
    sentCount: v.number(),
    failedCount: v.number(),
  }),
  handler: async (ctx) => {
    return await executeDueAutomationSweep(ctx);
  },
});

export const runDueAutomationsNow = action({
  args: {},
  returns: v.object({
    processedCount: v.number(),
    sentCount: v.number(),
    failedCount: v.number(),
  }),
  handler: async (ctx) => {
    await ctx.runQuery(authorizeManualSweepRef, {});
    return await executeDueAutomationSweep(ctx);
  },
});
