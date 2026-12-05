import { z } from "zod";
import { AudienceFilterSchema } from "../campaigns/schemas";

export const AUTOMATION_TRIGGER_TYPES = [
  "registration_welcome",
  "registration_confirmation",
  "pre_event_reminder",
  "post_event_thank_you",
] as const;

export const AutomationTriggerSchema = z.enum(AUTOMATION_TRIGGER_TYPES);
export type AutomationTriggerType = z.infer<typeof AutomationTriggerSchema>;

export const AutomationExecutionStatusSchema = z.enum([
  "pending",
  "processing",
  "sent",
  "delivered",
  "delivery_delayed",
  "bounced",
  "complained",
  "blocked_suppressed",
  "failed",
  "cancelled",
]);
export type AutomationExecutionStatus = z.infer<typeof AutomationExecutionStatusSchema>;

export function isValidIanaTimezone(timeZone: string): boolean {
  const trimmed = timeZone.trim();
  if (trimmed.length === 0) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: trimmed }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

export const EventSettingsInputSchema = z.object({
  event_name: z.string().trim().min(1, "Event name is required.").max(120),
  event_start_at: z.number().finite().positive("Valid event date & time is required."),
  event_timezone: z
    .string()
    .trim()
    .min(1, "Event timezone is required.")
    .refine(isValidIanaTimezone, "Enter a valid IANA timezone (e.g. Africa/Lagos)."),
  event_venue: z.string().trim().min(1, "Event venue is required.").max(180),
});

export type EventSettingsInput = z.infer<typeof EventSettingsInputSchema>;

const OptionalReplyToSchema = z
  .string()
  .trim()
  .max(320)
  .optional()
  .refine(
    (val) => !val || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val),
    "Reply-To must be a valid email address.",
  );

export const AutomationInputSchema = z
  .object({
    automationId: z.string().min(1).optional(),
    name: z.string().trim().min(1, "Automation name is required.").max(120),
    trigger_type: AutomationTriggerSchema,
    offset_minutes: z
      .number()
      .int("Offset must be a whole number of minutes.")
      .min(-43_200, "Offset cannot be earlier than 30 days before event.")
      .max(43_200, "Offset cannot exceed 30 days."),
    template_id: z.string().min(1, "Select an email template."),
    reply_to: OptionalReplyToSchema,
    audience_filter: AudienceFilterSchema.default({
      origin: "all",
      registration_source: "",
      team_department: "",
      referrer: "",
      only_consented: false,
    }),
    active: z.boolean().default(true),
    max_attempts: z.number().int().min(1).max(5).default(3),
  })
  .superRefine((data, ctx) => {
    if (
      (data.trigger_type === "registration_welcome" ||
        data.trigger_type === "registration_confirmation" ||
        data.trigger_type === "post_event_thank_you") &&
      data.offset_minutes < 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["offset_minutes"],
        message: "Delay minutes must be 0 or greater for this trigger.",
      });
    }
    if (data.trigger_type === "pre_event_reminder" && data.offset_minutes > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["offset_minutes"],
        message: "Pre-event reminder offset must be 0 or negative (minutes before event).",
      });
    }
  });

export type AutomationInput = z.input<typeof AutomationInputSchema>;
export type NormalizedAutomationInput = z.output<typeof AutomationInputSchema>;
