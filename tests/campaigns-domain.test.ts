import { describe, expect, it } from "vitest";
import {
  resolveCampaignAudience,
  type AudienceParticipantLike,
} from "../src/features/campaigns/audience";
import {
  CampaignInputSchema,
  TemplateInputSchema,
} from "../src/features/campaigns/schemas";
import {
  findUnsupportedVariables,
  htmlToPlainText,
  renderCampaignMessage,
} from "../src/features/campaigns/template";

const SAMPLE_PARTICIPANTS: AudienceParticipantLike[] = [
  {
    _id: "p1",
    full_name: "Ada Okafor",
    first_name: "Ada",
    email: "Ada.Okafor@Example.com",
    normalized_email: "ada.okafor@example.com",
    email_status: "valid",
    origin: "sheet",
    registration_source: "Eventbrite",
    team_department: "Engineering",
    referrer: "Chidi",
    consent_marketing: true,
  },
  {
    _id: "p2",
    full_name: "Duplicate Ada",
    email: "ada.okafor@example.com",
    normalized_email: "ada.okafor@example.com",
    email_status: "valid",
    origin: "sheet",
    registration_source: "Eventbrite",
    team_department: "Engineering",
    referrer: "Chidi",
  },
  {
    _id: "p3",
    full_name: "Suppressed User",
    email: "bounced@example.com",
    normalized_email: "bounced@example.com",
    email_status: "valid",
    origin: "sheet",
    registration_source: "Eventbrite",
    team_department: "Engineering",
  },
  {
    _id: "p4",
    full_name: "Invalid Email User",
    email: "NILL",
    email_status: "invalid",
    origin: "sheet",
    registration_source: "Eventbrite",
    team_department: "Engineering",
  },
  {
    _id: "p5",
    full_name: "Opted Out User",
    email: "optout@example.com",
    normalized_email: "optout@example.com",
    email_status: "valid",
    origin: "sheet",
    registration_source: "Eventbrite",
    team_department: "Engineering",
    consent_marketing: false,
  },
  {
    _id: "p6",
    full_name: "Walk-in Zainab",
    email: "zainab@example.com",
    normalized_email: "zainab@example.com",
    email_status: "valid",
    origin: "walk_in",
    registration_source: "Desk",
    team_department: "Operations",
  },
];

describe("Phase 5 campaign templates, variables, and audience resolution", () => {
  it("validates schemas, detects unsupported placeholders, and renders messages with safe fallbacks", () => {
    expect(
      TemplateInputSchema.safeParse({
        name: "Welcome Template",
        subject: "Welcome to {{event_name}}, {{first_name}}",
        html_body: "<p>Hello {{full_name}}</p>",
      }).success,
    ).toBe(true);

    expect(
      CampaignInputSchema.safeParse({
        name: "Bad Reply To",
        subject: "Hello",
        reply_to: "not-an-email",
        html_body: "<p>Body</p>",
      }).success,
    ).toBe(false);

    expect(
      findUnsupportedVariables({
        subject: "Hi {{first_name}}",
        htmlBody: "<p>{{unknown_token}}</p>",
      }),
    ).toEqual(["unknown_token"]);

    expect(
      findUnsupportedVariables({
        subject: "Hi {{first_name}",
        htmlBody: "<p>Body</p>",
      }),
    ).toEqual(["malformed_placeholder"]);

    expect(() =>
      renderCampaignMessage(
        {
          subject: "Hello {{secret_field}}",
          htmlBody: "<p>Test</p>",
        },
        { full_name: "Ada" },
      ),
    ).toThrow(/Unsupported or malformed/);

    const rendered = renderCampaignMessage(
      {
        subject: "{{event_name}} update for {{first_name}}",
        htmlBody:
          '<p>Hi {{full_name}},</p><p>Join us on {{event_date}} at {{event_venue}}.</p>',
      },
      { full_name: "Chidi <Admin> Mensah" },
      { event_name: "B.E.S.T Summit", event_date: "Dec 12", event_venue: "Main Hall" },
    );

    expect(rendered.subject).toBe("B.E.S.T Summit update for Chidi");
    expect(rendered.html).toContain("Chidi &lt;Admin&gt; Mensah");
    expect(rendered.html).toContain("Main Hall");
    expect(rendered.text).toContain("Hi Chidi <Admin> Mensah,");
    expect(rendered.usedVariables).toEqual([
      "event_name",
      "first_name",
      "full_name",
      "event_date",
      "event_venue",
    ]);

    expect(htmlToPlainText("<h1>Title</h1><p>Line 1<br />Line 2</p>")).toBe(
      "Title\nLine 1\nLine 2",
    );
  });

  it("resolves eligible deduplicated recipients and accurate exclusion counts", () => {
    const suppressions = [
      {
        normalized_email: "bounced@example.com",
        reason: "bounced" as const,
        active: true,
      },
      {
        normalized_email: "zainab@example.com",
        reason: "manual" as const,
        active: false,
      },
    ];

    const sheetOnly = resolveCampaignAudience(SAMPLE_PARTICIPANTS, suppressions, {
      origin: "sheet",
      registration_source: "Eventbrite",
      team_department: "Engineering",
      referrer: "Chidi",
    });

    expect(sheetOnly.matchedCount).toBe(2);
    expect(sheetOnly.eligibleCount).toBe(1);
    expect(sheetOnly.eligibleRecipients[0]?.normalizedEmail).toBe(
      "ada.okafor@example.com",
    );
    expect(sheetOnly.excluded).toEqual({
      invalid_or_missing: 0,
      suppressed: 0,
      duplicate_in_campaign: 1,
      unconsented: 0,
    });

    const allParticipants = resolveCampaignAudience(SAMPLE_PARTICIPANTS, suppressions, {
      origin: "all",
      only_consented: false,
    });
    expect(allParticipants.matchedCount).toBe(6);
    expect(allParticipants.eligibleCount).toBe(2);
    expect(allParticipants.eligibleRecipients.map((r) => r.normalizedEmail)).toEqual([
      "ada.okafor@example.com",
      "zainab@example.com",
    ]);
    expect(allParticipants.excluded).toEqual({
      invalid_or_missing: 1,
      suppressed: 1,
      duplicate_in_campaign: 1,
      unconsented: 1,
    });

    const consentedOnly = resolveCampaignAudience(SAMPLE_PARTICIPANTS, suppressions, {
      origin: "all",
      only_consented: true,
    });
    expect(consentedOnly.eligibleCount).toBe(1);
    expect(consentedOnly.excluded.unconsented).toBe(5);
  });
});
