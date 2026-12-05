# Phase 5 — Campaigns & Templates Implementation Blueprint

### Goal & Observable Behavior
Deliver manual **Email Campaigns** and reusable **Email Templates** for **B.E.S.T Event Hub** on top of Phase 4's Resend + suppression foundation, allowing `super_admin` and `admin` operators to compose or reuse personalized HTML/plain-text templates, preview filtered participant audiences and exclusion counts, send test emails, explicitly confirm bulk dispatch via Resend batching, inspect per-recipient delivery outcomes, and safely retry failed sends without duplicate delivery.

- **Inputs:**
  - Authenticated `super_admin` / `admin` actions on `/campaigns`:
    - Create, edit, and delete reusable templates (`name`, `subject`, `html_body`, optional `text_body`) supporting `{{first_name}}`, `{{full_name}}`, `{{event_name}}`, `{{event_date}}`, and `{{event_venue}}`.
    - Create and save manual campaign drafts (`name`, `subject`, `reply_to?`, optional `template_id`, `html_body`, `text_body?`, `audience_filter`, `event_context`).
    - Preview live audience estimate (`matched`, `eligible`, and exact exclusion breakdown) + rendered email preview for a sample matching participant.
    - Send a campaign test email (`to`) using the resolved campaign subject/body without mutating campaign send status.
    - Explicitly confirm and launch bulk dispatch (`dispatchCampaign`), or retry only `"failed"` recipients (`retryFailedCampaignRecipients`).
- **Actions:**
  1. Resolve campaign audiences server-side using actual participant fields (`origin`, `registration_source`, `team_department`, `referrer`, `only_consented`), automatically excluding invalid/missing emails, active `email_suppressions`, `consent_marketing === false` opt-outs, and duplicate normalized email addresses within the campaign.
  2. Render templates with safe fallbacks and reject/block any unresolved `{{...}}` tokens before sending.
  3. Snapshot eligible recipients into `campaign_recipients` with deterministic idempotency keys (`campaign:<campaignId>:<normalizedEmail>`) and dispatch in bounded Resend batch chunks (`<= 100` per `/emails/batch` call via `resend.batch.send` with `batchValidation: "permissive"`).
  4. Record per-recipient `email_logs` (`kind: "campaign"`, linked `campaign_id`), `campaign_recipients` outcomes, and `audit_logs` entries, and propagate Resend webhook events (`delivered`, `bounced`, `complained`, `delivery_delayed`) from `recordResendWebhookEvent` back to `campaign_recipients` and parent `campaigns` counters.
- **Outputs:**
  - Pure campaign/template domain modules & batch adapter: `src/features/campaigns/{schemas,template,audience,convexRef}.ts`, updated `src/features/email/adapter.ts` + unit tests (`tests/campaigns-domain.test.ts`, `tests/email-domain.test.ts`).
  - Convex schema & backend functions: updated `convex/schema.ts`, `convex/campaignsMutations.ts`, `convex/campaigns.ts`, updated `convex/emailMutations.ts`, updated `convex/functions.ts` + integration tests (`tests/convex-campaigns.test.ts`).
  - UI & navigation: `src/components/CampaignsView.tsx`, `src/app/campaigns/page.tsx`, updated `src/components/AppShell.tsx`.
- **Scope Boundaries:**
  - **In Scope (Phase 5):** Reusable template library, practical HTML + plain-text editor with variable chips and live preview, audience filtering on real Sheet/participant fields, exclusion counts, test sends, explicit confirmation modal before bulk send, Resend batch dispatch, per-recipient outcome tracking, webhook rollup onto campaign counts, and retry-failed-only action.
  - **Out of Scope (Deferred to Phase 6–8):** Drag-and-drop email designer, AI-generated email copy (`context/project-overview.md` explicit non-goals), timed/triggered automations & cron schedules (Phase 6), check-in & walk-ins (Phase 7), and workspace-wide event settings screen (campaign-scoped `event_context` with workspace defaults suffices cleanly until Phase 6/8).

