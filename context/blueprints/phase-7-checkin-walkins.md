# Phase 7 — Check-in & Walk-ins Implementation Blueprint

### Goal & Observable Behavior
Deliver the dedicated **Attendance Check-in & Walk-in Registration** module for **B.E.S.T Event Hub** across phone, tablet, and desktop viewports—enforcing atomic duplicate check-in protection, minimum-field `checkin_staff` redaction, authorized attendance corrections, walk-in duplicate match warnings, **Google Sheet write-back** (`walk_in_writebacks` + `POST /api/checkin` + `apps-script/Code.gs`), and live attendance telemetry (`registered`, `checked_in`, `not_checked_in`, `walk_ins`, `attendance_pct`) on `/checkin` and the Overview dashboard.

- **Inputs:**
  - `super_admin`, `admin`, and `checkin_staff` (`attendance:checkin`, `walkin:create`) actions on `/checkin`:
    - Search participants by name, email, phone, or `sheet_id` and filter by check-in status.
    - Select **"Mark as Attended"** to record an atomic attendance entry (showing success strictly after Convex commits).
    - Open **"Add Walk-in"** (`full_name`, optional `email`, `phone`, `team_department`, `referrer`), review any possible duplicate matches, and confirm creation.
  - `super_admin` and `admin` (`attendance:correct`) actions:
    - Reverse an attendance record with a required reason (`DetailDialog`, zero `window.prompt`) and inspect/retry failed Sheet write-backs.
  - Signed Google Apps Script `POST /api/checkin` requests (`x-sync-timestamp`, `x-sync-signature` HMAC-SHA256 using `SYNC_SHARED_SECRET`):
    - `action: "pull_pending"` to retrieve queued walk-ins not yet appended to the Google Sheet.
    - `action: "ack_writeback"` to record `"synced"` or `"failed"` write-back outcomes.
- **Actions:**
  1. Enforce atomic check-in uniqueness per `(event_key, participant_id)` (`attendance.by_attendance_key`) so concurrent staff clicks never create duplicate ordinary attendance records.
  2. Restrict `checkin_staff` reads via `redactParticipantForMinimalRole` (`src/features/participants/query.ts`) so `raw_fields` and broad exports remain hidden server-side.
  3. Run live duplicate match detection (`email`, `phone`, `full_name`) before walk-in creation, create `participants` (`origin: "walk_in"`, stable `sheet_id: "walkin:<id>"`), `attendance` (`walk_in: true`), and `walk_in_writebacks` (`status: "pending"`), and optionally push immediately when `APPS_SCRIPT_WEBAPP_URL` is configured while always supporting Apps Script 2-minute pull/ack via `POST /api/checkin`.
  4. Compute real attendance statistics (`registered`, `checked_in`, `not_checked_in`, `walk_ins`, `attendance_pct`) server-side in `convex/checkin.ts` and `convex/participants.ts:getDashboardSummary`.
- **Outputs:**
  - Pure check-in/walk-in domain & write-back service: `src/features/checkin/{schemas,matching,service,convexRef}.ts` + unit tests (`tests/checkin-domain.test.ts`).
  - Convex schema & functions: updated `convex/schema.ts`, `convex/checkin.ts`, `convex/checkinActions.ts`, updated `convex/participants.ts`, updated `convex/functions.ts` + integration tests (`tests/convex-checkin.test.ts`).
  - Signed HTTP adapter, Proxy bypass & Apps Script update: `src/app/api/checkin/route.ts`, updated `src/proxy.ts`, updated `apps-script/Code.gs` + integration tests (`tests/checkin-route.test.ts`, `tests/proxy-auth.test.ts`, `tests/apps-script-contract.test.ts`).
  - UI & navigation: `src/components/CheckInView.tsx`, `src/app/checkin/page.tsx`, updated `src/components/AppShell.tsx`, updated `src/components/DashboardView.tsx`.
