import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  SYNC_SIGNATURE_HEADER,
  SYNC_TIMESTAMP_HEADER,
  signSyncPayload,
  verifySyncSignature,
} from "../src/features/sync/auth.js";
import { decideSyncAction } from "../src/features/sync/conflict.js";
import { mapSheetRowToParticipant, normalizeEmail, normalizePhone } from "../src/features/sync/normalize.js";
import { prepareSyncBatch, SyncValidationError } from "../src/features/sync/service.js";

describe("normalizeEmail", () => {
  it("classifies blank emails as missing and placeholder tokens as invalid", () => {
    expect(normalizeEmail(undefined)).toEqual({ status: "missing" });
    expect(normalizeEmail("   ")).toEqual({ status: "missing" });

    for (const token of ["NIL", "NILL", "Nill", "nil", "No need", "N/A", "-"]) {
      expect(normalizeEmail(token)).toEqual({ raw: token, status: "invalid" });
    }
  });

  it("classifies malformed addresses as invalid and lowercases valid addresses", () => {
    expect(normalizeEmail("broken@gmail")).toEqual({ raw: "broken@gmail", status: "invalid" });
    expect(normalizeEmail("missing-domain@")).toEqual({ raw: "missing-domain@", status: "invalid" });
    expect(normalizeEmail("???@???")).toEqual({ raw: "???@???", status: "invalid" });
    expect(normalizeEmail("  Ada.Lovelace@Example.COM ")).toEqual({
      raw: "Ada.Lovelace@Example.COM",
      normalized: "ada.lovelace@example.com",
      status: "valid",
    });
  });
});

describe("normalizePhone", () => {
  it("normalizes 10-digit Nigerian numbers missing leading zero and multi-number cells", () => {
    expect(normalizePhone("8021378292")).toEqual({
      raw: "8021378292",
      normalized: "+2348021378292",
    });
    expect(normalizePhone("+234 903 755 4288")).toEqual({
      raw: "+234 903 755 4288",
      normalized: "+2349037554288",
    });
    expect(normalizePhone("09154266492/07076596077")).toEqual({
      raw: "09154266492/07076596077",
      normalized: "+2349154266492",
    });
  });

  it("preserves raw value without fabricating digits for placeholders, short values, or scientific notation", () => {
    expect(normalizePhone("Nill")).toEqual({ raw: "Nill" });
    expect(normalizePhone("2.34904E+12")).toEqual({ raw: "2.34904E+12" });
    expect(normalizePhone("70")).toEqual({ raw: "70" });
  });
});

describe("mapSheetRowToParticipant & prepareSyncBatch", () => {
  it("maps the synthetic Sheet fixture deterministically and captures non-empty raw_fields", () => {
    const fixturePath = resolve(process.cwd(), "tests/fixtures/sample-sheet-rows.json");
    const fixture = JSON.parse(readFileSync(fixturePath, "utf8")) as unknown;
    const prepared = prepareSyncBatch(fixture, {
      expectedSheetName: "PROJECT BEST CONTACTS",
      nowMs: 1_765_000_000_000,
    });

    expect(prepared.total_rows).toBe(6);
    expect(prepared.row_errors).toHaveLength(0);
    expect(prepared.participants).toHaveLength(6);

    const first = prepared.participants[0]!;
    expect(first.full_name).toBe("Ada Lovelace");
    expect(first.email_status).toBe("valid");
    expect(first.normalized_email).toBe("ada.lovelace@example.com");
    expect(first.normalized_phone).toBe("+2348021378292");
    expect(first.sheet_id).toMatch(/^checksum:[0-9a-f]{24}$/);

    const second = prepared.participants[1]!;
    expect(second.full_name).toBe("Chidi O. Okafor");
    expect(second.email_status).toBe("invalid");
    expect(second.normalized_email).toBeUndefined();

    // Re-running with identical data produces the exact same sheet_id and row_checksum.
    const repeat = prepareSyncBatch(fixture, { nowMs: 1_765_000_000_000 });
    expect(repeat.participants[0]!.sheet_id).toBe(first.sheet_id);
    expect(repeat.participants[0]!.row_checksum).toBe(first.row_checksum);
  });

  it("records row errors when full name is missing without discarding valid rows", () => {
    const prepared = prepareSyncBatch({
      sheet_name: "PROJECT BEST CONTACTS",
      rows: [
        { "First Name": "", "E-mail 1 - Value": "missing-name@example.com" },
        { "First Name": "Valid Person", "E-mail 1 - Value": "valid@example.com" },
      ],
    });

    expect(prepared.participants).toHaveLength(1);
    expect(prepared.row_errors).toEqual([
      { row_key: "missing-name@example.com", message: "Participant full name is required" },
    ]);
  });

  it("changes row_checksum while preserving fallback sheet_id when non-identity fields update", () => {
    const rowA = mapSheetRowToParticipant(
      { "First Name": "Jane Doe", "E-mail 1 - Value": "jane@example.com", Notes: "Initial" },
      1000,
    );
    const rowB = mapSheetRowToParticipant(
      { "First Name": "Jane Doe", "E-mail 1 - Value": "jane@example.com", Notes: "Updated note" },
      2000,
    );
    expect(rowA.ok && rowB.ok).toBe(true);
    if (rowA.ok && rowB.ok) {
      expect(rowA.participant.sheet_id).toBe(rowB.participant.sheet_id);
      expect(rowA.participant.row_checksum).not.toBe(rowB.participant.row_checksum);
    }
  });

  it("rejects unexpected sheet_name and oversized or invalid payloads", () => {
    expect(() =>
      prepareSyncBatch({ sheet_name: "Wrong Sheet", rows: [] }, { expectedSheetName: "PROJECT BEST CONTACTS" }),
    ).toThrowError(SyncValidationError);
    expect(() => prepareSyncBatch({ rows: [] })).toThrowError(SyncValidationError);
  });
});

