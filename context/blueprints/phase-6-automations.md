# Phase 6 — Automations Implementation Blueprint

### Goal & Observable Behavior
Deliver durable, idempotent, time-zone-aware **Email Automations** for **B.E.S.T Event Hub** using **Convex scheduled cron sweeps** (`convex/crons.ts`), a persistent `automation_executions` job ledger, workspace **Event Settings** (`event_settings` with event date, time, IANA timezone, and venue), and an operator **Automations** workspace (`/automations`).

- **Inputs:**
  - `super_admin` (`settings:manage`) updates workspace **Event Settings** (`event_name`, `event_start_at` UTC epoch ms, `event_timezone` IANA string, `event_venue`).
  - `super_admin` / `admin` (`automations:manage`) actions on `/automations`:
    - Create, edit, pause/resume (`active` toggle), or delete automations choosing trigger type (`registration_welcome`, `registration_confirmation`, `pre_event_reminder`, `post_event_thank_you`), delay/offset minutes, reusable template (`email_templates`), and optional participant `audience_filter`.
    - Inspect execution logs (`pending`, `processing`, `sent`, `delivered`, `failed`, `blocked_suppressed`, `cancelled`), trigger a manual **"Run due jobs now"** sweep, or manually retry failed executions.
  - Automated triggers:
    - **New registration sync (`convex/sync.ts:upsertParticipantsBatch`):** Newly created (`action === "create"`) participants enqueue `registration_welcome` / `registration_confirmation` executions; re-syncs (`update` / `skip_*`) never re-enqueue.
    - **Recurring cron (`convex/crons.ts`):** Every 1 minute, `processDueAutomations` reconciles event-date triggers (`pre_event_reminder`, `post_event_thank_you`), claims due `"pending"` and retryable `"failed"` rows, evaluates live suppression/eligibility, sends personalized emails via `sendBatchViaResend`, and logs outcomes.
- **Outputs:**
  - Pure automation domain & timezone/schedule helpers: `src/features/automations/{schemas,schedule,convexRef}.ts` + unit tests (`tests/automations-domain.test.ts`).
  - Convex schema & backend modules: updated `convex/schema.ts`, `convex/automationsMutations.ts`, `convex/automations.ts`, `convex/crons.ts`, updated `convex/sync.ts`, updated `convex/emailMutations.ts`, updated `convex/functions.ts` + integration tests (`tests/convex-automations.test.ts`).
  - UI & navigation: `src/components/AutomationsView.tsx`, `src/app/automations/page.tsx`, updated `src/components/AppShell.tsx`.
- **Scope Boundaries:**
  - **In Scope (Phase 6):** All 4 MVP automation triggers (`registration_welcome`, `registration_confirmation`, `pre_event_reminder`, `post_event_thank_you`), workspace `event_settings` (date/time/timezone/venue), safe handling of event-date changes on pending jobs, idempotency-key deduplication, bounded automatic retry with backoff (`max_attempts = 3`) + manual retry, disabled-flow stop guarantees, webhook delivery status rollup, and `/automations` UI.
  - **Out of Scope (Deferred to Phase 7–8):** Visual branching workflow builder (non-goal), check-in & walk-in capture (Phase 7), and backup/final ops runbooks (Phase 8).

---

### Existing Context & Applicable Lessons
- **Owning Context Files:**
  - `context/project-overview.md` & `context/source-spec.md` (§4.5 Automations, §4.7 Event Settings, §7 Convex scheduling durability: *"A scheduled function alone is not a complete durable email queue: use explicit job records, bounded batches, retry state, and idempotency."*).
  - `context/architecture.md` & `context/library-docs.md` — `convex/crons.ts` (`cronJobs()` verified in `node_modules/convex/dist/esm-types/server/cron.d.ts`), `resend` (`6.42.0`) behind `src/features/email/adapter.ts`, `convex/functions.ts` contention zone.
  - `context/code-standards.md`, `context/ui-tokens.md`, `context/ui-rules.md`, & `context/lessons.md` — reuse Phase 5's `email_templates`, `renderCampaignMessage`, `matchesAudienceFilter`, `evaluateEmailEligibility`, `STATUS_RANK`, `CustomSelect`, `DetailDialog`, `Switch` (`h-11`), explicit `last_error: undefined` / `error_message: undefined` clearing on retry recovery, and direct unit/action testing of public & internal Convex functions.
