"use node";

import {
  actionGeneric,
  makeFunctionReference,
  type ActionBuilder,
  type DataModelFromSchemaDefinition,
  type FunctionReference,
} from "convex/server";
import { ConvexError, v, type GenericId } from "convex/values";
import { CheckInWritebackRequestSchema } from "../src/features/checkin/schemas.js";
import { verifySyncSignature } from "../src/features/sync/auth.js";
import type schema from "./schema.js";

type AppDataModel = DataModelFromSchemaDefinition<typeof schema>;
const action = actionGeneric as ActionBuilder<AppDataModel, "public">;

export interface PendingWritebackItem {
  writeback_id: GenericId<"walk_in_writebacks">;
  participant_id: GenericId<"participants">;
  sheet_id: string;
  full_name: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  referrer: string;
  team_department: string;
  registration_source: string;
  registered_at: number;
}

const pullPendingWritebacksRef = makeFunctionReference<
  "query",
  { limit?: number },
  PendingWritebackItem[]
>("checkin:pullPendingWritebacksInternal") as unknown as FunctionReference<
  "query",
  "internal",
  { limit?: number },
  PendingWritebackItem[]
>;

const ackWritebacksRef = makeFunctionReference<
  "mutation",
  {
    results: Array<{
      writeback_id: GenericId<"walk_in_writebacks">;
      ok: boolean;
      error?: string;
    }>;
  },
  { syncedCount: number; failedCount: number }
>("checkin:ackWritebacksInternal") as unknown as FunctionReference<
  "mutation",
  "internal",
  {
    results: Array<{
      writeback_id: GenericId<"walk_in_writebacks">;
      ok: boolean;
      error?: string;
    }>;
  },
  { syncedCount: number; failedCount: number }
>;

export const handleSignedWritebackAction = action({
  args: {
    rawBody: v.string(),
    timestampHeader: v.string(),
    signatureHeader: v.string(),
  },
  handler: async (ctx, args) => {
    // Re-verify Apps Script HMAC inside Convex so direct Convex calls cannot read or ack walk-in write-backs.
    const verified = verifySyncSignature({
      rawBody: args.rawBody,
      timestampHeader: args.timestampHeader,
      signatureHeader: args.signatureHeader,
      secret: process.env.SYNC_SHARED_SECRET,
    });

    if (!verified.valid) {
      throw new ConvexError({
        code: "UNAUTHORIZED_WRITEBACK",
        message: verified.reason,
      });
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(args.rawBody);
    } catch {
      throw new ConvexError({
        code: "INVALID_JSON",
        message: "Malformed write-back JSON payload.",
      });
    }

    const parsed = CheckInWritebackRequestSchema.safeParse(parsedJson);
    if (!parsed.success) {
      throw new ConvexError({
        code: "INVALID_PAYLOAD",
        message: parsed.error.issues[0]?.message ?? "Invalid write-back payload.",
      });
    }

    if (parsed.data.action === "pull_pending") {
      const items = await ctx.runQuery(pullPendingWritebacksRef, {
        limit: parsed.data.limit,
      });
      return {
        action: "pull_pending" as const,
        items,
      };
    }

    const ackResult = await ctx.runMutation(ackWritebacksRef, {
      results: parsed.data.results.map((r) => ({
        writeback_id: r.writeback_id as GenericId<"walk_in_writebacks">,
        ok: r.ok,
        ...(r.error ? { error: r.error } : {}),
      })),
    });

    return {
      action: "ack_writeback" as const,
      ...ackResult,
    };
  },
});
