import { ConvexHttpClient } from "convex/browser";
import { checkinApi } from "../../../features/checkin/convexRef";
import {
  CheckInWritebackHttpError,
  authenticateCheckInWritebackRequest,
} from "../../../features/checkin/service";
import {
  SYNC_SIGNATURE_HEADER,
  SYNC_TIMESTAMP_HEADER,
} from "../../../features/sync/auth";

export interface CheckInRouteDeps {
  secret?: string;
  nowMs?: () => number;
  executeSignedWriteback?: (args: {
    rawBody: string;
    timestampHeader: string;
    signatureHeader: string;
  }) => Promise<unknown>;
}

function defaultExecuteWriteback(convexUrl: string | undefined) {
  return async (args: {
    rawBody: string;
    timestampHeader: string;
    signatureHeader: string;
  }) => {
    if (!convexUrl || convexUrl.trim().length === 0) {
      throw new Error("CONVEX_URL is not configured");
    }
    const client = new ConvexHttpClient(convexUrl);
    return await client.action(checkinApi.checkinActions.handleSignedWritebackAction, args);
  };
}

export async function handleCheckInPost(
  request: Request,
  deps: CheckInRouteDeps = {},
): Promise<Response> {
  const nowMs = deps.nowMs ? deps.nowMs() : Date.now();
  const secret = deps.secret ?? process.env.SYNC_SHARED_SECRET;

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return Response.json(
      { ok: false, error: "Unable to read request body" },
      { status: 400 },
    );
  }

  try {
    authenticateCheckInWritebackRequest({
      rawBody,
      headers: request.headers,
      secret,
      nowMs,
    });
  } catch (error) {
    if (error instanceof CheckInWritebackHttpError) {
      return Response.json(
        { ok: false, code: error.code, error: error.message },
        { status: error.statusCode },
      );
    }
    return Response.json(
      { ok: false, error: "Check-in write-back authentication failed" },
      { status: 401 },
    );
  }

  const timestampHeader = request.headers.get(SYNC_TIMESTAMP_HEADER) ?? "";
  const signatureHeader = request.headers.get(SYNC_SIGNATURE_HEADER) ?? "";
  const execute =
    deps.executeSignedWriteback ??
    defaultExecuteWriteback(process.env.CONVEX_URL ?? process.env.NEXT_PUBLIC_CONVEX_URL);

  try {
    const result = await execute({
      rawBody,
      timestampHeader,
      signatureHeader,
    });
    return Response.json({ ok: true, result }, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Walk-in write-back failed";
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function POST(request: Request): Promise<Response> {
  return handleCheckInPost(request);
}