- **Scope Boundaries:**
  - **In Scope (Phase 7):** Staff search & check-in, concurrent duplicate guard, authorized attendance reversal with audit trail, walk-in capture with duplicate match check, durable `walk_in_writebacks` + `POST /api/checkin` + Apps Script write-back, live attendance KPIs on `/checkin` & `/`, and `checkin_staff` field redaction.
  - **Out of Scope (Deferred to Phase 8):** QR-code tickets (explicit v1 non-goal), offline-first local IndexedDB sync queue (`source-spec.md` §4.6 confirms online venue check-in with clear save-failure reporting), and final production backup/restore runbook (Phase 8).

---

### Existing Context & Applicable Lessons
- **Owning Context Files:**
  - `context/project-overview.md` & `context/source-spec.md` (§2 Walk-in Write-back = **yes Sync back to Google Sheet and Convex [Custom Override]**, §3 Role boundaries, §4.6 Attendance and Check-in, §8 `attendance` table).
  - `context/architecture.md` — `src/app/api/checkin/route.ts` and `convex/functions.ts` are sequential contention hotspots; `checkin_staff` gets only `participants:read_minimal`, `attendance:checkin`, `walkin:create`.
  - `context/code-standards.md`, `context/ui-tokens.md`, `context/ui-rules.md`, & `context/lessons.md` — Rich Moment #1 (*Live Event Pulse & Check-in Telemetry Bar*), **zero entrance animation on 100x/day search/check-in actions**, `>= 44px` tap targets, `>= 16px` mobile inputs, `block` on `truncate` `<span>`, zero native `<select>` / `window.confirm|prompt`, and explicit `last_error: undefined` clearing on write-back recovery.
- **Verified Code State (`graphify query` & repo inspection):**
  - `src/features/auth/rbac.ts` already defines `"attendance:checkin"`, `"attendance:correct"`, `"walkin:create"`, and `"participants:read_minimal"`.
  - `src/features/sync/auth.ts` provides `verifySyncSignature` (`SYNC_SHARED_SECRET`, ±300s replay protection) and `src/features/sync/normalize.ts` provides `normalizeEmail` & `normalizePhone`.
  - `src/features/participants/query.ts` provides `redactParticipantForMinimalRole`.
  - `apps-script/Code.gs` already provides `postSignedBatchWithRetry_`, `hmacSha256Hex_`, and `ROW_DIGEST_MAP`.

---

### Data, State & Server Authorization

#### Schema Additions (`convex/schema.ts`)
1. **`attendance`**
   - `participant_id`: `v.id("participants")`
   - `event_key`: `v.string()` *(default `"default"`)*
   - `attendance_key`: `v.string()` *(`${event_key}:${participant_id}`)*
   - `status`: `v.union(v.literal("checked_in"), v.literal("reversed"))`
   - `method`: `v.union(v.literal("staff_search"), v.literal("walk_in"))`
   - `walk_in`: `v.boolean()`
   - `checked_in_at`: `v.number()`
   - `checked_in_by`: `v.id("users")`, `checked_in_by_name`: `v.string()`
   - `correction_reason`: `v.optional(v.string())`, `corrected_by`: `v.optional(v.id("users"))`, `corrected_by_name`: `v.optional(v.string())`, `corrected_at`: `v.optional(v.number())`
   - `created_at`: `v.number()`, `updated_at`: `v.number()`
   - Indexes: `.index("by_attendance_key", ["attendance_key"])`, `.index("by_participant_id", ["participant_id"])`, `.index("by_status_checked_in_at", ["status", "checked_in_at"])`

2. **`walk_in_writebacks`**
   - `participant_id`: `v.id("participants")`
   - `sheet_id`: `v.string()` *(`walkin:<id>`)*
   - `status`: `v.union(v.literal("pending"), v.literal("synced"), v.literal("failed"))`
   - `attempts`: `v.number()`, `last_error`: `v.optional(v.string())`
   - `synced_at`: `v.optional(v.number())`, `last_attempt_at`: `v.optional(v.number())`
   - `created_at`: `v.number()`, `updated_at`: `v.number()`
   - Indexes: `.index("by_status_created_at", ["status", "created_at"])`, `.index("by_participant_id", ["participant_id"])`

