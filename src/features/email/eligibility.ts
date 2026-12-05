import { normalizeEmailAddress, type SuppressionReason } from "./schemas";

export interface SuppressionRecordLike {
  normalized_email: string;
  reason: SuppressionReason;
  active: boolean;
}

export interface EmailEligibilityInput {
  email: string;
  participantEmailStatus?: "valid" | "missing" | "invalid" | null;
  activeSuppression?: SuppressionRecordLike | null;
}

export type EmailEligibilityResult =
  | {
      eligible: true;
      normalizedEmail: string;
    }
  | {
      eligible: false;
      normalizedEmail: string | null;
      reason: "INVALID_EMAIL" | "PARTICIPANT_EMAIL_UNUSABLE" | "SUPPRESSED";
      suppressionReason?: SuppressionReason;
      message: string;
    };

/**
 * Pure pre-send recipient eligibility and suppression gate shared across test sends,
 * campaigns, and automations so unusable or suppressed recipients never reach Resend.
 */
export function evaluateEmailEligibility(
  input: EmailEligibilityInput,
): EmailEligibilityResult {
  const normalizedEmail = normalizeEmailAddress(input.email);
  if (normalizedEmail === null) {
    return {
      eligible: false,
      normalizedEmail: null,
      reason: "INVALID_EMAIL",
      message: "Recipient email address is invalid or missing.",
    };
  }

  if (
    input.participantEmailStatus === "invalid" ||
    input.participantEmailStatus === "missing"
  ) {
    return {
      eligible: false,
      normalizedEmail,
      reason: "PARTICIPANT_EMAIL_UNUSABLE",
      message: `Participant email is marked "${input.participantEmailStatus}" and blocked from sending.`,
    };
  }

  if (input.activeSuppression && input.activeSuppression.active) {
    return {
      eligible: false,
      normalizedEmail,
      reason: "SUPPRESSED",
      suppressionReason: input.activeSuppression.reason,
      message: `Recipient "${normalizedEmail}" is suppressed (${input.activeSuppression.reason}) and blocked from sending.`,
    };
  }

  return {
    eligible: true,
    normalizedEmail,
  };
}

export function escapeHtmlText(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function buildTestEmailBodies(params: {
  subject: string;
  message: string;
}): { html: string; text: string } {
  const safeSubject = escapeHtmlText(params.subject.trim());
  const paragraphs = params.message
    .trim()
    .split(/\r?\n\r?\n/)
    .map((block) => `<p style="margin:0 0 12px 0;">${escapeHtmlText(block).replaceAll("\n", "<br />")}</p>`)
    .join("");

  const html = [
    '<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#0F141E;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:12px;">',
    '<div style="font-size:11px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:#0033CC;margin-bottom:8px;">PROJECT B.E.S.T Event Hub</div>',
    `<h1 style="font-size:18px;font-weight:600;margin:0 0 16px 0;color:#0F141E;">${safeSubject}</h1>`,
    `<div style="font-size:14px;line-height:1.6;color:#333C4D;">${paragraphs}</div>`,
    '<hr style="border:none;border-top:1px solid #E2E8F0;margin:20px 0 12px 0;" />',
    '<p style="font-size:12px;color:#5C667A;margin:0;">Sent via Resend email foundation verification.</p>',
    "</div>",
  ].join("");

  return {
    html,
    text: `${params.subject.trim()}\n\n${params.message.trim()}\n\n— PROJECT B.E.S.T Event Hub`,
  };
}
