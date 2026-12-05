import { ConvexHttpClient } from "convex/browser";
import {
  SYNC_SIGNATURE_HEADER,
  SYNC_TIMESTAMP_HEADER,
  verifySyncSignature,
} from "../../../features/sync/auth";
import { syncApi } from "../../../features/sync/convexRef";
import {
  type PreparedSyncBatch,
  SyncValidationError,
  prepareSyncBatch,
} from "../../../features/sync/service";

export interface SyncBatchExecutionResult {
  sync_log_id: string;
  status: "success" | "partial" | "failed";
  total_rows: number;
  created_count: number;
  updated_count: number;
  skipped_count: number;
  failed_count: number;
  errors: Array<{ row_key: string; message: string }>;
}

export interface SyncRouteDeps {
  secret?: string;
  expectedSheetName?: string;
  nowMs?: () => number;
  executeBatch?: (batch: PreparedSyncBatch) => Promise<SyncBatchExecutionResult>;
}

function defaultExecuteBatch(convexUrl: string | undefined) {
  return async (batch: PreparedSyncBatch): Promise<SyncBatchExecutionResult> => {
    if (!convexUrl || convexUrl.trim().length === 0) {
      throw new Error("CONVEX_URL is not configured");
    }
    const client = new ConvexHttpClient(convexUrl);
    return (await client.mutation(syncApi.sync.upsertParticipantsBatch, batch)) as SyncBatchExecutionResult;
  };
}

export async function handleSyncPost(request: Request, deps: SyncRouteDeps = {}): Promise<Response> {
  const nowMs = deps.nowMs ? deps.nowMs() : Date.now();
  const secret = deps.secret ?? process.env.SYNC_SHARED_SECRET;
  const expectedSheetName = deps.expectedSheetName ?? process.env.EXPECTED_SHEET_NAME;

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return Response.json({ ok: false, error: "Unable to read request body" }, { status: 400 });
  }

  const authCheck = verifySyncSignature({
    rawBody,
    signatureHeader: request.headers.get(SYNC_SIGNATURE_HEADER),
    timestampHeader: request.headers.get(SYNC_TIMESTAMP_HEADER),
    secret,
    nowMs,
  });

  if (!authCheck.valid) {
    return Response.json({ ok: false, error: authCheck.reason }, { status: 401 });
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return Response.json({ ok: false, error: "Invalid JSON payload" }, { status: 400 });
  }

  let prepared: PreparedSyncBatch;
  try {
    prepared = prepareSyncBatch(parsedJson, {
      expectedSheetName,
      nowMs,
    });
  } catch (error) {
    if (error instanceof SyncValidationError) {
      return Response.json({ ok: false, error: error.message }, { status: error.statusCode });
    }
    return Response.json({ ok: false, error: "Sync payload validation failed" }, { status: 400 });
  }

  const runBatch =
    deps.executeBatch ?? defaultExecuteBatch(process.env.CONVEX_URL ?? process.env.NEXT_PUBLIC_CONVEX_URL);

  try {
    const result = await runBatch(prepared);
    return Response.json({ ok: true, ...result }, { status: 200 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Sync persistence failed";
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function POST(request: Request): Promise<Response> {
  return handleSyncPost(request);
}
