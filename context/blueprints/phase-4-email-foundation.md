# Phase 4 — Email Foundation Implementation Blueprint

## Goal & Observable Behavior
Establish the transactional **Resend** email foundation for **B.E.S.T Event Hub** (`resend` `6.42.0`) using Resend's default shared sender domain (`no custom DNS required`), server-side suppression enforcement, signed webhook ingestion, and an operator **Email Foundation** console (`/email`)—so Phases 5 (Campaigns) and 6 (Automations) can dispatch reliably with zero suppressed or invalid-address leakage.

- **Inputs:**
  - Authenticated `super_admin` / `admin` actions on `/email`: send a test email (`to`, `subject`, `html` or preset body), manually suppress or unsuppress an address, and filter email logs/suppressions.
  - Signed HTTP `POST /api/email` webhook requests from Resend carrying `svix-id`, `svix-timestamp`, and `svix-signature` headers over the raw JSON body (`email.sent`, `email.delivered`, `email.delivery_delayed`, `email.bounced`, `email.complained`).
- **Actions:**
  1. Install `resend` (`^6.42.0`) and isolate provider calls inside project-owned adapters (`src/features/email/adapter.ts`, `src/app/api/email/route.ts`, `convex/email.ts`).
  2. Enforce pre-send email eligibility and suppression checks (`email_status === "valid"` when linked to a participant, valid RFC format, and no active record in `email_suppressions`) before invoking Resend.
  3. Send test emails via an authenticated Convex Node action (`convex/email.ts:sendTestEmail`), storing `provider_message_id` and outcome status in `email_logs` and recording `"email.test_sent"` in `audit_logs`.
  4. Receive and verify Resend webhook deliveries at `POST /api/email` (`src/app/api/email/route.ts`, bypassed in `src/proxy.ts`), enforce `svix-id` idempotency in `email_events`, update matching `email_logs`, and auto-upsert `bounced` / `complained` recipients into `email_suppressions`.
  5. Document shared-domain sender behavior, webhook endpoint URL, subscribed events, and env vars in `docs/email-domain-setup.md` and `.env.example`.
- **Outputs:**
  - Pure domain modules & adapter: `src/features/email/{schemas,eligibility,webhook,adapter,convexRef}.ts` + unit tests (`tests/email-domain.test.ts`).
  - Route & proxy updates: `src/app/api/email/route.ts`, updated `src/proxy.ts` + integration tests (`tests/email-route.test.ts`, `tests/proxy-auth.test.ts`).
  - Convex schema & functions: updated `convex/schema.ts`, `convex/emailMutations.ts`, `convex/email.ts`, updated `convex/functions.ts` + integration tests (`tests/convex-email.test.ts`).
  - UI & navigation: `src/components/EmailFoundationView.tsx`, `src/app/email/page.tsx`, updated `src/components/AppShell.tsx`, updated `tests/ui-craft-guard.test.ts`.
  - Docs & env template: `docs/email-domain-setup.md`, `.env.example`.