---

### Existing Context & Applicable Lessons
- **Owning Context Files:**
  - `context/project-overview.md` & `context/source-spec.md` (§4.3 Manual Email Campaigns, §4.4 Templates, §8 Proposed Convex Data Model, §12 Acceptance Criteria).
  - `context/architecture.md` & `context/library-docs.md` — `resend` (`6.42.0`) isolated behind `src/features/email/adapter.ts`; `convex/functions.ts` is a sequential contention hotspot; `checkin_staff` must never view or execute campaign sends.
  - `context/code-standards.md` — strict TypeScript, Zod schemas, `snake_case` DB fields, `>= 80%` test coverage, behavior-first CLI tests.
  - `context/ui-tokens.md`, `context/ui-rules.md`, & `context/lessons.md` — `#0033CC`/`#295BFF` + `#FF9900`, custom `@headlessui/react` controls (`CustomSelect`, `SearchInput`, `DetailDialog` — zero native `<select>` or `window.confirm`), Rich Moment #2 (*Campaign Audience Preview & Dispatch Drawer*), `>= 44px` tap targets, `>= 16px` mobile inputs, `transition-[transform,color,background-color,border-color]`, `block` on truncated `<span>` elements, `STATUS_RANK` monotonic webhook precedence, and direct testing of public Convex Node actions (`convex/campaigns.ts`) and batch adapters.
- **Verified Code State (`graphify query` & repo inspection):**
  - `convex/schema.ts` defines `participants` (including `email_status`, `normalized_email`, `origin`, `registration_source`, `team_department`, `referrer`, `consent_marketing`), `email_suppressions`, `email_logs`, `email_events`, `users`, and `audit_logs`.
  - `src/features/email/eligibility.ts` provides `evaluateEmailEligibility` and `escapeHtmlText`.
  - `src/features/email/adapter.ts` wraps `new Resend(apiKey).emails.send(...)`; `node_modules/resend/dist/index.d.mts` (`6.42.0`) exposes `resend.batch.send(payload, { batchValidation: "permissive", idempotencyKey })` and `replyTo` on both single and batch email options.
  - `src/features/auth/rbac.ts` enforces `"campaigns:manage"` (`super_admin` and `admin` allowed; `checkin_staff` denied).
  - `src/components/AppShell.tsx` already gates `"Email"` on `currentUser.permissions.includes("campaigns:manage")` and uses a fluid `grid-flow-col` mobile bottom bar.

---

### Data, State & Server Authorization

#### Schema Additions (`convex/schema.ts`)
Keep all existing tables intact and add/extend with `snake_case` fields:

1. **`email_templates`**
   - `name`: `v.string()`, `subject`: `v.string()`, `html_body`: `v.string()`, `text_body`: `v.optional(v.string())`
   - `supported_variables`: `v.array(v.string())`
   - `created_by`: `v.id("users")`, `updated_by`: `v.id("users")`
   - `created_at`: `v.number()`, `updated_at`: `v.number()`
   - Index: `.index("by_updated_at", ["updated_at"])`

