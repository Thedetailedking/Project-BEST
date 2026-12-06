import { normalizeEmailAddress } from "../email/schemas";
import type { AttendanceStats } from "./schemas";

export interface MatchCandidateInput {
  full_name: string;
  email?: string;
  phone?: string;
}

export interface MatchableParticipantLike {
  _id: string;
  sheet_id: string;
  full_name: string;
  email?: string;
  normalized_email?: string;
  phone?: string;
  normalized_phone?: string;
  origin: "sheet" | "walk_in";
}

export interface WalkInMatch {
  participant_id: string;
  sheet_id: string;
  full_name: string;
  email?: string;
  phone?: string;
  origin: "sheet" | "walk_in";
  reasons: Array<"email" | "phone" | "name">;
}

/**
 * Crypto-free phone normalization safe for Convex V8 queries/mutations,
 * aligned with Phase 1 Nigerian 10-digit / 11-digit sheet normalization rules.
 */
export function normalizeCheckInPhone(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || /^\d+(?:\.\d+)?[eE][+-]?\d+$/.test(trimmed)) {
    return null;
  }
  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) {
    return null;
  }
  if (!hasPlus && digits.length === 10 && /^[789]/.test(digits)) {
    return `+234${digits}`;
  }
  if (!hasPlus && digits.length === 11 && digits.startsWith("0")) {
    return `+234${digits.slice(1)}`;
  }
  return `+${digits}`;
}

function normalizeNameTokens(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Finds probable existing registrants matching walk-in email, phone, or full name
 * so check-in staff can attach attendance to an existing record instead of duplicating.
 */
export function findPossibleWalkInMatches(
  candidate: MatchCandidateInput,
  participants: ReadonlyArray<MatchableParticipantLike>,
): WalkInMatch[] {
  const normEmail = candidate.email ? normalizeEmailAddress(candidate.email) : null;
  const normPhone = normalizeCheckInPhone(candidate.phone);
  const normName = normalizeNameTokens(candidate.full_name);

  const matches: WalkInMatch[] = [];

  for (const participant of participants) {
    const reasons: Array<"email" | "phone" | "name"> = [];

    if (normEmail && participant.normalized_email === normEmail) {
      reasons.push("email");
    }
    if (normPhone && participant.normalized_phone === normPhone) {
      reasons.push("phone");
    }
    if (normName.length >= 3) {
      const pName = normalizeNameTokens(participant.full_name);
      if (pName === normName) {
        reasons.push("name");
      }
    }

    if (reasons.length > 0) {
      matches.push({
        participant_id: participant._id,
        sheet_id: participant.sheet_id,
        full_name: participant.full_name,
        ...(participant.email ? { email: participant.email } : {}),
        ...(participant.phone ? { phone: participant.phone } : {}),
        origin: participant.origin,
        reasons,
      });
    }
  }

  return matches.slice(0, 10);
}

export function computeAttendanceStats(
  participants: ReadonlyArray<{ _id: string; origin: "sheet" | "walk_in" }>,
  attendanceRows: ReadonlyArray<{
    participant_id: string;
    status: "checked_in" | "reversed";
  }>,
): AttendanceStats {
  const checkedInSet = new Set<string>();
  for (const row of attendanceRows) {
    if (row.status === "checked_in") {
      checkedInSet.add(row.participant_id);
    }
  }

  let walkIns = 0;
  let checkedInCount = 0;
  for (const p of participants) {
    if (p.origin === "walk_in") {
      walkIns += 1;
    }
    if (checkedInSet.has(p._id)) {
      checkedInCount += 1;
    }
  }

  const totalRegistered = participants.length;
  const priorRegistered = Math.max(0, totalRegistered - walkIns);
  const notCheckedIn = Math.max(0, totalRegistered - checkedInCount);
  const attendancePct =
    totalRegistered > 0 ? Math.round((checkedInCount / totalRegistered) * 100) : 0;

  return {
    total_registered: totalRegistered,
    prior_registered: priorRegistered,
    checked_in: checkedInCount,
    not_checked_in: notCheckedIn,
    walk_ins: walkIns,
    attendance_pct: attendancePct,
  };
}