- **Verified Code State (`graphify query` & repo inspection):**
  - `convex/sync.ts:upsertParticipantsBatch` already distinguishes `action === "create"` from `existing !== null` (`replace`) and `skip_*`, providing the exact hook to enroll only brand-new Sheet registrations.
  - `src/features/auth/rbac.ts` already grants `"automations:manage"` to `super_admin` & `admin`, `"settings:manage"` strictly to `super_admin`, and denies both to `checkin_staff`.
  - `convex/emailMutations.ts:recordResendWebhookEvent` already updates `email_logs` and `campaign_recipients` monotonically via `STATUS_RANK`.

---

### Data, State & Server Authorization

#### Schema Additions (`convex/schema.ts`)
1. **`event_settings`** *(singleton workspace event date, time, timezone & venue)*
   - `key`: `v.literal("default")`
   - `event_name`: `v.string()`
   - `event_start_at`: `v.number()` *(UTC epoch ms)*
   - `event_timezone`: `v.string()` *(IANA timezone, e.g. `"Africa/Lagos"`)*
   - `event_venue`: `v.string()`
   - `updated_by`: `v.id("users")`, `updated_at`: `v.number()`
   - Index: `.index("by_key", ["key"])`

2. **`automations`**
   - `name`: `v.string()`
   - `trigger_type`: `v.union(v.literal("registration_welcome"), v.literal("registration_confirmation"), v.literal("pre_event_reminder"), v.literal("post_event_thank_you"))`
   - `offset_minutes`: `v.number()` *(non-negative delay after registration for registration triggers; negative minutes before `event_start_at` for `pre_event_reminder`; non-negative minutes after `event_start_at` for `post_event_thank_you`)*
   - `template_id`: `v.id("email_templates")`
   - `reply_to`: `v.optional(v.string())`
   - `audience_filter`: `v.object({ origin: v.optional(v.union(v.literal("all"), v.literal("sheet"), v.literal("walk_in"))), registration_source: v.optional(v.string()), team_department: v.optional(v.string()), referrer: v.optional(v.string()), only_consented: v.optional(v.boolean()) })`
   - `active`: `v.boolean()`
   - `max_attempts`: `v.number()` *(default `3`)*
   - `created_by`: `v.id("users")`, `updated_by`: `v.id("users")`
   - `created_at`: `v.number()`, `updated_at`: `v.number()`
   - Indexes: `.index("by_active", ["active"])`, `.index("by_trigger_active", ["trigger_type", "active"])`

3. **`automation_executions`**
   - `automation_id`: `v.id("automations")`, `participant_id`: `v.id("participants")`
   - `trigger_type`: `v.union(v.literal("registration_welcome"), v.literal("registration_confirmation"), v.literal("pre_event_reminder"), v.literal("post_event_thank_you"))`
   - `occurrence_key`: `v.string()` *(`"registration"` or `"event_schedule"`)*
   - `idempotency_key`: `v.string()` *(`auto:<automationId>:<participantId>:<occurrenceKey>`)*
   - `recipient_email`: `v.optional(v.string())`, `normalized_email`: `v.optional(v.string())`
   - `status`: `v.union(v.literal("pending"), v.literal("processing"), v.literal("sent"), v.literal("delivered"), v.literal("delivery_delayed"), v.literal("bounced"), v.literal("complained"), v.literal("blocked_suppressed"), v.literal("failed"), v.literal("cancelled"))`
   - `scheduled_for`: `v.number()`, `attempts`: `v.number()`, `max_attempts`: `v.number()`
   - `next_retry_at`: `v.optional(v.number())`
   - `provider_message_id`: `v.optional(v.string())`, `last_error`: `v.optional(v.string())`
   - `last_attempt_at`: `v.optional(v.number())`, `sent_at`: `v.optional(v.number())`
   - `created_at`: `v.number()`, `updated_at`: `v.number()`
   - Indexes:
     - `.index("by_idempotency_key", ["idempotency_key"])`
     - `.index("by_automation_status", ["automation_id", "status"])`
     - `.index("by_status_scheduled_for", ["status", "scheduled_for"])`
     - `.index("by_status_next_retry", ["status", "next_retry_at"])`
     - `.index("by_provider_message_id", ["provider_message_id"])`