2. **`campaigns`**
   - `name`: `v.string()`, `subject`: `v.string()`, `from_address`: `v.string()`, `reply_to`: `v.optional(v.string())`
   - `template_id`: `v.optional(v.id("email_templates"))`
   - `html_body`: `v.string()`, `text_body`: `v.optional(v.string())`
   - `audience_filter`: `v.object({ origin: v.optional(v.union(v.literal("all"), v.literal("sheet"), v.literal("walk_in"))), registration_source: v.optional(v.string()), team_department: v.optional(v.string()), referrer: v.optional(v.string()), only_consented: v.optional(v.boolean()) })`
   - `event_context`: `v.object({ event_name: v.string(), event_date: v.string(), event_venue: v.string() })`
   - `status`: `v.union(v.literal("draft"), v.literal("sending"), v.literal("completed"), v.literal("partial"), v.literal("failed"))`
   - `recipient_snapshot_count`: `v.number()`
   - `excluded_counts`: `v.object({ invalid_or_missing: v.number(), suppressed: v.number(), duplicate_in_campaign: v.number(), unconsented: v.number() })`
   - `sent_count`: `v.number()`, `delivered_count`: `v.number()`, `bounced_count`: `v.number()`, `failed_count`: `v.number()`
   - `created_by`: `v.id("users")`, `sent_by`: `v.optional(v.id("users"))`
   - `sent_at`: `v.optional(v.number())`, `completed_at`: `v.optional(v.number())`, `last_error`: `v.optional(v.string())`
   - `created_at`: `v.number()`, `updated_at`: `v.number()`
   - Indexes: `.index("by_created_at", ["created_at"])`, `.index("by_status", ["status"])`

3. **`campaign_recipients`**
   - `campaign_id`: `v.id("campaigns")`, `participant_id`: `v.id("participants")`
   - `recipient_email`: `v.string()`, `normalized_email`: `v.string()`, `full_name`: `v.string()`
   - `idempotency_key`: `v.string()` (`campaign:<campaignId>:<normalizedEmail>`)
   - `status`: `v.union(v.literal("queued"), v.literal("sent"), v.literal("delivered"), v.literal("delivery_delayed"), v.literal("bounced"), v.literal("complained"), v.literal("blocked_suppressed"), v.literal("failed"))`
   - `attempts`: `v.number()`, `provider_message_id`: `v.optional(v.string())`, `error_message`: `v.optional(v.string())`
   - `last_attempt_at`: `v.optional(v.number())`, `created_at`: `v.number()`, `updated_at`: `v.number()`
   - Indexes:
     - `.index("by_campaign_id", ["campaign_id"])`
     - `.index("by_campaign_status", ["campaign_id", "status"])`
     - `.index("by_idempotency_key", ["idempotency_key"])`
     - `.index("by_provider_message_id", ["provider_message_id"])`

4. **`email_logs` extension (`convex/schema.ts`)**
   - Add `campaign_id: v.optional(v.id("campaigns"))` and `.index("by_campaign_id", ["campaign_id"])`.

#### Server Authorization & Idempotency Guards
- Every public query, mutation, and action in `convex/campaignsMutations.ts` and `convex/campaigns.ts` enforces `requireAuthorizedUser(ctx, "campaigns:manage")` (`super_admin` and `admin` allowed; `checkin_staff` and unauthenticated/disabled callers rejected with `AuthorizationError`).
- **Prevent Accidental Double-Dispatch / Duplicate Sends:**
  - `prepareCampaignDispatch` (`internalMutation`) verifies `campaign.status === "draft"`, transitions status atomically to `"sending"`, resolves the audience snapshot using `resolveCampaignAudience`, inserts `campaign_recipients` only for deduplicated eligible recipients (using `by_idempotency_key` check), and writes `"campaign.dispatch_started"` to `audit_logs`. Any concurrent second call sees `status !== "draft"` and rejects cleanly (`CAMPAIGN_ALREADY_DISPATCHED`).
  - `prepareCampaignRetry` (`internalMutation`) selects strictly `campaign_recipients` in `"failed"` status when `campaign.status` is `"partial"` or `"failed"`, transitions campaign to `"sending"`, and never re-queues `"sent"`, `"delivered"`, `"delivery_delayed"`, `"bounced"`, `"complained"`, or `"blocked_suppressed"` recipients.
  - Per-recipient `email_logs` and Resend batch calls pass deterministic idempotency keys (`campaign:<campaignId>:batch:<chunkIndex>:a<attempt>` for batch chunks; `campaign:<campaignId>:<normalizedEmail>` stored on `campaign_recipients` & `email_logs`).
