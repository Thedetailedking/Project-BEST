import { mapSheetRowToParticipant, type MappedParticipantInput } from "./normalize";
import { SyncBatchPayloadSchema, type SyncTrigger } from "./schemas";

export interface SyncRowError {
  row_key: string;
  message: string;
}

export interface PreparedSyncBatch {
  sheet_name: string;
  trigger: SyncTrigger;
  initiator: string;
  started_at: number;
  total_rows: number;
  participants: MappedParticipantInput[];
  row_errors: SyncRowError[];
}

export class SyncValidationError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "SyncValidationError";
    this.statusCode = statusCode;
  }
}

export function prepareSyncBatch(
  rawPayload: unknown,
  options: { expectedSheetName?: string; nowMs?: number } = {},
): PreparedSyncBatch {
  const parsed = SyncBatchPayloadSchema.safeParse(rawPayload);
  if (!parsed.success) {
    const issueSummary = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "payload"}: ${issue.message}`)
      .join("; ");
    throw new SyncValidationError(`Invalid sync payload: ${issueSummary}`, 400);
  }

  const data = parsed.data;
  if (
    options.expectedSheetName &&
    options.expectedSheetName.trim().length > 0 &&
    data.sheet_name.trim().toLowerCase() !== options.expectedSheetName.trim().toLowerCase()
  ) {
    throw new SyncValidationError(
      `Unexpected sheet_name "${data.sheet_name}" (expected "${options.expectedSheetName}")`,
      400,
    );
  }

  const startedAt = options.nowMs ?? Date.now();
  const batchSyncedAt = data.synced_at ?? startedAt;

  const participants: MappedParticipantInput[] = [];
  const rowErrors: SyncRowError[] = [];

  for (const row of data.rows) {
    const mapped = mapSheetRowToParticipant(row, batchSyncedAt);
    if (mapped.ok) {
      participants.push(mapped.participant);
    } else {
      rowErrors.push({ row_key: mapped.rowKey, message: mapped.error });
    }
  }

  return {
    sheet_name: data.sheet_name,
    trigger: data.trigger,
    initiator: data.initiator,
    started_at: startedAt,
    total_rows: data.rows.length,
    participants,
    row_errors: rowErrors,
  };
}
