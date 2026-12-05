# B.E.S.T Event Hub — Verbatim Source Specification & Locked Decisions

> **Selective Reference Archive — Do NOT Load on Every Routine Turn**
>
> This file preserves the user's exact original specification, confirmed discovery choices, and subsequent refinements verbatim so fine-grained details (exact copy, pricing, form fields, acceptance tables, and edge cases) are never lost to summarization.
> - **When to read:** Consult the relevant section(s) selectively when `/architect` drafts a new phase or feature blueprint in `context/blueprints/`, when `/review` audits milestone requirement completeness, or when resolving an ambiguity not spelled out in `context/project-overview.md`.
> - **Authority rule:** Where later user instructions, approved blueprints, `context/*` architecture rules, or the **Locked Discovery Decisions / Refinements** below conflict with the raw original specification text, the newer locked decision wins.

---

## 1. Locked Discovery Decisions (Override Conflicting Original Spec Text)
1. **Authentication** — Which authentication service should power user sign‑in and role enforcement?
   - **Chosen:** Convex Auth **[Custom Override]**
   - **Explicitly Rejected (Do Not Use):** Auth0 | Clerk | Supabase Auth
2. **Email Sender Domain** — How will you verify the sender address for Resend emails?
   - **Chosen:** Resend default shared domain
   - **Explicitly Rejected (Do Not Use):** Custom domain with DNS | Sub‑domain (e.g., mail.event.org)
3. **Automation Scheduling** — Which system will run timed email automations and retries?
   - **Chosen:** Convex scheduled functions
   - **Explicitly Rejected (Do Not Use):** Cloudflare Workers Cron Triggers | Temporal.io (managed)
4. **Template & Log Storage** — Where will you store email templates, logs, and any uploads?
   - **Chosen:** Convex built‑in storage
   - **Explicitly Rejected (Do Not Use):** Cloudflare R2 | AWS S3
5. **Auth Provider** — Which user‑sign‑in provider should Convex Auth use?
   - **Chosen:** Email & Password
   - **Explicitly Rejected (Do Not Use):** Google OAuth | Magic Link
6. **Walk‑in Write‑back** — Should app‑created walk‑in records be written back to the Google Sheet?
   - **Chosen:** yes Sync back to Google Sheet and Convex **[Custom Override]**
   - **Explicitly Rejected (Do Not Use):** Convex‑Only | Sync Back to Sheets

## 2. Original Verbatim Specification

# Product Requirements Document (PRD)
## Project B.E.S.T — Event Registration, Email Automation & Attendance Management Hub

**Status:** Draft for product and engineering planning | **Version:** 1.1 | **Date:** 5 December 2026

## 1. Product Overview

Project B.E.S.T is a lightweight internal application for a small physical-event team, covering participant/referral management, email campaigns and automations, team access, and attendance.

Registrations continue through the existing process into Google Sheets. Apps Script syncs them to Convex, which powers the application. This is an operations hub, not a general CRM, marketing platform, registration builder, or complex event suite.

**Principles:** preserve the existing process; Sheets is the initial registration source of truth and Convex the operational store; separate campaigns from automations; enforce backend permissions; make sync, email, and check-in reliable/auditable; avoid unnecessary features.

## 2. Goals and Scope

### MVP goals
1. Sync existing/new/changed Sheet registrations through Apps Script.
2. Provide registration statistics, searchable participant records, filters, and details.
3. Support role-based team access.
4. Send Resend campaigns with reusable templates/personalization.
5. Configure registration- and event-date-based automations.
6. Provide event check-in, prevent duplicates, and record staff/time.
7. Support walk-ins subject to policy.
8. Log sync, email, automation, attendance, and sensitive admin activity; protect participant data, credentials, and preferences.

### Non-goals
No full CRM; general-purpose marketing platform; advanced segmentation/attribution; drag-and-drop email designer; complex branching workflow builder; AI email generation; custom email infrastructure; website or registration-form builder; QR-code tickets; or multiple event workspaces for MVP.

