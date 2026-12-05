# Phase 1 — Source / Integration Implementation Blueprint

## Goal & Observable Behavior
Establish the **Google Sheets → Convex** registration ingestion pipeline and the minimal TypeScript + Convex + Vitest verification harness so Phase 1 can be tested end-to-end via fast CLI checks before building the Phase 2 Next.js UI and Auth foundation.

- **Inputs:**
  - Time-driven or manual push from Google Apps Script (`apps-script/Code.gs`) carrying Sheet header metadata, batch trigger metadata (`scheduled` | `manual` | `form_submit`), and registration rows.
  - Signed HTTP `POST` requests to `src/app/api/sync/route.ts` authenticated with a shared secret HMAC signature and timestamp window.
- **Actions:**
  1. Authenticate the Apps Script caller via constant-time HMAC-SHA256 verification and replay-window check.
  2. Validate batch and row payloads with Zod (`src/features/sync/schemas.ts`).
  3. Normalize emails (treating `NIL`/`NILL` and malformed addresses as invalid), phones, timestamps, and compute a deterministic fallback `row_checksum` when a stable Sheet ID is absent.
  4. Compare `source_updated_at` timestamps and record origin (`sheet` vs `walk_in`) so stale Sheet pushes never overwrite newer Convex data.
  5. Idempotently upsert `participants` in Convex, detect possible shared-email/phone duplicates without auto-merging, and write an auditable entry to `sync_logs`.
- **Outputs:**
  - Persisted `participants` and `sync_logs` records in Convex.
  - Structured JSON sync summary (`created_count`, `updated_count`, `skipped_count`, `failed_count`, `errors`, `sync_log_id`).
  - Documented Sheet field mapping (`docs/sheet-field-mapping.md`) and ready-to-paste Apps Script project (`apps-script/Code.gs`, `apps-script/appsscript.json`).
- **Scope Boundaries:**
  - **In Scope (Phase 1):** Minimal pnpm/TypeScript/Vitest/Convex scaffold, Sheet field mapping specification, Google Apps Script push code, pure sync domain module (`src/features/sync/`), Convex `participants` + `sync_logs` schema & sync mutation, HTTP sync adapter (`src/app/api/sync/route.ts`), deterministic unit + `convex-test` integration tests using sample registration fixtures, `context/library-docs.md` package-name fix (`resend` instead of `@resend/resend`), and initial `graphify update .` Day-0 bootstrap.
  - **Out of Scope (Deferred to Phase 2+):** Next.js App Router pages, Tailwind CSS UI, Convex Auth (`@convex-dev/auth`), Resend email sending, campaigns, automations, check-in UI, and walk-in Sheet write-back UI.

---