- **Webhook Rollup (`convex/emailMutations.ts:recordResendWebhookEvent`):**
  - When a Resend webhook arrives for a `provider_message_id` linked to `campaign_recipients`, apply the same `STATUS_RANK` monotonic check and recompute the parent campaign's `sent_count`, `delivered_count`, `bounced_count`, and `failed_count` from `campaign_recipients`.

---

### CLI-Verifiable Seams & Shared Interfaces
1. **`src/features/campaigns/schemas.ts`** (Pure TypeScript + Zod)
   - `SUPPORTED_TEMPLATE_VARIABLES = ["first_name", "full_name", "event_name", "event_date", "event_venue"] as const`.
   - `AudienceFilterSchema`, `EventContextSchema`, `TemplateInputSchema`, `CampaignInputSchema`, `CampaignTestSendSchema`.
2. **`src/features/campaigns/template.ts`** (Pure TypeScript)
   - `extractTemplateVariables(text)` and `findUnsupportedVariables({ subject, htmlBody, textBody })` — prevents saving or sending unsupported `{{...}}` placeholders.
   - `htmlToPlainText(html)` — generates clean plain-text fallback when `text_body` is omitted.
   - `renderCampaignMessage(template, participant, eventContext)` — resolves variables with safe fallbacks (`first_name` derived from `participant.first_name` or first token of `full_name`, falling back to `"Guest"`), HTML-escapes interpolated values inside `html_body`, and asserts zero unresolved `{{...}}` tokens remain before returning `{ subject, html, text }`.
3. **`src/features/campaigns/audience.ts`** (Pure TypeScript)
   - `resolveCampaignAudience(participants, activeSuppressions, filter)`:
     - Evaluates actual Sheet filter criteria (`origin`, `registration_source`, `team_department`, `referrer`, `only_consented`),
     - Excludes `consent_marketing === false` (and non-`true` when `only_consented` is enabled) into `excluded.unconsented`,
     - Uses `evaluateEmailEligibility` (`src/features/email/eligibility.ts`) to classify `invalid_or_missing` vs `suppressed`,
     - Deduplicates eligible addresses by `normalized_email` into `excluded.duplicate_in_campaign`,
     - Returns `{ matchedCount, eligibleCount, eligibleRecipients, excluded, sampleRecipients }`.
4. **`src/features/email/adapter.ts`**
   - Extend `sendViaResend` with optional `replyTo?: string`.
   - Add `sendBatchViaResend({ apiKey, emails, idempotencyKey })`: chunks into `<= 100` items per call to `resend.batch.send(..., { batchValidation: "permissive", idempotencyKey })`, maps `data` IDs and permissive `errors` indices cleanly back to per-recipient `{ ok: true, messageId } | { ok: false, errorMessage }` results.
5. **`convex/campaignsMutations.ts` & `convex/campaigns.ts`** (re-exported via `convex/functions.ts`)
   - Queries/Mutations: `listCampaignWorkspace`, `previewCampaignAudience`, `saveTemplate`, `deleteTemplate`, `saveCampaignDraft`, `deleteCampaignDraft`, `getCampaignDetails` + internal dispatch/outcome helpers.
   - Node Actions: `sendCampaignTestEmail`, `dispatchCampaign`, `retryFailedCampaignRecipients`.

---

### UI Craft & States (`/campaigns` — `src/components/CampaignsView.tsx`)
- **Persistent Shell Integration (`src/components/AppShell.tsx`):**
  - Add `"Campaigns"` (`/campaigns`, `Send` icon from `lucide-react`) visible strictly when `currentUser.permissions.includes("campaigns:manage")`.