## 3. Users, Roles and Permissions

**Super Admin:** full workspace control—dashboard/participants; campaigns; automations; reports; team/roles; event settings/integrations; sync logs/manual sync; permitted exports.

**Admin:** day-to-day dashboard/participant management, campaigns, basic automations, attendance/activity, and exports if permitted. No automatic access to ownership controls or protected credentials.

**Check-in Staff:** restricted check-in; search name/email/phone; view minimum identity details; mark attendance/view existing status; add walk-ins if enabled. No campaigns, automation configuration, team/integration settings, broad analytics, or unrestricted exports.

**Authorization:** enforce permissions in backend functions, not just navigation; block direct protected calls. Use individual accounts for attribution; disable access when accounts are disabled; audit sensitive actions. Exact Admin/Super Admin boundaries and shared versus individual check-in accounts remain open.

## 4. Product Modules

### 4.1 Dashboard
Show registrations and trends; valid/missing/invalid email counts; email outcome indicators where available; active automations; recent registrations/campaigns; Sheet sync status/last success; and attendance (registered, checked in, not checked in, walk-ins, percentage). Use Convex summaries, not full Sheet reads per page load; never label stale data as live.

### 4.2 Registrations and Participants
Provide searchable, paginated participant table/details. Search name/email/phone; filter by date, referrer/referral source, registration source, team/department, email eligibility, and other actual Sheet fields. Show registration/attendance details, data-quality/possible-duplicate indicators, and permission-controlled exports; preserve source fields.

Candidate fields, pending inspection of the actual Sheet: participant/source IDs; names; email/phone; registration time; referrer/source; registration source; team/department; status; attendance/check-in; consent/preferences where collected; Sheet mapping; walk-in flag; timestamps. Do not assume all fields exist; derive final schema, mapping, and filters from the real event sheet.

Treat `NIL`/`NILL` as invalid email values; validate formats; handle missing contact/name fields; detect possible duplicates but never merge solely on shared email/phone; preserve source values for reconciliation.

### 4.3 Manual Email Campaigns
Campaigns are manually initiated (announcements, general/welcome information, venue details, reminders, final instructions, thank-you messages), not automations.

**Flow:** create name/subject → select eligible or filtered audience → compose/select template → preview → test → review eligible count/exclusions → explicitly confirm → backend sends through Resend → history/outcomes.

Store campaign name, subject, sender display name/verified address/reply-to, audience criteria, content/template, status, creator, timestamps/schedule, and available recipient/sent/delivered/bounced/failed counts. Filters use actual Sheet fields. Exclude invalid, suppressed, duplicate-in-campaign, and appropriately unsubscribed recipients. Support first/full name, event name/date, and venue variables with safe fallbacks; never send unresolved tokens.

**Safeguards:** server-side only; never expose Resend key; test sends and explicit bulk confirmation; deduplicate; respect provider limits; record per-recipient attempts/outcomes; safely retry transient failures without resending success; do not retry permanent failures indefinitely; prevent accidental repeat submission.

### 4.4 Templates
Reusable name, subject, body, supported variables, creator, and timestamps. A practical reliable HTML email editor is enough; no drag-and-drop designer.

### 4.5 Automations
System-initiated, trigger/schedule-based messages, distinct from campaigns. Initial flows: welcome for new eligible registration; confirmation after successful registration; configured pre-event reminder/final reminder; configured post-event thank-you.

Each automation has name, trigger/configuration, template, delay/schedule, active state, creator/updater, and execution history.

Registration automations run only for valid new-registration events. Re-sync must not resend. Reminders use configured event date/time/timezone; date changes must be handled safely. Disabled automations create no jobs; completed executions do not repeat; failures are visible/retryable.

Use idempotency key from participant + automation + trigger/occurrence; check completed/in-progress executions before enqueueing. Record trigger, participant, status, attempts, errors, timestamps, and provider ID.

