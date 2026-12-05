import {
  evaluateEmailEligibility,
  type SuppressionRecordLike,
} from "../email/eligibility";
import { AudienceFilterSchema, type AudienceFilter } from "./schemas";

export interface AudienceParticipantLike {
  _id: string;
  full_name: string;
  first_name?: string;
  email?: string;
  normalized_email?: string;
  email_status: "valid" | "missing" | "invalid";
  origin: "sheet" | "walk_in";
  registration_source?: string;
  team_department?: string;
  referrer?: string;
  consent_marketing?: boolean;
}

export interface EligibleCampaignRecipient {
  participantId: string;
  fullName: string;
  firstName?: string;
  recipientEmail: string;
  normalizedEmail: string;
}

export interface AudienceExclusionCounts {
  invalid_or_missing: number;
  suppressed: number;
  duplicate_in_campaign: number;
  unconsented: number;
}

export interface ResolvedCampaignAudience {
  matchedCount: number;
  eligibleCount: number;
  eligibleRecipients: EligibleCampaignRecipient[];
  excluded: AudienceExclusionCounts;
  sampleRecipients: EligibleCampaignRecipient[];
}

export function matchesAudienceFilter(
  participant: AudienceParticipantLike,
  rawFilter: AudienceFilter = {},
): boolean {
  const filter = AudienceFilterSchema.parse(rawFilter);
  if (filter.origin !== "all" && participant.origin !== filter.origin) {
    return false;
  }
  if (
    filter.registration_source.length > 0 &&
    (participant.registration_source ?? "") !== filter.registration_source
  ) {
    return false;
  }
  if (
    filter.team_department.length > 0 &&
    (participant.team_department ?? "") !== filter.team_department
  ) {
    return false;
  }
  if (
    filter.referrer.length > 0 &&
    (participant.referrer ?? "") !== filter.referrer
  ) {
    return false;
  }
  return true;
}

/**
 * Resolves eligible deduplicated recipients and exact exclusion counts from live
 * participants and active suppressions so preview estimates match actual sends.
 */
export function resolveCampaignAudience(
  participants: ReadonlyArray<AudienceParticipantLike>,
  suppressions: ReadonlyArray<SuppressionRecordLike>,
  rawFilter: AudienceFilter = {},
): ResolvedCampaignAudience {
  const filter = AudienceFilterSchema.parse(rawFilter);
  const suppressionMap = new Map<string, SuppressionRecordLike>();
  for (const row of suppressions) {
    if (row.active) {
      suppressionMap.set(row.normalized_email, row);
    }
  }

  const excluded: AudienceExclusionCounts = {
    invalid_or_missing: 0,
    suppressed: 0,
    duplicate_in_campaign: 0,
    unconsented: 0,
  };
  const seenEmails = new Set<string>();
  const eligibleRecipients: EligibleCampaignRecipient[] = [];
  let matchedCount = 0;

  for (const participant of participants) {
    if (!matchesAudienceFilter(participant, filter)) {
      continue;
    }
    matchedCount += 1;

    // Explicit opt-outs are always excluded; undefined consent stays eligible unless `only_consented` is set.
    if (
      participant.consent_marketing === false ||
      (filter.only_consented && participant.consent_marketing !== true)
    ) {
      excluded.unconsented += 1;
      continue;
    }

    const candidateEmail = participant.normalized_email ?? participant.email ?? "";
    const normalizedCandidate = candidateEmail.trim().toLowerCase();
    const activeSuppression = normalizedCandidate
      ? suppressionMap.get(normalizedCandidate) ?? null
      : null;

    const eligibility = evaluateEmailEligibility({
      email: candidateEmail,
      participantEmailStatus: participant.email_status,
      activeSuppression,
    });

    if (!eligibility.eligible) {
      if (eligibility.reason === "SUPPRESSED") {
        excluded.suppressed += 1;
      } else {
        excluded.invalid_or_missing += 1;
      }
      continue;
    }

    if (seenEmails.has(eligibility.normalizedEmail)) {
      excluded.duplicate_in_campaign += 1;
      continue;
    }
    seenEmails.add(eligibility.normalizedEmail);

    eligibleRecipients.push({
      participantId: participant._id,
      fullName: participant.full_name,
      ...(participant.first_name ? { firstName: participant.first_name } : {}),
      recipientEmail: participant.email?.trim() || eligibility.normalizedEmail,
      normalizedEmail: eligibility.normalizedEmail,
    });
  }

  return {
    matchedCount,
    eligibleCount: eligibleRecipients.length,
    eligibleRecipients,
    excluded,
    sampleRecipients: eligibleRecipients.slice(0, 5),
  };
}
