import { createHmac, randomBytes } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sendBatchViaResend, sendViaResend } from "../src/features/email/adapter";
import {
  buildTestEmailBodies,
  evaluateEmailEligibility,
} from "../src/features/email/eligibility";
import {
  buildPasswordResetEmailContent,
  buildPasswordResetUrl,
  generateResetTokenPair,
  hashResetToken,
  validateResetPassword,
} from "../src/features/email/passwordReset";
import {
  RESEND_DEFAULT_FROM,
  mapResendEventToOutcome,
  normalizeEmailAddress,
  resolveResendFromAddress,
} from "../src/features/email/schemas";
import {
  extractSvixHeaders,
  verifyAndParseResendWebhook,
} from "../src/features/email/webhook";

function signSvixWebhook(params: {
  svixId: string;
  timestampSec: number;
  rawBody: string;
  secretKeyBytes: Buffer;
}): string {
  const signedContent = `${params.svixId}.${params.timestampSec}.${params.rawBody}`;
  const digest = createHmac("sha256", params.secretKeyBytes)
    .update(signedContent)
    .digest("base64");
  return `v1,${digest}`;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Phase 4 email domain, eligibility, webhook verification, and reset helpers", () => {
  it("normalizes email addresses, resolves shared-domain sender, and enforces suppression & participant eligibility", () => {
    expect(normalizeEmailAddress("  Staff.Member@Example.COM  ")).toBe(
      "staff.member@example.com",
    );
    expect(normalizeEmailAddress("NILL")).toBeNull();
    expect(resolveResendFromAddress(undefined)).toBe(RESEND_DEFAULT_FROM);
    expect(resolveResendFromAddress("  ")).toBe(RESEND_DEFAULT_FROM);
    expect(resolveResendFromAddress("Ops <ops@resend.dev>")).toBe("Ops <ops@resend.dev>");

    expect(
      evaluateEmailEligibility({
        email: "Ada.Okafor@Example.com",
        participantEmailStatus: "valid",
        activeSuppression: null,
      }),
    ).toEqual({
      eligible: true,
      normalizedEmail: "ada.okafor@example.com",
    });

    expect(
      evaluateEmailEligibility({
        email: "bad-email",
      }),
    ).toMatchObject({
      eligible: false,
      reason: "INVALID_EMAIL",
    });

    expect(
      evaluateEmailEligibility({
        email: "ada@example.com",
        participantEmailStatus: "invalid",
      }),
    ).toMatchObject({
      eligible: false,
      reason: "PARTICIPANT_EMAIL_UNUSABLE",
    });

    expect(
      evaluateEmailEligibility({
        email: "Ada@example.com",
        participantEmailStatus: "valid",
        activeSuppression: {
          normalized_email: "ada@example.com",
          reason: "bounced",
          active: true,
        },
      }),
    ).toMatchObject({
      eligible: false,
      reason: "SUPPRESSED",
      suppressionReason: "bounced",
    });

    const bodies = buildTestEmailBodies({
      subject: "Hello <Team>",
      message: "Line 1\nLine 2\n\nParagraph 2",
    });
    expect(bodies.html).toContain("&lt;Team&gt;");
    expect(bodies.html).toContain("Line 1<br />Line 2");
    expect(bodies.text).toContain("Paragraph 2");
  });

  it("verifies real Svix HMAC signatures via resend.webhooks.verify and maps bounce/complaint events", () => {
    const rawKey = randomBytes(32);
    const webhookSecret = `whsec_${rawKey.toString("base64")}`;
    const nowSec = Math.floor(Date.now() / 1000);
    const svixId = "msg_test_svix_001";
    const payloadObj = {
      type: "email.bounced",
      created_at: "2026-12-05T22:00:00.000Z",
      data: {
        email_id: "re_email_123",
        message_id: "smtp_123",
        from: RESEND_DEFAULT_FROM,
        to: ["BouncedUser@Example.com"],
        subject: "Test Check",
        created_at: "2026-12-05T22:00:00.000Z",
        bounce: {
          type: "Permanent",
          subType: "Suppressed",
          message: "550 5.1.1 user unknown",
        },
      },
    };
    const rawBody = JSON.stringify(payloadObj);
    const signature = signSvixWebhook({
      svixId,
      timestampSec: nowSec,
      rawBody,
      secretKeyBytes: rawKey,
    });

    const headers = new Headers({
      "svix-id": svixId,
      "svix-timestamp": String(nowSec),
      "svix-signature": signature,
    });

    const verified = verifyAndParseResendWebhook({
      rawBody,
      headers: extractSvixHeaders(headers),
      webhookSecret,
    });
    expect(verified.valid).toBe(true);
    if (!verified.valid) {
      throw new Error("Expected valid webhook");
    }
    expect(verified.svixId).toBe(svixId);
    expect(verified.outcome).toMatchObject({
      eventType: "email.bounced",
      providerMessageId: "re_email_123",
      recipientEmail: "bounceduser@example.com",
      nextStatus: "bounced",
      suppressReason: "bounced",
    });
    expect(verified.outcome.note).toContain("550 5.1.1 user unknown");

    // Rejects tampered payload body.
    const tampered = verifyAndParseResendWebhook({
      rawBody: rawBody.replace("re_email_123", "re_email_999"),
      headers: extractSvixHeaders(headers),
      webhookSecret,
    });
    expect(tampered).toEqual({
      valid: false,
      statusCode: 401,
      reason: "Invalid Resend webhook signature.",
    });

    // Rejects missing headers and missing secret cleanly.
    expect(
      verifyAndParseResendWebhook({
        rawBody,
        headers: null,
        webhookSecret,
      }),
    ).toEqual({
      valid: false,
      statusCode: 401,
      reason: "Missing Resend Svix webhook headers.",
    });
    expect(
      verifyAndParseResendWebhook({
        rawBody,
        headers: extractSvixHeaders(headers),
        webhookSecret: "",
      }).valid,
    ).toBe(false);

    const complained = mapResendEventToOutcome({
      type: "email.complained",
      data: {
        email_id: "re_email_456",
        to: ["spam@example.com"],
      },
    });
    expect(complained.suppressReason).toBe("complained");
    expect(complained.nextStatus).toBe("complained");
  });

  it("generates hashed password-reset tokens, validates passwords, and builds clean recovery emails", async () => {
    const pair = await generateResetTokenPair();
    expect(pair.rawToken).toHaveLength(64);
    expect(pair.tokenHash).toHaveLength(64);
    expect(pair.tokenHash).not.toBe(pair.rawToken);
    expect(await hashResetToken(pair.rawToken)).toBe(pair.tokenHash);

    expect(validateResetPassword(" short ")).toMatchObject({
      valid: false,
      error: { code: "PASSWORD_HAS_SURROUNDING_WHITESPACE" },
    });
    expect(validateResetPassword("123456789")).toMatchObject({
      valid: false,
      error: { code: "PASSWORD_TOO_SHORT" },
    });
    expect(validateResetPassword("ValidPass!2026")).toEqual({ valid: true });

    const resetUrl = buildPasswordResetUrl("https://proect-best.vercel.app/", pair.rawToken);
    expect(resetUrl).toBe(
      `https://proect-best.vercel.app/sign-in?reset=${pair.rawToken}`,
    );

    const emailContent = buildPasswordResetEmailContent({
      recipientName: "Augustine <Admin>",
      resetUrl,
    });
    expect(emailContent.subject).toContain("Reset your PROJECT B.E.S.T");
    expect(emailContent.html).toContain("Augustine &lt;Admin&gt;");
    expect(emailContent.html).toContain(resetUrl);
    expect(emailContent.text).toContain(resetUrl);
  });

  it("handles sendViaResend missing keys, API errors, network rejections, and valid Resend responses", async () => {
    expect(
      await sendViaResend({
        apiKey: "   ",
        from: RESEND_DEFAULT_FROM,
        to: "ada@example.com",
        subject: "Test",
        html: "<p>Hello</p>",
        text: "Hello",
      }),
    ).toEqual({
      ok: false,
      errorMessage: "RESEND_API_KEY is not configured.",
    });

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "re_ok_001" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ message: "Sandbox recipient restricted", statusCode: 403 }),
          {
            status: 403,
            headers: { "content-type": "application/json" },
          },
        ),
      )
      .mockRejectedValueOnce(new Error("ECONNRESET"));

    const okResult = await sendViaResend({
      apiKey: "re_test_key_123",
      from: RESEND_DEFAULT_FROM,
      to: "ada@example.com",
      subject: "Subject A",
      html: "<p>Body</p>",
      text: "Body",
      idempotencyKey: "idem-123",
    });
    expect(okResult).toEqual({ ok: true, messageId: "re_ok_001" });
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const errorResult = await sendViaResend({
      apiKey: "re_test_key_123",
      from: RESEND_DEFAULT_FROM,
      to: "other@example.com",
      subject: "Subject B",
      html: "<p>Body</p>",
      text: "Body",
    });
    expect(errorResult.ok).toBe(false);
    if (!errorResult.ok) {
      expect(errorResult.errorMessage).toContain("Sandbox recipient restricted");
    }

    const networkErrorResult = await sendViaResend({
      apiKey: "re_test_key_123",
      from: RESEND_DEFAULT_FROM,
      to: "other@example.com",
      subject: "Subject C",
      html: "<p>Body</p>",
      text: "Body",
    });
    expect(networkErrorResult.ok).toBe(false);
  });

  it("handles sendBatchViaResend chunking, permissive partial errors, and missing keys", async () => {
    expect(await sendBatchViaResend({ apiKey: "re_123", emails: [] })).toEqual([]);
    expect(
      await sendBatchViaResend({
        apiKey: " ",
        emails: [
          {
            from: RESEND_DEFAULT_FROM,
            to: "ada@example.com",
            subject: "Hi",
            html: "<p>Hi</p>",
            text: "Hi",
          },
        ],
      }),
    ).toEqual([{ ok: false, errorMessage: "RESEND_API_KEY is not configured." }]);

    const batchItems = Array.from({ length: 102 }, (_, index) => ({
      from: RESEND_DEFAULT_FROM,
      to: `user${index}@example.com`,
      replyTo: "ops@best.org",
      subject: `Hello ${index}`,
      html: `<p>Hello ${index}</p>`,
      text: `Hello ${index}`,
    }));

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: Array.from({ length: 99 }, (_, i) => ({ id: `re_batch_1_${i}` })),
            errors: [{ index: 1, message: "Invalid recipient domain" }],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [{ id: "re_batch_2_0" }, { id: "re_batch_2_1" }],
            errors: [],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );

    const results = await sendBatchViaResend({
      apiKey: "re_test_key_123",
      emails: batchItems,
      idempotencyPrefix: "campaign:c1:a1",
    });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(results).toHaveLength(102);
    expect(results[0]).toEqual({ ok: true, messageId: "re_batch_1_0" });
    expect(results[1]).toEqual({ ok: false, errorMessage: "Invalid recipient domain" });
    expect(results[2]).toEqual({ ok: true, messageId: "re_batch_1_1" });
    expect(results[100]).toEqual({ ok: true, messageId: "re_batch_2_0" });
    expect(results[101]).toEqual({ ok: true, messageId: "re_batch_2_1" });
  });
});