### 4.6 Attendance and Check-in
Dedicated phone/tablet/desktop module. Staff searches name/email/phone, reviews matches, confirms identity, and selects “Mark as Attended.” Show success only after backend save. If already checked in, show status/time and staff identity where permitted; do not create a second ordinary check-in. Authorized users can correct/reverse records.

Record participant/event reference, timestamp, staff ID, method, walk-in flag, and correction metadata. Prevent duplicate and concurrent check-ins.

**Walk-ins:** provide “Add Walk-in” if enabled; capture full name, optional email/phone, required fields, walk-in flag, time, and staff creator. Check possible matches before creating. Count walk-ins in attendance and distinguish them from prior registrations.

**Sheet write-back:** define policy for app-created walk-ins. If approved/reliable, create in Convex, queue Apps Script write-back, log outcome, retry safely, and prevent duplicate rows. Otherwise retain a clearly identified app-originated record and define reconciliation. Policy remains open.

Report registered, checked in, not checked in, walk-ins, percentage, and searchable records. Support concurrent staff and clearly report connectivity/save failures. Offline check-in is not assumed; confirm venue connectivity. QR check-in is not an MVP requirement.

### 4.7 Team and Settings
Super Admins invite users, view members, assign/change roles within authority, disable/revoke accounts, and view account/invitation status. MVP is one shared event workspace, not a complex organization hierarchy.

Settings: event name/date/time/timezone/venue; sender display name/address/reply-to; Sheet status/last sync; Resend status; team access; communication/unsubscribe configuration. Keep secrets server-side, never in frontend or Sheet cells.

## 5. Google Sheets Integration

**Decision:** use Google Apps Script attached to/authorized for the existing Sheet. No separate Google Cloud Console service-account setup is required for the initial Sheets integration.

**Flow:** Sheet change → time-driven Apps Script → read/detect changes → authenticated app endpoint → validate/normalize → Convex upsert → sync log → dashboard. Target about 1–2 minutes where practical; this is near-live, not guaranteed real-time (trigger schedules, quotas, execution, retries, and backend availability affect latency). Show last successful sync.

Ordinary edit triggers are insufficient as baseline because external programmatic updates may not fire them. Add form-submit trigger only if the actual registration method supports it; scheduled reconciliation remains baseline.

Initial import maps headers, validates/preserves data, identifies invalid emails/possible duplicates, and reports created/updated/skipped/failed counts. Incremental sync uses stable source participant ID where available; otherwise reliable row mapping plus version/content comparison, modified field, or checksum. Never rely only on row numbers.

Authenticate Apps Script using a high-entropy shared secret or server-verifiable method, stored in Apps Script properties and backend environment—not frontend. Validate payload and expected Sheet/workspace; reject unauthorized requests; normalize, limit, and make operations idempotent. Log start/end, counts, status/errors, trigger, and manual initiator. Retry transient errors safely, surface repeated failures to admins, and provide manual sync.

Sheets is initial source of truth for registrations from the existing process; Convex is the operational database. Do not silently overwrite newer/conflicting data. Identify app-originated walk-ins. Walk-in write-back and conflict resolution remain open.

## 6. Email Delivery: Resend

Use Resend through server-side functions; the app manages campaigns/templates/recipients/automations, Resend delivers. Participants need not be manually registered as Resend contacts before the backend submits eligible addresses, subject to account/sender policies.

Resend restricted testing mode is not suitable for production campaigns to arbitrary attendees. Having recipients in Convex does not bypass sender verification.

**Production decision:** organizers should use/obtain a domain they control and configure an authenticated sender (e.g. `hello@eventname.org`). Display name is configurable separately, but sender identity must be authorized/verified. Configure required DNS records (SPF, DKIM, DMARC as appropriate). A website/hosting is not required merely to use a domain for authenticated email. Domain ownership and sender verification are launch prerequisites unless an approved alternative is confirmed.