#### Server Authorization & Concurrency Guards
- **Search & Read (`listCheckInRoster`):** Requires `"participants:read_minimal"`. Strips `raw_fields` when `!hasPermission(user.role, "participants:read")` (`checkin_staff`), returning strictly minimal identity fields + current check-in state (`status`, `checked_in_at`, `checked_in_by_name` when permitted) + attendance summary.
- **Check-in (`checkInParticipant`):** Requires `"attendance:checkin"`. Reads `attendance.by_attendance_key` (`default:${participantId}`): if `"checked_in"` already exists, throws `ConvexError({ code: "ALREADY_CHECKED_IN", ... })` with existing check-in timestamp and staff identity (Convex OCC serializes concurrent writes on the same key). If `"reversed"`, reactivates it cleanly (`correction_*` cleared to `undefined`) and inserts `"attendance.checked_in"` in `audit_logs`.
- **Correction (`correctAttendanceRecord`):** Requires `"attendance:correct"` (`super_admin` & `admin` only — `checkin_staff` rejected with `FORBIDDEN`). Requires non-empty reason, patches `status: "reversed"`, and inserts `"attendance.reversed"` in `audit_logs`.
- **Walk-in (`findWalkInMatches`, `createWalkInParticipant`):** Requires `"walkin:create"`. Runs `findPossibleWalkInMatches` against `participants`; if matches exist and `confirmDuplicate !== true`, returns `{ created: false, matches }` without creating a record. Once confirmed (or zero matches), creates `participants` (`origin: "walk_in"`, `sheet_id: "walkin:<uuid>"`), `attendance` (`walk_in: true`), `walk_in_writebacks` (`status: "pending"`), and `audit_logs` `"walkin.created"`.
- **Write-back Endpoint (`POST /api/checkin`):** Bypassed in `src/proxy.ts` and strictly HMAC-SHA256 verified via `verifySyncSignature` (`SYNC_SHARED_SECRET`). Never exposes secrets to client bundles or Sheet cells.

---

### CLI-Verifiable Seams & Shared Interfaces
1. **`src/features/checkin/schemas.ts`** (Pure TypeScript + Zod)
   - `WalkInInputSchema`, `AttendanceCorrectionSchema`, `CheckInWritebackRequestSchema` (`pull_pending` | `ack_writeback`), `AttendanceStatsSchema`.
2. **`src/features/checkin/matching.ts`** (Pure TypeScript)
   - `findPossibleWalkInMatches(candidate, participants)`: matches normalized email, normalized phone, and case-insensitive exact/token full-name overlap (`reason`: `"email" | "phone" | "name"`).
   - `computeAttendanceStats(participants, attendanceRows)`: computes `{ total_registered, prior_registered, checked_in, not_checked_in, walk_ins, attendance_pct }`.
3. **`src/features/checkin/service.ts`** (Pure HTTP service for `/api/checkin`)
   - `authenticateCheckInWritebackRequest(...)` reusing `verifySyncSignature` + `CheckInWritebackRequestSchema`.
4. **`convex/checkin.ts`, `convex/checkinActions.ts`, `convex/participants.ts`, `convex/functions.ts`**
   - Queries/Mutations: `listCheckInRoster`, `findWalkInMatches`, `checkInParticipant`, `correctAttendanceRecord`, `createWalkInParticipant`, `pullPendingWalkInWritebacks`, `ackWalkInWritebacks`, `resetWalkInWritebackForRetry`, plus `getDashboardSummary` attendance stats extension.
   - Optional push action (`convex/checkinActions.ts:pushPendingWalkInsToAppsScript`): if `APPS_SCRIPT_WEBAPP_URL` is configured, signs and pushes pending walk-ins directly and records ack results; otherwise the 2-minute `apps-script/Code.gs` pull/ack loop writes them reliably.
5. **`src/app/api/checkin/route.ts` & `apps-script/Code.gs`**
   - Export `handleCheckInPost(request, deps)` (`SyncRouteDeps` pattern) + `POST`.
   - Extend `apps-script/Code.gs` with `syncWalkInsWriteback_()` appending missing `walkin:*` rows and calling `ack_writeback`.

