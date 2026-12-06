import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { SYNC_SIGNATURE_HEADER, SYNC_TIMESTAMP_HEADER } from "../src/features/sync/auth.js";
import { MAX_SYNC_BATCH_ROWS } from "../src/features/sync/schemas.js";

describe("Apps Script contract alignment", () => {
  it("uses matching auth headers, HMAC payload format, and bounded batch size", () => {
    const codeGs = readFileSync(resolve(process.cwd(), "apps-script/Code.gs"), "utf8");

    expect(codeGs).toContain(`"${SYNC_TIMESTAMP_HEADER}"`);
    expect(codeGs).toContain(`"${SYNC_SIGNATURE_HEADER}"`);
    expect(codeGs).toContain('timestampSec + "." + rawBody');
    expect(codeGs).toContain('"sha256=" + hmacSha256Hex_');
    expect(codeGs).toContain("PropertiesService.getScriptProperties()");
    expect(codeGs).toContain("syncWalkInsWriteback_");
    expect(codeGs).toContain('"/api/checkin"');
    expect(codeGs).toContain('"ack_writeback"');

    const batchMatch = /var\s+BATCH_SIZE\s*=\s*(\d+)/.exec(codeGs);
    expect(batchMatch).not.toBeNull();
    const batchSize = Number(batchMatch?.[1]);
    expect(batchSize).toBeGreaterThan(0);
    expect(batchSize).toBeLessThanOrEqual(MAX_SYNC_BATCH_ROWS);

    const intervalMatch = /\.everyMinutes\((\d+)\)/.exec(codeGs);
    expect(intervalMatch).not.toBeNull();
    expect([1, 5, 10, 15, 30]).toContain(Number(intervalMatch?.[1]));
  });
});
