import { describe, expect, it } from "vitest";
import {
  computeAttendanceStats,
  findPossibleWalkInMatches,
  normalizeCheckInPhone,
} from "../src/features/checkin/matching";
import {
  AttendanceCorrectionSchema,
  WalkInInputSchema,
} from "../src/features/checkin/schemas";
import {
  CheckInWritebackHttpError,
  authenticateCheckInWritebackRequest,
} from "../src/features/checkin/service";
import {
  SYNC_SIGNATURE_HEADER,
  SYNC_TIMESTAMP_HEADER,
  signSyncPayload,
} from "../src/features/sync/auth";

const TEST_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

describe("Phase 7 check-in schemas, duplicate match detection, stats, and write-back auth", () => {
  it("validates walk-in/correction inputs, detects matches, and computes attendance stats", () => {
    expect(
      WalkInInputSchema.safeParse({
        full_name: "A",
      }).success,
    ).toBe(false);

    expect(
      WalkInInputSchema.safeParse({
        full_name: "Tunde Bakare",
        email: "not-an-email",
      }).success,
    ).toBe(false);

    expect(
      WalkInInputSchema.safeParse({
        full_name: "Tunde Bakare",
        email: "tunde@example.com",
        phone: "08021378292",
      }).success,
    ).toBe(true);

    expect(
      AttendanceCorrectionSchema.safeParse({
        participantId: "p1",
        reason: "ok",
      }).success,
    ).toBe(false);

    expect(normalizeCheckInPhone("8021378292")).toBe("+2348021378292");
    expect(normalizeCheckInPhone("08021378292")).toBe("+2348021378292");
    expect(normalizeCheckInPhone("2.34904E+12")).toBeNull();

    const participants = [
      {
        _id: "p1",
        sheet_id: "s1",
        full_name: "Ada Okafor",
        email: "ada@example.com",
        normalized_email: "ada@example.com",
        phone: "08021378292",
        normalized_phone: "+2348021378292",
        origin: "sheet" as const,
      },
      {
        _id: "p2",
        sheet_id: "walkin:1",
        full_name: "Chidi Mensah",
        origin: "walk_in" as const,
      },
    ];

    const matches = findPossibleWalkInMatches(
      {
        full_name: "Ada Okafor",
        email: "ADA@example.com",
        phone: "8021378292",
      },
      participants,
    );
    expect(matches).toHaveLength(1);
    expect(matches[0]?.reasons).toEqual(["email", "phone", "name"]);

    const stats = computeAttendanceStats(participants, [
      { participant_id: "p1", status: "checked_in" },
      { participant_id: "p2", status: "reversed" },
    ]);
    expect(stats).toEqual({
      total_registered: 2,
      prior_registered: 1,
      checked_in: 1,
      not_checked_in: 1,
      walk_ins: 1,
      attendance_pct: 50,
    });
  });

  it("authenticates HMAC-signed check-in write-back payloads and rejects invalid requests", () => {
    const rawBody = JSON.stringify({ action: "pull_pending", limit: 25 });
    const nowSec = Math.floor(Date.now() / 1000);
    const signed = signSyncPayload(rawBody, TEST_SECRET, nowSec);

    const headers = new Headers({
      [SYNC_TIMESTAMP_HEADER]: signed.timestamp,
      [SYNC_SIGNATURE_HEADER]: signed.signature,
    });

    const parsed = authenticateCheckInWritebackRequest({
      rawBody,
      headers,
      secret: TEST_SECRET,
      nowMs: nowSec * 1000,
    });
    expect(parsed).toEqual({ action: "pull_pending", limit: 25 });

    expect(() =>
      authenticateCheckInWritebackRequest({
        rawBody,
        headers: new Headers(),
        secret: TEST_SECRET,
        nowMs: nowSec * 1000,
      }),
    ).toThrow(CheckInWritebackHttpError);

    expect(() =>
      authenticateCheckInWritebackRequest({
        rawBody: "{bad json",
        headers: new Headers({
          [SYNC_TIMESTAMP_HEADER]: String(nowSec),
          [SYNC_SIGNATURE_HEADER]: signSyncPayload("{bad json", TEST_SECRET, nowSec)
            .signature,
        }),
        secret: TEST_SECRET,
        nowMs: nowSec * 1000,
      }),
    ).toThrow(/Malformed JSON/);
  });
});