---

### UI Craft & States (`/checkin` & `/` — `CheckInView.tsx`, `DashboardView.tsx`)
- **Persistent Shell Integration (`src/components/AppShell.tsx`):**
  - Add `"Check-in"` (`/checkin`, `UserCheck` icon from `lucide-react`) gated on `currentUser.permissions.includes("attendance:checkin")`.
- **Overview Dashboard (`src/components/DashboardView.tsx`):**
  - Surface Rich Moment #1 (*Live Event Pulse & Check-in Telemetry Bar*): live `Checked In`, `Not Checked In`, `Walk-ins`, and `Attendance %` (`JetBrains Mono` `tabular-nums`, `--accent-warm` marker on walk-ins, link to `/checkin`).
- **Check-in Workspace (`/checkin` — `src/components/CheckInView.tsx`):**
  - **KPI Telemetry Strip:** `Registered`, `Checked In`, `Remaining`, `Walk-ins` (`tabular-nums`, `Attendance %`).
  - **Fast Search & Status Filter Bar:** `SearchInput` (zero entrance animation on typing/filtering) + `h-11` status filter buttons (`All`, `Not checked in`, `Checked in`, `Walk-ins`) + primary `--primary` **"Add Walk-in"** CTA.
  - **Participant Check-in Rows:** Name, minimal contact/department, origin/walk-in badge (`--accent-warm-surface`), **"Mark as Attended"** (`h-11` button, pending spinner while saving, success only after Convex commit), and **"Reverse"** (`attendance:correct` only -> `DetailDialog` with required reason).
  - **Walk-in Capture `DetailDialog`:** Fields for `full_name`, `email`, `phone`, `team_department`, `referrer`; displays live **Possible Match Warning** cards with **"Check in existing"** button or **"Confirm new walk-in"** button.
  - **Write-back Queue Strip (visible to `sync:read`):** Shows `pending` / `synced` / `failed` Sheet write-back rows with **"Retry write-back"** action.
  - **All 5 States:** `loading` skeletons, `empty` ("No participants match this search"), `populated` (`block truncate`), `validation / error` (inline save-error banner — never showing unconfirmed check-in as saved), and `permission-limited` (read-only view / no reverse button for `checkin_staff`).

---

### Observable Edge & Failure Cases
- **Concurrent / Duplicate Check-in:** Two staff members clicking **"Mark as Attended"** for the same participant result in one saved record and one `ALREADY_CHECKED_IN` error displaying existing check-in timestamp and staff name.
- **Walk-in Match Warning:** Adding a walk-in with matching email, phone, or exact name pauses with a match warning so staff can check in the existing registrant instead of duplicating.
- **Walk-in Re-sync Deduplication:** Writing `walkin:<id>` back to the Google Sheet preserves the same `Registration ID` (`sheet_id`), so the subsequent Apps Script `/api/sync` cycle matches `by_sheet_id` cleanly without creating a second participant.
- **Sheet Write-back Failure / Outage:** Failed Apps Script write-backs mark `walk_in_writebacks` as `"failed"` with `last_error`, leaving the Convex walk-in and attendance intact and retryable on the next sync tick or manual retry.
- **Role Boundary:** `checkin_staff` cannot call `correctAttendanceRecord`, `resetWalkInWritebackForRetry`, or inspect unredacted `raw_fields`.

---

### Implementation Tasks

