import { escapeHtmlText } from "../email/eligibility";
import {
  DEFAULT_EVENT_CONTEXT,
  SUPPORTED_TEMPLATE_VARIABLES,
  type EventContext,
  type SupportedTemplateVariable,
} from "./schemas";

const PLACEHOLDER_REGEX = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;
const ANY_DOUBLE_BRACE_REGEX = /\{\{[^}]*\}\}|\{\{|\}\}/;
const SUPPORTED_VAR_SET = new Set<string>(SUPPORTED_TEMPLATE_VARIABLES);

export interface TemplateParticipantLike {
  first_name?: string;
  full_name?: string;
}

export interface RenderedCampaignMessage {
  subject: string;
  html: string;
  text: string;
  usedVariables: SupportedTemplateVariable[];
}

/**
 * Extracts all `{{token}}` names referenced across template strings.
 */
export function extractTemplateVariables(text: string): string[] {
  const found = new Set<string>();
  for (const match of text.matchAll(PLACEHOLDER_REGEX)) {
    const token = match[1];
    if (token) {
      found.add(token);
    }
  }
  return [...found];
}

/**
 * Finds unknown `{{token}}` placeholders or malformed brace syntax so admins cannot save
 * or dispatch emails that would send unresolved template tokens.
 */
export function findUnsupportedVariables(parts: {
  subject: string;
  htmlBody: string;
  textBody?: string;
}): string[] {
  const unsupported = new Set<string>();
  const combined = [parts.subject, parts.htmlBody, parts.textBody ?? ""];

  for (const segment of combined) {
    for (const token of extractTemplateVariables(segment)) {
      if (!SUPPORTED_VAR_SET.has(token)) {
        unsupported.add(token);
      }
    }
    const withoutKnown = segment.replace(PLACEHOLDER_REGEX, (full, name: string) =>
      SUPPORTED_VAR_SET.has(name) ? "" : full,
    );
    if (ANY_DOUBLE_BRACE_REGEX.test(withoutKnown) && unsupported.size === 0) {
      unsupported.add("malformed_placeholder");
    }
  }

  return [...unsupported];
}

/**
 * Generates clean plain text from basic HTML email markup when no explicit text body is supplied.
 */
export function htmlToPlainText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h1|h2|h3|h4|li|tr)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, "")
    .replaceAll("&nbsp;", " ")
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function buildVariableValues(
  participant: TemplateParticipantLike,
  eventContext?: Partial<EventContext>,
): Record<SupportedTemplateVariable, string> {
  const fullName = participant.full_name?.trim() || "Guest";
  const firstFromFull = fullName.split(/\s+/)[0] || "Guest";
  const firstName = participant.first_name?.trim() || firstFromFull;

  return {
    first_name: firstName,
    full_name: fullName,
    event_name: eventContext?.event_name?.trim() || DEFAULT_EVENT_CONTEXT.event_name,
    event_date: eventContext?.event_date?.trim() || DEFAULT_EVENT_CONTEXT.event_date,
    event_venue: eventContext?.event_venue?.trim() || DEFAULT_EVENT_CONTEXT.event_venue,
  };
}

function replaceVariables(
  source: string,
  values: Record<SupportedTemplateVariable, string>,
  escapeForHtml: boolean,
): string {
  return source.replace(PLACEHOLDER_REGEX, (full, name: string) => {
    if (!SUPPORTED_VAR_SET.has(name)) {
      return full;
    }
    const rawValue = values[name as SupportedTemplateVariable];
    return escapeForHtml ? escapeHtmlText(rawValue) : rawValue;
  });
}

/**
 * Renders campaign subject, HTML, and plain text with safe fallbacks and enforces
 * the invariant that zero unresolved `{{...}}` tokens ever reach Resend.
 */
export function renderCampaignMessage(
  template: {
    subject: string;
    htmlBody: string;
    textBody?: string;
  },
  participant: TemplateParticipantLike,
  eventContext?: Partial<EventContext>,
): RenderedCampaignMessage {
  const unsupported = findUnsupportedVariables(template);
  if (unsupported.length > 0) {
    throw new Error(
      `Unsupported or malformed template variable(s): ${unsupported.join(", ")}.`,
    );
  }

  const values = buildVariableValues(participant, eventContext);
  const used = new Set<SupportedTemplateVariable>();
  for (const segment of [template.subject, template.htmlBody, template.textBody ?? ""]) {
    for (const token of extractTemplateVariables(segment)) {
      if (SUPPORTED_VAR_SET.has(token)) {
        used.add(token as SupportedTemplateVariable);
      }
    }
  }

  const renderedSubject = replaceVariables(template.subject.trim(), values, false);
  const renderedHtml = replaceVariables(template.htmlBody.trim(), values, true);
  const rawTextSource = template.textBody?.trim()
    ? template.textBody.trim()
    : htmlToPlainText(renderedHtml);
  const renderedText = replaceVariables(rawTextSource, values, false) || renderedSubject;

  if (
    ANY_DOUBLE_BRACE_REGEX.test(renderedSubject) ||
    ANY_DOUBLE_BRACE_REGEX.test(renderedHtml) ||
    ANY_DOUBLE_BRACE_REGEX.test(renderedText)
  ) {
    throw new Error("Rendered email still contains unresolved template tokens.");
  }

  return {
    subject: renderedSubject,
    html: renderedHtml,
    text: renderedText,
    usedVariables: [...used],
  };
}
