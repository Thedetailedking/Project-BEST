import { z } from "zod";

export type EmailStatus = "valid" | "missing" | "invalid";
export type ParticipantOrigin = "sheet" | "walk_in";

export interface ParticipantRecord {
  _id: string;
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
  origin: ParticipantOrigin;
  possible_duplicate_of?: string;
  raw_fields: Record<string, string>;
  last_synced_at: number;
  created_at: number;
  updated_at: number;
}

export interface MinimalParticipantRecord {
  _id: string;
  sheet_id: string;
  full_name: string;
  email?: string;
  email_status: EmailStatus;
  phone?: string;
  normalized_phone?: string;
  registered_at?: number;
  referrer?: string;
  registration_source?: string;
  team_department?: string;
  origin: ParticipantOrigin;
  possible_duplicate_of?: string;
  last_synced_at: number;
  created_at: number;
}

export const ParticipantFilterSchema = z.object({
  search: z.string().trim().optional().default(""),
  email_status: z.enum(["all", "valid", "missing", "invalid"]).optional().default("all"),
  origin: z.enum(["all", "sheet", "walk_in"]).optional().default("all"),
  registration_source: z.string().trim().optional().default(""),
  team_department: z.string().trim().optional().default(""),
  referrer: z.string().trim().optional().default(""),
  only_duplicates: z.boolean().optional().default(false),
  date_from: z.number().finite().optional(),
  date_to: z.number().finite().optional(),
  page: z.number().int().min(1).optional().default(1),
  page_size: z.number().int().min(1).max(100).optional().default(25),
});

export type ParticipantFilterInput = z.input<typeof ParticipantFilterSchema>;
export type NormalizedParticipantFilter = z.output<typeof ParticipantFilterSchema>;

export interface PaginatedParticipants<T> {
  items: T[];
  total_count: number;
  page: number;
  page_size: number;
  total_pages: number;
  has_next_page: boolean;
  has_prev_page: boolean;
}

export interface FacetBreakdownItem {
  label: string;
  count: number;
}

export interface ParticipantSummary {
  total: number;
  valid_emails: number;
  missing_emails: number;
  invalid_emails: number;
  possible_duplicates: number;
  walk_ins: number;
  sources: string[];
  departments: string[];
  referrers: string[];
  source_breakdown: FacetBreakdownItem[];
  department_breakdown: FacetBreakdownItem[];
}

export const DEFAULT_SYNC_STALE_MS = 10 * 60 * 1000;

export function filterAndSearchParticipants<T extends ParticipantRecord>(
  rows: ReadonlyArray<T>,
  rawFilters: ParticipantFilterInput = {},
): T[] {
  const filters = ParticipantFilterSchema.parse(rawFilters);
  const query = filters.search.toLowerCase();

  return rows.filter((row) => {
    if (filters.email_status !== "all" && row.email_status !== filters.email_status) {
      return false;
    }
    if (filters.origin !== "all" && row.origin !== filters.origin) {
      return false;
    }
    if (
      filters.registration_source.length > 0 &&
      (row.registration_source ?? "") !== filters.registration_source
    ) {
      return false;
    }
    if (
      filters.team_department.length > 0 &&
      (row.team_department ?? "") !== filters.team_department
    ) {
      return false;
    }
    if (filters.referrer.length > 0 && (row.referrer ?? "") !== filters.referrer) {
      return false;
    }
    if (filters.only_duplicates && !row.possible_duplicate_of) {
      return false;
    }

    const effectiveTimestamp = row.registered_at ?? row.created_at;
    if (filters.date_from !== undefined && effectiveTimestamp < filters.date_from) {
      return false;
    }
    if (filters.date_to !== undefined && effectiveTimestamp > filters.date_to) {
      return false;
    }

    if (query.length > 0) {
      const haystack = [
        row.full_name,
        row.email ?? "",
        row.normalized_email ?? "",
        row.phone ?? "",
        row.normalized_phone ?? "",
        row.sheet_id,
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(query)) {
        return false;
      }
    }

    return true;
  });
}

export function paginateParticipants<T>(
  rows: ReadonlyArray<T>,
  rawPage = 1,
  rawPageSize = 25,
): PaginatedParticipants<T> {
  const pageSize = Math.min(Math.max(Math.trunc(rawPageSize), 1), 100);
  const totalCount = rows.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const page = Math.min(Math.max(Math.trunc(rawPage), 1), totalPages);
  const start = (page - 1) * pageSize;

  return {
    items: rows.slice(start, start + pageSize),
    total_count: totalCount,
    page,
    page_size: pageSize,
    total_pages: totalPages,
    has_next_page: page < totalPages,
    has_prev_page: page > 1,
  };
}

function toSortedBreakdown(counts: Map<string, number>): FacetBreakdownItem[] {
  return [...counts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export function computeParticipantSummary(
  rows: ReadonlyArray<ParticipantRecord>,
): ParticipantSummary {
  let validEmails = 0;
  let missingEmails = 0;
  let invalidEmails = 0;
  let possibleDuplicates = 0;
  let walkIns = 0;

  const sourceCounts = new Map<string, number>();
  const departmentCounts = new Map<string, number>();
  const referrerSet = new Set<string>();

  for (const row of rows) {
    if (row.email_status === "valid") validEmails += 1;
    else if (row.email_status === "missing") missingEmails += 1;
    else invalidEmails += 1;

    if (row.possible_duplicate_of) possibleDuplicates += 1;
    if (row.origin === "walk_in") walkIns += 1;

    const source = row.registration_source?.trim();
    if (source) {
      sourceCounts.set(source, (sourceCounts.get(source) ?? 0) + 1);
    }

    const department = row.team_department?.trim();
    if (department) {
      departmentCounts.set(department, (departmentCounts.get(department) ?? 0) + 1);
    }

    const referrer = row.referrer?.trim();
    if (referrer) {
      referrerSet.add(referrer);
    }
  }

  return {
    total: rows.length,
    valid_emails: validEmails,
    missing_emails: missingEmails,
    invalid_emails: invalidEmails,
    possible_duplicates: possibleDuplicates,
    walk_ins: walkIns,
    sources: [...sourceCounts.keys()].sort((a, b) => a.localeCompare(b)),
    departments: [...departmentCounts.keys()].sort((a, b) => a.localeCompare(b)),
    referrers: [...referrerSet].sort((a, b) => a.localeCompare(b)),
    source_breakdown: toSortedBreakdown(sourceCounts),
    department_breakdown: toSortedBreakdown(departmentCounts),
  };
}

/**
 * Strips raw_fields and internal sync checksums when projecting records for check-in staff.
 */
export function redactParticipantForMinimalRole(
  row: ParticipantRecord,
): MinimalParticipantRecord {
  return {
    _id: row._id,
    sheet_id: row.sheet_id,
    full_name: row.full_name,
    email: row.email,
    email_status: row.email_status,
    phone: row.phone,
    normalized_phone: row.normalized_phone,
    registered_at: row.registered_at,
    referrer: row.referrer,
    registration_source: row.registration_source,
    team_department: row.team_department,
    origin: row.origin,
    possible_duplicate_of: row.possible_duplicate_of,
    last_synced_at: row.last_synced_at,
    created_at: row.created_at,
  };
}

export function isSyncStale(
  lastCompletedAt: number | null | undefined,
  nowMs: number,
  thresholdMs = DEFAULT_SYNC_STALE_MS,
): boolean {
  if (lastCompletedAt === null || lastCompletedAt === undefined) {
    return true;
  }
  return nowMs - lastCompletedAt > thresholdMs;
}