| ID | Task & Output | Depends On | Owned Scope / Forbidden Scope | CLI Acceptance Checks |
|---|---|---|---|---|
| **T1** | **Pure Check-in Domain, Match Detection & Write-back Auth Service** (`src/features/checkin/{schemas,matching,service}.ts`, `tests/checkin-domain.test.ts`) | — | Owns: `src/features/checkin/{schemas,matching,service}.ts`, `tests/checkin-domain.test.ts`. Leave untouched: `convex/`, `src/app/`, `src/components/`. | `pnpm tsc --noEmit` and `pnpm test` pass `checkin-domain.test.ts` (duplicate match scoring, attendance stats, HMAC write-back auth) |
| **T2** | **Convex Check-in Schema, Mutations, Minimal Redaction & Dashboard Stats** (`convex/schema.ts`, `convex/checkin.ts`, `convex/checkinActions.ts`, `convex/participants.ts`, `src/features/checkin/convexRef.ts`, `tests/convex-checkin.test.ts`) | T1 | Owns: `convex/schema.ts`, `convex/checkin.ts`, `convex/checkinActions.ts`, `convex/participants.ts`, `src/features/checkin/convexRef.ts`, `tests/convex-checkin.test.ts`. Leave untouched: `convex/functions.ts`, `src/app/`, `src/components/`. | `pnpm tsc --noEmit` and `pnpm test` pass `convex-checkin.test.ts` & `convex-participants.test.ts` (atomic duplicate check-in block, `attendance:correct` RBAC, `checkin_staff` redaction, walk-in match + write-back ack/retry, dashboard attendance totals) |
| **T3** | **Check-in Write-back Route, Proxy Bypass, Apps Script & Facade Export** (`convex/functions.ts`, `src/app/api/checkin/route.ts`, `src/proxy.ts`, `apps-script/Code.gs`, `apps-script/README.md`, `tests/checkin-route.test.ts`, `tests/proxy-auth.test.ts`, `tests/apps-script-contract.test.ts`) | T2 | Owns: `convex/functions.ts`, `src/app/api/checkin/route.ts`, `src/proxy.ts`, `apps-script/*`, `tests/{checkin-route,proxy-auth,apps-script-contract}.test.ts`. Leave untouched: `src/app/api/sync/route.ts`, `src/app/api/email/route.ts`, `src/components/`. | `pnpm tsc --noEmit` and `pnpm test` pass `checkin-route.test.ts`, `proxy-auth.test.ts`, & `apps-script-contract.test.ts` |
| **T4** | **Check-in Workspace UI (`/checkin`), Overview Telemetry & Navigation** (`src/components/CheckInView.tsx`, `src/app/checkin/page.tsx`, `src/components/DashboardView.tsx`, `src/components/AppShell.tsx`) | T3 | Owns: `src/components/CheckInView.tsx`, `src/app/checkin/page.tsx`, `src/components/DashboardView.tsx`, `src/components/AppShell.tsx`. Leave untouched: `convex/`, `src/app/api/`. | `pnpm tsc --noEmit`, `pnpm lint`, `tests/ui-craft-guard.test.ts`, and `pnpm build` succeed cleanly |
| **T5** | **Full Phase 7 Verification Gate, Coverage Check & Graphify Sync** (`vitest.config.ts`, `graphify-out/graph.json`) | T1–T4 | Owns: adding Phase 7 modules to `vitest.config.ts`, running `tsc`, `lint`, `test:coverage`, `build`, `graphify update .`, and `graphify query`. | `pnpm tsc --noEmit`, `pnpm lint`, `pnpm test:coverage`, `pnpm build`, and `graphify update .` all pass cleanly |

---

### Verification Plan
Run all Phase 7 verification checks after T5:
1. `pnpm tsc --noEmit` — strict TypeScript check passes across `src/`, `convex/`, and `tests/`.
2. `pnpm lint` — ESLint passes with zero errors/warnings.
3. `pnpm test:coverage` — all Phase 1–7 unit, route, `convex-test`, Apps Script contract, and UI craft guard tests pass with `>= 80%` overall coverage.
4. `pnpm build` — Next.js 16 production build compiles `/`, `/participants`, `/checkin`, `/campaigns`, `/automations`, `/email`, `/sync`, `/sign-in`, `/auth/*`, `/api/sync`, `/api/email`, `/api/checkin`, and `Proxy`.
5. `graphify update .` and `graphify query "checkInParticipant"` — Graphify AST reflects all Phase 7 modules.

---

### Open Decisions
No blocking product or package decisions remain (walk-in Sheet write-back is already locked per `context/source-spec.md` §2 Item 6, RBAC permissions are already defined in `src/features/auth/rbac.ts`, and zero new packages are required). Ready for user approval to begin **T1–T5**.