- **Scope Boundaries:**
  - **In Scope (Phase 4):** `resend` SDK integration (`RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, optional `RESEND_FROM_EMAIL`), pre-send suppression blocking, signed webhook verification + idempotency, Email Foundation console (`/email`), self-service `"Forgot password?"` email recovery on `/sign-in` (`10`-minute single-use SHA-256 hashed tokens), and domain verification doc.
  - **Out of Scope (Deferred to Phase 5–6):** Bulk campaign creation/audience builder & reusable template library (Phase 5), and scheduled/timed automations & retries (Phase 6).

---

## Existing Context & Applicable Lessons
- **Owning Context Files:**
  - `context/project-overview.md` & `context/source-spec.md` (§2 Email Sender Domain = **Resend default shared domain**, reject custom DNS/sub-domain; §4.3/§4.4 invalid/suppressed exclusion, webhook signature verification, audit trail).
  - `context/architecture.md` & `context/library-docs.md` — `resend` (`^6.42.0`) isolated behind `src/app/api/email/route.ts` and server/Convex modules; never expose `RESEND_API_KEY` or `RESEND_WEBHOOK_SECRET` to client bundles; sequence contention zones (`src/app/api/email/route.ts`, `convex/functions.ts`).
  - `context/code-standards.md` — strict TypeScript, Zod validation, `snake_case` DB fields, `>= 80%` test coverage, behavior-first tests (`pnpm tsc --noEmit`, `pnpm lint`, `pnpm test:coverage`, `pnpm build`).
  - `context/ui-tokens.md`, `context/ui-rules.md`, & `context/lessons.md` — `#0033CC`/`#295BFF` + `#FF9900`, custom `@headlessui/react` controls (`CustomSelect`, `SearchInput`, `DetailDialog`), `>= 44px` tap targets, `>= 16px` mobile inputs, `transition-[transform,color,background-color,border-color]`, `block` on truncated text, and `ctx.db.replace` or full patch semantics where optional fields clear.
- **Verified Code State (`graphify query "email"` & repo inspection):**
  - `convex/schema.ts` defines `users`, `audit_logs`, `participants` (with `email_status` + `by_normalized_email`), and `sync_logs`.
  - `src/features/auth/rbac.ts` already grants `"campaigns:manage"` to `super_admin` and `admin`, and denies it to `checkin_staff`.
  - `src/proxy.ts` currently bypasses `/api/sync`, `/auth/`, `/_next/`, `/favicon.ico`; `/api/email` must be added to `PUBLIC_PASSTHROUGH_PREFIXES` and `config.matcher` so Resend's webhook `POST` reaches `src/app/api/email/route.ts` for Svix signature verification.
  - `.env.local` currently contains `RESEND_API_KEY` (`len: 36`) and empty `RESEND_WEBHOOK_SECRET` (to be filled after creating the webhook in Resend pointing at `https://proect-best.vercel.app/api/email`).

---

## Data, State & Server Authorization

### Schema Additions (`convex/schema.ts`)
Keep all existing tables untouched; add three tables with `snake_case` fields:

1. **`email_suppressions`**
   - `normalized_email`: `v.string()`
   - `reason`: `v.union(v.literal("bounced"), v.literal("complained"), v.literal("unsubscribed"), v.literal("manual"))`
   - `active`: `v.boolean()`
   - `source_event_id`: `v.optional(v.string())` *(Resend `svix-id` when triggered by webhook)*
   - `provider_message_id`: `v.optional(v.string())`
   - `note`: `v.optional(v.string())`
   - `created_by`: `v.optional(v.id("users"))`
   - `created_at`: `v.number()`, `updated_at`: `v.number()`
   - Indexes: `.index("by_normalized_email", ["normalized_email"])`, `.index("by_active_updated_at", ["active", "updated_at"])`

2. **`email_logs`**
   - `recipient_email`: `v.string()`, `normalized_email`: `v.string()`
   - `participant_id`: `v.optional(v.id("participants"))`
   - `kind`: `v.union(v.literal("test"), v.literal("campaign"), v.literal("automation"), v.literal("auth_recovery"))`
   - `subject`: `v.string()`, `from_address`: `v.string()`
   - `status`: `v.union(v.literal("queued"), v.literal("sent"), v.literal("delivered"), v.literal("delivery_delayed"), v.literal("bounced"), v.literal("complained"), v.literal("blocked_suppressed"), v.literal("failed"))`
   - `provider_message_id`: `v.optional(v.string())`
   - `error_message`: `v.optional(v.string())`
   - `idempotency_key`: `v.optional(v.string())`
   - `sent_by`: `v.optional(v.id("users"))`
   - `created_at`: `v.number()`, `updated_at`: `v.number()`
   - Indexes: `.index("by_provider_message_id", ["provider_message_id"])`, `.index("by_idempotency_key", ["idempotency_key"])`, `.index("by_created_at", ["created_at"])`

3. **`email_events`** *(webhook replay / Svix idempotency ledger)*
   - `svix_id`: `v.string()`
   - `event_type`: `v.string()`
   - `provider_message_id`: `v.optional(v.string())`
   - `recipient_email`: `v.optional(v.string())`
   - `payload_summary`: `v.record(v.string(), v.string())`
   - `occurred_at`: `v.number()`, `received_at`: `v.number()`
   - Index: `.index("by_svix_id", ["svix_id"])`, `.index("by_received_at", ["received_at"])`

### Server-Side Role & Webhook Security Enforcement
- **Staff Operations (`/email` UI & Convex queries/mutations/actions):**
  - `listEmailDashboard` (`query`), `upsertManualSuppression` (`mutation`), `setSuppressionStatus` (`mutation`), and `sendTestEmail` (`action`) all enforce `requireAuthorizedUser(ctx, "campaigns:manage")` on the server (`super_admin` and `admin` allowed; `checkin_staff` and unauthenticated/disabled callers rejected with `AuthorizationError`).
- **Webhook Security (`POST /api/email` → `convex/email.ts:ingestResendWebhook`):**
  - `src/app/api/email/route.ts` reads exact raw text via `await request.text()` (never `req.json()` before verifying!) and extracts `svix-id`, `svix-timestamp`, and `svix-signature`.
  - Verifies signature via `resend.webhooks.verify(...)` against `RESEND_WEBHOOK_SECRET` (returns `401`/`400` JSON on missing headers, invalid signature, or malformed JSON).
  - Forwards raw payload + Svix headers to `convex/email.ts:ingestResendWebhook` (`"use node"` action), which **re-verifies** the Svix signature using Convex's `RESEND_WEBHOOK_SECRET` before invoking `internalMutation` `emailMutations:recordResendWebhookEvent`. Therefore, unauthenticated callers hitting Convex directly cannot forge webhook events or suppressions.
  - `recordResendWebhookEvent` checks `email_events.by_svix_id`: duplicate `svix_id` returns `{ deduplicated: true }` with zero duplicate mutations. `email.bounced` and `email.complained` automatically activate suppression rows in `email_suppressions` and update matching `email_logs`.

---

## CLI-Verifiable Seams & Shared Interfaces
1. **`src/features/email/schemas.ts`** (Pure TypeScript + Zod)
   - `TestEmailRequestSchema`, `ManualSuppressionSchema`, `ResendWebhookEventSchema`, `RESEND_DEFAULT_FROM = "PROJECT B.E.S.T <onboarding@resend.dev>"`.
   - `resolveFromAddress(configuredFrom)`: validates non-empty env override or falls back safely to Resend's default shared sender.
2. **`src/features/email/eligibility.ts`** (Pure TypeScript, zero framework imports)
   - `normalizeEmailAddress(email)`: trims, lowercases, validates syntax.
   - `evaluateEmailEligibility({ email, participantEmailStatus, activeSuppression })`: returns `{ eligible: true, normalizedEmail }` or `{ eligible: false, reason: "INVALID_EMAIL" | "PARTICIPANT_EMAIL_UNUSABLE" | "SUPPRESSED", suppressionReason? }`.
   - `formatSuppressionNote(eventType, detail)`: deterministic audit/suppression summary string.
3. **`src/features/email/webhook.ts`** & **`src/features/email/adapter.ts`**
   - `verifyResendWebhookSignature({ payload, headers, webhookSecret })` wrapping `resend.webhooks.verify(...)` and `extractSvixHeaders(headers)`.
   - `mapResendEventToOutcome(event)`: maps Resend event types (`email.sent`, `email.delivered`, `email.delivery_delayed`, `email.bounced`, `email.complained`) into normalized `email_logs` status updates and suppression triggers (`bounced` / `complained`).
   - `sendViaResend({ apiKey, from, to, subject, html, text, idempotencyKey })`: clean provider adapter using `new Resend(apiKey).emails.send(...)` with explicit error normalization.
4. **`src/app/api/email/route.ts`** & **`src/proxy.ts`**
   - Export testable `handleEmailWebhookPost(request, deps)` (`SyncRouteDeps` pattern from `src/app/api/sync/route.ts`) + `POST`.
   - Update `src/proxy.ts` (`PUBLIC_PASSTHROUGH_PREFIXES` and `config.matcher`) to bypass `/api/email` while keeping all dashboard pages behind Convex Auth.
5. **`convex/emailMutations.ts` & `convex/email.ts`** (re-exported cleanly via `convex/functions.ts`)
   - Public queries/mutations (`listEmailDashboard`, `upsertManualSuppression`, `setSuppressionStatus`), internal helpers (`resolveSendGuard`, `recordEmailSendOutcome`, `recordResendWebhookEvent`), and `"use node"` Node actions (`sendTestEmail`, `ingestResendWebhook`).

---

## UI Craft & States (`/email` — `src/components/EmailFoundationView.tsx`)
- **Persistent Shell Integration (`src/components/AppShell.tsx`):**
  - Add `"Email"` (`/email`, `Mail` icon from `lucide-react`) visible strictly when `currentUser.permissions.includes("campaigns:manage")` (`super_admin` & `admin` only — hidden for `checkin_staff`, backed by server RBAC).
- **Layout & Controls (`context/ui-tokens.md`, `context/ui-rules.md`):**
  - **KPI Telemetry Row (4 cards):** `Sent (24h/Total)`, `Delivered`, `Blocked / Bounced`, `Active Suppressions` (`JetBrains Mono` `tabular-nums`).
  - **Shared Domain & Test Email Panel:** Displays active sender (`onboarding@resend.dev` shared domain or configured `RESEND_FROM_EMAIL`) + webhook status indicator, recipient email input (`text-base sm:text-sm`, `h-11`), subject input, message textarea, and single solid `--primary` **"Send test email"** button with pending state and inline feedback banner (`--ok` / `--err`, including clear blocked-suppression alert if suppressed).
  - **Suppression Registry Panel:** `SearchInput` + `CustomSelect` reason filter (`all`, `bounced`, `complained`, `unsubscribed`, `manual`), custom add-suppression trigger, and responsive table/cards with **"Reactivate"** / **"Suppress"** button confirming destructive unsuppress via `@headlessui/react` `DetailDialog` (zero `window.confirm`).
  - **Recent Email & Webhook Logs Table:** Scannable log rows (`recipient`, `kind`, `status` badge, `provider_message_id`, `timestamp`) + click-to-inspect `DetailDialog` showing event metadata and raw failure notes.
- **All 5 States:** `loading` (layout-matched KPI + panel + table skeletons inside `AppShell`), `empty` ("No email activity recorded yet" / "No suppressed addresses"), `populated`, `validation / error` (inline field & banner errors), and `permission-limited` (`checkin_staff` gets clear access-denied guard if navigating directly to `/email`).

---

## Observable Edge & Failure Cases
- **Suppressed / Invalid Address Block:** Attempting `sendTestEmail` to an address with an active `email_suppressions` row (or a participant whose `email_status` is `"invalid"` / `"missing"`) records `"blocked_suppressed"` in `email_logs` and returns a clear user-facing explanation **without** calling Resend.
- **Resend Webhook Replay & Tampered Signatures:** Missing `svix-*` headers or altered request bodies return HTTP `400`/`401` with zero DB writes; replaying an already-processed `svix-id` returns `200 { ok: true, deduplicated: true }` with zero duplicate suppressions or log mutations.
- **Resend Sandbox / Shared-Domain Rejection:** If Resend returns a `4xx` validation/sandbox restriction (e.g., Resend free-tier unverified-domain recipient restriction to the account owner email), `sendTestEmail` catches the SDK error cleanly, stores `"failed"` + `error_message` in `email_logs`, and surfaces an actionable banner without crashing or leaking `RESEND_API_KEY`.
- **Role Bypass Attempt:** Direct Convex calls from `checkin_staff` to `listEmailDashboard`, `sendTestEmail`, `upsertManualSuppression`, or `setSuppressionStatus` fail on the server with `AuthorizationError` (`FORBIDDEN`).

---

## Implementation Tasks

| ID | Task & Output | Depends On | Owned Scope / Forbidden Scope | CLI Acceptance Checks |
|---|---|---|---|---|
| **T1** | **Install `resend` & Build Pure Email Domain + Webhook Adapter** (`package.json`, `src/features/email/{schemas,eligibility,webhook,adapter}.ts`, `tests/email-domain.test.ts`, `.env.example`, `docs/email-domain-setup.md`) | — | Owns: `src/features/email/{schemas,eligibility,webhook,adapter}.ts`, `tests/email-domain.test.ts`, `.env.example`, `docs/email-domain-setup.md`. Leave untouched: `convex/`, `src/app/`, `src/components/`. | `pnpm tsc --noEmit` and `pnpm test` pass `email-domain.test.ts` (suppression/invalid blocking, Svix verification pass/fail, event mapping, shared-domain sender resolution) |
| **T2** | **Convex Email Schema, Suppressions/Logs Functions & Node Actions** (`convex/schema.ts`, `convex/emailMutations.ts`, `convex/email.ts`, `convex/functions.ts`, `src/features/email/convexRef.ts`, `tests/convex-email.test.ts`) | T1 | Owns: `convex/*`, `src/features/email/convexRef.ts`, `tests/convex-email.test.ts`. Leave untouched: `src/app/`, `src/components/`, `convex/auth.ts`, `convex/sync.ts`. | `pnpm tsc --noEmit` and `pnpm test` pass `convex-email.test.ts`: RBAC enforcement (`super_admin`/`admin` vs `checkin_staff`), suppression persistence & block guard, `svix_id` webhook deduplication, bounce/complaint auto-suppression |
| **T3** | **Resend Webhook Route & Proxy Bypass** (`src/app/api/email/route.ts`, `src/proxy.ts`, `tests/email-route.test.ts`, `tests/proxy-auth.test.ts`) | T1, T2 | Owns: `src/app/api/email/route.ts`, `src/proxy.ts`, `tests/email-route.test.ts`, `tests/proxy-auth.test.ts`. Leave untouched: `src/app/api/sync/route.ts`, `src/components/`. | `pnpm test` passes `email-route.test.ts` & `proxy-auth.test.ts` (`POST /api/email` raw-body signature pass/reject, `/api/email` proxy bypass preserved, dashboard routes still auth-gated) |
| **T4** | **Email Foundation Console UI & Navigation** (`src/components/EmailFoundationView.tsx`, `src/app/email/page.tsx`, `src/components/AppShell.tsx`) | T2, T3 | Owns: `src/components/EmailFoundationView.tsx`, `src/app/email/page.tsx`, `src/components/AppShell.tsx`. Leave untouched: `convex/`, `src/app/api/`. | `pnpm tsc --noEmit`, `pnpm lint`, `tests/ui-craft-guard.test.ts`, and `pnpm build` succeed cleanly |
| **T5** | **Self-Service Forgot Password Email Recovery** (`convex/schema.ts`, `convex/auth.ts`, `convex/emailMutations.ts`, `convex/email.ts`, `convex/functions.ts`, `src/features/email/passwordReset.ts`, `src/features/auth/convexRef.ts`, `src/app/sign-in/page.tsx`, `tests/convex-email.test.ts`) | T1, T2 | Owns: password-reset token table/helpers, `requestPasswordReset` + `completePasswordReset`, `/sign-in` reset flow UI, and unit/`convex-test` tests. Leave untouched: `src/app/api/`, `src/components/EmailFoundationView.tsx`. | `pnpm test` verifies 10-min expiry, single-use SHA-256 token hashing, non-enumerating email response, session revocation, and password policy |
| **T6** | **Full Phase 4 Verification Gate, Live Env Sync & Graphify Update** (`tests/ui-craft-guard.test.ts`, `graphify-out/graph.json`, `convex/_generated/*`) | T1–T5 | Owns: running full verification suite, `graphify update .`, syncing Convex & Vercel env vars, and confirming `>= 80%` coverage. | `pnpm tsc --noEmit`, `pnpm lint`, `pnpm test:coverage`, `pnpm build`, and `graphify update .` all pass cleanly |

---

## Verification Plan
Run all Phase 4 CLI verification commands after T6:
1. `pnpm tsc --noEmit` — strict TypeScript check passes across `src/`, `convex/`, and `tests/`.
2. `pnpm lint` — ESLint passes with zero errors/warnings.
3. `pnpm test:coverage` — all Phase 1–4 unit, route, `convex-test`, and UI craft guard tests pass with `>= 80%` coverage.
4. `pnpm build` — Next.js 16 production build compiles `/`, `/participants`, `/sync`, `/email`, `/sign-in`, `/auth/*`, `/api/sync`, `/api/email`, and `Proxy`.
5. `graphify update .` and `graphify query "sendTestEmail"` — Graphify AST reflects all Phase 4 modules.

---

## Open Decisions
Approved by user (`T1`–`T6`, including self-service Forgot Password email recovery on `/sign-in`).
