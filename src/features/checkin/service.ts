import {
  SYNC_SIGNATURE_HEADER,
  SYNC_TIMESTAMP_HEADER,
  verifySyncSignature,
} from "../sync/auth";
import {
  CheckInWritebackRequestSchema,
  type CheckInWritebackRequest,
} from "./schemas";

export class CheckInWritebackHttpError extends Error {
  public readonly statusCode: 400 | 401 | 500;
  public readonly code: string;

  constructor(statusCode: 400 | 401 | 500, code: string, message: string) {
    super(message);
    this.name = "CheckInWritebackHttpError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function authenticateCheckInWritebackRequest(params: {
  rawBody: string;
  headers: Headers;
  secret: string | undefined;
  nowMs?: number;
}): CheckInWritebackRequest {
  if (!params.secret || params.secret.trim().length === 0) {
    throw new CheckInWritebackHttpError(
      500,
      "MISSING_SYNC_SECRET",
      "SYNC_SHARED_SECRET is not configured on the server.",
    );
  }

  const sigCheck = verifySyncSignature({
    rawBody: params.rawBody,
    signatureHeader: params.headers.get(SYNC_SIGNATURE_HEADER),
    timestampHeader: params.headers.get(SYNC_TIMESTAMP_HEADER),
    secret: params.secret,
    nowMs: params.nowMs,
  });

  if (!sigCheck.valid) {
    throw new CheckInWritebackHttpError(401, "UNAUTHORIZED_SYNC", sigCheck.reason);
  }

  let jsonBody: unknown;
  try {
    jsonBody = JSON.parse(params.rawBody);
  } catch {
    throw new CheckInWritebackHttpError(400, "INVALID_JSON", "Malformed JSON body.");
  }

  const parsed = CheckInWritebackRequestSchema.safeParse(jsonBody);
  if (!parsed.success) {
    throw new CheckInWritebackHttpError(
      400,
      "INVALID_PAYLOAD",
      parsed.error.issues[0]?.message ?? "Invalid check-in write-back payload.",
    );
  }

  return parsed.data;
}