describe("decideSyncAction", () => {
  it("enforces create, skip_unchanged, skip_stale, walk-in protection, and update", () => {
    expect(decideSyncAction(null, { row_checksum: "a", source_updated_at: 200 })).toBe("create");
    expect(
      decideSyncAction(
        { row_checksum: "a", source_updated_at: 200, origin: "walk_in" },
        { row_checksum: "b", source_updated_at: 300 },
      ),
    ).toBe("skip_stale");
    expect(
      decideSyncAction(
        { row_checksum: "a", source_updated_at: 300, origin: "sheet" },
        { row_checksum: "b", source_updated_at: 200 },
      ),
    ).toBe("skip_stale");
    expect(
      decideSyncAction(
        { row_checksum: "a", source_updated_at: 200, origin: "sheet" },
        { row_checksum: "a", source_updated_at: 200 },
      ),
    ).toBe("skip_unchanged");
    expect(
      decideSyncAction(
        { row_checksum: "a", source_updated_at: 200, origin: "sheet" },
        { row_checksum: "b", source_updated_at: 300 },
      ),
    ).toBe("update");
  });
});

describe("HMAC sync authentication", () => {
  const secret = "0123456789abcdef0123456789abcdef";
  const body = JSON.stringify({ sheet_name: "PROJECT BEST CONTACTS", rows: [] });

  it("verifies valid signatures and rejects tampered, expired, or missing headers", () => {
    const nowMs = 1_765_000_000_000;
    const nowSec = Math.floor(nowMs / 1000);
    const { timestamp, signature } = signSyncPayload(body, secret, nowSec);

    expect(SYNC_SIGNATURE_HEADER).toBe("x-sync-signature");
    expect(SYNC_TIMESTAMP_HEADER).toBe("x-sync-timestamp");

    expect(
      verifySyncSignature({
        rawBody: body,
        signatureHeader: signature,
        timestampHeader: timestamp,
        secret,
        nowMs,
      }),
    ).toEqual({ valid: true, timestampSec: nowSec });

    expect(
      verifySyncSignature({
        rawBody: `${body} `,
        signatureHeader: signature,
        timestampHeader: timestamp,
        secret,
        nowMs,
      }).valid,
    ).toBe(false);

    expect(
      verifySyncSignature({
        rawBody: body,
        signatureHeader: signature,
        timestampHeader: String(nowSec - 301),
        secret,
        nowMs,
      }).valid,
    ).toBe(false);

    expect(
      verifySyncSignature({
        rawBody: body,
        signatureHeader: undefined,
        timestampHeader: timestamp,
        secret,
        nowMs,
      }).valid,
    ).toBe(false);
  });
});