4. **`email_logs` extension (`convex/schema.ts`)**
   - Add `automation_id: v.optional(v.id("automations"))` and `.index("by_automation_id", ["automation_id"])`.

#### Server Authorization, Idempotency & Safe Scheduling Guarantees
- **RBAC:**
  - `listAutomationWorkspace` (`query`), `saveAutomation` (`mutation`), `setAutomationActive` (`mutation`), `deleteAutomation` (`mutation`), `retryFailedAutomationExecutions` (`mutation`), and `runDueAutomationsNow` (`action`) enforce `requireAuthorizedUser(ctx, "automations:manage")` (`super_admin` & `admin`).
  - `saveEventSettings` (`mutation`) enforces `requireAuthorizedUser(ctx, "settings:manage")` (`super_admin` only), while `listAutomationWorkspace` surfaces `event_settings` read-only to `admin`.
- **Duplicate Execution Prevention:**
  - Registration triggers enqueue strictly on `action === "create"` in `convex/sync.ts:upsertParticipantsBatch` (never on `replace` or `skip_*`).
  - Every `automation_executions` insert checks `.withIndex("by_idempotency_key", ...)` first—existing completed, processing, or pending rows for `(automationId, participantId, occurrenceKey)` are never duplicated.
  - `claimDueExecutions` atomically transitions eligible due rows (`status === "pending"` with `scheduled_for <= now`, or `status === "failed"` with `attempts < max_attempts && next_retry_at <= now`) to `"processing"` before any Resend HTTP call, preventing concurrent cron ticks from double-sending.
- **Disabled Flow & Event-Date Change Safety:**
  - `setAutomationActive(..., false)` pauses the automation and cancels any `"pending"` (unsent) `automation_executions` (`status: "cancelled"`). `claimDueExecutions` also re-checks `automation.active === true` before claiming.
  - `saveEventSettings` recalculates `scheduled_for = event_start_at + automation.offset_minutes * 60_000` on all `"pending"` executions of active event-relative automations (`pre_event_reminder`, `post_event_thank_you`) without ever re-sending already `"sent"` / `"delivered"` rows.
- **Bounded Retries & Webhook Rollup:**
  - Transient send errors increment `attempts`; if `attempts < max_attempts`, compute `next_retry_at = now + computeRetryDelayMs(attempts)` (1m, 5m, 15m). Once `attempts >= max_attempts`, automatic retries stop until an admin invokes `retryFailedAutomationExecutions` (which resets `"failed"` rows to `"pending"`, clears `last_error: undefined` & `next_retry_at: undefined`, and resets `attempts` or allows one more bounded retry window).
  - `recordResendWebhookEvent` updates `automation_executions` monotonically via `STATUS_RANK` alongside `email_logs`.

---

### CLI-Verifiable Seams & Shared Interfaces
1. **`src/features/automations/schemas.ts`** (Pure TypeScript + Zod)
   - `AutomationTriggerSchema`, `EventSettingsInputSchema` (validating IANA timezone via `Intl.DateTimeFormat`), `AutomationInputSchema` (validating offset sign rules per trigger type).
2. **`src/features/automations/schedule.ts`** (Pure TypeScript)
   - `buildAutomationIdempotencyKey({ automationId, participantId, triggerType })`
   - `computeScheduledForMs({ triggerType, offsetMinutes, registeredAtMs, eventStartAtMs })`
   - `computeRetryDelayMs(attemptNumber)` (`60_000`, `300_000`, `900_000`)
   - `formatEventDateInTimezone(epochMs, timeZone)` (deterministic `Intl.DateTimeFormat` rendering for `{{event_date}}` in templates!)
   - `selectDueExecutionIds(...)` & `isValidIanaTimezone(tz)`.
