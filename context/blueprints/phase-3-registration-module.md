# Phase 3 — Registration Module Implementation Blueprint

## Goal & Observable Behavior
Deliver the **Dashboard Overview**, **Searchable & Filterable Participant Directory**, **Participant Detail Drawer**, **Sync Status & Logs View**, and **Permission-Controlled CSV/JSON Export** backed by real Convex queries/mutations—while locking down existing Phase 1 `listRecentSyncLogs` behind server-side RBAC.

- **Inputs:**
  - Authenticated browser requests to `/`, `/participants`, and `/sync` (guarded by `src/proxy.ts`).
  - User search query (`name`, `email`, `phone`), filter controls (`email_status`, `origin`, `registration_source`, `team_department`, `referrer`, `only_duplicates`, date range), pagination controls, detail selection, and CSV/JSON export trigger.
- **Actions:**
  1. Compute live participant summary counts (`total`, `valid`, `missing`, `invalid`, `possible_duplicates`, `walk_ins`), source/department facets, and latest Sheet sync status from Convex (`convex/participants.ts`, `convex/sync.ts`).
  2. Filter, search, sort, and paginate participants cleanly via a pure, CLI-testable domain module (`src/features/participants/query.ts`), applying role-based projection (`participants:read` vs. `participants:read_minimal`).
  3. Inspect full participant normalized fields, duplicate linkage (`possible_duplicate_of`), and preserved `raw_fields` in a custom Headless UI detail dialog (`participants:read` only for `raw_fields`).
  4. Export filtered participants to RFC 4180 CSV (with spreadsheet formula-injection neutralization) or JSON via an authorized Convex mutation (`participants:export`) that records an `audit_logs` entry.
  5. Enforce `sync:read` RBAC on `convex/sync.ts:listRecentSyncLogs` so unauthenticated or `checkin_staff` callers cannot read operational sync logs.
- **Outputs:**
  - Pure domain modules: `src/features/participants/query.ts`, `src/features/participants/export.ts` + unit tests.
  - Convex backend: updated `convex/schema.ts` (participant indexes), `convex/participants.ts`, secured `convex/sync.ts:listRecentSyncLogs`, updated `convex/functions.ts`, updated `src/features/auth/convexRef.ts` / `src/features/participants/convexRef.ts` + `convex-test` integration tests.
  - Custom UI primitives & screens: `src/components/ui/{CustomSelect,SearchInput,DetailDialog}.tsx`, `src/components/AppShell.tsx`, updated `/` (`src/app/page.tsx`), `/participants` (`src/app/participants/page.tsx`), and `/sync` (`src/app/sync/page.tsx`).
- **Scope Boundaries:**
  - **In Scope (Phase 3):** Dashboard metrics, Participant table/search/filters/pagination/detail view, Sync status & log table, CSV/JSON export with audit log, securing `listRecentSyncLogs`, and UI craft compliance across mobile/desktop.
  - **Out of Scope (Deferred to Phase 4+):** Resend email sending/webhooks (Phase 4), manual campaigns (Phase 5), scheduled automations (Phase 6), attendance check-in & walk-in creation/Sheet write-back (Phase 7), and Staff Admin management UI (can be introduced alongside Settings/Ops or dedicated admin wave).

---

## Existing Context & Applicable Lessons
- **Owning Context Files:**
  - `context/project-overview.md` & `context/source-spec.md` (§4.1 Dashboard, §4.2 Registrations & Participants, §11 Reporting) — search name/email/phone, filter by date/referrer/source/department/email eligibility, preserve raw Sheet fields, surface duplicate flags without merging, never label stale sync data as live.
  - `docs/sheet-field-mapping.md` — exact `participants` fields (`sheet_id`, `full_name`, `email`, `normalized_email`, `email_status`, `phone`, `normalized_phone`, `registered_at`, `source_updated_at`, `referrer`, `registration_source`, `team_department`, `origin`, `possible_duplicate_of`, `raw_fields`).
  - `context/architecture.md` — server-side RBAC on every private read/write; `convex/functions.ts` contention hotspot.
  - `context/code-standards.md` — pure CLI-verifiable domain seams, `snake_case` DB fields, `>= 80%` test coverage, `pnpm tsc --noEmit`, `pnpm lint`, `pnpm test`, `pnpm build`.
  - `context/ui-tokens.md` & `context/ui-rules.md` — Confirmed PROJECT B.E.S.T design system (`#0033CC`/`#295BFF`, `#FF9900`, `Familjen Grotesk` + `Inter` + `JetBrains Mono`, zero native `<select>`/`window.confirm`, `>= 44px` tap targets, `>= 16px` mobile inputs, `transition-[transform,color,background-color,border-color]`, persistent header/bottom nav with layout-matched skeletons).
