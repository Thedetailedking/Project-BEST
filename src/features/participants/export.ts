import type { ParticipantRecord } from "./query";

const CSV_FORMULA_PREFIX = /^(?:[\t\r]| *[=+\-@])/;

/**
 * Neutralizes leading spreadsheet formula triggers (=, +, -, @) so exported
 * participant cells never execute arbitrary formulas in Excel or Google Sheets.
 */
export function neutralizeCsvFormula(value: string): string {
  if (CSV_FORMULA_PREFIX.test(value)) {
    return `'${value}`;
  }
  return value;
}

export function escapeCsvCell(rawValue: string | number | boolean | undefined): string {
  if (rawValue === undefined) {
    return "";
  }
  const safe = neutralizeCsvFormula(String(rawValue));
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

const CSV_HEADERS = [
  "sheet_id",
  "full_name",
  "email",
  "email_status",
  "phone",
  "normalized_phone",
  "team_department",
  "registration_source",
  "referrer",
  "origin",
  "possible_duplicate_of",
  "registered_at",
  "last_synced_at",
] as const;

function formatIsoOrEmpty(epochMs: number | undefined): string {
  if (epochMs === undefined) {
    return "";
  }
  return new Date(epochMs).toISOString();
}

export function serializeParticipantsCsv(
  rows: ReadonlyArray<ParticipantRecord>,
): string {
  const lines: string[] = [CSV_HEADERS.join(",")];

  for (const row of rows) {
    const cells = [
      escapeCsvCell(row.sheet_id),
      escapeCsvCell(row.full_name),
      escapeCsvCell(row.email),
      escapeCsvCell(row.email_status),
      escapeCsvCell(row.phone),
      escapeCsvCell(row.normalized_phone),
      escapeCsvCell(row.team_department),
      escapeCsvCell(row.registration_source),
      escapeCsvCell(row.referrer),
      escapeCsvCell(row.origin),
      escapeCsvCell(row.possible_duplicate_of),
      escapeCsvCell(formatIsoOrEmpty(row.registered_at)),
      escapeCsvCell(formatIsoOrEmpty(row.last_synced_at)),
    ];
    lines.push(cells.join(","));
  }

  return lines.join("\r\n");
}

export function serializeParticipantsJson(
  rows: ReadonlyArray<ParticipantRecord>,
): string {
  const exportRows = rows.map((row) => ({
    sheet_id: row.sheet_id,
    full_name: row.full_name,
    email: row.email ?? null,
    normalized_email: row.normalized_email ?? null,
    email_status: row.email_status,
    phone: row.phone ?? null,
    normalized_phone: row.normalized_phone ?? null,
    team_department: row.team_department ?? null,
    registration_source: row.registration_source ?? null,
    referrer: row.referrer ?? null,
    origin: row.origin,
    possible_duplicate_of: row.possible_duplicate_of ?? null,
    registered_at: row.registered_at ?? null,
    last_synced_at: row.last_synced_at,
  }));

  return JSON.stringify(exportRows, null, 2);
}