Process authenticated webhooks where available for accepted/sent, delivered, bounced, failed, complaint, and unsubscribe events; make processing idempotent. Distinguish provider acceptance from delivery; respect limits; process bounces/complaints; maintain suppressions and unsubscribe where required. Capture consent/preferences: registration does not automatically authorize every email category. Follow applicable privacy/email rules. Check alternative providers' current sender-verification rules; do not assume they allow unrestricted sending without domain verification.

## 7. Technology and Architecture

| Layer | Decision |
|---|---|
| Frontend/application | Next.js |
| Styling | Tailwind CSS |
| Database/backend | Convex |
| Authentication | Convex-compatible provider; TBD |
| Sheets integration | Google Apps Script |
| Email | Resend |
| Scheduled jobs | Convex scheduled functions and/or cron, after validation |
| Hosting | Vercel |

No separate design system is prescribed.

Validate Convex scheduling semantics/limits (cron, execution duration, retries, concurrency) before relying on it for delayed jobs, event-triggered automation, reminders, or maintenance. A scheduled function alone is not a complete durable email queue: use explicit job records, bounded batches, retry state, and idempotency. Jobs must not depend on an open browser tab. Host Next.js on Vercel; store credentials in server-side environment variables/secret storage; never expose them in client bundles or commit them.

## 8. Proposed Convex Data Model

Conceptual tables; finalize fields/indexes after inspecting the Sheet:
- **users/profiles:** auth subject, name/email, role/status, inviter, timestamps; credentials remain with auth provider.
- **participants:** app/source IDs, Sheet mapping, names, email/normalized email, phone/normalized phone, registration time, referrer/source, registration source, team/department, status, attendance relation, walk-in flag, consent/preferences where collected, mapped source fields, timestamps.
- **campaigns:** name/subject/sender/reply-to, content/template, audience criteria or immutable recipient snapshot, status/creator/schedule, timestamps and outcome counts.
- **emailTemplates:** name, subject, HTML/body, variables, creator, timestamps.
- **automations:** name, trigger/configuration, template, delay/schedule, active state, creator/updater, timestamps.
- **automationExecutions:** automation/participant, trigger/occurrence, idempotency key, status, attempts/error, provider ID, timestamps.
- **emailLogs:** campaign/automation and participant references, recipient/subject, provider ID, status/attempts/errors, outcome timestamps, provider event IDs.
- **suppressions:** normalized email, reason/source, timestamps, provider event.
- **attendance:** participant/event, check-in time, staff, method, walk-in, correction/reversal metadata.
- **syncLogs:** Sheet, start/end, status, counts, errors, trigger, initiator.
- **auditLogs:** actor/action/target/metadata/time. Audit role changes, sends, automation changes, corrections, walk-ins, integration changes, manual sync, and exports; avoid unnecessary participant content.

## 9. Core Workflows

Sync: scheduled Apps Script → authenticated validation → Convex upsert/log. Campaign: audience/template → preview/test → estimate/exclusions → confirmation → batched send/outcomes. Automation: validate trigger/eligibility → idempotent job → send/log. Check-in: authorize → search/confirm → duplicate check → save. Walk-in: capture → match check → approved creation → identify and reconcile/write back.

## 10. Security, Privacy and Reliability

Authenticate protected users; use individual accounts; enforce backend authorization; restrict check-in fields, exports, and bulk sends; keep secrets server-side; authenticate Apps Script requests and Resend webhooks; collect/expose only necessary participant data; define retention/deletion with organizers; follow applicable privacy rules; maintain consent/preferences and suppression; make sync/campaign/automation/webhook processing idempotent; keep durable job state and error logs; retry transient failures safely; never show unconfirmed check-in as saved; store timestamps consistently and configure event timezone.

## 11. Reporting and Non-Functional Requirements