- **Verified Code State (`graphify query "participants"`):**
  - `convex/schema.ts` defines `participants` and `sync_logs`. `convex/sync.ts` defines `upsertParticipantsBatch` and `listRecentSyncLogs` (currently lacking `requireAuthorizedUser`!).
  - `convex/users.ts` exposes `requireAuthorizedUser(ctx, permission)`.
  - `tests/ui-craft-guard.test.ts` & `context/lessons.md` enforce `@import "tailwindcss" source("../");`, zero `transition-[...,colors]`, zero `transition-all`/`scale-0`/`ease-in`, and zero raw `<select>`/`window.alert|confirm|prompt`.

---

## Data, State & Server Authorization

### Schema Additions (`convex/schema.ts`)
Keep all existing tables and fields untouched; add two indexes to `participants` for clean summary/order queries:
- `.index("by_email_status", ["email_status"])`
- `.index("by_created_at", ["created_at"])`

### Server-Side Role Matrix Enforcement
- **`super_admin` & `admin`:**
  - Hold `"participants:read"`, `"participants:export"`, and `"sync:read"`.
  - Receive full participant directory records (including `raw_fields` on detail inspection), full dashboard + sync telemetry, `listRecentSyncLogs`, and `exportParticipantsData`.
- **`checkin_staff`:**
  - Hold `"participants:read_minimal"` only (no `"participants:read"`, no `"participants:export"`, no `"sync:read"`).
  - `listParticipants` and `getParticipantById` return minimal check-in lookup projection (omitting `raw_fields` and full export metadata).
  - Calling `exportParticipantsData` or `listRecentSyncLogs` throws `AuthorizationError` (`FORBIDDEN`) on the server—never merely hidden in the UI.
- **Unauthenticated / Disabled Callers:**
  - All Phase 3 queries/mutations (including `convex/sync.ts:listRecentSyncLogs`) call `requireAuthorizedUser(ctx, ...)` and fail immediately if unauthenticated or `status === "disabled"`.

---

## CLI-Verifiable Seams & Shared Interfaces

1. **`src/features/participants/query.ts`** (Pure TypeScript + `zod`, zero framework imports)
   - `ParticipantFilterSchema`: `search`, `email_status` (`all|valid|missing|invalid`), `origin` (`all|sheet|walk_in`), `registration_source`, `team_department`, `referrer`, `only_duplicates` (`boolean`), `date_from` / `date_to` (epoch ms), `page` (`>= 1`), `page_size` (`1..100`, default `25`).
   - `filterAndSearchParticipants(rows, filters)`: case-insensitive substring match across `full_name`, `email`, `normalized_email`, `phone`, `normalized_phone`, `sheet_id`; exact facet filtering; inclusive UTC date bounds (`registered_at ?? created_at`).
   - `paginateParticipants(rows, page, pageSize)`: returns `{ items, total_count, page, page_size, total_pages, has_next_page, has_prev_page }`.
   - `computeParticipantSummary(rows)`: returns totals (`total`, `valid_emails`, `missing_emails`, `invalid_emails`, `possible_duplicates`, `walk_ins`), top source/department counts, and sorted unique filter facet values (`sources`, `departments`, `referrers`).
   - `redactParticipantForMinimalRole(row)`: strips `raw_fields` and internal checksum metadata for `checkin_staff`.
   - `isSyncStale(lastCompletedAt, nowMs, thresholdMs)`: explicit staleness check so the UI never labels stale sync data as live.
2. **`src/features/participants/export.ts`** (Pure TypeScript, zero framework imports)
   - `serializeParticipantsCsv(rows)`: RFC 4180 CSV escaping (`"`, `,`, `\n`) + spreadsheet formula-injection neutralization (prefix values starting with `=`, `+`, `-`, `@`, `\t`, `\r` with `'`).
   - `serializeParticipantsJson(rows)`: clean structured JSON export array.
