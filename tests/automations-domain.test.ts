import { describe, expect, it } from "vitest";
import {
  AutomationInputSchema,
  EventSettingsInputSchema,
  isValidIanaTimezone,
} from "../src/features/automations/schemas";
import {
  buildAutomationIdempotencyKey,
  computeRetryDelayMs,
  computeScheduledForMs,
  formatEventDateInTimezone,
  formatOffsetLabel,
  getAutomationOccurrenceKey,
} from "../src/features/automations/schedule";

describe("Phase 6 automation schemas, timezone validation, and schedule math", () => {
  it("validates event settings, IANA timezones, and trigger-specific offset signs", () => {
    expect(isValidIanaTimezone("Africa/Lagos")).toBe(true);
    expect(isValidIanaTimezone("UTC")).toBe(true);
    expect(isValidIanaTimezone("Mars/Olympus")).toBe(false);
    expect(isValidIanaTimezone(" ")).toBe(false);

    expect(
      EventSettingsInputSchema.safeParse({
        event_name: "PROJECT B.E.S.T Summit",
        event_start_at: Date.UTC(2026, 11, 12, 9, 0, 0),
        event_timezone: "Africa/Lagos",
        event_venue: "Main Auditorium",
      }).success,
    ).toBe(true);

    expect(
      EventSettingsInputSchema.safeParse({
        event_name: "Summit",
        event_start_at: Date.UTC(2026, 11, 12, 9, 0, 0),
        event_timezone: "Invalid/Zone",
        event_venue: "Main Hall",
      }).success,
    ).toBe(false);

    expect(
      AutomationInputSchema.safeParse({
        name: "Welcome Flow",
        trigger_type: "registration_welcome",
        offset_minutes: 0,
        template_id: "tpl_1",
      }).success,
    ).toBe(true);

    expect(
      AutomationInputSchema.safeParse({
        name: "Invalid Negative Delay",
        trigger_type: "registration_welcome",
        offset_minutes: -10,
        template_id: "tpl_1",
      }).success,
    ).toBe(false);

    expect(
      AutomationInputSchema.safeParse({
        name: "Invalid Positive Reminder",
        trigger_type: "pre_event_reminder",
        offset_minutes: 60,
        template_id: "tpl_1",
      }).success,
    ).toBe(false);

    expect(
      AutomationInputSchema.safeParse({
        name: "24h Reminder",
        trigger_type: "pre_event_reminder",
        offset_minutes: -1440,
        template_id: "tpl_1",
      }).success,
    ).toBe(true);
  });

  it("computes deterministic idempotency keys, schedules, timezone labels, and backoff delays", () => {
    expect(getAutomationOccurrenceKey("registration_welcome")).toBe("registration");
    expect(getAutomationOccurrenceKey("pre_event_reminder")).toBe("event_schedule");

    expect(
      buildAutomationIdempotencyKey({
        automationId: "auto_1",
        participantId: "part_2",
        triggerType: "registration_confirmation",
      }),
    ).toBe("auto:auto_1:part_2:registration");

    const regAt = 1_765_000_000_000;
    expect(
      computeScheduledForMs({
        triggerType: "registration_welcome",
        offsetMinutes: 15,
        registeredAtMs: regAt,
      }),
    ).toBe(regAt + 15 * 60_000);

    const eventStart = Date.UTC(2026, 11, 12, 9, 0, 0);
    expect(
      computeScheduledForMs({
        triggerType: "pre_event_reminder",
        offsetMinutes: -1440,
        registeredAtMs: regAt,
        eventStartAtMs: null,
      }),
    ).toBeNull();

    expect(
      computeScheduledForMs({
        triggerType: "pre_event_reminder",
        offsetMinutes: -1440,
        registeredAtMs: regAt,
        eventStartAtMs: eventStart,
      }),
    ).toBe(eventStart - 24 * 60 * 60_000);

    expect(
      computeScheduledForMs({
        triggerType: "post_event_thank_you",
        offsetMinutes: 120,
        registeredAtMs: regAt,
        eventStartAtMs: eventStart,
      }),
    ).toBe(eventStart + 120 * 60_000);

    expect(computeRetryDelayMs(1)).toBe(60_000);
    expect(computeRetryDelayMs(2)).toBe(300_000);
    expect(computeRetryDelayMs(3)).toBe(900_000);
    expect(computeRetryDelayMs(10)).toBe(900_000);

    const formatted = formatEventDateInTimezone(eventStart, "Africa/Lagos");
    expect(formatted).toContain("Dec 12, 2026");

    expect(formatOffsetLabel("registration_welcome", 0)).toBe(
      "Immediate on registration",
    );
    expect(formatOffsetLabel("pre_event_reminder", -1440)).toBe("1d before event");
    expect(formatOffsetLabel("post_event_thank_you", 180)).toBe("3h after event start");
  });
});
