import { z } from "zod";

export const SyncTriggerSchema = z.enum(["scheduled", "manual", "form_submit"]);
export type SyncTrigger = z.infer<typeof SyncTriggerSchema>;

const SheetCellValueSchema = z
  .union([z.string(), z.number(), z.boolean(), z.null()])
  .transform((value) => (value === null ? "" : String(value)));

export const SheetRowInputSchema = z.record(z.string(), SheetCellValueSchema);
export type SheetRowInput = z.infer<typeof SheetRowInputSchema>;

// Bound batch sizes so a single sync payload stays well within Convex transaction limits.
export const MAX_SYNC_BATCH_ROWS = 500;

export const SyncBatchPayloadSchema = z.object({
  sheet_name: z.string().trim().min(1, "sheet_name is required"),
  trigger: SyncTriggerSchema.default("scheduled"),
  initiator: z.string().trim().min(1).default("apps-script"),
  synced_at: z.number().int().positive().optional(),
  rows: z.array(SheetRowInputSchema).max(MAX_SYNC_BATCH_ROWS, `rows cannot exceed ${MAX_SYNC_BATCH_ROWS}`),
});

export type SyncBatchPayload = z.infer<typeof SyncBatchPayloadSchema>;