3. **`convex/automationsMutations.ts`**, **`convex/automations.ts`**, **`convex/crons.ts`**, & **`convex/sync.ts`**
   - Pure-to-Convex orchestration: `enqueueRegistrationAutomations` (called on `action === "create"` in `convex/sync.ts`), `reconcileEventAutomations` + `claimDueExecutions` + `recordAutomationBatchOutcomes` (`internalMutation`s), `processDueAutomations` (`internalAction` using `sendBatchViaResend` + `renderCampaignMessage`), and `convex/crons.ts` (`crons.interval("process-due-automations", { minutes: 1 }, ...)`).
4. **`src/features/automations/convexRef.ts`** (`automationsApi`)

---

### UI Craft & States (`/automations` — `src/components/AutomationsView.tsx`)
- **Persistent Shell Integration (`src/components/AppShell.tsx`):**
  - Add `"Automations"` (`/automations`, `Clock` icon from `lucide-react`) visible when `currentUser.permissions.includes("automations:manage")`.
- **Layout & Controls (`context/ui-tokens.md`, `context/ui-rules.md`):**
  - **4-Card KPI Telemetry Row:** `Active Flows`, `Pending Jobs`, `Sent / Delivered`, `Failed / Retrying` (`JetBrains Mono` `tabular-nums`).
  - **Workspace Event Schedule Card:** Displays configured `event_name`, formatted `event_start_at` in `event_timezone`, and `event_venue` (editable via `DetailDialog` for `super_admin` (`settings:manage`), read-only notice for `admin` if unset).
  - **Automations Table / Cards:** Trigger type badge, linked template name, offset/delay label (e.g., `"24h before event"`, `"Immediate on registration"`), custom `Switch` (`h-11` hit area) to enable/pause, edit, delete (`DetailDialog` confirm — zero `window.confirm`), and **"Run due now"** button.
  - **Execution History & Retry Panel:** Filterable by status (`CustomSelect`: `all`, `pending`, `sent`, `delivered`, `failed`, `blocked_suppressed`, `cancelled`), displaying participant email, automation name, `scheduled_for`, `attempts`/`max_attempts`, `last_error`, and **"Retry failed"** button.
  - **All 5 States:** `loading` skeletons, `empty` ("No automations configured yet" / "No automation executions recorded yet"), `populated` (`block truncate`), `validation / error` (e.g. activating `pre_event_reminder` before event date is set, invalid IANA timezone), and `permission-limited` (`checkin_staff` lock panel).

---

### Observable Edge & Failure Cases
- **Re-sync of Existing Participants:** Re-running Google Sheet sync on unchanged or updated rows never creates duplicate `registration_welcome` / `registration_confirmation` executions.
- **Event Date Not Configured:** Activating or saving a `pre_event_reminder` / `post_event_thank_you` automation while `event_settings` is unset is rejected cleanly with `EVENT_SETTINGS_REQUIRED` rather than silently scheduling invalid timestamps.
- **Event Date Moved:** Changing `event_start_at` recalculates `"pending"` executions to the new schedule and leaves already-sent executions untouched.
- **Disabled Automation:** Pausing an automation cancels its `"pending"` jobs and prevents `claimDueExecutions` from dispatching any in-flight queue items.
- **Transient Error vs Permanent Suppression:** Transient Resend failures retry up to `max_attempts = 3` with exponential backoff; active suppressions or invalid emails transition immediately to `"blocked_suppressed"` with zero retries.

---

### Implementation Tasks