**Registration:** totals, trends, available referral/source breakdowns, valid/missing email counts. **Email:** recipient, accepted/sent, delivered where available, bounced/failed, automation history, unsubscribe/suppression. Do not promise open/click rates unless implemented. **Attendance:** registered, checked in, not checked in, walk-ins, percentage, searchable records.

Bound/paginate participant queries; serve summaries from Convex; batch campaigns. Retain synced data during Sheet outages; failed sync must not erase records; report check-in failures; jobs cannot depend on an open browser. Isolate integrations server-side, validate external payloads, separate campaign composition from automation execution, centralize authorization, and use consistent timestamps/event timezone.

## 12. Acceptance Criteria

- **Roles:** sign-in, role-appropriate actions, Super Admin team management, backend enforcement.
- **Sheet/participants:** import and incremental sync without duplicates; data-quality flags; visible errors/last sync; manual sync; search/filter/pagination and mapped details.
- **Campaigns:** create/preview/test; eligible count; invalid/duplicate/suppressed exclusions; confirmation; server-side send; recipient/provider outcomes.
- **Automations:** configuration; no duplicate registration sends; event-timezone reminders; disabled flows stop; visible/retryable failures without duplicate successful sends.
- **Attendance:** search/check-in; confirmation after save; duplicate/concurrent prevention; staff/time recorded; approved walk-ins; correct totals.
- **Operations:** protected secrets, authenticated Apps Script, backend role checks, audit trail, recoverable failed jobs.

## 13. Delivery Phases

1. **Source/integration:** inspect actual Sheet/headers/sample records; map fields; confirm stable ID and registration method; configure Apps Script; authenticated initial/incremental sync.
2. **Foundation:** Next.js, Tailwind, Convex, authentication, profiles/roles, participant data.
3. **Registration:** dashboard, participant table, search/filters/details, sync status/logs.
4. **Email foundation:** confirm domain, verify Resend sender/DNS, server-side sending, webhooks, suppression/unsubscribe, delivery tests.
5. **Campaigns/templates:** audience, preview/test, recipient estimate, batching, logs.
6. **Automations:** registration/date triggers, execution records, idempotency/retries.
7. **Check-in:** restricted access, search, duplicate protection, attendance, approved walk-ins, statistics.
8. **Production:** permission/sync/duplicate/campaign/automation/concurrency tests; backup/recovery expectations; venue connectivity, training, Vercel deployment.

## 14. Open Decisions and Confirmations

Do not silently assume:
1. **Actual event Sheet:** fields, referrals, filters. `PROJECT BEST CONTACTS.csv` appeared to be a contacts export, not the registration Sheet; it did not establish registration dates/referral structure. Inspect the real Sheet before final schema/mapping.
2. **Registration entry method** and whether form-submit/event hooks are possible.
3. **Stable registration ID** for sync/deduplication.
4. **Domain ownership and sender** address/display name.
5. **Authentication provider** compatible with Convex.
6. **Role boundaries** and individual/shared check-in accounts.
7. **Walk-in policy** and Sheet write-back.
8. **Event date/time/timezone** for automations.
9. **Venue connectivity** and offline requirement.
10. **Expected volume** for sync/batching.
11. **Consent/unsubscribe policy** and permitted email categories.
12. **Future multi-event scope**; confirm one-event MVP.

## 15. Agreed Decisions and MVP Success

**Agreed:** single-event operations app using Next.js, Tailwind, Convex, Convex-compatible authentication (provider TBD), Apps Script, Resend subject to sender verification, validated Convex scheduling/cron, and Vercel. Sheets remains initial source of truth; Convex is operational store. Include role-based users, restricted check-in, campaigns, simple automations, physical attendance, and planned walk-ins subject to policy. No QR, full CRM, advanced marketing suite, or visual workflow builder for MVP.

**MVP success:** registrations sync; source-supported referral data is visible; participants can be managed; approved campaigns and automations operate; staff have appropriate access; attendance/walk-ins are recorded; totals are accurate; and email/sync failures are diagnosable without inspecting internals.

**End of PRD**
