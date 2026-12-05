import { escapeHtmlText } from "./eligibility";

export const PASSWORD_RESET_TTL_MS = 10 * 60 * 1000;
export const MIN_STAFF_PASSWORD_LENGTH = 10;
export const MAX_STAFF_PASSWORD_LENGTH = 128;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function hashResetToken(rawToken: string): Promise<string> {
  const encoded = new TextEncoder().encode(rawToken);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return bytesToHex(new Uint8Array(digest));
}

/**
 * Generates an unguessable 256-bit URL-safe raw token and its SHA-256 hex digest.
 * Only `tokenHash` is persisted in Convex so raw reset links cannot leak from DB reads.
 */
export async function generateResetTokenPair(): Promise<{
  rawToken: string;
  tokenHash: string;
}> {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const rawToken = bytesToHex(bytes);
  const tokenHash = await hashResetToken(rawToken);
  return { rawToken, tokenHash };
}

export type PasswordValidationError =
  | { code: "PASSWORD_HAS_SURROUNDING_WHITESPACE"; message: string }
  | { code: "PASSWORD_TOO_SHORT"; message: string }
  | { code: "PASSWORD_TOO_LONG"; message: string };

export function validateResetPassword(
  password: string,
): { valid: true } | { valid: false; error: PasswordValidationError } {
  if (password.trim() !== password) {
    return {
      valid: false,
      error: {
        code: "PASSWORD_HAS_SURROUNDING_WHITESPACE",
        message: "Remove leading or trailing spaces from your password.",
      },
    };
  }
  if (password.length < MIN_STAFF_PASSWORD_LENGTH) {
    return {
      valid: false,
      error: {
        code: "PASSWORD_TOO_SHORT",
        message: `Password must be at least ${MIN_STAFF_PASSWORD_LENGTH} characters long.`,
      },
    };
  }
  if (password.length > MAX_STAFF_PASSWORD_LENGTH) {
    return {
      valid: false,
      error: {
        code: "PASSWORD_TOO_LONG",
        message: `Password must be ${MAX_STAFF_PASSWORD_LENGTH} characters or fewer.`,
      },
    };
  }
  return { valid: true };
}

export function buildPasswordResetUrl(siteUrl: string | undefined, rawToken: string): string {
  const trimmedBase = siteUrl?.trim();
  const baseUrl =
    trimmedBase && trimmedBase.length > 0
      ? trimmedBase.replace(/\/+$/, "")
      : "https://proect-best.vercel.app";
  return `${baseUrl}/sign-in?reset=${encodeURIComponent(rawToken)}`;
}

export function buildPasswordResetEmailContent(params: {
  recipientName: string;
  resetUrl: string;
  expiresMinutes?: number;
}): { subject: string; html: string; text: string } {
  const expiresMinutes = params.expiresMinutes ?? 10;
  const safeName = escapeHtmlText(params.recipientName.trim() || "Staff Member");
  const safeUrl = escapeHtmlText(params.resetUrl);
  const subject = "Reset your PROJECT B.E.S.T Event Hub password";

  const html = [
    '<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#0F141E;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:12px;">',
    '<div style="font-size:11px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:#0033CC;margin-bottom:8px;">PROJECT B.E.S.T Event Hub</div>',
    '<h1 style="font-size:20px;font-weight:600;margin:0 0 12px 0;color:#0F141E;">Password reset request</h1>',
    `<p style="font-size:14px;line-height:1.6;color:#333C4D;margin:0 0 16px 0;">Hi ${safeName}, open the button below to choose a new password for your staff account. This link expires in ${expiresMinutes} minutes and works once.</p>`,
    `<p style="margin:0 0 20px 0;"><a href="${safeUrl}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#0033CC;color:#FFFFFF;font-size:14px;font-weight:500;text-decoration:none;">Set new password</a></p>`,
    `<p style="font-size:12px;line-height:1.5;color:#5C667A;margin:0 0 8px 0;">If the button does not open, copy this link into your browser:</p>`,
    `<p style="font-size:12px;line-height:1.5;color:#0033CC;word-break:break-all;margin:0 0 16px 0;">${safeUrl}</p>`,
    '<p style="font-size:12px;color:#5C667A;margin:0;">If you did not request a password reset, you can ignore this email safely.</p>',
    "</div>",
  ].join("");

  const text = [
    `Hi ${params.recipientName.trim() || "Staff Member"},`,
    "",
    `Use this link to reset your PROJECT B.E.S.T Event Hub password (expires in ${expiresMinutes} minutes):`,
    params.resetUrl,
    "",
    "If you did not request this reset, ignore this email.",
  ].join("\n");

  return { subject, html, text };
}