| ID | Task & Output | Depends On | Owned Scope / Forbidden Scope | CLI Acceptance Checks |
|---|---|---|---|---|
| **T1** | **Pure Automations Domain, Timezone & Schedule Helpers** (`src/features/automations/{schemas,schedule}.ts`, `tests/automations-domain.test.ts`) | — | Owns: `src/features/automations/{schemas,schedule}.ts`, `tests/automations-domain.test.ts`. Leave untouched: `convex/`, `src/app/`, `src/components/`. | `pnpm tsc --noEmit` and `pnpm test` pass `automations-domain.test.ts` (IANA timezone check, offset/delay math, idempotency keys, exponential backoff, event date formatting) |
| **T2** | **Convex Automations Schema, Mutations, Sync Hook & Webhook Rollup** (`convex/schema.ts`, `convex/automationsMutations.ts`, `convex/sync.ts`, `convex/emailMutations.ts`, `src/features/automations/convexRef.ts`, `tests/convex-automations.test.ts`) | T1 | Owns: `convex/schema.ts`, `convex/automationsMutations.ts`, `convex/sync.ts`, `convex/emailMutations.ts`, `src/features/automations/convexRef.ts`, `tests/convex-automations.test.ts`. Leave untouched: `convex/functions.ts`, `src/app/`, `src/components/`. | `pnpm tsc --noEmit` and `pnpm test` pass `convex-automations.test.ts` & `convex-sync.test.ts` (RBAC `settings:manage` vs `automations:manage`, new-only sync enrollment, event-date move recalculation, pause cancels pending, retry reset clears `last_error`, webhook `STATUS_RANK` rollup) |
| **T3** | **Convex Cron Runner, Execution Node Action & Facade Export** (`convex/automations.ts`, `convex/crons.ts`, `convex/functions.ts`, `tests/convex-automations.test.ts`) | T2 | Owns: `convex/automations.ts`, `convex/crons.ts`, `convex/functions.ts`, `tests/convex-automations.test.ts`. Leave untouched: `src/app/`, `src/components/`, `convex/sync.ts`, `convex/email.ts`. | `pnpm tsc --noEmit` and `pnpm test` verify `processDueAutomations` / `runDueAutomationsNow` (atomic claim, Resend batch send, transient backoff retry, suppression blocking, disabled flow stop) |
| **T4** | **Automations Workspace UI (`/automations`) & Navigation** (`src/components/AutomationsView.tsx`, `src/app/automations/page.tsx`, `src/components/AppShell.tsx`) | T3 | Owns: `src/components/AutomationsView.tsx`, `src/app/automations/page.tsx`, `src/components/AppShell.tsx`. Leave untouched: `convex/`, `src/app/api/`. | `pnpm tsc --noEmit`, `pnpm lint`, `tests/ui-craft-guard.test.ts`, and `pnpm build` succeed cleanly |
| **T5** | **Full Phase 6 Verification Gate, Coverage Check & Graphify Sync** (`vitest.config.ts`, `graphify-out/graph.json`) | T1–T4 | Owns: adding Phase 6 modules to `vitest.config.ts`, running `tsc`, `lint`, `test:coverage`, `build`, `graphify update .`, and `graphify query`. | `pnpm tsc --noEmit`, `pnpm lint`, `pnpm test:coverage`, `pnpm build`, and `graphify update .` all pass cleanly |

---

### Verification Plan
Run all Phase 6 verification checks after T5:
1. `pnpm tsc --noEmit` — strict TypeScript check passes across `src/`, `convex/`, and `tests/`.
2. `pnpm lint` — ESLint passes with zero errors/warnings.
3. `pnpm test:coverage` — all Phase 1–6 unit, route, `convex-test`, and UI craft guard tests pass with `>= 80%` overall coverage.
4. `pnpm build` — Next.js 16 production build compiles `/`, `/participants`, `/campaigns`, `/automations`, `/email`, `/sync`, `/sign-in`, `/auth/*`, `/api/sync`, `/api/email`, and `Proxy`.
5. `graphify update .` and `graphify query "processDueAutomations"` — Graphify AST reflects all Phase 6 modules.

---

### Open Decisions
No blocking product or package decisions remain (`convex` `1.51.1` `cronJobs` + `resend` `6.42.0` batching + existing `email_templates` and RBAC permissions cover all requirements). Ready for user approval to begin **T1–T5**.