- **Layout & Controls (`context/ui-tokens.md`, `context/ui-rules.md`):**
  - **4-Card KPI Telemetry Row:** `Campaigns`, `Emails Sent`, `Delivered`, `Saved Templates` (`JetBrains Mono` `tabular-nums`).
  - **Workspace Tabs (`>= 44px`):** `Campaigns` | `Templates`, plus primary `--primary` CTA (**"New campaign"** / **"New template"**).
  - **Campaign Audience Preview & Dispatch Drawer (`DetailDialog` / workspace composer):**
    - Template picker (`CustomSelect`) + inline Subject / Reply-To / Event Context (`event_name`, `event_date`, `event_venue`) + HTML & optional plain-text editor with clickable variable insertion chips (`{{first_name}}`, `{{full_name}}`, etc.).
    - Audience Filter bar (`CustomSelect` for `origin`, `registration_source`, `team_department`, `referrer` + custom pill toggle for `only_consented`).
    - Live **Audience Estimate & Exclusions** strip showing `Eligible` count alongside `Invalid/Missing`, `Suppressed`, `Duplicate`, and `Unconsented` exclusions.
    - **Rendered Preview** tab/panel showing the exact resolved subject and HTML/text output for a real matching sample participant (plus a sandboxed `iframe srcDoc` preview so campaign HTML never bleeds styles into the app shell).
    - **Test Send** bar (`to` email + **"Send test"** button) and explicit **Confirmation `DetailDialog`** before bulk dispatch (**zero `window.confirm`**) displaying exact recipient count, exclusions, and sender address.
  - **Campaign Outcome & Per-Recipient Drawer (`DetailDialog`):** Shows status badge, delivery breakdown, per-recipient status/error table, and **"Retry failed"** button when `failed_count > 0`.
  - **All 5 States:** `loading` (layout-matched skeletons), `empty` ("No campaigns created yet" / "No email templates saved yet" / "Zero eligible recipients match this filter"), `populated` (`truncate` on `block`/`min-w-0` cells), `validation / error` (inline unresolved-token / invalid-email / failed-send feedback), and `permission-limited` (`checkin_staff` access-denied panel).

---

### Observable Edge & Failure Cases
- **Unresolved or Unsupported Template Variable:** Saving or dispatching a template/campaign containing unknown tokens (e.g. `{{company_secret}}`) or leftover `{{...}}` is rejected cleanly before any Resend call.
- **Zero Eligible Recipients:** Attempting to dispatch when all matched participants are invalid, suppressed, opted out, or excluded leaves campaign as `"draft"` and returns a clear actionable error without calling Resend.
- **Partial Batch Failure & Safe Retry:** If a chunk fails or `permissive` batch returns per-recipient errors, succeeded items are recorded as `"sent"` and only failed items are marked `"failed"` (`campaign.status = "partial"` or `"failed"`). Clicking **"Retry failed"** retries strictly `"failed"` rows and never resends `"sent"` / `"delivered"` recipients.
- **Duplicate Participant Emails & Concurrent Double-Click:** Multiple Sheet rows sharing one email produce exactly one recipient row in `campaign_recipients`; simultaneous clicks on Dispatch are blocked by the atomic `"draft" -> "sending"` guard.
- **Role Bypass:** `checkin_staff` calls to any campaign/template query, mutation, or action fail on the server with `AuthorizationError` (`FORBIDDEN`).

---

### Implementation Tasks

