import { describe, expect, it } from "vitest";
import {
  computeParticipantSummary,
  filterAndSearchParticipants,
  isSyncStale,
  paginateParticipants,
  redactParticipantForMinimalRole,
  type ParticipantRecord,
} from "../src/features/participants/query";
import {
  neutralizeCsvFormula,
  serializeParticipantsCsv,
  serializeParticipantsJson,
} from "../src/features/participants/export";

function makeParticipant(
  overrides: Partial<ParticipantRecord> & { _id: string; full_name: string },
): ParticipantRecord {
  return {
    sheet_id: `sheet_${overrides._id}`,
    row_checksum: `chk_${overrides._id}`,
    email_status: "valid",
    source_updated_at: 1_765_000_000_000,
    origin: "sheet",
    raw_fields: { "First Name": overrides.full_name, Notes: "VIP" },
    last_synced_at: 1_765_000_000_000,
    created_at: 1_765_000_000_000,
    updated_at: 1_765_000_000_000,
    ...overrides,
  };
}

const SAMPLE_PARTICIPANTS: ParticipantRecord[] = [
  makeParticipant({
    _id: "p1",
    full_name: "Ada Lovelace",
    email: "ada@example.com",
    normalized_email: "ada@example.com",
    phone: "08021378292",
    normalized_phone: "+2348021378292",
    registration_source: "Early Bird",
    team_department: "Engineering",
    referrer: "Tunde",
    registered_at: 1_765_000_100_000,
  }),
  makeParticipant({
    _id: "p2",
    full_name: "Grace Hopper",
    email: "NILL",
    email_status: "invalid",
    phone: "08030001111",
    normalized_phone: "+2348030001111",
    registration_source: "Campus Booth",
    team_department: "Operations",
    referrer: "Chidi",
    registered_at: 1_765_000_200_000,
  }),
  makeParticipant({
    _id: "p3",
    full_name: "Alan Turing",
    email_status: "missing",
    origin: "walk_in",
    possible_duplicate_of: "p1",
    registration_source: "Door",
    team_department: "Engineering",
    registered_at: 1_765_000_300_000,
  }),
];

describe("Participants domain query, summary & export", () => {
  it("filters by search term, email_status, origin, department, duplicate flag, and date range", () => {
    expect(filterAndSearchParticipants(SAMPLE_PARTICIPANTS, { search: "lovelace" })).toHaveLength(1);
    expect(filterAndSearchParticipants(SAMPLE_PARTICIPANTS, { search: "+2348030001111" })).toHaveLength(1);
    expect(filterAndSearchParticipants(SAMPLE_PARTICIPANTS, { email_status: "invalid" })).toHaveLength(1);
    expect(filterAndSearchParticipants(SAMPLE_PARTICIPANTS, { origin: "walk_in" })).toHaveLength(1);
    expect(filterAndSearchParticipants(SAMPLE_PARTICIPANTS, { team_department: "Engineering" })).toHaveLength(2);
    expect(filterAndSearchParticipants(SAMPLE_PARTICIPANTS, { only_duplicates: true })).toHaveLength(1);
    expect(
      filterAndSearchParticipants(SAMPLE_PARTICIPANTS, {
        date_from: 1_765_000_150_000,
        date_to: 1_765_000_250_000,
      }).map((p) => p._id),
    ).toEqual(["p2"]);
  });

  it("paginates deterministically and clamps out-of-range page numbers", () => {
    const page1 = paginateParticipants(SAMPLE_PARTICIPANTS, 1, 2);
    expect(page1.items.map((p) => p._id)).toEqual(["p1", "p2"]);
    expect(page1.total_pages).toBe(2);
    expect(page1.has_next_page).toBe(true);
    expect(page1.has_prev_page).toBe(false);

    const clamped = paginateParticipants(SAMPLE_PARTICIPANTS, 99, 2);
    expect(clamped.page).toBe(2);
    expect(clamped.items.map((p) => p._id)).toEqual(["p3"]);
    expect(clamped.has_next_page).toBe(false);
    expect(clamped.has_prev_page).toBe(true);
  });

  it("computes accurate summary counts, facets, minimal redaction, and sync staleness", () => {
    const summary = computeParticipantSummary(SAMPLE_PARTICIPANTS);
    expect(summary).toMatchObject({
      total: 3,
      valid_emails: 1,
      missing_emails: 1,
      invalid_emails: 1,
      possible_duplicates: 1,
      walk_ins: 1,
      sources: ["Campus Booth", "Door", "Early Bird"],
      departments: ["Engineering", "Operations"],
      referrers: ["Chidi", "Tunde"],
    });
    expect(summary.department_breakdown[0]).toEqual({ label: "Engineering", count: 2 });

    const minimal = redactParticipantForMinimalRole(SAMPLE_PARTICIPANTS[0]!);
    expect("raw_fields" in minimal).toBe(false);
    expect("row_checksum" in minimal).toBe(false);
    expect(minimal.full_name).toBe("Ada Lovelace");

    expect(isSyncStale(null, 1_000_000)).toBe(true);
    expect(isSyncStale(1_000_000, 1_060_000, 600_000)).toBe(false);
    expect(isSyncStale(1_000_000, 2_000_000, 600_000)).toBe(true);
  });

  it("serializes RFC 4180 CSV with formula-injection neutralization and valid JSON", () => {
    expect(neutralizeCsvFormula("=CMD('calc')")).toBe("'=CMD('calc')");
    expect(neutralizeCsvFormula("+2348021378292")).toBe("'+2348021378292");
    expect(neutralizeCsvFormula("\tfoo")).toBe("'\tfoo");
    expect(neutralizeCsvFormula("\rbar")).toBe("'\rbar");
    expect(neutralizeCsvFormula("Ada, Lovelace")).toBe("Ada, Lovelace");

    const formulaRow = makeParticipant({
      _id: "p_evil",
      full_name: '=HYPERLINK("http://bad","Click")',
      referrer: "Ada, Team \"A\"",
    });
    const csv = serializeParticipantsCsv([formulaRow]);
    const lines = csv.split("\r\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("sheet_id,full_name,email");
    expect(lines[1]).toContain('"\'=HYPERLINK(""http://bad"",""Click"")"');
    expect(lines[1]).toContain('"Ada, Team ""A"""');

    const parsed = JSON.parse(serializeParticipantsJson([SAMPLE_PARTICIPANTS[0]!])) as Array<{
      full_name: string;
      normalized_phone: string;
    }>;
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.full_name).toBe("Ada Lovelace");
    expect(parsed[0]?.normalized_phone).toBe("+2348021378292");
  });
});