3. **`convex/participants.ts` & `convex/sync.ts`** (re-exported via `convex/functions.ts`)
   - `getDashboardSummary` (`query`): guarded by `requireAuthorizedUser(ctx, "participants:read_minimal")`.
   - `listParticipants` (`query`): guarded by `requireAuthorizedUser(ctx, "participants:read_minimal")`.
   - `getParticipantById` (`query`): guarded by `requireAuthorizedUser(ctx, "participants:read_minimal")`.
   - `exportParticipantsData` (`mutation`): guarded by `requireAuthorizedUser(ctx, "participants:export")`; validates filters, generates CSV or JSON payload, inserts `"participants.exported"` into `audit_logs`, and returns `{ format, filename, content, count }`.
   - `listRecentSyncLogs` (`query` in `convex/sync.ts`): guarded by `requireAuthorizedUser(ctx, "sync:read")`.

---

## UI Craft & States
- **Shared Persistent Navigation (`src/components/AppShell.tsx`):**
  - Keeps the `64px` sticky top bar (`BrandMark`, `.pb-circuit-hairline`, active route links `Overview` `/`, `Participants` `/participants`, role-gated `Sync Logs` `/sync`, role pill, `ThemeToggle`, `Sign out`) and mobile bottom bar (`env(safe-area-inset-bottom)`, `>= 44px` tap targets) solid across route switches.
- **Custom Non-Native Controls (`src/components/ui/`):**
  - `CustomSelect.tsx`: `@headlessui/react` `Listbox` styled with `--surface` popover (`rounded-xl`, `border-[var(--hairline-strong)]`), origin-aware `scale(0.95) -> scale(1)` `cubic-bezier(0.23, 1, 0.32, 1)` `180ms` transition, checkmark indicator, `>= 44px` trigger & option targets, and mobile-friendly max-height scrolling (`overscroll-behavior: contain`).
  - `SearchInput.tsx`: `16px` mobile font floor (`text-base sm:text-sm`), `h-11`, custom clear `X` button (`h-11 w-11`), instant typing with debounced query propagation (`200ms`).
  - `DetailDialog.tsx`: `@headlessui/react` `Dialog` panel (`rounded-2xl`, `overscroll-behavior: contain`) with `Escape`/backdrop close and explicit `h-11` close button.
- **Required Screen States (`/`, `/participants`, `/sync`):**
  - `loading`: persistent `AppShell` + layout-matched shimmer skeletons (4-card `kpi-row`, filter bar skeleton, `mtbl-wrap` row skeletons) with zero layout shift.
  - `empty`: clear message + `"Reset filters"` CTA when filtered empty, or `"Waiting for first Google Sheet sync"` when zero participants exist.
  - `populated`: clean `truncate` / `min-w-0` handling on long names, emails, and sync error strings; `JetBrains Mono` `tabular-nums` on counts, phone numbers, and timestamps; `#FF9900` (`--accent-warm-surface` / `--accent-warm-ink`) highlight badges for `possible_duplicate_of` and `walk_in`; clear `"Stale"` indicator when sync age exceeds threshold.
  - `validation / error` & `permission-limited`: non-destructive error banner with retry; `checkin_staff` sees minimal directory without export/sync controls (matching server enforcement).

---

## Observable Edge & Failure Cases
- **Long / Malformed Values:** Long names, multi-number phones, and `NIL`/`NILL` emails truncate cleanly without horizontal card overflow on `360px` mobile viewports.
- **CSV Formula Injection:** Participant names or referrers beginning with `=CMD(...)`, `+`, `-`, or `@` are neutralized in CSV exports.
- **Unauthenticated / Role Bypass:** Direct Convex calls to `listRecentSyncLogs` without auth or as `checkin_staff`, or to `exportParticipantsData` as `checkin_staff`, throw `AuthorizationError`.
- **Stale Sync Honesty:** Dashboard never labels an old or failed sync as `"Live"`—displays exact `last_synced_at` relative/UTC timestamp and failed/partial status badge.
- **Zero-Data Workspace:** Fresh deployment with 0 participants and 0 sync logs renders clean empty states without NaN percentages or crashes.

---

## Implementation Tasks