## Existing Context & Applicable Lessons
- **Owning Context Files:**
  - `context/project-overview.md` — Sheet Sync workflow (#1), domain rules (Sheet is source of truth; idempotent repeat syncs).
  - `context/source-spec.md` — Sections 4.2, 5, 8, 13, 14 (`NIL`/`NILL` invalid email handling, no auto-merge on shared email/phone, never rely solely on row numbers, inspect real Sheet headers before locking final column names).
  - `context/architecture.md` — Adapter isolation (`src/app/api/sync/route.ts`), contention hotspots (`src/app/api/sync/route.ts`, `convex/functions.ts`).
  - `context/code-standards.md` — TypeScript strict mode, Zod validation, `snake_case` DB fields, CLI-verifiable pure domain modules, Vitest behavioral tests, exact commands (`pnpm tsc --noEmit`, `pnpm lint`, `pnpm test`).
  - `context/library-docs.md` — Verified live npm versions (`convex@1.51.1`, `zod@4.6.7`, `vitest@5.1.2`, `convex-test@0.0.76`, `typescript@7.0.2`). Note: `context/library-docs.md` lists `@resend/resend` which returns 404 on npm; Phase 1 Task T1 heals that entry to `resend`.
- **Verified Workspace State:**
  - Day 0 pre-implementation: zero application source files, no `package.json`, no `graphify-out/graph.json`, and no `.git` repository initialized yet.
  - Companion skills (`graphify`, `ponytail`) and Python `graphifyy` (`0.9.126`) are installed and verified.
- **Applicable `context/lessons.md` Guards:** None recorded yet (Day 0).

---

## Data, State & Server Authorization

### Convex Schema (`convex/schema.ts` — Phase 1 Subset)
Following `context/code-standards.md` (`snake_case` for DB fields):

1. **`participants`**
   - `sheet_id`: `v.string()` (canonical source ID from Sheet, or deterministic `checksum:<sha256>` fallback if Sheet lacks an explicit ID column)
   - `row_checksum`: `v.string()` (SHA-256 hash of normalized mapped fields for idempotent no-op detection)
   - `first_name`: `v.optional(v.string())`
   - `last_name`: `v.optional(v.string())`
   - `full_name`: `v.string()`
   - `email`: `v.optional(v.string())` (raw trimmed value)
   - `normalized_email`: `v.optional(v.string())` (lowercased valid email; omitted when invalid/missing)
   - `email_status`: `v.union(v.literal("valid"), v.literal("missing"), v.literal("invalid"))`
   - `phone`: `v.optional(v.string())`
   - `normalized_phone`: `v.optional(v.string())`
   - `registered_at`: `v.optional(v.number())` (UTC epoch ms)
   - `source_updated_at`: `v.number()` (UTC epoch ms used for stale-write protection)
   - `referrer`: `v.optional(v.string())`
   - `registration_source`: `v.optional(v.string())`
   - `team_department`: `v.optional(v.string())`
   - `consent_marketing`: `v.optional(v.boolean())`
   - `origin`: `v.union(v.literal("sheet"), v.literal("walk_in"))`
   - `possible_duplicate_of`: `v.optional(v.id("participants"))`
   - `raw_fields`: `v.record(v.string(), v.string())` (preserves unmapped real Sheet columns without schema churn)
   - `last_synced_at`: `v.number()`
   - `created_at`: `v.number()`
   - `updated_at`: `v.number()`
   - **Indexes:** `by_sheet_id` (`["sheet_id"]`), `by_normalized_email` (`["normalized_email"]`), `by_normalized_phone` (`["normalized_phone"]`)

2. **`sync_logs`**
   - `trigger`: `v.union(v.literal("scheduled"), v.literal("manual"), v.literal("form_submit"))`
   - `sheet_name`: `v.string()`
   - `status`: `v.union(v.literal("success"), v.literal("partial"), v.literal("failed"))`
   - `started_at`: `v.number()`
   - `completed_at`: `v.number()`
   - `total_rows`: `v.number()`
   - `created_count`: `v.number()`
   - `updated_count`: `v.number()`
   - `skipped_count`: `v.number()`
   - `failed_count`: `v.number()`
   - `errors`: `v.array(v.object({ row_key: v.string(), message: v.string() }))`
   - `initiator`: `v.string()`
   - **Indexes:** `by_started_at` (`["started_at"]`)

### Sync Integrity & Authorization Invariants
- **Apps Script Authentication (`src/features/sync/auth.ts`):** Verify `X-Sync-Timestamp` (must be within ±300 seconds of server time to block replay) and `X-Sync-Signature` (`HMAC-SHA256(secret, "${timestamp}.${rawBody}")`) using `crypto.timingSafeEqual`. Reject missing/invalid secrets or signatures with HTTP `401` before parsing rows.
- **Sync Integrity (Stale Data Guard):** On repeat or out-of-order syncs:
  - If an existing participant has `row_checksum === incoming.row_checksum`, skip write (`skipped_count++`) for idempotency.
  - If `incoming.source_updated_at < existing.source_updated_at`, do **not** overwrite newer Convex data; record as skipped with conflict notice.
  - Never auto-merge rows that share an email or phone under different `sheet_id`s; flag `possible_duplicate_of` instead.
- **Secrets Hygiene:** `SYNC_SHARED_SECRET` lives only in Apps Script `PropertiesService` and server environment variables—never in Sheet cells or client bundles.

---

## CLI-Verifiable Seams & Shared Interfaces

1. **`src/features/sync/schemas.ts`**
   - Zod v4 schemas for `SyncBatchPayloadSchema`, `SheetRowInputSchema`, and `NormalizedParticipantSchema`.
2. **`src/features/sync/normalize.ts`**
   - `normalizeEmail(raw?: string)` → `{ raw?: string; normalized?: string; status: "valid" | "missing" | "invalid" }` (explicitly classifies `NIL`, `NILL`, `N/A`, `-`, empty, and malformed strings).
   - `normalizePhone(raw?: string)` → strips formatting while preserving leading `+`.
   - `resolveSheetId(row, rowChecksum)` → uses explicit `sheet_id` when present, otherwise deterministic `checksum:<hash>` (never row index).
   - `computeRowChecksum(mappedFields)` → canonical SHA-256 hex digest.
3. **`src/features/sync/conflict.ts`**
   - `decideSyncAction(existing, incoming)` → returns `"create" | "update" | "skip_unchanged" | "skip_stale"`.
4. **`src/features/sync/auth.ts`**
   - `signSyncPayload(rawBody, secret, timestampSec)` and `verifySyncSignature({ rawBody, signatureHeader, timestampHeader, secret, nowMs })`.
5. **`convex/sync.ts` & `convex/functions.ts`**
   - `upsertParticipantsBatch` mutation taking validated batch + normalized rows, performing atomic per-row conflict checks, duplicate flagging, and writing the `sync_logs` record.
   - `convex/functions.ts` re-exports public sync endpoints cleanly (single contention owner).
6. **`src/app/api/sync/route.ts`**
   - Web-standard `POST(request: Request)` adapter with injectable Convex executor (`handleSyncPost(request, deps)`) so both unit/integration tests and the Phase 2 Next.js App Router execute the exact same boundary code without mocks replacing domain logic.

---

## UI Craft & States
_Not applicable for Phase 1._ Phase 1 is pure backend/integration scaffolding (zero UI screens). The one-time Visual Identity Check in `context/ui-tokens.md` will trigger when blueprinting Phase 3 (the first UI screen phase).

---

## Observable Edge & Failure Cases
- **Invalid/Placeholder Emails:** `NIL`, `NILL`, `none`, whitespace-only, or malformed emails are stored with `email_status: "invalid"` (or `"missing"` when blank) and `normalized_email: undefined`, never throwing away the participant row.
- **Missing Stable Sheet ID:** Rows lacking an explicit ID fall back to a deterministic content-based `checksum:<hash>` (and Apps Script assigns/tracks stable IDs where possible) rather than brittle Sheet row numbers.
- **Duplicate Shared Email/Phone:** Two distinct `sheet_id` rows sharing an email or phone are both preserved (`possible_duplicate_of` linked to the first match) rather than silently overwriting one registrant.
- **Idempotent Repeat Sync:** Re-posting the identical batch twice produces `created_count` on run 1 and `skipped_count === total_rows` (`0` new rows, `0` overwrites) on run 2, with a `sync_logs` entry for each run.
- **Stale Timestamp / Replay Attack:** Outdated `source_updated_at` is skipped without overwriting newer data; expired `X-Sync-Timestamp` (>5 min skew) or invalid `X-Sync-Signature` returns HTTP `401`.
- **Partial Row Failure:** Invalid individual rows (e.g., missing required `full_name`) increment `failed_count` and log `{ row_key, message }` in `sync_logs.errors` without crashing valid rows in the same batch.

---

## Implementation Tasks

| ID | Task & Output | Depends On | Owned Scope / Forbidden Scope | CLI Acceptance Checks |
|---|---|---|---|---|
| **T1** | **Workspace & Toolchain Bootstrap + Doc Heal** (`package.json`, `tsconfig.json`, `vitest.config.ts`, `eslint.config.mjs`, `.env.example`, `context/library-docs.md`) | — | Owns: root toolchain config, `context/library-docs.md` (`@resend/resend` → `resend`). Leave untouched: `context/blueprints/`, `context/progress-tracker.md`, UI tokens/rules. | `pnpm tsc --noEmit` & `pnpm lint` succeed on empty/stub project |
| **T2** | **Sheet Field Mapping Spec & Sample Fixture** (`docs/sheet-field-mapping.md`, `tests/fixtures/sample-sheet-rows.json`) | T1 | Owns: `docs/sheet-field-mapping.md`, `tests/fixtures/sample-sheet-rows.json`. Leave untouched: `convex/`, `src/`. | JSON fixture validates against schema in T3; mapping doc covers all candidate fields & edge rules (`NIL`/`NILL`, checksum fallback) |
| **T3** | **Pure Sync Domain & HMAC Auth Module** (`src/features/sync/schemas.ts`, `normalize.ts`, `conflict.ts`, `auth.ts`, `service.ts`, `tests/sync-domain.test.ts`) | T1, T2 | Owns: `src/features/sync/**`, `tests/sync-domain.test.ts`. Leave untouched: `convex/`, `src/app/api/sync/route.ts`. | `pnpm test` runs `sync-domain.test.ts`: verifies `NIL`/`NILL` classification, checksum determinism, stale timestamp rejection, HMAC valid/expired/tampered cases |
| **T4** | **Convex Schema, Sync Mutation & Integration Tests** (`convex/schema.ts`, `convex/sync.ts`, `convex/functions.ts`, `tests/convex-sync.test.ts`) | T3 | Owns: `convex/schema.ts`, `convex/sync.ts`, `convex/functions.ts`, `tests/convex-sync.test.ts`. Leave untouched: `src/app/api/sync/route.ts`, `apps-script/`. | `pnpm test` runs `convex-sync.test.ts` via `convex-test`: verifies sample rows upserted, idempotent repeat sync (`skipped_count`), duplicate flagging, stale-write protection, and `sync_logs` creation |
| **T5** | **Sync HTTP Adapter & Route Tests** (`src/app/api/sync/route.ts`, `tests/sync-route.test.ts`) | T3, T4 | Owns: `src/app/api/sync/route.ts`, `tests/sync-route.test.ts`. Leave untouched: `convex/`, `apps-script/`. | `pnpm test` runs `sync-route.test.ts`: verifies 401 on invalid/expired HMAC, 400 on malformed JSON/schema, 200 signed batch persisting to Convex via `convex-test` |
| **T6** | **Google Apps Script Push Client** (`apps-script/Code.gs`, `apps-script/appsscript.json`, `apps-script/README.md`) | T2, T5 | Owns: `apps-script/**`. Leave untouched: `src/`, `convex/`, `tests/`. | Payload shape, signature format (`HMAC-SHA256` of `${ts}.${body}`), and headers in `Code.gs` match `src/features/sync/auth.ts` & `schemas.ts` (verified via structural check/test) |
| **T7** | **Day-0 Graphify Index & Full Phase 1 Gate** (`graphify-out/graph.json`) | T1–T6 | Owns: running `graphify update .` and final verification commands. Leave untouched: source files unless repairing a gate failure. | `pnpm tsc --noEmit`, `pnpm lint`, `pnpm test`, and `graphify query "upsertParticipantsBatch"` all succeed cleanly |

---

## Verification Plan
Run all Phase 1 CLI verification commands after T7:
1. `pnpm tsc --noEmit` — strict TypeScript check passes with zero errors.
2. `pnpm lint` — ESLint passes cleanly across `src/`, `convex/`, and `tests/`.
3. `pnpm test` — Vitest unit + `convex-test` integration + HTTP route adapter tests pass with zero skipped tests and >= 80% coverage on `src/features/sync/`.
4. `graphify update .` and `graphify query "upsertParticipantsBatch"` — Day-0 Graphify AST graph created and queryable with 0 LLM tokens.

---

## Open Decisions (Non-Blocking Defaults Recommended)
1. **Actual Event Sheet Column Headers & Stable ID:** No sample CSV of the live event Sheet is in the workspace yet (`context/source-spec.md` §14.1).
   - **Recommended Default:** Proceed now with the flexible canonical mapping (`sheet_id` with deterministic content-checksum fallback + `raw_fields` catch-all map) and sample fixture `tests/fixtures/sample-sheet-rows.json`. As soon as you share the live Sheet headers (or a 3-row anonymized CSV), we can lock the exact header aliases in `docs/sheet-field-mapping.md` without breaking the Convex schema.
2. **Sync Trigger Method:** Apps Script scheduled push (every 1–2 min) + manual menu trigger, with optional `onFormSubmit` hook if registration uses Google Forms.
3. **Git Initialization:** This folder is not a Git repository yet (`git status` fails). Recommended: run `git init` after Phase 1 approval so branch/diff tracking works cleanly for `/review`.
