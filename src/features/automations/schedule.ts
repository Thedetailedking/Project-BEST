import { isValidIanaTimezone, type AutomationTriggerType } from "./schemas";

const RETRY_BACKOFF_MS = [60_000, 300_000, 900_000] as const;

export function isRegistrationTrigger(triggerType: AutomationTriggerType): boolean {
  return (
    triggerType === "registration_welcome" ||
    triggerType === "registration_confirmation"
  );
}

export function isEventScheduleTrigger(triggerType: AutomationTriggerType): boolean {
  return (
    triggerType === "pre_event_reminder" ||
    triggerType === "post_event_thank_you"
  );
}

export function getAutomationOccurrenceKey(
  triggerType: AutomationTriggerType,
): "registration" | "event_schedule" {
  return isRegistrationTrigger(triggerType) ? "registration" : "event_schedule";
}

/**
 * Deterministic idempotency key preventing duplicate automation sends per participant
 * and trigger occurrence across sync retries, cron sweeps, and event-date edits.
 */
export function buildAutomationIdempotencyKey(params: {
  automationId: string;
  participantId: string;
  triggerType: AutomationTriggerType;
}): string {
  const occurrence = getAutomationOccurrenceKey(params.triggerType);
  return `auto:${params.automationId}:${params.participantId}:${occurrence}`;
}

export function computeScheduledForMs(params: {
  triggerType: AutomationTriggerType;
  offsetMinutes: number;
  registeredAtMs: number;
  eventStartAtMs?: number | null;
}): number | null {
  if (isRegistrationTrigger(params.triggerType)) {
    return params.registeredAtMs + Math.max(0, params.offsetMinutes) * 60_000;
  }
  if (params.eventStartAtMs === undefined || params.eventStartAtMs === null) {
    return null;
  }
  return params.eventStartAtMs + params.offsetMinutes * 60_000;
}

export function computeRetryDelayMs(attemptsSoFar: number): number {
  const idx = Math.min(Math.max(attemptsSoFar - 1, 0), RETRY_BACKOFF_MS.length - 1);
  return RETRY_BACKOFF_MS[idx] ?? 900_000;
}

export function formatEventDateInTimezone(epochMs: number, timeZone: string): string {
  const safeZone = isValidIanaTimezone(timeZone) ? timeZone : "UTC";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: safeZone,
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(epochMs));
}

export function formatOffsetLabel(
  triggerType: AutomationTriggerType,
  offsetMinutes: number,
): string {
  const absMins = Math.abs(offsetMinutes);
  const duration =
    absMins === 0
      ? "0m"
      : absMins % 1440 === 0
        ? `${absMins / 1440}d`
        : absMins % 60 === 0
          ? `${absMins / 60}h`
          : `${absMins}m`;

  if (isRegistrationTrigger(triggerType)) {
    return offsetMinutes === 0
      ? "Immediate on registration"
      : `${duration} after registration`;
  }
  if (triggerType === "pre_event_reminder") {
    return offsetMinutes === 0 ? "At event start" : `${duration} before event`;
  }
  return offsetMinutes === 0 ? "At event start" : `${duration} after event start`;
}