| ID | Task & Output | Depends On | Owned Scope / Forbidden Scope | CLI Acceptance Checks |
|---|---|---|---|---|
| **T1** | **Pure Participant Query, Summary & Export Domain** (`src/features/participants/query.ts`, `src/features/participants/export.ts`, `tests/participants-domain.test.ts`) | — | Owns: `src/features/participants/{query,export}.ts`, `tests/participants-domain.test.ts`. Leave untouched: `convex/`, `src/app/`, `src/components/`. | `pnpm test` runs `participants-domain.test.ts`: verifies search/filter combinations, pagination math, summary counts, minimal-role redaction, staleness check, and RFC 4180 + formula-safe CSV/JSON export |
| **T2** | **Convex Schema Indexes, Participant Functions, Secured Sync Logs & Integration Tests** (`convex/schema.ts`, `convex/participants.ts`, `convex/sync.ts`, `convex/functions.ts`, `src/features/participants/convexRef.ts`, `tests/convex-participants.test.ts`, `tests/convex-sync.test.ts`, `vitest.config.ts`) | T1 | Owns: `convex/*`, `src/features/participants/convexRef.ts`, `tests/convex-participants.test.ts`, `tests/convex-sync.test.ts`, `vitest.config.ts`. Leave untouched: `src/app/`, `src/components/`, `convex/auth.ts`. | `pnpm test:coverage` passes: verifies `listRecentSyncLogs` RBAC guard, `getDashboardSummary`, `listParticipants` pagination/filtering + `checkin_staff` redaction, `exportParticipantsData` RBAC + `audit_logs`, and all Phase 1–2 tests |
| **T3** | **Shared Persistent App Shell & Custom Headless UI Primitives** (`src/components/AppShell.tsx`, `src/components/ui/CustomSelect.tsx`, `src/components/ui/SearchInput.tsx`, `src/components/ui/DetailDialog.tsx`, `src/components/WorkspaceShell.tsx`) | T1 | Owns: `src/components/AppShell.tsx`, `src/components/ui/*`, `src/components/WorkspaceShell.tsx`. Leave untouched: `convex/`, `src/app/api/`, `src/features/auth/rbac.ts`. | `pnpm tsc --noEmit`, `pnpm lint`, and `tests/ui-craft-guard.test.ts` pass (zero native `<select>`, `transition-[...,colors]`, `transition-all`, `scale-0`, `ease-in`) |
| **T4** | **Live Dashboard Overview (`/`), Participant Directory (`/participants`) & Sync Logs (`/sync`)** (`src/app/page.tsx`, `src/app/participants/page.tsx`, `src/app/sync/page.tsx`) | T2, T3 | Owns: `src/app/page.tsx`, `src/app/participants/page.tsx`, `src/app/sync/page.tsx`. Leave untouched: `src/app/api/sync/route.ts`, `convex/sync.ts`. | `pnpm tsc --noEmit`, `pnpm lint`, `pnpm test`, and `pnpm build` succeed |
| **T5** | **UI Craft Guard, Graphify Sync & Full Phase 3 Gate** (`tests/ui-craft-guard.test.ts`, `graphify-out/graph.json`, `convex/_generated/*`) | T1–T4 | Owns: running `graphify update .`, `npx convex codegen` (if applicable) / full CLI suite, and verifying coverage `>= 80%`. | `pnpm tsc --noEmit`, `pnpm lint`, `pnpm test:coverage`, `pnpm build`, and `graphify update .` all pass cleanly |

---

## Verification Plan
Run all Phase 3 CLI verification commands after T5:
1. `pnpm tsc --noEmit` — strict TypeScript check passes across `src/`, `convex/`, and `tests/`.
2. `pnpm lint` — ESLint passes with zero errors/warnings.
3. `pnpm test:coverage` — all Phase 1, Phase 2, and Phase 3 domain + `convex-test` + UI guard tests pass with `>= 80%` coverage.
4. `pnpm build` — Next.js 16 production build compiles `/`, `/participants`, `/sync`, `/sign-in`, `/auth/*`, `/api/sync`, and `Proxy`.
5. `graphify update .` and `graphify query "listParticipants"` — Graphify AST reflects all Phase 3 modules.

---

## Open Decisions
None — all product fields, RBAC permissions, sync integrity rules, and visual design tokens are settled in `context/`. Reply to approve this blueprint and start Phase 3 execution (`T1`–`T5`).