| ID | Task & Output | Depends On | Owned Scope / Forbidden Scope | CLI Acceptance Checks |
|---|---|---|---|---|
| **T1** | **Pure Campaigns/Templates Domain + Batch Resend Adapter** (`src/features/campaigns/{schemas,template,audience}.ts`, `src/features/email/adapter.ts`, `tests/campaigns-domain.test.ts`, `tests/email-domain.test.ts`) | — | Owns: `src/features/campaigns/{schemas,template,audience}.ts`, `src/features/email/adapter.ts`, `tests/campaigns-domain.test.ts`, `tests/email-domain.test.ts`. Leave untouched: `convex/`, `src/app/`, `src/components/`. | `pnpm tsc --noEmit` and `pnpm test` pass `campaigns-domain.test.ts` & `email-domain.test.ts` (template variable rendering/fallbacks, unresolved token rejection, audience exclusions & dedup, permissive batch mapping) |
| **T2** | **Convex Campaigns/Templates Schema, Mutations & Webhook Rollup** (`convex/schema.ts`, `convex/campaignsMutations.ts`, `convex/emailMutations.ts`, `src/features/campaigns/convexRef.ts`, `tests/convex-campaigns.test.ts`) | T1 | Owns: `convex/schema.ts`, `convex/campaignsMutations.ts`, `convex/emailMutations.ts`, `src/features/campaigns/convexRef.ts`, `tests/convex-campaigns.test.ts`. Leave untouched: `convex/functions.ts`, `convex/email.ts`, `src/app/`, `src/components/`. | `pnpm tsc --noEmit` and `pnpm test` pass `convex-campaigns.test.ts` (RBAC enforcement, template CRUD, audience preview query, atomic draft→sending snapshot, retry-failed selection, webhook outcome rollup) |
| **T3** | **Convex Campaign Dispatch Node Actions & Facade Export** (`convex/campaigns.ts`, `convex/functions.ts`, `tests/convex-campaigns.test.ts`) | T2 | Owns: `convex/campaigns.ts`, `convex/functions.ts`, `tests/convex-campaigns.test.ts`. Leave untouched: `src/app/`, `src/components/`, `convex/email.ts`, `convex/sync.ts`, `convex/auth.ts`. | `pnpm tsc --noEmit` and `pnpm test` verify `sendCampaignTestEmail`, `dispatchCampaign` batching & `email_logs`/`audit_logs` writes, `retryFailedCampaignRecipients` non-duplication, and double-dispatch protection |
| **T4** | **Campaigns & Templates Workspace UI (`/campaigns`) & Navigation** (`src/components/CampaignsView.tsx`, `src/app/campaigns/page.tsx`, `src/components/AppShell.tsx`, `src/components/EmailFoundationView.tsx`) | T3 | Owns: `src/components/CampaignsView.tsx`, `src/app/campaigns/page.tsx`, `src/components/AppShell.tsx`, `src/components/EmailFoundationView.tsx`. Leave untouched: `convex/`, `src/app/api/`. | `pnpm tsc --noEmit`, `pnpm lint`, `tests/ui-craft-guard.test.ts`, and `pnpm build` succeed cleanly |
| **T5** | **Full Phase 5 Verification Gate, Coverage Check & Graphify Sync** (`tests/ui-craft-guard.test.ts`, `graphify-out/graph.json`, `convex/_generated/*`) | T1–T4 | Owns: full CLI verification suite, `graphify update .`, coverage check (`>= 80%`), and `graphify query` verification. | `pnpm tsc --noEmit`, `pnpm lint`, `pnpm test:coverage`, `pnpm build`, and `graphify update .` all pass cleanly |

---

### Verification Plan
Run all Phase 5 verification checks after T5:
1. `pnpm tsc --noEmit` — strict TypeScript check passes across `src/`, `convex/`, and `tests/`.
2. `pnpm lint` — ESLint passes with zero errors/warnings.
3. `pnpm test:coverage` — all Phase 1–5 unit, route, `convex-test`, and UI craft guard tests pass with `>= 80%` overall coverage.
4. `pnpm build` — Next.js 16 production build compiles `/`, `/participants`, `/campaigns`, `/email`, `/sync`, `/sign-in`, `/auth/*`, `/api/sync`, `/api/email`, and `Proxy`.
5. `graphify update .` and `graphify query "dispatchCampaign"` — Graphify AST reflects all Phase 5 modules.

---

### Open Decisions
No blocking product or dependency decisions remain (uses already-installed `resend` `6.42.0` batch API, shared sender domain defaults, `campaigns:manage` RBAC, and campaign-level event context defaults). Ready for user approval to begin **T1–T5**.
