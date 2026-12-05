import { z } from "zod";

export const SUPPORTED_TEMPLATE_VARIABLES = [
  "first_name",
  "full_name",
  "event_name",
  "event_date",
  "event_venue",
] as const;

export type SupportedTemplateVariable = (typeof SUPPORTED_TEMPLATE_VARIABLES)[number];

export const DEFAULT_EVENT_CONTEXT = {
  event_name: "PROJECT B.E.S.T",
  event_date: "Upcoming Event",
  event_venue: "Event Venue",
} as const;

export const AudienceOriginSchema = z.enum(["all", "sheet", "walk_in"]);

export const AudienceFilterSchema = z.object({
  origin: AudienceOriginSchema.default("all"),
  registration_source: z.string().trim().max(120).optional().default(""),
  team_department: z.string().trim().max(120).optional().default(""),
  referrer: z.string().trim().max(120).optional().default(""),
  only_consented: z.boolean().optional().default(false),
});

export type AudienceFilter = z.input<typeof AudienceFilterSchema>;
export type NormalizedAudienceFilter = z.output<typeof AudienceFilterSchema>;

export const EventContextSchema = z.object({
  event_name: z.string().trim().min(1, "Event name is required.").max(120),
  event_date: z.string().trim().min(1, "Event date is required.").max(120),
  event_venue: z.string().trim().min(1, "Event venue is required.").max(180),
});

export type EventContext = z.infer<typeof EventContextSchema>;

export const CampaignStatusSchema = z.enum([
  "draft",
  "sending",
  "completed",
  "partial",
  "failed",
]);
export type CampaignStatus = z.infer<typeof CampaignStatusSchema>;

export const TemplateInputSchema = z.object({
  templateId: z.string().min(1).optional(),
  name: z.string().trim().min(1, "Template name is required.").max(120),
  subject: z.string().trim().min(1, "Template subject is required.").max(200),
  html_body: z.string().trim().min(1, "Template HTML body is required.").max(100_000),
  text_body: z.string().trim().max(50_000).optional(),
});

export type TemplateInput = z.infer<typeof TemplateInputSchema>;

const OptionalReplyToSchema = z
  .string()
  .trim()
  .max(320)
  .optional()
  .refine(
    (val) => !val || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val),
    "Reply-To must be a valid email address.",
  );

export const CampaignInputSchema = z.object({
  campaignId: z.string().min(1).optional(),
  name: z.string().trim().min(1, "Campaign name is required.").max(120),
  subject: z.string().trim().min(1, "Campaign subject is required.").max(200),
  reply_to: OptionalReplyToSchema,
  template_id: z.string().min(1).optional(),
  html_body: z.string().trim().min(1, "Campaign HTML body is required.").max(100_000),
  text_body: z.string().trim().max(50_000).optional(),
  audience_filter: AudienceFilterSchema.default({
    origin: "all",
    registration_source: "",
    team_department: "",
    referrer: "",
    only_consented: false,
  }),
  event_context: EventContextSchema.default(DEFAULT_EVENT_CONTEXT),
});

export type CampaignInput = z.input<typeof CampaignInputSchema>;
export type NormalizedCampaignInput = z.output<typeof CampaignInputSchema>;

export const CampaignTestSendSchema = z.object({
  to: z.string().trim().min(3, "Test recipient email is required.").max(320),
  subject: z.string().trim().min(1, "Subject is required.").max(200),
  reply_to: OptionalReplyToSchema,
  html_body: z.string().trim().min(1, "HTML body is required.").max(100_000),
  text_body: z.string().trim().max(50_000).optional(),
  event_context: EventContextSchema.default(DEFAULT_EVENT_CONTEXT),
  sample_first_name: z.string().trim().max(120).optional(),
  sample_full_name: z.string().trim().max(120).optional(),
});

export type RecipientOutcomeStatus =
  | "queued"
  | "sent"
  | "delivered"
  | "delivery_delayed"
  | "bounced"
  | "complained"
  | "blocked_suppressed"
  | "failed";

export function computeCampaignOutcomeSummary(
  statuses: ReadonlyArray<RecipientOutcomeStatus>,
): {
  sent_count: number;
  delivered_count: number;
  bounced_count: number;
  failed_count: number;
  campaign_status: "completed" | "partial" | "failed";
} {
  let sent = 0;
  let delivered = 0;
  let bounced = 0;
  let failed = 0;

  for (const status of statuses) {
    if (status === "sent" || status === "delivery_delayed") {
      sent += 1;
    } else if (status === "delivered") {
      sent += 1;
      delivered += 1;
    } else if (status === "bounced" || status === "complained") {
      sent += 1;
      bounced += 1;
    } else if (status === "failed" || status === "blocked_suppressed") {
      failed += 1;
    }
  }

  let campaignStatus: "completed" | "partial" | "failed" = "completed";
  if (failed > 0 && sent > 0) {
    campaignStatus = "partial";
  } else if (failed > 0 && sent === 0) {
    campaignStatus = "failed";
  }

  return {
    sent_count: sent,
    delivered_count: delivered,
    bounced_count: bounced,
    failed_count: failed,
    campaign_status: campaignStatus,
  };
}
