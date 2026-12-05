import { createHash } from "node:crypto";

export type EmailStatus = "valid" | "missing" | "invalid";

export interface NormalizedEmailResult {
  raw?: string;
  normalized?: string;
  status: EmailStatus;
}

export interface NormalizedPhoneResult {
  raw?: string;
  normalized?: string;
}

export interface MappedParticipantInput {
  sheet_id: string;
  row_checksum: string;
  first_name?: string;
  last_name?: string;
  full_name: string;
  email?: string;
  normalized_email?: string;
  email_status: EmailStatus;
  phone?: string;
  normalized_phone?: string;
  registered_at?: number;
  source_updated_at: number;
  referrer?: string;
  registration_source?: string;
  team_department?: string;
  consent_marketing?: boolean;
  origin: "sheet";
  raw_fields: Record<string, string>;
}

const INVALID_PLACEHOLDERS = new Set([
  "nil",
  "nill",
  "none",
  "na",
  "n/a",
  "no need",
  "-",
  "null",
  "unknown",
]);

const EMAIL_PATTERN = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;
const SCIENTIFIC_NOTATION_PATTERN = /^\d+(?:\.\d+)?[eE][+-]?\d+$/;

function cleanString(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.replace(/\s+/g, " ").trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function getField(row: Record<string, string>, aliases: readonly string[]): string | undefined {
  const lowered = new Map<string, string>();
  for (const [key, val] of Object.entries(row)) {
    lowered.set(key.trim().toLowerCase(), val);
  }
  for (const alias of aliases) {
    const match = lowered.get(alias.toLowerCase());
    const cleaned = cleanString(match);
    if (cleaned !== undefined) return cleaned;
  }
  return undefined;
}

export function normalizeEmail(raw?: string): NormalizedEmailResult {
  const cleaned = cleanString(raw);
  if (cleaned === undefined) {
    return { status: "missing" };
  }

  const lowered = cleaned.toLowerCase();
  if (INVALID_PLACEHOLDERS.has(lowered) || !EMAIL_PATTERN.test(cleaned)) {
    return { raw: cleaned, status: "invalid" };
  }

  return {
    raw: cleaned,
    normalized: lowered,
    status: "valid",
  };
}

export function normalizePhone(raw?: string): NormalizedPhoneResult {
  const cleaned = cleanString(raw);
  if (cleaned === undefined) {
    return {};
  }

  if (INVALID_PLACEHOLDERS.has(cleaned.toLowerCase())) {
    return { raw: cleaned };
  }

  // Scientific notation (e.g. "2.34904E+12" from Excel/Sheets) loses trailing digits; never fabricate a phone number from it.
  if (SCIENTIFIC_NOTATION_PATTERN.test(cleaned)) {
    return { raw: cleaned };
  }

  const candidates = cleaned.split(/[/,;]+/);
  for (const candidate of candidates) {
    const trimmedCandidate = candidate.trim();
    if (!trimmedCandidate || SCIENTIFIC_NOTATION_PATTERN.test(trimmedCandidate)) {
      continue;
    }

    const hasPlus = trimmedCandidate.startsWith("+");
    const digits = trimmedCandidate.replace(/\D/g, "");
    if (digits.length < 7 || digits.length > 15) {
      continue;
    }

    // Google Sheets strips leading zeros on 10-digit Nigerian numbers (e.g. 8021378292 -> +2348021378292).
    if (!hasPlus && digits.length === 10 && /^[789]/.test(digits)) {
      return { raw: cleaned, normalized: `+234${digits}` };
    }
    if (!hasPlus && digits.length === 11 && digits.startsWith("0")) {
      return { raw: cleaned, normalized: `+234${digits.slice(1)}` };
    }

    return { raw: cleaned, normalized: `+${digits}` };
  }

  return { raw: cleaned };
}

export function parseTimestampMs(raw?: string): number | undefined {
  const cleaned = cleanString(raw);
  if (cleaned === undefined) return undefined;
  const numeric = Number(cleaned);
  if (Number.isFinite(numeric) && numeric > 1_000_000_000_000) {
    return Math.trunc(numeric);
  }
  const parsed = Date.parse(cleaned);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function parseBooleanFlag(raw?: string): boolean | undefined {
  const cleaned = cleanString(raw)?.toLowerCase();
  if (cleaned === undefined) return undefined;
  if (["true", "yes", "1", "y", "opted in", "subscribed"].includes(cleaned)) return true;
  if (["false", "no", "0", "n", "opted out", "unsubscribed"].includes(cleaned)) return false;
  return undefined;
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function stableRecord(record: Record<string, string>): Record<string, string> {
  const sorted: Record<string, string> = {};
  for (const key of Object.keys(record).sort()) {
    const val = cleanString(record[key]);
    if (val !== undefined) {
      sorted[key.trim()] = val;
    }
  }
  return sorted;
}

export function mapSheetRowToParticipant(
  rawRow: Record<string, string>,
  batchSyncedAtMs: number,
): { ok: true; participant: MappedParticipantInput } | { ok: false; rowKey: string; error: string } {
  const rawFields = stableRecord(rawRow);

  const firstName = getField(rawRow, ["First Name", "first_name", "Given Name"]);
  const middleName = getField(rawRow, ["Middle Name", "middle_name"]);
  const lastName = getField(rawRow, ["Last Name", "last_name", "Family Name", "Surname"]);
  const explicitFullName = getField(rawRow, ["Full Name", "full_name", "Name"]);

  const joinedName = [firstName, middleName, lastName]
    .filter((part): part is string => part !== undefined)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();

  const fullName = cleanString(explicitFullName ?? joinedName);
  if (fullName === undefined) {
    const fallbackKey =
      getField(rawRow, ["Registration ID", "sheet_id", "E-mail 1 - Value", "Email", "Phone 1 - Value", "Phone"]) ??
      `checksum:${sha256Hex(JSON.stringify(rawFields)).slice(0, 12)}`;
    return {
      ok: false,
      rowKey: fallbackKey,
      error: "Participant full name is required",
    };
  }

  const emailRes = normalizeEmail(getField(rawRow, ["E-mail 1 - Value", "Email", "email", "E-mail"]));
  const phoneRes = normalizePhone(getField(rawRow, ["Phone 1 - Value", "Phone", "phone", "Phone Number"]));

  const registeredAt = parseTimestampMs(getField(rawRow, ["Registered At", "Timestamp", "registered_at", "Created At"]));
  const sourceUpdatedAt =
    parseTimestampMs(getField(rawRow, ["Updated At", "source_updated_at", "Modified At"])) ??
    registeredAt ??
    batchSyncedAtMs;

  const explicitSheetId = getField(rawRow, ["Registration ID", "sheet_id", "Participant ID", "ID"]);
  const referrer = getField(rawRow, ["Referrer", "Referral", "Referred By", "referrer"]);
  const registrationSource = getField(rawRow, ["Registration Source", "registration_source", "Labels", "Source"]);
  const teamDepartment = getField(rawRow, ["Organization Department", "Team", "Department", "team_department"]);
  const consentMarketing = parseBooleanFlag(getField(rawRow, ["Consent", "Marketing Consent", "consent_marketing"]));

  // Derive fallback sheet_id from stable identity fields (not full row_checksum) so edits to non-identity columns update the existing record rather than creating duplicates.
  const identityBasis = JSON.stringify({
    full_name: fullName.toLowerCase(),
    email: emailRes.normalized ?? emailRes.raw?.toLowerCase() ?? "",
    phone: phoneRes.normalized ?? phoneRes.raw ?? "",
    registration_source: registrationSource ?? "",
  });
  const sheetId = explicitSheetId ?? `checksum:${sha256Hex(identityBasis).slice(0, 24)}`;

  const checksumPayload = {
    sheet_id: sheetId,
    first_name: firstName ?? null,
    last_name: lastName ?? null,
    full_name: fullName,
    email: emailRes.raw ?? null,
    normalized_email: emailRes.normalized ?? null,
    email_status: emailRes.status,
    phone: phoneRes.raw ?? null,
    normalized_phone: phoneRes.normalized ?? null,
    registered_at: registeredAt ?? null,
    referrer: referrer ?? null,
    registration_source: registrationSource ?? null,
    team_department: teamDepartment ?? null,
    consent_marketing: consentMarketing ?? null,
    raw_fields: rawFields,
  };
  const rowChecksum = sha256Hex(JSON.stringify(checksumPayload));

  return {
    ok: true,
    participant: {
      sheet_id: sheetId,
      row_checksum: rowChecksum,
      ...(firstName !== undefined ? { first_name: firstName } : {}),
      ...(lastName !== undefined ? { last_name: lastName } : {}),
      full_name: fullName,
      ...(emailRes.raw !== undefined ? { email: emailRes.raw } : {}),
      ...(emailRes.normalized !== undefined ? { normalized_email: emailRes.normalized } : {}),
      email_status: emailRes.status,
      ...(phoneRes.raw !== undefined ? { phone: phoneRes.raw } : {}),
      ...(phoneRes.normalized !== undefined ? { normalized_phone: phoneRes.normalized } : {}),
      ...(registeredAt !== undefined ? { registered_at: registeredAt } : {}),
      source_updated_at: sourceUpdatedAt,
      ...(referrer !== undefined ? { referrer } : {}),
      ...(registrationSource !== undefined ? { registration_source: registrationSource } : {}),
      ...(teamDepartment !== undefined ? { team_department: teamDepartment } : {}),
      ...(consentMarketing !== undefined ? { consent_marketing: consentMarketing } : {}),
      origin: "sheet",
      raw_fields: rawFields,
    },
  };
}
